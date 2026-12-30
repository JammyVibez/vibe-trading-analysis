import test from "node:test";
import assert from "node:assert/strict";
import type { OHLCVBar } from "./marketData";
import type { ScalpingSignalRecord } from "./scalpingCore";
import { runCausalScalpingBacktest } from "./scalpingBacktest";
import {
  calculateScalpPositionSize,
  computeLearningDiagnostics,
  computeSetupQualityAndCalibration,
  evaluateScalpingMarketConditions,
  identifyEntryModel,
} from "./scalpingEngineV2";

function makeSyntheticTrendBars(count: number, startPrice = 100): OHLCVBar[] {
  const bars: OHLCVBar[] = [];
  const baseMs = Date.UTC(2026, 11, 1, 8, 0, 0);
  let p = startPrice;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.45) * 0.6 + (i % 9 === 0 ? -0.9 : 0.12);
    const open = p;
    const close = Number((p + wave).toFixed(4));
    const high = Number((Math.max(open, close) + 0.35).toFixed(4));
    const low = Number((Math.min(open, close) - (i % 9 === 0 ? 1.1 : 0.35)).toFixed(4));
    p = close;
    const t = baseMs + i * 5 * 60_000;
    bars.push({ time: t, date: new Date(t).toISOString(), open, high, low, close, volume: 1000 + i * 5 });
  }
  return bars;
}

function makeSignal(id: string, status: ScalpingSignalRecord["status"], realizedR: number | null): ScalpingSignalRecord {
  return {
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
    riskRewardRatio: 2,
    setupName: "Test",
    entryModel: "sweep_choch_fvg",
    entryModelLabel: "Liquidity Sweep + CHOCH + FVG",
    marketBias: "Bullish",
    htfBias: "Bullish",
    marketRegimeLabel: "Trending Bullish",
    technicalExplanation: "",
    confidenceScore: 80,
    spreadBps: 3,
    status,
    createdAt: "2026-12-30T10:00:00.000Z",
    updatedAt: "2026-12-30T10:00:00.000Z",
    triggeredAt: null,
    closedAt: null,
    closePrice: null,
    outcomeReason: null,
    realizedRMultiple: realizedR,
    durationMinutes: 15,
    provider: "Binance",
    checklist: [],
  };
}

test("backtester is strictly causal (mutating future bars cannot alter earlier entries)", () => {
  const baseBars = makeSyntheticTrendBars(180);
  const mutatedBars = baseBars.map((b, idx) =>
    idx >= 120
      ? { ...b, open: b.open * 2.5, high: b.high * 2.5, low: b.low * 2.5, close: b.close * 2.5 }
      : { ...b }
  );

  const r1 = runCausalScalpingBacktest({ symbol: "BTC-USDT", timeframe: "5m", bars: baseBars, targetRR: 2.0 });
  const r2 = runCausalScalpingBacktest({ symbol: "BTC-USDT", timeframe: "5m", bars: mutatedBars, targetRR: 2.0 });

  // Every trade that exited strictly before bar 120 must be byte-for-byte identical
  const early1 = r1.recentTrades.filter((t) => t.exitIdx < 120);
  const early2 = r2.recentTrades.filter((t) => t.exitIdx < 120);
  assert.deepEqual(early1, early2);
  assert.equal(r1.assumptions.lookAheadProtected, true);
});

test("market condition filter blocks trading on dead volatility, wide spread, and macro event risk", () => {
  const verdict = evaluateScalpingMarketConditions({
    marketIntel: {
      trendState: "consolidation",
      phase: "range",
      volatilityState: "contracted",
      atrRatioVsMedian: 0.45,
      momentumState: "weak",
      breakoutState: "none",
      structuralVsNoise: "ordinary_fluctuation",
      amdPhase: "Accumulation",
      amdDetail: "",
      summary: "",
    },
    regime: {
      regime: "ranging_chop",
      regimeLabel: "Ranging / Chop",
      sessionName: "London",
      sessionQuality: "HIGH",
      lowLiquiditySession: false,
      costToTargetRatioPct: null,
      adx: 12,
      emaSlopePct: 0.01,
      atrPct: 0.08,
      allowedPlaybook: "stand_down",
      hardBlocked: true,
      blockReasons: [],
      warnings: [],
    },
    fundamental: {
      symbol: "EURUSD",
      assetCategory: "Forex",
      relatedCurrencies: ["EUR", "USD"],
      dataFreshness: "live",
      highImpactCautionActive: true,
      highImpactCautionReason: "FOMC Rate Decision in 12m",
      relevantNews: [],
      upcomingOrRecentEvents: [],
      verifiedFactsSummary: [],
      fundamentalInterpretationNote: "",
    },
    spreadBps: 30,
    maxSpreadBps: 18,
    htfBias: "Bullish",
    overallBias: "Bullish",
    counterTrendAllowedWithStrongEvidence: true,
  });

  assert.equal(verdict.favorable, false);
  assert.equal(verdict.verdictLabel, "NO TRADE — MARKET CONDITIONS ARE UNFAVOURABLE");
  assert.ok(verdict.reasons.length >= 3);
  assert.equal(verdict.macroRiskActive, true);
});

test("quality score stays separate from calibrated probability when sample is small", () => {
  const uncal = computeSetupQualityAndCalibration({
    direction: "BUY",
    htfAligned: true,
    counterTrend: false,
    structureConfirmed: true,
    hasDisplacement: true,
    displacementAtrMultiple: 1.7,
    hasSweep: true,
    entryZoneQuality: 85,
    momentumAligned: true,
    volatilityState: "normal",
    spreadBps: 3,
    maxSpreadBps: 18,
    rr: 2.5,
    minRR: 2.0,
    sessionQuality: "HIGH",
    entryModel: "sweep_choch_fvg",
    timeframe: "5m",
    historicalSignals: [makeSignal("1", "TP reached", 2), makeSignal("2", "SL reached", -1)],
  });
  assert.ok(uncal.totalScore >= 85);
  assert.equal(uncal.calibratedProbabilityPct, null);
  assert.equal(uncal.calibratedSampleSize, 2);

  const many = Array.from({ length: 12 }, (_, idx) =>
    makeSignal(`s_${idx}`, idx < 8 ? "TP reached" : "SL reached", idx < 8 ? 2 : -1)
  );
  const cal = computeSetupQualityAndCalibration({
    direction: "BUY",
    htfAligned: true,
    counterTrend: false,
    structureConfirmed: true,
    hasDisplacement: true,
    displacementAtrMultiple: 1.7,
    hasSweep: true,
    entryZoneQuality: 85,
    momentumAligned: true,
    volatilityState: "normal",
    spreadBps: 3,
    maxSpreadBps: 18,
    rr: 2.5,
    minRR: 2.0,
    sessionQuality: "HIGH",
    entryModel: "sweep_choch_fvg",
    timeframe: "5m",
    historicalSignals: many,
  });
  assert.ok(cal.calibratedProbabilityPct !== null);
  assert.equal(cal.calibratedSampleSize, 12);
});

test("controlled learning gate blocks retraining below 30 confirmed outcomes", () => {
  const locked = computeLearningDiagnostics([makeSignal("1", "TP reached", 2), makeSignal("2", "SL reached", -1)]);
  assert.equal(locked.retrainingEligible, false);
  assert.ok(locked.retrainingGateReason.includes("2/30"));

  const ready = computeLearningDiagnostics(
    Array.from({ length: 30 }, (_, idx) =>
      makeSignal(`r_${idx}`, idx % 3 === 0 ? "SL reached" : "TP reached", idx % 3 === 0 ? -1 : 2)
    )
  );
  assert.equal(ready.retrainingEligible, true);
});

test("entry model classifier recognizes institutional models cleanly", () => {
  assert.equal(
    identifyEntryModel({ direction: "BUY", hasSweep: true, hasChoch: true, hasBos: false, hasDisplacement: true, zoneKind: "FVG", inKillZone: true, sweptSessionLevel: true }).model,
    "session_liquidity"
  );
  assert.equal(
    identifyEntryModel({ direction: "BUY", hasSweep: false, hasChoch: false, hasBos: false, hasDisplacement: false, zoneKind: "Breaker Block", inKillZone: false, sweptSessionLevel: false }).model,
    "breaker_retest"
  );
  assert.equal(
    identifyEntryModel({ direction: "BUY", hasSweep: true, hasChoch: true, hasBos: false, hasDisplacement: true, zoneKind: "FVG", inKillZone: false, sweptSessionLevel: false }).model,
    "sweep_choch_fvg"
  );
  assert.equal(
    identifyEntryModel({ direction: "SELL", hasSweep: false, hasChoch: false, hasBos: true, hasDisplacement: false, zoneKind: "Order Block", inKillZone: false, sweptSessionLevel: false }).model,
    "bos_ob_retest"
  );
});

test("position size calculator computes exact risk units and rejects bad input", () => {
  const sz = calculateScalpPositionSize({ accountBalance: 1000, riskPct: 1, entryPrice: 100, stopLoss: 98, spreadBps: 5 });
  assert.ok(sz);
  assert.equal(sz.riskAmount, 10);
  assert.equal(sz.units, 5);
  assert.equal(calculateScalpPositionSize({ accountBalance: -100, riskPct: 1, entryPrice: 100, stopLoss: 98 }), null);
  assert.equal(calculateScalpPositionSize({ accountBalance: 1000, riskPct: 25, entryPrice: 100, stopLoss: 98 }), null);
});
