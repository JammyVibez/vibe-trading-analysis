import {
  atrAt, barMinutesOf, rangeIsTradeable, roundToPip, sessionRange, targetClearsCost,
  utcDateKey, utcMinuteOfDay,
  type StrategyContext, type StrategyDefinition, type StrategySignal,
} from "./types.js";

const ASIA_START_MINUTE = 0;
const ASIA_RANGE_MINUTES = 7 * 60; // 00:00–07:00 UTC
const LONDON_OPEN_MINUTE = 7 * 60;
const LONDON_CLOSE_MINUTE = 12 * 60;

/**
 * Session breakout: the Asian session compresses volatility into a range, and the London open
 * expands it. A close outside the Asian range during the London morning is the expansion leg.
 * Stops sit at the other side of the range, capped at 1 ATR so the trade stays session-sized.
 */
export const sessionBreakout: StrategyDefinition = {
  id: "session_breakout",
  name: "Session breakout (Asian range → London)",
  premise:
    "The Asian range is a volatility compression. London's open expands it, and a close outside that range during the London morning tends to run.",
  assetClasses: ["forex", "commodity", "crypto"],
  timeframes: ["15m", "5m", "30m"],

  evaluate(ctx: StrategyContext): StrategySignal | null {
    const { bars, index, instrument } = ctx;
    if (index < 60) return null;

    const minute = utcMinuteOfDay(bars[index].time);
    if (minute < LONDON_OPEN_MINUTE || minute > LONDON_CLOSE_MINUTE) return null;

    const range = sessionRange(bars, index, ASIA_START_MINUTE, ASIA_RANGE_MINUTES, barMinutesOf(ctx.timeframe));
    if (!range || range.bars < 4) return null;

    // Measure volatility from before the range window: bars inside the range would normalise the
    // test against themselves and any range would look acceptable.
    if (range.firstIndex < 16) return null;
    const atr = atrAt(bars, range.firstIndex - 1, 100);
    const rangeSize = range.high - range.low;
    if (!rangeIsTradeable(rangeSize, atr, range.bars)) return null;

    const bar = bars[index];
    const prev = bars[index - 1];
    const brokeUp = bar.close > range.high && prev.close <= range.high;
    const brokeDown = bar.close < range.low && prev.close >= range.low;
    if (!brokeUp && !brokeDown) return null;

    const direction: "BUY" | "SELL" = brokeUp ? "BUY" : "SELL";
    const entry = roundToPip(bar.close, instrument.display);
    const stopLoss = direction === "BUY" ? range.low : range.high;
    const risk = Math.abs(entry - stopLoss);
    if (risk <= 0) return null;
    // Chasing a break that has already travelled far from the range doubles the risk for the same target.
    if (risk > rangeSize * 2.5) return null;

    const takeProfit = direction === "BUY" ? entry + rangeSize : entry - rangeSize;
    if (!targetClearsCost(entry, takeProfit, ctx.costBps ?? 7)) return null;

    return {
      strategyId: "session_breakout",
      symbol: instrument.display,
      direction,
      entryType: "market",
      entry,
      stopLoss: roundToPip(stopLoss, instrument.display),
      takeProfit: roundToPip(takeProfit, instrument.display),
      validForBars: 2,
      dedupeKey: `session_breakout|${instrument.display}|${utcDateKey(bar.time)}`,
      reason: `${direction === "BUY" ? "Bullish" : "Bearish"} break of the Asian range (${roundToPip(range.low, instrument.display)}–${roundToPip(range.high, instrument.display)}) at the London open, range ${(rangeSize / (atr * Math.sqrt(range.bars))).toFixed(2)}x expected.`,
      riskRewardRatio: Number((rangeSize / risk).toFixed(2)),
      meta: {
        asianHigh: roundToPip(range.high, instrument.display),
        asianLow: roundToPip(range.low, instrument.display),
        rangeAtr: Number((rangeSize / (atr * Math.sqrt(range.bars))).toFixed(2)),
      },
    };
  },
};
