import type { OHLCVBar } from "./marketData.js";
import type { ScalpingEntryModelId } from "./scalpingEngineV2.js";

export type BacktestSessionFilter = "all" | "asian" | "london" | "new_york" | "kill_zones";

export interface ScalpingBacktestParams {
  symbol: string;
  timeframe: string;
  bars: OHLCVBar[];
  entryModel?: ScalpingEntryModelId | "all";
  sessionFilter?: BacktestSessionFilter;
  slAtrBuffer?: number;
  targetRR?: number;
  spreadBps?: number;
  commissionBps?: number;
  slippageBps?: number;
  maxHoldBars?: number;
  provider?: string;
}

export interface BacktestTradeRecord {
  entryIdx: number;
  exitIdx: number;
  entryTime: string;
  exitTime: string;
  direction: "BUY" | "SELL";
  setupModel: ScalpingEntryModelId | string;
  session: "asian" | "london" | "new_york";
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  exitPrice: number;
  outcome: "WIN" | "LOSS" | "TIMEOUT";
  rawR: number;
  netR: number;
  holdBars: number;
  inSample: boolean;
}

export interface BacktestMetricSummary {
  trades: number;
  wins: number;
  losses: number;
  timeouts: number;
  winRatePct: number | null;
  lossRatePct: number | null;
  profitFactor: number | null;
  expectancyR: number;
  maxDrawdownR: number;
  averageRR: number | null;
  maxConsecutiveLosses: number;
  avgHoldingBars: number | null;
  netR: number;
}

export interface ScalpingBacktestResult {
  /** Which engine produced the trades: the signal engine that publishes live, or the legacy causal model. */
  engine?: "live" | "causal";
  /** Set when the run belongs to a named strategy from the strategy library. */
  strategy?: string;
  symbol: string;
  timeframe: string;
  provider: string;
  barsTested: number;
  dataStart: string | null;
  dataEnd: string | null;
  assumptions: {
    slAtrBuffer: number;
    targetRR: number;
    spreadBps: number;
    commissionBps: number;
    slippageBps: number;
    sessionFilter: BacktestSessionFilter;
    entryModel: ScalpingEntryModelId | "all";
    lookAheadProtected: true;
  };
  /** Pairs only: how often the first target was paid before the stop. */
  tp1?: { hits: number; trades: number; hitRatePct: number | null; fractionOfStretch: number };
  overall: BacktestMetricSummary;
  inSample: BacktestMetricSummary;
  outOfSample: BacktestMetricSummary;
  overfittingWarning: string | null;
  bySession: Array<{ key: string } & BacktestMetricSummary>;
  byModel: Array<{ key: string } & BacktestMetricSummary>;
  recentTrades: BacktestTradeRecord[];
}

function sessionOfTimestamp(ms: number): "asian" | "london" | "new_york" {
  const hr = new Date(ms).getUTCHours();
  if (hr >= 12 && hr < 21) return "new_york";
  if (hr >= 7 && hr < 12) return "london";
  return "asian";
}

function inKillZone(ms: number): boolean {
  const hr = new Date(ms).getUTCHours();
  return (hr >= 7 && hr < 10) || (hr >= 12 && hr < 16);
}

function sessionAllowed(ms: number, filter: BacktestSessionFilter): boolean {
  if (filter === "all") return true;
  if (filter === "kill_zones") return inKillZone(ms);
  return sessionOfTimestamp(ms) === filter;
}

function calcAtrAt(bars: OHLCVBar[], idx: number, period = 14): number {
  const start = Math.max(1, idx - period + 1);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= idx; i++) {
    const tr = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - bars[i - 1].close),
      Math.abs(bars[i].low - bars[i - 1].close)
    );
    sum += tr;
    count += 1;
  }
  return count > 0 ? sum / count : bars[idx].close * 0.001;
}

function calcEmaAt(bars: OHLCVBar[], idx: number, period: number): number {
  const start = Math.max(0, idx - period * 2);
  const k = 2 / (period + 1);
  let ema = bars[start].close;
  for (let i = start + 1; i <= idx; i++) {
    ema = bars[i].close * k + ema * (1 - k);
  }
  return ema;
}

export function summarizeTrades(trades: BacktestTradeRecord[]): BacktestMetricSummary {
  const wins = trades.filter((t) => t.outcome === "WIN");
  const losses = trades.filter((t) => t.outcome === "LOSS");
  const timeouts = trades.filter((t) => t.outcome === "TIMEOUT");
  const closed = trades.length;
  const grossWin = trades.reduce((a, t) => a + (t.netR > 0 ? t.netR : 0), 0);
  const grossLoss = trades.reduce((a, t) => a + (t.netR < 0 ? Math.abs(t.netR) : 0), 0);
  const netR = grossWin - grossLoss;

  let peak = 0;
  let equity = 0;
  let maxDd = 0;
  let curLossStreak = 0;
  let maxLossStreak = 0;
  for (const t of trades) {
    equity += t.netR;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDd) maxDd = dd;
    if (t.netR < 0) {
      curLossStreak += 1;
      if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
    } else {
      curLossStreak = 0;
    }
  }

  return {
    trades: closed,
    wins: wins.length,
    losses: losses.length,
    timeouts: timeouts.length,
    winRatePct: closed > 0 ? Number(((wins.length / closed) * 100).toFixed(1)) : null,
    lossRatePct: closed > 0 ? Number(((losses.length / closed) * 100).toFixed(1)) : null,
    profitFactor: grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : null,
    expectancyR: closed > 0 ? Number((netR / closed).toFixed(3)) : 0,
    maxDrawdownR: Number(maxDd.toFixed(2)),
    averageRR: wins.length > 0 ? Number((wins.reduce((a, t) => a + t.rawR, 0) / wins.length).toFixed(2)) : null,
    maxConsecutiveLosses: maxLossStreak,
    avgHoldingBars:
      closed > 0 ? Number((trades.reduce((a, t) => a + t.holdBars, 0) / closed).toFixed(1)) : null,
    netR: Number(netR.toFixed(2)),
  };
}

/**
 * Pure, strictly causal (NO look-ahead bias) scalping backtester.
 * At bar index i, entry decisions read ONLY bars[0..i].
 * Outcome simulation reads strictly forward bars[i+1..exitIdx], then advances cursor past exitIdx.
 */
export function runCausalScalpingBacktest(params: ScalpingBacktestParams): ScalpingBacktestResult {
  const bars = params.bars;
  const slAtrBuffer = Math.max(0.15, params.slAtrBuffer ?? 0.35);
  const targetRR = Math.max(1.2, params.targetRR ?? 2.0);
  const spreadBps = Math.max(0, params.spreadBps ?? 2.0);
  const commissionBps = Math.max(0, params.commissionBps ?? 4.0);
  const slippageBps = Math.max(0, params.slippageBps ?? 1.0);
  const maxHoldBars = Math.max(5, params.maxHoldBars ?? 24);
  const sessionFilter = params.sessionFilter ?? "all";
  const modelFilter = params.entryModel ?? "all";
  const roundTripCostPct = (spreadBps + commissionBps + slippageBps * 2) / 10_000;

  const lookback = 35;
  const splitIdx = Math.floor(bars.length * 0.7);
  const trades: BacktestTradeRecord[] = [];

  let i = lookback;
  while (i < bars.length - 2) {
    const bar = bars[i];
    if (!sessionAllowed(bar.time, sessionFilter)) {
      i += 1;
      continue;
    }

    const atr = calcAtrAt(bars, i, 14);
    const ema20 = calcEmaAt(bars, i, 20);
    const ema50 = calcEmaAt(bars, i, 50);
    const prevHigh = Math.max(...bars.slice(i - 12, i).map((b) => b.high));
    const prevLow = Math.min(...bars.slice(i - 12, i).map((b) => b.low));
    const body = Math.abs(bar.close - bar.open);
    const range = Math.max(1e-9, bar.high - bar.low);
    const bodyRatio = body / range;

    // Causal signal rules using ONLY bars[0..i]
    const bullSweep = bar.low < prevLow && bar.close > prevLow;
    const bearSweep = bar.high > prevHigh && bar.close < prevHigh;
    const bullDisp = bar.close > bar.open && range >= atr * 1.1 && bodyRatio >= 0.58;
    const bearDisp = bar.close < bar.open && range >= atr * 1.1 && bodyRatio >= 0.58;
    const bullTrend = ema20 > ema50;
    const bearTrend = ema20 < ema50;

    let direction: "BUY" | "SELL" | null = null;
    let detectedModel: ScalpingEntryModelId | null = null;

    if (bullSweep && bullDisp) {
      direction = "BUY";
      detectedModel = inKillZone(bar.time) ? "session_liquidity" : "sweep_displacement";
    } else if (bearSweep && bearDisp) {
      direction = "SELL";
      detectedModel = inKillZone(bar.time) ? "session_liquidity" : "sweep_displacement";
    } else if (bullTrend && bar.close > prevHigh && bullDisp) {
      direction = "BUY";
      detectedModel = "bos_ob_retest";
    } else if (bearTrend && bar.close < prevLow && bearDisp) {
      direction = "SELL";
      detectedModel = "bos_ob_retest";
    } else if (bullTrend && bar.low <= ema20 && bar.close > ema20 && bar.close > bar.open) {
      direction = "BUY";
      detectedModel = "trend_continuation";
    } else if (bearTrend && bar.high >= ema20 && bar.close < ema20 && bar.close < bar.open) {
      direction = "SELL";
      detectedModel = "trend_continuation";
    }

    if (!direction || !detectedModel || (modelFilter !== "all" && detectedModel !== modelFilter)) {
      i += 1;
      continue;
    }

    // Enter at next bar open to prevent intrabar close look-ahead
    const entryBar = bars[i + 1];
    const entryPrice = entryBar.open;
    const isBuy = direction === "BUY";
    const structStop = isBuy ? Math.min(bar.low, prevLow) - atr * slAtrBuffer : Math.max(bar.high, prevHigh) + atr * slAtrBuffer;
    const riskDist = Math.abs(entryPrice - structStop);
    if (riskDist <= entryPrice * 0.0002 || !Number.isFinite(riskDist)) {
      i += 1;
      continue;
    }

    const takeProfit = isBuy ? entryPrice + riskDist * targetRR : entryPrice - riskDist * targetRR;
    const costR = (entryPrice * roundTripCostPct) / riskDist;

    let exitIdx = Math.min(bars.length - 1, i + 1 + maxHoldBars);
    let outcome: BacktestTradeRecord["outcome"] = "TIMEOUT";
    let exitPrice = bars[exitIdx].close;
    let rawR = isBuy ? (exitPrice - entryPrice) / riskDist : (entryPrice - exitPrice) / riskDist;

    for (let k = i + 1; k <= exitIdx; k++) {
      const fb = bars[k];
      const hitSl = isBuy ? fb.low <= structStop : fb.high >= structStop;
      const hitTp = isBuy ? fb.high >= takeProfit : fb.low <= takeProfit;
      if (hitSl) {
        // Conservative ordering: assume SL hits first if both SL & TP inside same bar
        exitIdx = k;
        outcome = "LOSS";
        exitPrice = structStop;
        rawR = -1;
        break;
      }
      if (hitTp) {
        exitIdx = k;
        outcome = "WIN";
        exitPrice = takeProfit;
        rawR = targetRR;
        break;
      }
    }

    trades.push({
      entryIdx: i + 1,
      exitIdx,
      entryTime: entryBar.date,
      exitTime: bars[exitIdx].date,
      direction,
      setupModel: detectedModel,
      session: sessionOfTimestamp(entryBar.time),
      entryPrice: Number(entryPrice.toFixed(entryPrice >= 100 ? 2 : 5)),
      stopLoss: Number(structStop.toFixed(entryPrice >= 100 ? 2 : 5)),
      takeProfit: Number(takeProfit.toFixed(entryPrice >= 100 ? 2 : 5)),
      exitPrice: Number(exitPrice.toFixed(entryPrice >= 100 ? 2 : 5)),
      outcome,
      rawR: Number(rawR.toFixed(2)),
      netR: Number((rawR - costR).toFixed(3)),
      holdBars: Math.max(1, exitIdx - (i + 1) + 1),
      inSample: i < splitIdx,
    });

    i = exitIdx + 1;
  }

  const overall = summarizeTrades(trades);
  const inSample = summarizeTrades(trades.filter((t) => t.inSample));
  const outOfSample = summarizeTrades(trades.filter((t) => !t.inSample));

  let overfittingWarning: string | null = null;
  if (inSample.trades >= 5 && outOfSample.trades >= 3 && inSample.expectancyR > 0.2 && outOfSample.expectancyR < 0) {
    overfittingWarning = `Out-of-sample expectancy (${outOfSample.expectancyR}R) turned negative vs in-sample (${inSample.expectancyR}R) — likely overfit or regime-sensitive.`;
  } else if (outOfSample.trades < 5) {
    overfittingWarning = `Small out-of-sample window (${outOfSample.trades} trades). Treat metrics as exploratory only.`;
  }

  const bySession = (["asian", "london", "new_york"] as const).map((s) => ({
    key: s,
    ...summarizeTrades(trades.filter((t) => t.session === s)),
  }));

  const models = Array.from(new Set(trades.map((t) => t.setupModel)));
  const byModel = models.map((m) => ({
    key: m,
    ...summarizeTrades(trades.filter((t) => t.setupModel === m)),
  }));

  return {
    symbol: params.symbol,
    timeframe: params.timeframe,
    provider: params.provider || "Historical OHLCV",
    barsTested: bars.length,
    dataStart: bars[0]?.date ?? null,
    dataEnd: bars[bars.length - 1]?.date ?? null,
    assumptions: {
      slAtrBuffer,
      targetRR,
      spreadBps,
      commissionBps,
      slippageBps,
      sessionFilter,
      entryModel: modelFilter,
      lookAheadProtected: true,
    },
    overall,
    inSample,
    outOfSample,
    overfittingWarning,
    bySession,
    byModel,
    recentTrades: trades.slice(-30).reverse(),
  };
}
