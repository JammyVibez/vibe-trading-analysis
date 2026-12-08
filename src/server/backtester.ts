import { calcEMA, calcRSI } from "./confluence.js";
import { fetchMarketOHLCV, OHLCVBar } from "./marketData.js";

export type StrategyId =
  | "ema_crossover"
  | "rsi_pullback"
  | "atr_breakout"
  | "trend_discount"
  | "ict_fvg_sweep"
  | "ict_ob_ote"
  | "ict_combined";
export type BacktestDirection = "both" | "long" | "short";
export type ExitReason = "TAKE_PROFIT" | "STOP_LOSS" | "SIGNAL" | "END_OF_TEST";

export interface SimulationOptions {
  initialCapital?: number;
  feeRate?: number;
  slippageBps?: number;
  direction?: BacktestDirection;
  stopLossAtrMult?: number;
  takeProfitRR?: number;
  isCrypto?: boolean;
}

export interface BacktestTradeItem {
  entry_date: string;
  exit_date: string;
  side: "LONG" | "SHORT";
  entry_price: number;
  exit_price: number;
  stop_loss: number | null;
  take_profit: number | null;
  exit_reason: ExitReason;
  return_pct: number;
  pnl: number;
}

export interface BacktestOutput {
  run_id: string;
  symbol: string;
  timeframe: string;
  source: string;
  strategy: StrategyId;
  direction: BacktestDirection;
  bars_tested: number;
  start_date: string;
  end_date: string;
  config: {
    fee_bps: number;
    slippage_bps: number;
    stop_loss_atr: number;
    take_profit_rr: number;
  };
  metrics: {
    initial_capital: number;
    final_value: number;
    total_return: number;
    benchmark_return: number;
    annual_return: number;
    max_drawdown: number;
    sharpe: number;
    win_rate: number;
    profit_factor: number;
    trade_count: number;
    long_trades: number;
    short_trades: number;
    avg_win_pct: number;
    avg_loss_pct: number;
    avg_rr_achieved?: number;
    setup_frequency_pct?: number;
    false_positives?: number;
    false_positive_rate?: number;
    total_costs_usd?: number;
  };
  backtest_only_notice?: string;
  equity_curve: Array<{ date: string; equity: number; benchmark: number }>;
  trade_log: BacktestTradeItem[];
}

export interface StrategyComparisonRow {
  category: "ICT Only" | "Traditional Only" | "Combined (ICT + Traditional)";
  strategy: StrategyId;
  label: string;
  metrics: BacktestOutput["metrics"];
}

export interface StrategyComparisonOutput {
  symbol: string;
  timeframe: string;
  source: string;
  bars_tested: number;
  start_date: string;
  end_date: string;
  backtest_only_notice: string;
  rows: StrategyComparisonRow[];
  bestByReturn: StrategyId;
  bestByProfitFactor: StrategyId;
}

function barsPerYear(tf: string, isCrypto: boolean): number {
  const days = isCrypto ? 365 : 252;
  const hoursPerDay = isCrypto ? 24 : 6.5;
  switch (tf) {
    case "5m":
      return days * hoursPerDay * 12;
    case "15m":
      return days * hoursPerDay * 4;
    case "30m":
      return days * hoursPerDay * 2;
    case "1h":
      return days * hoursPerDay;
    case "4h":
      return isCrypto ? 365 * 6 : 252 * 2;
    case "1w":
      return 52;
    default:
      return days;
  }
}

export function calcATRSeries(bars: OHLCVBar[], period = 14): number[] {
  const out = new Array<number>(bars.length).fill(0);
  if (bars.length === 0) return out;
  const trs: number[] = [bars[0].high - bars[0].low];
  for (let i = 1; i < bars.length; i++) {
    const h = bars[i].high;
    const l = bars[i].low;
    const pc = bars[i - 1].close;
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  let atr = trs[0];
  out[0] = atr;
  for (let i = 1; i < trs.length; i++) {
    if (i < period) {
      atr = trs.slice(0, i + 1).reduce((a, b) => a + b, 0) / (i + 1);
    } else {
      atr = (atr * (period - 1) + trs[i]) / period;
    }
    out[i] = atr;
  }
  return out;
}

export function runSimulation(
  bars: OHLCVBar[],
  strategy: StrategyId,
  timeframe: string,
  options: SimulationOptions = {}
) {
  const initialCapital =
    Number(options.initialCapital) > 0 ? Number(options.initialCapital) : 10000;
  const feeRate =
    Number.isFinite(Number(options.feeRate)) && Number(options.feeRate) >= 0
      ? Number(options.feeRate)
      : 0.001;
  const slippageBps =
    Number.isFinite(Number(options.slippageBps)) && Number(options.slippageBps) >= 0
      ? Number(options.slippageBps)
      : 5;
  const slip = slippageBps / 10000;
  const direction: BacktestDirection = options.direction ?? "both";
  const stopLossAtrMult =
    Number.isFinite(Number(options.stopLossAtrMult)) && Number(options.stopLossAtrMult) >= 0
      ? Number(options.stopLossAtrMult)
      : 1.5;
  const takeProfitRR =
    Number.isFinite(Number(options.takeProfitRR)) && Number(options.takeProfitRR) >= 0
      ? Number(options.takeProfitRR)
      : 2.0;
  const isCrypto = Boolean(options.isCrypto);

  const closes = bars.map((b) => b.close);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const rsi14 = calcRSI(closes, 14);
  const atr14 = calcATRSeries(bars, 14);

  interface ActivePosition {
    side: "LONG" | "SHORT";
    units: number;
    entryPrice: number;
    entryFee: number;
    allocatedCapital: number;
    entryDate: string;
    slPrice: number | null;
    tpPrice: number | null;
  }

  let equity = initialCapital;
  let pos: ActivePosition | null = null;

  const firstClose = bars[0].close;
  const equityCurve: Array<{ date: string; equity: number; benchmark: number }> = [];
  const tradeLog: BacktestTradeItem[] = [];
  const equitySeries: number[] = [];

  let totalCostsUsd = 0;
  let falsePositives = 0;

  const closeActivePosition = (
    active: ActivePosition,
    exitPriceRaw: number,
    exitDate: string,
    reason: ExitReason
  ): number => {
    const execExit =
      active.side === "LONG" ? exitPriceRaw * (1 - slip) : exitPriceRaw * (1 + slip);
    const notionalExit = active.units * execExit;
    const exitFee = notionalExit * feeRate;
    const estSlipCost = Math.abs(exitPriceRaw - execExit) * active.units + active.entryPrice * slip * active.units;
    totalCostsUsd += active.entryFee + exitFee + estSlipCost;
    const rawPnl =
      active.side === "LONG"
        ? (execExit - active.entryPrice) * active.units
        : (active.entryPrice - execExit) * active.units;
    const netPnl = rawPnl - active.entryFee - exitFee;
    if (reason === "STOP_LOSS" || netPnl < 0) {
      falsePositives++;
    }
    const nextEquity = Math.max(0, active.allocatedCapital + netPnl);
    const retPct = active.allocatedCapital > 0 ? (netPnl / active.allocatedCapital) * 100 : 0;

    tradeLog.push({
      entry_date: active.entryDate,
      exit_date: exitDate,
      side: active.side,
      entry_price: Number(active.entryPrice.toFixed(4)),
      exit_price: Number(execExit.toFixed(4)),
      stop_loss: active.slPrice !== null ? Number(active.slPrice.toFixed(4)) : null,
      take_profit: active.tpPrice !== null ? Number(active.tpPrice.toFixed(4)) : null,
      exit_reason: reason,
      return_pct: Number(retPct.toFixed(2)),
      pnl: Number(netPnl.toFixed(2)),
    });
    return nextEquity;
  };

  const buildPosition = (
    side: "LONG" | "SHORT",
    rawOpen: number,
    date: string,
    atrVal: number,
    currentEquity: number
  ): ActivePosition | null => {
    if (currentEquity <= 1) return null;
    const execEntry = side === "LONG" ? rawOpen * (1 + slip) : rawOpen * (1 - slip);
    if (execEntry <= 0) return null;

    const allocatedCapital = currentEquity;
    const notional = allocatedCapital / (1 + feeRate);
    const entryFee = allocatedCapital - notional;
    const units = notional / execEntry;

    let slPrice: number | null = null;
    let tpPrice: number | null = null;
    if (stopLossAtrMult > 0) {
      const dist = Math.max(atrVal * stopLossAtrMult, execEntry * 0.004);
      slPrice = side === "LONG" ? Math.max(0.0001, execEntry - dist) : execEntry + dist;
      if (takeProfitRR > 0) {
        tpPrice =
          side === "LONG"
            ? execEntry + dist * takeProfitRR
            : Math.max(0.0001, execEntry - dist * takeProfitRR);
      }
    }

    return {
      side,
      units,
      entryPrice: execEntry,
      entryFee,
      allocatedCapital,
      entryDate: date,
      slPrice,
      tpPrice,
    };
  };

  // Signal evaluated at bar i-1 close, executed at bar i open (no lookahead bias)
  for (let i = 1; i < bars.length; i++) {
    const prevIdx = i - 1;
    const bar = bars[i];
    const signalReady = prevIdx >= 50;

    let wantLong = false;
    let wantExitLong = false;
    let wantShort = false;
    let wantExitShort = false;

    if (signalReady) {
      if (strategy === "ema_crossover") {
        wantLong = ema20[prevIdx] > ema50[prevIdx];
        wantExitLong = ema20[prevIdx] < ema50[prevIdx];
        wantShort = ema20[prevIdx] < ema50[prevIdx];
        wantExitShort = ema20[prevIdx] > ema50[prevIdx];
      } else if (strategy === "rsi_pullback") {
        wantLong = closes[prevIdx] > ema50[prevIdx] && rsi14[prevIdx] < 42;
        wantExitLong = rsi14[prevIdx] > 68 || closes[prevIdx] < ema50[prevIdx] * 0.985;
        wantShort = closes[prevIdx] < ema50[prevIdx] && rsi14[prevIdx] > 58;
        wantExitShort = rsi14[prevIdx] < 32 || closes[prevIdx] > ema50[prevIdx] * 1.015;
      } else if (strategy === "atr_breakout") {
        const recentHigh = Math.max(
          ...bars.slice(Math.max(0, prevIdx - 20), prevIdx).map((b) => b.high)
        );
        const recentLow = Math.min(
          ...bars.slice(Math.max(0, prevIdx - 20), prevIdx).map((b) => b.low)
        );
        const exitLow = Math.min(
          ...bars.slice(Math.max(0, prevIdx - 10), prevIdx).map((b) => b.low)
        );
        const exitHigh = Math.max(
          ...bars.slice(Math.max(0, prevIdx - 10), prevIdx).map((b) => b.high)
        );
        wantLong = closes[prevIdx] > recentHigh;
        wantExitLong = closes[prevIdx] < exitLow;
        wantShort = closes[prevIdx] < recentLow;
        wantExitShort = closes[prevIdx] > exitHigh;
      } else if (strategy === "trend_discount") {
        // trend_discount
        wantLong =
          ema20[prevIdx] > ema50[prevIdx] &&
          closes[prevIdx] <= ema20[prevIdx] * 1.005 &&
          rsi14[prevIdx] >= 42 &&
          rsi14[prevIdx] <= 58;
        wantExitLong = closes[prevIdx] < ema50[prevIdx] || rsi14[prevIdx] > 72;

        wantShort =
          ema20[prevIdx] < ema50[prevIdx] &&
          closes[prevIdx] >= ema20[prevIdx] * 0.995 &&
          rsi14[prevIdx] >= 42 &&
          rsi14[prevIdx] <= 58;
        wantExitShort = closes[prevIdx] > ema50[prevIdx] || rsi14[prevIdx] < 28;
      } else if (strategy === "ict_fvg_sweep") {
        // Pure causal ICT: Sweep of 15-bar low/high + FVG created inside last 6 bars + Discount/Premium filter
        const lookRange = bars.slice(Math.max(0, prevIdx - 30), prevIdx + 1);
        const drHigh = Math.max(...lookRange.map((b) => b.high));
        const drLow = Math.min(...lookRange.map((b) => b.low));
        const eq50 = (drHigh + drLow) / 2;

        const sweepRef = bars.slice(Math.max(0, prevIdx - 18), Math.max(0, prevIdx - 3));
        const prev15Low = sweepRef.length ? Math.min(...sweepRef.map((b) => b.low)) : drLow;
        const prev15High = sweepRef.length ? Math.max(...sweepRef.map((b) => b.high)) : drHigh;
        const recent3 = bars.slice(Math.max(0, prevIdx - 2), prevIdx + 1);
        const bullSweep = recent3.some((b) => b.low < prev15Low && b.close > prev15Low);
        const bearSweep = recent3.some((b) => b.high > prev15High && b.close < prev15High);

        const hasBullFvg =
          prevIdx >= 3 &&
          (bars[prevIdx].low > bars[prevIdx - 2].high || bars[prevIdx - 1].low > bars[prevIdx - 3].high);
        const hasBearFvg =
          prevIdx >= 3 &&
          (bars[prevIdx].high < bars[prevIdx - 2].low || bars[prevIdx - 1].high < bars[prevIdx - 3].low);

        wantLong = (bullSweep || hasBullFvg) && closes[prevIdx] <= eq50 && bars[prevIdx].close > bars[prevIdx].open;
        wantExitLong = closes[prevIdx] > drHigh * 0.995;
        wantShort = (bearSweep || hasBearFvg) && closes[prevIdx] >= eq50 && bars[prevIdx].close < bars[prevIdx].open;
        wantExitShort = closes[prevIdx] < drLow * 1.005;
      } else if (strategy === "ict_ob_ote") {
        // Causal ICT Order Block / OTE (61.8% - 78.6% retracement inside 40-bar dealing range) + BOS displacement
        const drSlice = bars.slice(Math.max(0, prevIdx - 40), prevIdx + 1);
        const drHigh = Math.max(...drSlice.map((b) => b.high));
        const drLow = Math.min(...drSlice.map((b) => b.low));
        const span = Math.max(1e-9, drHigh - drLow);
        const posRatio = (closes[prevIdx] - drLow) / span;
        const prevPriorHigh = Math.max(...bars.slice(Math.max(0, prevIdx - 12), prevIdx).map((b) => b.high));
        const prevPriorLow = Math.min(...bars.slice(Math.max(0, prevIdx - 12), prevIdx).map((b) => b.low));
        const disp = Math.abs(bars[prevIdx].close - bars[prevIdx].open) >= (atr14[prevIdx] || 0) * 1.1;

        wantLong = posRatio >= 0.18 && posRatio <= 0.42 && bars[prevIdx].close > bars[prevIdx].open && (disp || closes[prevIdx] > prevPriorHigh * 0.992);
        wantExitLong = closes[prevIdx] < drLow;
        wantShort = posRatio >= 0.58 && posRatio <= 0.82 && bars[prevIdx].close < bars[prevIdx].open && (disp || closes[prevIdx] < prevPriorLow * 1.008);
        wantExitShort = closes[prevIdx] > drHigh;
      } else {
        // ict_combined: ICT Discount/Premium + FVG/Displacement fused with EMA20/EMA50 trend + RSI filter
        const drSlice = bars.slice(Math.max(0, prevIdx - 35), prevIdx + 1);
        const drHigh = Math.max(...drSlice.map((b) => b.high));
        const drLow = Math.min(...drSlice.map((b) => b.low));
        const eq50 = (drHigh + drLow) / 2;
        const hasBullFvg = prevIdx >= 2 && bars[prevIdx].low > bars[prevIdx - 2].high;
        const hasBearFvg = prevIdx >= 2 && bars[prevIdx].high < bars[prevIdx - 2].low;
        const bullDisp = bars[prevIdx].close > bars[prevIdx].open && bars[prevIdx].close - bars[prevIdx].open >= (atr14[prevIdx] || 0) * 0.9;
        const bearDisp = bars[prevIdx].close < bars[prevIdx].open && bars[prevIdx].open - bars[prevIdx].close >= (atr14[prevIdx] || 0) * 0.9;

        wantLong =
          ema20[prevIdx] > ema50[prevIdx] &&
          closes[prevIdx] <= eq50 * 1.01 &&
          rsi14[prevIdx] >= 38 &&
          rsi14[prevIdx] <= 62 &&
          (hasBullFvg || bullDisp);
        wantExitLong = closes[prevIdx] < ema50[prevIdx] && rsi14[prevIdx] < 40;

        wantShort =
          ema20[prevIdx] < ema50[prevIdx] &&
          closes[prevIdx] >= eq50 * 0.99 &&
          rsi14[prevIdx] >= 38 &&
          rsi14[prevIdx] <= 62 &&
          (hasBearFvg || bearDisp);
        wantExitShort = closes[prevIdx] > ema50[prevIdx] && rsi14[prevIdx] > 60;
      }
    }

    if (direction === "long") wantShort = false;
    if (direction === "short") wantLong = false;

    // 1. Check signal exit on bar open first (matches no-lookahead next-bar-open rule)
    if (pos) {
      if (pos.side === "LONG" && wantExitLong) {
        equity = closeActivePosition(pos, bar.open, bar.date, "SIGNAL");
        pos = null;
      } else if (pos.side === "SHORT" && wantExitShort) {
        equity = closeActivePosition(pos, bar.open, bar.date, "SIGNAL");
        pos = null;
      }
    }

    // 2. Open new position if flat and signal triggers
    let openedOnThisBar = false;
    if (!pos && signalReady) {
      if (wantLong) {
        pos = buildPosition("LONG", bar.open, bar.date, atr14[prevIdx] || bar.close * 0.02, equity);
        openedOnThisBar = Boolean(pos);
      } else if (wantShort) {
        pos = buildPosition("SHORT", bar.open, bar.date, atr14[prevIdx] || bar.close * 0.02, equity);
        openedOnThisBar = Boolean(pos);
      }
    }

    // 3. Evaluate intra-bar SL/TP brackets conservatively (SL checked first if both hit same bar)
    if (pos) {
      if (pos.side === "LONG") {
        if (pos.slPrice !== null && bar.low <= pos.slPrice) {
          const fill = !openedOnThisBar && bar.open < pos.slPrice ? bar.open : pos.slPrice;
          equity = closeActivePosition(pos, fill, bar.date, "STOP_LOSS");
          pos = null;
        } else if (pos.tpPrice !== null && bar.high >= pos.tpPrice) {
          const fill = !openedOnThisBar && bar.open > pos.tpPrice ? bar.open : pos.tpPrice;
          equity = closeActivePosition(pos, fill, bar.date, "TAKE_PROFIT");
          pos = null;
        }
      } else {
        if (pos.slPrice !== null && bar.high >= pos.slPrice) {
          const fill = !openedOnThisBar && bar.open > pos.slPrice ? bar.open : pos.slPrice;
          equity = closeActivePosition(pos, fill, bar.date, "STOP_LOSS");
          pos = null;
        } else if (pos.tpPrice !== null && bar.low <= pos.tpPrice) {
          const fill = !openedOnThisBar && bar.open < pos.tpPrice ? bar.open : pos.tpPrice;
          equity = closeActivePosition(pos, fill, bar.date, "TAKE_PROFIT");
          pos = null;
        }
      }
    }

    let markEquity = equity;
    if (pos) {
      const unrealized =
        pos.side === "LONG"
          ? (bar.close - pos.entryPrice) * pos.units
          : (pos.entryPrice - bar.close) * pos.units;
      markEquity = Math.max(0, pos.allocatedCapital + unrealized - pos.entryFee);
    }

    const bench = initialCapital * (bar.close / firstClose);
    equitySeries.push(markEquity);
    equityCurve.push({
      date: bar.date,
      equity: Number(markEquity.toFixed(2)),
      benchmark: Number(bench.toFixed(2)),
    });
  }

  // Close open position at final close for reporting
  if (pos) {
    const lastBar = bars[bars.length - 1];
    equity = closeActivePosition(pos, lastBar.close, lastBar.date, "END_OF_TEST");
    pos = null;
    if (equityCurve.length > 0) {
      equityCurve[equityCurve.length - 1].equity = Number(equity.toFixed(2));
      equitySeries[equitySeries.length - 1] = equity;
    }
  }

  const finalValue = equitySeries.length > 0 ? equitySeries[equitySeries.length - 1] : initialCapital;
  const totalReturn = (finalValue - initialCapital) / initialCapital;
  const benchmarkReturn = (bars[bars.length - 1].close - firstClose) / firstClose;

  let peak = initialCapital;
  let maxDd = 0;
  for (const eq of equitySeries) {
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? (eq - peak) / peak : 0;
    if (dd < maxDd) maxDd = dd;
  }

  const rets: number[] = [];
  for (let i = 1; i < equitySeries.length; i++) {
    const prev = equitySeries[i - 1];
    if (prev > 0) rets.push((equitySeries[i] - prev) / prev);
  }
  const meanRet = rets.length > 0 ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdRet =
    rets.length > 1
      ? Math.sqrt(rets.reduce((s, r) => s + (r - meanRet) ** 2, 0) / (rets.length - 1))
      : 0;
  const annFactor = barsPerYear(timeframe, isCrypto);
  const sharpe = stdRet > 0 ? (meanRet / stdRet) * Math.sqrt(annFactor) : 0;

  const years = Math.max(0.05, bars.length / annFactor);
  const annualReturn = Math.pow(Math.max(0.01, 1 + totalReturn), 1 / years) - 1;

  const winningTrades = tradeLog.filter((t) => t.pnl > 0);
  const losingTrades = tradeLog.filter((t) => t.pnl < 0);
  const grossProfit = winningTrades.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losingTrades.reduce((s, t) => s + t.pnl, 0));
  const profitFactor =
    grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 99 : 0;
  const winRate = tradeLog.length > 0 ? winningTrades.length / tradeLog.length : 0;
  const avgWinPct =
    winningTrades.length > 0
      ? winningTrades.reduce((s, t) => s + t.return_pct, 0) / winningTrades.length
      : 0;
  const avgLossPct =
    losingTrades.length > 0
      ? losingTrades.reduce((s, t) => s + t.return_pct, 0) / losingTrades.length
      : 0;
  const avgRrAchieved =
    avgLossPct < 0 && avgWinPct > 0 ? Number((avgWinPct / Math.abs(avgLossPct)).toFixed(2)) : 0;
  const setupFrequencyPct = Number(((tradeLog.length / Math.max(1, bars.length)) * 100).toFixed(2));
  const falsePositiveRate =
    tradeLog.length > 0 ? Number((falsePositives / tradeLog.length).toFixed(3)) : 0;

  return {
    config: {
      fee_bps: Number((feeRate * 10000).toFixed(1)),
      slippage_bps: slippageBps,
      stop_loss_atr: stopLossAtrMult,
      take_profit_rr: takeProfitRR,
    },
    metrics: {
      initial_capital: initialCapital,
      final_value: Number(finalValue.toFixed(2)),
      total_return: Number(totalReturn.toFixed(4)),
      benchmark_return: Number(benchmarkReturn.toFixed(4)),
      annual_return: Number(annualReturn.toFixed(4)),
      max_drawdown: Number(maxDd.toFixed(4)),
      sharpe: Number(sharpe.toFixed(2)),
      win_rate: Number(winRate.toFixed(3)),
      profit_factor: profitFactor,
      trade_count: tradeLog.length,
      long_trades: tradeLog.filter((t) => t.side === "LONG").length,
      short_trades: tradeLog.filter((t) => t.side === "SHORT").length,
      avg_win_pct: Number(avgWinPct.toFixed(2)),
      avg_loss_pct: Number(avgLossPct.toFixed(2)),
      avg_rr_achieved: avgRrAchieved,
      setup_frequency_pct: setupFrequencyPct,
      false_positives: falsePositives,
      false_positive_rate: falsePositiveRate,
      total_costs_usd: Number(totalCostsUsd.toFixed(2)),
    },
    backtest_only_notice: "Historical backtest simulation only — isolated from live and paper wallet performance.",
    equity_curve: equityCurve,
    trade_log: tradeLog,
  };
}

export async function runLiveBacktest(params: {
  symbol: string;
  timeframe: string;
  strategy: StrategyId;
  initialCapital?: number;
  bars?: number;
  direction?: BacktestDirection;
  stopLossAtrMult?: number;
  takeProfitRR?: number;
  slippageBps?: number;
}): Promise<BacktestOutput> {
  const requestedBars = Math.min(Math.max(Number(params.bars) || 750, 120), 1500);
  const market = await fetchMarketOHLCV(params.symbol, params.timeframe, requestedBars);
  if (market.bars.length < 60) {
    throw new Error(
      `Not enough bars (${market.bars.length}) for ${market.instrument.display} ${market.timeframe}`
    );
  }
  const direction: BacktestDirection = params.direction ?? "both";
  const sim = runSimulation(market.bars, params.strategy, market.timeframe, {
    initialCapital: params.initialCapital ?? 10000,
    direction,
    stopLossAtrMult: params.stopLossAtrMult,
    takeProfitRR: params.takeProfitRR,
    slippageBps: params.slippageBps,
    isCrypto: market.instrument.assetClass === "crypto",
  });
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return {
    run_id: `run_${stamp}`,
    symbol: market.instrument.display,
    timeframe: market.timeframe,
    source: market.source,
    strategy: params.strategy,
    direction,
    bars_tested: market.bars.length,
    start_date: market.bars[0].date,
    end_date: market.bars[market.bars.length - 1].date,
    ...sim,
  };
}

export async function compareStrategiesOnLiveMarket(params: {
  symbol: string;
  timeframe: string;
  initialCapital?: number;
  bars?: number;
  direction?: BacktestDirection;
  stopLossAtrMult?: number;
  takeProfitRR?: number;
  slippageBps?: number;
}): Promise<StrategyComparisonOutput> {
  const requestedBars = Math.min(Math.max(Number(params.bars) || 750, 120), 1500);
  const market = await fetchMarketOHLCV(params.symbol, params.timeframe, requestedBars);
  if (market.bars.length < 60) {
    throw new Error(
      `Not enough bars (${market.bars.length}) for ${market.instrument.display} ${market.timeframe}`
    );
  }

  const simOpts: SimulationOptions = {
    initialCapital: params.initialCapital ?? 10000,
    direction: params.direction ?? "both",
    stopLossAtrMult: params.stopLossAtrMult,
    takeProfitRR: params.takeProfitRR,
    slippageBps: params.slippageBps,
    isCrypto: market.instrument.assetClass === "crypto",
  };

  const candidates: Array<{
    category: StrategyComparisonRow["category"];
    strategy: StrategyId;
    label: string;
  }> = [
    { category: "ICT Only", strategy: "ict_fvg_sweep", label: "ICT Liquidity Sweep + FVG" },
    { category: "Traditional Only", strategy: "ema_crossover", label: "EMA 20 / 50 Crossover" },
    {
      category: "Combined (ICT + Traditional)",
      strategy: "ict_combined",
      label: "Combined ICT + EMA/RSI Confluence",
    },
  ];

  const rows: StrategyComparisonRow[] = candidates.map((c) => {
    const out = runSimulation(market.bars, c.strategy, market.timeframe, simOpts);
    return {
      category: c.category,
      strategy: c.strategy,
      label: c.label,
      metrics: out.metrics,
    };
  });

  const bestByReturn = rows
    .slice()
    .sort((a, b) => b.metrics.total_return - a.metrics.total_return)[0].strategy;
  const bestByProfitFactor = rows
    .slice()
    .sort((a, b) => b.metrics.profit_factor - a.metrics.profit_factor)[0].strategy;

  return {
    symbol: market.instrument.display,
    timeframe: market.timeframe,
    source: market.source,
    bars_tested: market.bars.length,
    start_date: market.bars[0].date,
    end_date: market.bars[market.bars.length - 1].date,
    backtest_only_notice:
      "Comparison run strictly on historical OHLCV with spread/slippage/fee costs and zero lookahead bias. Separate from live & paper wallet performance.",
    rows,
    bestByReturn,
    bestByProfitFactor,
  };
}
