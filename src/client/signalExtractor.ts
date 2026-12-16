import {
  DEFAULT_SIGNAL_EXECUTION_NOTE,
  buildDefaultBreakevenRule,
  isCryptoSignalCategory,
  resolveSignalCategory,
} from "../shared/cryptoSignalFormat";
import {
  AdminSignalRecord,
  AnalysisDecisionStatus,
  ConfluenceReport,
  DataQualityReport,
  DealingZoneReport,
  HybridBrief,
  IctAnalysisReport,
  IctTradeSetup,
  InstitutionalGateResult,
  PublicationEligibility,
  ScreenshotAnalysisReport,
} from "./types";

export interface AdminSignalDraft {
  symbol: string;
  category: AdminSignalRecord["category"];
  direction: "BUY" | "SELL";
  timeframe: string;
  tier: "free" | "premium";
  confidenceScore: number;
  directionalConfidence?: number;
  setupQuality?: number;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  takeProfit3?: string;
  leverage?: string;
  breakevenRule?: string;
  capitalAllocationPct?: string;
  executionNote?: string;
  estimatedDuration?: string;
  isLongTermSetup?: boolean;
  riskRewardRatio: string;
  invalidationLevel: string;
  previewSummary: string;
  marketContext: string;
  educationalExplanation: string;
  ictSmcEvidence: string[];
  chartImageUrl?: string;
  wasWaitOrNoTrade: boolean;
  sourceLabel: string;
}

export function inferSignalCategory(rawSymbol: string): AdminSignalRecord["category"] {
  return resolveSignalCategory(undefined, rawSymbol);
}

function cleanSymbol(raw: string): string {
  const token = raw.trim().split(/[\s—·/]+/)[0] || "BTCUSDT";
  return token.toUpperCase().replace(/[^A-Z0-9_-]/g, "") || "BTCUSDT";
}

function formatRange(low: number, high: number): string {
  if (!Number.isFinite(low) && !Number.isFinite(high)) return "Market Zone";
  if (!Number.isFinite(low)) return String(high);
  if (!Number.isFinite(high) || low === high) return String(low);
  return `${low} – ${high}`;
}

export function buildSignalDraftFromBrief(
  brief: HybridBrief,
  quant?: ConfluenceReport
): AdminSignalDraft {
  const parts = brief.symbolAndTimeframe.split(/[\s—·-]+/).filter(Boolean);
  const symbol = cleanSymbol(quant?.symbol || parts[0] || "BTCUSDT");
  const timeframe = (quant?.timeframe || parts[1] || "1h").toLowerCase();
  const isWait =
    brief.suggestedAction === "Wait" ||
    (brief.qualification !== undefined && brief.qualification.finalStatus !== "QUALIFIED");
  const direction: "BUY" | "SELL" =
    brief.suggestedAction === "Sell"
      ? "SELL"
      : brief.suggestedAction === "Buy"
        ? "BUY"
        : brief.combinedBias === "Bearish"
          ? "SELL"
          : "BUY";

  const qual = brief.qualification;
  const confidenceScore =
    qual?.directionalConfidence ??
    (brief.confidence === "High" ? 86 : brief.confidence === "Medium" ? 74 : 58);
  const category = inferSignalCategory(symbol);
  const isCrypto = isCryptoSignalCategory(category, symbol);
  const entryZone =
    brief.howToPlaceTrade.entryZone ||
    (isCrypto ? "Market Price" : "Market Execution");
  const takeProfit1 =
    brief.howToPlaceTrade.takeProfit1 ||
    brief.howToPlaceTrade.takeProfitOrder ||
    "Liquidity Draw TP1";

  return {
    symbol,
    category,
    direction,
    timeframe,
    tier: "premium",
    confidenceScore,
    directionalConfidence: qual?.directionalConfidence,
    setupQuality: qual?.setupQuality,
    institutionalGate: qual?.institutionalGate,
    dataQuality: qual?.dataQuality,
    dealingZone: qual?.dealingZone,
    finalStatus: qual?.finalStatus,
    publicationEligibility: qual?.publicationEligibility,
    entryZone,
    stopLoss: brief.howToPlaceTrade.stopLossOrder || brief.keyLevels.invalidation || "Invalidation level",
    takeProfit1,
    takeProfit2:
      brief.howToPlaceTrade.takeProfit2 ||
      (direction === "BUY" ? brief.keyLevels.resistance : brief.keyLevels.support)
        ?.split(/[,;\n|]+/)
        .map((s) => s.trim())
        .filter((s) => s && s !== brief.howToPlaceTrade.takeProfitOrder)[0] ||
      "",
    takeProfit3: brief.howToPlaceTrade.takeProfit3 || "",
    leverage: undefined,
    breakevenRule: !isCrypto
      ? buildDefaultBreakevenRule(entryZone, takeProfit1)
      : undefined,
    capitalAllocationPct: undefined,
    executionNote: DEFAULT_SIGNAL_EXECUTION_NOTE,
    estimatedDuration: brief.holdingPeriod?.approximateDuration || "",
    isLongTermSetup: Boolean(brief.holdingPeriod?.isLongTermSetup || brief.holdingPeriod?.type === "Long-Term Setup"),
    riskRewardRatio: brief.riskRewardCheck.ratio || "1:2.0",
    invalidationLevel: brief.keyLevels.invalidation || brief.howToPlaceTrade.stopLossOrder || "",
    previewSummary: (brief.summary || `${symbol} ${timeframe.toUpperCase()} setup`).slice(0, 220),
    marketContext: `${brief.higherTimeframeContext} — ${brief.structureAndInstitutionalMap.marketStructure}`.slice(
      0,
      600
    ),
    educationalExplanation:
      brief.teachingNote ||
      brief.whyPriceMayMoveThisWay ||
      "Wait for candle confirmation inside the marked entry zone and evaluate personal risk tolerances before execution.",
    ictSmcEvidence: [
      brief.structureAndInstitutionalMap.liquidityAndZones,
      brief.structureAndInstitutionalMap.volumeAndTrendStrength,
      brief.toolsSkillChecklist?.institutionalSmc,
      brief.toolsSkillChecklist?.marketStructure,
    ]
      .map((s) => s?.trim())
      .filter((s): s is string => typeof s === "string" && s.length > 2)
      .slice(0, 6),
    wasWaitOrNoTrade: isWait,
    sourceLabel: "Hybrid AI Brief",
  };
}

export function buildSignalDraftFromIctSetup(
  setup: IctTradeSetup,
  report?: Partial<IctAnalysisReport>
): AdminSignalDraft {
  const symbol = cleanSymbol(setup.instrument || report?.symbol || "BTCUSDT");
  const timeframe = (setup.timeframe || report?.timeframe || "1h").toLowerCase();
  const finalStatus = setup.finalStatus ?? report?.finalStatus;
  const isWait =
    setup.action === "NO TRADE" ||
    (finalStatus !== undefined && finalStatus !== "QUALIFIED");
  const direction: "BUY" | "SELL" =
    setup.action === "SELL"
      ? "SELL"
      : setup.action === "BUY"
        ? "BUY"
        : setup.higherTimeframeBias === "Bearish" || setup.marketDirection === "Bearish"
          ? "SELL"
          : "BUY";

  const entryLow = setup.entryZone?.low;
  const entryHigh = setup.entryZone?.high;
  const tp1 = setup.takeProfit1 !== null ? String(setup.takeProfit1) : "";
  const tp2 = setup.takeProfit2 !== null ? String(setup.takeProfit2) : "";
  const tp3 = setup.takeProfit3 !== null && setup.takeProfit3 !== undefined ? String(setup.takeProfit3) : "";
  const sl = setup.stopLoss !== null ? String(setup.stopLoss) : "";

  const rrString =
    setup.riskRewardRatio !== null && Number.isFinite(setup.riskRewardRatio)
      ? `1:${Number(setup.riskRewardRatio).toFixed(1)}`
      : "—";

  const confidenceScore = Math.max(
    0,
    Math.min(100, Math.round(setup.directionalConfidence ?? setup.confidenceScore ?? 0))
  );
  const category = inferSignalCategory(symbol);
  const isCrypto = isCryptoSignalCategory(category, symbol);
  const entryZone = formatRange(entryLow, entryHigh);

  return {
    symbol,
    category,
    direction,
    timeframe,
    tier: "premium",
    confidenceScore,
    directionalConfidence: setup.directionalConfidence ?? report?.directionalConfidence,
    setupQuality: setup.setupQuality ?? report?.setupQuality,
    institutionalGate: setup.institutionalGate ?? report?.institutionalGate,
    dataQuality: setup.dataQuality ?? report?.dataQuality,
    dealingZone: setup.dealingZone ?? report?.dealingZone,
    finalStatus,
    publicationEligibility: setup.publicationEligibility ?? report?.publicationEligibility,
    entryZone,
    stopLoss: sl || String(setup.keyInvalidationLevel ?? ""),
    takeProfit1: tp1 || "Liquidity Target 1",
    takeProfit2: tp2,
    takeProfit3: tp3,
    leverage: undefined,
    breakevenRule: !isCrypto
      ? buildDefaultBreakevenRule(entryZone, tp1 || "Liquidity Target 1")
      : undefined,
    capitalAllocationPct: undefined,
    executionNote: DEFAULT_SIGNAL_EXECUTION_NOTE,
    estimatedDuration: setup.estimatedDuration || "",
    isLongTermSetup: Boolean(setup.isLongTermSetup),
    riskRewardRatio: rrString,
    invalidationLevel: setup.keyInvalidationLevel !== null ? String(setup.keyInvalidationLevel) : sl,
    previewSummary: `${symbol} ${timeframe.toUpperCase()} ${setup.setupType || "ICT/SMC"} · HTF ${setup.higherTimeframeBias}`.slice(
      0,
      220
    ),
    marketContext:
      report?.advanced?.amdDetail ||
      setup.reasonsFor.slice(0, 3).join(". ") ||
      `${symbol} ${timeframe.toUpperCase()} aligned with ${setup.higherTimeframeBias} institutional bias.`,
    educationalExplanation:
      report?.beginnerSummary?.actionGuidance ||
      report?.beginnerSummary?.marketStory ||
      setup.entryConfirmationConditions.slice(0, 3).join(" • ") ||
      "Wait for structure confirmation at the zone and respect the invalidation level.",
    ictSmcEvidence: [
      ...(setup.supportingConcepts || []),
      ...(setup.reasonsFor || []),
    ]
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6),
    wasWaitOrNoTrade: isWait,
    sourceLabel: "ICT + SMC Studio",
  };
}

export function buildSignalDraftFromScreenshot(
  report: ScreenshotAnalysisReport
): AdminSignalDraft {
  const base = buildSignalDraftFromIctSetup(report.setup, {
    symbol: report.instrument,
    timeframe: report.timeframe,
    directionalConfidence: report.directionalConfidence,
    setupQuality: report.setupQuality,
    institutionalGate: report.institutionalGate,
    dataQuality: report.dataQuality,
    dealingZone: report.dealingZone,
    finalStatus: report.finalStatus,
    publicationEligibility: report.publicationEligibility,
  });
  return {
    ...base,
    previewSummary:
      report.beginnerSummary?.headline ||
      `${base.symbol} ${base.timeframe.toUpperCase()} Chart Vision Setup`,
    marketContext:
      report.aiInterpretations?.slice(0, 2).join(" ") ||
      report.marketBehavior ||
      base.marketContext,
    educationalExplanation: report.beginnerSummary?.whatToDo || base.educationalExplanation,
    chartImageUrl: report.verifiedAnnotatedChart?.svgDataUrl || undefined,
    sourceLabel: "Chart Vision AI",
  };
}
