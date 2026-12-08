import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyBrokerFillsToWallet, parseBrokerTradesCsv } from "./brokerSync.js";
import { getWalletSummary } from "./journalStore.js";

describe("brokerSync CSV parser & wallet deduplication", () => {
  it("parses MetaTrader 5 / Exness CSV exports with commission and swap fees", () => {
    const mt5Csv = [
      "Ticket,Open Time,Type,Volume,Symbol,Price,S / L,T / P,Close Time,Commission,Swap,Profit",
      "100421,2026.03.01 09:00,balance,0,,0,0,0,2026.03.01 09:00,0,0,10000.00",
      "100422,2026.03.02 10:15,buy,0.50,XAUUSD,2910.00,2895.00,2940.00,2026.03.02 18:30,-3.50,-1.50,255.00",
      "100423,2026.03.03 11:00,sell,0.20,BTCUSD,88500.00,89200.00,86500.00,2026.03.03 14:45,-2.00,0.00,-138.00",
    ].join("\n");

    const parsed = parseBrokerTradesCsv(mt5Csv, "mt5");
    assert.equal(parsed.broker, "mt5");
    assert.equal(parsed.fills.length, 2);

    assert.equal(parsed.fills[0].symbol, "XAUUSD");
    assert.equal(parsed.fills[0].side, "Buy");
    assert.equal(parsed.fills[0].feeUsd, 5);
    assert.equal(parsed.fills[0].netPnlUsd, 250);

    assert.equal(parsed.fills[1].symbol, "BTCUSD");
    assert.equal(parsed.fills[1].side, "Sell");
    assert.equal(parsed.fills[1].netPnlUsd, -140);
  });

  it("parses Bybit closed P&L CSV exports with quoted cells", () => {
    const bybitCsv = [
      'Contracts,Direction,Qty,Entry Price,Exit Price,"Closed P&L","Exec Fee",Trade Time',
      'ETHUSDT,Short,1.5,2400.00,2310.00,"135.00","3.25",2026-03-04T12:00:00Z',
    ].join("\n");

    const parsed = parseBrokerTradesCsv(bybitCsv, "bybit");
    assert.equal(parsed.broker, "bybit");
    assert.equal(parsed.fills.length, 1);
    assert.equal(parsed.fills[0].symbol, "ETHUSDT");
    assert.equal(parsed.fills[0].side, "Sell");
    assert.equal(parsed.fills[0].feeUsd, 3.25);
    assert.equal(parsed.fills[0].netPnlUsd, 131.75);
  });

  it("deduplicates identical broker fills when re-imported", () => {
    const uniqueTime = `2026-03-${String(Math.floor(Math.random() * 20) + 10).padStart(2, "0")}T15:00:00Z`;
    const sampleCsv = [
      "Ticket,Symbol,Side,Qty,Entry Price,Exit Price,Profit,Commission,Close Time",
      `T-${Date.now()},SOLUSDT,Buy,10,140,152,125.00,-5.00,${uniqueTime}`,
    ].join("\n");

    const parsed = parseBrokerTradesCsv(sampleCsv, "generic");
    const balBefore = getWalletSummary().balance;

    const first = applyBrokerFillsToWallet(parsed.fills, "broker_csv", "Generic CSV");
    assert.equal(first.importedCount, 1);
    assert.equal(first.totalNetPnlUsd, 120);
    assert.equal(getWalletSummary().balance, Number((balBefore + 120).toFixed(2)));

    const second = applyBrokerFillsToWallet(parsed.fills, "broker_csv", "Generic CSV");
    assert.equal(second.importedCount, 0);
    assert.equal(second.skippedDuplicateCount, 1);
    assert.equal(getWalletSummary().balance, Number((balBefore + 120).toFixed(2)));
  });
});
