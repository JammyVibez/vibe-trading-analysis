import test from "node:test";
import assert from "node:assert/strict";
import { assessScalpEdge, clearEdgeCache, decideEdgeGate } from "./scalpingEdgeGate";
import type { OHLCVBar, NormalizedInstrument } from "./marketData";

const instrument = { display: "BTC-USDT", assetClass: "crypto", provider: "Binance" } as unknown as NormalizedInstrument;

function flatBars(n = 300): OHLCVBar[] {
  const start = Date.parse("2026-12-01T00:00:00Z");
  return Array.from({ length: n }, (_, i) => {
    const price = 100 + Math.sin(i / 5) * 0.05;
    return {
      time: start + i * 5 * 60_000,
      date: new Date(start + i * 5 * 60_000).toISOString(),
      open: price, high: price + 0.02, low: price - 0.02, close: price, volume: 10,
    } as OHLCVBar;
  });
}

test("a losing engine is not validated and says so", () => {
  const verdict = decideEdgeGate({ trades: 20, expectancyR: -0.8, winRatePct: 12 });
  assert.equal(verdict.validated, false);
  assert.match(verdict.reason, /withheld until it turns positive/);
  assert.equal(verdict.expectancyR, -0.8);
});

test("a thin sample is not validated, even when it looks profitable", () => {
  const verdict = decideEdgeGate({ trades: 3, expectancyR: 1.2, winRatePct: 66 });
  assert.equal(verdict.validated, false);
  assert.match(verdict.reason, /not enough evidence/);
});

test("a positive expectancy on a real sample is validated", () => {
  const verdict = decideEdgeGate({ trades: 25, expectancyR: 0.31, winRatePct: 41 });
  assert.equal(verdict.validated, true);
  assert.match(verdict.reason, /0.31R over 25 trades/);
});

test("assessment is cached per instrument so the analysis path is not re-measured every tick", async () => {
  clearEdgeCache();
  const bars = flatBars();
  const params = {
    symbol: "BTC-USDT", timeframe: "5m", instrument, source: "Binance", bars,
  };
  const first = await assessScalpEdge({ ...params, now: 1_000_000 });
  const second = await assessScalpEdge({ ...params, now: 1_000_000 + 60_000 });
  assert.equal(first.evaluatedAt, second.evaluatedAt, "second call must reuse the cached assessment");

  const third = await assessScalpEdge({ ...params, now: 1_000_000 + 46 * 60_000 });
  assert.notEqual(third.evaluatedAt, first.evaluatedAt, "cache must expire after the TTL");
});

test("no setups means no validation, never a silent pass", async () => {
  clearEdgeCache();
  const verdict = await assessScalpEdge({
    symbol: "BTC-USDT", timeframe: "5m", instrument, source: "Binance", bars: flatBars(),
  });
  assert.equal(verdict.validated, false);
  assert.equal(verdict.trades, 0);
});
