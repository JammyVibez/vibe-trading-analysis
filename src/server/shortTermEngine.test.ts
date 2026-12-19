import assert from "node:assert/strict";
import test from "node:test";
import type { DataQualityReport } from "./analysisQualification.js";
import type { OHLCVBar } from "./marketData.js";
import {
  buildShortTermAnalysisReport,
  classifySetupQualityScore,
  computeSixDimensionOpportunityScores,
  deriveShortTermFinalVerdict,
  evaluateBalancedDirectionalCase,
  evaluateEconomicEventRisk,
  evaluateEntryPrecision,
  pipsToPrice,
  priceToPips,
  reassessOpportunityAgainstLatest,
  selectRealisticShortTermTarget,
  type ShortTermAnalysisReport,
} from "./shortTermEngine.js";
import {
  aggregatePaperTradingStats,
  calculateWinRateStats,
  evaluateShortTermPerformanceOnBars,
} from "./shortTermEvaluator.js";

function makeHealthyDataQuality(overrides: Partial<DataQualityReport> = {}): DataQualityReport {
  return {
    status: "OK",
    freshness: "live",
    barCount: 200,
    htfBarCount: 120,
    latestBarTimeIso: new Date().toISOString(),
    ageMinutes: 1,
    corruptBarCount: 0,
    nonMonotonicCount: 0,
    incompleteAggregatedBars: 0,
    missingCandleGaps: 0,
    timeframeConsistent: true,
    detectedIntervalMinutes: 15,
    expectedIntervalMinutes: 15,
    isTradableData: true,
    warnings: [],
    errors: [],
    ...overrides,
  };
}

function makeSyntheticBars(count: number, startPrice = 1.1, pipSize = 0.0001): OHLCVBar[] {
  const bars: OHLCVBar[] = [];
  const startMs = Date.UTC(2026, 0, 1, 0, 0, 0);
  let price = startPrice;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.18) * 14 + Math.cos(i * 0.07) * 8;
    const drift = 0.15;
    const open = price;
    const close = Number((startPrice + (wave + i * drift) * pipSize).toFixed(5));
    const high = Number((Math.max(open, close) + 8 * pipSize).toFixed(5));
    const low = Number((Math.min(open, close) - 8 * pipSize).toFixed(5));
    price = close;
    bars.push({
      time: Math.floor((startMs + i * 15 * 60_000) / 1000),
      date: new Date(startMs + i * 15 * 60_000).toISOString(),
      open,
      high,
      low,
      close,
      volume: 1000 + (i % 7) * 150,
    });
  }
  return bars;
}

test("1. Pip conversions are accurate across EURUSD, USDJPY, XAUUSD, and BTCUSDT", () => {
  // EURUSD (0.0001)
  assert.equal(priceToPips(0.0025, 0.0001), 25);
  assert.equal(pipsToPrice(30, 0.0001), 0.003);

  // USDJPY (0.01)
  assert.equal(priceToPips(0.45, 0.01), 45);
  assert.equal(pipsToPrice(20, 0.01), 0.2);

  // XAUUSD (0.1)
  assert.equal(priceToPips(3.5, 0.1), 35);
  assert.equal(pipsToPrice(50, 0.1), 5);

  // BTCUSDT (1)
  assert.equal(priceToPips(70, 1), 70);
  assert.equal(pipsToPrice(60, 1), 60);

  // Safety checks
  assert.equal(priceToPips(Number.NaN, 0.0001), 0);
  assert.equal(pipsToPrice(10, 0), 0);
});

test("2. Entry precision flags entries too far from spot and displaced past TP1 as expired/chasing", () => {
  const farEntry = evaluateEntryPrecision({
    direction: "BUY",
    currentPrice: 1.106,
    entryLow: 1.1,
    entryHigh: 1.1008,
    triggerPrice: 1.1004,
    invalidationLevel: 1.0985,
    takeProfit1: 1.104,
    pipSize: 0.0001,
    atr: 0.0012,
    hasConfirmation: false,
  });

  assert.equal(farEntry.entryState, "EXPIRED_OPPORTUNITY");
  assert.equal(farEntry.chasingDetected, true);
  assert.ok((farEntry.distanceInPips ?? 0) > 40);
  assert.ok(farEntry.entryPrecisionScore < 50);

  // Zone close to current price with confirmation is CURRENT_OPPORTUNITY
  const inZone = evaluateEntryPrecision({
    direction: "BUY",
    currentPrice: 1.1005,
    entryLow: 1.1,
    entryHigh: 1.101,
    triggerPrice: 1.1005,
    invalidationLevel: 1.0985,
    takeProfit1: 1.1045,
    pipSize: 0.0001,
    atr: 0.0015,
    hasConfirmation: true,
  });
  assert.equal(inZone.entryState, "CURRENT_OPPORTUNITY");
  assert.equal(inZone.chasingDetected, false);
  assert.ok(inZone.entryPrecisionScore >= 80);
});

test("3. Realistic target selection blocks 70p on tiny ATR and blocks 10p when costs eat >25%", () => {
  // Tiny volatility blocks 70p target
  const lowVol = selectRealisticShortTermTarget({
    direction: "BUY",
    entryPrice: 1.1,
    stopLoss: 1.0985,
    pipSize: 0.0001,
    atr: 0.0008, // 8 pips ATR
    timeframe: "15m",
    marketSession: "Asia",
    estimatedSpreadPips: 1.0,
    transactionCostPips: 0.2,
    distanceToNextStructurePips: 35,
  });
  const eval70 = lowVol.evaluations.find((e) => e.pips === 70);
  assert.ok(eval70);
  assert.equal(eval70.feasible, false);
  assert.notEqual(lowVol.selectedTargetPips, 70);

  // High spread + transaction cost blocks 10p target (>25% cost drag)
  const highCost = selectRealisticShortTermTarget({
    direction: "BUY",
    entryPrice: 1.1,
    stopLoss: 1.098,
    pipSize: 0.0001,
    atr: 0.0025, // 25 pips ATR
    timeframe: "15m",
    marketSession: "London / New York Overlap",
    estimatedSpreadPips: 2.5,
    transactionCostPips: 1.0, // 3.5p total = 35% of 10p target
    distanceToNextStructurePips: 60,
  });
  const eval10 = highCost.evaluations.find((e) => e.pips === 10);
  assert.ok(eval10);
  assert.equal(eval10.feasible, false);
  assert.ok((eval10.costDragPct ?? 0) > 25);
});

test("4. Contradictory bullish and bearish evidence returns NO VALID SETUP instead of forcing bias", () => {
  const mixed = evaluateBalancedDirectionalCase({
    structureTrend: "Bullish",
    latestEvent: "Bearish CHOCH",
    htfBias: "Bearish",
    currentPrice: 1.101,
    ema20: 1.1005,
    ema50: 1.0998,
    rsi14: 58,
    macdMomentum: "Bearish crossover",
    proposedZoneLocation: "Discount",
    activeBullishFvgs: 2,
    activeBearishFvgs: 2,
    activeBullishObs: 1,
    activeBearishObs: 1,
    bullishSweeps: 2,
    bearishSweeps: 1,
    divergenceSummary: "Bullish divergence",
  });

  assert.equal(mixed.contradictoryEvidence, true);
  assert.ok(
    mixed.conclusion === "NO VALID SETUP" || mixed.conclusion === "NEUTRAL",
    `Expected neutral/no-setup conclusion on contradictory evidence, got ${mixed.conclusion}`
  );
});

test("5. Stale / non-tradable market data penalizes reliability and forces NO VALID SETUP", () => {
  const staleDq = makeHealthyDataQuality({
    freshness: "stale",
    isTradableData: false,
    ageMinutes: 240,
    missingCandleGaps: 6,
    warnings: ["Feed delayed 4 hours"],
  });

  const targetSelection = selectRealisticShortTermTarget({
    direction: "BUY",
    entryPrice: 1.1,
    stopLoss: 1.0985,
    pipSize: 0.0001,
    atr: 0.0018,
    timeframe: "15m",
    marketSession: "London",
  });

  const scores = computeSixDimensionOpportunityScores({
    directionalConfidence: 88,
    setupQuality: 85,
    entryPrecision: 85,
    mtfAlignedCount: 4,
    mtfTotalCount: 5,
    ltfOverrideDetected: false,
    dataQuality: staleDq,
    riskRewardRatio: 2.0,
    targetSelection,
    hasContradiction: false,
  });
  assert.ok(scores.dataReliability <= 40, `Expected penalized dataReliability, got ${scores.dataReliability}`);

  const verdict = deriveShortTermFinalVerdict({
    finalStatus: "DATA_ERROR",
    dataQuality: staleDq,
    dualDirection: {
      bullishEvidence: [],
      bearishEvidence: [],
      bullishStrength: 60,
      bearishStrength: 20,
      edgeDelta: 40,
      dominantStructure: "Bullish",
      contradictoryEvidence: false,
      conclusion: "BUY CANDIDATE",
      rationale: "Bullish bias",
    },
    entryPrecision: evaluateEntryPrecision({
      direction: "BUY",
      currentPrice: 1.1004,
      entryLow: 1.1,
      entryHigh: 1.1008,
      triggerPrice: 1.1004,
      invalidationLevel: 1.0985,
      takeProfit1: 1.1035,
      pipSize: 0.0001,
      atr: 0.0018,
      hasConfirmation: true,
    }),
    scores,
    targetSelection,
    macroRisk: evaluateEconomicEventRisk({
      events: [],
      headlines: [],
      highImpactCautionWindow: false,
    }),
  });
  assert.equal(verdict.verdict, "NO VALID SETUP");
});

test("6. Historical and mitigated structures are separated from active unmitigated structures", () => {
  const bars = makeSyntheticBars(60, 1.1, 0.0001);
  const mockIctReport: any = {
    symbol: "EURUSD",
    timeframe: "15m",
    htfTimeframe: "1h",
    source: "TestFeed",
    bars,
    lastPrice: 1.101,
    atr14: 0.0015,
    htfBias: "Bullish",
    finalStatus: "QUALIFIED",
    dataQuality: makeHealthyDataQuality(),
    dealingZone: {
      relevantSwingHigh: 1.105,
      relevantSwingLow: 1.095,
      equilibrium: 1.1,
      rangeValid: true,
      currentPrice: 1.101,
      currentPriceLocation: "Premium",
      proposedEntryLow: 1.099,
      proposedEntryHigh: 1.1,
      proposedReferencePrice: 1.0995,
      proposedZoneLocation: "Discount",
      oteLow: 1.0979,
      oteHigh: 1.0988,
      oteSweetSpot705: 1.098,
      inOteCurrentPrice: false,
      inOteProposedZone: false,
      zoneAlignedWithDirection: true,
      notes: ["Valid dealing range."],
    },
    directionalConfidence: 78,
    setupQuality: 76,
    marketStructure: {
      trend: "Bullish",
      latestEvent: "Bullish BOS",
      events: [
        { type: "BOS", direction: "bullish", price: 1.1005, date: bars[55].date, index: 55 },
      ],
      swings: [],
    },
    imbalances: {
      fvgs: [
        {
          id: "fvg-active",
          direction: "bullish",
          top: 1.1002,
          bottom: 1.0995,
          mitigated: false,
          date: bars[56].date,
          barIndex: 56,
        },
        {
          id: "fvg-mitigated",
          direction: "bearish",
          top: 1.103,
          bottom: 1.102,
          mitigated: true,
          date: bars[20].date,
          barIndex: 20,
        },
      ],
      displacements: [],
    },
    institutionalZones: {
      orderBlocks: [
        {
          id: "ob-active",
          direction: "bullish",
          high: 1.0998,
          low: 1.099,
          mitigated: false,
          date: bars[54].date,
          barIndex: 54,
        },
        {
          id: "ob-mitigated",
          direction: "bearish",
          high: 1.104,
          low: 1.1032,
          mitigated: true,
          date: bars[15].date,
          barIndex: 15,
        },
      ],
    },
    liquidity: {
      pools: [],
      sweeps: [],
      nearestTarget: "1.1050 Buy-side Liquidity",
    },
    advanced: {
      amdPhase: "Expansion",
    },
    evidenceLifecycle: {
      newlyDetected: [{ id: "e1", label: "Fresh Bullish BOS", barsAgo: 2 }],
      currentlyActive: [{ id: "e2", label: "Unmitigated Bullish FVG", barsAgo: 4 }],
      historical: [{ id: "e3", label: "Old Bearish BOS", barsAgo: 42 }],
      mitigatedOrInvalidated: [{ id: "e4", label: "Mitigated Bearish FVG", barsAgo: 35 }],
    },
    setup: {
      action: "BUY",
      bias: "Bullish",
      htfBias: "Bullish",
      entryZone: {
        low: 1.0995,
        high: 1.1005,
        triggerPrice: 1.1,
      },
      entryLow: 1.0995,
      entryHigh: 1.1005,
      entryZoneText: "1.0995 – 1.1005",
      triggerPrice: 1.1,
      stopLoss: 1.098,
      takeProfit1: 1.103,
      takeProfit2: 1.1045,
      takeProfit3: 1.106,
      riskRewardRatio: 1.8,
      keyInvalidationLevel: 1.098,
      estimatedDuration: "1–4 hours",
      supportingConcepts: ["Bullish BOS", "Unmitigated Bullish FVG"],
      entryConfirmationConditions: ["LTF MSS in trade direction"],
      reasonsFor: ["Unmitigated bullish FVG", "HTF aligned bullish"],
      reasonsAgainst: ["Spot currently slightly in premium"],
    },
    quant: {
      indicators: {
        ema20: 1.1005,
        ema50: 1.0995,
        rsi14: 56,
        macd: { momentum: "Bullish expanding" },
        adx14: { adx: 24, regime: "Trending" },
      },
      classical: {
        divergences: { summary: "None" },
      },
    },
    multiTimeframeContext: {
      tiers: [{ tier: "HTF", timeframe: "1h", bias: "Bullish", trend: "Bullish", zone: "Discount" }],
      agreements: [],
      conflicts: [],
      alignedCount: 1,
      totalTiers: 1,
      alignmentLabel: "Aligned",
    },
  };

  const report = buildShortTermAnalysisReport({
    report: mockIctReport,
    assetClass: "forex",
    pipSize: 0.0001,
    marketSession: "London",
    sessionOpen: true,
    macroEvents: [],
    macroHeadlines: [],
    highImpactCautionWindow: false,
  });

  assert.ok(report.marketStructure.mitigatedOrBrokenCount >= 2);
  assert.ok(report.marketStructure.historicalStructure.length >= 1);
  assert.ok(report.marketStructure.currentStructure.length >= 1);
  assert.ok(
    report.marketStructure.historicalStructure.some((h) => h.toLowerCase().includes("old") || h.toLowerCase().includes("mitigated"))
  );
});

test("7. Invalidated opportunities are flagged and reassessment marks original invalid", () => {
  const invalidatedEntry = evaluateEntryPrecision({
    direction: "BUY",
    currentPrice: 1.0975, // Below invalidation 1.0980
    entryLow: 1.0995,
    entryHigh: 1.1005,
    triggerPrice: 1.1,
    invalidationLevel: 1.098,
    takeProfit1: 1.103,
    pipSize: 0.0001,
    atr: 0.0015,
    hasConfirmation: false,
  });
  assert.equal(invalidatedEntry.entryState, "INVALIDATED_SETUP");
  assert.equal(invalidatedEntry.entryPrecisionScore, 0);

  const baseScores = classifySetupQualityScore(82);
  const original: ShortTermAnalysisReport = {
    version: "dpx-short-term-v1",
    marketInfo: {
      instrument: "EURUSD",
      assetClass: "forex",
      currentPrice: 1.1002,
      dataSource: "TestFeed",
      lastCandleTimestamp: "2026-01-01T10:00:00.000Z",
      analysisTimeframe: "15m",
      marketSession: "London",
      sessionOpen: true,
      candleGapCount: 0,
      isDelayed: false,
      feedFreshness: "live",
    },
    marketStructure: {
      overallCondition: "Bullish",
      historicalStructure: [],
      currentStructure: ["Active Bullish BOS"],
      importantLiquidityLevels: [],
      supportResistanceLevels: [],
      ictSmcObservations: [],
      mitigatedOrBrokenCount: 0,
    },
    opportunity: {
      conclusion: "BUY CANDIDATE",
      action: "BUY",
      proposedEntryZone: "1.0995 - 1.1005",
      distanceFromCurrentPrice: 0.0002,
      distanceInPips: 2,
      distanceAtrMultiple: 0.13,
      entryState: "CURRENT_OPPORTUNITY",
      entryStateLabel: "Current Opportunity",
      selectedTargetCategoryPips: 30,
      targetSelection: selectRealisticShortTermTarget({
        direction: "BUY",
        entryPrice: 1.1,
        stopLoss: 1.098,
        pipSize: 0.0001,
        atr: 0.0015,
        timeframe: "15m",
        marketSession: "London",
      }),
      invalidationLevel: 1.098,
      potentialTargets: { tp1: 1.103, tp2: 1.1045, tp3: 1.106 },
      riskRewardRatio: 1.5,
      estimatedDuration: "1-3h",
      requiredConfirmation: [],
      invalidationConditions: ["Break below 1.098"],
    },
    quality: {
      scores: {
        directionalConfidence: 82,
        setupQuality: 80,
        entryPrecision: 86,
        marketStructureAlignment: 80,
        dataReliability: 95,
        riskToRewardSuitability: 78,
        classification: baseScores.classification,
        classificationBand: baseScores.classificationBand,
        disclaimer: "Deterministic educational score.",
      },
      mainSupportingEvidence: ["Bullish BOS"],
      mainOpposingEvidence: [],
    },
    dualDirectionCase: {
      bullishEvidence: [],
      bearishEvidence: [],
      bullishStrength: 70,
      bearishStrength: 25,
      edgeDelta: 45,
      dominantStructure: "Bullish",
      contradictoryEvidence: false,
      conclusion: "BUY CANDIDATE",
      rationale: "Bullish structure.",
    },
    macroEventRisk: {
      detectedCategories: [],
      highImpactRisk: false,
      uncertaintyWarning: null,
      volatilityBias: "normal",
      activeEvents: [],
      guidance: "Normal window.",
    },
    mtfStack: {
      tiers: [],
      alignedCount: 3,
      activeTierCount: 3,
      agreements: [],
      disagreements: [],
      ltfOverrideDetected: false,
      summary: "Aligned",
    },
    finalVerdict: "STRONG CANDIDATE",
    finalVerdictReason: "Aligned bullish setup.",
    educationalNotice: "Educational only.",
  };

  const updated: ShortTermAnalysisReport = {
    ...original,
    marketInfo: { ...original.marketInfo, currentPrice: 1.097 },
    opportunity: {
      ...original.opportunity,
      entryState: "INVALIDATED_SETUP",
      entryStateLabel: "Invalidated Setup",
    },
    finalVerdict: "NO VALID SETUP",
    finalVerdictReason: "Price breached invalidation level 1.098.",
  };

  const diff = reassessOpportunityAgainstLatest({
    originalSnapshotId: "snap-1",
    updatedSnapshotId: "snap-2",
    originalTimestamp: "2026-01-01T10:00:00.000Z",
    updatedTimestamp: "2026-01-01T10:30:00.000Z",
    pipSize: 0.0001,
    original,
    updated,
  });

  assert.equal(diff.originalStillValid, false);
  assert.ok(diff.whatChanged.length > 0);
  assert.equal(diff.updatedEntryState, "INVALIDATED_SETUP");
});

test("8. Win-rate math, zero-trade safety, sample gating (<30), and isolated paper-trading stats", () => {
  // Zero trades safe
  const empty = calculateWinRateStats([]);
  assert.equal(empty.totalObservations, 0);
  assert.equal(empty.measuredWinRatePct, 0);
  assert.equal(empty.insufficientSample, true);

  // Breakevens stay in denominator
  const smallSample = calculateWinRateStats([
    { outcome: "WIN", netPips: 20 },
    { outcome: "WIN", netPips: 20 },
    { outcome: "LOSS", netPips: -15 },
    { outcome: "BREAKEVEN", netPips: 0 },
  ]);
  assert.equal(smallSample.totalObservations, 4);
  assert.equal(smallSample.measuredWinRatePct, 50); // 2 / 4 = 50%
  assert.equal(smallSample.insufficientSample, true);

  // Full evaluation on synthetic bars includes 7 categories (10..70), costs, OOS split, and honest target check
  const bars = makeSyntheticBars(260, 1.1, 0.0001);
  const evalReport = evaluateShortTermPerformanceOnBars({
    symbol: "EURUSD",
    timeframe: "15m",
    source: "SyntheticTest",
    bars,
    pipSize: 0.0001,
    spreadPips: 1.2,
    commissionPips: 0.4,
  });

  assert.equal(evalReport.byTargetCategory.length, 7);
  assert.equal(evalReport.costsModel.totalRoundTurnCostPips, 1.6);
  assert.equal(evalReport.minSampleSizeForClaim, 30);
  assert.equal(evalReport.targetWinRateGoalPct, 70);
  assert.ok(evalReport.overallSummary.honestAssessment.length > 10);

  // Paper trading aggregation stays isolated and marks small samples
  const paper = aggregatePaperTradingStats([
    { symbol: "EURUSD", timeframe: "15m", outcome: "WON", pnlUsd: 120, targetPips: 20 },
    { symbol: "EURUSD", timeframe: "15m", outcome: "LOST", pnlUsd: -80, targetPips: 20 },
    { symbol: "GBPUSD", timeframe: "5m", outcome: "BREAKEVEN", pnlUsd: 0 },
    { symbol: "BTCUSDT", timeframe: "1h", outcome: "OPEN", pnlUsd: 0 }, // Must be ignored
  ]);

  assert.equal(paper.totalCompletedTrades, 3);
  assert.equal(paper.wins, 1);
  assert.equal(paper.losses, 1);
  assert.equal(paper.breakevens, 1);
  assert.equal(paper.measuredWinRatePct, 33.3);
  assert.equal(paper.byInstrument.find((r) => r.groupKey === "EURUSD")?.insufficientSample, true);
});
