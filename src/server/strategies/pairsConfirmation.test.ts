import test from "node:test";
import assert from "node:assert/strict";
import type { OHLCVBar } from "../marketData";
import { assessPairStructure, PAIRS_CONFIRMATION } from "./pairsConfirmation";
import { planPairsSignal } from "./pairsSignals";
import type { EdgeAssessment } from "../scalpingEdgeGate";
import type { PairSignal } from "./pairsRelativeValue";

const START = Date.parse("2026-12-01T00:00:00Z");

function bars(closes: number[], rangePct = 0.004, lastRangePct?: number): OHLCVBar[] {
  return closes.map((c, i) => {
    const span = i === closes.length - 1 && lastRangePct !== undefined ? lastRangePct : rangePct;
    return {
      time: START + i * 3_600_000,
      date: new Date(START + i * 3_600_000).toISOString(),
      open: c,
      high: c * (1 + span / 2),
      low: c * (1 - span / 2),
      close: c,
      volume: 1,
    } as OHLCVBar;
  });
}

/**
 * Two series that breathe together: the legs share the fast wave and the ratio drifts slowly, which
 * is what a tradeable pair looks like. An alternating ratio would make the returns decorrelated and
 * is the fixture for the opposite test.
 */
function linkedPair(count = 80) {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 5) * 0.01;
    const drift = Math.sin(i / 17) * 0.002;
    b.push(100 * (1 + wave));
    a.push(100 * (1 + wave) * (1 + drift));
  }
  return { barsA: bars(a), barsB: bars(b) };
}

const structureAt = (overrides: Partial<Parameters<typeof assessPairStructure>[0]> = {}) => {
  const { barsA, barsB } = linkedPair();
  return assessPairStructure({
    barsA,
    barsB,
    index: barsA.length - 1,
    lookback: 60,
    z: 2.8,
    stopZ: 3.5,
    costBps: 6,
    ...overrides,
  });
};

test("a linked pair with a deep stretch and a calm bar is confirmed", () => {
  const structure = structureAt();
  assert.equal(structure.confirmed, true, `blockers: ${structure.blockers.join(" | ")}`);
  assert.ok(structure.score >= PAIRS_CONFIRMATION.minScore);
  assert.equal(structure.blockers.length, 0);
  assert.ok(structure.checks.every((c) => c.note.length > 0), "every check explains itself");
});

test("decorrelated legs are withheld: a wide ratio there is two bets, not one spread", () => {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < 80; i++) {
    a.push(100 * (1 + (i % 2 === 0 ? 0.01 : -0.01)));
    b.push(100 * (1 + (i % 2 === 0 ? -0.02 : 0.02)));
  }
  const structure = assessPairStructure({
    barsA: bars(a),
    barsB: bars(b),
    index: 79,
    lookback: 60,
    z: 2.8,
    stopZ: 3.5,
    costBps: 6,
  });
  assert.equal(structure.confirmed, false);
  const linkage = structure.checks.find((c) => c.id === "linkage");
  assert.ok(linkage && !linkage.pass);
  assert.ok(structure.blockers.some((b2) => b2.startsWith("Legs still linked")));
});

test("an expansion bar is withheld, because reversion entries on expansion meet their stop", () => {
  const { barsA, barsB } = linkedPair();
  const widened = bars(
    barsA.map((b) => b.close),
    0.004,
    0.05
  );
  const structure = assessPairStructure({
    barsA: widened,
    barsB,
    index: widened.length - 1,
    lookback: 60,
    z: 2.8,
    stopZ: 3.5,
    costBps: 6,
  });
  assert.equal(structure.confirmed, false);
  assert.ok(structure.blockers.some((b) => b.startsWith("Entry bar is calm")));
});

test("a thin edge to the mean is withheld, because the spread would eat the target", () => {
  const structure = structureAt({ costBps: 400 });
  assert.equal(structure.confirmed, false);
  assert.ok(structure.blockers.some((b) => b.startsWith("Target clears cost")));
});

test("room to stop is reported but never blocks: tight entries measured 1.45R against 0.76R", () => {
  // z=3.1 against a 3.5 stop leaves 0.4σ of room, under the 0.9σ display threshold.
  const structure = structureAt({ z: 3.1 });
  const room = structure.checks.find((c) => c.id === "room");
  assert.ok(room && !room.pass, "the room check should be failing here");
  assert.equal(room!.hard, false, "it must not be a hard blocker");
  assert.equal(structure.confirmed, true, "a tight entry is still a publishable setup");
});

test("a slow half-life is reported but never blocks", () => {
  const structure = structureAt();
  const stationarity = structure.checks.find((c) => c.id === "stationarity");
  assert.ok(stationarity);
  assert.equal(stationarity!.hard, false);
  assert.match(stationarity!.note, /Reported only/);
});

const signal: PairSignal = {
  strategyId: "pairs_relative_value",
  symbolA: "XAU-USD",
  symbolB: "XAG-USD",
  spreadSide: "short_spread",
  directionA: "SELL",
  directionB: "BUY",
  zScore: 2.8,
  stopZ: 3.5,
  targetZ: 0,
  covariance: 0.01,
  dedupeKey: "pairs|confirm",
  reason: "test",
  riskRewardRatio: 1.33,
};

const validated: EdgeAssessment = {
  validated: true,
  trades: 24,
  expectancyR: 1.12,
  winRatePct: 80,
  reason: "Engine expectancy 1.12R over 24 trades.",
  evaluatedAt: "2026-12-31T00:00:00.000Z",
};

test("a good pair with a bad setup cannot be published, and says which check failed", () => {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < 80; i++) {
    a.push(100 * (1 + (i % 2 === 0 ? 0.01 : -0.01)));
    b.push(100 * (1 + (i % 2 === 0 ? -0.02 : 0.02)));
  }
  const structure = assessPairStructure({
    barsA: bars(a),
    barsB: bars(b),
    index: 79,
    lookback: 60,
    z: 2.8,
    stopZ: 3.5,
    costBps: 6,
  });
  const plan = planPairsSignal(signal, validated, 0.25, null, structure, 90);
  assert.ok(plan);
  assert.equal(plan.publishable, false);
  assert.equal(plan.riskMultiplier, 0);
  assert.match(plan.reason, /Withheld — setup scored \d+\/100/);
  assert.match(plan.reason, /Legs still linked/);
});

test("a confirmed setup publishes and states the measured first-target hit rate", () => {
  const structure = structureAt();
  const plan = planPairsSignal(signal, validated, 0.25, null, structure, 90);
  assert.ok(plan);
  assert.equal(plan.publishable, true);
  assert.match(plan.reason, /First target paid before the stop in 90% of 24 measured setups/);
});
