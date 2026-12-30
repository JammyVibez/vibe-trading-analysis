import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  Clock,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";

export interface PremiumScalpSignalItem {
  id: string;
  symbol: string;
  direction: "BUY" | "SELL";
  timeframe: string;
  entryPrice: number;
  entryLow: number;
  entryHigh: number;
  currentLivePrice?: number | null;
  distanceToZonePrice?: number | null;
  distanceToZonePct?: number | null;
  orderType?: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | null;
  stopLoss: number;
  takeProfit: number;
  takeProfit2: number | null;
  riskRewardRatio: number;
  spreadAdjustedRR: number | null;
  spreadBps?: number | null;
  spreadStatus?: "ok" | "wide" | "unavailable";
  spreadLabel?: string;
  expectedDurationLabel: string | null;
  setupType: string;
  marketBias: "Bullish" | "Bearish" | "Neutral";
  riskLevel: "Standard" | "Elevated";
  counterTrend: boolean;
  confidenceScore: number;
  calibratedProbabilityPct: number | null;
  calibratedSampleSize: number;
  marketConditions: string;
  analysis: string;
  invalidation: string;
  status: string;
  entryValidationState?: string | null;
  entryStatusLabel?: string;
  missedEntry?: boolean;
  triggeredPrice?: number | null;
  triggeredAt?: string | null;
  lastCheckedAt?: string | null;
  provider: string;
  createdAt: string;
  updatedAt: string;
  realizedRMultiple: number | null;
  outcomeReason: string | null;
}

interface PremiumPerformance {
  totalSignals: number;
  confirmedOutcomes: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  averageRiskReward: number | null;
  profitFactor: number | null;
  expectancyR?: number;
  netRMultiple: number;
}

function fmtPx(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 1000) return v.toFixed(2);
  if (abs >= 10) return v.toFixed(3);
  if (abs >= 1) return v.toFixed(4);
  return v.toFixed(5);
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function statusStyle(status: string): string {
  if (status === "Active" || status === "Entry triggered") {
    return "border-dpx-teal/40 bg-dpx-teal/10 text-dpx-teal";
  }
  if (status === "Entry zone reached") {
    return "border-sky-500/40 bg-sky-500/10 text-sky-500";
  }
  if (status === "TP reached") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-500";
  if (status === "SL reached") return "border-rose-500/40 bg-rose-500/10 text-rose-500";
  if (
    status === "Setup identified" ||
    status === "Setup confirmed" ||
    status === "Waiting for retracement" ||
    status === "Waiting for confirmation" ||
    status === "Waiting for entry" ||
    status === "Monitoring" ||
    status === "Analysing"
  ) {
    return "border-amber-500/40 bg-amber-500/10 text-amber-500";
  }
  return "border-dpx-border bg-neutral-100/50 dark:bg-white/[0.04] text-neutral-500 dark:text-dpx-muted";
}

export const PremiumScalpSignalsView: React.FC = () => {
  const [signals, setSignals] = useState<PremiumScalpSignalItem[]>([]);
  const [supportedPairs, setSupportedPairs] = useState<string[]>([]);
  const [performance, setPerformance] = useState<PremiumPerformance | null>(null);
  const [selectedPair, setSelectedPair] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "pending" | "closed">("all");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  // Optional position sizing calculator (pure client math, no broker access)
  const [calcSignal, setCalcSignal] = useState<PremiumScalpSignalItem | null>(null);
  const [balance, setBalance] = useState("1000");
  const [riskPct, setRiskPct] = useState("1");

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/scalping/premium-signals");
      if (!ok) {
        setErrorMsg(data?.detail || "Unable to load live scalp signals right now.");
        return;
      }
      setSignals(Array.isArray(data?.signals) ? data.signals : []);
      setSupportedPairs(Array.isArray(data?.supportedPairs) ? data.supportedPairs : []);
      setPerformance(data?.performance ?? null);
      setLastUpdated(data?.lastUpdatedAt ?? new Date().toISOString());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
    const timer = setInterval(() => void loadFeed(), 30_000);
    return () => clearInterval(timer);
  }, [loadFeed]);

  const filtered = useMemo(() => {
    return signals.filter((s) => {
      if (selectedPair !== "ALL" && s.symbol !== selectedPair) return false;
      if (statusFilter === "active") return s.status === "Active" || s.status === "Entry triggered";
      if (statusFilter === "pending") {
        return (
          s.status === "Setup identified" ||
          s.status === "Setup confirmed" ||
          s.status === "Waiting for retracement" ||
          s.status === "Entry zone reached" ||
          s.status === "Waiting for confirmation" ||
          s.status === "Waiting for entry" ||
          s.status === "Monitoring" ||
          s.status === "Analysing"
        );
      }
      if (statusFilter === "closed") {
        return (
          s.status === "TP reached" ||
          s.status === "SL reached" ||
          s.status === "Invalidated" ||
          s.status === "Expired"
        );
      }
      return true;
    });
  }, [signals, selectedPair, statusFilter]);

  const calcResult = useMemo(() => {
    if (!calcSignal) return null;
    const bal = Number(balance);
    const rPct = Number(riskPct);
    const dist = Math.abs(calcSignal.entryPrice - calcSignal.stopLoss);
    if (!Number.isFinite(bal) || bal <= 0 || !Number.isFinite(rPct) || rPct <= 0 || rPct > 10 || dist <= 0) {
      return null;
    }
    const riskUsd = bal * (rPct / 100);
    const units = riskUsd / dist;
    return {
      riskUsd: riskUsd.toFixed(2),
      units: units.toFixed(calcSignal.entryPrice >= 100 ? 4 : 2),
      stopDist: fmtPx(dist),
    };
  }, [calcSignal, balance, riskPct]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-dpx-teal" />
              <h1 className="font-display font-bold text-lg text-neutral-950 dark:text-white">
                VIP AI Scalp Signals
              </h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded border border-dpx-teal/35 bg-dpx-teal/10 text-dpx-teal">
                Premium Read-Only
              </span>
            </div>
            <p className="text-xs text-neutral-500 dark:text-dpx-muted mt-1 max-w-[65ch]">
              Verified manual-execution scalp setups published by the DPX AI Scalping Engine. Execute at your own discretion — no broker connection required.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono">
            {lastUpdated && (
              <span className="text-neutral-500 dark:text-dpx-muted">
                Updated {fmtTime(lastUpdated)}
              </span>
            )}
            <button
              type="button"
              onClick={() => void loadFeed()}
              disabled={loading}
              className="min-h-[36px] px-3 rounded border border-dpx-border hover:border-dpx-teal/50 inline-flex items-center gap-1.5 font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-dpx-teal" : ""}`} />
              Refresh
            </button>
          </div>
        </div>
      </section>

      {/* Honest Performance Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Published Signals</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white">{performance?.totalSignals ?? 0}</div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Confirmed W / L</div>
          <div className="font-mono font-bold text-lg">
            <span className="text-emerald-500">{performance?.wins ?? 0}</span>
            <span className="text-neutral-400 mx-1">/</span>
            <span className="text-rose-500">{performance?.losses ?? 0}</span>
          </div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Win Rate</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white">
            {performance?.winRatePct !== null && performance?.winRatePct !== undefined ? `${performance.winRatePct}%` : "—"}
          </div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Avg R:R</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white">
            {performance?.averageRiskReward !== null && performance?.averageRiskReward !== undefined ? `${performance.averageRiskReward}R` : "—"}
          </div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Profit Factor</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white">
            {performance?.profitFactor !== null && performance?.profitFactor !== undefined ? performance.profitFactor.toFixed(2) : "—"}
          </div>
        </div>
        <div className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3">
          <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Expectancy</div>
          <div className="font-mono font-bold text-lg text-neutral-950 dark:text-white">
            {performance?.expectancyR !== undefined ? `${performance.expectancyR > 0 ? "+" : ""}${performance.expectancyR}R` : "—"}
          </div>
        </div>
      </section>

      {/* Supported Pairs & Status Filter */}
      <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedPair("ALL")}
            className={`px-2.5 py-1 rounded border text-xs font-semibold cursor-pointer ${
              selectedPair === "ALL"
                ? "bg-dpx-teal text-black border-dpx-teal"
                : "border-dpx-border text-neutral-700 dark:text-neutral-200 hover:border-dpx-teal/50"
            }`}
          >
            All Pairs ({signals.length})
          </button>
          {supportedPairs.map((pair) => (
            <button
              key={pair}
              type="button"
              onClick={() => setSelectedPair(pair)}
              className={`px-2.5 py-1 rounded border text-xs font-mono font-semibold cursor-pointer ${
                selectedPair === pair
                  ? "bg-dpx-teal text-black border-dpx-teal"
                  : "border-dpx-border text-neutral-700 dark:text-neutral-200 hover:border-dpx-teal/50"
              }`}
            >
              {pair}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {(["all", "active", "pending", "closed"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-2.5 py-1 rounded border text-[11px] font-semibold capitalize cursor-pointer ${
                statusFilter === tab
                  ? "bg-neutral-950 text-white border-neutral-950 dark:bg-white dark:text-black dark:border-white"
                  : "border-dpx-border text-neutral-500 dark:text-dpx-muted"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-md border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {/* Optional Position Size Helper */}
      {calcSignal && (
        <section className="rounded-md border border-dpx-teal/40 bg-white dark:bg-dpx-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-dpx-teal flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5" />
              Position Size Calculator — {calcSignal.symbol} ({calcSignal.direction})
            </div>
            <button
              type="button"
              onClick={() => setCalcSignal(null)}
              className="text-[11px] text-neutral-500 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[11px] text-neutral-500 dark:text-dpx-muted">Account Balance ($)</span>
              <input
                type="number"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="w-full min-h-[34px] px-2 rounded border border-dpx-border bg-transparent font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-neutral-500 dark:text-dpx-muted">Risk (%)</span>
              <input
                type="number"
                step="0.25"
                min="0.1"
                max="10"
                value={riskPct}
                onChange={(e) => setRiskPct(e.target.value)}
                className="w-full min-h-[34px] px-2 rounded border border-dpx-border bg-transparent font-mono"
              />
            </label>
            <div className="p-2 rounded border border-dpx-border">
              <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Risk Amount</div>
              <div className="font-mono font-bold text-neutral-950 dark:text-white">
                {calcResult ? `$${calcResult.riskUsd}` : "—"}
              </div>
            </div>
            <div className="p-2 rounded border border-dpx-border">
              <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Suggested Units</div>
              <div className="font-mono font-bold text-dpx-teal">
                {calcResult ? `${calcResult.units} (SL Δ ${calcResult.stopDist})` : "—"}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Signal Cards */}
      {filtered.length === 0 ? (
        <section className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-10 text-center space-y-2">
          <ShieldAlert className="w-7 h-7 text-neutral-400 mx-auto" />
          <div className="font-semibold text-sm text-neutral-900 dark:text-white">
            No scalp signals match your filter yet
          </div>
          <p className="text-xs text-neutral-500 dark:text-dpx-muted max-w-md mx-auto">
            The AI only publishes signals when market conditions are favourable and all institutional confirmations align. No forced trades are shown.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filtered.map((sig) => (
            <article
              key={sig.id}
              className="rounded-md border border-dpx-border bg-white dark:bg-dpx-card p-4 space-y-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono font-bold text-sm text-neutral-950 dark:text-white">
                    {sig.direction === "BUY" ? (
                      <TrendingUp className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-500" />
                    )}
                    <span>{sig.symbol}</span>
                    <span className={sig.direction === "BUY" ? "text-emerald-500" : "text-rose-500"}>
                      {sig.direction}
                    </span>
                    <span className="text-[11px] opacity-60">{sig.timeframe.toUpperCase()}</span>
                    {sig.counterTrend && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-500">
                        Countertrend · Elevated Risk
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-dpx-muted mt-0.5">
                    {sig.setupType} · Bias: <strong className="text-neutral-900 dark:text-white">{sig.marketBias}</strong> · {sig.marketConditions}
                  </div>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${statusStyle(sig.status)}`}>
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

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px]">
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">
                    Entry Zone{sig.orderType ? ` (${sig.orderType})` : ""}
                  </div>
                  <div className="font-bold text-neutral-950 dark:text-white">
                    {fmtPx(sig.entryLow)}–{fmtPx(sig.entryHigh)}
                  </div>
                </div>
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Live Price</div>
                  <div className="font-bold text-neutral-950 dark:text-white">
                    {fmtPx(sig.currentLivePrice)}
                    {typeof sig.distanceToZonePct === "number" && sig.distanceToZonePct > 0 && (
                      <span className="text-[9px] text-amber-500 font-normal block">Δ {sig.distanceToZonePct}%</span>
                    )}
                  </div>
                </div>
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Stop Loss</div>
                  <div className="font-bold text-rose-500">{fmtPx(sig.stopLoss)}</div>
                </div>
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Take Profit</div>
                  <div className="font-bold text-emerald-500">{fmtPx(sig.takeProfit)}</div>
                </div>
                <div className="p-2 rounded border border-dpx-border">
                  <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Risk : Reward</div>
                  <div className="font-bold text-dpx-teal">
                    {sig.riskRewardRatio}R
                    {sig.spreadAdjustedRR !== null ? (
                      <span className="text-[9px] text-neutral-500 font-normal block">Net {sig.spreadAdjustedRR}R</span>
                    ) : null}
                  </div>
                </div>
              </div>

              {(sig.spreadStatus === "unavailable" || sig.spreadBps === null) && (
                <div className="text-[10px] font-mono text-amber-500 border border-amber-500/35 bg-amber-500/10 rounded px-2 py-1">
                  SPREAD DATA UNAVAILABLE
                </div>
              )}

              {sig.triggeredAt && sig.triggeredPrice !== null && sig.triggeredPrice !== undefined && (
                <div className="text-[10px] font-mono text-emerald-500">
                  Triggered @ {fmtPx(sig.triggeredPrice)} · {fmtTime(sig.triggeredAt)}
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[11px] text-neutral-700 dark:text-neutral-200 leading-relaxed">
                  <strong>Analysis:</strong> {sig.analysis}
                </div>
                <div className="text-[11px] text-amber-500/90">
                  <strong>Invalidation:</strong> {sig.invalidation}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-dpx-border text-[10px] font-mono text-neutral-500 dark:text-dpx-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3 h-3" />
                  {fmtTime(sig.createdAt)} · Quality {sig.confidenceScore}/100
                  {sig.calibratedProbabilityPct !== null
                    ? ` · Empirical ${sig.calibratedProbabilityPct}% (n=${sig.calibratedSampleSize})`
                    : ` · Uncalibrated (n=${sig.calibratedSampleSize})`}
                </span>
                <div className="flex items-center gap-3">
                  <span>{sig.provider}</span>
                  <button
                    type="button"
                    onClick={() => setCalcSignal(sig)}
                    className="inline-flex items-center gap-1 text-dpx-teal font-semibold hover:underline cursor-pointer"
                  >
                    <Calculator className="w-3 h-3" />
                    Size Calc
                  </button>
                </div>
              </div>
              {sig.outcomeReason && (
                <div className="text-[10px] font-mono text-neutral-500 dark:text-dpx-muted flex items-center gap-1">
                  {sig.direction === "BUY" ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                  {sig.outcomeReason}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
