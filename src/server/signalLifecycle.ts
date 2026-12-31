/**
 * Signal lifecycle & entry-timing engine.
 *
 * Pure, deterministic state machine that decides what actually happened to a
 * published setup using live market-price evidence. It exists to answer the
 * question the legacy `outcomeStatus` field could not: "was this setup ever
 * filled?" Nothing in here places orders — it only classifies evidence.
 *
 * Invariant (the core trust guarantee): a TP or SL outcome can only be recorded
 * for a setup whose entry zone was demonstrably reached. Setups that never fill
 * terminate as MISSED_ENTRY / EXPIRED / INVALIDATED, never as SL_REACHED.
 */

export type SignalLifecycleState =
  | "UPCOMING"
  | "WAITING_FOR_CONFIRMATION"
  | "ENTRY_TRIGGERED"
  | "ACTIVE"
  | "TP_REACHED"
  | "SL_REACHED"
  | "MISSED_ENTRY"
  | "INVALIDATED"
  | "EXPIRED";

export type SignalDirection = "BUY" | "SELL";

export const TERMINAL_LIFECYCLE_STATES: readonly SignalLifecycleState[] = [
  "TP_REACHED",
  "SL_REACHED",
  "MISSED_ENTRY",
  "INVALIDATED",
  "EXPIRED",
];

export const isTerminalLifecycleState = (state: SignalLifecycleState): boolean =>
  TERMINAL_LIFECYCLE_STATES.includes(state);

/**
 * Legal transitions. Terminal states are absorbing: a resolved setup is never
 * silently re-opened, which is what previously allowed a closed signal to
 * flip-flop between views.
 */
export const LEGAL_LIFECYCLE_TRANSITIONS: Record<SignalLifecycleState, SignalLifecycleState[]> = {
  UPCOMING: ["UPCOMING", "WAITING_FOR_CONFIRMATION", "ENTRY_TRIGGERED", "MISSED_ENTRY", "INVALIDATED", "EXPIRED"],
  WAITING_FOR_CONFIRMATION: [
    "WAITING_FOR_CONFIRMATION",
    "UPCOMING",
    "ENTRY_TRIGGERED",
    "MISSED_ENTRY",
    "INVALIDATED",
    "EXPIRED",
  ],
  ENTRY_TRIGGERED: ["ENTRY_TRIGGERED", "ACTIVE", "TP_REACHED", "SL_REACHED", "INVALIDATED"],
  ACTIVE: ["ACTIVE", "TP_REACHED", "SL_REACHED", "INVALIDATED", "EXPIRED"],
  TP_REACHED: ["TP_REACHED"],
  SL_REACHED: ["SL_REACHED"],
  MISSED_ENTRY: ["MISSED_ENTRY"],
  INVALIDATED: ["INVALIDATED"],
  EXPIRED: ["EXPIRED"],
};

export interface LifecyclePolicy {
  /** Entry tolerance as basis points of price, absorbing spread & tick precision. */
  entryToleranceBps: number;
  /** Distance from the far zone edge beyond which the setup is considered gone. */
  maxChaseBps: number;
  /** Distance to the near zone edge that counts as "approaching". */
  proximityBandBps: number;
  /** Hard validity window applied when the setup carries no explicit expiry. */
  defaultValidityMinutes: number;
  /** Feed age above which no state change is permitted at all. */
  staleFeedMs: number;
}

/**
 * Deliberately conservative defaults. These gate classification only; they do
 * not widen the analysis qualification gate, so they cannot manufacture extra
 * signals. Each is overridable per call site.
 */
export const DEFAULT_LIFECYCLE_POLICY: LifecyclePolicy = {
  entryToleranceBps: 5,
  maxChaseBps: 50,
  proximityBandBps: 40,
  defaultValidityMinutes: 240,
  staleFeedMs: 90_000,
};

export interface PriceEvidence {
  price: number | null;
  bid?: number | null;
  ask?: number | null;
  spreadBps?: number | null;
  source: string;
  fetchedAtIso: string;
  ageMs: number;
  stale: boolean;
}

export interface LifecycleSignalPlan {
  id?: string;
  direction: SignalDirection;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2?: string;
  takeProfit3?: string;
  invalidationLevel: string;
  publishedAtIso: string;
  lifecycleState: SignalLifecycleState;
  entryTriggered: boolean;
  entryTriggeredAtIso?: string | null;
  entryFillPrice?: number | null;
  expiresAtIso?: string | null;
}

export interface LifecycleEvaluation {
  id: string | null;
  previousState: SignalLifecycleState;
  state: SignalLifecycleState;
  changed: boolean;
  reason: string;
  /** True when the entry zone was reached (now or previously). */
  entryTriggered: boolean;
  entryTriggeredAtIso: string | null;
  entryFillPrice: number | null;
  /** Whether a TP/SL outcome may legitimately be recorded for this signal. */
  outcomeEligible: boolean;
  blockedOutcomeReason: string | null;
  /** Emitted lifecycle events, consumed by the notification pipeline. */
  events: LifecycleEvent[];
  evidence: {
    price: number | null;
    source: string;
    fetchedAtIso: string;
    ageMs: number;
    stale: boolean;
    distanceToEntryBps: number | null;
  };
}

export type LifecycleEvent = "entry_triggered" | "tp_reached" | "sl_reached" | "missed_entry" | "invalidated" | "expired";

export interface EntryZoneRange {
  low: number;
  high: number;
  midpoint: number;
}

const NUMBER_PATTERN = /\d+(?:\.\d+)?/g;

/**
 * Splits a human price string into positive numbers. Dashes and en/em dashes
 * between digits are range separators, not minus signs, so "1.0950 - 1.0960"
 * must not be read as the pair (1.0950, -1.0960).
 */
function extractPriceNumbers(raw: string): number[] {
  const cleaned = raw.replace(/,/g, "").replace(/(\d)\s*[-–—]\s*(?=\d)/g, "$1 ");
  return (cleaned.match(NUMBER_PATTERN) ?? [])
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * Parses the human-formatted price strings stored on signals ("65000",
 * "1.0850–1.0860", "65,000 - 65,100"). Returns null when no usable price exists
 * so callers can refuse to act instead of guessing.
 */
export function parsePriceValue(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
  const nums = extractPriceNumbers(String(raw));
  return nums.length > 0 ? nums[0] : null;
}

export function parseEntryZone(raw?: string | null): EntryZoneRange | null {
  if (!raw) return null;
  const nums = extractPriceNumbers(String(raw)).slice(0, 2);
  if (nums.length === 0) return null;
  const low = Math.min(...nums);
  const high = Math.max(...nums);
  return { low, high, midpoint: (low + high) / 2 };
}

const bpsOf = (price: number, bps: number): number => (price * bps) / 10_000;

const round = (val: number, digits = 6): number => {
  const f = 10 ** digits;
  return Math.round(val * f) / f;
};

/** Guards against acting on a feed we cannot trust. */
export function isEvidenceUsable(evidence: PriceEvidence, policy: LifecyclePolicy): boolean {
  return (
    !evidence.stale &&
    evidence.price !== null &&
    Number.isFinite(evidence.price) &&
    evidence.price > 0 &&
    evidence.ageMs <= policy.staleFeedMs
  );
}

/**
 * Classifies one signal against one price observation.
 *
 * Pre-fill evaluation order is deliberate: invalidation is checked before fill,
 * because a price that gapped through invalidation never offered a fill — that
 * is INVALIDATED, not a stop-out.
 */
export function evaluateSignalLifecycle(
  plan: LifecycleSignalPlan,
  evidence: PriceEvidence,
  policy: LifecyclePolicy = DEFAULT_LIFECYCLE_POLICY,
  nowMs: number = Date.now()
): LifecycleEvaluation {
  const previousState = plan.lifecycleState;
  const zone = parseEntryZone(plan.entryZone);
  const stop = parsePriceValue(plan.stopLoss);
  const tp1 = parsePriceValue(plan.takeProfit1);
  const invalidation = parsePriceValue(plan.invalidationLevel) ?? stop;

  const base = {
    id: plan.id ?? null,
    previousState,
    entryTriggered: plan.entryTriggered,
    entryTriggeredAtIso: plan.entryTriggeredAtIso ?? null,
    entryFillPrice: plan.entryFillPrice ?? null,
    events: [] as LifecycleEvent[],
    evidence: {
      price: evidence.price,
      source: evidence.source,
      fetchedAtIso: evidence.fetchedAtIso,
      ageMs: evidence.ageMs,
      stale: evidence.stale,
      distanceToEntryBps: null as number | null,
    },
  };

  const finish = (
    state: SignalLifecycleState,
    reason: string,
    extra?: Partial<LifecycleEvaluation>
  ): LifecycleEvaluation => {
    const changed = state !== previousState;
    const legal = LEGAL_LIFECYCLE_TRANSITIONS[previousState]?.includes(state) ?? false;
    const resolvedState = legal ? state : previousState;
    const entryTriggered = extra?.entryTriggered ?? plan.entryTriggered;
    const outcomeEligible = entryTriggered && (resolvedState === "TP_REACHED" || resolvedState === "SL_REACHED");
    return {
      ...base,
      ...extra,
      state: resolvedState,
      changed: legal && changed,
      reason: legal ? reason : `Rejected illegal transition ${previousState} -> ${state}: ${reason}`,
      outcomeEligible,
      blockedOutcomeReason:
        resolvedState === "TP_REACHED" || resolvedState === "SL_REACHED"
          ? entryTriggered
            ? null
            : "Entry was never triggered — TP/SL outcome cannot be recorded."
          : null,
      events: legal && changed && extra?.events ? extra.events : [],
    };
  };

  // Unverifiable price => freeze. Never advance lifecycle on stale/absent data.
  if (!isEvidenceUsable(evidence, policy) || !zone) {
    return finish(
      previousState,
      !zone
        ? "Entry zone could not be parsed from the signal record; lifecycle held."
        : `Price evidence unusable (stale=${evidence.stale}, age=${evidence.ageMs}ms); lifecycle held.`
    );
  }

  const price = evidence.price as number;
  const nearEdge = plan.direction === "BUY" ? zone.high : zone.low;
  const farEdge = plan.direction === "BUY" ? zone.low : zone.high;
  const tolerance = bpsOf(price, policy.entryToleranceBps);
  const chase = bpsOf(price, policy.maxChaseBps);
  const proximity = bpsOf(price, policy.proximityBandBps);
  const distanceToEntryBps = round((Math.abs(price - zone.midpoint) / zone.midpoint) * 10_000, 2);

  const expiresAtMs = plan.expiresAtIso
    ? Date.parse(plan.expiresAtIso)
    : Date.parse(plan.publishedAtIso) + policy.defaultValidityMinutes * 60_000;
  const expired = Number.isFinite(expiresAtMs) && nowMs >= expiresAtMs;

  if (plan.entryTriggered) {
    const slHit =
      stop !== null && (plan.direction === "BUY" ? price <= stop : price >= stop);
    const tpHit =
      tp1 !== null && (plan.direction === "BUY" ? price >= tp1 : price <= tp1);

    // Stop checked first: when a single observation straddles both levels we
    // cannot know intra-tick order, so we take the conservative (losing) read.
    if (slHit) {
      return finish("SL_REACHED", `Price ${price} reached stop ${stop} after fill.`, {
        events: ["sl_reached"],
      });
    }
    if (tpHit) {
      return finish("TP_REACHED", `Price ${price} reached TP1 ${tp1} after fill.`, {
        events: ["tp_reached"],
      });
    }
    if (expired) {
      return finish("EXPIRED", "Setup validity window elapsed after entry fill.", { events: ["expired"] });
    }
    return finish("ACTIVE", `Filled at ${plan.entryFillPrice ?? "n/a"}; price ${price} between SL and TP1.`);
  }

  // --- Not yet filled ---
  const invalidated =
    invalidation !== null &&
    (plan.direction === "BUY" ? price <= invalidation : price >= invalidation);

  if (invalidated) {
    return finish(
      "INVALIDATED",
      `Price ${price} breached invalidation ${invalidation} before any fill — recorded as invalidation, not a stop-out.`,
      { events: ["invalidated"] }
    );
  }

  const inZone =
    plan.direction === "BUY"
      ? price <= zone.high + tolerance && price >= zone.low - tolerance
      : price >= zone.low - tolerance && price <= zone.high + tolerance;

  if (inZone) {
    return finish("ENTRY_TRIGGERED", `Price ${price} entered the ${zone.low}–${zone.high} entry zone.`, {
      entryTriggered: true,
      entryTriggeredAtIso: new Date(nowMs).toISOString(),
      entryFillPrice: price,
      events: ["entry_triggered"],
    });
  }

  // Ran away without filling: the opportunity is gone, not "active".
  const ranPastTarget =
    tp1 !== null && (plan.direction === "BUY" ? price >= tp1 : price <= tp1);
  const ranPastZone =
    plan.direction === "BUY" ? price > nearEdge + chase : price < nearEdge - chase;

  if (ranPastTarget) {
    return finish(
      "MISSED_ENTRY",
      `Price ${price} reached TP1 ${tp1} without ever filling the entry zone — recorded as a missed entry.`,
      { events: ["missed_entry"] }
    );
  }
  if (ranPastZone) {
    return finish(
      "MISSED_ENTRY",
      `Price ${price} moved ${round(Math.abs(price - nearEdge), 6)} beyond the far entry edge (${farEdge}) without filling — too late to enter.`,
      { events: ["missed_entry"] }
    );
  }

  if (expired) {
    return finish("EXPIRED", "Setup validity window elapsed before the entry zone was reached.", {
      events: ["expired"],
    });
  }

  // Distance to the near edge is symmetric: a BUY setup sitting far below the
  // zone is not "approaching" just because the signed difference is negative.
  const approaching = Math.abs(price - nearEdge) <= proximity;
  if (approaching) {
    return finish(
      "WAITING_FOR_CONFIRMATION",
      `Price ${price} is within ${policy.proximityBandBps}bps of the entry zone — awaiting fill confirmation.`
    );
  }

  return finish(
    "UPCOMING",
    `Price ${price} is ${distanceToEntryBps}bps from the entry zone midpoint — setup pending, zone not yet reached.`
  );
}

/**
 * Gate used by the admin outcome endpoint. Manual SL/TP attribution is refused
 * when the engine has no evidence of a fill.
 */
export function canRecordSignalOutcome(params: {
  requestedOutcome: "TP_HIT" | "SL_HIT" | "CLOSED";
  entryTriggered: boolean;
  lifecycleState: SignalLifecycleState;
}): { allowed: boolean; reason: string | null } {
  if (params.requestedOutcome === "CLOSED") {
    return { allowed: true, reason: null };
  }
  if (params.entryTriggered) {
    return { allowed: true, reason: null };
  }
  return {
    allowed: false,
    reason: `Refused ${params.requestedOutcome}: entry zone was never triggered (lifecycle ${params.lifecycleState}). A setup that was never filled cannot resolve as TP or SL.`,
  };
}

// ---------------------------------------------------------------------------
// Performance validation
// ---------------------------------------------------------------------------

export interface SignalPerformanceInput {
  symbol: string;
  timeframe: string;
  setupType: string;
  lifecycleState: SignalLifecycleState;
  entryTriggered: boolean;
}

export interface SignalPerformanceCounters {
  opportunitiesIdentified: number;
  entriesReached: number;
  entriesMissed: number;
  signalsTriggered: number;
  signalsExpired: number;
  signalsInvalidated: number;
  actualSlOutcomes: number;
  actualTpOutcomes: number;
  openOrPending: number;
  entryFillRatePct: number | null;
  missedRatePct: number | null;
  /** Win rate over triggered signals only — never over unfilled setups. */
  winRatePct: number | null;
}

const pct = (num: number, den: number): number | null =>
  den > 0 ? round((num / den) * 100, 1) : null;

export function computeSignalPerformanceCounters(
  signals: SignalPerformanceInput[]
): SignalPerformanceCounters {
  const total = signals.length;
  const entriesReached = signals.filter((s) => s.entryTriggered).length;
  const entriesMissed = signals.filter((s) => s.lifecycleState === "MISSED_ENTRY").length;
  const expired = signals.filter((s) => s.lifecycleState === "EXPIRED").length;
  const invalidated = signals.filter((s) => s.lifecycleState === "INVALIDATED").length;
  const tp = signals.filter((s) => s.lifecycleState === "TP_REACHED").length;
  const sl = signals.filter((s) => s.lifecycleState === "SL_REACHED").length;
  const triggeredResolved = tp + sl;
  const openOrPending = signals.filter(
    (s) => s.lifecycleState === "UPCOMING" || s.lifecycleState === "WAITING_FOR_CONFIRMATION" || s.lifecycleState === "ACTIVE" || s.lifecycleState === "ENTRY_TRIGGERED"
  ).length;

  return {
    opportunitiesIdentified: total,
    entriesReached,
    entriesMissed,
    signalsTriggered: entriesReached,
    signalsExpired: expired,
    signalsInvalidated: invalidated,
    actualSlOutcomes: sl,
    actualTpOutcomes: tp,
    openOrPending,
    entryFillRatePct: pct(entriesReached, total),
    missedRatePct: pct(entriesMissed, total),
    winRatePct: pct(tp, triggeredResolved),
  };
}

export interface SignalPerformanceBreakdown {
  key: string;
  counters: SignalPerformanceCounters;
}

export function computeSignalPerformanceBreakdown(
  signals: SignalPerformanceInput[],
  groupBy: "symbol" | "timeframe" | "setupType"
): SignalPerformanceBreakdown[] {
  const groups = new Map<string, SignalPerformanceInput[]>();
  for (const s of signals) {
    const key = String(s[groupBy] ?? "unknown").trim() || "unknown";
    const bucket = groups.get(key);
    if (bucket) bucket.push(s);
    else groups.set(key, [s]);
  }
  return Array.from(groups.entries())
    .map(([key, rows]) => ({ key, counters: computeSignalPerformanceCounters(rows) }))
    .sort((a, b) => b.counters.opportunitiesIdentified - a.counters.opportunitiesIdentified);
}
