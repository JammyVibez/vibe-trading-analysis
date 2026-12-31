import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_LIFECYCLE_POLICY,
  canRecordSignalOutcome,
  computeSignalPerformanceCounters,
  evaluateSignalLifecycle,
  isEvidenceUsable,
  parseEntryZone,
  parsePriceValue,
  type LifecycleSignalPlan,
  type PriceEvidence,
} from "./signalLifecycle.js";
import {
  DEFAULT_ADAPTIVE_POLICY,
  ENTRY_MODELS,
  criterionTier,
  evaluateAdaptiveSetup,
  selectEntryModel,
  type AdaptiveMarketConditions,
  type EntryModel,
  type SetupCriterionId,
} from "./adaptiveSetupPolicy.js";

const NOW = Date.parse("2026-01-15T12:00:00.000Z");
const PUBLISHED = "2026-01-15T11:00:00.000Z";

function plan(overrides: Partial<LifecycleSignalPlan> = {}): LifecycleSignalPlan {
  return {
    id: "sig-1",
    direction: "BUY",
    entryZone: "1.0950-1.0960",
    stopLoss: "1.0920",
    takeProfit1: "1.1020",
    invalidationLevel: "1.0920",
    publishedAtIso: PUBLISHED,
    lifecycleState: "UPCOMING",
    entryTriggered: false,
    ...overrides,
  };
}

function evidence(overrides: Partial<PriceEvidence> = {}): PriceEvidence {
  return {
    price: 1.094,
    source: "binance",
    fetchedAtIso: new Date(NOW - 2_000).toISOString(),
    ageMs: 2_000,
    stale: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Symptom: signals hitting SL without ever entering
// ---------------------------------------------------------------------------

test("a setup that never filled cannot be resolved as SL or TP", () => {
  const blocked = canRecordSignalOutcome({
    requestedOutcome: "SL_HIT",
    entryTriggered: false,
    lifecycleState: "MISSED_ENTRY",
  });
  assert.equal(blocked.allowed, false);
  assert.match(String(blocked.reason), /never triggered/i);

  const allowed = canRecordSignalOutcome({
    requestedOutcome: "SL_HIT",
    entryTriggered: true,
    lifecycleState: "ACTIVE",
  });
  assert.equal(allowed.allowed, true);

  const closed = canRecordSignalOutcome({
    requestedOutcome: "CLOSED",
    entryTriggered: false,
    lifecycleState: "UPCOMING",
  });
  assert.equal(closed.allowed, true);
});

test("price breaching the stop before any fill is INVALIDATED, not SL_REACHED", () => {
  const result = evaluateSignalLifecycle(plan(), evidence({ price: 1.091 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(result.state, "INVALIDATED");
  assert.equal(result.entryTriggered, false);
  assert.equal(result.outcomeEligible, false);
  assert.deepEqual(result.events, ["invalidated"]);
  assert.ok(!result.events.includes("sl_reached"));
});

// ---------------------------------------------------------------------------
// Symptom: signals generated but price never reaches the entry zone
// ---------------------------------------------------------------------------

test("a setup whose price has not reached the zone stays UPCOMING", () => {
  const tightProximity = { ...DEFAULT_LIFECYCLE_POLICY, proximityBandBps: 5 };
  const result = evaluateSignalLifecycle(plan(), evidence({ price: 1.099 }), tightProximity, NOW);
  assert.equal(result.state, "UPCOMING");
  assert.equal(result.entryTriggered, false);
  assert.equal(result.events.length, 0);
  assert.match(result.reason, /bps from the entry zone/);
});

test("a setup whose validity window elapsed is EXPIRED rather than left hanging", () => {
  const stale = plan({ publishedAtIso: "2026-01-15T02:00:00.000Z" });
  const tightProximity = { ...DEFAULT_LIFECYCLE_POLICY, proximityBandBps: 5 };
  const result = evaluateSignalLifecycle(stale, evidence({ price: 1.099 }), tightProximity, NOW);
  assert.equal(result.state, "EXPIRED");
  assert.deepEqual(result.events, ["expired"]);
});

// ---------------------------------------------------------------------------
// Symptom: price passes the entry zone before the user is notified
// ---------------------------------------------------------------------------

test("price running past the zone without filling is MISSED_ENTRY, not ACTIVE", () => {
  const result = evaluateSignalLifecycle(plan(), evidence({ price: 1.1018 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(result.state, "MISSED_ENTRY");
  assert.equal(result.entryTriggered, false);
  assert.equal(result.outcomeEligible, false);
  assert.deepEqual(result.events, ["missed_entry"]);
});

test("price lingering just past the zone is held as awaiting confirmation, not expired", () => {
  const result = evaluateSignalLifecycle(plan(), evidence({ price: 1.100 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(result.state, "WAITING_FOR_CONFIRMATION");
});

test("price reaching TP1 without filling is MISSED_ENTRY", () => {
  const result = evaluateSignalLifecycle(plan(), evidence({ price: 1.103 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(result.state, "MISSED_ENTRY");
});

test("entering the zone triggers the fill and notifies immediately", () => {
  const result = evaluateSignalLifecycle(plan(), evidence({ price: 1.0955 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(result.state, "ENTRY_TRIGGERED");
  assert.equal(result.entryTriggered, true);
  assert.equal(result.entryFillPrice, 1.0955);
  assert.deepEqual(result.events, ["entry_triggered"]);
});

test("entry tolerance absorbs spread so a touch at the zone edge still fills", () => {
  const inside = evaluateSignalLifecycle(plan(), evidence({ price: 1.0961 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(inside.state, "ENTRY_TRIGGERED");
  // beyond the 50bps chase limit relative to the near edge
  const gone = evaluateSignalLifecycle(plan(), evidence({ price: 1.1018 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(gone.state, "MISSED_ENTRY");
});

// ---------------------------------------------------------------------------
// Post-fill outcomes
// ---------------------------------------------------------------------------

test("a filled setup resolves TP_REACHED / SL_REACHED and is outcome-eligible", () => {
  const filled = plan({
    lifecycleState: "ACTIVE",
    entryTriggered: true,
    entryTriggeredAtIso: "2026-01-15T11:10:00.000Z",
    entryFillPrice: 1.0955,
  });
  const tp = evaluateSignalLifecycle(filled, evidence({ price: 1.1025 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(tp.state, "TP_REACHED");
  assert.equal(tp.outcomeEligible, true);
  assert.deepEqual(tp.events, ["tp_reached"]);

  const sl = evaluateSignalLifecycle(filled, evidence({ price: 1.0915 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(sl.state, "SL_REACHED");
  assert.equal(sl.outcomeEligible, true);
});

test("stale price evidence freezes the lifecycle instead of guessing", () => {
  const staleEvidence = evidence({ stale: true, ageMs: 10 * 60_000, price: 1.1025 });
  assert.equal(isEvidenceUsable(staleEvidence, DEFAULT_LIFECYCLE_POLICY), false);
  const result = evaluateSignalLifecycle(
    plan({ lifecycleState: "ACTIVE", entryTriggered: true }),
    staleEvidence,
    DEFAULT_LIFECYCLE_POLICY,
    NOW
  );
  assert.equal(result.state, "ACTIVE");
  assert.equal(result.changed, false);
  assert.equal(result.events.length, 0);
});

test("illegal transitions are rejected rather than applied", () => {
  const terminal = plan({ lifecycleState: "TP_REACHED", entryTriggered: true });
  const result = evaluateSignalLifecycle(terminal, evidence({ price: 1.0955 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(result.state, "TP_REACHED");
  assert.equal(result.changed, false);
});

test("sell-side setups invert the zone and level comparisons", () => {
  const sell = plan({
    direction: "SELL",
    entryZone: "1.1050-1.1060",
    stopLoss: "1.1090",
    takeProfit1: "1.0980",
    invalidationLevel: "1.1090",
  });
  const filled = evaluateSignalLifecycle(sell, evidence({ price: 1.1055 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(filled.state, "ENTRY_TRIGGERED");

  const ranAway = evaluateSignalLifecycle(sell, evidence({ price: 1.0975 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(ranAway.state, "MISSED_ENTRY");

  const invalidated = evaluateSignalLifecycle(sell, evidence({ price: 1.1100 }), DEFAULT_LIFECYCLE_POLICY, NOW);
  assert.equal(invalidated.state, "INVALIDATED");
});

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

test("entry zones parse in every notation the AI emits", () => {
  for (const raw of ["1.0950-1.0960", "1.0950 - 1.0960", "1.0950–1.0960", "1.0950 — 1.0960"]) {
    const zone = parseEntryZone(raw);
    assert.ok(zone, `failed to parse ${raw}`);
    assert.equal(zone.low, 1.095);
    assert.equal(zone.high, 1.096);
    assert.ok(Math.abs(zone.midpoint - 1.0955) < 1e-9, `midpoint for ${raw}`);
  }

  const single = parseEntryZone("64000");
  assert.ok(single);
  assert.equal(single.low, 64000);
  assert.equal(single.high, 64000);

  // Reversed ranges normalise so low <= high always holds.
  const reversed = parseEntryZone("1.0960-1.0950");
  assert.ok(reversed);
  assert.equal(reversed.low, 1.095);
  assert.equal(reversed.high, 1.096);

  assert.equal(parseEntryZone(""), null);
  assert.equal(parseEntryZone(null), null);
  assert.equal(parseEntryZone("n/a"), null);
});

test("price values tolerate currency symbols and thousands separators", () => {
  assert.equal(parsePriceValue("$1,095.50"), 1095.5);
  assert.equal(parsePriceValue("65,000"), 65000);
  assert.equal(parsePriceValue("1.0950"), 1.095);
  assert.equal(parsePriceValue(42), 42);
  assert.equal(parsePriceValue(0), null);
  assert.equal(parsePriceValue(-5), null);
  assert.equal(parsePriceValue(null), null);
  assert.equal(parsePriceValue("n/a"), null);
});

// ---------------------------------------------------------------------------
// Performance accounting ignores never-filled setups
// ---------------------------------------------------------------------------

test("win rate counts only setups that actually filled", () => {
  const counters = computeSignalPerformanceCounters([
    { symbol: "EURUSD", timeframe: "5m", setupType: "ICT", lifecycleState: "TP_REACHED", entryTriggered: true },
    { symbol: "EURUSD", timeframe: "5m", setupType: "ICT", lifecycleState: "SL_REACHED", entryTriggered: true },
    { symbol: "GBPUSD", timeframe: "5m", setupType: "ICT", lifecycleState: "MISSED_ENTRY", entryTriggered: false },
    { symbol: "GBPUSD", timeframe: "5m", setupType: "ICT", lifecycleState: "ACTIVE", entryTriggered: true },
  ]);
  assert.equal(counters.actualTpOutcomes, 1);
  assert.equal(counters.actualSlOutcomes, 1);
  assert.equal(counters.entriesMissed, 1);
  assert.equal(counters.entriesReached, 3);
  assert.equal(counters.winRatePct, 50);
  assert.equal(counters.entryFillRatePct, 75);
});

// ---------------------------------------------------------------------------
// Adaptive setup policy
// ---------------------------------------------------------------------------

function conditions(overrides: Partial<AdaptiveMarketConditions> = {}): AdaptiveMarketConditions {
  return {
    directionalBias: "Bullish",
    priceAtEntryZone: false,
    distanceToZoneBps: 120,
    dealingRangeValid: false,
    inOtePocket: false,
    freshStructureShift: false,
    hasPoi: false,
    retestingBrokenLevel: false,
    macroWindowOpen: false,
    ...overrides,
  };
}

function allCriteria(value = true): Record<SetupCriterionId, boolean> {
  return {
    data_quality: value,
    directional_bias: value,
    risk_geometry: value,
    invalidation: value,
    structure_shift: value,
    poi_fvg: value,
    liquidity_draw: value,
    htf_alignment: value,
    dealing_zone: value,
    macro_clearance: value,
  };
}

test("each entry model promotes only quality criteria to required", () => {
  for (const model of Object.keys(ENTRY_MODELS) as EntryModel[]) {
    assert.ok(ENTRY_MODELS[model].requires.length > 0, `${model} must require something`);
    for (const criterion of ENTRY_MODELS[model].requires) {
      assert.equal(criterionTier(criterion), "quality", `${model}/${criterion} should be quality-tier`);
    }
  }
});

test("entry model selection follows market conditions", () => {
  assert.equal(selectEntryModel(conditions({ retestingBrokenLevel: true, hasPoi: true })), "breakout_retest");
  assert.equal(
    selectEntryModel(conditions({ inOtePocket: true, dealingRangeValid: true, hasPoi: true })),
    "ote_deep_retracement"
  );
  assert.equal(
    selectEntryModel(conditions({ priceAtEntryZone: true, freshStructureShift: true })),
    "market_execution"
  );
  assert.equal(selectEntryModel(conditions({ distanceToZoneBps: 120, hasPoi: true })), "limit_retracement");
});

test("a setup only has to satisfy the criteria its entry model requires", () => {
  const cond = conditions({ distanceToZoneBps: 120, hasPoi: true });
  assert.equal(selectEntryModel(cond), "limit_retracement");

  // Limit retracement requires poi_fvg; htf_alignment is optional here.
  const criteria = {
    ...allCriteria(true),
    htf_alignment: false,
  };
  const result = evaluateAdaptiveSetup({
    conditions: cond,
    criteria,
    directionalConfidence: 80,
    setupQuality: 80,
  });

  assert.equal(result.entryModel, "limit_retracement");
  assert.equal(result.eligible, true, result.essentialFailures.join("; "));
  assert.deepEqual(result.qualityMissing, ["htf_alignment"]);
  assert.ok(result.qualityScore < 100);
});

test("the same gaps do block a model that requires them", () => {
  const cond = conditions({ priceAtEntryZone: true, freshStructureShift: true });
  assert.equal(selectEntryModel(cond), "market_execution");

  const result = evaluateAdaptiveSetup({
    conditions: cond,
    criteria: { ...allCriteria(true), structure_shift: false },
    directionalConfidence: 80,
    setupQuality: 80,
  });
  assert.equal(result.eligible, false);
  assert.ok(result.essentialFailures.some((f) => /structure shift/i.test(f)));
});

test("missing essential evidence blocks qualification outright", () => {
  const result = evaluateAdaptiveSetup({
    conditions: conditions(),
    criteria: { ...allCriteria(true), data_quality: false },
    directionalConfidence: 90,
    setupQuality: 90,
  });
  assert.equal(result.eligible, false);
  assert.ok(result.essentialFailures.some((f) => /ESSENTIAL/.test(f)));
});

test("an open macro window holds the setup instead of silently publishing", () => {
  const result = evaluateAdaptiveSetup({
    conditions: conditions({ macroWindowOpen: true }),
    criteria: { ...allCriteria(true), macro_clearance: false },
    directionalConfidence: 90,
    setupQuality: 90,
  });
  assert.equal(result.eligible, false);
  assert.ok(result.notes.some((n) => /macro window/i.test(n)));
});

test("adaptive policy defaults are conservative", () => {
  assert.ok(DEFAULT_ADAPTIVE_POLICY.minQualityScore > 0);
  assert.ok(DEFAULT_ADAPTIVE_POLICY.minQualityScore <= 100);
  assert.ok(DEFAULT_ADAPTIVE_POLICY.farFromZoneBps > DEFAULT_ADAPTIVE_POLICY.atZoneThresholdBps);
});
