import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Brain,
  Loader2,
  Lock,
  Play,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";

export interface MarketIntelData {
  trendState: string;
  phase: string;
  volatilityState: string;
  atrRatioVsMedian: number;
  momentumState: string;
  breakoutState: string;
  structuralVsNoise: string;
  amdPhase: string;
  amdDetail: string;
  summary: string;
}

export interface EnhancedSmcData {
  swings: { hh: number; hl: number; lh: number; ll: number; latestTags: string[] };
  structure: { bosCount: number; chochCount: number; mssCount: number; latestEvent: string };
  liquidity: {
    internalCount: number;
    externalCount: number;
    pdh: number | null;
    pdl: number | null;
    pwh: number | null;
    pwl: number | null;
    sessionRanges: Array<{ session: string; high: number; low: number; active: boolean }>;
  };
  breakerBlocks: Array<{ direction: string; low: number; high: number; mitigated: boolean; reason: string }>;
  mitigationBlocks: Array<{ direction: string; low: number; high: number; mitigated: boolean; reason: string }>;
  qualifiedZones: Array<{
    id: string;
    kind: string;
    direction: string;
    low: number;
    high: number;
    consequentEncroachment: number;
    mitigated: boolean;
    qualityScore: number;
    validForEntry: boolean;
    qualityReasons: string[];
    distanceAtr: number;
  }>;
  rejectedWeakZonesCount: number;
}

export interface QualityBreakdownData {
  totalScore: number;
  factors: Array<{ name: string; score: number; maxScore: number; detail: string }>;
  calibratedProbabilityPct: number | null;
  calibratedSampleSize: number;
  calibrationNote: string;
}

export interface BucketPerf {
  key: string;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  expectancyR: number;
  netR: number;
}

export interface LearningDiagnosticsData {
  confirmedOutcomes: number;
  invalidatedCount: number;
  expiredCount: number;
  retrainingEligible: boolean;
  retrainingGateReason: string;
  bySetupModel: BucketPerf[];
  byTimeframe: BucketPerf[];
  byPair: BucketPerf[];
  byCondition: BucketPerf[];
  strongSetups: BucketPerf[];
  weakSetups: BucketPerf[];
  lossAssociatedConditions: string[];
  repeatedFalseSignalPatterns: string[];
}

interface BacktestSummary {
  trades: number;
  wins: number;
  losses: number;
  timeouts: number;
  winRatePct: number | null;
  lossRatePct: number | null;
  profitFactor: number | null;
  expectancyR: number;
  maxDrawdownR: number;
  averageRR: number | null;
  maxConsecutiveLosses: number;
  avgHoldingBars: number | null;
  netR: number;
}

interface BacktestResponse {
  symbol: string;
  timeframe: string;
  provider: string;
  barsTested: number;
  dataStart: string | null;
  dataEnd: string | null;
  overall: BacktestSummary;
  inSample: BacktestSummary;
  outOfSample: BacktestSummary;
  overfittingWarning: string | null;
  bySession: Array<{ key: string } & BacktestSummary>;
  byModel: Array<{ key: string } & BacktestSummary>;
  recentTrades: Array<{
    entryTime: string;
    direction: "BUY" | "SELL";
    setupModel: string;
    session: string;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    outcome: "WIN" | "LOSS" | "TIMEOUT";
    netR: number;
    holdBars: number;
    inSample: boolean;
  }>;
}

function fmtPx(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 1000) return v.toFixed(2);
  if (abs >= 10) return v.toFixed(3);
  if (abs >= 1) return v.toFixed(4);
  return v.toFixed(5);
}

export const MarketIntelPanel: React.FC<{ data: MarketIntelData }> = ({ data }) => (
  <div className="space-y-3 text-xs">
    <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">{data.summary}</p>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
      <div className="p-2.5 rounded border border-dpx-border">
        <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Trend / Phase</div>
        <div className="font-bold capitalize text-neutral-950 dark:text-white mt-0.5">
          {data.trendState.replace(/_/g, " ")}
        </div>
        <div className="text-[10px] text-dpx-teal capitalize">{data.phase.replace(/_/g, " ")}</div>
      </div>
      <div className="p-2.5 rounded border border-dpx-border">
        <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Volatility</div>
        <div className="font-bold capitalize text-neutral-950 dark:text-white mt-0.5">
          {data.volatilityState}
        </div>
        <div className="text-[10px] font-mono text-neutral-500">{data.atrRatioVsMedian}× median range</div>
      </div>
      <div className="p-2.5 rounded border border-dpx-border">
        <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Structure vs Noise</div>
        <div
          className={`font-bold mt-0.5 ${
            data.structuralVsNoise === "genuine_structure" ? "text-emerald-500" : "text-amber-500"
          }`}
        >
          {data.structuralVsNoise === "genuine_structure" ? "Genuine Shift" : "Ordinary Noise"}
        </div>
        <div className="text-[10px] capitalize text-neutral-500">Momentum: {data.momentumState.replace(/_/g, " ")}</div>
      </div>
      <div className="p-2.5 rounded border border-dpx-border">
        <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">Breakout Read</div>
        <div className="font-bold capitalize text-neutral-950 dark:text-white mt-0.5">
          {data.breakoutState === "none" ? "No breakout" : data.breakoutState.replace(/_/g, " ")}
        </div>
        <div className="text-[10px] text-neutral-500">AMD: {data.amdPhase}</div>
      </div>
    </div>
    <div className="p-2.5 rounded border border-dpx-border bg-neutral-50/40 dark:bg-white/[0.02] text-[11px] text-neutral-600 dark:text-neutral-300">
      <strong className="text-neutral-900 dark:text-white">AMD Context:</strong> {data.amdDetail}
    </div>
  </div>
);

export const EnhancedSmcPanel: React.FC<{ data: EnhancedSmcData }> = ({ data }) => (
  <div className="space-y-3 text-xs">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
      <div className="p-2.5 rounded border border-dpx-border space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-dpx-teal">Market Structure</div>
        <div className="font-mono text-[11px]">
          HH:{data.swings.hh} · HL:{data.swings.hl} · LH:{data.swings.lh} · LL:{data.swings.ll}
        </div>
        <div className="font-mono text-[11px] text-neutral-500">
          BOS:{data.structure.bosCount} · CHOCH:{data.structure.chochCount} · MSS:{data.structure.mssCount}
        </div>
        <div className="text-[10px] text-neutral-500 truncate">Last: {data.swings.latestTags.join(" → ") || "—"}</div>
      </div>
      <div className="p-2.5 rounded border border-dpx-border space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-dpx-teal">Liquidity Map</div>
        <div className="font-mono text-[11px]">
          Internal: <strong>{data.liquidity.internalCount}</strong> · External: <strong>{data.liquidity.externalCount}</strong>
        </div>
        <div className="font-mono text-[10px] text-neutral-500">
          PDH {fmtPx(data.liquidity.pdh)} / PDL {fmtPx(data.liquidity.pdl)}
        </div>
        <div className="font-mono text-[10px] text-neutral-500">
          PWH {fmtPx(data.liquidity.pwh)} / PWL {fmtPx(data.liquidity.pwl)}
        </div>
      </div>
      <div className="p-2.5 rounded border border-dpx-border space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-dpx-teal">Institutional Blocks</div>
        <div className="font-mono text-[11px]">
          Breakers: <strong>{data.breakerBlocks.length}</strong> · Mitigation: <strong>{data.mitigationBlocks.length}</strong>
        </div>
        <div className="text-[10px] text-amber-500">
          {data.rejectedWeakZonesCount} low-quality / mitigated zones filtered out
        </div>
      </div>
    </div>

    <div className="overflow-x-auto border border-dpx-border rounded">
      <table className="w-full text-[11px] font-mono">
        <thead className="bg-neutral-50 dark:bg-white/[0.03] text-neutral-500 dark:text-dpx-muted text-left">
          <tr>
            <th className="px-2.5 py-1.5">Zone</th>
            <th className="px-2.5 py-1.5">Dir</th>
            <th className="px-2.5 py-1.5">Range</th>
            <th className="px-2.5 py-1.5">50% CE</th>
            <th className="px-2.5 py-1.5">Quality</th>
            <th className="px-2.5 py-1.5">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-dpx-border">
          {data.qualifiedZones.slice(0, 8).map((z) => (
            <tr key={z.id}>
              <td className="px-2.5 py-1.5 font-semibold text-neutral-900 dark:text-white">{z.kind}</td>
              <td className={`px-2.5 py-1.5 uppercase ${z.direction === "bullish" ? "text-emerald-500" : "text-rose-500"}`}>
                {z.direction}
              </td>
              <td className="px-2.5 py-1.5">{fmtPx(z.low)}–{fmtPx(z.high)}</td>
              <td className="px-2.5 py-1.5">{fmtPx(z.consequentEncroachment)}</td>
              <td className="px-2.5 py-1.5">{z.qualityScore}/100</td>
              <td className="px-2.5 py-1.5">
                {z.validForEntry ? (
                  <span className="text-emerald-500 font-bold">Valid</span>
                ) : (
                  <span className="text-neutral-500">Filtered</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

export const QualityBreakdownPanel: React.FC<{ data: QualityBreakdownData }> = ({ data }) => (
  <div className="space-y-3 text-xs">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="p-3 rounded border border-dpx-border">
        <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Setup Quality Score (Rule-Based)</div>
        <div className="font-mono font-bold text-2xl text-dpx-teal mt-0.5">{data.totalScore} / 100</div>
        <div className="text-[10px] text-neutral-500 mt-1">
          Weighted confluence strength — NOT a guaranteed win probability.
        </div>
      </div>
      <div className="p-3 rounded border border-dpx-border">
        <div className="text-[11px] text-neutral-500 dark:text-dpx-muted">Calibrated Empirical Probability</div>
        <div className="font-mono font-bold text-2xl text-neutral-950 dark:text-white mt-0.5">
          {data.calibratedProbabilityPct !== null ? `${data.calibratedProbabilityPct}%` : "Uncalibrated"}
        </div>
        <div className="text-[10px] text-amber-500 mt-1">{data.calibrationNote}</div>
      </div>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
      {data.factors.map((f) => {
        const pct = f.maxScore > 0 ? Math.round((f.score / f.maxScore) * 100) : 0;
        return (
          <div key={f.name} className="p-2 rounded border border-dpx-border space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-neutral-900 dark:text-white">{f.name}</span>
              <span className="font-mono text-dpx-teal">
                {f.score}/{f.maxScore}
              </span>
            </div>
            <div className="h-1.5 w-full rounded bg-neutral-200 dark:bg-white/10 overflow-hidden">
              <div className="h-full bg-dpx-teal" style={{ width: `${pct}%` }} />
            </div>
            <div className="text-[10px] text-neutral-500 dark:text-dpx-muted">{f.detail}</div>
          </div>
        );
      })}
    </div>
  </div>
);

export const ScalpingBacktestPanel: React.FC<{ defaultSymbol: string; defaultTf: string }> = ({
  defaultSymbol,
  defaultTf,
}) => {
  const [symbol, setSymbol] = useState(defaultSymbol);
  const [timeframe, setTimeframe] = useState(defaultTf);
  const [sessionFilter, setSessionFilter] = useState("all");
  const [entryModel, setEntryModel] = useState("all");
  const [targetRR, setTargetRR] = useState("2.0");
  const [spreadBps, setSpreadBps] = useState("2");
  const [commissionBps, setCommissionBps] = useState("4");
  const [slippageBps, setSlippageBps] = useState("1");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResponse | null>(null);

  const runBt = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/scalping/backtest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          timeframe,
          barsCount: 360,
          sessionFilter,
          entryModel,
          targetRR: Number(targetRR),
          spreadBps: Number(spreadBps),
          commissionBps: Number(commissionBps),
          slippageBps: Number(slippageBps),
        }),
      });
      if (!ok) {
        setErrorMsg(data?.detail || "Backtest unavailable for this pair/timeframe.");
        return;
      }
      setResult(data as BacktestResponse);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 items-end">
        <label className="space-y-1">
          <span className="text-[10px] text-neutral-500">Pair</span>
          <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} className="w-full min-h-[32px] px-2 rounded border border-dpx-border bg-transparent font-mono text-[11px]" />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] text-neutral-500">TF</span>
          <select value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className="w-full min-h-[32px] px-2 rounded border border-dpx-border bg-white dark:bg-dpx-card font-mono text-[11px]">
            {["1m", "3m", "5m", "15m", "30m", "1h", "4h", "1d"].map((t) => (
              <option key={t} value={t}>{t.toUpperCase()}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] text-neutral-500">Session</span>
          <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="w-full min-h-[32px] px-2 rounded border border-dpx-border bg-white dark:bg-dpx-card text-[11px]">
            <option value="all">All Sessions</option>
            <option value="kill_zones">Kill Zones</option>
            <option value="london">London</option>
            <option value="new_york">New York</option>
            <option value="asian">Asian</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] text-neutral-500">Model</span>
          <select value={entryModel} onChange={(e) => setEntryModel(e.target.value)} className="w-full min-h-[32px] px-2 rounded border border-dpx-border bg-white dark:bg-dpx-card text-[11px]">
            <option value="all">All Models</option>
            <option value="sweep_displacement">Sweep + Disp.</option>
            <option value="session_liquidity">Session Liquidity</option>
            <option value="bos_ob_retest">BOS + OB</option>
            <option value="trend_continuation">Trend Cont.</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] text-neutral-500">Target R:R</span>
          <input type="number" step="0.1" value={targetRR} onChange={(e) => setTargetRR(e.target.value)} className="w-full min-h-[32px] px-2 rounded border border-dpx-border bg-transparent font-mono text-[11px]" />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] text-neutral-500">Spread/Fee/Slip (bps)</span>
          <div className="flex gap-1">
            <input value={spreadBps} onChange={(e) => setSpreadBps(e.target.value)} className="w-1/3 min-h-[32px] px-1 rounded border border-dpx-border bg-transparent font-mono text-[10px]" title="Spread bps" />
            <input value={commissionBps} onChange={(e) => setCommissionBps(e.target.value)} className="w-1/3 min-h-[32px] px-1 rounded border border-dpx-border bg-transparent font-mono text-[10px]" title="Commission bps" />
            <input value={slippageBps} onChange={(e) => setSlippageBps(e.target.value)} className="w-1/3 min-h-[32px] px-1 rounded border border-dpx-border bg-transparent font-mono text-[10px]" title="Slippage bps" />
          </div>
        </label>
        <button
          type="button"
          onClick={() => void runBt()}
          disabled={loading}
          className="min-h-[32px] px-3 rounded bg-dpx-teal text-black font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          Run Test
        </button>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded border border-rose-500/35 bg-rose-500/10 text-rose-500 text-[11px]">
          {errorMsg}
        </div>
      )}

      {!result ? (
        <div className="p-6 text-center text-neutral-500 dark:text-dpx-muted border border-dashed border-dpx-border rounded">
          <Activity className="w-5 h-5 mx-auto mb-1 opacity-60" />
          Run a strictly causal (no look-ahead) backtest against real historical candles from Binance / TradingView, including spreads, commissions, slippage, and a 70/30 walk-forward validation split.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-[10px] font-mono text-neutral-500">
            Source: {result.provider} · {result.barsTested} bars ({result.dataStart} → {result.dataEnd}) · Causal / No Look-Ahead
          </div>
          {result.overfittingWarning && (
            <div className="p-2.5 rounded border border-amber-500/35 bg-amber-500/10 text-amber-500 text-[11px] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {result.overfittingWarning}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono">
            {[
              { l: "Trades", v: `${result.overall.trades} (${result.overall.wins}W/${result.overall.losses}L)` },
              { l: "Win Rate", v: result.overall.winRatePct !== null ? `${result.overall.winRatePct}%` : "—" },
              { l: "Profit Factor", v: result.overall.profitFactor !== null ? result.overall.profitFactor.toFixed(2) : "—" },
              { l: "Expectancy", v: `${result.overall.expectancyR}R` },
              { l: "Max Drawdown", v: `${result.overall.maxDrawdownR}R` },
              { l: "Max Loss Streak", v: String(result.overall.maxConsecutiveLosses) },
            ].map((m) => (
              <div key={m.l} className="p-2 rounded border border-dpx-border">
                <div className="text-[10px] text-neutral-500">{m.l}</div>
                <div className="font-bold text-neutral-950 dark:text-white">{m.v}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px] font-mono">
            <div className="p-2.5 rounded border border-dpx-border">
              <div className="font-bold text-dpx-teal mb-1">In-Sample (First 70%)</div>
              Trades: {result.inSample.trades} · WR: {result.inSample.winRatePct ?? "—"}% · Exp: {result.inSample.expectancyR}R · Net: {result.inSample.netR}R
            </div>
            <div className="p-2.5 rounded border border-dpx-border">
              <div className="font-bold text-emerald-500 mb-1">Out-of-Sample Walk-Forward (Last 30%)</div>
              Trades: {result.outOfSample.trades} · WR: {result.outOfSample.winRatePct ?? "—"}% · Exp: {result.outOfSample.expectancyR}R · Net: {result.outOfSample.netR}R
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const LearningDiagnosticsPanel: React.FC<{ data?: LearningDiagnosticsData }> = ({ data }) => {
  if (!data) {
    return <div className="p-4 text-xs text-neutral-500">Loading self-evaluation diagnostics…</div>;
  }
  return (
    <div className="space-y-3 text-xs">
      <div
        className={`p-3 rounded border flex items-start gap-2.5 ${
          data.retrainingEligible
            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-500"
            : "border-amber-500/35 bg-amber-500/10 text-amber-500"
        }`}
      >
        {data.retrainingEligible ? <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" /> : <Lock className="w-4 h-4 shrink-0 mt-0.5" />}
        <div>
          <div className="font-bold">Controlled Learning Gate</div>
          <div className="text-[11px] mt-0.5 opacity-90">{data.retrainingGateReason}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-2.5 rounded border border-dpx-border space-y-1.5">
          <div className="font-bold text-[11px] uppercase tracking-wider text-dpx-teal flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" /> Performance by Setup Model
          </div>
          {data.bySetupModel.length === 0 ? (
            <div className="text-[11px] text-neutral-500">No confirmed outcomes yet.</div>
          ) : (
            data.bySetupModel.map((b) => (
              <div key={b.key} className="flex items-center justify-between text-[11px] font-mono">
                <span className="truncate pr-2">{b.key}</span>
                <span>{b.wins}W/{b.losses}L · {b.expectancyR}R</span>
              </div>
            ))
          )}
        </div>

        <div className="p-2.5 rounded border border-dpx-border space-y-1.5">
          <div className="font-bold text-[11px] uppercase tracking-wider text-dpx-teal flex items-center gap-1">
            <Brain className="w-3.5 h-3.5" /> Loss Conditions &amp; False Patterns
          </div>
          {data.lossAssociatedConditions.length === 0 && data.repeatedFalseSignalPatterns.length === 0 ? (
            <div className="text-[11px] text-neutral-500">
              No recurring failure patterns identified yet ({data.confirmedOutcomes} confirmed, {data.invalidatedCount} invalidated).
            </div>
          ) : (
            <ul className="space-y-1 text-[11px] text-amber-500">
              {data.lossAssociatedConditions.map((x) => <li key={x}>• {x}</li>)}
              {data.repeatedFalseSignalPatterns.map((x) => <li key={x}>• {x}</li>)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
