import test from "node:test";
import assert from "node:assert/strict";
import { milestonesFromReadiness } from "./strategyScheduler";
import type { StrategyReadiness } from "./strategyReadiness";

function entry(trades: number, expectancyR: number, tradesToValidation = Math.max(0, 100 - trades)): StrategyReadiness {
  return {
    strategyId: "pairs_relative_value",
    symbol: "XAUUSD/XAGUSD",
    timeframe: "1h",
    assessment: {
      validated: expectancyR > 0,
      trades,
      expectancyR,
      winRatePct: 80,
      reason: "measured",
      evaluatedAt: "2026-12-31T00:00:00.000Z",
    },
    tradesToValidation,
  };
}

test("a strategy below the trade threshold is progress, not a decision", () => {
  const [milestone] = milestonesFromReadiness([entry(11, 1.12)]);
  assert.equal(milestone.reviewDue, false);
  assert.match(milestone.message, /11\/100 trades, 89 to go/);
});

test("reaching a hundred trades triggers a review, profitable or not", () => {
  const [winning] = milestonesFromReadiness([entry(100, 1.0)]);
  assert.equal(winning.reviewDue, true);
  assert.match(winning.message, /review size or retire it/);

  const [losing] = milestonesFromReadiness([entry(120, -0.4)]);
  assert.equal(losing.reviewDue, true, "a large negative sample is also a decision point");
});

test("one milestone per measured entry, so nothing is silently dropped", () => {
  const milestones = milestonesFromReadiness([entry(11, 1.12), entry(24, 0.79), entry(3, -0.5)]);
  assert.equal(milestones.length, 3);
  assert.equal(milestones.filter((m) => m.reviewDue).length, 0);
});
