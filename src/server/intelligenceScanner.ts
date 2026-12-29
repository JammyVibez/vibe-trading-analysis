import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Type } from "@google/genai";
import { anyApi } from "convex/server";
import {
  SCORING_METHODOLOGY,
  type AnalysisDecisionStatus,
  type DataQualityReport,
  type DealingZoneReport,
  type InstitutionalGateResult,
  type PublicationEligibility,
  type ScoreFactorsBreakdown,
  type SetupCategory,
  type ShortTermProfitTargetMetrics,
} from "./analysisQualification.js";
import { listAiProvidersStatus, runProviderStructuredJson } from "./aiProviders.js";
import { buildVerifiedAnnotatedChartSvg } from "./annotatedChartBuilder.js";
import {
  type AnalysisSnapshotMetadata,
  type EvidenceLifecycleSummary,
  type IctAnalysisReport,
  runLiveIctAnalysis,
} from "./ictEngine.js";
import {
  getPlatformConvexSync,
  isMissingConvexFunctionError,
  listMemories,
  type UserProfile,
} from "./journalStore.js";
import { formatMistakeGuardrailsForPrompt } from "./mistakeLearning.js";
import {
  discoverLiquidCryptoPairs,
  fetchMarketOHLCV,
  getInstrumentMarketMetadata,
  getMarketDataProviderHealth,
  normalizeSymbol,
  normalizeTimeframe,
  type PreferredExchange,
  type ProviderHealthEntry,
  type Timeframe,
} from "./marketData.js";
import {
  buildShortTermAnalysisReport,
  reassessOpportunityAgainstLatest,
  type ContinuousReassessmentDiff,
  type MultiTimeframeTierDetail,
  type ShortTermAnalysisReport,
} from "./shortTermEngine.js";
import {
  getMarketIntelligenceRawSnapshot,
  type EconomicCalendarEvent,
  type NewsArticleRecord,
} from "./marketIntelligence.js";
import {
  createOrDraftAdminSignal,
  evaluatePublishedSignalsAgainstSnapshot,
  PublicationRestrictionError,
} from "./platformStore.js";
import { isExecutiveAdminRole } from "./rbac.js";
import { recordIntelligenceItemsIntoVault } from "./signalVault.js";

export type ScannerMarketGroup = "crypto" | "forex" | "indices" | "commodities";
export type OpportunityRankCategory =
  | "Highest Quality"
  | "Strong"
  | "Developing"
  | "Weak"
  | "Rejected";

export interface IntelligenceScannerConfig {
  autoScanEnabled: boolean;
  intervalMinutes: number;
  minQualificationScore: number;
  enabledMarkets: ScannerMarketGroup[];
  defaultTimeframe: Timeframe;
  cryptoDiscoveryLimit: number;
  aiReasoningEnabled: boolean;
  shortTermScanEnabled: boolean;
  shortTermMinPips: number;
  shortTermMaxPips: number;
  lastAutoScanAt: string | null;
  updatedAt: string;
}

export interface LinkedMacroItem {
  kind: "calendar" | "news";
  id: string;
  title: string;
  source: string;
  timestamp: string;
  impact?: string;
  currency?: string;
  url?: string;
  verified: boolean;
}

export interface MacroScenarioSummary {
  verifiedEvents: LinkedMacroItem[];
  verifiedHeadlines: LinkedMacroItem[];
  highImpactCautionWindow: boolean;
  cautionReason: string | null;
  bullishScenario: string;
  bearishScenario: string;
  neutralScenario: string;
}

export interface EightFactorBreakdown {
  dataReliability: number;
  directionalConfidence: number;
  setupQuality: number;
  mtfAlignment: number;
  structuralClarity: number;
  liquidityConditions: number;
  riskRewardScore: number;
  supportingEvidence: number;
  compositeScore: number;
}

export interface AnalysisVersionDiff {
  versionId: string;
  versionNumber: number;
  previousVersionId: string | null;
  previousAnalyzedAt: string | null;
  previousSummary: string | null;
  currentSummary: string;
  changedFields: string[];
  changeReasons: string[];
  previousSetupStillValid: boolean;
  validityReason: string;
  priceDeltaPct: number | null;
  statusTransition: string;
}

export interface AnalysisVersionRecord {
  versionId: string;
  versionNumber: number;
  snapshotId: string;
  symbol: string;
  timeframe: Timeframe;
  analyzedAt: string;
  lastPrice: number;
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  finalStatus: AnalysisDecisionStatus;
  rankCategory: OpportunityRankCategory;
  directionalConfidence: number;
  setupQuality: number;
  compositeScore: number;
  entryZoneText: string;
  stopLoss: number | null;
  takeProfit1: number | null;
  invalidationLevel: number | null;
  proposedZoneLocation: string | null;
  latestEvent: string;
  summary: string;
  versionInfo: AnalysisVersionDiff;
}

export interface IntelligenceOpportunityItem {
  id: string;
  symbol: string;
  assetClass: "crypto" | "forex" | "commodity" | "index" | "bond" | "equity";
  marketCategoryLabel: "Crypto" | "Forex" | "Indices" | "Commodities" | "Bonds" | "Equities";
  timeframe: Timeframe;
  htfTimeframe: Timeframe;
  provider: string;
  scannedAt: string;
  lastPrice: number;
  changePct: number;
  pipSize: number;
  tickSize: number;
  tradingSession: string;
  sessionOpen: boolean;
  signalLabel: "BUY / LONG" | "SELL / SHORT" | "NO TRADE";
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  finalStatus: AnalysisDecisionStatus;
  rankCategory: OpportunityRankCategory;
  directionalConfidence: number;
  setupQuality: number;
  setupCategory?: SetupCategory;
  shortTermProfit?: ShortTermProfitTargetMetrics | null;
  shortTermReport?: ShortTermAnalysisReport;
  reassessmentDiff?: ContinuousReassessmentDiff;
  preSendAnalysisVerified?: boolean;
  preSendAnalysisNote?: string;
  compositeScore: number;
  factors: EightFactorBreakdown;
  scoreFactors?: ScoreFactorsBreakdown;
  snapshot?: AnalysisSnapshotMetadata;
  evidenceLifecycle?: EvidenceLifecycleSummary;
  versionInfo?: AnalysisVersionDiff;
  setupType: string;
  entryZoneText: string;
  entryLow: number | null;
  entryHigh: number | null;
  triggerPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskRewardRatio: number | null;
  invalidationLevel: number | null;
  estimatedDuration: string;
  breakevenRule?: string;
  multiTimeframeContext: NonNullable<IctAnalysisReport["multiTimeframeContext"]>;
  ictSmcSummary: {
    trend: string;
    latestEvent: string;
    currentZone: string;
    proposedZoneLocation: string | null;
    inOteZone: boolean;
    equilibrium50: number;
    amdPhase: string;
    nearestTarget: string;
    activeFvgs: number;
    activeObs: number;
    recentSweeps: string[];
    supportingConcepts: string[];
  };
  classicalSummary: {
    ema20: number;
    ema50: number;
    sma200: number | null;
    rsi14: number;
    stochRsi: { k: number; d: number; signal: string };
    macdMomentum: string;
    adx: number;
    adxRegime: string;
    obvTrend: string;
    vwap: number | null;
    channelState: string;
    trendlineBreakout: string;
    candlestickPattern: string;
    breakoutRetest: string;
    divergenceSummary: string;
  };
  dataQuality: DataQualityReport;
  dealingZone: DealingZoneReport;
  institutionalGate: InstitutionalGateResult;
  publicationEligibility: PublicationEligibility;
  macroContext: MacroScenarioSummary;
  aiReasoning: string;
  aiReasoningMode: "llm_enriched" | "deterministic";
  aiProviderUsed?: string;
  chartSvgDataUrl?: string;
  scoringDisclaimer: string;
}

export interface MarketHeatmapCell {
  symbol: string;
  assetClass: string;
  marketGroup: string;
  lastPrice: number;
  changePct: number;
  bias: "Bullish" | "Bearish" | "Neutral";
  directionalConfidence: number;
  setupQuality: number;
  compositeScore: number;
  finalStatus: AnalysisDecisionStatus;
  rankCategory: OpportunityRankCategory;
  mtfAlignmentLabel: string;
}

export interface IntelligenceScanRun {
  id: string;
  triggerKind: "manual_multi_market" | "manual_single_instrument" | "scheduled_auto";
  markets: ScannerMarketGroup[];
  timeframe: Timeframe;
  minQualificationScore: number;
  cryptoDiscoverySource: string;
  scannedCount: number;
  qualifiedCount: number;
  shortTermQualifiedCount?: number;
  highestQualityCount: number;
  dataErrorCount: number;
  durationMs: number;
  createdById: string;
  createdByName: string;
  createdAt: string;
  items: IntelligenceOpportunityItem[];
  heatmap: MarketHeatmapCell[];
  errors: Array<{ symbol: string; error: string }>;
}

export interface IntelligenceAdminDecision {
  id: string;
  scanId: string;
  symbol: string;
  timeframe: Timeframe;
  decision: "approve_review" | "send_to_review" | "publish_educational" | "publish_signal" | "reject" | "dismiss";
  finalStatus: AnalysisDecisionStatus;
  directionalConfidence: number;
  setupQuality: number;
  rankCategory: OpportunityRankCategory;
  publishedSignalId?: string;
  note?: string;
  decidedById: string;
  decidedByName: string;
  createdAt: string;
}

interface IntelligenceDeskState {
  version: number;
  config: IntelligenceScannerConfig;
  runs: IntelligenceScanRun[];
  decisions: IntelligenceAdminDecision[];
  versionsByKey: Record<string, AnalysisVersionRecord[]>;
}

const DEFAULT_CONFIG: IntelligenceScannerConfig = {
  autoScanEnabled: false,
  intervalMinutes: 15,
  minQualificationScore: 80,
  enabledMarkets: ["crypto", "forex", "indices", "commodities"],
  defaultTimeframe: "15m",
  cryptoDiscoveryLimit: 8,
  aiReasoningEnabled: true,
  shortTermScanEnabled: true,
  shortTermMinPips: 10,
  shortTermMaxPips: 70,
  lastAutoScanAt: null,
  updatedAt: new Date().toISOString(),
};

const FOREX_UNIVERSE = [
  "EURUSD",
  "GBPUSD",
  "USDJPY",
  "AUDUSD",
  "USDCAD",
  "EURGBP",
  "GBPJPY",
  "USDMXN",
];

const INDICES_UNIVERSE = ["NAS100", "US30", "SPX500", "GER40", "UK100", "JP225"];
const COMMODITIES_AND_BONDS_UNIVERSE = ["XAUUSD", "XAGUSD", "USOIL", "UKOIL", "US10Y"];

let deskState: IntelligenceDeskState = {
  version: 1,
  config: { ...DEFAULT_CONFIG },
  runs: [],
  decisions: [],
  versionsByKey: {},
};
let stateLoaded = false;

function getStateFilePath(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "intelligence-desk.json");
}

function ensureLoaded() {
  if (stateLoaded) return;
  stateLoaded = true;
  try {
    const file = getStateFilePath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<IntelligenceDeskState>;
      if (parsed && typeof parsed === "object") {
        deskState = {
          version: 1,
          config: { ...DEFAULT_CONFIG, ...(parsed.config || {}) },
          runs: Array.isArray(parsed.runs) ? parsed.runs.slice(0, 25) : [],
          decisions: Array.isArray(parsed.decisions) ? parsed.decisions.slice(0, 150) : [],
          versionsByKey:
            parsed.versionsByKey && typeof parsed.versionsByKey === "object"
              ? parsed.versionsByKey
              : {},
        };
      }
    }
  } catch {
    // start clean on unreadable state file
  }
}

function persistLocalState() {
  try {
    const file = getStateFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(deskState, null, 2), "utf8");
  } catch {
    // best-effort local persistence
  }
}

function dispatchConvex(fn: () => Promise<unknown>) {
  const { convexClient, fireConvexWrite } = getPlatformConvexSync();
  if (!convexClient) return;
  fireConvexWrite(async () => {
    try {
      await fn();
    } catch (err) {
      if (isMissingConvexFunctionError(err)) return;
      throw err;
    }
  });
}

function syncRunToConvex(run: IntelligenceScanRun) {
  const { convexClient } = getPlatformConvexSync();
  if (!convexClient) return;
  // Compact chart SVGs if run payload gets large for Convex 1MB field guard
  const compactItems = run.items.map((it) => ({ ...it, chartSvgDataUrl: undefined }));
  const resultsJson = JSON.stringify(compactItems).slice(0, 750_000);
  const heatmapJson = JSON.stringify(run.heatmap).slice(0, 120_000);
  dispatchConvex(() =>
    convexClient.mutation(anyApi.platformTables.upsertIntelligenceScanRun, {
      scanId: run.id,
      triggerKind: run.triggerKind,
      marketsJson: JSON.stringify(run.markets),
      timeframe: run.timeframe,
      minQualificationScore: run.minQualificationScore,
      scannedCount: run.scannedCount,
      qualifiedCount: run.qualifiedCount,
      highestQualityCount: run.highestQualityCount,
      dataErrorCount: run.dataErrorCount,
      resultsJson,
      heatmapJson,
      createdById: run.createdById,
      createdByName: run.createdByName,
      durationMs: run.durationMs,
      createdAt: run.createdAt,
    })
  );
}

function syncConfigToConvex(cfg: IntelligenceScannerConfig, userId?: string) {
  const { convexClient } = getPlatformConvexSync();
  if (!convexClient) return;
  dispatchConvex(() =>
    convexClient.mutation(anyApi.platformTables.upsertIntelligenceScannerConfig, {
      configId: "global_default",
      autoScanEnabled: cfg.autoScanEnabled,
      intervalMinutes: cfg.intervalMinutes,
      minQualificationScore: cfg.minQualificationScore,
      enabledMarketsJson: JSON.stringify(cfg.enabledMarkets),
      defaultTimeframe: cfg.defaultTimeframe,
      cryptoDiscoveryLimit: cfg.cryptoDiscoveryLimit,
      aiReasoningEnabled: cfg.aiReasoningEnabled,
      lastAutoScanAt: cfg.lastAutoScanAt ?? undefined,
      updatedById: userId,
      updatedAt: cfg.updatedAt,
    })
  );
}

function syncDecisionToConvex(dec: IntelligenceAdminDecision) {
  const { convexClient } = getPlatformConvexSync();
  if (!convexClient) return;
  dispatchConvex(() =>
    convexClient.mutation(anyApi.platformTables.insertIntelligenceAdminDecision, {
      decisionId: dec.id,
      scanId: dec.scanId,
      symbol: dec.symbol,
      timeframe: dec.timeframe,
      decision: dec.decision,
      finalStatus: dec.finalStatus,
      directionalConfidence: dec.directionalConfidence,
      setupQuality: dec.setupQuality,
      rankCategory: dec.rankCategory,
      publishedSignalId: dec.publishedSignalId,
      note: dec.note,
      decidedById: dec.decidedById,
      decidedByName: dec.decidedByName,
      createdAt: dec.createdAt,
    })
  );
}

function formatPriceNum(n: number | null, assetClass: string): string {
  if (n === null || !Number.isFinite(n)) return "—";
  if (assetClass === "forex") return n >= 20 ? n.toFixed(3) : n.toFixed(5);
  if (Math.abs(n) >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 10) return n.toFixed(3);
  return n.toFixed(4);
}

export function buildMacroContextForInstrument(params: {
  symbol: string;
  assetClass: string;
  bias: "Bullish" | "Bearish" | "Neutral";
  entryText: string;
  invalidation: number | null;
  referenceNowMs?: number;
  articles?: NewsArticleRecord[];
  calendarEvents?: EconomicCalendarEvent[];
}): MacroScenarioSummary {
  const snapshot =
    params.articles && params.calendarEvents
      ? { articles: params.articles, calendarEvents: params.calendarEvents }
      : getMarketIntelligenceRawSnapshot();
  const nowMs = params.referenceNowMs ?? Date.now();
  const sym = params.symbol.toUpperCase();

  // Extract macro currency/topic tags relevant to instrument
  const tags = new Set<string>();
  if (params.assetClass === "crypto") {
    tags.add("USD");
    tags.add("CRYPTO");
    tags.add("BTC");
    tags.add("ETH");
    tags.add("SOL");
    tags.add("FED");
    tags.add("CPI");
    tags.add("FOMC");
  } else if (params.assetClass === "forex" && sym.length >= 6) {
    tags.add(sym.slice(0, 3));
    tags.add(sym.slice(3, 6));
  } else if (params.assetClass === "commodity") {
    tags.add("USD");
    tags.add("GOLD");
    tags.add("OIL");
    tags.add("COMMOD");
  } else {
    tags.add("USD");
    tags.add("FED");
    tags.add("EQUIT");
    tags.add("INDEX");
    if (sym.includes("GER")) tags.add("EUR");
    if (sym.includes("UK")) tags.add("GBP");
    if (sym.includes("JP")) tags.add("JPY");
  }

  const verifiedEvents: LinkedMacroItem[] = [];
  let highImpactCautionWindow = false;
  let cautionReason: string | null = null;

  for (const ev of snapshot.calendarEvents || []) {
    const evMs = Date.parse(ev.scheduledAtUtc);
    if (!Number.isFinite(evMs)) continue;
    const deltaMin = (evMs - nowMs) / 60_000;
    if (deltaMin < -180 || deltaMin > 24 * 60) continue;
    const ccy = (ev.currency || "").toUpperCase();
    const matchesCcy = tags.has(ccy) || ccy === "USD";
    if (!matchesCcy) continue;

    verifiedEvents.push({
      kind: "calendar",
      id: ev.id,
      title: ev.title,
      source: ev.sourceName,
      timestamp: ev.scheduledAtUtc,
      impact: ev.impact,
      currency: ev.currency,
      url: ev.sourceUrl,
      verified: true,
    });

    if (ev.impact === "High" && Math.abs(deltaMin) <= 90) {
      highImpactCautionWindow = true;
      cautionReason = `High-impact ${ev.currency} event (${ev.title}) within ${Math.round(Math.abs(deltaMin))}m window.`;
    }
  }

  const verifiedHeadlines: LinkedMacroItem[] = [];
  for (const art of snapshot.articles || []) {
    const haystack = `${art.title} ${art.summary} ${art.category}`.toUpperCase();
    const matched =
      Array.from(tags).some((t) => haystack.includes(t)) ||
      (params.assetClass === "crypto" && art.category === "Crypto") ||
      (params.assetClass === "forex" && (art.category === "Forex" || art.category === "Central Banks")) ||
      (params.assetClass === "commodity" && art.category === "Commodities");
    if (matched) {
      verifiedHeadlines.push({
        kind: "news",
        id: art.id,
        title: art.title,
        source: art.sourceName,
        timestamp: art.publishedAt,
        url: art.url,
        verified: true,
      });
    }
    if (verifiedHeadlines.length >= 4) break;
  }

  const invLabel = formatPriceNum(params.invalidation, params.assetClass);
  const bullishScenario =
    `If buyers defend ${params.entryText} with clean structure hold above ${invLabel}, upside continuation targets liquidity resting above recent highs.`;
  const bearishScenario =
    `If price breaks and holds below ${invLabel} (or rejects HTF supply), bearish order flow opens downside sweeps toward lower liquidity pools.`;
  const neutralScenario = highImpactCautionWindow
    ? `Stand aside ahead of ${cautionReason} Wait for post-release displacement before committing to directional bias.`
    : `Range-bound price action inside equilibrium suggests patience until an external BSL/SSL sweep confirms directional intent.`;

  return {
    verifiedEvents: verifiedEvents.slice(0, 4),
    verifiedHeadlines,
    highImpactCautionWindow,
    cautionReason,
    bullishScenario,
    bearishScenario,
    neutralScenario,
  };
}

export function computeEightFactorOpportunityScore(params: {
  report: IctAnalysisReport;
  macroCaution: boolean;
  minQualificationScore?: number;
}): {
  factors: EightFactorBreakdown;
  rankCategory: OpportunityRankCategory;
} {
  const { report } = params;
  const minThreshold = params.minQualificationScore ?? 80;
  const dq = report.dataQuality;
  const dirConf = report.directionalConfidence ?? report.setup.confidenceScore ?? 0;
  const setupQual = report.setupQuality ?? 0;

  // 1. Data reliability (0–100)
  const dataReliability =
    dq?.status === "OK" ? 100 : dq?.status === "DEGRADED" ? 65 : 0;

  // 2 & 3. Directional confidence & Setup quality (0–100 each)
  const directionalConfidence = Math.max(0, Math.min(100, dirConf));
  const setupQuality = Math.max(0, Math.min(100, setupQual));

  // 4. MTF alignment (0–100)
  const mtf = report.multiTimeframeContext;
  const mtfAlignment = mtf && mtf.totalTiers > 0
    ? Math.round((mtf.alignedCount / mtf.totalTiers) * 100)
    : report.htfBias !== "Neutral" && report.htfBias === report.setup.marketDirection
      ? 100
      : 45;

  // 5. Structural clarity (0–100)
  const structEvents = report.marketStructure.events.length;
  const latestEvt = report.marketStructure.latestEvent || "";
  const structuralClarity =
    structEvents >= 2 && /BOS|MSS|CHOCH/i.test(latestEvt)
      ? 92
      : structEvents >= 1
        ? 72
        : 30;

  // 6. Liquidity conditions (0–100)
  const hasSweep = report.liquidity.sweeps.length > 0;
  const hasPools = Boolean(report.liquidity.nearestBsl || report.liquidity.nearestSsl);
  const liquidityConditions = hasSweep && hasPools ? 95 : hasPools ? 70 : 35;

  // 7. Risk/Reward (0–100)
  const rr = report.setup.riskRewardRatio ?? 0;
  const riskRewardScore =
    rr >= 3.0 ? 100 : rr >= 2.5 ? 90 : rr >= 2.0 ? 80 : rr >= 1.5 ? 50 : 20;

  // 8. Supporting technical/classical/macro evidence (0–100)
  let evidencePts = 30;
  if (report.imbalances.fvgs.some((f) => !f.mitigated)) evidencePts += 20;
  if (report.institutionalZones.orderBlocks.some((o) => !o.mitigated)) evidencePts += 15;
  if (report.quant.classical?.divergences?.summary && !report.quant.classical.divergences.summary.includes("No active")) {
    evidencePts += 10;
  }
  if (report.quant.classical?.candlestickPattern && report.quant.classical.patternBias !== "Neutral") {
    evidencePts += 10;
  }
  if (report.quant.classical?.trendlines?.breakoutSignal !== "None") {
    evidencePts += 10;
  }
  if (!params.macroCaution) evidencePts += 5;
  const supportingEvidence = Math.min(100, evidencePts);

  const rawComposite =
    dataReliability * 0.12 +
    directionalConfidence * 0.16 +
    setupQuality * 0.22 +
    mtfAlignment * 0.14 +
    structuralClarity * 0.12 +
    liquidityConditions * 0.10 +
    riskRewardScore * 0.08 +
    supportingEvidence * 0.06;

  const compositeScore =
    dq?.isTradableData === false ? 0 : Math.max(0, Math.min(100, Math.round(rawComposite)));

  const finalStatus = report.finalStatus ?? "REJECTED";
  let rankCategory: OpportunityRankCategory;
  if (finalStatus === "DATA_ERROR" || finalStatus === "INVALIDATED" || finalStatus === "EXPIRED") {
    rankCategory = "Rejected";
  } else if (
    finalStatus === "QUALIFIED" &&
    directionalConfidence >= minThreshold &&
    setupQuality >= minThreshold &&
    compositeScore >= 85
  ) {
    rankCategory = "Highest Quality";
  } else if (
    finalStatus === "QUALIFIED" ||
    (finalStatus === "AWAITING_CONFIRMATION" &&
      directionalConfidence >= minThreshold &&
      setupQuality >= minThreshold - 4 &&
      compositeScore >= 78)
  ) {
    rankCategory = "Strong";
  } else if (compositeScore >= 58 || finalStatus === "AWAITING_CONFIRMATION") {
    rankCategory = "Developing";
  } else if (compositeScore >= 38) {
    rankCategory = "Weak";
  } else {
    rankCategory = "Rejected";
  }

  return {
    factors: {
      dataReliability,
      directionalConfidence,
      setupQuality,
      mtfAlignment,
      structuralClarity,
      liquidityConditions,
      riskRewardScore,
      supportingEvidence,
      compositeScore,
    },
    rankCategory,
  };
}

function mapCategoryLabel(assetClass: NormalizedAsset): IntelligenceOpportunityItem["marketCategoryLabel"] {
  switch (assetClass) {
    case "crypto":
      return "Crypto";
    case "forex":
      return "Forex";
    case "index":
      return "Indices";
    case "commodity":
      return "Commodities";
    case "bond":
      return "Bonds";
    default:
      return "Equities";
  }
}

type NormalizedAsset = "crypto" | "forex" | "commodity" | "index" | "bond" | "equity";

async function enrichItemWithOptionalAiReasoning(
  item: IntelligenceOpportunityItem,
  enabled: boolean
): Promise<IntelligenceOpportunityItem> {
  if (!enabled) return item;
  const shouldRun =
    item.finalStatus === "QUALIFIED" ||
    item.rankCategory === "Highest Quality" ||
    item.rankCategory === "Strong";
  if (!shouldRun) return item;

  // Check if any AI provider is available without blocking if unconfigured
  const providers = listAiProvidersStatus().providers;
  if (!providers.some((p) => p.configured && p.enabled)) {
    return item;
  }

  try {
    const st = item.shortTermReport;
    let memoryGuardrails = "";
    try {
      memoryGuardrails = formatMistakeGuardrailsForPrompt(listMemories(), item.symbol);
    } catch {
      memoryGuardrails = "";
    }
    const prompt = `You are a disciplined senior market analyst with 20+ years of institutional trading experience reviewing a strictly educational/paper-trading report.
Reason objectively with NO predetermined bullish or bearish bias. Do NOT invent or alter ANY numerical level, pip distance, or score. Do NOT promise profits or claim unverified win rates.

Symbol: ${item.symbol} (${item.assetClass}) | Timeframe: ${item.timeframe} | Session: ${item.tradingSession}
Status: ${item.finalStatus} (${item.rankCategory}) | Verdict: ${st?.finalVerdict ?? item.finalStatus} | Signal: ${item.signalLabel}
Directional Heuristic: ${item.directionalConfidence}/100 | Setup Quality: ${item.setupQuality}/100 | Entry Precision: ${st?.quality.scores.entryPrecision ?? "N/A"}/100
Balanced Case: Bull ${st?.dualDirectionCase.bullishStrength ?? "N/A"}/100 vs Bear ${st?.dualDirectionCase.bearishStrength ?? "N/A"}/100 (${st?.dualDirectionCase.conclusion ?? item.bias})
Entry Proximity: ${st?.opportunity.entryStateLabel ?? "N/A"} (${st?.opportunity.distanceInPips ?? "N/A"}p, ${st?.opportunity.distanceAtrMultiple ?? "N/A"}× ATR from spot)
Selected Short-Term Target: ${st?.opportunity.selectedTargetCategoryPips ?? "None"}p (ATR ${st?.opportunity.targetSelection.atrPips ?? "N/A"}p, Cost ${st?.opportunity.targetSelection.totalRoundTurnCostPips ?? "N/A"}p)
MTF Context: ${st?.mtfStack.summary ?? item.multiTimeframeContext.alignmentLabel} | Disagreements: ${st?.mtfStack.disagreements.slice(0, 2).join("; ") || "None"}
ICT/SMC: ${item.ictSmcSummary.trend}, Latest Event: ${item.ictSmcSummary.latestEvent}, Zone: ${item.ictSmcSummary.currentZone} (Proposed: ${item.ictSmcSummary.proposedZoneLocation ?? "N/A"})
Classical TA: ${item.classicalSummary.channelState}, Pattern: ${item.classicalSummary.candlestickPattern}, Divergences: ${item.classicalSummary.divergenceSummary}
Levels: Entry ${item.entryZoneText}, SL ${item.stopLoss ?? "N/A"}, TP1 ${item.takeProfit1 ?? "N/A"}, R:R ${item.riskRewardRatio ?? "N/A"}:1
Macro Risk: ${st?.macroEventRisk.uncertaintyWarning ?? item.macroContext.cautionReason ?? "None imminent"}
${memoryGuardrails ? `\n${memoryGuardrails}\nExplicitly note if this setup respects or violates any past mistake guardrail.` : ""}`;

    const aiRes = await runProviderStructuredJson<{
      reasoning?: string;
      bullishNuance?: string;
      bearishNuance?: string;
    }>({
      label: `scanner_${item.symbol}_${item.timeframe}`,
      userPrompt: prompt,
      systemInstruction:
        "You are an institutional market analyst with 15 years of short-term trading discipline. Explain deterministic bullish and bearish evidence, entry realism, timeframe conflicts, and macro uncertainty clearly for educational research review. Keep every number identical to the input.",
      geminiSchema: {
        type: Type.OBJECT,
        properties: {
          reasoning: { type: Type.STRING },
          bullishNuance: { type: Type.STRING },
          bearishNuance: { type: Type.STRING },
        },
        required: ["reasoning", "bullishNuance", "bearishNuance"],
      },
    });
    const parsed = aiRes.data;
    if (parsed?.reasoning) {
      return {
        ...item,
        aiReasoning: String(parsed.reasoning).trim(),
        aiReasoningMode: "llm_enriched",
        aiProviderUsed: aiRes.providerMeta.providerLabel,
        macroContext: {
          ...item.macroContext,
          bullishScenario: parsed.bullishNuance ? String(parsed.bullishNuance).trim() : item.macroContext.bullishScenario,
          bearishScenario: parsed.bearishNuance ? String(parsed.bearishNuance).trim() : item.macroContext.bearishScenario,
        },
      };
    }
  } catch {
    // Graceful deterministic fallback — never break scanner on AI quota or missing key
  }
  return item;
}

export function computeVersionDiffAndRecord(params: {
  item: Omit<IntelligenceOpportunityItem, "versionInfo">;
  previousRecord?: AnalysisVersionRecord | null;
}): AnalysisVersionRecord {
  const { item, previousRecord = null } = params;
  const versionNumber = previousRecord ? previousRecord.versionNumber + 1 : 1;
  const versionId = `ver_${item.symbol}_${item.timeframe}_v${versionNumber}_${crypto.randomBytes(3).toString("hex")}`;
  const currentSummary = `${item.finalStatus} (${item.signalLabel}) · Dir ${item.directionalConfidence}/100 · Setup ${item.setupQuality}/100 · Entry ${item.entryZoneText}${item.stopLoss !== null ? ` · SL ${item.stopLoss}` : ""}${item.takeProfit1 !== null ? ` · TP1 ${item.takeProfit1}` : ""}`;

  const changedFields: string[] = [];
  const changeReasons: string[] = [];
  let priceDeltaPct: number | null = null;
  let previousSetupStillValid = false;
  let validityReason = "Initial version recorded — no prior snapshot to compare.";
  let statusTransition = `NEW -> ${item.finalStatus}`;

  if (previousRecord) {
    statusTransition = `${previousRecord.finalStatus} -> ${item.finalStatus}`;
    if (previousRecord.lastPrice > 0) {
      priceDeltaPct = Number(
        (((item.lastPrice - previousRecord.lastPrice) / previousRecord.lastPrice) * 100).toFixed(3)
      );
    }

    if (previousRecord.snapshotId !== (item.snapshot?.snapshotId ?? "")) {
      changedFields.push("snapshotId");
      changeReasons.push(
        `OHLCV market snapshot advanced (${previousRecord.snapshotId || "prior"} -> ${item.snapshot?.snapshotId || "latest"}${priceDeltaPct !== null ? `, price Δ ${priceDeltaPct > 0 ? "+" : ""}${priceDeltaPct}%` : ""}).`
      );
    }
    if (previousRecord.finalStatus !== item.finalStatus) {
      changedFields.push("finalStatus");
      changeReasons.push(
        `Qualification state transitioned ${previousRecord.finalStatus} -> ${item.finalStatus}${item.institutionalGate?.failedCriteria?.[0] ? ` (${item.institutionalGate.failedCriteria[0]})` : ""}.`
      );
    }
    if (previousRecord.action !== item.action || previousRecord.bias !== item.bias) {
      changedFields.push("action");
      changeReasons.push(`Directional action changed from ${previousRecord.action} (${previousRecord.bias}) to ${item.action} (${item.bias}).`);
    }
    if (previousRecord.directionalConfidence !== item.directionalConfidence) {
      changedFields.push("directionalConfidence");
      changeReasons.push(`Directional confidence recalculated (${previousRecord.directionalConfidence} -> ${item.directionalConfidence}).`);
    }
    if (previousRecord.setupQuality !== item.setupQuality) {
      changedFields.push("setupQuality");
      changeReasons.push(`Setup quality recalculated (${previousRecord.setupQuality} -> ${item.setupQuality}).`);
    }
    if (previousRecord.proposedZoneLocation !== item.ictSmcSummary.proposedZoneLocation) {
      changedFields.push("dealingZone");
      changeReasons.push(
        `Proposed entry dealing zone shifted (${previousRecord.proposedZoneLocation ?? "N/A"} -> ${item.ictSmcSummary.proposedZoneLocation ?? "N/A"}).`
      );
    }
    if (previousRecord.entryZoneText !== item.entryZoneText) {
      changedFields.push("entryZone");
      changeReasons.push(`POI / Entry zone updated (${previousRecord.entryZoneText} -> ${item.entryZoneText}).`);
    }
    if (previousRecord.latestEvent !== item.ictSmcSummary.latestEvent) {
      changedFields.push("structureEvent");
      changeReasons.push(`Latest structure event updated: ${item.ictSmcSummary.latestEvent}.`);
    }

    const inv = previousRecord.invalidationLevel;
    const prevWasActionable =
      previousRecord.finalStatus === "QUALIFIED" &&
      (previousRecord.action === "BUY" || previousRecord.action === "SELL");
    const invBreached =
      inv !== null &&
      ((previousRecord.action === "BUY" && item.lastPrice <= inv) ||
        (previousRecord.action === "SELL" && item.lastPrice >= inv));

    if (!prevWasActionable) {
      previousSetupStillValid = false;
      validityReason = `Prior v${previousRecord.versionNumber} was ${previousRecord.finalStatus} (non-actionable setup).`;
    } else if (invBreached) {
      previousSetupStillValid = false;
      validityReason = `Prior v${previousRecord.versionNumber} invalidated: live price (${item.lastPrice}) breached invalidation (${inv}).`;
    } else if (item.finalStatus === "REJECTED" || item.finalStatus === "INVALIDATED" || item.finalStatus === "DATA_ERROR" || item.finalStatus === "EXPIRED") {
      previousSetupStillValid = false;
      validityReason = `Prior v${previousRecord.versionNumber} setup is no longer valid under current conditions (${item.finalStatus}: ${item.institutionalGate?.failedCriteria?.[0] || item.setupType}).`;
    } else if (item.action !== previousRecord.action) {
      previousSetupStillValid = false;
      validityReason = `Prior v${previousRecord.versionNumber} (${previousRecord.action}) superseded by new ${item.action} conditions.`;
    } else {
      previousSetupStillValid = true;
      validityReason = `Prior v${previousRecord.versionNumber} thesis remains structurally valid (${item.action} @ ${item.entryZoneText}, invalidation ${inv ?? "intact"}).`;
    }

    if (changeReasons.length === 0) {
      changeReasons.push("Underlying OHLCV snapshot, structure, FVGs, and heuristic inputs are unchanged since previous check.");
    }
  }

  const versionInfo: AnalysisVersionDiff = {
    versionId,
    versionNumber,
    previousVersionId: previousRecord?.versionId ?? null,
    previousAnalyzedAt: previousRecord?.analyzedAt ?? null,
    previousSummary: previousRecord?.summary ?? null,
    currentSummary,
    changedFields,
    changeReasons,
    previousSetupStillValid,
    validityReason,
    priceDeltaPct,
    statusTransition,
  };

  return {
    versionId,
    versionNumber,
    snapshotId: item.snapshot?.snapshotId ?? "",
    symbol: item.symbol,
    timeframe: item.timeframe,
    analyzedAt: item.scannedAt,
    lastPrice: item.lastPrice,
    action: item.action,
    bias: item.bias,
    finalStatus: item.finalStatus,
    rankCategory: item.rankCategory,
    directionalConfidence: item.directionalConfidence,
    setupQuality: item.setupQuality,
    compositeScore: item.compositeScore,
    entryZoneText: item.entryZoneText,
    stopLoss: item.stopLoss,
    takeProfit1: item.takeProfit1,
    invalidationLevel: item.invalidationLevel,
    proposedZoneLocation: item.ictSmcSummary.proposedZoneLocation,
    latestEvent: item.ictSmcSummary.latestEvent,
    summary: currentSummary,
    versionInfo,
  };
}

export function commitInstrumentAnalysisVersion(
  item: Omit<IntelligenceOpportunityItem, "versionInfo">
): { item: IntelligenceOpportunityItem; record: AnalysisVersionRecord } {
  ensureLoaded();
  const key = `${item.symbol}::${item.timeframe}`;
  const history = deskState.versionsByKey[key] ?? [];
  const previousRecord = history[0] ?? null;
  const record = computeVersionDiffAndRecord({ item, previousRecord });
  deskState.versionsByKey[key] = [record, ...history].slice(0, 15);
  persistLocalState();
  return {
    item: {
      ...item,
      versionInfo: record.versionInfo,
    },
    record,
  };
}

export async function analyzeInstrumentForIntelligenceDesk(params: {
  symbol: string;
  timeframe?: string;
  exchange?: PreferredExchange;
  minQualificationScore?: number;
  includeAiReasoning?: boolean;
  includeChartSvg?: boolean;
  includeDeepMtfStack?: boolean;
  bypassCache?: boolean;
}): Promise<IntelligenceOpportunityItem> {
  const minScore = Math.max(50, Math.min(98, Math.round(params.minQualificationScore ?? 80)));
  const tf = normalizeTimeframe(params.timeframe || "15m");
  const report = await runLiveIctAnalysis({
    symbol: params.symbol,
    timeframe: tf,
    exchange: params.exchange ?? "auto",
    minDirectionalConfidence: minScore,
    minSetupQuality: minScore,
    includeCrossProviderCheck: true,
    includeSmt: false,
    bypassCache: params.bypassCache ?? false,
  });

  // Load any missing tiers from the 5-TF short-term stack (4h / 1h / 15m / 5m / 1m) for deep single-instrument runs
  let extraMtfTiers: MultiTimeframeTierDetail[] = [];
  if (params.includeDeepMtfStack) {
    const existingTfs = new Set((report.multiTimeframeContext?.tiers ?? []).map((t) => t.timeframe));
    const missingTfs: Timeframe[] = (["4h", "1h", "15m", "5m", "1m"] as Timeframe[]).filter(
      (candidate) => !existingTfs.has(candidate)
    );
    const metaForAtr = getInstrumentMarketMetadata(report.symbol);
    const extraResults = await Promise.allSettled(
      missingTfs.slice(0, 3).map((extraTf) =>
        fetchMarketOHLCV(report.symbol, extraTf, 80, params.exchange ?? "auto", Boolean(params.bypassCache))
      )
    );
    extraMtfTiers = extraResults.map((res, idx) => {
      const targetTf = missingTfs[idx];
      const role: MultiTimeframeTierDetail["role"] =
        targetTf === "4h"
          ? "broader_structure"
          : targetTf === "1h"
            ? "directional_context"
            : targetTf === "15m"
              ? "setup_identification"
              : targetTf === "5m"
                ? "entry_refinement"
                : "confirmation";
      if (res.status !== "fulfilled" || res.value.bars.length < 20) {
        return {
          timeframe: targetTf,
          role,
          bias: "Neutral",
          structureEvent: "Unavailable",
          atrPips: null,
          available: false,
          note: "Feed returned insufficient bars for this tier.",
        };
      }
      const bars = res.value.bars;
      const last = bars[bars.length - 1];
      const prev = bars[Math.max(0, bars.length - 15)];
      const slopePct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
      const bias: MultiTimeframeTierDetail["bias"] =
        slopePct > 0.08 ? "Bullish" : slopePct < -0.08 ? "Bearish" : "Neutral";
      const approxTr =
        bars
          .slice(-14)
          .reduce((sum, b) => sum + (b.high - b.low), 0) / Math.min(14, bars.length);
      const atrPips = metaForAtr.pipSize > 0 ? Number((approxTr / metaForAtr.pipSize).toFixed(1)) : null;
      return {
        timeframe: targetTf,
        role,
        bias,
        structureEvent:
          bias === "Bullish"
            ? "Short-term bullish displacement"
            : bias === "Bearish"
              ? "Short-term bearish displacement"
              : "Consolidating / neutral range",
        atrPips,
        available: true,
        note: `${targetTf.toUpperCase()} ${bias} (15-bar drift ${slopePct > 0 ? "+" : ""}${slopePct.toFixed(2)}%${atrPips !== null ? `, ATR ~${atrPips}p` : ""})`,
      };
    });
  }

  const meta = getInstrumentMarketMetadata(report.symbol);
  const entryLow = report.setup.entryZone.low;
  const entryHigh = report.setup.entryZone.high;
  const entryZoneText =
    entryLow > 0 && entryHigh > 0
      ? entryLow === entryHigh
        ? formatPriceNum(entryLow, meta.assetClass)
        : `${formatPriceNum(entryLow, meta.assetClass)} – ${formatPriceNum(entryHigh, meta.assetClass)}`
      : formatPriceNum(report.lastPrice, meta.assetClass);

  const macroContext = buildMacroContextForInstrument({
    symbol: report.symbol,
    assetClass: meta.assetClass,
    bias: report.setup.marketDirection,
    entryText: entryZoneText,
    invalidation: report.setup.keyInvalidationLevel,
  });

  const { factors, rankCategory } = computeEightFactorOpportunityScore({
    report,
    macroCaution: macroContext.highImpactCautionWindow,
    minQualificationScore: minScore,
  });

  const signalLabel: IntelligenceOpportunityItem["signalLabel"] =
    report.setup.action === "BUY"
      ? "BUY / LONG"
      : report.setup.action === "SELL"
        ? "SELL / SHORT"
        : "NO TRADE";

  const deterministicReasoning = [
    `${report.symbol} (${tf.toUpperCase()}) evaluated as ${report.finalStatus ?? "REJECTED"} (${rankCategory}) via ${report.source}.`,
    `Directional heuristic ${factors.directionalConfidence}/100 & Setup quality ${factors.setupQuality}/100 (gate ${minScore}/100).`,
    report.multiTimeframeContext?.alignmentLabel
      ? `3-Tier MTF: ${report.multiTimeframeContext.alignmentLabel}.`
      : "",
    report.marketStructure.latestEvent
      ? `Structure: ${report.marketStructure.latestEvent} (${report.premiumDiscount.currentZone}).`
      : "",
    report.institutionalGate?.failedCriteria?.length
      ? `Blockers: ${report.institutionalGate.failedCriteria.slice(0, 2).join("; ")}.`
      : `Clean confluence: ${report.setup.supportingConcepts.slice(0, 3).join(", ")}.`,
  ]
    .filter(Boolean)
    .join(" ");

  let chartSvgDataUrl: string | undefined;
  if (params.includeChartSvg !== false && report.bars.length >= 10) {
    try {
      const rendered = buildVerifiedAnnotatedChartSvg({
        symbol: report.symbol,
        timeframe: report.timeframe,
        bars: report.bars,
        ictReport: report,
        quant: report.quant,
        sourceLabel: report.source,
        dataFreshness: report.feedStatus?.dataFreshness,
      });
      chartSvgDataUrl = rendered.svgDataUrl ?? undefined;
    } catch {
      chartSvgDataUrl = undefined;
    }
  }

  const breakevenRule =
    meta.assetClass !== "crypto" && report.setup.takeProfit1 !== null
      ? `Move SL to BE @ ${formatPriceNum(report.setup.entryZone.triggerPrice ?? report.lastPrice, meta.assetClass)} once TP1 hits`
      : undefined;

  const preSendAnalysisVerified = Boolean(
    report.snapshot?.snapshotId &&
      report.dataQuality?.isTradableData &&
      report.institutionalGate &&
      report.dealingZone
  );
  const preSendAnalysisNote = preSendAnalysisVerified
    ? `Analyzed ${report.snapshot?.snapshotId} (${report.snapshot?.barsCount ?? 0} ${tf.toUpperCase()} bars · ${report.shortTermProfit?.targetBandLabel ?? "full gate verified"}) prior to dispatch.`
    : `Blocked pre-send dispatch: ${report.dataQuality?.errors?.[0] || "Full snapshot & deterministic gate analysis required before sending."}`;

  ensureLoaded();
  const shortTermReport = buildShortTermAnalysisReport({
    report,
    assetClass: meta.assetClass,
    pipSize: meta.pipSize,
    marketSession: meta.tradingSession,
    sessionOpen: meta.isSessionLikelyOpen,
    estimatedSpreadPips:
      meta.assetClass === "forex"
        ? 1.2
        : meta.assetClass === "commodity"
          ? 2.5
          : meta.assetClass === "index"
            ? 2.0
            : 3.0,
    transactionCostPips: 0.4,
    minPreferredPips: deskState.config.shortTermMinPips ?? 10,
    maxPreferredPips: deskState.config.shortTermMaxPips ?? 70,
    macroEvents: macroContext.verifiedEvents.map((ev) => ({
      title: ev.title,
      impact: ev.impact,
      timestamp: ev.timestamp,
    })),
    macroHeadlines: macroContext.verifiedHeadlines.map((hl) => ({
      title: hl.title,
      timestamp: hl.timestamp,
      source: hl.source,
    })),
    highImpactCautionWindow: macroContext.highImpactCautionWindow,
    cautionReason: macroContext.cautionReason,
    extraMtfTiers,
  });

  const baseItem: IntelligenceOpportunityItem = {
    id: `intel_${crypto.randomBytes(5).toString("hex")}`,
    symbol: report.symbol,
    assetClass: meta.assetClass,
    marketCategoryLabel: mapCategoryLabel(meta.assetClass),
    timeframe: report.timeframe,
    htfTimeframe: report.htfTimeframe,
    provider: report.source,
    scannedAt: new Date().toISOString(),
    lastPrice: report.lastPrice,
    changePct: report.quant.changePct,
    pipSize: meta.pipSize,
    tickSize: meta.tickSize,
    tradingSession: meta.tradingSession,
    sessionOpen: meta.isSessionLikelyOpen,
    signalLabel,
    action: report.setup.action,
    bias: report.setup.marketDirection,
    htfBias: report.htfBias,
    finalStatus: report.finalStatus ?? "REJECTED",
    rankCategory,
    directionalConfidence: factors.directionalConfidence,
    setupQuality: factors.setupQuality,
    setupCategory: report.setupCategory ?? report.setup.setupCategory ?? "directional_trend",
    shortTermProfit: report.shortTermProfit ?? report.setup.shortTermProfit ?? null,
    shortTermReport,
    preSendAnalysisVerified,
    preSendAnalysisNote,
    compositeScore: factors.compositeScore,
    factors,
    scoreFactors: report.scoreFactors,
    snapshot: report.snapshot,
    evidenceLifecycle: report.evidenceLifecycle,
    setupType: report.setup.setupType,
    entryZoneText,
    entryLow: entryLow || null,
    entryHigh: entryHigh || null,
    triggerPrice: report.setup.entryZone.triggerPrice,
    stopLoss: report.setup.stopLoss,
    takeProfit1: report.setup.takeProfit1,
    takeProfit2: report.setup.takeProfit2,
    takeProfit3: report.setup.takeProfit3,
    riskRewardRatio: report.setup.riskRewardRatio,
    invalidationLevel: report.setup.keyInvalidationLevel,
    estimatedDuration: report.setup.estimatedDuration,
    breakevenRule,
    multiTimeframeContext: report.multiTimeframeContext ?? {
      tiers: [],
      agreements: [],
      conflicts: [],
      alignedCount: 0,
      totalTiers: 0,
      alignmentLabel: "Single-timeframe fallback",
    },
    ictSmcSummary: {
      trend: report.marketStructure.trend,
      latestEvent: report.marketStructure.latestEvent,
      currentZone: report.premiumDiscount.currentZone,
      proposedZoneLocation: report.dealingZone?.proposedZoneLocation ?? null,
      inOteZone: report.premiumDiscount.inOteZone,
      equilibrium50: report.premiumDiscount.equilibrium50,
      amdPhase: report.advanced.amdPhase,
      nearestTarget: report.liquidity.nearestTarget,
      activeFvgs: report.imbalances.fvgs.filter((f) => !f.mitigated).length,
      activeObs: report.institutionalZones.orderBlocks.filter((o) => !o.mitigated).length,
      recentSweeps: report.liquidity.sweeps.slice(0, 3).map((s) => s.reason),
      supportingConcepts: report.setup.supportingConcepts,
    },
    classicalSummary: {
      ema20: report.quant.indicators.ema20,
      ema50: report.quant.indicators.ema50,
      sma200: report.quant.indicators.sma200,
      rsi14: report.quant.indicators.rsi14,
      stochRsi: report.quant.indicators.stochRsi ?? { k: 50, d: 50, signal: "neutral" },
      macdMomentum: report.quant.indicators.macd.momentum,
      adx: report.quant.indicators.adx14.adx,
      adxRegime: report.quant.indicators.adx14.regime,
      obvTrend: report.quant.indicators.obvTrend,
      vwap: report.quant.indicators.vwap,
      channelState: report.quant.classical?.trendlines.channelState ?? "No clear channel",
      trendlineBreakout: report.quant.classical?.trendlines.breakoutSignal ?? "None",
      candlestickPattern: report.quant.classical?.candlestickPattern ?? "Standard Price Action Bar",
      breakoutRetest: report.quant.classical?.breakoutRetest ?? "None",
      divergenceSummary: report.quant.classical?.divergences.summary ?? "No active indicator divergence",
    },
    dataQuality: report.dataQuality!,
    dealingZone: report.dealingZone!,
    institutionalGate: report.institutionalGate!,
    publicationEligibility: report.publicationEligibility!,
    macroContext,
    aiReasoning: deterministicReasoning,
    aiReasoningMode: "deterministic",
    chartSvgDataUrl,
    scoringDisclaimer: SCORING_METHODOLOGY.disclaimer,
  };

  const enriched = await enrichItemWithOptionalAiReasoning(baseItem, params.includeAiReasoning !== false);
  const { item: versionedItem } = commitInstrumentAnalysisVersion(enriched);

  // Evaluate any already-published live signals on this symbol+timeframe without silently overwriting their levels
  evaluatePublishedSignalsAgainstSnapshot({
    symbol: versionedItem.symbol,
    timeframe: versionedItem.timeframe,
    lastPrice: versionedItem.lastPrice,
    qualificationStatus: versionedItem.finalStatus,
    reason: versionedItem.institutionalGate?.failedCriteria?.[0],
  });

  return versionedItem;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current]);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () => next());
  await Promise.all(runners);
  return results;
}

function buildHeatmapFromItems(items: IntelligenceOpportunityItem[]): MarketHeatmapCell[] {
  return items.map((it) => ({
    symbol: it.symbol,
    assetClass: it.assetClass,
    marketGroup: it.marketCategoryLabel,
    lastPrice: it.lastPrice,
    changePct: it.changePct,
    bias: it.bias,
    directionalConfidence: it.directionalConfidence,
    setupQuality: it.setupQuality,
    compositeScore: it.compositeScore,
    finalStatus: it.finalStatus,
    rankCategory: it.rankCategory,
    mtfAlignmentLabel: it.multiTimeframeContext.alignmentLabel,
  }));
}

export async function runMultiMarketIntelligenceScan(params: {
  actingUser?: UserProfile;
  markets?: ScannerMarketGroup[];
  timeframe?: string;
  minQualificationScore?: number;
  cryptoLimit?: number;
  customSymbols?: string[];
  triggerKind?: IntelligenceScanRun["triggerKind"];
  bypassCache?: boolean;
}): Promise<IntelligenceScanRun> {
  ensureLoaded();
  const started = Date.now();
  const cfg = deskState.config;
  const markets: ScannerMarketGroup[] =
    params.markets && params.markets.length > 0
      ? params.markets
      : cfg.enabledMarkets;
  const timeframe = normalizeTimeframe(params.timeframe || cfg.defaultTimeframe || "15m");
  const minQualificationScore = Math.max(
    50,
    Math.min(98, Math.round(params.minQualificationScore ?? cfg.minQualificationScore ?? 80))
  );
  const cryptoLimit = Math.max(3, Math.min(18, Math.round(params.cryptoLimit ?? cfg.cryptoDiscoveryLimit ?? 8)));

  let cryptoDiscoverySource = "Disabled";
  const targets: string[] = [];

  if (params.customSymbols && params.customSymbols.length > 0) {
    for (const s of params.customSymbols) {
      const clean = s.trim().toUpperCase();
      if (clean) targets.push(clean);
    }
  } else {
    if (markets.includes("crypto")) {
      const discovered = await discoverLiquidCryptoPairs(cryptoLimit);
      cryptoDiscoverySource = discovered.source;
      targets.push(...discovered.pairs);
    }
    if (markets.includes("forex")) {
      targets.push(...FOREX_UNIVERSE);
    }
    if (markets.includes("indices")) {
      targets.push(...INDICES_UNIVERSE);
    }
    if (markets.includes("commodities")) {
      targets.push(...COMMODITIES_AND_BONDS_UNIVERSE);
    }
  }

  const dedupedTargets = Array.from(new Set(targets));
  const errors: Array<{ symbol: string; error: string }> = [];
  const items: IntelligenceOpportunityItem[] = [];

  await mapWithConcurrency(dedupedTargets, 3, async (sym) => {
    try {
      const item = await analyzeInstrumentForIntelligenceDesk({
        symbol: sym,
        timeframe,
        minQualificationScore,
        includeAiReasoning: cfg.aiReasoningEnabled,
        includeChartSvg: true,
        bypassCache: params.bypassCache ?? false,
      });
      items.push(item);
    } catch (err) {
      const inst = normalizeSymbol(sym);
      errors.push({
        symbol: inst.display,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  const rankWeight: Record<OpportunityRankCategory, number> = {
    "Highest Quality": 5,
    Strong: 4,
    Developing: 3,
    Weak: 2,
    Rejected: 1,
  };
  items.sort((a, b) => {
    const rw = rankWeight[b.rankCategory] - rankWeight[a.rankCategory];
    if (rw !== 0) return rw;
    return b.compositeScore - a.compositeScore;
  });

  const run: IntelligenceScanRun = {
    id: `scan_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    triggerKind: params.triggerKind ?? "manual_multi_market",
    markets,
    timeframe,
    minQualificationScore,
    cryptoDiscoverySource,
    scannedCount: dedupedTargets.length,
    qualifiedCount: items.filter((i) => i.finalStatus === "QUALIFIED").length,
    shortTermQualifiedCount: items.filter(
      (i) => i.finalStatus === "QUALIFIED" && (i.setupCategory === "short_term_profit" || i.shortTermProfit?.withinShortTermBand)
    ).length,
    highestQualityCount: items.filter((i) => i.rankCategory === "Highest Quality").length,
    dataErrorCount: items.filter((i) => i.finalStatus === "DATA_ERROR").length + errors.length,
    durationMs: Math.max(1, Date.now() - started),
    createdById: params.actingUser?.id ?? "system_scheduler",
    createdByName: params.actingUser?.displayName ?? "DPX Autonomous Scanner",
    createdAt: new Date().toISOString(),
    items,
    heatmap: buildHeatmapFromItems(items),
    errors,
  };

  deskState.runs = [run, ...deskState.runs].slice(0, 20);
  if (run.triggerKind === "scheduled_auto") {
    deskState.config.lastAutoScanAt = run.createdAt;
  }
  persistLocalState();
  syncRunToConvex(run);
  try {
    recordIntelligenceItemsIntoVault(items, "intelligence_desk");
  } catch {
    // non-fatal vault sync
  }
  return run;
}

export function getInstrumentVersionHistory(
  actingUser: UserProfile,
  symbol: string,
  timeframe?: string
): AnalysisVersionRecord[] {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive Admin privileges required for Intelligence Desk version history.");
  }
  ensureLoaded();
  const cleanSym = normalizeSymbol(symbol).display;
  if (timeframe) {
    const cleanTf = normalizeTimeframe(timeframe);
    return deskState.versionsByKey[`${cleanSym}::${cleanTf}`] ?? [];
  }
  const all: AnalysisVersionRecord[] = [];
  for (const [key, list] of Object.entries(deskState.versionsByKey)) {
    if (key.startsWith(`${cleanSym}::`)) {
      all.push(...list);
    }
  }
  return all.sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt)).slice(0, 30);
}

export function getIntelligenceDeskOverview(actingUser: UserProfile) {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive Admin privileges required for Intelligence Desk.");
  }
  ensureLoaded();
  const latestRun = deskState.runs[0] ?? null;
  const aiStatus = listAiProvidersStatus();
  const marketFeedHealth: ProviderHealthEntry[] = getMarketDataProviderHealth();
  const macroSnapshot = getMarketIntelligenceRawSnapshot();
  const recentVersions = Object.values(deskState.versionsByKey)
    .flat()
    .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt))
    .slice(0, 40);

  return {
    config: deskState.config,
    latestRun,
    recentRuns: deskState.runs.map((r) => ({
      id: r.id,
      triggerKind: r.triggerKind,
      markets: r.markets,
      timeframe: r.timeframe,
      minQualificationScore: r.minQualificationScore,
      cryptoDiscoverySource: r.cryptoDiscoverySource,
      scannedCount: r.scannedCount,
      qualifiedCount: r.qualifiedCount,
      shortTermQualifiedCount: r.shortTermQualifiedCount ?? 0,
      highestQualityCount: r.highestQualityCount,
      dataErrorCount: r.dataErrorCount,
      durationMs: r.durationMs,
      createdByName: r.createdByName,
      createdAt: r.createdAt,
    })),
    recentVersions,
    decisions: deskState.decisions.slice(0, 60),
    marketFeedHealth,
    aiProviders: aiStatus.providers,
    macroSummary: {
      lastSyncAt: macroSnapshot.lastSuccessfulSyncAt ?? null,
      sourcesOnline: macroSnapshot.sourcesOnlineCount,
      sourcesTotal: macroSnapshot.sourcesTotalCount,
      upcomingHighImpactCount: macroSnapshot.calendarEvents.filter(
        (e) => e.impact === "High" && e.status === "upcoming"
      ).length,
      articlesCount: macroSnapshot.articles.length,
    },
    scoringMethodology: SCORING_METHODOLOGY,
  };
}

export function getIntelligenceScanRunById(actingUser: UserProfile, scanId: string): IntelligenceScanRun | null {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive Admin privileges required.");
  }
  ensureLoaded();
  return deskState.runs.find((r) => r.id === scanId) ?? null;
}

export function updateIntelligenceScannerConfig(
  actingUser: UserProfile,
  patch: Partial<IntelligenceScannerConfig>
): IntelligenceScannerConfig {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive Admin privileges required.");
  }
  ensureLoaded();
  const validMarkets = new Set<ScannerMarketGroup>(["crypto", "forex", "indices", "commodities"]);
  const nextMarkets = Array.isArray(patch.enabledMarkets)
    ? patch.enabledMarkets.filter((m): m is ScannerMarketGroup => validMarkets.has(m))
    : deskState.config.enabledMarkets;

  deskState.config = {
    ...deskState.config,
    autoScanEnabled:
      typeof patch.autoScanEnabled === "boolean"
        ? patch.autoScanEnabled
        : deskState.config.autoScanEnabled,
    intervalMinutes:
      typeof patch.intervalMinutes === "number" && Number.isFinite(patch.intervalMinutes)
        ? Math.max(5, Math.min(240, Math.round(patch.intervalMinutes)))
        : deskState.config.intervalMinutes,
    minQualificationScore:
      typeof patch.minQualificationScore === "number" && Number.isFinite(patch.minQualificationScore)
        ? Math.max(60, Math.min(98, Math.round(patch.minQualificationScore)))
        : deskState.config.minQualificationScore,
    enabledMarkets: nextMarkets.length > 0 ? nextMarkets : deskState.config.enabledMarkets,
    defaultTimeframe: patch.defaultTimeframe
      ? normalizeTimeframe(patch.defaultTimeframe)
      : deskState.config.defaultTimeframe,
    cryptoDiscoveryLimit:
      typeof patch.cryptoDiscoveryLimit === "number" && Number.isFinite(patch.cryptoDiscoveryLimit)
        ? Math.max(3, Math.min(18, Math.round(patch.cryptoDiscoveryLimit)))
        : deskState.config.cryptoDiscoveryLimit,
    aiReasoningEnabled:
      typeof patch.aiReasoningEnabled === "boolean"
        ? patch.aiReasoningEnabled
        : deskState.config.aiReasoningEnabled,
    shortTermScanEnabled:
      typeof patch.shortTermScanEnabled === "boolean"
        ? patch.shortTermScanEnabled
        : deskState.config.shortTermScanEnabled,
    shortTermMinPips:
      typeof patch.shortTermMinPips === "number" && Number.isFinite(patch.shortTermMinPips)
        ? Math.max(10, Math.min(100, Math.round(patch.shortTermMinPips)))
        : deskState.config.shortTermMinPips,
    shortTermMaxPips:
      typeof patch.shortTermMaxPips === "number" && Number.isFinite(patch.shortTermMaxPips)
        ? Math.max(20, Math.min(150, Math.round(patch.shortTermMaxPips)))
        : deskState.config.shortTermMaxPips,
    updatedAt: new Date().toISOString(),
  };

  persistLocalState();
  syncConfigToConvex(deskState.config, actingUser.id);
  return deskState.config;
}

export function recordIntelligenceAdminDecision(params: {
  actingUser: UserProfile;
  scanId: string;
  item: IntelligenceOpportunityItem;
  decision: IntelligenceAdminDecision["decision"];
  tier?: "free" | "premium";
  note?: string;
}): {
  decisionRecord: IntelligenceAdminDecision;
  publishedSignal?: ReturnType<typeof createOrDraftAdminSignal>;
} {
  const { actingUser, scanId, item, decision, note } = params;
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive Admin privileges required.");
  }
  ensureLoaded();

  let publishedSignal: ReturnType<typeof createOrDraftAdminSignal> | undefined;

  if (
    decision === "publish_signal" ||
    decision === "publish_educational" ||
    decision === "approve_review" ||
    decision === "send_to_review"
  ) {
    if (decision === "publish_signal") {
      if (item.action !== "BUY" && item.action !== "SELL") {
        throw new PublicationRestrictionError(
          `Cannot publish ${item.symbol} (${item.finalStatus}) as an Approved Signal because direction is NO TRADE.`
        );
      }
      if (
        item.preSendAnalysisVerified === false ||
        !item.snapshot?.snapshotId ||
        !item.institutionalGate ||
        !item.dataQuality?.isTradableData
      ) {
        throw new PublicationRestrictionError(
          `Pre-send analysis requirement failed for ${item.symbol}: full OHLCV snapshot & deterministic analysis must complete before publishing.`
        );
      }
    }

    const publicationTrack =
      decision === "publish_signal"
        ? "approved_signal"
        : decision === "publish_educational"
          ? "educational_breakdown"
          : decision === "send_to_review"
            ? "approved_signal"
            : "private_review";
    const status =
      decision === "approve_review"
        ? "draft"
        : decision === "send_to_review"
          ? "under_review"
          : "published";

    const dir: "BUY" | "SELL" =
      item.action === "SELL" || item.bias === "Bearish" ? "SELL" : "BUY";

    publishedSignal = createOrDraftAdminSignal(actingUser, {
      symbol: item.symbol,
      category: item.marketCategoryLabel === "Bonds" || item.marketCategoryLabel === "Equities"
        ? "Indices"
        : item.marketCategoryLabel,
      direction: dir,
      timeframe: item.timeframe,
      tier: params.tier ?? "premium",
      status,
      workflowState:
        decision === "send_to_review"
          ? "UNDER_REVIEW"
          : status === "draft"
            ? "DRAFT"
            : "PUBLISHED",
      publicationTrack,
      analysisStatus: item.finalStatus,
      confidenceScore: item.directionalConfidence,
      directionalConfidence: item.directionalConfidence,
      setupQuality: item.setupQuality,
      scoreFactors: item.scoreFactors,
      snapshotId: item.snapshot?.snapshotId,
      versionNumber: item.versionInfo?.versionNumber,
      snapshotMetadata: item.snapshot
        ? {
            snapshotId: item.snapshot.snapshotId,
            timeframe: item.snapshot.timeframe,
            provider: item.snapshot.provider,
            candleStartTimestamp: item.snapshot.candleStartTimestamp,
            candleEndTimestamp: item.snapshot.candleEndTimestamp,
            latestCompletedCandleTime: item.snapshot.latestCompletedCandleTime,
            analysisTimestamp: item.snapshot.analysisTimestamp,
          }
        : undefined,
      institutionalGate: item.institutionalGate,
      dataQuality: item.dataQuality,
      dealingZone: item.dealingZone,
      publicationEligibility: item.publicationEligibility,
      scoringMethodology: SCORING_METHODOLOGY,
      triggerPrice: item.triggerPrice,
      previewSummary: `${item.symbol} ${item.timeframe.toUpperCase()} ${item.signalLabel} · ${item.rankCategory} (${item.setupQuality}/100)`,
      entryZone: item.entryZoneText,
      stopLoss: item.stopLoss !== null ? formatPriceNum(item.stopLoss, item.assetClass) : "Invalidation",
      takeProfit1: item.takeProfit1 !== null ? formatPriceNum(item.takeProfit1, item.assetClass) : "TP1",
      takeProfit2: item.takeProfit2 !== null ? formatPriceNum(item.takeProfit2, item.assetClass) : undefined,
      takeProfit3: item.takeProfit3 !== null ? formatPriceNum(item.takeProfit3, item.assetClass) : undefined,
      breakevenRule: item.breakevenRule,
      riskRewardRatio: item.riskRewardRatio ? `1:${item.riskRewardRatio.toFixed(1)}` : "1:2.0",
      invalidationLevel:
        item.invalidationLevel !== null
          ? formatPriceNum(item.invalidationLevel, item.assetClass)
          : "Structure break",
      estimatedDuration: item.estimatedDuration,
      isLongTermSetup: item.timeframe === "1d" || item.timeframe === "1w" || item.timeframe === "1M",
      marketContext: `${item.multiTimeframeContext.alignmentLabel} · ${item.ictSmcSummary.trend} · ${item.ictSmcSummary.currentZone}`,
      educationalExplanation: note ? `${item.aiReasoning} Admin note: ${note}` : item.aiReasoning,
      ictSmcEvidence: item.ictSmcSummary.supportingConcepts.slice(0, 6),
    });
  }

  const dec: IntelligenceAdminDecision = {
    id: `dec_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    scanId,
    symbol: item.symbol,
    timeframe: item.timeframe,
    decision,
    finalStatus: item.finalStatus,
    directionalConfidence: item.directionalConfidence,
    setupQuality: item.setupQuality,
    rankCategory: item.rankCategory,
    publishedSignalId: publishedSignal?.id,
    note: note?.trim() || undefined,
    decidedById: actingUser.id,
    decidedByName: actingUser.displayName,
    createdAt: new Date().toISOString(),
  };

  deskState.decisions = [dec, ...deskState.decisions].slice(0, 150);
  persistLocalState();
  syncDecisionToConvex(dec);

  return { decisionRecord: dec, publishedSignal };
}

export async function runDueIntelligenceAutoScan(): Promise<{
  ran: boolean;
  scanId?: string;
  qualifiedCount?: number;
}> {
  ensureLoaded();
  const cfg = deskState.config;
  if (!cfg.autoScanEnabled) return { ran: false };
  const lastMs = cfg.lastAutoScanAt ? Date.parse(cfg.lastAutoScanAt) : 0;
  const dueMs = cfg.intervalMinutes * 60_000;
  if (lastMs > 0 && Date.now() - lastMs < dueMs) {
    return { ran: false };
  }
  const run = await runMultiMarketIntelligenceScan({
    markets: cfg.enabledMarkets,
    timeframe: cfg.defaultTimeframe,
    minQualificationScore: cfg.minQualificationScore,
    cryptoLimit: cfg.cryptoDiscoveryLimit,
    triggerKind: "scheduled_auto",
  });
  return {
    ran: true,
    scanId: run.id,
    qualifiedCount: run.qualifiedCount,
  };
}

/**
 * Continuously reassesses an existing opportunity against fresh live market data
 * without overwriting the original record — returns original, updated, and diff.
 */
export async function reassessIntelligenceOpportunity(params: {
  originalItem: IntelligenceOpportunityItem;
  exchange?: PreferredExchange;
  minQualificationScore?: number;
}): Promise<{
  originalItem: IntelligenceOpportunityItem;
  updatedItem: IntelligenceOpportunityItem;
  reassessmentDiff: ContinuousReassessmentDiff | null;
}> {
  const { originalItem } = params;
  const updatedItem = await analyzeInstrumentForIntelligenceDesk({
    symbol: originalItem.symbol,
    timeframe: originalItem.timeframe,
    exchange: params.exchange ?? "auto",
    minQualificationScore: params.minQualificationScore ?? originalItem.institutionalGate?.minSetupQuality ?? 80,
    includeAiReasoning: true,
    includeChartSvg: true,
    includeDeepMtfStack: true,
    bypassCache: true,
  });

  const reassessmentDiff =
    originalItem.shortTermReport && updatedItem.shortTermReport
      ? reassessOpportunityAgainstLatest({
          originalSnapshotId: originalItem.snapshot?.snapshotId ?? originalItem.id,
          updatedSnapshotId: updatedItem.snapshot?.snapshotId ?? updatedItem.id,
          originalTimestamp: originalItem.scannedAt,
          updatedTimestamp: updatedItem.scannedAt,
          pipSize: originalItem.pipSize > 0 ? originalItem.pipSize : updatedItem.pipSize || 0.0001,
          original: originalItem.shortTermReport,
          updated: updatedItem.shortTermReport,
        })
      : null;

  return {
    originalItem,
    updatedItem: reassessmentDiff ? { ...updatedItem, reassessmentDiff } : updatedItem,
    reassessmentDiff,
  };
}
