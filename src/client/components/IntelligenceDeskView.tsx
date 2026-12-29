import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  Globe,
  History,
  Layers,
  Loader2,
  Radar,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiRequest } from "../apiClient";
import type {
  AnalysisVersionRecord,
  ContinuousReassessmentDiff,
  IntelligenceDeskOverview,
  IntelligenceOpportunityItem,
  PaperTradingPerformanceSummary,
  ScannerMarketGroup,
  ShortTermPerformanceReport,
} from "../types";

export interface IntelligenceDeskViewProps {
  onSignalsChanged?: () => Promise<void> | void;
  onFlashNotice?: (msg: string) => void;
  onReportError?: (msg: string) => void;
}

type DeskSubTab =
  | "opportunities"
  | "crypto"
  | "forex"
  | "indices_commodities"
  | "heatmap"
  | "performance"
  | "feed_health"
  | "version_history";

type OpportunityFilter =
  | "all"
  | "highest_quality"
  | "qualified"
  | "short_term"
  | "buy"
  | "sell"
  | "rejected";

const MARKET_GROUPS: Array<{ id: ScannerMarketGroup; label: string }> = [
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
  { id: "indices", label: "Indices" },
  { id: "commodities", label: "Commodities & Bonds" },
];

const SCANNER_TIMEFRAMES = ["1m", "3m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1M"];

function formatNum(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  if (abs === 0) return "0";
  if (abs >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 1) return val.toFixed(4).replace(/\.?0+$/, "");
  return val.toFixed(6).replace(/\.?0+$/, "");
}

function statusTextTone(status: string): string {
  if (status === "QUALIFIED") return "text-emerald-600 dark:text-emerald-400 border-emerald-500/40 bg-emerald-500/10";
  if (status === "AWAITING_CONFIRMATION" || status === "ANALYSING") {
    return "text-amber-600 dark:text-amber-300 border-amber-500/40 bg-amber-500/10";
  }
  return "text-rose-600 dark:text-rose-400 border-rose-500/40 bg-rose-500/10";
}

function rankTextTone(rank: string): string {
  if (rank === "Highest Quality") return "text-emerald-600 dark:text-emerald-400";
  if (rank === "Strong") return "text-dpx-teal";
  if (rank === "Developing") return "text-amber-600 dark:text-amber-300";
  if (rank === "Weak") return "text-neutral-500";
  return "text-rose-600 dark:text-rose-400";
}

function verdictBadgeTone(verdict: string): string {
  if (verdict === "STRONG CANDIDATE") {
    return "text-emerald-700 dark:text-emerald-300 border-emerald-500/40 bg-emerald-500/10";
  }
  if (verdict === "CONDITIONAL CANDIDATE") {
    return "text-dpx-teal border-dpx-teal/40 bg-dpx-teal/10";
  }
  if (verdict === "WAIT FOR BETTER ENTRY") {
    return "text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/10";
  }
  return "text-rose-700 dark:text-rose-300 border-rose-500/40 bg-rose-500/10";
}

function entryStateBadgeTone(state: string): string {
  if (state === "CURRENT_OPPORTUNITY") {
    return "text-emerald-700 dark:text-emerald-300 border-emerald-500/40 bg-emerald-500/10";
  }
  if (state === "CONDITIONAL_AWAITING_CONFIRMATION" || state === "ZONE_NOT_REACHED") {
    return "text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/10";
  }
  return "text-rose-700 dark:text-rose-300 border-rose-500/40 bg-rose-500/10";
}

export const IntelligenceDeskView: React.FC<IntelligenceDeskViewProps> = ({
  onSignalsChanged,
  onFlashNotice,
  onReportError,
}) => {
  const [overview, setOverview] = useState<IntelligenceDeskOverview | null>(() => {
    try {
      const raw = window.localStorage.getItem("dpx_intel_desk_overview_v1");
      return raw ? (JSON.parse(raw) as IntelligenceDeskOverview) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => {
    try {
      return !window.localStorage.getItem("dpx_intel_desk_overview_v1");
    } catch {
      return true;
    }
  });
  const [scanning, setScanning] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [analyzingSingle, setAnalyzingSingle] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<DeskSubTab>("opportunities");
  const [filterMode, setFilterMode] = useState<OpportunityFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adHocItem, setAdHocItem] = useState<IntelligenceOpportunityItem | null>(() => {
    try {
      const raw = window.localStorage.getItem("dpx_intel_desk_adhoc_v1");
      return raw ? (JSON.parse(raw) as IntelligenceOpportunityItem) : null;
    } catch {
      return null;
    }
  });
  const [singleSymbol, setSingleSymbol] = useState("BTCUSDT");
  const [singleTimeframe, setSingleTimeframe] = useState("15m");
  const [decisionTier, setDecisionTier] = useState<"free" | "premium">("premium");
  const [decisionNote, setDecisionNote] = useState("");
  const [symbolVersions, setSymbolVersions] = useState<AnalysisVersionRecord[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  // Continuous live reassessment (preserves original item)
  const [reassessing, setReassessing] = useState(false);
  const [reassessmentState, setReassessmentState] = useState<{
    originalSnapshotId: string;
    originalItem: IntelligenceOpportunityItem;
    updatedItem: IntelligenceOpportunityItem;
    diff: ContinuousReassessmentDiff | null;
  } | null>(null);

  // Performance Lab (honest 10-70 pip backtest / walk-forward + separate paper trading)
  const [evalSymbol, setEvalSymbol] = useState("EURUSD");
  const [evalTimeframe, setEvalTimeframe] = useState("15m");
  const [evalBarsCount, setEvalBarsCount] = useState(500);
  const [evalSpreadPips, setEvalSpreadPips] = useState<string>("");
  const [evalCommissionPips, setEvalCommissionPips] = useState<string>("0.4");
  const [runningEval, setRunningEval] = useState(false);
  const [evalReport, setEvalReport] = useState<ShortTermPerformanceReport | null>(null);
  const [paperTradingStats, setPaperTradingStats] = useState<PaperTradingPerformanceSummary | null>(null);

  // Config draft synced from overview.config
  const [cfgMarkets, setCfgMarkets] = useState<ScannerMarketGroup[]>([
    "crypto",
    "forex",
    "indices",
    "commodities",
  ]);
  const [cfgTimeframe, setCfgTimeframe] = useState("15m");
  const [cfgMinGate, setCfgMinGate] = useState(80);
  const [cfgAutoEnabled, setCfgAutoEnabled] = useState(false);
  const [cfgIntervalMin, setCfgIntervalMin] = useState(15);
  const [cfgAiEnabled, setCfgAiEnabled] = useState(true);
  const [cfgShortTermEnabled, setCfgShortTermEnabled] = useState(true);
  const [cfgShortTermMinPips, setCfgShortTermMinPips] = useState(10);
  const [cfgShortTermMaxPips, setCfgShortTermMaxPips] = useState(70);

  const notify = (msg: string) => {
    setLocalNotice(msg);
    onFlashNotice?.(msg);
  };

  const fail = (msg: string) => {
    setLocalError(msg);
    onReportError?.(msg);
  };

  const loadOverview = useCallback(async () => {
    setLocalError(null);
    try {
      const data = await apiRequest<IntelligenceDeskOverview>("/api/admin/intelligence/overview", "GET");
      setOverview(data);
      try {
        const slim = data.latestRun
          ? {
              ...data,
              latestRun: {
                ...data.latestRun,
                items: data.latestRun.items.map((it) => ({ ...it, chartSvgDataUrl: undefined })),
              },
            }
          : data;
        window.localStorage.setItem("dpx_intel_desk_overview_v1", JSON.stringify(slim));
      } catch {
        // ignore storage quota errors
      }
      if (data.config) {
        setCfgMarkets(data.config.enabledMarkets);
        setCfgTimeframe(data.config.defaultTimeframe);
        setCfgMinGate(data.config.minQualificationScore);
        setCfgAutoEnabled(data.config.autoScanEnabled);
        setCfgIntervalMin(data.config.intervalMinutes);
        setCfgAiEnabled(data.config.aiReasoningEnabled);
        setCfgShortTermEnabled(data.config.shortTermScanEnabled ?? true);
        setCfgShortTermMinPips(data.config.shortTermMinPips ?? 10);
        setCfgShortTermMaxPips(data.config.shortTermMaxPips ?? 70);
        setSingleTimeframe(data.config.defaultTimeframe);
      }
      if (!selectedId && !adHocItem && data.latestRun?.items?.length) {
        setSelectedId(data.latestRun.items[0].id);
      }
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [selectedId, adHocItem]);

  useEffect(() => {
    try {
      if (adHocItem) {
        window.localStorage.setItem(
          "dpx_intel_desk_adhoc_v1",
          JSON.stringify({ ...adHocItem, chartSvgDataUrl: undefined })
        );
      }
    } catch {
      // ignore storage quota errors
    }
  }, [adHocItem]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const allItems = useMemo(() => {
    const runItems = overview?.latestRun?.items ?? [];
    if (adHocItem && !runItems.some((r) => r.id === adHocItem.id)) {
      return [adHocItem, ...runItems];
    }
    return runItems;
  }, [overview, adHocItem]);

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (subTab === "crypto" && item.assetClass !== "crypto") return false;
      if (subTab === "forex" && item.assetClass !== "forex") return false;
      if (
        subTab === "indices_commodities" &&
        !["index", "commodity", "bond", "equity"].includes(item.assetClass)
      ) {
        return false;
      }
      if (filterMode === "highest_quality") return item.rankCategory === "Highest Quality";
      if (filterMode === "qualified") return item.finalStatus === "QUALIFIED";
      if (filterMode === "short_term") {
        return (
          item.setupCategory === "short_term_profit" ||
          Boolean(item.shortTermProfit?.withinShortTermBand)
        );
      }
      if (filterMode === "buy") return item.action === "BUY";
      if (filterMode === "sell") return item.action === "SELL";
      if (filterMode === "rejected") {
        return (
          item.finalStatus === "REJECTED" ||
          item.finalStatus === "DATA_ERROR" ||
          item.finalStatus === "INVALIDATED" ||
          item.rankCategory === "Developing" ||
          item.rankCategory === "Weak"
        );
      }
      return true;
    });
  }, [allItems, subTab, filterMode]);

  const selectedItem = useMemo(() => {
    if (adHocItem && selectedId === adHocItem.id) return adHocItem;
    const match = allItems.find((i) => i.id === selectedId);
    return match ?? filteredItems[0] ?? allItems[0] ?? null;
  }, [allItems, filteredItems, selectedId, adHocItem]);

  const fetchVersionsForInstrument = useCallback(async (symbol: string, timeframe?: string) => {
    setLoadingVersions(true);
    try {
      const qs = timeframe ? `?timeframe=${encodeURIComponent(timeframe)}` : "";
      const res = await apiRequest<{ versions: AnalysisVersionRecord[] }>(
        `/api/admin/intelligence/versions/${encodeURIComponent(symbol)}${qs}`,
        "GET"
      );
      setSymbolVersions(res.versions || []);
    } catch {
      setSymbolVersions([]);
    } finally {
      setLoadingVersions(false);
    }
  }, []);

  useEffect(() => {
    if (selectedItem) {
      void fetchVersionsForInstrument(selectedItem.symbol, selectedItem.timeframe);
    }
  }, [selectedItem?.symbol, selectedItem?.timeframe, selectedItem?.versionInfo?.versionId, fetchVersionsForInstrument]);

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setLocalError(null);
    try {
      const res = await apiRequest<{ config: IntelligenceDeskOverview["config"] }>(
        "/api/admin/intelligence/config",
        "PUT",
        {
          enabledMarkets: cfgMarkets,
          defaultTimeframe: cfgTimeframe,
          minQualificationScore: cfgMinGate,
          autoScanEnabled: cfgAutoEnabled,
          intervalMinutes: cfgIntervalMin,
          aiReasoningEnabled: cfgAiEnabled,
          shortTermScanEnabled: cfgShortTermEnabled,
          shortTermMinPips: cfgShortTermMinPips,
          shortTermMaxPips: Math.max(cfgShortTermMinPips, cfgShortTermMaxPips),
        }
      );
      setOverview((prev) => (prev ? { ...prev, config: res.config } : prev));
      notify("Intelligence scanner configuration saved.");
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunScan = async () => {
    setScanning(true);
    setLocalError(null);
    try {
      const res = await apiRequest<{
        run: IntelligenceDeskOverview["latestRun"];
        overview: IntelligenceDeskOverview;
      }>("/api/admin/intelligence/scan", "POST", {
        markets: cfgMarkets,
        timeframe: cfgTimeframe,
        minQualificationScore: cfgMinGate,
        bypassCache: true,
      });
      setOverview(res.overview);
      setAdHocItem(null);
      if (res.run?.items?.length) {
        setSelectedId(res.run.items[0].id);
      }
      notify(
        `Scanned ${res.run?.scannedCount ?? 0} instruments on ${cfgTimeframe.toUpperCase()} (${res.run?.qualifiedCount ?? 0} qualified ≥ ${cfgMinGate}).`
      );
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const handleAnalyzeSingle = async (symOverride?: string, tfOverride?: string) => {
    const sym = (symOverride ?? singleSymbol).trim().toUpperCase();
    const tf = tfOverride ?? singleTimeframe;
    if (!sym) {
      fail("Enter an instrument symbol first (e.g. BTCUSDT, EURUSD, XAUUSD, NAS100).");
      return;
    }
    setAnalyzingSingle(true);
    setLocalError(null);
    try {
      const res = await apiRequest<{ item: IntelligenceOpportunityItem }>(
        "/api/admin/intelligence/analyze-instrument",
        "POST",
        {
          symbol: sym,
          timeframe: tf,
          minQualificationScore: cfgMinGate,
          bypassCache: true,
        }
      );
      setAdHocItem(res.item);
      setSelectedId(res.item.id);
      await loadOverview();
      notify(
        `Fresh snapshot analyzed ${res.item.symbol} ${res.item.timeframe.toUpperCase()} (${res.item.finalStatus}, v${res.item.versionInfo?.versionNumber ?? 1}).`
      );
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzingSingle(false);
    }
  };

  const handleReassessLive = async () => {
    if (!selectedItem) return;
    setReassessing(true);
    setLocalError(null);
    try {
      const res = await apiRequest<{
        originalItem: IntelligenceOpportunityItem;
        updatedItem: IntelligenceOpportunityItem;
        reassessmentDiff: ContinuousReassessmentDiff | null;
      }>("/api/admin/intelligence/reassess", "POST", {
        item: selectedItem,
        minQualificationScore: cfgMinGate,
      });
      setReassessmentState({
        originalSnapshotId: res.originalItem.snapshot?.snapshotId ?? res.originalItem.id,
        originalItem: res.originalItem,
        updatedItem: res.updatedItem,
        diff: res.reassessmentDiff,
      });
      notify(
        `Reassessed ${res.originalItem.symbol} against live candles without overwriting original snapshot.`
      );
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      setReassessing(false);
    }
  };

  const handleRunPerformanceEval = async () => {
    const sym = evalSymbol.trim().toUpperCase();
    if (!sym) {
      fail("Enter an instrument symbol to evaluate (e.g. EURUSD, GBPUSD, XAUUSD, BTCUSDT).");
      return;
    }
    setRunningEval(true);
    setLocalError(null);
    try {
      const spreadVal = evalSpreadPips.trim() ? Number(evalSpreadPips) : undefined;
      const commVal = evalCommissionPips.trim() ? Number(evalCommissionPips) : undefined;
      const res = await apiRequest<{
        evaluation: ShortTermPerformanceReport;
        paperTrading: PaperTradingPerformanceSummary;
      }>("/api/admin/intelligence/evaluate-performance", "POST", {
        symbol: sym,
        timeframe: evalTimeframe,
        barsCount: evalBarsCount,
        spreadPips: Number.isFinite(spreadVal) ? spreadVal : undefined,
        commissionPips: Number.isFinite(commVal) ? commVal : undefined,
      });
      setEvalReport(res.evaluation);
      setPaperTradingStats(res.paperTrading);
      notify(
        `Evaluated ${res.evaluation.symbol} ${res.evaluation.timeframe.toUpperCase()} across ${res.evaluation.testingPeriod.barsTested} bars.`
      );
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningEval(false);
    }
  };

  const handleDecision = async (
    decision: "approve_review" | "send_to_review" | "publish_educational" | "publish_signal" | "reject" | "dismiss"
  ) => {
    if (!selectedItem) return;
    setSubmittingDecision(decision);
    setLocalError(null);
    try {
      await apiRequest("/api/admin/intelligence/decision", "POST", {
        scanId: overview?.latestRun?.id || selectedItem.id,
        item: selectedItem,
        decision,
        tier: decisionTier,
        note: decisionNote.trim() || undefined,
      });
      setDecisionNote("");
      await loadOverview();
      if (onSignalsChanged) await onSignalsChanged();
      notify(`Recorded decision "${decision.replace(/_/g, " ")}" for ${selectedItem.symbol}.`);
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingDecision(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-xs text-neutral-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-dpx-teal" />
        Loading AI Market Scanner &amp; Intelligence Desk...
      </div>
    );
  }

  const latestRun = overview?.latestRun ?? null;
  const subTabs: Array<{ id: DeskSubTab; label: string }> = [
    { id: "opportunities", label: `All Setups (${allItems.length})` },
    { id: "crypto", label: "Crypto" },
    { id: "forex", label: "Forex" },
    { id: "indices_commodities", label: "Indices / Metals / Bonds" },
    { id: "heatmap", label: "Market Heatmap" },
    { id: "performance", label: "Performance Lab (10–70p)" },
    { id: "feed_health", label: "Feed & AI Health" },
    { id: "version_history", label: `Version Log (${overview?.recentVersions?.length ?? 0})` },
  ];

  return (
    <div className="space-y-4 text-xs">
      {/* Scanner Command Bar */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-dpx-teal">
              <Radar className="w-3.5 h-3.5" />
              DPX Multi-Market Intelligence Desk · Snapshot &amp; Qualification Gate
            </div>
            <h2 className="text-base font-display font-bold text-neutral-950 dark:text-white mt-0.5">
              Institutional Scanner, Versioning &amp; Signal Qualification
            </h2>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Evaluates every setup against a single synchronized OHLCV snapshot, 3-tier MTF context, strict directional &amp; zone gates, and explicit evidence lifecycles.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSaveConfig()}
              disabled={savingConfig}
              className="min-h-[34px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 font-semibold text-neutral-800 dark:text-neutral-200 hover:border-dpx-teal cursor-pointer disabled:opacity-50"
            >
              {savingConfig ? "Saving..." : "Save Config"}
            </button>
            <button
              type="button"
              onClick={() => void handleRunScan()}
              disabled={scanning || cfgMarkets.length === 0}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-dpx-teal text-black font-bold cursor-pointer disabled:opacity-50"
            >
              {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
              {scanning ? "Scanning Markets..." : "Run Multi-Market Scan"}
            </button>
          </div>
        </div>

        {/* Controls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
          <div className="lg:col-span-5 space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
              Enabled Markets
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MARKET_GROUPS.map((m) => {
                const checked = cfgMarkets.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setCfgMarkets((prev) =>
                        prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                      )
                    }
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                      checked
                        ? "border-dpx-teal bg-dpx-teal/15 text-dpx-teal"
                        : "border-neutral-300 dark:border-neutral-700 text-neutral-500"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-3 grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 block mb-1">
                Scan TF
              </label>
              <select
                value={cfgTimeframe}
                onChange={(e) => setCfgTimeframe(e.target.value)}
                className="w-full min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#14171E] font-mono"
              >
                {SCANNER_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 block mb-1">
                Min Gate
              </label>
              <input
                type="number"
                min={60}
                max={98}
                value={cfgMinGate}
                onChange={(e) => setCfgMinGate(Math.max(60, Math.min(98, Number(e.target.value) || 80)))}
                className="w-full min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="lg:col-span-4 space-y-1">
            <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
              Single-Instrument Fresh Snapshot Deep-Dive
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={singleSymbol}
                  onChange={(e) => setSingleSymbol(e.target.value.toUpperCase())}
                  placeholder="BTCUSDT, EURUSD, XAUUSD..."
                  className="w-full min-h-[34px] pl-8 pr-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono uppercase"
                />
              </div>
              <select
                value={singleTimeframe}
                onChange={(e) => setSingleTimeframe(e.target.value)}
                className="min-h-[34px] px-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#14171E] font-mono"
              >
                {SCANNER_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleAnalyzeSingle()}
                disabled={analyzingSingle}
                className="min-h-[34px] inline-flex items-center gap-1 px-3 rounded-lg border border-dpx-teal text-dpx-teal font-semibold hover:bg-dpx-teal/10 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {analyzingSingle ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Analyze
              </button>
            </div>
          </div>
        </div>

        {/* Auto-Scan + Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-[11px]">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={cfgAutoEnabled}
                onChange={(e) => setCfgAutoEnabled(e.target.checked)}
                className="accent-dpx-teal"
              />
              Auto-Scan every
              <input
                type="number"
                min={5}
                max={240}
                value={cfgIntervalMin}
                onChange={(e) => setCfgIntervalMin(Math.max(5, Math.min(240, Number(e.target.value) || 15)))}
                className="w-12 px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums text-center"
              />
              min
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={cfgAiEnabled}
                onChange={(e) => setCfgAiEnabled(e.target.checked)}
                className="accent-dpx-teal"
              />
              AI Narrative Enrichment
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={cfgShortTermEnabled}
                onChange={(e) => setCfgShortTermEnabled(e.target.checked)}
                className="accent-dpx-teal"
              />
              Short-Term Profit Scan (
              <input
                type="number"
                min={10}
                max={100}
                aria-label="Short-term minimum pips"
                value={cfgShortTermMinPips}
                onChange={(e) => setCfgShortTermMinPips(Math.max(10, Math.min(100, Number(e.target.value) || 10)))}
                className="w-11 px-1 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums text-center"
              />
              –
              <input
                type="number"
                min={20}
                max={150}
                aria-label="Short-term maximum pips"
                value={cfgShortTermMaxPips}
                onChange={(e) => setCfgShortTermMaxPips(Math.max(20, Math.min(150, Number(e.target.value) || 70)))}
                className="w-11 px-1 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums text-center"
              />
              pips)
            </label>
          </div>
          {latestRun && (
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-neutral-500">
              <span>Run: {latestRun.timeframe.toUpperCase()}</span>
              <span>Scanned: {latestRun.scannedCount}</span>
              <span className="text-emerald-600 dark:text-emerald-400">
                Qualified: {latestRun.qualifiedCount}
              </span>
              {typeof latestRun.shortTermQualifiedCount === "number" && (
                <span className="text-dpx-teal">
                  Short-Term: {latestRun.shortTermQualifiedCount}
                </span>
              )}
              <span>Errors: {latestRun.dataErrorCount}</span>
              <span>{new Date(latestRun.createdAt).toLocaleTimeString()}</span>
            </div>
          )}
        </div>
      </div>

      {localNotice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            {localNotice}
          </span>
          <button type="button" onClick={() => setLocalNotice(null)} className="underline text-[11px] cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {localError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {localError}
          </span>
          <button type="button" onClick={() => setLocalError(null)} className="underline text-[11px] cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-view Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === t.id
                ? "bg-dpx-teal text-black border-dpx-teal"
                : "bg-white dark:bg-[#0E1014] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-dpx-teal/60"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* HEATMAP VIEW */}
      {subTab === "heatmap" && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
              Cross-Market Opportunity Heatmap
            </h3>
            <span className="text-[11px] text-neutral-500">Click any cell to inspect</span>
          </div>
          {!latestRun?.heatmap?.length ? (
            <div className="py-8 text-center text-neutral-500">
              Run a Multi-Market Scan to populate the cross-market heatmap.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {latestRun.heatmap.map((cell) => (
                <button
                  key={`${cell.symbol}-${cell.marketGroup}`}
                  type="button"
                  onClick={() => {
                    const match = allItems.find((i) => i.symbol === cell.symbol);
                    if (match) {
                      setSelectedId(match.id);
                      setSubTab("opportunities");
                    }
                  }}
                  className={`text-left p-3 rounded-lg border transition cursor-pointer ${
                    cell.finalStatus === "QUALIFIED"
                      ? "border-emerald-500/40 bg-emerald-500/5 hover:border-emerald-400"
                      : cell.finalStatus === "REJECTED" || cell.finalStatus === "DATA_ERROR"
                        ? "border-rose-500/30 bg-rose-500/5 hover:border-rose-400"
                        : "border-neutral-200 dark:border-neutral-800 hover:border-dpx-teal"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono font-bold text-neutral-950 dark:text-white">
                      {cell.symbol}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-neutral-500">
                      {cell.bias}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-neutral-600 dark:text-neutral-300 mt-1">
                    {formatNum(cell.lastPrice)} ({cell.changePct >= 0 ? "+" : ""}
                    {cell.changePct.toFixed(2)}%)
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[10px] font-mono tabular-nums">
                    <span>Dir {cell.directionalConfidence} / Setup {cell.setupQuality}</span>
                    <span className={rankTextTone(cell.rankCategory)}>{cell.finalStatus}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PERFORMANCE LAB VIEW (Honest 10-70p Backtest / Walk-Forward + Isolated Paper Trading) */}
      {subTab === "performance" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-dpx-teal" />
                  Short-Term Performance Lab (10–70 Pip Honest Evaluation)
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Zero-lookahead historical testing with spread/commission costs, 70/30 out-of-sample split, 3-fold walk-forward validation, and strict sample-size gating (&ge;30 trades). Actual demo/paper-trading results are kept separate below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRunPerformanceEval()}
                disabled={runningEval}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-dpx-teal text-black font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {runningEval ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Target className="w-3.5 h-3.5" />}
                {runningEval ? "Evaluating..." : "Run Evaluation"}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <div>
                <label className="text-[10px] font-mono uppercase text-neutral-500 block mb-1">Symbol</label>
                <input
                  type="text"
                  value={evalSymbol}
                  onChange={(e) => setEvalSymbol(e.target.value.toUpperCase())}
                  placeholder="EURUSD"
                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono uppercase"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase text-neutral-500 block mb-1">Timeframe</label>
                <select
                  value={evalTimeframe}
                  onChange={(e) => setEvalTimeframe(e.target.value)}
                  className="w-full min-h-[34px] px-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#14171E] font-mono"
                >
                  {["1m", "5m", "15m", "30m", "1h", "4h"].map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase text-neutral-500 block mb-1">Bars</label>
                <input
                  type="number"
                  min={120}
                  max={1200}
                  value={evalBarsCount}
                  onChange={(e) => setEvalBarsCount(Math.max(120, Math.min(1200, Number(e.target.value) || 500)))}
                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase text-neutral-500 block mb-1">Spread (pips)</label>
                <input
                  type="text"
                  value={evalSpreadPips}
                  onChange={(e) => setEvalSpreadPips(e.target.value)}
                  placeholder="Auto"
                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase text-neutral-500 block mb-1">Commission (pips)</label>
                <input
                  type="text"
                  value={evalCommissionPips}
                  onChange={(e) => setEvalCommissionPips(e.target.value)}
                  placeholder="0.4"
                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {!evalReport ? (
            <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 p-8 text-center text-neutral-500">
              Select a symbol and timeframe above, then run an evaluation to measure honest 10–70 pip target-category performance, walk-forward stability, and isolated demo/paper-trading stats.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Honest 70% Target Status Banner */}
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  evalReport.overallSummary.meetsTarget70
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : evalReport.overallSummary.insufficientSample
                      ? "border-amber-500/40 bg-amber-500/5"
                      : "border-rose-500/40 bg-rose-500/5"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display font-bold text-sm text-neutral-950 dark:text-white flex items-center gap-2">
                    {evalReport.overallSummary.meetsTarget70 ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    )}
                    {evalReport.symbol} {evalReport.timeframe.toUpperCase()} · 70% Target Goal Check
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-neutral-600 dark:text-neutral-300">
                    {evalReport.testingPeriod.barsTested} bars ({evalReport.source}) · Cost {evalReport.costsModel.totalRoundTurnCostPips.toFixed(1)}p round-turn
                  </div>
                </div>
                <p className="text-[11px] text-neutral-700 dark:text-neutral-200 leading-relaxed">
                  {evalReport.overallSummary.honestAssessment}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1 font-mono tabular-nums text-[11px]">
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2">
                    <div className="text-[10px] font-sans text-neutral-500">Observations</div>
                    <div className="font-bold text-neutral-950 dark:text-white">
                      {evalReport.overallSummary.totalObservations}
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2">
                    <div className="text-[10px] font-sans text-neutral-500">Measured WR</div>
                    <div className="font-bold text-neutral-950 dark:text-white">
                      {evalReport.overallSummary.measuredWinRatePct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2">
                    <div className="text-[10px] font-sans text-neutral-500">OOS WR ({evalReport.overallSummary.outOfSampleObservations})</div>
                    <div className="font-bold text-dpx-teal">
                      {evalReport.overallSummary.outOfSampleWinRatePct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2">
                    <div className="text-[10px] font-sans text-neutral-500">Avg R:R</div>
                    <div className="font-bold text-neutral-950 dark:text-white">
                      {evalReport.overallSummary.avgRiskReward.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2">
                    <div className="text-[10px] font-sans text-neutral-500">Profit Factor</div>
                    <div className="font-bold text-neutral-950 dark:text-white">
                      {evalReport.overallSummary.profitFactor.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2">
                    <div className="text-[10px] font-sans text-neutral-500">Max DD</div>
                    <div className="font-bold text-rose-500">
                      -{evalReport.overallSummary.maxDrawdownPips.toFixed(1)}p
                    </div>
                  </div>
                </div>
              </div>

              {/* 10-70 pip Category Table */}
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] overflow-hidden">
                <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display font-bold text-sm text-neutral-950 dark:text-white">
                    Breakdown by Target Category (10–70 pips)
                  </span>
                  <span className="text-[10px] font-mono text-neutral-500">
                    Min sample for claim: {evalReport.minSampleSizeForClaim} completed trades
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px] font-mono tabular-nums min-w-[680px]">
                    <thead className="bg-neutral-50 dark:bg-[#14171E] text-neutral-500 text-[10px] uppercase">
                      <tr>
                        <th className="px-3 py-2">Target</th>
                        <th className="px-3 py-2">Obs</th>
                        <th className="px-3 py-2">W / L / BE</th>
                        <th className="px-3 py-2">IS WR</th>
                        <th className="px-3 py-2">OOS WR</th>
                        <th className="px-3 py-2">Avg R:R</th>
                        <th className="px-3 py-2">PF</th>
                        <th className="px-3 py-2">Max DD</th>
                        <th className="px-3 py-2">Net Exp</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {evalReport.byTargetCategory.map((row) => (
                        <tr key={row.targetPips} className="hover:bg-neutral-50 dark:hover:bg-white/[0.02]">
                          <td className="px-3 py-2 font-bold text-neutral-950 dark:text-white">{row.targetPips}p</td>
                          <td className="px-3 py-2">{row.totalObservations}</td>
                          <td className="px-3 py-2">
                            <span className="text-emerald-500">{row.wins}</span>/
                            <span className="text-rose-500">{row.losses}</span>/
                            <span className="text-neutral-500">{row.breakevens}</span>
                          </td>
                          <td className="px-3 py-2">{row.inSampleWinRatePct.toFixed(1)}%</td>
                          <td className="px-3 py-2 font-semibold">{row.outOfSampleWinRatePct.toFixed(1)}%</td>
                          <td className="px-3 py-2">{row.avgRiskReward.toFixed(2)}</td>
                          <td className="px-3 py-2">{row.profitFactor.toFixed(2)}</td>
                          <td className="px-3 py-2 text-rose-500">-{row.maxDrawdownPips.toFixed(1)}p</td>
                          <td className={`px-3 py-2 font-semibold ${row.netExpectancyPips >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                            {row.netExpectancyPips >= 0 ? "+" : ""}
                            {row.netExpectancyPips.toFixed(2)}p
                          </td>
                          <td className="px-3 py-2 font-sans text-[10px]">
                            {row.insufficientSample ? (
                              <span className="text-amber-600 dark:text-amber-300 font-semibold">
                                Low sample (&lt;30)
                              </span>
                            ) : row.meetsTarget70 ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                Meets ≥70%
                              </span>
                            ) : (
                              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                Below 70%
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3-Fold Walk-Forward + Improvement Areas */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-2.5">
                  <h4 className="font-display font-bold text-sm text-neutral-950 dark:text-white">
                    3-Fold Walk-Forward Validation
                  </h4>
                  {evalReport.walkForwardFolds.length === 0 ? (
                    <div className="text-neutral-500">Not enough trades across segments for walk-forward folds.</div>
                  ) : (
                    <div className="space-y-2 font-mono tabular-nums text-[11px]">
                      {evalReport.walkForwardFolds.map((f) => (
                        <div key={f.fold} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-neutral-950 dark:text-white">Fold {f.fold}</span>
                            <span className="text-[10px] text-neutral-500">
                              IS: {f.inSampleTrades} trades · OOS: {f.outOfSampleTrades} trades
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <span>IS WR: <strong>{f.inSampleWinRatePct.toFixed(1)}%</strong></span>
                            <span className="text-dpx-teal">OOS WR: <strong>{f.outOfSampleWinRatePct.toFixed(1)}%</strong></span>
                            <span className="text-rose-500">OOS DD: -{f.outOfSampleMaxDrawdownPips.toFixed(1)}p</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-2.5">
                  <h4 className="font-display font-bold text-sm text-neutral-950 dark:text-white">
                    Key Improvement Observations
                  </h4>
                  <ul className="space-y-1.5 text-[11px] text-neutral-700 dark:text-neutral-300">
                    {evalReport.improvementAreas.map((item, i) => (
                      <li key={`imp-${i}`} className="flex items-start gap-2">
                        <span className="text-dpx-teal font-bold">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="text-[10px] text-neutral-500 pt-1 border-t border-neutral-200 dark:border-neutral-800">
                    {evalReport.disclaimer}
                  </div>
                </div>
              </div>

              {/* Isolated Demo / Paper-Trading Breakdown */}
              {paperTradingStats && (
                <div className="rounded-xl border border-dpx-teal/40 bg-dpx-teal/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display font-bold text-sm text-neutral-950 dark:text-white">
                      Isolated Demo / Paper-Trading Journal Stats
                    </h4>
                    <span className="font-mono text-[11px] tabular-nums text-dpx-teal font-semibold">
                      {paperTradingStats.totalCompletedTrades} completed · {paperTradingStats.measuredWinRatePct.toFixed(1)}% WR
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-300">
                    {paperTradingStats.isolatedNotice}
                  </p>
                  {paperTradingStats.totalCompletedTrades === 0 ? (
                    <div className="text-[11px] text-neutral-500">
                      No closed demo/paper journal entries recorded yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
                      {(
                        [
                          { title: "By Instrument", rows: paperTradingStats.byInstrument },
                          { title: "By Timeframe", rows: paperTradingStats.byTimeframe },
                          { title: "By Target Category", rows: paperTradingStats.byTargetCategory },
                        ] as const
                      ).map((group) => (
                        <div key={group.title} className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-3 space-y-1.5">
                          <div className="font-semibold text-neutral-900 dark:text-white">{group.title}</div>
                          {group.rows.map((r) => (
                            <div key={`${group.title}-${r.groupKey}`} className="flex items-center justify-between font-mono tabular-nums text-[10px]">
                              <span>{r.groupKey} ({r.totalObservations})</span>
                              <span className={r.insufficientSample ? "text-amber-500" : "text-neutral-700 dark:text-neutral-200"}>
                                {r.measuredWinRatePct.toFixed(1)}%{r.insufficientSample ? " *" : ""}
                              </span>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* FEED HEALTH & AI PROVIDERS VIEW */}
      {subTab === "feed_health" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-2.5">
            <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-dpx-teal" />
              Market Data Feed Health
            </h3>
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {(overview?.marketFeedHealth ?? []).map((feed) => (
                <div key={feed.provider} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                  <div>
                    <div className="font-semibold text-neutral-900 dark:text-white">
                      {feed.provider}
                    </div>
                    <div className="text-neutral-500">
                      {feed.assetClasses.join(", ")}
                      {feed.lastError ? ` · Last error: ${feed.lastError}` : ""}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div
                      className={
                        feed.status === "healthy"
                          ? "text-emerald-500"
                          : feed.status === "degraded"
                            ? "text-amber-500"
                            : "text-neutral-400"
                      }
                    >
                      {feed.status.toUpperCase()}
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      ✓{feed.successCount} / ✕{feed.failureCount}
                      {feed.avgLatencyMs ? ` · ${Math.round(feed.avgLatencyMs)}ms` : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-2.5">
            <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-dpx-teal" />
              AI Provider Failover &amp; Macro Feeds
            </h3>
            <div className="text-[11px] text-neutral-500 pb-2 border-b border-neutral-200 dark:border-neutral-800">
              Macro Sources Online: {overview?.macroSummary.sourcesOnline ?? 0}/
              {overview?.macroSummary.sourcesTotal ?? 0} · High-Impact Upcoming:{" "}
              {overview?.macroSummary.upcomingHighImpactCount ?? 0} · Articles:{" "}
              {overview?.macroSummary.articlesCount ?? 0}
            </div>
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {(overview?.aiProviders ?? []).map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                  <div>
                    <div className="font-semibold text-neutral-900 dark:text-white">{p.label}</div>
                    <div className="font-mono text-[10px] text-neutral-500">{p.selectedModel}</div>
                  </div>
                  <div className="font-mono text-[10px]">
                    {p.configured && p.enabled ? (
                      <span className="text-emerald-500">ACTIVE</span>
                    ) : p.configured ? (
                      <span className="text-amber-500">DISABLED</span>
                    ) : (
                      <span className="text-neutral-400">UNCONFIGURED</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VERSION HISTORY LOG */}
      {subTab === "version_history" && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-dpx-teal" />
              Recent Instrument Analysis Versions
            </h3>
            <span className="text-[11px] text-neutral-500">Audit trail of snapshot &amp; qualification changes</span>
          </div>
          {!overview?.recentVersions?.length ? (
            <div className="p-8 text-center text-neutral-500">
              No analysis versions recorded yet. Analyze an instrument or run a scan.
            </div>
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {overview.recentVersions.map((ver) => (
                <div key={ver.versionId} className="p-3.5 space-y-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono">
                      <span className="font-bold text-neutral-950 dark:text-white">{ver.symbol}</span>
                      <span className="text-neutral-500">{ver.timeframe.toUpperCase()}</span>
                      <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-dpx-teal">
                        v{ver.versionNumber}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${statusTextTone(ver.finalStatus)}`}>
                        {ver.versionInfo.statusTransition}
                      </span>
                    </div>
                    <div className="font-mono text-neutral-500 tabular-nums">
                      Snap {ver.snapshotId.slice(0, 12)} · {new Date(ver.analyzedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-neutral-700 dark:text-neutral-300">{ver.summary}</div>
                  <div className="text-neutral-500">
                    Validity: {ver.versionInfo.validityReason}
                  </div>
                  {ver.versionInfo.changeReasons.length > 0 && (
                    <div className="text-neutral-500">
                      Changes: {ver.versionInfo.changeReasons.join(" · ")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MAIN SPLIT VIEW: OPPORTUNITY RANKER + INSPECTOR */}
      {subTab !== "heatmap" && subTab !== "performance" && subTab !== "feed_health" && subTab !== "version_history" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Rail: Filter & Opportunity List */}
          <div className="lg:col-span-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] overflow-hidden flex flex-col">
            <div className="p-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-neutral-400 mr-1" />
              {(
                [
                  { id: "all", label: "All" },
                  { id: "highest_quality", label: "Highest Quality" },
                  { id: "qualified", label: "Qualified" },
                  { id: "short_term", label: "Short-Term (10–70p)" },
                  { id: "buy", label: "BUY / LONG" },
                  { id: "sell", label: "SELL / SHORT" },
                  { id: "rejected", label: "Rejected / Dev" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                    filterMode === f.id
                      ? "bg-dpx-teal text-black"
                      : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-neutral-500 space-y-2">
                <div>No scanned instruments match this filter yet.</div>
                <button
                  type="button"
                  onClick={() => void handleAnalyzeSingle("BTCUSDT", cfgTimeframe)}
                  className="px-3 py-1.5 rounded-lg border border-dpx-teal text-dpx-teal font-semibold cursor-pointer"
                >
                  Analyze Live BTCUSDT Snapshot
                </button>
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800 max-h-[760px] overflow-y-auto">
                {filteredItems.map((item) => {
                  const selected = selectedItem?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left p-3.5 transition cursor-pointer space-y-1.5 ${
                        selected
                          ? "bg-dpx-teal/10 border-l-2 border-l-dpx-teal"
                          : "hover:bg-neutral-50 dark:hover:bg-white/[0.02]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-bold text-sm text-neutral-950 dark:text-white">
                            {item.symbol}
                          </span>
                          <span className="text-[10px] font-mono uppercase text-neutral-500">
                            {item.timeframe} · {item.marketCategoryLabel}
                          </span>
                          {item.versionInfo && (
                            <span className="font-mono text-[10px] text-dpx-teal">
                              v{item.versionInfo.versionNumber}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold uppercase ${statusTextTone(
                            item.finalStatus
                          )}`}
                        >
                          {item.finalStatus}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono font-bold ${
                              item.action === "BUY"
                                ? "text-emerald-500"
                                : item.action === "SELL"
                                  ? "text-rose-500"
                                  : "text-neutral-500"
                            }`}
                          >
                            {item.signalLabel}
                          </span>
                          <span className={`font-semibold ${rankTextTone(item.rankCategory)}`}>
                            {item.rankCategory}
                          </span>
                          {item.shortTermProfit?.withinShortTermBand && (
                            <span className="px-1.5 py-0.5 rounded border border-dpx-teal/40 bg-dpx-teal/10 text-dpx-teal font-mono text-[10px]">
                              {item.setupCategory === "short_term_profit" ? "Range Profit" : "Short-Term"} · +
                              {item.shortTermProfit.tp1DistancePips}p
                            </span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-neutral-700 dark:text-neutral-200 flex items-center gap-1">
                          {formatNum(item.lastPrice)}
                          <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[10px] text-neutral-500">
                        <span>Dir: {item.directionalConfidence}/100</span>
                        <span>Setup: {item.setupQuality}/100</span>
                        <span>Score: {item.compositeScore}/100</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Panel: Detailed Institutional Audit & Workflow Inspector */}
          <div className="lg:col-span-7 space-y-3">
            {!selectedItem ? (
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-10 text-center text-neutral-500">
                Select an instrument on the left or run a fresh analysis to inspect its snapshot, factor scores, evidence lifecycle, and publication eligibility.
              </div>
            ) : (
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-4 space-y-4">
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-display font-bold font-mono text-neutral-950 dark:text-white">
                        {selectedItem.symbol}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold ${
                          selectedItem.action === "BUY"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : selectedItem.action === "SELL"
                              ? "bg-rose-500/15 text-rose-500"
                              : "bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                        }`}
                      >
                        {selectedItem.signalLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold uppercase ${statusTextTone(
                          selectedItem.finalStatus
                        )}`}
                      >
                        {selectedItem.finalStatus}
                      </span>
                      <span className={`font-semibold ${rankTextTone(selectedItem.rankCategory)}`}>
                        {selectedItem.rankCategory}
                      </span>
                      {selectedItem.setupCategory === "short_term_profit" && (
                        <span className="px-2 py-0.5 rounded border border-dpx-teal/40 bg-dpx-teal/10 text-dpx-teal font-mono text-[10px] font-bold">
                          Short-Term Profit (Range / Non-Trending Allowed)
                        </span>
                      )}
                      {selectedItem.shortTermProfit && selectedItem.action !== "NO TRADE" && (
                        <span className="font-mono text-[10px] text-neutral-500">
                          {selectedItem.shortTermProfit.targetBandLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-1">
                      {selectedItem.setupType} · {selectedItem.tradingSession} ({selectedItem.sessionOpen ? "Session Open" : "Off-Hours"}) · Est. {selectedItem.estimatedDuration}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleReassessLive()}
                      disabled={reassessing}
                      className="min-h-[32px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-dpx-teal/60 text-dpx-teal text-[11px] font-semibold hover:bg-dpx-teal/10 cursor-pointer disabled:opacity-50"
                    >
                      <Scale className={`w-3 h-3 ${reassessing ? "animate-spin" : ""}`} />
                      {reassessing ? "Reassessing..." : "Reassess Live"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAnalyzeSingle(selectedItem.symbol, selectedItem.timeframe)}
                      disabled={analyzingSingle}
                      className="min-h-[32px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[11px] font-semibold hover:border-dpx-teal cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${analyzingSingle ? "animate-spin" : ""}`} />
                      Refresh Snapshot
                    </button>
                  </div>
                </div>

                {/* Single-Snapshot Integrity Strip */}
                {selectedItem.snapshot && (
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#13161C] px-3 py-2 text-[11px] font-mono tabular-nums space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-neutral-700 dark:text-neutral-200 font-semibold">
                        Snapshot {selectedItem.snapshot.snapshotId}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] ${
                            selectedItem.preSendAnalysisVerified !== false
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {selectedItem.preSendAnalysisVerified !== false
                            ? "Pre-Send Analysis Verified ✓"
                            : "Pre-Send Check Failed"}
                        </span>
                        <span className="text-neutral-500">
                          Provider: {selectedItem.snapshot.provider} · TF {selectedItem.snapshot.timeframe} · {selectedItem.snapshot.barsCount} bars
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[10px] text-neutral-500">
                      <span>
                        Completed Candle:{" "}
                        {selectedItem.snapshot.latestCompletedCandleTime
                          ? new Date(selectedItem.snapshot.latestCompletedCandleTime).toLocaleString()
                          : "—"}
                      </span>
                      <span>
                        Analyzed: {new Date(selectedItem.snapshot.analysisTimestamp).toLocaleTimeString()}
                      </span>
                      <span>Freshness: {selectedItem.snapshot.dataFreshness}</span>
                      {selectedItem.snapshot.includesFormingBar && (
                        <span className="text-amber-500">Forming candle tracked separately</span>
                      )}
                      {selectedItem.preSendAnalysisNote && (
                        <span className="text-neutral-500">{selectedItem.preSendAnalysisNote}</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Continuous Reassessment Diff (Original vs Updated Live Candles) */}
                {reassessmentState &&
                  reassessmentState.originalSnapshotId === (selectedItem.snapshot?.snapshotId ?? selectedItem.id) &&
                  reassessmentState.diff && (
                    <div className="rounded-lg border border-dpx-teal/50 bg-dpx-teal/5 p-3 space-y-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-neutral-950 dark:text-white flex items-center gap-1.5">
                          <Scale className="w-3.5 h-3.5 text-dpx-teal" />
                          Live Reassessment Comparison (Original Preserved)
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold ${
                            reassessmentState.diff.originalStillValid
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          Original Still Valid: {reassessmentState.diff.originalStillValid ? "YES" : "NO"}
                        </span>
                      </div>
                      <div className="text-neutral-700 dark:text-neutral-200">
                        {reassessmentState.diff.validityExplanation}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] font-mono tabular-nums">
                        <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2 space-y-0.5">
                          <div className="text-neutral-500 font-sans">Original ({reassessmentState.diff.originalSnapshotId.slice(0, 10)})</div>
                          <div className="font-bold">{reassessmentState.diff.originalAction} · {reassessmentState.diff.originalVerdict}</div>
                          <div>Entry State: {reassessmentState.diff.originalEntryState ?? "N/A"}</div>
                        </div>
                        <div className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2 space-y-0.5">
                          <div className="text-dpx-teal font-sans">Latest ({reassessmentState.diff.updatedSnapshotId.slice(0, 10)})</div>
                          <div className="font-bold">{reassessmentState.diff.updatedAction} · {reassessmentState.diff.updatedVerdict}</div>
                          <div>Entry State: {reassessmentState.diff.updatedEntryState}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3 font-mono tabular-nums text-[10px] text-neutral-600 dark:text-neutral-300">
                        <span>Δ Price: {reassessmentState.diff.priceChangePips ?? 0}p</span>
                        <span>Δ ATR: {reassessmentState.diff.atrChangePct ?? 0}%</span>
                        <span>Δ Dir: {reassessmentState.diff.scoreDeltas.directionalConfidence >= 0 ? "+" : ""}{reassessmentState.diff.scoreDeltas.directionalConfidence}</span>
                        <span>Δ Setup: {reassessmentState.diff.scoreDeltas.setupQuality >= 0 ? "+" : ""}{reassessmentState.diff.scoreDeltas.setupQuality}</span>
                        <span>Δ Entry: {reassessmentState.diff.scoreDeltas.entryPrecision >= 0 ? "+" : ""}{reassessmentState.diff.scoreDeltas.entryPrecision}</span>
                      </div>
                      {reassessmentState.diff.whatChanged.length > 0 && (
                        <div className="text-[10px] text-neutral-600 dark:text-neutral-300 space-y-0.5">
                          <strong className="text-neutral-800 dark:text-neutral-100">What changed:</strong>{" "}
                          {reassessmentState.diff.whatChanged.join(" · ")}
                        </div>
                      )}
                      {reassessmentState.diff.whyItChanged.length > 0 && (
                        <div className="text-[10px] text-neutral-500 space-y-0.5">
                          <strong className="text-neutral-700 dark:text-neutral-200">Why it changed:</strong>{" "}
                          {reassessmentState.diff.whyItChanged.join(" · ")}
                        </div>
                      )}
                    </div>
                  )}

                {/* Structured Short-Term Market Analysis Report */}
                {selectedItem.shortTermReport && (() => {
                  const st = selectedItem.shortTermReport;
                  const s = st.quality.scores;
                  return (
                    <div className="rounded-xl border border-dpx-teal/40 bg-dpx-teal/[0.03] dark:bg-dpx-teal/[0.04] p-3.5 space-y-3 text-[11px]">
                      <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-neutral-200 dark:border-neutral-800">
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-dpx-teal font-bold">
                            DPX Short-Term Market Analysis Report
                          </div>
                          <div className="text-xs font-semibold text-neutral-900 dark:text-white mt-0.5">
                            {st.opportunity.conclusion} · {s.classification} ({s.classificationBand})
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold ${verdictBadgeTone(st.finalVerdict)}`}>
                          {st.finalVerdict}
                        </span>
                      </div>

                      <div className="text-neutral-700 dark:text-neutral-200 leading-relaxed">
                        {st.finalVerdictReason}
                      </div>

                      {/* 6-Dimension Opportunity Quality Scores */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono tabular-nums">
                        {(
                          [
                            { label: "Directional", val: s.directionalConfidence },
                            { label: "Setup", val: s.setupQuality },
                            { label: "Entry Prec.", val: s.entryPrecision },
                            { label: "Structure", val: s.marketStructureAlignment },
                            { label: "Data Reliab.", val: s.dataReliability },
                            { label: "R:R Suit.", val: s.riskToRewardSuitability },
                          ] as const
                        ).map((dim) => (
                          <div key={dim.label} className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2">
                            <div className="text-[9px] font-sans uppercase text-neutral-500 truncate">{dim.label}</div>
                            <div className={`text-sm font-bold ${dim.val >= 80 ? "text-emerald-500" : dim.val >= 70 ? "text-dpx-teal" : "text-amber-500"}`}>
                              {dim.val}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Entry Proximity & State */}
                      <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${entryStateBadgeTone(st.opportunity.entryState)}`}>
                            {st.opportunity.entryStateLabel}
                          </span>
                          <span className="font-mono text-neutral-600 dark:text-neutral-300 tabular-nums">
                            Dist:{" "}
                            <strong>
                              {st.opportunity.distanceInPips !== null ? `${st.opportunity.distanceInPips}p` : "—"}
                            </strong>
                            {st.opportunity.distanceAtrMultiple !== null
                              ? ` (${st.opportunity.distanceAtrMultiple.toFixed(2)}× ATR)`
                              : ""}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-neutral-500">
                          Selected Target:{" "}
                          <strong className="text-dpx-teal">
                            {st.opportunity.selectedTargetCategoryPips
                              ? `${st.opportunity.selectedTargetCategoryPips} pips`
                              : "None realistic"}
                          </strong>
                          {" · "}ATR {st.opportunity.targetSelection.atrPips.toFixed(1)}p · Cost {st.opportunity.targetSelection.totalRoundTurnCostPips.toFixed(1)}p
                        </span>
                      </div>

                      {/* 10–70 Pip Target Category Feasibility Grid */}
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-mono uppercase text-neutral-500">
                          10–70 Pip Target-Distance Feasibility ({st.opportunity.targetSelection.targetBandLabel})
                        </div>
                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 font-mono tabular-nums text-[10px]">
                          {st.opportunity.targetSelection.evaluations.map((ev) => {
                            const selected = ev.pips === st.opportunity.selectedTargetCategoryPips;
                            return (
                              <div
                                key={ev.pips}
                                title={ev.reason}
                                className={`rounded-lg border p-1.5 text-center ${
                                  selected
                                    ? "border-dpx-teal bg-dpx-teal/15 text-dpx-teal font-bold"
                                    : ev.feasible
                                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                      : "border-neutral-200 dark:border-neutral-800 text-neutral-400"
                                }`}
                              >
                                <div className="font-bold">{ev.pips}p</div>
                                <div className="text-[9px]">
                                  {ev.feasible ? (ev.impliedRr ? `1:${ev.impliedRr.toFixed(1)}` : "OK") : "Skip"}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="text-[10px] text-neutral-500">
                          {st.opportunity.targetSelection.rationale}
                        </div>
                      </div>

                      {/* Balanced Dual-Direction Case */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <div className="rounded-lg border border-emerald-500/25 bg-white dark:bg-[#0E1014] p-2.5 space-y-1">
                          <div className="flex items-center justify-between font-semibold text-emerald-600 dark:text-emerald-400">
                            <span className="inline-flex items-center gap-1">
                              <TrendingUp className="w-3 h-3" /> Bullish Evidence
                            </span>
                            <span className="font-mono tabular-nums">{st.dualDirectionCase.bullishStrength}</span>
                          </div>
                          {st.dualDirectionCase.bullishEvidence.slice(0, 3).map((ev, i) => (
                            <div key={`be-${i}`} className="text-[10px] text-neutral-600 dark:text-neutral-300">
                              • <strong>{ev.factor}:</strong> {ev.detail}
                            </div>
                          ))}
                          {st.dualDirectionCase.bullishEvidence.length === 0 && (
                            <div className="text-[10px] text-neutral-400">No strong bullish factors detected.</div>
                          )}
                        </div>
                        <div className="rounded-lg border border-rose-500/25 bg-white dark:bg-[#0E1014] p-2.5 space-y-1">
                          <div className="flex items-center justify-between font-semibold text-rose-600 dark:text-rose-400">
                            <span className="inline-flex items-center gap-1">
                              <TrendingDown className="w-3 h-3" /> Bearish Evidence
                            </span>
                            <span className="font-mono tabular-nums">{st.dualDirectionCase.bearishStrength}</span>
                          </div>
                          {st.dualDirectionCase.bearishEvidence.slice(0, 3).map((ev, i) => (
                            <div key={`se-${i}`} className="text-[10px] text-neutral-600 dark:text-neutral-300">
                              • <strong>{ev.factor}:</strong> {ev.detail}
                            </div>
                          ))}
                          {st.dualDirectionCase.bearishEvidence.length === 0 && (
                            <div className="text-[10px] text-neutral-400">No strong bearish factors detected.</div>
                          )}
                        </div>
                      </div>

                      {/* 5-Tier Multi-Timeframe Stack (4H / 1H / 15M / 5M / 1M) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="uppercase text-neutral-500">
                            5-Tier MTF Stack ({st.mtfStack.alignedCount}/{st.mtfStack.activeTierCount} aligned)
                          </span>
                          {st.mtfStack.ltfOverrideDetected && (
                            <span className="text-amber-600 dark:text-amber-300 font-bold">
                              LTF Override Detected
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[10px]">
                          {st.mtfStack.tiers.map((tier) => (
                            <div
                              key={tier.timeframe}
                              className={`rounded-lg border p-2 ${
                                tier.available
                                  ? "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014]"
                                  : "border-dashed border-neutral-300 dark:border-neutral-700 opacity-60"
                              }`}
                            >
                              <div className="flex items-center justify-between font-mono font-bold">
                                <span>{tier.timeframe.toUpperCase()}</span>
                                <span
                                  className={
                                    tier.bias === "Bullish"
                                      ? "text-emerald-500"
                                      : tier.bias === "Bearish"
                                        ? "text-rose-500"
                                        : "text-neutral-500"
                                  }
                                >
                                  {tier.available ? tier.bias : "N/A"}
                                </span>
                              </div>
                              <div className="text-[9px] text-neutral-500 truncate mt-0.5">
                                {tier.structureEvent || tier.role.replace(/_/g, " ")}
                              </div>
                            </div>
                          ))}
                        </div>
                        {st.mtfStack.disagreements.length > 0 && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-300">
                            Disagreements: {st.mtfStack.disagreements.join(" · ")}
                          </div>
                        )}
                      </div>

                      {/* Macro / Economic Event Risk */}
                      {st.macroEventRisk.highImpactRisk && (
                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[10px] text-amber-700 dark:text-amber-200 space-y-0.5">
                          <div className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            High-Impact Economic Event Uncertainty ({st.macroEventRisk.detectedCategories.join(", ")})
                          </div>
                          <div>{st.macroEventRisk.uncertaintyWarning ?? st.macroEventRisk.guidance}</div>
                        </div>
                      )}

                      <div className="text-[10px] text-neutral-500">
                        {st.educationalNotice} {s.disclaimer}
                      </div>
                    </div>
                  );
                })()}

                {/* Separated Scores + Methodological Disclaimer */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
                    <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                      Directional Confidence
                    </div>
                    <div className="text-xl font-display font-bold font-mono tabular-nums text-neutral-950 dark:text-white mt-0.5">
                      {selectedItem.directionalConfidence}
                      <span className="text-xs font-normal text-neutral-500">/100</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
                    <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                      Setup Qualification
                    </div>
                    <div
                      className={`text-xl font-display font-bold font-mono tabular-nums mt-0.5 ${
                        selectedItem.setupQuality >= cfgMinGate
                          ? "text-emerald-500"
                          : "text-rose-500"
                      }`}
                    >
                      {selectedItem.setupQuality}
                      <span className="text-xs font-normal text-neutral-500">/100</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
                    <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                      8-Factor Composite
                    </div>
                    <div className="text-xl font-display font-bold font-mono tabular-nums text-dpx-teal mt-0.5">
                      {selectedItem.compositeScore}
                      <span className="text-xs font-normal text-neutral-500">/100</span>
                    </div>
                  </div>
                </div>
                <div className="text-[10px] text-neutral-500">
                  {selectedItem.scoringDisclaimer}
                </div>

                {/* Score Factor Contribution Breakdown */}
                {selectedItem.scoreFactors && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                    <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-1.5">
                      <div className="font-semibold text-neutral-900 dark:text-white">
                        Directional Confidence Factors
                      </div>
                      {selectedItem.scoreFactors.directional.map((f) => (
                        <div key={f.id} className="flex items-start justify-between gap-2">
                          <span className={f.passed ? "text-neutral-700 dark:text-neutral-300" : "text-neutral-400"}>
                            {f.passed ? "✓" : "·"} {f.label}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-neutral-600 dark:text-neutral-400">
                            {f.points > 0 ? `+${f.points}` : f.points}/{f.maxPoints}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-1.5">
                      <div className="font-semibold text-neutral-900 dark:text-white">
                        Setup Qualification Factors
                      </div>
                      {selectedItem.scoreFactors.setupQuality.map((f) => (
                        <div key={f.id} className="flex items-start justify-between gap-2">
                          <span className={f.passed ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}>
                            {f.passed ? "✓" : "✕"} {f.label}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-neutral-600 dark:text-neutral-400">
                            {f.points}/{f.maxPoints}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Execution Levels & Dealing Zone Validation */}
                <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      Execution Geometry &amp; Dealing Range
                    </span>
                    <span className="font-mono text-[11px] text-neutral-500">
                      Spot Zone: <strong>{selectedItem.dealingZone.currentPriceLocation}</strong> · Entry Zone:{" "}
                      <strong>{selectedItem.dealingZone.proposedZoneLocation ?? "N/A"}</strong> · Eq{" "}
                      {formatNum(selectedItem.dealingZone.equilibrium)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono tabular-nums text-[11px]">
                    <div>
                      <span className="text-[10px] text-neutral-500 block font-sans">Entry Zone</span>
                      <span className="font-semibold text-neutral-950 dark:text-white">
                        {selectedItem.entryZoneText}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-500 block font-sans">Stop Loss</span>
                      <span className="text-rose-500 font-semibold">{formatNum(selectedItem.stopLoss)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-500 block font-sans">TP1</span>
                      <span className="text-emerald-500 font-semibold">{formatNum(selectedItem.takeProfit1)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-500 block font-sans">TP2</span>
                      <span>{formatNum(selectedItem.takeProfit2)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-500 block font-sans">TP3</span>
                      <span>{formatNum(selectedItem.takeProfit3)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-500 block font-sans">R:R</span>
                      <span className="font-semibold">
                        {selectedItem.riskRewardRatio ? `1:${selectedItem.riskRewardRatio.toFixed(2)}` : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3-Tier Multi-Timeframe Context */}
                <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-dpx-teal" />
                      Multi-Timeframe Context ({selectedItem.multiTimeframeContext.alignmentLabel})
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-dpx-teal">
                      {selectedItem.multiTimeframeContext.alignedCount}/{selectedItem.multiTimeframeContext.totalTiers} aligned
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    {(selectedItem.multiTimeframeContext.tiers ?? []).map((row) => (
                      <div key={`${row.tier}_${row.timeframe}`} className="rounded border border-neutral-200 dark:border-neutral-800 p-2 space-y-0.5">
                        <div className="flex items-center justify-between font-mono">
                          <span className="text-neutral-500">
                            {row.tier} ({row.timeframe})
                          </span>
                          <span
                            className={
                              row.bias === "Bullish"
                                ? "text-emerald-500 font-bold"
                                : row.bias === "Bearish"
                                  ? "text-rose-500 font-bold"
                                  : "text-neutral-500"
                            }
                          >
                            {row.bias}
                          </span>
                        </div>
                        <div className="text-neutral-600 dark:text-neutral-300 truncate">
                          {row.trend} · {row.zone}
                        </div>
                      </div>
                    ))}
                  </div>
                  {(selectedItem.multiTimeframeContext.conflicts?.length > 0 ||
                    selectedItem.multiTimeframeContext.agreements?.length > 0) && (
                    <div className="text-[11px] text-neutral-600 dark:text-neutral-400">
                      {selectedItem.multiTimeframeContext.conflicts?.length > 0
                        ? `Conflicts: ${selectedItem.multiTimeframeContext.conflicts.join("; ")}`
                        : `Agreements: ${selectedItem.multiTimeframeContext.agreements.join("; ")}`}
                    </div>
                  )}
                </div>

                {/* Evidence Lifecycle Separation */}
                {selectedItem.evidenceLifecycle && (
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-2 text-[11px]">
                    <div className="font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-dpx-teal" />
                      Structure &amp; FVG Lifecycle Separation
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <div className="text-[10px] font-mono uppercase text-emerald-600 dark:text-emerald-400">
                          Newly Detected (&le;3 bars): {selectedItem.evidenceLifecycle.newlyDetected.length}
                        </div>
                        {selectedItem.evidenceLifecycle.newlyDetected.slice(0, 3).map((e) => (
                          <div key={e.id} className="text-neutral-600 dark:text-neutral-300 truncate">
                            • {e.label} ({e.barsAgo}b ago)
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="text-[10px] font-mono uppercase text-dpx-teal">
                          Currently Active: {selectedItem.evidenceLifecycle.currentlyActive.length}
                        </div>
                        {selectedItem.evidenceLifecycle.currentlyActive.slice(0, 3).map((e) => (
                          <div key={e.id} className="text-neutral-600 dark:text-neutral-300 truncate">
                            • {e.label} ({e.barsAgo}b ago)
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="text-[10px] font-mono uppercase text-neutral-500">
                          Historical (&gt;28 bars): {selectedItem.evidenceLifecycle.historical.length}
                        </div>
                        {selectedItem.evidenceLifecycle.historical.slice(0, 2).map((e) => (
                          <div key={e.id} className="text-neutral-500 truncate">
                            • {e.label} ({e.barsAgo}b ago)
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="text-[10px] font-mono uppercase text-rose-500">
                          Mitigated / Invalidated: {selectedItem.evidenceLifecycle.mitigatedOrInvalidated.length}
                        </div>
                        {selectedItem.evidenceLifecycle.mitigatedOrInvalidated.slice(0, 2).map((e) => (
                          <div key={e.id} className="text-neutral-500 line-through truncate">
                            • {e.label} ({e.barsAgo}b ago)
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Gate Criteria & Data Warnings */}
                {(selectedItem.institutionalGate.failedCriteria.length > 0 ||
                  selectedItem.dataQuality.warnings.length > 0 ||
                  selectedItem.institutionalGate.passedCriteria.length > 0) && (
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-1.5 text-[11px]">
                    {selectedItem.institutionalGate.failedCriteria.map((c, i) => (
                      <div key={`fc-${i}`} className="text-rose-600 dark:text-rose-400">
                        ✕ {c}
                      </div>
                    ))}
                    {selectedItem.dataQuality.warnings.map((w, i) => (
                      <div key={`dw-${i}`} className="text-amber-600 dark:text-amber-300">
                        ⚠ {w}
                      </div>
                    ))}
                    {selectedItem.institutionalGate.passedCriteria.slice(0, 4).map((p, i) => (
                      <div key={`pc-${i}`} className="text-emerald-600 dark:text-emerald-400">
                        ✓ {p}
                      </div>
                    ))}
                  </div>
                )}

                {/* Version Comparison (vN vs vN-1) */}
                {selectedItem.versionInfo && (
                  <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-dpx-teal" />
                        Signal Versioning · v{selectedItem.versionInfo.versionNumber} ({selectedItem.versionInfo.statusTransition})
                      </span>
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          selectedItem.versionInfo.previousSetupStillValid ? "text-emerald-500" : "text-amber-500"
                        }`}
                      >
                        Prior Setup Valid: {selectedItem.versionInfo.previousSetupStillValid ? "YES" : "NO"}
                      </span>
                    </div>
                    {selectedItem.versionInfo.previousSummary && (
                      <div className="text-neutral-500">
                        <strong className="text-neutral-700 dark:text-neutral-300">Previous:</strong>{" "}
                        {selectedItem.versionInfo.previousSummary}
                      </div>
                    )}
                    <div className="text-neutral-700 dark:text-neutral-300">
                      <strong>Current:</strong> {selectedItem.versionInfo.currentSummary}
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-400">
                      <strong>Validity:</strong> {selectedItem.versionInfo.validityReason}
                    </div>
                    {selectedItem.versionInfo.changeReasons.length > 0 && (
                      <div className="text-neutral-500 space-y-0.5">
                        {selectedItem.versionInfo.changeReasons.map((r, idx) => (
                          <div key={`vc-${idx}`}>• {r}</div>
                        ))}
                      </div>
                    )}
                    {!loadingVersions && symbolVersions.length > 1 && (
                      <div className="pt-1 text-[10px] font-mono text-neutral-400">
                        {symbolVersions.length} snapshots archived for {selectedItem.symbol} ({selectedItem.timeframe})
                      </div>
                    )}
                  </div>
                )}

                {/* Verified Chart & Macro Scenarios */}
                {selectedItem.chartSvgDataUrl && (
                  <img
                    src={selectedItem.chartSvgDataUrl}
                    alt={`${selectedItem.symbol} verified OHLCV chart`}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-black object-contain max-h-64"
                  />
                )}

                <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-1.5 text-[11px]">
                  <div className="font-semibold text-neutral-900 dark:text-white">
                    Analytical Reasoning &amp; Classical TA ({selectedItem.classicalSummary.stochRsi.signal}, RSI{" "}
                    {selectedItem.classicalSummary.rsi14.toFixed(1)}, ADX {selectedItem.classicalSummary.adx.toFixed(1)})
                  </div>
                  <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed">
                    {selectedItem.aiReasoning}
                  </p>
                  {selectedItem.macroContext.highImpactCautionWindow && (
                    <div className="text-amber-600 dark:text-amber-300 flex items-center gap-1.5 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {selectedItem.macroContext.cautionReason}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[10px] text-neutral-500">
                    <div>
                      <span className="text-emerald-500 font-semibold inline-flex items-center gap-1">
                        <TrendingUp className="w-3 h-3" /> Bullish Path:
                      </span>{" "}
                      {selectedItem.macroContext.bullishScenario}
                    </div>
                    <div>
                      <span className="text-rose-500 font-semibold inline-flex items-center gap-1">
                        <TrendingDown className="w-3 h-3" /> Bearish Path:
                      </span>{" "}
                      {selectedItem.macroContext.bearishScenario}
                    </div>
                  </div>
                </div>

                {/* Publication Controls */}
                <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
                      {selectedItem.publicationEligibility.canPublishApprovedSignal ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-rose-500" />
                      )}
                      Publication Eligibility:{" "}
                      {selectedItem.publicationEligibility.canPublishApprovedSignal
                        ? "Eligible for Approved Signal"
                        : "Blocked for Approved Signal (Educational / Private Review only)"}
                    </span>
                    <select
                      value={decisionTier}
                      onChange={(e) => setDecisionTier(e.target.value as "free" | "premium")}
                      className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#14171E] text-[11px]"
                    >
                      <option value="premium">Premium Tier</option>
                      <option value="free">Free Tier</option>
                    </select>
                  </div>

                  {selectedItem.publicationEligibility.blockedReason && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">
                      {selectedItem.publicationEligibility.blockedReason}
                    </div>
                  )}

                  <input
                    type="text"
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder="Optional reviewer note recorded on decision or published setup..."
                    className="w-full min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-[11px]"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={submittingDecision !== null}
                      onClick={() => void handleDecision("approve_review")}
                      className="min-h-[34px] px-3 rounded-lg border border-neutral-300 dark:border-neutral-700 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Save Private Draft
                    </button>
                    <button
                      type="button"
                      disabled={submittingDecision !== null}
                      onClick={() => void handleDecision("send_to_review")}
                      className="min-h-[34px] px-3 rounded-lg border border-dpx-teal/50 text-dpx-teal font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Send to Review
                    </button>
                    <button
                      type="button"
                      disabled={submittingDecision !== null}
                      onClick={() => void handleDecision("publish_educational")}
                      className="min-h-[34px] px-3 rounded-lg border border-amber-500/40 text-amber-600 dark:text-amber-300 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Publish Educational Case Study
                    </button>
                    <button
                      type="button"
                      disabled={
                        submittingDecision !== null ||
                        !selectedItem.publicationEligibility.canPublishApprovedSignal
                      }
                      title={selectedItem.publicationEligibility.blockedReason ?? "Publish Approved Signal"}
                      onClick={() => void handleDecision("publish_signal")}
                      className="min-h-[34px] px-3.5 rounded-lg bg-dpx-teal text-black font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {submittingDecision === "publish_signal"
                        ? "Publishing..."
                        : selectedItem.publicationEligibility.canPublishApprovedSignal
                          ? "Publish Approved Signal"
                          : "Approved Signal Blocked"}
                    </button>
                    <button
                      type="button"
                      disabled={submittingDecision !== null}
                      onClick={() => void handleDecision("reject")}
                      className="min-h-[34px] px-3 rounded-lg text-rose-500 hover:bg-rose-500/10 font-semibold cursor-pointer ml-auto"
                    >
                      Reject Setup
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
