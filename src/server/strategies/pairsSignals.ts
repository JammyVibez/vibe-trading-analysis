import { fetchMarketOHLCV, normalizeSymbol } from "../marketData.js";
import { decideEdgeGate, type EdgeAssessment } from "../scalpingEdgeGate.js";
import {
  evaluatePairs,
  pairsPriceLevels,
  zScoreAt,
  type PairSignal,
  type PairsPriceLevels,
} from "./pairsRelativeValue.js";
import { DEFAULT_PAIRS } from "./strategyService.js";
import { PAIRS_DEFAULTS } from "./pairsRelativeValue.js";
import { runPairsBacktest } from "./strategyBacktest.js";

const PAIRS_STOP_Z = PAIRS_DEFAULTS.stopZ;

/**
 * Live at a quarter of intended risk until the pair has 100 forward trades behind it. The measured
 * edge is positive across every parameter cell, but 11-24 trades per pair is not a track record;
 * quarter size keeps a bad month survivable while the forward sample builds.
 */
export const PAIRS_RISK_MULTIPLIER = 0.25;
/** Forward trades a pair needs before it is treated as proven rather than promising. */
export const PAIRS_VALIDATION_TRADES = 100;

export interface PairsTradePlan {
  signal: PairSignal;
  assessment: EdgeAssessment;
  /** Entry, stop and the TP ladder in real prices for both legs. */
  levels: PairsPriceLevels | null;
  riskMultiplier: number;
  publishable: boolean;
  reason: string;
}

/**
 * Decide what to do with a pair signal. A signal is shown whenever the stretch exists, but it is
 * only publishable when the pair's own backtest is positive on a sufficient sample.
 */
export function planPairsSignal(
  signal: PairSignal | null,
  assessment: EdgeAssessment,
  riskMultiplier = PAIRS_RISK_MULTIPLIER,
  levels: PairsPriceLevels | null = null
): PairsTradePlan | null {
  if (!signal) return null;
  if (!assessment.validated) {
    return {
      signal,
      assessment,
      levels,
      riskMultiplier: 0,
      publishable: false,
      reason: `Withheld — ${assessment.reason}`,
    };
  }
  return {
    signal,
    assessment,
    levels,
    riskMultiplier,
    publishable: true,
    reason: `${assessment.reason} Live at ${riskMultiplier}x size until ${PAIRS_VALIDATION_TRADES} forward trades are logged.`,
  };
}

const assessmentCache = new Map<string, { at: number; value: EdgeAssessment }>();
const ASSESSMENT_TTL_MS = 45 * 60 * 1000;
let planCache = new Map<string, number>();

export function clearPairsSignalCache(): void {
  assessmentCache.clear();
  planCache = new Map();
}

async function alignedPair(a: string, b: string, timeframe: string, bars: number) {
  const A = normalizeSymbol(a);
  const B = normalizeSymbol(b);
  const [ma, mb] = await Promise.all([
    fetchMarketOHLCV(A.display, timeframe as never, bars, "auto", false),
    fetchMarketOHLCV(B.display, timeframe as never, bars, "auto", false),
  ]);
  const byTime = new Map(mb.bars.map((x) => [x.time, x]));
  const barsA = ma.bars.filter((x) => byTime.has(x.time));
  return { A, B, ma, barsA, barsB: barsA.map((x) => byTime.get(x.time)!) };
}

export interface PairsSignalReport {
  symbol: string;
  pairSymbol: string;
  timeframe: string;
  zScore: number;
  plan: PairsTradePlan | null;
  assessment: EdgeAssessment;
  error: string | null;
}

/**
 * Current state of every traded pair: the live stretch (if any) plus the pair's measured edge.
 * A pair with no stretch still reports its assessment so the caller can show progress.
 */
export async function currentPairsSignals(params?: {
  timeframe?: string;
  bars?: number;
  now?: number;
}): Promise<PairsSignalReport[]> {
  const timeframe = params?.timeframe ?? "1h";
  const bars = params?.bars ?? 1200;
  const now = params?.now ?? Date.now();
  const out: PairsSignalReport[] = [];

  for (const { a, b } of DEFAULT_PAIRS) {
    try {
      const { A, B, ma, barsA, barsB } = await alignedPair(a, b, timeframe, bars);
      if (barsA.length < 200) {
        out.push({
          symbol: A.display,
          pairSymbol: B.display,
          timeframe,
          zScore: 0,
          plan: null,
          assessment: {
            validated: false,
            trades: 0,
            expectancyR: 0,
            winRatePct: null,
            reason: `Only ${barsA.length} aligned bars — not enough to measure or signal.`,
            evaluatedAt: new Date(now).toISOString(),
          },
          error: null,
        });
        continue;
      }

      const key = `${A.display}/${B.display}|${timeframe}`;
      const cached = assessmentCache.get(key);
      let assessment: EdgeAssessment;
      if (cached && now - cached.at < ASSESSMENT_TTL_MS) {
        assessment = cached.value;
      } else {
        const result = runPairsBacktest({
          strategyId: "pairs_relative_value",
          symbol: A.display,
          instrument: A,
          source: ma.source,
          timeframe,
          bars: barsA,
          pairbars: { symbol: B.display, bars: barsB },
        });
        assessment = decideEdgeGate({
          trades: result.overall.trades,
          expectancyR: result.overall.expectancyR,
          winRatePct: result.overall.winRatePct,
        });
        assessmentCache.set(key, { at: now, value: assessment });
      }

      const index = barsA.length - 1;
      const currentZ = zScoreAt(barsA, barsB, index)?.z ?? 0;
      const levels = pairsPriceLevels({
        symbolA: A.display,
        symbolB: B.display,
        barsA,
        barsB,
        index,
        stopZ: PAIRS_STOP_Z,
      });

      const signal = evaluatePairs({
        symbolA: A.display,
        symbolB: B.display,
        barsA,
        barsB,
        index,
      });

      out.push({
        symbol: A.display,
        pairSymbol: B.display,
        timeframe,
        zScore: Number(currentZ.toFixed(2)),
        plan: planPairsSignal(signal, assessment, PAIRS_RISK_MULTIPLIER, levels),
        assessment,
        error: null,
      });
    } catch (err) {
      out.push({
        symbol: a,
        pairSymbol: b,
        timeframe,
        zScore: 0,
        plan: null,
        assessment: {
          validated: false,
          trades: 0,
          expectancyR: 0,
          winRatePct: null,
          reason: "Pair could not be measured — feed unavailable.",
          evaluatedAt: new Date(now).toISOString(),
        },
        error: err instanceof Error ? err.message : "unknown error",
      });
    }
  }

  planCache.set("last", now);
  return out;
}

let zCache: { at: number; value: Record<string, number> } | null = null;
const Z_TTL_MS = 60 * 1000;

/**
 * Current z for every traded pair, without the backtest that `currentPairsSignals` runs. Used to
 * mark open demo positions, which happens on every page load and must stay cheap.
 */
export async function currentPairsZ(params?: { timeframe?: string; bars?: number }): Promise<Record<string, number>> {
  const timeframe = params?.timeframe ?? "1h";
  const bars = params?.bars ?? 1200;
  if (zCache && Date.now() - zCache.at < Z_TTL_MS) return zCache.value;
  const out: Record<string, number> = {};
  for (const { a, b } of DEFAULT_PAIRS) {
    try {
      const { A, B, barsA, barsB } = await alignedPair(a, b, timeframe, bars);
      if (barsA.length < 60) continue;
      const stats = zScoreAt(barsA, barsB, barsA.length - 1);
      if (stats) out[`${A.display}/${B.display}`] = Number(stats.z.toFixed(4));
    } catch {
      // an unmarkable pair is left unmarked rather than zeroed, which would fake a profit
    }
  }
  zCache = { at: Date.now(), value: out };
  return out;
}

export function lastPairsScanAt(): number | null {
  return planCache.get("last") ?? null;
}
