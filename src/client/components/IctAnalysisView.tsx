import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Code2,
  Compass,
  Copy,
  Download,
  Layers,
  Loader2,
  Play,
  Radio,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { AdminSignalDraft, buildSignalDraftFromIctSetup } from "../signalExtractor";
import {
  AnalysisMode,
  IctAnalysisReport,
  IctTradeSetup,
  MultiTimeframeAnalysisResult,
  PositionSizingResult,
} from "../types";
import { IctLightweightChart } from "./IctLightweightChart";

interface IctAnalysisViewProps {
  accountBalance: number;
  focusTarget?: { symbol: string; timeframe: string; key: number } | null;
  onJournalLogged?: () => Promise<void> | void;
  onAddToSignal?: (draft: AdminSignalDraft) => void;
}

type IctSubTab = "market" | "mtf" | "signals";

const ANALYSIS_MODES: Array<{ id: AnalysisMode; label: string; hint: string }> = [
  { id: "ict_smc", label: "ICT + SMC Unified", hint: "Cross-checks liquidity, FVGs, OBs & Supply/Demand" },
  { id: "ict_only", label: "ICT Only", hint: "Liquidity sweeps, FVGs, Order Blocks, OTE & Kill Zones" },
  { id: "smc_only", label: "SMC Only", hint: "External/Internal BOS & CHOCH, Supply & Demand" },
  { id: "existing", label: "Existing Quant", hint: "EMA, RSI, MACD, ADX, Bollinger & Volume Flow" },
  { id: "all_combined", label: "All Combined", hint: "Unifies ICT + SMC + Existing Quant indicators" },
];

function isNonCryptoTicker(raw: string): boolean {
  const s = raw.trim().toUpperCase();
  if (!s) return false;
  if (/(USDT|USDC|BUSD|BTC|ETH|SOL|BNB|XRP|ADA|DOGE|AVAX|LINK|LTC)$/.test(s) && !s.startsWith("XAU")) {
    return false;
  }
  return /^(EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY|XAU|XAG|WTI|BRENT|NAS100|US30|SPX|NDX|AAPL|NVDA|TSLA|MSFT|SPY|QQQ)/.test(
    s
  );
}

const QUICK_SYMBOLS = ["BTCUSDT", "XAUUSD", "EURUSD", "ETHUSDT", "NAS100", "AAPL"];
const TIMEFRAMES = [
  { id: "5m", label: "5M (10-30m)" },
  { id: "15m", label: "15M (Pref)" },
  { id: "30m", label: "30M" },
  { id: "1h", label: "1H (Pref)" },
  { id: "4h", label: "4H (Max)" },
  { id: "1d", label: "1D (LT)" },
  { id: "1w", label: "1W (LT)" },
  { id: "1M", label: "1M (LT)" },
];
const MTF_OPTIONS = ["4h", "1h", "15m", "5m", "1d", "1w", "1M"];

function biasColorClass(bias: string) {
  if (bias === "Bullish" || bias === "BUY" || bias === "bullish") {
    return "text-emerald-600 dark:text-emerald-400";
  }
  if (bias === "Bearish" || bias === "SELL" || bias === "bearish") {
    return "text-rose-600 dark:text-rose-400";
  }
  return "text-amber-600 dark:text-amber-400";
}

export const IctAnalysisView: React.FC<IctAnalysisViewProps> = ({
  accountBalance,
  focusTarget,
  onJournalLogged,
  onAddToSignal,
}) => {
  const [subTab, setSubTab] = useState<IctSubTab>("market");
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>("ict_smc");
  const [experienceMode, setExperienceMode] = useState<"beginner" | "pro">("beginner");
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [timeframe, setTimeframe] = useState("1h");
  const [exchange, setExchange] = useState("auto");
  const [riskPct, setRiskPct] = useState(1.0);
  const [accountCurrency, setAccountCurrency] = useState("USD");
  const [sizingBalance, setSizingBalance] = useState<number>(accountBalance || 100);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<IctAnalysisReport | null>(null);

  const [selectedMtf, setSelectedMtf] = useState<string[]>(["4h", "1h", "15m", "5m"]);
  const [mtfLoading, setMtfLoading] = useState(false);
  const [mtfResult, setMtfResult] = useState<MultiTimeframeAnalysisResult | null>(null);

  const [liveSizing, setLiveSizing] = useState<PositionSizingResult | null>(null);
  const [sizingLoading, setSizingLoading] = useState(false);
  const [loggingSetup, setLoggingSetup] = useState(false);
  const [loggedFeedback, setLoggedFeedback] = useState<string | null>(null);

  const [showPine, setShowPine] = useState(false);
  const [copiedPine, setCopiedPine] = useState(false);

  useEffect(() => {
    if (accountBalance > 0) setSizingBalance(accountBalance);
  }, [accountBalance]);

  const runIctAnalysis = async (
    targetSymbol = symbol,
    targetTf = timeframe,
    saveReport = true,
    targetMode: AnalysisMode = analysisMode
  ) => {
    if (!targetSymbol.trim()) return;
    setLoading(true);
    setError(null);
    setLoggedFeedback(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ict/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: targetSymbol.trim(),
          timeframe: targetTf,
          exchange,
          analysisMode: targetMode,
          accountBalance: sizingBalance,
          riskPct,
          accountCurrency,
          saveReport,
        }),
      });
      if (!ok) throw new Error(data.detail || "Failed to run ICT + SMC market analysis");
      setReport(data as IctAnalysisReport);
      setLiveSizing((data as IctAnalysisReport).setup.positionSizing);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (focusTarget?.symbol) {
      setSymbol(focusTarget.symbol);
      setTimeframe(focusTarget.timeframe || "1h");
      setSubTab("market");
      void runIctAnalysis(focusTarget.symbol, focusTarget.timeframe || "1h", false, analysisMode);
      return;
    }
    void runIctAnalysis("BTCUSDT", "1h", false, "ict_smc");
  }, [focusTarget?.key]);

  const runMtfAnalysis = async () => {
    if (!symbol.trim() || selectedMtf.length === 0) return;
    setMtfLoading(true);
    setError(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ict/mtf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: symbol.trim(),
          timeframes: selectedMtf,
          exchange,
          accountBalance: sizingBalance,
          riskPct,
          accountCurrency,
        }),
      });
      if (!ok) throw new Error(data.detail || "Multi-timeframe analysis failed");
      setMtfResult(data as MultiTimeframeAnalysisResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMtfLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "mtf" && !mtfResult && !mtfLoading) {
      void runMtfAnalysis();
    }
  }, [subTab]);

  const recalculatePositionSizing = async (
    setup: IctTradeSetup | null,
    nextBalance = sizingBalance,
    nextRiskPct = riskPct,
    nextCurrency = accountCurrency
  ) => {
    if (!setup || setup.stopLoss === null) return;
    const entry = setup.entryZone.triggerPrice ?? (setup.entryZone.low + setup.entryZone.high) / 2;
    if (!Number.isFinite(entry) || entry <= 0) return;
    setSizingLoading(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ict/position-size", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: setup.instrument,
          entryPrice: entry,
          stopLoss: setup.stopLoss,
          accountBalance: nextBalance,
          riskPct: nextRiskPct,
          accountCurrency: nextCurrency,
        }),
      });
      if (ok) {
        setLiveSizing(data as PositionSizingResult);
      }
    } finally {
      setSizingLoading(false);
    }
  };

  const handleLogSetup = async (setup: IctTradeSetup) => {
    setLoggingSetup(true);
    setLoggedFeedback(null);
    try {
      const sizing = liveSizing ?? setup.positionSizing;
      const mappedAction =
        setup.action === "BUY" ? "Buy" : setup.action === "SELL" ? "Sell" : "Wait";
      const mappedConf =
        setup.confidenceScore >= 72 ? "High" : setup.confidenceScore >= 52 ? "Medium" : "Low";
      const { ok, data } = await fetchJsonWithWarmup("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: setup.instrument,
          timeframe: setup.timeframe,
          action: mappedAction,
          confidence: mappedConf,
          visualBias: setup.marketDirection,
          quantBias: setup.higherTimeframeBias,
          aligned: setup.marketDirection !== "Neutral" && setup.marketDirection === setup.higherTimeframeBias,
          entryZone: `${setup.entryZone.low} – ${setup.entryZone.high}`,
          stopLoss: setup.stopLoss !== null ? String(setup.stopLoss) : "N/A",
          takeProfit:
            setup.takeProfit1 !== null
              ? `TP1 ${setup.takeProfit1}${setup.takeProfit2 !== null ? ` / TP2 ${setup.takeProfit2}` : ""}${setup.takeProfit3 !== null && setup.takeProfit3 !== undefined ? ` / TP3 ${setup.takeProfit3}` : ""}`
              : "N/A",
          holdingPeriod: setup.estimatedDuration || `ICT ${setup.timeframe.toUpperCase()} (${setup.setupType})`,
          riskUsd: sizing?.riskUsd ?? Number((sizingBalance * (riskPct / 100)).toFixed(2)),
          outcome: "OPEN",
          pnlPct: 0,
          notes: `ICT Setup: ${setup.setupType}. Supporting: ${setup.supportingConcepts.join("; ")}`,
        }),
      });
      if (!ok) throw new Error(data.detail || "Failed to log setup");
      setLoggedFeedback("Logged to Paper Journal.");
      if (onJournalLogged) await onJournalLogged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoggingSetup(false);
    }
  };

  const handleCopyPine = async () => {
    if (!report?.pineScript) return;
    try {
      await navigator.clipboard.writeText(report.pineScript);
      setCopiedPine(true);
      setTimeout(() => setCopiedPine(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleDownloadPine = () => {
    if (!report?.pineScript) return;
    const blob = new Blob([report.pineScript], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dpx_trading_ict_${report.symbol.replace(/[^a-zA-Z0-9]/g, "_")}.pine`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeSetup = report?.setup ?? null;
  const displayedSizing = liveSizing ?? activeSetup?.positionSizing ?? null;
  const activeModeMeta = ANALYSIS_MODES.find((m) => m.id === analysisMode) ?? ANALYSIS_MODES[0];
  const exchangeRoutingHint =
    (exchange === "binance" || exchange === "bybit" || exchange === "okx") && isNonCryptoTicker(symbol)
      ? `${symbol.toUpperCase()} is not listed on ${exchange.toUpperCase()} spot/perps. Analysis automatically routes to TradingView live charts.`
      : null;

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Unified ICT + SMC + Quant Trading Intelligence
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Real-time Binance &amp; Bybit streams, TradingView Lightweight Charts, editable institutional drawings, and conflict-guarded setups.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Beginner vs Pro Clarity Toggle */}
            <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-700 p-0.5 bg-neutral-50 dark:bg-black">
              <button
                type="button"
                onClick={() => setExperienceMode("beginner")}
                className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition ${
                  experienceMode === "beginner"
                    ? "bg-emerald-600 text-white"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Beginner Guide
              </button>
              <button
                type="button"
                onClick={() => setExperienceMode("pro")}
                className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition ${
                  experienceMode === "pro"
                    ? "bg-neutral-900 dark:bg-emerald-500/20 text-white dark:text-emerald-300"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                Pro Institutional
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_SYMBOLS.map((qs) => (
                <button
                  key={qs}
                  type="button"
                  onClick={() => {
                    setSymbol(qs);
                    void runIctAnalysis(qs, timeframe, true, analysisMode);
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-mono border cursor-pointer transition whitespace-nowrap ${
                    symbol.toUpperCase() === qs
                      ? "border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700 font-semibold"
                      : "border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  }`}
                >
                  {qs}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 5-Strategy Mode Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mr-1">
              Strategy Mode:
            </span>
            {ANALYSIS_MODES.map((m) => {
              const active = analysisMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setAnalysisMode(m.id);
                    void runIctAnalysis(symbol, timeframe, true, m.id);
                  }}
                  title={m.hint}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap transition ${
                    active
                      ? "border-neutral-900 bg-neutral-900 text-white dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-300 font-semibold"
                      : "border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {activeModeMeta.hint}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-12 gap-2.5">
          <div className="col-span-2 sm:col-span-3">
            <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
              Instrument
            </label>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void runIctAnalysis()}
              placeholder="BTCUSDT, XAUUSD, EURUSD, AAPL"
              className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono"
            />
          </div>
          <div className="col-span-1 sm:col-span-1 lg:col-span-2">
            <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
              Timeframe
            </label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm font-mono"
            >
              {TIMEFRAMES.map((tf) => (
                <option key={tf.id} value={tf.id}>
                  {tf.label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-1 sm:col-span-2 lg:col-span-2">
            <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
              Data Feed
            </label>
            <select
              value={exchange}
              onChange={(e) => setExchange(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm"
            >
              <option value="auto">Auto Best</option>
              <option value="binance">Binance</option>
              <option value="bybit">Bybit</option>
              <option value="okx">OKX</option>
              <option value="tradingview">TradingView</option>
            </select>
          </div>
          <div className="col-span-1 sm:col-span-2 lg:col-span-1">
            <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
              Risk %
            </label>
            <input
              type="number"
              min={0.1}
              max={5}
              step={0.25}
              value={riskPct}
              onChange={(e) => setRiskPct(Number(e.target.value) || 1)}
              className="w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono tabular-nums"
            />
          </div>
          <div className="col-span-1 sm:col-span-2 lg:col-span-2">
            <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
              Account Ccy
            </label>
            <select
              value={accountCurrency}
              onChange={(e) => setAccountCurrency(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm font-mono"
            >
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
          <div className="col-span-2 sm:col-span-2 lg:col-span-2 flex items-end">
            <button
              type="button"
              onClick={() => void runIctAnalysis()}
              disabled={loading}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {loading ? "Analyzing..." : "Analyze ICT"}
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          {[
            { id: "market", label: "ICT Chart & 12-Step Analysis", icon: Compass },
            { id: "mtf", label: "Multi-Timeframe Matrix (1M–5M)", icon: Layers },
            { id: "signals", label: "ICT Trade Setup & Position Sizer", icon: TrendingUp },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as IctSubTab)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  active
                    ? "bg-neutral-900 text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {exchangeRoutingHint && (
          <div className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{exchangeRoutingHint}</span>
          </div>
        )}

        {report?.feedStatus?.warning && !exchangeRoutingHint && (
          <div className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{report.feedStatus.warning}</span>
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* SUB-TAB 1: Unified Chart + Analysis Engine */}
      {subTab === "market" && report && (
        <div className="space-y-5">
          {(report.setup.action === "NO TRADE" ||
            (report.finalStatus && report.finalStatus !== "QUALIFIED")) && (
            <div className="px-4 py-3 rounded-xl border border-rose-300 dark:border-rose-900/70 bg-rose-50/90 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-200 space-y-2">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                      STATUS: {report.finalStatus || report.setup.finalStatus || "REJECTED"} — DO NOT TRADE
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-rose-800 dark:text-rose-300">
                      Dir {report.directionalConfidence ?? report.setup.directionalConfidence ?? report.setup.confidenceScore}% · Setup {report.setupQuality ?? report.setup.setupQuality ?? report.setup.confidenceScore}%
                    </span>
                  </div>
                  <p className="leading-relaxed">
                    Deterministic institutional gate blocked execution. High directional conviction alone never qualifies a setup when market structure, dealing zone, liquidity/FVG evidence, data freshness, or R:R &ge; 2.0:1 fails.
                  </p>
                  {report.institutionalGate?.failedCriteria?.length ? (
                    <div className="text-[11px] font-mono text-rose-800 dark:text-rose-300">
                      Failed Gate: {report.institutionalGate.failedCriteria.join(" · ")}
                    </div>
                  ) : null}
                  {report.dataQuality?.errors?.length ? (
                    <div className="text-[11px] font-mono text-amber-800 dark:text-amber-300">
                      Data Errors: {report.dataQuality.errors.join(" · ")}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {/* Beginner Plain-English Guide Panel */}
          {experienceMode === "beginner" && report.beginnerSummary && (
            <div className="border border-emerald-200 dark:border-emerald-900/60 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/15 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{report.beginnerSummary.headline}</span>
                </div>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                  Mode: {activeModeMeta.label}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-white dark:bg-[#0E1014] border border-neutral-200 dark:border-neutral-800 space-y-1">
                  <div className="font-semibold text-neutral-900 dark:text-neutral-100">What Is Happening</div>
                  <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    {report.beginnerSummary.marketStory}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-[#0E1014] border border-neutral-200 dark:border-neutral-800 space-y-1">
                  <div className="font-semibold text-neutral-900 dark:text-neutral-100">What Should You Do</div>
                  <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    {report.beginnerSummary.actionGuidance}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-[#0E1014] border border-neutral-200 dark:border-neutral-800 space-y-1">
                  <div className="font-semibold text-neutral-900 dark:text-neutral-100">Key Zone to Watch</div>
                  <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed font-mono">
                    {report.beginnerSummary.keyZoneToWatch}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-[#0E1014] border border-neutral-200 dark:border-neutral-800 space-y-1">
                  <div className="font-semibold text-neutral-900 dark:text-neutral-100">Risk Rule</div>
                  <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    {report.beginnerSummary.riskRule}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Key Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-neutral-200 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
            <div className="p-3.5 bg-white dark:bg-[#0E1014]">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Signal Verdict</div>
              <div className={`text-lg font-bold font-mono mt-0.5 ${biasColorClass(report.setup.action)}`}>
                {report.setup.action}
              </div>
              <div className="text-[11px] text-neutral-500 truncate">{report.setup.setupType}</div>
            </div>
            <div className="p-3.5 bg-white dark:bg-[#0E1014]">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">HTF · Daily · Weekly</div>
              <div className={`text-sm font-bold font-mono mt-1 ${biasColorClass(report.htfBias)}`}>
                {report.htfTimeframe.toUpperCase()}: {report.htfBias}
              </div>
              <div className="text-[11px] font-mono text-neutral-500">
                D: {report.dailyBias} · W: {report.weeklyBias}
              </div>
            </div>
            <div className="p-3.5 bg-white dark:bg-[#0E1014]">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Market Structure</div>
              <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mt-1">
                {report.marketStructure.trend}
              </div>
              <div className="text-[11px] text-neutral-500 truncate">
                {report.marketStructure.latestEvent}
              </div>
            </div>
            <div className="p-3.5 bg-white dark:bg-[#0E1014]">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Dealing Range (Spot vs Entry)</div>
              <div className="text-sm font-semibold font-mono text-neutral-900 dark:text-neutral-100 mt-1">
                {report.dealingZone
                  ? `Spot: ${report.dealingZone.currentPriceLocation} / Entry: ${report.dealingZone.proposedZoneLocation}`
                  : report.premiumDiscount.currentZone}
                {report.premiumDiscount.inOteZone ? " · OTE" : ""}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-neutral-500">
                EQ50: {report.dealingZone?.equilibrium ?? report.premiumDiscount.equilibrium50}
              </div>
            </div>
            <div className="p-3.5 bg-white dark:bg-[#0E1014]">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">AMD &amp; Kill Zone</div>
              <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mt-1">
                {report.advanced.amdPhase}
              </div>
              <div className="text-[11px] font-mono text-neutral-500 truncate">
                {report.sessions.activeSessions.join(", ") || `UTC ${report.sessions.currentUtcHour}:00`}
              </div>
            </div>
            <div className="p-3.5 bg-white dark:bg-[#0E1014]">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Dir. / Setup Quality (Heuristic)</div>
              <div className="text-sm font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100 mt-1">
                Dir {report.directionalConfidence ?? report.setup.directionalConfidence ?? report.setup.confidenceScore}% · Setup {report.setupQuality ?? report.setup.setupQuality ?? report.setup.confidenceScore}%
              </div>
              <div className="text-[11px] font-mono text-neutral-500 truncate">
                {report.finalStatus ?? report.setup.finalStatus ?? "ANALYSING"} · {report.source}
              </div>
            </div>
          </div>

          {/* Interactive TradingView Lightweight Charts + Shared Editable Drawings */}
          <IctLightweightChart
            symbol={report.symbol}
            timeframe={report.timeframe}
            exchange={exchange}
            sourceLabel={report.source}
            feedStatus={report.feedStatus}
            beginnerMode={experienceMode === "beginner"}
            bars={report.bars}
            drawings={report.drawings}
          />

          {/* Unified ICT vs SMC vs Existing Strategy Confluence & Disagreement Matrix */}
          {report.methodologyComparison && (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Unified Strategy Matrix — ICT vs SMC vs Existing Quant
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Cross-validates all methodologies. Highlights confluence and explicitly flags disagreements rather than forcing a trade.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs tabular-nums">
                  <span>
                    ICT: <strong className={biasColorClass(report.methodologyComparison.ictBias)}>{report.methodologyComparison.ictBias}</strong>
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span>
                    SMC: <strong className={biasColorClass(report.methodologyComparison.smcBias)}>{report.methodologyComparison.smcBias}</strong>
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span>
                    Quant: <strong className={biasColorClass(report.methodologyComparison.existingBias)}>{report.methodologyComparison.existingBias}</strong>
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                    Confluence {report.methodologyComparison.confluenceScore}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Confluence Agreements ({report.methodologyComparison.agreements.length})
                  </div>
                  <ul className="space-y-1 text-neutral-700 dark:text-neutral-300">
                    {report.methodologyComparison.agreements.map((ag, idx) => (
                      <li key={idx}>• {ag}</li>
                    ))}
                    {report.methodologyComparison.agreements.length === 0 && (
                      <li className="text-neutral-500">No strong multi-methodology agreement detected yet.</li>
                    )}
                  </ul>
                </div>

                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/15 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4" />
                    Method Disagreements &amp; Conflict Guard ({report.methodologyComparison.disagreements.length})
                  </div>
                  <ul className="space-y-1 text-neutral-700 dark:text-neutral-300">
                    {report.methodologyComparison.disagreements.map((dis, idx) => (
                      <li key={idx}>• {dis}</li>
                    ))}
                    {report.methodologyComparison.disagreements.length === 0 && (
                      <li className="text-emerald-700 dark:text-emerald-400">
                        No directional conflict between active methodologies.
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              {/* SMC External/Internal Structure & Fresh Supply/Demand Zones */}
              {report.smcAnalysis && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs">
                  <div className="p-3 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 space-y-1.5">
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                      SMC External vs Internal Structure
                    </div>
                    <div className="font-mono text-[11px] space-y-0.5 text-neutral-700 dark:text-neutral-300">
                      <div>
                        External Trend:{" "}
                        <strong className={biasColorClass(report.smcAnalysis.externalTrend)}>
                          {report.smcAnalysis.externalTrend}
                        </strong>
                      </div>
                      <div>
                        Internal Trend:{" "}
                        <strong className={biasColorClass(report.smcAnalysis.internalTrend)}>
                          {report.smcAnalysis.internalTrend}
                        </strong>
                      </div>
                      <div>
                        Range: {report.smcAnalysis.externalRangeLow} – {report.smcAnalysis.externalRangeHigh} (
                        {report.smcAnalysis.premiumDiscountState})
                      </div>
                    </div>
                    {experienceMode === "beginner" && (
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                        {report.smcAnalysis.beginnerSummary}
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 space-y-1.5">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Fresh SMC Demand Zones
                    </div>
                    {report.smcAnalysis.demandZones.filter((z) => !z.mitigated).slice(-3).map((z) => (
                      <div key={z.id} className="text-[11px] font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                        <div>
                          {z.low} – {z.high} ({z.impulseAtrMultiple}x ATR)
                        </div>
                        {experienceMode === "beginner" && (
                          <div className="font-sans text-neutral-500">{z.plainEnglish}</div>
                        )}
                      </div>
                    ))}
                    {report.smcAnalysis.demandZones.filter((z) => !z.mitigated).length === 0 && (
                      <div className="text-[11px] text-neutral-500">No unmitigated demand zone detected.</div>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 space-y-1.5">
                    <div className="font-semibold text-rose-700 dark:text-rose-400">
                      Fresh SMC Supply Zones
                    </div>
                    {report.smcAnalysis.supplyZones.filter((z) => !z.mitigated).slice(-3).map((z) => (
                      <div key={z.id} className="text-[11px] font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                        <div>
                          {z.low} – {z.high} ({z.impulseAtrMultiple}x ATR)
                        </div>
                        {experienceMode === "beginner" && (
                          <div className="font-sans text-neutral-500">{z.plainEnglish}</div>
                        )}
                      </div>
                    ))}
                    {report.smcAnalysis.supplyZones.filter((z) => !z.mitigated).length === 0 && (
                      <div className="text-[11px] text-neutral-500">No unmitigated supply zone detected.</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live Order Book Depth, Recent Trades & Derivatives Microstructure */}
          {report.microstructure && (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Live Order Book Depth, Recent Trades &amp; Derivatives
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Provider: {report.microstructure.provider} · Freshness: {report.microstructure.dataFreshness.toUpperCase()} · Updated {report.microstructure.fetchedAt.slice(11, 19)} UTC
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
                  <span>Bid: {report.microstructure.bestBid ?? "N/A"}</span>
                  <span className="text-neutral-400">/</span>
                  <span>Ask: {report.microstructure.bestAsk ?? "N/A"}</span>
                  <span className="text-neutral-400">·</span>
                  <span>
                    Spread: {report.microstructure.spreadBps !== null ? `${report.microstructure.spreadBps} bps` : "N/A"}
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span>
                    Funding:{" "}
                    {report.microstructure.fundingRatePct !== null
                      ? `${report.microstructure.fundingRatePct > 0 ? "+" : ""}${report.microstructure.fundingRatePct}%`
                      : "N/A"}
                  </span>
                  <span className="text-neutral-400">·</span>
                  <span>
                    OI:{" "}
                    {report.microstructure.openInterest !== null
                      ? report.microstructure.openInterest.toLocaleString()
                      : "N/A"}
                  </span>
                </div>
              </div>

              {report.microstructure.bids.length > 0 || report.microstructure.recentTrades.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
                      Top Bids (Buy Depth)
                    </div>
                    <div className="space-y-0.5 font-mono tabular-nums text-[11px]">
                      {report.microstructure.bids.slice(0, 5).map((b, i) => (
                        <div key={i} className="flex justify-between">
                          <span className="text-emerald-600 dark:text-emerald-400">{b.price}</span>
                          <span className="text-neutral-600 dark:text-neutral-400">{b.size}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800">
                    <div className="font-semibold text-rose-700 dark:text-rose-400 mb-1.5">
                      Top Asks (Sell Depth)
                    </div>
                    <div className="space-y-0.5 font-mono tabular-nums text-[11px]">
                      {report.microstructure.asks.slice(0, 5).map((a, i) => (
                        <div key={i} className="flex justify-between">
                          <span className="text-rose-600 dark:text-rose-400">{a.price}</span>
                          <span className="text-neutral-600 dark:text-neutral-400">{a.size}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800">
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 mb-1.5">
                      Recent Exchange Trades
                    </div>
                    <div className="space-y-0.5 font-mono tabular-nums text-[11px]">
                      {report.microstructure.recentTrades.slice(0, 5).map((t) => (
                        <div key={t.id} className="flex justify-between">
                          <span className={t.side === "buy" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                            {t.side.toUpperCase()} {t.price}
                          </span>
                          <span className="text-neutral-600 dark:text-neutral-400">{t.qty}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400">
                  {report.microstructure.note || report.microstructure.derivativesNote}
                </div>
              )}
            </div>
          )}

          {/* 12-Step Sequential ICT Analysis */}
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                12-Step Sequential ICT Analysis Protocol
              </h3>
              <button
                type="button"
                onClick={() => setShowPine((v) => !v)}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {showPine ? "Hide Pine Script v5" : "View Pine Script v5 Indicator"}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {report.sequenceSteps.map((s) => (
                <div
                  key={s.step}
                  className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-black/50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                      {s.step}. {s.title}
                    </span>
                    <span className={`font-mono uppercase text-[10px] font-bold ${biasColorClass(s.status)}`}>
                      {s.status}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {s.finding}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Pine Script v5 Drawer */}
          {showPine && (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 dark:text-neutral-300">
                    TradingView Pine Script v5 — ICT FVG, Order Blocks, PDH/PDL &amp; Kill Zones
                  </h4>
                  <p className="text-[11px] text-neutral-500">
                    Paste into TradingView Pine Editor to overlay live FVG/OB/BOS/Kill-Zone drawings directly on TradingView.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPine()}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    {copiedPine ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedPine ? "Copied" : "Copy Script"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPine}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-neutral-900 text-white dark:bg-emerald-600 text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .pine
                  </button>
                </div>
              </div>
              <pre className="p-3 rounded-lg bg-neutral-950 text-neutral-200 text-[11px] font-mono overflow-x-auto max-h-64">
                {report.pineScript}
              </pre>
            </div>
          )}

          {/* Detailed ICT Mechanics Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Liquidity & Sweeps */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-2.5 text-xs">
              <h4 className="font-semibold text-neutral-900 dark:text-neutral-100">
                Liquidity Pools &amp; Sweeps
              </h4>
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px] p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800">
                <div>PDH: {report.liquidity.pdh ?? "—"}</div>
                <div>PDL: {report.liquidity.pdl ?? "—"}</div>
                <div>PWH: {report.liquidity.pwh ?? "—"}</div>
                <div>PWL: {report.liquidity.pwl ?? "—"}</div>
              </div>
              <div className="text-neutral-600 dark:text-neutral-400">
                <span className="font-semibold text-neutral-800 dark:text-neutral-200">Nearest Target:</span>{" "}
                {report.liquidity.nearestTarget}
              </div>
              <div className="space-y-1.5">
                {report.liquidity.sweeps.slice(0, 3).map((sw) => (
                  <div
                    key={`${sw.idx}-${sw.poolKind}`}
                    className="p-2 rounded border border-neutral-200 dark:border-neutral-800 text-[11px]"
                  >
                    <span className={`font-bold ${biasColorClass(sw.direction)}`}>
                      {sw.direction.toUpperCase()} SWEEP
                    </span>{" "}
                    · {sw.reason}
                  </div>
                ))}
                {report.liquidity.sweeps.length === 0 && (
                  <p className="text-neutral-500">No verified liquidity sweep detected in recent bars.</p>
                )}
              </div>
            </div>

            {/* Imbalances & Institutional Blocks */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-2.5 text-xs">
              <h4 className="font-semibold text-neutral-900 dark:text-neutral-100">
                Order Blocks, Breakers &amp; FVGs
              </h4>
              <div className="space-y-1.5">
                {report.institutionalZones.orderBlocks
                  .filter((o) => !o.mitigated)
                  .slice(-3)
                  .map((ob) => (
                    <div
                      key={ob.id}
                      className="p-2 rounded border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-[11px]"
                    >
                      <span className={`font-bold font-sans ${biasColorClass(ob.direction)}`}>
                        {ob.direction === "bullish" ? "Bullish OB" : "Bearish OB"}
                      </span>{" "}
                      ({ob.low} – {ob.high}) · {ob.confidence}%
                    </div>
                  ))}
                {report.imbalances.fvgs
                  .filter((f) => !f.mitigated)
                  .slice(-3)
                  .map((f) => (
                    <div
                      key={f.id}
                      className="p-2 rounded border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-[11px]"
                    >
                      <span className={`font-bold font-sans ${biasColorClass(f.direction)}`}>
                        {f.direction === "bullish" ? "Bullish FVG" : "Bearish FVG"}
                      </span>{" "}
                      ({f.low} – {f.high}) · {f.confidence}%
                    </div>
                  ))}
                {report.institutionalZones.breakerBlocks.slice(-2).map((bb) => (
                  <div
                    key={bb.id}
                    className="p-2 rounded border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-[11px]"
                  >
                    <span className={`font-bold font-sans ${biasColorClass(bb.direction)}`}>
                      {bb.direction === "bullish" ? "Bullish Breaker" : "Bearish Breaker"}
                    </span>{" "}
                    ({bb.low} – {bb.high})
                  </div>
                ))}
              </div>
            </div>

            {/* Advanced ICT Concepts & Sessions */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-2 text-xs">
              <h4 className="font-semibold text-neutral-900 dark:text-neutral-100">
                Advanced ICT &amp; Session Timing
              </h4>
              <div className="space-y-1.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                <div>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">AMD (Power of 3):</span>{" "}
                  {report.advanced.amdDetail}
                </div>
                <div>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">Judas Swing:</span>{" "}
                  {report.advanced.judasSwing}
                </div>
                <div>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">Inducement:</span>{" "}
                  {report.advanced.inducement}
                </div>
                <div>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">Turtle Soup:</span>{" "}
                  {report.advanced.turtleSoup}
                </div>
                <div>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">SMT Divergence:</span>{" "}
                  {report.advanced.smtDivergence
                    ? `${report.advanced.smtDivergence.checkedWith}: ${report.advanced.smtDivergence.summary}`
                    : "Not applicable / unchecked"}
                </div>
                {report.sessions.asianRange && (
                  <div className="font-mono tabular-nums">
                    Asian Range: {report.sessions.asianRange.low} – {report.sessions.asianRange.high}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: Multi-Timeframe Matrix */}
      {subTab === "mtf" && (
        <div className="space-y-4">
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Multi-Timeframe ICT Confluence ({symbol.toUpperCase()})
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Higher timeframes define directional bias &amp; liquidity targets; lower timeframes refine entry confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void runMtfAnalysis()}
                disabled={mtfLoading || selectedMtf.length === 0}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {mtfLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                {mtfLoading ? "Scanning Timeframes..." : "Run Multi-Timeframe Analysis"}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {MTF_OPTIONS.map((tf) => {
                const checked = selectedMtf.includes(tf);
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() =>
                      setSelectedMtf((prev) =>
                        prev.includes(tf) ? prev.filter((x) => x !== tf) : [...prev, tf]
                      )
                    }
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-mono border cursor-pointer transition ${
                      checked
                        ? "border-neutral-900 bg-neutral-900 text-white dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-300 font-semibold"
                        : "border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400"
                    }`}
                  >
                    {tf.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>

          {mtfResult && (
            <div className="space-y-4">
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Overall HTF → LTF Bias</div>
                  <div className={`text-xl font-bold font-mono mt-1 ${biasColorClass(mtfResult.overallBias)}`}>
                    {mtfResult.overallBias} ({mtfResult.htfToLtfAlignmentScore}% aligned)
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                    {mtfResult.alignmentSummary}
                  </p>
                </div>
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Lower-Timeframe Trigger</div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mt-1">
                    {mtfResult.executionSummary}
                  </div>
                  {mtfResult.smtDivergence && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                      SMT ({mtfResult.smtDivergence.checkedWith}): {mtfResult.smtDivergence.summary}
                    </p>
                  )}
                </div>
                <div className="flex items-center md:justify-end">
                  {mtfResult.primarySetup && (
                    <button
                      type="button"
                      onClick={() => setSubTab("signals")}
                      className="min-h-[40px] px-4 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                    >
                      Inspect Full Trade Setup &amp; Sizing →
                    </button>
                  )}
                </div>
              </div>

              <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                        <th className="py-2.5 px-4">TF</th>
                        <th className="py-2.5 px-3">Bias</th>
                        <th className="py-2.5 px-3">Structure &amp; Event</th>
                        <th className="py-2.5 px-3">Zone / OTE</th>
                        <th className="py-2.5 px-3 font-mono text-right">FVGs / OBs</th>
                        <th className="py-2.5 px-3">Liquidity Target</th>
                        <th className="py-2.5 px-4 text-right">Conf.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {mtfResult.rows.map((r) => (
                        <tr key={r.timeframe}>
                          <td className="py-2.5 px-4 font-mono font-bold uppercase text-neutral-900 dark:text-neutral-100">
                            {r.timeframe}
                          </td>
                          <td className={`py-2.5 px-3 font-mono font-semibold ${biasColorClass(r.bias)}`}>
                            {r.bias}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-neutral-900 dark:text-neutral-100">
                              {r.structureTrend}
                            </div>
                            <div className="text-[11px] text-neutral-500">{r.latestEvent}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono">{r.zone}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                            {r.activeFvgCount} / {r.activeObCount}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-400">
                            {r.nearestTarget}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right font-semibold">
                            {r.confidenceScore}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: Intelligent Trade Setup Generator & Position Sizer */}
      {subTab === "signals" && activeSetup && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Setup Card */}
          <div className="lg:col-span-7 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {activeSetup.action === "BUY" ? (
                    <TrendingUp className="w-5 h-5 text-emerald-500" />
                  ) : activeSetup.action === "SELL" ? (
                    <TrendingDown className="w-5 h-5 text-rose-500" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-amber-500" />
                  )}
                  <span className={`text-xl font-bold font-mono ${biasColorClass(activeSetup.action)}`}>
                    {activeSetup.action}
                  </span>
                  <span className="text-base font-bold font-mono text-neutral-900 dark:text-neutral-100">
                    {activeSetup.instrument} · {activeSetup.timeframe.toUpperCase()}
                  </span>
                </div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>
                    {activeSetup.setupType} · HTF Bias: {activeSetup.higherTimeframeBias} · Duration:{" "}
                    <strong className="text-neutral-800 dark:text-neutral-200">
                      {activeSetup.estimatedDuration || "1–4 hours"}
                    </strong>
                  </span>
                  {activeSetup.isLongTermSetup && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold text-[11px]">
                      Long-Term Setup (&gt;4h)
                    </span>
                  )}
                </div>
              </div>

              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                  Dir {report?.directionalConfidence ?? activeSetup.directionalConfidence ?? activeSetup.confidenceScore}% · Setup {report?.setupQuality ?? activeSetup.setupQuality ?? activeSetup.confidenceScore}%
                </div>
                <div className="text-[11px] text-neutral-500">
                  {report?.finalStatus ?? activeSetup.finalStatus ?? "ANALYSING"} · R:R {activeSetup.riskRewardRatio ? `${activeSetup.riskRewardRatio}R` : "N/A"}
                </div>
              </div>
            </div>

            {report?.dealingZone && (
              <div className="px-3.5 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black text-[11px] font-mono tabular-nums flex flex-wrap items-center justify-between gap-2 text-neutral-700 dark:text-neutral-300">
                <span>
                  Spot Zone: <strong>{report.dealingZone.currentPriceLocation}</strong> · Proposed Entry Zone:{" "}
                  <strong>{report.dealingZone.proposedZoneLocation}</strong>
                </span>
                <span>
                  Range {report.dealingZone.relevantSwingLow} – {report.dealingZone.relevantSwingHigh} (EQ50 {report.dealingZone.equilibrium})
                </span>
              </div>
            )}

            {activeSetup.isLongTermSetup && activeSetup.longTermExplanation && activeSetup.action !== "NO TRADE" && (
              <div className="px-3.5 py-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
                <strong>Long-Term Setup (&gt; 4 Hours):</strong> {activeSetup.longTermExplanation}
              </div>
            )}

            {activeSetup.action === "NO TRADE" && (
              <div className="px-3.5 py-3 rounded-lg border border-rose-300 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/25 text-xs text-rose-900 dark:text-rose-200 space-y-1.5">
                <div className="font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  {report?.finalStatus ?? activeSetup.finalStatus ?? "REJECTED"} — DO NOT TRADE (Dir {report?.directionalConfidence ?? activeSetup.directionalConfidence ?? activeSetup.confidenceScore}% · Setup {report?.setupQuality ?? activeSetup.setupQuality ?? activeSetup.confidenceScore}%)
                </div>
                <div>
                  Deterministic gate blocked execution in {activeModeMeta.label}. DPX separates directional bias from institutional qualification (not statistical probabilities) and will not approve an unqualified signal.
                </div>
                {(report?.institutionalGate?.failedCriteria?.length || activeSetup.institutionalGate?.failedCriteria?.length) ? (
                  <div className="font-mono text-[11px]">
                    Failed Gate: {(report?.institutionalGate?.failedCriteria ?? activeSetup.institutionalGate?.failedCriteria ?? []).join(" · ")}
                  </div>
                ) : report?.methodologyComparison?.disagreements?.length ? (
                  <div className="font-medium">
                    Conflict reason: {report.methodologyComparison.disagreements[0]}
                  </div>
                ) : null}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-3.5 rounded-xl bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums text-xs">
              <div>
                <div className="text-[11px] text-neutral-500 font-sans">Entry (1 Zone)</div>
                <div className="font-semibold text-neutral-900 dark:text-neutral-100 mt-0.5">
                  {activeSetup.entryZone.triggerPrice ?? `${activeSetup.entryZone.low}–${activeSetup.entryZone.high}`}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 font-sans">Stop Loss (SL)</div>
                <div className="font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                  {activeSetup.stopLoss ?? "N/A"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 font-sans">Take Profit 1</div>
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {activeSetup.takeProfit1 ?? "N/A"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 font-sans">Take Profit 2</div>
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {activeSetup.takeProfit2 ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 font-sans">Take Profit 3</div>
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {activeSetup.takeProfit3 ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500 font-sans">Invalidation</div>
                <div className="font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                  {activeSetup.keyInvalidationLevel ?? "—"}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                Entry Confirmation Conditions
              </div>
              <ul className="list-disc pl-5 space-y-1 text-neutral-600 dark:text-neutral-400">
                {activeSetup.entryConfirmationConditions.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-1.5">
                <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Reasons Supporting Setup
                </div>
                <ul className="list-disc pl-4 space-y-1 text-neutral-600 dark:text-neutral-300">
                  {activeSetup.reasonsFor.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                  {activeSetup.reasonsFor.length === 0 && <li>None currently strong.</li>}
                </ul>
              </div>
              <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/15 space-y-1.5">
                <div className="font-semibold text-rose-700 dark:text-rose-400">
                  Risks &amp; Reasons Against
                </div>
                <ul className="list-disc pl-4 space-y-1 text-neutral-600 dark:text-neutral-300">
                  {activeSetup.reasonsAgainst.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                  {activeSetup.reasonsAgainst.length === 0 && <li>Standard market execution slippage only.</li>}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <span className="text-[11px] text-neutral-500">
                Concepts: {activeSetup.supportingConcepts.join(" · ") || "Monitoring"}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {loggedFeedback && (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {loggedFeedback}
                  </span>
                )}
                {onAddToSignal && (
                  <button
                    type="button"
                    onClick={() => onAddToSignal(buildSignalDraftFromIctSetup(activeSetup, report ?? undefined))}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-dpx-teal hover:opacity-90 text-black text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Add to Signal
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleLogSetup(activeSetup)}
                  disabled={loggingSetup}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {loggingSetup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                  Log Setup to Paper Journal
                </button>
              </div>
            </div>
          </div>

          {/* Instrument-Calibrated Position Size Calculator */}
          <div className="lg:col-span-5 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Instrument-Calibrated Position Sizing
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Computed dynamically from Stop Loss distance, contract size, pip value, spread, and commission costs. Never arbitrary lots.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-neutral-500 mb-1">
                  Balance ({accountCurrency})
                </label>
                <input
                  type="number"
                  min={15}
                  step={5}
                  value={sizingBalance}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 15;
                    setSizingBalance(v);
                    void recalculatePositionSizing(activeSetup, v, riskPct, accountCurrency);
                  }}
                  className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-500 mb-1">
                  Risk %
                </label>
                <input
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.25}
                  value={riskPct}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 1;
                    setRiskPct(v);
                    void recalculatePositionSizing(activeSetup, sizingBalance, v, accountCurrency);
                  }}
                  className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-500 mb-1">
                  Currency
                </label>
                <select
                  value={accountCurrency}
                  onChange={(e) => {
                    const c = e.target.value;
                    setAccountCurrency(c);
                    void recalculatePositionSizing(activeSetup, sizingBalance, riskPct, c);
                  }}
                  className="w-full min-h-[38px] px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono"
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
            </div>

            {displayedSizing ? (
              <div className="space-y-3 text-xs font-mono tabular-nums">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/60">
                  <div className="text-[11px] font-sans text-neutral-600 dark:text-neutral-400 flex items-center justify-between">
                    <span>Suggested Position Size</span>
                    {sizingLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                  </div>
                  <div
                    data-testid="ict-position-size-result"
                    className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mt-0.5"
                  >
                    {displayedSizing.recommendedLotsOrUnitsText}
                  </div>
                  <div className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    Max Risk: {displayedSizing.riskUsd} {displayedSizing.accountCurrency} ({displayedSizing.riskPct}%)
                  </div>
                </div>

                <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-sans text-neutral-500">Asset Class &amp; Contract</span>
                    <span>
                      {displayedSizing.specs.assetClass} · {displayedSizing.specs.contractSize}/lot
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-sans text-neutral-500">Stop Distance</span>
                    <span>
                      {displayedSizing.stopDistancePipsOrPoints} pips/pts ({displayedSizing.stopDistancePct}%)
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-sans text-neutral-500">Est. Spread Cost</span>
                    <span>
                      {displayedSizing.estimatedSpreadCostUsd} {displayedSizing.accountCurrency} (
                      {displayedSizing.specs.estimatedSpreadBps} bps)
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-sans text-neutral-500">Est. Commission</span>
                    <span>
                      {displayedSizing.estimatedCommissionUsd} {displayedSizing.accountCurrency}
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between font-semibold">
                    <span className="font-sans text-neutral-700 dark:text-neutral-300">
                      Net Risk After Fees
                    </span>
                    <span>
                      {displayedSizing.netRiskAfterCostsUsd} {displayedSizing.accountCurrency}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
                Position sizing activates when a valid Entry &amp; Stop Loss exist on the active setup.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
