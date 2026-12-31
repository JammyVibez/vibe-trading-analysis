import test from "node:test";
import assert from "node:assert/strict";
import type { OHLCVBar } from "../marketData";
import { pairsPriceLevels } from "./pairsRelativeValue";

function bars(closes: number[]): OHLCVBar[] {
  return closes.map((c, i) => ({
    time: Date.parse("2026-12-01T00:00:00Z") + i * 3_600_000,
    date: new Date(Date.parse("2026-12-01T00:00:00Z") + i * 3_600_000).toISOString(),
    open: c,
    high: c,
    low: c,
    close: c,
    volume: 1,
  })) as OHLCVBar[];
}

/** Ratio wobbles ±1%, then the last bar stretches to +3%: a textbook short-spread setup. */
function stretchedPair() {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < 60; i++) {
    const ratio = 1 + (i % 2 === 0 ? 0.01 : -0.01);
    b.push(100);
    a.push(100 * ratio);
  }
  a[a.length - 1] = 100 * 1.03;
  return { barsA: bars(a), barsB: bars(b) };
}

test("levels are prices around the entry, with the stop beyond it and targets short of it", () => {
  const { barsA, barsB } = stretchedPair();
  const index = barsA.length - 1;
  const levels = pairsPriceLevels({ symbolA: "XAU-USD", symbolB: "XAG-USD", barsA, barsB, index, stopZ: 3.5 });
  assert.ok(levels, "a stretched ratio must be priceable");

  assert.equal(levels.legA.symbol, "XAU-USD");
  assert.equal(levels.legB.symbol, "XAG-USD");
  assert.ok(levels.z.entry > 2, "entry z must be the stretched reading");
  assert.equal(levels.legA.direction, "SELL", "the rich leg is sold");
  assert.equal(levels.legB.direction, "BUY", "the cheap leg is bought");

  // Leg A is sold: its stop is above the entry and its targets below it.
  assert.ok(levels.legA.stop > levels.legA.entry, "sell stop must sit above entry");
  assert.ok(levels.legA.tp1 < levels.legA.entry, "sell target must sit below entry");
  assert.ok(levels.legA.tp2 < levels.legA.tp1, "TP2 goes further than TP1");
  assert.ok(levels.legA.tp3 < levels.legA.tp2, "TP3 goes furthest, back to the mean");

  // Leg B is bought, so it mirrors.
  assert.ok(levels.legB.stop < levels.legB.entry, "buy stop must sit below entry");
  assert.ok(levels.legB.tp1 > levels.legB.entry, "buy target must sit above entry");
});

test("targets are ordered TP1 then TP2 then TP3 by R, and the stop is one R", () => {
  const { barsA, barsB } = stretchedPair();
  const levels = pairsPriceLevels({
    symbolA: "XAU-USD",
    symbolB: "XAG-USD",
    barsA,
    barsB,
    index: barsA.length - 1,
    stopZ: 3.5,
  })!;
  assert.equal(levels.r.stop, -1);
  assert.ok(levels.r.tp1 > 0, "TP1 must be worth something");
  assert.ok(levels.r.tp2 > levels.r.tp1, "TP2 pays more than TP1");
  assert.ok(levels.r.tp3 > levels.r.tp2, "TP3 pays most");
});

test("a long spread prices the levels the other way round", () => {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < 60; i++) {
    const ratio = 1 + (i % 2 === 0 ? 0.01 : -0.01);
    b.push(100);
    a.push(100 * ratio);
  }
  a[a.length - 1] = 100 * 0.97;
  const levels = pairsPriceLevels({
    symbolA: "XAU-USD",
    symbolB: "XAG-USD",
    barsA: bars(a),
    barsB: bars(b),
    index: a.length - 1,
    stopZ: 3.5,
  })!;
  assert.equal(levels.legA.direction, "BUY");
  assert.equal(levels.legB.direction, "SELL");
  assert.ok(levels.legA.stop < levels.legA.entry, "buy stop below entry");
  assert.ok(levels.legA.tp3 > levels.legA.entry, "buy target above entry");
});

test("a flat ratio has no levels, so nothing is invented", () => {
  const flat = bars(Array(60).fill(100));
  assert.equal(
    pairsPriceLevels({ symbolA: "A", symbolB: "B", barsA: flat, barsB: flat, index: 59, stopZ: 3.5 }),
    null
  );
});

test("levels need enough history, not just a last bar", () => {
  const { barsA, barsB } = stretchedPair();
  assert.equal(
    pairsPriceLevels({ symbolA: "A", symbolB: "B", barsA, barsB, index: 10, stopZ: 3.5 }),
    null,
    "a short window is refused rather than fudged"
  );
});
