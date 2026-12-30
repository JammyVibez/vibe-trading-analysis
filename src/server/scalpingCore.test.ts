import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSignalDedupeKey,
  computeMultiTimeframeBias,
  computeScalpingPerformance,
  DEFAULT_SCALPING_CONFIG,
  evaluateScalpingEntrySetup,
  evaluateSignalLifecycleTick,
  type ScalpingIctDetections,
  type ScalpingSignalRecord,
  type ScalpingTimeframeSnapshot,
} from "./scalpingCore";
import type { IctAnalysisReport } from "./ictEngine";

function makeBaseDetections(overrides?: Partial<ScalpingIctDetections>): ScalpingIctDetections {
  return {
    liquiditySweeps: [
      { direction: "bullish", poolKind: "SSL", level: 99.2, date: "2026-12-30 09:10", reason: "SSL sweep" },
    ],
    buySideLiquidity: [{ kind: "BSL", price: 103.5, swept: false }],
    sellSideLiquidity: [{ kind: "SSL", price: 99.2, swept: true }],
    equalHighs: [],
    equalLows: [{ price: 99.2, swept: true }],
    bosEvents: [{ direction: "bullish", level: 100.4, date: "2026-12-30 09:15", hasDisplacement: true }],
    chochEvents: [{ direction: "bullish", level: 100.2, date: "2026-12-30 09:14", hasDisplacement: true }],
    orderBlocks: [{ direction: "bullish", low: 99.5, high: 99.9, mitigated: false, reason: "Bull OB" }],
    fvgs: [{ direction: "bullish", low: 99.8, high: 100.2, mitigated: false }],
    ifvgs: [],
    displacements: [{ direction: "bullish", atrMultiple: 1.8, bodyRatio: 0.78, date: "2026-12-30 09:14" }],
    premiumDiscount: {
      zone: "Discount",
      rangeHigh: 104,
      rangeLow: 99,
      equilibrium: 101.5,
      inOteZone: true,
    },
    supportLevels: [99.2],
    resistanceLevels: [103.5],
    momentum: {
      rsi14: 58,
      label: "Bullish",
      emaFastVsSlow: "EMA20 > EMA50",
      atr14: 0.6,
    },
    ...overrides,
  };
}

function makeMinimalReport(lastPrice = 100.4): IctAnalysisReport {
  return {
    lastPrice,
    atr14: 0.6,
    setup: {
      entryZone: { low: 99.8, high: 100.2, triggerPrice: 100.0 },
    },
  } as unknown as IctAnalysisReport;
}

test("multi-timeframe bias weights higher timeframes over lower timeframes", () => {
  const snaps: ScalpingTimeframeSnapshot[] = [
    { timeframe: "4h", role: "bias", available: true, bias: "Bullish", trend: "", latestEvent: "", rsi14: 60, momentumLabel: "Bullish", lastClose: 100, lastBarTime: null, provider: "Binance" },
    { timeframe: "1h", role: "bias", available: true, bias: "Bullish", trend: "", latestEvent: "", rsi14: 58, momentumLabel: "Bullish", lastClose: 100, lastBarTime: null, provider: "Binance" },
    { timeframe: "30m", role: "structure", available: true, bias: "Bullish", trend: "", latestEvent: "", rsi14: 55, momentumLabel: "Bullish", lastClose: 100, lastBarTime: null, provider: "Binance" },
    { timeframe: "15m", role: "structure", available: true, bias: "Bearish", trend: "", latestEvent: "", rsi14: 45, momentumLabel: "Bearish", lastClose: 100, lastBarTime: null, provider: "Binance" },
    { timeframe: "1m", role: "entry", available: true, bias: "Bearish", trend: "", latestEvent: "", rsi14: 40, momentumLabel: "Bearish", lastClose: 100, lastBarTime: null, provider: "Binance" },
  ];
  const res = computeMultiTimeframeBias(snaps);
  assert.equal(res.htfBias, "Bullish");
  assert.equal(res.overallBias, "Bullish");
  assert.ok(res.score > 40);
});

test("bullish 9-step scalping setup approves BUY only when all conditions pass", () => {
  const result = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.4),
    detections: makeBaseDetections(),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: 4.5,
    config: DEFAULT_SCALPING_CONFIG,
  });

  assert.equal(result.ready, true);
  assert.equal(result.direction, "BUY");
  assert.ok(result.stopLoss !== null && result.entryPrice !== null && result.stopLoss < result.entryPrice);
  assert.ok(result.takeProfit !== null && result.entryPrice !== null && result.takeProfit > result.entryPrice);
  assert.ok((result.riskRewardRatio ?? 0) >= DEFAULT_SCALPING_CONFIG.minRiskReward);
  assert.equal(result.missingConditions.length, 0);
  assert.ok(result.dedupeKey);
});

test("missing liquidity sweep blocks trade rather than forcing entry", () => {
  const result = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.4),
    detections: makeBaseDetections({ liquiditySweeps: [] }),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: 4.0,
    config: DEFAULT_SCALPING_CONFIG,
  });

  assert.equal(result.ready, false);
  assert.equal(result.direction, "NO TRADE");
  assert.ok(result.missingConditions.some((m) => m.includes("liquidity sweep")));
  assert.equal(result.dedupeKey, null);
});

test("excessive spread blocks bearish scalping setup", () => {
  const bearDetections = makeBaseDetections({
    liquiditySweeps: [
      { direction: "bearish", poolKind: "BSL", level: 100.9, date: "2026-12-30 09:10", reason: "BSL sweep" },
    ],
    buySideLiquidity: [{ kind: "BSL", price: 100.9, swept: true }],
    sellSideLiquidity: [{ kind: "SSL", price: 96.5, swept: false }],
    bosEvents: [{ direction: "bearish", level: 99.6, date: "2026-12-30 09:15", hasDisplacement: true }],
    chochEvents: [{ direction: "bearish", level: 99.8, date: "2026-12-30 09:14", hasDisplacement: true }],
    orderBlocks: [{ direction: "bearish", low: 100.1, high: 100.5, mitigated: false, reason: "Bear OB" }],
    fvgs: [{ direction: "bearish", low: 99.8, high: 100.2, mitigated: false }],
    displacements: [{ direction: "bearish", atrMultiple: 1.9, bodyRatio: 0.8, date: "2026-12-30 09:14" }],
    premiumDiscount: {
      zone: "Premium",
      rangeHigh: 101,
      rangeLow: 96,
      equilibrium: 98.5,
      inOteZone: true,
    },
    momentum: { rsi14: 40, label: "Bearish", emaFastVsSlow: "EMA20 < EMA50", atr14: 0.6 },
  });

  const result = evaluateScalpingEntrySetup({
    symbol: "EURUSD",
    timeframe: "5m",
    report: makeMinimalReport(99.7),
    detections: bearDetections,
    htfBias: "Bearish",
    overallBias: "Bearish",
    spreadBps: 42, // exceeds max 18 bps
    config: DEFAULT_SCALPING_CONFIG,
  });

  assert.equal(result.ready, false);
  assert.equal(result.direction, "NO TRADE");
  assert.ok(result.missingConditions.some((m) => m.includes("Spread")));
});

test("dedupe key stays identical for minor price jitter on same setup", () => {
  const k1 = buildSignalDedupeKey({
    symbol: "BTC-USDT",
    timeframe: "5m",
    direction: "BUY",
    entryPrice: 95000,
    structureAnchorDate: "2026-12-30 09:14",
  });
  const k2 = buildSignalDedupeKey({
    symbol: "BTC-USDT",
    timeframe: "5m",
    direction: "BUY",
    entryPrice: 95010,
    structureAnchorDate: "2026-12-30 09:50",
  });
  const k3 = buildSignalDedupeKey({
    symbol: "BTC-USDT",
    timeframe: "5m",
    direction: "SELL",
    entryPrice: 95000,
    structureAnchorDate: "2026-12-30 09:14",
  });
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});

test("lifecycle state machine transitions pending -> active -> TP reached and SL reached", () => {
  const base: ScalpingSignalRecord = {
    id: "sig_1",
    dedupeKey: "dk_1",
    symbol: "BTC-USDT",
    direction: "BUY",
    timeframe: "5m",
    entryPrice: 100,
    entryLow: 99.8,
    entryHigh: 100.2,
    stopLoss: 99,
    takeProfit: 102.5,
    takeProfit2: 103.5,
    invalidationLevel: 99,
    riskRewardRatio: 2.5,
    setupName: "Test Setup",
    marketBias: "Bullish",
    htfBias: "Bullish",
    technicalExplanation: "test",
    confidenceScore: 82,
    spreadBps: 3,
    status: "Waiting for entry",
    createdAt: "2026-12-30T10:00:00.000Z",
    updatedAt: "2026-12-30T10:00:00.000Z",
    triggeredAt: null,
    closedAt: null,
    closePrice: null,
    outcomeReason: null,
    realizedRMultiple: null,
    durationMinutes: null,
    provider: "Binance",
    checklist: [],
  };

  // Price touches entry
  const t1 = evaluateSignalLifecycleTick(base, 100.0, {
    nowIso: "2026-12-30T10:05:00.000Z",
  });
  assert.equal(t1.changed, true);
  assert.equal(t1.transition, "activated");
  assert.equal(t1.updated.status, "Active");

  // Price reaches TP
  const t2 = evaluateSignalLifecycleTick(t1.updated, 102.6, {
    nowIso: "2026-12-30T10:25:00.000Z",
  });
  assert.equal(t2.changed, true);
  assert.equal(t2.transition, "tp_reached");
  assert.equal(t2.updated.status, "TP reached");
  assert.equal(t2.updated.realizedRMultiple, 2.5);
  assert.equal(t2.updated.durationMinutes, 20);

  // Separate SL case
  const tSl = evaluateSignalLifecycleTick(t1.updated, 98.9, {
    nowIso: "2026-12-30T10:12:00.000Z",
  });
  assert.equal(tSl.transition, "sl_reached");
  assert.equal(tSl.updated.status, "SL reached");
  assert.equal(tSl.updated.realizedRMultiple, -1);

  // Invalidation before entry
  const tInv = evaluateSignalLifecycleTick(base, 98.9, {
    nowIso: "2026-12-30T10:02:00.000Z",
  });
  assert.equal(tInv.transition, "invalidated");
  assert.equal(tInv.updated.status, "Invalidated");

  // Expiration before entry
  const tExp = evaluateSignalLifecycleTick(base, 100.9, {
    nowIso: "2026-12-30T12:00:00.000Z",
    autoExpireMinutes: 90,
  });
  assert.equal(tExp.transition, "expired");
  assert.equal(tExp.updated.status, "Expired");
});

test("performance stats exclude unconfirmed outcomes from win rate and profit factor", () => {
  const mk = (id: string, status: ScalpingSignalRecord["status"], rr: number, realized: number | null, dur: number | null): ScalpingSignalRecord => ({
    id,
    dedupeKey: id,
    symbol: "BTC-USDT",
    direction: "BUY",
    timeframe: "5m",
    entryPrice: 100,
    entryLow: 99.8,
    entryHigh: 100.2,
    stopLoss: 99,
    takeProfit: 102,
    takeProfit2: null,
    invalidationLevel: 99,
    riskRewardRatio: rr,
    setupName: "Test",
    marketBias: "Bullish",
    htfBias: "Bullish",
    technicalExplanation: "",
    confidenceScore: 80,
    spreadBps: 4,
    status,
    createdAt: "2026-12-30T10:00:00.000Z",
    updatedAt: "2026-12-30T10:00:00.000Z",
    triggeredAt: null,
    closedAt: null,
    closePrice: null,
    outcomeReason: null,
    realizedRMultiple: realized,
    durationMinutes: dur,
    provider: "Binance",
    checklist: [],
  });

  const stats = computeScalpingPerformance([
    mk("1", "TP reached", 2.0, 2.0, 15),
    mk("2", "TP reached", 2.5, 2.5, 25),
    mk("3", "SL reached", 2.0, -1.0, 10),
    mk("4", "Active", 2.0, null, null),
    mk("5", "Waiting for entry", 2.0, null, null),
    mk("6", "Invalidated", 2.0, null, 5),
    mk("7", "Expired", 2.0, null, 90),
  ]);

  assert.equal(stats.totalSignals, 7);
  assert.equal(stats.confirmedOutcomes, 3);
  assert.equal(stats.wins, 2);
  assert.equal(stats.losses, 1);
  assert.equal(stats.winRatePct, 66.7);
  assert.equal(stats.profitFactor, 4.5);
  assert.equal(stats.averageDurationMinutes, 17);
  assert.equal(stats.activeCount, 1);
  assert.equal(stats.pendingCount, 1);
  assert.equal(stats.invalidatedCount, 1);
  assert.equal(stats.expiredCount, 1);
  assert.equal(stats.netRMultiple, 3.5);
});
