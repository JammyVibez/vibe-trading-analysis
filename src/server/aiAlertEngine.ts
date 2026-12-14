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
  getDefaultCapitalPctForCategory,
  inferRecommendedLeverage,
  isCryptoSignalCategory,
  resolveSignalCategory,
} from "../shared/cryptoSignalFormat.js";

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
  const entryText =
    s.entryZone.low && s.entryZone.high
      ? `${formatPriceClean(s.entryZone.low)} – ${formatPriceClean(s.entryZone.high)}`
      : formatPriceClean(report.lastPrice);
  const resolvedAction =
    opts?.actionOverride ??
    (s.action === "BUY" || s.action === "SELL" ? s.action : "WAIT");
  const resolvedBias =
    opts?.biasOverride ??
    (s.marketDirection !== "Neutral" ? s.marketDirection : report.quant.quantBias);
  const category = inferSignalCategoryFromSymbol(report.symbol);
  const isCrypto = isCryptoSignalCategory(category, report.symbol);
  const leverage = isCrypto
    ? inferRecommendedLeverage({
        category,
        symbol: report.symbol,
        entry: s.entryZone.triggerPrice ?? report.lastPrice,
        stopLoss: s.stopLoss,
      })
    : undefined;
  const breakevenRule = !isCrypto
    ? buildDefaultBreakevenRule(entryText, formatPriceClean(s.takeProfit1))
    : undefined;
  const capitalAllocationPct = getDefaultCapitalPctForCategory(category, report.symbol);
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
    confidenceScore: Math.max(0, Math.min(100, Math.round(s.confidenceScore))),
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
    leverage,
    breakevenRule,
    capitalAllocationPct,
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
  direction: "Bullish" | "Bearish";
  action: "BUY" | "SELL" | "WAIT";
  kind: "trade_signal" | "market_opportunity";
  score: number;
  summaryLine: string;
}

function evaluateReportAsCandidate(report: IctAnalysisReport, minConfidence: number): CandidateSetup | null {
  const effectiveMin = Math.max(80, minConfidence || 80);
  const s = report.setup;
  const q = report.quant;
  const direction =
    s.marketDirection !== "Neutral"
      ? s.marketDirection
      : q.quantBias !== "Neutral"
        ? q.quantBias
        : report.htfBias !== "Neutral"
          ? report.htfBias
          : null;

  if (!direction) return null;

  // Case 1: Explicit actionable BUY or SELL setup meeting strict 80%+ institutional threshold
  if (
    (s.action === "BUY" || s.action === "SELL") &&
    s.confidenceScore >= effectiveMin &&
    (s.riskRewardRatio ?? 0) >= 2.0 &&
    !q.indicators.overextended
  ) {
    return {
      report,
      direction,
      action: s.action,
      kind: "trade_signal",
      score: s.confidenceScore + (s.riskRewardRatio && s.riskRewardRatio >= 2.5 ? 6 : 0),
      summaryLine: `${report.symbol} ${report.timeframe} ${s.action} (${s.confidenceScore}%): ${s.setupType} at ${formatPriceClean(report.lastPrice)}`,
    };
  }

  // Case 2: High-conviction directional alignment watch (only when >= 80% and HTF + Quant + Structure agree)
  const directionalScore =
    s.confidenceScore >= effectiveMin &&
    report.htfBias === direction &&
    q.quantBias === direction &&
    !q.indicators.overextended &&
    report.quant.indicators.adx14.adx >= 20;

  if (directionalScore) {
    return {
      report,
      direction,
      action: s.action === "BUY" || s.action === "SELL" ? s.action : "WAIT",
      kind: "market_opportunity",
      score: s.confidenceScore - 3,
      summaryLine: `${report.symbol} ${report.timeframe} ${direction} high-conviction watch (${s.confidenceScore}%): ${report.marketStructure.latestEvent}`,
    };
  }

  return null;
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

    const candidates = analyzedReports
      .map((r) => evaluateReportAsCandidate(r, Math.max(80, prefs.minConfidence || 80)))
      .filter((c): c is CandidateSetup => c !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    let aiReviewed = false;
    let aiProviderLabel: string | undefined;
    let marketOverview =
      candidates.length > 0
        ? `Scanned ${analyzedReports.length} live charts; detected ${candidates.length} 80%+ institutional setup(s).`
        : `Scanned ${analyzedReports.length} live charts; NO TRADE — no pairs met strict ${Math.max(80, prefs.minConfidence || 80)}%+ confluence.`;

    const aiDecisionsByKey = new Map<
      string,
      { notify: boolean; headline: string; reasoning: string }
    >();

    const aiStatus = listAiProvidersStatus();
    // Background automatic sweeps run strictly deterministically so idle servers never consume free-tier AI quota;
    // explicit user-triggered scans ("Scan Markets Now") run full AI Market Radar verification.
    if (options?.manual === true && candidates.length > 0 && aiStatus.configuredCount > 0) {
      try {
        const candidateBriefs = candidates.map((c) => {
          const r = c.report;
          const s = r.setup;
          return {
            symbol: r.symbol,
            timeframe: r.timeframe,
            source: r.source,
            lastPrice: r.lastPrice,
            direction: c.direction,
            action: c.action,
            confidenceScore: s.confidenceScore,
            htfBias: r.htfBias,
            structureEvent: r.marketStructure.latestEvent,
            zone: r.premiumDiscount.currentZone,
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
          `You are DPX Autonomous AI Market Radar inspecting LIVE market data for a trader with $${balance.toFixed(2)} ${currency} capital (${riskPct}% risk/trade).`,
          `Strict 80–100% Quality Standard: Review these ${candidates.length} real-time ICT+SMC+Quant candidates computed from live OHLCV bars and set notify=true ONLY if the setup is truly institutional-grade (>=80% structural alignment, >=2.0:1 R:R, clean HTF support, and NOT chasing extended candles).`,
          `If a candidate looks risky, conflicted, choppy, or unlikely to work out cleanly, firmly set notify=false so the trader stays in cash! Keep headlines punchy (<80 chars) and reasoning crisp (1-2 sentences citing actual price levels).`,
          `Trader AI Memories:\n${memoryNote}`,
          `Live Candidates JSON:\n${JSON.stringify(candidateBriefs)}`,
        ].join("\n\n");

        const { data, providerMeta } = await runProviderStructuredJson<AiRadarDecisionOutput>({
          label: "Autonomous AI Market Radar",
          systemInstruction:
            "You are an institutional market strategist deciding whether live chart setups merit an alert notification. Never invent numbers outside the provided JSON.",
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
    const nowIso = new Date().toISOString();

    runWithUserContext(userId, () => {
      for (const c of candidates) {
        const r = c.report;
        const s = r.setup;
        const key = `${r.symbol.toUpperCase()}::${r.timeframe.toLowerCase()}`;
        const aiVerdict = aiDecisionsByKey.get(key);

        // If AI explicitly reviewed this candidate and voted notify: false, respect AI judgment
        if (aiReviewed && aiVerdict && !aiVerdict.notify) {
          continue;
        }

        const entryText =
          s.entryZone.low && s.entryZone.high
            ? `${formatPriceClean(s.entryZone.low)} – ${formatPriceClean(s.entryZone.high)}`
            : formatPriceClean(r.lastPrice);
        const slText = formatPriceClean(s.stopLoss);
        const tpText = formatPriceClean(s.takeProfit1);

        const title =
          aiVerdict?.headline ||
          `${c.direction} ${c.action === "WAIT" ? "Opportunity" : c.action} · ${r.symbol} (${r.timeframe.toUpperCase()})`;

        const fallbackReasoning = `${s.setupType}. HTF ${r.htfBias}, ${r.premiumDiscount.currentZone} zone, ${r.marketStructure.latestEvent}. ${s.reasonsFor[0] || ""}`.trim();
        const reasoning = aiVerdict?.reasoning || fallbackReasoning;

        const sizingNote = s.positionSizing
          ? `Suggested size for $${balance.toFixed(0)} wallet: ${s.positionSizing.recommendedLotsOrUnitsText}.`
          : "";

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
          message: `Live price ${formatPriceClean(r.lastPrice)} · ${c.direction} ${s.confidenceScore}% confluence${s.riskRewardRatio ? ` · ${s.riskRewardRatio}:1 R:R` : ""}${s.estimatedDuration ? ` · ${s.estimatedDuration}` : ""}. ${sizingNote}`.trim(),
          confidenceScore: s.confidenceScore,
          entryZone: entryText,
          stopLoss: slText,
          takeProfit: tpText,
          leverage: radarSnapshot.leverage,
          breakevenRule: radarSnapshot.breakevenRule,
          capitalAllocationPct: radarSnapshot.capitalAllocationPct,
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
      qualifiedCount: candidates.length,
      notificationsCreated: createdNotifications,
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
