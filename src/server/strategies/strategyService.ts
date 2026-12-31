import { fetchMarketOHLCV, normalizeSymbol } from "../marketData.js";
import type { ScalpingBacktestResult } from "../scalpingBacktest.js";
import { runPairsBacktest, runStrategyBacktest } from "./strategyBacktest.js";
import { strategyCatalogue, type StrategyCatalogueEntry } from "./registry.js";
import { FOREX_MAJORS, type StrategyId } from "./types.js";

export interface TradedPair {
  a: string;
  b: string;
  label: string;
  assetClass: "metals" | "crypto" | "forex" | "index" | "energy" | "equity";
  /** Why these two belong on one ticket. A pair without a real economic link is two bets. */
  why: string;
}

/**
 * Every pair here is a link a trader can explain in one sentence, and every symbol was confirmed to
 * return bars from the live feed before being added — a pair that cannot be priced is a dead row in
 * the desk. Redundant pairs are deliberately excluded: GBP/EUR is EUR/GBP inverted, so listing both
 * would double the same position.
 */
export const DEFAULT_PAIRS: TradedPair[] = [
  { a: "XAU-USD", b: "XAG-USD", label: "Gold / Silver", assetClass: "metals", why: "Both are monetary metals driven by real yields and the dollar; the ratio is a classic risk-appetite gauge." },
  { a: "XAU-USD", b: "XPT-USD", label: "Gold / Platinum", assetClass: "metals", why: "Platinum is the industrial sibling of gold; substitution in autocatalysts ties them together." },
  { a: "XAG-USD", b: "XPT-USD", label: "Silver / Platinum", assetClass: "metals", why: "Both industrial precious metals; the spread tracks the industrial versus monetary demand mix." },
  { a: "BTC-USDT", b: "ETH-USDT", label: "BTC / ETH", assetClass: "crypto", why: "The two deepest crypto assets; capital rotates between them far more than it leaves the asset class." },
  { a: "ETH-USDT", b: "SOL-USDT", label: "ETH / SOL", assetClass: "crypto", why: "Competing smart-contract platforms; flows rotate along the same narrative cycle." },
  { a: "BTC-USDT", b: "BNB-USDT", label: "BTC / BNB", assetClass: "crypto", why: "BNB tracks the exchange-venue cycle, which is levered to BTC volume and volatility." },
  { a: "EUR-USD", b: "GBP-USD", label: "EUR / GBP", assetClass: "forex", why: "Two European currencies quoted against the same dollar leg; the ratio is EUR/GBP itself." },
  { a: "AUD-USD", b: "NZD-USD", label: "AUD / NZD", assetClass: "forex", why: "Antipodean commodity exporters with near-identical rate and China-demand sensitivity." },
  { a: "USD-CAD", b: "USD-CHF", label: "CAD / CHF", assetClass: "forex", why: "Both are dollar-quoted commodity and safe-haven legs; the ratio isolates oil versus haven demand." },
  { a: "USD-JPY", b: "USD-CHF", label: "JPY / CHF", assetClass: "forex", why: "The two funding currencies of the carry trade; they move together in risk-off." },
  { a: "US500", b: "US30", label: "S&P 500 / Dow 30", assetClass: "index", why: "Same equity market, different weighting; the ratio is a breadth signal." },
  { a: "US500", b: "USTEC", label: "S&P 500 / Nasdaq 100", assetClass: "index", why: "Tech leadership versus the broad market; the spread is the growth-versus-value trade." },
  { a: "USOIL", b: "UKOIL", label: "WTI / Brent", assetClass: "energy", why: "Same barrel, different delivery point; the spread is freight and regional supply." },
  { a: "AAPL", b: "MSFT", label: "Apple / Microsoft", assetClass: "equity", why: "The two largest mega-cap technology names, driven by the same rate and index flows." },
  { a: "KO", b: "PEP", label: "Coca-Cola / Pepsi", assetClass: "equity", why: "Consumer staples duopoly; the ratio tracks relative pricing power and defensive rotation." },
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
      pairsParams: { confirm: true },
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
