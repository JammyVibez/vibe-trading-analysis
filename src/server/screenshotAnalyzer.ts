import { Type } from "@google/genai";
import {
  type AnalysisDecisionStatus,
  calculateDealingZone,
  type DataQualityReport,
  type DealingZoneReport,
  type InstitutionalGateResult,
  type PublicationEligibility,
  qualifyTradingAnalysis,
  SCORING_METHODOLOGY,
  type ScoringMethodologyDoc,
  validateRiskRewardAndGeometry,
} from "./analysisQualification.js";
import { ProviderExecutionMeta, runProviderStructuredJson } from "./aiProviders.js";
import {
  type AnnotatedChartBuildResult,
  buildVerifiedAnnotatedChartSvg,
  refineScreenshotAnnotations,
} from "./annotatedChartBuilder.js";
import {
  formatFundamentalContextForPrompt,
  type FundamentalContextSnapshot,
  getFundamentalContextForSymbol,
} from "./fundamentalContext.js";
import {
  AnalysisMode,
  calculatePositionSize,
  IctAnalysisReport,
  IctBias,
  IctTradeAction,
  IctTradeSetup,
  roundPrice,
  runLiveIctAnalysis,
} from "./ictEngine.js";
import { normalizeSymbol, normalizeTimeframe, Timeframe } from "./marketData.js";
import type { TradingMemory } from "./journalStore.js";
import {
  findMatchingMistakeWarnings,
  formatMistakeGuardrailsForPrompt,
} from "./mistakeLearning.js";

export type ChartPlatform = "TradingView" | "Exness" | "MetaTrader" | "Mobile" | "Auto";
export type ScreenshotAnalysisMode =
  | "ict"
  | "traditional"
  | "combined"
  | "ict_only"
  | "smc_only"
  | "ict_smc"
  | "all_combined";

export interface VisualAnnotation {
  id: string;
  category:
    | "support_resistance"
    | "liquidity_pool"
    | "order_block"
    | "supply_demand"
    | "fvg"
    | "structure_events"
    | "premium_discount"
    | "entry_zone"
    | "sl_tp";
  shape: "box" | "line" | "marker";
  label: string;
  priceText: string;
  priceOrigin: "visually_estimated" | "verified_ohlc";
  direction: "bullish" | "bearish" | "neutral";
  x1Pct: number;
  y1Pct: number;
  x2Pct: number;
  y2Pct: number;
  confidence: number;
  reason: string;
}

export interface ScreenshotLevelItem {
  label: string;
  priceText: string;
  origin: "visually_estimated" | "verified_ohlc";
  direction: "bullish" | "bearish" | "neutral";
  reason: string;
  confidence: number;
}

export interface ScreenshotFeedDiscrepancy {
  hasDiscrepancy: boolean;
  priceDriftPct: number | null;
  staleScreenshotWarning: string;
  timestampComparison: string;
}

export interface ScreenshotAnalysisReport {
  id: string;
  createdAt: string;
  platform: ChartPlatform;
  analysisMode: ScreenshotAnalysisMode;
  instrument: string;
  timeframe: Timeframe;
  isClear: boolean;
  clarityWarning: string;
  priceVerificationMode: "verified_ohlcv_fused" | "visually_estimated_only" | "unclear_screenshot";
  priceVerificationNote: string;
  visibleScaleDetected: string;
  candlestickFormations: string[];
  marketBehavior: string;
  overallDirection: IctBias;
  identifiedIctConcepts: string[];
  identifiedSmcConcepts: string[];
  traditionalSignals: string[];
  liquidityLevels: ScreenshotLevelItem[];
  orderBlocks: ScreenshotLevelItem[];
  supplyDemandZones: ScreenshotLevelItem[];
  fairValueGaps: ScreenshotLevelItem[];
  supportAndResistance: ScreenshotLevelItem[];
  premiumDiscountSummary: string;
  potentialReversalAreas: string[];
  bullishScenario: string;
  bullishInvalidation: string;
  bearishScenario: string;
  bearishInvalidation: string;
  setupExists: boolean;
  setup: IctTradeSetup;
  visualAnnotations: VisualAnnotation[];
  verifiedLiveIct: IctAnalysisReport | null;
  verifiedAnnotatedChart?: AnnotatedChartBuildResult | null;
  fundamentalContext?: FundamentalContextSnapshot | null;
  screenshotObservations: string[];
  liveMarketObservations: string[];
  aiInterpretations: string[];
  unverifiedAssumptions: string[];
  feedDiscrepancies: ScreenshotFeedDiscrepancy;
  beginnerSummary: {
    headline: string;
    whatYouSee: string;
    whatToDo: string;
  };
  directionalConfidence?: number;
  setupQuality?: number;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
  providerMeta: ProviderExecutionMeta;
}

const SCREENSHOT_VISION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isClear: { type: Type.BOOLEAN },
    clarityWarning: { type: Type.STRING },
    detectedPlatform: { type: Type.STRING },
    detectedSymbol: { type: Type.STRING },
    detectedTimeframe: { type: Type.STRING },
    visibleScaleDetected: { type: Type.STRING },
    detectedScaleHigh: { type: Type.NUMBER },
    detectedScaleLow: { type: Type.NUMBER },
    estimatedLastPrice: { type: Type.NUMBER },
    estimatedEntryLow: { type: Type.NUMBER },
    estimatedEntryHigh: { type: Type.NUMBER },
    estimatedStopLoss: { type: Type.NUMBER },
    estimatedTakeProfit1: { type: Type.NUMBER },
    estimatedTakeProfit2: { type: Type.NUMBER },
    estimatedTakeProfit3: { type: Type.NUMBER },
    estimatedDuration: { type: Type.STRING },
    isLongTermSetup: { type: Type.BOOLEAN },
    longTermExplanation: { type: Type.STRING },
    overallDirection: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
    candlestickFormations: { type: Type.ARRAY, items: { type: Type.STRING } },
    marketBehavior: { type: Type.STRING },
    identifiedIctConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
    identifiedSmcConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
    traditionalSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
    screenshotObservations: { type: Type.ARRAY, items: { type: Type.STRING } },
    aiInterpretations: { type: Type.ARRAY, items: { type: Type.STRING } },
    unverifiedAssumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
    supplyDemandZones: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          priceText: { type: Type.STRING },
          direction: { type: Type.STRING, enum: ["bullish", "bearish", "neutral"] },
          reason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ["label", "priceText", "direction", "reason", "confidence"],
      },
    },
    liquidityLevels: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          priceText: { type: Type.STRING },
          direction: { type: Type.STRING, enum: ["bullish", "bearish", "neutral"] },
          reason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ["label", "priceText", "direction", "reason", "confidence"],
      },
    },
    orderBlocks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          priceText: { type: Type.STRING },
          direction: { type: Type.STRING, enum: ["bullish", "bearish", "neutral"] },
          reason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ["label", "priceText", "direction", "reason", "confidence"],
      },
    },
    fairValueGaps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          priceText: { type: Type.STRING },
          direction: { type: Type.STRING, enum: ["bullish", "bearish", "neutral"] },
          reason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ["label", "priceText", "direction", "reason", "confidence"],
      },
    },
    supportAndResistance: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          priceText: { type: Type.STRING },
          direction: { type: Type.STRING, enum: ["bullish", "bearish", "neutral"] },
          reason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ["label", "priceText", "direction", "reason", "confidence"],
      },
    },
    premiumDiscountSummary: { type: Type.STRING },
    potentialReversalAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
    bullishScenario: { type: Type.STRING },
    bullishInvalidation: { type: Type.STRING },
    bearishScenario: { type: Type.STRING },
    bearishInvalidation: { type: Type.STRING },
    suggestedAction: { type: Type.STRING, enum: ["BUY", "SELL", "NO TRADE"] },
    setupType: { type: Type.STRING },
    confidenceScore: { type: Type.NUMBER },
    reasonsFor: { type: Type.ARRAY, items: { type: Type.STRING } },
    reasonsAgainst: { type: Type.ARRAY, items: { type: Type.STRING } },
    visualAnnotations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: [
              "support_resistance",
              "liquidity_pool",
              "order_block",
              "supply_demand",
              "fvg",
              "structure_events",
              "premium_discount",
              "entry_zone",
              "sl_tp",
            ],
          },
          shape: { type: Type.STRING, enum: ["box", "line", "marker"] },
          label: { type: Type.STRING },
          priceText: { type: Type.STRING },
          direction: { type: Type.STRING, enum: ["bullish", "bearish", "neutral"] },
          x1Pct: { type: Type.NUMBER },
          y1Pct: { type: Type.NUMBER },
          x2Pct: { type: Type.NUMBER },
          y2Pct: { type: Type.NUMBER },
          confidence: { type: Type.NUMBER },
          reason: { type: Type.STRING },
        },
        required: [
          "category",
          "shape",
          "label",
          "priceText",
          "direction",
          "x1Pct",
          "y1Pct",
          "x2Pct",
          "y2Pct",
          "confidence",
          "reason",
        ],
      },
    },
  },
  required: [
    "isClear",
    "clarityWarning",
    "detectedPlatform",
    "detectedSymbol",
    "detectedTimeframe",
    "visibleScaleDetected",
    "overallDirection",
    "candlestickFormations",
    "marketBehavior",
    "identifiedIctConcepts",
    "traditionalSignals",
    "liquidityLevels",
    "orderBlocks",
    "fairValueGaps",
    "supportAndResistance",
    "premiumDiscountSummary",
    "potentialReversalAreas",
    "bullishScenario",
    "bullishInvalidation",
    "bearishScenario",
    "bearishInvalidation",
    "suggestedAction",
    "setupType",
    "confidenceScore",
    "reasonsFor",
    "reasonsAgainst",
    "visualAnnotations",
  ],
};

export function evaluateScreenshotLiveDiscrepancy(params: {
  screenshotLastPrice?: number | null;
  liveReport: IctAnalysisReport | null;
  visibleScaleDetected?: string;
}): ScreenshotFeedDiscrepancy {
  const { screenshotLastPrice, liveReport, visibleScaleDetected } = params;
  if (!liveReport) {
    return {
      hasDiscrepancy: false,
      priceDriftPct: null,
      staleScreenshotWarning:
        "No live market feed was matched for this screenshot; treat levels strictly as historical/visual estimates.",
      timestampComparison: "Live feed unavailable for cross-check.",
    };
  }

  const livePx = liveReport.lastPrice;
  const est = typeof screenshotLastPrice === "number" && Number.isFinite(screenshotLastPrice) && screenshotLastPrice > 0
    ? screenshotLastPrice
    : null;

  if (!est || livePx <= 0) {
    return {
      hasDiscrepancy: false,
      priceDriftPct: null,
      staleScreenshotWarning: "",
      timestampComparison: `Live ${liveReport.symbol} (${liveReport.source}) last price is ${livePx}. Could not confirm exact final candle timestamp on image (${visibleScaleDetected || "scale unclear"}).`,
    };
  }

  const driftPct = Number((((livePx - est) / est) * 100).toFixed(2));
  const absDrift = Math.abs(driftPct);
  const hasDiscrepancy = absDrift >= 0.8;

  return {
    hasDiscrepancy,
    priceDriftPct: driftPct,
    staleScreenshotWarning: hasDiscrepancy
      ? `Price discrepancy detected: Screenshot shows ~${est}, while live ${liveReport.source} price is ${livePx} (${driftPct >= 0 ? "+" : ""}${driftPct}% drift). This screenshot may be outdated or from a different contract/feed — do NOT execute based solely on the old image.`
      : "",
    timestampComparison: `Screenshot est. last price ${est} vs live ${liveReport.source} price ${livePx} (${driftPct >= 0 ? "+" : ""}${driftPct}% delta).`,
  };
}

function mapScreenshotModeToEngineMode(mode: ScreenshotAnalysisMode): AnalysisMode {
  if (mode === "ict" || mode === "ict_only") return "ict_only";
  if (mode === "smc_only") return "smc_only";
  if (mode === "traditional") return "existing";
  if (mode === "all_combined") return "all_combined";
  return "ict_smc";
}

function clampPct(n: unknown, fallback = 50): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(2, Math.min(98, Number(num.toFixed(1))));
}

export async function analyzeChartScreenshot(params: {
  imageBase64: string;
  imageMimeType: string;
  symbolInput?: string;
  timeframeInput?: string;
  platform?: ChartPlatform;
  analysisMode?: ScreenshotAnalysisMode;
  visibleScaleHint?: string;
  contextNote?: string;
  accountBalance?: number;
  riskPct?: number;
  accountCurrency?: string;
  memories?: TradingMemory[];
}): Promise<ScreenshotAnalysisReport> {
  const platform = params.platform ?? "Auto";
  const analysisMode = params.analysisMode ?? "ict_smc";
  const engineMode = mapScreenshotModeToEngineMode(analysisMode);
  const cleanSymbolInput = (params.symbolInput || "").trim();
  const cleanTfInput = (params.timeframeInput || "").trim();
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 10000;
  const riskPct = Number(params.riskPct) > 0 ? Number(params.riskPct) : 1.0;
  const accountCurrency = (params.accountCurrency || "USD").toUpperCase();

  // Attempt live OHLCV & fundamental macro verification upfront if instrument is provided
  let verifiedLiveIct: IctAnalysisReport | null = null;
  let fundamentalContext: FundamentalContextSnapshot | null = null;
  if (cleanSymbolInput) {
    const [ictRes, fundRes] = await Promise.allSettled([
      runLiveIctAnalysis({
        symbol: cleanSymbolInput,
        timeframe: cleanTfInput || "1h",
        accountBalance,
        riskPct,
        accountCurrency,
        includeSmt: true,
        analysisMode: engineMode,
      }),
      getFundamentalContextForSymbol(cleanSymbolInput),
    ]);
    if (ictRes.status === "fulfilled") verifiedLiveIct = ictRes.value;
    if (fundRes.status === "fulfilled") fundamentalContext = fundRes.value;
  }

  const verifiedContextBlock = verifiedLiveIct
    ? `\nVERIFIED LIVE MARKET DATA (${verifiedLiveIct.symbol} ${verifiedLiveIct.timeframe.toUpperCase()} via ${verifiedLiveIct.source}):
- Last Verified Price: ${verifiedLiveIct.lastPrice} | ATR14: ${verifiedLiveIct.atr14}
- HTF Bias (${verifiedLiveIct.htfTimeframe.toUpperCase()}): ${verifiedLiveIct.htfBias} | Daily: ${verifiedLiveIct.dailyBias} | Weekly: ${verifiedLiveIct.weeklyBias}
- ICT Structure: ${verifiedLiveIct.marketStructure.trend} (${verifiedLiveIct.marketStructure.latestEvent})
- SMC: Ext ${verifiedLiveIct.smcAnalysis?.externalTrend ?? "Range"} / Int ${verifiedLiveIct.smcAnalysis?.internalTrend ?? "Range"}
- Supply: ${verifiedLiveIct.smcAnalysis?.supplyZones.slice(0, 4).map((s) => `${s.low}-${s.high}`).join(", ") || "None"} | Demand: ${verifiedLiveIct.smcAnalysis?.demandZones.slice(0, 4).map((d) => `${d.low}-${d.high}`).join(", ") || "None"}
- PDH ${verifiedLiveIct.liquidity.pdh ?? "N/A"} | PDL ${verifiedLiveIct.liquidity.pdl ?? "N/A"} | PWH ${verifiedLiveIct.liquidity.pwh ?? "N/A"} | PWL ${verifiedLiveIct.liquidity.pwl ?? "N/A"}
- Active FVGs: ${verifiedLiveIct.imbalances.fvgs.filter((f) => !f.mitigated).slice(-4).map((f) => `${f.direction} ${f.low}-${f.high}`).join(", ") || "None"}
- Active OBs: ${verifiedLiveIct.institutionalZones.orderBlocks.filter((o) => !o.mitigated).slice(-4).map((o) => `${o.direction} ${o.low}-${o.high}`).join(", ") || "None"}
- Range: ${verifiedLiveIct.premiumDiscount.dealingRangeLow}–${verifiedLiveIct.premiumDiscount.dealingRangeHigh} (EQ50: ${verifiedLiveIct.premiumDiscount.equilibrium50}, Zone: ${verifiedLiveIct.premiumDiscount.currentZone})
Cross-check the image against live prices; if image is older or shifted, never claim it matches live state.`
    : `\nNo live OHLCV match yet — treat visual price readings strictly as VISUALLY ESTIMATED.`;

  const fundamentalPromptBlock = fundamentalContext
    ? `\n\n${formatFundamentalContextForPrompt(fundamentalContext)}`
    : "";

  const memories = params.memories ?? [];
  const mistakeGuardrailsBlock = formatMistakeGuardrailsForPrompt(memories, cleanSymbolInput);
  const guardrailsPromptBlock = mistakeGuardrailsBlock ? `\n\n${mistakeGuardrailsBlock}` : "";

  const maxRiskUsd = Number(((accountBalance * riskPct) / 100).toFixed(2));
  const systemInstruction = `You are DPX Trading Signals' senior institutional ICT, SMC, Macro, and Chart Vision analyst.
Rules:
1. NEVER force ICT/SMC concepts without clear visual evidence on the chart.
2. Separate screenshotObservations (objective chart pixels), aiInterpretations (technical + fundamental read), and unverifiedAssumptions (missing scale, unknown HTF/spread). Never present confidence scores as guaranteed probabilities.
3. Distinguish visually estimated prices vs live verified prices; set isClear=false if cropped/blurry or candlesticks are illegible.
4. Read the chart's visible right-side price axis carefully and populate detectedScaleHigh and detectedScaleLow accurately when visible.
5. Focus on mode="${analysisMode}": ict/ict_only (sweeps, MSS, FVG/IFVG, OB/Breaker, OTE, Kill Zones), smc_only (Int/Ext structure, BOS/CHOCH, Supply/Demand, EQH/EQL, Inducement), traditional (candles, S/R, trend direction, breakouts, MAs/oscillators), combined/ict_smc/all_combined (unify ICT+SMC+traditional; note conflicts openly).
6. visualAnnotations (direct markup onto the original screenshot, 0..100 normalized coordinates matching visible chart regions without covering candles or the right price axis — keep markups crisp and restrained like a senior trader's TradingView chart, max 8 highest-conviction items):
   - Mark ONLY levels you can identify confidently from the actual screenshot (omit anything uncertain!).
   - Prioritize: Entry ("entry_zone", "line"), SL and TP1/TP2/TP3 ("sl_tp", "line") anchored across the right side (x1Pct ~55..70 to x2Pct ~92) aligned to the visible price scale so the Long/Short Risk-Reward box renders accurately, 1-2 clearest Order Blocks / Supply-Demand ("order_block" / "supply_demand", "box") or Fair Value Gaps ("fvg", "box"), and the clearest BOS / CHOCH ("structure_events", "marker" or "line") + liquidity sweep ("liquidity_pool", "line" or "marker"). Avoid cluttered overlapping boxes.
7. Respect $${accountBalance.toFixed(2)} wallet (${riskPct}% risk = $${maxRiskUsd.toFixed(2)} max loss).
8. SHORT-TERM PRIORITY & REQUIRED LEVELS: Prioritize short-term setups (10–30 min or 1–4 hours max; 15m/1h preferred, 4h normal upper limit). Every BUY/SELL setup must include 1 Entry, 1 Stop Loss, and 3 Take Profits (estimatedTakeProfit1, estimatedTakeProfit2, estimatedTakeProfit3), estimatedDuration, and invalidation. If holding >4h is expected, set isLongTermSetup=true and explain why in longTermExplanation.
9. STRICT 80-100% CONVICTION GATE & NEWS CAUTION: Output setupExists=true and BUY/SELL ONLY if confidence >= 80, R:R >= 2.0:1, market isn't choppy/overextended, and no contradictory high-impact catalyst blocks execution. Otherwise output action="NO TRADE" and explain why NOT to trade.
10. PAST MISTAKE GUARDRAILS: Check MANDATORY PAST MISTAKE GUARDRAILS below. Never repeat previously learned errors; if current price action matches a logged mistake condition, explain it in aiInterpretations and set action="NO TRADE".`;

  const userPrompt = `Platform: ${platform} | Instrument: ${cleanSymbolInput || "Detect"} | Timeframe: ${cleanTfInput || "Detect"} | Mode: ${analysisMode} | Wallet: $${accountBalance.toFixed(2)} ($${maxRiskUsd.toFixed(2)} risk)
Scale Hint: ${params.visibleScaleHint?.trim() || "None"} | Context: ${params.contextNote?.trim() || "None"}${verifiedContextBlock}${fundamentalPromptBlock}${guardrailsPromptBlock}
Examine the chart screenshot and output the structured technical + fundamental report and precision pixel-aligned annotations.`;

  const { data: vision, providerMeta } = await runProviderStructuredJson<any>({
    label: "Screenshot Chart Vision Analyzer",
    systemInstruction,
    userPrompt,
    geminiSchema: SCREENSHOT_VISION_SCHEMA,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
  });

  const resolvedSymbol = cleanSymbolInput || String(vision.detectedSymbol || "").trim() || "UNKNOWN";
  const resolvedTf = normalizeTimeframe(cleanTfInput || String(vision.detectedTimeframe || "1h"));

  // Second chance to fetch verified live OHLCV & fundamental macro data if vision detected symbol
  if (resolvedSymbol !== "UNKNOWN") {
    const tasks: Array<Promise<void>> = [];
    if (!verifiedLiveIct) {
      tasks.push(
        runLiveIctAnalysis({
          symbol: resolvedSymbol,
          timeframe: resolvedTf,
          accountBalance,
          riskPct,
          accountCurrency,
          includeSmt: true,
          analysisMode: engineMode,
        })
          .then((r) => {
            verifiedLiveIct = r;
          })
          .catch(() => {
            verifiedLiveIct = null;
          })
      );
    }
    if (!fundamentalContext) {
      tasks.push(
        getFundamentalContextForSymbol(resolvedSymbol)
          .then((f) => {
            fundamentalContext = f;
          })
          .catch(() => {
            fundamentalContext = null;
          })
      );
    }
    if (tasks.length > 0) await Promise.allSettled(tasks);
  }

  const priceOriginDefault: "visually_estimated" | "verified_ohlc" = verifiedLiveIct
    ? "verified_ohlc"
    : "visually_estimated";

  const mapLevelList = (rawArr: any): ScreenshotLevelItem[] => {
    if (!Array.isArray(rawArr)) return [];
    return rawArr.slice(0, 8).map((item: any) => ({
      label: String(item?.label || "Zone"),
      priceText: String(item?.priceText || "Visually estimated"),
      origin:
        verifiedLiveIct && /\d/.test(String(item?.priceText || ""))
          ? "visually_estimated"
          : "visually_estimated",
      direction:
        item?.direction === "bullish" || item?.direction === "bearish"
          ? item.direction
          : "neutral",
      reason: String(item?.reason || ""),
      confidence: Math.max(10, Math.min(95, Number(item?.confidence) || 65)),
    }));
  };

  const annotations: VisualAnnotation[] = Array.isArray(vision.visualAnnotations)
    ? vision.visualAnnotations.slice(0, 12).map((a: any, idx: number) => ({
        id: `vann_${idx}`,
        category: a?.category || "support_resistance",
        shape: a?.shape === "box" || a?.shape === "marker" ? a.shape : "line",
        label: String(a?.label || "Zone"),
        priceText: String(a?.priceText || ""),
        priceOrigin: "visually_estimated",
        direction:
          a?.direction === "bullish" || a?.direction === "bearish" ? a.direction : "neutral",
        x1Pct: clampPct(a?.x1Pct, 10),
        y1Pct: clampPct(a?.y1Pct, 30 + idx * 5),
        x2Pct: clampPct(a?.x2Pct, 88),
        y2Pct: clampPct(a?.y2Pct, 35 + idx * 5),
        confidence: Math.max(10, Math.min(95, Number(a?.confidence) || 68)),
        reason: String(a?.reason || ""),
      }))
    : [];

  const isClear = Boolean(vision.isClear);
  const priceVerificationMode: ScreenshotAnalysisReport["priceVerificationMode"] = !isClear
    ? "unclear_screenshot"
    : verifiedLiveIct
      ? "verified_ohlcv_fused"
      : "visually_estimated_only";

  const priceVerificationNote =
    priceVerificationMode === "verified_ohlcv_fused"
      ? `Screenshot levels are visually estimated from the image, paired against verified live OHLCV data for ${verifiedLiveIct!.symbol} (${verifiedLiveIct!.timeframe.toUpperCase()}, Last: ${verifiedLiveIct!.lastPrice} via ${verifiedLiveIct!.source}).`
      : priceVerificationMode === "visually_estimated_only"
        ? "All price levels below are VISUALLY ESTIMATED from the screenshot image only (no live OHLCV verification feed matched). Verify exact bid/ask quotes on your broker before placing orders."
        : `Screenshot clarity warning: ${vision.clarityWarning || "Price scale or candlesticks are partially unclear."} Provide instrument, timeframe, and clear price axis for verified pricing.`;

  const suggestedActionRaw = String(vision.suggestedAction || "NO TRADE").toUpperCase();
  let action: IctTradeAction =
    !isClear || suggestedActionRaw === "NO TRADE"
      ? "NO TRADE"
      : suggestedActionRaw === "BUY"
        ? "BUY"
        : suggestedActionRaw === "SELL"
          ? "SELL"
          : "NO TRADE";

  const direction: IctBias =
    vision.overallDirection === "Bullish" || vision.overallDirection === "Bearish"
      ? vision.overallDirection
      : "Neutral";

  let rawConfidence = Math.max(15, Math.min(96, Number(vision.confidenceScore) || (isClear ? 65 : 30)));
  const extraRejectReasons: string[] = [];

  // Build position sizing if clear Entry & SL numbers exist (only fuse verifiedLiveIct SL/TP when screenshot scale matches live feed)
  const estEntryLow = Number(vision.estimatedEntryLow);
  const estEntryHigh = Number(vision.estimatedEntryHigh);
  const estLast = Number(vision.estimatedLastPrice);
  const estSl = Number(vision.estimatedStopLoss);
  const estTp1 = Number(vision.estimatedTakeProfit1);
  const estTp2 = Number(vision.estimatedTakeProfit2);
  const estTp3 = Number(vision.estimatedTakeProfit3);

  const feedDiscrepancies = evaluateScreenshotLiveDiscrepancy({
    screenshotLastPrice: Number.isFinite(estLast) ? estLast : null,
    liveReport: verifiedLiveIct,
    visibleScaleDetected: String(vision.visibleScaleDetected || ""),
  });

  const canFallbackLiveLevels = Boolean(verifiedLiveIct && !feedDiscrepancies.hasDiscrepancy);

  const aiHasEntry =
    Number.isFinite(estEntryLow) &&
    Number.isFinite(estEntryHigh) &&
    estEntryLow > 0 &&
    estEntryHigh > 0;
  const aiHasBracket =
    aiHasEntry &&
    Number.isFinite(estSl) &&
    estSl > 0 &&
    Number.isFinite(estTp1) &&
    estTp1 > 0;

  // Never mix partial AI levels with live ICT SL/TP unless the AI direction matches live ICT
  const liveSameDir = Boolean(
    verifiedLiveIct &&
      canFallbackLiveLevels &&
      (verifiedLiveIct.setup.marketDirection === direction || direction === "Neutral")
  );
  const useLiveSetupLevels = Boolean(!aiHasBracket && liveSameDir && verifiedLiveIct);

  const entryTrigger = !isClear
    ? null
    : aiHasEntry
      ? roundPrice((estEntryLow + estEntryHigh) / 2)
      : Number.isFinite(estLast) && estLast > 0
        ? roundPrice(estLast)
        : liveSameDir && verifiedLiveIct
          ? verifiedLiveIct.setup.entryZone.triggerPrice ?? verifiedLiveIct.lastPrice
          : null;

  const stopLoss = !isClear
    ? null
    : Number.isFinite(estSl) && estSl > 0
      ? roundPrice(estSl)
      : useLiveSetupLevels
        ? verifiedLiveIct!.setup.stopLoss
        : null;
  const takeProfit1 = !isClear
    ? null
    : Number.isFinite(estTp1) && estTp1 > 0
      ? roundPrice(estTp1)
      : useLiveSetupLevels
        ? verifiedLiveIct!.setup.takeProfit1
        : null;
  const takeProfit2 = !isClear
    ? null
    : Number.isFinite(estTp2) && estTp2 > 0
      ? roundPrice(estTp2)
      : useLiveSetupLevels
        ? verifiedLiveIct!.setup.takeProfit2
        : null;
  const takeProfit3 = !isClear
    ? null
    : Number.isFinite(estTp3) && estTp3 > 0
      ? roundPrice(estTp3)
      : useLiveSetupLevels
        ? verifiedLiveIct!.setup.takeProfit3
        : null;

  const activeDirForRr: "BUY" | "SELL" | null =
    action === "BUY" || action === "SELL"
      ? action
      : direction === "Bullish"
        ? "BUY"
        : direction === "Bearish"
          ? "SELL"
          : null;

  const rrGeometry =
    activeDirForRr !== null
      ? validateRiskRewardAndGeometry({
          direction: activeDirForRr,
          entryPrice: entryTrigger,
          stopLoss,
          takeProfit1,
          takeProfit2,
          takeProfit3,
          invalidationLevel: stopLoss,
        })
      : null;

  const riskRewardRatio: number | null = rrGeometry?.validGeometry ? rrGeometry.riskRewardRatio : null;

  if (rrGeometry && !rrGeometry.validGeometry && (action !== "NO TRADE" || stopLoss !== null || takeProfit1 !== null)) {
    extraRejectReasons.push(...rrGeometry.errors);
  }

  if (verifiedLiveIct && direction !== "Neutral") {
    const liveDir = verifiedLiveIct.setup.marketDirection;
    if (liveDir !== "Neutral" && liveDir !== direction) {
      rawConfidence = Math.min(rawConfidence, 48);
      extraRejectReasons.push(
        `FIRM NO TRADE: Live OHLCV market direction (${liveDir}) contradicts screenshot bias (${direction}).`
      );
    } else if (verifiedLiveIct.htfBias !== "Neutral" && verifiedLiveIct.htfBias !== direction) {
      rawConfidence = Math.min(rawConfidence, 58);
      extraRejectReasons.push(
        `FIRM NO TRADE: Higher timeframe (${verifiedLiveIct.htfTimeframe.toUpperCase()}) is ${verifiedLiveIct.htfBias}, opposing screenshot ${direction}.`
      );
    }
  }

  if (feedDiscrepancies.hasDiscrepancy) {
    rawConfidence = Math.min(rawConfidence, 55);
    extraRejectReasons.push(
      `FIRM NO TRADE: Screenshot price differs from live market quote by ${Math.abs(feedDiscrepancies.priceDriftPct ?? 0).toFixed(2)}% — chart is stale.`
    );
  }

  if (!isClear) {
    rawConfidence = Math.min(rawConfidence, 38);
    extraRejectReasons.push(
      "FIRM NO TRADE: Chart screenshot is blurry, cropped, or missing legible candlesticks/price scale. DPX will never guess or fake levels — entering anyway is strictly at your own risk."
    );
    action = "NO TRADE";
  }

  if (fundamentalContext?.highImpactCautionActive && fundamentalContext.highImpactCautionReason) {
    extraRejectReasons.push(
      `HIGH-IMPACT EVENT RISK: ${fundamentalContext.highImpactCautionReason}`
    );
    rawConfidence = Math.min(rawConfidence, 74);
  }

  const alignedWithLive =
    !verifiedLiveIct ||
    direction === "Neutral" ||
    verifiedLiveIct.setup.marketDirection === "Neutral" ||
    verifiedLiveIct.setup.marketDirection === direction;
  const matchedGuardrails = findMatchingMistakeWarnings(memories, {
    symbol: verifiedLiveIct?.symbol || resolvedSymbol,
    direction,
    htfBias: verifiedLiveIct?.htfBias,
    overextended: verifiedLiveIct?.quant.indicators.overextended,
    aligned: alignedWithLive,
  });
  const criticalGuardrailTriggered = matchedGuardrails.some((w) =>
    /#(against_htf_bias|visual_quant_conflict|chasing_overextended)/.test(w)
  );
  if (criticalGuardrailTriggered) {
    rawConfidence = Math.min(rawConfidence, 65);
    extraRejectReasons.push(...matchedGuardrails);
  }

  const resolvedDataQuality: DataQualityReport = verifiedLiveIct?.dataQuality ?? {
    status: isClear ? "DEGRADED" : "DATA_ERROR",
    freshness: verifiedLiveIct ? "delayed" : isClear ? "unavailable" : "unavailable",
    barCount: verifiedLiveIct?.bars.length ?? 0,
    htfBarCount: verifiedLiveIct ? verifiedLiveIct.bars.length : 0,
    latestBarTimeIso: null,
    ageMinutes: null,
    corruptBarCount: 0,
    nonMonotonicCount: 0,
    incompleteAggregatedBars: 0,
    timeframeConsistent: true,
    detectedIntervalMinutes: null,
    expectedIntervalMinutes: 60,
    isTradableData: isClear,
    warnings: !verifiedLiveIct ? ["No live OHLCV feed available to verify screenshot coordinates."] : [],
    errors: !isClear ? ["Chart screenshot is unclear or unreadable."] : [],
  };

  const resolvedDealingZone: DealingZoneReport = verifiedLiveIct
    ? calculateDealingZone({
        swingHigh: verifiedLiveIct.premiumDiscount.dealingRangeHigh,
        swingLow: verifiedLiveIct.premiumDiscount.dealingRangeLow,
        currentPrice: verifiedLiveIct.lastPrice,
        directionBias: direction,
        proposedEntryLow: Number.isFinite(estEntryLow) && estEntryLow > 0 ? estEntryLow : entryTrigger,
        proposedEntryHigh: Number.isFinite(estEntryHigh) && estEntryHigh > 0 ? estEntryHigh : entryTrigger,
        proposedTriggerPrice: entryTrigger,
      })
    : calculateDealingZone({
        swingHigh: Number(vision.detectedScaleHigh) || Math.max(entryTrigger ?? 0, stopLoss ?? 0, takeProfit1 ?? 0),
        swingLow: Number(vision.detectedScaleLow) || Math.min(entryTrigger ?? 0, stopLoss ?? 0, takeProfit1 ?? 0),
        currentPrice: Number.isFinite(estLast) && estLast > 0 ? estLast : entryTrigger ?? 0,
        directionBias: direction,
        proposedEntryLow: Number.isFinite(estEntryLow) && estEntryLow > 0 ? estEntryLow : entryTrigger,
        proposedEntryHigh: Number.isFinite(estEntryHigh) && estEntryHigh > 0 ? estEntryHigh : entryTrigger,
        proposedTriggerPrice: entryTrigger,
      });

  const qualification = qualifyTradingAnalysis({
    directionBias: direction,
    proposedDirection: action,
    directionalConfidence: rawConfidence,
    htfBias: verifiedLiveIct?.htfBias ?? "Neutral",
    timeframe: resolvedTf,
    htfTimeframe: verifiedLiveIct?.htfTimeframe,
    dataQuality: resolvedDataQuality,
    dealingZone: resolvedDealingZone,
    hasStructureEvidence:
      (verifiedLiveIct?.marketStructure.events.length ?? 0) > 0 ||
      Boolean(vision.marketBehavior && String(vision.marketBehavior).length > 15),
    structureDescription: verifiedLiveIct?.marketStructure.latestEvent ?? String(vision.marketBehavior || ""),
    hasFvgOrZoneEvidence:
      (Array.isArray(vision.fairValueGaps) && vision.fairValueGaps.length > 0) ||
      (Array.isArray(vision.orderBlocks) && vision.orderBlocks.length > 0) ||
      (Array.isArray(vision.supplyDemandZones) && vision.supplyDemandZones.length > 0) ||
      Boolean(verifiedLiveIct && (verifiedLiveIct.imbalances.fvgs.length > 0 || verifiedLiveIct.institutionalZones.orderBlocks.length > 0)),
    hasLiquidityEvidence:
      (Array.isArray(vision.liquidityLevels) && vision.liquidityLevels.length > 0) ||
      Boolean(verifiedLiveIct && (verifiedLiveIct.liquidity.pools.length > 0 || verifiedLiveIct.liquidity.sweeps.length > 0)),
    entryPrice: entryTrigger,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    invalidationLevel: stopLoss,
    methodologyConflictBlocked: extraRejectReasons.some((r) => r.includes("contradicts") || r.includes("opposing") || r.includes("stale")),
    macroCautionBlocked: Boolean(fundamentalContext?.highImpactCautionActive),
    macroCautionReason: fundamentalContext?.highImpactCautionReason ?? undefined,
  });

  if (qualification.finalStatus !== "QUALIFIED" || extraRejectReasons.length > 0) {
    if (action !== "NO TRADE") {
      if (rawConfidence < 80) {
        extraRejectReasons.push(
          `FIRM NO TRADE: Directional score ${rawConfidence}/100 (below strict 80–100 threshold).`
        );
      }
      if (qualification.setupQuality < 80) {
        extraRejectReasons.push(
          `FIRM NO TRADE: Setup quality ${qualification.setupQuality}/100 (below strict 80/100 threshold).`
        );
      }
      if (riskRewardRatio === null || riskRewardRatio < 2.0) {
        extraRejectReasons.push(
          `FIRM NO TRADE: Risk-to-Reward (${riskRewardRatio ?? "invalid"}:1) fails 2.0:1 geometry & ratio minimum.`
        );
      }
    }
    action = "NO TRADE";
  }

  const detectedScaleLow = Number(vision.detectedScaleLow);
  const detectedScaleHigh = Number(vision.detectedScaleHigh);
  const refinedAnnotations = refineScreenshotAnnotations({
    rawAnnotations: annotations,
    action,
    isClear,
    entryPrice: entryTrigger,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    scaleLow: Number.isFinite(detectedScaleLow) && detectedScaleLow > 0 ? detectedScaleLow : null,
    scaleHigh: Number.isFinite(detectedScaleHigh) && detectedScaleHigh > 0 ? detectedScaleHigh : null,
  });

  const instrumentSpec = normalizeSymbol(verifiedLiveIct?.symbol || resolvedSymbol);
  const positionSizing =
    action !== "NO TRADE" && entryTrigger && stopLoss && entryTrigger !== stopLoss
      ? calculatePositionSize({
          instrument: instrumentSpec,
          accountBalance,
          accountCurrency,
          riskPct,
          entryPrice: entryTrigger,
          stopLossPrice: stopLoss,
        })
      : null;

  const isLongTermSetup =
    action !== "NO TRADE" &&
    (Boolean(vision.isLongTermSetup) ||
      resolvedTf === "1d" ||
      resolvedTf === "1w" ||
      resolvedTf === "1M" ||
      /\b(day|days|week|weeks|long[-\s]*term|6h|8h|12h|24h)\b/i.test(String(vision.estimatedDuration || "")));

  const estimatedDuration =
    action === "NO TRADE"
      ? "No Active Trade — Stand Aside"
      : String(vision.estimatedDuration || "").trim() ||
        (resolvedTf === "1m"
          ? "3–12 minutes (micro scalp)"
          : resolvedTf === "3m"
            ? "5–20 minutes (short-term scalp)"
            : resolvedTf === "5m"
              ? "10–30 minutes (short-term scalp)"
              : resolvedTf === "15m"
                ? "15–45 minutes (up to 1.5 hours max)"
                : resolvedTf === "30m"
                  ? "30 minutes – 2.5 hours"
                  : resolvedTf === "1h"
                    ? "1–4 hours max"
                    : resolvedTf === "4h" && !isLongTermSetup
                      ? "2–4 hours (upper limit for normal setup)"
                      : "Long-Term Setup · 6–24 hours+");

  const longTermExplanation = isLongTermSetup
    ? String(vision.longTermExplanation || "").trim() ||
      `Timeframe ${resolvedTf.toUpperCase()} swing/expansion targets are expected to take longer than 4 hours.`
    : undefined;

  const setup: IctTradeSetup = {
    instrument: verifiedLiveIct?.symbol || resolvedSymbol,
    action,
    marketDirection: direction,
    higherTimeframeBias: verifiedLiveIct?.htfBias ?? direction,
    setupType:
      action === "NO TRADE"
        ? "NO TRADE — Stand Aside (Fails 80% Institutional Gate)"
        : isLongTermSetup
          ? `Long-Term Setup · ${String(vision.setupType || "Screenshot Technical + ICT Setup")}`
          : String(vision.setupType || "Screenshot Technical + ICT Setup (80%+ Verified)"),
    entryZone: {
      low: Number.isFinite(estEntryLow) && estEntryLow > 0 ? roundPrice(estEntryLow) : entryTrigger ?? 0,
      high: Number.isFinite(estEntryHigh) && estEntryHigh > 0 ? roundPrice(estEntryHigh) : entryTrigger ?? 0,
      triggerPrice: entryTrigger,
    },
    entryConfirmationConditions:
      action === "NO TRADE"
        ? [
            "FIRM NO TRADE — Do NOT enter. Setup failed DPX's strict 80–100% institutional accuracy gate. If you still choose to enter, you do so strictly at your own risk.",
          ]
        : [
            `Confirm reaction inside entry zone (${priceOriginDefault === "verified_ohlc" ? "cross-check live quote" : "visually estimated"})`,
            "Wait for lower-timeframe MSS/engulfing confirmation before execution",
          ],
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    riskRewardRatio,
    estimatedDuration,
    horizonCategory:
      action === "NO TRADE"
        ? "no_trade"
        : isLongTermSetup
          ? "long_term_gt_4h"
          : resolvedTf === "1m" || resolvedTf === "3m" || resolvedTf === "5m" || resolvedTf === "15m"
            ? "scalp_10_30m"
            : "intraday_1_4h",
    isLongTermSetup,
    longTermExplanation,
    positionSizing,
    keyInvalidationLevel: stopLoss,
    supportingConcepts: Array.isArray(vision.identifiedIctConcepts) ? vision.identifiedIctConcepts : [],
    reasonsFor: Array.isArray(vision.reasonsFor) ? vision.reasonsFor : [],
    reasonsAgainst: [
      ...extraRejectReasons,
      ...(Array.isArray(vision.reasonsAgainst) ? vision.reasonsAgainst : []),
      ...(priceVerificationMode !== "verified_ohlcv_fused"
        ? ["Screenshot-only prices are visually estimated — verify live bid/ask & spread on broker."]
        : []),
    ],
    confidenceScore: qualification.directionalConfidence,
    directionalConfidence: qualification.directionalConfidence,
    setupQuality: qualification.setupQuality,
    institutionalGate: qualification.institutionalGate,
    dataQuality: qualification.dataQuality,
    dealingZone: qualification.dealingZone,
    finalStatus: qualification.finalStatus,
    publicationEligibility: qualification.publicationEligibility,
    timeframe: resolvedTf,
    timestamp: new Date().toISOString(),
  };

  const screenshotObservations: string[] =
    Array.isArray(vision.screenshotObservations) && vision.screenshotObservations.length > 0
      ? vision.screenshotObservations.map((x: unknown) => String(x))
      : [
          `Platform detected: ${(vision.detectedPlatform as string) || platform} · Visible scale: ${vision.visibleScaleDetected || "Unclear"}`,
          `Candlesticks & behavior: ${String(vision.marketBehavior || "Visual structure scanned.")}`,
          ...(Array.isArray(vision.candlestickFormations) ? vision.candlestickFormations.map((f: unknown) => `Formation: ${String(f)}`) : []),
        ];

  const liveMarketObservations: string[] = verifiedLiveIct
    ? [
        `Live feed (${verifiedLiveIct.source}): ${verifiedLiveIct.symbol} last verified price is ${verifiedLiveIct.lastPrice} (${verifiedLiveIct.timeframe.toUpperCase()}).`,
        `HTF (${verifiedLiveIct.htfTimeframe.toUpperCase()}): ${verifiedLiveIct.htfBias} · SMC External: ${verifiedLiveIct.smcAnalysis?.externalTrend ?? "Range"} / Internal: ${verifiedLiveIct.smcAnalysis?.internalTrend ?? "Range"}.`,
        `PDH ${verifiedLiveIct.liquidity.pdh ?? "—"} / PDL ${verifiedLiveIct.liquidity.pdl ?? "—"} · Zone: ${verifiedLiveIct.premiumDiscount.currentZone}.`,
        ...(feedDiscrepancies.staleScreenshotWarning ? [feedDiscrepancies.staleScreenshotWarning] : []),
      ]
    : ["No verified live exchange/market feed matched — live price cross-check unavailable."];

  const aiInterpretations: string[] = [
    ...(Array.isArray(vision.aiInterpretations) && vision.aiInterpretations.length > 0
      ? vision.aiInterpretations.map((x: unknown) => String(x))
      : [
          `Directional read: ${direction} (${setup.setupType})`,
          ...(Array.isArray(vision.identifiedIctConcepts) ? vision.identifiedIctConcepts.map((c: unknown) => `ICT: ${String(c)}`) : []),
          ...(Array.isArray(vision.identifiedSmcConcepts) ? vision.identifiedSmcConcepts.map((c: unknown) => `SMC: ${String(c)}`) : []),
        ]),
    ...matchedGuardrails.filter((w) => !extraRejectReasons.includes(w)),
  ];

  const unverifiedAssumptions: string[] = [
    ...(Array.isArray(vision.unverifiedAssumptions) ? vision.unverifiedAssumptions.map((x: unknown) => String(x)) : []),
    ...(!cleanSymbolInput ? ["Instrument was auto-detected from screenshot pixels rather than explicitly entered by user."] : []),
    ...(!cleanTfInput ? ["Timeframe was inferred from the screenshot rather than manually confirmed."] : []),
    ...(priceVerificationMode !== "verified_ohlcv_fused"
      ? ["Chart levels are visually estimated — live broker spread, slippage, and exact candle close are not verified."]
      : []),
  ];

  const beginnerSummary = {
    headline:
      action === "BUY"
        ? `High-Conviction Buy Setup (${rawConfidence}%) — Confirm Pullback`
        : action === "SELL"
          ? `High-Conviction Sell Setup (${rawConfidence}%) — Watch Supply Rejection`
          : `DO NOT TRADE (${rawConfidence}% Conviction) — Fails 80% Gate`,
    whatYouSee: String(vision.marketBehavior || "Price structure and institutional zones mapped from your screenshot."),
    whatToDo:
      action === "NO TRADE"
        ? "FIRM DECISION: Do NOT trade this chart right now. The setup lacks 80–100% institutional alignment or acceptable 2.0:1+ R:R. If you choose to enter anyway, it is strictly at your own risk."
        : `Wait for price near ${setup.entryZone.low}–${setup.entryZone.high}, verify live broker price matches${feedDiscrepancies.hasDiscrepancy ? " (WARNING: live price shifted since screenshot)" : ""}, and protect with Stop Loss ${stopLoss ?? "below swing"}.`,
  };

  const verifiedAnnotatedChart = verifiedLiveIct
    ? buildVerifiedAnnotatedChartSvg({
        symbol: verifiedLiveIct.symbol,
        timeframe: verifiedLiveIct.timeframe,
        bars: verifiedLiveIct.bars,
        ictReport: verifiedLiveIct,
        tradeLevels: {
          action,
          entry: entryTrigger,
          stopLoss,
          tp1: takeProfit1,
          tp2: takeProfit2,
          tp3: takeProfit3,
          trendLabel: `${verifiedLiveIct.marketStructure.trend} · HTF ${verifiedLiveIct.htfBias}`,
        },
        sourceLabel: verifiedLiveIct.source,
        dataFreshness: verifiedLiveIct.feedStatus?.dataFreshness || "live_rest",
      })
    : null;

  return {
    id: `scr_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    platform: (vision.detectedPlatform as ChartPlatform) || platform,
    analysisMode,
    instrument: verifiedLiveIct?.symbol || resolvedSymbol,
    timeframe: resolvedTf,
    isClear,
    clarityWarning: String(vision.clarityWarning || ""),
    priceVerificationMode,
    priceVerificationNote,
    visibleScaleDetected: String(vision.visibleScaleDetected || "Not clearly legible"),
    candlestickFormations: Array.isArray(vision.candlestickFormations) ? vision.candlestickFormations : [],
    marketBehavior: String(vision.marketBehavior || ""),
    overallDirection: direction,
    identifiedIctConcepts: Array.isArray(vision.identifiedIctConcepts) ? vision.identifiedIctConcepts : [],
    identifiedSmcConcepts: Array.isArray(vision.identifiedSmcConcepts)
      ? vision.identifiedSmcConcepts
      : verifiedLiveIct?.smcAnalysis?.evidence.slice(0, 3) ?? [],
    traditionalSignals: Array.isArray(vision.traditionalSignals) ? vision.traditionalSignals : [],
    liquidityLevels: mapLevelList(vision.liquidityLevels),
    orderBlocks: mapLevelList(vision.orderBlocks),
    supplyDemandZones: mapLevelList(vision.supplyDemandZones),
    fairValueGaps: mapLevelList(vision.fairValueGaps),
    supportAndResistance: mapLevelList(vision.supportAndResistance),
    premiumDiscountSummary: String(vision.premiumDiscountSummary || ""),
    potentialReversalAreas: Array.isArray(vision.potentialReversalAreas) ? vision.potentialReversalAreas : [],
    bullishScenario: String(vision.bullishScenario || ""),
    bullishInvalidation: String(vision.bullishInvalidation || ""),
    bearishScenario: String(vision.bearishScenario || ""),
    bearishInvalidation: String(vision.bearishInvalidation || ""),
    setupExists: action !== "NO TRADE",
    setup,
    visualAnnotations: refinedAnnotations,
    verifiedLiveIct,
    verifiedAnnotatedChart,
    fundamentalContext,
    screenshotObservations,
    liveMarketObservations: [
      ...liveMarketObservations,
      ...(fundamentalContext?.verifiedFactsSummary ?? []).slice(0, 3),
    ],
    aiInterpretations,
    unverifiedAssumptions: [
      ...unverifiedAssumptions,
      SCORING_METHODOLOGY.disclaimer,
    ],
    feedDiscrepancies,
    beginnerSummary,
    directionalConfidence: qualification.directionalConfidence,
    setupQuality: qualification.setupQuality,
    institutionalGate: qualification.institutionalGate,
    dataQuality: qualification.dataQuality,
    dealingZone: qualification.dealingZone,
    finalStatus: qualification.finalStatus,
    publicationEligibility: qualification.publicationEligibility,
    scoringMethodology: SCORING_METHODOLOGY,
    providerMeta,
  };
}
