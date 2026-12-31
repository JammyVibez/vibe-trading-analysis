/**
 * Scalp trade quality gate.
 *
 * Geometry validation answers "can this fill?". This module answers the next
 * question a scalper actually cares about: "is this worth taking right now?".
 * A 12-pip target during the Asian session with a 2-pip spread is geometrically
 * valid and still a losing trade, so the four costs that erode scalps are
 * checked explicitly: session liquidity, spread, target size against ATR, and
 * how far price has already run from the entry.
 *
 * Pure and network-free: every market input is passed in by the caller.
 */
import { parseEntryZone, parsePriceValue } from "./signalLifecycle.js";

export type ScalpAssetClass = "crypto" | "forex" | "commodity" | "index" | "bond" | "equity";
export type ScalpGrade = "A" | "B" | "C" | "reject";

export interface ScalpQualityInput {
  symbol: string;
  assetClass?: ScalpAssetClass | null;
  timeframe?: string | null;
  direction: "BUY" | "SELL" | "NO TRADE";
  entryZone?: string | null;
  stopLoss?: string | number | null;
  takeProfit1?: string | number | null;
  livePrice?: number | null;
  /** Round-trip cost in bps of price, from the venue order book. */
  spreadBps?: number | null;
  /** Average true range of the traded timeframe, in price units. */
  atr?: number | null;
  now?: Date;
  /** Directions of signals already live on this instrument. */
  activeDirections?: ("BUY" | "SELL")[];
}

export interface ScalpQualityMetrics {
  session: "london_newyork_overlap" | "london" | "newyork" | "asia" | "off_hours";
  sessionMultiplier: number;
  spreadBps: number | null;
  rewardDistanceBps: number | null;
  spreadMultipleOfReward: number | null;
  rewardAtrMultiple: number | null;
  riskAtrMultiple: number | null;
  chaseAtrMultiple: number | null;
  riskRewardRatio: number | null;
}

export interface ScalpQualityResult {
  allowed: boolean;
  grade: ScalpGrade;
  /** Confidence multiplier in [0, 1] applied to the published confidence. */
  scoreMultiplier: number;
  reasons: string[];
  warnings: string[];
  metrics: ScalpQualityMetrics;
}

// Mirrors the deterministic scalping engine's own limits (shortTermEngine:
// cost drag <= 25%, target band 1.0-3.5x ATR) so the AI path and the
// deterministic path cannot disagree about what a viable scalp is.
const MIN_RISK_REWARD = 1.2;
/** 4x the spread == a 25% round-turn cost drag. */
const MIN_REWARD_TO_SPREAD = 4;
const WARN_REWARD_TO_SPREAD = 8;
const MIN_REWARD_ATR = 1.0;
const MAX_REWARD_ATR = 3.5;
const MAX_CHASE_ATR = 0.35;

const round = (value: number, digits = 2): number => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

const bpsBetween = (a: number, b: number): number => (Math.abs(a - b) / b) * 10_000;

interface SessionWindow {
  session: ScalpQualityMetrics["session"];
  multiplier: number;
}

/**
 * Liquidity by UTC hour. Scalps need flow: FX and metals are priced properly
 * only while London or New York is open, while crypto trades around the clock
 * but thins out in the European small hours.
 */
export function classifyScalpSession(
  assetClass: ScalpAssetClass | null | undefined,
  now: Date = new Date()
): SessionWindow {
  const hour = now.getUTCHours();
  const overlap = hour >= 12 && hour < 16;
  const london = hour >= 7 && hour < 12;
  const newYork = hour >= 16 && hour < 21;
  const asia = hour >= 0 && hour < 7;

  if (assetClass === "crypto") {
    if (hour >= 0 && hour < 6) return { session: "off_hours", multiplier: 0.75 };
    return { session: overlap ? "london_newyork_overlap" : london ? "london" : newYork ? "newyork" : "asia", multiplier: 1 };
  }

  if (overlap) return { session: "london_newyork_overlap", multiplier: 1 };
  if (london || newYork) return { session: london ? "london" : "newyork", multiplier: 0.92 };
  if (asia) return { session: "asia", multiplier: 0.6 };
  return { session: "off_hours", multiplier: 0.45 };
}

function gradeFor(scoreMultiplier: number): ScalpGrade {
  if (scoreMultiplier >= 0.95) return "A";
  if (scoreMultiplier >= 0.8) return "B";
  return "C";
}

export function assessScalpQuality(input: ScalpQualityInput): ScalpQualityResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const { session, multiplier: sessionMultiplier } = classifyScalpSession(
    input.assetClass ?? null,
    input.now ?? new Date()
  );

  const livePrice = Number.isFinite(input.livePrice as number) ? (input.livePrice as number) : null;
  const atr = Number.isFinite(input.atr as number) && (input.atr as number) > 0 ? (input.atr as number) : null;
  const spreadBps = Number.isFinite(input.spreadBps as number) ? (input.spreadBps as number) : null;
  const zone = parseEntryZone(input.entryZone ?? null);
  const stop = parsePriceValue(input.stopLoss ?? null);
  const tp1 = parsePriceValue(input.takeProfit1 ?? null);
  const entryRef = zone ? (zone.low + zone.high) / 2 : null;

  const metrics: ScalpQualityMetrics = {
    session,
    sessionMultiplier,
    spreadBps,
    rewardDistanceBps: null,
    spreadMultipleOfReward: null,
    rewardAtrMultiple: null,
    riskAtrMultiple: null,
    chaseAtrMultiple: null,
    riskRewardRatio: null,
  };

  const base = (): ScalpQualityResult => ({
    allowed: true,
    grade: gradeFor(sessionMultiplier),
    scoreMultiplier: sessionMultiplier,
    reasons,
    warnings,
    metrics,
  });

  if (input.direction === "NO TRADE") {
    reasons.push("Direction is NO TRADE.");
    return { ...base(), allowed: false, grade: "reject", scoreMultiplier: 0 };
  }

  if (!zone || entryRef === null) {
    reasons.push("No parseable entry zone.");
    return { ...base(), allowed: false, grade: "reject", scoreMultiplier: 0 };
  }

  if (tp1 !== null && livePrice !== null) {
    const rewardBps = bpsBetween(tp1, entryRef);
    metrics.rewardDistanceBps = round(rewardBps, 1);
    if (spreadBps !== null && spreadBps > 0) {
      const multiple = rewardBps / spreadBps;
      metrics.spreadMultipleOfReward = round(multiple, 2);
      if (multiple < MIN_REWARD_TO_SPREAD) {
        reasons.push(
          `TP1 is only ${round(multiple, 1)}× the spread (${round(spreadBps, 1)}bps) — costs consume the edge.`
        );
        return { ...base(), allowed: false, grade: "reject", scoreMultiplier: 0 };
      }
      if (multiple < WARN_REWARD_TO_SPREAD) {
        warnings.push(`TP1 is ${round(multiple, 1)}× the spread — thin edge after costs.`);
      }
    }
  }

  if (atr !== null && tp1 !== null) {
    const rewardAtr = Math.abs(tp1 - entryRef) / atr;
    metrics.rewardAtrMultiple = round(rewardAtr, 2);
    if (rewardAtr < MIN_REWARD_ATR) {
      reasons.push(
        `TP1 is ${round(rewardAtr, 2)}× ATR — too small to clear noise (needs ${MIN_REWARD_ATR}×).`
      );
      return { ...base(), allowed: false, grade: "reject", scoreMultiplier: 0 };
    }
    if (rewardAtr > MAX_REWARD_ATR) {
      warnings.push(`TP1 is ${round(rewardAtr, 2)}× ATR — that is a swing target, not a scalp.`);
    }
  }

  if (atr !== null && stop !== null) {
    metrics.riskAtrMultiple = round(Math.abs(entryRef - stop) / atr, 2);
  }

  if (stop !== null && tp1 !== null) {
    const risk = Math.abs(entryRef - stop);
    const reward = Math.abs(tp1 - entryRef);
    if (risk > 0) {
      const rr = reward / risk;
      metrics.riskRewardRatio = round(rr, 2);
      if (rr < MIN_RISK_REWARD) {
        reasons.push(`Risk/reward is ${round(rr, 2)}:1, below the ${MIN_RISK_REWARD}:1 floor.`);
        return { ...base(), allowed: false, grade: "reject", scoreMultiplier: 0 };
      }
    }
  }

  // Entry timing: a zone the market already ran away from cannot be joined at
  // the quoted price, and chasing a 15m scalp is how a good read becomes a loss.
  if (atr !== null && livePrice !== null) {
    const beyondZone =
      input.direction === "BUY" ? livePrice - zone.high : zone.low - livePrice;
    if (beyondZone > 0) {
      const chase = beyondZone / atr;
      metrics.chaseAtrMultiple = round(chase, 2);
      if (chase > MAX_CHASE_ATR) {
        reasons.push(
          `Price already ran ${round(chase, 2)}× ATR past the entry zone — chasing, not timing.`
        );
        return { ...base(), allowed: false, grade: "reject", scoreMultiplier: 0 };
      }
      warnings.push(`Price is ${round(chase, 2)}× ATR beyond the entry zone — late fill.`);
    }
  }

  const opposing = (input.activeDirections ?? []).filter((d) => d !== input.direction);
  if (opposing.length > 0) {
    reasons.push(`Conflicting ${opposing[0]} signal is already live on ${input.symbol}.`);
    return { ...base(), allowed: false, grade: "reject", scoreMultiplier: 0 };
  }

  let multiplier = sessionMultiplier;
  if (warnings.length > 0) multiplier *= 0.9;
  multiplier = round(Math.max(0, Math.min(1, multiplier)), 2);

  return {
    allowed: true,
    grade: gradeFor(multiplier),
    scoreMultiplier: multiplier,
    reasons,
    warnings,
    metrics,
  };
}

/** One-line summary for the signal's evidence trail. */
export function describeScalpQuality(result: ScalpQualityResult): string {
  const parts = [
    `Scalp grade ${result.grade} (confidence ×${result.scoreMultiplier})`,
    `session ${result.metrics.session}`,
  ];
  if (result.metrics.spreadMultipleOfReward !== null) {
    parts.push(`TP1 ${result.metrics.spreadMultipleOfReward}× spread`);
  }
  if (result.metrics.rewardAtrMultiple !== null) {
    parts.push(`TP1 ${result.metrics.rewardAtrMultiple}× ATR`);
  }
  if (result.metrics.chaseAtrMultiple !== null) {
    parts.push(`chase ${result.metrics.chaseAtrMultiple}× ATR`);
  }
  const note = result.warnings.length > 0 ? ` — ${result.warnings[0]}` : "";
  return `${parts.join(", ")}${note}`;
}
