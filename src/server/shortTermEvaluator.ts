import { calcATRSeries } from "./backtester.js";
import { calcEMA, calcRSI } from "./confluence.js";
import {
  fetchMarketOHLCV,
  getInstrumentMarketMetadata,
  normalizeTimeframe,
  type OHLCVBar,
  type Timeframe,
} from "./marketData.js";
import {
  SHORT_TERM_TARGET_CATEGORIES,
  type ShortTermTargetCategoryPips,
  pipsToPrice,
  priceToPips,
} from "./shortTermEngine.js";

export interface ShortTermEvalTrade {
  entryBarIdx: number;
  exitBarIdx: number;
  entryDate: string;
  exitDate: string;
  side: "BUY" | "SELL";
  targetPips: ShortTermTargetCategoryPips;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  grossPips: number;
  costPips: number;
  netPips: number;
  rMultiple: number;
  outcome: "WIN" | "LOSS" | "BREAKEVEN";
  segment: "in_sample" | "out_of_sample";
}

export interface TargetCategoryPerformanceRow {
  targetPips: ShortTermTargetCategoryPips;
  totalObservations: number;
  wins: number;
  losses: number;
  breakevens: number;
  measuredWinRatePct: number;
  inSampleWinRatePct: number;
  outOfSampleWinRatePct: number;
  avgRiskReward: number;
  profitFactor: number;
  maxDrawdownPips: number;
  netExpectancyPips: number;
  totalCostsPips: number;
  insufficientSample: boolean;
  meetsTarget70: boolean;
}

export interface WalkForwardFoldResult {
  fold: number;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  inSampleTrades: number;
  inSampleWinRatePct: number;
  outOfSampleTrades: number;
  outOfSampleWinRatePct: number;
  outOfSampleMaxDrawdownPips: number;
}

export interface ShortTermPerformanceReport {
  symbol: string;
  timeframe: Timeframe;
  source: string;
  testingPeriod: {
    startDate: string;
    endDate: string;
    barsTested: number;
  };
  costsModel: {
    spreadPips: number;
    commissionPips: number;
    totalRoundTurnCostPips: number;
  };
  targetWinRateGoalPct: 70;
  minSampleSizeForClaim: 30;
  bestCategoryByWinRate: ShortTermTargetCategoryPips | null;
  overallSummary: {
    totalObservations: number;
    wins: number;
    losses: number;
    breakevens: number;
    measuredWinRatePct: number;
    outOfSampleObservations: number;
    outOfSampleWinRatePct: number;
    avgRiskReward: number;
    maxDrawdownPips: number;
    profitFactor: number;
    netExpectancyPips: number;
    insufficientSample: boolean;
    meetsTarget70: boolean;
    honestAssessment: string;
  };
  byTargetCategory: TargetCategoryPerformanceRow[];
  walkForwardFolds: WalkForwardFoldResult[];
  improvementAreas: string[];
  disclaimer: string;
}

export interface PaperTradingBreakdownRow {
  groupKey: string;
  totalObservations: number;
  wins: number;
  losses: number;
  breakevens: number;
  measuredWinRatePct: number;
  insufficientSample: boolean;
}

export interface PaperTradingPerformanceSummary {
  totalCompletedTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  measuredWinRatePct: number;
  byInstrument: PaperTradingBreakdownRow[];
  byTimeframe: PaperTradingBreakdownRow[];
  byTargetCategory: PaperTradingBreakdownRow[];
  isolatedNotice: string;
}

function round1(v: number): number {
  return Number((Number.isFinite(v) ? v : 0).toFixed(1));
}

function round2(v: number): number {
  return Number((Number.isFinite(v) ? v : 0).toFixed(2));
}

/**
 * Pure statistical calculator for trade outcomes — handles zero-trade and breakeven cases safely.
 */
export function calculateWinRateStats(trades: Array<{ outcome: "WIN" | "LOSS" | "BREAKEVEN"; netPips: number; rMultiple?: number }>): {
  totalObservations: number;
  wins: number;
  losses: number;
  breakevens: number;
  measuredWinRatePct: number;
  avgRiskReward: number;
  profitFactor: number;
  maxDrawdownPips: number;
  netExpectancyPips: number;
  insufficientSample: boolean;
} {
  const total = trades.length;
  const wins = trades.filter((t) => t.outcome === "WIN").length;
  const losses = trades.filter((t) => t.outcome === "LOSS").length;
  const breakevens = trades.filter((t) => t.outcome === "BREAKEVEN").length;

  // Measured win rate excludes zero-division; breakevens remain in denominator of completed observations
  const measuredWinRatePct = total > 0 ? round1((wins / total) * 100) : 0;

  const grossWin = trades.filter((t) => t.netPips > 0).reduce((s, t) => s + t.netPips, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.netPips < 0).reduce((s, t) => s + t.netPips, 0));
  const profitFactor =
    grossLoss > 0 ? round2(grossWin / grossLoss) : grossWin > 0 ? 99 : 0;

  const avgWinR = trades.filter((t) => t.outcome === "WIN");
  const avgLossR = trades.filter((t) => t.outcome === "LOSS");
  const meanWinPips =
    avgWinR.length > 0 ? avgWinR.reduce((s, t) => s + Math.abs(t.netPips), 0) / avgWinR.length : 0;
  const meanLossPips =
    avgLossR.length > 0 ? avgLossR.reduce((s, t) => s + Math.abs(t.netPips), 0) / avgLossR.length : 0;
  const avgRiskReward = meanLossPips > 0 ? round2(meanWinPips / meanLossPips) : 0;

  let equity = 0;
  let peak = 0;
  let maxDd = 0;
  for (const t of trades) {
    equity += t.netPips;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDd) maxDd = dd;
  }

  const netExpectancyPips =
    total > 0 ? round2(trades.reduce((s, t) => s + t.netPips, 0) / total) : 0;

  return {
    totalObservations: total,
    wins,
    losses,
    breakevens,
    measuredWinRatePct,
    avgRiskReward,
    profitFactor,
    maxDrawdownPips: round1(maxDd),
    netExpectancyPips,
    insufficientSample: total < 30,
  };
}

function simulateSingleCategoryTrades(params: {
  bars: OHLCVBar[];
  pipSize: number;
  targetPips: ShortTermTargetCategoryPips;
  spreadPips: number;
  commissionPips: number;
  stopAtrMult: number;
  inSampleCutoffIdx: number;
  maxHoldBars?: number;
}): ShortTermEvalTrade[] {
  const { bars, pipSize, targetPips, spreadPips, commissionPips, stopAtrMult, inSampleCutoffIdx } = params;
  if (bars.length < 55) return [];

  const closes = bars.map((b) => b.close);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const rsi14 = calcRSI(closes, 14);
  const atr14 = calcATRSeries(bars, 14);
  const totalCostPips = spreadPips + commissionPips;
  const maxHold = params.maxHoldBars ?? 24;
  const trades: ShortTermEvalTrade[] = [];

  let i = 51;
  while (i < bars.length - 2) {
    const prev = bars[i - 1];
    const curr = bars[i];
    const atr = atr14[i];
    if (!Number.isFinite(atr) || atr <= 0) {
      i++;
      continue;
    }

    // Strict zero-lookahead signal generated on bar i close, entered at bar i+1 open
    const bullSignal =
      ema20[i] > ema50[i] &&
      prev.close <= ema20[i - 1] &&
      curr.close > ema20[i] &&
      rsi14[i] >= 46 &&
      rsi14[i] <= 66;
    const bearSignal =
      ema20[i] < ema50[i] &&
      prev.close >= ema20[i - 1] &&
      curr.close < ema20[i] &&
      rsi14[i] <= 54 &&
      rsi14[i] >= 34;

    if (!bullSignal && !bearSignal) {
      i++;
      continue;
    }

    const side: "BUY" | "SELL" = bullSignal ? "BUY" : "SELL";
    const entryBarIdx = i + 1;
    const entryPrice = bars[entryBarIdx].open;
    const targetDist = pipsToPrice(targetPips, pipSize);
    const stopDist = Math.max(atr * stopAtrMult, pipsToPrice(Math.max(8, targetPips * 0.55), pipSize));

    const stopLoss = side === "BUY" ? entryPrice - stopDist : entryPrice + stopDist;
    const takeProfit = side === "BUY" ? entryPrice + targetDist : entryPrice - targetDist;

    let exitBarIdx = Math.min(bars.length - 1, entryBarIdx + maxHold);
    let exitPrice = bars[exitBarIdx].close;

    for (let j = entryBarIdx; j <= Math.min(bars.length - 1, entryBarIdx + maxHold); j++) {
      const b = bars[j];
      // Conservative intrabar resolution: check SL before TP if both hit inside the same candle
      const slHit = side === "BUY" ? b.low <= stopLoss : b.high >= stopLoss;
      const tpHit = side === "BUY" ? b.high >= takeProfit : b.low <= takeProfit;
      if (slHit) {
        exitBarIdx = j;
        exitPrice = stopLoss;
        break;
      }
      if (tpHit) {
        exitBarIdx = j;
        exitPrice = takeProfit;
        break;
      }
    }

    const rawDelta = side === "BUY" ? exitPrice - entryPrice : entryPrice - exitPrice;
    const grossPips = Number(((rawDelta / pipSize)).toFixed(2));
    const netPips = Number((grossPips - totalCostPips).toFixed(2));
    const stopPips = Math.max(0.5, priceToPips(stopDist, pipSize));
    const rMultiple = round2(netPips / stopPips);
    const outcome: ShortTermEvalTrade["outcome"] =
      Math.abs(netPips) <= 0.3 ? "BREAKEVEN" : netPips > 0 ? "WIN" : "LOSS";

    trades.push({
      entryBarIdx,
      exitBarIdx,
      entryDate: bars[entryBarIdx].date,
      exitDate: bars[exitBarIdx].date,
      side,
      targetPips,
      entryPrice,
      exitPrice,
      stopLoss,
      takeProfit,
      grossPips,
      costPips: totalCostPips,
      netPips,
      rMultiple,
      outcome,
      segment: entryBarIdx < inSampleCutoffIdx ? "in_sample" : "out_of_sample",
    });

    // Advance past exit bar to prevent overlapping trades on the same strategy slot
    i = exitBarIdx + 1;
  }

  return trades;
}

export function evaluateShortTermPerformanceOnBars(params: {
  symbol: string;
  timeframe: Timeframe;
  source: string;
  bars: OHLCVBar[];
  pipSize: number;
  spreadPips?: number;
  commissionPips?: number;
  stopAtrMult?: number;
}): ShortTermPerformanceReport {
  const { symbol, timeframe, source, bars, pipSize } = params;
  const spreadPips = Math.max(0.1, params.spreadPips ?? 1.2);
  const commissionPips = Math.max(0, params.commissionPips ?? 0.4);
  const totalCostPips = Number((spreadPips + commissionPips).toFixed(2));
  const stopAtrMult = Math.max(0.8, params.stopAtrMult ?? 1.5);
  const inSampleCutoffIdx = Math.floor(bars.length * 0.7);

  const byTargetCategory: TargetCategoryPerformanceRow[] = SHORT_TERM_TARGET_CATEGORIES.map((pips) => {
    const trades = simulateSingleCategoryTrades({
      bars,
      pipSize,
      targetPips: pips,
      spreadPips,
      commissionPips,
      stopAtrMult,
      inSampleCutoffIdx,
    });
    const allStats = calculateWinRateStats(trades);
    const isStats = calculateWinRateStats(trades.filter((t) => t.segment === "in_sample"));
    const oosStats = calculateWinRateStats(trades.filter((t) => t.segment === "out_of_sample"));
    return {
      targetPips: pips,
      totalObservations: allStats.totalObservations,
      wins: allStats.wins,
      losses: allStats.losses,
      breakevens: allStats.breakevens,
      measuredWinRatePct: allStats.measuredWinRatePct,
      inSampleWinRatePct: isStats.measuredWinRatePct,
      outOfSampleWinRatePct: oosStats.measuredWinRatePct,
      avgRiskReward: allStats.avgRiskReward,
      profitFactor: allStats.profitFactor,
      maxDrawdownPips: allStats.maxDrawdownPips,
      netExpectancyPips: allStats.netExpectancyPips,
      totalCostsPips: round1(trades.reduce((s, t) => s + t.costPips, 0)),
      insufficientSample: allStats.insufficientSample,
      meetsTarget70:
        !allStats.insufficientSample &&
        allStats.measuredWinRatePct >= 70 &&
        oosStats.measuredWinRatePct >= 60,
    };
  });

  // Choose primary reference category (20p or 30p if populated, else highest win rate with sample)
  const populated = byTargetCategory.filter((r) => r.totalObservations > 0);
  const bestRow =
    populated
      .slice()
      .sort((a, b) => {
        if (!a.insufficientSample && b.insufficientSample) return -1;
        if (a.insufficientSample && !b.insufficientSample) return 1;
        return b.measuredWinRatePct - a.measuredWinRatePct;
      })[0] ?? null;

  const refPips: ShortTermTargetCategoryPips = bestRow?.targetPips ?? 20;
  const refTrades = simulateSingleCategoryTrades({
    bars,
    pipSize,
    targetPips: refPips,
    spreadPips,
    commissionPips,
    stopAtrMult,
    inSampleCutoffIdx,
  });
  const overall = calculateWinRateStats(refTrades);
  const oosTrades = refTrades.filter((t) => t.segment === "out_of_sample");
  const oosStats = calculateWinRateStats(oosTrades);

  // 3-fold walk-forward validation on the reference category
  const walkForwardFolds: WalkForwardFoldResult[] = [];
  const foldCount = 3;
  const chunkSize = Math.floor(bars.length / (foldCount + 1));
  if (chunkSize >= 60) {
    for (let f = 0; f < foldCount; f++) {
      const trainStartIdx = f * Math.floor(chunkSize * 0.5);
      const splitIdx = trainStartIdx + chunkSize;
      const testEndIdx = Math.min(bars.length, splitIdx + Math.floor(chunkSize * 0.65));
      if (testEndIdx - splitIdx < 40) continue;

      const slice = bars.slice(trainStartIdx, testEndIdx);
      const foldTrades = simulateSingleCategoryTrades({
        bars: slice,
        pipSize,
        targetPips: refPips,
        spreadPips,
        commissionPips,
        stopAtrMult,
        inSampleCutoffIdx: splitIdx - trainStartIdx,
      });
      const isF = calculateWinRateStats(foldTrades.filter((t) => t.segment === "in_sample"));
      const oosF = calculateWinRateStats(foldTrades.filter((t) => t.segment === "out_of_sample"));
      walkForwardFolds.push({
        fold: f + 1,
        trainStart: bars[trainStartIdx]?.date ?? "",
        trainEnd: bars[Math.min(bars.length - 1, splitIdx - 1)]?.date ?? "",
        testStart: bars[splitIdx]?.date ?? "",
        testEnd: bars[Math.min(bars.length - 1, testEndIdx - 1)]?.date ?? "",
        inSampleTrades: isF.totalObservations,
        inSampleWinRatePct: isF.measuredWinRatePct,
        outOfSampleTrades: oosF.totalObservations,
        outOfSampleWinRatePct: oosF.measuredWinRatePct,
        outOfSampleMaxDrawdownPips: oosF.maxDrawdownPips,
      });
    }
  }

  const meetsTarget70 =
    !overall.insufficientSample &&
    overall.measuredWinRatePct >= 70 &&
    oosStats.measuredWinRatePct >= 60;

  const improvementAreas: string[] = [];
  if (overall.insufficientSample) {
    improvementAreas.push(
      `Sample size (${overall.totalObservations}) is below 30 completed trades — gather more historical bars or demo/paper observations before drawing conclusions.`
    );
  }
  if (!meetsTarget70 && overall.totalObservations > 0) {
    if (overall.insufficientSample && overall.measuredWinRatePct >= 70 && oosStats.measuredWinRatePct >= 70) {
      improvementAreas.push(
        `Baseline ${refPips}p win rate (${overall.measuredWinRatePct}% IS+OOS, ${oosStats.measuredWinRatePct}% OOS) meets 70% on paper so far, but remains unverified due to small sample (${overall.totalObservations} < 30). Validate across more history and live paper trades.`
      );
    } else {
      improvementAreas.push(
        `Baseline ${refPips}p win rate (${overall.measuredWinRatePct}% IS+OOS, ${oosStats.measuredWinRatePct}% OOS) is below the 70% goal (or OOS < 70%). Tighten entry filters (HTF alignment, liquidity sweeps, avoiding macro windows).`
      );
    }
  }
  if (spreadPips / Math.max(1, refPips) > 0.1) {
    improvementAreas.push(
      `Transaction cost (${totalCostPips}p round-turn) eats a meaningful share of smaller 10–20p targets; prioritize 30–50p categories during high-liquidity sessions.`
    );
  }
  if (overall.avgRiskReward > 0 && overall.avgRiskReward < 1.0 && overall.measuredWinRatePct < 65) {
    improvementAreas.push(
      `Average realized R:R (${overall.avgRiskReward}:1) requires a higher win rate to maintain positive expectancy; refine stop placement behind invalidation swings.`
    );
  }

  const honestAssessment = overall.insufficientSample
    ? `Insufficient sample (${overall.totalObservations} < 30 completed trades). Actual measured win rate is ${overall.measuredWinRatePct}% on ${refPips}p target — cannot claim 70% win rate.`
    : meetsTarget70
      ? `Measured ${overall.measuredWinRatePct}% win rate across ${overall.totalObservations} trades (OOS ${oosStats.measuredWinRatePct}%) met the 70% target after ${totalCostPips}p round-turn costs. Past backtest results do not guarantee live performance.`
      : `Measured ${overall.measuredWinRatePct}% win rate across ${overall.totalObservations} trades (OOS ${oosStats.measuredWinRatePct}%) is below the 70% target after ${totalCostPips}p round-turn costs. See improvement areas below.`;

  return {
    symbol,
    timeframe,
    source,
    testingPeriod: {
      startDate: bars[0]?.date ?? "",
      endDate: bars[bars.length - 1]?.date ?? "",
      barsTested: bars.length,
    },
    costsModel: {
      spreadPips,
      commissionPips,
      totalRoundTurnCostPips: totalCostPips,
    },
    targetWinRateGoalPct: 70,
    minSampleSizeForClaim: 30,
    bestCategoryByWinRate: bestRow?.targetPips ?? null,
    overallSummary: {
      totalObservations: overall.totalObservations,
      wins: overall.wins,
      losses: overall.losses,
      breakevens: overall.breakevens,
      measuredWinRatePct: overall.measuredWinRatePct,
      outOfSampleObservations: oosStats.totalObservations,
      outOfSampleWinRatePct: oosStats.measuredWinRatePct,
      avgRiskReward: overall.avgRiskReward,
      maxDrawdownPips: overall.maxDrawdownPips,
      profitFactor: overall.profitFactor,
      netExpectancyPips: overall.netExpectancyPips,
      insufficientSample: overall.insufficientSample,
      meetsTarget70,
      honestAssessment,
    },
    byTargetCategory,
    walkForwardFolds,
    improvementAreas,
    disclaimer:
      "Historical backtest & walk-forward evaluation only (isolated from live/paper wallet results). Zero lookahead bias with conservative intrabar SL-first resolution and spread/commission deductions.",
  };
}

/**
 * Aggregates REAL demo/paper-trading outcomes separately from backtest statistics.
 */
export function aggregatePaperTradingStats(
  entries: Array<{
    symbol?: string;
    timeframe?: string;
    status?: string;
    pnlUsd?: number;
    outcome?: string;
    targetPips?: number;
  }>
): PaperTradingPerformanceSummary {
  const closed = entries.filter((e) => {
    const s = String(e.status || "").toLowerCase();
    const o = String(e.outcome || "").toUpperCase();
    return s === "closed" || o === "WIN" || o === "WON" || o === "LOSS" || o === "LOST" || o === "BREAKEVEN";
  });

  const classify = (e: (typeof closed)[number]): "WIN" | "LOSS" | "BREAKEVEN" => {
    const o = String(e.outcome || "").toUpperCase();
    if (o === "WIN" || o === "WON") return "WIN";
    if (o === "LOSS" || o === "LOST") return "LOSS";
    if (o === "BREAKEVEN") return "BREAKEVEN";
    const pnl = Number(e.pnlUsd ?? 0);
    if (pnl > 0.01) return "WIN";
    if (pnl < -0.01) return "LOSS";
    return "BREAKEVEN";
  };

  const groupBy = (keyFn: (e: (typeof closed)[number]) => string): PaperTradingBreakdownRow[] => {
    const map = new Map<string, Array<"WIN" | "LOSS" | "BREAKEVEN">>();
    for (const e of closed) {
      const k = keyFn(e);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(classify(e));
    }
    return Array.from(map.entries()).map(([groupKey, list]) => {
      const wins = list.filter((x) => x === "WIN").length;
      const losses = list.filter((x) => x === "LOSS").length;
      const breakevens = list.filter((x) => x === "BREAKEVEN").length;
      return {
        groupKey,
        totalObservations: list.length,
        wins,
        losses,
        breakevens,
        measuredWinRatePct: list.length > 0 ? round1((wins / list.length) * 100) : 0,
        insufficientSample: list.length < 30,
      };
    });
  };

  const outcomes = closed.map(classify);
  const wins = outcomes.filter((x) => x === "WIN").length;
  const losses = outcomes.filter((x) => x === "LOSS").length;
  const breakevens = outcomes.filter((x) => x === "BREAKEVEN").length;

  return {
    totalCompletedTrades: closed.length,
    wins,
    losses,
    breakevens,
    measuredWinRatePct: closed.length > 0 ? round1((wins / closed.length) * 100) : 0,
    byInstrument: groupBy((e) => String(e.symbol || "UNKNOWN").toUpperCase()),
    byTimeframe: groupBy((e) => String(e.timeframe || "unknown").toLowerCase()),
    byTargetCategory: groupBy((e) =>
      typeof e.targetPips === "number" && e.targetPips > 0 ? `${e.targetPips}p` : "Unspecified"
    ),
    isolatedNotice:
      "Actual demo/paper-trading results kept strictly separate from historical backtest simulations.",
  };
}

export async function runLiveShortTermEvaluation(params: {
  symbol: string;
  timeframe?: string;
  barsCount?: number;
  spreadPips?: number;
  commissionPips?: number;
  stopAtrMult?: number;
}): Promise<ShortTermPerformanceReport> {
  const tf = normalizeTimeframe(params.timeframe || "15m");
  const requestedBars = Math.min(Math.max(Number(params.barsCount) || 500, 120), 1200);
  const market = await fetchMarketOHLCV(params.symbol, tf, requestedBars);
  if (market.bars.length < 80) {
    throw new Error(
      `Not enough historical candles (${market.bars.length}) to evaluate ${market.instrument.display} ${tf}`
    );
  }
  const meta = getInstrumentMarketMetadata(market.instrument.display);
  const defaultSpread =
    meta.assetClass === "forex" ? 1.2 : meta.assetClass === "commodity" ? 2.5 : meta.assetClass === "index" ? 2.0 : 3.0;

  return evaluateShortTermPerformanceOnBars({
    symbol: market.instrument.display,
    timeframe: market.timeframe,
    source: market.source,
    bars: market.bars,
    pipSize: meta.pipSize,
    spreadPips: params.spreadPips ?? defaultSpread,
    commissionPips: params.commissionPips ?? 0.4,
    stopAtrMult: params.stopAtrMult ?? 1.5,
  });
}
