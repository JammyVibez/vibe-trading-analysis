import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFundamentalContextSnapshotFromData,
  computeMacroSurprise,
  inferInstrumentAssetMeta,
} from "./fundamentalContext.js";
import {
  buildVerifiedAnnotatedChartSvg,
  extractPrimaryNumericPrice,
  refineScreenshotAnnotations,
} from "./annotatedChartBuilder.js";
import { enforceStrictHybridBriefGate, type HybridBrief } from "./hybridAgent.js";
import type { ConfluenceReport } from "./confluence.js";
import type { OHLCVBar } from "./ictEngine.js";

function makeSampleBars(count = 24, startPrice = 100): OHLCVBar[] {
  const baseMs = Date.UTC(2026, 5, 1, 0, 0, 0);
  const bars: OHLCVBar[] = [];
  for (let i = 0; i < count; i++) {
    const open = startPrice + i * 0.4;
    const close = open + (i % 3 === 0 ? -0.2 : 0.6);
    const high = Math.max(open, close) + 0.5;
    const low = Math.min(open, close) - 0.5;
    const time = baseMs + i * 3600_000;
    bars.push({
      time,
      date: new Date(time).toISOString(),
      open,
      high,
      low,
      close,
      volume: 1500 + i * 25,
    });
  }
  return bars;
}

function makeQuantStub(overrides?: Partial<ConfluenceReport>): ConfluenceReport {
  return {
    symbol: "BTCUSDT",
    timeframe: "1h",
    source: "Binance",
    barsCount: 100,
    lastDate: "2026-06-01T12:00:00.000Z",
    lastPrice: 108.5,
    prevClose: 107.8,
    changePct: 0.65,
    indicators: {
      ema20: 107.5,
      ema50: 105.0,
      sma200: 100.0,
      ema20Slope: "rising",
      rsi14: 58,
      macd: { macd: 0.9, signal: 0.6, histogram: 0.3, momentum: "bullish" },
      atr14: 1.5,
      atrPct: 1.38,
      stretchFromEma20Atr: 0.67,
      overextended: false,
      bollinger: { upper: 112, middle: 107.5, lower: 103, widthPct: 8.3, position: "upper" },
      adx14: { adx: 28, plusDI: 26, minusDI: 14, regime: "trending" },
      obvTrend: "rising",
      volumeRatio20: 1.25,
      vwap: 107.9,
    },
    structure: {
      trend: "Uptrend (HH/HL)",
      lastEvent: "Bullish BOS",
      recentSwingHigh: 111.0,
      recentSwingLow: 103.5,
      equilibrium50: 107.25,
      priceZone: "Discount (Lower 50%)",
      fibLevels: {
        fib382: 108.1,
        fib500: 107.25,
        fib618: 106.4,
        fib786: 105.1,
        ext1272: 113.0,
        ext1618: 115.6,
      },
    },
    institutional: {
      pdh: 110.5,
      pdl: 104.0,
      pwh: 112.0,
      pwl: 101.5,
      liquiditySweep: "None",
      nearestBullishFvg: { type: "bullish", low: 106.5, high: 107.3, barDate: "2026-06-01" },
      nearestBearishFvg: null,
      nearestBullishOb: { type: "bullish", low: 105.4, high: 106.2, barDate: "2026-06-01" },
      nearestBearishOb: null,
      volumeProfilePoc: 107.4,
      highVolumeNodes: [107.4],
    },
    quantBias: "Bullish",
    pillarVotes: {
      structure: "Bullish",
      trendStrength: "Bullish",
      momentum: "Bullish",
      volumeFlow: "Bullish",
      liquidityPosition: "Discount/Eq",
    },
    seriesForChart: [],
    ...overrides,
  };
}

function makeBriefStub(overrides?: Partial<HybridBrief>): HybridBrief {
  return {
    symbolAndTimeframe: "BTCUSDT 1H",
    higherTimeframeContext: "4H Bullish",
    visualBias: { bias: "Bullish", reason: "Clean higher highs." },
    quantitativeBias: { bias: "Bullish", reason: "Trend aligned." },
    combinedBias: "Bullish",
    confidence: "High",
    suggestedAction: "Buy",
    structureAndInstitutionalMap: {
      marketStructure: "HH/HL",
      liquidityAndZones: "Bullish OB 105.4–106.2",
      volumeAndTrendStrength: "ADX 28",
    },
    toolsSkillChecklist: {
      marketStructure: "HH/HL confirmed on 1H & 4H",
      institutionalSmc: "Bullish OB + FVG alignment",
      technicalIndicators: "EMA20 > EMA50, RSI 58",
      volumeProfileAndFlow: "OBV rising",
      fibAndMeasurement: "Discount zone pullback",
      higherTimeframeAndRisk: "4H Bullish, R:R 2.6:1",
    },
    howAnalysisWasDone: ["1. Verified 1H and 4H OHLCV.", "2. Checked macro calendar."],
    whyPriceMayMoveThisWay: "Liquidity sweep into bullish OB triggers continuation.",
    riskRewardCheck: {
      estimatedRisk: "$100",
      estimatedReward: "$260",
      ratio: "2.6:1",
      acceptable: true,
    },
    howToPlaceTrade: {
      orderType: "Buy Limit",
      entryZone: "106.50 - 107.00",
      stopLossOrder: "105.20",
      takeProfitOrder: "112.00",
      takeProfit1: "110.20",
      takeProfit2: "111.50",
      takeProfit3: "113.00",
      positionSizingRule: "Risk defined per plan",
      recommendedUnits: "0.5 BTC",
    },
    platformExecutionGuides: {
      metaTrader5: { symbolFormat: "BTCUSD", orderType: "Buy Limit", lotSizeTip: "0.05", steps: ["Open ticket"] },
      bybit: { marketAndMode: "Isolated", orderType: "Limit", quantityAndTpSl: "0.5", steps: ["Place limit"] },
      exness: { instrumentAndAccount: "BTCUSDm", orderType: "Buy Limit", lotSizeTip: "0.05", steps: ["Enter SL/TP"] },
      otherApps: { universalTicket: "Buy Limit 106.75", steps: ["Confirm risk <= 1%"] },
    },
    holdingPeriod: {
      type: "Intraday",
      approximateDuration: "1–3 hours",
      reasoningAndExample: "Intraday London/NY session expansion.",
    },
    keyLevels: {
      support: "105.20",
      resistance: "111.00",
      invalidation: "105.20",
    },
    exitLogic: {
      takeProfitIdea: "Scale at TP1/TP2/TP3",
      stopInvalidationIdea: "Close below 105.80",
      timeBasedExit: "Close before daily rollover",
    },
    riskNotes: "Risk capped at 1%.",
    teachingNote: "Wait for OB mitigation.",
    summary: "Bullish intraday continuation.",
    ...overrides,
  };
}

test("fundamentalContext classifies assets accurately", () => {
  assert.equal(inferInstrumentAssetMeta("XAUUSD").assetCategory, "Gold");
  assert.equal(inferInstrumentAssetMeta("BTCUSDT").assetCategory, "Crypto");
  assert.equal(inferInstrumentAssetMeta("EURUSD").assetCategory, "Forex");
  assert.deepEqual(inferInstrumentAssetMeta("EURUSD").currencies, ["EUR", "USD"]);
  assert.equal(inferInstrumentAssetMeta("NAS100").assetCategory, "Indices");
  assert.equal(inferInstrumentAssetMeta("NVDA").assetCategory, "Stocks");
});

test("computeMacroSurprise quantifies actual vs forecast surprises honestly", () => {
  const hot = computeMacroSurprise("3.4%", "3.1%", "3.0%");
  assert.match(hot, /Above forecast/i);
  assert.match(hot, /3\.4%/);

  const inline = computeMacroSurprise("200K", "200K", "185K");
  assert.match(inline, /Inline with forecast/i);

  const pending = computeMacroSurprise(undefined, "2.9%", "3.0%");
  assert.match(pending, /Pending release/i);
});

test("fundamentalContext flags imminent high-impact catalysts and feed freshness", () => {
  const nowMs = Date.UTC(2026, 5, 1, 12, 0, 0);
  const ctx = buildFundamentalContextSnapshotFromData({
    symbol: "XAUUSD",
    nowMs,
    lastSuccessfulSyncAt: new Date(nowMs - 5 * 60_000).toISOString(),
    articles: [
      {
        id: "a1",
        sourceId: "s1",
        sourceName: "Reuters Macro",
        title: "Gold rises ahead of US CPI inflation print",
        summary: "Spot gold edges higher before US inflation release.",
        url: "https://example.com/gold-cpi",
        dedupeKey: "gold-cpi-a1",
        category: "Commodities",
        reportingType: "aggregated",
        isBreaking: true,
        publishedAt: new Date(nowMs - 10 * 60_000).toISOString(),
        fetchedAt: new Date(nowMs - 5 * 60_000).toISOString(),
      },
    ],
    calendarEvents: [
      {
        id: "ev1",
        title: "US CPI YoY",
        country: "United States",
        currency: "USD",
        category: "CPI",
        impact: "High",
        scheduledAtUtc: new Date(nowMs + 20 * 60_000).toISOString(),
        previousValue: "3.0%",
        forecastValue: "3.1%",
        actualVerified: false,
        status: "upcoming",
        sourceName: "MacroFeed",
        updatedAt: new Date(nowMs).toISOString(),
      },
    ],
  });

  assert.equal(ctx.dataFreshness, "live");
  assert.equal(ctx.highImpactCautionActive, true);
  assert.match(ctx.highImpactCautionReason || "", /US CPI YoY/);
  assert.equal(ctx.relevantNews.length, 1);

  const unavailable = buildFundamentalContextSnapshotFromData({
    symbol: "EURUSD",
    articles: [],
    calendarEvents: [],
    nowMs,
  });
  assert.equal(unavailable.dataFreshness, "unavailable");
  assert.equal(unavailable.highImpactCautionActive, false);
});

test("annotatedChartBuilder refuses to fabricate charts when OHLCV bars are missing", () => {
  const empty = buildVerifiedAnnotatedChartSvg({
    symbol: "BTCUSDT",
    timeframe: "1h",
    bars: makeSampleBars(4),
  });
  assert.equal(empty.available, false);
  assert.equal(empty.svgDataUrl, null);
  assert.match(empty.reason || "", /omitted rather than fabricated/i);
});

test("annotatedChartBuilder renders verified candlesticks, Entry/SL/TP1-3, and omits levels on NO TRADE", () => {
  const bars = makeSampleBars(30, 100);
  const quant = makeQuantStub();

  const active = buildVerifiedAnnotatedChartSvg({
    symbol: "BTCUSDT",
    timeframe: "1h",
    bars,
    quant,
    tradeLevels: {
      action: "BUY",
      entry: 108.0,
      stopLoss: 105.5,
      tp1: 110.2,
      tp2: 112.0,
      tp3: 114.0,
    },
    sourceLabel: "Binance",
    dataFreshness: "live_rest",
  });

  assert.equal(active.available, true);
  assert.ok(active.svgDataUrl && active.svgDataUrl.startsWith("data:image/svg+xml;base64,"));
  const decodedSvg = Buffer.from(active.svgDataUrl!.split(",")[1], "base64").toString("utf8");
  assert.match(decodedSvg, /ENTRY/);
  assert.match(decodedSvg, /SL/);
  assert.match(decodedSvg, /TP1/);
  assert.match(decodedSvg, /TP2/);
  assert.match(decodedSvg, /TP3/);
  assert.match(decodedSvg, /Bullish OB/);
  assert.match(decodedSvg, /Bull FVG/);
  assert.match(decodedSvg, /id="tv-rr-profit"/);
  assert.match(decodedSvg, /id="tv-rr-risk"/);

  const noTrade = buildVerifiedAnnotatedChartSvg({
    symbol: "BTCUSDT",
    timeframe: "1h",
    bars,
    quant,
    tradeLevels: {
      action: "NO TRADE",
      entry: 108.0,
      stopLoss: 105.5,
      tp1: 110.2,
    },
  });
  assert.equal(noTrade.available, true);
  const noTradeSvg = Buffer.from(noTrade.svgDataUrl!.split(",")[1], "base64").toString("utf8");
  assert.match(noTradeSvg, /NO TRADE \/ STAND ASIDE/);
  assert.doesNotMatch(noTradeSvg, />ENTRY /);
  assert.doesNotMatch(noTradeSvg, /id="tv-rr-profit"/);
});

test("refineScreenshotAnnotations discards low-confidence items and anchors SL/TP to detected price axis", () => {
  assert.equal(
    refineScreenshotAnnotations({
      rawAnnotations: [
        {
          id: "a1",
          category: "order_block",
          shape: "box",
          label: "OB",
          priceText: "100",
          priceOrigin: "visually_estimated",
          direction: "bullish",
          x1Pct: 10,
          y1Pct: 20,
          x2Pct: 30,
          y2Pct: 40,
          confidence: 90,
          reason: "Clear",
        },
      ],
      action: "BUY",
      isClear: false,
      entryPrice: 108,
      stopLoss: 105,
      takeProfit1: 112,
      takeProfit2: null,
      takeProfit3: null,
    }).length,
    0
  );

  const refined = refineScreenshotAnnotations({
    rawAnnotations: [
      {
        id: "low",
        category: "fvg",
        shape: "box",
        label: "Weak FVG",
        priceText: "106",
        priceOrigin: "visually_estimated",
        direction: "bullish",
        x1Pct: 20,
        y1Pct: 50,
        x2Pct: 50,
        y2Pct: 60,
        confidence: 40,
        reason: "Unclear",
      },
    ],
    action: "BUY",
    isClear: true,
    entryPrice: 105,
    stopLoss: 102,
    takeProfit1: 110,
    takeProfit2: 114,
    takeProfit3: 118,
    scaleLow: 100,
    scaleHigh: 120,
  });

  assert.equal(refined.some((r) => r.id === "low"), false);
  const entry = refined.find((r) => r.label === "Entry");
  const tp3 = refined.find((r) => r.label === "TP3");
  assert.ok(entry && tp3);
  assert.ok(tp3!.y1Pct < entry!.y1Pct, "Higher TP3 price must map to smaller SVG/Canvas Y%");
  assert.equal(extractPrimaryNumericPrice("107.50 - 108.50"), 108);
});

test("enforceStrictHybridBriefGate blocks imminent high-impact news and labels >4h setups as Long-Term Setup", () => {
  const quant = makeQuantStub();
  const htfQuant = makeQuantStub({ timeframe: "4h" });
  const brief = makeBriefStub();

  const blocked = enforceStrictHybridBriefGate(brief, quant, htfQuant, {
    symbol: "BTCUSDT",
    assetCategory: "Crypto",
    relatedCurrencies: ["USD"],
    dataFreshness: "live",
    highImpactCautionActive: true,
    highImpactCautionReason: "FOMC Rate Decision in 15m.",
    relevantNews: [],
    upcomingOrRecentEvents: [],
    verifiedFactsSummary: [],
    fundamentalInterpretationNote: "",
  });
  assert.equal(blocked.suggestedAction, "Wait");
  assert.match(blocked.riskNotes, /FOMC Rate Decision/);

  const longTermBrief = makeBriefStub({
    holdingPeriod: {
      type: "Swing",
      approximateDuration: "2–4 days",
      reasoningAndExample: "Daily liquidity sweep target.",
    },
  });
  const allowedLongTerm = enforceStrictHybridBriefGate(longTermBrief, quant, htfQuant, null);
  assert.equal(allowedLongTerm.suggestedAction, "Buy");
  assert.equal(allowedLongTerm.holdingPeriod.type, "Long-Term Setup");
  assert.equal(allowedLongTerm.holdingPeriod.isLongTermSetup, true);
  assert.match(allowedLongTerm.holdingPeriod.approximateDuration, /Long-Term Setup/);
});
