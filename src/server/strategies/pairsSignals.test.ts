import test from "node:test";
import assert from "node:assert/strict";
import { PAIRS_RISK_MULTIPLIER, PAIRS_VALIDATION_TRADES, planPairsSignal } from "./pairsSignals";
import type { EdgeAssessment } from "../scalpingEdgeGate";
import type { PairSignal } from "./pairsRelativeValue";

const signal: PairSignal = {
  strategyId: "pairs_relative_value",
  symbolA: "XAU-USD",
  symbolB: "XAG-USD",
  spreadSide: "short_spread",
  directionA: "SELL",
  directionB: "BUY",
  zScore: 2.4,
  stopZ: 3.5,
  targetZ: 0,
  covariance: 0.01,
  dedupeKey: "pairs|test",
  reason: "test",
  riskRewardRatio: 1.33,
};

const validated: EdgeAssessment = {
  validated: true,
  trades: 15,
  expectancyR: 1.12,
  winRatePct: 80,
  reason: "Engine expectancy 1.12R over 15 trades.",
  evaluatedAt: "2026-12-31T00:00:00.000Z",
};

const unvalidated: EdgeAssessment = {
  ...validated,
  validated: false,
  trades: 3,
  expectancyR: -0.4,
  reason: "Only 3 closed trades on this instrument — not enough evidence to publish signals.",
};

test("a validated pair publishes at a quarter of intended risk, not full size", () => {
  const plan = planPairsSignal(signal, validated);
  assert.ok(plan);
  assert.equal(plan.publishable, true);
  assert.equal(plan.riskMultiplier, PAIRS_RISK_MULTIPLIER);
  assert.equal(plan.riskMultiplier, 0.25);
  assert.match(plan.reason, /100 forward trades/);
});

test("quarter size is a stated policy, not a hidden default", () => {
  assert.ok(PAIRS_RISK_MULTIPLIER > 0 && PAIRS_RISK_MULTIPLIER < 1);
  assert.equal(PAIRS_VALIDATION_TRADES, 100);
});

test("an unproven pair still shows the stretch but cannot be published", () => {
  const plan = planPairsSignal(signal, unvalidated);
  assert.ok(plan, "the signal is still reported for display");
  assert.equal(plan.publishable, false);
  assert.equal(plan.riskMultiplier, 0, "no position size at all while unproven");
  assert.match(plan.reason, /Withheld/);
});

test("no stretch means no plan", () => {
  assert.equal(planPairsSignal(null, validated), null);
});
