import test from "node:test";
import assert from "node:assert/strict";
import {
  candleExtremesSince,
  evaluateSignalLifecycleTick,
  validateDirectionalEntry,
  type ScalpingSignalRecord,
} from "./scalpingCore";

const SETUP_MS = Date.parse("2026-12-30T10:00:00.000Z");
const BAR_BEFORE_MS = Date.parse("2026-12-30T09:55:00.000Z");
const BAR_AFTER_MS = Date.parse("2026-12-30T10:05:00.000Z");

function baseSignal(overrides?: Partial<ScalpingSignalRecord>): ScalpingSignalRecord {
  return {
    id: "scalp_test",
    dedupeKey: "dk",
    symbol: "XAUUSD",
    direction: "BUY",
    timeframe: "5m",
    entryPrice: 100,
    entryLow: 99.8,
    entryHigh: 100.2,
    stopLoss: 99.4,
    takeProfit: 101.8,
    takeProfit2: 102.4,
    invalidationLevel: 99.4,
    riskRewardRatio: 3,
    setupName: "Test Setup",
    marketBias: "Bullish",
    htfBias: "Bullish",
    technicalExplanation: "test",
    confidenceScore: 84,
    spreadBps: 2,
    spreadStatus: "ok",
    spreadLabel: "Spread 2.00 bps (max 18 bps)",
    status: "Waiting for retracement",
    createdAt: "2026-12-30T10:00:00.000Z",
    updatedAt: "2026-12-30T10:00:00.000Z",
    triggeredAt: null,
    closedAt: null,
    closePrice: null,
    outcomeReason: null,
    realizedRMultiple: null,
    durationMinutes: null,
    provider: "TradingView",
    checklist: [],
    ...overrides,
  };
}

test("candleExtremesSince ignores extremes from a bar that opened before the reference moment", () => {
  const stale = candleExtremesSince({
    price: 100.1,
    candleHigh: 101,
    candleLow: 98.5,
    candleStartMs: BAR_BEFORE_MS,
    referenceMs: SETUP_MS,
  });
  assert.deepEqual(stale, { high: 100.1, low: 100.1 });

  const fresh = candleExtremesSince({
    price: 100.1,
    candleHigh: 101,
    candleLow: 98.5,
    candleStartMs: BAR_AFTER_MS,
    referenceMs: SETUP_MS,
  });
  assert.deepEqual(fresh, { high: 101, low: 98.5 });
});

test("candleExtremesSince keeps working when bar timestamps are unavailable", () => {
  const result = candleExtremesSince({ price: 100, candleHigh: 100.4, candleLow: 99.1 });
  assert.deepEqual(result, { high: 100.4, low: 99.1 });
});

test("a BUY setup is not invalidated by a low that printed before the setup existed", () => {
  const shared = {
    direction: "BUY" as const,
    setupConfirmed: true,
    entryLow: 99.8,
    entryHigh: 100.2,
    stopLoss: 99.4,
    takeProfit: 101.8,
    invalidationLevel: 99.4,
    currentPrice: 100.6,
    spreadBps: 2,
    maxSpreadBps: 18,
  };

  const stale = validateDirectionalEntry({
    ...shared,
    candleHigh: 100.7,
    candleLow: 98.9,
    candleStartMs: BAR_BEFORE_MS,
    referenceMs: SETUP_MS,
  });
  assert.equal(stale.state, "waiting_for_retracement");

  const fresh = validateDirectionalEntry({
    ...shared,
    candleHigh: 100.7,
    candleLow: 98.9,
    candleStartMs: BAR_AFTER_MS,
    referenceMs: SETUP_MS,
  });
  assert.equal(fresh.state, "invalidated");
});

test("a stale bar high cannot fake 'target reached before fill'", () => {
  const common = {
    direction: "BUY" as const,
    setupConfirmed: true,
    entryLow: 99.8,
    entryHigh: 100.2,
    stopLoss: 99.4,
    takeProfit: 101.8,
    invalidationLevel: 99.4,
    currentPrice: 100.3,
    spreadBps: 2,
    maxSpreadBps: 18,
  };

  const stale = validateDirectionalEntry({
    ...common,
    candleHigh: 102.4,
    candleLow: 100.1,
    candleStartMs: BAR_BEFORE_MS,
    referenceMs: SETUP_MS,
  });
  assert.equal(stale.state, "waiting_for_retracement");

  const fresh = validateDirectionalEntry({
    ...common,
    candleHigh: 102.4,
    candleLow: 100.1,
    candleStartMs: BAR_AFTER_MS,
    referenceMs: SETUP_MS,
  });
  assert.equal(fresh.state, "missed_entry");
  assert.equal(fresh.missedEntry, true);
});

test("an active trade is stopped only by price action after the trigger", () => {
  const active = baseSignal({
    status: "Entry triggered",
    triggeredPrice: 100,
    triggeredAt: "2026-12-30T10:10:00.000Z",
  });
  const triggerMs = Date.parse(active.triggeredAt as string);

  const staleBar = evaluateSignalLifecycleTick(active, 100.4, {
    candleHigh: 100.5,
    candleLow: 99.0,
    candleStartMs: Date.parse("2026-12-30T10:05:00.000Z"),
    nowIso: "2026-12-30T10:11:00.000Z",
    spreadBps: 2,
  });
  assert.equal(staleBar.updated.status, "Entry triggered");
  assert.equal(staleBar.transition, undefined);

  const postTriggerBar = evaluateSignalLifecycleTick(active, 100.4, {
    candleHigh: 100.5,
    candleLow: 99.0,
    candleStartMs: triggerMs + 5 * 60_000,
    nowIso: "2026-12-30T10:16:00.000Z",
    spreadBps: 2,
  });
  assert.equal(postTriggerBar.updated.status, "SL reached");
  assert.equal(postTriggerBar.transition, "sl_reached");
});

test("live price still stops an active trade out inside the trigger bar", () => {
  const active = baseSignal({
    status: "Entry triggered",
    triggeredPrice: 100,
    triggeredAt: "2026-12-30T10:10:00.000Z",
  });
  const step = evaluateSignalLifecycleTick(active, 99.2, {
    candleHigh: 100.5,
    candleLow: 99.0,
    candleStartMs: Date.parse("2026-12-30T10:05:00.000Z"),
    nowIso: "2026-12-30T10:12:00.000Z",
    spreadBps: 2,
  });
  assert.equal(step.updated.status, "SL reached");
});
