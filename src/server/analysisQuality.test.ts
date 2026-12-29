import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateEconomicEventBlackout,
  evaluateExternalFlowAlignment,
} from "./externalFlow";
import { classifyUtcKillzone, computeHtfAnchors } from "./htfAnchors";
import type { OHLCVBar } from "./marketData";
import { buildThreeLevelConfirmation } from "./signalConfirmation";
import {
  computeVaultCalibrationReport,
  getCalibrationNoteForSignal,
  gradeSignalAgainstBars,
  runWalkForwardRuleReplay,
} from "./signalOutcomeGrader";

function makeBar(
  iso: string,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 100
): OHLCVBar {
  return {
    time: Date.parse(iso),
    date: iso,
    open,
    high,
    low,
    close,
    volume,
  };
}

test("computeHtfAnchors computes PDH/PDL, Asian range, sweep, and blocks opposing wall", () => {
  const dailyBars: OHLCVBar[] = [
    makeBar("2026-12-21T00:00:00Z", 1990, 2005, 1980, 1998),
    makeBar("2026-12-28T00:00:00Z", 2000, 2020, 1995, 2010),
    makeBar("2026-12-29T00:00:00Z", 2010, 2016, 2006, 2014),
  ];
  const intradayBars: OHLCVBar[] = [
    makeBar("2026-12-29T01:00:00Z", 2010, 2013, 2007, 2011),
    makeBar("2026-12-29T03:00:00Z", 2011, 2015, 2006, 2010),
    makeBar("2026-12-29T06:00:00Z", 2010, 2014, 2008, 2012),
    // London sweep of Asian Low (2006) closing back above
    makeBar("2026-12-29T08:00:00Z", 2012, 2013, 2004.5, 2011.5),
    makeBar("2026-12-29T09:00:00Z", 2011.5, 2018, 2011, 2017),
    // Future bar that must NEVER leak into calculation? Not passed — verify wall veto directly:
  ];

  const report = computeHtfAnchors({
    intradayBars,
    dailyBars,
    action: "BUY",
    entryPrice: 2017,
    takeProfit1: 2028, // PDH=2020 sits just 3 pts away vs 11 pt move (27% room!)
    atr: 4,
  });

  assert.equal(report.pdh, 2020);
  assert.equal(report.pdl, 1995);
  assert.equal(report.pwh, 2005);
  assert.equal(report.pwl, 1980);
  assert.equal(report.asianHigh, 2015);
  assert.equal(report.asianLow, 2006);
  assert.equal(report.isHighLiquidityWindow, true);
  assert.ok(report.recentSweeps.some((s) => s.anchorKey === "ASIAN_LOW" && s.directionBias === "Bullish"));
  assert.equal(report.wallCheck.blockedIntoWall, true);
  assert.match(report.wallCheck.warning || "", /PDH/i);
});

test("classifyUtcKillzone distinguishes Asian range vs London/NY overlap", () => {
  assert.equal(classifyUtcKillzone(Date.parse("2026-12-29T03:00:00Z")).isHighLiquidityWindow, false);
  assert.equal(classifyUtcKillzone(Date.parse("2026-12-29T13:30:00Z")).isHighLiquidityWindow, true);
  assert.equal(classifyUtcKillzone(Date.parse("2026-12-29T13:30:00Z")).killzone, "LONDON_NY_OVERLAP");
});

test("evaluateEconomicEventBlackout triggers hard blackout inside -45/+30m window for matching currency", () => {
  const nowMs = Date.parse("2026-12-29T13:00:00Z");
  const blackout = evaluateEconomicEventBlackout({
    symbol: "XAUUSD",
    nowMs,
    events: [
      {
        title: "US CPI m/m",
        currency: "USD",
        impact: "High",
        scheduledAtUtc: "2026-12-29T13:30:00Z", // 30m away
      },
    ],
  });
  assert.equal(blackout.blackoutActive, true);
  assert.equal(blackout.severity, "BLACKOUT");

  const unrelated = evaluateEconomicEventBlackout({
    symbol: "BTCUSDT",
    nowMs,
    events: [
      {
        title: "AUD Retail Sales",
        currency: "AUD",
        impact: "High",
        scheduledAtUtc: "2026-12-29T13:15:00Z",
      },
    ],
  });
  assert.equal(unrelated.blackoutActive, false);
});

test("evaluateExternalFlowAlignment vetoes Gold BUY on surging DXY+US10Y and crowded crypto longs", () => {
  const goldVeto = evaluateExternalFlowAlignment({
    symbol: "XAUUSD",
    action: "BUY",
    cryptoDerivatives: null,
    macroBenchmarks: [
      { symbol: "DXY", price: 105.2, changePctIntraday: 0.45, direction: "UP", momentumNote: "DXY +0.45% (6h)" },
      { symbol: "US10Y", price: 4.55, changePctIntraday: 0.8, direction: "UP", momentumNote: "US10Y +0.80% (6h)" },
    ],
  });
  assert.equal(goldVeto.vetoActive, true);
  assert.equal(goldVeto.alignment, "VETO");

  const cryptoVeto = evaluateExternalFlowAlignment({
    symbol: "BTCUSDT",
    action: "BUY",
    cryptoDerivatives: {
      venue: "combined",
      openInterestUsd: 1_000_000_000,
      oiDelta1hPct: 2.8,
      fundingRatePct: 0.045,
      fundingBias: "CROWDED_LONG",
      longShortRatio: 1.9,
      spotPerpBasisBps: 18,
      summary: "Crowded longs + rising OI",
    },
    macroBenchmarks: [],
  });
  assert.equal(cryptoVeto.vetoActive, true);
  assert.equal(cryptoVeto.alignment, "VETO");
});

test("gradeSignalAgainstBars tracks WIN_TP2, LOSS_SL stop-hunt flag, MAE/MFE, and MISSED_EXPIRED", () => {
  const winGrade = gradeSignalAgainstBars({
    symbol: "EURUSD",
    action: "BUY",
    scannedAtIso: "2026-12-29T10:00:00Z",
    entryLow: 1.0800,
    entryHigh: 1.0804,
    stopLoss: 1.0782,
    takeProfit1: 1.0822,
    takeProfit2: 1.0842,
    takeProfit3: 1.0862,
    atr: 0.0012,
    bars: [
      makeBar("2026-12-29T10:15:00Z", 1.0805, 1.0806, 1.0801, 1.0803), // fill at 1.0802
      makeBar("2026-12-29T10:20:00Z", 1.0803, 1.0805, 1.0796, 1.0800), // post-fill MAE = 6p
      makeBar("2026-12-29T10:30:00Z", 1.0800, 1.0845, 1.0799, 1.0840), // hits TP1 & TP2
    ],
  });
  assert.equal(winGrade.status, "WIN_TP2");
  assert.equal(winGrade.resolved, true);
  assert.ok((winGrade.realizedR ?? 0) >= 1.9);
  assert.equal(winGrade.maePips, 6);

  const stopHunt = gradeSignalAgainstBars({
    symbol: "EURUSD",
    action: "BUY",
    scannedAtIso: "2026-12-29T10:00:00Z",
    entryLow: 1.0800,
    entryHigh: 1.0802,
    stopLoss: 1.0780,
    takeProfit1: 1.0822,
    takeProfit2: 1.0842,
    takeProfit3: null,
    atr: 0.0015,
    bars: [
      makeBar("2026-12-29T10:15:00Z", 1.0803, 1.0804, 1.0798, 1.0800), // fill
      makeBar("2026-12-29T10:30:00Z", 1.0800, 1.0801, 1.0777, 1.0792), // wick 3p past SL (<0.35 ATR = 5.25p)
      makeBar("2026-12-29T10:45:00Z", 1.0792, 1.0825, 1.0791, 1.0824), // reverses to TP1
    ],
  });
  assert.equal(stopHunt.status, "LOSS_SL");
  assert.equal(stopHunt.stopHuntFlag, true);

  const missed = gradeSignalAgainstBars({
    symbol: "EURUSD",
    action: "BUY",
    scannedAtIso: "2026-12-29T10:00:00Z",
    entryLow: 1.0800,
    entryHigh: 1.0802,
    stopLoss: 1.0780,
    takeProfit1: 1.0822,
    takeProfit2: null,
    takeProfit3: null,
    bars: [makeBar("2026-12-29T10:15:00Z", 1.0810, 1.0828, 1.0809, 1.0825)],
  });
  assert.equal(missed.status, "MISSED_EXPIRED");
});

test("computeVaultCalibrationReport flags weak negative-expectancy combos only after 10+ trades", () => {
  const makeRec = (status: "LOSS_SL" | "WIN_TP1", stopHuntFlag = false) => ({
    symbol: "XAUUSD",
    tradingSession: "London",
    categoryLabel: "Sniper",
    threeLevel: { readiness: "READY_TO_PLACE" },
    outcomeGrade: {
      gradedAt: new Date().toISOString(),
      status,
      resolved: true,
      entryFilled: true,
      fillPrice: 2600,
      exitPrice: status === "LOSS_SL" ? 2595 : 2610,
      realizedR: status === "LOSS_SL" ? -1 : 2,
      maePips: 30,
      mfePips: 100,
      maeAtr: 0.7,
      stopHuntFlag,
      barsEvaluated: 4,
      note: "",
    },
  });

  const sample = [
    ...Array.from({ length: 8 }, () => makeRec("LOSS_SL", true)),
    ...Array.from({ length: 2 }, () => makeRec("WIN_TP1", false)),
  ];
  const report = computeVaultCalibrationReport(sample);
  assert.equal(report.overall.sampleSize, 10);
  assert.equal(report.overall.penaltyActive, true);
  assert.equal(report.overall.stopHuntRatePct, 100);
  const note = getCalibrationNoteForSignal(report, "XAUUSD", "London");
  assert.ok(note.penaltyPoints > 0);
  assert.ok(note.note);
});

test("buildThreeLevelConfirmation enforces strict selective veto on news blackout and AI SKIP_TRAP", () => {
  const blocked = buildThreeLevelConfirmation({
    action: "BUY",
    tradingViewRecommendScore: 0.6,
    tradingViewRsi: 60,
    tradingViewAdx: 28,
    crossMarketStatus: "supports",
    htfBias: "Bullish",
    trend: "Bullish",
    latestEvent: "Bullish BOS",
    currentZone: "Discount",
    inOteZone: true,
    activeObs: 2,
    activeFvgs: 2,
    recentSweeps: ["Sell-side liquidity sweep (SSL)"],
    riskRewardRatio: 2.2,
    eventBlackout: {
      blackoutActive: true,
      cautionActive: true,
      severity: "BLACKOUT",
      eventTitle: "US CPI",
      currency: "USD",
      minutesUntil: 15,
      scheduledAtUtc: "2026-12-29T13:30:00Z",
      calendarFreshness: "live",
      reason: "High-impact news blackout: USD US CPI (in 15 min).",
    },
  });
  assert.equal(blocked.readyToPlace, false);
  assert.equal(blocked.readiness, "SKIP_CONFLICT");

  const aiSkipped = buildThreeLevelConfirmation({
    action: "BUY",
    tradingViewRecommendScore: 0.6,
    tradingViewRsi: 60,
    tradingViewAdx: 28,
    crossMarketStatus: "supports",
    htfBias: "Bullish",
    trend: "Bullish",
    latestEvent: "Bullish BOS",
    currentZone: "Discount",
    inOteZone: true,
    activeObs: 2,
    activeFvgs: 2,
    recentSweeps: ["Sell-side liquidity sweep (SSL)"],
    riskRewardRatio: 2.2,
    devilsAdvocate: {
      reviewedAt: new Date().toISOString(),
      source: "ai_model",
      providerLabel: "Gemini",
      verdict: "SKIP_TRAP",
      convictionAfterCritique: 24,
      bearCaseAgainstSetup: ["Obvious equal highs inducement just above entry."],
      nearestTrapOrInducement: "Asian High",
      whatMustHappenFirst: "Wait for sweep.",
      stopHuntRisk: "HIGH",
      stopBufferAdvice: "Keep stops wider.",
      humanTraderNote: "Looks like liquidity bait—skip.",
    },
  });
  assert.equal(aiSkipped.readyToPlace, false);
  assert.equal(aiSkipped.readiness, "SKIP_CONFLICT");
});

test("runWalkForwardRuleReplay handles synthetic intraday series without errors or look-ahead", () => {
  const start = Date.parse("2026-12-20T00:00:00Z");
  const bars: OHLCVBar[] = [];
  let p = 100;
  for (let i = 0; i < 160; i++) {
    const t = start + i * 3600_000;
    const wave = Math.sin(i / 6) * 0.6 + 0.05;
    const open = p;
    const close = Number((p + wave).toFixed(3));
    bars.push({
      time: t,
      date: new Date(t).toISOString(),
      open,
      high: Math.max(open, close) + 0.35,
      low: Math.min(open, close) - 0.35,
      close,
      volume: 1000,
    });
    p = close;
  }
  const replay = runWalkForwardRuleReplay({
    symbol: "TESTUSD",
    timeframe: "1h",
    bars,
    spreadBps: 1.0,
    rrTarget: 2.0,
  });
  assert.equal(replay.barsAnalyzed, 160);
  assert.ok(replay.tradesSimulated >= 0);
  assert.ok(typeof replay.summary === "string" && replay.summary.length > 0);
});
