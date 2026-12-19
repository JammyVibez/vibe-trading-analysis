import { Type } from "@google/genai";
import {
  listAiProvidersStatus,
  runProviderStructuredJson,
} from "./aiProviders.js";
import { IctAnalysisReport, runLiveIctAnalysis } from "./ictEngine.js";
import {
  addNotification,
  getAlertPreferences,
  getCurrentUserProfile,
  getUserByIdUnsafe,
  getWalletSummary,
  listMemories,
  listWorkspaceUserIds,
  RadarScannedAnalysisSnapshot,
  runWithUserContext,
  TradeNotification,
  updateAlertPreferences,
} from "./journalStore.js";
import { isExecutiveAdminRole } from "./rbac.js";
import { formatMistakeGuardrailsForPrompt } from "./mistakeLearning.js";
import { buildVerifiedAnnotatedChartSvg } from "./annotatedChartBuilder.js";
import {
  DEFAULT_SIGNAL_EXECUTION_NOTE,
  buildDefaultBreakevenRule,
  isCryptoSignalCategory,
  resolveSignalCategory,
} from "../shared/cryptoSignalFormat.js";
import {
  SCORING_METHODOLOGY,
  validateRiskRewardAndGeometry,
} from "./analysisQualification.js";

const MARKET_UNIVERSE: Record<
  "crypto" | "forex" | "indices" | "commodities" | "bonds" | "stocks",
  string[]
> = {
  crypto: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "AVAXUSDT"],
  forex: ["EURUSD", "GBPUSD", "USDJPY", "AUDUSD"],
  indices: ["NAS100", "US30", "SPX500", "GER40", "UK100"],
  commodities: ["XAUUSD", "XAGUSD", "USOIL", "UKOIL", "NGAS"],
  bonds: ["US10Y", "TLT", "ZB", "ZN", "IEF"],
  stocks: ["NVDA", "AAPL", "TSLA", "MSFT", "SPY", "QQQ"],
};

export interface RadarScanSummary {
  scannedAt: string;
  userId: string;
  scannedPairs: number;
  qualifiedCount: number;
  notificationsCreated: TradeNotification[];
  scannedAnalyses?: RadarScannedAnalysisSnapshot[];
  aiReviewed: boolean;
  aiProviderLabel?: string;
  headline: string;
}

export interface RadarStatusSnapshot {
  isScanning: boolean;
  lastScanAt: string | null;
  nextScanAt: string | null;
  lastScannedPairs: number;
  lastAlertsCreated: number;
  lastHeadline: string | null;
}

const lastStatusByUser = new Map<string, RadarStatusSnapshot>();
const activeUserScans = new Set<string>();
let globalSweepRunning = false;

function formatPriceClean(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 10) return n.toFixed(2);
  if (Math.abs(n) >= 1) return n.toFixed(4);
  return n.toFixed(5);
}

export function inferSignalCategoryFromSymbol(
  symbol: string
): RadarScannedAnalysisSnapshot["category"] {
  return resolveSignalCategory(undefined, symbol);
}

export function buildRadarSnapshotFromReport(
  report: IctAnalysisReport,
  opts?: {
    scannedAt?: string;
    aiHeadline?: string;
    aiReasoning?: string;
    aiProviderLabel?: string;
    actionOverride?: "BUY" | "SELL" | "WAIT";
    biasOverride?: "Bullish" | "Bearish" | "Neutral";
  }
): RadarScannedAnalysisSnapshot {
  const s = report.setup;
  const finalStatus = report.finalStatus;
  const isQualified = finalStatus ? finalStatus === "QUALIFIED" : true;
  const entryText =
    s.entryZone.low && s.entryZone.high
      ? `${formatPriceClean(s.entryZone.low)} – ${formatPriceClean(s.entryZone.high)}`
      : formatPriceClean(report.lastPrice);
  const rawAction =
    opts?.actionOverride ??
    (s.action === "BUY" || s.action === "SELL" ? s.action : "WAIT");
  // Deterministic enforcement: non-QUALIFIED reports cannot emit BUY/SELL actionable calls
  const resolvedAction: "BUY" | "SELL" | "WAIT" = isQualified ? rawAction : "WAIT";
  const resolvedBias =
    opts?.biasOverride ??
    (s.marketDirection !== "Neutral" ? s.marketDirection : report.quant.quantBias);
  const category = inferSignalCategoryFromSymbol(report.symbol);
  const isCrypto = isCryptoSignalCategory(category, report.symbol);
  const breakevenRule = !isCrypto
    ? buildDefaultBreakevenRule(entryText, formatPriceClean(s.takeProfit1))
    : undefined;
  const executionNote = DEFAULT_SIGNAL_EXECUTION_NOTE;
  const chartBuild = buildVerifiedAnnotatedChartSvg({
    symbol: report.symbol,
    timeframe: report.timeframe,
    bars: report.bars,
    ictReport: report,
    quant: report.quant,
    tradeLevels: {
      action: resolvedAction === "WAIT" ? "NO TRADE" : resolvedAction,
      entry: s.entryZone.triggerPrice ?? report.lastPrice,
      stopLoss: s.stopLoss,
      tp1: s.takeProfit1,
      tp2: s.takeProfit2,
      tp3: s.takeProfit3,
      trendLabel: `${report.marketStructure.trend} · HTF ${report.htfBias}`,
    },
    sourceLabel: report.source,
    dataFreshness: report.feedStatus?.dataFreshness || "live_rest",
  });

  const dirConf = Math.max(
    0,
    Math.min(100, Math.round(report.directionalConfidence ?? s.directionalConfidence ?? s.confidenceScore))
  );

  return {
    symbol: report.symbol.toUpperCase(),
    timeframe: report.timeframe,
    category,
    source: report.source,
    lastPrice: report.lastPrice,
    scannedAt: opts?.scannedAt || new Date().toISOString(),
    bias: resolvedBias,
    action: resolvedAction,
    setupType: s.setupType,
    confidenceScore: dirConf,
    directionalConfidence: dirConf,
    setupQuality: report.setupQuality ?? s.setupQuality,
    institutionalGate: report.institutionalGate ?? s.institutionalGate,
    dataQuality: report.dataQuality ?? s.dataQuality,
    dealingZone: report.dealingZone ?? s.dealingZone,
    finalStatus: finalStatus ?? s.finalStatus,
    publicationEligibility: report.publicationEligibility ?? s.publicationEligibility,
    scoringMethodology: report.scoringMethodology ?? SCORING_METHODOLOGY,
    htfBias: report.htfBias,
    htfTimeframe: report.htfTimeframe,
    dailyBias: report.dailyBias,
    weeklyBias: report.weeklyBias,
    marketStructureTrend: report.marketStructure.trend,
    latestStructureEvent: report.marketStructure.latestEvent,
    currentZone: report.premiumDiscount.currentZone,
    inOteZone: report.premiumDiscount.inOteZone,
    equilibrium50: report.premiumDiscount.equilibrium50,
    amdPhase: report.advanced.amdPhase,
    entryZone: entryText,
    entryLow: s.entryZone.low ?? null,
    entryHigh: s.entryZone.high ?? null,
    triggerPrice: s.entryZone.triggerPrice ?? null,
    stopLoss: formatPriceClean(s.stopLoss),
    takeProfit1: formatPriceClean(s.takeProfit1),
    takeProfit2: s.takeProfit2 != null ? formatPriceClean(s.takeProfit2) : undefined,
    takeProfit3: s.takeProfit3 != null ? formatPriceClean(s.takeProfit3) : undefined,
    leverage: undefined,
    breakevenRule,
    capitalAllocationPct: undefined,
    executionNote,
    chartImageUrl: chartBuild.available && chartBuild.svgDataUrl ? chartBuild.svgDataUrl : undefined,
    riskRewardRatio: s.riskRewardRatio ?? undefined,
    invalidationLevel: s.keyInvalidationLevel != null ? formatPriceClean(s.keyInvalidationLevel) : undefined,
    estimatedDuration: s.estimatedDuration,
    horizonCategory: s.horizonCategory,
    isLongTermSetup: Boolean(s.isLongTermSetup),
    longTermExplanation: s.longTermExplanation,
    reasonsFor: s.reasonsFor.slice(0, 5),
    reasonsAgainst: s.reasonsAgainst.slice(0, 4),
    supportingConcepts: s.supportingConcepts.slice(0, 6),
    entryConfirmations: s.entryConfirmationConditions.slice(0, 4),
    nearestTarget: report.liquidity.nearestTarget,
    pdh: report.liquidity.pdh,
    pdl: report.liquidity.pdl,
    recommendedLotsOrUnitsText: s.positionSizing?.recommendedLotsOrUnitsText,
    aiHeadline: opts?.aiHeadline,
    aiReasoning: opts?.aiReasoning,
    aiProviderLabel: opts?.aiProviderLabel,
  };
}

function resolveCandidatePairs(markets: string[], timeframes: string[]): Array<{ symbol: string; timeframe: string }> {
  const lower = markets.map((m) => m.toLowerCase());
  const hasExplicit = lower.length > 0;
  const includeAll = !hasExplicit || lower.some((m) => m.includes("all"));
  const includeCrypto = includeAll || lower.some((m) => m.includes("crypto"));
  const includeForex =
    includeAll || lower.some((m) => m.includes("forex") || m.includes("fx"));
  const includeIndices =
    includeAll || lower.some((m) => m.includes("ind") || m.includes("spx") || m.includes("nas"));
  const includeCommodities =
    includeAll ||
    lower.some((m) => m.includes("commod") || m.includes("gold") || m.includes("metal") || m.includes("oil"));
  const includeBonds =
    includeAll || lower.some((m) => m.includes("bond") || m.includes("yield") || m.includes("treasur"));
  const includeStocks =
    includeAll || lower.some((m) => m.includes("stock") || m.includes("equit"));

  const validTfs = timeframes.filter((t) => ["5m", "15m", "30m", "1h", "4h"].includes(t));
  const primaryTf = validTfs[0] || "15m";
  const secondaryTf = validTfs[1] || (primaryTf === "15m" ? "1h" : "4h");
  const nonCryptoTf = primaryTf === "5m" ? "15m" : primaryTf;

  const pairs: Array<{ symbol: string; timeframe: string }> = [];
  if (includeCrypto) {
    for (const sym of MARKET_UNIVERSE.crypto.slice(0, 3)) {
      pairs.push({ symbol: sym, timeframe: primaryTf });
    }
    pairs.push({ symbol: "BTCUSDT", timeframe: secondaryTf });
  }
  if (includeIndices) {
    for (const sym of MARKET_UNIVERSE.indices.slice(0, 3)) {
      pairs.push({ symbol: sym, timeframe: nonCryptoTf });
    }
  }
  if (includeCommodities) {
    for (const sym of MARKET_UNIVERSE.commodities.slice(0, 3)) {
      pairs.push({ symbol: sym, timeframe: nonCryptoTf });
    }
  }
  if (includeBonds) {
    for (const sym of MARKET_UNIVERSE.bonds.slice(0, 2)) {
      pairs.push({ symbol: sym, timeframe: "1h" });
    }
  }
  if (includeForex) {
    for (const sym of MARKET_UNIVERSE.forex.slice(0, 3)) {
      pairs.push({ symbol: sym, timeframe: nonCryptoTf });
    }
  }
  if (includeStocks) {
    for (const sym of MARKET_UNIVERSE.stocks.slice(0, 2)) {
      pairs.push({ symbol: sym, timeframe: "1h" });
    }
  }

  // Deduplicate symbol+timeframe
  const seen = new Set<string>();
  const unique: Array<{ symbol: string; timeframe: string }> = [];
  for (const p of pairs) {
    const key = `${p.symbol}::${p.timeframe}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(p);
    }
  }
  return unique.slice(0, 12);
}

interface CandidateSetup {
  report: IctAnalysisReport;
  direction: "Bullish" | "Bearish" | "Neutral";
  action: "BUY" | "SELL" | "WAIT";
  kind: "trade_signal" | "market_opportunity";
  setupCategory: "directional_trend" | "short_term_profit";
  score: number;
  summaryLine: string;
  isPrivateReviewOnly?: boolean;
}

export interface PreSendAnalysisVerification {
  allowed: boolean;
  reasons: string[];
  snapshotId: string | null;
  analysisTimestamp: string | null;
  setupCategory: "directional_trend" | "short_term_profit";
}

export function verifyPreSendAnalysisGate(
  report: IctAnalysisReport,
  candidate: Pick<CandidateSetup, "action" | "kind" | "isPrivateReviewOnly" | "setupCategory">
): PreSendAnalysisVerification {
  const reasons: string[] = [];
  const snapshotId = report.snapshot?.snapshotId ?? null;
  const analysisTimestamp = report.snapshot?.analysisTimestamp ?? report.createdAt ?? null;
  const setupCategory = candidate.setupCategory ?? report.setupCategory ?? "directional_trend";

  if (!snapshotId && !report.createdAt) {
    reasons.push("Analysis snapshot is missing — full OHLCV analysis must run before sending.");
  }
  if (report.dataQuality && !report.dataQuality.isTradableData && !candidate.isPrivateReviewOnly) {
    reasons.push("Market data failed tradability/freshness check.");
  }
  if (!report.institutionalGate || !report.dealingZone) {
    reasons.push("Deterministic institutional gate & dealing-zone validation must finish before dispatch.");
  }

  if (candidate.kind === "trade_signal" && !candidate.isPrivateReviewOnly) {
    if (report.finalStatus !== "QUALIFIED" || report.institutionalGate?.passed !== true) {
      reasons.push(`Setup status is ${report.finalStatus ?? "UNQUALIFIED"} — only QUALIFIED setups may dispatch trade alerts.`);
    }
    if (candidate.action !== "BUY" && candidate.action !== "SELL") {
      reasons.push("Trade signal dispatch requires BUY or SELL action.");
    } else {
      const geom = validateRiskRewardAndGeometry({
        direction: candidate.action,
        entryPrice: report.setup.entryZone.triggerPrice ?? report.lastPrice,
        entryLow: report.setup.entryZone.low,
        entryHigh: report.setup.entryZone.high,
        stopLoss: report.setup.stopLoss,
        takeProfit1: report.setup.takeProfit1,
        takeProfit2: report.setup.takeProfit2,
        takeProfit3: report.setup.takeProfit3,
        invalidationLevel: report.setup.keyInvalidationLevel,
        minRiskReward: setupCategory === "short_term_profit" ? 1.5 : 2.0,
      });
      if (!geom.validGeometry || !geom.meetsMinimumRr) {
        reasons.push(...geom.errors);
      }
    }
    if (setupCategory === "short_term_profit" && report.shortTermProfit && !report.shortTermProfit.meetsMinShortTermProfit) {
      reasons.push(`Short-term profit runway (${report.shortTermProfit.targetBandLabel}) is below 20-pip minimum.`);
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    snapshotId,
    analysisTimestamp,
    setupCategory,
  };
}

function evaluateReportAsCandidate(report: IctAnalysisReport, minConfidence: number): CandidateSetup | null {
  const effectiveMin = Math.max(80, minConfidence || 80);
  const s = report.setup;
  const q = report.quant;
  const status = report.finalStatus ?? (s.action === "BUY" || s.action === "SELL" ? "QUALIFIED" : "REJECTED");
  const dirConf = report.directionalConfidence ?? s.directionalConfidence ?? s.confidenceScore;
  const setupQual = report.setupQuality ?? s.setupQuality ?? s.confidenceScore;
  const gatePassed = report.institutionalGate ? report.institutionalGate.passed : true;
  const tradableData = report.dataQuality ? report.dataQuality.isTradableData : true;
  const setupCategory = report.setupCategory ?? s.setupCategory ?? "directional_trend";
  const isShortTerm = setupCategory === "short_term_profit";

  const direction: "Bullish" | "Bearish" | "Neutral" =
    s.marketDirection !== "Neutral"
      ? s.marketDirection
      : s.action === "BUY"
        ? "Bullish"
        : s.action === "SELL"
          ? "Bearish"
          : q.quantBias !== "Neutral"
            ? q.quantBias
            : report.htfBias !== "Neutral"
              ? report.htfBias
              : "Neutral";

  // Case 1A: Strictly QUALIFIED directional trend setup (R:R >= 2.0)
  if (
    !isShortTerm &&
    tradableData &&
    status === "QUALIFIED" &&
    gatePassed &&
    (s.action === "BUY" || s.action === "SELL") &&
    direction !== "Neutral" &&
    dirConf >= effectiveMin &&
    setupQual >= 75 &&
    (s.riskRewardRatio ?? 0) >= 2.0 &&
    !q.indicators.overextended
  ) {
    return {
      report,
      direction,
      action: s.action,
      kind: "trade_signal",
      setupCategory: "directional_trend",
      score: Math.round((dirConf + setupQual) / 2) + (s.riskRewardRatio && s.riskRewardRatio >= 2.5 ? 5 : 0),
      summaryLine: `${report.symbol} ${report.timeframe} ${s.action} [QUALIFIED] (Dir ${dirConf} / Setup ${setupQual}): ${s.setupType} at ${formatPriceClean(report.lastPrice)}`,
    };
  }

  // Case 1B: Strictly QUALIFIED Short-Term Profit (20-50 pip / range scalp) even in Neutral macro markets
  if (
    isShortTerm &&
    tradableData &&
    status === "QUALIFIED" &&
    gatePassed &&
    (s.action === "BUY" || s.action === "SELL") &&
    dirConf >= 72 &&
    setupQual >= 75 &&
    (s.riskRewardRatio ?? 0) >= 1.5 &&
    report.shortTermProfit?.meetsMinShortTermProfit === true
  ) {
    return {
      report,
      direction: s.action === "BUY" ? "Bullish" : "Bearish",
      action: s.action,
      kind: "trade_signal",
      setupCategory: "short_term_profit",
      score: Math.round((dirConf + setupQual) / 2) + (report.shortTermProfit.withinShortTermBand ? 4 : 0),
      summaryLine: `${report.symbol} ${report.timeframe} ${s.action} [SHORT-TERM PROFIT · ${report.shortTermProfit.targetBandLabel}] (Dir ${dirConf} / Setup ${setupQual})`,
    };
  }

  // Case 2: Valid data, structure/macro pending confirmation (AWAITING_CONFIRMATION) -> watch alert only
  if (
    tradableData &&
    status === "AWAITING_CONFIRMATION" &&
    direction !== "Neutral" &&
    dirConf >= effectiveMin
  ) {
    return {
      report,
      direction,
      action: "WAIT",
      kind: "market_opportunity",
      setupCategory,
      score: dirConf - 5,
      summaryLine: `${report.symbol} ${report.timeframe} ${direction} [AWAITING_CONFIRMATION] (Dir ${dirConf} / Setup ${setupQual}): ${report.marketStructure.latestEvent}`,
    };
  }

  return null;
}

function buildPrivateReviewCandidate(report: IctAnalysisReport): CandidateSetup {
  const s = report.setup;
  const q = report.quant;
  const status = report.finalStatus ?? "REJECTED";
  const dirConf = report.directionalConfidence ?? s.directionalConfidence ?? s.confidenceScore;
  const setupQual = report.setupQuality ?? s.setupQuality ?? 0;
  const direction: "Bullish" | "Bearish" | "Neutral" =
    s.marketDirection !== "Neutral"
      ? s.marketDirection
      : q.quantBias !== "Neutral"
        ? q.quantBias
        : report.htfBias;
  return {
    report,
    direction,
    action: "WAIT",
    kind: "market_opportunity",
    setupCategory: report.setupCategory ?? s.setupCategory ?? "directional_trend",
    score: dirConf,
    isPrivateReviewOnly: true,
    summaryLine: `${report.symbol} ${report.timeframe} [${status}] (Dir ${dirConf} / Setup ${setupQual}): ${report.institutionalGate?.failedCriteria[0] || s.reasonsAgainst[0] || "Did not meet deterministic qualification rules."}`,
  };
}

const AI_RADAR_DECISION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    selectedAlerts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          symbol: { type: Type.STRING },
          timeframe: { type: Type.STRING },
          notify: { type: Type.BOOLEAN },
          headline: { type: Type.STRING },
          reasoning: { type: Type.STRING },
        },
        required: ["symbol", "timeframe", "notify", "headline", "reasoning"],
      },
    },
    marketOverview: { type: Type.STRING },
  },
  required: ["selectedAlerts", "marketOverview"],
};

interface AiRadarDecisionOutput {
  selectedAlerts: Array<{
    symbol: string;
    timeframe: string;
    notify: boolean;
    headline: string;
    reasoning: string;
  }>;
  marketOverview: string;
}

export function getRadarStatusForUser(userId: string): RadarStatusSnapshot {
  const existing = lastStatusByUser.get(userId);
  const prefs = runWithUserContext(userId, () => getAlertPreferences());
  const lastScanAt = existing?.lastScanAt || prefs.lastScanAt || null;
  const nextScanAt =
    prefs.enabled && lastScanAt
      ? new Date(Date.parse(lastScanAt) + prefs.intervalMinutes * 60_000).toISOString()
      : prefs.enabled
        ? new Date(Date.now() + prefs.intervalMinutes * 60_000).toISOString()
        : null;

  return {
    isScanning: activeUserScans.has(userId),
    lastScanAt,
    nextScanAt,
    lastScannedPairs: existing?.lastScannedPairs ?? 0,
    lastAlertsCreated: existing?.lastAlertsCreated ?? 0,
    lastHeadline: existing?.lastHeadline ?? null,
  };
}

export async function runAutonomousAiMarketScanForUser(
  userId: string,
  options?: {
    manual?: boolean;
    sharedReportCache?: Map<string, IctAnalysisReport>;
  }
): Promise<RadarScanSummary> {
  const targetUser = getUserByIdUnsafe(userId);
  if (!targetUser || targetUser.isBanned || !isExecutiveAdminRole(targetUser.role)) {
    if (options?.manual) {
      throw new Error("AI Market Radar is restricted to DPX Administrators.");
    }
    return {
      scannedAt: new Date().toISOString(),
      userId,
      scannedPairs: 0,
      qualifiedCount: 0,
      notificationsCreated: [],
      aiReviewed: false,
      headline: "AI Market Radar is restricted to administrators.",
    };
  }

  if (activeUserScans.has(userId)) {
    return {
      scannedAt: new Date().toISOString(),
      userId,
      scannedPairs: 0,
      qualifiedCount: 0,
      notificationsCreated: [],
      aiReviewed: false,
      headline: "Scan already in progress for this workspace.",
    };
  }

  activeUserScans.add(userId);
  try {
    const contextSnapshot = runWithUserContext(userId, () => ({
      prefs: getAlertPreferences(),
      profile: getCurrentUserProfile(),
      wallet: getWalletSummary(),
      memories: listMemories().slice(0, 12),
    }));

    const { prefs, profile, wallet, memories } = contextSnapshot;
    const balance = wallet.balance >= 15 ? wallet.balance : profile?.startingCapitalUsd ?? 100;
    const riskPct = profile?.defaultRiskPct ?? 1.0;
    const currency = profile?.accountCurrency || "USD";
    const pairs = resolveCandidatePairs(prefs.markets, prefs.timeframes);
    const cache = options?.sharedReportCache ?? new Map<string, IctAnalysisReport>();

    const analyzedReports: IctAnalysisReport[] = [];
    // Run in small batches of 3 to avoid overwhelming market APIs
    for (let i = 0; i < pairs.length; i += 3) {
      const batch = pairs.slice(i, i + 3);
      const settled = await Promise.allSettled(
        batch.map(async ({ symbol, timeframe }) => {
          const cacheKey = `${symbol}::${timeframe}::${Math.round(balance)}::${riskPct}`;
          const cached = cache.get(cacheKey);
          if (cached) return cached;

          const report = await runLiveIctAnalysis({
            symbol,
            timeframe,
            exchange: "auto",
            accountBalance: balance,
            riskPct,
            accountCurrency: currency,
            includeSmt: false,
            analysisMode: "ict_smc",
          });
          cache.set(cacheKey, report);
          return report;
        })
      );
      for (const res of settled) {
        if (res.status === "fulfilled") {
          analyzedReports.push(res.value);
        }
      }
    }

    const nowIso = new Date().toISOString();
    const scannedAnalyses: RadarScannedAnalysisSnapshot[] = analyzedReports.map((r) =>
      buildRadarSnapshotFromReport(r, { scannedAt: nowIso })
    );

    const qualifiedCandidates = analyzedReports
      .map((r) => evaluateReportAsCandidate(r, Math.max(80, prefs.minConfidence || 80)))
      .filter((c): c is CandidateSetup => c !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    // Preserve top informative rejected/data-error analyses for Admin private educational review on manual scans
    const privateReviewCandidates: CandidateSetup[] =
      options?.manual === true
        ? analyzedReports
            .filter(
              (r) =>
                !qualifiedCandidates.some(
                  (qc) => qc.report.symbol === r.symbol && qc.report.timeframe === r.timeframe
                )
            )
            .map((r) => buildPrivateReviewCandidate(r))
            .sort((a, b) => b.score - a.score)
            .slice(0, qualifiedCandidates.length === 0 ? 2 : 1)
        : [];

    const candidates = [...qualifiedCandidates, ...privateReviewCandidates];
    const aiReviewTargets = qualifiedCandidates.filter((c) => !c.isPrivateReviewOnly);

    let aiReviewed = false;
    let aiProviderLabel: string | undefined;
    const trueQualifiedCount = qualifiedCandidates.filter((c) => c.kind === "trade_signal").length;
    let marketOverview =
      trueQualifiedCount > 0
        ? `Scanned ${analyzedReports.length} live charts; ${trueQualifiedCount} QUALIFIED institutional setup(s) passed deterministic rules.`
        : `Scanned ${analyzedReports.length} live charts; 0 QUALIFIED setups — rejected/pending analyses preserved for private Admin review.`;

    const aiDecisionsByKey = new Map<
      string,
      { notify: boolean; headline: string; reasoning: string }
    >();

    const aiStatus = listAiProvidersStatus();
    // AI can only add qualitative review to already-qualified/watch candidates and can NEVER override a failed deterministic rule.
    if (options?.manual === true && aiReviewTargets.length > 0 && aiStatus.configuredCount > 0) {
      try {
        const candidateBriefs = aiReviewTargets.map((c) => {
          const r = c.report;
          const s = r.setup;
          return {
            symbol: r.symbol,
            timeframe: r.timeframe,
            source: r.source,
            lastPrice: r.lastPrice,
            finalStatus: r.finalStatus,
            direction: c.direction,
            action: c.action,
            directionalConfidence: r.directionalConfidence ?? s.confidenceScore,
            setupQuality: r.setupQuality ?? s.setupQuality,
            dataQualityStatus: r.dataQuality?.status,
            currentPriceZone: r.dealingZone?.currentPriceLocation ?? r.premiumDiscount.currentZone,
            proposedEntryZoneLocation: r.dealingZone?.proposedZoneLocation,
            htfBias: r.htfBias,
            structureEvent: r.marketStructure.latestEvent,
            rsi14: r.quant.indicators.rsi14,
            adx14: r.quant.indicators.adx14.adx,
            entryLow: s.entryZone.low,
            entryHigh: s.entryZone.high,
            stopLoss: s.stopLoss,
            takeProfit1: s.takeProfit1,
            rr: s.riskRewardRatio,
            reasonsFor: s.reasonsFor.slice(0, 3),
            reasonsAgainst: s.reasonsAgainst.slice(0, 2),
          };
        });

        const memoryNote =
          formatMistakeGuardrailsForPrompt(memories) ||
          (memories.length > 0
            ? memories.map((m) => `- [${m.symbol}] ${m.title}: ${m.lesson}`).join("\n")
            : "None logged yet.");

        const prompt = [
          `You are DPX Autonomous AI Market Radar inspecting LIVE market data (${currency} educational workspace).`,
          `Review these ${aiReviewTargets.length} live setups that have ALREADY passed deterministic structure, dealing-zone, R:R >= 2.0:1, and data-quality validation.`,
          `Set notify=false if price looks choppy, conflicted, or extended so the admin stays selective. Keep headlines punchy (<80 chars) and reasoning crisp (1-2 sentences citing verified levels). Never recommend leverage % or capital allocation %.`,
          `Trader AI Memories:\n${memoryNote}`,
          `Live Candidates JSON:\n${JSON.stringify(candidateBriefs)}`,
        ].join("\n\n");

        const { data, providerMeta } = await runProviderStructuredJson<AiRadarDecisionOutput>({
          label: "Autonomous AI Market Radar",
          systemInstruction:
            "You are an institutional market strategist deciding whether qualified live chart setups merit an admin review alert. Never invent numbers outside the provided JSON and never emit leverage or capital-allocation percentages.",
          userPrompt: prompt,
          geminiSchema: AI_RADAR_DECISION_SCHEMA,
        });

        aiReviewed = true;
        aiProviderLabel = providerMeta.providerLabel;
        if (data?.marketOverview) {
          marketOverview = data.marketOverview;
        }
        if (Array.isArray(data?.selectedAlerts)) {
          for (const dec of data.selectedAlerts) {
            const key = `${String(dec.symbol).toUpperCase()}::${String(dec.timeframe).toLowerCase()}`;
            aiDecisionsByKey.set(key, {
              notify: Boolean(dec.notify),
              headline: String(dec.headline || "").trim(),
              reasoning: String(dec.reasoning || "").trim(),
            });
          }
        }
      } catch (err) {
        console.warn(
          "[AI Market Radar] AI review fallback to deterministic ICT+Quant:",
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    const createdNotifications: TradeNotification[] = [];

    runWithUserContext(userId, () => {
      for (const c of candidates) {
        const r = c.report;
        const s = r.setup;
        const key = `${r.symbol.toUpperCase()}::${r.timeframe.toLowerCase()}`;
        const aiVerdict = aiDecisionsByKey.get(key);

        // Enforce Pre-Send Analysis Gate BEFORE dispatching any notification
        const preSendGate = verifyPreSendAnalysisGate(r, c);
        if (!preSendGate.allowed) {
          continue;
        }

        // If AI explicitly reviewed a qualified candidate and voted notify: false, respect AI judgment
        if (!c.isPrivateReviewOnly && aiReviewed && aiVerdict && !aiVerdict.notify) {
          continue;
        }

        const statusTag = r.finalStatus || (c.kind === "trade_signal" ? "QUALIFIED" : "REJECTED");
        const entryText =
          s.entryZone.low && s.entryZone.high
            ? `${formatPriceClean(s.entryZone.low)} – ${formatPriceClean(s.entryZone.high)}`
            : formatPriceClean(r.lastPrice);
        const slText = formatPriceClean(s.stopLoss);
        const tpText = formatPriceClean(s.takeProfit1);

        const title = c.isPrivateReviewOnly
          ? `[${statusTag}] Private Review · ${r.symbol} (${r.timeframe.toUpperCase()})`
          : aiVerdict?.headline ||
            `${c.direction} ${c.action === "WAIT" ? "Watch" : c.action} · ${r.symbol} (${r.timeframe.toUpperCase()})`;

        const failedFirst = r.institutionalGate?.failedCriteria[0] || s.reasonsAgainst[0] || "";
        const fallbackReasoning = c.isPrivateReviewOnly
          ? `${statusTag} — ${failedFirst || "Did not satisfy deterministic setup qualification."}`
          : `${s.setupType}. HTF ${r.htfBias}, Proposed Zone: ${r.dealingZone?.proposedZoneLocation || r.premiumDiscount.currentZone} (Spot: ${r.dealingZone?.currentPriceLocation || r.premiumDiscount.currentZone}), ${r.marketStructure.latestEvent}. ${s.reasonsFor[0] || ""}`.trim();
        const reasoning = c.isPrivateReviewOnly ? fallbackReasoning : aiVerdict?.reasoning || fallbackReasoning;

        const dirScore = r.directionalConfidence ?? s.directionalConfidence ?? s.confidenceScore;
        const setupScore = r.setupQuality ?? s.setupQuality ?? s.confidenceScore;

        const radarSnapshot = buildRadarSnapshotFromReport(r, {
          scannedAt: nowIso,
          aiHeadline: aiVerdict?.headline || title,
          aiReasoning: reasoning,
          aiProviderLabel,
          actionOverride: c.action,
          biasOverride: c.direction,
        });

        const notif = addNotification({
          kind: c.kind,
          bias: c.direction,
          action: c.action,
          symbol: r.symbol,
          timeframe: r.timeframe,
          title,
          message: `Live price ${formatPriceClean(r.lastPrice)} · Status: ${statusTag} · Dir ${dirScore}/100 · Setup ${setupScore}/100${s.riskRewardRatio ? ` · ${s.riskRewardRatio}:1 R:R` : ""}. ${failedFirst && c.isPrivateReviewOnly ? failedFirst : ""}`.trim(),
          confidenceScore: dirScore,
          entryZone: entryText,
          stopLoss: slText,
          takeProfit: tpText,
          leverage: undefined,
          breakevenRule: radarSnapshot.breakevenRule,
          capitalAllocationPct: undefined,
          executionNote: radarSnapshot.executionNote,
          chartImageUrl: radarSnapshot.chartImageUrl,
          riskRewardRatio: s.riskRewardRatio ?? undefined,
          source: aiReviewed && aiProviderLabel ? `${r.source} · AI (${aiProviderLabel})` : r.source,
          aiReasoning: reasoning,
          targetTab: "admin",
          adminOnlyRadar: true,
          radarAnalysisSnapshot: radarSnapshot,
          dedupeMinutes: options?.manual ? 10 : 45,
        });

        if (notif) {
          createdNotifications.push(notif);
        }
      }

      updateAlertPreferences({ lastScanAt: nowIso });
    });

    lastStatusByUser.set(userId, {
      isScanning: false,
      lastScanAt: nowIso,
      nextScanAt: prefs.enabled
        ? new Date(Date.now() + prefs.intervalMinutes * 60_000).toISOString()
        : null,
      lastScannedPairs: analyzedReports.length,
      lastAlertsCreated: createdNotifications.length,
      lastHeadline: marketOverview,
    });

    return {
      scannedAt: nowIso,
      userId,
      scannedPairs: analyzedReports.length,
      qualifiedCount: trueQualifiedCount,
      notificationsCreated: createdNotifications,
      scannedAnalyses,
      aiReviewed,
      aiProviderLabel,
      headline: marketOverview,
    };
  } finally {
    activeUserScans.delete(userId);
  }
}

export async function runDueAutonomousScans(): Promise<{
  checkedUsers: number;
  scannedUsers: number;
  alertsCreated: number;
}> {
  if (globalSweepRunning) {
    return { checkedUsers: 0, scannedUsers: 0, alertsCreated: 0 };
  }
  globalSweepRunning = true;
  try {
    const userIds = listWorkspaceUserIds();
    const sharedCache = new Map<string, IctAnalysisReport>();
    let scannedUsers = 0;
    let alertsCreated = 0;
    const nowMs = Date.now();

    for (const uid of userIds) {
      // Skip un-onboarded default workspace and non-executive-admin accounts:
      // AI Market Radar scans run strictly for DPX Administrators only.
      if (uid === "default_trader" && userIds.length > 1) continue;
      const user = getUserByIdUnsafe(uid);
      if (!user || user.isBanned || !isExecutiveAdminRole(user.role)) continue;

      const prefs = runWithUserContext(uid, () => getAlertPreferences());
      if (!prefs.enabled) continue;

      const lastMs = prefs.lastScanAt ? Date.parse(prefs.lastScanAt) : 0;
      const intervalMs = Math.max(5, prefs.intervalMinutes || 12) * 60_000;
      if (lastMs && nowMs - lastMs < intervalMs) {
        continue;
      }

      scannedUsers++;
      const summary = await runAutonomousAiMarketScanForUser(uid, {
        manual: false,
        sharedReportCache: sharedCache,
      });
      alertsCreated += summary.notificationsCreated.length;
    }

    return {
      checkedUsers: userIds.length,
      scannedUsers,
      alertsCreated,
    };
  } finally {
    globalSweepRunning = false;
  }
}
