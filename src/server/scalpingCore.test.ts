import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSignalDedupeKey,
  computeLiveSpread,
  computeMultiTimeframeBias,
  computeScalpingPerformance,
  DEFAULT_SCALPING_CONFIG,
  evaluateScalpingEntrySetup,
  evaluateSignalLifecycleTick,
  evaluateSpreadPolicy,
  formatSpreadBps,
  synchronizeSetupConfidence,
  validateDirectionalEntry,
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

function makeMinimalReport(lastPrice = 100.4, atr14 = 0.6): IctAnalysisReport {
  return {
    lastPrice,
    atr14,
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

test("setup whose stop sits beyond the ATR scalp tolerance fails step 7 as a swing trade", () => {
  const result = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.4, 0.12),
    detections: makeBaseDetections(),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: 4.5,
    config: DEFAULT_SCALPING_CONFIG,
  });

  const step7 = result.checklist[6];
  assert.equal(step7.passed, false);
  assert.match(step7.detail, /scalp tolerance/);
  assert.equal(result.setupConfirmed, false);
  assert.equal(result.entryTriggered, false);
});

test("bullish BUY setup above entry zone is UPCOMING BUY — WAITING FOR RETRACEMENT, not ready/triggered", () => {
  const result = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.4), // above FVG zone 99.8–100.2
    detections: makeBaseDetections(),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: 4.5,
    config: DEFAULT_SCALPING_CONFIG,
  });

  assert.equal(result.setupConfirmed, true);
  assert.equal(result.entryTriggered, false);
  assert.equal(result.ready, false);
  assert.equal(result.direction, "BUY");
  assert.equal(result.orderType, "BUY LIMIT");
  assert.equal(result.entryValidationState, "waiting_for_retracement");
  assert.equal(result.entryStatusLabel, "UPCOMING BUY — WAITING FOR RETRACEMENT");
  assert.equal(result.triggeredPrice, null);
  assert.equal(result.triggeredAt, null);
  assert.ok(result.stopLoss !== null && result.entryPrice !== null && result.stopLoss < result.entryPrice);
  assert.ok(result.takeProfit !== null && result.entryPrice !== null && result.takeProfit > result.entryPrice);
  assert.ok((result.riskRewardRatio ?? 0) >= DEFAULT_SCALPING_CONFIG.minRiskReward);
  assert.ok(result.dedupeKey);
  // Step 9 must remain un-triggered until live price enters the zone
  assert.equal(result.checklist[8].passed, false);
  assert.ok(result.checklist[8].detail.includes("UPCOMING BUY — WAITING FOR RETRACEMENT"));
});

test("bearish SELL setup below entry zone is UPCOMING SELL — WAITING FOR RETRACEMENT", () => {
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
    report: makeMinimalReport(99.5), // below FVG zone 99.8–100.2
    detections: bearDetections,
    htfBias: "Bearish",
    overallBias: "Bearish",
    spreadBps: 5.0,
    config: DEFAULT_SCALPING_CONFIG,
  });

  assert.equal(result.setupConfirmed, true);
  assert.equal(result.entryTriggered, false);
  assert.equal(result.ready, false);
  assert.equal(result.orderType, "SELL LIMIT");
  assert.equal(result.entryStatusLabel, "UPCOMING SELL — WAITING FOR RETRACEMENT");
  assert.equal(result.triggeredPrice, null);
});

test("entry zone reached triggers ONLY when live price is inside zone and spread policy allows", () => {
  const blockedNoSpread = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.0), // inside FVG 99.8–100.2
    detections: makeBaseDetections(),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: null,
    config: { ...DEFAULT_SCALPING_CONFIG, spreadPolicy: "block_when_unavailable" },
  });

  assert.equal(blockedNoSpread.setupConfirmed, true);
  assert.equal(blockedNoSpread.entryTriggered, false);
  assert.equal(blockedNoSpread.ready, false);
  assert.equal(blockedNoSpread.spreadStatus, "unavailable");
  assert.ok(blockedNoSpread.spreadLabel.includes("SPREAD DATA UNAVAILABLE"));
  assert.equal(blockedNoSpread.entryValidationState, "entry_zone_reached");
  assert.equal(blockedNoSpread.checklist[7].passed, false);
  assert.ok(blockedNoSpread.checklist[7].detail.includes("SPREAD DATA UNAVAILABLE"));

  const allowedWithWarning = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.0),
    detections: makeBaseDetections(),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: null,
    config: { ...DEFAULT_SCALPING_CONFIG, spreadPolicy: "allow_with_warning" },
    nowIso: "2026-12-30T10:15:00.000Z",
  });
  assert.equal(allowedWithWarning.entryTriggered, true);
  assert.equal(allowedWithWarning.spreadStatus, "unavailable");
  assert.equal(allowedWithWarning.triggeredPrice, 100.0);
  assert.equal(allowedWithWarning.triggeredAt, "2026-12-30T10:15:00.000Z");

  const triggered = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.05),
    detections: makeBaseDetections(),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: 3.5,
    config: DEFAULT_SCALPING_CONFIG,
    nowIso: "2026-12-30T10:20:00.000Z",
  });
  assert.equal(triggered.entryTriggered, true);
  assert.equal(triggered.ready, true);
  assert.equal(triggered.entryStatusLabel, "ENTRY TRIGGERED");
  assert.equal(triggered.triggeredPrice, 100.05);
  assert.equal(triggered.triggeredAt, "2026-12-30T10:20:00.000Z");
});

test("missed entry detection catches price passing through zone without confirmed trigger", () => {
  const buyMissed = validateDirectionalEntry({
    direction: "BUY",
    setupConfirmed: true,
    entryLow: 99.8,
    entryHigh: 100.2,
    stopLoss: 99.0,
    takeProfit: 102.5,
    invalidationLevel: 99.0,
    currentPrice: 99.5, // already moved below entryLow without trigger
    spreadBps: 3,
    maxSpreadBps: 18,
  });
  assert.equal(buyMissed.state, "missed_entry");
  assert.equal(buyMissed.missedEntry, true);
  assert.equal(buyMissed.executable, false);

  const sellSweepMissed = validateDirectionalEntry({
    direction: "SELL",
    setupConfirmed: true,
    entryLow: 99.8,
    entryHigh: 100.2,
    stopLoss: 101.0,
    takeProfit: 97.5,
    invalidationLevel: 101.0,
    currentPrice: 99.4,
    candleHigh: 100.5, // swept completely past entryHigh
    candleLow: 99.3,
    spreadBps: 3,
    maxSpreadBps: 18,
  });
  assert.equal(sellSweepMissed.state, "missed_entry");
  assert.equal(sellSweepMissed.missedEntry, true);
  assert.equal(sellSweepMissed.executable, false);
});

test("synchronizeSetupConfidence keeps setup card score and Step 9 checklist strictly identical", () => {
  const base = evaluateScalpingEntrySetup({
    symbol: "BTC-USDT",
    timeframe: "5m",
    report: makeMinimalReport(100.4),
    detections: makeBaseDetections(),
    htfBias: "Bullish",
    overallBias: "Bullish",
    spreadBps: 4.0,
    config: DEFAULT_SCALPING_CONFIG,
  });
  const synced = synchronizeSetupConfidence(base, 74, { minConfidence: 70 });
  assert.equal(synced.confidenceScore, 74);
  assert.ok(synced.checklist[8].detail.includes("74% quality"));

  const blockedByMin = synchronizeSetupConfidence(base, 62, { minConfidence: 70 });
  assert.equal(blockedByMin.confidenceScore, 62);
  assert.equal(blockedByMin.setupConfirmed, false);
  assert.equal(blockedByMin.entryTriggered, false);
  assert.equal(blockedByMin.direction, "NO TRADE");
  assert.ok(blockedByMin.checklist[8].detail.includes("62% quality"));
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

  // Price above BUY zone remains Waiting for retracement
  const tWait = evaluateSignalLifecycleTick(base, 100.6, {
    nowIso: "2026-12-30T10:02:00.000Z",
    spreadBps: 3,
  });
  assert.equal(tWait.updated.status, "Waiting for retracement");
  assert.equal(tWait.updated.entryStatusLabel, "UPCOMING BUY — WAITING FOR RETRACEMENT");
  assert.equal(tWait.updated.currentLivePrice, 100.6);
  assert.equal(tWait.updated.triggeredPrice, undefined);

  // Price touches entry with missing spread under block policy -> Entry zone reached, NOT triggered
  const tBlocked = evaluateSignalLifecycleTick(tWait.updated, 100.0, {
    nowIso: "2026-12-30T10:04:00.000Z",
    spreadBps: null,
    spreadPolicy: "block_when_unavailable",
  });
  assert.equal(tBlocked.transition, "zone_reached");
  assert.equal(tBlocked.updated.status, "Entry zone reached");
  assert.equal(tBlocked.updated.spreadStatus, "unavailable");
  assert.equal(tBlocked.updated.triggeredAt, null);

  // Price touches entry with valid spread -> Entry triggered + records triggeredPrice & triggeredAt
  const t1 = evaluateSignalLifecycleTick(tBlocked.updated, 100.02, {
    nowIso: "2026-12-30T10:05:00.000Z",
    spreadBps: 3,
  });
  assert.equal(t1.changed, true);
  assert.equal(t1.transition, "activated");
  assert.equal(t1.updated.status, "Entry triggered");
  assert.equal(t1.updated.triggeredPrice, 100.02);
  assert.equal(t1.updated.triggeredAt, "2026-12-30T10:05:00.000Z");

  // Price reaches TP
  const t2 = evaluateSignalLifecycleTick(t1.updated, 102.6, {
    nowIso: "2026-12-30T10:25:00.000Z",
  });
  assert.equal(t2.changed, true);
  assert.equal(t2.transition, "tp_reached");
  assert.equal(t2.updated.status, "TP reached");
  assert.equal(t2.updated.durationMinutes, 20);

  // Separate SL case
  const tSl = evaluateSignalLifecycleTick(t1.updated, 98.9, {
    nowIso: "2026-12-30T10:12:00.000Z",
  });
  assert.equal(tSl.transition, "sl_reached");
  assert.equal(tSl.updated.status, "SL reached");
  assert.equal(tSl.updated.realizedRMultiple, -1);

  // Structural invalidation while pending
  const tStruct = evaluateSignalLifecycleTick(base, 100.6, {
    nowIso: "2026-12-30T10:02:00.000Z",
    structureInvalidated: true,
    structureInvalidationReason: "HTF flipped Bearish",
  });
  assert.equal(tStruct.transition, "invalidated");
  assert.equal(tStruct.updated.status, "Invalidated");

  // Invalidation before entry (price breached SL)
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
    mk("4", "Entry triggered", 2.0, null, null),
    mk("5", "Waiting for retracement", 2.0, null, null),
    mk("6", "Entry zone reached", 2.0, null, null),
    mk("7", "Invalidated", 2.0, null, 5),
    mk("8", "Expired", 2.0, null, 90),
  ]);

  assert.equal(stats.totalSignals, 8);
  assert.equal(stats.confirmedOutcomes, 3);
  assert.equal(stats.wins, 2);
  assert.equal(stats.losses, 1);
  assert.equal(stats.winRatePct, 66.7);
  assert.equal(stats.profitFactor, 4.5);
  assert.equal(stats.averageDurationMinutes, 17);
  assert.equal(stats.activeCount, 1);
  assert.equal(stats.pendingCount, 2);
  assert.equal(stats.invalidatedCount, 1);
  assert.equal(stats.expiredCount, 1);
  assert.equal(stats.netRMultiple, 3.5);
});

test("computeLiveSpread keeps sub-basis-point precision on tight books", () => {
  const spread = computeLiveSpread({
    bestBid: 50_000,
    bestAsk: 50_000.01,
  } as never);

  assert.equal(spread.spreadBps, 0.002);
  assert.ok(spread.spreadBps !== null && spread.spreadBps > 0);
});

test("computeLiveSpread falls back to the snapshot spread when bid/ask are missing", () => {
  const spread = computeLiveSpread({ bestBid: null, bestAsk: null, spreadBps: 3.25 } as never);

  assert.equal(spread.bidPrice, null);
  assert.equal(spread.askPrice, null);
  assert.equal(spread.spreadBps, 3.25);
});

test("computeLiveSpread rejects crossed books", () => {
  const spread = computeLiveSpread({ bestBid: 1.2, bestAsk: 1.1 } as never);

  assert.equal(spread.spreadBps, null);
});

test("spread labels do not round a tight book down to zero", () => {
  assert.equal(formatSpreadBps(0.002), "0.002");
  assert.equal(formatSpreadBps(2.4), "2.40");

  const gate = evaluateSpreadPolicy({ spreadBps: 0.002, maxSpreadBps: 18 });
  assert.equal(gate.spreadStatus, "ok");
  assert.match(gate.spreadLabel, /0\.002 bps/);
});
