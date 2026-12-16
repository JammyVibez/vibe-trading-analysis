import assert from "node:assert/strict";
import test from "node:test";
import { createApiApp } from "../app.js";
import {
  SCORING_METHODOLOGY,
  assertValidStatusTransition,
  calculateDealingZone,
  classifyPriceInDealingRange,
  qualifyTradingAnalysis,
  transitionAnalysisStatus,
  validateAndNormalizeAiQualificationInput,
  validateMarketDataQuality,
  validateRiskRewardAndGeometry,
} from "./analysisQualification.js";
import { analyzeConfluence, type ConfluenceReport } from "./confluence.js";
import { enforceStrictHybridBriefGate, type HybridBrief } from "./hybridAgent.js";
import { detectImbalancesAndDisplacement, detectMarketStructure } from "./ictEngine.js";
import { addNotification, runWithUserContext } from "./journalStore.js";
import type { OHLCVBar } from "./marketData.js";

/**
 * Deterministic historical/synthetic OHLCV fixture generator.
 * Clearly tagged so synthetic fixtures are never confused with live exchange evidence.
 */
function buildSyntheticBars(params: {
  count: number;
  intervalMs: number;
  endTimeMs: number;
  startPrice?: number;
  step?: number;
  volume?: number;
}): OHLCVBar[] {
  const {
    count,
    intervalMs,
    endTimeMs,
    startPrice = 100,
    step = 0.4,
    volume = 1200,
  } = params;
  const bars: OHLCVBar[] = [];
  const startTime = endTimeMs - (count - 1) * intervalMs;
  for (let i = 0; i < count; i++) {
    const t = startTime + i * intervalMs;
    const base = startPrice + i * step;
    const open = Number((base - 0.15).toFixed(4));
    const close = Number((base + 0.2).toFixed(4));
    const high = Number((Math.max(open, close) + 0.35).toFixed(4));
    const low = Number((Math.min(open, close) - 0.35).toFixed(4));
    bars.push({
      time: t,
      date: new Date(t).toISOString(),
      open,
      high,
      low,
      close,
      volume,
    });
  }
  return bars;
}

function makeGoodDataQuality(timeframe = "1h") {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);
  const intervalMs =
    timeframe === "5m"
      ? 300_000
      : timeframe === "15m"
        ? 900_000
        : timeframe === "4h"
          ? 14_400_000
          : 3_600_000;
  const bars = buildSyntheticBars({
    count: 60,
    intervalMs,
    endTimeMs: now,
  });
  return validateMarketDataQuality({
    bars,
    timeframe,
    htfBars: buildSyntheticBars({
      count: 60,
      intervalMs: intervalMs * 4,
      endTimeMs: now,
    }),
    source: "Historical Fixture (BTCUSDT)",
    referenceNowMs: now,
  });
}

test("1. High directionalConfidence cannot qualify a setup when setupQuality / mandatory gate criteria fail", () => {
  const dataQuality = makeGoodDataQuality("1h");
  const dealingZone = calculateDealingZone({
    swingHigh: 105000,
    swingLow: 100000,
    currentPrice: 104200,
    directionBias: "Bullish",
    proposedEntryLow: 103600,
    proposedEntryHigh: 104100, // Buying in Premium above EQ 102,500
    proposedTriggerPrice: 103850,
  });

  const evalResult = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 92, // Very high directional conviction
    htfBias: "Bullish",
    timeframe: "1h",
    htfTimeframe: "4h",
    dataQuality,
    dealingZone,
    hasStructureEvidence: false, // Missing BOS/CHOCH evidence
    hasFvgOrZoneEvidence: false,
    hasLiquidityEvidence: false,
    entryPrice: 103850,
    stopLoss: 102000,
    takeProfit1: 105200, // R:R 0.73:1 < 2.0
    confirmationPending: [],
  });

  assert.equal(evalResult.directionalConfidence, 92);
  assert.ok(evalResult.setupQuality < SCORING_METHODOLOGY.thresholds.minSetupQuality);
  assert.equal(evalResult.institutionalGate.passed, false);
  assert.equal(evalResult.finalStatus, "REJECTED");
  assert.equal(evalResult.publicationEligibility.canPublishApprovedSignal, false);
  assert.equal(evalResult.publicationEligibility.canPublishEducationalBreakdown, true);
  assert.match(evalResult.scoringMethodology.disclaimer, /NOT statistically calibrated/i);
});

test("2. Premium/Discount dealing-zone calculation validates swing bounds and separates current spot from proposed zone", () => {
  const dz = calculateDealingZone({
    swingHigh: 2100,
    swingLow: 2000,
    currentPrice: 2080, // Spot price is in Premium (80%)
    directionBias: "Bullish",
    proposedEntryLow: 2020,
    proposedEntryHigh: 2036, // Proposed limit zone is in Discount (28%)
    proposedTriggerPrice: 2028,
  });

  assert.equal(dz.rangeValid, true);
  assert.equal(dz.relevantSwingHigh, 2100);
  assert.equal(dz.relevantSwingLow, 2000);
  assert.equal(dz.equilibrium, 2050);
  assert.equal(dz.currentPriceLocation, "Premium");
  assert.equal(dz.proposedZoneLocation, "Discount");
  assert.equal(dz.inOteProposedZone, true);
  assert.equal(dz.zoneAlignedWithDirection, true);

  // Invalid inverted swing range must never classify as valid
  const badDz = calculateDealingZone({
    swingHigh: 2000,
    swingLow: 2100,
    currentPrice: 2050,
    directionBias: "Bullish",
  });
  assert.equal(badDz.rangeValid, false);
  assert.equal(classifyPriceInDealingRange(2050, 2000, 2100), "Equilibrium");
});

test("3. Incorrect timeframe spacing (5m bars passed for 1h request) triggers DATA_ERROR", () => {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);
  const fiveMinBars = buildSyntheticBars({
    count: 60,
    intervalMs: 5 * 60_000, // 5m bars!
    endTimeMs: now,
  });

  const dq = validateMarketDataQuality({
    bars: fiveMinBars,
    timeframe: "1h", // Mismatch!
    source: "Synthetic Fixture",
    referenceNowMs: now,
  });

  assert.equal(dq.timeframeConsistent, false);
  assert.equal(dq.status, "DATA_ERROR");
  assert.equal(dq.isTradableData, false);
  assert.ok(dq.errors.some((e) => /Timeframe mismatch/i.test(e)));
});

test("4. Missing / insufficient / corrupt candles trigger DATA_ERROR and calcADX avoids fake baseline 20", () => {
  const emptyDq = validateMarketDataQuality({
    bars: [],
    timeframe: "15m",
    source: "Empty Fixture",
  });
  assert.equal(emptyDq.status, "DATA_ERROR");
  assert.equal(emptyDq.isTradableData, false);

  const now = Date.UTC(2026, 11, 14, 12, 0, 0);
  const shortBars = buildSyntheticBars({
    count: 15,
    intervalMs: 900_000,
    endTimeMs: now,
  });
  const shortDq = validateMarketDataQuality({
    bars: shortBars,
    timeframe: "15m",
    source: "Short Fixture",
    referenceNowMs: now,
  });
  assert.equal(shortDq.status, "DATA_ERROR");

  // analyzeConfluence ADX on < 28 bars must report adx === 0 (never hardcoded 20)
  const quant = analyzeConfluence({
    symbol: "BTCUSDT",
    timeframe: "15m",
    source: "Short Fixture",
    bars: shortBars,
  });
  assert.equal(quant.indicators.adx14.adx, 0);
});

test("5. Stale market data with live freshness enforcement transitions qualification to DATA_ERROR", () => {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);
  const sixHoursAgo = now - 6 * 3_600_000;
  const staleBars = buildSyntheticBars({
    count: 60,
    intervalMs: 15 * 60_000,
    endTimeMs: sixHoursAgo, // 6h old for 15m (threshold 2h)
  });

  const dq = validateMarketDataQuality({
    bars: staleBars,
    timeframe: "15m",
    source: "Binance Spot",
    enforceLiveFreshness: true,
    referenceNowMs: now,
  });

  assert.equal(dq.freshness, "stale");
  assert.equal(dq.status, "DATA_ERROR");
  assert.equal(dq.isTradableData, false);

  const dz = calculateDealingZone({
    swingHigh: 130,
    swingLow: 95,
    currentPrice: 105,
    directionBias: "Bullish",
    proposedEntryLow: 103,
    proposedEntryHigh: 105,
    proposedTriggerPrice: 104,
  });
  const qual = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 90,
    htfBias: "Bullish",
    timeframe: "15m",
    dataQuality: dq,
    dealingZone: dz,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 104,
    stopLoss: 100,
    takeProfit1: 112,
  });
  assert.equal(qual.finalStatus, "DATA_ERROR");
  assert.equal(qual.setupQuality, 0);
  assert.equal(qual.publicationEligibility.canPublishApprovedSignal, false);
});

test("6. FVG bounds, negative OBV slope detection, and outside-bar dual break structure handling", () => {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);
  // Construct 30 synthetic bars with a clean unmitigated Bullish FVG at bar 27..29
  const bars = buildSyntheticBars({
    count: 30,
    intervalMs: 3_600_000,
    endTimeMs: now,
    startPrice: 100,
    step: 0.2,
    volume: 1000,
  });
  // Bar 26 high = 105.5, Bar 27 strong up-candle, Bar 28 low = 108.0 -> clean gap 105.5..108.0
  bars[26] = { ...bars[26], open: 104.5, high: 105.5, low: 104.0, close: 105.2 };
  bars[27] = { ...bars[27], open: 105.3, high: 109.2, low: 105.2, close: 109.0 };
  bars[28] = { ...bars[28], open: 109.0, high: 110.2, low: 108.0, close: 109.8 };
  bars[29] = { ...bars[29], open: 109.7, high: 110.5, low: 109.1, close: 110.1 };

  const imb = detectImbalancesAndDisplacement(bars);
  const fvg = imb.fvgs.find((z) => z.direction === "bullish" && !z.mitigated);
  assert.ok(fvg, "Should detect unmitigated bullish FVG");
  assert.equal(fvg!.low, 105.5);
  assert.equal(fvg!.high, 108);

  // Negative OBV slope test: descending closes with increasing volume -> falling OBV
  const downBars = buildSyntheticBars({
    count: 35,
    intervalMs: 3_600_000,
    endTimeMs: now,
    startPrice: 200,
    step: -1.1,
    volume: 2500,
  });
  downBars.forEach((b, idx) => {
    b.open = Number((200 - idx * 1.1 + 0.3).toFixed(4));
    b.close = Number((200 - idx * 1.1 - 0.3).toFixed(4));
    b.high = Number((b.open + 0.2).toFixed(4));
    b.low = Number((b.close - 0.2).toFixed(4));
    b.volume = 2500 + idx * 150;
  });
  const downQuant = analyzeConfluence({
    symbol: "ETHUSDT",
    timeframe: "1h",
    source: "Negative OBV Fixture",
    bars: downBars,
  });
  assert.equal(downQuant.indicators.obvTrend, "falling");

  // Structure detection runs deterministically without lookahead errors
  const ms = detectMarketStructure(bars, new Array(bars.length).fill(1.0));
  assert.ok(["Bullish (HH/HL)", "Bearish (LH/LL)", "Consolidation / Transition"].includes(ms.trend));
});

test("7. Invalid / missing BOS or CHOCH structure evidence forces REJECTED status", () => {
  const dq = makeGoodDataQuality("1h");
  const dz = calculateDealingZone({
    swingHigh: 120,
    swingLow: 100,
    currentPrice: 106,
    directionBias: "Bullish",
    proposedEntryLow: 104,
    proposedEntryHigh: 106,
    proposedTriggerPrice: 105,
  });

  const qual = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 88,
    htfBias: "Bullish",
    timeframe: "1h",
    htfTimeframe: "4h",
    dataQuality: dq,
    dealingZone: dz,
    hasStructureEvidence: false, // Missing BOS / MSS / CHOCH!
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 105,
    stopLoss: 101,
    takeProfit1: 114, // 2.25:1 valid R:R
  });

  assert.equal(qual.finalStatus, "REJECTED");
  assert.equal(qual.institutionalGate.passed, false);
  assert.ok(qual.institutionalGate.mandatoryFailures.some((m) => /BOS|MSS|CHOCH/i.test(m)));
});

test("8. Strict Risk/Reward arithmetic rejects broken SL/Entry/TP geometry and sub-2.0:1 ratios", () => {
  // BUY with SL above Entry -> invalid geometry
  const badSl = validateRiskRewardAndGeometry({
    direction: "BUY",
    entryPrice: 100,
    stopLoss: 102,
    takeProfit1: 110,
  });
  assert.equal(badSl.validGeometry, false);
  assert.equal(badSl.riskRewardRatio, null);
  assert.ok(badSl.errors.some((e) => /strictly below Entry/i.test(e)));

  // SELL with TP above Entry -> invalid geometry
  const badTp = validateRiskRewardAndGeometry({
    direction: "SELL",
    entryPrice: 100,
    stopLoss: 105,
    takeProfit1: 102,
  });
  assert.equal(badTp.validGeometry, false);
  assert.ok(badTp.errors.some((e) => /strictly below Entry/i.test(e)));

  // Valid geometry but R:R 1.4:1 < 2.0:1 -> validGeometry true, meetsMinimumRr false
  const lowRr = validateRiskRewardAndGeometry({
    direction: "BUY",
    entryPrice: 100,
    stopLoss: 95,
    takeProfit1: 107,
  });
  assert.equal(lowRr.validGeometry, true);
  assert.equal(lowRr.riskRewardRatio, 1.4);
  assert.equal(lowRr.meetsMinimumRr, false);

  // Valid geometry & 2.5:1 R:R
  const goodRr = validateRiskRewardAndGeometry({
    direction: "BUY",
    entryPrice: 100,
    stopLoss: 96,
    takeProfit1: 110,
    takeProfit2: 114,
    takeProfit3: 118,
  });
  assert.equal(goodRr.validGeometry, true);
  assert.equal(goodRr.riskRewardRatio, 2.5);
  assert.equal(goodRr.meetsMinimumRr, true);
});

test("9. Server rejects publishing REJECTED / invalid-R:R setups as Approved Signals (HTTP 422) while preserving Private Review and Educational Breakdowns", async () => {
  const app = await createApiApp({ attachErrorHandler: true });
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  try {
    const addr = server.address() as import("node:net").AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: `qual_admin_${suffix}@dpx.local`,
        password: "StrongPassword!123",
        displayName: "Quant Admin",
      }),
    });
    const auth = (await reg.json()) as { user: { id: string; role: string }; token?: string };
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(auth.token ? { "X-DPX-Session": auth.token } : {}),
    };

    if (auth.user?.role === "super_admin" || auth.user?.role === "admin" || auth.user?.role === "ceo") {
      // A) Direct POST /api/admin/signals with REJECTED status on approved_signal -> HTTP 422
      const blockedDirect = await fetch(`${baseUrl}/api/admin/signals`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          symbol: "BTCUSDT",
          category: "Crypto",
          direction: "BUY",
          timeframe: "15m",
          tier: "premium",
          status: "published",
          publicationTrack: "approved_signal",
          analysisStatus: "REJECTED",
          confidenceScore: 88,
          directionalConfidence: 88,
          setupQuality: 45,
          previewSummary: "Rejected test setup",
          entryZone: "100,000",
          stopLoss: "99,000",
          takeProfit1: "102,500",
          riskRewardRatio: "1:2.5",
          invalidationLevel: "99,000",
          marketContext: "No BOS evidence",
          educationalExplanation: "Testing server enforcement",
        }),
      });
      assert.equal(blockedDirect.status, 422);

      // B) Saving a REJECTED setup to private_review succeeds (201, stored as draft)
      const privateResp = await fetch(`${baseUrl}/api/admin/signals`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          symbol: "BTCUSDT",
          category: "Crypto",
          direction: "BUY",
          timeframe: "15m",
          tier: "premium",
          status: "published", // Server coerces private_review -> draft
          publicationTrack: "private_review",
          analysisStatus: "REJECTED",
          confidenceScore: 88,
          directionalConfidence: 88,
          setupQuality: 45,
          previewSummary: "Private educational review",
          entryZone: "100,000",
          stopLoss: "99,000",
          takeProfit1: "101,200", // Low R:R preserved privately
          riskRewardRatio: "1:1.2",
          invalidationLevel: "99,000",
          marketContext: "Private review",
          educationalExplanation: "Study why 1.2R in premium was rejected.",
        }),
      });
      assert.equal(privateResp.status, 201);
      const privateBody = (await privateResp.json()) as {
        signal: { id: string; status: string; publicationTrack: string; leverage?: string; capitalAllocationPct?: string };
      };
      assert.equal(privateBody.signal.status, "draft");
      assert.equal(privateBody.signal.publicationTrack, "private_review");
      assert.equal(privateBody.signal.leverage, undefined);
      assert.equal(privateBody.signal.capitalAllocationPct, undefined);

      // C) Publishing as educational_breakdown succeeds (201, published as educational study)
      const eduResp = await fetch(`${baseUrl}/api/admin/signals`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          symbol: "EURUSD",
          category: "Forex",
          direction: "SELL",
          timeframe: "1h",
          tier: "free",
          status: "published",
          publicationTrack: "educational_breakdown",
          analysisStatus: "REJECTED",
          confidenceScore: 82,
          directionalConfidence: 82,
          setupQuality: 54,
          previewSummary: "Educational counter-trend rejection case study",
          entryZone: "1.0850",
          stopLoss: "1.0885",
          takeProfit1: "1.0810",
          riskRewardRatio: "1:1.14",
          invalidationLevel: "1.0885",
          marketContext: "Counter-HTF study",
          educationalExplanation: "Educational breakdown showing why rejected setups stay non-signal.",
        }),
      });
      assert.equal(eduResp.status, 201);
      const eduBody = (await eduResp.json()) as {
        signal: { status: string; publicationTrack: string };
      };
      assert.equal(eduBody.signal.status, "published");
      assert.equal(eduBody.signal.publicationTrack, "educational_breakdown");

      // D) Radar notification with REJECTED / NO TRADE snapshot cannot publish on approved_signal (422)
      const rejectedNotif = runWithUserContext(auth.user.id, () =>
        addNotification({
          kind: "trade_signal",
          bias: "Bullish",
          action: "WAIT",
          symbol: "SOLUSDT",
          timeframe: "15m",
          title: "SOLUSDT Rejected Setup",
          message: "High directional score but broken gate",
          confidenceScore: 86,
          entryZone: "190 – 192",
          stopLoss: "187",
          takeProfit: "199",
          riskRewardRatio: 2.0,
          source: "Historical Fixture",
          aiReasoning: "Missing liquidity sweep",
          targetTab: "admin",
          adminOnlyRadar: true,
          radarAnalysisSnapshot: {
            symbol: "SOLUSDT",
            timeframe: "15m",
            category: "Crypto",
            source: "Historical Fixture",
            lastPrice: 191,
            scannedAt: new Date().toISOString(),
            bias: "Bullish",
            action: "WAIT",
            setupType: "Consolidation",
            confidenceScore: 86,
            directionalConfidence: 86,
            setupQuality: 52,
            finalStatus: "REJECTED",
            htfBias: "Neutral",
            htfTimeframe: "1h",
            dailyBias: "Neutral",
            weeklyBias: "Neutral",
            marketStructureTrend: "Consolidation / Transition",
            latestStructureEvent: "None",
            currentZone: "Equilibrium",
            inOteZone: false,
            equilibrium50: 191,
            amdPhase: "Accumulation",
            entryZone: "190 – 192",
            entryLow: 190,
            entryHigh: 192,
            triggerPrice: 191,
            stopLoss: "187",
            takeProfit1: "199",
            riskRewardRatio: 2.0,
            invalidationLevel: "187",
            estimatedDuration: "1–3 hours",
            horizonCategory: "intraday_1_4h",
            isLongTermSetup: false,
            reasonsFor: [],
            reasonsAgainst: ["Missing BOS", "Low setup quality"],
            supportingConcepts: [],
            entryConfirmations: [],
            nearestTarget: "BSL 199",
            aiHeadline: "SOLUSDT Rejected Setup",
            aiReasoning: "Do not publish as approved signal.",
            publicationEligibility: {
              canSavePrivateReview: true,
              canPublishEducationalBreakdown: true,
              canPublishApprovedSignal: false,
              allowedTracks: ["private_review", "educational_breakdown"],
              blockedReason: "Setup quality 52/100 is below 75/100.",
              blockedReasons: ["Setup quality 52/100 is below 75/100."],
            },
          },
          dedupeMinutes: 0,
        })
      );
      assert.ok(rejectedNotif);

      const radarBlockedResp = await fetch(
        `${baseUrl}/api/admin/radar/notifications/${rejectedNotif!.id}/publish-signal`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ tier: "premium", publicationTrack: "approved_signal" }),
        }
      );
      assert.equal(radarBlockedResp.status, 422);

      // But Radar notification CAN publish on educational_breakdown
      const radarEduResp = await fetch(
        `${baseUrl}/api/admin/radar/notifications/${rejectedNotif!.id}/publish-signal`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ tier: "free", publicationTrack: "educational_breakdown" }),
        }
      );
      assert.equal(radarEduResp.status, 201);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("10. Invalidated, Expired statuses & deterministic transition rules enforce legal lifecycle state changes", () => {
  assert.equal(transitionAnalysisStatus("ANALYSING", "QUALIFIED").valid, true);
  assert.equal(transitionAnalysisStatus("QUALIFIED", "INVALIDATED").valid, true);
  assert.equal(transitionAnalysisStatus("QUALIFIED", "EXPIRED").valid, true);
  assert.equal(transitionAnalysisStatus("REJECTED", "QUALIFIED").valid, false);
  assert.throws(() => assertValidStatusTransition("REJECTED", "QUALIFIED"));
  assert.equal(assertValidStatusTransition("REJECTED", "ANALYSING"), "ANALYSING");

  // Breached live invalidation -> INVALIDATED
  const dq = makeGoodDataQuality("1h");
  const dz = calculateDealingZone({
    swingHigh: 120,
    swingLow: 100,
    currentPrice: 98.5, // Below invalidation 99!
    directionBias: "Bullish",
    proposedEntryLow: 103,
    proposedEntryHigh: 105,
    proposedTriggerPrice: 104,
  });
  const invalidatedEval = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 90,
    htfBias: "Bullish",
    timeframe: "1h",
    dataQuality: dq,
    dealingZone: dz,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 104,
    stopLoss: 100,
    takeProfit1: 114,
    invalidationLevel: 99,
  });
  assert.equal(invalidatedEval.finalStatus, "INVALIDATED");
  assert.equal(invalidatedEval.publicationEligibility.canPublishApprovedSignal, false);

  // Expired window -> EXPIRED
  const dzFresh = calculateDealingZone({
    swingHigh: 120,
    swingLow: 100,
    currentPrice: 104.5,
    directionBias: "Bullish",
    proposedEntryLow: 103,
    proposedEntryHigh: 105,
    proposedTriggerPrice: 104,
  });
  const expiredEval = qualifyTradingAnalysis({
    directionBias: "Bullish",
    proposedDirection: "BUY",
    directionalConfidence: 90,
    htfBias: "Bullish",
    timeframe: "1h",
    dataQuality: dq,
    dealingZone: dzFresh,
    hasStructureEvidence: true,
    hasFvgOrZoneEvidence: true,
    hasLiquidityEvidence: true,
    entryPrice: 104,
    stopLoss: 100,
    takeProfit1: 114,
    expired: true,
  });
  assert.equal(expiredEval.finalStatus, "EXPIRED");
  assert.equal(expiredEval.publicationEligibility.canPublishApprovedSignal, false);
});

test("11. Missing or malformed AI output fails normalization and AI cannot override deterministic gate rules", () => {
  const nullNorm = validateAndNormalizeAiQualificationInput(null);
  assert.equal(nullNorm.valid, false);
  assert.equal(nullNorm.direction, "NO TRADE");

  const brokenGeometryAi = validateAndNormalizeAiQualificationInput({
    symbol: "BTCUSDT",
    timeframe: "15m",
    action: "LONG",
    entryPrice: "95,000",
    stopLoss: "96,500", // Invalid SL above Entry for BUY!
    takeProfit1: "99,000",
    confidenceScore: 95,
  });
  assert.equal(brokenGeometryAi.valid, false);
  assert.ok(brokenGeometryAi.errors.some((e) => /strictly below Entry/i.test(e)));

  // AI tries to claim "Buy" and "High" despite low quant ADX and opposing HTF
  const fakeQuant: ConfluenceReport = {
    symbol: "BTCUSDT",
    timeframe: "15m",
    source: "Historical Fixture",
    barsCount: 60,
    lastDate: "2026-12-14T12:00:00.000Z",
    lastPrice: 100000,
    prevClose: 99800,
    changePct: 0.2,
    quantBias: "Bullish",
    pillarVotes: {
      structure: "Bullish",
      trendStrength: "Neutral",
      momentum: "Bullish",
      volumeFlow: "Bullish",
      liquidityPosition: "Discount",
    },
    indicators: {
      ema20: 99800,
      ema50: 99500,
      sma200: 98000,
      ema20Slope: "rising",
      stretchFromEma20Atr: 0.5,
      overextended: false,
      rsi14: 58,
      macd: { macd: 10, signal: 5, histogram: 5, momentum: "bullish" },
      atr14: 400,
      atrPct: 0.4,
      adx14: { adx: 12, plusDI: 18, minusDI: 15, regime: "ranging" }, // Fails ADX >= 16!
      bollinger: { upper: 101000, middle: 100000, lower: 99000, widthPct: 2, position: "Upper half" },
      obvTrend: "rising",
      volumeRatio20: 1.1,
      vwap: 99900,
    },
    structure: {
      trend: "Sideways / Transition",
      lastEvent: "None",
      recentSwingHigh: 101000,
      recentSwingLow: 99000,
      equilibrium50: 100000,
      priceZone: "Discount (Lower 50%)",
      fibLevels: {
        fib382: 99764,
        fib500: 100000,
        fib618: 99764,
        fib786: 99428,
        ext1272: 101544,
        ext1618: 102236,
      },
    },
    institutional: {
      pdh: 101200,
      pdl: 98800,
      pwh: null,
      pwl: null,
      liquiditySweep: "None detected",
      nearestBullishFvg: null,
      nearestBearishFvg: null,
      nearestBullishOb: null,
      nearestBearishOb: null,
      volumeProfilePoc: 100000,
      highVolumeNodes: [],
    },
    seriesForChart: [],
  };

  const optimisticAiBrief: HybridBrief = {
    symbolAndTimeframe: "BTCUSDT — 15m",
    visualBias: { bias: "Bullish", reason: "Clean chart" },
    quantitativeBias: { bias: "Bullish", reason: "EMA" },
    combinedBias: "Bullish",
    higherTimeframeContext: "Opposing 1H",
    confidence: "High",
    suggestedAction: "Buy",
    summary: "AI wants to buy",
    structureAndInstitutionalMap: {
      marketStructure: "Sideways",
      liquidityAndZones: "No sweep",
      volumeAndTrendStrength: "ADX 12",
    },
    riskRewardCheck: { estimatedRisk: "1%", estimatedReward: "2.5%", ratio: "1:2.5", acceptable: true },
    howToPlaceTrade: {
      orderType: "Buy Limit",
      entryZone: "99,400",
      stopLossOrder: "99,000",
      takeProfitOrder: "100,400",
      takeProfit1: "100,400",
      positionSizingRule: "Risk defined by trader",
      recommendedUnits: "0.01",
    },
    holdingPeriod: { type: "Intraday", approximateDuration: "1-2h", reasoningAndExample: "Test" },
    keyLevels: { support: "99,000", resistance: "101,000", invalidation: "98,900" },
    exitLogic: { takeProfitIdea: "TP1", stopInvalidationIdea: "SL", timeBasedExit: "EOD" },
    riskNotes: "Manage risk",
    teachingNote: "Test",
    toolsSkillChecklist: {
      marketStructure: "BOS missing",
      institutionalSmc: "No liquidity sweep",
      technicalIndicators: "ADX 12",
      volumeProfileAndFlow: "OBV flat",
      fibAndMeasurement: "Discount zone",
      higherTimeframeAndRisk: "HTF Bearish",
    },
    howAnalysisWasDone: ["Deterministic fixture test"],
    whyPriceMayMoveThisWay: "Synthetic test case",
    platformExecutionGuides: {
      metaTrader5: {
        symbolFormat: "BTCUSDT",
        orderType: "Buy Limit",
        lotSizeTip: "Risk defined by trader",
        steps: ["Check HTF bias"],
      },
      bybit: {
        marketAndMode: "Linear Perp",
        orderType: "Limit",
        quantityAndTpSl: "Set SL and TP",
        steps: ["Await confirmation"],
      },
      exness: {
        instrumentAndAccount: "BTCUSD",
        orderType: "Buy Limit",
        lotSizeTip: "Risk defined by trader",
        steps: ["Await confirmation"],
      },
      otherApps: {
        universalTicket: "Wait for confirmation",
        steps: ["Mark zone"],
      },
    },
  };

  const gated = enforceStrictHybridBriefGate(
    optimisticAiBrief,
    fakeQuant,
    { ...fakeQuant, timeframe: "1h", quantBias: "Bearish" }, // Opposing HTF!
    null,
    makeGoodDataQuality("15m")
  );

  assert.equal(gated.suggestedAction, "Wait");
  assert.ok(gated.qualification);
  assert.equal(gated.qualification!.finalStatus, "REJECTED");
  assert.equal(gated.qualification!.institutionalGate.passed, false);
  assert.equal(gated.qualification!.publicationEligibility.canPublishApprovedSignal, false);
});
