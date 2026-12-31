import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Type, ThinkingLevel } from "@google/genai";
import { runProviderStructuredJson } from "./aiProviders.js";
import { runLiveIctAnalysis } from "./ictEngine.js";
import {
  addNotification,
  getPlatformConvexSync,
  listAllUsersSanitized,
  pushUserNotification,
  type UserProfile,
} from "./journalStore.js";
import {
  PublicationRestrictionError,
  createOrDraftAdminSignal,
  listActiveSignalDirections,
} from "./platformStore.js";
import { validateSignalGeometry } from "./signalGeometryValidation.js";
import { assessScalpQuality, describeScalpQuality } from "./scalpTradeQuality.js";
import { normalizeSymbol } from "./marketData.js";
import { canAccessPremiumContent, isExecutiveAdminRole, isStaffRole } from "./rbac.js";
import {
  type AffectedInstrumentAssessment,
  type ExecutionTimingVerdict,
  type MacroSurpriseAssessment,
  type NewsEventCategory,
  type NewsSignalLifecycleStatus,
  analyzeMacroReleaseSurprise,
  classifyEconomicEvent,
  decideNewsExecutionTiming,
  evaluateNewsSignalLifecycle,
  mapEventToAffectedInstruments,
} from "./newsFundamentalEngine.js";

export type MarketNewsCategory =
  | "Forex"
  | "Crypto"
  | "Stocks"
  | "Commodities"
  | "Central Banks"
  | "Macro";

export type NewsReportingType = "original" | "aggregated";

export interface NewsSourceConfig {
  id: string;
  name: string;
  url: string;
  category: MarketNewsCategory;
  reportingType: NewsReportingType;
  enabled: boolean;
  status: "ok" | "unavailable" | "disabled" | "pending";
  lastFetchedAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  articleCount: number;
  updatedAt: string;
}

export interface NewsArticleMarketImpact {
  summary: string;
  affectedAssets: string[];
  biasNote: string;
  generatedAt: string;
}

export interface NewsArticleRecord {
  id: string;
  sourceId: string;
  sourceName: string;
  author?: string;
  title: string;
  summary: string;
  url: string;
  imageUrl?: string;
  category: MarketNewsCategory;
  reportingType: NewsReportingType;
  isBreaking: boolean;
  publishedAt: string;
  fetchedAt: string;
  aiSummary?: string;
  aiMarketImpact?: NewsArticleMarketImpact | null;
  dedupeKey: string;
}

export type EconomicEventImpact = "High" | "Medium" | "Low" | "Holiday";
export type EconomicEventStatus = "upcoming" | "live_window" | "released" | "historical";
export type EconomicEventCategory = NewsEventCategory;

export interface LivePriceReaction {
  symbol: string;
  initialPrice?: number | null;
  latestPrice: number | null;
  priceChangePct: number | null;
  checkedAtUtc: string;
  note: string;
}

export interface EconomicCalendarEvent {
  id: string;
  title: string;
  country: string;
  currency: string;
  category: EconomicEventCategory;
  impact: EconomicEventImpact;
  scheduledAtUtc: string;
  previousValue?: string;
  revisedPreviousValue?: string;
  forecastValue?: string;
  actualValue?: string;
  actualVerified: boolean;
  status: EconomicEventStatus;
  sourceName: string;
  sourceUrl?: string;
  aiAnalysisId?: string;
  lastVerifiedAt?: string;
  surpriseAssessment?: MacroSurpriseAssessment;
  updatedAt: string;
}

export interface InstrumentDirectionalBrief {
  symbol: string;
  assetClass: string;
  bias: "Bullish" | "Bearish" | "Neutral";
  rationale: string;
}

export interface SupportResistanceItem {
  symbol: string;
  support: string;
  resistance: string;
}

export interface ProposedEconomicSignal {
  id: string;
  analysisId: string;
  eventId: string;
  symbol: string;
  category: "Crypto" | "Forex" | "Gold" | "Indices" | "Stocks";
  direction: "BUY" | "SELL" | "NO TRADE";
  timeframe: string;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  takeProfit3: string;
  riskRewardRatio: string;
  estimatedDuration: string;
  isLongTermSetup: boolean;
  longTermExplanation?: string;
  invalidationConditions: string;
  economicRationale: string;
  technicalEvidence: string;
  confidenceScore: number;
  confidenceMeaning: string;
  executionTiming?: ExecutionTimingVerdict;
  timingReason?: string;
  expectedMarketReaction?: string;
  validityMinutes?: number;
  expiresAtUtc?: string;
  spreadVolatilityNote?: string;
  signalLifecycleStatus?: NewsSignalLifecycleStatus;
  insufficientDataReason?: string;
  livePriceReaction?: LivePriceReaction;
  approvalStatus: "pending_review" | "approved_published" | "rejected" | "no_trade";
  publishedSignalId?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiEconomicAnalysis {
  id: string;
  eventId: string;
  eventTitle: string;
  currency: string;
  category: EconomicEventCategory;
  triggerType: "actual_release" | "manual_trigger" | "pre_release_brief";
  status: "draft_pending_review" | "published" | "rejected";
  isAiGenerated: true;
  actualValue?: string;
  forecastValue?: string;
  previousValue?: string;
  revisedPreviousValue?: string;
  sourceName?: string;
  sourceUrl?: string;
  announcementTimestampUtc?: string;
  executionTiming?: ExecutionTimingVerdict;
  timingReason?: string;
  expectedMarketReaction?: string;
  surpriseAssessment?: MacroSurpriseAssessment;
  affectedInstruments?: AffectedInstrumentAssessment[];
  validityMinutes?: number;
  expiresAtUtc?: string;
  spreadVolatilityNote?: string;
  livePriceReaction?: LivePriceReaction;
  signalLifecycleStatus?: NewsSignalLifecycleStatus;
  insufficientDataReason?: string;
  overallInterpretation: string;
  bullishInstruments: InstrumentDirectionalBrief[];
  bearishInstruments: InstrumentDirectionalBrief[];
  bullishScenario: string;
  bearishScenario: string;
  marketReasoning: string;
  technicalConfirmation: string;
  supportResistance: SupportResistanceItem[];
  invalidationConditions: string;
  proposedSignalId?: string;
  publishedSignalId?: string;
  createdById: string;
  approvedById?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketAlertPreferences {
  userId: string;
  cpiAlerts: boolean;
  nfpAlerts: boolean;
  fomcAlerts: boolean;
  rateDecisionAlerts: boolean;
  breakingNewsAlerts: boolean;
  aiAnalysisPublishedAlerts: boolean;
  approvedSignalAlerts: boolean;
  inAppEnabled: boolean;
  browserPushEnabled: boolean;
  emailEnabled: boolean;
  updatedAt: string;
}

export interface AlertDeliveryRecord {
  id: string;
  triggerKind: string;
  title: string;
  summary: string;
  targetTier: "premium" | "all";
  recipientCount: number;
  channels: string[];
  eventId?: string;
  analysisId?: string;
  signalId?: string;
  status: "sent" | "partial" | "skipped";
  createdByName: string;
  createdAt: string;
}

interface MarketIntelligenceState {
  version: number;
  updatedAt: string;
  lastSuccessfulSyncAt?: string;
  sources: NewsSourceConfig[];
  articles: NewsArticleRecord[];
  calendarEvents: EconomicCalendarEvent[];
  analyses: AiEconomicAnalysis[];
  proposedSignals: ProposedEconomicSignal[];
  alertPreferencesByUser: Record<string, MarketAlertPreferences>;
  deliveryRecords: AlertDeliveryRecord[];
  autoAnalyzedReleaseKeys: string[];
}

// Strict SSRF-safe allowlisted real financial & official central bank RSS/JSON feeds
const CALENDAR_FEED_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const DEFAULT_FETCH_TIMEOUT_MS = 12_000;
const STALE_THRESHOLD_MS = 45 * 60_000;
const AUTO_REFRESH_INTERVAL_MS = 15 * 60_000;

interface SeedSourceDef {
  id: string;
  name: string;
  url: string;
  category: MarketNewsCategory;
  reportingType: NewsReportingType;
  enabled: boolean;
}

const ALLOWLISTED_NEWS_SOURCES: SeedSourceDef[] = [
  {
    id: "src_cnbc_world",
    name: "CNBC World Markets",
    url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362",
    category: "Macro",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_cnbc_finance",
    name: "CNBC Finance",
    url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664",
    category: "Stocks",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_cnbc_economy",
    name: "CNBC Economy",
    url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258",
    category: "Macro",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_mw_top",
    name: "MarketWatch Top Stories",
    url: "https://feeds.content.dowjones.io/public/rss/mw_topstories",
    category: "Stocks",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_mw_rt",
    name: "MarketWatch Real-Time",
    url: "https://feeds.content.dowjones.io/public/rss/mw_realtimeheadlines",
    category: "Macro",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_reuters_gn",
    name: "Reuters Markets (Aggregated)",
    url: "https://news.google.com/rss/search?q=site:reuters.com+markets+OR+forex+OR+fed&hl=en-US&gl=US&ceid=US:en",
    category: "Forex",
    reportingType: "aggregated",
    enabled: true,
  },
  {
    id: "src_ft_markets",
    name: "Financial Times Markets",
    url: "https://www.ft.com/markets?format=rss",
    category: "Macro",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_investing",
    name: "Investing.com Market News",
    url: "https://www.investing.com/rss/news.rss",
    category: "Forex",
    reportingType: "aggregated",
    enabled: true,
  },
  {
    id: "src_cointelegraph",
    name: "Cointelegraph",
    url: "https://cointelegraph.com/rss",
    category: "Crypto",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_decrypt",
    name: "Decrypt",
    url: "https://decrypt.co/feed",
    category: "Crypto",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_bitcoinmag",
    name: "Bitcoin Magazine",
    url: "https://bitcoinmagazine.com/feed",
    category: "Crypto",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_oilprice",
    name: "OilPrice Commodities",
    url: "https://oilprice.com/rss/main",
    category: "Commodities",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_fed",
    name: "Federal Reserve Releases",
    url: "https://www.federalreserve.gov/feeds/press_all.xml",
    category: "Central Banks",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_ecb",
    name: "European Central Bank Press",
    url: "https://www.ecb.europa.eu/rss/press.html",
    category: "Central Banks",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_boe",
    name: "Bank of England News",
    url: "https://www.bankofengland.co.uk/rss/news",
    category: "Central Banks",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_bea",
    name: "U.S. BEA Economic Releases",
    url: "https://apps.bea.gov/rss/rss.xml",
    category: "Macro",
    reportingType: "original",
    enabled: true,
  },
  {
    id: "src_bls",
    name: "U.S. BLS Latest Releases",
    url: "https://www.bls.gov/feed/bls_latest.rss",
    category: "Macro",
    reportingType: "original",
    enabled: true,
  },
];

let initialized = false;
let syncInFlight: Promise<{ articlesAdded: number; eventsSynced: number; errors: string[] }> | null = null;
let state: MarketIntelligenceState = {
  version: 1,
  updatedAt: new Date().toISOString(),
  sources: buildDefaultSources(),
  articles: [],
  calendarEvents: [],
  analyses: [],
  proposedSignals: [],
  alertPreferencesByUser: {},
  deliveryRecords: [],
  autoAnalyzedReleaseKeys: [],
};

function buildDefaultSources(): NewsSourceConfig[] {
  const now = new Date().toISOString();
  return ALLOWLISTED_NEWS_SOURCES.map((s) => ({
    ...s,
    status: "pending",
    articleCount: 0,
    updatedAt: now,
  }));
}

function getIntelFilePath(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "market-intel.json");
}

function saveIntelState(): void {
  state.updatedAt = new Date().toISOString();
  try {
    const filePath = getIntelFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), "utf8");
  } catch {
    // ignore serverless read-only fs errors; Convex sync handles durable writes
  }
}

function fireIntelConvexWrite(
  fn: (client: NonNullable<ReturnType<typeof getPlatformConvexSync>["convexClient"]>) => Promise<unknown>,
  label: string
): void {
  const { convexClient, fireConvexWrite } = getPlatformConvexSync();
  if (!convexClient) return;
  fireConvexWrite(() => fn(convexClient), { optionalSchema: true, label });
}

function syncSourceToConvex(src: NewsSourceConfig): void {
  fireIntelConvexWrite(
    (c) =>
      c.mutation("marketIntelligence.upsertNewsSource", {
        sourceId: src.id,
        name: src.name,
        url: src.url,
        category: src.category,
        reportingType: src.reportingType,
        enabled: src.enabled,
        status: src.status,
        lastFetchedAt: src.lastFetchedAt,
        lastSuccessAt: src.lastSuccessAt,
        lastError: src.lastError,
        articleCount: src.articleCount,
        updatedAt: src.updatedAt,
      }),
    "upsertNewsSource"
  );
}

function syncArticleToConvex(art: NewsArticleRecord): void {
  fireIntelConvexWrite(
    (c) =>
      c.mutation("marketIntelligence.upsertNewsArticle", {
        articleId: art.id,
        sourceId: art.sourceId,
        sourceName: art.sourceName,
        author: art.author,
        title: art.title,
        summary: art.summary,
        url: art.url,
        imageUrl: art.imageUrl,
        category: art.category,
        reportingType: art.reportingType,
        isBreaking: art.isBreaking,
        publishedAt: art.publishedAt,
        fetchedAt: art.fetchedAt,
        aiSummary: art.aiSummary,
        aiMarketImpactJson: art.aiMarketImpact ? JSON.stringify(art.aiMarketImpact) : undefined,
        dedupeKey: art.dedupeKey,
      }),
    "upsertNewsArticle"
  );
}

function syncCalendarEventToConvex(ev: EconomicCalendarEvent): void {
  fireIntelConvexWrite(
    (c) =>
      c.mutation("marketIntelligence.upsertEconomicCalendarEvent", {
        eventId: ev.id,
        title: ev.title,
        country: ev.country,
        currency: ev.currency,
        category: ev.category,
        impact: ev.impact,
        scheduledAtUtc: ev.scheduledAtUtc,
        previousValue: ev.previousValue,
        forecastValue: ev.forecastValue,
        actualValue: ev.actualValue,
        actualVerified: ev.actualVerified,
        status: ev.status,
        sourceName: ev.sourceName,
        sourceUrl: ev.sourceUrl,
        aiAnalysisId: ev.aiAnalysisId,
        updatedAt: ev.updatedAt,
      }),
    "upsertEconomicCalendarEvent"
  );
}

function syncAnalysisToConvex(a: AiEconomicAnalysis): void {
  fireIntelConvexWrite(
    (c) =>
      c.mutation("marketIntelligence.upsertAiEconomicAnalysis", {
        analysisId: a.id,
        eventId: a.eventId,
        eventTitle: a.eventTitle,
        currency: a.currency,
        category: a.category,
        triggerType: a.triggerType,
        status: a.status,
        isAiGenerated: a.isAiGenerated,
        actualValue: a.actualValue,
        forecastValue: a.forecastValue,
        previousValue: a.previousValue,
        overallInterpretation: a.overallInterpretation,
        bullishInstrumentsJson: JSON.stringify(a.bullishInstruments),
        bearishInstrumentsJson: JSON.stringify(a.bearishInstruments),
        bullishScenario: a.bullishScenario,
        bearishScenario: a.bearishScenario,
        marketReasoning: a.marketReasoning,
        technicalConfirmation: a.technicalConfirmation,
        supportResistanceJson: JSON.stringify(a.supportResistance),
        invalidationConditions: a.invalidationConditions,
        proposedSignalId: a.proposedSignalId,
        publishedSignalId: a.publishedSignalId,
        createdById: a.createdById,
        approvedById: a.approvedById,
        publishedAt: a.publishedAt,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      }),
    "upsertAiEconomicAnalysis"
  );
}

function syncProposedSignalToConvex(p: ProposedEconomicSignal): void {
  fireIntelConvexWrite(
    (c) =>
      c.mutation("marketIntelligence.upsertProposedEconomicSignal", {
        proposalId: p.id,
        analysisId: p.analysisId,
        eventId: p.eventId,
        symbol: p.symbol,
        category: p.category,
        direction: p.direction,
        timeframe: p.timeframe,
        entryZone: p.entryZone,
        stopLoss: p.stopLoss,
        takeProfit1: p.takeProfit1,
        takeProfit2: p.takeProfit2,
        takeProfit3: p.takeProfit3,
        riskRewardRatio: p.riskRewardRatio,
        estimatedDuration: p.estimatedDuration,
        isLongTermSetup: p.isLongTermSetup,
        longTermExplanation: p.longTermExplanation,
        invalidationConditions: p.invalidationConditions,
        economicRationale: p.economicRationale,
        technicalEvidence: p.technicalEvidence,
        confidenceScore: p.confidenceScore,
        confidenceMeaning: p.confidenceMeaning,
        approvalStatus: p.approvalStatus,
        publishedSignalId: p.publishedSignalId,
        reviewedById: p.reviewedById,
        reviewedByName: p.reviewedByName,
        reviewedAt: p.reviewedAt,
        reviewNote: p.reviewNote,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      }),
    "upsertProposedEconomicSignal"
  );
}

function syncAlertPrefToConvex(pref: MarketAlertPreferences): void {
  fireIntelConvexWrite(
    (c) => c.mutation("marketIntelligence.upsertMarketAlertPreference", pref),
    "upsertMarketAlertPreference"
  );
}

function syncDeliveryToConvex(rec: AlertDeliveryRecord): void {
  fireIntelConvexWrite(
    (c) =>
      c.mutation("marketIntelligence.createAlertDeliveryRecord", {
        deliveryId: rec.id,
        triggerKind: rec.triggerKind,
        title: rec.title,
        summary: rec.summary,
        targetTier: rec.targetTier,
        recipientCount: rec.recipientCount,
        channels: rec.channels,
        eventId: rec.eventId,
        analysisId: rec.analysisId,
        signalId: rec.signalId,
        status: rec.status,
        createdByName: rec.createdByName,
        createdAt: rec.createdAt,
      }),
    "createAlertDeliveryRecord"
  );
}

export async function initMarketIntelligenceStore(): Promise<void> {
  if (initialized) return;
  initialized = true;

  // Load local disk state if present
  try {
    const filePath = getIntelFilePath();
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<MarketIntelligenceState>;
      if (parsed && typeof parsed === "object") {
        const allowMap = new Map(ALLOWLISTED_NEWS_SOURCES.map((s) => [s.id, s]));
        const savedSources = Array.isArray(parsed.sources) ? parsed.sources : [];
        const mergedSources = ALLOWLISTED_NEWS_SOURCES.map((def) => {
          const prev = savedSources.find((s) => s.id === def.id);
          return {
            id: def.id,
            name: def.name,
            url: def.url,
            category: def.category,
            reportingType: def.reportingType,
            enabled: typeof prev?.enabled === "boolean" ? prev.enabled : def.enabled,
            status: prev?.status || "pending",
            lastFetchedAt: prev?.lastFetchedAt,
            lastSuccessAt: prev?.lastSuccessAt,
            lastError: prev?.lastError,
            articleCount: Number(prev?.articleCount) || 0,
            updatedAt: prev?.updatedAt || new Date().toISOString(),
          } satisfies NewsSourceConfig;
        });
        state = {
          version: 1,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          lastSuccessfulSyncAt: parsed.lastSuccessfulSyncAt,
          sources: mergedSources.filter((s) => allowMap.has(s.id)),
          articles: Array.isArray(parsed.articles) ? parsed.articles : [],
          calendarEvents: Array.isArray(parsed.calendarEvents) ? parsed.calendarEvents : [],
          analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
          proposedSignals: Array.isArray(parsed.proposedSignals) ? parsed.proposedSignals : [],
          alertPreferencesByUser:
            parsed.alertPreferencesByUser && typeof parsed.alertPreferencesByUser === "object"
              ? parsed.alertPreferencesByUser
              : {},
          deliveryRecords: Array.isArray(parsed.deliveryRecords) ? parsed.deliveryRecords : [],
          autoAnalyzedReleaseKeys: Array.isArray(parsed.autoAnalyzedReleaseKeys)
            ? parsed.autoAnalyzedReleaseKeys
            : [],
        };
      }
    }
  } catch {
    // ignore corrupt cache
  }

  // Hydrate from Convex if configured
  const { convexClient } = getPlatformConvexSync();
  if (convexClient) {
    try {
      const [cSources, cArticles, cEvents, cAnalyses, cProposals, cPrefs, cDeliveries] =
        await Promise.all([
          convexClient.query("marketIntelligence.listNewsSources", {}).catch(() => null),
          convexClient.query("marketIntelligence.listNewsArticles", {}).catch(() => null),
          convexClient.query("marketIntelligence.listEconomicCalendarEvents", {}).catch(() => null),
          convexClient.query("marketIntelligence.listAiEconomicAnalyses", {}).catch(() => null),
          convexClient.query("marketIntelligence.listProposedEconomicSignals", {}).catch(() => null),
          convexClient.query("marketIntelligence.listMarketAlertPreferences", {}).catch(() => null),
          convexClient.query("marketIntelligence.listAlertDeliveryRecords", {}).catch(() => null),
        ]);

      if (Array.isArray(cSources) && cSources.length > 0) {
        for (const def of state.sources) {
          const remote = cSources.find((s: any) => s.sourceId === def.id);
          if (remote) {
            def.enabled = Boolean(remote.enabled);
            def.status = remote.status || def.status;
            def.lastFetchedAt = remote.lastFetchedAt || def.lastFetchedAt;
            def.lastSuccessAt = remote.lastSuccessAt || def.lastSuccessAt;
            def.lastError = remote.lastError || def.lastError;
            def.articleCount = Number(remote.articleCount) || def.articleCount;
          }
        }
      }
      if (Array.isArray(cArticles) && cArticles.length > 0 && state.articles.length === 0) {
        state.articles = cArticles.map((a: any) => ({
          id: a.articleId,
          sourceId: a.sourceId,
          sourceName: a.sourceName,
          author: a.author,
          title: a.title,
          summary: a.summary,
          url: a.url,
          imageUrl: a.imageUrl,
          category: a.category,
          reportingType: a.reportingType,
          isBreaking: Boolean(a.isBreaking),
          publishedAt: a.publishedAt,
          fetchedAt: a.fetchedAt,
          aiSummary: a.aiSummary,
          aiMarketImpact: a.aiMarketImpactJson ? JSON.parse(a.aiMarketImpactJson) : null,
          dedupeKey: a.dedupeKey,
        }));
      }
      if (Array.isArray(cEvents) && cEvents.length > 0 && state.calendarEvents.length === 0) {
        state.calendarEvents = cEvents.map((e: any) => ({
          id: e.eventId,
          title: e.title,
          country: e.country,
          currency: e.currency,
          category: e.category,
          impact: e.impact,
          scheduledAtUtc: e.scheduledAtUtc,
          previousValue: e.previousValue,
          forecastValue: e.forecastValue,
          actualValue: e.actualValue,
          actualVerified: Boolean(e.actualVerified),
          status: e.status,
          sourceName: e.sourceName,
          sourceUrl: e.sourceUrl,
          aiAnalysisId: e.aiAnalysisId,
          updatedAt: e.updatedAt,
        }));
      }
      if (Array.isArray(cAnalyses) && cAnalyses.length > 0 && state.analyses.length === 0) {
        state.analyses = cAnalyses.map((a: any) => ({
          id: a.analysisId,
          eventId: a.eventId,
          eventTitle: a.eventTitle,
          currency: a.currency,
          category: a.category,
          triggerType: a.triggerType,
          status: a.status,
          isAiGenerated: true,
          actualValue: a.actualValue,
          forecastValue: a.forecastValue,
          previousValue: a.previousValue,
          overallInterpretation: a.overallInterpretation,
          bullishInstruments: JSON.parse(a.bullishInstrumentsJson || "[]"),
          bearishInstruments: JSON.parse(a.bearishInstrumentsJson || "[]"),
          bullishScenario: a.bullishScenario,
          bearishScenario: a.bearishScenario,
          marketReasoning: a.marketReasoning,
          technicalConfirmation: a.technicalConfirmation,
          supportResistance: JSON.parse(a.supportResistanceJson || "[]"),
          invalidationConditions: a.invalidationConditions,
          proposedSignalId: a.proposedSignalId,
          publishedSignalId: a.publishedSignalId,
          createdById: a.createdById,
          approvedById: a.approvedById,
          publishedAt: a.publishedAt,
          createdAt: a.createdAt,
          updatedAt: a.updatedAt,
        }));
      }
      if (Array.isArray(cProposals) && cProposals.length > 0 && state.proposedSignals.length === 0) {
        state.proposedSignals = cProposals.map((p: any) => ({
          id: p.proposalId,
          analysisId: p.analysisId,
          eventId: p.eventId,
          symbol: p.symbol,
          category: p.category,
          direction: p.direction,
          timeframe: p.timeframe,
          entryZone: p.entryZone,
          stopLoss: p.stopLoss,
          takeProfit1: p.takeProfit1,
          takeProfit2: p.takeProfit2,
          takeProfit3: p.takeProfit3,
          riskRewardRatio: p.riskRewardRatio,
          estimatedDuration: p.estimatedDuration,
          isLongTermSetup: Boolean(p.isLongTermSetup),
          longTermExplanation: p.longTermExplanation,
          invalidationConditions: p.invalidationConditions,
          economicRationale: p.economicRationale,
          technicalEvidence: p.technicalEvidence,
          confidenceScore: Number(p.confidenceScore) || 0,
          confidenceMeaning: p.confidenceMeaning,
          approvalStatus: p.approvalStatus,
          publishedSignalId: p.publishedSignalId,
          reviewedById: p.reviewedById,
          reviewedByName: p.reviewedByName,
          reviewedAt: p.reviewedAt,
          reviewNote: p.reviewNote,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        }));
      }
      if (Array.isArray(cPrefs)) {
        for (const p of cPrefs as MarketAlertPreferences[]) {
          if (p.userId) state.alertPreferencesByUser[p.userId] = p;
        }
      }
      if (Array.isArray(cDeliveries) && cDeliveries.length > 0 && state.deliveryRecords.length === 0) {
        state.deliveryRecords = cDeliveries.map((d: any) => ({
          id: d.deliveryId,
          triggerKind: d.triggerKind,
          title: d.title,
          summary: d.summary,
          targetTier: d.targetTier,
          recipientCount: Number(d.recipientCount) || 0,
          channels: Array.isArray(d.channels) ? d.channels : [],
          eventId: d.eventId,
          analysisId: d.analysisId,
          signalId: d.signalId,
          status: d.status,
          createdByName: d.createdByName,
          createdAt: d.createdAt,
        }));
      }
    } catch {
      // non-fatal if Convex marketIntelligence schema not pushed yet
    }
  }
}

// --- Pure Helpers for Parsing, Classification, Deduplication & Safety ---

export function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

export function stripHtmlToPlainText(raw: string): string {
  return decodeXmlEntities(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isValidExternalHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function canonicalizeUrlForDedupe(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const removeParams = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ocid", "guccounter"];
    for (const p of removeParams) u.searchParams.delete(p);
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function normalizeHeadlineKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+-\s+reuters$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 120);
}

export function classifyNewsCategory(
  defaultCategory: MarketNewsCategory,
  title: string,
  summary: string
): MarketNewsCategory {
  const hay = `${title} ${summary}`.toLowerCase();
  if (/\b(federal reserve|fomc|jerome powell|ecb|christine lagarde|bank of england|boe|boj|central bank|rate hike|rate cut|basis points|monetary policy)\b/.test(hay)) {
    return "Central Banks";
  }
  if (/\b(bitcoin|btc|ethereum|eth|crypto|solana|xrp|stablecoin|binance|coinbase|etf inflow|defi|blockchain)\b/.test(hay)) {
    return "Crypto";
  }
  if (/\b(gold|xau|silver|crude oil|wti|brent|opec|natural gas|copper|commodity|commodities)\b/.test(hay)) {
    return "Commodities";
  }
  if (/\b(eur\/usd|gbp\/usd|usd\/jpy|eurusd|gbpusd|usdjpy|forex|fx|dollar index|dxy|yen|euro|sterling|currency)\b/.test(hay)) {
    return "Forex";
  }
  if (/\b(cpi|inflation|nonfarm|non-farm|payroll|nfp|unemployment|gdp|ppi|retail sales|pmi|treasury yield|recession|tariff)\b/.test(hay)) {
    return "Macro";
  }
  if (/\b(s&p 500|nasdaq|dow jones|nyse|earnings|nvidia|apple|microsoft|tesla|equities|stocks|wall street)\b/.test(hay)) {
    return "Stocks";
  }
  return defaultCategory;
}

export function detectIsBreakingNews(title: string, summary: string, publishedAtIso: string): boolean {
  const ageMs = Date.now() - Date.parse(publishedAtIso);
  if (!Number.isFinite(ageMs) || ageMs > 10 * 3600_000 || ageMs < -3600_000) {
    return false;
  }
  const hay = `${title} ${summary}`.toLowerCase();
  return /\b(breaking|flash|urgent|cpi|core cpi|nonfarm|non-farm|payroll|fomc|rate decision|cuts rates|hikes rates|holds rates|emergency|surprise|inflation surges|inflation cools|fed chair|powell)\b/.test(
    hay
  );
}

function extractXmlTag(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, "i");
    const m = re.exec(block);
    if (m?.[1]) return m[1].trim();
  }
  return "";
}

function extractRssLink(block: string): string {
  const linkTag = extractXmlTag(block, ["link"]);
  if (linkTag && isValidExternalHttpUrl(decodeXmlEntities(linkTag))) {
    return decodeXmlEntities(linkTag).trim();
  }
  const atomLink = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(block);
  if (atomLink?.[1] && isValidExternalHttpUrl(decodeXmlEntities(atomLink[1]))) {
    return decodeXmlEntities(atomLink[1]).trim();
  }
  const guid = extractXmlTag(block, ["guid"]);
  if (guid && isValidExternalHttpUrl(decodeXmlEntities(guid))) {
    return decodeXmlEntities(guid).trim();
  }
  return "";
}

function extractRssImage(block: string): string | undefined {
  const mediaMatch =
    /<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl=["']([^"']+)["'][^>]*>/i.exec(block);
  if (mediaMatch?.[1] && isValidExternalHttpUrl(mediaMatch[1])) {
    return mediaMatch[1];
  }
  const imgMatch = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i.exec(decodeXmlEntities(block));
  if (imgMatch?.[1] && isValidExternalHttpUrl(imgMatch[1])) {
    return imgMatch[1];
  }
  return undefined;
}

export function parseRssOrAtomXml(
  xml: string,
  source: Pick<NewsSourceConfig, "id" | "name" | "category" | "reportingType">
): NewsArticleRecord[] {
  const itemMatches = [
    ...Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)),
    ...Array.from(xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)),
  ];
  const nowIso = new Date().toISOString();
  const parsed: NewsArticleRecord[] = [];

  for (const match of itemMatches.slice(0, 25)) {
    const block = match[1] || "";
    const rawTitle = extractXmlTag(block, ["title"]);
    const title = stripHtmlToPlainText(rawTitle).slice(0, 260);
    const url = extractRssLink(block);
    if (!title || !url || !isValidExternalHttpUrl(url)) continue;

    const rawDesc = extractXmlTag(block, ["description", "summary", "content:encoded", "content"]);
    const summary = stripHtmlToPlainText(rawDesc).slice(0, 420) || `Published by ${source.name}.`;
    const rawAuthor = extractXmlTag(block, ["dc:creator", "author", "name"]);
    const author = stripHtmlToPlainText(rawAuthor).slice(0, 100) || undefined;
    const rawDate = extractXmlTag(block, ["pubDate", "published", "updated", "dc:date"]);
    const parsedMs = rawDate ? Date.parse(decodeXmlEntities(rawDate)) : NaN;
    if (!Number.isFinite(parsedMs)) continue;
    const publishedAt = new Date(parsedMs).toISOString();

    const category = classifyNewsCategory(source.category, title, summary);
    const dedupeKey = `${normalizeHeadlineKey(title)}::${canonicalizeUrlForDedupe(url)}`;
    const articleId = `art_${crypto.createHash("sha256").update(dedupeKey).digest("hex").slice(0, 14)}`;

    parsed.push({
      id: articleId,
      sourceId: source.id,
      sourceName: source.name,
      author,
      title,
      summary,
      url,
      imageUrl: extractRssImage(block),
      category,
      reportingType: source.reportingType,
      isBreaking: detectIsBreakingNews(title, summary, publishedAt),
      publishedAt,
      fetchedAt: nowIso,
      dedupeKey,
    });
  }

  return parsed;
}

export function deduplicateArticles(articles: NewsArticleRecord[]): NewsArticleRecord[] {
  const byUrl = new Map<string, NewsArticleRecord>();
  const byTitle = new Map<string, NewsArticleRecord>();

  const sorted = [...articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  for (const art of sorted) {
    const canonUrl = canonicalizeUrlForDedupe(art.url);
    const titleKey = normalizeHeadlineKey(art.title);
    if (!titleKey || byUrl.has(canonUrl) || byTitle.has(titleKey)) {
      const existing = byUrl.get(canonUrl) || byTitle.get(titleKey);
      if (existing) {
        if (!existing.aiSummary && art.aiSummary) existing.aiSummary = art.aiSummary;
        if (!existing.aiMarketImpact && art.aiMarketImpact) existing.aiMarketImpact = art.aiMarketImpact;
        if (art.isBreaking) existing.isBreaking = true;
      }
      continue;
    }
    byUrl.set(canonUrl, art);
    byTitle.set(titleKey, art);
  }
  return Array.from(byUrl.values()).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export function classifyCalendarEventCategory(title: string): EconomicEventCategory {
  return classifyEconomicEvent(title);
}

export function computeCalendarEventStatus(scheduledAtUtc: string, actualValue?: string): EconomicEventStatus {
  const ms = Date.parse(scheduledAtUtc);
  const now = Date.now();
  if (actualValue && actualValue.trim().length > 0) {
    return Number.isFinite(ms) && now - ms > 24 * 3600_000 ? "historical" : "released";
  }
  if (!Number.isFinite(ms)) return "upcoming";
  const diffMin = (ms - now) / 60_000;
  if (diffMin > 45) return "upcoming";
  if (diffMin >= -90) return "live_window";
  return "historical";
}

function currencyToCountry(currency: string): string {
  switch (currency.toUpperCase()) {
    case "USD":
      return "United States";
    case "EUR":
      return "Eurozone";
    case "GBP":
      return "United Kingdom";
    case "JPY":
      return "Japan";
    case "CHF":
      return "Switzerland";
    case "CAD":
      return "Canada";
    case "AUD":
      return "Australia";
    case "NZD":
      return "New Zealand";
    case "CNY":
      return "China";
    default:
      return currency.toUpperCase();
  }
}

function normalizeImpact(raw: string): EconomicEventImpact {
  const s = raw.trim().toLowerCase();
  if (s === "high") return "High";
  if (s === "medium") return "Medium";
  if (s === "holiday") return "Holiday";
  return "Low";
}

// --- Live Sync Engine (News RSS + Economic Calendar) ---

async function fetchTextWithTimeout(url: string, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS): Promise<string> {
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": "DPXMarketIntelligence/1.0 (+https://dpx-trading-signals.vercel.app)",
      Accept: "application/rss+xml, application/xml, application/json, text/xml, */*",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} ${resp.statusText}`.trim());
  }
  const text = await resp.text();
  if (!text || text.trim().length < 20) {
    throw new Error("Feed returned empty payload");
  }
  return text;
}

export async function syncNewsFeeds(): Promise<{ articlesAdded: number; errors: string[] }> {
  const nowIso = new Date().toISOString();
  const collected: NewsArticleRecord[] = [];
  const errors: string[] = [];
  let anySourceSucceeded = false;

  const tasks = state.sources.map(async (src) => {
    if (!src.enabled) {
      src.status = "disabled";
      src.updatedAt = nowIso;
      syncSourceToConvex(src);
      return;
    }
    src.lastFetchedAt = nowIso;
    try {
      const xml = await fetchTextWithTimeout(src.url);
      const items = parseRssOrAtomXml(xml, src);
      if (items.length === 0) {
        src.status = "unavailable";
        src.lastError = "No parseable RSS/Atom items returned";
        errors.push(`${src.name}: ${src.lastError}`);
      } else {
        anySourceSucceeded = true;
        src.status = "ok";
        src.lastSuccessAt = nowIso;
        src.lastError = undefined;
        src.articleCount = items.length;
        collected.push(...items);
      }
    } catch (err) {
      src.status = "unavailable";
      src.lastError = err instanceof Error ? err.message : String(err);
      errors.push(`${src.name}: ${src.lastError}`);
    }
    src.updatedAt = nowIso;
    syncSourceToConvex(src);
  });

  await Promise.allSettled(tasks);

  const existingIds = new Set(state.articles.map((a) => a.id));
  const merged = deduplicateArticles([...collected, ...state.articles]).slice(0, 260);
  const articlesAdded = merged.filter((a) => !existingIds.has(a.id)).length;
  state.articles = merged;

  for (const art of merged.slice(0, 60)) {
    syncArticleToConvex(art);
  }
  if (anySourceSucceeded) {
    state.lastSuccessfulSyncAt = nowIso;
  }
  saveIntelState();

  return { articlesAdded, errors };
}

export async function syncEconomicCalendar(): Promise<{
  eventsSynced: number;
  newlyReleasedMajorIds: string[];
  error?: string;
}> {
  const nowIso = new Date().toISOString();
  const newlyReleasedMajorIds: string[] = [];

  try {
    const rawJson = await fetchTextWithTimeout(CALENDAR_FEED_URL, 14_000);
    const items = JSON.parse(rawJson) as Array<{
      title?: string;
      country?: string;
      date?: string;
      impact?: string;
      forecast?: string;
      previous?: string;
      actual?: string;
    }>;
    if (!Array.isArray(items)) {
      throw new Error("Calendar feed did not return an array");
    }

    const existingMap = new Map(state.calendarEvents.map((e) => [e.id, e]));
    let synced = 0;

    for (const row of items) {
      const title = String(row.title || "").trim();
      const currency = String(row.country || "").trim().toUpperCase() || "USD";
      const parsedMs = row.date ? Date.parse(String(row.date)) : NaN;
      if (!title || !Number.isFinite(parsedMs)) continue;

      const scheduledAtUtc = new Date(parsedMs).toISOString();
      const idSeed = `${currency}::${title.toLowerCase()}::${scheduledAtUtc.slice(0, 16)}`;
      const eventId = `cal_${crypto.createHash("sha256").update(idSeed).digest("hex").slice(0, 14)}`;

      const prev = existingMap.get(eventId);
      const feedActual = typeof row.actual === "string" && row.actual.trim() ? row.actual.trim() : undefined;
      const feedPrev = typeof row.previous === "string" && row.previous.trim() ? row.previous.trim() : undefined;
      const actualValue = prev?.actualVerified && prev.actualValue ? prev.actualValue : feedActual ?? prev?.actualValue;
      const actualVerified = Boolean((prev?.actualVerified && prev.actualValue) || feedActual);
      const hadActualBefore = Boolean(prev?.actualValue && prev.actualValue.trim());
      const hasActualNow = Boolean(actualValue && actualValue.trim());

      // Detect if the calendar feed revised the previous-period reading
      const revisedPreviousValue =
        prev?.previousValue && feedPrev && prev.previousValue !== feedPrev
          ? feedPrev
          : prev?.revisedPreviousValue;

      const category = classifyCalendarEventCategory(title);
      const impact = normalizeImpact(String(row.impact || "Low"));
      const ev: EconomicCalendarEvent = {
        id: eventId,
        title,
        country: currencyToCountry(currency),
        currency,
        category,
        impact,
        scheduledAtUtc,
        previousValue: prev?.previousValue ?? feedPrev,
        revisedPreviousValue,
        forecastValue:
          typeof row.forecast === "string" && row.forecast.trim()
            ? row.forecast.trim()
            : prev?.forecastValue,
        actualValue,
        actualVerified,
        status: computeCalendarEventStatus(scheduledAtUtc, actualValue),
        sourceName: prev?.actualVerified && prev.sourceName ? prev.sourceName : "ForexFactory Calendar Feed",
        sourceUrl: prev?.sourceUrl,
        aiAnalysisId: prev?.aiAnalysisId,
        lastVerifiedAt: nowIso,
        updatedAt: nowIso,
      };

      existingMap.set(eventId, ev);
      syncCalendarEventToConvex(ev);
      synced += 1;

      if (
        !hadActualBefore &&
        hasActualNow &&
        (impact === "High" || impact === "Medium") &&
        [
          "CPI",
          "Core CPI",
          "NFP",
          "Unemployment",
          "FOMC",
          "Interest Rate",
          "Central Bank",
          "GDP",
          "PPI",
          "PCE",
          "Retail Sales",
          "PMI",
        ].includes(category)
      ) {
        newlyReleasedMajorIds.push(eventId);
      }
    }

    // Recompute statuses for all events
    for (const ev of existingMap.values()) {
      ev.status = computeCalendarEventStatus(ev.scheduledAtUtc, ev.actualValue);
    }

    state.calendarEvents = Array.from(existingMap.values())
      .sort((a, b) => a.scheduledAtUtc.localeCompare(b.scheduledAtUtc))
      .slice(-300);

    state.lastSuccessfulSyncAt = nowIso;
    saveIntelState();
    return { eventsSynced: synced, newlyReleasedMajorIds };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { eventsSynced: 0, newlyReleasedMajorIds: [], error: msg };
  }
}

export async function refreshAllMarketIntelligence(options?: {
  autoAnalyzeMajorReleases?: boolean;
}): Promise<{
  articlesAdded: number;
  eventsSynced: number;
  errors: string[];
  autoAnalyzedIds: string[];
}> {
  if (syncInFlight) {
    const res = await syncInFlight;
    return { ...res, autoAnalyzedIds: [] };
  }

  let resolveLock!: (v: { articlesAdded: number; eventsSynced: number; errors: string[] }) => void;
  syncInFlight = new Promise((r) => {
    resolveLock = r;
  });

  try {
    const [newsRes, calRes] = await Promise.all([syncNewsFeeds(), syncEconomicCalendar()]);
    const errors = [...newsRes.errors];
    if (calRes.error) errors.push(`Economic Calendar: ${calRes.error}`);

    const autoAnalyzedIds: string[] = [];
    if (options?.autoAnalyzeMajorReleases && calRes.newlyReleasedMajorIds.length > 0) {
      for (const evId of calRes.newlyReleasedMajorIds.slice(0, 2)) {
        const ev = state.calendarEvents.find((e) => e.id === evId);
        if (!ev) continue;
        const releaseKey = `${ev.id}:${ev.actualValue || ""}`;
        if (state.autoAnalyzedReleaseKeys.includes(releaseKey)) continue;
        state.autoAnalyzedReleaseKeys.push(releaseKey);
        try {
          const { analysis } = await runEconomicEventAiAnalysis({
            eventId: ev.id,
            triggerType: "actual_release",
            actingUser: { id: "system_monitor", displayName: "DPX Macro Monitor", role: "super_admin" },
          });
          autoAnalyzedIds.push(analysis.id);
          notifyAdminsOfStagedEconomicAnalysis(analysis);
        } catch {
          // non-fatal if AI quota exhausted during background monitor
        }
      }
      saveIntelState();
    }

    const result = {
      articlesAdded: newsRes.articlesAdded,
      eventsSynced: calRes.eventsSynced,
      errors,
    };
    resolveLock(result);
    return { ...result, autoAnalyzedIds };
  } finally {
    syncInFlight = null;
  }
}

function notifyAdminsOfStagedEconomicAnalysis(analysis: AiEconomicAnalysis): void {
  const admins = listAllUsersSanitized().filter((u) => isExecutiveAdminRole(u.role) && !u.isBanned);
  for (const admin of admins) {
    addNotificationForTarget(admin.id, {
      kind: "economic_alert",
      bias:
        analysis.bullishInstruments.length > analysis.bearishInstruments.length
          ? "Bullish"
          : analysis.bearishInstruments.length > analysis.bullishInstruments.length
            ? "Bearish"
            : "Neutral",
      action: "WAIT",
      symbol: analysis.currency,
      timeframe: "EVENT",
      title: `AI Draft Ready: ${analysis.eventTitle}`,
      message: `${analysis.overallInterpretation.slice(0, 140)} Review & approve in Admin Console before publishing to Premium members.`,
      confidenceScore: 85,
      source: "DPX Economic Monitor",
      targetTab: "admin",
      sourceRefId: analysis.id,
      dedupeMinutes: 15,
    });
  }
}

function addNotificationForTarget(
  targetUserId: string,
  payload: Parameters<typeof addNotification>[0]
): boolean {
  const settingKey = payload.kind === "breaking_news" ? "breakingNews" : "economicAlerts";
  const created = pushUserNotification(targetUserId, settingKey, payload);
  return Boolean(created);
}

// --- AI News Impact Summary (Strictly grounded in real article headline & summary) ---

const ARTICLE_IMPACT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    affectedAssets: { type: Type.ARRAY, items: { type: Type.STRING } },
    biasNote: { type: Type.STRING },
  },
  required: ["summary", "affectedAssets", "biasNote"],
};

export async function generateArticleAiImpact(articleId: string): Promise<NewsArticleRecord> {
  const article = state.articles.find((a) => a.id === articleId);
  if (!article) throw new Error("News article not found.");
  if (article.aiSummary && article.aiMarketImpact) {
    return article;
  }

  const prompt = `Analyze ONLY the real financial news item provided below. Do NOT invent unstated facts, quotes, or figures.
Source: ${article.sourceName} (${article.reportingType})
Category: ${article.category}
Published (UTC): ${article.publishedAt}
Headline: ${article.title}
Summary: ${article.summary}

Return a concise AI-Generated impact note:
1. summary: 2-sentence plain-English institutional takeaway summarizing why traders watch this development.
2. affectedAssets: 2 to 5 relevant tickers/assets (e.g. DXY, EURUSD, XAUUSD, BTCUSDT, SPY, US10Y).
3. biasNote: Balanced directional implication note mentioning both potential bullish and bearish reaction paths without promising outcomes.`;

  const { data } = await runProviderStructuredJson<{
    summary: string;
    affectedAssets: string[];
    biasNote: string;
  }>({
    label: "market-news-impact",
    systemInstruction:
      "You are DPX Institutional Macro Analyst. Summarize verified news headlines accurately without fabricating numbers or sources.",
    userPrompt: prompt,
    geminiSchema: ARTICLE_IMPACT_SCHEMA,
    thinkingLevel: ThinkingLevel.LOW,
  });

  article.aiSummary = data.summary.trim();
  article.aiMarketImpact = {
    summary: data.summary.trim(),
    affectedAssets: Array.isArray(data.affectedAssets) ? data.affectedAssets.slice(0, 5) : [],
    biasNote: data.biasNote.trim(),
    generatedAt: new Date().toISOString(),
  };

  syncArticleToConvex(article);
  saveIntelState();
  return article;
}

// --- CPI & NFP AI Market Intelligence & Bullish/Bearish Scenario Engine ---

const ECONOMIC_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    overallInterpretation: { type: Type.STRING },
    bullishInstruments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          symbol: { type: Type.STRING },
          assetClass: { type: Type.STRING },
          bias: { type: Type.STRING, enum: ["Bullish"] },
          rationale: { type: Type.STRING },
        },
        required: ["symbol", "assetClass", "bias", "rationale"],
      },
    },
    bearishInstruments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          symbol: { type: Type.STRING },
          assetClass: { type: Type.STRING },
          bias: { type: Type.STRING, enum: ["Bearish"] },
          rationale: { type: Type.STRING },
        },
        required: ["symbol", "assetClass", "bias", "rationale"],
      },
    },
    bullishScenario: { type: Type.STRING },
    bearishScenario: { type: Type.STRING },
    marketReasoning: { type: Type.STRING },
    technicalConfirmation: { type: Type.STRING },
    supportResistance: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          symbol: { type: Type.STRING },
          support: { type: Type.STRING },
          resistance: { type: Type.STRING },
        },
        required: ["symbol", "support", "resistance"],
      },
    },
    invalidationConditions: { type: Type.STRING },
    proposedSignal: {
      type: Type.OBJECT,
      properties: {
        symbol: { type: Type.STRING },
        category: { type: Type.STRING, enum: ["Crypto", "Forex", "Gold", "Indices", "Stocks"] },
        direction: { type: Type.STRING, enum: ["BUY", "SELL", "NO TRADE"] },
        timeframe: { type: Type.STRING, enum: ["15m", "30m", "1h", "4h", "1d"] },
        entryZone: { type: Type.STRING },
        stopLoss: { type: Type.STRING },
        takeProfit1: { type: Type.STRING },
        takeProfit2: { type: Type.STRING },
        takeProfit3: { type: Type.STRING },
        riskRewardRatio: { type: Type.STRING },
        estimatedDuration: { type: Type.STRING },
        isLongTermSetup: { type: Type.BOOLEAN },
        longTermExplanation: { type: Type.STRING },
        invalidationConditions: { type: Type.STRING },
        economicRationale: { type: Type.STRING },
        technicalEvidence: { type: Type.STRING },
        confidenceScore: { type: Type.NUMBER },
        confidenceMeaning: { type: Type.STRING },
      },
      required: [
        "symbol",
        "category",
        "direction",
        "timeframe",
        "entryZone",
        "stopLoss",
        "takeProfit1",
        "takeProfit2",
        "takeProfit3",
        "riskRewardRatio",
        "estimatedDuration",
        "isLongTermSetup",
        "invalidationConditions",
        "economicRationale",
        "technicalEvidence",
        "confidenceScore",
        "confidenceMeaning",
      ],
    },
  },
  required: [
    "overallInterpretation",
    "bullishInstruments",
    "bearishInstruments",
    "bullishScenario",
    "bearishScenario",
    "marketReasoning",
    "technicalConfirmation",
    "supportResistance",
    "invalidationConditions",
    "proposedSignal",
  ],
};

function selectBenchmarkSymbolsForCurrency(currency: string): string[] {
  const c = currency.toUpperCase();
  if (c === "EUR") return ["EURUSD", "XAUUSD", "BTCUSDT", "SPY"];
  if (c === "GBP") return ["GBPUSD", "EURUSD", "XAUUSD", "BTCUSDT"];
  if (c === "JPY") return ["USDJPY", "XAUUSD", "BTCUSDT", "SPY"];
  return ["EURUSD", "USDJPY", "XAUUSD", "BTCUSDT", "SPY"];
}

export async function runEconomicEventAiAnalysis(params: {
  eventId: string;
  verifiedActual?: string;
  revisedPrevious?: string;
  sourceUrl?: string;
  triggerType?: "actual_release" | "manual_trigger" | "pre_release_brief";
  actingUser: Pick<UserProfile, "id" | "displayName" | "role">;
}): Promise<{ analysis: AiEconomicAnalysis; proposedSignal: ProposedEconomicSignal }> {
  const ev = state.calendarEvents.find((e) => e.id === params.eventId);
  if (!ev) {
    throw new Error("Economic calendar event not found.");
  }

  const nowIso = new Date().toISOString();
  if (typeof params.verifiedActual === "string" && params.verifiedActual.trim()) {
    ev.actualValue = params.verifiedActual.trim();
    ev.actualVerified = true;
    ev.status = computeCalendarEventStatus(ev.scheduledAtUtc, ev.actualValue);
    ev.sourceName = "Admin-Verified Official Release";
    ev.lastVerifiedAt = nowIso;
    if (params.sourceUrl && isValidExternalHttpUrl(params.sourceUrl)) {
      ev.sourceUrl = params.sourceUrl.trim();
    }
    ev.updatedAt = nowIso;
    syncCalendarEventToConvex(ev);
  }
  if (typeof params.revisedPrevious === "string" && params.revisedPrevious.trim()) {
    ev.revisedPreviousValue = params.revisedPrevious.trim();
    ev.updatedAt = nowIso;
  }

  const hasConfirmedActual = Boolean(ev.actualValue && ev.actualValue.trim().length > 0);
  const triggerType =
    params.triggerType || (hasConfirmedActual ? "actual_release" : "pre_release_brief");

  // 1) Pure deterministic macro surprise + policy implication + affected instruments
  const surpriseAssessment = analyzeMacroReleaseSurprise({
    title: ev.title,
    currency: ev.currency,
    category: ev.category,
    actualValue: ev.actualValue,
    forecastValue: ev.forecastValue,
    previousValue: ev.previousValue,
    revisedPreviousValue: ev.revisedPreviousValue,
  });
  const affectedInstruments = mapEventToAffectedInstruments(surpriseAssessment);

  // 2) Gather live price + short-term 15m/1h ICT/SMC technical context in parallel
  const symbols = selectBenchmarkSymbolsForCurrency(ev.currency);
  const techSnapshots = await Promise.all(
    symbols.map(async (sym) => {
      try {
        const tf = sym === "SPY" ? "1h" : "15m";
        const report = await runLiveIctAnalysis({
          symbol: sym,
          timeframe: tf,
          accountBalance: 10_000,
          riskPct: 1.0,
        });
        const swept = report.drawings.some((d) => /sweep|bsl|ssl/i.test(d.label || ""));
        return {
          symbol: report.symbol,
          timeframe: tf,
          currentPrice: report.lastPrice,
          atr14: report.atr14,
          bias: report.setup.marketDirection,
          htfBias: report.htfBias,
          action: report.setup.action,
          entry: report.setup.entryZone,
          sl: report.setup.stopLoss,
          tp1: report.setup.takeProfit1,
          tp2: report.setup.takeProfit2,
          tp3: report.setup.takeProfit3,
          rr: report.setup.riskRewardRatio,
          confidence: report.setup.confidenceScore,
          keyLevels: report.drawings.slice(0, 6).map((d) => `${d.label}: ${d.price ?? d.priceLow ?? ""}`),
          liquiditySwept: swept,
          dataAvailable: true,
        };
      } catch {
        return { symbol: sym, status: "live_price_unavailable", dataAvailable: false as const };
      }
    })
  );

  const primarySym =
    affectedInstruments[0]?.symbol || symbols[0] || "EURUSD";
  const matchedTech =
    techSnapshots.find((t) => t.symbol.toUpperCase() === primarySym.toUpperCase() && t.dataAvailable) ||
    techSnapshots.find((t) => t.dataAvailable) ||
    null;

  const normalizeTechDir = (raw?: string): "BUY" | "SELL" | "WAIT" | "NO TRADE" => {
    const u = String(raw || "").toUpperCase();
    if (u === "BUY") return "BUY";
    if (u === "SELL") return "SELL";
    if (u === "WAIT") return "WAIT";
    return "NO TRADE";
  };

  const formatEntryZoneStr = (
    ez?: { low: number; high: number; triggerPrice: number | null } | string | null
  ): string => {
    if (!ez) return "";
    if (typeof ez === "string") return ez;
    if (Number.isFinite(ez.low) && Number.isFinite(ez.high)) {
      return ez.low === ez.high ? `${ez.low}` : `${ez.low} - ${ez.high}`;
    }
    return ez.triggerPrice !== null && Number.isFinite(ez.triggerPrice) ? `${ez.triggerPrice}` : "";
  };
  const formatLevelStr = (v?: number | string | null): string => {
    if (v === null || v === undefined) return "";
    return typeof v === "number" ? (Number.isFinite(v) ? `${v}` : "") : v;
  };

  const timingDecision = decideNewsExecutionTiming({
    assessment: surpriseAssessment,
    affected: affectedInstruments,
    technical: matchedTech && matchedTech.dataAvailable
      ? {
          symbol: matchedTech.symbol,
          timeframe: matchedTech.timeframe,
          currentPrice: matchedTech.currentPrice ?? null,
          direction: normalizeTechDir(matchedTech.action),
          htfBias: matchedTech.htfBias,
          entryZone: formatEntryZoneStr(matchedTech.entry),
          stopLoss: formatLevelStr(matchedTech.sl),
          takeProfit1: formatLevelStr(matchedTech.tp1),
          takeProfit2: formatLevelStr(matchedTech.tp2),
          takeProfit3: formatLevelStr(matchedTech.tp3),
          riskRewardRatio: matchedTech.rr ?? undefined,
          confidenceScore: matchedTech.confidence,
          structureNote: matchedTech.bias ? `Market direction: ${matchedTech.bias}` : undefined,
          liquiditySwept: Boolean(matchedTech.liquiditySwept),
          dataAvailable: true,
        }
      : {
          symbol: primarySym,
          timeframe: "15m",
          currentPrice: null,
          direction: "NO TRADE",
          dataAvailable: false,
        },
    scheduledAtUtc: ev.scheduledAtUtc,
  });

  // Pull up to 6 recent real news headlines for macro backdrop
  const recentHeadlines = state.articles
    .filter((a) => a.category === "Central Banks" || a.category === "Macro" || a.isBreaking)
    .slice(0, 6)
    .map((a) => `[${a.sourceName} | ${a.publishedAt}] ${a.title}`);

  const userPrompt = `Analyze this real economic calendar event for DPX Trading Signals:

EVENT DATA (Do NOT invent missing figures):
- Event: ${ev.title}
- Country / Currency: ${ev.country} (${ev.currency})
- Category: ${ev.category}
- Impact: ${ev.impact}
- Scheduled UTC: ${ev.scheduledAtUtc}
- Previous: ${ev.previousValue || "Not reported"}${ev.revisedPreviousValue ? ` (Revised: ${ev.revisedPreviousValue})` : ""}
- Forecast / Consensus: ${ev.forecastValue || "Not reported"}
- Actual: ${hasConfirmedActual ? ev.actualValue : "PENDING RELEASE (Not yet published — do NOT invent an actual value!)"}
- Source: ${ev.sourceName}

PRE-COMPUTED QUANTITATIVE SURPRISE & EXECUTION TIMING:
- Surprise: ${surpriseAssessment.surprise} (${surpriseAssessment.surpriseStrength}) | Policy Implication: ${surpriseAssessment.policyImplication} | Currency Bias: ${surpriseAssessment.currencyBias}
- Revision Conflict: ${surpriseAssessment.revisionConflict ? "YES" : "NO"}
- Summary: ${surpriseAssessment.summary}
- Execution Timing Gate: ${timingDecision.verdict} — ${timingDecision.timingReason}

RECENT VERIFIED HEADLINES IN DPX FEED:
${recentHeadlines.length > 0 ? recentHeadlines.map((h) => `- ${h}`).join("\n") : "- None cached yet"}

LIVE MARKET PRICE & SHORT-TERM (15m / 1h) TECHNICAL SNAPSHOTS:
${JSON.stringify(techSnapshots, null, 2)}

CRITICAL INSTRUCTIONS:
1. Label your reasoning clearly as macro + technical interpretation. NEVER assume "higher number = bullish" naively (especially for Unemployment Claims/Rate or when prior figures are revised).
2. Output explicit Bullish Scenario and Bearish Scenario explaining what instruments benefit vs suffer under each path.
3. Prioritize SHORT-TERM trade horizons (10–30 minutes on 15m, or 1–4 hours on 1h; 4h is the upper limit for normal setups).
4. TRADE GATE RULE: Respect the execution timing gate (${timingDecision.verdict}). ${timingDecision.actionDirection === "NO TRADE" ? "Return direction = 'NO TRADE' — do NOT force a trade." : `Only return ${timingDecision.actionDirection} if levels yield >= 1:1.8 R:R.`}`;

  let data: {
    overallInterpretation: string;
    bullishInstruments: InstrumentDirectionalBrief[];
    bearishInstruments: InstrumentDirectionalBrief[];
    bullishScenario: string;
    bearishScenario: string;
    marketReasoning: string;
    technicalConfirmation: string;
    supportResistance: SupportResistanceItem[];
    invalidationConditions: string;
    proposedSignal: {
      symbol: string;
      category: "Crypto" | "Forex" | "Gold" | "Indices" | "Stocks";
      direction: "BUY" | "SELL" | "NO TRADE";
      timeframe: string;
      entryZone: string;
      stopLoss: string;
      takeProfit1: string;
      takeProfit2: string;
      takeProfit3: string;
      riskRewardRatio: string;
      estimatedDuration: string;
      isLongTermSetup: boolean;
      longTermExplanation?: string;
      invalidationConditions: string;
      economicRationale: string;
      technicalEvidence: string;
      confidenceScore: number;
      confidenceMeaning: string;
    };
  };

  try {
    const aiRes = await runProviderStructuredJson<typeof data>({
      label: "economic-event-intelligence",
      systemInstruction:
        "You are DPX Chief Macro & ICT Strategist. Produce institutional AI-Generated Economic Event Intelligence comparing Actual vs Forecast vs Previous with cross-asset technical confirmation. Never fabricate figures.",
      userPrompt,
      geminiSchema: ECONOMIC_ANALYSIS_SCHEMA,
      thinkingLevel: ThinkingLevel.LOW,
    });
    data = aiRes.data;
  } catch {
    // Deterministic live-data + ICT/SMC fallback (zero fabricated numbers!)
    const bullishList: InstrumentDirectionalBrief[] = affectedInstruments
      .filter((a) => a.expectedDirection === "Bullish")
      .map((a) => ({ symbol: a.symbol, assetClass: a.assetClass, bias: "Bullish", rationale: a.rationale }));
    const bearishList: InstrumentDirectionalBrief[] = affectedInstruments
      .filter((a) => a.expectedDirection === "Bearish")
      .map((a) => ({ symbol: a.symbol, assetClass: a.assetClass, bias: "Bearish", rationale: a.rationale }));
    const categoryGuess: "Crypto" | "Forex" | "Gold" | "Indices" | "Stocks" =
      /BTC|ETH|SOL/i.test(primarySym)
        ? "Crypto"
        : /XAU|XAG|GOLD/i.test(primarySym)
          ? "Gold"
          : /NAS|SPX|SPY|US30|GER|UK100|JP225/i.test(primarySym)
            ? "Indices"
            : "Forex";

    data = {
      overallInterpretation: `${surpriseAssessment.summary} Execution Verdict: ${timingDecision.verdict}. ${timingDecision.timingReason}`,
      bullishInstruments: bullishList,
      bearishInstruments: bearishList,
      bullishScenario: `If ${ev.currency} prints/holds stronger-than-expected follow-through, yields firm and ${bullishList.map((i) => i.symbol).join(", ") || ev.currency} tend to outperform.`,
      bearishScenario: `If ${ev.currency} momentum fades or prints dovish/revised lower, ${bearishList.map((i) => i.symbol).join(", ") || "risk assets"} face repricing pressure.`,
      marketReasoning: timingDecision.fundamentalReasoning,
      technicalConfirmation: timingDecision.technicalReasoning,
      supportResistance: [],
      invalidationConditions:
        "Invalidate if 15m/1h market structure breaks opposite the fundamental bias or spread spikes exceed safe risk thresholds.",
      proposedSignal: {
        symbol: matchedTech && matchedTech.dataAvailable ? matchedTech.symbol : primarySym,
        category: categoryGuess,
        direction: timingDecision.actionDirection,
        timeframe: matchedTech && matchedTech.dataAvailable ? matchedTech.timeframe : "15m",
        entryZone: matchedTech && matchedTech.dataAvailable ? formatEntryZoneStr(matchedTech.entry) : "",
        stopLoss: matchedTech && matchedTech.dataAvailable ? formatLevelStr(matchedTech.sl) : "",
        takeProfit1: matchedTech && matchedTech.dataAvailable ? formatLevelStr(matchedTech.tp1) : "",
        takeProfit2: matchedTech && matchedTech.dataAvailable ? formatLevelStr(matchedTech.tp2) : "",
        takeProfit3: matchedTech && matchedTech.dataAvailable ? formatLevelStr(matchedTech.tp3) : "",
        riskRewardRatio: matchedTech && matchedTech.dataAvailable ? String(matchedTech.rr || "—") : "—",
        estimatedDuration: `${Math.round(timingDecision.validityMinutes / 60)}h validity`,
        isLongTermSetup: false,
        invalidationConditions:
          "Invalidate on opposing ICT/SMC market structure shift or news revision reversal.",
        economicRationale: timingDecision.fundamentalReasoning,
        technicalEvidence: timingDecision.technicalReasoning,
        confidenceScore: timingDecision.confidenceScore,
        confidenceMeaning: timingDecision.timingReason,
      },
    };
  }

  const analysisId = `eco_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const proposalId = `prop_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

  // Hard server-side safety gates: combine engine verdict + confirmed print + complete levels
  let dir = data.proposedSignal.direction;
  if (!hasConfirmedActual || timingDecision.actionDirection === "NO TRADE") {
    dir = "NO TRADE";
  }
  const hasLevels =
    Boolean(data.proposedSignal.entryZone?.trim()) &&
    Boolean(data.proposedSignal.stopLoss?.trim()) &&
    Boolean(data.proposedSignal.takeProfit1?.trim());

  if (dir !== "NO TRADE" && !hasLevels) {
    dir = "NO TRADE";
  }

  // Anchor the proposed levels to live spot. An AI-authored zone that sits far
  // from the traded price can never fill, so it is replaced by the engine's own
  // live-derived levels (or dropped) instead of being published as actionable.
  let geometryNote = "";
  if (dir !== "NO TRADE") {
    const livePrice = matchedTech && matchedTech.dataAvailable ? matchedTech.currentPrice ?? null : null;
    const geometry = validateSignalGeometry({
      direction: dir,
      entryZone: data.proposedSignal.entryZone,
      stopLoss: data.proposedSignal.stopLoss,
      takeProfit1: data.proposedSignal.takeProfit1,
      livePrice,
      timeframe: data.proposedSignal.timeframe,
    });

    if (geometry.status === "invalid") {
      const engineLevelsAvailable =
        Boolean(matchedTech && matchedTech.dataAvailable) &&
        Boolean(formatEntryZoneStr(matchedTech?.entry).trim()) &&
        Boolean(formatLevelStr(matchedTech?.sl).trim()) &&
        Boolean(formatLevelStr(matchedTech?.tp1).trim());

      if (engineLevelsAvailable) {
        data.proposedSignal.entryZone = formatEntryZoneStr(matchedTech?.entry);
        data.proposedSignal.stopLoss = formatLevelStr(matchedTech?.sl);
        data.proposedSignal.takeProfit1 = formatLevelStr(matchedTech?.tp1);
        data.proposedSignal.takeProfit2 = formatLevelStr(matchedTech?.tp2) || data.proposedSignal.takeProfit1;
        data.proposedSignal.takeProfit3 = formatLevelStr(matchedTech?.tp3) || data.proposedSignal.takeProfit2;
        data.proposedSignal.riskRewardRatio = String(matchedTech?.rr || data.proposedSignal.riskRewardRatio || "—");
        geometryNote = `AI levels rejected (${geometry.errors[0]}) — replaced with live-derived ICT levels at ${matchedTech?.currentPrice}.`;
      } else {
        dir = "NO TRADE";
        geometryNote = `AI levels rejected (${geometry.errors[0]}) and no live-derived levels available — setup dropped.`;
      }
    } else if (geometry.warnings.length > 0) {
      geometryNote = geometry.warnings[0];
    }
  }

  // Scalp viability: session liquidity, spread cost, ATR-relative target size
  // and how far price already ran from the entry. A geometrically valid zone is
  // still a losing trade if the target is thinner than the cost of trading it.
  let scalpNote = "";
  let scalpMultiplier = 1;
  if (dir !== "NO TRADE") {
    const symbolForGate = (data.proposedSignal.symbol || primarySym).toUpperCase();
    const scalp = assessScalpQuality({
      symbol: symbolForGate,
      assetClass: normalizeSymbol(symbolForGate).assetClass,
      timeframe: data.proposedSignal.timeframe || "15m",
      direction: dir,
      entryZone: data.proposedSignal.entryZone,
      stopLoss: data.proposedSignal.stopLoss,
      takeProfit1: data.proposedSignal.takeProfit1,
      livePrice: matchedTech && matchedTech.dataAvailable ? matchedTech.currentPrice ?? null : null,
      atr: matchedTech && matchedTech.dataAvailable ? matchedTech.atr14 ?? null : null,
      now: new Date(nowIso),
      activeDirections: listActiveSignalDirections(symbolForGate),
    });
    if (!scalp.allowed) {
      dir = "NO TRADE";
      scalpNote = `Scalp gate rejected the setup: ${scalp.reasons.join(" ")}`;
    } else {
      scalpMultiplier = scalp.scoreMultiplier;
      scalpNote = describeScalpQuality(scalp);
    }
  }

  const tfLower = (data.proposedSignal.timeframe || "1h").toLowerCase();
  const isLongTerm =
    Boolean(data.proposedSignal.isLongTermSetup) ||
    tfLower === "1d" ||
    tfLower === "1w" ||
    /> ?4\s*h|day|swing|week/i.test(data.proposedSignal.estimatedDuration || "");

  const approvalStatus: ProposedEconomicSignal["approvalStatus"] =
    dir === "NO TRADE" ? "no_trade" : "pending_review";

  const liveReaction: LivePriceReaction = {
    symbol: matchedTech && matchedTech.dataAvailable ? matchedTech.symbol : primarySym,
    initialPrice: matchedTech && matchedTech.dataAvailable ? matchedTech.currentPrice ?? null : null,
    latestPrice: matchedTech && matchedTech.dataAvailable ? matchedTech.currentPrice ?? null : null,
    priceChangePct: 0,
    checkedAtUtc: nowIso,
    note:
      matchedTech && matchedTech.dataAvailable
        ? `Baseline live price captured at ${matchedTech.currentPrice} (${matchedTech.timeframe}).`
        : "Live price unavailable at analysis time.",
  };

  const proposedSignal: ProposedEconomicSignal = {
    id: proposalId,
    analysisId,
    eventId: ev.id,
    symbol: (data.proposedSignal.symbol || primarySym).toUpperCase(),
    category: data.proposedSignal.category || "Forex",
    direction: dir,
    timeframe: data.proposedSignal.timeframe || "15m",
    entryZone: dir === "NO TRADE" ? "NO TRADE — INSUFFICIENT CONFIRMATION" : data.proposedSignal.entryZone,
    stopLoss: dir === "NO TRADE" ? "—" : data.proposedSignal.stopLoss,
    takeProfit1: dir === "NO TRADE" ? "—" : data.proposedSignal.takeProfit1,
    takeProfit2: dir === "NO TRADE" ? "—" : data.proposedSignal.takeProfit2 || data.proposedSignal.takeProfit1,
    takeProfit3: dir === "NO TRADE" ? "—" : data.proposedSignal.takeProfit3 || data.proposedSignal.takeProfit2 || data.proposedSignal.takeProfit1,
    riskRewardRatio: dir === "NO TRADE" ? "—" : data.proposedSignal.riskRewardRatio,
    estimatedDuration: data.proposedSignal.estimatedDuration || (isLongTerm ? "1–2 days" : "1–4 hours"),
    isLongTermSetup: isLongTerm,
    longTermExplanation: isLongTerm
      ? data.proposedSignal.longTermExplanation || "Long-Term Setup: Expected holding period exceeds 4 hours due to macro repricing."
      : undefined,
    invalidationConditions: data.proposedSignal.invalidationConditions || data.invalidationConditions,
    economicRationale: data.proposedSignal.economicRationale || timingDecision.fundamentalReasoning,
    technicalEvidence: [
      data.proposedSignal.technicalEvidence || timingDecision.technicalReasoning,
      geometryNote,
      scalpNote,
    ]
      .filter(Boolean)
      .join(" "),
    confidenceScore: Math.max(
      0,
      Math.min(
        100,
        Math.round(
          (Number(data.proposedSignal.confidenceScore) || timingDecision.confidenceScore) * scalpMultiplier
        )
      )
    ),
    confidenceMeaning: data.proposedSignal.confidenceMeaning || timingDecision.timingReason,
    executionTiming: timingDecision.verdict,
    timingReason: timingDecision.timingReason,
    expectedMarketReaction: timingDecision.expectedMarketReaction,
    validityMinutes: timingDecision.validityMinutes,
    expiresAtUtc: timingDecision.expiresAtUtc,
    spreadVolatilityNote: timingDecision.spreadVolatilityNote,
    signalLifecycleStatus: timingDecision.lifecycleStatus,
    insufficientDataReason: timingDecision.insufficientDataReason,
    livePriceReaction: liveReaction,
    approvalStatus,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const analysis: AiEconomicAnalysis = {
    id: analysisId,
    eventId: ev.id,
    eventTitle: ev.title,
    currency: ev.currency,
    category: ev.category,
    triggerType,
    status: "draft_pending_review",
    isAiGenerated: true,
    actualValue: ev.actualValue,
    forecastValue: ev.forecastValue,
    previousValue: ev.previousValue,
    revisedPreviousValue: ev.revisedPreviousValue,
    sourceName: ev.sourceName,
    sourceUrl: ev.sourceUrl,
    announcementTimestampUtc: ev.scheduledAtUtc,
    executionTiming: timingDecision.verdict,
    timingReason: timingDecision.timingReason,
    expectedMarketReaction: timingDecision.expectedMarketReaction,
    surpriseAssessment,
    affectedInstruments,
    validityMinutes: timingDecision.validityMinutes,
    expiresAtUtc: timingDecision.expiresAtUtc,
    spreadVolatilityNote: timingDecision.spreadVolatilityNote,
    livePriceReaction: liveReaction,
    signalLifecycleStatus: timingDecision.lifecycleStatus,
    insufficientDataReason: timingDecision.insufficientDataReason,
    overallInterpretation: data.overallInterpretation,
    bullishInstruments: Array.isArray(data.bullishInstruments) ? data.bullishInstruments : [],
    bearishInstruments: Array.isArray(data.bearishInstruments) ? data.bearishInstruments : [],
    bullishScenario: data.bullishScenario,
    bearishScenario: data.bearishScenario,
    marketReasoning: data.marketReasoning,
    technicalConfirmation: data.technicalConfirmation,
    supportResistance: Array.isArray(data.supportResistance) ? data.supportResistance : [],
    invalidationConditions: data.invalidationConditions,
    proposedSignalId: proposalId,
    createdById: params.actingUser.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  ev.aiAnalysisId = analysis.id;
  ev.surpriseAssessment = surpriseAssessment;
  ev.updatedAt = nowIso;

  state.analyses.unshift(analysis);
  state.proposedSignals.unshift(proposedSignal);
  if (state.analyses.length > 150) state.analyses.splice(150);
  if (state.proposedSignals.length > 150) state.proposedSignals.splice(150);

  syncCalendarEventToConvex(ev);
  syncAnalysisToConvex(analysis);
  syncProposedSignalToConvex(proposedSignal);
  saveIntelState();

  return { analysis, proposedSignal };
}

// --- Admin Approval, Publishing & Alert Delivery ---

function defaultMarketAlertPreferences(userId: string): MarketAlertPreferences {
  return {
    userId,
    cpiAlerts: true,
    nfpAlerts: true,
    fomcAlerts: true,
    rateDecisionAlerts: true,
    breakingNewsAlerts: true,
    aiAnalysisPublishedAlerts: true,
    approvedSignalAlerts: true,
    inAppEnabled: true,
    browserPushEnabled: true,
    emailEnabled: true,
    updatedAt: new Date().toISOString(),
  };
}

export function getUserMarketAlertPreferences(userId: string): MarketAlertPreferences {
  const existing = state.alertPreferencesByUser[userId];
  return existing ? { ...existing } : defaultMarketAlertPreferences(userId);
}

export function updateUserMarketAlertPreferences(
  userId: string,
  patch: Partial<Omit<MarketAlertPreferences, "userId" | "updatedAt">>
): MarketAlertPreferences {
  const current = getUserMarketAlertPreferences(userId);
  const next: MarketAlertPreferences = {
    ...current,
    ...(typeof patch.cpiAlerts === "boolean" ? { cpiAlerts: patch.cpiAlerts } : {}),
    ...(typeof patch.nfpAlerts === "boolean" ? { nfpAlerts: patch.nfpAlerts } : {}),
    ...(typeof patch.fomcAlerts === "boolean" ? { fomcAlerts: patch.fomcAlerts } : {}),
    ...(typeof patch.rateDecisionAlerts === "boolean"
      ? { rateDecisionAlerts: patch.rateDecisionAlerts }
      : {}),
    ...(typeof patch.breakingNewsAlerts === "boolean"
      ? { breakingNewsAlerts: patch.breakingNewsAlerts }
      : {}),
    ...(typeof patch.aiAnalysisPublishedAlerts === "boolean"
      ? { aiAnalysisPublishedAlerts: patch.aiAnalysisPublishedAlerts }
      : {}),
    ...(typeof patch.approvedSignalAlerts === "boolean"
      ? { approvedSignalAlerts: patch.approvedSignalAlerts }
      : {}),
    ...(typeof patch.inAppEnabled === "boolean" ? { inAppEnabled: patch.inAppEnabled } : {}),
    ...(typeof patch.browserPushEnabled === "boolean"
      ? { browserPushEnabled: patch.browserPushEnabled }
      : {}),
    ...(typeof patch.emailEnabled === "boolean" ? { emailEnabled: patch.emailEnabled } : {}),
    userId,
    updatedAt: new Date().toISOString(),
  };

  state.alertPreferencesByUser[userId] = next;
  syncAlertPrefToConvex(next);
  saveIntelState();
  return { ...next };
}

function userMatchesTriggerPreference(
  pref: MarketAlertPreferences,
  triggerKind: string
): boolean {
  if (!pref.inAppEnabled && !pref.emailEnabled && !pref.browserPushEnabled) return false;
  switch (triggerKind) {
    case "CPI":
    case "Core CPI":
      return pref.cpiAlerts;
    case "NFP":
    case "Unemployment":
      return pref.nfpAlerts;
    case "FOMC":
      return pref.fomcAlerts;
    case "Interest Rate":
    case "Central Bank":
      return pref.rateDecisionAlerts;
    case "breaking_news":
      return pref.breakingNewsAlerts;
    case "ai_analysis_published":
      return pref.aiAnalysisPublishedAlerts;
    case "approved_signal":
      return pref.approvedSignalAlerts;
    default:
      return true;
  }
}

export function dispatchMarketIntelligenceAlert(params: {
  actingUserName: string;
  triggerKind: string;
  kind: "economic_alert" | "breaking_news";
  title: string;
  message: string;
  symbol: string;
  timeframe?: string;
  bias?: "Bullish" | "Bearish" | "Neutral";
  action?: "BUY" | "SELL" | "WAIT";
  confidenceScore?: number;
  entryZone?: string;
  stopLoss?: string;
  takeProfit?: string;
  targetTier?: "premium" | "all";
  eventId?: string;
  analysisId?: string;
  signalId?: string;
  targetTab?: "market_intel" | "signals";
}): AlertDeliveryRecord {
  const users = listAllUsersSanitized();
  const targetTier = params.targetTier || "premium";
  let recipientCount = 0;
  const channels = new Set<string>(["in_app"]);

  for (const u of users) {
    if (u.isBanned) continue;
    const isPremiumOrStaff = canAccessPremiumContent({
      role: u.role,
      membershipTier: u.membershipTier,
      premiumExpiresAt: u.premiumExpiresAt,
    });
    if (targetTier === "premium" && !isPremiumOrStaff) continue;

    const pref = getUserMarketAlertPreferences(u.id);
    if (!userMatchesTriggerPreference(pref, params.triggerKind)) continue;

    if (pref.browserPushEnabled) channels.add("browser_push");
    if (pref.emailEnabled && process.env.RESEND_API_KEY?.trim()) channels.add("email");

    const delivered = addNotificationForTarget(u.id, {
      kind: params.kind,
      bias: params.bias || "Neutral",
      action: params.action || "WAIT",
      symbol: params.symbol,
      timeframe: params.timeframe || "LIVE",
      title: params.title,
      message: params.message,
      confidenceScore: params.confidenceScore ?? 85,
      entryZone: params.entryZone,
      stopLoss: params.stopLoss,
      takeProfit: params.takeProfit,
      source: "DPX Market Intelligence",
      targetTab: params.targetTab || "market_intel",
      sourceRefId: params.signalId || params.analysisId || params.eventId || `mka_${Date.now()}`,
      dedupeMinutes: 2,
    });
    if (delivered) recipientCount += 1;
  }

  const record: AlertDeliveryRecord = {
    id: `dlv_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    triggerKind: params.triggerKind,
    title: params.title,
    summary: params.message.slice(0, 220),
    targetTier,
    recipientCount,
    channels: Array.from(channels),
    eventId: params.eventId,
    analysisId: params.analysisId,
    signalId: params.signalId,
    status: recipientCount > 0 ? "sent" : "skipped",
    createdByName: params.actingUserName,
    createdAt: new Date().toISOString(),
  };

  state.deliveryRecords.unshift(record);
  if (state.deliveryRecords.length > 200) state.deliveryRecords.splice(200);
  syncDeliveryToConvex(record);
  saveIntelState();

  return record;
}

export function publishAiEconomicAnalysis(
  actingUser: UserProfile,
  analysisId: string,
  notifyPremium = true
): { analysis: AiEconomicAnalysis; delivery: AlertDeliveryRecord | null } {
  const analysis = state.analyses.find((a) => a.id === analysisId);
  if (!analysis) throw new Error("AI Economic Analysis report not found.");

  const nowIso = new Date().toISOString();
  analysis.status = "published";
  analysis.approvedById = actingUser.id;
  analysis.publishedAt = analysis.publishedAt || nowIso;
  analysis.updatedAt = nowIso;

  syncAnalysisToConvex(analysis);
  saveIntelState();

  let delivery: AlertDeliveryRecord | null = null;
  if (notifyPremium) {
    delivery = dispatchMarketIntelligenceAlert({
      actingUserName: actingUser.displayName,
      triggerKind: "ai_analysis_published",
      kind: "economic_alert",
      title: `${analysis.eventTitle} — AI Event Brief Published`,
      message: analysis.overallInterpretation.slice(0, 220),
      symbol: analysis.currency,
      timeframe: analysis.category,
      targetTier: "premium",
      eventId: analysis.eventId,
      analysisId: analysis.id,
      targetTab: "market_intel",
    });
  }

  return { analysis, delivery };
}

export function reviewProposedEconomicSignal(params: {
  actingUser: UserProfile;
  proposalId: string;
  decision: "approve" | "reject";
  reviewNote?: string;
  tier?: "free" | "premium";
}): {
  proposal: ProposedEconomicSignal;
  publishedSignalId?: string;
  delivery?: AlertDeliveryRecord | null;
} {
  const proposal = state.proposedSignals.find((p) => p.id === params.proposalId);
  if (!proposal) throw new Error("Proposed economic signal not found.");

  const nowIso = new Date().toISOString();
  if (params.decision === "reject") {
    proposal.approvalStatus = "rejected";
    proposal.reviewedById = params.actingUser.id;
    proposal.reviewedByName = params.actingUser.displayName;
    proposal.reviewedAt = nowIso;
    proposal.reviewNote = params.reviewNote?.trim() || "Rejected by Admin review";
    proposal.updatedAt = nowIso;
    syncProposedSignalToConvex(proposal);
    saveIntelState();
    return { proposal };
  }

  if (proposal.direction === "NO TRADE") {
    throw new PublicationRestrictionError(
      "Cannot publish a NO TRADE proposal as an Approved Signal."
    );
  }

  const analysis = state.analyses.find((a) => a.id === proposal.analysisId);
  const targetTier = params.tier || "premium";

  const publishedSignal = createOrDraftAdminSignal(params.actingUser, {
    symbol: proposal.symbol,
    category: proposal.category,
    direction: proposal.direction,
    timeframe: proposal.timeframe,
    tier: targetTier,
    status: "published",
    publicationTrack: "approved_signal",
    analysisStatus: "QUALIFIED",
    confidenceScore: proposal.confidenceScore,
    entryZone: proposal.entryZone,
    stopLoss: proposal.stopLoss,
    takeProfit1: proposal.takeProfit1,
    takeProfit2: proposal.takeProfit2,
    takeProfit3: proposal.takeProfit3,
    estimatedDuration: proposal.estimatedDuration,
    isLongTermSetup: proposal.isLongTermSetup,
    riskRewardRatio: proposal.riskRewardRatio,
    invalidationLevel: proposal.invalidationConditions,
    previewSummary: `${analysis?.eventTitle || "Economic Catalyst"}: ${proposal.symbol} ${proposal.direction} (${proposal.timeframe.toUpperCase()})`,
    marketContext: proposal.economicRationale,
    educationalExplanation: `${proposal.technicalEvidence}\n\nConfidence (${proposal.confidenceScore}%): ${proposal.confidenceMeaning}${
      proposal.isLongTermSetup && proposal.longTermExplanation ? `\n\nLong-Term Setup: ${proposal.longTermExplanation}` : ""
    }`,
    ictSmcEvidence: [
      analysis ? `${analysis.category}: ${analysis.actualValue || "Macro Catalyst"}` : "Macro Event Catalyst",
      proposal.technicalEvidence.slice(0, 120),
      `Est. Duration: ${proposal.estimatedDuration}`,
    ],
  });

  proposal.approvalStatus = "approved_published";
  proposal.publishedSignalId = publishedSignal.id;
  proposal.reviewedById = params.actingUser.id;
  proposal.reviewedByName = params.actingUser.displayName;
  proposal.reviewedAt = nowIso;
  proposal.reviewNote = params.reviewNote?.trim() || "Approved and published to Signals Centre";
  proposal.updatedAt = nowIso;

  if (analysis) {
    analysis.publishedSignalId = publishedSignal.id;
    if (analysis.status !== "published") {
      analysis.status = "published";
      analysis.approvedById = params.actingUser.id;
      analysis.publishedAt = nowIso;
    }
    analysis.updatedAt = nowIso;
    syncAnalysisToConvex(analysis);
  }

  syncProposedSignalToConvex(proposal);
  saveIntelState();

  const delivery = dispatchMarketIntelligenceAlert({
    actingUserName: params.actingUser.displayName,
    triggerKind: "approved_signal",
    kind: "economic_alert",
    title: `Approved Macro Signal: ${proposal.symbol} ${proposal.direction} (${proposal.timeframe.toUpperCase()})`,
    message: `Triggered by ${analysis?.eventTitle || "Economic Event"} · Entry ${proposal.entryZone} · SL ${proposal.stopLoss} · TP1 ${proposal.takeProfit1} / TP2 ${proposal.takeProfit2} / TP3 ${proposal.takeProfit3}`,
    symbol: proposal.symbol,
    timeframe: proposal.timeframe,
    bias: proposal.direction === "BUY" ? "Bullish" : "Bearish",
    action: proposal.direction,
    confidenceScore: proposal.confidenceScore,
    entryZone: proposal.entryZone,
    stopLoss: proposal.stopLoss,
    takeProfit: `${proposal.takeProfit1} / ${proposal.takeProfit2} / ${proposal.takeProfit3}`,
    targetTier: targetTier === "free" ? "all" : "premium",
    eventId: proposal.eventId,
    analysisId: proposal.analysisId,
    signalId: publishedSignal.id,
    targetTab: "signals",
  });

  return { proposal, publishedSignalId: publishedSignal.id, delivery };
}

export function toggleNewsSourceEnabled(sourceId: string, enabled: boolean): NewsSourceConfig {
  const src = state.sources.find((s) => s.id === sourceId);
  if (!src) throw new Error("News source not found.");
  src.enabled = enabled;
  src.status = enabled ? "pending" : "disabled";
  src.updatedAt = new Date().toISOString();
  syncSourceToConvex(src);
  saveIntelState();
  return { ...src };
}

export function addOrUpdateVerifiedEconomicEvent(input: {
  id?: string;
  title: string;
  currency: string;
  impact?: EconomicEventImpact;
  scheduledAtUtc: string;
  previousValue?: string;
  forecastValue?: string;
  actualValue?: string;
  sourceName?: string;
  sourceUrl?: string;
}): EconomicCalendarEvent {
  const nowIso = new Date().toISOString();
  const title = input.title.trim();
  const currency = input.currency.trim().toUpperCase() || "USD";
  if (!title) throw new Error("Event title is required.");
  const parsedMs = Date.parse(input.scheduledAtUtc);
  if (!Number.isFinite(parsedMs)) throw new Error("Valid UTC date/time is required.");
  const scheduledAtUtc = new Date(parsedMs).toISOString();

  const existing = input.id ? state.calendarEvents.find((e) => e.id === input.id) : undefined;
  const eventId =
    existing?.id || `cal_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const actualValue = input.actualValue?.trim() || existing?.actualValue;

  const ev: EconomicCalendarEvent = {
    id: eventId,
    title,
    country: currencyToCountry(currency),
    currency,
    category: classifyCalendarEventCategory(title),
    impact: input.impact || existing?.impact || "High",
    scheduledAtUtc,
    previousValue: input.previousValue?.trim() || existing?.previousValue,
    forecastValue: input.forecastValue?.trim() || existing?.forecastValue,
    actualValue,
    actualVerified: Boolean(actualValue),
    status: computeCalendarEventStatus(scheduledAtUtc, actualValue),
    sourceName:
      input.sourceName?.trim() ||
      existing?.sourceName ||
      "Official Release / Admin Verified",
    sourceUrl:
      input.sourceUrl && isValidExternalHttpUrl(input.sourceUrl)
        ? input.sourceUrl.trim()
        : existing?.sourceUrl,
    aiAnalysisId: existing?.aiAnalysisId,
    updatedAt: nowIso,
  };

  if (!existing) {
    state.calendarEvents.push(ev);
  } else {
    Object.assign(existing, ev);
  }
  state.calendarEvents.sort((a, b) => a.scheduledAtUtc.localeCompare(b.scheduledAtUtc));
  syncCalendarEventToConvex(ev);
  saveIntelState();
  return ev;
}

// --- Server-Side Premium-Gated Read Payloads ---

export function listMarketIntelligenceForUser(user: UserProfile) {
  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });

  const lastMs = state.lastSuccessfulSyncAt ? Date.parse(state.lastSuccessfulSyncAt) : NaN;
  const isStale = !Number.isFinite(lastMs) || Date.now() - lastMs > STALE_THRESHOLD_MS;
  const staleDataWarning = !state.lastSuccessfulSyncAt
    ? "Live market feeds have not synced yet. Click Refresh to fetch real-time headlines and calendar events."
    : isStale
      ? `Market feeds were last refreshed at ${state.lastSuccessfulSyncAt}. Some sources may be delayed or unavailable.`
      : null;

  const breakingAll = state.articles.filter((a) => a.isBreaking).slice(0, 10);
  const breakingNews = breakingAll.map((a) =>
    hasPremium
      ? a
      : {
          ...a,
          aiSummary: undefined,
          aiMarketImpact: null,
          lockedForFree: true,
        }
  );

  // Free users get selected latest previews + basic calendar; Premium gets full feed & AI impact
  const articles = (hasPremium ? state.articles : state.articles.slice(0, 18)).map((a) =>
    hasPremium
      ? a
      : {
          ...a,
          aiSummary: undefined,
          aiMarketImpact: null,
          lockedForFree: true,
        }
  );

  // Recompute dynamic status & surprise assessment on read
  const calendarEvents = state.calendarEvents.map((ev) => ({
    ...ev,
    status: computeCalendarEventStatus(ev.scheduledAtUtc, ev.actualValue),
    surpriseAssessment: analyzeMacroReleaseSurprise({
      title: ev.title,
      currency: ev.currency,
      category: ev.category,
      actualValue: ev.actualValue,
      forecastValue: ev.forecastValue,
      previousValue: ev.previousValue,
      revisedPreviousValue: ev.revisedPreviousValue,
    }),
  }));

  // Only expose PUBLISHED analyses to students! (Admin drafts remain strictly inside Admin Console)
  const publishedOnly = state.analyses.filter((a) => a.status === "published");
  const proposalMap = new Map(state.proposedSignals.map((p) => [p.id, p]));

  const publishedAnalyses = publishedOnly.map((a) => {
    const linkedProposal = a.proposedSignalId ? proposalMap.get(a.proposedSignalId) || null : null;
    if (hasPremium) {
      return {
        ...a,
        proposedSignal: linkedProposal,
        lockedForFree: false,
      };
    }
    return {
      ...a,
      overallInterpretation:
        "Premium DPX Intelligence required to unlock full AI macro scenario reasoning, affected instruments, and approved signals.",
      bullishInstruments: a.bullishInstruments.slice(0, 1).map((item) => ({
        ...item,
        rationale: "Upgrade to DPX Premium to unlock full scenario rationale.",
      })),
      bearishInstruments: [],
      bullishScenario: "Locked — Upgrade to DPX Premium to view full Bullish scenario & triggers.",
      bearishScenario: "Locked — Upgrade to DPX Premium to view full Bearish scenario & triggers.",
      marketReasoning: "Locked — Available exclusively for DPX Premium members.",
      technicalConfirmation: "Locked",
      supportResistance: [],
      invalidationConditions: "Locked",
      proposedSignal: null,
      lockedForFree: true,
    };
  });

  const enabledSources = state.sources.filter((s) => s.enabled);
  const sourcesOnlineCount = enabledSources.filter((s) => s.status === "ok").length;

  return {
    hasPremiumAccess: hasPremium,
    lastSuccessfulSyncAt: state.lastSuccessfulSyncAt,
    staleDataWarning,
    sourcesOnlineCount,
    sourcesTotalCount: enabledSources.length,
    sources: state.sources,
    breakingNews,
    articles,
    calendarEvents,
    publishedAnalyses,
    preferences: getUserMarketAlertPreferences(user.id),
  };
}

export function getAdminMarketIntelligenceOverview(actingUser: UserProfile) {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Admin or Staff privileges required.");
  }
  const proposalMap = new Map(state.proposedSignals.map((p) => [p.id, p]));
  const analyses = state.analyses.map((a) => ({
    ...a,
    proposedSignal: a.proposedSignalId ? proposalMap.get(a.proposedSignalId) || null : null,
  }));

  return {
    lastSuccessfulSyncAt: state.lastSuccessfulSyncAt,
    sources: state.sources,
    articlesCount: state.articles.length,
    breakingCount: state.articles.filter((a) => a.isBreaking).length,
    calendarEvents: state.calendarEvents.map((ev) => ({
      ...ev,
      status: computeCalendarEventStatus(ev.scheduledAtUtc, ev.actualValue),
    })),
    analyses,
    proposedSignals: state.proposedSignals,
    deliveryRecords: state.deliveryRecords.slice(0, 80),
  };
}

export function getMarketIntelligenceRawSnapshot(): {
  lastSuccessfulSyncAt?: string;
  sourcesOnlineCount: number;
  sourcesTotalCount: number;
  articles: NewsArticleRecord[];
  calendarEvents: EconomicCalendarEvent[];
} {
  const enabledSources = state.sources.filter((s) => s.enabled);
  return {
    lastSuccessfulSyncAt: state.lastSuccessfulSyncAt,
    sourcesOnlineCount: enabledSources.filter((s) => s.status === "ok").length,
    sourcesTotalCount: enabledSources.length,
    articles: state.articles.slice(0, 120),
    calendarEvents: state.calendarEvents.map((ev) => ({
      ...ev,
      status: computeCalendarEventStatus(ev.scheduledAtUtc, ev.actualValue),
    })),
  };
}

// --- Post-Release Live Signal Monitor ---

export async function monitorReleasedEventSignals(): Promise<{ checked: number; updated: number }> {
  const activeProposals = state.proposedSignals
    .filter(
      (p) =>
        p.direction !== "NO TRADE" &&
        (p.signalLifecycleStatus === "monitoring" ||
          p.signalLifecycleStatus === "waiting_confirmation" ||
          p.signalLifecycleStatus === "active")
    )
    .slice(0, 6);

  if (activeProposals.length === 0) return { checked: 0, updated: 0 };

  let updated = 0;
  const nowIso = new Date().toISOString();

  for (const prop of activeProposals) {
    try {
      const report = await runLiveIctAnalysis({
        symbol: prop.symbol,
        timeframe: prop.timeframe || "15m",
        accountBalance: 10_000,
        riskPct: 1.0,
      });
      const techDir: "BUY" | "SELL" | "NO TRADE" =
        report.setup.action === "BUY" || report.setup.action === "SELL"
          ? report.setup.action
          : "NO TRADE";

      const check = evaluateNewsSignalLifecycle({
        currentStatus: prop.signalLifecycleStatus || "monitoring",
        direction: prop.direction,
        entryZone: prop.entryZone,
        stopLoss: prop.stopLoss,
        takeProfit1: prop.takeProfit1,
        expiresAtUtc: prop.expiresAtUtc,
        livePrice: report.lastPrice,
        liveTechnicalDirection: techDir,
      });

      const reaction: LivePriceReaction = {
        symbol: prop.symbol,
        initialPrice: prop.livePriceReaction?.initialPrice ?? report.lastPrice,
        latestPrice: report.lastPrice,
        priceChangePct: check.priceChangePct,
        checkedAtUtc: nowIso,
        note: check.reason,
      };
      prop.livePriceReaction = reaction;
      prop.signalLifecycleStatus = check.nextStatus;
      prop.updatedAt = nowIso;

      const linkedAnalysis = state.analyses.find((a) => a.id === prop.analysisId);
      if (linkedAnalysis) {
        linkedAnalysis.livePriceReaction = reaction;
        linkedAnalysis.signalLifecycleStatus = check.nextStatus;
        linkedAnalysis.updatedAt = nowIso;
        syncAnalysisToConvex(linkedAnalysis);
      }
      syncProposedSignalToConvex(prop);

      if (check.changed) {
        updated += 1;
        if (check.shouldNotify) {
          const users = listAllUsersSanitized().filter((u) => !u.isBanned && (isStaffRole(u.role) || canAccessPremiumContent(u)));
          for (const u of users) {
            addNotificationForTarget(u.id, {
              kind: "economic_alert",
              bias: prop.direction === "BUY" ? "Bullish" : "Bearish",
              action: prop.direction === "BUY" ? "BUY" : "SELL",
              symbol: prop.symbol,
              timeframe: prop.timeframe,
              title: `News Signal Update: ${prop.symbol} → ${check.nextStatus.replace(/_/g, " ").toUpperCase()}`,
              message: check.reason,
              confidenceScore: prop.confidenceScore,
              source: "DPX Post-Release Monitor",
              targetTab: "market_intel",
              sourceRefId: prop.id,
              dedupeMinutes: 20,
            });
          }
        }
      }
    } catch {
      // non-fatal if a symbol feed is temporarily unavailable
    }
  }

  if (updated > 0 || activeProposals.length > 0) {
    saveIntelState();
  }
  return { checked: activeProposals.length, updated };
}

// --- Background Auto-Refresh & Release Monitor ---

let schedulerStarted = false;

export function startMarketIntelligenceScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  setTimeout(() => {
    void refreshAllMarketIntelligence({ autoAnalyzeMajorReleases: true }).catch(() => {});
  }, 8_000);

  setInterval(() => {
    void refreshAllMarketIntelligence({ autoAnalyzeMajorReleases: true }).catch(() => {});
  }, AUTO_REFRESH_INTERVAL_MS);

  // Post-release live reaction & signal lifecycle monitor (every 5 minutes)
  setInterval(() => {
    void monitorReleasedEventSignals().catch(() => {});
  }, 5 * 60_000);
}
