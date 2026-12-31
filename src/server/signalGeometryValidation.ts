/**
 * Geometry gate for proposed signals.
 *
 * Signals are only actionable if their levels are anchored to the price that is
 * actually trading right now. An entry zone far from spot never fills, so the
 * setup silently sits in "awaiting confirmation" until it expires — which is
 * exactly the failure this module refuses to publish.
 *
 * Pure and network-free: callers pass the live price they already hold.
 */
import { parseEntryZone, parsePriceValue } from "./signalLifecycle.js";

export type GeometryStatus = "valid" | "unverified" | "invalid";

export interface SignalGeometryInput {
  direction: "BUY" | "SELL" | "NO TRADE";
  entryZone?: string | null;
  stopLoss?: string | number | null;
  takeProfit1?: string | number | null;
  /** Live spot at proposal time. Null means "cannot verify", not "fine". */
  livePrice?: number | null;
  timeframe?: string | null;
  /** Overrides the timeframe-derived maximum entry distance. */
  maxEntryDistanceBps?: number;
}

export interface SignalGeometryMetrics {
  entryLow: number | null;
  entryHigh: number | null;
  entryMidpoint: number | null;
  livePrice: number | null;
  entryDistanceBps: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  riskDistanceBps: number | null;
  rewardDistanceBps: number | null;
  riskRewardRatio: number | null;
}

export interface SignalGeometryResult {
  status: GeometryStatus;
  errors: string[];
  warnings: string[];
  metrics: SignalGeometryMetrics;
}

/**
 * How far from spot an entry zone may sit and still be a realistic fill inside
 * one validity window. Derived from typical ATR expansion per timeframe, not
 * from a wish for tighter levels.
 */
const MAX_ENTRY_DISTANCE_BPS: Record<string, number> = {
  "1m": 60,
  "5m": 120,
  "15m": 180,
  "30m": 220,
  "1h": 300,
  "4h": 450,
  "1d": 800,
  "1w": 1500,
};

export function maxEntryDistanceBpsFor(timeframe?: string | null): number {
  const key = String(timeframe ?? "").trim().toLowerCase();
  return MAX_ENTRY_DISTANCE_BPS[key] ?? 300;
}

const bpsBetween = (a: number, b: number): number => (Math.abs(a - b) / b) * 10_000;

const round = (value: number, digits = 2): number => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

export function validateSignalGeometry(input: SignalGeometryInput): SignalGeometryResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const zone = parseEntryZone(input.entryZone ?? null);
  const stop = parsePriceValue(input.stopLoss ?? null);
  const tp1 = parsePriceValue(input.takeProfit1 ?? null);
  const live = typeof input.livePrice === "number" && Number.isFinite(input.livePrice) && input.livePrice > 0
    ? input.livePrice
    : null;
  const entryMidpoint = zone ? zone.midpoint : null;

  const metrics: SignalGeometryMetrics = {
    entryLow: zone?.low ?? null,
    entryHigh: zone?.high ?? null,
    entryMidpoint,
    livePrice: live,
    entryDistanceBps: entryMidpoint !== null && live !== null ? round(bpsBetween(entryMidpoint, live)) : null,
    stopLoss: stop,
    takeProfit1: tp1,
    riskDistanceBps: stop !== null && entryMidpoint !== null ? round(bpsBetween(stop, entryMidpoint)) : null,
    rewardDistanceBps: tp1 !== null && entryMidpoint !== null ? round(bpsBetween(tp1, entryMidpoint)) : null,
    riskRewardRatio:
      stop !== null && tp1 !== null && entryMidpoint !== null && Math.abs(entryMidpoint - stop) > 0
        ? round(Math.abs(tp1 - entryMidpoint) / Math.abs(entryMidpoint - stop))
        : null,
  };

  if (input.direction === "NO TRADE") {
    return { status: "valid", errors, warnings, metrics };
  }

  if (!zone) {
    errors.push("Entry zone is missing or unreadable — no price levels to trade against.");
  }
  if (!stop) errors.push("Stop loss is missing or unreadable.");
  if (!tp1) errors.push("Take profit 1 is missing or unreadable.");

  if (live === null) {
    warnings.push(
      "Live price unavailable at validation time — geometry could not be anchored to spot."
    );
    return { status: errors.length > 0 ? "invalid" : "unverified", errors, warnings, metrics };
  }

  if (zone && entryMidpoint !== null) {
    // A zone more than 50% away from spot belongs to a different price regime
    // (stale snapshot, wrong instrument, or wrong contract multiplier).
    const scaleRatio = entryMidpoint / live;
    if (scaleRatio < 2 / 3 || scaleRatio > 1.5) {
      errors.push(
        `Price scale mismatch: entry midpoint ${entryMidpoint} vs live ${live} (${round(scaleRatio, 3)}x) — levels belong to a different price regime or instrument.`
      );
    }

    const limit = input.maxEntryDistanceBps ?? maxEntryDistanceBpsFor(input.timeframe);
    const distanceBps = metrics.entryDistanceBps ?? 0;
    if (distanceBps > limit) {
      errors.push(
        `Entry zone is ${round(distanceBps)}bps from live price ${live} (limit ${limit}bps for ${input.timeframe ?? "this timeframe"}) — price is unlikely to reach it inside one validity window.`
      );
    }

    if (input.direction === "BUY") {
      if (stop !== null && stop >= zone.low) {
        errors.push(`Stop ${stop} is not below the BUY entry zone (${zone.low}–${zone.high}).`);
      }
      if (tp1 !== null && tp1 <= zone.high) {
        errors.push(`TP1 ${tp1} is not above the BUY entry zone (${zone.low}–${zone.high}).`);
      }
      if (tp1 !== null && live >= tp1) {
        errors.push(`Live price ${live} is already beyond TP1 ${tp1} — the setup is stale at publication.`);
      }
      if (stop !== null && live <= stop) {
        errors.push(`Live price ${live} is already beyond the stop ${stop} — the setup is invalidated.`);
      }
    } else {
      if (stop !== null && stop <= zone.high) {
        errors.push(`Stop ${stop} is not above the SELL entry zone (${zone.low}–${zone.high}).`);
      }
      if (tp1 !== null && tp1 >= zone.low) {
        errors.push(`TP1 ${tp1} is not below the SELL entry zone (${zone.low}–${zone.high}).`);
      }
      if (tp1 !== null && live <= tp1) {
        errors.push(`Live price ${live} is already beyond TP1 ${tp1} — the setup is stale at publication.`);
      }
      if (stop !== null && live >= stop) {
        errors.push(`Live price ${live} is already beyond the stop ${stop} — the setup is invalidated.`);
      }
    }
  }

  if (metrics.riskRewardRatio !== null && metrics.riskRewardRatio < 1) {
    warnings.push(`Reward-to-risk is only ${metrics.riskRewardRatio}:1 at TP1.`);
  }

  return { status: errors.length > 0 ? "invalid" : "valid", errors, warnings, metrics };
}
