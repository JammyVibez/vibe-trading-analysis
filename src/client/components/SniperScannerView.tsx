import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import { apiRequest } from "../apiClient";

type SniperSetupCategory =
  | "sniper_entry"
  | "immediate_entry"
  | "upcoming_entry"
  | "short_profit"
  | "no_trade";

type SniperAssetGroup =
  | "metals"
  | "forex"
  | "indices"
  | "commodities"
  | "bonds"
  | "crypto";

type FillQualityStatus =
  | "pending_limit"
  | "filled"
  | "missed_ran_away"
  | "invalidated_before_fill"
  | "adverse_slippage";

interface WatchlistInstrument {
  symbol: string;
  label: string;
  group: SniperAssetGroup;
  tradingViewTicker: string;
  supportsBinance: boolean;
  supportsBybit: boolean;
}

interface TradingViewSnapshot {
  ticker: string;
  available: boolean;
  close: number | null;
  recommendScore: number | null;
  ratingLabel: string;
  rsi: number | null;
  adx: number | null;
  agreesWithDirection: boolean | null;
  note: string;
}

interface VenueSnapshot {
  venue: "binance" | "bybit";
  available: boolean;
  lastPrice: number | null;
  change24hPct: number | null;
  spreadBps: number | null;
}

interface CrossMarketAnchor {
  ticker: string;
  label: string;
  close: number | null;
  changePct: number | null;
  recommendScore: number | null;
  available: boolean;
}

interface BufferedStopResult {
  rawStopLoss: number | null;
  bufferedStopLoss: number | null;
  bufferDistance: number | null;
  bufferAtrMultiple: number;
  stopTightnessWarning: boolean;
  note: string;
}

interface RegimeFilterResult {
  regime: string;
  regimeLabel: string;
  sessionName: string;
  sessionQuality: "HIGH" | "MEDIUM" | "LOW" | "CLOSED";
  lowLiquiditySession: boolean;
  costToTargetRatioPct: number | null;
  adx: number | null;
  emaSlopePct: number | null;
  atrPct: number | null;
  allowedPlaybook: "trend_continuation" | "liquidity_sweep_only" | "stand_down";
  hardBlocked: boolean;
  blockReasons: string[];
  warnings: string[];
}

interface CrossMarketConfirmation {
  status: "supports" | "conflicts" | "neutral";
  score: number;
  summary: string;
  drivers: string[];
  anchorsAvailable: number;
}

interface NarrativeAudit {
  decoupled: true;
  lockHash: string;
  passed: boolean;
  violations: string[];
}

interface LookAheadAudit {
  passed: boolean;
  completedCandleOnly: boolean;
  noFutureBars: boolean;
  latestCompletedCandleIso: string | null;
  issues: string[];
}

interface NegativeConstraintEvaluation {
  matchedTags: string[];
  activeConstraints: string[];
  penaltyPoints: number;
  hardBlock: boolean;
}

interface SniperScannerItem {
  id: string;
  symbol: string;
  displayLabel: string;
  group: SniperAssetGroup;
  timeframe: string;
  scannedAt: string;
  category: SniperSetupCategory;
  categoryLabel: string;
  urgency: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  classificationReasons: string[];
  recommendedAction: string;
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  finalStatus: string;
  directionalConfidence: number;
  setupQuality: number;
  compositeScore: number;
  riskRewardRatio: number | null;
  lastPrice: number;
  entryZoneText: string;
  rawStopLoss?: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  invalidationLevel: number | null;
  distanceAtrMultiple: number | null;
  distancePips: number | null;
  selectedShortTermTargetPips: number | null;
  provider: string;
  tradingSession: string;
  ictSummary: {
    trend: string;
    latestEvent: string;
    currentZone: string;
    proposedZoneLocation: string | null;
    inOteZone: boolean;
    activeObs: number;
    activeFvgs: number;
    recentSweeps: string[];
    supportingConcepts: string[];
  };
  tradingView: TradingViewSnapshot | null;
  crossVenue: {
    binance: VenueSnapshot | null;
    bybit: VenueSnapshot | null;
    priceDeltaBps: number | null;
    dislocationWarning: string | null;
  } | null;
  mistakeGuardrailWarnings: string[];
  macroCautionActive: boolean;
  macroCautionReason: string | null;
  aiReasoning: string;
  adminAlertDispatched: boolean;
  adminRecipientsCount: number;
  chartSvgDataUrl?: string;
  stopBuffer?: BufferedStopResult;
  regimeFilter?: RegimeFilterResult;
  crossMarket?: CrossMarketConfirmation;
  negativeConstraints?: NegativeConstraintEvaluation;
  narrativeAudit?: NarrativeAudit;
  lookAheadAudit?: LookAheadAudit;
  trackedFillId?: string | null;
}

interface SniperAutoScanConfig {
  enabled: boolean;
  intervalMinutes: 3 | 4 | 5;
  timeframe: string;
  symbols: string[];
  dispatchAdminAlerts: boolean;
  includeAiReasoning: boolean;
  lastAutoRunAt: string | null;
  nextAutoRunAt: string | null;
  lastAutoRunStatus: "idle" | "running" | "ok" | "error";
  lastAutoRunError: string | null;
  totalAutoRuns: number;
}

interface FillRecord {
  id: string;
  symbol: string;
  timeframe: string;
  category: string;
  action: "BUY" | "SELL";
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  recordedAt: string;
  status: FillQualityStatus;
  lastCheckedPrice: number | null;
  slippagePips: number | null;
  outcomeNote: string;
}

interface FillQualitySummary {
  totalTracked: number;
  pending: number;
  filled: number;
  missedRanAway: number;
  invalidatedBeforeFill: number;
  adverseSlippage: number;
  resolvedCount: number;
  fillRatePct: number | null;
  missRatePct: number | null;
  avgSlippagePips: number | null;
  warning: string | null;
}

interface SampleGate {
  closedTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  tier: "INSUFFICIENT_SAMPLE" | "DEVELOPING" | "STATISTICALLY_MEANINGFUL";
  minRequiredForClaim: number;
  progressPct: number;
  rawWinRatePct: number | null;
  wilsonLowPct: number | null;
  wilsonHighPct: number | null;
  suppressWinRateClaim: boolean;
  label: string;
  guidance: string;
}

interface MistakeTagDef {
  tag: string;
  label: string;
  description: string;
  defaultConstraint: string;
  severity: "hard" | "caution";
}

interface SniperScanRun {
  id: string;
  scannedAt: string;
  timeframe: string;
  symbolsScanned: number;
  durationMs: number;
  triggeredByName: string;
  triggerSource?: "manual" | "auto";
  adminOnlyGuaranteed: true;
  adminRecipientCount: number;
  alertsDispatchedCount: number;
  fillUpdatesCount?: number;
  sourceHealth: {
    tradingView: { ok: boolean; latencyMs: number; tickersLoaded: number; error?: string };
    binance: { ok: boolean; latencyMs: number; tickersLoaded: number; error?: string };
    bybit: { ok: boolean; latencyMs: number; tickersLoaded: number; error?: string };
  };
  counts: Record<SniperSetupCategory, number>;
  items: SniperScannerItem[];
  errors: Array<{ symbol: string; error: string }>;
}

interface OnlineBrief {
  symbol: string;
  generatedAt: string;
  usedWebSearch: boolean;
  providerLabel: string;
  summary: string;
  keyDrivers: string[];
  riskEvents: string[];
  institutionalTakeaway: string;
  sources: Array<{ title: string; uri: string }>;
}

interface SniperOverviewResponse {
  watchlist: WatchlistInstrument[];
  latestRun: SniperScanRun | null;
  latestOnlineBriefs: Record<string, OnlineBrief>;
  crossMarketAnchors: CrossMarketAnchor[];
  fillQualitySummary: FillQualitySummary;
  recentFillRecords: FillRecord[];
  sampleGate: SampleGate;
  structuredMistakeTags: MistakeTagDef[];
  autoScanConfig: SniperAutoScanConfig;
  memoryCounts: { total: number; mistakes: number; winners: number; insights: number };
  adminOnlyRecipientsCount: number;
}

export interface SniperScannerViewProps {
  onFlashNotice?: (msg: string) => void;
  onReportError?: (msg: string) => void;
  onRefreshMemories?: () => Promise<void> | void;
}

function fmtPrice(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 10) return val.toFixed(3);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

function categoryStyle(cat: SniperSetupCategory): string {
  switch (cat) {
    case "sniper_entry":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40";
    case "immediate_entry":
      return "bg-dpx-teal/15 text-[#0A7E74] dark:text-dpx-teal border-dpx-teal/40";
    case "short_profit":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40";
    case "upcoming_entry":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40";
    default:
      return "bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 border-neutral-500/30";
  }
}

function fillStatusBadge(status: FillQualityStatus): { label: string; cls: string } {
  switch (status) {
    case "filled":
      return { label: "Filled", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" };
    case "missed_ran_away":
      return { label: "Missed", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" };
    case "invalidated_before_fill":
      return { label: "Invalidated", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300" };
    case "adverse_slippage":
      return { label: "Slippage", cls: "bg-orange-500/15 text-orange-700 dark:text-orange-300" };
    default:
      return { label: "Pending", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" };
  }
}

function tvTone(rating: string): string {
  if (rating === "Strong Buy" || rating === "Buy") {
    return "text-emerald-600 dark:text-emerald-400";
  }
  if (rating === "Strong Sell" || rating === "Sell") {
    return "text-rose-600 dark:text-rose-400";
  }
  return "text-neutral-500 dark:text-neutral-400";
}

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function formatCountdown(nextIso: string | null, nowMs: number): string {
  if (!nextIso) return "—";
  const diffSec = Math.max(0, Math.round((Date.parse(nextIso) - nowMs) / 1000));
  if (diffSec === 0) return "Due now…";
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const TIMEFRAMES = ["5m", "15m", "30m", "1h", "4h"];
const AUTO_INTERVALS: Array<3 | 4 | 5> = [3, 4, 5];
const CATEGORY_FILTERS: Array<{ id: "all" | SniperSetupCategory; label: string }> = [
  { id: "all", label: "All Setups" },
  { id: "sniper_entry", label: "Sniper Entry" },
  { id: "immediate_entry", label: "Immediate" },
  { id: "short_profit", label: "Short Profit (10–70p)" },
  { id: "upcoming_entry", label: "Upcoming" },
  { id: "no_trade", label: "Blocked / No Trade" },
];

export const SniperScannerView: React.FC<SniperScannerViewProps> = ({
  onFlashNotice,
  onReportError,
  onRefreshMemories,
}) => {
  const [overview, setOverview] = useState<SniperOverviewResponse | null>(() => {
    try {
      const raw = window.localStorage.getItem("dpx_sniper_overview_cache_v1");
      return raw ? (JSON.parse(raw) as SniperOverviewResponse) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => {
    try {
      return !window.localStorage.getItem("dpx_sniper_overview_cache_v1");
    } catch {
      return true;
    }
  });
  const [scanning, setScanning] = useState(false);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [timeframe, setTimeframe] = useState("15m");
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([]);
  const [dispatchAlerts, setDispatchAlerts] = useState(true);
  const [filterCat, setFilterCat] = useState<"all" | SniperSetupCategory>("all");
  const [activeBriefSymbol, setActiveBriefSymbol] = useState<string | null>(null);
  const [briefLoadingSymbol, setBriefLoadingSymbol] = useState<string | null>(null);
  const [expandedChartId, setExpandedChartId] = useState<string | null>(null);
  const [updatingFillId, setUpdatingFillId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Structured mistake / lesson modal
  const [lessonSymbol, setLessonSymbol] = useState<string | null>(null);
  const [lessonCategory, setLessonCategory] = useState<
    "mistake_lesson" | "winning_pattern" | "market_insight"
  >("mistake_lesson");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonBody, setLessonBody] = useState("");
  const [lessonTag, setLessonTag] = useState("stop_hunt_tight_sl");
  const [savingLesson, setSavingLesson] = useState(false);

  const hasOverviewRef = useRef(Boolean(overview));
  useEffect(() => {
    hasOverviewRef.current = Boolean(overview);
  }, [overview]);

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiRequest<SniperOverviewResponse>("/api/admin/sniper-scanner/overview");
      setOverview(data);
      hasOverviewRef.current = true;
      try {
        // Slim SVGs so cache stays fast & under quota
        const slim = data.latestRun
          ? {
              ...data,
              latestRun: {
                ...data.latestRun,
                items: data.latestRun.items.map((it) => ({ ...it, chartSvgDataUrl: undefined })),
              },
            }
          : data;
        window.localStorage.setItem("dpx_sniper_overview_cache_v1", JSON.stringify(slim));
      } catch {
        // ignore storage quota errors
      }
      setSelectedSymbols((prev) =>
        prev.length > 0
          ? prev
          : data.autoScanConfig?.symbols?.length
            ? data.autoScanConfig.symbols
            : (data.watchlist || []).map((w) => w.symbol)
      );
      if (data.autoScanConfig?.timeframe) {
        setTimeframe(data.autoScanConfig.timeframe);
      }
      if (typeof data.autoScanConfig?.dispatchAdminAlerts === "boolean") {
        setDispatchAlerts(data.autoScanConfig.dispatchAdminAlerts);
      }
    } catch (err) {
      if (!hasOverviewRef.current) {
        onReportError?.(err instanceof Error ? err.message : "Failed to load Sniper Scanner.");
      }
    } finally {
      setLoading(false);
    }
  }, [onReportError]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Live countdown ticker when auto-scan is enabled
  useEffect(() => {
    if (!overview?.autoScanConfig?.enabled) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [overview?.autoScanConfig?.enabled]);

  // Silently poll overview every 30s while auto-scan is active so new results appear live
  useEffect(() => {
    if (!overview?.autoScanConfig?.enabled) return;
    const poll = setInterval(() => {
      void apiRequest<SniperOverviewResponse>("/api/admin/sniper-scanner/overview")
        .then((data) => setOverview(data))
        .catch(() => {});
    }, 30_000);
    return () => clearInterval(poll);
  }, [overview?.autoScanConfig?.enabled]);

  const toggleSymbol = (sym: string) => {
    setSelectedSymbols((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  const handleToggleAutoScan = async (nextEnabled: boolean, overrideInterval?: 3 | 4 | 5) => {
    if (!overview) return;
    if (nextEnabled && selectedSymbols.length === 0) {
      onReportError?.("Select at least one instrument before turning Auto-Scan ON.");
      return;
    }
    const intervalMinutes = overrideInterval ?? overview.autoScanConfig.intervalMinutes;
    setTogglingAuto(true);
    try {
      const res = await apiRequest<{
        autoScanConfig: SniperAutoScanConfig;
        overview: SniperOverviewResponse;
      }>("/api/admin/sniper-scanner/auto-scan", "PUT", {
        enabled: nextEnabled,
        intervalMinutes,
        timeframe,
        symbols: selectedSymbols.length > 0 ? selectedSymbols : overview.watchlist.map((w) => w.symbol),
        dispatchAdminAlerts: dispatchAlerts,
      });
      setOverview(res.overview);
      onFlashNotice?.(
        nextEnabled
          ? `Auto-Scan turned ON — scanning every ${res.autoScanConfig.intervalMinutes} minutes (Admin-only alerts).`
          : "Auto-Scan turned OFF."
      );
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Could not update Auto-Scan toggle.");
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleRunScan = async () => {
    if (selectedSymbols.length === 0) {
      onReportError?.("Select at least one instrument to scan.");
      return;
    }
    setScanning(true);
    try {
      const res = await apiRequest<{ run: SniperScanRun; overview: SniperOverviewResponse }>(
        "/api/admin/sniper-scanner/scan",
        "POST",
        {
          symbols: selectedSymbols,
          timeframe,
          dispatchAdminAlerts: dispatchAlerts,
          includeAiReasoning: true,
        }
      );
      setOverview(res.overview);
      onFlashNotice?.(
        `Scan complete: ${res.run.symbolsScanned} pairs analyzed (${res.run.fillUpdatesCount ?? 0} fill update(s)). ${res.run.alertsDispatchedCount} alert(s) sent strictly to Admin accounts.`
      );
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Sniper scan failed.");
    } finally {
      setScanning(false);
    }
  };

  const handleUpdateFillStatus = async (recordId: string, status: FillQualityStatus) => {
    setUpdatingFillId(recordId);
    try {
      const res = await apiRequest<{ record: FillRecord; summary: FillQualitySummary }>(
        "/api/admin/sniper-scanner/fill-status",
        "POST",
        { recordId, status }
      );
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              fillQualitySummary: res.summary,
              recentFillRecords: prev.recentFillRecords.map((r) =>
                r.id === recordId ? res.record : r
              ),
            }
          : prev
      );
      onFlashNotice?.(`Fill status updated to ${status.replace(/_/g, " ")}.`);
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Could not update fill status.");
    } finally {
      setUpdatingFillId(null);
    }
  };

  const handleRunOnlineBrief = async (symbol: string) => {
    setBriefLoadingSymbol(symbol);
    setActiveBriefSymbol(symbol);
    try {
      const res = await apiRequest<{ brief: OnlineBrief }>(
        "/api/admin/sniper-scanner/online-brief",
        "POST",
        { symbol, timeframe }
      );
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              latestOnlineBriefs: {
                ...prev.latestOnlineBriefs,
                [symbol]: res.brief,
              },
            }
          : prev
      );
      onFlashNotice?.(
        `Online macro research updated for ${symbol}${res.brief.usedWebSearch ? " (web-grounded)" : ""}.`
      );
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Online research failed.");
    } finally {
      setBriefLoadingSymbol(null);
    }
  };

  const openLessonModal = (item: SniperScannerItem) => {
    const defaultTag = item.macroCautionActive
      ? "news_spike"
      : item.regimeFilter?.hardBlocked
        ? "regime_mismatch"
        : item.crossMarket?.status === "conflicts"
          ? "cross_market_divergence"
          : item.stopBuffer?.stopTightnessWarning
            ? "stop_hunt_tight_sl"
            : "chased_entry";
    const def = overview?.structuredMistakeTags?.find((t) => t.tag === defaultTag);
    setLessonSymbol(item.symbol);
    setLessonCategory("mistake_lesson");
    setLessonTitle(`${item.symbol} ${item.timeframe.toUpperCase()} — ${def?.label || "Trade Lesson"}`);
    setLessonBody(def?.defaultConstraint || "");
    setLessonTag(defaultTag);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonSymbol || !lessonTitle.trim() || !lessonBody.trim()) return;
    setSavingLesson(true);
    try {
      await apiRequest("/api/admin/sniper-scanner/save-lesson", "POST", {
        symbol: lessonSymbol,
        timeframe,
        category: lessonCategory,
        title: lessonTitle.trim(),
        lesson: lessonBody.trim(),
        mistakeTag: lessonCategory === "mistake_lesson" ? lessonTag : undefined,
        importance: 5,
      });
      setLessonSymbol(null);
      await loadOverview();
      await onRefreshMemories?.();
      onFlashNotice?.(
        `Saved structured rule (#${lessonTag}) for ${lessonSymbol} into AI negative-constraint memory.`
      );
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Could not save lesson.");
    } finally {
      setSavingLesson(false);
    }
  };

  const latestRun = overview?.latestRun ?? null;
  const autoCfg = overview?.autoScanConfig;
  const filteredItems = useMemo(() => {
    const items = latestRun?.items ?? [];
    if (filterCat === "all") return items;
    return items.filter((i) => i.category === filterCat);
  }, [latestRun, filterCat]);

  const activeBrief = activeBriefSymbol
    ? overview?.latestOnlineBriefs?.[activeBriefSymbol] ?? null
    : null;

  if (loading) {
    return (
      <div className="min-h-[260px] flex flex-col items-center justify-center gap-2 text-xs text-neutral-500">
        <Loader2 className="w-5 h-5 animate-spin text-dpx-teal" />
        <span>Loading Admin-Only Sniper Scanner…</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Auto-Scan Toggle Control Bar */}
      <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 space-y-4 shadow-[0_2px_10px_rgba(13,16,22,0.03)] dark:shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-dpx-teal/15 text-[#0A7E74] dark:text-dpx-teal text-[11px] font-bold">
                <Crosshair className="w-3.5 h-3.5" />
                Institutional Sniper Scanner
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                <Lock className="w-3 h-3" />
                Admin-Only · {overview?.adminOnlyRecipientsCount ?? 0} Exec Recipient(s)
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-display font-bold text-neutral-950 dark:text-white">
              Binance, Bybit &amp; TradingView Multi-Source Scanner
            </h2>
            <p className="text-xs text-neutral-600 dark:text-dpx-muted max-w-3xl">
              Deterministic math locked separately from narrative, hard regime/session/cost gates, ATR sweep-buffered stops, fill-quality tracking, structured mistake constraints, live DXY/US10Y/TLT/SPX/VIX macro confirmation, and look-ahead / sample-size protection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              aria-label="Scanner timeframe"
              className="min-h-[38px] px-3 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-xs font-semibold text-neutral-900 dark:text-white"
            >
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf.toUpperCase()}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 min-h-[38px] px-3 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-xs font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer">
              <input
                type="checkbox"
                checked={dispatchAlerts}
                onChange={(e) => setDispatchAlerts(e.target.checked)}
                className="accent-[#17C6B8]"
              />
              Alert Admins Only
            </label>

            <button
              type="button"
              onClick={() => void handleRunScan()}
              disabled={scanning}
              className="min-h-[38px] px-4 rounded-lg bg-[#0A7E74] dark:bg-dpx-teal text-white dark:text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-60 transition"
            >
              {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              {scanning ? "Scanning…" : "Scan Now"}
            </button>
          </div>
        </div>

        {/* Dedicated 3–5 Minute Auto-Scan Toggle Panel */}
        {autoCfg && (
          <div
            className={`rounded-xl border p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 transition ${
              autoCfg.enabled
                ? "border-emerald-500/45 bg-emerald-500/8 dark:bg-emerald-500/10"
                : "border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card"
            }`}
          >
            <div className="flex items-start sm:items-center gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={autoCfg.enabled}
                aria-label="Toggle Sniper Scanner Auto-Scan"
                disabled={togglingAuto}
                onClick={() => void handleToggleAutoScan(!autoCfg.enabled)}
                className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-60 ${
                  autoCfg.enabled ? "bg-emerald-500" : "bg-neutral-300 dark:bg-neutral-700"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    autoCfg.enabled ? "translate-x-6" : "translate-x-0.5"
                  }`}
                />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-neutral-950 dark:text-white">
                  <Power className={`w-3.5 h-3.5 ${autoCfg.enabled ? "text-emerald-600 dark:text-emerald-400" : "text-neutral-500"}`} />
                  <span>Auto-Scan: {autoCfg.enabled ? `ON (every ${autoCfg.intervalMinutes} min)` : "OFF"}</span>
                  {autoCfg.enabled && (
                    <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                      Next: {formatCountdown(autoCfg.nextAutoRunAt, nowMs)}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5">
                  {autoCfg.enabled
                    ? `Scans ${autoCfg.symbols.length} selected pairs every ${autoCfg.intervalMinutes}m and sends alerts to Admin accounts only. (${autoCfg.totalAutoRuns} auto run(s) completed)`
                    : "Turn ON to automatically scan every 3, 4, or 5 minutes in the background (Admin-only alerts)."}
                  {autoCfg.lastAutoRunError && (
                    <span className="text-rose-600 dark:text-rose-400 ml-1">Last error: {autoCfg.lastAutoRunError}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-semibold text-neutral-500 mr-1">Interval:</span>
              {AUTO_INTERVALS.map((m) => {
                const active = autoCfg.intervalMinutes === m;
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={togglingAuto}
                    onClick={() => void handleToggleAutoScan(autoCfg.enabled, m)}
                    className={`min-h-[30px] px-2.5 rounded-md border text-xs font-bold cursor-pointer transition ${
                      active
                        ? "bg-neutral-950 dark:bg-white text-white dark:text-black border-transparent"
                        : "border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface text-neutral-700 dark:text-neutral-300 hover:border-dpx-teal"
                    }`}
                  >
                    {m}m
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Source Health, Sample Gate & Fill Quality Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-neutral-200 dark:border-dpx-border">
          <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Live Feeds</div>
            <div className="text-xs font-bold mt-0.5 text-neutral-900 dark:text-white">
              {latestRun
                ? `TV ${latestRun.sourceHealth.tradingView.ok ? "OK" : "Down"} · BN ${latestRun.sourceHealth.binance.ok ? "OK" : "Down"} · BB ${latestRun.sourceHealth.bybit.ok ? "OK" : "Down"}`
                : "TV · Binance · Bybit Ready"}
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Sample Gate (Min 30)</div>
            <div className="text-xs font-bold mt-0.5 text-neutral-900 dark:text-white">
              {overview?.sampleGate.label ?? "Preliminary (0/30)"}
            </div>
            <div className="mt-1 h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  overview?.sampleGate.tier === "INSUFFICIENT_SAMPLE" ? "bg-amber-500" : "bg-emerald-500"
                }`}
                style={{ width: `${overview?.sampleGate.progressPct ?? 0}%` }}
              />
            </div>
            {overview?.sampleGate && !overview.sampleGate.suppressWinRateClaim && overview.sampleGate.wilsonLowPct !== null && (
              <div className="text-[10px] text-neutral-500 mt-0.5 tabular-nums">
                95% Wilson CI: {overview.sampleGate.wilsonLowPct}%–{overview.sampleGate.wilsonHighPct}%
              </div>
            )}
          </div>

          <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Fill Quality</div>
            <div className="text-xs font-bold mt-0.5 text-neutral-900 dark:text-white tabular-nums">
              {overview?.fillQualitySummary.fillRatePct !== null && overview?.fillQualitySummary.fillRatePct !== undefined
                ? `${overview.fillQualitySummary.fillRatePct}% filled · ${overview.fillQualitySummary.missedRanAway} missed`
                : `${overview?.fillQualitySummary.pending ?? 0} pending · ${overview?.fillQualitySummary.totalTracked ?? 0} tracked`}
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Negative-Constraint Memory</div>
            <div className="text-xs font-bold mt-0.5 text-neutral-900 dark:text-white">
              {overview?.memoryCounts.mistakes ?? 0} guardrails · {overview?.memoryCounts.winners ?? 0} patterns
            </div>
          </div>
        </div>

        {/* Live Cross-Market Macro Anchors */}
        {overview?.crossMarketAnchors && overview.crossMarketAnchors.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-neutral-200 dark:border-dpx-border">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
              <Activity className="w-3 h-3 text-dpx-teal" />
              Live Cross-Market Macro Anchors (Confirmation Layer)
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {overview.crossMarketAnchors.map((a) => {
                const pos = (a.changePct ?? 0) > 0;
                const neg = (a.changePct ?? 0) < 0;
                return (
                  <div
                    key={a.ticker}
                    className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card px-2.5 py-1.5 text-[11px] font-mono tabular-nums"
                  >
                    <div className="font-sans font-bold text-neutral-900 dark:text-white">{a.label}</div>
                    <div className="text-neutral-600 dark:text-neutral-300">{fmtPrice(a.close)}</div>
                    <div
                      className={`text-[10px] font-semibold ${
                        pos
                          ? "text-emerald-600 dark:text-emerald-400"
                          : neg
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-neutral-500"
                      }`}
                    >
                      {a.changePct !== null ? `${pos ? "+" : ""}${a.changePct.toFixed(2)}%` : "—"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Small-Sample / Fill Warning Notice */}
        {(overview?.sampleGate.suppressWinRateClaim || overview?.fillQualitySummary.warning) && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex flex-wrap items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>
              {overview?.sampleGate.guidance}
              {overview?.fillQualitySummary.warning ? ` · ${overview.fillQualitySummary.warning}` : ""}
            </span>
          </div>
        )}

        {/* Selectable Multi-Asset Basket */}
        <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-dpx-border">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-neutral-700 dark:text-neutral-300">
              Scan Basket ({selectedSymbols.length}/{overview?.watchlist.length ?? 0} selected)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSymbols((overview?.watchlist ?? []).map((w) => w.symbol))}
                className="font-semibold text-[#0A7E74] dark:text-dpx-teal hover:underline cursor-pointer"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedSymbols([])}
                className="font-semibold text-neutral-500 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(overview?.watchlist ?? []).map((w) => {
              const active = selectedSymbols.includes(w.symbol);
              return (
                <button
                  key={w.symbol}
                  type="button"
                  onClick={() => toggleSymbol(w.symbol)}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition ${
                    active
                      ? "bg-[#0A7E74] dark:bg-dpx-teal text-white dark:text-black border-transparent"
                      : "border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-neutral-600 dark:text-neutral-400 hover:border-dpx-teal"
                  }`}
                >
                  {w.symbol}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Category Filter Strip */}
      {latestRun && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_FILTERS.map((f) => {
              const count =
                f.id === "all" ? latestRun.items.length : latestRun.counts[f.id] ?? 0;
              const active = filterCat === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterCat(f.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                    active
                      ? "bg-neutral-950 dark:bg-white text-white dark:text-black border-transparent"
                      : "border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface text-neutral-700 dark:text-neutral-300 hover:border-dpx-teal"
                  }`}
                >
                  {f.label} <span className="opacity-70 tabular-nums ml-1">{count}</span>
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-neutral-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Last {latestRun.triggerSource === "auto" ? "auto" : "manual"} scan{" "}
            {new Date(latestRun.scannedAt).toLocaleTimeString()} · {latestRun.alertsDispatchedCount} admin alert(s)
          </div>
        </div>
      )}

      {/* Results Grid */}
      {!latestRun ? (
        <div className="rounded-xl border border-dashed border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface p-10 text-center space-y-2">
          <Crosshair className="w-7 h-7 mx-auto text-dpx-teal" />
          <div className="text-sm font-bold text-neutral-900 dark:text-white">
            Ready to scan Binance, Bybit &amp; TradingView
          </div>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Click <strong>Scan Now</strong> or toggle <strong>Auto-Scan ON</strong> (3–5 min) to monitor Gold, Silver, EURUSD, GBPUSD, NAS100, US30, Commodities, Bonds, and Crypto for admin-only setups.
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-8 text-center text-xs text-neutral-500">
          No setups matched this filter in the latest scan. Try <strong>All Setups</strong> or re-scan another timeframe.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredItems.map((item) => {
            const up = item.action === "BUY" || (item.action === "NO TRADE" && item.bias === "Bullish");
            const hasBrief = Boolean(overview?.latestOnlineBriefs?.[item.symbol]);
            const regime = item.regimeFilter;
            const buffer = item.stopBuffer;
            const cm = item.crossMarket;
            const audit = item.narrativeAudit;
            const la = item.lookAheadAudit;

            return (
              <div
                key={item.id}
                className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3 shadow-[0_2px_10px_rgba(13,16,22,0.03)] dark:shadow-none"
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-display font-bold text-neutral-950 dark:text-white">
                        {item.symbol}
                      </span>
                      <span className="text-[11px] font-mono text-neutral-500">
                        {item.timeframe.toUpperCase()} · {fmtPrice(item.lastPrice)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${categoryStyle(item.category)}`}>
                        {item.categoryLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {item.displayLabel} · {item.provider} · {item.tradingSession}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        item.action === "NO TRADE"
                          ? "text-neutral-500"
                          : up
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {item.action === "BUY" ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : item.action === "SELL" ? (
                        <TrendingDown className="w-3.5 h-3.5" />
                      ) : null}
                      {item.action}
                    </div>
                    <div className="text-[10px] text-neutral-500 tabular-nums">
                      Dir {item.directionalConfidence} · Setup {item.setupQuality}
                    </div>
                  </div>
                </div>

                {/* Price Levels with Buffered SL */}
                <div className="grid grid-cols-4 gap-2 text-xs rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card p-2.5 font-mono tabular-nums">
                  <div className="min-w-0">
                    <div className="text-[10px] font-sans text-neutral-500">Entry</div>
                    <div className="font-semibold text-neutral-900 dark:text-white truncate">{item.entryZoneText}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500">
                      Buffered SL {buffer?.bufferAtrMultiple ? `(+${buffer.bufferAtrMultiple}×ATR)` : ""}
                    </div>
                    <div className="font-semibold text-rose-600 dark:text-rose-400">{fmtPrice(item.stopLoss)}</div>
                    {buffer?.rawStopLoss !== null &&
                      buffer?.rawStopLoss !== undefined &&
                      buffer.rawStopLoss !== item.stopLoss && (
                        <div className="text-[9px] text-neutral-500">Raw: {fmtPrice(buffer.rawStopLoss)}</div>
                      )}
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500">TP1</div>
                    <div className="font-semibold text-emerald-600 dark:text-emerald-400">{fmtPrice(item.takeProfit1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500">R:R</div>
                    <div className="font-semibold text-neutral-900 dark:text-white">
                      {item.riskRewardRatio ? `1:${item.riskRewardRatio.toFixed(1)}` : "—"}
                    </div>
                  </div>
                </div>

                {/* Regime / Session / Cross-Market / ICT Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-neutral-200 dark:border-dpx-border p-2.5 space-y-1">
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1">
                      <Zap className="w-3 h-3 text-dpx-teal" />
                      Regime &amp; Session Filter
                    </div>
                    {regime ? (
                      <>
                        <div className="text-neutral-600 dark:text-neutral-400">
                          <strong>{regime.regimeLabel}</strong> · Session:{" "}
                          <strong
                            className={
                              regime.sessionQuality === "HIGH"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : regime.sessionQuality === "LOW" || regime.sessionQuality === "CLOSED"
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-amber-600 dark:text-amber-400"
                            }
                          >
                            {regime.sessionQuality}
                          </strong>
                        </div>
                        <div className="text-neutral-600 dark:text-neutral-400">
                          Playbook: <strong>{regime.allowedPlaybook.replace(/_/g, " ")}</strong>
                          {regime.costToTargetRatioPct !== null ? ` · Cost ${regime.costToTargetRatioPct}%` : ""}
                        </div>
                      </>
                    ) : (
                      <div className="text-neutral-500">HTF: {item.htfBias} · {item.ictSummary.latestEvent}</div>
                    )}
                  </div>

                  <div className="rounded-lg border border-neutral-200 dark:border-dpx-border p-2.5 space-y-1">
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1">
                      <Globe className="w-3 h-3 text-dpx-teal" />
                      TV, Cross-Venue &amp; Macro
                    </div>
                    {item.tradingView && (
                      <div className="text-neutral-600 dark:text-neutral-400">
                        TV:{" "}
                        <strong className={tvTone(item.tradingView.ratingLabel)}>
                          {item.tradingView.ratingLabel}
                        </strong>
                        {item.tradingView.adx !== null ? ` · ADX ${item.tradingView.adx.toFixed(0)}` : ""}
                        {cm && cm.anchorsAvailable > 0 && (
                          <span
                            className={`ml-1.5 font-semibold ${
                              cm.status === "supports"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : cm.status === "conflicts"
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-neutral-500"
                            }`}
                          >
                            · Macro {cm.status}
                          </span>
                        )}
                      </div>
                    )}
                    {item.crossVenue && (
                      <div className="text-neutral-600 dark:text-neutral-400 tabular-nums">
                        BN {fmtPrice(item.crossVenue.binance?.lastPrice)} vs BB{" "}
                        {fmtPrice(item.crossVenue.bybit?.lastPrice)}
                        {item.crossVenue.priceDeltaBps !== null ? ` (Δ${item.crossVenue.priceDeltaBps}bps)` : ""}
                      </div>
                    )}
                    {!item.crossVenue && cm && cm.drivers[0] && (
                      <div className="text-neutral-500 truncate">{cm.drivers[0]}</div>
                    )}
                  </div>
                </div>

                {/* Hard Filter Block Banner */}
                {regime?.hardBlocked && (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2 text-[11px] text-rose-700 dark:text-rose-300 space-y-0.5">
                    <div className="font-bold">Hard Filter Block Active:</div>
                    {regime.blockReasons.map((r, i) => (
                      <div key={i}>• {r}</div>
                    ))}
                  </div>
                )}

                {/* Mistake Guardrail & Macro Alerts */}
                {(item.mistakeGuardrailWarnings.length > 0 || item.macroCautionActive) && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1 text-[11px] text-amber-800 dark:text-amber-200">
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Structured Mistake &amp; Risk Guardrails
                    </div>
                    {item.macroCautionActive && (
                      <div>{item.macroCautionReason || "High-impact macro event window active."}</div>
                    )}
                    {item.mistakeGuardrailWarnings.map((w, idx) => (
                      <div key={idx}>{w}</div>
                    ))}
                  </div>
                )}

                {/* Decoupled Math & Look-Ahead Verification Strip */}
                {(audit || la) && (
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-neutral-500">
                    {audit && (
                      <span
                        className={`inline-flex items-center gap-1 ${
                          audit.passed ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        <Lock className="w-3 h-3" />
                        Math Locked #{audit.lockHash} {audit.passed ? "· Narrative verified" : `· ${audit.violations.length} override(s)`}
                      </span>
                    )}
                    {la && (
                      <span className={la.completedCandleOnly ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                        · {la.completedCandleOnly ? "Completed candle verified" : "Forming bar caution"}
                      </span>
                    )}
                  </div>
                )}

                <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  {item.aiReasoning}
                </p>

                {/* Expandable Chart SVG */}
                {expandedChartId === item.id && item.chartSvgDataUrl && (
                  <div className="rounded-lg border border-neutral-200 dark:border-dpx-border overflow-hidden bg-[#0D1015]">
                    <img
                      src={item.chartSvgDataUrl}
                      alt={`${item.symbol} annotated ICT analysis chart`}
                      className="w-full h-auto"
                    />
                  </div>
                )}

                {/* Actions */}
                <div className="pt-2 border-t border-neutral-200 dark:border-dpx-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleRunOnlineBrief(item.symbol)}
                      disabled={briefLoadingSymbol === item.symbol}
                      className="min-h-[30px] px-2.5 rounded-md border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-neutral-800 dark:text-neutral-200 font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-dpx-teal"
                    >
                      {briefLoadingSymbol === item.symbol ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3 text-dpx-teal" />
                      )}
                      {hasBrief ? "Refresh Brief" : "Web Research"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openLessonModal(item)}
                      className="min-h-[30px] px-2.5 rounded-md border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-neutral-800 dark:text-neutral-200 font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-dpx-teal"
                    >
                      <BookOpenCheck className="w-3 h-3 text-dpx-teal" />
                      Tag Mistake / Lesson
                    </button>
                    {item.chartSvgDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedChartId((cur) => (cur === item.id ? null : item.id))
                        }
                        className="min-h-[30px] px-2.5 rounded-md border border-neutral-200 dark:border-dpx-border text-neutral-700 dark:text-neutral-300 font-semibold cursor-pointer hover:border-dpx-teal"
                      >
                        {expandedChartId === item.id ? "Hide Chart" : "Show Chart"}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-semibold">
                    {item.adminAlertDispatched ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        Sent to {item.adminRecipientsCount} admin(s)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-neutral-500">
                        <ShieldCheck className="w-3 h-3" />
                        Admin-only
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Fill-Quality Tracker Panel */}
      {overview && overview.recentFillRecords.length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Fill-Quality &amp; Adverse-Selection Tracker
              </h3>
              <p className="text-[11px] text-neutral-500">
                Tracks whether limit entry zones actually filled, ran away without filling, or invalidated prior to confirmation.
              </p>
            </div>
            <div className="text-[11px] font-mono text-neutral-600 dark:text-neutral-300 tabular-nums">
              Filled: {overview.fillQualitySummary.filled} · Slippage: {overview.fillQualitySummary.adverseSlippage} · Missed: {overview.fillQualitySummary.missedRanAway} · Pending: {overview.fillQualitySummary.pending}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-dpx-border text-[10px] uppercase tracking-wider text-neutral-500">
                  <th className="py-2 pr-3">Symbol</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Zone / Buffered SL</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Mark Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200/70 dark:divide-dpx-border">
                {overview.recentFillRecords.slice(0, 12).map((rec) => {
                  const badge = fillStatusBadge(rec.status);
                  const busy = updatingFillId === rec.id;
                  return (
                    <tr key={rec.id} className="text-neutral-700 dark:text-neutral-300">
                      <td className="py-2 pr-3 font-bold text-neutral-950 dark:text-white">
                        {rec.symbol} <span className="font-mono font-normal text-[10px] text-neutral-500">{rec.timeframe}</span>
                      </td>
                      <td className="py-2 pr-3 font-semibold">{rec.action}</td>
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {fmtPrice(rec.entryLow)}–{fmtPrice(rec.entryHigh)} · SL {fmtPrice(rec.stopLoss)}
                      </td>
                      <td className="py-2 pr-3">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1">
                          {(["filled", "missed_ran_away", "invalidated_before_fill", "adverse_slippage"] as FillQualityStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={busy || rec.status === st}
                              onClick={() => void handleUpdateFillStatus(rec.id, st)}
                              className="px-2 py-0.5 rounded border border-neutral-200 dark:border-dpx-border text-[10px] font-semibold hover:border-dpx-teal disabled:opacity-40 cursor-pointer"
                            >
                              {st === "missed_ran_away"
                                ? "Missed"
                                : st === "invalidated_before_fill"
                                  ? "Invalid"
                                  : st === "adverse_slippage"
                                    ? "Slippage"
                                    : "Filled"}
                            </button>
                          ))}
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

      {/* Online Macro Research Drawer */}
      {activeBriefSymbol && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-[#11151B] p-5 space-y-4 max-h-[85dvh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-dpx-teal" />
                  Online Macro &amp; Catalyst Brief — {activeBriefSymbol}
                </h3>
                {activeBrief && (
                  <p className="text-[11px] text-neutral-500 mt-0.5">
                    {activeBrief.usedWebSearch ? "Web-grounded research" : "Model + macro context"} ·{" "}
                    {activeBrief.providerLabel} · {new Date(activeBrief.generatedAt).toLocaleString()}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveBriefSymbol(null)}
                className="p-1.5 rounded-md text-neutral-500 hover:bg-neutral-100 dark:hover:bg-dpx-card cursor-pointer"
                aria-label="Close online brief"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {briefLoadingSymbol === activeBriefSymbol ? (
              <div className="py-10 flex flex-col items-center gap-2 text-xs text-neutral-500">
                <Loader2 className="w-5 h-5 animate-spin text-dpx-teal" />
                Researching live catalysts &amp; macro positioning for {activeBriefSymbol}…
              </div>
            ) : activeBrief ? (
              <div className="space-y-3 text-xs text-neutral-700 dark:text-neutral-200">
                <div className="rounded-lg border border-dpx-teal/30 bg-dpx-teal/10 p-3 font-medium">
                  <strong>Desk Takeaway:</strong> {activeBrief.institutionalTakeaway}
                </div>
                <div className="whitespace-pre-wrap leading-relaxed">{activeBrief.summary}</div>
                {activeBrief.sources.length > 0 && (
                  <div className="pt-2 border-t border-neutral-200 dark:border-dpx-border space-y-1.5">
                    <div className="text-[11px] font-semibold text-neutral-500">Cited Online Sources</div>
                    <div className="flex flex-wrap gap-2">
                      {activeBrief.sources.map((src, idx) => {
                        const safe = safeExternalUrl(src.uri);
                        if (!safe) return null;
                        return (
                          <a
                            key={idx}
                            href={safe}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 dark:border-dpx-border text-[11px] text-[#0A7E74] dark:text-dpx-teal hover:underline"
                          >
                            {src.title || "Source"}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-neutral-500">No brief loaded yet.</p>
            )}
          </div>
        </div>
      )}

      {/* Structured Mistake Tag & Lesson Modal */}
      {lessonSymbol && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLesson}
            className="w-full max-w-lg rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-[#11151B] p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-dpx-teal" />
                Log Structured Mistake / Rule ({lessonSymbol})
              </h3>
              <button
                type="button"
                onClick={() => setLessonSymbol(null)}
                className="p-1 text-neutral-500 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-neutral-500">
              Tagged mistakes become active negative constraints that warn or block matching future setups automatically.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={lessonCategory}
                onChange={(e) =>
                  setLessonCategory(
                    e.target.value as "mistake_lesson" | "winning_pattern" | "market_insight"
                  )
                }
                className="min-h-[38px] px-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-xs font-semibold text-neutral-900 dark:text-white"
              >
                <option value="mistake_lesson">Mistake Guardrail (Negative Constraint)</option>
                <option value="winning_pattern">Winning Pattern</option>
                <option value="market_insight">Online / Macro Insight</option>
              </select>
              <select
                value={lessonTag}
                disabled={lessonCategory !== "mistake_lesson"}
                onChange={(e) => {
                  const tag = e.target.value;
                  setLessonTag(tag);
                  const def = overview?.structuredMistakeTags?.find((t) => t.tag === tag);
                  if (def && !lessonBody.trim()) {
                    setLessonBody(def.defaultConstraint);
                  }
                }}
                className="min-h-[38px] px-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-xs font-semibold text-neutral-900 dark:text-white disabled:opacity-50"
              >
                {(overview?.structuredMistakeTags ?? []).map((t) => (
                  <option key={t.tag} value={t.tag}>
                    #{t.tag} ({t.severity})
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              required
              value={lessonTitle}
              onChange={(e) => setLessonTitle(e.target.value)}
              placeholder="Short rule title"
              className="w-full min-h-[38px] px-3 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-xs text-neutral-900 dark:text-white"
            />
            <textarea
              required
              rows={4}
              value={lessonBody}
              onChange={(e) => setLessonBody(e.target.value)}
              placeholder="Describe the exact failure rule so DPX never repeats it..."
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-card text-xs text-neutral-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLessonSymbol(null)}
                className="min-h-[36px] px-3 rounded-lg border border-neutral-200 dark:border-dpx-border text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingLesson}
                className="min-h-[36px] px-4 rounded-lg bg-[#0A7E74] dark:bg-dpx-teal text-white dark:text-black text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {savingLesson ? "Saving…" : "Save Negative Constraint"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
