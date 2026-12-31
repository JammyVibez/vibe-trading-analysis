import {
  atrAt, barMinutesOf, detectSessionOpen, rangeIsTradeable, roundToPip, sessionRange,
  sessionStartMinute, targetClearsCost, utcDateKey, utcMinuteOfDay,
  type StrategyContext, type StrategyDefinition, type StrategySignal,
} from "./types.js";

const RANGE_MINUTES = 30;
/** Only trade the first hours of the session; later breakouts are usually exhausted moves. */
const ENTRY_WINDOW_MINUTES = 240;

/**
 * Opening range breakout: the first 30 minutes after the cash/session open define the day's
 * balance. A close outside that range, while the range is still tight relative to ATR, is the
 * classic continuation trigger. Stop sits on the other side of the range, target is 2R.
 */
export const openingRangeBreakout: StrategyDefinition = {
  id: "opening_range_breakout",
  name: "Opening range breakout",
  premise:
    "The first 30 minutes of the session set the day's balance. A close outside that range while the range is still small relative to ATR tends to continue.",
  assetClasses: ["forex", "index", "commodity", "crypto"],
  timeframes: ["5m", "15m"],

  evaluate(ctx: StrategyContext): StrategySignal | null {
    const { bars, index, instrument } = ctx;
    if (index < 30) return null;

    const barMinutes = barMinutesOf(ctx.timeframe);
    // Prefer the session the feed actually trades; fall back to the clock anchor for 24-hour series.
    const detected = detectSessionOpen(bars, index, barMinutes);
    const startMinute = detected?.minute ?? sessionStartMinute(instrument);
    const range = sessionRange(bars, index, startMinute, RANGE_MINUTES, barMinutes);
    if (!range) return null;

    const minute = utcMinuteOfDay(bars[index].time);
    if (minute < startMinute + RANGE_MINUTES || minute > startMinute + ENTRY_WINDOW_MINUTES) return null;

    // Volatility before the breakout, not including it: the break bar's expansion would otherwise
    // disqualify the very setup it just created.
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
    // A stop several times the range means the entry chased the move; that is no longer this setup.
    if (risk > rangeSize * 2.5) return null;
    // Measured move: project the range height from the break, the standard target for this setup.
    const takeProfit = direction === "BUY" ? entry + rangeSize : entry - rangeSize;
    if (!targetClearsCost(entry, takeProfit, ctx.costBps ?? 7)) return null;

    return {
      strategyId: "opening_range_breakout",
      symbol: instrument.display,
      direction,
      entryType: "market",
      entry,
      stopLoss: roundToPip(stopLoss, instrument.display),
      takeProfit: roundToPip(takeProfit, instrument.display),
      validForBars: 2,
      dedupeKey: `orb|${instrument.display}|${utcDateKey(bar.time)}`,
      reason: `${direction === "BUY" ? "Bullish" : "Bearish"} break of the ${RANGE_MINUTES}m opening range (${roundToPip(range.low, instrument.display)}–${roundToPip(range.high, instrument.display)}), range ${(rangeSize / (atr * Math.sqrt(range.bars))).toFixed(2)}x expected.`,
      riskRewardRatio: Number((Math.abs(takeProfit - entry) / risk).toFixed(2)),
      meta: {
        rangeHigh: roundToPip(range.high, instrument.display),
        rangeLow: roundToPip(range.low, instrument.display),
        rangeAtr: Number((rangeSize / (atr * Math.sqrt(range.bars))).toFixed(2)),
        atr: Number(atr.toFixed(6)),
      },
    };
  },
};
