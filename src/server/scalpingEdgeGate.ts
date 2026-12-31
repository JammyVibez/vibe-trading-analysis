import type { OHLCVBar, NormalizedInstrument } from "./marketData.js";
import { runEngineBacktest } from "./scalpingEngineBacktest.js";

export interface EdgeAssessment {
  /** True only when the engine has enough trades on this instrument and made money on them. */
  validated: boolean;
  trades: number;
  expectancyR: number;
  winRatePct: number | null;
  reason: string;
  evaluatedAt: string;
}

export const DEFAULT_EDGE_GATE = {
  minTrades: 8,
  minExpectancyR: 0,
  cacheMinutes: 45,
};

export function decideEdgeGate(
  stats: { trades: number; expectancyR: number; winRatePct: number | null },
  config: { minTrades: number; minExpectancyR: number } = DEFAULT_EDGE_GATE
): EdgeAssessment {
  const base = {
    trades: stats.trades,
    expectancyR: Number(stats.expectancyR.toFixed(2)),
    winRatePct: stats.winRatePct,
    evaluatedAt: new Date().toISOString(),
  };
  if (stats.trades < config.minTrades) {
    return {
      ...base,
      validated: false,
      reason: `Only ${stats.trades} closed trades on this instrument — not enough evidence to publish signals.`,
    };
  }
  if (stats.expectancyR <= config.minExpectancyR) {
    return {
      ...base,
      validated: false,
      reason: `Engine expectancy is ${stats.expectancyR.toFixed(2)}R over ${stats.trades} trades — signals are withheld until it turns positive.`,
    };
  }
  return {
    ...base,
    validated: true,
    reason: `Engine expectancy ${stats.expectancyR.toFixed(2)}R over ${stats.trades} trades.`,
  };
}

const cache = new Map<string, { at: number; value: EdgeAssessment }>();
const inFlight = new Map<string, Promise<EdgeAssessment>>();

export function clearEdgeCache(): void {
  cache.clear();
  inFlight.clear();
}

export async function assessScalpEdge(params: {
  symbol: string;
  timeframe: string;
  instrument: NormalizedInstrument;
  source: string;
  bars: OHLCVBar[];
  minBars?: number;
  fetchMore?: () => Promise<OHLCVBar[]>;
  config?: { minTrades: number; minExpectancyR: number; cacheMinutes: number };
  now?: number;
}): Promise<EdgeAssessment> {
  const config = params.config ?? DEFAULT_EDGE_GATE;
  const key = `${params.symbol}|${params.timeframe}`;
  const now = params.now ?? Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < config.cacheMinutes * 60_000) return hit.value;
  const pending = inFlight.get(key);
  if (pending) return pending;

  const run = async (): Promise<EdgeAssessment> => {
    let bars = params.bars;
    if (bars.length < (params.minBars ?? 300) && params.fetchMore) {
      try {
        bars = await params.fetchMore();
      } catch {
        // Fall back to what the analysis already fetched.
      }
    }
    if (bars.length < 120) {
      return {
        validated: false,
        trades: 0,
        expectancyR: 0,
        winRatePct: null,
        reason: `Not enough history (${bars.length} bars) to measure this instrument.`,
        evaluatedAt: new Date(now).toISOString(),
      };
    }
    const result = runEngineBacktest({
      symbol: params.symbol,
      instrument: params.instrument,
      source: params.source,
      timeframe: params.timeframe,
      bars,
      warmupBars: 60,
    });
    const assessment = decideEdgeGate(
      {
        trades: result.overall.trades,
        expectancyR: result.overall.expectancyR,
        winRatePct: result.overall.winRatePct,
      },
      config
    );
    cache.set(key, { at: now, value: assessment });
    return assessment;
  };

  const promise = run().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}
