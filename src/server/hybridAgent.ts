import { FunctionDeclaration, ThinkingLevel, Type } from "@google/genai";
import {
  calculateDealingZone,
  type DataQualityReport,
  type QualificationEvaluation,
  qualifyTradingAnalysis,
  validateMarketDataQuality,
  validateRiskRewardAndGeometry,
} from "./analysisQualification.js";
import {
  ProviderExecutionMeta,
  runProviderChatWithTools,
  runProviderStructuredJson,
} from "./aiProviders.js";
import {
  type AnnotatedChartBuildResult,
  buildVerifiedAnnotatedChartSvg,
  extractPrimaryNumericPrice,
} from "./annotatedChartBuilder.js";
import { BacktestDirection, BacktestOutput, runLiveBacktest, StrategyId } from "./backtester.js";
import { getExchangeSyncStatus } from "./brokerSync.js";
import { analyzeConfluence, ConfluenceReport } from "./confluence.js";
import {
  formatFundamentalContextForPrompt,
  type FundamentalContextSnapshot,
  getFundamentalContextForSymbol,
} from "./fundamentalContext.js";
import { type IctAnalysisReport, type OHLCVBar, runLiveIctAnalysis } from "./ictEngine.js";
import {
  addMemory,
  buildCrossSessionLearningContext,
  computeJournalStats,
  computeLiveReadiness,
  getCurrentUserProfile,
  getWalletSummary,
  JournalEntry,
  listAgentSessions,
  listJournalEntries,
  listMemories,
  LiveReadinessReport,
  MemoryCategory,
  PaperWalletState,
  PaperWalletTransaction,
  recordWalletTradePnl,
  TradingMemory,
  updateWalletBalance,
} from "./journalStore.js";
import { fetchMarketOHLCV, higherTimeframeOf, normalizeTimeframe, PreferredExchange } from "./marketData.js";
import { AssetWatchlistCategory, scanMarketWatchlist, WatchlistScanItem } from "./marketScanner.js";
import {
  findMatchingMistakeWarnings,
  formatMistakeGuardrailsForPrompt,
  learnFromClosedJournalTrade,
} from "./mistakeLearning.js";
import { checkAllOpenJournalSetups } from "./outcomeTracker.js";

export interface VisionExtraction {
  isClear: boolean;
  clarityIssues: string;
  detectedSymbol: string;
  detectedTimeframe: string;
  visualBias: "Bullish" | "Bearish" | "Neutral";
  visualReason: string;
  visualStructure: string;
  visibleTools: string;
  visibleLevels: string;
}

export interface HybridBrief {
  symbolAndTimeframe: string;
  higherTimeframeContext: string;
  visualBias: { bias: "Bullish" | "Bearish" | "Neutral"; reason: string };
  quantitativeBias: { bias: "Bullish" | "Bearish" | "Neutral"; reason: string };
  combinedBias: "Bullish" | "Bearish" | "Neutral";
  confidence: "Low" | "Medium" | "High";
  suggestedAction: "Buy" | "Sell" | "Wait";
  structureAndInstitutionalMap: {
    marketStructure: string;
    liquidityAndZones: string;
    volumeAndTrendStrength: string;
  };
  toolsSkillChecklist: {
    marketStructure: string;
    institutionalSmc: string;
    technicalIndicators: string;
    volumeProfileAndFlow: string;
    fibAndMeasurement: string;
    higherTimeframeAndRisk: string;
  };
  howAnalysisWasDone: string[];
  whyPriceMayMoveThisWay: string;
  riskRewardCheck: {
    estimatedRisk: string;
    estimatedReward: string;
    ratio: string;
    acceptable: boolean;
  };
  howToPlaceTrade: {
    orderType: string;
    entryZone: string;
    stopLossOrder: string;
    takeProfitOrder: string;
    takeProfit1?: string;
    takeProfit2?: string;
    takeProfit3?: string;
    positionSizingRule: string;
    recommendedUnits: string;
  };
  platformExecutionGuides: {
    metaTrader5: {
      symbolFormat: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    bybit: {
      marketAndMode: string;
      orderType: string;
      quantityAndTpSl: string;
      steps: string[];
    };
    exness: {
      instrumentAndAccount: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    otherApps: {
      universalTicket: string;
      steps: string[];
    };
  };
  holdingPeriod: {
    type: "Scalp" | "Intraday" | "Short-Term" | "Long-Term Setup" | "Swing" | "Position" | "None";
    approximateDuration: string;
    isLongTermSetup?: boolean;
    longTermReason?: string;
    reasoningAndExample: string;
  };
  keyLevels: {
    support: string;
    resistance: string;
    invalidation: string;
  };
  exitLogic: {
    takeProfitIdea: string;
    stopInvalidationIdea: string;
    timeBasedExit: string;
  };
  riskNotes: string;
  teachingNote: string;
  summary: string;
  fundamentalContext?: FundamentalContextSnapshot | null;
  qualification?: QualificationEvaluation;
}

export interface GroundedSource {
  title: string;
  uri: string;
}

const HYBRID_BRIEF_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    symbolAndTimeframe: { type: Type.STRING },
    higherTimeframeContext: { type: Type.STRING },
    visualBias: {
      type: Type.OBJECT,
      properties: {
        bias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        reason: { type: Type.STRING },
      },
      required: ["bias", "reason"],
    },
    quantitativeBias: {
      type: Type.OBJECT,
      properties: {
        bias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        reason: { type: Type.STRING },
      },
      required: ["bias", "reason"],
    },
    combinedBias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
    confidence: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
    suggestedAction: { type: Type.STRING, enum: ["Buy", "Sell", "Wait"] },
    structureAndInstitutionalMap: {
      type: Type.OBJECT,
      properties: {
        marketStructure: { type: Type.STRING },
        liquidityAndZones: { type: Type.STRING },
        volumeAndTrendStrength: { type: Type.STRING },
      },
      required: ["marketStructure", "liquidityAndZones", "volumeAndTrendStrength"],
    },
    toolsSkillChecklist: {
      type: Type.OBJECT,
      properties: {
        marketStructure: { type: Type.STRING },
        institutionalSmc: { type: Type.STRING },
        technicalIndicators: { type: Type.STRING },
        volumeProfileAndFlow: { type: Type.STRING },
        fibAndMeasurement: { type: Type.STRING },
        higherTimeframeAndRisk: { type: Type.STRING },
      },
      required: [
        "marketStructure",
        "institutionalSmc",
        "technicalIndicators",
        "volumeProfileAndFlow",
        "fibAndMeasurement",
        "higherTimeframeAndRisk",
      ],
    },
    howAnalysisWasDone: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    whyPriceMayMoveThisWay: { type: Type.STRING },
    riskRewardCheck: {
      type: Type.OBJECT,
      properties: {
        estimatedRisk: { type: Type.STRING },
        estimatedReward: { type: Type.STRING },
        ratio: { type: Type.STRING },
        acceptable: { type: Type.BOOLEAN },
      },
      required: ["estimatedRisk", "estimatedReward", "ratio", "acceptable"],
    },
    howToPlaceTrade: {
      type: Type.OBJECT,
      properties: {
        orderType: { type: Type.STRING },
        entryZone: { type: Type.STRING },
        stopLossOrder: { type: Type.STRING },
        takeProfitOrder: { type: Type.STRING },
        takeProfit1: { type: Type.STRING },
        takeProfit2: { type: Type.STRING },
        takeProfit3: { type: Type.STRING },
        positionSizingRule: { type: Type.STRING },
        recommendedUnits: { type: Type.STRING },
      },
      required: [
        "orderType",
        "entryZone",
        "stopLossOrder",
        "takeProfitOrder",
        "takeProfit1",
        "takeProfit2",
        "takeProfit3",
        "positionSizingRule",
        "recommendedUnits",
      ],
    },
    platformExecutionGuides: {
      type: Type.OBJECT,
      properties: {
        metaTrader5: {
          type: Type.OBJECT,
          properties: {
            symbolFormat: { type: Type.STRING },
            orderType: { type: Type.STRING },
            lotSizeTip: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["symbolFormat", "orderType", "lotSizeTip", "steps"],
        },
        bybit: {
          type: Type.OBJECT,
          properties: {
            marketAndMode: { type: Type.STRING },
            orderType: { type: Type.STRING },
            quantityAndTpSl: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["marketAndMode", "orderType", "quantityAndTpSl", "steps"],
        },
        exness: {
          type: Type.OBJECT,
          properties: {
            instrumentAndAccount: { type: Type.STRING },
            orderType: { type: Type.STRING },
            lotSizeTip: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["instrumentAndAccount", "orderType", "lotSizeTip", "steps"],
        },
        otherApps: {
          type: Type.OBJECT,
          properties: {
            universalTicket: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["universalTicket", "steps"],
        },
      },
      required: ["metaTrader5", "bybit", "exness", "otherApps"],
    },
    holdingPeriod: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: ["Scalp", "Intraday", "Short-Term", "Long-Term Setup", "Swing", "Position", "None"] },
        approximateDuration: { type: Type.STRING },
        isLongTermSetup: { type: Type.BOOLEAN },
        longTermReason: { type: Type.STRING },
        reasoningAndExample: { type: Type.STRING },
      },
      required: ["type", "approximateDuration", "isLongTermSetup", "longTermReason", "reasoningAndExample"],
    },
    keyLevels: {
      type: Type.OBJECT,
      properties: {
        support: { type: Type.STRING },
        resistance: { type: Type.STRING },
        invalidation: { type: Type.STRING },
      },
      required: ["support", "resistance", "invalidation"],
    },
    exitLogic: {
      type: Type.OBJECT,
      properties: {
        takeProfitIdea: { type: Type.STRING },
        stopInvalidationIdea: { type: Type.STRING },
        timeBasedExit: { type: Type.STRING },
      },
      required: ["takeProfitIdea", "stopInvalidationIdea", "timeBasedExit"],
    },
    riskNotes: { type: Type.STRING },
    teachingNote: { type: Type.STRING },
    summary: { type: Type.STRING },
  },
  required: [
    "symbolAndTimeframe",
    "higherTimeframeContext",
    "visualBias",
    "quantitativeBias",
    "combinedBias",
    "confidence",
    "suggestedAction",
    "structureAndInstitutionalMap",
    "toolsSkillChecklist",
    "howAnalysisWasDone",
    "whyPriceMayMoveThisWay",
    "riskRewardCheck",
    "howToPlaceTrade",
    "platformExecutionGuides",
    "holdingPeriod",
    "keyLevels",
    "exitLogic",
    "riskNotes",
    "teachingNote",
    "summary",
  ],
};

async function extractVisionFromChart(
  imageBase64: string,
  mimeType: string,
  userHint: string
): Promise<{ vision: VisionExtraction; providerMeta: ProviderExecutionMeta }> {
  const { data, providerMeta } = await runProviderStructuredJson<VisionExtraction>({
    label: "Chart Vision Reader",
    systemInstruction:
      "You are a disciplined institutional chart reader. Extract ONLY what is visually present in the screenshot. If Volume Profile, Fixed/Session Volume Profile, Volume Footprint, or TPO are plotted on the chart, note them in visibleTools; otherwise state none.",
    userPrompt: `Inspect this trading chart screenshot carefully. User message: "${userHint || "None"}".
Check clarity first: are candlesticks sharp, is a price axis visible, and can you read the symbol & timeframe (or did the user provide them)?
If blurry, heavily cropped without price axis, or unreadable, set isClear=false and list what is missing in clarityIssues. Never invent numbers.`,
    imageBase64,
    imageMimeType: mimeType,
    thinkingLevel: ThinkingLevel.LOW,
    geminiSchema: {
      type: Type.OBJECT,
      properties: {
        isClear: { type: Type.BOOLEAN },
        clarityIssues: { type: Type.STRING },
        detectedSymbol: { type: Type.STRING },
        detectedTimeframe: { type: Type.STRING },
        visualBias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        visualReason: { type: Type.STRING },
        visualStructure: { type: Type.STRING },
        visibleTools: { type: Type.STRING },
        visibleLevels: { type: Type.STRING },
      },
      required: [
        "isClear",
        "clarityIssues",
        "detectedSymbol",
        "detectedTimeframe",
        "visualBias",
        "visualReason",
        "visualStructure",
        "visibleTools",
        "visibleLevels",
      ],
    },
  });

  return { vision: data, providerMeta };
}

function summarizeQuantForPrompt(quant: ConfluenceReport, htfQuant: ConfluenceReport | null) {
  return {
    chartTimeframe: {
      symbol: quant.symbol,
      timeframe: quant.timeframe,
      source: quant.source,
      lastPrice: quant.lastPrice,
      changePct: quant.changePct,
      quantBias: quant.quantBias,
      pillarVotes: quant.pillarVotes,
      indicators: quant.indicators,
      structure: quant.structure,
      institutional: quant.institutional,
    },
    higherTimeframe: htfQuant
      ? {
          timeframe: htfQuant.timeframe,
          quantBias: htfQuant.quantBias,
          trend: htfQuant.structure.trend,
          lastEvent: htfQuant.structure.lastEvent,
          ema20: htfQuant.indicators.ema20,
          ema50: htfQuant.indicators.ema50,
          rsi14: htfQuant.indicators.rsi14,
          adx14: htfQuant.indicators.adx14,
          pdh: htfQuant.institutional.pdh,
          pdl: htfQuant.institutional.pdl,
          pwh: htfQuant.institutional.pwh,
          pwl: htfQuant.institutional.pwl,
          priceZone: htfQuant.structure.priceZone,
        }
      : null,
  };
}

export async function synthesizeBriefFromQuant(params: {
  resolvedSymbol: string;
  resolvedTf: string;
  quant: ConfluenceReport | null;
  htfQuant: ConfluenceReport | null;
  fundamentalContext?: FundamentalContextSnapshot | null;
  dataError?: string;
  vision?: VisionExtraction | null;
  imageBase64?: string;
  imageMimeType?: string;
  userMessage?: string;
  accountBalance?: number;
  sessionId?: string;
}): Promise<{ brief: HybridBrief; fundamentalContext: FundamentalContextSnapshot | null; providerMeta: ProviderExecutionMeta }> {
  const userProfile = getCurrentUserProfile();
  const riskPct = userProfile?.defaultRiskPct ?? 1.0;
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 100;
  const maxRiskUsd = Number(((accountBalance * riskPct) / 100).toFixed(2));

  const fundamentalContext =
    params.fundamentalContext ??
    (params.resolvedSymbol
      ? await getFundamentalContextForSymbol(params.resolvedSymbol).catch(() => null)
      : null);

  const quantContextText = params.quant
    ? JSON.stringify(summarizeQuantForPrompt(params.quant, params.htfQuant))
    : `LIVE MARKET DATA UNAVAILABLE: ${params.dataError || "Unknown error"}. Do NOT fabricate numbers; set Confidence=Low and SuggestedAction=Wait.`;

  const allMemories = listMemories();
  const mistakeGuardrailsText = formatMistakeGuardrailsForPrompt(allMemories, params.resolvedSymbol);
  const memoryContextText = [
    mistakeGuardrailsText,
    buildCrossSessionLearningContext({
      focusSymbol: params.resolvedSymbol,
      excludeSessionId: params.sessionId,
    }),
  ]
    .filter(Boolean)
    .join("\n\n");

  const fundamentalPromptBlock = fundamentalContext
    ? formatFundamentalContextForPrompt(fundamentalContext)
    : "FUNDAMENTAL & MACRO CONTEXT: Unavailable — cite technical/data limits transparently.";

  const attachRawImage = Boolean(!params.vision && params.imageBase64 && params.imageMimeType);

  const userPrompt = `Setup for DPX trader (${userProfile?.tradingStyle ?? "Intraday"}, ${userProfile?.preferredPlatform ?? "TradingView"}).
Request: ${(params.userMessage || `${params.resolvedSymbol} ${params.resolvedTf}`).slice(0, 600)}
Wallet: $${accountBalance.toFixed(2)} (${riskPct}% max risk = $${maxRiskUsd.toFixed(2)})
Vision: ${
    params.vision
      ? JSON.stringify(params.vision)
      : attachRawImage
        ? "Image attached: inspect candle sharpness, visible price scale, structure (HH/HL/LH/LL, BOS/CHOCH), S/R, and plotted indicators/Volume Profile. If blurry/cropped without price scale, set Confidence=Low, SuggestedAction=Wait, and note in visualBias.reason."
        : "No screenshot uploaded (set Visual Bias=Neutral)."
  }
Live Quant+HTF JSON: ${quantContextText}
${fundamentalPromptBlock}
Memory & Past Mistakes:
${memoryContextText}`;

  const systemInstruction = `You are DPX Trading Signals' Hybrid Technical + Fundamental + Institutional Analyst. Evaluate ALL 6 skill categories plus Macro Fundamentals cleanly:
1. Never invent prices/indicators/news/Footprint/TPO. Separate Verified Market Data from AI Interpretation; never claim scores or probabilities guarantee profits.
2. Anti-Clutter Pillars: Market Structure (S/R, HH/HL/LH/LL, BOS, CHOCH), Institutional SMC (OB, FVG, Liquidity Sweeps, PDH/PDL, PWH/PWL, Premium/Discount), Indicators (EMA 20/50/SMA200, RSI 14, MACD, ADX 14, ATR 14, BB, VWAP, OBV), Volume Profile POC/HVN, Fib (0.382/0.5/0.618/0.786/1.272/1.618, R:R >= 2.0:1), HTF Context, AND Live Macro News/Economic Calendar (CPI, NFP, FOMC, Rate Decisions, GDP — evaluate Actual vs Forecast vs Previous impact).
3. Memory Guardrail: Check Memory & Past Mistakes; if this setup repeats a prior loss/conflict/counter-HTF mistake, call it out in riskNotes & teachingNote and lean Wait.
4. SHORT-TERM PRIORITY & STRICT 80–100% NO-TRADE GATE:
   - Prioritize short-term opportunities targeting 10–30 minutes (5m/15m) or 1–4 hours max (15m/1h preferred; 4h is the upper limit for normal setups).
   - Do NOT default to multi-day Swing/Position trades when clean 15m/1h intraday setups exist.
   - NEVER force short-term setups when market conditions are choppy, overextended, conflicted, or blocked by imminent high-impact macro news — output SuggestedAction="Wait" (NO TRADE) instead of a weak setup!
   - Output SuggestedAction="Buy"/"Sell" ONLY when ALL pillars align (Confidence="High" >=80%, R:R >=2.0:1, ADX>=16, zero Visual/Quant conflict).
5. REQUIRED SETUP STRUCTURE & WALLET SIZING ($${accountBalance.toFixed(2)} · ${riskPct}% = $${maxRiskUsd.toFixed(2)} max risk):
   - Every proposed Buy/Sell setup MUST include: ONE clear Entry (entryZone), ONE clear Stop Loss (stopLossOrder), THREE Take Profit levels (takeProfit1, takeProfit2, takeProfit3 — and summarize them in takeProfitOrder), clear trade direction + timeframe (symbolAndTimeframe), estimated duration (holdingPeriod.approximateDuration), and clear invalidation conditions (keyLevels.invalidation & exitLogic.stopInvalidationIdea).
   - Include fundamental impact context in whyPriceMayMoveThisWay and riskNotes (explicitly stating if macro news is delayed/unavailable or poses event-volatility risk).
   - NEVER propose or recommend automatic leverage multipliers (such as 5x, 10x, or 20x) or prescriptive capital-allocation rules; focus strictly on structural risk management and stop-loss invalidation education.
   - If Wait (NO TRADE): set orderType="NO TRADE — Do NOT place any order right now", takeProfit1/2/3="None", and state what confirmation would invalidate waiting.
   - platformExecutionGuides: concrete educational risk-management steps for metaTrader5, bybit (Spot educational sizing without leverage prescriptions), exness, and otherApps.
6. howAnalysisWasDone: 4-6 concise steps covering live price, HTF structure, indicators, and macro news/calendar checks; whyPriceMayMoveThisWay: causal technical + fundamental market mechanics.
7. LONG-TERM SETUP LABEL (> 4 HOURS):
   - Normal preferred setups take 10–30 min (Scalp) or 1–4 hours max (Short-Term / Intraday) on 15m/1h (max 4h).
   - If a setup is expected to take LONGER than 4 hours (e.g., 6h+, 1d, 1w), you MUST set holdingPeriod.type="Long-Term Setup", holdingPeriod.isLongTermSetup=true, prefix approximateDuration with "Long-Term Setup · ", and explain the expected holding period in holdingPeriod.longTermReason. Otherwise set holdingPeriod.isLongTermSetup=false and holdingPeriod.longTermReason="".`;

  const { data, providerMeta } = await runProviderStructuredJson<HybridBrief>({
    label: "Hybrid brief synthesizer",
    systemInstruction,
    userPrompt,
    geminiSchema: HYBRID_BRIEF_SCHEMA,
    imageBase64: attachRawImage ? params.imageBase64 : undefined,
    imageMimeType: attachRawImage ? params.imageMimeType : undefined,
    thinkingLevel: ThinkingLevel.LOW,
  });

  let guarded = enforceStrictHybridBriefGate(data, params.quant, params.htfQuant, fundamentalContext);
  const alignedFlag =
    guarded.visualBias.bias === "Neutral" ||
    guarded.quantitativeBias.bias === "Neutral" ||
    guarded.visualBias.bias === guarded.quantitativeBias.bias;
  const matchingMistakes = findMatchingMistakeWarnings(allMemories, {
    symbol: params.quant?.symbol || params.resolvedSymbol,
    direction: guarded.combinedBias,
    htfBias: params.htfQuant?.quantBias,
    overextended: params.quant?.indicators.overextended,
    aligned: alignedFlag,
  });
  if (matchingMistakes.length > 0) {
    const mistakeNote = matchingMistakes.join(" ");
    const criticalMistake = matchingMistakes.some((w) =>
      /#(against_htf_bias|visual_quant_conflict|chasing_overextended)/.test(w)
    );
    if (criticalMistake && guarded.suggestedAction !== "Wait") {
      guarded = {
        ...guarded,
        suggestedAction: "Wait",
        confidence: "Low",
        howToPlaceTrade: {
          ...guarded.howToPlaceTrade,
          orderType: "NO TRADE — Blocked by Learned Past Mistake Guardrail",
          takeProfit1: "None",
          takeProfit2: "None",
          takeProfit3: "None",
          recommendedUnits: "0 units (Stand aside — learned guardrail triggered)",
        },
        riskNotes: `${mistakeNote} ${guarded.riskNotes}`.trim(),
        summary: `FIRM NO TRADE — PAST MISTAKE GUARDRAIL: ${mistakeNote}\n\n${guarded.summary}`.trim(),
      };
    } else {
      guarded = {
        ...guarded,
        riskNotes: `${mistakeNote} ${guarded.riskNotes}`.trim(),
      };
    }
  }
  return {
    brief: { ...guarded, fundamentalContext },
    fundamentalContext,
    providerMeta,
  };
}

export function enforceStrictHybridBriefGate(
  brief: HybridBrief,
  quant: ConfluenceReport | null,
  htfQuant: ConfluenceReport | null,
  fundamentalContext?: FundamentalContextSnapshot | null,
  dataQualityOverride?: DataQualityReport
): HybridBrief {
  const reasonsToBlock: string[] = [];

  if (!quant) {
    reasonsToBlock.push("Live quantitative market data was unavailable to verify chart pricing.");
  } else {
    if (quant.quantBias === "Neutral") {
      reasonsToBlock.push("Quantitative multi-pillar bias is Neutral (no decisive directional edge).");
    }
    if (quant.indicators.overextended) {
      reasonsToBlock.push(
        `Price is overextended (${quant.indicators.stretchFromEma20Atr.toFixed(2)}x ATR from EMA20).`
      );
    }
    if (quant.indicators.adx14.adx < 16) {
      reasonsToBlock.push(
        `ADX(14) is ${quant.indicators.adx14.adx} (< 16), confirming low-momentum choppy conditions.`
      );
    }
    if (
      brief.visualBias.bias !== "Neutral" &&
      quant.quantBias !== "Neutral" &&
      brief.visualBias.bias !== quant.quantBias
    ) {
      reasonsToBlock.push(
        `Visual bias (${brief.visualBias.bias}) directly conflicts with Quantitative bias (${quant.quantBias}).`
      );
    }
    if (
      htfQuant &&
      htfQuant.quantBias !== "Neutral" &&
      ((brief.suggestedAction === "Buy" && htfQuant.quantBias === "Bearish") ||
        (brief.suggestedAction === "Sell" && htfQuant.quantBias === "Bullish"))
    ) {
      reasonsToBlock.push(
        `Higher timeframe (${htfQuant.timeframe.toUpperCase()}) is ${htfQuant.quantBias}, opposing the trade direction.`
      );
    }
  }

  if (fundamentalContext?.highImpactCautionActive && fundamentalContext.highImpactCautionReason) {
    reasonsToBlock.push(fundamentalContext.highImpactCautionReason);
  }

  if (brief.combinedBias === "Neutral") {
    reasonsToBlock.push("Combined visual and quantitative bias is Neutral.");
  }
  if (brief.confidence !== "High") {
    reasonsToBlock.push(
      `Conviction is ${brief.confidence} (below strict High 80–100 institutional execution standard).`
    );
  }

  const parsedEntry = extractPrimaryNumericPrice(brief.howToPlaceTrade?.entryZone);
  const parsedSl = extractPrimaryNumericPrice(brief.howToPlaceTrade?.stopLossOrder);
  const parsedTp1 = extractPrimaryNumericPrice(
    brief.howToPlaceTrade?.takeProfit1 || brief.howToPlaceTrade?.takeProfitOrder
  );
  const parsedTp2 = extractPrimaryNumericPrice(brief.howToPlaceTrade?.takeProfit2);
  const parsedTp3 = extractPrimaryNumericPrice(brief.howToPlaceTrade?.takeProfit3);
  const parsedInv = extractPrimaryNumericPrice(brief.keyLevels?.invalidation) ?? parsedSl;

  const activeDir: "BUY" | "SELL" | "NO TRADE" =
    brief.suggestedAction === "Buy" ? "BUY" : brief.suggestedAction === "Sell" ? "SELL" : "NO TRADE";

  const rrValidation =
    activeDir !== "NO TRADE" && parsedEntry && parsedSl && parsedTp1
      ? validateRiskRewardAndGeometry({
          direction: activeDir,
          entryPrice: parsedEntry,
          stopLoss: parsedSl,
          takeProfit1: parsedTp1,
          takeProfit2: parsedTp2,
          takeProfit3: parsedTp3,
          invalidationLevel: parsedInv,
        })
      : null;

  const parsedRrMatch = String(brief.riskRewardCheck?.ratio || "").match(/(\d+(?:\.\d+)?)\s*:/);
  const parsedRr = rrValidation?.riskRewardRatio ?? (parsedRrMatch ? Number(parsedRrMatch[1]) : null);
  if (
    !brief.riskRewardCheck.acceptable ||
    (rrValidation && (!rrValidation.validGeometry || !rrValidation.meetsMinimumRr)) ||
    parsedRr === null ||
    parsedRr < 2.0
  ) {
    reasonsToBlock.push(
      ...(rrValidation && !rrValidation.validGeometry
        ? rrValidation.errors
        : [
            `Risk-to-Reward profile (${parsedRr !== null ? `${parsedRr}:1` : brief.riskRewardCheck?.ratio || "unconfirmed"}) is below the strict 2.0:1 institutional minimum.`,
          ])
    );
  }

  const seriesBars = quant?.seriesForChart ?? [];
  const dq: DataQualityReport =
    dataQualityOverride ??
    (quant
      ? seriesBars.length > 0
        ? validateMarketDataQuality({
            bars: seriesBars.map((s, idx) => ({
              time: Date.now() - (seriesBars.length - 1 - idx) * 3600_000,
              date: s.date,
              open: s.open,
              high: s.high,
              low: s.low,
              close: s.close,
              volume: Math.max(0, s.volume),
            })),
            timeframe: quant.timeframe,
            source: quant.source,
            minBarsRequired: 20,
          })
        : {
            status: quant.barsCount >= 20 ? "OK" : "DATA_ERROR",
            freshness: "historical_fixture",
            barCount: quant.barsCount,
            htfBarCount: htfQuant?.barsCount ?? 0,
            latestBarTimeIso: quant.lastDate || null,
            ageMinutes: null,
            corruptBarCount: 0,
            nonMonotonicCount: 0,
            incompleteAggregatedBars: 0,
            timeframeConsistent: true,
            detectedIntervalMinutes: null,
            expectedIntervalMinutes: 60,
            isTradableData: quant.barsCount >= 20,
            warnings: [],
            errors: quant.barsCount >= 20 ? [] : ["Insufficient OHLCV bars in quantitative report."],
          }
      : {
          status: "DATA_ERROR",
          freshness: "unavailable",
          barCount: 0,
          htfBarCount: 0,
          latestBarTimeIso: null,
          ageMinutes: null,
          corruptBarCount: 0,
          nonMonotonicCount: 0,
          incompleteAggregatedBars: 0,
          timeframeConsistent: false,
          detectedIntervalMinutes: null,
          expectedIntervalMinutes: 60,
          isTradableData: false,
          warnings: [],
          errors: ["Live OHLCV data unavailable."],
        });

  const dz = calculateDealingZone({
    swingHigh: quant?.structure.recentSwingHigh ?? Math.max(parsedEntry ?? 0, parsedTp1 ?? 0, parsedSl ?? 0),
    swingLow: quant?.structure.recentSwingLow ?? Math.min(parsedEntry ?? 0, parsedTp1 ?? 0, parsedSl ?? 0),
    currentPrice: quant?.lastPrice ?? parsedEntry ?? 0,
    directionBias: brief.combinedBias,
    proposedEntryLow: parsedEntry,
    proposedEntryHigh: parsedEntry,
    proposedTriggerPrice: parsedEntry,
  });

  const dirConf =
    brief.confidence === "High" && reasonsToBlock.length === 0
      ? 84
      : brief.confidence === "High"
        ? 80
        : brief.confidence === "Medium"
          ? 62
          : 38;

  const qualification = qualifyTradingAnalysis({
    directionBias: brief.combinedBias,
    proposedDirection: activeDir,
    directionalConfidence: dirConf,
    htfBias: htfQuant?.quantBias ?? "Neutral",
    timeframe: quant?.timeframe ?? "1h",
    htfTimeframe: htfQuant?.timeframe,
    dataQuality: dq,
    dealingZone: dz,
    hasStructureEvidence: Boolean(quant && quant.structure.lastEvent),
    structureDescription: quant?.structure.lastEvent,
    hasFvgOrZoneEvidence: Boolean(
      quant &&
        (quant.institutional.nearestBullishFvg ||
          quant.institutional.nearestBearishFvg ||
          quant.institutional.nearestBullishOb ||
          quant.institutional.nearestBearishOb)
    ),
    hasLiquidityEvidence: Boolean(
      quant &&
        (quant.institutional.liquiditySweep !== "No recent sweep detected" ||
          quant.institutional.pdh !== null ||
          quant.institutional.pdl !== null)
    ),
    entryPrice: parsedEntry,
    stopLoss: parsedSl,
    takeProfit1: parsedTp1,
    takeProfit2: parsedTp2,
    takeProfit3: parsedTp3,
    invalidationLevel: parsedInv,
    methodologyConflictBlocked: reasonsToBlock.some(
      (r) => r.includes("conflicts") || r.includes("opposing") || r.includes("Neutral") || r.includes("ADX") || r.includes("overextended")
    ),
    macroCautionBlocked: Boolean(fundamentalContext?.highImpactCautionActive),
    macroCautionReason: fundamentalContext?.highImpactCautionReason ?? undefined,
  });

  if (reasonsToBlock.length === 0 && qualification.finalStatus === "QUALIFIED" && brief.suggestedAction !== "Wait") {
    const durText = `${brief.holdingPeriod?.approximateDuration || ""} ${brief.holdingPeriod?.type || ""}`.toLowerCase();
    const exceedsFourHours =
      Boolean(brief.holdingPeriod?.isLongTermSetup) ||
      /\b(day|days|week|weeks|swing|position|long[-\s]*term|6h|8h|12h|24h|48h)\b/i.test(durText) ||
      quant?.timeframe === "1d" ||
      quant?.timeframe === "1w" ||
      quant?.timeframe === "1M";

    if (exceedsFourHours) {
      return {
        ...brief,
        qualification,
        holdingPeriod: {
          ...brief.holdingPeriod,
          type: "Long-Term Setup",
          isLongTermSetup: true,
          approximateDuration: brief.holdingPeriod.approximateDuration.startsWith("Long-Term Setup")
            ? brief.holdingPeriod.approximateDuration
            : `Long-Term Setup · ${brief.holdingPeriod.approximateDuration}`,
          longTermReason:
            brief.holdingPeriod.longTermReason ||
            brief.holdingPeriod.reasoningAndExample ||
            "This setup targets higher-timeframe liquidity expected to take longer than 4 hours to complete.",
        },
      };
    }
    return {
      ...brief,
      qualification,
      holdingPeriod: {
        ...brief.holdingPeriod,
        isLongTermSetup: false,
        longTermReason: brief.holdingPeriod.longTermReason || "",
      },
    };
  }

  const allReasons = Array.from(
    new Set([...reasonsToBlock, ...qualification.institutionalGate.failedCriteria].filter(Boolean))
  );
  const firmBlockReason =
    allReasons.length > 0
      ? `FIRM NO TRADE (${qualification.finalStatus}): ${allReasons.join(" ")} Do NOT take this trade.`
      : `FIRM NO TRADE (${qualification.finalStatus}): Conditions do not qualify under DPX institutional standards.`;

  return {
    ...brief,
    qualification,
    suggestedAction: "Wait",
    riskRewardCheck: {
      ...brief.riskRewardCheck,
      acceptable: false,
      ratio: brief.riskRewardCheck.ratio.includes("Blocked")
        ? brief.riskRewardCheck.ratio
        : `${brief.riskRewardCheck.ratio} (Blocked — ${qualification.finalStatus})`,
    },
    howToPlaceTrade: {
      ...brief.howToPlaceTrade,
      orderType: `NO TRADE (${qualification.finalStatus}) — Do NOT Enter`,
      takeProfit1: "None",
      takeProfit2: "None",
      takeProfit3: "None",
      recommendedUnits: "0 units (Stand aside — educational review only)",
    },
    holdingPeriod: {
      type: "None",
      approximateDuration: "None while waiting",
      isLongTermSetup: false,
      longTermReason: "",
      reasoningAndExample:
        `Setup status ${qualification.finalStatus}: fails deterministic institutional qualification checks.`,
    },
    riskNotes: `${firmBlockReason} ${brief.riskNotes}`.trim(),
    summary: `${firmBlockReason}\n\n${brief.summary}`.trim(),
  };
}

function inferSymbolFromMessage(message?: string): string {
  if (!message) return "";
  const stopWords = new Set([
    "BUY", "SELL", "WAIT", "LONG", "SHORT", "CHART", "TRADE", "SETUP", "ANALYZE",
    "CHECK", "PLEASE", "WITH", "LIVE", "DATA", "THIS", "THAT", "WHAT", "WHEN",
    "SHOULD", "FROM", "INTO", "PAST", "ENTRY", "STOP", "LOSS", "TAKE", "PROFIT",
    "BYBIT", "EXNESS", "MT5", "BINANCE", "OKX", "HIGH", "LOW", "RSI", "MACD",
    "EMA", "SMA", "VWAP", "ATR", "ADX", "OBV", "SMC", "FVG", "BOS", "CHOCH",
    "DAILY", "WEEKLY", "HOURLY", "SCALP", "SWING", "PAPER", "RISK", "NEWS",
    "BULLISH", "BEARISH", "NEUTRAL", "GOLD", "CRYPTO", "STOCK", "FOREX",
  ]);
  const tokens = message.toUpperCase().match(/\b[A-Z]{2,12}(?:USDT|USDC|USD|PERP)?\b/g) ?? [];
  for (const tok of tokens) {
    if (stopWords.has(tok)) continue;
    if (
      tok.endsWith("USDT") ||
      tok.endsWith("USDC") ||
      tok.endsWith("USD") ||
      /^(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|PEPE|WIF|BONK|SHIB|SUI|TON|TRX|XAUUSD|XAGUSD|USOIL|US30|NAS100|SPX500|EURUSD|GBPUSD|USDJPY|AUDUSD|USDCAD|NVDA|AAPL|MSFT|TSLA|AMD|META|AMZN|GOOGL|SPY|QQQ)$/.test(tok)
    ) {
      return tok;
    }
  }
  return "";
}

function inferTimeframeFromMessage(message?: string): string {
  if (!message) return "";
  const m = message.match(/\b(5m|15m|30m|1h|4h|1d|1w|daily|weekly|hourly)\b/i);
  if (!m) return "";
  const raw = m[1].toLowerCase();
  if (raw === "daily") return "1d";
  if (raw === "weekly") return "1w";
  if (raw === "hourly") return "1h";
  return raw;
}

export async function runHybridChartAnalysis(params: {
  imageBase64?: string;
  imageMimeType?: string;
  symbolInput?: string;
  timeframeInput?: string;
  userMessage?: string;
  accountBalance?: number;
  sessionId?: string;
}): Promise<{
  brief: HybridBrief;
  vision: VisionExtraction | null;
  quant: ConfluenceReport | null;
  htfQuant: ConfluenceReport | null;
  annotatedChart?: AnnotatedChartBuildResult | null;
  fundamentalContext?: FundamentalContextSnapshot | null;
  toolsUsed: string[];
  providerMeta?: ProviderExecutionMeta;
  dataError?: string;
}> {
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 10000;
  const maxRiskUsd = Number((accountBalance * 0.01).toFixed(2));
  const toolsUsed = ["Market Structure (BOS/CHOCH)", "SMC Liquidity & FVG/OB", "10-Indicator Quant Suite", "Volume Profile POC", "Fibonacci & R:R"];
  if (listMemories().length > 0 || listJournalEntries().some((e) => e.outcome !== "OPEN")) {
    toolsUsed.push("Convex Memory & Past-Mistake Check");
  }

  const cleanBase64 = params.imageBase64
    ? params.imageBase64.replace(/^data:[^;]+;base64,/i, "").trim()
    : undefined;
  const safeMime =
    params.imageMimeType && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(params.imageMimeType)
      ? params.imageMimeType === "image/jpg"
        ? "image/jpeg"
        : params.imageMimeType
      : "image/jpeg";

  const knownSymbol = (params.symbolInput || inferSymbolFromMessage(params.userMessage)).trim();
  const inferredTf = inferTimeframeFromMessage(params.userMessage);
  let resolvedTf = normalizeTimeframe(inferredTf || params.timeframeInput || "1h");
  let vision: VisionExtraction | null = null;
  let lastProviderMeta: ProviderExecutionMeta | undefined;

  // Fast single-pass mode when symbol is already known from input or prompt;
  // only do a pre-read Vision call when no symbol was provided and we need the AI to read it off the image.
  if (cleanBase64) {
    toolsUsed.unshift("AI Vision Chart Reader");
    if (!knownSymbol) {
      const visionOut = await extractVisionFromChart(
        cleanBase64,
        safeMime,
        `${params.symbolInput || ""} ${params.timeframeInput || ""} ${params.userMessage || ""}`.trim()
      );
      vision = visionOut.vision;
      lastProviderMeta = visionOut.providerMeta;
      resolvedTf = normalizeTimeframe(
        params.timeframeInput || inferredTf || vision.detectedTimeframe || "1h"
      );
    }
  }

  // Unclear screenshot gate (when pre-read ran)
  if (vision && !vision.isClear) {
    return {
      vision,
      quant: null,
      htfQuant: null,
      toolsUsed: ["AI Vision Chart Reader", "Clarity & Risk Gate"],
      providerMeta: lastProviderMeta,
      brief: {
        symbolAndTimeframe: `${params.symbolInput || vision.detectedSymbol || "Unknown"} — ${params.timeframeInput || vision.detectedTimeframe || "Unknown"}`,
        higherTimeframeContext: "Skipped — screenshot unclear",
        visualBias: { bias: "Neutral", reason: `Screenshot unclear: ${vision.clarityIssues}` },
        quantitativeBias: { bias: "Neutral", reason: "Waiting for a clear symbol/timeframe screenshot before committing." },
        combinedBias: "Neutral",
        confidence: "Low",
        suggestedAction: "Wait",
        structureAndInstitutionalMap: {
          marketStructure: "Unreadable from current screenshot",
          liquidityAndZones: "Not evaluated",
          volumeAndTrendStrength: "Not evaluated",
        },
        toolsSkillChecklist: {
          marketStructure: "Blocked by unclear screenshot",
          institutionalSmc: "Not evaluated",
          technicalIndicators: "Not evaluated",
          volumeProfileAndFlow: "Not evaluated",
          fibAndMeasurement: "Not evaluated",
          higherTimeframeAndRisk: "Clarity gate triggered — Wait",
        },
        howAnalysisWasDone: [
          "1. Ran Gemini Vision clarity inspection on the uploaded chart image.",
          `2. Detected clarity issue: ${vision.clarityIssues}.`,
          "3. Halted trade execution under the Unclear Screenshot Gate to avoid guessing levels.",
        ],
        whyPriceMayMoveThisWay:
          "Insufficient visual structure to project directional probability reliably until candlesticks, price scale, and symbol/timeframe are readable.",
        riskRewardCheck: {
          estimatedRisk: "N/A",
          estimatedReward: "N/A",
          ratio: "N/A — setup skipped",
          acceptable: false,
        },
        howToPlaceTrade: {
          orderType: "None — Do not place an order yet",
          entryZone: "Upload a sharper TradingView chart showing candlesticks, right price axis, and symbol/timeframe.",
          stopLossOrder: "None",
          takeProfitOrder: "None",
          takeProfit1: "None",
          takeProfit2: "None",
          takeProfit3: "None",
          positionSizingRule: `Risk max 1% ($${maxRiskUsd} on $${accountBalance} paper equity) once a clear setup qualifies.`,
          recommendedUnits: "0",
        },
        platformExecutionGuides: {
          metaTrader5: {
            symbolFormat: "Confirm symbol on clean chart first",
            orderType: "Wait — do not open an order",
            lotSizeTip: `Max 1% risk ($${maxRiskUsd}) once setup clears`,
            steps: ["Upload a clear screenshot first so MT5 entry, SL, and lot size can be verified."],
          },
          bybit: {
            marketAndMode: "Demo / Paper Spot educational sizing",
            orderType: "Wait — no order",
            quantityAndTpSl: "0 units while waiting",
            steps: ["Re-upload a sharp chart before planning any Bybit educational scenario."],
          },
          exness: {
            instrumentAndAccount: "Demo account",
            orderType: "Wait — no order",
            lotSizeTip: "0.00 lots while waiting",
            steps: ["Upload a readable chart with price scale first."],
          },
          otherApps: {
            universalTicket: "Wait — upload clear chart first",
            steps: ["Never enter an order when levels cannot be read clearly."],
          },
        },
        holdingPeriod: {
          type: "None",
          approximateDuration: "None while waiting",
          isLongTermSetup: false,
          longTermReason: "",
          reasoningAndExample: "Never trade off an unreadable or cropped chart.",
        },
        keyLevels: {
          support: "Unconfirmed",
          resistance: "Unconfirmed",
          invalidation: "Unconfirmed",
        },
        exitLogic: {
          takeProfitIdea: "None — upload a clean chart first.",
          stopInvalidationIdea: "None",
          timeBasedExit: "None",
        },
        riskNotes: `Unclear screenshot detected: ${vision.clarityIssues}. Re-upload a clean chart with max 2-3 indicators, visible candles, and right-side price scale.`,
        teachingNote:
          "Rule #1 of risk management: if you cannot clearly see structure and price levels, you have no edge. Waiting for clarity saves unnecessary paper and real losses.",
        summary: `The uploaded screenshot could not be read reliably (${vision.clarityIssues}). Please upload a cleaner TradingView chart with visible candles, price axis, and timeframe so I can pair it with live quantitative data.`,
      },
    };
  }

  const resolvedSymbol = (knownSymbol || vision?.detectedSymbol || "").trim();

  if (!resolvedSymbol) {
    throw new Error("Please specify a symbol (e.g., BTCUSDT, AAPL, EURUSD) or include it clearly on the chart.");
  }

  let quant: ConfluenceReport | null = null;
  let htfQuant: ConfluenceReport | null = null;
  let rawBars: OHLCVBar[] = [];
  let feedFreshness = "live_rest";
  let fundamentalContext: FundamentalContextSnapshot | null = null;
  let dataError: string | undefined;

  try {
    const [baseRes, htfRes, fundRes] = await Promise.allSettled([
      fetchMarketOHLCV(resolvedSymbol, resolvedTf, 240),
      fetchMarketOHLCV(resolvedSymbol, higherTimeframeOf(resolvedTf), 200),
      getFundamentalContextForSymbol(resolvedSymbol),
    ]);
    if (baseRes.status === "fulfilled") {
      const baseData = baseRes.value;
      rawBars = baseData.bars;
      feedFreshness = baseData.feedStatus?.dataFreshness || "live_rest";
      quant = analyzeConfluence({
        symbol: baseData.instrument.display,
        timeframe: baseData.timeframe,
        source: baseData.source,
        bars: baseData.bars,
      });
    } else {
      throw baseRes.reason;
    }
    if (htfRes.status === "fulfilled") {
      const htfData = htfRes.value;
      htfQuant = analyzeConfluence({
        symbol: htfData.instrument.display,
        timeframe: htfData.timeframe,
        source: htfData.source,
        bars: htfData.bars,
      });
      toolsUsed.push(`Live ${quant.timeframe.toUpperCase()} + ${htfQuant.timeframe.toUpperCase()} HTF Data (${quant.source})`);
    } else {
      toolsUsed.push(`Live ${quant.timeframe.toUpperCase()} Data (${quant.source})`);
    }
    if (fundRes.status === "fulfilled") {
      fundamentalContext = fundRes.value;
      toolsUsed.push(`Macro News & Calendar (${fundamentalContext.dataFreshness})`);
    }
  } catch (err) {
    dataError = err instanceof Error ? err.message : String(err);
    fundamentalContext = await getFundamentalContextForSymbol(resolvedSymbol).catch(() => null);
  }

  const { brief, providerMeta } = await synthesizeBriefFromQuant({
    resolvedSymbol,
    resolvedTf,
    quant,
    htfQuant,
    fundamentalContext,
    dataError,
    vision,
    imageBase64: cleanBase64,
    imageMimeType: safeMime,
    userMessage: params.userMessage,
    accountBalance,
    sessionId: params.sessionId,
  });

  const annotatedChart = buildVerifiedAnnotatedChartSvg({
    symbol: quant?.symbol || resolvedSymbol,
    timeframe: quant?.timeframe || resolvedTf,
    bars: rawBars,
    quant,
    tradeLevels: {
      action: brief.suggestedAction,
      entry: extractPrimaryNumericPrice(brief.howToPlaceTrade.entryZone),
      stopLoss: extractPrimaryNumericPrice(brief.howToPlaceTrade.stopLossOrder),
      tp1: extractPrimaryNumericPrice(brief.howToPlaceTrade.takeProfit1 || brief.howToPlaceTrade.takeProfitOrder),
      tp2: extractPrimaryNumericPrice(brief.howToPlaceTrade.takeProfit2),
      tp3: extractPrimaryNumericPrice(brief.howToPlaceTrade.takeProfit3),
      support: extractPrimaryNumericPrice(brief.keyLevels.support),
      resistance: extractPrimaryNumericPrice(brief.keyLevels.resistance),
      trendLabel: quant ? `${quant.structure.trend} · ${brief.combinedBias}` : brief.combinedBias,
    },
    sourceLabel: quant?.source || "Unavailable",
    dataFreshness: feedFreshness,
  });
  if (annotatedChart.available) {
    toolsUsed.push("Verified Annotated OHLCV Chart");
  }

  return { brief, vision, quant, htfQuant, annotatedChart, fundamentalContext, toolsUsed, providerMeta, dataError };
}

const analyzeMarketSymbolDeclaration: FunctionDeclaration = {
  name: "analyze_market_symbol",
  description:
    "Pulls real live OHLCV market data for a stock, ETF, crypto, or forex symbol and its Higher Timeframe, computing Market Structure (HH/HL/LH/LL, BOS, CHOCH), SMC Liquidity (PDH/PDL, PWH/PWL, Order Blocks, FVG, Liquidity Sweeps, Premium/Discount), Technical Indicators (EMA 20/50/SMA200, RSI 14, MACD, ADX 14, ATR 14, Bollinger Bands, VWAP, OBV), Volume Profile POC, and Fibonacci levels.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Ticker symbol such as BTCUSDT, ETHUSDT, SOLUSDT, AAPL, NVDA, SPY, EURUSD, XAUUSD.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Preferred short-term timeframe: 15m or 1h (with 4h as upper normal limit). Supports 5m, 15m, 30m, 1h, 4h, 1d, or 1w.",
      },
      exchange: {
        type: Type.STRING,
        enum: ["auto", "binance", "okx", "bybit", "gate", "oanda", "finnhub", "twelvedata", "tradingview"],
        description: "Optional preferred live market data exchange.",
      },
    },
    required: ["symbol", "timeframe"],
  },
};

const scanMarketWatchlistDeclaration: FunctionDeclaration = {
  name: "scan_market_watchlist",
  description:
    "Scans live prices, trend structure, RSI, ADX, and institutional confluence across a basket of top crypto pairs, US stocks/ETFs, or forex/gold pairs to rank which assets look most bullish or bearish right now.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        enum: ["crypto", "stocks", "forex", "indices", "commodities", "bonds", "all"],
        description: "Asset category to scan.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe to scan: prefer 15m or 1h (with 4h as normal upper limit; use 1h/4h/1d for stocks).",
      },
    },
    required: ["category", "timeframe"],
  },
};

const analyzeIctMarketDeclaration: FunctionDeclaration = {
  name: "analyze_ict_market",
  description:
    "Runs the dedicated 12-step Inner Circle Trader (ICT) institutional analysis on live OHLCV data: Market Structure (HH/HL/LH/LL, BOS, MSS, CHOCH), Liquidity (BSL/SSL, EQH/EQL, PDH/PDL, PWH/PWL, Sweeps), Imbalances (FVG, IFVG, Volume Imbalance, Displacement), Institutional Blocks (Order Blocks, Breakers, Mitigation, Rejection), Premium/Discount & OTE (61.8%-78.6%), AMD/Judas/Inducement/Turtle Soup/SMT Divergence, Kill Zone sessions, and instrument-aware lot/unit position sizing.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Ticker symbol e.g. BTCUSDT, XAUUSD, EURUSD, NAS100, AAPL.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe: 5m, 15m, 30m, 1h, 4h, 1d, 1w, or 1M.",
      },
      riskPct: {
        type: Type.NUMBER,
        description: "Risk percentage of account equity (default 1.0).",
      },
      accountCurrency: {
        type: Type.STRING,
        description: "Account currency e.g. USD, EUR, GBP.",
      },
    },
    required: ["symbol", "timeframe"],
  },
};

const runQuickBacktestDeclaration: FunctionDeclaration = {
  name: "run_quick_backtest",
  description:
    "Runs a realistic historical OHLCV strategy backtest with next-bar execution, Long+Short directions, ATR stop-loss & R:R take-profit brackets, slippage, fees, and multi-year history (up to 1500 bars). Supports both Traditional and ICT strategies.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: { type: Type.STRING, description: "Ticker symbol e.g. BTCUSDT, AAPL, NVDA, EURUSD." },
      timeframe: { type: Type.STRING, description: "15m, 1h, 4h, 1d, or 1w." },
      strategy: {
        type: Type.STRING,
        enum: [
          "ema_crossover",
          "rsi_pullback",
          "atr_breakout",
          "trend_discount",
          "ict_fvg_sweep",
          "ict_ob_ote",
          "ict_combined",
        ],
        description: "Strategy to test (Traditional or ICT).",
      },
      direction: {
        type: Type.STRING,
        enum: ["both", "long", "short"],
        description: "Trade direction: both (long+short), long only, or short only.",
      },
      bars: {
        type: Type.NUMBER,
        description: "Number of historical candles to test (300 to 1500, default 750).",
      },
      stopLossAtrMult: {
        type: Type.NUMBER,
        description: "ATR(14) multiplier for stop-loss bracket (e.g. 1.5, or 0 to disable).",
      },
      takeProfitRR: {
        type: Type.NUMBER,
        description: "Reward-to-risk multiple for take-profit target (e.g. 2.0).",
      },
    },
    required: ["symbol", "timeframe", "strategy"],
  },
};

const getPaperJournalSummaryDeclaration: FunctionDeclaration = {
  name: "get_paper_journal_summary",
  description: "Reads the user's logged Paper Trade Journal performance stats and recent entries.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const saveTradingMemoryDeclaration: FunctionDeclaration = {
  name: "save_trading_memory",
  description:
    "Saves a persistent lesson, mistake post-mortem, user trading rule/preference, or recurring pattern into the Convex AI memory database so the AI remembers and applies it across future chats and chart reviews.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
        description: "Type of memory to store.",
      },
      symbol: {
        type: Type.STRING,
        description: "Symbol like BTCUSDT, AAPL, XAUUSD, or GLOBAL if it applies to all markets.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe like 4h, 1d, or ALL.",
      },
      title: {
        type: Type.STRING,
        description: "Short memorable rule or lesson title.",
      },
      lesson: {
        type: Type.STRING,
        description: "Detailed actionable takeaway or mistake warning for future trades.",
      },
      mistakeTag: {
        type: Type.STRING,
        description: "Optional tag like counter_htf, overextended_entry, visual_quant_conflict, poor_rr, revenge_trade.",
      },
      importance: {
        type: Type.NUMBER,
        description: "Priority from 1 (minor note) to 5 (critical risk rule).",
      },
    },
    required: ["category", "symbol", "title", "lesson"],
  },
};

const recallTradingMemoriesDeclaration: FunctionDeclaration = {
  name: "recall_trading_memories",
  description:
    "Queries the Convex AI memory store for past mistakes, stored user rules/preferences, closed paper trade outcomes, and highlights from previous chat sessions.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Optional symbol filter (e.g. BTCUSDT, AAPL) or empty for all.",
      },
      category: {
        type: Type.STRING,
        enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
        description: "Optional category filter.",
      },
    },
  },
};

const recordWalletTradePnlDeclaration: FunctionDeclaration = {
  name: "record_wallet_trade_pnl",
  description:
    "Records a realized trade profit or loss in the user's Paper Wallet, updates the wallet balance, drawdown, and loss streak, logs the trade outcome in the Paper Journal, and recalculates Live-Trade Readiness. Use this whenever the user tells you how much money they made or lost on a trade.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      kind: {
        type: Type.STRING,
        enum: ["profit", "loss"],
        description: "Whether the trade ended in a profit or a loss.",
      },
      amountUsd: {
        type: Type.NUMBER,
        description: "Positive dollar amount of the profit or loss (e.g. 250 for $250).",
      },
      symbol: {
        type: Type.STRING,
        description: "Optional traded symbol e.g. BTCUSDT, XAUUSD, AAPL.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Optional chart timeframe e.g. 15m, 1h, 4h, 1d.",
      },
      notes: {
        type: Type.STRING,
        description: "Optional notes on what went right or wrong on the trade.",
      },
      lesson: {
        type: Type.STRING,
        description: "Optional concise trading lesson to save into AI Memory if the user explained a mistake or winning habit.",
      },
    },
    required: ["kind", "amountUsd"],
  },
};

const updateWalletBalanceDeclaration: FunctionDeclaration = {
  name: "update_wallet_balance",
  description:
    "Edits the Paper Wallet balance directly when the user asks to set, deposit, withdraw, or reset their paper account equity.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        enum: ["set_balance", "deposit", "withdraw", "reset"],
        description: "How to modify the wallet balance.",
      },
      amountUsd: {
        type: Type.NUMBER,
        description: "Dollar amount for the operation.",
      },
      note: {
        type: Type.STRING,
        description: "Optional explanation for the wallet ledger.",
      },
    },
    required: ["action", "amountUsd"],
  },
};

const getWalletAndLiveReadinessDeclaration: FunctionDeclaration = {
  name: "get_wallet_and_live_readiness",
  description:
    "Returns the full Paper Wallet balance, net P&L, profit factor, max drawdown, consecutive losses, recent ledger transactions, and the 5-gate Live-Trade Readiness scorecard to decide whether the user should stay on paper trading or deploy small live capital.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const checkOpenSetupsOutcomesDeclaration: FunctionDeclaration = {
  name: "check_open_setups_outcomes",
  description:
    "Checks live OHLCV price candles against all OPEN Paper Journal setups' Entry, Stop-Loss, and Take-Profit levels, automatically grading any hit setups as WON, LOST, or SAVED_BY_WAIT and updating the Paper Wallet and AI Memory.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const getBrokerSyncStatusDeclaration: FunctionDeclaration = {
  name: "get_broker_sync_status",
  description:
    "Checks whether read-only exchange API credentials (Bybit / Binance) are configured on the server and summarizes broker CSV import capabilities (MT5, Exness, Bybit, Binance).",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const getMarketNewsAndCalendarDeclaration: FunctionDeclaration = {
  name: "get_market_news_and_calendar",
  description:
    "Fetches DPX's live financial news RSS headlines, central bank releases (Fed/ECB/BOE), and economic calendar events (CPI, Core CPI, NFP, FOMC, Interest Rates, GDP, PPI) with Actual vs Forecast vs Previous surprise comparison and high-impact volatility alerts for any instrument.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Instrument symbol e.g. BTCUSDT, XAUUSD, EURUSD, NAS100, NVDA.",
      },
    },
    required: ["symbol"],
  },
};

export interface WalletUpdateSummary {
  transaction: PaperWalletTransaction;
  wallet: PaperWalletState;
  liveReadiness: LiveReadinessReport;
}

function buildEarlierSessionDigest(
  olderTurns: Array<{ role: "user" | "assistant"; content: string }>
): string {
  if (olderTurns.length === 0) return "";
  const lines: string[] = [];
  for (let i = 0; i < olderTurns.length; i++) {
    const t = olderTurns[i];
    const compact = t.content.replace(/\s+/g, " ").trim();
    if (!compact) continue;
    const isRuleOrPnl =
      /\b(always|never|rule|prefer|risk|bybit|mt5|exness|made|lost|profit|loss|balance|wallet)\b/i.test(compact);
    const limit = isRuleOrPnl ? 240 : 140;
    lines.push(`- Turn ${i + 1} (${t.role === "user" ? "User" : "AI"}): ${compact.slice(0, limit)}`);
  }
  // Keep up to 24 condensed points covering early rules & milestones
  if (lines.length > 24) {
    return [
      ...lines.slice(0, 10),
      `- ... (${lines.length - 20} intermediate turns omitted) ...`,
      ...lines.slice(-10),
    ].join("\n");
  }
  return lines.join("\n");
}

export async function runResearchChatTurn(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  latestContext?: { brief?: HybridBrief; quant?: ConfluenceReport; htfQuant?: ConfluenceReport };
  accountBalance?: number;
  sessionId?: string;
}): Promise<{
  reply: string;
  brief?: HybridBrief;
  quant?: ConfluenceReport;
  htfQuant?: ConfluenceReport;
  annotatedChart?: AnnotatedChartBuildResult | null;
  ictReport?: IctAnalysisReport | null;
  scanResults?: WatchlistScanItem[];
  backtest?: BacktestOutput;
  sources?: GroundedSource[];
  walletUpdate?: WalletUpdateSummary;
  wallet: PaperWalletState;
  liveReadiness: LiveReadinessReport;
  toolsUsed: string[];
  providerMeta?: ProviderExecutionMeta;
}> {
  const liveWallet = getWalletSummary();
  const userProfile = getCurrentUserProfile();
  const userRiskPct = userProfile?.defaultRiskPct ?? 1.0;
  const accountBalance = liveWallet.balance > 0 ? liveWallet.balance : Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 100;
  const maxRiskUsd = Number(((accountBalance * userRiskPct) / 100).toFixed(2));

  const declarations: FunctionDeclaration[] = [
    analyzeMarketSymbolDeclaration,
    analyzeIctMarketDeclaration,
    getMarketNewsAndCalendarDeclaration,
    scanMarketWatchlistDeclaration,
    runQuickBacktestDeclaration,
    getPaperJournalSummaryDeclaration,
    saveTradingMemoryDeclaration,
    recallTradingMemoriesDeclaration,
    recordWalletTradePnlDeclaration,
    updateWalletBalanceDeclaration,
    getWalletAndLiveReadinessDeclaration,
    checkOpenSetupsOutcomesDeclaration,
    getBrokerSyncStatusDeclaration,
  ];

  const contextSnippets: string[] = [];
  if (params.latestContext?.brief) {
    contextSnippets.push(
      `Active Brief Context (${params.latestContext.brief.symbolAndTimeframe}): Action=${params.latestContext.brief.suggestedAction}, Combined=${params.latestContext.brief.combinedBias}, Confidence=${params.latestContext.brief.confidence}.`
    );
  }
  if (params.latestContext?.quant) {
    const q = params.latestContext.quant;
    contextSnippets.push(
      `Active Quant Snapshot (${q.symbol} ${q.timeframe}): Price=${q.lastPrice}, QuantBias=${q.quantBias}, RSI14=${q.indicators.rsi14}, ADX14=${q.indicators.adx14.adx}, Structure=${q.structure.trend}, PDH=${q.institutional.pdh}, PDL=${q.institutional.pdl}.`
    );
  }

  const persistentMemoryContext = buildCrossSessionLearningContext({
    focusSymbol: params.latestContext?.quant?.symbol,
    excludeSessionId: params.sessionId,
  });

  const olderTurns = params.history.length > 10 ? params.history.slice(0, -10) : [];
  const earlierDigest = buildEarlierSessionDigest(olderTurns);
  const tailTurns = params.history.slice(-10);
  const recentHistoryParts: string[] = [];
  let historyCharBudget = 9500;
  for (let i = tailTurns.length - 1; i >= 0; i--) {
    const t = tailTurns[i];
    const perTurnMax = i >= tailTurns.length - 2 ? 2200 : 750;
    const clipped = t.content.replace(/\s+/g, " ").trim().slice(0, perTurnMax);
    const line = `${t.role === "user" ? "User" : "Assistant"}: ${clipped}`;
    if (historyCharBudget - line.length < 0 && recentHistoryParts.length > 0) break;
    historyCharBudget -= line.length;
    recentHistoryParts.unshift(line);
  }
  const recentHistory = recentHistoryParts.join("\n\n");

  const fullUserPrompt = `${contextSnippets.length ? `Workspace: ${contextSnippets.join(" | ")}\n\n` : ""}Memory & Wallet Context:\n${persistentMemoryContext}\n\n${
    earlierDigest ? `Earlier Digest (Turns 1–${olderTurns.length}):\n${earlierDigest}\n\n` : ""
  }${recentHistory ? `Recent Chat:\n${recentHistory}\n\n` : ""}Date: ${new Date().toISOString().slice(0, 10)} | Wallet: $${accountBalance.toFixed(2)} (${userRiskPct}% risk = $${maxRiskUsd.toFixed(2)})

User: ${params.message}`;

  const systemInstruction = `You are DPX Trading Signals, an institutional technical, ICT/SMC, and macro fundamental research AI with persistent memory.
Tools:
- googleSearch: broad live news & web search when requested.
- analyze_market_symbol: OHLCV + HTF + Market Structure + SMC + 10-indicator quant + Volume POC + Fib.
- analyze_ict_market: 12-step ICT + SMC + Kill Zones + exact lot/unit sizing.
- get_market_news_and_calendar: DPX verified financial RSS headlines + central bank releases + CPI/NFP/FOMC/GDP calendar with Actual vs Forecast vs Previous & event-volatility risk. Always call this alongside technical analysis for complete macro awareness!
- scan_market_watchlist: live rank across crypto/stocks/forex.
- run_quick_backtest: Long+Short ATR SL & R:R backtests up to 1500 bars.
- get_paper_journal_summary / check_open_setups_outcomes / get_broker_sync_status: paper journal & broker sync.
- record_wallet_trade_pnl / update_wallet_balance / get_wallet_and_live_readiness: call immediately when user reports trade profit/loss or asks about live-readiness / balance.
- save_trading_memory / recall_trading_memories: store or query user rules, platforms, and mistakes.

Rules:
1. NEVER invent prices, indicator values, candlesticks, calendar prints, wallet balances, or fills — cite real tool outputs and clearly state if data is delayed or unavailable. Separate **Verified Market Data** from **AI Interpretation**, and never represent confidence percentages as guaranteed probabilities.
2. Size all setups to exact $${accountBalance.toFixed(2)} wallet (${userRiskPct}% = $${maxRiskUsd.toFixed(2)} risk; warn if 0.01 lot exceeds max risk on $15–$100 accounts and suggest cent/nano or fractional crypto). Warn if consecutive losses >= 3 or drawdown > 10%, or if setup matches a past mistake.
3. Live-trade readiness requires all 5 gates: 15+ closed trades, Profit Factor >= 1.25, positive net profit, Max Drawdown <= 15%, < 3 consecutive losses.
4. SHORT-TERM PRIORITY & MANDATORY SETUP FORMAT:
   - Prioritize short-term opportunities targeting 10–30 minutes (5m/15m) or 1–4 hours max (15m/1h preferred; 4h is upper limit for normal setups). Do not default to multi-day swings when 15m/1h setups exist.
   - Every proposed trade MUST clearly list: Trade Direction + Timeframe, ONE Entry, ONE Stop Loss (SL), THREE Take Profit levels (TP1, TP2, TP3), Estimated Duration, Invalidation Conditions, Fundamental/Macro Context, plus step-by-step MT5/Bybit/Exness execution.
   - If a setup is expected to take longer than 4 hours, clearly label it **"Long-Term Setup"** and explain the expected holding period.
5. FIRM NO-TRADE DISCIPLINE: Do NOT force weak short-term setups when conditions are unsuitable, choppy, overextended, conflicted, or right before/during a high-impact news release. Only endorse Buy/Sell when >=80% ICT/SMC + Quant + HTF + >=2.0:1 R:R align. Otherwise state **"NO TRADE — Stand Aside"** and explain why.`;

  let latestQuant: ConfluenceReport | undefined;
  let latestHtfQuant: ConfluenceReport | undefined;
  let latestBars: OHLCVBar[] | undefined;
  let latestFeedFreshness = "live_rest";
  let latestIctReport: IctAnalysisReport | undefined;
  let latestFundamental: FundamentalContextSnapshot | undefined;
  let latestScanResults: WatchlistScanItem[] | undefined;
  let latestBacktest: BacktestOutput | undefined;
  let latestWalletUpdate: WalletUpdateSummary | undefined;
  const toolsUsed = new Set<string>();

  const needsWebSearch = /\b(news|headline|macro|cpi|fomc|nfp|fed|powell|ecb|earnings|sec|etf|catalyst|event|announcement|search|google|today|latest|why\s+is|happened)\b/i.test(
    params.message
  );

  const chatRes = await runProviderChatWithTools({
    systemInstruction,
    userPrompt: fullUserPrompt,
    declarations,
    allowGoogleSearch: needsWebSearch,
    thinkingLevel: ThinkingLevel.LOW,
    executeTool: async (name, args) => {
      if (name === "get_market_news_and_calendar") {
        const sym = String(args.symbol || "BTCUSDT").trim();
        latestFundamental = await getFundamentalContextForSymbol(sym);
        toolsUsed.add(`Macro News & Calendar (${latestFundamental.symbol} · ${latestFundamental.dataFreshness})`);
        return latestFundamental;
      }
      if (name === "analyze_market_symbol") {
        const sym = String(args.symbol || "BTCUSDT").trim();
        const tf = normalizeTimeframe(String(args.timeframe || "1h"));
        const ex = (["auto", "binance", "okx", "bybit", "gate", "oanda", "finnhub", "twelvedata", "tradingview"].includes(String(args.exchange))
          ? String(args.exchange)
          : "auto") as PreferredExchange;
        const [baseData, htfData, fundData] = await Promise.all([
          fetchMarketOHLCV(sym, tf, 240, ex),
          fetchMarketOHLCV(sym, higherTimeframeOf(tf), 200, ex),
          getFundamentalContextForSymbol(sym).catch(() => null),
        ]);
        latestBars = baseData.bars;
        latestFeedFreshness = baseData.feedStatus?.dataFreshness || "live_rest";
        if (fundData) latestFundamental = fundData;
        latestQuant = analyzeConfluence({
          symbol: baseData.instrument.display,
          timeframe: baseData.timeframe,
          source: baseData.source,
          bars: baseData.bars,
        });
        latestHtfQuant = analyzeConfluence({
          symbol: htfData.instrument.display,
          timeframe: htfData.timeframe,
          source: htfData.source,
          bars: htfData.bars,
        });
        toolsUsed.add(`Analyze ${latestQuant.symbol} ${latestQuant.timeframe.toUpperCase()} + ${latestHtfQuant.timeframe.toUpperCase()} HTF`);
        if (latestFundamental) toolsUsed.add(`Macro News & Calendar (${latestFundamental.dataFreshness})`);
        return {
          ...summarizeQuantForPrompt(latestQuant, latestHtfQuant),
          fundamentalContext: latestFundamental ?? null,
        };
      }
      if (name === "analyze_ict_market") {
        const sym = String(args.symbol || "BTCUSDT").trim();
        const tf = String(args.timeframe || "1h").trim();
        const riskPct = Number(args.riskPct) > 0 ? Number(args.riskPct) : userRiskPct;
        const accountCurrency = typeof args.accountCurrency === "string" ? args.accountCurrency : (userProfile?.accountCurrency || "USD");
        const modeRaw = String(args.analysisMode || userProfile?.preferredAnalysisMode || "ict_smc").toLowerCase();
        const analysisMode = (["ict_only", "smc_only", "ict_smc", "existing", "all_combined"].includes(modeRaw)
          ? modeRaw
          : "ict_smc") as "ict_only" | "smc_only" | "ict_smc" | "existing" | "all_combined";
        const [ictReport, fundData] = await Promise.all([
          runLiveIctAnalysis({
            symbol: sym,
            timeframe: tf,
            accountBalance,
            riskPct,
            accountCurrency,
            analysisMode,
          }),
          getFundamentalContextForSymbol(sym).catch(() => null),
        ]);
        latestIctReport = ictReport;
        latestBars = ictReport.bars;
        latestFeedFreshness = ictReport.feedStatus?.dataFreshness || "live_rest";
        latestQuant = ictReport.quant;
        if (fundData) latestFundamental = fundData;
        toolsUsed.add(`Unified ICT+SMC (${ictReport.symbol} ${ictReport.timeframe.toUpperCase()})`);
        return {
          symbol: ictReport.symbol,
          timeframe: ictReport.timeframe,
          analysisMode,
          lastPrice: ictReport.lastPrice,
          htfBias: ictReport.htfBias,
          dailyBias: ictReport.dailyBias,
          weeklyBias: ictReport.weeklyBias,
          marketStructure: {
            trend: ictReport.marketStructure.trend,
            latestEvent: ictReport.marketStructure.latestEvent,
            swings: ictReport.marketStructure.swings.slice(-8),
            events: ictReport.marketStructure.events.slice(-6),
          },
          smcAnalysis: ictReport.smcAnalysis
            ? {
                bias: ictReport.smcAnalysis.bias,
                confidence: ictReport.smcAnalysis.confidence,
                externalTrend: ictReport.smcAnalysis.externalTrend,
                internalTrend: ictReport.smcAnalysis.internalTrend,
                premiumDiscountState: ictReport.smcAnalysis.premiumDiscountState,
                structureBreaks: ictReport.smcAnalysis.structureBreaks.slice(-6),
                supplyZones: ictReport.smcAnalysis.supplyZones.filter((z) => z.fresh).slice(0, 4),
                demandZones: ictReport.smcAnalysis.demandZones.filter((z) => z.fresh).slice(0, 4),
              }
            : undefined,
          methodologyComparison: ictReport.methodologyComparison,
          liquidity: {
            pdh: ictReport.liquidity.pdh,
            pdl: ictReport.liquidity.pdl,
            pwh: ictReport.liquidity.pwh,
            pwl: ictReport.liquidity.pwl,
            nearestTarget: ictReport.liquidity.nearestTarget,
            sweeps: ictReport.liquidity.sweeps.slice(0, 3),
          },
          activeFvgs: ictReport.imbalances.fvgs.filter((f) => !f.mitigated).slice(-4),
          activeOrderBlocks: ictReport.institutionalZones.orderBlocks.filter((o) => !o.mitigated).slice(-4),
          premiumDiscount: ictReport.premiumDiscount,
          sessions: ictReport.sessions,
          advanced: ictReport.advanced,
          setup: ictReport.setup,
          fundamentalContext: latestFundamental ?? null,
        };
      }
      if (name === "scan_market_watchlist") {
        const cat = ([
          "crypto",
          "stocks",
          "forex",
          "indices",
          "commodities",
          "bonds",
          "all",
        ].includes(String(args.category))
          ? String(args.category)
          : "crypto") as AssetWatchlistCategory;
        const tf = String(args.timeframe || (cat === "stocks" || cat === "bonds" ? "1d" : "4h"));
        const scan = await scanMarketWatchlist(cat, tf);
        latestScanResults = scan.items;
        toolsUsed.add(`Live Watchlist Scanner (${cat.toUpperCase()} ${scan.timeframe.toUpperCase()})`);
        return scan;
      }
      if (name === "run_quick_backtest") {
        const sym = String(args.symbol || "BTCUSDT");
        const tf = String(args.timeframe || "1d");
        const strat = ([
          "ema_crossover",
          "rsi_pullback",
          "atr_breakout",
          "trend_discount",
          "ict_fvg_sweep",
          "ict_ob_ote",
          "ict_combined",
        ].includes(String(args.strategy))
          ? String(args.strategy)
          : "trend_discount") as StrategyId;
        const direction = (["both", "long", "short"].includes(String(args.direction))
          ? String(args.direction)
          : "both") as BacktestDirection;
        latestBacktest = await runLiveBacktest({
          symbol: sym,
          timeframe: tf,
          strategy: strat,
          initialCapital: accountBalance,
          direction,
          bars: Number(args.bars) > 0 ? Number(args.bars) : 750,
          stopLossAtrMult: Number.isFinite(Number(args.stopLossAtrMult)) ? Number(args.stopLossAtrMult) : undefined,
          takeProfitRR: Number.isFinite(Number(args.takeProfitRR)) ? Number(args.takeProfitRR) : undefined,
        });
        toolsUsed.add(`Historical Backtest (${latestBacktest.symbol} · ${strat} · ${direction})`);
        return {
          symbol: latestBacktest.symbol,
          timeframe: latestBacktest.timeframe,
          strategy: latestBacktest.strategy,
          direction: latestBacktest.direction,
          bars_tested: latestBacktest.bars_tested,
          config: latestBacktest.config,
          metrics: latestBacktest.metrics,
        };
      }
      if (name === "get_paper_journal_summary") {
        toolsUsed.add("Paper Trade Journal Audit");
        return {
          stats: computeJournalStats(),
          recentEntries: listJournalEntries().slice(0, 6),
        };
      }
      if (name === "save_trading_memory") {
        const category = (
          ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
            String(args.category)
          )
            ? String(args.category)
            : "market_insight"
        ) as MemoryCategory;
        const saved = addMemory({
          category,
          symbol: String(args.symbol || "GLOBAL"),
          timeframe: String(args.timeframe || "ALL"),
          title: String(args.title || "Saved Trading Lesson").slice(0, 120),
          lesson: String(args.lesson || "").slice(0, 600),
          mistakeTag: typeof args.mistakeTag === "string" ? args.mistakeTag : undefined,
          sourceType: "chat_memory",
          sourceRefId: params.sessionId,
          importance: Number(args.importance) || 4,
        });
        toolsUsed.add(`Saved Convex Memory (${saved.symbol})`);
        return { saved };
      }
      if (name === "recall_trading_memories") {
        const sym = typeof args.symbol === "string" ? args.symbol : undefined;
        const cat = ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
          String(args.category)
        )
          ? (String(args.category) as MemoryCategory)
          : undefined;
        toolsUsed.add("Recalled Convex Memories & Past Chats");
        return {
          memories: listMemories({ symbol: sym, category: cat }).slice(0, 10),
          crossSessionSummary: buildCrossSessionLearningContext({
            focusSymbol: sym,
            excludeSessionId: params.sessionId,
          }),
        };
      }
      if (name === "record_wallet_trade_pnl") {
        const kind = args.kind === "loss" ? "loss" : "profit";
        const amountUsd = Number(args.amountUsd);
        const sym = typeof args.symbol === "string" ? args.symbol.trim() : undefined;
        const tf = typeof args.timeframe === "string" ? args.timeframe.trim() : undefined;
        const notes = typeof args.notes === "string" ? args.notes.trim() : undefined;
        const res = recordWalletTradePnl({
          kind,
          amountUsd,
          symbol: sym,
          timeframe: tf,
          note: notes,
          source: "ai_chat",
        });
        if (typeof args.lesson === "string" && args.lesson.trim()) {
          addMemory({
            category: kind === "loss" ? "mistake_lesson" : "winning_pattern",
            symbol: sym ? sym.toUpperCase() : "GLOBAL",
            timeframe: tf || "ALL",
            title: `${sym ? `${sym.toUpperCase()} ` : ""}${kind === "loss" ? "Loss" : "Profit"} Lesson ($${Math.abs(amountUsd).toFixed(2)})`,
            lesson: args.lesson.trim().slice(0, 600),
            mistakeTag: kind === "loss" ? "wallet_loss_review" : undefined,
            sourceType: "chat_memory",
            sourceRefId: res.transaction.id,
            importance: kind === "loss" ? 5 : 4,
          });
        }
        const liveReadiness = computeLiveReadiness();
        latestWalletUpdate = {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
        };
        toolsUsed.add(
          `Paper Wallet (${kind === "profit" ? "+" : "-"}$${Math.abs(amountUsd).toFixed(2)} -> $${res.wallet.balance.toFixed(2)})`
        );
        return {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
          linkedJournalEntry: res.journalEntry ?? null,
        };
      }
      if (name === "update_wallet_balance") {
        const action = ["set_balance", "deposit", "withdraw", "reset"].includes(String(args.action))
          ? (String(args.action) as "set_balance" | "deposit" | "withdraw" | "reset")
          : "set_balance";
        const amountUsd = Number(args.amountUsd);
        const note = typeof args.note === "string" ? args.note.trim() : undefined;
        const res = updateWalletBalance({
          action,
          amountUsd,
          note,
          source: "ai_chat",
        });
        const liveReadiness = computeLiveReadiness();
        latestWalletUpdate = {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
        };
        toolsUsed.add(`Paper Wallet (${action} -> $${res.wallet.balance.toFixed(2)})`);
        return {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
        };
      }
      if (name === "get_wallet_and_live_readiness") {
        const wallet = getWalletSummary();
        const liveReadiness = computeLiveReadiness();
        toolsUsed.add(`Live-Trade Readiness Audit (${liveReadiness.score}/100)`);
        return {
          wallet,
          journalStats: computeJournalStats(),
          liveReadiness,
        };
      }
      if (name === "check_open_setups_outcomes") {
        const summary = await checkAllOpenJournalSetups();
        toolsUsed.add(`Auto Outcome Tracker (${summary.updatedCount} graded)`);
        return {
          ...summary,
          wallet: getWalletSummary(),
          liveReadiness: computeLiveReadiness(),
        };
      }
      if (name === "get_broker_sync_status") {
        toolsUsed.add("Broker & Exchange Sync Status");
        return {
          readOnlyApi: getExchangeSyncStatus(),
          csvSupportedBrokers: ["MetaTrader 5", "Exness", "Bybit", "Binance", "Generic CSV"],
          note: "Users can upload CSV trade exports directly in the Paper Journal tab, or configure read-only BYBIT_API_KEY / BINANCE_API_KEY in Settings > Secrets.",
        };
      }
      return { error: `Unknown tool: ${name}` };
    },
  });

  if (chatRes.sources.length > 0) {
    toolsUsed.add("Google Search (Live News & Web)");
  }

  let structuredBrief: HybridBrief | undefined;
  const wantsTradeDecision = /\b(buy|sell|long|short|trade|setup|analy[sz]e|entry|signal|should i)\b/i.test(
    params.message
  );
  if (latestQuant && wantsTradeDecision && !latestScanResults) {
    try {
      const currentWalletBalance = getWalletSummary().balance || accountBalance;
      const synthOut = await synthesizeBriefFromQuant({
        resolvedSymbol: latestQuant.symbol,
        resolvedTf: latestQuant.timeframe,
        quant: latestQuant,
        htfQuant: latestHtfQuant ?? null,
        fundamentalContext: latestFundamental ?? null,
        userMessage: params.message,
        accountBalance: currentWalletBalance,
        sessionId: params.sessionId,
      });
      structuredBrief = synthOut.brief;
    } catch {
      // Non-fatal: conversational reply already contains the full analysis
    }
  }

  let annotatedChart: AnnotatedChartBuildResult | null = null;
  if (latestQuant && latestBars && latestBars.length >= 10) {
    annotatedChart = buildVerifiedAnnotatedChartSvg({
      symbol: latestQuant.symbol,
      timeframe: latestQuant.timeframe,
      bars: latestBars,
      ictReport: latestIctReport ?? null,
      quant: latestQuant,
      tradeLevels: structuredBrief
        ? {
            action: structuredBrief.suggestedAction,
            entry: extractPrimaryNumericPrice(structuredBrief.howToPlaceTrade.entryZone),
            stopLoss: extractPrimaryNumericPrice(structuredBrief.howToPlaceTrade.stopLossOrder),
            tp1: extractPrimaryNumericPrice(structuredBrief.howToPlaceTrade.takeProfit1 || structuredBrief.howToPlaceTrade.takeProfitOrder),
            tp2: extractPrimaryNumericPrice(structuredBrief.howToPlaceTrade.takeProfit2),
            tp3: extractPrimaryNumericPrice(structuredBrief.howToPlaceTrade.takeProfit3),
            support: extractPrimaryNumericPrice(structuredBrief.keyLevels.support),
            resistance: extractPrimaryNumericPrice(structuredBrief.keyLevels.resistance),
            trendLabel: `${latestQuant.structure.trend} · ${structuredBrief.combinedBias}`,
          }
        : latestIctReport
          ? {
              action: latestIctReport.setup.action,
              entry: latestIctReport.setup.entryZone.triggerPrice,
              stopLoss: latestIctReport.setup.stopLoss,
              tp1: latestIctReport.setup.takeProfit1,
              tp2: latestIctReport.setup.takeProfit2,
              tp3: latestIctReport.setup.takeProfit3 ?? null,
              trendLabel: latestIctReport.marketStructure.trend,
            }
          : undefined,
      sourceLabel: latestQuant.source,
      dataFreshness: latestFeedFreshness,
    });
    if (annotatedChart.available) {
      toolsUsed.add("Verified Annotated OHLCV Chart");
    }
  }

  return {
    reply: chatRes.text || "Analysis complete.",
    brief: structuredBrief,
    quant: latestQuant,
    htfQuant: latestHtfQuant,
    annotatedChart,
    ictReport: latestIctReport
      ? { ...latestIctReport, bars: latestIctReport.bars.slice(-120) }
      : undefined,
    scanResults: latestScanResults,
    backtest: latestBacktest,
    sources: chatRes.sources.length > 0 ? chatRes.sources : undefined,
    walletUpdate: latestWalletUpdate,
    wallet: getWalletSummary(),
    liveReadiness: computeLiveReadiness(),
    toolsUsed: Array.from(toolsUsed),
    providerMeta: chatRes.providerMeta,
  };
}

export async function recordTradeOutcomeMemory(
  entry: JournalEntry,
  opts?: { closeReason?: string; livePrice?: number | null }
): Promise<TradingMemory | null> {
  return learnFromClosedJournalTrade({
    entry,
    closeReason: opts?.closeReason,
    livePrice: opts?.livePrice,
  });
}

export async function distillMemoriesFromChatsAndJournal(): Promise<TradingMemory[]> {
  const sessions = listAgentSessions().slice(0, 8);
  const journal = listJournalEntries().slice(0, 15);
  const existing = listMemories().slice(0, 15);

  const chatDigest = sessions
    .map((s) => {
      const lines = s.turns
        .slice(-6)
        .map((t) => `${t.role.toUpperCase()}: ${t.content.replace(/\s+/g, " ").slice(0, 220)}`)
        .join("\n");
      return lines ? `Session "${s.title}" (${s.id}):\n${lines}` : "";
    })
    .filter(Boolean)
    .join("\n\n");

  if (!chatDigest && journal.length === 0) {
    return [];
  }

  const { data: parsed } = await runProviderStructuredJson<{
    extracted: Array<{
      category: MemoryCategory;
      symbol: string;
      timeframe: string;
      title: string;
      lesson: string;
      mistakeTag?: string;
      importance: number;
    }>;
  }>({
    label: "Memory distiller",
    systemInstruction: "Extract concise, non-duplicate trading lessons and preferences from user history.",
    userPrompt: `Review recent chats and paper journal trades below and extract 1 to 4 NEW, non-duplicate memories (mistakes to avoid, platform/risk preferences, winning patterns, or symbol insights).

Existing: ${JSON.stringify(existing.map((m) => ({ symbol: m.symbol, title: m.title })))}
Journal: ${JSON.stringify(journal.map((j) => ({ symbol: j.symbol, tf: j.timeframe, action: j.action, outcome: j.outcome, pnlPct: j.pnlPct, notes: j.notes })))}
Chats:
${chatDigest}`,
    geminiSchema: {
      type: Type.OBJECT,
      properties: {
        extracted: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
              },
              symbol: { type: Type.STRING },
              timeframe: { type: Type.STRING },
              title: { type: Type.STRING },
              lesson: { type: Type.STRING },
              mistakeTag: { type: Type.STRING },
              importance: { type: Type.NUMBER },
            },
            required: ["category", "symbol", "timeframe", "title", "lesson", "importance"],
          },
        },
      },
      required: ["extracted"],
    },
  });

  const added: TradingMemory[] = [];
  for (const item of parsed.extracted ?? []) {
    added.push(
      addMemory({
        category: item.category,
        symbol: item.symbol || "GLOBAL",
        timeframe: item.timeframe || "ALL",
        title: item.title,
        lesson: item.lesson,
        mistakeTag: item.mistakeTag,
        sourceType: "chat_memory",
        importance: item.importance || 4,
      })
    );
  }
  return added;
}
