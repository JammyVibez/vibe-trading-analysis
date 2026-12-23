import assert from "node:assert/strict";
import test from "node:test";
import {
  auditLookAheadBias,
  auditNarrativeAgainstLockedMath,
  buildLockedMathContract,
  computeBufferedStopLoss,
  computeEmpiricalSampleGate,
  evaluateCrossMarketConfirmation,
  evaluateMarketRegimeAndSession,
  evaluateNegativeConstraints,
  evaluateSetupFillQuality,
  normalizeStructuredMistakeTag,
  STRUCTURED_MISTAKE_TAGS,
  summarizeFillQualityMetrics,
  type TrackedFillRecord,
} from "./institutionalDiscipline.js";
import type { TradingMemory } from "./journalStore.js";

test("Decouple math from narrative catches directional contradiction, hype promises, and numeric drift", () => {
  const locked = buildLockedMathContract({
    symbol: "XAUUSD",
    timeframe: "15m",
    action: "SELL",
    finalStatus: "QUALIFIED",
    entryLow: 2650,
    entryHigh: 2654,
    rawStopLoss: 2662,
    stopLoss: 2666,
    takeProfit1: 2630,
    takeProfit2: 2618,
    takeProfit3: 2600,
    riskRewardRatio: 2.2,
    compositeScore: 81,
  });
  assert.equal(locked.lockHash.length, 12);

  const badNarrative =
    "Recommend buy right now for guaranteed profit! SL: 2500 TP1: 2900";
  const audit = auditNarrativeAgainstLockedMath(badNarrative, locked);
  assert.equal(audit.decoupled, true);
  assert.equal(audit.passed, false);
  assert.ok(audit.violations.length >= 3);
  assert.match(audit.sanitizedNarrative, /Math Override · Locked Action: SELL/);
  assert.doesNotMatch(audit.sanitizedNarrative, /guaranteed profit/i);

  const clean = auditNarrativeAgainstLockedMath(
    "Bearish liquidity sweep favors SELL thesis toward SL: 2666 and TP1: 2630.",
    locked
  );
  assert.equal(clean.passed, true);
  assert.equal(clean.violations.length, 0);
});

test("Hard market-regime and session filters block weekend FX, ranging chop without sweep, and excessive spread drag", () => {
  // Saturday UTC for Forex -> CLOSED hard block
  const saturday = new Date("2026-12-19T14:00:00Z");
  const wknd = evaluateMarketRegimeAndSession({
    group: "forex",
    lastPrice: 1.085,
    adx: 30,
    ema20: 1.086,
    ema50: 1.084,
    atr: 0.0012,
    spreadPips: 1.2,
    targetPips: 25,
    sessionName: "London",
    nowUtc: saturday,
  });
  assert.equal(wknd.hardBlocked, true);
  assert.equal(wknd.sessionQuality, "CLOSED");
  assert.equal(wknd.allowedPlaybook, "stand_down");

  // Weekday London chop with ADX 14 and no sweep -> hard blocked
  const weekday = new Date("2026-12-16T14:00:00Z");
  const chop = evaluateMarketRegimeAndSession({
    group: "forex",
    lastPrice: 1.085,
    adx: 14,
    ema20: 1.0851,
    ema50: 1.085,
    atr: 0.0015,
    spreadPips: 1.0,
    targetPips: 30,
    sessionName: "London / NY Overlap",
    nowUtc: weekday,
    hasLiquiditySweep: false,
  });
  assert.equal(chop.regime, "ranging_chop");
  assert.equal(chop.hardBlocked, true);

  // Cost > 25% of target -> hard blocked even during strong trend
  const highCost = evaluateMarketRegimeAndSession({
    group: "crypto",
    lastPrice: 95000,
    adx: 34,
    ema20: 95500,
    ema50: 94200,
    atr: 600,
    spreadPips: 4,
    targetPips: 10,
    sessionName: "London / NY Overlap",
    nowUtc: weekday,
  });
  assert.equal(highCost.hardBlocked, true);
  assert.equal(highCost.costToTargetRatioPct, 40);
});

test("ATR stop buffer widens tight structural stops in protective direction", () => {
  const buy = computeBufferedStopLoss({
    action: "BUY",
    entryLow: 1.085,
    entryHigh: 1.086,
    rawStopLoss: 1.0846,
    atr: 0.0015,
    volatileRegime: false,
  });
  assert.ok(buy.bufferedStopLoss !== null && buy.bufferedStopLoss < 1.0846);
  assert.equal(buy.stopTightnessWarning, true);
  assert.equal(buy.bufferAtrMultiple, 0.35);

  const sellVol = computeBufferedStopLoss({
    action: "SELL",
    entryLow: 2650,
    entryHigh: 2652,
    rawStopLoss: 2656,
    atr: 8,
    volatileRegime: true,
  });
  assert.equal(sellVol.bufferAtrMultiple, 0.5);
  assert.ok(sellVol.bufferedStopLoss !== null && sellVol.bufferedStopLoss > 2656);
});

test("Fill-quality tracking classifies filled, missed_ran_away, invalidated_before_fill, and summarizes rates", () => {
  const base: TrackedFillRecord = {
    id: "f1",
    scanId: "s1",
    symbol: "EURUSD",
    timeframe: "15m",
    category: "sniper_entry",
    action: "BUY",
    entryLow: 1.084,
    entryHigh: 1.085,
    stopLoss: 1.082,
    rawStopLoss: 1.0825,
    takeProfit1: 1.089,
    recordedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "pending_limit",
    lastCheckedPrice: 1.086,
    slippagePips: null,
    outcomeNote: "",
  };

  assert.equal(evaluateSetupFillQuality(base, 1.0845, 0.0001).status, "filled");
  assert.equal(evaluateSetupFillQuality(base, 1.0895, 0.0001).status, "missed_ran_away");
  assert.equal(evaluateSetupFillQuality(base, 1.0815, 0.0001).status, "invalidated_before_fill");

  const summary = summarizeFillQualityMetrics([
    { ...base, id: "1", status: "filled", slippagePips: 0.5 },
    { ...base, id: "2", status: "missed_ran_away" },
    { ...base, id: "3", status: "missed_ran_away" },
    { ...base, id: "4", status: "missed_ran_away" },
    { ...base, id: "5", status: "invalidated_before_fill" },
  ]);
  assert.equal(summary.resolvedCount, 5);
  assert.equal(summary.fillRatePct, 20);
  assert.equal(summary.missRatePct, 60);
  assert.ok(summary.warning && /missed-fill rate/i.test(summary.warning));
});

test("Structured mistake negative constraints normalize legacy tags and hard-block repeat errors", () => {
  assert.equal(STRUCTURED_MISTAKE_TAGS.length, 10);
  assert.equal(normalizeStructuredMistakeTag("news_volatility_trap"), "news_spike");
  assert.equal(normalizeStructuredMistakeTag("against_htf_bias"), "counter_htf");

  const memories: TradingMemory[] = [
    {
      id: "m1",
      symbol: "XAUUSD",
      timeframe: "15m",
      category: "mistake_lesson",
      title: "Lost during CPI spike",
      lesson: "Stand down on news spikes.",
      mistakeTag: "news_volatility_trap",
      sourceType: "manual",
      importance: 5,
      createdAt: new Date().toISOString(),
    },
    {
      id: "m2",
      symbol: "GLOBAL",
      timeframe: "15m",
      category: "mistake_lesson",
      title: "Avoid counter HTF",
      lesson: "Respect HTF bias.",
      mistakeTag: "counter_htf",
      sourceType: "manual",
      importance: 4,
      createdAt: new Date().toISOString(),
    },
  ];

  const evalRes = evaluateNegativeConstraints(memories, {
    symbol: "XAUUSD",
    direction: "Bullish",
    htfBias: "Bearish",
    macroCautionActive: true,
  });
  assert.ok(evalRes.matchedTags.includes("news_spike"));
  assert.ok(evalRes.matchedTags.includes("counter_htf"));
  assert.equal(evalRes.hardBlock, true);
  assert.ok(evalRes.penaltyPoints >= 18);
});

test("Cross-market confirmation detects DXY/US10Y/VIX support vs divergence", () => {
  const anchors = [
    { ticker: "TVC:DXY", label: "DXY", close: 106.5, changePct: 0.65, recommendScore: 0.6, available: true },
    { ticker: "TVC:US10Y", label: "US10Y", close: 4.55, changePct: 1.2, recommendScore: 0.5, available: true },
    { ticker: "TVC:VIX", label: "VIX", close: 26.5, changePct: 8.0, recommendScore: 0.4, available: true },
    { ticker: "SP:SPX", label: "SPX", close: 5800, changePct: -0.9, recommendScore: -0.4, available: true },
  ];

  const eurusdBuy = evaluateCrossMarketConfirmation({
    symbol: "EURUSD",
    group: "forex",
    action: "BUY",
    bias: "Bullish",
    anchors,
  });
  assert.equal(eurusdBuy.status, "conflicts");
  assert.ok(eurusdBuy.score <= -25);

  const nas100Sell = evaluateCrossMarketConfirmation({
    symbol: "NAS100",
    group: "indices",
    action: "SELL",
    bias: "Bearish",
    anchors,
  });
  assert.equal(nas100Sell.status, "supports");
  assert.ok(nas100Sell.score >= 25);
});

test("Look-ahead bias guard and empirical sample gate enforce completed candles and Wilson CI", () => {
  const nowMs = Date.parse("2026-12-23T12:00:00Z");
  const badFuture = auditLookAheadBias({
    latestCompletedCandleMs: nowMs + 60_000,
    analysisTimestampMs: nowMs,
    timeframeMinutes: 15,
  });
  assert.equal(badFuture.noFutureBars, false);
  assert.equal(badFuture.passed, false);

  const goodClosed = auditLookAheadBias({
    latestCompletedCandleMs: nowMs - 20 * 60_000,
    analysisTimestampMs: nowMs,
    timeframeMinutes: 15,
  });
  assert.equal(goodClosed.completedCandleOnly, true);
  assert.equal(goodClosed.noFutureBars, true);
  assert.equal(goodClosed.passed, true);

  const smallSample = computeEmpiricalSampleGate({ wins: 8, losses: 2 });
  assert.equal(smallSample.tier, "INSUFFICIENT_SAMPLE");
  assert.equal(smallSample.suppressWinRateClaim, true);
  assert.equal(smallSample.closedTrades, 10);

  const solidSample = computeEmpiricalSampleGate({ wins: 62, losses: 38 });
  assert.equal(solidSample.tier, "STATISTICALLY_MEANINGFUL");
  assert.equal(solidSample.suppressWinRateClaim, false);
  assert.ok(solidSample.wilsonLowPct !== null && solidSample.wilsonLowPct < 62);
  assert.ok(solidSample.wilsonHighPct !== null && solidSample.wilsonHighPct > 62);
});
