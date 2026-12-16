import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSignalDraftFromBrief,
  buildSignalDraftFromIctSetup,
  buildSignalDraftFromScreenshot,
  inferSignalCategory,
} from "./signalExtractor.js";
import type { HybridBrief, IctTradeSetup, ScreenshotAnalysisReport } from "./types.js";

test("inferSignalCategory detects Crypto, Forex, Gold, Indices, Commodities, Bonds, and Stocks", () => {
  assert.equal(inferSignalCategory("XAUUSD"), "Gold");
  assert.equal(inferSignalCategory("EURUSD"), "Forex");
  assert.equal(inferSignalCategory("GBP_JPY"), "Forex");
  assert.equal(inferSignalCategory("NAS100"), "Indices");
  assert.equal(inferSignalCategory("US30"), "Indices");
  assert.equal(inferSignalCategory("USOIL"), "Commodities");
  assert.equal(inferSignalCategory("UKOIL"), "Commodities");
  assert.equal(inferSignalCategory("US10Y"), "Bonds");
  assert.equal(inferSignalCategory("TLT"), "Bonds");
  assert.equal(inferSignalCategory("AAPL"), "Stocks");
  assert.equal(inferSignalCategory("BTCUSDT"), "Crypto");
});

test("buildSignalDraftFromBrief extracts entry, SL, TP1, and ICT evidence cleanly", () => {
  const brief: HybridBrief = {
    symbolAndTimeframe: "XAUUSD — 4h",
    visualBias: { bias: "Bullish", reason: "Clean sweep of Asian low" },
    quantitativeBias: { bias: "Bullish", reason: "EMA bullish alignment" },
    combinedBias: "Bullish",
    higherTimeframeContext: "Daily bullish continuation",
    confidence: "High",
    suggestedAction: "Buy",
    summary: "Gold swept Asian lows into a 4H bullish FVG with displacement.",
    howAnalysisWasDone: ["1. HTF sweep", "2. 4H OB"],
    whyPriceMayMoveThisWay: "Buy-side liquidity rests above 2750.",
    toolsSkillChecklist: {
      marketStructure: "HH/HL",
      institutionalSmc: "4H Bullish OB + FVG",
      technicalIndicators: "RSI 58",
      volumeProfileAndFlow: "OBV rising",
      fibAndMeasurement: "Discount (38%)",
      higherTimeframeAndRisk: "Daily bullish",
    },
    structureAndInstitutionalMap: {
      marketStructure: "Bullish BOS above 2710",
      liquidityAndZones: "Swept 2690 sell-side liquidity into 4H FVG 2695–2702",
      volumeAndTrendStrength: "Expanding bullish volume",
    },
    keyLevels: {
      support: "2695, 2685",
      resistance: "2740, 2755",
      invalidation: "2684.5",
    },
    riskRewardCheck: {
      estimatedRisk: "1.0%",
      estimatedReward: "3.1%",
      ratio: "1:3.1",
      acceptable: true,
    },
    howToPlaceTrade: {
      orderType: "Buy Limit",
      entryZone: "2696 – 2701",
      stopLossOrder: "2684.5",
      takeProfitOrder: "2738",
      takeProfit1: "2720",
      takeProfit2: "2738",
      takeProfit3: "2755",
      positionSizingRule: "1% max risk",
      recommendedUnits: "0.05 lots",
    },
    holdingPeriod: {
      type: "Long-Term Setup",
      approximateDuration: "1-2 days",
      isLongTermSetup: true,
      reasoningAndExample: "Wait for NY session sweep.",
    },
    exitLogic: {
      takeProfitIdea: "Trail above 2738",
      stopInvalidationIdea: "Close below 2684.5",
      timeBasedExit: "Friday close",
    },
    riskNotes: "Respect invalidation.",
    teachingNote: "Wait for price to tap discount FVG.",
  };

  const draft = buildSignalDraftFromBrief(brief);
  assert.equal(draft.symbol, "XAUUSD");
  assert.equal(draft.category, "Gold");
  assert.equal(draft.direction, "BUY");
  assert.equal(draft.entryZone, "2696 – 2701");
  assert.equal(draft.stopLoss, "2684.5");
  assert.equal(draft.takeProfit1, "2720");
  assert.equal(draft.takeProfit2, "2738");
  assert.equal(draft.takeProfit3, "2755");
  assert.equal(draft.estimatedDuration, "1-2 days");
  assert.equal(draft.isLongTermSetup, true);
  assert.equal(draft.wasWaitOrNoTrade, false);
  assert.equal(draft.leverage, undefined);
  assert.equal(draft.breakevenRule, "Move SL to BE @ 2696 – 2701 once TP1 hits");
  assert.equal(draft.capitalAllocationPct, undefined);
  assert.ok(draft.ictSmcEvidence.length >= 2);
});

test("buildSignalDraftFromIctSetup flags NO TRADE setups as caution while deriving bias direction", () => {
  const setup: IctTradeSetup = {
    instrument: "EURUSD",
    timeframe: "1h",
    marketDirection: "Bearish",
    higherTimeframeBias: "Bearish",
    setupType: "Consolidation",
    action: "NO TRADE",
    entryZone: { low: 1.084, high: 1.085, triggerPrice: 1.0845 },
    stopLoss: 1.0875,
    takeProfit1: 1.079,
    takeProfit2: 1.076,
    takeProfit3: 1.0725,
    estimatedDuration: "1–4 hours",
    horizonCategory: "intraday_1_4h",
    isLongTermSetup: false,
    riskRewardRatio: 1.8,
    keyInvalidationLevel: 1.088,
    confidenceScore: 61,
    supportingConcepts: ["Bearish OB"],
    entryConfirmationConditions: ["Wait for 15m CHoCH"],
    reasonsFor: ["HTF bearish"],
    reasonsAgainst: ["R:R below 2.0"],
    positionSizing: null,
    timestamp: new Date().toISOString(),
  };

  const draft = buildSignalDraftFromIctSetup(setup);
  assert.equal(draft.category, "Forex");
  assert.equal(draft.direction, "SELL");
  assert.equal(draft.wasWaitOrNoTrade, true);
  assert.equal(draft.stopLoss, "1.0875");
  assert.equal(draft.takeProfit3, "1.0725");
  assert.equal(draft.estimatedDuration, "1–4 hours");
  assert.equal(draft.isLongTermSetup, false);
  assert.equal(draft.leverage, undefined);
  assert.equal(draft.breakevenRule, "Move SL to BE @ 1.084 – 1.085 once TP1 hits");
  assert.equal(draft.capitalAllocationPct, undefined);
});

test("buildSignalDraftFromScreenshot wraps Chart Vision setup", () => {
  const report = {
    instrument: "BTCUSDT",
    timeframe: "15m",
    setup: {
      instrument: "BTCUSDT",
      timeframe: "15m",
      marketDirection: "Bullish",
      higherTimeframeBias: "Bullish",
      setupType: "FVG Continuation",
      action: "BUY",
      entryZone: { low: 98100, high: 98400 },
      stopLoss: 97400,
      takeProfit1: 99800,
      takeProfit2: 101200,
      takeProfit3: 102400,
      estimatedDuration: "10–30 minutes",
      isLongTermSetup: false,
      riskRewardRatio: "1:2.4",
      keyInvalidationLevel: 97350,
      confidenceScore: 84,
      supportingConcepts: ["15m Bullish FVG"],
      entryConfirmationConditions: ["Hold above 98k"],
      reasonsFor: ["Clean liquidity sweep"],
      reasonsAgainst: [],
      positionSizing: null,
    },
    aiInterpretations: ["Bullish displacement out of discount OB"],
    beginnerSummary: {
      headline: "BTCUSDT 15M Bullish Continuation",
      whatYouSee: "Sweep + FVG",
      whatToDo: "Enter pullback with SL below swing low.",
    },
  } as unknown as ScreenshotAnalysisReport;

  const draft = buildSignalDraftFromScreenshot(report);
  assert.equal(draft.symbol, "BTCUSDT");
  assert.equal(draft.category, "Crypto");
  assert.equal(draft.direction, "BUY");
  assert.equal(draft.takeProfit3, "102400");
  assert.equal(draft.leverage, undefined);
  assert.equal(draft.breakevenRule, undefined);
  assert.equal(draft.capitalAllocationPct, undefined);
  assert.equal(draft.sourceLabel, "Chart Vision AI");
});
