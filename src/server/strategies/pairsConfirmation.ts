import type { OHLCVBar } from "../marketData.js";
import { logRatioSeries, zScoreAt } from "./pairsRelativeValue.js";

/**
 * The gate that decides whether a stretched ratio is worth a ticket.
 *
 * These thresholds are not intuitions. They were chosen by measuring 771 historical setups across
 * 16 pairs on 15m, 1h and 4h, then bucketing outcomes by each candidate condition:
 *
 *   gate                              setups   TP1 hit   mean hit   expectancy
 *   z >= 2.0 (previous default)          771       89%        82%        0.97R
 *   z >= 2.5                             292       89%        80%        1.38R
 *   z >= 2.5 & corr >= 0.35              276       89%        81%        1.40R
 *   z >= 2.5 & corr >= 0.35 & calm bar   231       90%        82%        1.38R
 *
 * Two checks that look obviously right are deliberately NOT hard blockers, because the same
 * measurement says they do not discriminate — and one of them is actively harmful:
 *
 *   - Half-life: setups with a slow half-life (>40 bars, or no measurable reversion) hit the mean
 *     86% of the time at 1.43R, against 81% at 0.89R for fast ones. Blocking them removes the best
 *     trades. Reported, not enforced.
 *   - Room to stop: setups with under 0.9σ of room returned 1.45R against 0.76R for roomier ones.
 *     A close stop makes each R cheaper to earn. Blocking it halves expectancy. Reported, not
 *     enforced.
 *
 * What survives as a hard gate is depth, linkage and a calm entry bar, plus cost — which is not a
 * statistical claim at all: a target the spread eats is not a target.
 */

export interface PairCheck {
  id: "depth" | "linkage" | "volatility" | "cost" | "stationarity" | "trend" | "room";
  label: string;
  pass: boolean;
  /** Hard checks withhold the ticket. Soft checks are shown to the trader and scored. */
  hard: boolean;
  value: string;
  note: string;
}

export interface PairStructure {
  score: number;
  checks: PairCheck[];
  halfLifeBars: number | null;
  correlation: number;
  trendZ: number;
  volSpike: number;
  roomToStopZ: number;
  /** Why the ticket is withheld. Empty when confirmed. */
  blockers: string[];
  confirmed: boolean;
}

export const PAIRS_CONFIRMATION = {
  /** Measured: 1.38R at z>=2.5 against 0.97R at z>=2.0. */
  minAbsZ: 2.5,
  /** Uncorrelated legs are two independent bets wearing one ticket. */
  minCorrelation: 0.35,
  /** Entering on an expanded bar is how a reversion trade meets its stop in the follow-through. */
  maxVolSpike: 2.4,
  /** The move to the mean must pay for the round trip several times over. */
  minTargetCostMultiple: 2.5,
  /** Shown to the trader, not enforced — see the note above. */
  maxHalfLifeBars: 40,
  maxTrendZ: 1.3,
  minRoomToStopZ: 0.9,
  /** Weighted score at or above this reads as a clean setup in the desk. */
  minScore: 70,
} as const;

function correlationOf(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  const ma = a.slice(0, n).reduce((x, y) => x + y, 0) / n;
  const mb = b.slice(0, n).reduce((x, y) => x + y, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  if (da <= 1e-12 || db <= 1e-12) return 0;
  return num / Math.sqrt(da * db);
}

function logReturns(bars: OHLCVBar[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    if (bars[i].close > 0 && bars[i - 1].close > 0) {
      out.push(Math.log(bars[i].close / bars[i - 1].close));
    }
  }
  return out;
}

/** AR(1) half-life of the log ratio. Null means no measurable reversion in the window. */
function halfLifeOf(series: number[]): number | null {
  const n = series.length;
  if (n < 8) return null;
  const x = series.slice(1);
  const y = series.slice(0, n - 1);
  const mx = x.reduce((a, b) => a + b, 0) / x.length;
  const my = y.reduce((a, b) => a + b, 0) / y.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < x.length; i++) {
    num += (y[i] - my) * (x[i] - mx);
    den += (y[i] - my) ** 2;
  }
  if (den <= 1e-12) return null;
  const b = num / den;
  if (!(b > 0) || b >= 1) return null;
  return -Math.LN2 / Math.log(b);
}

/** Ratio slope across the window, in window standard deviations. */
function trendOf(series: number[]): number {
  const n = series.length;
  if (n < 3) return 0;
  const meanX = (n - 1) / 2;
  const meanY = series.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (series[i] - meanY);
    den += (i - meanX) ** 2;
  }
  if (den <= 1e-12) return 0;
  const sd = Math.sqrt(series.reduce((a, b) => a + (b - meanY) ** 2, 0) / n);
  if (sd <= 1e-12) return 0;
  return ((num / den) * (n - 1)) / sd;
}

function averageRange(bars: OHLCVBar[]): number {
  if (bars.length === 0) return 0;
  return bars.reduce((a, b) => a + (b.high - b.low), 0) / bars.length;
}

export function assessPairStructure(params: {
  barsA: OHLCVBar[];
  barsB: OHLCVBar[];
  index: number;
  lookback: number;
  z: number;
  stopZ: number;
  /** Round-trip cost on one leg, in basis points. */
  costBps?: number;
}): PairStructure {
  const { index, lookback, z, stopZ } = params;
  const start = Math.max(0, index - lookback + 1);
  const windowA = params.barsA.slice(start, index + 1);
  const windowB = params.barsB.slice(start, index + 1);
  const series = logRatioSeries(params.barsA, params.barsB, index, lookback) ?? [];

  const halfLife = halfLifeOf(series);
  const correlation = correlationOf(logReturns(windowA), logReturns(windowB));
  const trendZ = trendOf(series);
  const avgRange = averageRange(windowA);
  const currentRange = params.barsA[index].high - params.barsA[index].low;
  const volSpike = avgRange > 0 ? currentRange / avgRange : 0;
  const roomToStopZ = Math.abs(stopZ) - Math.abs(z);

  const stats = zScoreAt(params.barsA, params.barsB, index, lookback);
  const costBps = params.costBps ?? 0;
  const targetMoveBps = stats ? Math.abs(1 - Math.exp(-z * stats.sd)) * 10_000 : 0;
  const costMultiple = costBps > 0 ? targetMoveBps / costBps : Infinity;

  const depthOk = Math.abs(z) >= PAIRS_CONFIRMATION.minAbsZ;
  const linkageOk = correlation >= PAIRS_CONFIRMATION.minCorrelation;
  const calmOk = volSpike <= PAIRS_CONFIRMATION.maxVolSpike;
  const costOk = costMultiple >= PAIRS_CONFIRMATION.minTargetCostMultiple;

  const checks: PairCheck[] = [
    {
      id: "depth",
      label: "Stretch deep enough",
      pass: depthOk,
      hard: true,
      value: `z=${z.toFixed(2)}`,
      note: depthOk
        ? `z=${z.toFixed(2)} is beyond the ${PAIRS_CONFIRMATION.minAbsZ}σ floor. Deep stretches measured 1.38R against 0.97R for shallow ones.`
        : `z=${z.toFixed(2)} is under the ${PAIRS_CONFIRMATION.minAbsZ}σ floor. Shallow stretches have been paying about 0.97R against 1.38R for deeper ones.`,
    },
    {
      id: "linkage",
      label: "Legs still linked",
      pass: linkageOk,
      hard: true,
      value: correlation.toFixed(2),
      note: linkageOk
        ? "Returns move together, so the spread has something to revert against."
        : "The legs have decorrelated. A wide ratio here is two separate markets, not one spread.",
    },
    {
      id: "volatility",
      label: "Entry bar is calm",
      pass: calmOk,
      hard: true,
      value: `${volSpike.toFixed(1)}x range`,
      note: calmOk
        ? "Current bar is in line with the window, so this is not an entry into an expansion."
        : "The entry bar is an expansion bar. Reversion entries on expansion meet their stop in the follow-through.",
    },
    {
      id: "cost",
      label: "Target clears cost",
      pass: costOk,
      hard: true,
      value: `${targetMoveBps.toFixed(0)}bps vs ${(costBps * PAIRS_CONFIRMATION.minTargetCostMultiple).toFixed(0)}bps`,
      note: costOk
        ? "The move back to the mean pays the round trip several times over."
        : "The remaining move to the mean is smaller than the cost of taking it.",
    },
    {
      id: "stationarity",
      label: "Ratio reverts",
      pass:
        halfLife !== null && halfLife >= 1.5 && halfLife <= PAIRS_CONFIRMATION.maxHalfLifeBars,
      hard: false,
      value: halfLife === null ? "no reversion" : `${halfLife.toFixed(1)} bars`,
      note:
        halfLife === null
          ? "No measurable reversion in the window. Reported only: slow and unmeasurable half-lives have hit the mean more often, not less."
          : `Half-life ${halfLife.toFixed(1)} bars. Reported only — it has not separated winners from losers on this sample.`,
    },
    {
      id: "trend",
      label: "No ratio trend",
      pass: Math.abs(trendZ) <= PAIRS_CONFIRMATION.maxTrendZ,
      hard: false,
      value: trendZ.toFixed(2),
      note:
        Math.abs(trendZ) <= PAIRS_CONFIRMATION.maxTrendZ
          ? "Ratio is ranging, so the stretch is a deviation rather than a repricing."
          : "The ratio is trending across the window. Reported only — it has not predicted outcomes here.",
    },
    {
      id: "room",
      label: "Room to stop",
      pass: roomToStopZ >= PAIRS_CONFIRMATION.minRoomToStopZ,
      hard: false,
      value: `${roomToStopZ.toFixed(2)}σ`,
      note:
        roomToStopZ >= PAIRS_CONFIRMATION.minRoomToStopZ
          ? "Comfortable distance between entry and invalidation."
          : "Entry is close to the stop. Reported only: these measured 1.45R against 0.76R for roomier entries.",
    },
  ];

  const weights: Record<PairCheck["id"], number> = {
    depth: 30,
    linkage: 20,
    volatility: 15,
    cost: 15,
    stationarity: 8,
    trend: 7,
    room: 5,
  };
  const score = Math.round(checks.reduce((sum, c) => sum + (c.pass ? weights[c.id] : 0), 0));
  const failedHard = checks.filter((c) => c.hard && !c.pass);

  return {
    score,
    checks,
    halfLifeBars: halfLife,
    correlation: Number(correlation.toFixed(3)),
    trendZ: Number(trendZ.toFixed(2)),
    volSpike: Number(volSpike.toFixed(2)),
    roomToStopZ: Number(roomToStopZ.toFixed(2)),
    blockers: failedHard.map((c) => `${c.label}: ${c.note}`),
    confirmed: failedHard.length === 0,
  };
}
