import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSymbol,
  resolveTradingViewBidAsk,
  spreadBpsFromBidAsk,
} from "./marketData";

type Quote = Parameters<typeof resolveTradingViewBidAsk>[1];

function quote(overrides: Partial<NonNullable<Quote>> = {}): NonNullable<Quote> {
  return {
    ticker: "FX:EURUSD",
    close: 1.05947,
    volume: null,
    changePct: null,
    high: null,
    low: null,
    bid: 1.05946,
    ask: 1.05948,
    updateMode: "streaming",
    ...overrides,
  };
}

test("spreadBpsFromBidAsk converts a two-sided quote to basis points", () => {
  assert.equal(spreadBpsFromBidAsk(1.05946, 1.05948), 0.1888);
  assert.equal(spreadBpsFromBidAsk(50_000, 50_000.01), 0.002);
});

test("spreadBpsFromBidAsk refuses incomplete or crossed books", () => {
  assert.equal(spreadBpsFromBidAsk(null, 1.1), null);
  assert.equal(spreadBpsFromBidAsk(1.1, null), null);
  assert.equal(spreadBpsFromBidAsk(0, 1.1), null);
  assert.equal(spreadBpsFromBidAsk(1.2, 1.1), null);
});

test("a streaming quote supplies bid, ask and spread directly", async () => {
  const inst = normalizeSymbol("EUR-USD");
  const result = await resolveTradingViewBidAsk(inst, quote());

  assert.equal(result.bestBid, 1.05946);
  assert.equal(result.bestAsk, 1.05948);
  assert.equal(result.spreadBps, 0.1888);
  assert.equal(result.source, "FX:EURUSD");
  assert.match(result.note, /FX:EURUSD/);
});

test("a single-price quote with no CFD proxy reports the missing feed", async () => {
  const inst = normalizeSymbol("AAPL");
  const result = await resolveTradingViewBidAsk(
    inst,
    quote({ ticker: "NASDAQ:AAPL", bid: null, ask: null })
  );

  assert.equal(result.bestBid, null);
  assert.equal(result.spreadBps, null);
  assert.match(result.note, /single price/);
});

test("a delayed quote is rejected instead of reporting a stale spread", async () => {
  const inst = normalizeSymbol("AAPL");
  const result = await resolveTradingViewBidAsk(
    inst,
    quote({ ticker: "NASDAQ:AAPL", bid: 100, ask: 100.5, updateMode: "delayed_streaming_900" })
  );

  assert.equal(result.bestBid, null);
  assert.equal(result.spreadBps, null);
  assert.match(result.note, /delayed_streaming_900/);
});
