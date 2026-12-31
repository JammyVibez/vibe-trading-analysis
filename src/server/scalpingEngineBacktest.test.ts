import test from "node:test";
import assert from "node:assert/strict";
import { runEngineBacktest } from "./scalpingEngineBacktest";
import type { OHLCVBar, NormalizedInstrument } from "./marketData";

const instrument = {
  display: "BTC-USDT",
  assetClass: "crypto",
  provider: "Binance",
} as unknown as NormalizedInstrument;

function barsFrom(closes: number[], startMs = Date.parse("2026-12-01T00:00:00Z")): OHLCVBar[] {
  return closes.map((close, i) => {
    const prev = i === 0 ? close : closes[i - 1];
    return {
      time: startMs + i * 5 * 60_000,
      date: new Date(startMs + i * 5 * 60_000).toISOString(),
      open: prev,
      high: Math.max(prev, close) + 0.05,
      low: Math.min(prev, close) - 0.05,
      close,
      volume: 100,
    } as OHLCVBar;
  });
}

test("engine backtest reports the engine it measured and never fabricates trades", () => {
  // Flat tape: no structure, so no setups and no trades.
  const flat = barsFrom(Array.from({ length: 200 }, (_, i) => 100 + Math.sin(i / 5) * 0.05));
  const result = runEngineBacktest({
    symbol: "BTC-USDT",
    instrument,
    source: "Binance",
    timeframe: "5m",
    bars: flat,
  });

  assert.equal(result.engine, "live");
  assert.equal(result.overall.trades, 0);
  assert.equal(result.overall.expectancyR, 0);
  assert.ok(result.overfittingWarning?.includes("exploratory"));
  assert.deepEqual(result.recentTrades, []);
});

test("engine backtest only counts setups whose limit actually filled", () => {
  const bars = barsFrom(Array.from({ length: 240 }, (_, i) => 100 + Math.sin(i / 7) * 2));
  const result = runEngineBacktest({
    symbol: "BTC-USDT",
    instrument,
    source: "Binance",
    timeframe: "5m",
    bars,
    fillWindowMinutes: 5,
  });

  for (const trade of result.recentTrades) {
    assert.ok(trade.entryTime && trade.exitTime);
    assert.ok(trade.holdBars >= 1);
    assert.ok(trade.netR <= trade.rawR + 1e-9);
    assert.ok(["WIN", "LOSS", "TIMEOUT"].includes(trade.outcome));
  }
  assert.equal(result.overall.trades, result.overall.wins + result.overall.losses + (result.overall.timeouts ?? 0));
});
