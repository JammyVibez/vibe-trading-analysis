import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runSimulation } from "./backtester.js";
import { OHLCVBar } from "./marketData.js";

function buildSeries(prices: number[], spreadPct = 0.01): OHLCVBar[] {
  const start = Date.UTC(2025, 0, 1);
  return prices.map((close, idx) => {
    const prev = idx > 0 ? prices[idx - 1] : close;
    const open = prev;
    const high = Math.max(open, close) * (1 + spreadPct);
    const low = Math.min(open, close) * (1 - spreadPct);
    const ms = start + idx * 86_400_000;
    return {
      time: ms,
      date: new Date(ms).toISOString().slice(0, 10),
      open,
      high,
      low,
      close,
      volume: 1000,
    };
  });
}

describe("backtester engine", () => {
  it("executes SHORT trades in downtrends when direction allows shorts", () => {
    // Warm up flat 60 bars, then steady downtrend so EMA20 crosses below EMA50
    const prices: number[] = [];
    for (let i = 0; i < 60; i++) prices.push(100);
    for (let i = 0; i < 50; i++) prices.push(100 - i * 0.8);

    const bars = buildSeries(prices, 0.003);
    const res = runSimulation(bars, "ema_crossover", "1d", {
      direction: "short",
      stopLossAtrMult: 2.0,
      takeProfitRR: 2.5,
      slippageBps: 5,
      isCrypto: true,
    });

    assert.ok(res.metrics.short_trades >= 1, "Expected at least 1 short trade");
    assert.equal(res.metrics.long_trades, 0);
    assert.ok(res.metrics.total_return > 0, `Expected positive short return, got ${res.metrics.total_return}`);
  });

  it("checks STOP_LOSS conservatively before TAKE_PROFIT when both hit on the same bar", () => {
    const prices: number[] = [];
    for (let i = 0; i < 55; i++) prices.push(100);
    // Gentle rise to put EMA20 > EMA50
    for (let i = 0; i < 15; i++) prices.push(100 + i * 0.5);

    const bars = buildSeries(prices, 0.002);
    // Force an ambiguous wide bar on the entry bar (idx 57) that sweeps both SL and TP
    const wideIdx = 57;
    bars[wideIdx] = {
      ...bars[wideIdx],
      high: bars[wideIdx].open * 1.25,
      low: bars[wideIdx].open * 0.75,
    };

    const res = runSimulation(bars, "ema_crossover", "1d", {
      direction: "long",
      stopLossAtrMult: 1.5,
      takeProfitRR: 2.0,
      slippageBps: 0,
      feeRate: 0,
    });

    const firstTrade = res.trade_log[0];
    assert.ok(firstTrade, "Expected trade to enter");
    assert.equal(firstTrade.exit_reason, "STOP_LOSS");
    assert.ok(firstTrade.pnl < 0);
  });

  it("deducts slippage and trading fees properly", () => {
    const prices: number[] = [];
    for (let i = 0; i < 55; i++) prices.push(100);
    for (let i = 0; i < 20; i++) prices.push(100 + i * 1.2);
    const bars = buildSeries(prices, 0.002);

    const noFriction = runSimulation(bars, "ema_crossover", "1d", {
      direction: "long",
      stopLossAtrMult: 0,
      takeProfitRR: 0,
      slippageBps: 0,
      feeRate: 0,
    });
    const withFriction = runSimulation(bars, "ema_crossover", "1d", {
      direction: "long",
      stopLossAtrMult: 0,
      takeProfitRR: 0,
      slippageBps: 25,
      feeRate: 0.002,
    });

    assert.ok(withFriction.metrics.final_value < noFriction.metrics.final_value);
  });
});
