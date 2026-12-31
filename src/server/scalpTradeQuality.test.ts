import assert from "node:assert/strict";
import test from "node:test";
import {
  assessScalpQuality,
  classifyScalpSession,
  describeScalpQuality,
} from "./scalpTradeQuality.js";
import { gateAdminSignalPublication } from "./adminSignalGate.js";

const at = (iso: string) => new Date(iso);

test("London/New York overlap is the best session for FX scalps", () => {
  const overlap = classifyScalpSession("forex", at("2026-12-31T13:00:00Z"));
  assert.equal(overlap.session, "london_newyork_overlap");
  assert.equal(overlap.multiplier, 1);
});

test("Asian session discounts FX setups and off-hours discounts them harder", () => {
  const asia = classifyScalpSession("forex", at("2026-12-31T03:00:00Z"));
  const closed = classifyScalpSession("forex", at("2026-12-31T22:00:00Z"));
  assert.equal(asia.session, "asia");
  assert.ok(asia.multiplier < 0.8);
  assert.equal(closed.session, "off_hours");
  assert.ok(closed.multiplier < asia.multiplier);
});

test("crypto is tradable around the clock but discounted in the small hours", () => {
  assert.equal(classifyScalpSession("crypto", at("2026-12-31T03:00:00Z")).multiplier, 0.75);
  assert.equal(classifyScalpSession("crypto", at("2026-12-31T14:00:00Z")).multiplier, 1);
});

test("a target smaller than four times the spread is rejected", () => {
  const result = assessScalpQuality({
    symbol: "EURUSD",
    assetClass: "forex",
    direction: "BUY",
    entryZone: "1.0850 - 1.0852",
    stopLoss: "1.0840",
    takeProfit1: "1.0857",
    livePrice: 1.0851,
    spreadBps: 5,
    now: at("2026-12-31T13:00:00Z"),
  });
  assert.equal(result.allowed, false);
  assert.equal(result.grade, "reject");
  assert.match(result.reasons.join(" "), /spread/);
});

test("a healthy 15m scalp grades A in the London session", () => {
  const result = assessScalpQuality({
    symbol: "EURUSD",
    assetClass: "forex",
    direction: "BUY",
    entryZone: "1.0850 - 1.0852",
    stopLoss: "1.0838",
    takeProfit1: "1.0880",
    livePrice: 1.0851,
    spreadBps: 0.6,
    atr: 0.0012,
    now: at("2026-12-31T13:00:00Z"),
  });
  assert.equal(result.allowed, true);
  assert.equal(result.grade, "A");
  assert.equal(result.scoreMultiplier, 1);
});

test("a target inside market noise is rejected against ATR", () => {
  const result = assessScalpQuality({
    symbol: "BTCUSDT",
    assetClass: "crypto",
    direction: "BUY",
    entryZone: "100000 - 100100",
    stopLoss: "99700",
    takeProfit1: "100140",
    livePrice: 100050,
    atr: 400,
    now: at("2026-12-31T14:00:00Z"),
  });
  assert.equal(result.allowed, false);
  assert.match(result.reasons.join(" "), /too small to clear noise/);
});

test("price that already ran past the zone is a chase, not an entry", () => {
  const result = assessScalpQuality({
    symbol: "XAUUSD",
    assetClass: "commodity",
    direction: "BUY",
    entryZone: "2650.0 - 2651.0",
    stopLoss: "2644.0",
    takeProfit1: "2668.0",
    livePrice: 2660,
    atr: 6,
    now: at("2026-12-31T14:00:00Z"),
  });
  assert.equal(result.allowed, false);
  assert.match(result.reasons.join(" "), /chasing/);
});

test("an opposing live signal blocks a new one on the same instrument", () => {
  const result = assessScalpQuality({
    symbol: "BTCUSDT",
    assetClass: "crypto",
    direction: "BUY",
    entryZone: "100000 - 100100",
    stopLoss: "99700",
    takeProfit1: "101000",
    livePrice: 100050,
    atr: 400,
    activeDirections: ["SELL"],
    now: at("2026-12-31T14:00:00Z"),
  });
  assert.equal(result.allowed, false);
  assert.match(result.reasons.join(" "), /Conflicting SELL/);
});

test("risk/reward below the floor is rejected", () => {
  const result = assessScalpQuality({
    symbol: "EURUSD",
    assetClass: "forex",
    direction: "SELL",
    entryZone: "1.0850 - 1.0852",
    stopLoss: "1.0870",
    takeProfit1: "1.0845",
    livePrice: 1.0851,
    spreadBps: 0.6,
    now: at("2026-12-31T13:00:00Z"),
  });
  assert.equal(result.allowed, false);
  assert.match(result.reasons.join(" "), /Risk\/reward/);
});

test("NO TRADE directions never pass the scalp gate", () => {
  const result = assessScalpQuality({
    symbol: "EURUSD",
    direction: "NO TRADE",
    entryZone: "1.0850 - 1.0852",
    now: at("2026-12-31T13:00:00Z"),
  });
  assert.equal(result.allowed, false);
  assert.equal(result.scoreMultiplier, 0);
});

test("quality summary names the grade, session and cost multiples", () => {
  const result = assessScalpQuality({
    symbol: "EURUSD",
    assetClass: "forex",
    direction: "BUY",
    entryZone: "1.0850 - 1.0852",
    stopLoss: "1.0838",
    takeProfit1: "1.0880",
    livePrice: 1.0851,
    spreadBps: 0.6,
    atr: 0.0012,
    now: at("2026-12-31T13:00:00Z"),
  });
  const summary = describeScalpQuality(result);
  assert.match(summary, /Scalp grade A/);
  assert.match(summary, /london_newyork_overlap/);
  assert.match(summary, /spread/);
});

test("manual publication of a detached entry zone is blocked", async () => {
  const gate = await gateAdminSignalPublication({
    symbol: "EURUSD",
    direction: "BUY",
    entryZone: "1.0818 - 1.0824",
    stopLoss: "1.0800",
    takeProfit1: "1.0900",
    timeframe: "15m",
  });
  assert.equal(gate.allowed, false);
  assert.match(String(gate.reason), /rejected|Cannot verify/);
});

test("a missing live price needs an explicit override, and the override cannot rescue a detached zone", async () => {
  const input = {
    symbol: "EURUSD",
    direction: "BUY" as const,
    entryZone: "1.0818 - 1.0824",
    stopLoss: "1.0800",
    takeProfit1: "1.0900",
    timeframe: "15m",
  };
  const probe = await gateAdminSignalPublication(input);
  const overridden = await gateAdminSignalPublication({ ...input, allowUnverifiedLevels: true });
  if (probe.livePrice === null) {
    assert.equal(overridden.allowed, true, "unverified levels publish only with the explicit override");
  } else {
    assert.equal(overridden.allowed, false, "a live-price rejection is not overridable");
  }
});
