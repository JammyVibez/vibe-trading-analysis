import {
  atrAt, emaAt, roundToPip, targetClearsCost, utcDateKey, utcMinuteOfDay,
  type StrategyContext, type StrategyDefinition, type StrategySignal,
} from "./types.js";

const PULLBACK_ATR = 0.25;
/** Only trade while London or New York is open; thin hours produce false pullbacks. */
const SESSION_START_MINUTE = 7 * 60;
const SESSION_END_MINUTE = 21 * 60;

/**
 * Trend pullback: when the fast/mid/slow EMAs are stacked and the regime is trending, a pullback
 * that touches the fast EMA and closes back in the trend direction is a continuation entry with a
 * tight, structure-based stop. Trend definition comes from the EMAs, not from pattern labels.
 */
export const trendPullback: StrategyDefinition = {
  id: "trend_pullback",
  name: "Trend pullback (EMA stack)",
  premise:
    "When EMA20 > EMA50 > EMA200 and price is above all three, pullbacks to EMA20 that close green resume the trend. Mirrored for downtrends.",
  assetClasses: ["forex", "index", "commodity", "crypto"],
  timeframes: ["15m", "1h", "5m"],

  evaluate(ctx: StrategyContext): StrategySignal | null {
    const { bars, index, instrument } = ctx;
    if (index < 210) return null;

    const minute = utcMinuteOfDay(bars[index].time);
    if (minute < SESSION_START_MINUTE || minute > SESSION_END_MINUTE) return null;

    const bar = bars[index];
    const prev = bars[index - 1];
    const ema20 = emaAt(bars, index, 20);
    const ema50 = emaAt(bars, index, 50);
    const ema200 = emaAt(bars, index, 200);
    const atr = atrAt(bars, index - 1);

    const upStack = ema20 > ema50 && ema50 > ema200 && bar.close > ema200;
    const downStack = ema20 < ema50 && ema50 < ema200 && bar.close < ema200;
    if (!upStack && !downStack) return null;

    // The pullback has to have happened: the bar wicks into the fast EMA and closes back out of it.
    const touchedFast = upStack ? bar.low <= ema20 + atr * PULLBACK_ATR : bar.high >= ema20 - atr * PULLBACK_ATR;
    const rejected = upStack
      ? bar.close > ema20 && bar.close > bar.open && bar.close >= prev.close
      : bar.close < ema20 && bar.close < bar.open && bar.close <= prev.close;
    if (!touchedFast || !rejected) return null;

    // A pullback that runs deeper than the mid EMA is a reversal in progress, not a continuation.
    if (upStack && bar.low < ema50) return null;
    if (downStack && bar.high > ema50) return null;

    const direction: "BUY" | "SELL" = upStack ? "BUY" : "SELL";
    const entry = roundToPip(bar.close, instrument.display);
    const structureStop = direction === "BUY" ? bar.low - atr * 0.35 : bar.high + atr * 0.35;
    const atrStop = direction === "BUY" ? entry - atr * 1.5 : entry + atr * 1.5;
    const stopLoss = direction === "BUY" ? Math.max(structureStop, atrStop) : Math.min(structureStop, atrStop);
    const risk = Math.abs(entry - stopLoss);
    if (risk <= 0) return null;

    const takeProfit = direction === "BUY" ? entry + risk * 2 : entry - risk * 2;
    if (!targetClearsCost(entry, takeProfit, ctx.costBps ?? 7)) return null;

    return {
      strategyId: "trend_pullback",
      symbol: instrument.display,
      direction,
      entryType: "market",
      entry,
      stopLoss: roundToPip(stopLoss, instrument.display),
      takeProfit: roundToPip(takeProfit, instrument.display),
      validForBars: 2,
      dedupeKey: `trend_pullback|${instrument.display}|${utcDateKey(bar.time)}|${Math.floor(index / 4)}`,
      reason: `${direction === "BUY" ? "Bullish" : "Bearish"} EMA stack (20/50/200), pullback to EMA20 rejected, stop ${(risk / atr).toFixed(2)} ATR.`,
      riskRewardRatio: 2,
      meta: {
        ema20: roundToPip(ema20, instrument.display),
        ema50: roundToPip(ema50, instrument.display),
        ema200: roundToPip(ema200, instrument.display),
        riskAtr: Number((risk / atr).toFixed(2)),
      },
    };
  },
};
