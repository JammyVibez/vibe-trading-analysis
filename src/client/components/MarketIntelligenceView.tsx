import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Brain,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Filter,
  Globe,
  Info,
  Loader2,
  Lock,
  Newspaper,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiRequest } from "../apiClient";
import {
  AiEconomicAnalysisView,
  EconomicCalendarEventView,
  EconomicEventCategory,
  ExecutionTimingVerdict,
  MarketAlertPreferencesView,
  MarketIntelligenceSnapshot,
  MarketNewsCategory,
  NewsArticleView,
  PlatformViewTab,
  UserProfile,
} from "../types";

interface MarketIntelligenceViewProps {
  user: UserProfile;
  onNavigate: (
    tab: PlatformViewTab,
    context?: { spaceId?: string; courseId?: string; threadId?: string; memberId?: string }
  ) => void;
}

type IntelSubTab = "news" | "calendar" | "ai_macro" | "alerts";

const NEWS_CATEGORIES: Array<"All" | MarketNewsCategory> = [
  "All",
  "Forex",
  "Crypto",
  "Stocks",
  "Commodities",
  "Central Banks",
  "Macro",
];

function formatUtcAndLocal(iso: string): { utc: string; local: string } {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return { utc: "—", local: "—" };
  const d = new Date(ms);
  const utc =
    d.toLocaleString("en-GB", {
      timeZone: "UTC",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " UTC";
  const local = d.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return { utc, local };
}

function formatRelative(iso?: string): string {
  if (!iso) return "Never";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return "Just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function impactBadgeClass(impact: EconomicCalendarEventView["impact"]): string {
  switch (impact) {
    case "High":
      return "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30";
    case "Medium":
      return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30";
    default:
      return "bg-neutral-200/70 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700";
  }
}

const CALENDAR_CATEGORIES: Array<"All" | EconomicEventCategory> = [
  "All",
  "NFP",
  "CPI",
  "Core CPI",
  "PPI",
  "PCE",
  "FOMC",
  "Interest Rate",
  "GDP",
  "Unemployment",
  "PMI",
  "Retail Sales",
  "Central Bank",
];

function timingVerdictClass(verdict?: ExecutionTimingVerdict): string {
  switch (verdict) {
    case "Enter immediately":
      return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40";
    case "Wait for price confirmation":
      return "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40";
    case "Wait for volatility to settle":
      return "bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/40";
    default:
      return "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35";
  }
}

function formatExpiryCountdown(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const diffMin = Math.round((ms - Date.now()) / 60_000);
  if (diffMin <= 0) return "Expired";
  if (diffMin < 60) return `Valid ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const rem = diffMin % 60;
  return rem > 0 ? `Valid ${hrs}h ${rem}m` : `Valid ${hrs}h`;
}

export const MarketIntelligenceView: React.FC<MarketIntelligenceViewProps> = ({
  user,
  onNavigate,
}) => {
  const [snapshot, setSnapshot] = useState<MarketIntelligenceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<IntelSubTab>("news");
  const [sourcePanelOpen, setSourcePanelOpen] = useState(false);

  // News filters
  const [newsCategory, setNewsCategory] = useState<"All" | MarketNewsCategory>("All");
  const [reportingFilter, setReportingFilter] = useState<"all" | "original" | "aggregated">("all");
  const [newsQuery, setNewsQuery] = useState("");
  const [impactBusyId, setImpactBusyId] = useState<string | null>(null);

  // Calendar filters
  const [calScope, setCalScope] = useState<"all" | "upcoming" | "live_window" | "released" | "historical">("all");
  const [calImpact, setCalImpact] = useState<"All" | "High" | "Medium">("All");
  const [calCategory, setCalCategory] = useState<"All" | EconomicEventCategory>("All");
  const [calQuery, setCalQuery] = useState("");
  const [analyzingEventId, setAnalyzingEventId] = useState<string | null>(null);
  const [localLiveAnalysis, setLocalLiveAnalysis] = useState<AiEconomicAnalysisView | null>(null);

  // Selected AI Analysis inspection
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string | null>(null);

  // Alert preferences saving
  const [prefsSaving, setPrefsSaving] = useState(false);

  const localTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local Time";
    } catch {
      return "Local Time";
    }
  }, []);

  const loadOverview = async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<MarketIntelligenceSnapshot>("/api/market-intelligence/overview");
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview(false);
    const interval = setInterval(() => {
      void loadOverview(true);
    }, 120_000);
    const onPlatformEvt = (evt: Event) => {
      const detail = (evt as CustomEvent).detail as { type?: string };
      if (detail?.type?.startsWith("market_intel:")) {
        void loadOverview(true);
      }
    };
    window.addEventListener("dpx:platform-event", onPlatformEvt);
    return () => {
      clearInterval(interval);
      window.removeEventListener("dpx:platform-event", onPlatformEvt);
    };
  }, []);

  const handleManualRefresh = async () => {
    if (!snapshot?.hasPremiumAccess) {
      onNavigate("membership");
      return;
    }
    setRefreshing(true);
    setError(null);
    setNotice(null);
    try {
      const data = await apiRequest<
        MarketIntelligenceSnapshot & {
          syncResult?: { articlesAdded: number; eventsSynced: number; errors: string[] };
        }
      >("/api/market-intelligence/refresh", "POST");
      setSnapshot(data);
      const added = data.syncResult?.articlesAdded ?? 0;
      const evSynced = data.syncResult?.eventsSynced ?? 0;
      setNotice(`Synced live feeds: ${added} new headlines and ${evSynced} calendar events verified.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshing(false);
    }
  };

  const handleAnalyzeArticle = async (articleId: string) => {
    if (!snapshot?.hasPremiumAccess) {
      onNavigate("membership");
      return;
    }
    setImpactBusyId(articleId);
    setError(null);
    try {
      const res = await apiRequest<{ article: NewsArticleView }>(
        `/api/market-intelligence/news/${encodeURIComponent(articleId)}/impact`,
        "POST"
      );
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              articles: prev.articles.map((a) => (a.id === articleId ? res.article : a)),
              breakingNews: prev.breakingNews.map((a) => (a.id === articleId ? res.article : a)),
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImpactBusyId(null);
    }
  };

  const handleUpdatePref = async (patch: Partial<MarketAlertPreferencesView>) => {
    if (!snapshot) return;
    setPrefsSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ preferences: MarketAlertPreferencesView }>(
        "/api/market-intelligence/preferences",
        "PUT",
        patch
      );
      setSnapshot((prev) => (prev ? { ...prev, preferences: res.preferences } : prev));
      setNotice("Market & economic alert preferences updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPrefsSaving(false);
    }
  };

  const filteredArticles = useMemo(() => {
    if (!snapshot) return [];
    const q = newsQuery.trim().toLowerCase();
    return snapshot.articles.filter((a) => {
      if (newsCategory !== "All" && a.category !== newsCategory) return false;
      if (reportingFilter !== "all" && a.reportingType !== reportingFilter) return false;
      if (q) {
        const hay = `${a.title} ${a.summary} ${a.sourceName} ${a.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot, newsCategory, reportingFilter, newsQuery]);

  const handleAnalyzeEventLive = async (eventId: string) => {
    if (!snapshot?.hasPremiumAccess) {
      onNavigate("membership");
      return;
    }
    setAnalyzingEventId(eventId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        analysis: AiEconomicAnalysisView;
        proposedSignal: AiEconomicAnalysisView["proposedSignal"];
      }>(`/api/market-intelligence/calendar/${encodeURIComponent(eventId)}/analyze-live`, "POST", {});
      const enriched: AiEconomicAnalysisView = {
        ...res.analysis,
        proposedSignal: res.proposedSignal,
      };
      setLocalLiveAnalysis(enriched);
      setSelectedAnalysisId(enriched.id);
      setSubTab("ai_macro");
      setNotice(
        `Live fundamental + ICT/SMC analysis generated for ${enriched.eventTitle} (${enriched.executionTiming || "Reviewed"}).`
      );
      void loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzingEventId(null);
    }
  };

  const filteredCalendar = useMemo(() => {
    if (!snapshot) return [];
    const q = calQuery.trim().toLowerCase();
    return snapshot.calendarEvents.filter((ev) => {
      if (calScope !== "all" && ev.status !== calScope) return false;
      if (calImpact !== "All" && ev.impact !== calImpact) return false;
      if (calCategory !== "All" && ev.category !== calCategory) return false;
      if (q) {
        const hay = `${ev.title} ${ev.currency} ${ev.country} ${ev.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot, calScope, calImpact, calCategory, calQuery]);

  const calendarMonitorCounts = useMemo(() => {
    const events = snapshot?.calendarEvents ?? [];
    return {
      liveWindow: events.filter((e) => e.status === "live_window").length,
      released: events.filter((e) => e.status === "released").length,
      highUpcoming: events.filter((e) => e.impact === "High" && e.status === "upcoming").length,
    };
  }, [snapshot]);

  const analyses = useMemo(() => {
    const base = snapshot?.publishedAnalyses ?? [];
    if (localLiveAnalysis && !base.some((a) => a.id === localLiveAnalysis.id)) {
      return [localLiveAnalysis, ...base];
    }
    return base;
  }, [snapshot, localLiveAnalysis]);

  const activeAnalysis: AiEconomicAnalysisView | null = useMemo(() => {
    if (analyses.length === 0) return null;
    if (selectedAnalysisId) {
      return analyses.find((a) => a.id === selectedAnalysisId) ?? analyses[0];
    }
    return analyses[0];
  }, [analyses, selectedAnalysisId]);

  if (loading && !snapshot) {
    return (
      <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-dpx-teal" />
        <p className="text-xs text-neutral-500 dark:text-dpx-muted">
          Fetching live global financial news &amp; economic calendar feeds...
        </p>
      </div>
    );
  }

  const hasPremium = Boolean(snapshot?.hasPremiumAccess);
  const unavailableSources = (snapshot?.sources || []).filter((s) => s.status === "unavailable");

  return (
    <div className="space-y-5 dpx-view-enter">
      {/* Header & Live Sync Telemetry */}
      <section className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-dpx-teal font-semibold">
              <Globe className="w-3.5 h-3.5" />
              DPX Global Market Intelligence · {user.displayName}
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-neutral-950 dark:text-white">
              Global Market News, Economic Calendar &amp; Macro AI
            </h1>
            <p className="text-xs text-neutral-600 dark:text-dpx-muted max-w-3xl leading-relaxed">
              Verified real-time headlines, NFP, CPI/Core CPI, PPI, PCE, FOMC, GDP, Jobless Claims, PMI, Retail Sales &amp; Central Bank speeches combined with live ICT/SMC structure and timing verdicts. Zero fabricated figures.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSourcePanelOpen((v) => !v)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-semibold text-neutral-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer hover:border-dpx-teal"
            >
              <Radio className="w-3.5 h-3.5 text-dpx-teal" />
              <span className="tabular-nums">
                {snapshot?.sourcesOnlineCount ?? 0}/{snapshot?.sourcesTotalCount ?? 0} Feeds Live
              </span>
            </button>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleManualRefresh()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-dpx-teal text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-60"
            >
              {refreshing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : hasPremium ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>{refreshing ? "Syncing..." : hasPremium ? "Refresh Live Feeds" : "Premium Live Sync"}</span>
            </button>
          </div>
        </div>

        {/* Last Successful Sync & Timezone Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-dpx-border text-[11px] font-mono text-neutral-500 dark:text-dpx-muted">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-dpx-teal" />
              Last Sync:{" "}
              <strong className="text-neutral-900 dark:text-neutral-200">
                {snapshot?.lastSuccessfulSyncAt
                  ? `${formatUtcAndLocal(snapshot.lastSuccessfulSyncAt).utc} (${formatRelative(
                      snapshot.lastSuccessfulSyncAt
                    )})`
                  : "Pending"}
              </strong>
            </span>
            <span>·</span>
            <span>Local Zone: {localTz}</span>
          </div>
          {!hasPremium && (
            <button
              type="button"
              onClick={() => onNavigate("membership")}
              className="inline-flex items-center gap-1 text-[#D6A63D] font-sans font-semibold hover:underline cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" />
              Free Preview Active · Unlock Full AI Macro Intelligence (₦5,000/mo)
            </button>
          )}
        </div>

        {/* Honest Stale / Source Unavailable Warnings */}
        {snapshot?.staleDataWarning && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{snapshot.staleDataWarning}</span>
          </div>
        )}

        {sourcePanelOpen && snapshot && (
          <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-black/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-neutral-900 dark:text-white">
                Verified News &amp; Institutional Feed Health
              </div>
              {unavailableSources.length > 0 && (
                <span className="text-[11px] text-amber-500 font-medium">
                  {unavailableSources.length} source(s) currently unavailable (never replaced with synthetic headlines)
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {snapshot.sources.map((src) => (
                <div
                  key={src.id}
                  className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-neutral-900 dark:text-white truncate">
                      {src.name}
                    </div>
                    <div className="text-neutral-500 truncate">
                      {src.category} · {src.reportingType === "original" ? "Original" : "Aggregated"}
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase shrink-0 ${
                      src.status === "ok"
                        ? "bg-emerald-500/15 text-emerald-500"
                        : src.status === "unavailable"
                          ? "bg-amber-500/15 text-amber-500"
                          : "bg-neutral-200 dark:bg-neutral-800 text-neutral-500"
                    }`}
                  >
                    {src.status === "ok" ? `${src.articleCount} OK` : src.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(
            [
              {
                id: "news",
                label: "Market News & Breaking",
                icon: Newspaper,
                count: snapshot?.articles.length ?? 0,
              },
              {
                id: "calendar",
                label: "Economic Calendar",
                icon: Calendar,
                count: snapshot?.calendarEvents.length ?? 0,
              },
              {
                id: "ai_macro",
                label: "Fundamental AI Signals",
                icon: Brain,
                count: analyses.length,
                premiumTag: !hasPremium,
              },
              {
                id: "alerts",
                label: "Alerts & Delivery Log",
                icon: Bell,
                count: snapshot?.recentEconomicAlerts.length ?? 0,
              },
            ] as Array<{
              id: IntelSubTab;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
              count: number;
              premiumTag?: boolean;
            }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                  active
                    ? "bg-dpx-teal text-black border-dpx-teal"
                    : "bg-neutral-50 dark:bg-dpx-elevated border-neutral-200 dark:border-dpx-border text-neutral-700 dark:text-neutral-200 hover:border-dpx-teal/60"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] tabular-nums ${
                    active ? "bg-black/15 text-black" : "bg-neutral-200/70 dark:bg-black/40 text-neutral-600 dark:text-neutral-300"
                  }`}
                >
                  {tab.count}
                </span>
                {tab.premiumTag && <Lock className={`w-3 h-3 ${active ? "text-black/75" : "text-[#D6A63D]"}`} />}
              </button>
            );
          })}
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: MARKET NEWS & BREAKING */}
      {subTab === "news" && snapshot && (
        <div className="space-y-5">
          {/* Breaking News Spotlight */}
          {snapshot.breakingNews.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  Breaking Market Developments ({snapshot.breakingNews.length})
                </h2>
                <span className="text-[11px] font-mono text-neutral-500">
                  Verified External RSS / Atom Sources
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {snapshot.breakingNews.slice(0, 6).map((item) => {
                  const ts = formatUtcAndLocal(item.publishedAt);
                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-rose-500/35 bg-white dark:bg-dpx-surface p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-500 font-bold uppercase">
                            Breaking · {item.category}
                          </span>
                          <span className="text-neutral-500">{formatRelative(item.publishedAt)}</span>
                        </div>
                        <h3 className="text-sm font-bold text-neutral-950 dark:text-white leading-snug">
                          {item.title}
                        </h3>
                        {item.summary && (
                          <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-3 leading-relaxed">
                            {item.summary}
                          </p>
                        )}
                      </div>
                      <div className="pt-2 border-t border-neutral-200 dark:border-dpx-border flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-neutral-500 truncate" title={`${ts.utc} · Local: ${ts.local}`}>
                          {item.sourceName} · {ts.local}
                        </span>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-dpx-teal font-semibold hover:underline shrink-0"
                        >
                          Source
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter Bar */}
          <section className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {NEWS_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNewsCategory(cat)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      newsCategory === cat
                        ? "bg-dpx-teal text-black border-dpx-teal"
                        : "border-neutral-200 dark:border-dpx-border text-neutral-600 dark:text-neutral-300 hover:border-dpx-teal/50"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Reporting type filter"
                  value={reportingFilter}
                  onChange={(e) => setReportingFilter(e.target.value as "all" | "original" | "aggregated")}
                  className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-medium"
                >
                  <option value="all">All Reporting Types</option>
                  <option value="original">Original Reporting</option>
                  <option value="aggregated">Aggregated Feeds</option>
                </select>
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={newsQuery}
                    onChange={(e) => setNewsQuery(e.target.value)}
                    placeholder="Search headlines, Fed, BTC..."
                    className="w-full min-h-[34px] pl-8 pr-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-transparent text-xs"
                  />
                </div>
              </div>
            </div>

            {!hasPremium && (
              <div className="rounded-xl border border-[#D6A63D]/35 bg-[#D6A63D]/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-neutral-800 dark:text-amber-200">
                  Free access shows the latest 18 headlines. Upgrade to DPX Premium for full historical news search, AI Market Impact notes, and live CPI/NFP signals.
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate("membership")}
                  className="px-3 py-1 rounded-lg bg-[#D6A63D] text-black font-bold cursor-pointer shrink-0"
                >
                  Upgrade to Premium
                </button>
              </div>
            )}
          </section>

          {/* News Feed List */}
          {filteredArticles.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-10 text-center space-y-2">
              <Newspaper className="w-7 h-7 mx-auto text-neutral-400" />
              <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                No matching verified news articles
              </div>
              <p className="text-xs text-neutral-500">
                Try clearing filters or refresh feeds to fetch latest verified reports.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filteredArticles.map((art) => {
                const ts = formatUtcAndLocal(art.publishedAt);
                const busy = impactBusyId === art.id;
                return (
                  <article
                    key={art.id}
                    className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 flex flex-col justify-between gap-3 hover:border-dpx-teal/50 transition"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-dpx-teal/15 text-dpx-teal font-bold">
                            {art.category}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-dpx-elevated text-neutral-700 dark:text-neutral-300">
                            {art.sourceName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded border border-neutral-200 dark:border-dpx-border text-[10px] text-neutral-500 uppercase">
                            {art.reportingType}
                          </span>
                        </div>
                        <span className="text-neutral-500">{formatRelative(art.publishedAt)}</span>
                      </div>

                      <h3 className="text-sm sm:text-[15px] font-bold text-neutral-950 dark:text-white leading-snug">
                        <a
                          href={art.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-dpx-teal transition"
                        >
                          {art.title}
                        </a>
                      </h3>

                      {art.summary && (
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed line-clamp-3">
                          {art.summary}
                        </p>
                      )}

                      {/* AI Market Impact Card (Premium) */}
                      {art.aiMarketImpact && (
                        <div className="rounded-xl border border-dpx-teal/35 bg-dpx-teal/8 p-3 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase text-dpx-teal">
                              <Brain className="w-3 h-3" />
                              AI-Generated Impact Summary
                            </span>
                            {art.aiMarketImpact.affectedAssets.length > 0 && (
                              <span className="font-mono text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">
                                {art.aiMarketImpact.affectedAssets.join(" · ")}
                              </span>
                            )}
                          </div>
                          <p className="text-neutral-800 dark:text-neutral-200 leading-relaxed">
                            {art.aiMarketImpact.summary}
                          </p>
                          <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                            <strong>Market Path Note:</strong> {art.aiMarketImpact.biasNote}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-neutral-200 dark:border-dpx-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="text-neutral-500 font-mono space-x-2">
                        <span>{ts.utc}</span>
                        <span>·</span>
                        <span>Local: {ts.local}</span>
                        {art.author ? <span>· By {art.author}</span> : null}
                      </div>

                      <div className="flex items-center gap-2">
                        {!art.aiMarketImpact && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAnalyzeArticle(art.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dpx-teal/40 bg-dpx-teal/10 text-dpx-teal font-semibold cursor-pointer hover:bg-dpx-teal/20 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : hasPremium ? (
                              <Brain className="w-3 h-3" />
                            ) : (
                              <Lock className="w-3 h-3" />
                            )}
                            {busy ? "Analyzing..." : hasPremium ? "AI Impact" : "Unlock AI Impact"}
                          </button>
                        )}
                        <a
                          href={art.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-dpx-border text-neutral-700 dark:text-neutral-200 font-semibold hover:border-dpx-teal"
                        >
                          Read Original
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVE ECONOMIC CALENDAR */}
      {subTab === "calendar" && snapshot && (
        <div className="space-y-4">
          {/* Post-Release Monitor Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setCalScope("live_window")}
              className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-3 text-left hover:border-rose-500/60 transition cursor-pointer"
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-rose-500 font-bold">
                Live Release Window
              </div>
              <div className="text-lg font-display font-bold text-neutral-950 dark:text-white tabular-nums mt-0.5">
                {calendarMonitorCounts.liveWindow}
              </div>
              <div className="text-[11px] text-neutral-500">Spread &amp; volatility caution active</div>
            </button>
            <button
              type="button"
              onClick={() => setCalScope("released")}
              className="rounded-xl border border-dpx-teal/35 bg-dpx-teal/5 px-4 py-3 text-left hover:border-dpx-teal/70 transition cursor-pointer"
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-dpx-teal font-bold">
                Newly Released Prints
              </div>
              <div className="text-lg font-display font-bold text-neutral-950 dark:text-white tabular-nums mt-0.5">
                {calendarMonitorCounts.released}
              </div>
              <div className="text-[11px] text-neutral-500">Ready for post-release ICT check</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setCalScope("upcoming");
                setCalImpact("High");
              }}
              className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-left hover:border-amber-500/60 transition cursor-pointer"
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-500 font-bold">
                High-Impact Upcoming
              </div>
              <div className="text-lg font-display font-bold text-neutral-950 dark:text-white tabular-nums mt-0.5">
                {calendarMonitorCounts.highUpcoming}
              </div>
              <div className="text-[11px] text-neutral-500">Monitored automatically</div>
            </button>
          </div>

          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "All Events" },
                  { id: "upcoming", label: "Upcoming" },
                  { id: "live_window", label: "Live Release Window" },
                  { id: "released", label: "Released" },
                  { id: "historical", label: "Historical" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCalScope(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                    calScope === tab.id
                      ? "bg-dpx-teal text-black border-dpx-teal"
                      : "border-neutral-200 dark:border-dpx-border text-neutral-600 dark:text-neutral-300"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 text-xs">
                <Filter className="w-3.5 h-3.5 text-neutral-400" />
                <select
                  aria-label="Category filter"
                  value={calCategory}
                  onChange={(e) => setCalCategory(e.target.value as "All" | EconomicEventCategory)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-medium"
                >
                  {CALENDAR_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c === "All" ? "All Categories" : c}
                    </option>
                  ))}
                </select>
              </div>
              <select
                aria-label="Impact filter"
                value={calImpact}
                onChange={(e) => setCalImpact(e.target.value as "All" | "High" | "Medium")}
                className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-medium"
              >
                <option value="All">All Impact</option>
                <option value="High">High Impact Only</option>
                <option value="Medium">Medium Impact</option>
              </select>
              <div className="relative w-44">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={calQuery}
                  onChange={(e) => setCalQuery(e.target.value)}
                  placeholder="PCE, CPI, NFP..."
                  className="w-full min-h-[34px] pl-8 pr-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-transparent text-xs"
                />
              </div>
            </div>
          </div>

          {filteredCalendar.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-10 text-center space-y-2">
              <Calendar className="w-7 h-7 mx-auto text-neutral-400" />
              <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                No calendar events match this filter
              </div>
              <p className="text-xs text-neutral-500">
                DPX never fabricates economic events or actual numbers. Switch tabs or refresh feeds to view scheduled prints.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-dpx-border text-[11px] uppercase tracking-wider text-neutral-500 bg-neutral-50 dark:bg-dpx-elevated/50">
                      <th className="py-3 px-4">Time (UTC / {localTz})</th>
                      <th className="py-3 px-3">Currency</th>
                      <th className="py-3 px-3">Event</th>
                      <th className="py-3 px-3">Impact</th>
                      <th className="py-3 px-3 text-right">Previous</th>
                      <th className="py-3 px-3 text-right">Forecast</th>
                      <th className="py-3 px-3 text-right">Actual</th>
                      <th className="py-3 px-3">Surprise / Bias</th>
                      <th className="py-3 px-4 text-right">Intelligence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-dpx-border">
                    {filteredCalendar.map((ev) => {
                      const ts = formatUtcAndLocal(ev.scheduledAtUtc);
                      const hasLinkedAnalysis =
                        ev.aiAnalysisId && analyses.some((a) => a.id === ev.aiAnalysisId);
                      const sa = ev.surpriseAssessment;
                      const isAnalyzingThis = analyzingEventId === ev.id;
                      return (
                        <tr
                          key={ev.id}
                          className="hover:bg-neutral-50 dark:hover:bg-dpx-elevated/40 transition"
                        >
                          <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                            <div className="text-neutral-900 dark:text-white font-semibold">{ts.local}</div>
                            <div className="text-[10px] text-neutral-500">{ts.utc}</div>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-neutral-900 dark:text-white">
                            <div>{ev.currency}</div>
                            <div className="text-[10px] font-sans font-normal text-neutral-500">
                              {ev.country}
                            </div>
                          </td>
                          <td className="py-3 px-3 min-w-[210px]">
                            <div className="font-semibold text-neutral-950 dark:text-white">
                              {ev.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-neutral-500">
                              <span className="px-1.5 py-0.2 rounded bg-neutral-100 dark:bg-dpx-elevated font-mono">
                                {ev.category}
                              </span>
                              <span>· {ev.sourceName}</span>
                              {ev.status === "live_window" && (
                                <span className="px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-500 font-bold uppercase">
                                  Live Window
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${impactBadgeClass(
                                ev.impact
                              )}`}
                            >
                              {ev.impact}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                            <div>{ev.previousValue || "—"}</div>
                            {ev.revisedPreviousValue && (
                              <div className="text-[10px] text-amber-500">Rev: {ev.revisedPreviousValue}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                            {ev.forecastValue || "—"}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {ev.actualValue ? (
                              <span className="px-2 py-0.5 rounded bg-dpx-teal/15 text-dpx-teal font-bold">
                                {ev.actualValue}
                              </span>
                            ) : (
                              <span className="text-[11px] font-sans text-neutral-400">Pending</span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {sa?.surprise === "beat" || sa?.surprise === "miss" ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                                    sa.policyImplication === "hawkish"
                                      ? "bg-emerald-500/15 text-emerald-500"
                                      : sa.policyImplication === "dovish"
                                        ? "bg-rose-500/15 text-rose-500"
                                        : "bg-amber-500/15 text-amber-500"
                                  }`}
                                >
                                  {sa.surprise} · {sa.policyImplication}
                                </span>
                                {sa.revisionConflict && (
                                  <span className="text-[9px] font-mono font-bold text-amber-500 uppercase">
                                    Rev Conflict
                                  </span>
                                )}
                              </div>
                            ) : sa?.surprise === "inline" ? (
                              <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-[10px] font-mono text-neutral-600 dark:text-neutral-300 uppercase">
                                Inline
                              </span>
                            ) : sa?.surprise === "insufficient_data" ? (
                              <span className="text-[10px] text-neutral-400">No forecast</span>
                            ) : (
                              <span className="text-[10px] text-neutral-400">Pending</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {hasLinkedAnalysis && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAnalysisId(ev.aiAnalysisId || null);
                                    setSubTab("ai_macro");
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-dpx-teal text-black font-bold text-[11px] cursor-pointer"
                                >
                                  <Brain className="w-3 h-3" />
                                  AI Brief
                                </button>
                              )}
                              {!hasLinkedAnalysis && (ev.impact === "High" || ev.impact === "Medium") && (
                                <button
                                  type="button"
                                  disabled={isAnalyzingThis}
                                  onClick={() => void handleAnalyzeEventLive(ev.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dpx-teal/40 bg-dpx-teal/10 text-dpx-teal font-semibold text-[11px] cursor-pointer hover:bg-dpx-teal/20 disabled:opacity-50"
                                >
                                  {isAnalyzingThis ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : hasPremium ? (
                                    <Brain className="w-3 h-3" />
                                  ) : (
                                    <Lock className="w-3 h-3" />
                                  )}
                                  {isAnalyzingThis ? "Analyzing..." : hasPremium ? "Analyze Live ICT" : "Unlock"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CPI & NFP AI MARKET INTELLIGENCE & BULLISH/BEARISH SCENARIOS */}
      {subTab === "ai_macro" && snapshot && (
        <div className="space-y-4">
          {!hasPremium && (
            <div className="rounded-lg border border-[#D6A63D]/35 bg-white dark:bg-[#0D1015] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#B45309] dark:text-[#D6A63D] font-bold">
                  <Crown className="w-3.5 h-3.5" />
                  DPX Premium Macro Intelligence
                </div>
                <h3 className="text-base font-display font-bold text-[#111318] dark:text-white">
                  Unlock Full CPI, NFP &amp; FOMC AI Scenarios + Admin-Approved Setups
                </h3>
                <p className="text-xs text-[#5A6270] dark:text-[#8E96A4]">
                  Every economic briefing compares verified Actual vs Forecast vs Previous prints, checks live 15m/1h technical confluence, and publishes Bullish/Bearish asset scenarios with 1 Entry, 1 Stop Loss, TP1/TP2/TP3, and invalidation rules.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("membership")}
                className="h-10 px-4 rounded-md bg-[#D6A63D] hover:bg-[#E0B34C] text-[#090B0E] text-xs font-bold cursor-pointer shrink-0"
              >
                Upgrade to Premium · ₦5,000
              </button>
            </div>
          )}

          {analyses.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-10 text-center space-y-2.5">
              <Brain className="w-8 h-8 mx-auto text-dpx-teal" />
              <div className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                No Published AI Economic Event Briefings Yet
              </div>
              <p className="text-xs text-neutral-500 max-w-md mx-auto leading-relaxed">
                Per DPX governance, AI-generated CPI, NFP, and Central Bank analyses remain private drafts until explicitly verified, approved, and published by an Admin.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Selector List */}
              <div className="lg:col-span-4 space-y-2">
                {analyses.map((a) => {
                  const selected = activeAnalysis?.id === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelectedAnalysisId(a.id)}
                      className={`w-full text-left rounded-2xl border p-3.5 space-y-1.5 transition cursor-pointer ${
                        selected
                          ? "border-dpx-teal bg-dpx-teal/10"
                          : "border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface hover:border-dpx-teal/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded bg-dpx-teal/15 text-dpx-teal font-bold uppercase">
                          {a.currency} · {a.category}
                        </span>
                        <span className="text-neutral-500">
                          {a.publishedAt ? formatRelative(a.publishedAt) : formatRelative(a.createdAt)}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-neutral-950 dark:text-white">
                        {a.eventTitle}
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px] font-mono text-neutral-500">
                        <span>Act: {a.actualValue || "Pending"}</span>
                        <span>Fcst: {a.forecastValue || "—"}</span>
                        <span>Prev: {a.previousValue || "—"}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Full Briefing */}
              {activeAnalysis && (
                <div className="lg:col-span-8 rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-dpx-border">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-dpx-teal/15 text-dpx-teal font-mono text-[10px] font-bold uppercase">
                          <Brain className="w-3 h-3" />
                          AI-Generated Analysis
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 font-mono text-[10px] font-bold uppercase">
                          <ShieldCheck className="w-3 h-3" />
                          Admin Reviewed &amp; Published
                        </span>
                      </div>
                      <h2 className="text-lg font-display font-bold text-neutral-950 dark:text-white">
                        {activeAnalysis.eventTitle} ({activeAnalysis.currency})
                      </h2>
                    </div>

                    <div className="grid grid-cols-3 gap-2 font-mono text-center text-xs tabular-nums">
                      <div className="px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-dpx-elevated">
                        <div className="text-[10px] text-neutral-500">PREVIOUS</div>
                        <div className="font-bold text-neutral-900 dark:text-white">
                          {activeAnalysis.previousValue || "—"}
                        </div>
                      </div>
                      <div className="px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-dpx-elevated">
                        <div className="text-[10px] text-neutral-500">FORECAST</div>
                        <div className="font-bold text-neutral-900 dark:text-white">
                          {activeAnalysis.forecastValue || "—"}
                        </div>
                      </div>
                      <div className="px-3 py-1.5 rounded-xl border border-dpx-teal/40 bg-dpx-teal/10">
                        <div className="text-[10px] text-dpx-teal">ACTUAL</div>
                        <div className="font-bold text-dpx-teal">
                          {activeAnalysis.actualValue || "Pending"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Execution Timing Verdict & Source Strip */}
                  {(activeAnalysis.executionTiming || activeAnalysis.sourceName) && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                      {activeAnalysis.executionTiming && (
                        <div
                          className={`md:col-span-7 rounded-xl border p-3.5 space-y-1 ${timingVerdictClass(
                            activeAnalysis.executionTiming
                          )}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-mono uppercase tracking-wider font-bold">
                              Execution Timing Verdict
                            </span>
                            {activeAnalysis.expiresAtUtc && (
                              <span className="text-[10px] font-mono font-bold">
                                {formatExpiryCountdown(activeAnalysis.expiresAtUtc)}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-display font-bold">
                            {activeAnalysis.executionTiming}
                          </div>
                          {activeAnalysis.timingReason && (
                            <p className="text-[11px] opacity-90 leading-relaxed">
                              {activeAnalysis.timingReason}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="md:col-span-5 rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/50 p-3.5 space-y-1 text-[11px]">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 font-bold">
                          Source &amp; Post-Release Monitor
                        </div>
                        <div className="font-semibold text-neutral-900 dark:text-white truncate">
                          {activeAnalysis.sourceName || "Verified Calendar Feed"}
                        </div>
                        {activeAnalysis.announcementTimestampUtc && (
                          <div className="font-mono text-neutral-500">
                            {formatUtcAndLocal(activeAnalysis.announcementTimestampUtc).utc}
                          </div>
                        )}
                        {activeAnalysis.signalLifecycleStatus && (
                          <div className="font-mono text-[10px] uppercase font-bold text-dpx-teal">
                            Status: {activeAnalysis.signalLifecycleStatus.replace(/_/g, " ")}
                          </div>
                        )}
                        {activeAnalysis.livePriceReaction && activeAnalysis.livePriceReaction.latestPrice !== null && (
                          <div className="font-mono text-[10px] text-neutral-600 dark:text-neutral-300">
                            {activeAnalysis.livePriceReaction.symbol}: {activeAnalysis.livePriceReaction.latestPrice}
                            {activeAnalysis.livePriceReaction.priceChangePct !== null
                              ? ` (${activeAnalysis.livePriceReaction.priceChangePct >= 0 ? "+" : ""}${activeAnalysis.livePriceReaction.priceChangePct}%)`
                              : ""}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Macro Interpretation & Expected Reaction */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                      Macro Interpretation &amp; Expected Market Reaction
                    </div>
                    <p className="text-xs sm:text-sm text-neutral-800 dark:text-neutral-200 leading-relaxed">
                      {activeAnalysis.overallInterpretation}
                    </p>
                    {activeAnalysis.expectedMarketReaction && (
                      <div className="text-xs text-neutral-600 dark:text-neutral-300 rounded-lg bg-neutral-50 dark:bg-dpx-elevated/60 px-3 py-2 border border-neutral-200 dark:border-dpx-border">
                        <strong>Expected Reaction:</strong> {activeAnalysis.expectedMarketReaction}
                        {activeAnalysis.spreadVolatilityNote ? ` · ${activeAnalysis.spreadVolatilityNote}` : ""}
                      </div>
                    )}
                    {activeAnalysis.revisedPreviousValue && (
                      <div className="text-[11px] text-amber-600 dark:text-amber-300 font-mono">
                        Prior figure revised from {activeAnalysis.previousValue || "N/A"} to {activeAnalysis.revisedPreviousValue}.
                        {activeAnalysis.surpriseAssessment?.revisionConflict ? " (Revision conflicts with headline surprise!)" : ""}
                      </div>
                    )}
                  </div>

                  {activeAnalysis.lockedForFree ? (
                    <div className="rounded-2xl border border-[#D6A63D]/35 bg-[#D6A63D]/8 p-6 text-center space-y-3">
                      <Lock className="w-6 h-6 mx-auto text-[#D6A63D]" />
                      <div className="text-sm font-bold text-neutral-950 dark:text-white">
                        Full Bullish/Bearish Instrument Breakdown &amp; Approved Signal Locked
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-300 max-w-md mx-auto">
                        Upgrade to DPX Premium to inspect affected currencies/commodities/crypto, key S/R levels, 15m/1h technical confluence, and approved 3-TP trade setups.
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigate("membership")}
                        className="px-4 py-2 rounded-xl bg-[#D6A63D] text-black text-xs font-bold cursor-pointer"
                      >
                        Unlock DPX Premium
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Side-by-Side Bullish vs Bearish Instruments & Scenarios */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/5 p-4 space-y-2.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            <TrendingUp className="w-4 h-4" />
                            Bullish Bias &amp; Scenario
                          </div>
                          <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                            {activeAnalysis.bullishScenario}
                          </p>
                          <div className="space-y-1.5 pt-1">
                            {activeAnalysis.bullishInstruments.map((inst, idx) => (
                              <div
                                key={`${inst.symbol}-${idx}`}
                                className="rounded-lg bg-white/80 dark:bg-black/40 px-2.5 py-2 text-xs"
                              >
                                <div className="flex items-center justify-between font-mono font-bold text-emerald-500">
                                  <span className="inline-flex items-center gap-1">
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                    {inst.symbol}
                                  </span>
                                  <span className="text-[10px] text-neutral-500">{inst.assetClass}</span>
                                </div>
                                <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5">
                                  {inst.rationale}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/5 p-4 space-y-2.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                            <TrendingDown className="w-4 h-4" />
                            Bearish Bias &amp; Scenario
                          </div>
                          <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                            {activeAnalysis.bearishScenario}
                          </p>
                          <div className="space-y-1.5 pt-1">
                            {activeAnalysis.bearishInstruments.map((inst, idx) => (
                              <div
                                key={`${inst.symbol}-${idx}`}
                                className="rounded-lg bg-white/80 dark:bg-black/40 px-2.5 py-2 text-xs"
                              >
                                <div className="flex items-center justify-between font-mono font-bold text-rose-500">
                                  <span className="inline-flex items-center gap-1">
                                    <ArrowDownRight className="w-3.5 h-3.5" />
                                    {inst.symbol}
                                  </span>
                                  <span className="text-[10px] text-neutral-500">{inst.assetClass}</span>
                                </div>
                                <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5">
                                  {inst.rationale}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Market Reasoning + Technical Confluence */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                        <div className="rounded-xl border border-neutral-200 dark:border-dpx-border p-3.5 space-y-1.5">
                          <div className="font-bold text-neutral-950 dark:text-white">
                            Macro Market Reasoning
                          </div>
                          <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {activeAnalysis.marketReasoning}
                          </p>
                        </div>
                        <div className="rounded-xl border border-neutral-200 dark:border-dpx-border p-3.5 space-y-1.5">
                          <div className="font-bold text-neutral-950 dark:text-white">
                            Live Technical Confluence (15m / 1h)
                          </div>
                          <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {activeAnalysis.technicalConfirmation}
                          </p>
                        </div>
                      </div>

                      {/* Support & Resistance + Invalidation */}
                      <div className="rounded-xl border border-neutral-200 dark:border-dpx-border p-3.5 space-y-2.5 text-xs">
                        {activeAnalysis.supportResistance.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {activeAnalysis.supportResistance.map((sr, i) => (
                              <div
                                key={`${sr.symbol}-${i}`}
                                className="rounded-lg bg-neutral-50 dark:bg-dpx-elevated px-3 py-2 font-mono"
                              >
                                <div className="font-bold text-neutral-950 dark:text-white">{sr.symbol}</div>
                                <div className="text-[11px] text-emerald-500">S: {sr.support}</div>
                                <div className="text-[11px] text-rose-500">R: {sr.resistance}</div>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="text-[11px] text-amber-600 dark:text-amber-300 flex items-start gap-1.5">
                          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            <strong>Setup Invalidation:</strong> {activeAnalysis.invalidationConditions}
                          </span>
                        </div>
                      </div>

                      {/* Linked Signal Card */}
                      {activeAnalysis.proposedSignal && (
                        <div className="rounded-2xl border border-dpx-teal/40 bg-dpx-teal/5 p-4 space-y-3">
                          {activeAnalysis.proposedSignal.direction === "NO TRADE" ||
                          activeAnalysis.proposedSignal.approvalStatus === "no_trade" ? (
                            <div className="space-y-1.5">
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 font-mono text-[11px] font-bold">
                                NO TRADE — INSUFFICIENT CONFIRMATION
                              </div>
                              <p className="text-xs text-neutral-700 dark:text-neutral-300">
                                {activeAnalysis.proposedSignal.economicRationale ||
                                  activeAnalysis.proposedSignal.invalidationConditions}
                              </p>
                            </div>
                          ) : activeAnalysis.proposedSignal.approvalStatus === "approved_published" ? (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-sm text-neutral-950 dark:text-white">
                                    {activeAnalysis.proposedSignal.symbol}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold ${
                                      activeAnalysis.proposedSignal.direction === "BUY"
                                        ? "bg-emerald-500/15 text-emerald-500"
                                        : "bg-rose-500/15 text-rose-500"
                                    }`}
                                  >
                                    {activeAnalysis.proposedSignal.direction}
                                  </span>
                                  <span className="text-xs font-mono text-neutral-500 uppercase">
                                    {activeAnalysis.proposedSignal.timeframe} ·{" "}
                                    {activeAnalysis.proposedSignal.estimatedDuration}
                                  </span>
                                  {activeAnalysis.proposedSignal.isLongTermSetup && (
                                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-bold">
                                      Long-Term Setup (&gt;4h)
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onNavigate("signals")}
                                  className="px-3 py-1 rounded-lg bg-dpx-teal text-black text-xs font-bold cursor-pointer"
                                >
                                  Open in Signals Centre
                                </button>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono text-xs tabular-nums">
                                <div className="p-2 rounded-lg bg-white dark:bg-dpx-surface border border-neutral-200 dark:border-dpx-border">
                                  <div className="text-[10px] text-neutral-500">ENTRY</div>
                                  <div className="font-bold">{activeAnalysis.proposedSignal.entryZone}</div>
                                </div>
                                <div className="p-2 rounded-lg bg-white dark:bg-dpx-surface border border-neutral-200 dark:border-dpx-border">
                                  <div className="text-[10px] text-neutral-500">STOP LOSS</div>
                                  <div className="font-bold text-rose-500">
                                    {activeAnalysis.proposedSignal.stopLoss}
                                  </div>
                                </div>
                                <div className="p-2 rounded-lg bg-white dark:bg-dpx-surface border border-neutral-200 dark:border-dpx-border">
                                  <div className="text-[10px] text-neutral-500">TP1</div>
                                  <div className="font-bold text-emerald-500">
                                    {activeAnalysis.proposedSignal.takeProfit1}
                                  </div>
                                </div>
                                <div className="p-2 rounded-lg bg-white dark:bg-dpx-surface border border-neutral-200 dark:border-dpx-border">
                                  <div className="text-[10px] text-neutral-500">TP2</div>
                                  <div className="font-bold text-emerald-500">
                                    {activeAnalysis.proposedSignal.takeProfit2}
                                  </div>
                                </div>
                                <div className="p-2 rounded-lg bg-white dark:bg-dpx-surface border border-neutral-200 dark:border-dpx-border">
                                  <div className="text-[10px] text-neutral-500">TP3</div>
                                  <div className="font-bold text-emerald-500">
                                    {activeAnalysis.proposedSignal.takeProfit3}
                                  </div>
                                </div>
                                <div className="p-2 rounded-lg bg-white dark:bg-dpx-surface border border-neutral-200 dark:border-dpx-border">
                                  <div className="text-[10px] text-neutral-500">R:R / CONF</div>
                                  <div className="font-bold">
                                    {activeAnalysis.proposedSignal.riskRewardRatio} ·{" "}
                                    {activeAnalysis.proposedSignal.confidenceScore}%
                                  </div>
                                </div>
                              </div>

                              <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                                <strong>Confidence Meaning:</strong>{" "}
                                {activeAnalysis.proposedSignal.confidenceMeaning} ·{" "}
                                <strong>Invalidation:</strong>{" "}
                                {activeAnalysis.proposedSignal.invalidationConditions}
                              </p>
                            </>
                          ) : (
                            <div className="text-xs text-neutral-600 dark:text-neutral-300">
                              A proposed setup for <strong>{activeAnalysis.proposedSignal.symbol}</strong> is currently{" "}
                              <span className="font-mono uppercase text-amber-500">
                                {activeAnalysis.proposedSignal.approvalStatus.replace(/_/g, " ")}
                              </span>{" "}
                              by DPX Risk &amp; Admin Desk. Educational market analysis is never financial advice.
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MARKET ALERTS & DELIVERY PREFERENCES */}
      {subTab === "alerts" && snapshot && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Economic &amp; News Alert Preferences
                </h2>
                <p className="text-[11px] text-neutral-500">
                  Choose which macro triggers and delivery channels alert your account.
                </p>
              </div>
              {prefsSaving && <Loader2 className="w-4 h-4 animate-spin text-dpx-teal" />}
            </div>

            <div className="space-y-2">
              {(
                [
                  { key: "cpiAlerts", label: "US & Major CPI Inflation Releases" },
                  { key: "nfpAlerts", label: "Non-Farm Payrolls (NFP) & Jobs Prints" },
                  { key: "fomcAlerts", label: "FOMC Policy Statements & Minutes" },
                  { key: "rateDecisionAlerts", label: "Central Bank Rate Decisions (Fed, ECB, BoE)" },
                  { key: "breakingNewsAlerts", label: "High-Impact Breaking Market News" },
                  { key: "aiAnalysisPublishedAlerts", label: "Admin-Published AI Macro Briefings" },
                  { key: "approvedSignalAlerts", label: "Admin-Approved Event Trade Signals" },
                  { key: "inAppEnabled", label: "In-App Real-Time Drawer & Toasts" },
                  { key: "browserPushEnabled", label: "Browser Push Notifications" },
                  { key: "emailEnabled", label: "Email Alerts (via Verified Account Email)" },
                ] as Array<{ key: keyof MarketAlertPreferencesView; label: string }>
              ).map((row) => {
                const checked = Boolean(snapshot.preferences[row.key]);
                return (
                  <label
                    key={row.key}
                    className="flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-xl hover:bg-neutral-50 dark:hover:bg-dpx-elevated/50 cursor-pointer"
                  >
                    <span className="text-xs text-neutral-800 dark:text-neutral-200">{row.label}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={prefsSaving}
                      onChange={(e) => void handleUpdatePref({ [row.key]: e.target.checked })}
                      className="w-4 h-4 accent-emerald-500 cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
              Recent Macro &amp; Breaking Alerts ({snapshot.recentEconomicAlerts.length})
            </h2>
            {snapshot.recentEconomicAlerts.length === 0 ? (
              <div className="py-10 text-center text-xs text-neutral-500">
                No breaking news or economic release alerts delivered yet.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                {snapshot.recentEconomicAlerts.map((al) => {
                  const ts = formatUtcAndLocal(al.createdAt);
                  return (
                    <div
                      key={al.id}
                      className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/50 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded bg-dpx-teal/15 text-dpx-teal font-bold uppercase">
                          {al.kind === "breaking_news" ? "Breaking News" : "Economic Alert"} ·{" "}
                          {al.symbol}
                        </span>
                        <span className="text-neutral-500">{ts.local}</span>
                      </div>
                      <div className="text-xs font-bold text-neutral-950 dark:text-white">{al.title}</div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        {al.message}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
