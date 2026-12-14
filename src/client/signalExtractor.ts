import {
  DEFAULT_CRYPTO_CAPITAL_PCT,
  DEFAULT_CRYPTO_EXECUTION_NOTE,
  inferRecommendedLeverage,
  isCryptoSignalCategory,
} from "../shared/cryptoSignalFormat";
import {
  AdminSignalRecord,
  ConfluenceReport,
  HybridBrief,
  IctAnalysisReport,
  IctTradeSetup,
  ScreenshotAnalysisReport,
} from "./types";

export interface AdminSignalDraft {
  symbol: string;
  category: AdminSignalRecord["category"];
  direction: "BUY" | "SELL";
  timeframe: string;
  tier: "free" | "premium";
  confidenceScore: number;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  takeProfit3?: string;
  leverage?: string;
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
  const s = rawSymbol.trim().toUpperCase();
  if (/^(XAU|XAG|GOLD|SILVER)/.test(s)) return "Gold";
  if (/^(NAS100|US30|SPX|NDX|US500|GER40|UK100|JP225|DXY)/.test(s)) return "Indices";
  if (/^(EUR|GBP|AUD|NZD|USD|CAD|CHF)[/_]?(USD|JPY|EUR|GBP|AUD|NZD|CAD|CHF)$/.test(s)) {
    return "Forex";
  }
  if (/^(AAPL|NVDA|TSLA|MSFT|AMZN|META|GOOGL|SPY|QQQ|NFLX)$/.test(s)) return "Stocks";
  if (/(USDT|USDC|BUSD|BTC|ETH|SOL|BNB|XRP|ADA|DOGE|AVAX|LINK|LTC)$/.test(s)) return "Crypto";
  return "Crypto";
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
  const isWait = brief.suggestedAction === "Wait";
  const direction: "BUY" | "SELL" =
    brief.suggestedAction === "Sell"
      ? "SELL"
      : brief.suggestedAction === "Buy"
        ? "BUY"
        : brief.combinedBias === "Bearish"
          ? "SELL"
          : "BUY";

  const confidenceScore =
    brief.confidence === "High" ? 86 : brief.confidence === "Medium" ? 74 : 58;
  const category = inferSignalCategory(symbol);
  const isCrypto = isCryptoSignalCategory(category, symbol);

  return {
    symbol,
    category,
    direction,
    timeframe,
    tier: "premium",
    confidenceScore,
    entryZone: brief.howToPlaceTrade.entryZone || (isCrypto ? "Market Price" : "Confirm entry on LTF BOS"),
    stopLoss: brief.howToPlaceTrade.stopLossOrder || brief.keyLevels.invalidation || "Invalidation level",
    takeProfit1: brief.howToPlaceTrade.takeProfit1 || brief.howToPlaceTrade.takeProfitOrder || "Liquidity Draw TP1",
    takeProfit2:
      brief.howToPlaceTrade.takeProfit2 ||
      (direction === "BUY" ? brief.keyLevels.resistance : brief.keyLevels.support)
        ?.split(/[,;\n|]+/)
        .map((s) => s.trim())
        .filter((s) => s && s !== brief.howToPlaceTrade.takeProfitOrder)[0] ||
      "",
    takeProfit3: brief.howToPlaceTrade.takeProfit3 || "",
    leverage: isCrypto
      ? inferRecommendedLeverage({
          entry: brief.howToPlaceTrade.entryZone,
          stopLoss: brief.howToPlaceTrade.stopLossOrder || brief.keyLevels.invalidation,
        })
      : undefined,
    capitalAllocationPct: isCrypto ? DEFAULT_CRYPTO_CAPITAL_PCT : undefined,
    executionNote: isCrypto ? DEFAULT_CRYPTO_EXECUTION_NOTE : undefined,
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
      "Wait for candle confirmation inside the marked entry zone before executing with 1% max risk.",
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
  const isWait = setup.action === "NO TRADE";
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
      : "1:2.0";

  const confidenceScore = Math.max(40, Math.min(99, Math.round(setup.confidenceScore || 78)));
  const category = inferSignalCategory(symbol);
  const isCrypto = isCryptoSignalCategory(category, symbol);

  return {
    symbol,
    category,
    direction,
    timeframe,
    tier: "premium",
    confidenceScore,
    entryZone: formatRange(entryLow, entryHigh),
    stopLoss: sl || String(setup.keyInvalidationLevel ?? ""),
    takeProfit1: tp1 || "Liquidity Target 1",
    takeProfit2: tp2,
    takeProfit3: tp3,
    leverage: isCrypto
      ? inferRecommendedLeverage({
          entry: formatRange(entryLow, entryHigh),
          stopLoss: sl || setup.keyInvalidationLevel,
        })
      : undefined,
    capitalAllocationPct: isCrypto ? DEFAULT_CRYPTO_CAPITAL_PCT : undefined,
    executionNote: isCrypto ? DEFAULT_CRYPTO_EXECUTION_NOTE : undefined,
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
      "Wait for structure confirmation at the zone and protect capital at invalidation.",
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
