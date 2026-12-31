import { fetchMarketOHLCV, normalizeSymbol } from "../marketData.js";
import type { ScalpingBacktestResult } from "../scalpingBacktest.js";
import { runPairsBacktest, runStrategyBacktest } from "./strategyBacktest.js";
import { strategyCatalogue, type StrategyCatalogueEntry } from "./registry.js";
import { FOREX_MAJORS, type StrategyId } from "./types.js";

/** Default pair for relative value: the two metals, then the two large caps. */
export const DEFAULT_PAIRS: Array<{ a: string; b: string }> = [
  { a: "XAU-USD", b: "XAG-USD" },
  { a: "BTC-USDT", b: "ETH-USDT" },
  { a: "EUR-USD", b: "GBP-USD" },
];

export function listTradingStrategies(): StrategyCatalogueEntry[] {
  return strategyCatalogue();
}

export function forexMajorCoverage(): string[] {
  return [...FOREX_MAJORS];
}

export interface StrategyBacktestRequest {
  strategyId: StrategyId;
  symbol: string;
  pairSymbol?: string;
  timeframe?: string;
  barsCount?: number;
  spreadBps?: number;
  commissionBps?: number;
  slippageBps?: number;
}

export async function runStrategyBacktestForUser(
  params: StrategyBacktestRequest
): Promise<ScalpingBacktestResult> {
  const inst = normalizeSymbol(params.symbol);
  const tf = (params.timeframe ?? "15m").toLowerCase();
  const limit = Math.max(200, Math.min(1500, Math.round(params.barsCount ?? 800)));
  const mkt = await fetchMarketOHLCV(inst.display, tf as never, limit, "auto", false);
  if (!mkt.bars || mkt.bars.length < 120) {
    throw new Error(`DATA UNAVAILABLE — ${mkt.bars?.length ?? 0} bars for ${inst.display} (${tf}).`);
  }

  if (params.strategyId === "pairs_relative_value") {
    const pairSymbol = params.pairSymbol ?? DEFAULT_PAIRS.find((p) => p.a === inst.display || p.b === inst.display)?.b;
    if (!pairSymbol) throw new Error("PAIR REQUIRED — provide pairSymbol for the pairs strategy.");
    const pairInst = normalizeSymbol(pairSymbol);
    const pairMkt = await fetchMarketOHLCV(pairInst.display, tf as never, limit, "auto", false);
    const byTime = new Map(pairMkt.bars.map((b) => [b.time, b]));
    const aligned = mkt.bars.filter((b) => byTime.has(b.time));
    const alignedPair = aligned.map((b) => byTime.get(b.time)!);
    if (aligned.length < 120) throw new Error(`PAIR MISALIGNED — only ${aligned.length} shared bars.`);
    return runPairsBacktest({
      strategyId: params.strategyId,
      symbol: inst.display,
      instrument: inst,
      source: mkt.source,
      timeframe: tf,
      bars: aligned,
      pairbars: { symbol: pairInst.display, bars: alignedPair },
      spreadBps: params.spreadBps,
      commissionBps: params.commissionBps,
      slippageBps: params.slippageBps,
    });
  }

  return runStrategyBacktest({
    strategyId: params.strategyId,
    symbol: inst.display,
    instrument: inst,
    source: mkt.source,
    timeframe: tf,
    bars: mkt.bars,
    spreadBps: params.spreadBps,
    commissionBps: params.commissionBps,
    slippageBps: params.slippageBps,
  });
}
