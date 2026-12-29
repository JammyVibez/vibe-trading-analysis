import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHumanTraderNarrative,
  buildThreeLevelConfirmation,
  evaluateSignalLiveCheckIn,
  inferPipSizeForSymbol,
} from "./signalConfirmation";
import { mergeVaultSignals, summarizeVault, type VaultSignalRecord } from "./signalVault";

test("inferPipSizeForSymbol handles FX, JPY, metals, indices, and crypto accurately", () => {
  assert.equal(inferPipSizeForSymbol("EURUSD"), 0.0001);
  assert.equal(inferPipSizeForSymbol("USDJPY"), 0.01);
  assert.equal(inferPipSizeForSymbol("XAUUSD"), 0.1);
  assert.equal(inferPipSizeForSymbol("XAGUSD"), 0.01);
  assert.equal(inferPipSizeForSymbol("NAS100"), 1);
  assert.equal(inferPipSizeForSymbol("BTCUSDT"), 10);
  assert.equal(inferPipSizeForSymbol("ETHUSDT"), 1);
});

test("buildThreeLevelConfirmation marks 3/3 aligned BUY setup as READY_TO_PLACE", () => {
  const report = buildThreeLevelConfirmation({
    action: "BUY",
    tradingViewRecommendScore: 0.55,
    tradingViewRatingLabel: "Strong Buy",
    tradingViewRsi: 61,
    tradingViewAdx: 29,
    crossMarketStatus: "supports",
    crossMarketSummary: "DXY easing supports gold and EURUSD longs",
    htfBias: "Bullish",
    trend: "Bullish",
    latestEvent: "Bullish BOS",
    currentZone: "Discount",
    inOteZone: true,
    activeObs: 2,
    activeFvgs: 1,
    recentSweeps: ["Sell-side liquidity sweep (SSL)"],
    riskRewardRatio: 2.3,
  });

  assert.equal(report.confirmingCount, 3);
  assert.equal(report.conflictingCount, 0);
  assert.equal(report.readiness, "READY_TO_PLACE");
  assert.equal(report.readyToPlace, true);
  assert.match(report.agreementLabel, /3\/3/);
  assert.equal(report.levels.length, 3);
});

test("buildThreeLevelConfirmation detects conflict across levels and refuses READY_TO_PLACE", () => {
  const report = buildThreeLevelConfirmation({
    action: "BUY",
    tradingViewRecommendScore: -0.45,
    tradingViewRatingLabel: "Sell",
    tradingViewRsi: 38,
    crossMarketStatus: "conflicts",
    crossMarketSummary: "DXY surging against longs",
    htfBias: "Bearish",
    trend: "Bearish",
    latestEvent: "Bearish CHOCH",
    currentZone: "Premium",
    inOteZone: false,
    activeObs: 0,
    activeFvgs: 0,
    recentSweeps: ["Buy-side liquidity sweep (BSL)"],
    riskRewardRatio: 2.0,
  });

  assert.equal(report.readyToPlace, false);
  assert.equal(report.readiness, "SKIP_CONFLICT");
  assert.ok(report.conflictingCount >= 2);
  assert.ok(report.conflictDetails.length >= 2);
});

test("buildThreeLevelConfirmation blocks even 3/3 setups when hard risk filter is active", () => {
  const report = buildThreeLevelConfirmation({
    action: "SELL",
    tradingViewRecommendScore: -0.5,
    tradingViewRsi: 39,
    crossMarketStatus: "supports",
    htfBias: "Bearish",
    trend: "Bearish",
    latestEvent: "Bearish BOS",
    currentZone: "Premium",
    inOteZone: true,
    activeObs: 1,
    activeFvgs: 1,
    recentSweeps: ["Buy-side liquidity sweep (BSL)"],
    riskRewardRatio: 2.1,
    hardBlocked: true,
    hardBlockReason: "Closed / rollover low-liquidity window",
  });

  assert.equal(report.readyToPlace, false);
  assert.equal(report.readiness, "SKIP_CONFLICT");
  assert.match(report.conflictDetails[0], /Hard risk\/regime filter/i);
});

test("evaluateSignalLiveCheckIn detects AT_ENTRY, MISSED_ENTRY, SL_BREACHED, TP1_HIT, LIQUIDITY_SWEPT, and STALE_DATA", () => {
  const base = {
    symbol: "EURUSD",
    action: "BUY" as const,
    priceAtScan: 1.0805,
    entryLow: 1.08,
    entryHigh: 1.081,
    stopLoss: 1.078,
    takeProfit1: 1.084,
    takeProfit2: 1.086,
    takeProfit3: 1.089,
    invalidationLevel: 1.078,
    atr: 0.0012,
    dataAgeMinutes: 1,
    provider: "TradingView (FX:EURUSD)",
  };

  const atEntry = evaluateSignalLiveCheckIn({ ...base, livePrice: 1.0806 });
  assert.equal(atEntry.verdict, "AT_ENTRY");
  assert.equal(atEntry.safeToPlace, true);

  const missed = evaluateSignalLiveCheckIn({ ...base, livePrice: 1.083 });
  assert.equal(missed.verdict, "MISSED_ENTRY");
  assert.equal(missed.safeToPlace, false);

  const tp1 = evaluateSignalLiveCheckIn({ ...base, livePrice: 1.0832, recentHigh: 1.0842 });
  assert.equal(tp1.verdict, "TP1_HIT");
  assert.equal(tp1.safeToPlace, false);

  const sl = evaluateSignalLiveCheckIn({ ...base, livePrice: 1.0792, recentLow: 1.0778 });
  assert.equal(sl.verdict, "SL_BREACHED");
  assert.equal(sl.safeToPlace, false);

  const swept = evaluateSignalLiveCheckIn({
    ...base,
    livePrice: 1.0804,
    recentSweeps: ["Buy-side liquidity sweep (BSL)"],
  });
  assert.equal(swept.verdict, "LIQUIDITY_SWEPT");
  assert.equal(swept.safeToPlace, false);

  const stale = evaluateSignalLiveCheckIn({ ...base, livePrice: 1.0805, dataAgeMinutes: 95 });
  assert.equal(stale.verdict, "STALE_DATA");
  assert.equal(stale.safeToPlace, false);

  // SELL branch check
  const sellMissed = evaluateSignalLiveCheckIn({
    symbol: "EURUSD",
    action: "SELL",
    priceAtScan: 1.085,
    entryLow: 1.0845,
    entryHigh: 1.0855,
    stopLoss: 1.0875,
    takeProfit1: 1.0815,
    takeProfit2: 1.079,
    takeProfit3: 1.076,
    livePrice: 1.082,
    atr: 0.0012,
    dataAgeMinutes: 1,
  });
  assert.equal(sellMissed.verdict, "MISSED_ENTRY");
  assert.equal(sellMissed.safeToPlace, false);
});

test("buildHumanTraderNarrative writes natural trader commentary reflecting live status and conflicts", () => {
  const threeLevel = buildThreeLevelConfirmation({
    action: "BUY",
    tradingViewRecommendScore: 0.5,
    tradingViewRsi: 60,
    crossMarketStatus: "supports",
    htfBias: "Bullish",
    trend: "Bullish",
    latestEvent: "Bullish BOS",
    currentZone: "Discount",
    inOteZone: true,
    activeObs: 1,
    activeFvgs: 1,
    recentSweeps: ["SSL sweep"],
    riskRewardRatio: 2.1,
  });

  const missedCheck = evaluateSignalLiveCheckIn({
    symbol: "XAUUSD",
    action: "BUY",
    priceAtScan: 3580,
    entryLow: 3578,
    entryHigh: 3582,
    stopLoss: 3570,
    takeProfit1: 3592,
    livePrice: 3590,
    atr: 4,
    dataAgeMinutes: 1,
  });

  const read = buildHumanTraderNarrative({
    symbol: "XAUUSD",
    timeframe: "15m",
    action: "BUY",
    entryZoneText: "3578 - 3582",
    stopLoss: 3570,
    takeProfit1: 3592,
    takeProfit2: 3600,
    riskRewardRatio: 2.1,
    tradingSession: "London / NY Overlap",
    currentZone: "Discount",
    latestEvent: "Bullish BOS",
    threeLevel,
    liveCheckIn: missedCheck,
  });

  assert.equal(read.toneLabel, "Missed — Do Not Chase");
  assert.match(read.patienceAndTrigger, /leave it alone/i);
  assert.ok(read.fullNote.length > 200);
});

test("mergeVaultSignals preserves saved bookmarks, notes, and deleted tombstones across rescans", () => {
  const threeLevel = buildThreeLevelConfirmation({ action: "BUY", riskRewardRatio: 2 });
  const liveCheckIn = evaluateSignalLiveCheckIn({
    symbol: "BTCUSDT",
    action: "BUY",
    priceAtScan: 95000,
    entryLow: 94800,
    entryHigh: 95100,
    stopLoss: 94200,
    takeProfit1: 96000,
    livePrice: 95000,
  });
  const humanTraderRead = buildHumanTraderNarrative({
    symbol: "BTCUSDT",
    timeframe: "15m",
    action: "BUY",
    entryZoneText: "94800 - 95100",
    stopLoss: 94200,
    takeProfit1: 96000,
    takeProfit2: 97000,
    riskRewardRatio: 2,
    tradingSession: "NY",
    threeLevel,
    liveCheckIn,
  });

  const baseRecord: VaultSignalRecord = {
    id: "sig-1",
    symbol: "BTCUSDT",
    displayLabel: "BTCUSDT",
    timeframe: "15m",
    source: "sniper_scanner",
    scannedAt: "2026-12-29T06:00:00.000Z",
    updatedAt: "2026-12-29T06:00:00.000Z",
    category: "sniper_entry",
    categoryLabel: "Sniper Entry",
    action: "BUY",
    bias: "Bullish",
    htfBias: "Bullish",
    setupQuality: 85,
    directionalConfidence: 82,
    compositeScore: 84,
    riskRewardRatio: 2,
    priceAtScan: 95000,
    entryZoneText: "94800 - 95100",
    entryLow: 94800,
    entryHigh: 95100,
    stopLoss: 94200,
    takeProfit1: 96000,
    takeProfit2: 97000,
    takeProfit3: 98000,
    invalidationLevel: 94200,
    selectedShortTermTargetPips: 30,
    provider: "Binance",
    tradingSession: "NY",
    currentZone: "Discount",
    latestEvent: "Bullish BOS",
    trend: "Bullish",
    inOteZone: true,
    activeObs: 1,
    activeFvgs: 1,
    recentSweeps: [],
    macroCautionReason: null,
    mistakeWarnings: [],
    hardBlocked: false,
    hardBlockReason: null,
    threeLevel,
    liveCheckIn,
    humanTraderRead,
    saved: true,
    savedAt: "2026-12-29T06:05:00.000Z",
    followUpStatus: "placed",
    adminNotes: "Entered half size on London retest",
  };

  const incomingFresh: VaultSignalRecord = {
    ...baseRecord,
    saved: false,
    savedAt: null,
    followUpStatus: "watching",
    adminNotes: "",
    setupQuality: 90,
  };
  const deletedIncoming: VaultSignalRecord = {
    ...baseRecord,
    id: "sig-deleted",
  };

  const merged = mergeVaultSignals([baseRecord], [incomingFresh, deletedIncoming], ["sig-deleted"]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, "sig-1");
  assert.equal(merged[0].saved, true);
  assert.equal(merged[0].followUpStatus, "placed");
  assert.equal(merged[0].adminNotes, "Entered half size on London retest");
  assert.equal(merged[0].setupQuality, 90);

  const summary = summarizeVault(merged);
  assert.equal(summary.total, 1);
  assert.equal(summary.saved, 1);
});
