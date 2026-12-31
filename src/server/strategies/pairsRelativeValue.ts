import type { OHLCVBar } from "../marketData.js";
import { standardDeviation, type StrategyId } from "./types.js";

export const PAIRS_DEFAULTS = {
  lookback: 60,
  entryZ: 2,
  stopZ: 3.5,
  targetZ: 0,
  maxHoldBars: 96,
};

export interface PairSignal {
  strategyId: StrategyId;
  symbolA: string;
  symbolB: string;
  /** "short_spread" sells A and buys B; "long_spread" buys A and sells B. */
  spreadSide: "long_spread" | "short_spread";
  directionA: "BUY" | "SELL";
  directionB: "BUY" | "SELL";
  zScore: number;
  stopZ: number;
  targetZ: number;
  covariance: number;
  dedupeKey: string;
  reason: string;
  riskRewardRatio: number;
}

export interface PairContext {
  symbolA: string;
  symbolB: string;
  barsA: OHLCVBar[];
  barsB: OHLCVBar[];
  index: number;
  lookback?: number;
  entryZ?: number;
  stopZ?: number;
  targetZ?: number;
}

export function logRatioSeries(
  barsA: OHLCVBar[],
  barsB: OHLCVBar[],
  index: number,
  lookback: number
): number[] | null {
  if (index - lookback + 1 < 0) return null;
  const out: number[] = [];
  for (let i = index - lookback + 1; i <= index; i++) {
    if (barsA[i].close <= 0 || barsB[i].close <= 0) return null;
    out.push(Math.log(barsA[i].close / barsB[i].close));
  }
  return out;
}

export function zScoreAt(
  barsA: OHLCVBar[],
  barsB: OHLCVBar[],
  index: number,
  lookback = PAIRS_DEFAULTS.lookback
): { z: number; mean: number; sd: number } | null {
  const series = logRatioSeries(barsA, barsB, index, lookback);
  if (!series || series.length < lookback) return null;
  const mean = series.reduce((a, b) => a + b, 0) / series.length;
  const sd = standardDeviation(series);
  if (sd <= 1e-9) return null;
  return { z: (series[series.length - 1] - mean) / sd, mean, sd };
}

/**
 * Pairs / relative value: two economically linked instruments (gold vs silver, BTC vs ETH) share a
 * slow-moving ratio. When the log ratio is stretched against its own recent distribution the
 * expensive leg is sold and the cheap leg bought, betting on reversion rather than direction.
 */
export function evaluatePairs(ctx: PairContext): PairSignal | null {
  const lookback = ctx.lookback ?? PAIRS_DEFAULTS.lookback;
  const entryZ = ctx.entryZ ?? PAIRS_DEFAULTS.entryZ;
  const stopZ = ctx.stopZ ?? PAIRS_DEFAULTS.stopZ;
  const targetZ = ctx.targetZ ?? PAIRS_DEFAULTS.targetZ;
  if (ctx.barsA.length !== ctx.barsB.length) return null;

  const stats = zScoreAt(ctx.barsA, ctx.barsB, ctx.index, lookback);
  if (!stats) return null;
  if (Math.abs(stats.z) < entryZ) return null;

  // A ratio that is exploding is a broken relationship, not a stretched one.
  if (Math.abs(stats.z) >= stopZ) return null;

  const shortSpread = stats.z > 0;
  const risk = Math.abs(stopZ - entryZ);
  if (risk <= 0) return null;

  return {
    strategyId: "pairs_relative_value",
    symbolA: ctx.symbolA,
    symbolB: ctx.symbolB,
    spreadSide: shortSpread ? "short_spread" : "long_spread",
    directionA: shortSpread ? "SELL" : "BUY",
    directionB: shortSpread ? "BUY" : "SELL",
    zScore: Number(stats.z.toFixed(2)),
    stopZ,
    targetZ,
    covariance: Number(stats.sd.toFixed(6)),
    dedupeKey: `pairs|${ctx.symbolA}|${ctx.symbolB}|${new Date(ctx.barsA[ctx.index].time).toISOString().slice(0, 13)}`,
    reason: `Log ratio ${ctx.symbolA}/${ctx.symbolB} at z=${stats.z.toFixed(2)} (σ=${stats.sd.toFixed(4)}) — ${shortSpread ? "sell" : "buy"} the rich leg, ${shortSpread ? "buy" : "sell"} the cheap leg, exit at z=${targetZ}, invalidate at z=${stopZ}.`,
    riskRewardRatio: Number((Math.abs(entryZ - targetZ) / risk).toFixed(2)),
  };
}
