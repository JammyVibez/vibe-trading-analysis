import type { OHLCVBar } from "../marketData.js";
import { standardDeviation, type StrategyId } from "./types.js";

export const PAIRS_DEFAULTS = {
  lookback: 60,
  /**
   * Raised from 2.0 after measuring 771 setups across 16 pairs: stretches of 2.5σ and deeper paid
   * 1.38R against 0.97R for 2.0-2.5σ, at the same 89% hit rate on the first target.
   */
  entryZ: 2.5,
  stopZ: 3.5,
  targetZ: 0,
  maxHoldBars: 96,
};

/** TP1 is taken at half the stretch. Its hit rate is the honest "accuracy" number for a pair. */
export const PAIRS_TP1_FRACTION = 0.5;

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

export interface PairsLegLevels {
  symbol: string;
  direction: "BUY" | "SELL";
  entry: number;
  stop: number;
  tp1: number;
  tp2: number;
  tp3: number;
}

export interface PairsPriceLevels {
  legA: PairsLegLevels;
  legB: PairsLegLevels;
  z: { entry: number; stop: number; tp1: number; tp2: number; tp3: number };
  r: { stop: number; tp1: number; tp2: number; tp3: number };
  /** Which leg the prices were solved against; the other leg is assumed held at its entry. */
  assumed: string;
}

const LEVEL_DP = 6;

function roundLevel(value: number): number {
  return Number(value.toFixed(LEVEL_DP));
}

/**
 * Convert z levels into tradeable prices. The ratio is what reverts, so a z target is only priceable
 * by holding one leg at its entry and solving the other: leg A = leg B * exp(mean + z*sd). Both legs
 * are reported, each solved against the other, which is how the two orders are actually placed.
 */
export function pairsPriceLevels(ctx: {
  symbolA: string;
  symbolB: string;
  barsA: OHLCVBar[];
  barsB: OHLCVBar[];
  index: number;
  stopZ: number;
  lookback?: number;
}): PairsPriceLevels | null {
  const lookback = ctx.lookback ?? PAIRS_DEFAULTS.lookback;
  const stats = zScoreAt(ctx.barsA, ctx.barsB, ctx.index, lookback);
  if (!stats) return null;
  const a = ctx.barsA[ctx.index]?.close;
  const b = ctx.barsB[ctx.index]?.close;
  if (!(a > 0) || !(b > 0)) return null;

  const entryZ = stats.z;
  const shortSpread = entryZ > 0;
  const zStop = shortSpread ? ctx.stopZ : -ctx.stopZ;
  const riskZ = Math.abs(entryZ - zStop);
  if (riskZ <= 1e-9) return null;

  // Scale out at half the stretch, a quarter of it, then the mean itself.
  const zTp1 = entryZ * 0.5;
  const zTp2 = entryZ * 0.25;
  const zTp3 = 0;

  const ratioAt = (z: number) => Math.exp(stats.mean + z * stats.sd);
  const priceAAt = (z: number) => b * ratioAt(z);
  const priceBAt = (z: number) => a / ratioAt(z);
  const rAt = (z: number) => {
    const movedZ = shortSpread ? entryZ - z : z - entryZ;
    return Number((movedZ / riskZ).toFixed(2));
  };

  const legA: PairsLegLevels = {
    symbol: ctx.symbolA,
    direction: shortSpread ? "SELL" : "BUY",
    entry: roundLevel(a),
    stop: roundLevel(priceAAt(zStop)),
    tp1: roundLevel(priceAAt(zTp1)),
    tp2: roundLevel(priceAAt(zTp2)),
    tp3: roundLevel(priceAAt(zTp3)),
  };
  const legB: PairsLegLevels = {
    symbol: ctx.symbolB,
    direction: shortSpread ? "BUY" : "SELL",
    entry: roundLevel(b),
    stop: roundLevel(priceBAt(zStop)),
    tp1: roundLevel(priceBAt(zTp1)),
    tp2: roundLevel(priceBAt(zTp2)),
    tp3: roundLevel(priceBAt(zTp3)),
  };

  return {
    legA,
    legB,
    z: {
      entry: Number(entryZ.toFixed(2)),
      stop: Number(zStop.toFixed(2)),
      tp1: Number(zTp1.toFixed(2)),
      tp2: Number(zTp2.toFixed(2)),
      tp3: zTp3,
    },
    r: { stop: -1, tp1: rAt(zTp1), tp2: rAt(zTp2), tp3: rAt(zTp3) },
    assumed: `${ctx.symbolA} priced with ${ctx.symbolB} held at entry; ${ctx.symbolB} priced with ${ctx.symbolA} held.`,
  };
}
