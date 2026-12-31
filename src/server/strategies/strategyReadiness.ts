import { fetchMarketOHLCV, normalizeSymbol } from "../marketData.js";
import { decideEdgeGate, type EdgeAssessment } from "../scalpingEdgeGate.js";
import { runPairsBacktest, runStrategyBacktest } from "./strategyBacktest.js";
import { getStrategy } from "./registry.js";
import type { StrategyId } from "./types.js";

export interface StrategyReadiness {
  strategyId: StrategyId;
  symbol: string;
  timeframe: string;
  assessment: EdgeAssessment;
  /** Trades still needed before the result is a track record rather than an indication. */
  tradesToValidation: number;
}

const VALIDATION_TRADES = 100;

function withProgress(
  base: Omit<StrategyReadiness, "tradesToValidation">
): StrategyReadiness {
  return {
    ...base,
    tradesToValidation: Math.max(0, VALIDATION_TRADES - base.assessment.trades),
  };
}

/** Instruments each strategy is measured on before it is allowed to publish anything. */
export const READINESS_UNIVERSE: Array<{ symbol: string; pair?: string }> = [
  { symbol: "XAU-USD", pair: "XAG-USD" },
  { symbol: "BTC-USDT", pair: "ETH-USDT" },
  { symbol: "EUR-USD", pair: "GBP-USD" },
  { symbol: "GBP-USD" },
  { symbol: "USD-JPY" },
  { symbol: "NAS100" },
];

const READINESS_STRATEGIES: StrategyId[] = [
  "opening_range_breakout",
  "session_breakout",
  "trend_pullback",
  "pairs_relative_value",
];

const CACHE_MS = 6 * 60 * 60 * 1000;
let cache: { at: number; value: StrategyReadiness[] } | null = null;
const inFlight = new Map<string, Promise<StrategyReadiness[]>>();

export function clearReadinessCache(): void {
  cache = null;
  inFlight.clear();
}

async function align(a: string, b: string, timeframe: string, bars: number) {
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

/**
 * Measure every strategy on the standard universe and decide, per instrument, whether it has
 * earned the right to publish. Unmeasured is not the same as validated: a strategy with too few
 * trades is reported as unproven, never as passing.
 */
export async function measureStrategyReadiness(params?: {
  timeframe?: string;
  bars?: number;
  now?: number;
  force?: boolean;
}): Promise<StrategyReadiness[]> {
  const timeframe = params?.timeframe ?? "1h";
  const bars = params?.bars ?? 1200;
  const now = params?.now ?? Date.now();
  if (!params?.force && cache && now - cache.at < CACHE_MS) return cache.value;
  const key = `${timeframe}|${bars}`;
  const pending = inFlight.get(key);
  if (pending) return pending;

  const run = async (): Promise<StrategyReadiness[]> => {
    const out: StrategyReadiness[] = [];
    for (const entry of READINESS_UNIVERSE) {
      for (const strategyId of READINESS_STRATEGIES) {
        try {
          if (strategyId === "pairs_relative_value") {
            if (!entry.pair) continue;
            const { A, B, ma, barsA, barsB } = await align(entry.symbol, entry.pair, timeframe, bars);
            if (barsA.length < 200) continue;
            const result = runPairsBacktest({
              strategyId,
              symbol: A.display,
              instrument: A,
              source: ma.source,
              timeframe,
              bars: barsA,
              pairbars: { symbol: B.display, bars: barsB },
            });
            out.push(
              withProgress({
                strategyId,
                symbol: `${A.display}/${B.display}`,
                timeframe,
                assessment: decideEdgeGate({
                  trades: result.overall.trades,
                  expectancyR: result.overall.expectancyR,
                  winRatePct: result.overall.winRatePct,
                }),
              })
            );
            continue;
          }

          // Each strategy is measured on the timeframe its rules were written for: a 30 minute
          // opening range cannot exist on hourly bars.
          const strategyTf = getStrategy(strategyId)?.timeframes[0] ?? timeframe;
          const inst = normalizeSymbol(entry.symbol);
          const mkt = await fetchMarketOHLCV(inst.display, strategyTf as never, bars, "auto", false);
          if (mkt.bars.length < 200) continue;
          const result = runStrategyBacktest({
            strategyId,
            symbol: inst.display,
            instrument: inst,
            source: mkt.source,
            timeframe: strategyTf,
            bars: mkt.bars,
          });
          out.push(
            withProgress({
              strategyId,
              symbol: inst.display,
              timeframe: strategyTf,
              assessment: decideEdgeGate({
                trades: result.overall.trades,
                expectancyR: result.overall.expectancyR,
                winRatePct: result.overall.winRatePct,
              }),
            })
          );
        } catch {
          // A feed that fails is an unmeasured strategy, not a passing one.
        }
      }
    }
    cache = { at: now, value: out };
    return out;
  };

  const promise = run().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}
