import type { OHLCVBar, NormalizedInstrument } from "../marketData.js";
import {
  summarizeTrades,
  type BacktestSessionFilter,
  type BacktestTradeRecord,
  type ScalpingBacktestResult,
} from "../scalpingBacktest.js";
import { getStrategy } from "./registry.js";
import { PAIRS_DEFAULTS, PAIRS_TP1_FRACTION, evaluatePairs, zScoreAt } from "./pairsRelativeValue.js";
import { assessPairStructure } from "./pairsConfirmation.js";
import { utcDateKey } from "./types.js";
import type { StrategyId } from "./types.js";

const DEFAULT_MAX_HOLD = 48;

function sessionOf(ms: number): "asian" | "london" | "new_york" {
  const hr = new Date(ms).getUTCHours();
  if (hr >= 12 && hr < 21) return "new_york";
  if (hr >= 7 && hr < 12) return "london";
  return "asian";
}

function sessionAllowed(ms: number, filter: BacktestSessionFilter): boolean {
  if (filter === "all") return true;
  if (filter === "kill_zones") {
    const hr = new Date(ms).getUTCHours();
    return (hr >= 7 && hr < 10) || (hr >= 12 && hr < 16);
  }
  return sessionOf(ms) === filter;
}

function round(price: number) {
  return Number(price.toFixed(price >= 100 ? 2 : 5));
}

export interface StrategyBacktestParams {
  strategyId: StrategyId;
  symbol: string;
  instrument: NormalizedInstrument;
  source: string;
  timeframe: string;
  bars: OHLCVBar[];
  spreadBps?: number;
  commissionBps?: number;
  slippageBps?: number;
  sessionFilter?: BacktestSessionFilter;
  maxHoldBars?: number;
  warmupBars?: number;
  /** Pairs only. */
  pairbars?: { symbol: string; bars: OHLCVBar[] };
  /** Pairs only: overrides used to test how sensitive the edge is to its parameters. */
  pairsParams?: { lookback?: number; entryZ?: number; stopZ?: number; confirm?: boolean };
}

export function runStrategyBacktest(params: StrategyBacktestParams): ScalpingBacktestResult {
  const strategy = getStrategy(params.strategyId);
  if (!strategy) throw new Error(`UNKNOWN STRATEGY: ${params.strategyId}`);
  const bars = params.bars;
  const spreadBps = Math.max(0, params.spreadBps ?? 2);
  const commissionBps = Math.max(0, params.commissionBps ?? 4);
  const slippageBps = Math.max(0, params.slippageBps ?? 1);
  const costPct = (spreadBps + commissionBps + slippageBps) / 10_000;
  const sessionFilter = params.sessionFilter ?? "all";
  const maxHoldBars = Math.max(5, params.maxHoldBars ?? DEFAULT_MAX_HOLD);
  const warmup = Math.max(30, params.warmupBars ?? 40);
  const splitIdx = Math.floor(bars.length * 0.7);
  const trades: BacktestTradeRecord[] = [];
  const seen = new Set<string>();
  let signals = 0;
  let filled = 0;

  for (let i = warmup; i < bars.length - 2; i++) {
    if (!sessionAllowed(bars[i].time, sessionFilter)) continue;
    const signal = strategy.evaluate({ instrument: params.instrument, bars, index: i, timeframe: params.timeframe, costBps: spreadBps + commissionBps + slippageBps });
    if (!signal) continue;
    if (seen.has(signal.dedupeKey)) continue;
    signals += 1;

    const isBuy = signal.direction === "BUY";
    let fillIdx = -1;
    let entryPrice = 0;

    if (signal.entryType === "market") {
      fillIdx = i + 1;
      entryPrice = bars[fillIdx].open;
    } else {
      for (let k = i + 1; k < Math.min(bars.length, i + 1 + signal.validForBars); k++) {
        const b = bars[k];
        if (isBuy ? b.high >= signal.entry : b.low <= signal.entry) {
          fillIdx = k;
          entryPrice = isBuy ? Math.max(signal.entry, b.open) : Math.min(signal.entry, b.open);
          break;
        }
      }
    }
    if (fillIdx < 0) continue;
    seen.add(signal.dedupeKey);
    filled += 1;

    const risk = Math.abs(entryPrice - signal.stopLoss);
    if (risk <= 0) continue;
    const costR = (entryPrice * costPct) / risk;

    let exitIdx = Math.min(bars.length - 1, fillIdx + maxHoldBars);
    let outcome: BacktestTradeRecord["outcome"] = "TIMEOUT";
    let exitPrice = bars[exitIdx].close;
    let rawR = isBuy ? (exitPrice - entryPrice) / risk : (entryPrice - exitPrice) / risk;

    for (let k = fillIdx; k <= exitIdx; k++) {
      const b = bars[k];
      if (isBuy ? b.low <= signal.stopLoss : b.high >= signal.stopLoss) {
        exitIdx = k;
        outcome = "LOSS";
        exitPrice = signal.stopLoss;
        rawR = -1;
        break;
      }
      if (isBuy ? b.high >= signal.takeProfit : b.low <= signal.takeProfit) {
        exitIdx = k;
        outcome = "WIN";
        exitPrice = signal.takeProfit;
        rawR = Math.abs(signal.takeProfit - entryPrice) / risk;
        break;
      }
    }

    trades.push({
      entryIdx: fillIdx,
      exitIdx,
      entryTime: bars[fillIdx].date,
      exitTime: bars[exitIdx].date,
      direction: signal.direction,
      setupModel: signal.strategyId,
      session: sessionOf(bars[fillIdx].time),
      entryPrice: round(entryPrice),
      stopLoss: round(signal.stopLoss),
      takeProfit: round(signal.takeProfit),
      exitPrice: round(exitPrice),
      outcome,
      rawR: Number(rawR.toFixed(2)),
      netR: Number((rawR - costR).toFixed(3)),
      holdBars: Math.max(1, exitIdx - fillIdx + 1),
      inSample: i < splitIdx,
    });
  }

  return buildResult(params, trades, {
    signals,
    filled,
    costNote: `${spreadBps} bps spread + ${commissionBps} bps commission + ${slippageBps} bps slippage per side`,
  });
}

/**
 * Pairs backtest. P&L is measured in z-units: the distance from the entry z to the exit z divided by
 * the risk in z. That is the honest unit because neither leg's price alone describes the trade.
 */
export function runPairsBacktest(params: StrategyBacktestParams): ScalpingBacktestResult {
  if (!params.pairbars) throw new Error("PAIR REQUIRED: pairs strategy needs a second instrument");
  const barsA = params.bars;
  const barsB = params.pairbars.bars;
  if (barsA.length !== barsB.length) throw new Error("PAIR MISALIGNED: both series must cover the same bars");

  const spreadBps = Math.max(0, params.spreadBps ?? 2);
  const commissionBps = Math.max(0, params.commissionBps ?? 4);
  const lookback = params.pairsParams?.lookback ?? PAIRS_DEFAULTS.lookback;
  const entryZ = params.pairsParams?.entryZ ?? PAIRS_DEFAULTS.entryZ;
  const stopZ = params.pairsParams?.stopZ ?? PAIRS_DEFAULTS.stopZ;
  const targetZ = PAIRS_DEFAULTS.targetZ;
  const riskZ = Math.abs(stopZ - entryZ);
  const splitIdx = Math.floor(barsA.length * 0.7);
  const trades: BacktestTradeRecord[] = [];
  const seen = new Set<string>();
  let signals = 0;
  let filled = 0;
  let tp1Hits = 0;
  let i = Math.max(lookback + 2, 40);

  while (i < barsA.length - 2) {
    const signal = evaluatePairs({
      symbolA: params.symbol,
      symbolB: params.pairbars.symbol,
      barsA,
      barsB,
      index: i,
      lookback,
      entryZ,
      stopZ,
      targetZ,
    });
    if (!signal || seen.has(signal.dedupeKey)) {
      i += 1;
      continue;
    }
    if (params.pairsParams?.confirm) {
      const structure = assessPairStructure({
        barsA,
        barsB,
        index: i,
        lookback,
        z: signal.zScore,
        stopZ,
        costBps: spreadBps + commissionBps,
      });
      if (!structure.confirmed) {
        i += 1;
        continue;
      }
    }
    seen.add(signal.dedupeKey);
    signals += 1;

    const entryIdx = i + 1;
    const entry = zScoreAt(barsA, barsB, entryIdx, lookback);
    if (!entry) {
      i += 1;
      continue;
    }
    filled += 1;

    const shortSpread = signal.spreadSide === "short_spread";
    // The fill rarely lands on the trigger z, so the risk is what the fill left, not the nominal 1.5 sigma.
    const fillRiskZ = Math.abs(stopZ - entry.z);
    if (fillRiskZ < riskZ * 0.25) {
      // Already at the stop on the next bar: no trade, not a free loss.
      i += 1;
      filled -= 1;
      continue;
    }
    // Two legs, each paying half the round-trip cost, expressed in z units.
    const costZ = (2 * ((spreadBps + commissionBps) / 10_000)) / entry.sd;
    const costR = costZ / fillRiskZ;

    let exitIdx = Math.min(barsA.length - 1, entryIdx + PAIRS_DEFAULTS.maxHoldBars);
    let outcome: BacktestTradeRecord["outcome"] = "TIMEOUT";
    let exitZ = zScoreAt(barsA, barsB, exitIdx, lookback)?.z ?? entry.z;
    // TP1 is half the stretch. Tracking it separately from the full reversion is what lets the desk
    // report an honest hit rate for the first target instead of the whole-trade win rate.
    const tp1Z = entry.z * PAIRS_TP1_FRACTION;
    let tp1Hit = false;

    for (let k = entryIdx; k <= exitIdx; k++) {
      const step = zScoreAt(barsA, barsB, k, lookback);
      if (!step) continue;
      const hitStop = shortSpread ? step.z >= stopZ : step.z <= -stopZ;
      const hitTarget = shortSpread ? step.z <= targetZ : step.z >= -targetZ;
      if (!hitStop && (shortSpread ? step.z <= tp1Z : step.z >= tp1Z)) tp1Hit = true;
      if (hitStop) {
        exitIdx = k;
        exitZ = shortSpread ? stopZ : -stopZ;
        outcome = "LOSS";
        break;
      }
      if (hitTarget) {
        exitIdx = k;
        exitZ = targetZ;
        outcome = "WIN";
        break;
      }
    }

    const moved = shortSpread ? entry.z - exitZ : exitZ - entry.z;
    const rawR = outcome === "LOSS" ? -1 : moved / fillRiskZ;
    if (tp1Hit) tp1Hits += 1;

    trades.push({
      entryIdx,
      exitIdx,
      entryTime: barsA[entryIdx].date,
      exitTime: barsA[exitIdx].date,
      direction: shortSpread ? "SELL" : "BUY",
      setupModel: "pairs_relative_value",
      session: sessionOf(barsA[entryIdx].time),
      entryPrice: Number(entry.z.toFixed(2)),
      stopLoss: shortSpread ? stopZ : -stopZ,
      takeProfit: targetZ,
      exitPrice: Number(exitZ.toFixed(2)),
      outcome,
      rawR: Number(rawR.toFixed(2)),
      netR: Number((rawR - costR).toFixed(3)),
      holdBars: Math.max(1, exitIdx - entryIdx + 1),
      inSample: i < splitIdx,
    });

    i = exitIdx + 1;
  }

  const result = buildResult(params, trades, {
    signals,
    filled,
    costNote: `${spreadBps} bps spread + ${commissionBps} bps commission on each leg, converted to z units`,
  });
  result.tp1 = {
    hits: tp1Hits,
    trades: trades.length,
    hitRatePct: trades.length > 0 ? Number(((tp1Hits / trades.length) * 100).toFixed(1)) : null,
    fractionOfStretch: PAIRS_TP1_FRACTION,
  };
  return result;
}

function buildResult(
  params: StrategyBacktestParams,
  trades: BacktestTradeRecord[],
  extra: { signals: number; filled: number; costNote: string }
): ScalpingBacktestResult {
  const overall = summarizeTrades(trades);
  const inSample = summarizeTrades(trades.filter((t) => t.inSample));
  const outOfSample = summarizeTrades(trades.filter((t) => !t.inSample));

  const warnings: string[] = [];
  if (trades.length < 30) {
    warnings.push(`Only ${trades.length} closed trades — below the 30 needed before any metric is more than exploratory.`);
  }
  if (inSample.trades >= 8 && outOfSample.trades >= 8 && inSample.expectancyR > 0 && outOfSample.expectancyR <= 0) {
    warnings.push(`Out-of-sample expectancy (${outOfSample.expectancyR}R) is not positive while in-sample is (${inSample.expectancyR}R) — treat the edge as unproven.`);
  }
  if (overall.trades > 0 && overall.expectancyR <= 0) {
    warnings.push(`Expectancy is ${overall.expectancyR}R over ${overall.trades} trades — this configuration loses money and must not be published.`);
  }
  if (extra.signals > 0 && extra.filled / extra.signals < 0.6) {
    warnings.push(`${extra.signals - extra.filled} of ${extra.signals} signals never filled.`);
  }

  const bySession = (["asian", "london", "new_york"] as const).map((s) => ({
    key: s,
    ...summarizeTrades(trades.filter((t) => t.session === s)),
  }));

  return {
    engine: "live",
    strategy: params.strategyId,
    symbol:
      params.strategyId === "pairs_relative_value" && params.pairbars
        ? `${params.symbol}/${params.pairbars.symbol}`
        : params.symbol,
    timeframe: params.timeframe,
    provider: params.source,
    barsTested: params.bars.length,
    dataStart: params.bars[0]?.date ?? null,
    dataEnd: params.bars[params.bars.length - 1]?.date ?? null,
    assumptions: {
      slAtrBuffer: 0,
      targetRR: 2,
      spreadBps: params.spreadBps ?? 2,
      commissionBps: params.commissionBps ?? 4,
      slippageBps: params.slippageBps ?? 1,
      sessionFilter: params.sessionFilter ?? "all",
      entryModel: "all",
      lookAheadProtected: true,
    },
    overall,
    inSample,
    outOfSample,
    overfittingWarning: warnings.length > 0 ? warnings.join(" ") : null,
    bySession,
    byModel: [{ key: params.strategyId, ...overall }],
    recentTrades: trades.slice(-30).reverse(),
  };
}

export function dayKeyOf(trade: BacktestTradeRecord): string {
  return utcDateKey(Date.parse(trade.entryTime));
}
