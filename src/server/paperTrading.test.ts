import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createPaperAccount,
  currentEquity,
  loadPaperAccount,
  markOpenPositions,
  openPaperPosition,
  riskAmountFor,
  savePaperAccount,
  settlePaperPositions,
  summarisePaperAccount,
} from "./paperTrading";

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "dpx-paper-"));

const signalRequest = {
  symbolA: "XAUUSD",
  symbolB: "XAGUSD",
  spreadSide: "short_spread" as const,
  directionA: "SELL" as const,
  directionB: "BUY" as const,
  entryZ: 2.4,
  stopZ: 3.5,
  targetZ: 0,
  timeframe: "1h",
};

test("a five dollar book risks five cents a trade, quarter sized, not five dollars", () => {
  const account = createPaperAccount({ startingBalance: 5, riskPerTradePct: 1, riskMultiplier: 0.25 });
  assert.equal(account.balance, 5);
  // 1% of $5 = $0.05, at quarter size = $0.0125.
  assert.equal(riskAmountFor(account), 0.0125);
});

test("risk is a slice of current equity, so it grows with the account", () => {
  const account = { ...createPaperAccount({ startingBalance: 5 }), balance: 20 };
  assert.equal(riskAmountFor(account), 0.05);
});

test("opening a position books dollars at risk, not a notional lot size", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  assert.equal(account.open.length, 1);
  assert.equal(account.open[0].riskAmount, 0.0125);
  assert.equal(account.open[0].spreadSide, "short_spread");
});

test("a position cannot be opened twice on the same pair", () => {
  const once = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  const twice = openPaperPosition(once, signalRequest);
  assert.equal(twice.open.length, 1);
});

test("reversion to the target pays the measured R, and balance compounds", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  // short_spread entered at z=2.4 with stop 3.5: risk is 1.1 z. Back to z=0 is +2.18R.
  const settled = settlePaperPositions(account, { "XAUUSD/XAGUSD": 0 }, "2026-12-31T10:00:00.000Z");
  assert.equal(settled.closed.length, 1);
  assert.equal(settled.closed[0].outcome, "WIN");
  assert.equal(settled.closed[0].r, 2.182);
  const expectedPnl = Number((2.1818 * 0.0125).toFixed(6));
  assert.ok(Math.abs(settled.closed[0].pnl - expectedPnl) < 1e-6);
  assert.ok(settled.balance > 5, "a win must raise the balance");
  assert.equal(settled.open.length, 0);
});

test("a stop costs exactly the risked amount, never more", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  const settled = settlePaperPositions(account, { "XAUUSD/XAGUSD": 3.6 });
  assert.equal(settled.closed[0].outcome, "LOSS");
  assert.equal(settled.closed[0].r, -1);
  assert.equal(settled.balance, 5 - 0.0125);
});

test("a position with no stretch yet stays open and marks to market", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  const settled = settlePaperPositions(account, { "XAUUSD/XAGUSD": 2.0 });
  assert.equal(settled.open.length, 1, "not at target, not at stop");
  const equity = currentEquity(settled, { "XAUUSD/XAGUSD": 2.0 });
  assert.ok(equity > 5, "half way to target is worth something");
  assert.ok(equity < 5 + 0.0125 * 2.2, "but not more than a full win");
});

test("a long spread is settled on the opposite side", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), {
    ...signalRequest,
    spreadSide: "long_spread",
    entryZ: -2.2,
  });
  const win = settlePaperPositions(account, { "XAUUSD/XAGUSD": 0 });
  assert.equal(win.closed[0].outcome, "WIN");
  const loss = settlePaperPositions(account, { "XAUUSD/XAGUSD": -3.6 });
  assert.equal(loss.closed[0].outcome, "LOSS");
});

test("the book survives a restart", () => {
  const dir = tmpDir();
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  savePaperAccount(account, dir);
  const reloaded = loadPaperAccount(account.id, dir);
  assert.equal(reloaded.open.length, 1);
  assert.equal(reloaded.balance, 5);
  assert.equal(reloaded.startingBalance, 5);
});

test("a missing or corrupt book starts clean at five dollars rather than throwing", () => {
  const dir = tmpDir();
  assert.equal(loadPaperAccount("absent", dir).balance, 5);
  fs.writeFileSync(path.join(dir, "paper-broken.json"), "{not json", "utf8");
  assert.equal(loadPaperAccount("broken", dir).balance, 5);
});

test("the summary reports growth against the starting balance", () => {
  const account = { ...createPaperAccount({ startingBalance: 5 }), balance: 5.5 };
  const summary = summarisePaperAccount(account);
  assert.equal(summary.growthPct, 10);
  assert.equal(summary.startingBalance, 5);
  assert.equal(summary.trades, 0);
  assert.equal(summary.winRatePct, null, "no trades means no win rate, not 0%");
});

const withLevels = {
  legA: { symbol: "XAUUSD", direction: "BUY" as const, entry: 3582.42, stop: 3542.3, tp1: 3631.81, tp2: 3656.76, tp3: 3681.88 },
  legB: { symbol: "XAGUSD", direction: "SELL" as const, entry: 42.973, stop: 43.46, tp1: 42.389, tp2: 42.099, tp3: 41.812 },
  z: { entry: -2.48, stop: -3.5, tp1: -1.24, tp2: -0.62, tp3: 0 },
  r: { stop: -1, tp1: 1.12, tp2: 1.82, tp3: 2.43 },
  assumed: "test",
};

test("the ladder is kept with the position it was priced for", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), {
    ...signalRequest,
    levels: withLevels,
  });
  assert.deepEqual(account.open[0].levels, withLevels);
});

test("an open position is marked to its own live R, not just booked", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), {
    ...signalRequest,
    levels: withLevels,
  });
  // entry z 2.4, stop 3.5: z=1.0 has travelled 1.4 of the 1.1 risk.
  const [view] = markOpenPositions(account, { "XAUUSD/XAGUSD": 1.0 });
  assert.equal(view.currentZ, 1);
  assert.equal(view.r, 1.273);
  assert.equal(view.pnl, Number((1.2727 * 0.0125).toFixed(6)));
  assert.deepEqual(view.levels, withLevels);
});

test("progress runs from zero at entry to a hundred at target", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  const key = { "XAUUSD/XAGUSD": 0 };
  assert.equal(markOpenPositions(account, { "XAUUSD/XAGUSD": 2.4 })[0].progressPct, 0);
  assert.equal(markOpenPositions(account, key)[0].progressPct, 100);
  const half = markOpenPositions(account, { "XAUUSD/XAGUSD": 1.2 })[0].progressPct!;
  assert.ok(half > 45 && half < 55, `half way should read about 50, got ${half}`);
});

test("a position past its stop reports negative R rather than being hidden", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  const [view] = markOpenPositions(account, { "XAUUSD/XAGUSD": 4.6 });
  assert.ok(view.r !== null && view.r < -1, "worse than -1R is reported as such");
  assert.equal(view.progressPct, 0, "progress cannot go negative");
});

test("a pair with no quote is unmarked, never zero", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), signalRequest);
  const [view] = markOpenPositions(account, {});
  assert.equal(view.currentZ, null);
  assert.equal(view.r, null);
  assert.equal(view.pnl, null);
  assert.equal(view.progressPct, null);
});

test("the summary carries the marked positions alongside the totals", () => {
  const account = openPaperPosition(createPaperAccount({ startingBalance: 5 }), {
    ...signalRequest,
    levels: withLevels,
  });
  const summary = summarisePaperAccount(account, { "XAUUSD/XAGUSD": 1.0 });
  assert.equal(summary.openPositions, 1);
  assert.equal(summary.positions.length, 1);
  assert.equal(summary.positions[0].r, 1.273);
  assert.ok(summary.equity > summary.balance, "equity must reflect the open profit");
});
