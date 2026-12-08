import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JournalEntry } from "./journalStore.js";
import { OHLCVBar } from "./marketData.js";
import { evaluateSetupAgainstBars, parseNumericLevels } from "./outcomeTracker.js";

function makeEntry(overrides: Partial<JournalEntry>): JournalEntry {
  return {
    id: "jrn_test_1",
    createdAt: "2026-03-10T10:00:00.000Z",
    symbol: "BTC-USDT",
    timeframe: "4h",
    action: "Buy",
    confidence: "High",
    visualBias: "Bullish",
    quantBias: "Bullish",
    aligned: true,
    entryZone: "$90,000 - $90,500",
    stopLoss: "$88,500",
    takeProfit: "TP1: $93,500 / TP2: $96,000",
    holdingPeriod: "1 - 3 days",
    riskUsd: 100,
    outcome: "OPEN",
    pnlPct: 0,
    notes: "",
    ...overrides,
  };
}

function makeBars(rows: Array<[string, number, number, number, number]>): OHLCVBar[] {
  return rows.map(([iso, open, high, low, close]) => ({
    time: Date.parse(iso),
    date: iso.slice(0, 16).replace("T", " "),
    open,
    high,
    low,
    close,
    volume: 500,
  }));
}

describe("outcomeTracker setup parsing & grading", () => {
  it("parses numeric Entry/SL/TP ranges and rejects non-numeric placeholders", () => {
    const valid = parseNumericLevels(makeEntry({}));
    assert.ok(valid);
    assert.equal(valid.entryMin, 90000);
    assert.equal(valid.entryMax, 90500);
    assert.equal(valid.stopLoss, 88500);
    assert.equal(valid.takeProfit, 93500);

    const invalid = parseNumericLevels(
      makeEntry({
        entryZone: "Market / Limit",
        stopLoss: "1x ATR invalidation",
        takeProfit: "2R target",
      })
    );
    assert.equal(invalid, null);
  });

  it("grades Buy setup WON when TP hits after entry without hitting SL", () => {
    const entry = makeEntry({});
    const bars = makeBars([
      ["2026-03-10T10:15:00.000Z", 90200, 90800, 90100, 90700],
      ["2026-03-10T10:30:00.000Z", 90700, 93800, 90600, 93600],
    ]);

    const res = evaluateSetupAgainstBars(entry, bars, 10000);
    assert.ok(res);
    assert.equal(res.outcome, "WON");
    assert.equal(res.hitPrice, 93500);
    assert.ok(res.pnlUsd > 150);
  });

  it("grades Sell setup LOST conservatively when SL hits on same bar as TP", () => {
    const entry = makeEntry({
      action: "Sell",
      visualBias: "Bearish",
      quantBias: "Bearish",
      entryZone: "2900",
      stopLoss: "2920",
      takeProfit: "2850",
    });
    const bars = makeBars([
      ["2026-03-10T10:15:00.000Z", 2900, 2925, 2845, 2860],
    ]);

    const res = evaluateSetupAgainstBars(entry, bars, 10000);
    assert.ok(res);
    assert.equal(res.outcome, "LOST");
    assert.equal(res.pnlUsd, -100);
  });

  it("grades Wait setup SAVED_BY_WAIT when invalidation level breaks", () => {
    const entry = makeEntry({
      action: "Wait",
      visualBias: "Bullish",
      quantBias: "Neutral",
      entryZone: "Wait for bounce near 89000",
      stopLoss: "88000",
      takeProfit: "N/A",
    });
    const bars = makeBars([
      ["2026-03-10T10:15:00.000Z", 89000, 89200, 87800, 87950],
    ]);

    const res = evaluateSetupAgainstBars(entry, bars, 10000);
    assert.ok(res);
    assert.equal(res.outcome, "SAVED_BY_WAIT");
  });
});
