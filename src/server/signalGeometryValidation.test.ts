import assert from "node:assert/strict";
import test from "node:test";

import { maxEntryDistanceBpsFor, validateSignalGeometry } from "./signalGeometryValidation.js";

test("a zone anchored near spot passes", () => {
  const result = validateSignalGeometry({
    direction: "BUY",
    entryZone: "1.0575 - 1.0580",
    stopLoss: "1.0555",
    takeProfit1: "1.0620",
    livePrice: 1.0578,
    timeframe: "15m",
  });
  assert.equal(result.status, "valid", result.errors.join("; "));
  assert.equal(result.errors.length, 0);
  assert.ok((result.metrics.entryDistanceBps ?? 0) < 180);
});

test("the EURUSD setup that never filled is rejected as too far from spot", () => {
  // Observed live: entry 1.0818–1.0824 while EURUSD traded 1.0578.
  const result = validateSignalGeometry({
    direction: "BUY",
    entryZone: "1.0818 – 1.0824",
    stopLoss: "1.08000",
    takeProfit1: "1.08540",
    livePrice: 1.05781,
    timeframe: "15m",
  });
  assert.equal(result.status, "invalid");
  assert.ok(result.errors.some((e) => /bps from live price/.test(e)), result.errors.join("; "));
});

test("the ETHUSDT setup quoted at 3x the market price is rejected on scale", () => {
  // Observed live: entry 3,100–3,120 while ETHUSDT traded 1,649.93.
  const result = validateSignalGeometry({
    direction: "BUY",
    entryZone: "3,100 – 3,120",
    stopLoss: "3,040",
    takeProfit1: "3,260",
    livePrice: 1649.93,
    timeframe: "15m",
  });
  assert.equal(result.status, "invalid");
  assert.ok(result.errors.some((e) => /Price scale mismatch/.test(e)), result.errors.join("; "));
  assert.ok(result.errors.some((e) => /bps from live price/.test(e)));
});

test("stop and target on the wrong side of the entry zone are rejected", () => {
  const buy = validateSignalGeometry({
    direction: "BUY",
    entryZone: "1.0580 - 1.0585",
    stopLoss: "1.0600",
    takeProfit1: "1.0570",
    livePrice: 1.0582,
    timeframe: "15m",
  });
  assert.equal(buy.status, "invalid");
  assert.ok(buy.errors.some((e) => /Stop .* is not below/.test(e)));
  assert.ok(buy.errors.some((e) => /TP1 .* is not above/.test(e)));

  const sell = validateSignalGeometry({
    direction: "SELL",
    entryZone: "1.0580 - 1.0585",
    stopLoss: "1.0560",
    takeProfit1: "1.0600",
    livePrice: 1.0582,
    timeframe: "15m",
  });
  assert.equal(sell.status, "invalid");
  assert.ok(sell.errors.some((e) => /Stop .* is not above/.test(e)));
  assert.ok(sell.errors.some((e) => /TP1 .* is not below/.test(e)));
});

test("a setup whose target is already passed is rejected as stale", () => {
  const result = validateSignalGeometry({
    direction: "BUY",
    entryZone: "1.0580 - 1.0585",
    stopLoss: "1.0560",
    takeProfit1: "1.0590",
    livePrice: 1.0595,
    timeframe: "15m",
  });
  assert.equal(result.status, "invalid");
  assert.ok(result.errors.some((e) => /already beyond TP1/.test(e)));
});

test("a setup already past its stop is rejected as invalidated", () => {
  const result = validateSignalGeometry({
    direction: "SELL",
    entryZone: "1.0580 - 1.0585",
    stopLoss: "1.0595",
    takeProfit1: "1.0550",
    livePrice: 1.0598,
    timeframe: "15m",
  });
  assert.equal(result.status, "invalid");
  assert.ok(result.errors.some((e) => /already beyond the stop/.test(e)));
});

test("without a live price the result is unverified, never silently valid", () => {
  const result = validateSignalGeometry({
    direction: "BUY",
    entryZone: "1.0580 - 1.0585",
    stopLoss: "1.0560",
    takeProfit1: "1.0620",
    livePrice: null,
    timeframe: "15m",
  });
  assert.equal(result.status, "unverified");
  assert.ok(result.warnings.some((w) => /Live price unavailable/.test(w)));
});

test("missing or unreadable levels are rejected even without a live price", () => {
  const result = validateSignalGeometry({
    direction: "BUY",
    entryZone: "",
    stopLoss: "—",
    takeProfit1: "",
    livePrice: null,
  });
  assert.equal(result.status, "invalid");
  assert.ok(result.errors.some((e) => /Entry zone/.test(e)));
  assert.ok(result.errors.some((e) => /Stop loss/.test(e)));
  assert.ok(result.errors.some((e) => /Take profit/.test(e)));
});

test("NO TRADE proposals are never blocked", () => {
  const result = validateSignalGeometry({ direction: "NO TRADE", entryZone: null, livePrice: null });
  assert.equal(result.status, "valid");
  assert.equal(result.errors.length, 0);
});

test("distance budget scales with timeframe", () => {
  assert.ok(maxEntryDistanceBpsFor("5m") < maxEntryDistanceBpsFor("1h"));
  assert.ok(maxEntryDistanceBpsFor("1h") < maxEntryDistanceBpsFor("1d"));
  assert.equal(maxEntryDistanceBpsFor("unknown"), 300);
  assert.equal(maxEntryDistanceBpsFor(null), 300);
});

test("risk/reward is computed from the parsed levels", () => {
  const result = validateSignalGeometry({
    direction: "BUY",
    entryZone: "1.0580",
    stopLoss: "1.0570",
    takeProfit1: "1.0600",
    livePrice: 1.0581,
    timeframe: "15m",
  });
  assert.equal(result.metrics.riskRewardRatio, 2);
});
