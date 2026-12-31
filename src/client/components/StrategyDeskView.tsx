import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Clock,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";

interface LegLevels {
  symbol: string;
  direction: "BUY" | "SELL";
  entry: number;
  stop: number;
  tp1: number;
  tp2: number;
  tp3: number;
}

interface PairLevels {
  legA: LegLevels;
  legB: LegLevels;
  z: { entry: number; stop: number; tp1: number; tp2: number; tp3: number };
  r: { stop: number; tp1: number; tp2: number; tp3: number };
  assumed: string;
}

interface EdgeAssessment {
  validated: boolean;
  trades: number;
  expectancyR: number;
  winRatePct: number | null;
  reason: string;
  evaluatedAt: string;
}

interface PairCheck {
  id: string;
  label: string;
  pass: boolean;
  hard: boolean;
  value: string;
  note: string;
}

interface PairStructure {
  score: number;
  checks: PairCheck[];
  halfLifeBars: number | null;
  correlation: number;
  trendZ: number;
  volSpike: number;
  roomToStopZ: number;
  blockers: string[];
  confirmed: boolean;
}

interface PairPlan {
  signal: {
    directionA: "BUY" | "SELL";
    directionB: "BUY" | "SELL";
    spreadSide: string;
    stopZ: number;
    targetZ: number;
    reason: string;
  };
  levels: PairLevels | null;
  structure: PairStructure | null;
  tp1HitRatePct: number | null;
  riskMultiplier: number;
  publishable: boolean;
  reason: string;
}

interface PairReport {
  symbol: string;
  pairSymbol: string;
  label?: string;
  assetClass?: string;
  why?: string;
  timeframe: string;
  zScore: number;
  plan: PairPlan | null;
  assessment: EdgeAssessment;
  structure: PairStructure | null;
  tp1HitRatePct: number | null;
  error: string | null;
}

interface PaperPositionView {
  id: string;
  symbolA: string;
  symbolB: string;
  spreadSide: "long_spread" | "short_spread";
  directionA: "BUY" | "SELL";
  directionB: "BUY" | "SELL";
  entryZ: number;
  stopZ: number;
  targetZ: number;
  timeframe: string;
  openedAt: string;
  riskAmount: number;
  currentZ: number | null;
  r: number | null;
  pnl: number | null;
  progressPct: number | null;
  levels: PairLevels | null;
}

interface PaperSummary {
  balance: number;
  equity: number;
  startingBalance: number;
  growthPct: number;
  trades: number;
  wins: number;
  winRatePct: number | null;
  totalR: number;
  openPositions: number;
  riskPerTrade: number;
  riskMultiplier: number;
  lastTradeAt: string | null;
  positions?: PaperPositionView[];
}

interface ReadinessEntry {
  strategyId: string;
  symbol: string;
  timeframe: string;
  assessment: EdgeAssessment;
  tradesToValidation: number;
}

interface Milestone {
  strategyId: string;
  symbol: string;
  timeframe: string;
  trades: number;
  expectancyR: number;
  reviewDue: boolean;
  message: string;
}

function money(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  // A five dollar book risks cents, so two decimals would round the number that matters to nothing.
  if (v !== 0 && Math.abs(v) < 1) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}

function price(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 1000) return v.toFixed(2);
  if (abs >= 10) return v.toFixed(3);
  return v.toFixed(5);
}

function signed(v: number, digits = 2): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(digits)}`;
}

function strategyLabel(id: string): string {
  switch (id) {
    case "pairs_relative_value":
      return "Pairs Relative Value";
    case "opening_range_breakout":
      return "Opening Range Breakout";
    case "session_breakout":
      return "Session Breakout";
    case "trend_pullback":
      return "Trend Pullback";
    default:
      return id;
  }
}

function CheckChip({ check }: { check: PairCheck }) {
  return (
    <span
      title={check.note}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] ${
        check.pass
          ? "bg-emerald-500/10 text-emerald-500"
          : check.hard
            ? "bg-rose-500/10 text-rose-400"
            : "bg-amber-500/10 text-amber-500"
      }`}
    >
      {check.pass ? "✓" : check.hard ? "✕" : "!"} {check.label}
      <span className="font-mono opacity-70">{check.value}</span>
    </span>
  );
}

/** The checks behind the decision, so "no signal" is an answer with a reason rather than silence. */
function PairChecks({ structure }: { structure: PairStructure }) {
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <span
          className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${
            structure.confirmed
              ? "bg-emerald-500/15 text-emerald-500"
              : "bg-amber-500/15 text-amber-500"
          }`}
        >
          {structure.score}/100 conviction
        </span>
        {structure.checks.map((c) => (
          <CheckChip key={c.id} check={c} />
        ))}
      </div>
      <p className="text-[10px] text-dpx-muted">
        Correlation {structure.correlation.toFixed(2)} · half-life{" "}
        {structure.halfLifeBars === null ? "unmeasurable" : `${structure.halfLifeBars.toFixed(0)} bars`} ·
        ratio trend {structure.trendZ.toFixed(2)}σ · entry bar {structure.volSpike.toFixed(1)}x · room{" "}
        {structure.roomToStopZ.toFixed(2)}σ
      </p>
    </div>
  );
}

const LegRow: React.FC<{ leg: LegLevels }> = ({ leg }) => {
  const buy = leg.direction === "BUY";
  const badge = (
    <>
      <span
        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${
          buy ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"
        }`}
      >
        {buy ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
        {leg.direction}
      </span>
      <span className="truncate font-semibold text-dpx-text">{leg.symbol}</span>
    </>
  );
  const cell = (label: string, value: string, tone: string) => (
    <div className="min-w-0">
      <div className={`text-[10px] uppercase tracking-wide ${tone}`}>{label}</div>
      <div className={`truncate font-mono tabular-nums ${tone === "text-dpx-muted" ? "text-dpx-text" : tone}`}>
        {value}
      </div>
    </div>
  );

  return (
    <div className="rounded-lg border border-dpx-border bg-dpx-surface/60 px-3 py-2 text-xs">
      {/* Phone: the symbol gets its own line, then the ladder flows three per row. Six fixed columns
          on a 390px screen overlap the labels with the prices. */}
      <div className="mb-1.5 flex items-center gap-2 sm:hidden">{badge}</div>
      <div className="grid grid-cols-3 items-center gap-x-3 gap-y-2 sm:grid-cols-7 sm:gap-2">
        <div className="hidden items-center gap-2 sm:col-span-2 sm:flex">{badge}</div>
        {cell("Entry", price(leg.entry), "text-dpx-muted")}
        {cell("SL", price(leg.stop), "text-rose-500")}
        {cell("TP1", price(leg.tp1), "text-emerald-500")}
        {cell("TP2", price(leg.tp2), "text-emerald-500")}
        {cell("TP3", price(leg.tp3), "text-emerald-500")}
      </div>
    </div>
  );
};

const OpenPositionCard: React.FC<{ position: PaperPositionView }> = ({ position }) => {
  const r = position.r;
  const tone = r === null ? "text-dpx-muted" : r >= 0 ? "text-emerald-500" : "text-rose-500";
  const levels = position.levels;
  return (
    <div className="rounded-lg border border-dpx-border bg-dpx-surface/50 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-dpx-text">
            {position.symbolA} / {position.symbolB}
          </span>
          <span className="whitespace-nowrap rounded bg-neutral-500/10 px-1.5 py-0.5 text-[10px] uppercase text-dpx-muted">
            <span className="sm:hidden">{position.spreadSide === "short_spread" ? "short" : "long"}</span>
            <span className="hidden sm:inline">
              {position.spreadSide === "short_spread" ? "short spread" : "long spread"}
            </span>
          </span>
          <span className="text-[10px] text-dpx-muted">{position.timeframe}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="text-dpx-muted">
            entered z <span className="font-mono text-dpx-text">{signed(position.entryZ)}</span>
            {position.currentZ !== null && (
              <>
                {" → "}
                <span className="font-mono text-dpx-text">{signed(position.currentZ)}</span>
              </>
            )}
          </span>
          <span className={`font-mono font-semibold ${tone}`}>
            {r === null ? "unmarked" : `${signed(r, 3)}R`}
          </span>
          <span className={`font-mono ${tone}`}>
            {position.pnl === null ? "—" : `${position.pnl >= 0 ? "+" : "-"}$${Math.abs(position.pnl).toFixed(4)}`}
          </span>
        </div>
      </div>

      {position.progressPct !== null && (
        <div className="mb-2 h-1 overflow-hidden rounded-full bg-neutral-500/20">
          <div
            className={`h-full rounded-full ${r !== null && r >= 0 ? "bg-emerald-500" : "bg-rose-500"}`}
            style={{ width: `${position.progressPct}%` }}
          />
        </div>
      )}

      {levels ? (
        <div className="space-y-1">
          <LegRow leg={levels.legA} />
          <LegRow leg={levels.legB} />
        </div>
      ) : (
        <p className="text-[11px] text-dpx-muted">
          Opened before levels were stored — this trade carries its z targets only (stop {signed(position.stopZ)},
          target {signed(position.targetZ)}).
        </p>
      )}

      <p className="mt-2 text-[11px] text-dpx-muted">
        Risking {money(position.riskAmount)} · opened{" "}
        {new Date(position.openedAt).toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </p>
    </div>
  );
};

export const StrategyDeskView: React.FC = () => {
  const [reports, setReports] = useState<PairReport[]>([]);
  const [summary, setSummary] = useState<PaperSummary | null>(null);
  const [readiness, setReadiness] = useState<ReadinessEntry[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [staffOnly, setStaffOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErrorMsg(null);
    try {
      const pairs = await fetchJsonWithWarmup("/api/scalping/strategies/pairs-signals");
      if (pairs.ok) {
        setReports(Array.isArray(pairs.data?.reports) ? pairs.data.reports : []);
        setLastUpdated(new Date().toISOString());
      } else {
        setErrorMsg(pairs.data?.detail || "Unable to load pairs signals.");
      }

      const paper = await fetchJsonWithWarmup("/api/scalping/paper/account");
      if (paper.ok && paper.data?.summary) setSummary(paper.data.summary as PaperSummary);

      const ready = await fetchJsonWithWarmup("/api/scalping/strategies/readiness");
      if (ready.ok) {
        setReadiness(Array.isArray(ready.data?.readiness) ? ready.data.readiness : []);
        setStaffOnly(false);
      } else if (ready.status === 403) {
        setStaffOnly(true);
      }

      const review = await fetchJsonWithWarmup("/api/scalping/strategies/review");
      if (review.ok && Array.isArray(review.data?.review?.milestones)) {
        setMilestones(review.data.review.milestones as Milestone[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => clearInterval(timer);
  }, [load]);

  const liveSignals = useMemo(() => reports.filter((r) => r.plan?.publishable), [reports]);
  const quietPairs = useMemo(() => reports.filter((r) => !r.plan?.publishable), [reports]);

  // Only combinations that actually traded say anything; a 0-trade row is a blank, not evidence.
  const withheldAll = useMemo(() => {
    const pairsSet = new Set(reports.map((r) => r.symbol));
    return readiness
      .filter(
        (r) => r.strategyId !== "pairs_relative_value" && !pairsSet.has(r.symbol) && !r.assessment.validated
      )
      .filter((r) => r.assessment.trades > 0)
      .sort((a, b) => b.assessment.trades - a.assessment.trades);
  }, [readiness, reports]);
  const withheld = withheldAll.slice(0, 8);

  const dueMilestones = milestones.filter((m) => m.reviewDue);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-dpx-text">Strategy Desk</h1>
          <p className="text-sm text-dpx-muted">
            Four strategies, measured not assumed. Only what measures positive is allowed to publish.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {lastUpdated && (
            <span className="text-xs text-dpx-muted">
              Updated {new Date(lastUpdated).toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-dpx-border bg-dpx-surface px-3 py-1.5 text-xs font-medium text-dpx-text hover:border-dpx-teal/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
          <ShieldAlert className="h-4 w-4" />
          {errorMsg}
        </div>
      )}

      {summary && (
        <div className="rounded-xl border border-dpx-border bg-dpx-card p-4">
          <div className="mb-3 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-dpx-teal" />
            <h2 className="text-sm font-semibold text-dpx-text">Demo book</h2>
            <span className="whitespace-nowrap rounded bg-neutral-500/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-dpx-muted">
              paper · {summary.riskMultiplier}x size
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Equity", value: money(summary.equity), tone: "text-dpx-text" },
              {
                label: "Growth",
                value: `${signed(summary.growthPct)}%`,
                tone: summary.growthPct >= 0 ? "text-emerald-500" : "text-rose-500",
              },
              { label: "Balance", value: money(summary.balance), tone: "text-dpx-text" },
              {
                label: "Trades",
                value: `${summary.trades}`,
                tone: "text-dpx-text",
              },
              {
                label: "Win rate",
                value: summary.winRatePct === null ? "—" : `${summary.winRatePct}%`,
                tone: "text-dpx-text",
              },
              { label: "Risk / trade", value: money(summary.riskPerTrade), tone: "text-dpx-gold" },
            ].map((cell) => (
              <div key={cell.label} className="rounded-lg border border-dpx-border bg-dpx-surface/60 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wide text-dpx-muted">{cell.label}</div>
                <div className={`text-base font-semibold ${cell.tone}`}>{cell.value}</div>
              </div>
            ))}
          </div>
          {(summary.positions?.length ?? 0) > 0 && (
            <div className="mt-3 space-y-2">
              <div className="text-[10px] font-medium uppercase tracking-wide text-dpx-muted">
                Open positions · marked live
              </div>
              {summary.positions!.map((position) => (
                <OpenPositionCard key={position.id} position={position} />
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] text-dpx-muted">
            Started at {money(summary.startingBalance)} · {summary.openPositions} open ·{" "}
            {summary.totalR >= 0 ? "+" : ""}
            {summary.totalR}R booked. A demo book is a measurement, not income: it proves the edge
            forward before real capital is exposed.
          </p>
        </div>
      )}

      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-dpx-text">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          Live pairs signals
          <span className="whitespace-nowrap rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-500">
            {liveSignals.length} publishing
          </span>
        </h2>

        {liveSignals.length === 0 && (
          <div className="rounded-xl border border-dpx-border bg-dpx-card p-4 text-sm text-dpx-muted">
            No pair is stretched far enough to trade. The desk waits for a 2.5σ move in the ratio and
            then re-checks the structure before it will show a ticket; it does not manufacture a trade
            to keep the page busy.
          </div>
        )}

        {liveSignals.map((report) => {
          const plan = report.plan!;
          const levels = plan.levels;
          return (
            <div key={`${report.symbol}-${report.pairSymbol}`} className="rounded-xl border border-dpx-teal/30 bg-dpx-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-dpx-text">
                    {report.label ?? `${report.symbol} / ${report.pairSymbol}`}
                  </span>
                  <span className="font-mono text-[11px] text-dpx-muted">
                    {report.symbol}/{report.pairSymbol}
                  </span>
                  {report.assetClass && (
                    <span className="whitespace-nowrap rounded bg-dpx-surface px-1.5 py-0.5 text-[10px] font-medium uppercase text-dpx-muted">
                      {report.assetClass}
                    </span>
                  )}
                  <span className="whitespace-nowrap rounded bg-dpx-teal/15 px-1.5 py-0.5 text-[10px] font-medium uppercase text-dpx-teal">
                    {report.timeframe}
                  </span>
                  <span className="whitespace-nowrap rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-500">
                    publish
                  </span>
                  <span className="whitespace-nowrap rounded bg-dpx-gold/15 px-1.5 py-0.5 text-[10px] font-medium text-dpx-gold">
                    {plan.riskMultiplier}x risk
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-dpx-muted">
                  <span>
                    z <span className="font-mono font-semibold text-dpx-text">{signed(report.zScore)}</span>
                  </span>
                  <span>
                    edge{" "}
                    <span className="font-mono font-semibold text-emerald-500">
                      {signed(report.assessment.expectancyR)}R
                    </span>{" "}
                    over {report.assessment.trades}
                  </span>
                  {report.tp1HitRatePct !== null && (
                    <span>
                      TP1 paid{" "}
                      <span className="font-mono font-semibold text-dpx-text">
                        {report.tp1HitRatePct.toFixed(0)}%
                      </span>{" "}
                      of {report.assessment.trades}
                    </span>
                  )}
                </div>
              </div>

              {levels ? (
                <div className="space-y-2">
                  <LegRow leg={levels.legA} />
                  <LegRow leg={levels.legB} />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-dpx-muted">
                    <span>
                      z ladder: entry {levels.z.entry} → TP1 {levels.z.tp1} · TP2 {levels.z.tp2} · TP3{" "}
                      {levels.z.tp3} · stop {levels.z.stop}
                    </span>
                    <span>
                      R: TP1 <span className="text-emerald-500">{levels.r.tp1}</span> · TP2{" "}
                      <span className="text-emerald-500">{levels.r.tp2}</span> · TP3{" "}
                      <span className="text-emerald-500">{levels.r.tp3}</span> · SL{" "}
                      <span className="text-rose-500">{levels.r.stop}</span>
                    </span>
                  </div>
                  <p className="px-1 text-[11px] text-dpx-muted">{levels.assumed}</p>
                </div>
              ) : (
                <p className="text-xs text-dpx-muted">Levels unavailable for this pair.</p>
              )}

              {plan.structure && <PairChecks structure={plan.structure} />}

              <p className="mt-3 border-t border-dpx-border pt-2 text-[11px] text-dpx-muted">{plan.reason}</p>
              {report.why && <p className="mt-1 text-[11px] text-dpx-muted/80">{report.why}</p>}
            </div>
          );
        })}
      </div>

      {quietPairs.length > 0 && (
        <div className="rounded-xl border border-dpx-border bg-dpx-card p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-dpx-text">
            <Clock className="h-4 w-4 text-dpx-muted" />
            Pairs being watched
          </h2>
          <div className="space-y-1.5">
            {quietPairs.map((r) => (
              <div
                key={`${r.symbol}-${r.pairSymbol}`}
                className="rounded-lg border border-dpx-border bg-dpx-surface/40 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 font-medium text-dpx-text">
                    {r.label ?? `${r.symbol} / ${r.pairSymbol}`}
                    <span className="ml-2 font-mono text-[10px] text-dpx-muted">
                      {r.symbol}/{r.pairSymbol}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-dpx-muted">
                    <span>
                      z <span className="font-mono text-dpx-text">{signed(r.zScore)}</span>
                    </span>
                    {r.structure && <span className="font-mono">{r.structure.score}/100</span>}
                    <span className={r.assessment.validated ? "text-emerald-500" : "text-amber-500"}>
                      {r.assessment.validated ? "edge positive" : "withheld"} ·{" "}
                      {signed(r.assessment.expectancyR)}R over {r.assessment.trades}
                    </span>
                  </span>
                </div>
                {r.plan && !r.plan.publishable && (
                  <p className="mt-1 text-[10px] text-dpx-muted">{r.plan.reason}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {staffOnly ? (
        <div className="rounded-xl border border-dpx-border bg-dpx-card p-4 text-xs text-dpx-muted">
          Full strategy readiness is staff-only. You are seeing the pairs desk because it publishes to
          premium members.
        </div>
      ) : (
        withheld.length > 0 && (
          <div className="rounded-xl border border-dpx-border bg-dpx-card p-4">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-dpx-text">
              <Ban className="h-4 w-4 text-amber-500" />
              Withheld — no edge measured
            </h2>
            <p className="mb-3 text-[11px] text-dpx-muted">
              Built, tested and measured. They publish nothing until their own numbers clear the bar. A
              losing strategy does not diversify a winning one.
            </p>
            <div className="space-y-1.5">
              {withheld.map((r) => (
                <div
                  key={`${r.strategyId}-${r.symbol}`}
                  className="rounded-lg border border-dpx-border bg-dpx-surface/40 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="font-medium text-dpx-text">{strategyLabel(r.strategyId)}</span>
                    <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-dpx-muted">
                      <span>
                        {r.symbol} · {r.timeframe}
                      </span>
                      <span className="font-mono">
                        {r.tradesToValidation > 0 ? `${100 - r.tradesToValidation}/100 trades` : "review due"}
                      </span>
                      <span
                        className={`font-mono ${r.assessment.expectancyR >= 0 ? "text-emerald-500" : "text-rose-500"}`}
                      >
                        {signed(r.assessment.expectancyR)}R
                      </span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {withheldAll.length > withheld.length && (
              <p className="mt-2 text-[11px] text-dpx-muted">
                Showing the {withheld.length} with the most forward trades;{" "}
                {withheldAll.length - withheld.length} more measured negative or flat.
              </p>
            )}
          </div>
        )
      )}

      {dueMilestones.length > 0 && (
        <div className="rounded-xl border border-dpx-gold/40 bg-dpx-gold/10 p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-dpx-gold">
            <ShieldAlert className="h-4 w-4" />
            Review due
          </h2>
          <ul className="space-y-1 text-xs text-dpx-text">
            {dueMilestones.map((m) => (
              <li key={`${m.strategyId}-${m.symbol}`}>
                {m.reviewDue ? <TrendingUp className="mr-1 inline h-3 w-3" /> : <TrendingDown className="mr-1 inline h-3 w-3" />}
                {m.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
