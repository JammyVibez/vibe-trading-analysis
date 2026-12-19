import assert from "node:assert/strict";
import test from "node:test";
import { createApiApp } from "../app.js";
import { verifyPreSendAnalysisGate } from "./aiAlertEngine.js";
import {
  calculateDealingZone,
  evaluateShortTermProfitTarget,
  qualifyTradingAnalysis,
  transitionPublicationWorkflowState,
  validateMarketDataQuality,
  validateRiskRewardAndGeometry,
} from "./analysisQualification.js";
import { analyzeConfluence } from "./confluence.js";
import {
  analyzeIctOnBars,
  classifyEvidenceLifecycle,
  detectImbalancesAndDisplacement,
  detectMarketStructure,
} from "./ictEngine.js";
import {
  commitInstrumentAnalysisVersion,
  computeEightFactorOpportunityScore,
  recordIntelligenceAdminDecision,
  type IntelligenceOpportunityItem,
} from "./intelligenceScanner.js";
import type { UserProfile } from "./journalStore.js";
import {
  getInstrumentMarketMetadata,
  normalizeSymbol,
  normalizeTimeframe,
  type OHLCVBar,
} from "./marketData.js";
import {
  createOrDraftAdminSignal,
  evaluatePublishedSignalsAgainstSnapshot,
  listAdminSignals,
  PublicationRestrictionError,
  transitionAdminSignalWorkflow,
  updateAdminSignal,
} from "./platformStore.js";

function makeSyntheticBars(params: {
  count: number;
  intervalMs: number;
  endTimeMs: number;
  startPrice?: number;
  step?: number;
}): OHLCVBar[] {
  const {
    count,
    intervalMs,
    endTimeMs,
    startPrice = 100,
    step = 0.4,
  } = params;
  const bars: OHLCVBar[] = [];
  const startTime = endTimeMs - (count - 1) * intervalMs;
  for (let i = 0; i < count; i++) {
    const t = startTime + i * intervalMs;
    const wave = Math.sin(i / 4) * 0.4;
    const base = startPrice + i * step + wave;
    const open = Number((base - 0.18).toFixed(4));
    const close = Number((base + 0.22).toFixed(4));
    const high = Number((Math.max(open, close) + 0.42).toFixed(4));
    const low = Number((Math.min(open, close) - 0.42).toFixed(4));
    bars.push({
      time: t,
      date: new Date(t).toISOString(),
      open,
      high,
      low,
      close,
      volume: 1500 + (i % 7) * 140,
    });
  }
  return bars;
}

function makeGoodQuality(timeframe = "15m", barsCount = 64, endTimeMs = Date.UTC(2026, 11, 15, 12, 0, 0)) {
  const intervalMs = timeframe === "1m" ? 60_000 : timeframe === "3m" ? 180_000 : 900_000;
  const bars = makeSyntheticBars({ count: barsCount, intervalMs, endTimeMs });
  const htfBars = makeSyntheticBars({ count: 60, intervalMs: intervalMs * 4, endTimeMs });
  return validateMarketDataQuality({
    bars,
    timeframe,
    htfBars,
    source: "Historical Fixture",
    referenceNowMs: endTimeMs + 10_000,
  });
}

function makeAdminUserFixture(): UserProfile {
  const now = new Date().toISOString();
  return {
    id: "adm_test_1",
    email: "admin@dpx.test",
    displayName: "Admin Tester",
    handle: "@admintester",
    bio: "",
    avatarColor: "#00D4AA",
    role: "super_admin",
    emailVerified: true,
    onboardingStep: 3,
    learningInterests: [],
    learningGoals: [],
    membershipTier: "premium",
    xpPoints: 0,
    streakDays: 0,
    followedUserIds: [],
    remindedClassIds: [],
    notificationSettings: {
      signals: true,
      community: true,
      academy: true,
      directMessages: true,
      announcements: true,
      emailAlerts: false,
    },
    privacySettings: {
      showProfilePublicly: true,
      allowDirectMessages: true,
      showProgressOnLeaderboard: true,
    },
    experienceLevel: "Intermediate",
    tradingStyle: "Intraday",
    preferredMarkets: ["Crypto", "Forex"],
    preferredPlatform: "TradingView",
    preferredAnalysisMode: "ict_smc",
    defaultRiskPct: 1,
    startingCapitalUsd: 10000,
    accountCurrency: "USD",
    onboardingCompleted: true,
    isBanned: false,
    isMuted: false,
    createdAt: now,
    updatedAt: now,
  };
}

function makeStubOpportunity(overrides: Partial<IntelligenceOpportunityItem> = {}): IntelligenceOpportunityItem {
  const baseDataQuality = makeGoodQuality("15m");
  const dealingZone = calculateDealingZone({
    swingHigh: 100_000,
    swingLow: 90_000,
    currentPrice: 93_000,
    directionBias: "Bullish",
    proposedEntryLow: 92_400,
    proposedEntryHigh: 93_200,
    proposedTriggerPrice: 92_800,
  });
  const baseQual = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 88,
    htfBias: "Bullish",
    timeframe: "15m",
    htfTimeframe: "1h",
    dataQuality: baseDataQuality,
    dealingZone,
    hasStructureEvidence: true,
    structureDescription: "Bullish BOS @ 94,500",
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 92_800,
    entryLow: 92_400,
    entryHigh: 93_200,
    stopLoss: 90_500,
    takeProfit1: 98_500,
    takeProfit2: 100_000,
    takeProfit3: 102_000,
    invalidationLevel: 90_500,
    minDirectionalConfidence: 80,
    minSetupQuality: 80,
  });

  return {
    id: "intel_test_1",
    symbol: "BTCUSDT",
    assetClass: "crypto",
    marketCategoryLabel: "Crypto",
    timeframe: "15m",
    htfTimeframe: "1h",
    provider: "Coinbase Exchange (Live)",
    scannedAt: "2026-12-15T12:00:00.000Z",
    lastPrice: 93_000,
    changePct: 1.4,
    pipSize: 1,
    tickSize: 0.01,
    tradingSession: "24/7 Crypto",
    sessionOpen: true,
    signalLabel: "BUY / LONG",
    action: "BUY",
    bias: "Bullish",
    htfBias: "Bullish",
    finalStatus: baseQual.finalStatus,
    rankCategory: "Highest Quality",
    directionalConfidence: baseQual.directionalConfidence,
    setupQuality: baseQual.setupQuality,
    compositeScore: 89,
    factors: {
      dataReliability: 100,
      directionalConfidence: baseQual.directionalConfidence,
      setupQuality: baseQual.setupQuality,
      mtfAlignment: 100,
      structuralClarity: 92,
      liquidityConditions: 95,
      riskRewardScore: 90,
      supportingEvidence: 85,
      compositeScore: 89,
    },
    scoreFactors: baseQual.scoreFactors,
    snapshot: {
      snapshotId: "snap_v1_aaa",
      instrument: "BTCUSDT",
      timeframe: "15m",
      provider: "Coinbase Exchange (Live)",
      candleStartTimestamp: "2026-12-15T00:00:00.000Z",
      candleEndTimestamp: "2026-12-15T12:00:00.000Z",
      latestCompletedCandleTime: "2026-12-15T11:45:00.000Z",
      latestBarTime: "2026-12-15T12:00:00.000Z",
      includesFormingBar: true,
      barsCount: 64,
      analysisTimestamp: "2026-12-15T12:00:10.000Z",
      dataFreshness: "live",
    },
    setupType: "ICT Liquidity Sweep / Discount FVG",
    entryZoneText: "92,400 – 93,200",
    entryLow: 92_400,
    entryHigh: 93_200,
    triggerPrice: 92_800,
    stopLoss: 90_500,
    takeProfit1: 98_500,
    takeProfit2: 100_000,
    takeProfit3: 102_000,
    riskRewardRatio: 2.48,
    invalidationLevel: 90_500,
    estimatedDuration: "1–3 hours",
    multiTimeframeContext: {
      tiers: [
        { tier: "HTF", timeframe: "4h", bias: "Bullish", trend: "Bullish", zone: "Discount" },
        { tier: "Intermediate", timeframe: "1h", bias: "Bullish", trend: "Bullish", zone: "Discount" },
        { tier: "LTF", timeframe: "15m", bias: "Bullish", trend: "Bullish", zone: "Discount" },
      ],
      agreements: ["3/3 timeframes aligned Bullish"],
      conflicts: [],
      alignedCount: 3,
      totalTiers: 3,
      alignmentLabel: "Aligned (3/3 tiers Bullish)",
    },
    ictSmcSummary: {
      trend: "Bullish (HH/HL)",
      latestEvent: "Bullish BOS @ 94,500",
      currentZone: "Discount",
      proposedZoneLocation: "Discount",
      inOteZone: true,
      equilibrium50: 95_000,
      amdPhase: "Distribution",
      nearestTarget: "BSL @ 100,000",
      activeFvgs: 2,
      activeObs: 1,
      recentSweeps: ["SSL Sweep @ 91,800"],
      supportingConcepts: ["Bullish FVG", "SSL Sweep", "Discount OTE"],
    },
    classicalSummary: {
      ema20: 93_100,
      ema50: 92_200,
      sma200: 90_000,
      rsi14: 52,
      stochRsi: { k: 24, d: 18, signal: "Bullish Crossover from Oversold" },
      macdMomentum: "bullish",
      adx: 28,
      adxRegime: "trending",
      obvTrend: "rising",
      vwap: 92_900,
      channelState: "Rising Channel",
      trendlineBreakout: "Bullish Breakout",
      candlestickPattern: "Bullish Engulfing",
      breakoutRetest: "Retest holding",
      divergenceSummary: "No active divergence",
    },
    dataQuality: baseDataQuality,
    dealingZone,
    institutionalGate: baseQual.institutionalGate,
    publicationEligibility: baseQual.publicationEligibility,
    macroContext: {
      verifiedEvents: [],
      verifiedHeadlines: [],
      highImpactCautionWindow: false,
      cautionReason: null,
      bullishScenario: "Bullish continuation above 92,400",
      bearishScenario: "Invalidated below 90,500",
      neutralScenario: "Consolidation near 95,000",
    },
    aiReasoning: "Deterministic test fixture",
    aiReasoningMode: "deterministic",
    scoringDisclaimer: "Heuristic score",
    ...overrides,
  };
}

test("Scanner 1m / 3m timeframes, metadata specs, and StochRSI classical fields are computed cleanly", () => {
  assert.equal(normalizeTimeframe("1m"), "1m");
  assert.equal(normalizeTimeframe("3m"), "3m");
  const fxMeta = getInstrumentMarketMetadata("EURUSD");
  assert.equal(fxMeta.assetClass, "forex");
  assert.equal(fxMeta.pipSize, 0.0001);

  const endMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const bars = makeSyntheticBars({ count: 70, intervalMs: 60_000, endTimeMs: endMs });
  const report = analyzeConfluence({
    symbol: "BTCUSDT",
    timeframe: "1m",
    bars,
    source: "Historical Fixture",
  });
  assert.ok(report.indicators.stochRsi);
  assert.ok(report.indicators.stochRsi.k >= 0 && report.indicators.stochRsi.k <= 100);
  assert.ok(report.indicators.stochRsi.d >= 0 && report.indicators.stochRsi.d <= 100);
});

test("Acceptance 1: Significant price move produces fresh qualification scores and distinct factor breakdown", () => {
  const dq = makeGoodQuality("15m");
  const zoneDiscount = calculateDealingZone({
    swingHigh: 100_000,
    swingLow: 90_000,
    currentPrice: 92_600,
    directionBias: "Bullish",
    proposedEntryLow: 92_000,
    proposedEntryHigh: 92_800,
    proposedTriggerPrice: 92_400,
  });
  const q1 = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 88,
    htfBias: "Bullish",
    timeframe: "15m",
    htfTimeframe: "1h",
    dataQuality: dq,
    dealingZone: zoneDiscount,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 92_400,
    entryLow: 92_000,
    entryHigh: 92_800,
    stopLoss: 90_400,
    takeProfit1: 98_500,
    takeProfit2: 100_000,
    takeProfit3: 102_000,
    invalidationLevel: 90_400,
    minDirectionalConfidence: 80,
    minSetupQuality: 80,
  });

  // Price rallies sharply into deep Premium (+7% above EQ) -> buying there drops Setup Quality & rejects
  const zonePremiumMove = calculateDealingZone({
    swingHigh: 100_000,
    swingLow: 90_000,
    currentPrice: 99_100,
    directionBias: "Bullish",
    proposedEntryLow: 98_600,
    proposedEntryHigh: 99_200,
    proposedTriggerPrice: 98_900,
  });
  const q2 = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 88,
    htfBias: "Bullish",
    timeframe: "15m",
    htfTimeframe: "1h",
    dataQuality: dq,
    dealingZone: zonePremiumMove,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 98_900,
    entryLow: 98_600,
    entryHigh: 99_200,
    stopLoss: 96_000,
    takeProfit1: 105_000,
    invalidationLevel: 96_000,
    minDirectionalConfidence: 80,
    minSetupQuality: 80,
  });

  assert.equal(q1.finalStatus, "QUALIFIED");
  assert.equal(q2.finalStatus, "REJECTED");
  assert.ok(q1.setupQuality > q2.setupQuality);
  assert.ok(q1.scoreFactors.setupQuality.length >= 6);
  const zoneFactorQ2 = q2.scoreFactors.setupQuality.find((f) => f.id === "dealing_zone");
  assert.equal(zoneFactorQ2?.passed, false);
});

test("Acceptance 2: New BOS formation is classified in newlyDetected and stamped into snapshot metadata", () => {
  const endMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const bars = makeSyntheticBars({ count: 55, intervalMs: 900_000, endTimeMs: endMs, startPrice: 200, step: 0.1 });
  bars[32] = { ...bars[32], open: 204.0, high: 212.0, low: 203.5, close: 210.0 };
  for (let i = 33; i <= 49; i++) {
    bars[i] = { ...bars[i], open: 205.4, high: 208.5, low: 203.0, close: 205.0 };
  }
  bars[53].open = 209.5;
  bars[53].high = 214.2;
  bars[53].low = 209.0;
  bars[53].close = 213.8;
  bars[54].open = 213.8;
  bars[54].high = 215.5;
  bars[54].low = 213.2;
  bars[54].close = 215.0;

  const atrArr = bars.map(() => 1.5);
  const struct = detectMarketStructure(bars, atrArr);
  const bullishBreak = struct.events.find((e) => e.direction === "bullish" && e.idx >= 51);
  assert.ok(bullishBreak, "Expected fresh bullish BOS/MSS within final 3 bars");
  assert.ok(bars.length - 1 - bullishBreak.idx <= 3);

  const lifecycle = classifyEvidenceLifecycle({
    bars,
    events: struct.events,
    sweeps: [],
    fvgs: [],
    ifvgs: [],
    orderBlocks: [],
    breakerBlocks: [],
  });
  assert.ok(
    lifecycle.newlyDetected.some((e) => e.category === "structure" && e.barsAgo <= 3),
    "Fresh BOS must appear in newlyDetected (not historical)"
  );

  const fullReport = analyzeIctOnBars({
    instrument: normalizeSymbol("BTCUSDT"),
    timeframe: "15m",
    source: "Historical Fixture",
    bars,
    htfBars: makeSyntheticBars({ count: 55, intervalMs: 3_600_000, endTimeMs: endMs }),
    referenceNowMs: endMs + 10_000,
  });
  assert.ok(fullReport.snapshot?.snapshotId);
  assert.equal(fullReport.snapshot?.barsCount, bars.length);
  assert.ok(fullReport.evidenceLifecycle);
});

test("Acceptance 3: Mitigated FVG is marked mitigated and isolated from active pools", () => {
  const endMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const bars = makeSyntheticBars({ count: 40, intervalMs: 900_000, endTimeMs: endMs, startPrice: 100, step: 0 });
  bars[28] = { ...bars[28], open: 100, high: 101.0, low: 99.5, close: 100.8 };
  bars[29] = { ...bars[29], open: 101.0, high: 105.0, low: 100.9, close: 104.8 };
  bars[30] = { ...bars[30], open: 104.7, high: 106.0, low: 103.5, close: 105.5 };
  for (let i = 31; i < 40; i++) {
    bars[i] = { ...bars[i], open: 104.8, high: 106.0, low: 103.8, close: 105.2 };
  }
  bars[35] = { ...bars[35], open: 104.0, high: 104.2, low: 101.4, close: 102.8 };

  const imb = detectImbalancesAndDisplacement(bars);
  const gap = imb.fvgs.find((f) => f.direction === "bullish" && f.low >= 100.5 && f.high <= 104.0);
  assert.ok(gap, "Expected bullish FVG to be detected");
  assert.equal(gap.mitigated, true, "FVG filled >=50% without closing below low must be marked mitigated");

  const lifecycle = classifyEvidenceLifecycle({
    bars,
    events: [],
    sweeps: [],
    fvgs: imb.fvgs,
    ifvgs: imb.ifvgs,
    orderBlocks: [],
    breakerBlocks: [],
  });
  assert.ok(lifecycle.mitigatedOrInvalidated.some((e) => e.id === gap.id));
  assert.ok(!lifecycle.currentlyActive.some((e) => e.id === gap.id));
  assert.ok(!lifecycle.newlyDetected.some((e) => e.id === gap.id));
});

test("Acceptance 4: Dealing zone changes invert SELL/BUY gate alignment correctly", () => {
  const zoneBullInPremium = calculateDealingZone({
    swingHigh: 2.0,
    swingLow: 1.0,
    currentPrice: 1.8,
    directionBias: "Bullish",
    proposedEntryLow: 1.75,
    proposedEntryHigh: 1.82,
    proposedTriggerPrice: 1.78,
  });
  assert.equal(zoneBullInPremium.currentPriceLocation, "Premium");
  assert.equal(zoneBullInPremium.proposedZoneLocation, "Premium");
  assert.equal(zoneBullInPremium.zoneAlignedWithDirection, false);

  const zoneSellInPremium = calculateDealingZone({
    swingHigh: 2.0,
    swingLow: 1.0,
    currentPrice: 1.8,
    directionBias: "Bearish",
    proposedEntryLow: 1.75,
    proposedEntryHigh: 1.82,
    proposedTriggerPrice: 1.78,
  });
  assert.equal(zoneSellInPremium.proposedZoneLocation, "Premium");
  assert.equal(zoneSellInPremium.zoneAlignedWithDirection, true);
});

test("Acceptance 5: Risk/Reward below minimum and misordered SELL/BUY targets fail deterministic validation", () => {
  const lowRr = validateRiskRewardAndGeometry({
    direction: "SELL",
    entryPrice: 100,
    entryLow: 99.5,
    entryHigh: 100.5,
    stopLoss: 105,
    takeProfit1: 93, // 7 / 5 = 1.4 < 2.0
    minRiskReward: 2.0,
  });
  assert.equal(lowRr.meetsMinimumRr, false);

  const misorderedSell = validateRiskRewardAndGeometry({
    direction: "SELL",
    entryPrice: 100,
    entryLow: 99.5,
    entryHigh: 100.5,
    stopLoss: 105,
    takeProfit1: 88,
    takeProfit2: 91, // TP2 above TP1 for a SELL is invalid
  });
  assert.equal(misorderedSell.validGeometry, false);
  assert.ok(misorderedSell.errors.some((e) => /TP2/.test(e)));
});

test("Acceptance 6: Stale market data forces DATA_ERROR and blocks signal publication", () => {
  const staleEndMs = Date.UTC(2026, 11, 10, 0, 0, 0);
  const referenceNowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const staleBars = makeSyntheticBars({ count: 60, intervalMs: 900_000, endTimeMs: staleEndMs });
  const dq = validateMarketDataQuality({
    bars: staleBars,
    timeframe: "15m",
    htfBars: staleBars,
    source: "Live Feed",
    referenceNowMs,
  });
  assert.equal(dq.status, "DATA_ERROR");

  const dz = calculateDealingZone({
    swingHigh: 120,
    swingLow: 90,
    currentPrice: 100,
    directionBias: "Bullish",
  });
  const res = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 90,
    htfBias: "Bullish",
    timeframe: "15m",
    htfTimeframe: "1h",
    dataQuality: dq,
    dealingZone: dz,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 98,
    stopLoss: 94,
    takeProfit1: 108,
  });
  assert.equal(res.finalStatus, "DATA_ERROR");
  assert.equal(res.publicationEligibility.canPublishApprovedSignal, false);
});

test("Acceptance 7: Versioning diffs QUALIFIED -> REJECTED setups and computes 8-factor tier cleanly", () => {
  const uniqueSymbol = `SOL_${Date.now().toString(36).toUpperCase()}`;
  const v1Item = makeStubOpportunity({
    id: "intel_v1",
    symbol: uniqueSymbol,
    scannedAt: "2026-12-15T12:00:00.000Z",
    snapshot: {
      snapshotId: "snap_v1_aaa",
      instrument: uniqueSymbol,
      timeframe: "15m",
      provider: "Coinbase Exchange (Live)",
      candleStartTimestamp: "2026-12-15T00:00:00.000Z",
      candleEndTimestamp: "2026-12-15T12:00:00.000Z",
      latestCompletedCandleTime: "2026-12-15T11:45:00.000Z",
      latestBarTime: "2026-12-15T12:00:00.000Z",
      includesFormingBar: true,
      barsCount: 64,
      analysisTimestamp: "2026-12-15T12:00:10.000Z",
      dataFreshness: "live",
    },
  });
  const c1 = commitInstrumentAnalysisVersion(v1Item);
  assert.equal(c1.record.versionNumber, 1);
  assert.equal(c1.item.versionInfo?.statusTransition, "NEW -> QUALIFIED");

  const dq = makeGoodQuality("15m", 64, Date.UTC(2026, 11, 15, 12, 30, 0));
  const v2RejectedDz = calculateDealingZone({
    swingHigh: 100_000,
    swingLow: 90_000,
    currentPrice: 89_500,
    directionBias: "Bearish",
  });
  const v2Item = makeStubOpportunity({
    id: "intel_v2",
    symbol: uniqueSymbol,
    scannedAt: "2026-12-15T12:30:00.000Z",
    lastPrice: 89_500,
    action: "NO TRADE",
    signalLabel: "NO TRADE",
    bias: "Bearish",
    finalStatus: "REJECTED",
    rankCategory: "Rejected",
    directionalConfidence: 42,
    setupQuality: 35,
    snapshot: {
      ...v1Item.snapshot!,
      snapshotId: "snap_v2_bbb",
      analysisTimestamp: "2026-12-15T12:30:00.000Z",
    },
    dealingZone: v2RejectedDz,
    dataQuality: dq,
    institutionalGate: {
      passed: false,
      minDirectionalConfidence: 80,
      minSetupQuality: 80,
      minRiskReward: 2.0,
      passedCriteria: [],
      failedCriteria: ["Price breached invalidation 90,500"],
      mandatoryFailures: ["Price breached invalidation 90,500"],
      confirmationPending: [],
      scoringNote: "Rejected",
    },
  });

  const c2 = commitInstrumentAnalysisVersion(v2Item);
  assert.equal(c2.record.versionNumber, 2);
  assert.equal(c2.item.versionInfo?.previousSetupStillValid, false);
  assert.equal(c2.item.versionInfo?.statusTransition, "QUALIFIED -> REJECTED");
  assert.ok(c2.item.versionInfo?.changedFields.includes("finalStatus"));
  assert.ok(c2.item.versionInfo?.changedFields.includes("snapshotId"));

  const quantReport = analyzeConfluence({
    symbol: "BTCUSDT",
    timeframe: "15m",
    bars: makeSyntheticBars({ count: 50, intervalMs: 900_000, endTimeMs: Date.UTC(2026, 11, 15, 12, 0, 0) }),
    source: "Fixture",
  });

  const eight = computeEightFactorOpportunityScore({
    report: {
      id: "rep",
      createdAt: "",
      symbol: "BTCUSDT",
      timeframe: "15m",
      source: "Live",
      lastPrice: 89500,
      atr14: 400,
      dailyBias: "Bearish",
      weeklyBias: "Bearish",
      htfBias: "Bearish",
      htfTimeframe: "1h",
      marketStructure: { trend: "Bearish (LH/LL)", swings: [], events: [], latestEvent: "Bearish BOS" },
      liquidity: { pools: [], sweeps: [], nearestBsl: null, nearestSsl: null, pdh: null, pdl: null, pwh: null, pwl: null, nearestTarget: "" },
      imbalances: { fvgs: [], ifvgs: [], volumeImbalances: [], displacements: [] },
      institutionalZones: { orderBlocks: [], breakerBlocks: [], mitigationBlocks: [], rejectionBlocks: [] },
      premiumDiscount: {
        dealingRangeHigh: 100000,
        dealingRangeLow: 90000,
        equilibrium50: 95000,
        currentZone: "Discount",
        currentPriceLocation: "Discount",
        proposedZoneLocation: null,
        rangeValid: true,
        inOteZone: false,
        oteLow: 96000,
        oteHigh: 98000,
        oteSweetSpot705: 97050,
        fibLevels: [],
      },
      advanced: { amdPhase: "Unclear", amdDetail: "", judasSwing: "", inducement: "", turtleSoup: "", smtDivergence: null },
      sessions: { currentUtcHour: 12, activeSessions: [], inKillZone: false, windows: [], asianRange: null },
      sequenceSteps: [],
      drawings: [],
      setup: {
        instrument: "BTCUSDT",
        action: "NO TRADE",
        marketDirection: "Bearish",
        higherTimeframeBias: "Bearish",
        setupType: "REJECTED",
        entryZone: { low: 0, high: 0, triggerPrice: null },
        entryConfirmationConditions: [],
        stopLoss: null,
        takeProfit1: null,
        takeProfit2: null,
        takeProfit3: null,
        riskRewardRatio: null,
        estimatedDuration: "No Trade",
        horizonCategory: "no_trade",
        isLongTermSetup: false,
        positionSizing: null,
        keyInvalidationLevel: null,
        supportingConcepts: [],
        reasonsFor: [],
        reasonsAgainst: [],
        confidenceScore: 42,
        directionalConfidence: 42,
        setupQuality: 35,
        timeframe: "15m",
        timestamp: "",
      },
      bars: [],
      quant: quantReport,
      pineScript: "",
      finalStatus: "INVALIDATED",
      directionalConfidence: 42,
      setupQuality: 35,
      dataQuality: dq,
    },
    macroCaution: false,
    minQualificationScore: 80,
  });
  assert.equal(eight.rankCategory, "Rejected");
});

test("Strict workflow state machine, published geometry immutability, and auto-invalidation without silent overwrite", () => {
  const adminUser = makeAdminUserFixture();

  const skipAttempt = transitionPublicationWorkflowState({
    previousState: "DRAFT",
    nextState: "PUBLISHED",
    publicationTrack: "approved_signal",
    analysisStatus: "QUALIFIED",
    canPublishApprovedSignal: true,
  });
  assert.equal(skipAttempt.valid, false);

  const draft = createOrDraftAdminSignal(adminUser, {
    symbol: "ETHUSDT",
    category: "Crypto",
    direction: "BUY",
    timeframe: "15m",
    tier: "premium",
    status: "draft",
    publicationTrack: "approved_signal",
    analysisStatus: "QUALIFIED",
    confidenceScore: 86,
    directionalConfidence: 86,
    setupQuality: 85,
    snapshotId: "snap_eth_1",
    versionNumber: 1,
    previewSummary: "ETH BUY qualified draft",
    entryZone: "3,100 – 3,120",
    stopLoss: "3,040",
    takeProfit1: "3,260",
    riskRewardRatio: "1:2.2",
    invalidationLevel: "3,040",
    marketContext: "Discount FVG",
    educationalExplanation: "Workflow test",
    ictSmcEvidence: ["Bullish BOS", "Discount FVG"],
  });
  assert.equal(draft.workflowState, "DRAFT");

  assert.throws(
    () => transitionAdminSignalWorkflow(adminUser, draft.id, "PUBLISHED"),
    PublicationRestrictionError
  );
  const underReview = transitionAdminSignalWorkflow(adminUser, draft.id, "UNDER_REVIEW");
  assert.equal(underReview.workflowState, "UNDER_REVIEW");
  const approved = transitionAdminSignalWorkflow(adminUser, draft.id, "APPROVED");
  assert.equal(approved.workflowState, "APPROVED");
  const published = transitionAdminSignalWorkflow(adminUser, draft.id, "PUBLISHED");
  assert.equal(published.workflowState, "PUBLISHED");
  assert.ok(published.historicalSnapshotFrozen);

  assert.throws(
    () =>
      updateAdminSignal(adminUser, published.id, {
        entryZone: "2,900",
        stopLoss: "2,800",
      }),
    PublicationRestrictionError
  );

  const touched = evaluatePublishedSignalsAgainstSnapshot({
    symbol: "ETHUSDT",
    timeframe: "15m",
    lastPrice: 3010,
    qualificationStatus: "INVALIDATED",
    reason: "ETHUSDT breached invalidation 3,040 on latest snapshot",
  });
  assert.equal(touched.length, 1);

  const afterInvalidation = listAdminSignals(adminUser).find((s) => s.id === published.id);
  assert.ok(afterInvalidation);
  assert.equal(afterInvalidation.outcomeStatus, "INVALIDATED");
  assert.equal(afterInvalidation.workflowState, "INVALIDATED");
  assert.equal(afterInvalidation.entryZone, "3,100 – 3,120");
  assert.equal(afterInvalidation.historicalSnapshotFrozen?.entryZone, "3,100 – 3,120");
});

test("HTTP integration: Intelligence Desk & Signal Transition endpoints enforce auth and workflow rules", async () => {
  const app = await createApiApp();
  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const unauth = await fetch(`${baseUrl}/api/admin/intelligence/overview`);
    assert.equal(unauth.status, 401);

    const email = `intel_${Date.now()}@dpx.test`;
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: "StrongPassword123!",
        displayName: "Quant Tester",
      }),
    });
    const regJson = (await reg.json()) as { token?: string; user?: { role: string } };
    if (regJson.token && (regJson.user?.role === "super_admin" || regJson.user?.role === "admin")) {
      const headers = {
        "Content-Type": "application/json",
        "X-DPX-Session": regJson.token,
      };
      const ovResp = await fetch(`${baseUrl}/api/admin/intelligence/overview`, { headers });
      assert.equal(ovResp.status, 200);

      const cfgResp = await fetch(`${baseUrl}/api/admin/intelligence/config`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ defaultTimeframe: "3m", minQualificationScore: 80 }),
      });
      assert.equal(cfgResp.status, 200);
      const cfgData = (await cfgResp.json()) as { config: { defaultTimeframe: string } };
      assert.equal(cfgData.config.defaultTimeframe, "3m");

      const rejectedItem = makeStubOpportunity({
        finalStatus: "REJECTED",
        publicationEligibility: {
          canSavePrivateReview: true,
          canPublishEducationalBreakdown: true,
          canPublishApprovedSignal: false,
          allowedTracks: ["private_review", "educational_breakdown"],
          blockedReason: "Setup fails 80/100 gate.",
          blockedReasons: ["Setup fails 80/100 gate."],
        },
      });
      const blockedDecision = await fetch(`${baseUrl}/api/admin/intelligence/decision`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          item: rejectedItem,
          decision: "publish_signal",
        }),
      });
      assert.equal(blockedDecision.status, 422);

      const draftCreate = await fetch(`${baseUrl}/api/admin/signals`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          symbol: "BTCUSDT",
          category: "Crypto",
          direction: "BUY",
          timeframe: "15m",
          tier: "premium",
          status: "draft",
          publicationTrack: "approved_signal",
          analysisStatus: "QUALIFIED",
          confidenceScore: 88,
          directionalConfidence: 88,
          setupQuality: 85,
          previewSummary: "HTTP transition check",
          entryZone: "92,400",
          stopLoss: "90,500",
          takeProfit1: "98,500",
          riskRewardRatio: "1:3.2",
          invalidationLevel: "90,500",
          marketContext: "Test",
          educationalExplanation: "Test",
        }),
      });
      assert.equal(draftCreate.status, 201);
      const { signal: createdSig } = (await draftCreate.json()) as { signal: { id: string } };

      const skipHttp = await fetch(`${baseUrl}/api/admin/signals/${createdSig.id}/transition`, {
        method: "POST",
        headers,
        body: JSON.stringify({ nextState: "PUBLISHED" }),
      });
      assert.equal(skipHttp.status, 422);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Short-Term Profit (20-50 pips) target evaluator distinguishes qualifying FX/Crypto targets from sub-20 pip scalps", () => {
  const fxPass = evaluateShortTermProfitTarget({
    symbol: "EURUSD",
    assetClass: "forex",
    pipSize: 0.0001,
    entryPrice: 1.082,
    takeProfit1: 1.0848, // 28 pips
    atr14: 0.0014,
    timeframe: "15m",
    setupCategory: "short_term_profit",
    neutralMarketAllowed: true,
  });
  assert.equal(fxPass.tp1DistancePips, 28);
  assert.equal(fxPass.meetsMinShortTermProfit, true);
  assert.equal(fxPass.withinShortTermBand, true);

  const fxTooSmall = evaluateShortTermProfitTarget({
    symbol: "EURUSD",
    assetClass: "forex",
    pipSize: 0.0001,
    entryPrice: 1.082,
    takeProfit1: 1.0831, // 11 pips < 20 min
    atr14: 0.0012,
    timeframe: "15m",
    setupCategory: "short_term_profit",
  });
  assert.equal(fxTooSmall.tp1DistancePips, 11);
  assert.equal(fxTooSmall.meetsMinShortTermProfit, false);

  const btcPass = evaluateShortTermProfitTarget({
    symbol: "BTCUSDT",
    assetClass: "crypto",
    pipSize: 1,
    entryPrice: 90_000,
    takeProfit1: 90_450, // 0.50% & 450 ticks
    atr14: 250,
    timeframe: "15m",
    setupCategory: "short_term_profit",
  });
  assert.equal(btcPass.meetsMinShortTermProfit, true);
  assert.equal(btcPass.withinShortTermBand, true);

  const btcTooTiny = evaluateShortTermProfitTarget({
    symbol: "BTCUSDT",
    assetClass: "crypto",
    pipSize: 1,
    entryPrice: 90_000,
    takeProfit1: 90_070, // 0.078% < 0.30% min
    atr14: 250,
    timeframe: "15m",
    setupCategory: "short_term_profit",
  });
  assert.equal(btcTooTiny.meetsMinShortTermProfit, false);
});

test("Short-Term Profit mode qualifies Neutral/range setups with >=20 pips and R:R >= 1.5 while blocking sub-20 pip noise", () => {
  const dq = makeGoodQuality("15m");
  const dz = calculateDealingZone({
    swingHigh: 1.092,
    swingLow: 1.08,
    currentPrice: 1.0824,
    directionBias: "Bullish",
    proposedEntryLow: 1.0816,
    proposedEntryHigh: 1.0826,
    proposedTriggerPrice: 1.082,
  });

  const shortTermTargetOk = evaluateShortTermProfitTarget({
    symbol: "EURUSD",
    assetClass: "forex",
    pipSize: 0.0001,
    entryPrice: 1.082,
    takeProfit1: 1.0852, // 32 pips
    atr14: 0.0014,
    timeframe: "15m",
    setupCategory: "short_term_profit",
    neutralMarketAllowed: true,
  });

  const qualifiedShortTerm = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 78,
    htfBias: "Neutral",
    timeframe: "15m",
    htfTimeframe: "1h",
    dataQuality: dq,
    dealingZone: dz,
    hasStructureEvidence: true,
    structureDescription: "Range Liquidity Sweep + Discount POI",
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 1.082,
    entryLow: 1.0816,
    entryHigh: 1.0826,
    stopLoss: 1.0801, // 19 pips risk
    takeProfit1: 1.0852, // 32 pips reward -> R:R = 1.68 >= 1.5
    takeProfit2: 1.087,
    invalidationLevel: 1.0801,
    minDirectionalConfidence: 72,
    minSetupQuality: 78,
    setupCategory: "short_term_profit",
    shortTermProfit: shortTermTargetOk,
  });

  assert.equal(qualifiedShortTerm.finalStatus, "QUALIFIED");
  assert.equal(qualifiedShortTerm.setupCategory, "short_term_profit");
  assert.equal(qualifiedShortTerm.institutionalGate.minRiskReward, 1.5);
  assert.equal(qualifiedShortTerm.publicationEligibility.canPublishApprovedSignal, true);

  // Now check < 20 pip target fails short-term qualification
  const shortTermTooTight = evaluateShortTermProfitTarget({
    symbol: "EURUSD",
    assetClass: "forex",
    pipSize: 0.0001,
    entryPrice: 1.082,
    takeProfit1: 1.0832, // 12 pips < 20 min
    atr14: 0.0012,
    timeframe: "15m",
    setupCategory: "short_term_profit",
    neutralMarketAllowed: true,
  });
  const rejectedShortTerm = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 80,
    htfBias: "Neutral",
    timeframe: "15m",
    htfTimeframe: "1h",
    dataQuality: dq,
    dealingZone: dz,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 1.082,
    entryLow: 1.0816,
    entryHigh: 1.0826,
    stopLoss: 1.0812,
    takeProfit1: 1.0832, // 1.5:1 RR but only 12 pips
    invalidationLevel: 1.0812,
    minDirectionalConfidence: 72,
    minSetupQuality: 78,
    setupCategory: "short_term_profit",
    shortTermProfit: shortTermTooTight,
  });
  assert.notEqual(rejectedShortTerm.finalStatus, "QUALIFIED");
});

test("analyzeIctOnBars evaluates neutral/range FX snapshots for 20-50 pip Short-Term Profit opportunities", () => {
  const endMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const bars: OHLCVBar[] = [];
  const startTime = endMs - 69 * 900_000;
  // Build flat range between 1.0800 and 1.0920 ending near bottom of range (Discount sweep)
  for (let i = 0; i < 70; i++) {
    const t = startTime + i * 900_000;
    const cycle = Math.sin((i / 69) * Math.PI * 3.8); // oscillates symmetrically, ends near trough
    const mid = 1.086 + cycle * 0.0046;
    const open = Number((mid + (i >= 62 ? 0.0004 : -0.0002)).toFixed(5));
    const close = Number((mid + (i >= 66 ? 0.0003 : -0.0002)).toFixed(5));
    const high = Number((Math.max(open, close) + 0.0009).toFixed(5));
    const low = Number((Math.min(open, close) - (i === 67 ? 0.002 : 0.0009)).toFixed(5));
    bars.push({
      time: t,
      date: new Date(t).toISOString(),
      open,
      high,
      low,
      close,
      volume: 1800 + (i % 5) * 150,
    });
  }
  const htfBars = makeSyntheticBars({
    count: 60,
    intervalMs: 3_600_000,
    endTimeMs: endMs,
    startPrice: 1.086,
    step: 0,
  });

  const report = analyzeIctOnBars({
    instrument: normalizeSymbol("EURUSD"),
    timeframe: "15m",
    source: "Historical Fixture",
    bars,
    htfBars,
    referenceNowMs: endMs + 10_000,
  });

  assert.ok(report.shortTermProfit !== undefined);
  assert.ok(report.setup.setupCategory === "directional_trend" || report.setup.setupCategory === "short_term_profit");
  if (report.setup.action !== "NO TRADE") {
    assert.ok(report.setup.takeProfit1 !== null);
    assert.ok(report.setup.stopLoss !== null);
  }
});

test("Pre-Send Analysis Gate enforces completed snapshot & deterministic verification on both alerts and signal desk", () => {
  const endMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const bars = makeSyntheticBars({ count: 65, intervalMs: 900_000, endTimeMs: endMs, startPrice: 1.08, step: 0.0003 });
  const htfBars = makeSyntheticBars({ count: 60, intervalMs: 3_600_000, endTimeMs: endMs, startPrice: 1.075, step: 0.0004 });
  const report = analyzeIctOnBars({
    instrument: normalizeSymbol("EURUSD"),
    timeframe: "15m",
    source: "Historical Fixture",
    bars,
    htfBars,
    referenceNowMs: endMs + 5_000,
  });

  // Unanalyzed (missing snapshot & institutionalGate) must be blocked before send
  const missingSnapshotGate = verifyPreSendAnalysisGate(
    {
      ...report,
      createdAt: "",
      snapshot: undefined,
      institutionalGate: undefined,
      dealingZone: undefined,
    },
    { action: "BUY", kind: "trade_signal", setupCategory: "short_term_profit" }
  );
  assert.equal(missingSnapshotGate.allowed, false);
  assert.ok(missingSnapshotGate.reasons.length >= 2);

  // Fully analyzed Short-Term Profit report with verified snapshot & >=20 pips passes Pre-Send gate
  const dz = calculateDealingZone({
    swingHigh: 1.092,
    swingLow: 1.08,
    currentPrice: 1.0824,
    directionBias: "Bullish",
    proposedEntryLow: 1.0818,
    proposedEntryHigh: 1.0824,
    proposedTriggerPrice: 1.082,
  });
  const shortTermProfit = evaluateShortTermProfitTarget({
    symbol: "EURUSD",
    assetClass: "forex",
    pipSize: 0.0001,
    entryPrice: 1.082,
    takeProfit1: 1.0854,
    atr14: 0.0014,
    timeframe: "15m",
    setupCategory: "short_term_profit",
    neutralMarketAllowed: true,
  });
  const qual = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 79,
    htfBias: "Neutral",
    timeframe: "15m",
    htfTimeframe: "1h",
    dataQuality: makeGoodQuality("15m"),
    dealingZone: dz,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 1.082,
    entryLow: 1.0818,
    entryHigh: 1.0824,
    stopLoss: 1.08,
    takeProfit1: 1.0854,
    invalidationLevel: 1.08,
    minDirectionalConfidence: 72,
    minSetupQuality: 78,
    setupCategory: "short_term_profit",
    shortTermProfit,
  });
  const verifiedGate = verifyPreSendAnalysisGate(
    {
      ...report,
      lastPrice: 1.0824,
      setupCategory: "short_term_profit",
      shortTermProfit,
      finalStatus: qual.finalStatus,
      institutionalGate: qual.institutionalGate,
      dealingZone: qual.dealingZone,
      dataQuality: qual.dataQuality,
      setup: {
        ...report.setup,
        action: "BUY",
        setupCategory: "short_term_profit",
        shortTermProfit,
        entryZone: { low: 1.0818, high: 1.0824, triggerPrice: 1.082 },
        stopLoss: 1.08,
        takeProfit1: 1.0854,
        takeProfit2: 1.0872,
        takeProfit3: null,
        keyInvalidationLevel: 1.08,
      },
    },
    { action: "BUY", kind: "trade_signal", setupCategory: "short_term_profit" }
  );
  assert.equal(verifiedGate.allowed, true, `Expected pre-send verification pass, got: ${verifiedGate.reasons.join("; ")}`);

  // Intelligence Desk server decision rejects unverified publish_signal AND allows verified qualified short-term profit
  const adminUser = makeAdminUserFixture();
  const unverifiedItem = makeStubOpportunity({
    preSendAnalysisVerified: false,
    preSendAnalysisNote: "Missing analysis",
  });
  assert.throws(
    () =>
      recordIntelligenceAdminDecision({
        actingUser: adminUser,
        scanId: "scan_pre_1",
        item: unverifiedItem,
        decision: "publish_signal",
      }),
    PublicationRestrictionError
  );

  const validShortTermItem = makeStubOpportunity({
    symbol: "EURUSD",
    assetClass: "forex",
    marketCategoryLabel: "Forex",
    bias: "Bullish",
    htfBias: "Neutral",
    setupCategory: "short_term_profit",
    shortTermProfit,
    preSendAnalysisVerified: true,
    entryZoneText: "1.0818 – 1.0824",
    entryLow: 1.0818,
    entryHigh: 1.0824,
    triggerPrice: 1.082,
    stopLoss: 1.08,
    takeProfit1: 1.0854,
    takeProfit2: 1.0872,
    takeProfit3: null,
    invalidationLevel: 1.08,
    riskRewardRatio: 1.7,
    dealingZone: dz,
    institutionalGate: qual.institutionalGate,
    publicationEligibility: qual.publicationEligibility,
    finalStatus: "QUALIFIED",
  });
  const pubResult = recordIntelligenceAdminDecision({
    actingUser: adminUser,
    scanId: "scan_pre_2",
    item: validShortTermItem,
    decision: "publish_signal",
    tier: "premium",
  });
  assert.equal(pubResult.publishedSignal?.symbol, "EURUSD");
  assert.equal(pubResult.publishedSignal?.status, "published");
});

