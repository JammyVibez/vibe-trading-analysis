import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wifi,
  WifiOff,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import {
  fetchJsonWithWarmup,
  getAuthToken,
  isClientPremium,
  isClientStaffRole,
} from "../apiClient";
import type { IctDrawing, MarketFeedStatus, OHLCVBar, PlatformViewTab, UserProfile } from "../types";
import { IctLightweightChart } from "./IctLightweightChart";
import { PremiumGateCard } from "./PremiumGateCard";
import { PremiumScalpSignalsView } from "./PremiumScalpSignalsView";
import {
  EnhancedSmcPanel,
  LearningDiagnosticsPanel,
  MarketIntelPanel,
  QualityBreakdownPanel,
  ScalpingBacktestPanel,
  type EnhancedSmcData,
  type LearningDiagnosticsData,
  type MarketIntelData,
  type QualityBreakdownData,
} from "./ScalpingV2Panels";

const SCALPING_TIMEFRAMES = ["1m", "3m", "5m", "15m", "30m", "1h", "4h", "1d"] as const;
type ScalpingTimeframe = (typeof SCALPING_TIMEFRAMES)[number];
type ScalpingBias = "Bullish" | "Bearish" | "Neutral";
type ScalpingSignalStatus =
  | "Setup identified"
  | "Setup confirmed"
  | "Waiting for retracement"
  | "Entry zone reached"
  | "Entry triggered"
  | "Active"
  | "TP reached"
  | "SL reached"
  | "Invalidated"
  | "Expired"
  | "Monitoring"
  | "Waiting for confirmation"
  | "Waiting for entry"
  | "Analysing";

type SpreadExecutionPolicy = "block_when_unavailable" | "allow_with_warning";
type ScalpingSpreadStatus = "ok" | "wide" | "unavailable";

interface ScalpingTimeframeSnapshot {
  timeframe: ScalpingTimeframe;
  role: "bias" | "structure" | "entry";
  available: boolean;
  bias: ScalpingBias;
  trend: string;
  latestEvent: string;
  rsi14: number | null;
  momentumLabel: ScalpingBias;
  lastClose: number | null;
  lastBarTime: string | null;
  provider: string | null;
  error?: string;
}

interface ScalpingStepCheck {
  step: number;
  label: string;
  passed: boolean;
  detail: string;
}

interface ScalpingIctDetections {
  liquiditySweeps: Array<{ direction: "bullish" | "bearish"; poolKind: string; level: number; date: string; reason: string }>;
  buySideLiquidity: Array<{ kind: string; price: number; swept: boolean }>;
  sellSideLiquidity: Array<{ kind: string; price: number; swept: boolean }>;
  equalHighs: Array<{ price: number; swept: boolean }>;
  equalLows: Array<{ price: number; swept: boolean }>;
  bosEvents: Array<{ direction: "bullish" | "bearish"; level: number; date: string; hasDisplacement: boolean }>;
  chochEvents: Array<{ direction: "bullish" | "bearish"; level: number; date: string; hasDisplacement: boolean }>;
  orderBlocks: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean; reason: string }>;
  fvgs: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean }>;
  ifvgs: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean }>;
  displacements: Array<{ direction: "bullish" | "bearish"; atrMultiple: number; bodyRatio: number; date: string }>;
  premiumDiscount: {
    zone: "Premium" | "Discount" | "Equilibrium";
    rangeHigh: number;
    rangeLow: number;
    equilibrium: number;
    inOteZone: boolean;
  };
  supportLevels: number[];
  resistanceLevels: number[];
  momentum: {
    rsi14: number | null;
    label: ScalpingBias;
    emaFastVsSlow: string;
    atr14: number;
  };
}

interface ScalpingSignalRecord {
  id: string;
  symbol: string;
  direction: "BUY" | "SELL";
  timeframe: ScalpingTimeframe;
  entryPrice: number;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  takeProfit: number;
  takeProfit2: number | null;
  invalidationLevel: number;
  riskRewardRatio: number;
  setupName: string;
  marketBias: ScalpingBias;
  htfBias: ScalpingBias;
  technicalExplanation: string;
  confidenceScore: number;
  spreadBps: number | null;
  spreadStatus?: ScalpingSpreadStatus;
  spreadLabel?: string;
  status: ScalpingSignalStatus;
  entryValidationState?: string;
  entryStatusLabel?: string;
  orderType?: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | null;
  currentLivePrice?: number | null;
  distanceToZonePrice?: number | null;
  distanceToZonePct?: number | null;
  missedEntry?: boolean;
  triggeredPrice?: number | null;
  setupConfirmedAt?: string | null;
  entryZoneReachedAt?: string | null;
  lastCheckedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  triggeredAt: string | null;
  closedAt: string | null;
  closePrice: number | null;
  outcomeReason: string | null;
  realizedRMultiple: number | null;
  durationMinutes: number | null;
  provider: string;
  publishedToPremium?: boolean;
  entryModelLabel?: string;
  counterTrend?: boolean;
  riskLevel?: "Standard" | "Elevated";
  spreadAdjustedRR?: number | null;
  calibratedProbabilityPct?: number | null;
  marketRegimeLabel?: string;
  invalidationText?: string;
  checklist: ScalpingStepCheck[];
}

interface ScalpingConfig {
  enabled: boolean;
  instruments: string[];
  defaultTimeframe: ScalpingTimeframe;
  timeframePreset?: "precision_scalp" | "balanced_intraday" | "htf_swing" | "custom";
  minRiskReward: number;
  minConfidence: number;
  maxSpreadBps: number;
  spreadPolicy?: SpreadExecutionPolicy;
  autoExpireMinutes: number;
  notificationsEnabled: boolean;
  autoPublishToPremium?: boolean;
}

interface ScalpingPerformanceStats {
  totalSignals: number;
  confirmedOutcomes: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  averageRiskReward: number | null;
  profitFactor: number | null;
  averageDurationMinutes: number | null;
  activeCount: number;
  pendingCount: number;
  invalidatedCount: number;
  expiredCount: number;
  netRMultiple: number;
}

interface ScalpingOpportunitySummary {
  symbol: string;
  timeframe: ScalpingTimeframe;
  marketBias: ScalpingBias;
  htfBias: ScalpingBias;
  biasScore: number;
  dataAvailable: boolean;
  provider: string;
  currentPrice: number | null;
  spreadBps: number | null;
  spreadStatus?: ScalpingSpreadStatus;
  spreadLabel?: string;
  setupDirection: "BUY" | "SELL" | "NO TRADE";
  entryValidationState?: string;
  entryStatusLabel?: string;
  orderType?: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | "NONE";
  entryLow?: number | null;
  entryHigh?: number | null;
  distanceToZonePct?: number | null;
  setupName: string;
  confidenceScore: number;
  passedSteps: number;
  missingConditions: string[];
  updatedAt: string;
  error?: string;
}

interface ScalpingFeedStatus {
  symbol: string;
  provider: string;
  connectionState: "connected_ws" | "polling_rest" | "reconnecting" | "delayed" | "unavailable";
  lastPrice: number | null;
  bidPrice: number | null;
  askPrice: number | null;
  spreadPrice: number | null;
  spreadBps: number | null;
  lastUpdatedAt: string | null;
  error?: string;
}

interface ScalpingAnalysisResult {
  symbol: string;
  timeframe: ScalpingTimeframe;
  dataAvailable: boolean;
  dataUnavailableReason: string | null;
  provider: string;
  connectionState: ScalpingFeedStatus["connectionState"];
  lastUpdatedAt: string;
  currentPrice: number | null;
  bidPrice: number | null;
  askPrice: number | null;
  spreadPrice: number | null;
  spreadBps: number | null;
  marketBias: ScalpingBias;
  htfBias: ScalpingBias;
  biasScore: number;
  biasSummary: string;
  timeframeStack: ScalpingTimeframeSnapshot[];
  detections: ScalpingIctDetections | null;
  marketIntel?: MarketIntelData | null;
  enhancedSmc?: EnhancedSmcData | null;
  marketConditions?: {
    favorable: boolean;
    verdictLabel: string;
    reasons: string[];
    warnings: string[];
    regimeLabel: string;
    sessionName: string;
    sessionQuality: string;
    macroRiskActive: boolean;
    macroRiskReason: string | null;
    volatilityState: string;
    spreadStatus: string;
    upcomingHighImpactEvents: Array<{ title: string; currency: string; minutesFromNow: number | null; impact: string }>;
  } | null;
  qualityBreakdown?: QualityBreakdownData | null;
  setupCandidate: {
    ready: boolean;
    setupConfirmed?: boolean;
    entryTriggered?: boolean;
    direction: "BUY" | "SELL" | "NO TRADE";
    candidateDirection?: "BUY" | "SELL" | null;
    entryValidationState?: string;
    entryStatusLabel?: string;
    orderType?: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | "NONE";
    distanceToZonePrice?: number | null;
    distanceToZonePct?: number | null;
    spreadStatus?: ScalpingSpreadStatus;
    spreadLabel?: string;
    missedEntry?: boolean;
    currentPriceAtEval?: number | null;
    triggeredPrice?: number | null;
    triggeredAt?: string | null;
    setupName: string;
    entryModelLabel?: string;
    counterTrend?: boolean;
    riskLevel?: "Standard" | "Elevated";
    spreadAdjustedRR?: number | null;
    expectedDurationLabel?: string;
    invalidationText?: string;
    calibratedProbabilityPct?: number | null;
    confidenceScore: number;
    entryPrice: number | null;
    entryLow: number | null;
    entryHigh: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    takeProfit2: number | null;
    invalidationLevel: number | null;
    riskRewardRatio: number | null;
    explanation: string;
    missingConditions: string[];
    checklist: ScalpingStepCheck[];
  };
  bars: OHLCVBar[];
  drawings: IctDrawing[];
}

interface ScalpingStateResponse {
  config: ScalpingConfig;
  signals: ScalpingSignalRecord[];
  performance: ScalpingPerformanceStats;
  learning?: LearningDiagnosticsData;
  presets?: Array<{ id: string; label: string; description: string }>;
  opportunities: ScalpingOpportunitySummary[];
  feeds: ScalpingFeedStatus[];
  lastScanAt: string | null;
}

interface ScalpingModeViewProps {
  user: UserProfile;
  initialSymbol?: string;
  initialTimeframe?: string;
  onNavigate?: (tab: PlatformViewTab) => void;
}

const SCALPING_CHART_DEFAULTS = {
  order_block: true,
  supply_demand: true,
  fvg: true,
  pdh_pdl: true,
  entry_zone: true,
  sl_tp: true,
  structure_events: true,
  liquidity_pool: true,
  support_resistance: true,
  pwh_pwl: false,
  fibonacci: false,
  premium_discount: false,
  sessions: false,
};

function fmtPx(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toFixed(2);
  if (abs >= 10) return val.toFixed(3);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

function fmtSpreadPx(spread: number | null | undefined, refPrice: number | null | undefined): string {
  if (spread === null || spread === undefined || !Number.isFinite(spread)) return "—";
  const ref = Math.abs(refPrice ?? 0);
  if (ref >= 100) return spread.toFixed(2);
  if (ref >= 10) return spread.toFixed(3);
  return spread.toFixed(5);
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function biasClasses(bias: ScalpingBias): string {
  if (bias === "Bullish") return "text-emerald-500 border-emerald-500/30 bg-emerald-500/10";
  if (bias === "Bearish") return "text-rose-500 border-rose-500/30 bg-rose-500/10";
  return "text-neutral-500 dark:text-dpx-muted border-dpx-border bg-neutral-100/60 dark:bg-white/[0.04]";
}

function statusClasses(status: ScalpingSignalStatus): string {
  switch (status) {
    case "Entry triggered":
    case "Active":
      return "text-dpx-teal border-dpx-teal/35 bg-dpx-teal/10";
    case "Entry zone reached":
      return "text-sky-500 border-sky-500/35 bg-sky-500/10";
    case "TP reached":
      return "text-emerald-500 border-emerald-500/35 bg-emerald-500/10";
    case "SL reached":
      return "text-rose-500 border-rose-500/35 bg-rose-500/10";
    case "Setup confirmed":
    case "Waiting for retracement":
    case "Waiting for confirmation":
    case "Waiting for entry":
    case "Monitoring":
      return "text-amber-500 border-amber-500/35 bg-amber-500/10";
    case "Setup identified":
    case "Analysing":
      return "text-sky-500 border-sky-500/35 bg-sky-500/10";
    case "Invalidated":
    case "Expired":
    default:
      return "text-neutral-500 dark:text-dpx-muted border-dpx-border bg-neutral-100/50 dark:bg-white/[0.04]";
  }
}

function isPendingStatus(status: ScalpingSignalStatus): boolean {
  return (
    status === "Setup identified" ||
    status === "Setup confirmed" ||
    status === "Waiting for retracement" ||
    status === "Entry zone reached" ||
    status === "Monitoring" ||
    status === "Waiting for confirmation" ||
    status === "Waiting for entry" ||
    status === "Analysing"
  );
}

export const ScalpingModeView: React.FC<ScalpingModeViewProps> = ({
  user,
  initialSymbol,
  initialTimeframe,
  onNavigate,
}) => {
  // Strict role split: Admin/Staff -> Full AI Engine | Premium -> Read-only Scalp Signals | Free -> Upgrade Gate
  if (!isClientStaffRole(user.role)) {
    if (isClientPremium(user)) {
      return <PremiumScalpSignalsView />;
    }
    return (
      <PremiumGateCard
        featureName="VIP AI Scalp Signals"
        headline="Institutional-grade scalp signals — zero guesswork"
        description="Upgrade to DPX Premium to unlock live AI-verified scalping setups published directly by our senior desk with exact entry zones, stop loss, take profit, R:R, invalidation rules, and honest win-rate tracking."
        highlights={[
          "Live published Forex, Gold & Crypto scalp setups",
          "Exact entry zones, structural SL & spread-adjusted R:R",
          "Setup quality score separated from empirical win rate",
          "Built-in position size calculator (no broker access)",
        ]}
        onUpgrade={() => onNavigate?.("membership")}
      />
    );
  }
  return (
    <AdminScalpingEngineView
      user={user}
      initialSymbol={initialSymbol}
      initialTimeframe={initialTimeframe}
    />
  );
};

const AdminScalpingEngineView: React.FC<ScalpingModeViewProps> = ({
  initialSymbol,
  initialTimeframe,
}) => {
  const [deskState, setDeskState] = useState<ScalpingStateResponse | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialSymbol || "BTC-USDT");
  const [selectedTf, setSelectedTf] = useState<ScalpingTimeframe>(
    (SCALPING_TIMEFRAMES.includes((initialTimeframe || "").toLowerCase() as ScalpingTimeframe)
      ? (initialTimeframe || "5m").toLowerCase()
      : "5m") as ScalpingTimeframe
  );
  const [customSymbol, setCustomSymbol] = useState("");
  const [analysis, setAnalysis] = useState<ScalpingAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanningAll, setScanningAll] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signalTab, setSignalTab] = useState<"opportunities" | "pending" | "active" | "history">(
    "opportunities"
  );
  const [detailTab, setDetailTab] = useState<
    "checklist" | "market_intel" | "detections" | "quality" | "backtest" | "learning"
  >("checklist");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [liveFeeds, setLiveFeeds] = useState<Record<string, ScalpingFeedStatus>>({});
  const [sseConnected, setSseConnected] = useState(false);
  const initializedRef = useRef(false);
  const reqIdRef = useRef(0);
  const symKey = (s: string | null | undefined) => (s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

  const loadState = useCallback(async () => {
    const { ok, data } = await fetchJsonWithWarmup("/api/scalping/state");
    if (ok && data) {
      const st = data as ScalpingStateResponse;
      setDeskState(st);
      const map: Record<string, ScalpingFeedStatus> = {};
      for (const f of st.feeds || []) map[f.symbol] = f;
      setLiveFeeds(map);
      if (!initializedRef.current && !initialSymbol && st.config.instruments[0]) {
        initializedRef.current = true;
        setSelectedSymbol(st.config.instruments[0]);
        setSelectedTf(st.config.defaultTimeframe || "5m");
      }
    }
  }, [initialSymbol]);

  const runAnalysis = useCallback(
    async (symbol: string, tf: ScalpingTimeframe, persistSignal = true) => {
      const reqId = ++reqIdRef.current;
      setAnalyzing(true);
      setErrorMsg(null);
      setAnalysis((prev) =>
        prev && symKey(prev.symbol) === symKey(symbol) && prev.timeframe === tf ? prev : null
      );
      try {
        const { ok, data } = await fetchJsonWithWarmup("/api/scalping/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbol, timeframe: tf, persistSignal }),
        });
        if (reqId !== reqIdRef.current) return;
        if (!ok) {
          setErrorMsg(data?.detail || `DATA UNAVAILABLE for ${symbol} (${tf}).`);
          setAnalysis(null);
          return;
        }
        if (data?.analysis) {
          setAnalysis(data.analysis as ScalpingAnalysisResult);
        }
        if (data?.state) {
          setDeskState(data.state as ScalpingStateResponse);
        }
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : "DATA UNAVAILABLE");
        setAnalysis(null);
      } finally {
        if (reqId === reqIdRef.current) {
          setAnalyzing(false);
        }
      }
    },
    []
  );

  // Initial load + run analysis for selected symbol
  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    void runAnalysis(selectedSymbol, selectedTf, false);
  }, [selectedSymbol, selectedTf, runAnalysis]);

  // Real-time SSE updates from scalpingService
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    const es = new EventSource(`/api/scalping/stream?token=${encodeURIComponent(token)}`);
    es.onopen = () => setSseConnected(true);
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data || "{}") as {
          type?: string;
          state?: ScalpingStateResponse;
          feed?: ScalpingFeedStatus;
          signal?: ScalpingSignalRecord;
        };
        if (msg.type === "connected" && msg.state) {
          setDeskState(msg.state);
          const map: Record<string, ScalpingFeedStatus> = {};
          for (const f of msg.state.feeds || []) map[f.symbol] = f;
          setLiveFeeds(map);
        } else if (msg.type === "feed" && msg.feed) {
          setLiveFeeds((prev) => ({ ...prev, [msg.feed!.symbol]: msg.feed! }));
        } else if (msg.type === "scan_complete" && msg.state) {
          setDeskState(msg.state);
        } else if (
          (msg.type === "signal_created" || msg.type === "signal_update") &&
          msg.signal
        ) {
          void loadState();
        }
      } catch {
        // ignore malformed frame
      }
    };
    es.onerror = () => setSseConnected(false);
    return () => es.close();
  }, [loadState]);

  const updateConfig = async (patch: Partial<ScalpingConfig>) => {
    setToggling(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/scalping/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (ok && data) {
        setDeskState(data as ScalpingStateResponse);
      }
    } finally {
      setToggling(false);
    }
  };

  const handleScanNow = async () => {
    setScanningAll(true);
    setErrorMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/scalping/scan-now", {
        method: "POST",
      });
      if (!ok) {
        setErrorMsg(data?.detail || "Watchlist scan failed.");
        return;
      }
      if (data?.state) setDeskState(data.state as ScalpingStateResponse);
      await runAnalysis(selectedSymbol, selectedTf, true);
    } finally {
      setScanningAll(false);
    }
  };

  const handleAddInstrument = async (e: React.FormEvent) => {
    e.preventDefault();
    const sym = customSymbol.trim().toUpperCase();
    if (!sym || !deskState) return;
    setCustomSymbol("");
    const nextList = Array.from(new Set([...deskState.config.instruments, sym]));
    await updateConfig({ instruments: nextList });
    setSelectedSymbol(sym);
  };

  const handleRemoveInstrument = async (sym: string) => {
    if (!deskState || deskState.config.instruments.length <= 1) return;
    const nextList = deskState.config.instruments.filter((s) => s !== sym);
    await updateConfig({ instruments: nextList });
    if (selectedSymbol === sym && nextList[0]) {
      setSelectedSymbol(nextList[0]);
    }
  };

  const handleDismissSignal = async (id: string) => {
    const { ok, data } = await fetchJsonWithWarmup(`/api/scalping/signals/${encodeURIComponent(id)}/dismiss`, {
      method: "POST",
    });
    if (ok && data?.state) setDeskState(data.state as ScalpingStateResponse);
  };

  const handleDeleteSignal = async (id: string) => {
    const { ok, data } = await fetchJsonWithWarmup(`/api/scalping/signals/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (ok && data?.state) setDeskState(data.state as ScalpingStateResponse);
  };

  const handleTogglePublish = async (id: string, nextPublished: boolean) => {
    const { ok, data } = await fetchJsonWithWarmup(`/api/scalping/signals/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ published: nextPublished }),
    });
    if (ok && data?.state) setDeskState(data.state as ScalpingStateResponse);
  };

  const config = deskState?.config;
  const perf = deskState?.performance;
  const signals = useMemo(() => deskState?.signals ?? [], [deskState?.signals]);
  const opportunities = useMemo(() => deskState?.opportunities ?? [], [deskState?.opportunities]);

  const pendingSignals = useMemo(
    () => signals.filter((s) => isPendingStatus(s.status)),
    [signals]
  );
  const activeSignals = useMemo(
    () => signals.filter((s) => s.status === "Active" || s.status === "Entry triggered"),
    [signals]
  );
  const historySignals = useMemo(
    () =>
      signals.filter(
        (s) =>
          s.status === "TP reached" ||
          s.status === "SL reached" ||
          s.status === "Invalidated" ||
          s.status === "Expired"
      ),
    [signals]
  );

  const matchedAnalysis =
    analysis && symKey(analysis.symbol) === symKey(selectedSymbol) && analysis.timeframe === selectedTf
      ? analysis
      : null;
  const activeFeed =
    liveFeeds[selectedSymbol] ??
    Object.values(liveFeeds).find((f) => symKey(f.symbol) === symKey(selectedSymbol));

  const displayPrice = activeFeed?.lastPrice ?? matchedAnalysis?.currentPrice ?? null;
  const displayBid = activeFeed?.bidPrice ?? matchedAnalysis?.bidPrice ?? null;
  const displayAsk = activeFeed?.askPrice ?? matchedAnalysis?.askPrice ?? null;
  const displaySpreadBps = activeFeed?.spreadBps ?? matchedAnalysis?.spreadBps ?? null;
  const displaySpreadPx = activeFeed?.spreadPrice ?? matchedAnalysis?.spreadPrice ?? null;
  const displayProvider =
    activeFeed?.provider && activeFeed.provider !== "Pending stream"
      ? activeFeed.provider
      : matchedAnalysis?.provider || (analyzing ? "Connecting…" : "Unavailable");
  const isFeedLoading = analyzing && !activeFeed && !matchedAnalysis && !errorMsg;
  const displayConnection =
    activeFeed?.connectionState ?? matchedAnalysis?.connectionState ?? "unavailable";
  const displayUpdatedAt = activeFeed?.lastUpdatedAt ?? matchedAnalysis?.lastUpdatedAt ?? null;
  const isDataUnavailable =
    !analyzing && (Boolean(errorMsg) || (matchedAnalysis !== null && !matchedAnalysis.dataAvailable));

  const chartFeedStatus: MarketFeedStatus | undefined = matchedAnalysis
    ? {
        provider: displayProvider,
        dataFreshness:
          displayConnection === "connected_ws"
            ? "live_ws"
            : displayConnection === "delayed"
              ? "delayed"
              : displayConnection === "unavailable"
                ? "unavailable"
                : "live_rest",
        lastUpdatedAt: displayUpdatedAt || new Date().toISOString(),
        wsSupported: displayConnection === "connected_ws",
      }
    : undefined;

  return (
    <div className="space-y-4">
      {/* Top Command Header */}
      <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Zap className="w-4 h-4 text-dpx-teal shrink-0" />
              <h1 className="font-display font-bold text-lg text-neutral-950 dark:text-white tracking-tight">
                AI Scalping Mode
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  config?.enabled
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-500"
                    : "border-dpx-border bg-neutral-100/60 dark:bg-white/[0.04] text-neutral-500 dark:text-dpx-muted"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    config?.enabled ? "bg-emerald-500 animate-pulse" : "bg-neutral-400"
                  }`}
                />
                {config?.enabled ? "Monitoring ON" : "Monitoring OFF"}
              </span>
            </div>
            <p className="text-xs text-neutral-500 dark:text-dpx-muted max-w-[68ch]">
              Admin-only multi-timeframe ICT/SMC scalping engine (1M–1D) with market condition filtering, causal backtesting, and self-evaluation. Verified signals can be published read-only to Premium members — manual execution only.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void updateConfig({ enabled: !config?.enabled })}
              disabled={toggling || !config}
              className={`min-h-[38px] px-3.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${
                config?.enabled
                  ? "bg-rose-500/10 border-rose-500/40 text-rose-500 hover:bg-rose-500/20"
                  : "bg-dpx-teal border-dpx-teal text-black hover:brightness-105"
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {config?.enabled ? "Turn Scalping OFF" : "Turn Scalping ON"}
            </button>

            <button
              type="button"
              onClick={() => void handleScanNow()}
              disabled={scanningAll}
              className="min-h-[38px] px-3 rounded-md border border-dpx-border bg-neutral-50 dark:bg-white/[0.03] hover:border-dpx-teal/50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanningAll ? "animate-spin text-dpx-teal" : ""}`} />
              {scanningAll ? "Scanning…" : "Scan All Pairs"}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              aria-expanded={settingsOpen}
              className="min-h-[38px] px-3 rounded-md border border-dpx-border bg-neutral-50 dark:bg-white/[0.03] hover:border-dpx-teal/50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Rules
            </button>
          </div>
        </div>

        {/* Live Data Feed Status Strip */}
        <div className="mt-3 pt-3 border-t border-dpx-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
            <span className="inline-flex items-center gap-1.5">
              {isFeedLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
              ) : displayConnection === "unavailable" ? (
                <WifiOff className="w-3.5 h-3.5 text-rose-500" />
              ) : (
                <Wifi
                  className={`w-3.5 h-3.5 ${
                    displayConnection === "connected_ws" ? "text-emerald-500" : "text-amber-500"
                  }`}
                />
              )}
              <span className="font-semibold text-neutral-900 dark:text-white">
                {isFeedLoading
                  ? "CONNECTING…"
                  : displayConnection === "connected_ws"
                    ? "LIVE WS"
                    : displayConnection === "polling_rest"
                      ? "LIVE REST"
                      : displayConnection === "reconnecting"
                        ? "RECONNECTING"
                        : displayConnection === "delayed"
                          ? "DELAYED"
                          : "DATA UNAVAILABLE"}
              </span>
            </span>
            <span className="text-neutral-500 dark:text-dpx-muted">
              Provider: <strong className="text-neutral-900 dark:text-white">{displayProvider}</strong>
            </span>
            <span className="text-neutral-500 dark:text-dpx-muted">
              Updated: <strong className="text-neutral-900 dark:text-white">{fmtTime(displayUpdatedAt)}</strong>
            </span>
            <span className="text-neutral-500 dark:text-dpx-muted">
              Stream: <strong className={sseConnected ? "text-emerald-500" : "text-amber-500"}>{sseConnected ? "Synced" : "Polling"}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
            <span className="text-neutral-500 dark:text-dpx-muted">
              Price: <strong className="text-neutral-950 dark:text-white">{fmtPx(displayPrice)}</strong>
            </span>
            <span className="text-neutral-500 dark:text-dpx-muted">
              Bid: <strong className="text-emerald-500">{fmtPx(displayBid)}</strong>
            </span>
            <span className="text-neutral-500 dark:text-dpx-muted">
              Ask: <strong className="text-rose-500">{fmtPx(displayAsk)}</strong>
            </span>
            <span className="text-neutral-500 dark:text-dpx-muted">
              Spread:{" "}
              {displaySpreadBps !== null ? (
                <strong className="text-neutral-950 dark:text-white">
                  {displaySpreadBps < 0.1 ? displaySpreadBps.toFixed(3) : displaySpreadBps.toFixed(2)} bps
                  {displaySpreadPx !== null ? ` (${fmtSpreadPx(displaySpreadPx, displayPrice)})` : ""}
                </strong>
              ) : (
                <strong
                  className="text-amber-500"
                  title="This instrument's feed quotes a single price, so there is no bid/ask to measure. Entries follow the Missing Spread Policy in Rules & Alerts."
                >
                  SPREAD DATA UNAVAILABLE (no bid/ask feed)
                </strong>
              )}
            </span>
          </div>
        </div>
      </section>

      {/* Collapsible Rules & Alert Settings */}
      {settingsOpen && config && (
        <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
              Scalping Rules &amp; Alerts
            </h2>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close rules panel"
              className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <label className="space-y-1">
              <span className="block text-[11px] text-neutral-500 dark:text-dpx-muted">Min Risk:Reward</span>
              <input
                type="number"
                step="0.1"
                min="1"
                max="6"
                value={config.minRiskReward}
                onChange={(e) => void updateConfig({ minRiskReward: Number(e.target.value) })}
                className="w-full min-h-[36px] px-2.5 rounded border border-dpx-border bg-transparent font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-neutral-500 dark:text-dpx-muted">Min Confidence (%)</span>
              <input
                type="number"
                step="1"
                min="40"
                max="95"
                value={config.minConfidence}
                onChange={(e) => void updateConfig({ minConfidence: Number(e.target.value) })}
                className="w-full min-h-[36px] px-2.5 rounded border border-dpx-border bg-transparent font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-neutral-500 dark:text-dpx-muted">Max Spread (bps)</span>
              <input
                type="number"
                step="1"
                min="2"
                max="100"
                value={config.maxSpreadBps}
                onChange={(e) => void updateConfig({ maxSpreadBps: Number(e.target.value) })}
                className="w-full min-h-[36px] px-2.5 rounded border border-dpx-border bg-transparent font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-neutral-500 dark:text-dpx-muted">Missing Spread Policy</span>
              <select
                value={config.spreadPolicy ?? "block_when_unavailable"}
                onChange={(e) =>
                  void updateConfig({ spreadPolicy: e.target.value as SpreadExecutionPolicy })
                }
                className="w-full min-h-[36px] px-2 rounded border border-dpx-border bg-white dark:bg-dpx-card text-[11px]"
              >
                <option value="block_when_unavailable">Block Entry</option>
                <option value="allow_with_warning">Warn &amp; Allow</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-neutral-500 dark:text-dpx-muted">Auto-Expire (min)</span>
              <input
                type="number"
                step="5"
                min="15"
                max="720"
                value={config.autoExpireMinutes}
                onChange={(e) => void updateConfig({ autoExpireMinutes: Number(e.target.value) })}
                className="w-full min-h-[36px] px-2.5 rounded border border-dpx-border bg-transparent font-mono"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.notificationsEnabled}
                onChange={(e) => void updateConfig({ notificationsEnabled: e.target.checked })}
                className="accent-dpx-teal"
              />
              <Bell className="w-3.5 h-3.5 text-dpx-teal" />
              Admin notifications (BUY/SELL, entry, invalidation, TP/SL, feed disconnect)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoPublishToPremium !== false}
                onChange={(e) => void updateConfig({ autoPublishToPremium: e.target.checked })}
                className="accent-dpx-teal"
              />
              Auto-publish verified signals to Premium members
            </label>
          </div>
          {deskState?.presets && (
            <div className="pt-2 border-t border-dpx-border flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-neutral-500">Timeframe Stack:</span>
              {deskState.presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void updateConfig({ timeframePreset: p.id as ScalpingConfig["timeframePreset"] })}
                  className={`px-2 py-1 rounded border cursor-pointer ${
                    (config.timeframePreset || "precision_scalp") === p.id
                      ? "bg-dpx-teal text-black border-dpx-teal font-bold"
                      : "border-dpx-border text-neutral-500"
                  }`}
                  title={p.description}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Honest Performance Metrics Strip (Confirmed outcomes only) */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Total Signals</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white mt-0.5">
            {perf?.totalSignals ?? 0}
          </div>
          <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">
            {perf?.pendingCount ?? 0} pending · {perf?.activeCount ?? 0} active
          </div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Wins / Losses</div>
          <div className="font-mono font-bold text-lg mt-0.5">
            <span className="text-emerald-500">{perf?.wins ?? 0}</span>
            <span className="text-neutral-400 mx-1">/</span>
            <span className="text-rose-500">{perf?.losses ?? 0}</span>
          </div>
          <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">
            {perf?.confirmedOutcomes ?? 0} confirmed
          </div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Win Rate</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white mt-0.5">
            {perf?.winRatePct !== null && perf?.winRatePct !== undefined ? `${perf.winRatePct}%` : "—"}
          </div>
          <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Confirmed only</div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Avg Risk:Reward</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white mt-0.5">
            {perf?.averageRiskReward !== null && perf?.averageRiskReward !== undefined
              ? `${perf.averageRiskReward}R`
              : "—"}
          </div>
          <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Planned R:R</div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Profit Factor</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white mt-0.5">
            {perf?.profitFactor !== null && perf?.profitFactor !== undefined
              ? perf.profitFactor.toFixed(2)
              : "—"}
          </div>
          <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">
            Net {perf?.netRMultiple ? `${perf.netRMultiple > 0 ? "+" : ""}${perf.netRMultiple}R` : "0R"}
          </div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Avg Duration</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white mt-0.5">
            {perf?.averageDurationMinutes !== null && perf?.averageDurationMinutes !== undefined
              ? `${perf.averageDurationMinutes}m`
              : "—"}
          </div>
          <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Entry to close</div>
        </div>
      </section>

      {/* Instrument Selector & Timeframe Bar */}
      <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(config?.instruments ?? ["BTC-USDT", "ETH-USDT", "SOL-USDT", "XAUUSD", "EURUSD", "GBPUSD"]).map((sym) => {
            const active = selectedSymbol === sym;
            return (
              <div
                key={sym}
                className={`inline-flex items-center rounded border text-xs font-semibold transition ${
                  active
                    ? "bg-dpx-teal text-black border-dpx-teal"
                    : "border-dpx-border bg-neutral-50 dark:bg-white/[0.03] text-neutral-800 dark:text-neutral-200 hover:border-dpx-teal/50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedSymbol(sym)}
                  className="px-2.5 py-1.5 cursor-pointer"
                >
                  {sym}
                </button>
                {(config?.instruments.length ?? 0) > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${sym}`}
                    onClick={() => void handleRemoveInstrument(sym)}
                    className={`pr-1.5 py-1.5 opacity-60 hover:opacity-100 cursor-pointer ${
                      active ? "text-black" : "text-neutral-400"
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <form onSubmit={(e) => void handleAddInstrument(e)} className="inline-flex items-center gap-1 ml-1">
            <input
              type="text"
              value={customSymbol}
              onChange={(e) => setCustomSymbol(e.target.value)}
              placeholder="Add pair…"
              aria-label="Add trading pair"
              className="w-28 sm:w-32 min-h-[30px] px-2 rounded border border-dpx-border bg-transparent text-xs font-mono"
            />
            <button
              type="submit"
              aria-label="Add instrument"
              className="min-h-[30px] px-2 rounded border border-dpx-border hover:border-dpx-teal text-xs inline-flex items-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-1 shrink-0" role="tablist" aria-label="Scalping timeframe">
          {SCALPING_TIMEFRAMES.map((tf) => {
            const active = selectedTf === tf;
            return (
              <button
                key={tf}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedTf(tf)}
                className={`min-h-[30px] px-2.5 rounded border text-[11px] font-mono font-bold uppercase cursor-pointer transition ${
                  active
                    ? "bg-neutral-950 text-white border-neutral-950 dark:bg-white dark:text-black dark:border-white"
                    : "border-dpx-border text-neutral-600 dark:text-dpx-muted hover:border-dpx-teal/50"
                }`}
              >
                {tf}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => void runAnalysis(selectedSymbol, selectedTf, true)}
            disabled={analyzing}
            aria-label="Analyze selected pair now"
            className="ml-1 min-h-[30px] px-2.5 rounded border border-dpx-teal/40 bg-dpx-teal/10 text-dpx-teal text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {analyzing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Activity className="w-3 h-3" />}
            Run AI Check
          </button>
        </div>
      </section>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: MTF Bias Matrix + Live Chart + ICT/SMC Detections */}
        <div className="xl:col-span-8 space-y-4">
          {/* 7-Timeframe Directional Bias Strip */}
          <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-dpx-teal" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-800 dark:text-neutral-200">
                  Multi-Timeframe Bias ({selectedSymbol})
                </h2>
              </div>
              {matchedAnalysis && matchedAnalysis.dataAvailable && (
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${biasClasses(matchedAnalysis.marketBias)}`}>
                  HTF {matchedAnalysis.htfBias} · Score {matchedAnalysis.biasScore > 0 ? `+${matchedAnalysis.biasScore}` : matchedAnalysis.biasScore}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {(matchedAnalysis?.timeframeStack ?? SCALPING_TIMEFRAMES.map((tf) => ({
                timeframe: tf,
                role: tf === "1d" || tf === "4h" || tf === "1h" ? "bias" : tf === "30m" || tf === "15m" ? "structure" : "entry",
                available: false,
                bias: "Neutral" as ScalpingBias,
                trend: "Loading…",
                latestEvent: "",
                rsi14: null,
                momentumLabel: "Neutral" as ScalpingBias,
                lastClose: null,
                lastBarTime: null,
                provider: null,
              }))).map((item) => (
                <button
                  key={item.timeframe}
                  type="button"
                  onClick={() => setSelectedTf(item.timeframe)}
                  className={`p-2 rounded border text-left transition cursor-pointer ${
                    selectedTf === item.timeframe
                      ? "border-dpx-teal ring-1 ring-dpx-teal/40"
                      : "border-dpx-border hover:border-dpx-teal/40"
                  } ${item.available ? biasClasses(item.bias) : "opacity-65 border-dpx-border"}`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase">
                    <span className="font-bold">{item.timeframe}</span>
                    <span className="opacity-75">{item.role}</span>
                  </div>
                  <div className="text-xs font-bold mt-1">
                    {item.available ? item.bias : analyzing ? "…" : "N/A"}
                  </div>
                  <div className="text-[10px] opacity-80 truncate">
                    {item.available ? (item.rsi14 !== null ? `RSI ${item.rsi14.toFixed(0)}` : item.momentumLabel) : "No feed"}
                  </div>
                </button>
              ))}
            </div>
            {matchedAnalysis?.marketConditions && (
              <div
                className={`mt-2.5 px-3 py-2 rounded border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                  !matchedAnalysis.marketConditions.favorable
                    ? "border-rose-500/35 bg-rose-500/10 text-rose-500"
                    : matchedAnalysis.marketConditions.verdictLabel === "CAUTION"
                      ? "border-amber-500/35 bg-amber-500/10 text-amber-500"
                      : "border-emerald-500/35 bg-emerald-500/10 text-emerald-500"
                }`}
              >
                <span className="font-bold">
                  {matchedAnalysis.marketConditions.verdictLabel}
                </span>
                <span className="font-mono opacity-90">
                  {matchedAnalysis.marketConditions.regimeLabel} · {matchedAnalysis.marketConditions.sessionName} ({matchedAnalysis.marketConditions.sessionQuality}) · Vol: {matchedAnalysis.marketConditions.volatilityState}
                  {matchedAnalysis.marketConditions.macroRiskActive ? " · MACRO EVENT RISK" : ""}
                </span>
              </div>
            )}
            {matchedAnalysis?.biasSummary && (
              <p className="mt-2.5 text-xs text-neutral-600 dark:text-dpx-muted leading-relaxed">
                {matchedAnalysis.biasSummary}
              </p>
            )}
          </section>

          {/* Live Chart or Explicit DATA UNAVAILABLE State */}
          <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card overflow-hidden">
            {isDataUnavailable ? (
              <div className="p-10 text-center space-y-2.5">
                <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
                <div className="font-display font-bold text-base text-rose-500 tracking-wide">
                  DATA UNAVAILABLE
                </div>
                <p className="text-xs text-neutral-500 dark:text-dpx-muted max-w-md mx-auto">
                  {errorMsg || matchedAnalysis?.dataUnavailableReason || `Live candlestick data could not be loaded for ${selectedSymbol} (${selectedTf}). No mock or simulated prices are shown.`}
                </p>
                <button
                  type="button"
                  onClick={() => void runAnalysis(selectedSymbol, selectedTf, false)}
                  className="mt-2 min-h-[36px] px-4 rounded-md bg-dpx-teal text-black text-xs font-bold cursor-pointer"
                >
                  Retry Live Feed
                </button>
              </div>
            ) : !matchedAnalysis && analyzing ? (
              <div className="p-14 flex flex-col items-center justify-center gap-2 text-xs text-neutral-500 dark:text-dpx-muted">
                <Loader2 className="w-5 h-5 animate-spin text-dpx-teal" />
                <span>Loading live {selectedSymbol} ({selectedTf}) candles &amp; running 7-timeframe ICT/SMC analysis…</span>
              </div>
            ) : matchedAnalysis ? (
              <IctLightweightChart
                key={`${matchedAnalysis.symbol}-${matchedAnalysis.timeframe}`}
                symbol={matchedAnalysis.symbol}
                timeframe={matchedAnalysis.timeframe}
                sourceLabel={displayProvider}
                feedStatus={chartFeedStatus}
                bars={matchedAnalysis.bars}
                drawings={matchedAnalysis.drawings}
                defaultEnabledCategories={SCALPING_CHART_DEFAULTS}
              />
            ) : null}
          </section>

          {/* 6-Tab Advanced AI Intelligence, Backtest & Self-Evaluation Workspace */}
          {matchedAnalysis && matchedAnalysis.dataAvailable && (
            <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1" role="tablist">
                  {[
                    { id: "checklist" as const, label: "9-Step Entry" },
                    { id: "market_intel" as const, label: "Market Intel" },
                    { id: "detections" as const, label: "ICT/SMC Context" },
                    { id: "quality" as const, label: "Quality vs Prob" },
                    { id: "backtest" as const, label: "Backtest Lab" },
                    { id: "learning" as const, label: "Learning" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={detailTab === tab.id}
                      onClick={() => setDetailTab(tab.id)}
                      className={`px-2.5 py-1.5 rounded border text-[11px] font-semibold cursor-pointer ${
                        detailTab === tab.id
                          ? "bg-dpx-teal text-black border-dpx-teal"
                          : "border-dpx-border text-neutral-600 dark:text-dpx-muted"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                    matchedAnalysis.setupCandidate.entryTriggered
                      ? matchedAnalysis.setupCandidate.direction === "BUY"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
                        : "border-rose-500/40 bg-rose-500/10 text-rose-500"
                      : matchedAnalysis.setupCandidate.setupConfirmed
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-500"
                        : "border-dpx-border text-neutral-500 dark:text-dpx-muted"
                  }`}
                >
                  {matchedAnalysis.setupCandidate.entryStatusLabel ||
                    (matchedAnalysis.setupCandidate.entryTriggered
                      ? `ENTRY TRIGGERED: ${matchedAnalysis.setupCandidate.direction}`
                      : "NO TRADE")}{" "}
                  ({matchedAnalysis.setupCandidate.confidenceScore}%)
                </span>
              </div>

              {detailTab === "checklist" ? (
                <div className="space-y-2">
                  <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    {matchedAnalysis.setupCandidate.explanation}
                  </p>
                  <div className="divide-y divide-dpx-border border border-dpx-border rounded">
                    {matchedAnalysis.setupCandidate.checklist.map((step) => (
                      <div key={step.step} className="px-3 py-2 flex items-start gap-2.5 text-xs">
                        {step.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-neutral-900 dark:text-white">
                            {step.step}. {step.label}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted mt-0.5">
                            {step.detail}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : detailTab === "market_intel" && matchedAnalysis.marketIntel ? (
                <MarketIntelPanel data={matchedAnalysis.marketIntel} />
              ) : detailTab === "quality" && matchedAnalysis.qualityBreakdown ? (
                <QualityBreakdownPanel data={matchedAnalysis.qualityBreakdown} />
              ) : detailTab === "backtest" ? (
                <ScalpingBacktestPanel defaultSymbol={matchedAnalysis.symbol} defaultTf={matchedAnalysis.timeframe} />
              ) : detailTab === "learning" ? (
                <LearningDiagnosticsPanel data={deskState?.learning} />
              ) : matchedAnalysis.enhancedSmc ? (
                <EnhancedSmcPanel data={matchedAnalysis.enhancedSmc} />
              ) : matchedAnalysis.detections ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div className="p-2.5 rounded border border-dpx-border space-y-1">
                    <div className="font-bold text-[11px] uppercase tracking-wider text-dpx-teal">Liquidity &amp; Sweeps</div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      Sweeps: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.liquiditySweeps.length}</strong>
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      BSL / SSL: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.buySideLiquidity.length} / {matchedAnalysis.detections.sellSideLiquidity.length}</strong>
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      EQH / EQL: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.equalHighs.length} / {matchedAnalysis.detections.equalLows.length}</strong>
                    </div>
                    {matchedAnalysis.detections.liquiditySweeps.slice(-2).map((sw, i) => (
                      <div key={i} className="text-[10px] font-mono text-neutral-600 dark:text-neutral-300 truncate">
                        • {sw.direction.toUpperCase()} {sw.poolKind} @ {fmtPx(sw.level)}
                      </div>
                    ))}
                  </div>

                  <div className="p-2.5 rounded border border-dpx-border space-y-1">
                    <div className="font-bold text-[11px] uppercase tracking-wider text-dpx-teal">Structure &amp; Displacement</div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      BOS Events: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.bosEvents.length}</strong>
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      CHOCH / MSS: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.chochEvents.length}</strong>
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      Displacements: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.displacements.length}</strong>
                    </div>
                    {matchedAnalysis.detections.chochEvents.slice(-1).map((ev, i) => (
                      <div key={i} className="text-[10px] font-mono text-neutral-600 dark:text-neutral-300">
                        • CHOCH {ev.direction} @ {fmtPx(ev.level)}
                      </div>
                    ))}
                  </div>

                  <div className="p-2.5 rounded border border-dpx-border space-y-1">
                    <div className="font-bold text-[11px] uppercase tracking-wider text-dpx-teal">Order Blocks &amp; FVGs</div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      Order Blocks: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.orderBlocks.length}</strong>
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      FVGs / IFVGs: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.fvgs.length} / {matchedAnalysis.detections.ifvgs.length}</strong>
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                      Dealing Zone: <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.premiumDiscount.zone}{matchedAnalysis.detections.premiumDiscount.inOteZone ? " (OTE)" : ""}</strong>
                    </div>
                  </div>

                  <div className="p-2.5 rounded border border-dpx-border space-y-1 md:col-span-2 lg:col-span-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold uppercase tracking-wider text-dpx-teal">S/R &amp; Momentum</span>
                      <span className="font-mono text-neutral-500 dark:text-dpx-muted">
                        RSI(14): <strong className="text-neutral-900 dark:text-white">{matchedAnalysis.detections.momentum.rsi14?.toFixed(1) ?? "—"}</strong> ·{" "}
                        {matchedAnalysis.detections.momentum.emaFastVsSlow} · ATR(14): <strong className="text-neutral-900 dark:text-white">{fmtPx(matchedAnalysis.detections.momentum.atr14)}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] font-mono">
                      <span>Support: <strong className="text-emerald-500">{matchedAnalysis.detections.supportLevels.map(fmtPx).join(", ") || "—"}</strong></span>
                      <span>Resistance: <strong className="text-rose-500">{matchedAnalysis.detections.resistanceLevels.map(fmtPx).join(", ") || "—"}</strong></span>
                    </div>
                  </div>
                </div>
              ) : null}
            </section>
          )}
        </div>

        {/* Right: Opportunities, Pending Setups, Active Signals, History */}
        <aside className="xl:col-span-4 space-y-3">
          {/* Active Setup Candidate Card */}
          {matchedAnalysis && matchedAnalysis.dataAvailable && matchedAnalysis.setupCandidate.entryPrice !== null && (
            <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-dpx-teal">
                  Current Setup ({matchedAnalysis.symbol})
                </div>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-dpx-muted">
                  {matchedAnalysis.timeframe.toUpperCase()}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-xs text-neutral-950 dark:text-white flex items-start gap-1.5 leading-snug">
                  {matchedAnalysis.setupCandidate.entryTriggered ? (
                    matchedAnalysis.setupCandidate.direction === "BUY" ? (
                      <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    )
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <span>
                    {matchedAnalysis.setupCandidate.entryStatusLabel ||
                      (matchedAnalysis.setupCandidate.entryTriggered
                        ? `ENTRY TRIGGERED — ${matchedAnalysis.setupCandidate.direction}`
                        : "Awaiting Confirmation")}
                  </span>
                </div>
                <span className="font-mono font-bold text-xs text-neutral-900 dark:text-white shrink-0">
                  {matchedAnalysis.setupCandidate.confidenceScore}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">
                    Entry Zone{matchedAnalysis.setupCandidate.orderType && matchedAnalysis.setupCandidate.orderType !== "NONE" ? ` (${matchedAnalysis.setupCandidate.orderType})` : ""}
                  </div>
                  <div className="font-bold text-neutral-900 dark:text-white">
                    {fmtPx(matchedAnalysis.setupCandidate.entryLow)}–{fmtPx(matchedAnalysis.setupCandidate.entryHigh)}
                  </div>
                </div>
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Live Price</div>
                  <div className="font-bold text-neutral-950 dark:text-white">
                    {fmtPx(displayPrice ?? matchedAnalysis.setupCandidate.currentPriceAtEval)}
                    {typeof matchedAnalysis.setupCandidate.distanceToZonePct === "number" &&
                      matchedAnalysis.setupCandidate.distanceToZonePct > 0 && (
                        <span className="block text-[9px] font-normal text-amber-500">
                          Δ {matchedAnalysis.setupCandidate.distanceToZonePct}% from zone
                        </span>
                      )}
                  </div>
                </div>
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Stop Loss</div>
                  <div className="font-bold text-rose-500">{fmtPx(matchedAnalysis.setupCandidate.stopLoss)}</div>
                </div>
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Take Profit / R:R</div>
                  <div className="font-bold text-emerald-500">
                    {fmtPx(matchedAnalysis.setupCandidate.takeProfit)}
                    <span className="text-[10px] text-dpx-teal ml-1">
                      ({matchedAnalysis.setupCandidate.riskRewardRatio ? `${matchedAnalysis.setupCandidate.riskRewardRatio}R` : "—"})
                    </span>
                  </div>
                </div>
              </div>

              {(matchedAnalysis.setupCandidate.spreadStatus === "unavailable" || displaySpreadBps === null) && (
                <div className="text-[11px] font-mono text-amber-500 border border-amber-500/35 bg-amber-500/10 rounded px-2 py-1.5">
                  {matchedAnalysis.setupCandidate.spreadLabel ||
                    `SPREAD DATA UNAVAILABLE — ${config?.spreadPolicy === "allow_with_warning" ? "Policy: Warn & Allow" : "Policy: Execution Blocked"}`}
                </div>
              )}

              {matchedAnalysis.setupCandidate.triggeredAt && matchedAnalysis.setupCandidate.triggeredPrice !== null && (
                <div className="text-[11px] font-mono text-emerald-500 border border-emerald-500/35 bg-emerald-500/10 rounded px-2 py-1.5">
                  Triggered @ {fmtPx(matchedAnalysis.setupCandidate.triggeredPrice)} · {fmtTime(matchedAnalysis.setupCandidate.triggeredAt)}
                </div>
              )}

              {!matchedAnalysis.setupCandidate.entryTriggered && matchedAnalysis.setupCandidate.missingConditions.length > 0 && (
                <div className="text-[11px] text-amber-500">
                  Waiting on: {matchedAnalysis.setupCandidate.missingConditions.join(" · ")}
                </div>
              )}
            </section>
          )}

          {/* Tabbed Signals Panel */}
          <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card overflow-hidden">
            <div className="grid grid-cols-4 border-b border-dpx-border text-[11px] font-semibold">
              {[
                { id: "opportunities" as const, label: `Opps (${opportunities.length})` },
                { id: "pending" as const, label: `Pending (${pendingSignals.length})` },
                { id: "active" as const, label: `Active (${activeSignals.length})` },
                { id: "history" as const, label: `History (${historySignals.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSignalTab(t.id)}
                  className={`py-2.5 text-center border-b-2 transition cursor-pointer ${
                    signalTab === t.id
                      ? "border-dpx-teal text-dpx-teal"
                      : "border-transparent text-neutral-500 dark:text-dpx-muted hover:text-neutral-900 dark:hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-3 space-y-2.5 max-h-[640px] overflow-y-auto">
              {signalTab === "opportunities" && (
                <>
                  {opportunities.length === 0 ? (
                    <div className="p-6 text-center text-xs text-neutral-500 dark:text-dpx-muted">
                      Click <strong>Scan All Pairs</strong> or turn <strong>Scalping ON</strong> to scan live markets across all monitored instruments.
                    </div>
                  ) : (
                    opportunities.map((opp) => (
                      <button
                        key={opp.symbol}
                        type="button"
                        onClick={() => {
                          setSelectedSymbol(opp.symbol);
                          setSelectedTf(opp.timeframe);
                        }}
                        className="w-full p-2.5 rounded border border-dpx-border hover:border-dpx-teal/50 text-left space-y-1.5 transition cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-xs text-neutral-950 dark:text-white">
                            {opp.symbol} <span className="opacity-60">{opp.timeframe}</span>
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                              !opp.dataAvailable
                                ? "border-rose-500/35 text-rose-500"
                                : opp.setupDirection === "BUY"
                                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-500"
                                  : opp.setupDirection === "SELL"
                                    ? "border-rose-500/35 bg-rose-500/10 text-rose-500"
                                    : "border-dpx-border text-neutral-500 dark:text-dpx-muted"
                            }`}
                          >
                            {!opp.dataAvailable ? "DATA UNAVAILABLE" : opp.setupDirection}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-neutral-500 dark:text-dpx-muted">
                          <span>{opp.marketBias} · {opp.passedSteps}/8 steps · {opp.confidenceScore}%</span>
                          <span>Live {fmtPx(opp.currentPrice)}</span>
                        </div>
                        {opp.entryStatusLabel && opp.dataAvailable && (
                          <div className="text-[10px] font-mono text-amber-500 truncate">
                            {opp.entryStatusLabel}
                            {opp.entryLow !== null && opp.entryLow !== undefined && opp.entryHigh !== null && opp.entryHigh !== undefined
                              ? ` · Zone ${fmtPx(opp.entryLow)}–${fmtPx(opp.entryHigh)}`
                              : ""}
                          </div>
                        )}
                        <div className="text-[11px] text-neutral-600 dark:text-neutral-300 truncate">
                          {opp.setupName}
                        </div>
                      </button>
                    ))
                  )}
                </>
              )}

              {signalTab !== "opportunities" && (() => {
                const list =
                  signalTab === "pending"
                    ? pendingSignals
                    : signalTab === "active"
                      ? activeSignals
                      : historySignals;
                if (list.length === 0) {
                  return (
                    <div className="p-6 text-center text-xs text-neutral-500 dark:text-dpx-muted">
                      No {signalTab} scalping signals yet. The AI only generates signals when all 9 ICT/SMC confirmations align.
                    </div>
                  );
                }
                return list.map((sig) => (
                  <article
                    key={sig.id}
                    className="p-3 rounded border border-dpx-border bg-neutral-50/50 dark:bg-white/[0.02] space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 font-mono font-bold text-neutral-950 dark:text-white">
                          {sig.direction === "BUY" ? (
                            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5 text-rose-500" />
                          )}
                          {sig.symbol} · {sig.direction}
                          <span className="text-[10px] opacity-60">{sig.timeframe}</span>
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-dpx-muted mt-0.5">
                          {sig.setupName}
                        </div>
                      </div>
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${statusClasses(sig.status)}`}>
                        {sig.status}
                      </span>
                    </div>

                    {sig.entryStatusLabel && sig.entryStatusLabel !== sig.status && (
                      <div className={`text-[10px] font-mono font-bold px-2 py-1 rounded border ${
                        sig.entryValidationState === "entry_triggered"
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-500"
                          : sig.missedEntry || sig.status === "Invalidated"
                            ? "border-rose-500/35 bg-rose-500/10 text-rose-500"
                            : "border-amber-500/35 bg-amber-500/10 text-amber-500"
                      }`}>
                        {sig.entryStatusLabel}
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] font-mono">
                      <div>
                        <div className="text-neutral-500 dark:text-dpx-muted">
                          Entry Zone{sig.orderType ? ` (${sig.orderType})` : ""}
                        </div>
                        <div className="font-bold">{fmtPx(sig.entryLow)}–{fmtPx(sig.entryHigh)}</div>
                      </div>
                      <div>
                        <div className="text-neutral-500 dark:text-dpx-muted">Live Price</div>
                        <div className="font-bold text-neutral-950 dark:text-white">
                          {fmtPx(liveFeeds[sig.symbol]?.lastPrice ?? sig.currentLivePrice)}
                          {typeof sig.distanceToZonePct === "number" && sig.distanceToZonePct > 0 && isPendingStatus(sig.status) && (
                            <span className="text-[9px] text-amber-500 ml-1">Δ{sig.distanceToZonePct}%</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-neutral-500 dark:text-dpx-muted">R:R</div>
                        <div className="font-bold text-dpx-teal">{sig.riskRewardRatio}R</div>
                      </div>
                      <div>
                        <div className="text-neutral-500 dark:text-dpx-muted">Stop Loss</div>
                        <div className="font-bold text-rose-500">{fmtPx(sig.stopLoss)}</div>
                      </div>
                      <div>
                        <div className="text-neutral-500 dark:text-dpx-muted">Take Profit</div>
                        <div className="font-bold text-emerald-500">{fmtPx(sig.takeProfit)}</div>
                      </div>
                      <div>
                        <div className="text-neutral-500 dark:text-dpx-muted">Spread</div>
                        <div className={`font-bold ${sig.spreadBps === null || sig.spreadStatus === "unavailable" ? "text-amber-500" : ""}`}>
                          {sig.spreadBps === null || sig.spreadStatus === "unavailable"
                            ? "UNAVAILABLE"
                            : `${sig.spreadBps < 0.1 ? sig.spreadBps.toFixed(3) : sig.spreadBps.toFixed(2)} bps`}
                        </div>
                      </div>
                    </div>

                    {sig.triggeredAt && sig.triggeredPrice !== null && sig.triggeredPrice !== undefined && (
                      <div className="text-[10px] font-mono text-emerald-500">
                        Triggered @ {fmtPx(sig.triggeredPrice)} · {fmtTime(sig.triggeredAt)}
                      </div>
                    )}

                    <p className="text-[11px] text-neutral-600 dark:text-neutral-300 leading-snug">
                      {sig.technicalExplanation}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-neutral-500 dark:text-dpx-muted pt-1 border-t border-dpx-border">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {fmtTime(sig.createdAt)} · {sig.confidenceScore}% · {sig.marketBias}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(sig.id, sig.publishedToPremium === false)}
                          className={`hover:underline cursor-pointer ${
                            sig.publishedToPremium !== false ? "text-emerald-500" : "text-neutral-400"
                          }`}
                        >
                          {sig.publishedToPremium !== false ? "Live VIP" : "Publish VIP"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSymbol(sig.symbol);
                            setSelectedTf(sig.timeframe);
                          }}
                          className="text-dpx-teal hover:underline cursor-pointer"
                        >
                          Chart
                        </button>
                        {(isPendingStatus(sig.status) ||
                          sig.status === "Entry triggered" ||
                          sig.status === "Active") && (
                          <button
                            type="button"
                            onClick={() => void handleDismissSignal(sig.id)}
                            className="text-amber-500 hover:underline cursor-pointer"
                          >
                            Invalidate
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete signal ${sig.symbol}`}
                          onClick={() => void handleDeleteSignal(sig.id)}
                          className="text-rose-500 hover:opacity-80 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </article>
                ));
              })()}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
