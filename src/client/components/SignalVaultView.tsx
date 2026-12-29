import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bookmark,
  BookmarkCheck,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Loader2,
  Minus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  WifiOff,
  X,
} from "lucide-react";
import { apiRequest } from "../apiClient";

export type VaultSignalSource = "sniper_scanner" | "intelligence_desk" | "manual_single";
export type VaultFollowUpStatus = "watching" | "ready" | "placed" | "skipped" | "closed";

export interface ConfirmationLevelResult {
  id: "L1_TECHNICAL" | "L2_STRUCTURE_FLOW" | "L3_ICT_SMC";
  levelNumber: 1 | 2 | 3;
  label: string;
  discipline: string;
  toolsUsed: string[];
  bias: "Bullish" | "Bearish" | "Neutral";
  score: number;
  status: "CONFIRMS" | "NEUTRAL" | "CONFLICTS";
  summary: string;
  evidence: string[];
}

export interface ThreeLevelConfirmationReport {
  computedAt: string;
  targetAction: "BUY" | "SELL" | "NO TRADE";
  levels: [ConfirmationLevelResult, ConfirmationLevelResult, ConfirmationLevelResult];
  confirmingCount: number;
  neutralCount: number;
  conflictingCount: number;
  combinedScore: number;
  readiness: "READY_TO_PLACE" | "WAIT_CONFIRMATION" | "SKIP_CONFLICT" | "STAND_DOWN";
  agreementLabel: string;
  readyToPlace: boolean;
  conflictDetails: string[];
  decisionSummary: string;
}

export interface LiveMarketCheckInResult {
  checkedAt: string;
  verdict:
    | "AT_ENTRY"
    | "WAIT_PULLBACK"
    | "ACTIVE_IN_PROFIT"
    | "ACTIVE_DRAWDOWN"
    | "MISSED_ENTRY"
    | "LIQUIDITY_SWEPT"
    | "SL_BREACHED"
    | "TP1_HIT"
    | "TP2_HIT"
    | "TP3_HIT"
    | "INVALIDATED"
    | "STALE_DATA"
    | "NO_SETUP";
  verdictLabel: string;
  safeToPlace: boolean;
  headline: string;
  detail: string;
  livePrice: number | null;
  priceAtScan: number | null;
  distanceToEntryPips: number | null;
  distanceToEntryAtr: number | null;
  priceDriftSinceScanPips: number | null;
  liquidityAlert: string | null;
  missedReason: string | null;
  provider: string;
  dataFreshness: "live" | "delayed" | "stale";
  spreadBps: number | null;
  atr: number | null;
}

export interface HumanTraderRead {
  openingRead: string;
  threeLevelTake: string;
  patienceAndTrigger: string;
  invalidationAndPlan: string;
  mindsetNote: string;
  fullNote: string;
  toneLabel:
    | "Confident & Patient"
    | "Selective — Wait"
    | "Cautious — Stand Aside"
    | "Missed — Do Not Chase";
}

export interface VaultSignalRecord {
  id: string;
  symbol: string;
  displayLabel: string;
  timeframe: string;
  source: VaultSignalSource;
  scannedAt: string;
  updatedAt: string;
  category: string;
  categoryLabel: string;
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  setupQuality: number;
  directionalConfidence: number;
  compositeScore: number;
  riskRewardRatio: number | null;
  priceAtScan: number | null;
  entryZoneText: string;
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  invalidationLevel: number | null;
  selectedShortTermTargetPips: number | null;
  provider: string;
  tradingSession: string;
  currentZone: string | null;
  latestEvent: string | null;
  trend: string | null;
  inOteZone: boolean;
  activeObs: number;
  activeFvgs: number;
  recentSweeps: string[];
  macroCautionReason: string | null;
  mistakeWarnings: string[];
  hardBlocked: boolean;
  hardBlockReason: string | null;
  threeLevel: ThreeLevelConfirmationReport;
  liveCheckIn: LiveMarketCheckInResult;
  humanTraderRead: HumanTraderRead;
  htfAnchors?: {
    killzoneLabel: string;
    isHighLiquidityWindow: boolean;
    pdh: number | null;
    pdl: number | null;
    pwh: number | null;
    pwl: number | null;
    asianHigh: number | null;
    asianLow: number | null;
    drawOnLiquidity: { side: string; label: string; price: number; distancePct: number } | null;
    wallCheck: {
      blockedIntoWall: boolean;
      blockingLevelLabel: string | null;
      blockingLevelPrice: number | null;
      roomFractionToTp1: number | null;
      warning: string | null;
    };
    recentSweeps: Array<{ anchorKey: string; note: string; directionBias: string }>;
    summary: string;
  } | null;
  externalFlow?: {
    assetClass: string;
    alignment: "CONFIRMS" | "NEUTRAL" | "HEADWIND" | "VETO";
    vetoActive: boolean;
    vetoReason: string | null;
    cryptoDerivatives: {
      venue: string;
      fundingRatePct: number | null;
      oiDelta1hPct: number | null;
      longShortRatio: number | null;
      spotPerpBasisBps: number | null;
      fundingBias: string;
      summary: string;
    } | null;
    macroBenchmarks: Array<{ symbol: string; changePctIntraday: number; direction: string; momentumNote: string }>;
    summary: string;
  } | null;
  eventBlackout?: {
    blackoutActive: boolean;
    cautionActive: boolean;
    severity: "NONE" | "CAUTION" | "BLACKOUT";
    eventTitle: string | null;
    currency: string | null;
    minutesUntil: number | null;
    calendarFreshness: string;
    reason: string;
  } | null;
  devilsAdvocate?: {
    reviewedAt: string;
    source: "ai_model" | "unavailable_fallback";
    providerLabel: string | null;
    verdict: "APPROVE_SELECTIVE" | "WAIT_BETTER_ENTRY" | "SKIP_TRAP";
    convictionAfterCritique: number;
    bearCaseAgainstSetup: string[];
    nearestTrapOrInducement: string;
    whatMustHappenFirst: string;
    stopHuntRisk: "LOW" | "MEDIUM" | "HIGH";
    stopBufferAdvice: string;
    humanTraderNote: string;
  } | null;
  outcomeGrade?: {
    status: string;
    resolved: boolean;
    realizedR: number | null;
    maePips: number | null;
    mfePips: number | null;
    maeAtr: number | null;
    stopHuntFlag: boolean;
    note: string;
  } | null;
  calibrationNote?: string | null;
  saved: boolean;
  savedAt: string | null;
  followUpStatus: VaultFollowUpStatus;
  adminNotes: string;
  chartSvgDataUrl?: string;
}

interface CalibrationBucket {
  key: string;
  label: string;
  sampleSize: number;
  wins: number;
  losses: number;
  missed: number;
  winRatePct: number;
  avgR: number;
  expectancyR: number;
  avgMaeAtr: number | null;
  stopHuntRatePct: number;
  confidence: "insufficient" | "provisional" | "reliable";
  penaltyActive: boolean;
  advisory: string | null;
}

interface VaultCalibrationReport {
  computedAt: string;
  totalGraded: number;
  resolvedCount: number;
  overall: CalibrationBucket;
  bySymbol: CalibrationBucket[];
  bySession: CalibrationBucket[];
  weakCombos: CalibrationBucket[];
  stopBufferRecommendations: string[];
}

interface WalkForwardReplayResult {
  symbol: string;
  timeframe: string;
  barsAnalyzed: number;
  spreadBps: number;
  tradesSimulated: number;
  wins: number;
  losses: number;
  winRatePct: number;
  profitFactor: number | null;
  expectancyR: number;
  maxDrawdownR: number;
  verdict: "POSITIVE_EDGE" | "MARGINAL" | "NEGATIVE_EDGE" | "INSUFFICIENT_SAMPLES";
  summary: string;
}

interface VaultSummary {
  total: number;
  saved: number;
  readyToPlace: number;
  threeOfThree: number;
  atEntry: number;
  missedOrDone: number;
  invalidated: number;
  liquidityAlerts: number;
}

interface VaultApiResponse {
  signals: VaultSignalRecord[];
  summary: VaultSummary;
  calibration?: VaultCalibrationReport | null;
  lastCheckedInAt: string | null;
}

type VaultFilter =
  | "all"
  | "saved"
  | "ready"
  | "at_entry"
  | "missed"
  | "invalid"
  | "liquidity";

const STORAGE_KEY = "dpx_admin_signal_vault_v1";

const EMPTY_SUMMARY: VaultSummary = {
  total: 0,
  saved: 0,
  readyToPlace: 0,
  threeOfThree: 0,
  atEntry: 0,
  missedOrDone: 0,
  invalidated: 0,
  liquidityAlerts: 0,
};

function readLocalVault(): VaultApiResponse | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VaultApiResponse>;
    if (!Array.isArray(parsed.signals)) return null;
    return {
      signals: parsed.signals,
      summary: parsed.summary || EMPTY_SUMMARY,
      lastCheckedInAt:
        typeof parsed.lastCheckedInAt === "string" ? parsed.lastCheckedInAt : null,
    };
  } catch {
    return null;
  }
}

function writeLocalVault(payload: VaultApiResponse) {
  try {
    // Keep chartSvgDataUrl only on saved + latest 8 items so localStorage never overflows
    const slim: VaultApiResponse = {
      ...payload,
      signals: payload.signals.slice(0, 120).map((s, idx) =>
        s.saved || idx < 8 ? s : { ...s, chartSvgDataUrl: undefined }
      ),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // ignore storage quota errors gracefully
  }
}

function fmtPrice(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 10) return val.toFixed(3);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

function fmtRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "Just now";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function sourceLabel(src: VaultSignalSource): string {
  if (src === "sniper_scanner") return "Sniper Scan";
  if (src === "intelligence_desk") return "Intel Desk";
  return "Single Scan";
}

function verdictTone(verdict: LiveMarketCheckInResult["verdict"]): string {
  if (verdict === "AT_ENTRY") return "text-emerald-700 dark:text-emerald-400";
  if (verdict === "WAIT_PULLBACK") return "text-dpx-teal";
  if (verdict === "LIQUIDITY_SWEPT" || verdict === "ACTIVE_DRAWDOWN") {
    return "text-amber-700 dark:text-amber-400";
  }
  if (
    verdict === "SL_BREACHED" ||
    verdict === "INVALIDATED" ||
    verdict === "MISSED_ENTRY" ||
    verdict === "TP1_HIT" ||
    verdict === "TP2_HIT" ||
    verdict === "TP3_HIT"
  ) {
    return "text-rose-700 dark:text-rose-400";
  }
  return "text-neutral-500 dark:text-neutral-400";
}

function statusIcon(status: ConfirmationLevelResult["status"]) {
  if (status === "CONFIRMS") {
    return <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
  }
  if (status === "CONFLICTS") {
    return <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />;
  }
  return <Minus className="w-3.5 h-3.5 text-neutral-400 shrink-0" />;
}

interface SignalVaultViewProps {
  onOpenSniperScanner?: () => void;
  onPromoteToSignal?: (signal: VaultSignalRecord) => void;
  onFlashNotice?: (msg: string) => void;
  onReportError?: (msg: string) => void;
  onSummaryChange?: (summary: VaultSummary) => void;
}

export const SignalVaultView: React.FC<SignalVaultViewProps> = ({
  onOpenSniperScanner,
  onPromoteToSignal,
  onFlashNotice,
  onReportError,
  onSummaryChange,
}) => {
  // Hydrate immediately from localStorage so refreshes & flaky networks never wipe scanned signals
  const initialLocal = useMemo(() => readLocalVault(), []);
  const [signals, setSignals] = useState<VaultSignalRecord[]>(() => initialLocal?.signals ?? []);
  const [summary, setSummary] = useState<VaultSummary>(() => initialLocal?.summary ?? EMPTY_SUMMARY);
  const [lastCheckedInAt, setLastCheckedInAt] = useState<string | null>(
    () => initialLocal?.lastCheckedInAt ?? null
  );
  const [loading, setLoading] = useState(() => !initialLocal);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [autoCheckIn, setAutoCheckIn] = useState(true);
  const [quickSymbol, setQuickSymbol] = useState("XAUUSD");
  const [quickTimeframe, setQuickTimeframe] = useState("15m");
  const [quickScanning, setQuickScanning] = useState(false);

  const [filter, setFilter] = useState<VaultFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialLocal?.signals?.[0]?.id ?? null
  );
  const [noteDraft, setNoteDraft] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingUnsaved, setClearingUnsaved] = useState(false);
  const [calibration, setCalibration] = useState<VaultCalibrationReport | null>(null);
  const [showCalibration, setShowCalibration] = useState(false);
  const [aiReviewingId, setAiReviewingId] = useState<string | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [replayResult, setReplayResult] = useState<WalkForwardReplayResult | null>(null);

  const checkInFlightRef = useRef(false);

  const applyOverview = useCallback(
    (data: VaultApiResponse) => {
      setSignals(data.signals);
      setSummary(data.summary);
      if (data.calibration) setCalibration(data.calibration);
      setLastCheckedInAt(data.lastCheckedInAt);
      setOfflineFallback(false);
      writeLocalVault(data);
      onSummaryChange?.(data.summary);
      setSelectedId((prev) => {
        if (prev && data.signals.some((s) => s.id === prev)) return prev;
        return data.signals[0]?.id ?? null;
      });
    },
    [onSummaryChange]
  );

  const loadVault = useCallback(async () => {
    try {
      const res = await apiRequest<VaultApiResponse>("/api/admin/signal-vault");
      applyOverview(res);
    } catch {
      // Keep cached localStorage signals visible even if offline or network drops
      setOfflineFallback(true);
    } finally {
      setLoading(false);
    }
  }, [applyOverview]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  const runLiveCheckIn = useCallback(
    async (opts?: { signalIds?: string[]; silent?: boolean }) => {
      if (checkInFlightRef.current) return;
      checkInFlightRef.current = true;
      if (opts?.signalIds?.length === 1) {
        setCheckingId(opts.signalIds[0]);
      } else {
        setCheckingAll(true);
      }
      try {
        const res = await apiRequest<VaultApiResponse & { checkedCount: number }>(
          "/api/admin/signal-vault/check-in",
          "POST",
          {
            signalIds: opts?.signalIds,
          }
        );
        applyOverview({
          signals: res.signals,
          summary: res.summary,
          calibration: res.calibration,
          lastCheckedInAt: res.lastCheckedInAt,
        });
        if (!opts?.silent) {
          onFlashNotice?.(
            `Live market check-in updated ${res.checkedCount} signal${res.checkedCount === 1 ? "" : "s"}.`
          );
        }
      } catch (err) {
        setOfflineFallback(true);
        if (!opts?.silent) {
          onReportError?.(
            err instanceof Error ? err.message : "Live market check-in failed. Saved signals remain safe."
          );
        }
      } finally {
        checkInFlightRef.current = false;
        setCheckingAll(false);
        setCheckingId(null);
      }
    },
    [applyOverview, onFlashNotice, onReportError]
  );

  // Automatic live market check-in every 90s while studio is open
  useEffect(() => {
    if (!autoCheckIn || signals.length === 0) return;
    const timer = window.setInterval(() => {
      void runLiveCheckIn({ silent: true });
    }, 90_000);
    return () => window.clearInterval(timer);
  }, [autoCheckIn, signals.length, runLiveCheckIn]);

  const filteredSignals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return signals.filter((sig) => {
      if (filter === "saved" && !sig.saved) return false;
      if (filter === "ready" && !(sig.threeLevel.readyToPlace && sig.liveCheckIn.safeToPlace)) {
        return false;
      }
      if (filter === "at_entry" && sig.liveCheckIn.verdict !== "AT_ENTRY") return false;
      if (
        filter === "missed" &&
        !["MISSED_ENTRY", "TP1_HIT", "TP2_HIT", "TP3_HIT"].includes(sig.liveCheckIn.verdict)
      ) {
        return false;
      }
      if (
        filter === "invalid" &&
        !["SL_BREACHED", "INVALIDATED"].includes(sig.liveCheckIn.verdict)
      ) {
        return false;
      }
      if (filter === "liquidity" && sig.liveCheckIn.verdict !== "LIQUIDITY_SWEPT") return false;
      if (q) {
        const hay = `${sig.symbol} ${sig.displayLabel} ${sig.action} ${sig.timeframe} ${sig.adminNotes} ${sig.source} ${sig.liveCheckIn.verdictLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [signals, filter, search]);

  const activeSignal = useMemo(() => {
    return (
      filteredSignals.find((s) => s.id === selectedId) ||
      signals.find((s) => s.id === selectedId) ||
      filteredSignals[0] ||
      null
    );
  }, [filteredSignals, signals, selectedId]);

  useEffect(() => {
    setNoteDraft(activeSignal?.adminNotes ?? "");
  }, [activeSignal?.id, activeSignal?.adminNotes]);

  const handleQuickScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const sym = quickSymbol.trim().toUpperCase();
    if (!sym || quickScanning) return;
    setQuickScanning(true);
    try {
      await apiRequest("/api/admin/intelligence/analyze-instrument", "POST", {
        symbol: sym,
        timeframe: quickTimeframe,
        bypassCache: true,
      });
      await loadVault();
      onFlashNotice?.(`Scanned ${sym} (${quickTimeframe}) and saved to the Signal Vault.`);
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : `Failed to scan ${sym}.`);
    } finally {
      setQuickScanning(false);
    }
  };

  const handleSavePatch = async (
    sig: VaultSignalRecord,
    patch: { saved?: boolean; followUpStatus?: VaultFollowUpStatus; adminNotes?: string }
  ) => {
    setSavingId(sig.id);
    try {
      const res = await apiRequest<{ signal: VaultSignalRecord; overview: VaultApiResponse }>(
        `/api/admin/signal-vault/${encodeURIComponent(sig.id)}`,
        "PUT",
        patch
      );
      applyOverview(res.overview);
      if (typeof patch.saved === "boolean") {
        onFlashNotice?.(
          patch.saved
            ? `${sig.symbol} saved to your Follow-Up Watchlist.`
            : `${sig.symbol} removed from Follow-Up Watchlist.`
        );
      } else {
        onFlashNotice?.(`Updated follow-up for ${sig.symbol}.`);
      }
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Could not save follow-up update.");
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteSignal = async (sig: VaultSignalRecord) => {
    setDeletingId(sig.id);
    try {
      const res = await apiRequest<{ deleted: boolean; overview: VaultApiResponse }>(
        `/api/admin/signal-vault/${encodeURIComponent(sig.id)}`,
        "DELETE"
      );
      applyOverview(res.overview);
      onFlashNotice?.(`Deleted ${sig.symbol} (${sig.timeframe}) from Signal Vault.`);
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Could not delete scanned signal.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearUnsaved = async () => {
    if (clearingUnsaved) return;
    setClearingUnsaved(true);
    try {
      const res = await apiRequest<{
        clearedCount: number;
        keptSavedCount: number;
        overview: VaultApiResponse;
      }>("/api/admin/signal-vault/clear-unsaved", "POST");
      applyOverview(res.overview);
      onFlashNotice?.(
        `Cleared ${res.clearedCount} unsaved scan${res.clearedCount === 1 ? "" : "s"} · Kept ${res.keptSavedCount} saved.`
      );
    } catch (err) {
      onReportError?.(err instanceof Error ? err.message : "Could not clear unsaved scans.");
    } finally {
      setClearingUnsaved(false);
    }
  };

  const filterTabs: Array<{ id: VaultFilter; label: string; count: number }> = [
    { id: "all", label: "All Scanned", count: summary.total },
    { id: "saved", label: "Saved Follow-Up", count: summary.saved },
    { id: "ready", label: "3/3 Ready", count: summary.readyToPlace },
    { id: "at_entry", label: "At Entry", count: summary.atEntry },
    { id: "missed", label: "Missed / Done", count: summary.missedOrDone },
    { id: "liquidity", label: "Liquidity Alerts", count: summary.liquidityAlerts },
    { id: "invalid", label: "Do Not Place", count: summary.invalidated },
  ];

  return (
    <div className="space-y-5">
      {/* Studio Desk Command Bar */}
      <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-lg font-display font-bold text-neutral-950 dark:text-white tracking-tight">
              Signal Vault &amp; 3-Level Confirmation Desk
            </h2>
            <p className="text-xs text-neutral-600 dark:text-dpx-muted max-w-xl">
              Persisted across refreshes and network drops with live market check-ins and 3-level confirmation before publishing.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums pt-0.5">
              <span>{summary.total} persisted</span>
              <span aria-hidden="true">·</span>
              <span>{summary.saved} saved</span>
              <span aria-hidden="true">·</span>
              <span>Last check-in: {fmtRelativeTime(lastCheckedInAt)}</span>
              {offlineFallback && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                    <WifiOff className="w-3 h-3" />
                    Showing cached signals (offline)
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAutoCheckIn((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                autoCheckIn
                  ? "border-dpx-teal/50 bg-dpx-teal/10 text-dpx-teal"
                  : "border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-neutral-600 dark:text-neutral-300"
              }`}
              aria-pressed={autoCheckIn}
            >
              Auto Check-In: {autoCheckIn ? "On" : "Off"}
            </button>

            <button
              type="button"
              onClick={() => void runLiveCheckIn()}
              disabled={checkingAll || signals.length === 0}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-dpx-teal text-black font-semibold text-xs hover:opacity-90 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {checkingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Check Live Market
            </button>

            <button
              type="button"
              onClick={() => setShowCalibration((v) => !v)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                showCalibration
                  ? "border-dpx-teal/50 bg-dpx-teal/10 text-dpx-teal"
                  : "border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-neutral-900 dark:text-white hover:border-dpx-teal"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-dpx-teal" />
              Edge &amp; Backtest
            </button>

            {onOpenSniperScanner && (
              <button
                type="button"
                onClick={onOpenSniperScanner}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-neutral-900 dark:text-white font-semibold text-xs hover:border-dpx-teal transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Crosshair className="w-3.5 h-3.5 text-dpx-teal" />
                Sniper Scanner
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Auto-Graded Outcome Calibration & Walk-Forward Replay Panel */}
        {showCalibration && (
          <div className="pt-3 border-t border-neutral-100 dark:border-dpx-border space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
              <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/60 p-3">
                <div className="text-[11px] text-neutral-500">Resolved Signals</div>
                <div className="font-mono font-bold text-base text-neutral-950 dark:text-white">
                  {calibration?.overall.sampleSize ?? 0}
                </div>
                <div className="text-[11px] text-neutral-500">
                  {calibration?.overall.wins ?? 0}W / {calibration?.overall.losses ?? 0}L · {calibration?.overall.missed ?? 0} missed
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/60 p-3">
                <div className="text-[11px] text-neutral-500">Win Rate</div>
                <div className="font-mono font-bold text-base text-neutral-950 dark:text-white">
                  {calibration?.overall.winRatePct ?? 0}%
                </div>
                <div className="text-[11px] text-neutral-500 capitalize">
                  {calibration?.overall.confidence ?? "insufficient"} sample
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/60 p-3">
                <div className="text-[11px] text-neutral-500">Expectancy (Avg R)</div>
                <div
                  className={`font-mono font-bold text-base ${
                    (calibration?.overall.expectancyR ?? 0) > 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : (calibration?.overall.expectancyR ?? 0) < 0
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-neutral-950 dark:text-white"
                  }`}
                >
                  {(calibration?.overall.expectancyR ?? 0) >= 0 ? "+" : ""}
                  {calibration?.overall.expectancyR ?? 0}R
                </div>
                <div className="text-[11px] text-neutral-500">
                  Avg MAE: {calibration?.overall.avgMaeAtr !== null && calibration?.overall.avgMaeAtr !== undefined ? `${calibration.overall.avgMaeAtr} ATR` : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/60 p-3">
                <div className="text-[11px] text-neutral-500">Stop-Hunt Losses</div>
                <div className="font-mono font-bold text-base text-neutral-950 dark:text-white">
                  {calibration?.overall.stopHuntRatePct ?? 0}%
                </div>
                <div className="text-[11px] text-neutral-500">
                  {calibration?.weakCombos.length ?? 0} weak combo alert{(calibration?.weakCombos.length ?? 0) === 1 ? "" : "s"}
                </div>
              </div>
            </div>

            {((calibration?.weakCombos.length ?? 0) > 0 || (calibration?.stopBufferRecommendations.length ?? 0) > 0) && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2 space-y-1 text-xs text-amber-800 dark:text-amber-300">
                {calibration?.weakCombos.map((w) => (
                  <div key={w.key}>• {w.advisory}</div>
                ))}
                {calibration?.stopBufferRecommendations.map((rec, i) => (
                  <div key={i}>• {rec}</div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={replayLoading}
                onClick={() => {
                  const sym = (quickSymbol || "XAUUSD").trim().toUpperCase();
                  setReplayLoading(true);
                  void apiRequest<{ replay: WalkForwardReplayResult }>(
                    "/api/admin/signal-vault/walk-forward",
                    "POST",
                    { symbol: sym, timeframe: quickTimeframe, spreadBps: 1.2, rrTarget: 2.0 }
                  )
                    .then((res) => setReplayResult(res.replay))
                    .catch((err) => onReportError?.(err instanceof Error ? err.message : String(err)))
                    .finally(() => setReplayLoading(false));
                }}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-semibold text-neutral-900 dark:text-white hover:border-dpx-teal transition cursor-pointer disabled:opacity-50"
              >
                {replayLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
                ) : (
                  <Activity className="w-3.5 h-3.5 text-dpx-teal" />
                )}
                Walk-Forward Test {quickSymbol || "XAUUSD"} ({quickTimeframe})
              </button>
              {replayResult && (
                <div className="text-xs font-mono tabular-nums text-neutral-700 dark:text-neutral-200">
                  <span
                    className={`font-bold mr-1.5 ${
                      replayResult.verdict === "POSITIVE_EDGE"
                        ? "text-emerald-700 dark:text-emerald-400"
                        : replayResult.verdict === "NEGATIVE_EDGE"
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-amber-700 dark:text-amber-400"
                    }`}
                  >
                    {replayResult.verdict.replace(/_/g, " ")}
                  </span>
                  {replayResult.summary}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Quick Single-Instrument Scan directly into Vault */}
        <form
          onSubmit={(e) => void handleQuickScan(e)}
          className="flex flex-wrap items-center gap-2 pt-3 border-t border-neutral-100 dark:border-dpx-border"
        >
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <label htmlFor="vault-quick-symbol" className="sr-only">
              Instrument symbol
            </label>
            <input
              id="vault-quick-symbol"
              type="text"
              value={quickSymbol}
              onChange={(e) => setQuickSymbol(e.target.value.toUpperCase())}
              placeholder="XAUUSD, EURUSD..."
              className="min-h-[36px] flex-1 sm:w-40 px-3 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-mono text-neutral-950 dark:text-white focus:outline-none focus:border-dpx-teal"
            />
            <label htmlFor="vault-quick-tf" className="sr-only">
              Timeframe
            </label>
            <select
              id="vault-quick-tf"
              value={quickTimeframe}
              onChange={(e) => setQuickTimeframe(e.target.value)}
              className="min-h-[36px] pl-3 pr-7 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-mono text-neutral-950 dark:text-white focus:outline-none focus:border-dpx-teal cursor-pointer"
            >
              <option value="5m">5m</option>
              <option value="15m">15m</option>
              <option value="30m">30m</option>
              <option value="1h">1h</option>
              <option value="4h">4h</option>
            </select>
            <button
              type="submit"
              disabled={quickScanning || !quickSymbol.trim()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-neutral-900 dark:text-white font-semibold text-xs hover:border-dpx-teal transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {quickScanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
              ) : (
                <Radio className="w-3.5 h-3.5 text-dpx-teal" />
              )}
              <span className="hidden sm:inline">Quick Scan &amp; Save</span>
              <span className="sm:hidden">Scan</span>
            </button>
          </div>

          <div className="flex-1 min-w-[200px] flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
            <div className="relative flex-1 max-w-xs ml-auto">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter symbol, note, or verdict..."
                aria-label="Filter scanned signals"
                className="min-h-[38px] w-full pl-8 pr-3 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs text-neutral-950 dark:text-white focus:outline-none focus:border-dpx-teal"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleClearUnsaved()}
              disabled={clearingUnsaved || signals.filter((s) => !s.saved).length === 0}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-dpx-border text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/40 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              title="Delete unsaved scans while keeping every saved follow-up signal"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Unsaved
            </button>
          </div>
        </form>

        {/* Segmented Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter signals"
          className="flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-dpx-elevated overflow-x-auto"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? "bg-white dark:bg-dpx-card text-neutral-950 dark:text-white shadow-sm"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white"
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] opacity-70">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Workspace: Signal Queue (Left) + 3-Level & Human Read Inspector (Right) */}
      {loading ? (
        <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-12 flex items-center justify-center gap-2 text-xs text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin text-dpx-teal" />
          Loading persisted Signal Vault...
        </div>
      ) : filteredSignals.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-10 text-center space-y-3">
          <div className="text-sm font-display font-semibold text-neutral-950 dark:text-white">
            {signals.length === 0 ? "No scanned signals saved yet" : "No signals match this filter"}
          </div>
          <p className="text-xs text-neutral-600 dark:text-dpx-muted max-w-md mx-auto">
            {signals.length === 0
              ? "Run a quick scan above or launch the multi-source Sniper Scanner. Every scan saves automatically so you never lose signals when refreshing or switching networks."
              : "Try switching filter tabs or clearing your search query."}
          </p>
          {signals.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilter("all");
                setSearch("");
              }}
              className="min-h-[38px] px-4 py-2 rounded-lg border border-neutral-300 dark:border-dpx-border text-xs font-semibold text-neutral-900 dark:text-white hover:border-dpx-teal cursor-pointer"
            >
              Show All Signals
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left Queue */}
          <div className="xl:col-span-5 rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface divide-y divide-neutral-100 dark:divide-dpx-border overflow-hidden">
            {filteredSignals.map((sig) => {
              const isSelected = activeSignal?.id === sig.id;
              const [l1, l2, l3] = sig.threeLevel.levels;
              return (
                <div
                  key={sig.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedId(sig.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(sig.id);
                    }
                  }}
                  aria-label={`Inspect ${sig.symbol} ${sig.action} ${sig.timeframe}`}
                  className={`p-3.5 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dpx-teal ${
                    isSelected
                      ? "bg-dpx-teal/8 dark:bg-dpx-teal/12"
                      : "hover:bg-neutral-50 dark:hover:bg-dpx-elevated/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-neutral-950 dark:text-white truncate">
                          {sig.symbol}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold ${
                            sig.action === "BUY"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : sig.action === "SELL"
                                ? "text-rose-700 dark:text-rose-400"
                                : "text-neutral-500"
                          }`}
                        >
                          {sig.action === "BUY" ? (
                            <TrendingUp className="w-3 h-3" />
                          ) : sig.action === "SELL" ? (
                            <TrendingDown className="w-3 h-3" />
                          ) : null}
                          {sig.action}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-1.5 tabular-nums">
                        <span>{sig.timeframe}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sourceLabel(sig.source)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{fmtRelativeTime(sig.scannedAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSavePatch(sig, { saved: !sig.saved });
                        }}
                        disabled={savingId === sig.id}
                        aria-label={
                          sig.saved ? `Unsave ${sig.symbol}` : `Save ${sig.symbol} for follow-up`
                        }
                        className={`p-1.5 rounded-md transition cursor-pointer ${
                          sig.saved
                            ? "text-dpx-teal hover:bg-dpx-teal/15"
                            : "text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-dpx-elevated"
                        }`}
                      >
                        {sig.saved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteSignal(sig);
                        }}
                        disabled={deletingId === sig.id}
                        aria-label={`Delete ${sig.symbol}`}
                        className="p-1.5 rounded-md text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Live Check-In + 3-Level Summary Line (Unboxed clean metadata) */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className={`font-semibold ${verdictTone(sig.liveCheckIn.verdict)}`}>
                      {sig.liveCheckIn.verdictLabel}
                      {sig.liveCheckIn.distanceToEntryPips !== null && sig.liveCheckIn.distanceToEntryPips > 0
                        ? ` · ${sig.liveCheckIn.distanceToEntryPips}p away`
                        : ""}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-neutral-600 dark:text-neutral-300">
                      <span className="inline-flex items-center gap-0.5" title={l1.label}>
                        L1{statusIcon(l1.status)}
                      </span>
                      <span className="inline-flex items-center gap-0.5" title={l2.label}>
                        L2{statusIcon(l2.status)}
                      </span>
                      <span className="inline-flex items-center gap-0.5" title={l3.label}>
                        L3{statusIcon(l3.status)}
                      </span>
                      <span className="text-neutral-400">
                        ({sig.threeLevel.confirmingCount}/3)
                      </span>
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                    <span>Entry: {sig.entryZoneText}</span>
                    <span>Live: {fmtPrice(sig.liveCheckIn.livePrice)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Sticky Inspector */}
          {activeSignal && (
            <div className="xl:col-span-7 xl:sticky xl:top-20 rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface overflow-hidden">
              {/* Inspector Header */}
              <div className="p-4 border-b border-neutral-100 dark:border-dpx-border flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-xl font-display font-bold text-neutral-950 dark:text-white tracking-tight">
                      {activeSignal.symbol}
                    </h3>
                    <span
                      className={`text-xs font-mono font-bold ${
                        activeSignal.action === "BUY"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : activeSignal.action === "SELL"
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-neutral-500"
                      }`}
                    >
                      {activeSignal.action}
                    </span>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                      {activeSignal.timeframe} · {activeSignal.tradingSession} · {activeSignal.provider}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    Scanned {new Date(activeSignal.scannedAt).toLocaleString()} · Status: {activeSignal.followUpStatus} · Read tone: {activeSignal.humanTraderRead.toneLabel}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void runLiveCheckIn({ signalIds: [activeSignal.id] })}
                    disabled={checkingId === activeSignal.id}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-semibold text-neutral-900 dark:text-white hover:border-dpx-teal transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {checkingId === activeSignal.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-dpx-teal" />
                    )}
                    Re-Check Live
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSavePatch(activeSignal, { saved: !activeSignal.saved })}
                    disabled={savingId === activeSignal.id}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      activeSignal.saved
                        ? "border-dpx-teal bg-dpx-teal text-black"
                        : "border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-neutral-900 dark:text-white hover:border-dpx-teal"
                    }`}
                  >
                    {activeSignal.saved ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    {activeSignal.saved ? "Saved" : "Save"}
                  </button>

                  {onPromoteToSignal && activeSignal.action !== "NO TRADE" && (
                    <button
                      type="button"
                      onClick={() => onPromoteToSignal(activeSignal)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Send to CMS
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 space-y-5">
                {/* 1. Live Market Check-In Banner */}
                <section className="space-y-2 pb-4 border-b border-neutral-100 dark:border-dpx-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-950 dark:text-white">
                      {activeSignal.liveCheckIn.safeToPlace ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      )}
                      Live Market Check-In:{" "}
                      <span className={verdictTone(activeSignal.liveCheckIn.verdict)}>
                        {activeSignal.liveCheckIn.verdictLabel}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Checked {fmtRelativeTime(activeSignal.liveCheckIn.checkedAt)} · {activeSignal.liveCheckIn.dataFreshness}
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                    {activeSignal.liveCheckIn.headline}
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-dpx-muted leading-relaxed">
                    {activeSignal.liveCheckIn.detail}
                  </p>

                  {/* Price Ladder */}
                  <div className="pt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5 text-xs tabular-nums">
                    <div>
                      <div className="text-[11px] text-neutral-500">Live Price</div>
                      <div className="font-mono font-bold text-neutral-950 dark:text-white whitespace-nowrap">
                        {fmtPrice(activeSignal.liveCheckIn.livePrice)}
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <div className="text-[11px] text-neutral-500">Entry Zone</div>
                      <div className="font-mono font-semibold text-neutral-900 dark:text-white whitespace-nowrap">
                        {activeSignal.entryZoneText}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">R:R</div>
                      <div className="font-mono font-semibold text-neutral-950 dark:text-white whitespace-nowrap">
                        {activeSignal.riskRewardRatio !== null
                          ? `${activeSignal.riskRewardRatio.toFixed(2)}R`
                          : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">Stop Loss</div>
                      <div className="font-mono font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        {fmtPrice(activeSignal.stopLoss)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">TP1</div>
                      <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {fmtPrice(activeSignal.takeProfit1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">TP2</div>
                      <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {fmtPrice(activeSignal.takeProfit2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">TP3</div>
                      <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {fmtPrice(activeSignal.takeProfit3)}
                      </div>
                    </div>
                  </div>
                </section>

                {/* 2. 3-Level Independent Confirmation Matrix */}
                <section className="space-y-3 pb-5 border-b border-neutral-100 dark:border-dpx-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                      3-Level Confirmation Comparison
                    </h4>
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold tabular-nums">
                      {activeSignal.threeLevel.readyToPlace ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      )}
                      <span
                        className={
                          activeSignal.threeLevel.readyToPlace
                            ? "text-emerald-700 dark:text-emerald-400"
                            : activeSignal.threeLevel.readiness === "SKIP_CONFLICT"
                              ? "text-rose-700 dark:text-rose-400"
                              : "text-amber-700 dark:text-amber-400"
                        }
                      >
                        {activeSignal.threeLevel.agreementLabel} · {activeSignal.threeLevel.combinedScore}/100
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-neutral-100 dark:divide-dpx-border">
                    {activeSignal.threeLevel.levels.map((lvl) => (
                      <div key={lvl.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="text-xs font-semibold text-neutral-950 dark:text-white flex items-center gap-1.5">
                              {statusIcon(lvl.status)}
                              <span>{lvl.label}</span>
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {lvl.toolsUsed.join(" · ")}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums text-[11px]">
                            <span
                              className={`font-bold ${
                                lvl.status === "CONFIRMS"
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : lvl.status === "CONFLICTS"
                                    ? "text-rose-700 dark:text-rose-400"
                                    : "text-neutral-500"
                              }`}
                            >
                              {lvl.status} · {lvl.bias} ({lvl.score})
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-neutral-700 dark:text-neutral-300">
                          {lvl.summary}
                        </p>
                        <ul className="space-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400 pl-4 list-disc">
                          {lvl.evidence.map((ev, i) => (
                            <li key={i}>{ev}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 text-xs text-neutral-800 dark:text-neutral-200 bg-neutral-50 dark:bg-dpx-elevated/70 rounded-lg px-3.5 py-2.5 leading-relaxed">
                    <span className="font-semibold text-neutral-950 dark:text-white">Comparison verdict: </span>
                    {activeSignal.threeLevel.decisionSummary}
                  </div>
                </section>

                {/* 2B. HTF Liquidity Anchors, Independent External Flow & Event Blackout */}
                {(activeSignal.htfAnchors || activeSignal.externalFlow || activeSignal.eventBlackout) && (
                  <section className="space-y-3 pb-4 border-b border-neutral-100 dark:border-dpx-border text-xs">
                    <h4 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                      Liquidity Anchors, External Flow &amp; Event Risk
                    </h4>

                    {activeSignal.eventBlackout && (activeSignal.eventBlackout.blackoutActive || activeSignal.eventBlackout.cautionActive) && (
                      <div
                        className={`rounded-lg px-3 py-2 text-xs font-medium ${
                          activeSignal.eventBlackout.blackoutActive
                            ? "border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                            : "border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {activeSignal.eventBlackout.reason}
                      </div>
                    )}

                    {activeSignal.htfAnchors && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                          <span>
                            {activeSignal.htfAnchors.killzoneLabel}
                            {activeSignal.htfAnchors.isHighLiquidityWindow ? " (Active)" : " (Off-Session)"}
                          </span>
                          {activeSignal.htfAnchors.drawOnLiquidity && (
                            <span className="text-dpx-teal font-semibold">
                              DOL: {activeSignal.htfAnchors.drawOnLiquidity.label} ({activeSignal.htfAnchors.drawOnLiquidity.distancePct}% away)
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px] font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                          <div>PDH: <span className="font-semibold text-neutral-950 dark:text-white">{fmtPrice(activeSignal.htfAnchors.pdh)}</span></div>
                          <div>PDL: <span className="font-semibold text-neutral-950 dark:text-white">{fmtPrice(activeSignal.htfAnchors.pdl)}</span></div>
                          <div>PWH: <span className="font-semibold text-neutral-950 dark:text-white">{fmtPrice(activeSignal.htfAnchors.pwh)}</span></div>
                          <div>PWL: <span className="font-semibold text-neutral-950 dark:text-white">{fmtPrice(activeSignal.htfAnchors.pwl)}</span></div>
                          <div>Asia H: <span className="font-semibold text-neutral-950 dark:text-white">{fmtPrice(activeSignal.htfAnchors.asianHigh)}</span></div>
                          <div>Asia L: <span className="font-semibold text-neutral-950 dark:text-white">{fmtPrice(activeSignal.htfAnchors.asianLow)}</span></div>
                        </div>
                        {activeSignal.htfAnchors.wallCheck.warning && (
                          <p className={`text-[11px] font-medium ${activeSignal.htfAnchors.wallCheck.blockedIntoWall ? "text-rose-700 dark:text-rose-400" : "text-amber-700 dark:text-amber-400"}`}>
                            {activeSignal.htfAnchors.wallCheck.warning}
                          </p>
                        )}
                      </div>
                    )}

                    {activeSignal.externalFlow && (
                      <div className="space-y-1 pt-1 border-t border-neutral-100 dark:border-dpx-border">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-neutral-900 dark:text-white">
                            Independent Flow ({activeSignal.externalFlow.assetClass.toUpperCase()})
                          </span>
                          <span
                            className={`text-[11px] font-mono font-bold ${
                              activeSignal.externalFlow.alignment === "CONFIRMS"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : activeSignal.externalFlow.alignment === "VETO"
                                  ? "text-rose-700 dark:text-rose-400"
                                  : activeSignal.externalFlow.alignment === "HEADWIND"
                                    ? "text-amber-700 dark:text-amber-400"
                                    : "text-neutral-500"
                            }`}
                          >
                            {activeSignal.externalFlow.alignment}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-600 dark:text-neutral-300">
                          {activeSignal.externalFlow.summary}
                        </p>
                        {activeSignal.externalFlow.macroBenchmarks.length > 0 && (
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                            {activeSignal.externalFlow.macroBenchmarks.map((b) => (
                              <span key={b.symbol}>{b.momentumNote}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {activeSignal.outcomeGrade && (
                      <div className="pt-1 border-t border-neutral-100 dark:border-dpx-border text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300 flex flex-wrap items-center justify-between gap-2">
                        <span>Outcome Grade: <strong className="text-neutral-950 dark:text-white">{activeSignal.outcomeGrade.status.replace(/_/g, " ")}</strong></span>
                        <span>{activeSignal.outcomeGrade.note}</span>
                      </div>
                    )}
                  </section>
                )}

                {/* 3. AI Devil's Advocate Critique & Authentic Trader Read */}
                <section className="space-y-3 pb-4 border-b border-neutral-100 dark:border-dpx-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h4 className="text-sm font-display font-bold text-neutral-950 dark:text-white inline-flex items-center gap-1.5">
                        <Brain className="w-4 h-4 text-dpx-teal" />
                        AI Devil&apos;s Advocate Critique
                      </h4>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {activeSignal.devilsAdvocate?.source === "ai_model"
                          ? `Reviewed by ${activeSignal.devilsAdvocate.providerLabel || "AI model"}`
                          : "Rule summary only — run AI critique for skeptical trap review"}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={aiReviewingId === activeSignal.id || activeSignal.action === "NO TRADE"}
                      onClick={() => {
                        setAiReviewingId(activeSignal.id);
                        void apiRequest<{ signal: VaultSignalRecord; overview: VaultApiResponse }>(
                          `/api/admin/signal-vault/${encodeURIComponent(activeSignal.id)}/ai-review`,
                          "POST"
                        )
                          .then((res) => {
                            applyOverview(res.overview);
                            onFlashNotice?.(`AI Devil's Advocate reviewed ${activeSignal.symbol}.`);
                          })
                          .catch((err) => onReportError?.(err instanceof Error ? err.message : String(err)))
                          .finally(() => setAiReviewingId(null));
                      }}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-semibold text-neutral-900 dark:text-white hover:border-dpx-teal transition cursor-pointer disabled:opacity-45"
                    >
                      {aiReviewingId === activeSignal.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
                      ) : (
                        <Brain className="w-3.5 h-3.5 text-dpx-teal" />
                      )}
                      {activeSignal.devilsAdvocate?.source === "ai_model" ? "Re-Run Critique" : "Run AI Critique"}
                    </button>
                  </div>

                  {activeSignal.devilsAdvocate && (
                    <div className="space-y-2.5 rounded-lg bg-neutral-50 dark:bg-dpx-elevated/60 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                        <span
                          className={`font-bold ${
                            activeSignal.devilsAdvocate.verdict === "APPROVE_SELECTIVE"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : activeSignal.devilsAdvocate.verdict === "SKIP_TRAP"
                                ? "text-rose-700 dark:text-rose-400"
                                : "text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {activeSignal.devilsAdvocate.verdict.replace(/_/g, " ")} · Conviction {activeSignal.devilsAdvocate.convictionAfterCritique}/100
                        </span>
                        <span className="text-[11px] text-neutral-500">
                          Stop-Hunt Risk: {activeSignal.devilsAdvocate.stopHuntRisk}
                        </span>
                      </div>

                      <p className="text-[13px] text-neutral-900 dark:text-white leading-relaxed">
                        {activeSignal.devilsAdvocate.humanTraderNote}
                      </p>

                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                          Case Against Taking This Trade:
                        </div>
                        <ul className="space-y-0.5 text-[11px] text-neutral-600 dark:text-neutral-300 pl-4 list-disc">
                          {activeSignal.devilsAdvocate.bearCaseAgainstSetup.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                        <div>
                          <span className="font-semibold text-neutral-900 dark:text-white">Nearest Trap: </span>
                          {activeSignal.devilsAdvocate.nearestTrapOrInducement}
                        </div>
                        <div>
                          <span className="font-semibold text-neutral-900 dark:text-white">Trigger First: </span>
                          {activeSignal.devilsAdvocate.whatMustHappenFirst}
                        </div>
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span className="font-semibold">SL Buffer: </span>
                        {activeSignal.devilsAdvocate.stopBufferAdvice}
                      </div>
                    </div>
                  )}

                  {!activeSignal.devilsAdvocate && (
                    <div className="space-y-1.5 text-[13px] text-neutral-700 dark:text-neutral-200 leading-relaxed max-w-[70ch]">
                      <p>{activeSignal.humanTraderRead.openingRead}</p>
                      <p>{activeSignal.humanTraderRead.patienceAndTrigger}</p>
                      <p>{activeSignal.humanTraderRead.invalidationAndPlan}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 italic">
                        {activeSignal.humanTraderRead.mindsetNote}
                      </p>
                    </div>
                  )}
                </section>

                {/* Optional verified chart snapshot */}
                {activeSignal.chartSvgDataUrl && (
                  <section className="space-y-2 pb-5 border-b border-neutral-100 dark:border-dpx-border">
                    <h4 className="text-xs font-semibold text-neutral-950 dark:text-white">
                      Chart Snapshot at Scan Time
                    </h4>
                    <img
                      src={activeSignal.chartSvgDataUrl}
                      alt={`${activeSignal.symbol} chart snapshot`}
                      className="w-full rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-950"
                      referrerPolicy="no-referrer"
                    />
                  </section>
                )}

                {/* 4. Follow-Up Status, Notes & Delete */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vault-followup-status"
                      className="text-xs font-semibold text-neutral-950 dark:text-white"
                    >
                      Follow-Up Stage &amp; Desk Notes
                    </label>
                    <select
                      id="vault-followup-status"
                      value={activeSignal.followUpStatus}
                      onChange={(e) =>
                        void handleSavePatch(activeSignal, {
                          followUpStatus: e.target.value as VaultFollowUpStatus,
                          saved: true,
                        })
                      }
                      className="min-h-[34px] px-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs text-neutral-950 dark:text-white cursor-pointer"
                    >
                      <option value="watching">Watching</option>
                      <option value="ready">Ready to Place</option>
                      <option value="placed">Placed / Active</option>
                      <option value="skipped">Skipped</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>

                  <textarea
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    rows={3}
                    placeholder="Write your follow-up reminder (e.g. waiting for London sweep of 1.0810, partial at TP1)..."
                    aria-label="Follow-up desk notes"
                    className="w-full rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated p-3 text-xs text-neutral-950 dark:text-white focus:outline-none focus:border-dpx-teal"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDeleteSignal(activeSignal)}
                      disabled={deletingId === activeSignal.id}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Signal
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleSavePatch(activeSignal, {
                          saved: true,
                          adminNotes: noteDraft,
                        })
                      }
                      disabled={savingId === activeSignal.id}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-dpx-teal text-black text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                    >
                      {savingId === activeSignal.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      )}
                      Save Follow-Up Note
                    </button>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
