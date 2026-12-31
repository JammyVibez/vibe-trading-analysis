import test from "node:test";
import assert from "node:assert/strict";
import type { OHLCVBar, NormalizedInstrument } from "../marketData";
import { openingRangeBreakout } from "./openingRangeBreakout";
import { sessionBreakout } from "./sessionBreakout";
import { trendPullback } from "./trendPullback";
import { evaluatePairs, zScoreAt } from "./pairsRelativeValue";
import { runStrategyBacktest, runPairsBacktest } from "./strategyBacktest";

const forex = { display: "EUR-USD", assetClass: "forex", provider: "TradingView" } as unknown as NormalizedInstrument;

interface BarShape {
  h: number;
  l: number;
  c: number;
}

/** 5m bars for one UTC day starting at 00:00. */
function dayBars(prices: BarShape[], startMs: number): OHLCVBar[] {
  return prices.map((p, i) => ({
    time: startMs + i * 5 * 60_000,
    date: new Date(startMs + i * 5 * 60_000).toISOString(),
    open: i === 0 ? p.c : prices[i - 1].c,
    high: p.h,
    low: p.l,
    close: p.c,
    volume: 100,
  })) as OHLCVBar[];
}

const DAY1 = Date.parse("2026-11-30T00:00:00Z");
const DAY2 = Date.parse("2026-12-01T00:00:00Z");
const BARS_PER_DAY = 288;

/** A quiet full day, used as prior-session volatility context. */
function quietDay(center = 100, spread = 0.02): BarShape[] {
  return Array.from({ length: BARS_PER_DAY }, (_, i) => {
    const drift = Math.sin(i / 7) * spread * 0.4;
    return { h: center + spread + drift, l: center - spread + drift, c: center + drift };
  });
}

test("opening range breakout fires on a close outside a tight range and sizes the stop to the range", () => {
  const bars = [
    ...dayBars(quietDay(), DAY1),
    ...dayBars(
      [
        ...Array(84).fill({ h: 100.02, l: 99.98, c: 100 }),
        ...Array(6).fill({ h: 100.1, l: 99.9, c: 100 }),
        { h: 100.14, l: 100.0, c: 100.11 },
      ],
      DAY2
    ),
  ];

  const signal = openingRangeBreakout.evaluate({
    instrument: forex,
    bars,
    index: bars.length - 1,
    timeframe: "5m",
    costBps: 0,
  });

  assert.ok(signal, "expected an opening range breakout signal");
  assert.equal(signal.direction, "BUY");
  assert.ok(signal.stopLoss < signal.entry, "stop must sit below entry");
  assert.ok(signal.takeProfit > signal.entry, "target must sit above entry");
  assert.ok(signal.stopLoss >= 99.9 - 1e-9, "stop cannot be below the range low");
  // Measured move: the target is one range height beyond the break.
  assert.ok(Math.abs(signal.takeProfit - (signal.entry + 0.2)) < 0.02, "target must project the range height");
  assert.ok(signal.riskRewardRatio > 0.8);
  assert.match(signal.reason, /opening range/i);
});

test("opening range breakout ignores a range that is already an exhausted move", () => {
  const bars = [
    ...dayBars(quietDay(), DAY1),
    ...dayBars(
      [
        ...Array(84).fill({ h: 100.02, l: 99.98, c: 100 }),
        ...Array(6).fill({ h: 102, l: 98, c: 100 }),
        { h: 102.5, l: 100, c: 102.2 },
      ],
      DAY2
    ),
  ];
  assert.equal(
    openingRangeBreakout.evaluate({ instrument: forex, bars, index: bars.length - 1, timeframe: "5m", costBps: 0 }),
    null
  );
});

test("session breakout waits for London and breaks the Asian range", () => {
  const asian = Array.from({ length: 84 }, (_, i) => ({
    h: 100.2 + Math.sin(i / 5) * 0.02,
    l: 99.8 + Math.sin(i / 5) * 0.02,
    c: 100,
  }));
  const bars = [
    ...dayBars(quietDay(), DAY1),
    ...dayBars(
      [...asian, ...Array(12).fill({ h: 100.15, l: 99.85, c: 100 }), { h: 100.25, l: 100.1, c: 100.22 }],
      DAY2
    ),
  ];

  const signal = sessionBreakout.evaluate({
    instrument: forex,
    bars,
    index: bars.length - 1,
    timeframe: "5m",
    costBps: 0,
  });

  assert.ok(signal, "expected a session breakout signal");
  assert.equal(signal.direction, "BUY");
  assert.ok(signal.stopLoss <= 100.2 + 1e-9, "stop must not be above the Asian range high");
  assert.match(signal.reason, /Asian range/i);
});

test("session breakout stays silent outside the London window", () => {
  const flat = Array(BARS_PER_DAY).fill({ h: 100.2, l: 99.8, c: 100 });
  const lateBreak = [...flat.slice(0, 264), { h: 101, l: 100, c: 100.9 }];
  const bars = [...dayBars(quietDay(), DAY1), ...dayBars(lateBreak, DAY2)];
  assert.equal(
    sessionBreakout.evaluate({ instrument: forex, bars, index: bars.length - 1, timeframe: "5m", costBps: 0 }),
    null
  );
});

test("trend pullback requires a stacked EMA trend, a wick into EMA20 and a close back with the trend", () => {
  const shapes: BarShape[] = [];
  let price = 100;
  for (let i = 0; i < 260; i++) {
    price += 0.02;
    shapes.push({ h: price + 0.01, l: price - 0.01, c: price });
  }
  shapes.push({ h: price + 0.02, l: price - 0.25, c: price + 0.03 });

  const endMs = Date.parse("2026-12-02T12:00:00Z");
  const bars = dayBars(shapes, endMs - (shapes.length - 1) * 5 * 60_000);

  const signal = trendPullback.evaluate({
    instrument: forex,
    bars,
    index: bars.length - 1,
    timeframe: "5m",
    costBps: 0,
  });

  assert.ok(signal, "expected a trend pullback signal");
  assert.equal(signal.direction, "BUY");
  assert.ok(signal.stopLoss < signal.entry);
  assert.ok((signal.meta?.riskAtr as number) <= 2);
});

test("trend pullback refuses a pullback that runs through the mid EMA", () => {
  const shapes: BarShape[] = [];
  let price = 100;
  for (let i = 0; i < 260; i++) {
    price += 0.02;
    shapes.push({ h: price + 0.01, l: price - 0.01, c: price });
  }
  shapes.push({ h: price + 0.02, l: price - 0.9, c: price + 0.03 });
  const endMs = Date.parse("2026-12-02T12:00:00Z");
  const bars = dayBars(shapes, endMs - (shapes.length - 1) * 5 * 60_000);
  assert.equal(trendPullback.evaluate({ instrument: forex, bars, index: bars.length - 1, timeframe: "5m", costBps: 0 }), null);
});

test("pairs relative value fires on a deep stretch and names both legs", () => {
  const barsA: OHLCVBar[] = [];
  const barsB: OHLCVBar[] = [];
  for (let i = 0; i < 80; i++) {
    const ratio = i === 79 ? 1.028 : 1 + (i % 2 === 0 ? 0.01 : -0.01);
    barsA.push({ time: DAY2 + i * 300_000, date: "", open: 100, high: 100, low: 100, close: 100 * ratio, volume: 1 } as OHLCVBar);
    barsB.push({ time: DAY2 + i * 300_000, date: "", open: 100, high: 100, low: 100, close: 100, volume: 1 } as OHLCVBar);
  }

  const z = zScoreAt(barsA, barsB, 79, 60);
  assert.ok(z, "z-score must be computable");
  assert.ok(z!.z >= 2.5 && z!.z < 3.5, `expected a tradeable stretch, got z=${z!.z.toFixed(2)}`);

  const signal = evaluatePairs({ symbolA: "XAU-USD", symbolB: "XAG-USD", barsA, barsB, index: 79 });
  assert.ok(signal);
  assert.equal(signal.spreadSide, "short_spread");
  assert.equal(signal.directionA, "SELL");
  assert.equal(signal.directionB, "BUY");
  assert.ok(signal.riskRewardRatio > 1);
});

test("a shallow stretch is refused, because shallow stretches measured 0.97R against 1.38R", () => {
  const barsA: OHLCVBar[] = [];
  const barsB: OHLCVBar[] = [];
  for (let i = 0; i < 80; i++) {
    // 2.0% on a 1% wobble is roughly a 2σ stretch: inside the old floor, below the measured one.
    const ratio = i === 79 ? 1.02 : 1 + (i % 2 === 0 ? 0.01 : -0.01);
    barsA.push({ time: DAY2 + i * 300_000, date: "", open: 100, high: 100, low: 100, close: 100 * ratio, volume: 1 } as OHLCVBar);
    barsB.push({ time: DAY2 + i * 300_000, date: "", open: 100, high: 100, low: 100, close: 100, volume: 1 } as OHLCVBar);
  }
  const z = zScoreAt(barsA, barsB, 79, 60);
  assert.ok(z, "z-score must be computable");
  assert.ok(z!.z > 1.8 && z!.z < 2.5, `fixture must sit between the old and new floor, got ${z!.z.toFixed(2)}`);
  assert.equal(evaluatePairs({ symbolA: "XAU-USD", symbolB: "XAG-USD", barsA, barsB, index: 79 }), null);
});

test("pairs relative value refuses a ratio that has already broken", () => {
  const barsA: OHLCVBar[] = [];
  const barsB: OHLCVBar[] = [];
  for (let i = 0; i < 80; i++) {
    const close = i === 79 ? 115 : 100;
    barsA.push({ time: DAY2 + i * 300_000, date: "", open: 100, high: 100, low: 100, close, volume: 1 } as OHLCVBar);
    barsB.push({ time: DAY2 + i * 300_000, date: "", open: 100, high: 100, low: 100, close: 100, volume: 1 } as OHLCVBar);
  }
  assert.equal(evaluatePairs({ symbolA: "XAU-USD", symbolB: "XAG-USD", barsA, barsB, index: 79 }), null);
});

test("strategy backtest tags its engine and never fills on the signal bar", () => {
  const bars = [
    ...dayBars(quietDay(), DAY1),
    ...dayBars(
      [
        ...Array(84).fill({ h: 100.02, l: 99.98, c: 100 }),
        ...Array(6).fill({ h: 100.1, l: 99.9, c: 100 }),
        { h: 100.14, l: 100.0, c: 100.11 },
        ...Array(40).fill({ h: 100.6, l: 100.05, c: 100.5 }),
      ],
      DAY2
    ),
  ];

  const result = runStrategyBacktest({
    strategyId: "opening_range_breakout",
    symbol: forex.display,
    instrument: forex,
    source: "test",
    timeframe: "5m",
    bars,
    spreadBps: 0,
    commissionBps: 0,
    slippageBps: 0,
  });

  assert.equal(result.engine, "live");
  assert.equal(result.strategy, "opening_range_breakout");
  assert.ok(result.overall.trades >= 1, "the synthetic breakout must produce a trade");
  assert.equal(result.recentTrades[0].outcome, "WIN", "price ran to target after the break");
  assert.ok(result.recentTrades[0].entryIdx > 0);
  assert.ok(result.assumptions.lookAheadProtected);
});

test("a setup whose target cannot pay the spread is refused, not traded", () => {
  const bars = [
    ...dayBars(quietDay(), DAY1),
    ...dayBars(
      [
        ...Array(84).fill({ h: 100.02, l: 99.98, c: 100 }),
        ...Array(6).fill({ h: 100.1, l: 99.9, c: 100 }),
        { h: 100.14, l: 100.0, c: 100.11 },
      ],
      DAY2
    ),
  ];
  const base = { instrument: forex, bars, index: bars.length - 1, timeframe: "5m" };
  assert.ok(openingRangeBreakout.evaluate({ ...base, costBps: 0 }), "mechanics are fine without costs");
  // 20 pips of range against a 70 bps round trip: the target is smaller than the cost.
  assert.equal(openingRangeBreakout.evaluate({ ...base, costBps: 70 }), null);
});

test("the same bars produce no trades once realistic costs are charged", () => {
  const bars = [
    ...dayBars(quietDay(), DAY1),
    ...dayBars(
      [
        ...Array(84).fill({ h: 100.02, l: 99.98, c: 100 }),
        ...Array(6).fill({ h: 100.1, l: 99.9, c: 100 }),
        { h: 100.14, l: 100.0, c: 100.11 },
        ...Array(40).fill({ h: 100.6, l: 100.05, c: 100.5 }),
      ],
      DAY2
    ),
  ];
  const result = runStrategyBacktest({
    strategyId: "opening_range_breakout",
    symbol: forex.display,
    instrument: forex,
    source: "test",
    timeframe: "5m",
    bars,
  });
  assert.equal(result.overall.trades, 0, "an uneconomic setup must not be traded");
});

test("pairs backtest reports trades in z units and labels the pair", () => {
  const barsA: OHLCVBar[] = [];
  const barsB: OHLCVBar[] = [];
  for (let i = 0; i < 500; i++) {
    const base = 100 + Math.sin(i / 9) * 1.5;
    const stretch = i >= 200 && i < 240 ? 1.03 : 1;
    const noise = 1 + (i % 2 === 0 ? 0.002 : -0.002);
    barsA.push({ time: DAY2 + i * 300_000, date: new Date(DAY2 + i * 300_000).toISOString(), open: base, high: base, low: base, close: base * stretch * noise, volume: 1 } as OHLCVBar);
    barsB.push({ time: DAY2 + i * 300_000, date: new Date(DAY2 + i * 300_000).toISOString(), open: base, high: base, low: base, close: base, volume: 1 } as OHLCVBar);
  }

  const result = runPairsBacktest({
    strategyId: "pairs_relative_value",
    symbol: "XAU-USD",
    instrument: forex,
    source: "test",
    timeframe: "5m",
    bars: barsA,
    pairbars: { symbol: "XAG-USD", bars: barsB },
  });

  assert.equal(result.strategy, "pairs_relative_value");
  assert.equal(result.symbol, "XAU-USD/XAG-USD");
  assert.ok(result.overall.trades >= 1, "a 3% stretch must produce at least one trade");
});
