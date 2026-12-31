import type { OHLCVBar, NormalizedInstrument } from "../marketData.js";

export type StrategyId =
  | "opening_range_breakout"
  | "session_breakout"
  | "trend_pullback"
  | "pairs_relative_value";

export type StrategyAssetClass = NormalizedInstrument["assetClass"];

export interface StrategySignal {
  strategyId: StrategyId;
  symbol: string;
  direction: "BUY" | "SELL";
  /** "market" fills on the next bar open, "stop" fills when price trades through `entry`. */
  entryType: "market" | "stop";
  entry: number;
  stopLoss: number;
  takeProfit: number;
  /** Bars after which an unfilled stop entry is cancelled. */
  validForBars: number;
  /** Signals sharing a key cannot both be traded (one per session, per day). */
  dedupeKey: string;
  reason: string;
  riskRewardRatio: number;
  meta?: Record<string, number | string | null>;
}

export interface StrategyContext {
  instrument: NormalizedInstrument;
  bars: OHLCVBar[];
  /** Index of the last closed bar. Rules must never read past this. */
  index: number;
  timeframe: string;
  /** Round-trip cost in basis points (spread + commission + slippage). */
  costBps?: number;
}

/**
 * A setup whose profit target is not several times the round-trip cost cannot be traded, however
 * good the chart looks. This is the filter that separates "works on paper" from "works after spread".
 */
export function targetClearsCost(entry: number, target: number, costBps: number, multiple = 3): boolean {
  if (!(entry > 0) || costBps <= 0) return true;
  const cost = (entry * costBps) / 10_000;
  return Math.abs(target - entry) >= cost * multiple;
}

export function barMinutesOf(timeframe: string): number {
  const m = /^(\d+)([mhd])$/i.exec(timeframe.trim());
  if (!m) return 5;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  return unit === "m" ? n : unit === "h" ? n * 60 : n * 1440;
}

/**
 * Is a session range plausible as a compression base?
 *
 * A random walk spanning `bars` bars produces a range of roughly ATR * sqrt(bars), so the test has
 * to be expressed against that, not against raw ATR. A range far larger than that is an exhausted
 * move with no room left; a range far smaller carries no information.
 */
export function rangeIsTradeable(
  rangeSize: number,
  atr: number,
  bars: number,
  maxMultiple = 2.2,
  minMultiple = 0.5
): boolean {
  if (!(rangeSize > 0) || !(atr > 0) || bars < 2) return false;
  const expected = atr * Math.sqrt(bars);
  const ratio = rangeSize / expected;
  return ratio <= maxMultiple && ratio >= minMultiple;
}

export interface StrategyDefinition {
  id: StrategyId;
  name: string;
  premise: string;
  assetClasses: StrategyAssetClass[];
  timeframes: string[];
  evaluate(ctx: StrategyContext): StrategySignal | null;
}

export const FOREX_MAJORS = [
  "EUR-USD",
  "GBP-USD",
  "USD-JPY",
  "USD-CHF",
  "USD-CAD",
  "AUD-USD",
  "NZD-USD",
] as const;

export function pipSizeFor(symbol: string): number {
  const s = symbol.toUpperCase();
  if (s.includes("JPY")) return 0.01;
  if (s.startsWith("XAU") || s.startsWith("XAG")) return 0.01;
  if (s.startsWith("BTC") || s.startsWith("ETH")) return 1;
  if (s.includes("NAS") || s.includes("US30") || s.includes("SPX") || s.includes("GER")) return 1;
  if (s.startsWith("USOIL") || s.startsWith("UKOIL")) return 0.01;
  return 0.0001;
}

export function roundToPip(price: number, symbol: string): number {
  const pip = pipSizeFor(symbol);
  const decimals = pip >= 1 ? 2 : Math.max(2, Math.round(-Math.log10(pip)) + 1);
  return Number(price.toFixed(decimals));
}

/** Average true range over the `period` bars ending at `index` (inclusive). */
export function atrAt(bars: OHLCVBar[], index: number, period = 14): number {
  if (index < 1) return bars[Math.max(0, index)]?.close * 0.001 || 0.0001;
  const start = Math.max(1, index - period + 1);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= index; i++) {
    const tr = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - bars[i - 1].close),
      Math.abs(bars[i].low - bars[i - 1].close)
    );
    sum += tr;
    count += 1;
  }
  const value = count > 0 ? sum / count : bars[index].close * 0.001;
  // A dead or missing feed can produce a near-zero ATR; that would place stops inside the noise.
  return Math.max(value, bars[index].close * 0.0004);
}

export function emaAt(bars: OHLCVBar[], index: number, period: number): number {
  const start = Math.max(0, index - period * 4);
  const k = 2 / (period + 1);
  let ema = bars[start].close;
  for (let i = start + 1; i <= index; i++) ema = bars[i].close * k + ema * (1 - k);
  return ema;
}

export function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * First bar of the current trading session, found by locating the overnight/weekend gap rather than
 * assuming a clock time. Exchange hours shift with daylight saving, so a hardcoded hour is wrong for
 * half the year; a gap in the series is not.
 */
export function detectSessionOpen(
  bars: OHLCVBar[],
  index: number,
  barMinutes: number
): { firstIndex: number; minute: number } | null {
  const maxGapMs = barMinutes * 60_000 * 1.5;
  let i = index;
  while (i > 0 && bars[i].time - bars[i - 1].time <= maxGapMs) i -= 1;
  if (i === 0) return null;
  return { firstIndex: i, minute: utcMinuteOfDay(bars[i].time) };
}

/** London open anchors FX and metals; indices use the cash open; crypto uses 00:00 UTC. */
export function sessionStartMinute(instrument: NormalizedInstrument): number {
  if (instrument.assetClass === "index") return 13 * 60 + 30;
  if (instrument.assetClass === "crypto") return 0;
  return 7 * 60;
}

export function utcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function utcMinuteOfDay(ms: number): number {
  const d = new Date(ms);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * High/low of the completed bars inside [startMinute, startMinute + lengthMinutes) of the
 * current UTC day. Returns null when that window has not finished yet.
 */
export function sessionRange(
  bars: OHLCVBar[],
  index: number,
  startMinute: number,
  lengthMinutes: number,
  barMinutes = 5
): { high: number; low: number; bars: number; firstIndex: number } | null {
  const endMinute = utcMinuteOfDay(bars[index].time) + barMinutes;
  if (endMinute < startMinute + lengthMinutes) return null;
  const day = utcDateKey(bars[index].time);
  const expectedBars = Math.floor(lengthMinutes / Math.max(1, barMinutes));
  let high = -Infinity;
  let low = Infinity;
  let count = 0;
  let firstIndex = -1;
  for (let i = index; i >= 0; i--) {
    if (utcDateKey(bars[i].time) !== day) break;
    const minute = utcMinuteOfDay(bars[i].time);
    if (minute >= startMinute && minute < startMinute + lengthMinutes) {
      high = Math.max(high, bars[i].high);
      low = Math.min(low, bars[i].low);
      count += 1;
      firstIndex = i;
    }
  }
  // A partially available window is not a range, it is a gap in the feed.
  if (count < Math.max(2, Math.floor(expectedBars * 0.8))) return null;
  if (!Number.isFinite(high) || !Number.isFinite(low) || firstIndex < 0) return null;
  return { high, low, bars: count, firstIndex };
}
