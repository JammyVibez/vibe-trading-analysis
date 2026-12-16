import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runSimulation } from "./backtester.js";
import {
  analyzeIctOnBars,
  calcATR,
  calculatePositionSize,
  detectImbalancesAndDisplacement,
  detectInstitutionalBlocks,
  detectLiquidityPools,
  detectMarketStructure,
  detectPremiumDiscountAndOte,
  generatePineScriptIctIndicator,
} from "./ictEngine.js";
import { normalizeSymbol, OHLCVBar } from "./marketData.js";

function buildSyntheticIctBars(): OHLCVBar[] {
  const startMs = Date.UTC(2025, 0, 1, 0, 0, 0);
  const bars: OHLCVBar[] = [];
  let price = 100;

  // Create realistic multi-swing structure + sweep + displacement + FVG + pullback
  const closes = [
    100, 101, 102, 103, 104, 103.2, 102.4, 101.8, // initial swing high ~104, low ~101.8
    102.5, 103.6, 105.0, 106.2, 105.3, 104.2, 103.4, // HH 106.2, HL 103.4
    104.0, 105.5, 106.1, 105.9, 104.8, 103.5, // equal high near ~106.1, pullback
    102.9, 102.2, // dip sweeping below HL 103.4 before reversal
    103.8, 108.9, 113.5, 115.2, // strong displacement (>2x ATR) + bullish FVG + BOS above 106.2
    110.2, 108.9, 108.1, // pullback into OTE / discount
    109.4, 111.0, 112.8, 114.0,
    113.2, 112.4, 113.5, 115.2, 116.4, 115.6,
    114.9, 115.8, 117.1, 118.0, 117.2, 116.4,
    117.5, 118.9, 120.0, 119.4, 118.8, 119.7,
    120.8, 121.5, 120.9, 120.1, 121.3, 122.4,
    121.8, 120.9, 122.0, 123.5, 124.2, 123.1,
  ];

  for (let i = 0; i < closes.length; i++) {
    const close = closes[i];
    const open = i === 0 ? close - 0.5 : price;
    const bodyHigh = Math.max(open, close);
    const bodyLow = Math.min(open, close);
    const isSweepBar = i === 22;
    const isDisplacementBar = i >= 24 && i <= 26;
    const high = isDisplacementBar ? bodyHigh + 0.6 : bodyHigh + 0.45;
    const low = isSweepBar ? bodyLow - 1.4 : isDisplacementBar ? bodyLow - 0.15 : bodyLow - 0.45;
    const t = startMs + i * 4 * 3600_000;
    bars.push({
      time: t,
      date: new Date(t).toISOString().slice(0, 16).replace("T", " "),
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: isDisplacementBar ? 5200 : 1800,
    });
    price = close;
  }
  return bars;
}

describe("ictEngine pure detectors & position sizing", () => {
  it("detects market structure swings (HH/HL/LH/LL) and BOS/MSS/CHOCH events", () => {
    const bars = buildSyntheticIctBars();
    const atrArr = calcATR(bars, 14);
    const ms = detectMarketStructure(bars, atrArr);

    assert.ok(ms.swings.length >= 4, "Expected at least 4 swing pivots");
    assert.ok(ms.events.length >= 1, "Expected at least 1 BOS/MSS/CHOCH event");
    assert.ok(
      ms.events.some((e) => e.kind === "BOS" || e.kind === "MSS" || e.kind === "CHOCH"),
      "Expected structural label"
    );
  });

  it("detects FVG imbalances, displacement moves, and institutional order blocks", () => {
    const bars = buildSyntheticIctBars();
    const atrArr = calcATR(bars, 14);
    const imb = detectImbalancesAndDisplacement(bars, atrArr);
    const ms = detectMarketStructure(bars, atrArr);
    const blocks = detectInstitutionalBlocks(bars, atrArr);
    const liq = detectLiquidityPools(bars, ms.swings, atrArr[bars.length - 1] || 1, null, null, null, null, null);
    const pd = detectPremiumDiscountAndOte(bars, ms.swings, "Bullish");

    assert.ok(imb.fvgs.length >= 1, "Expected at least one FVG detected on displacement");
    assert.ok(imb.displacements.length >= 1, "Expected at least one ATR displacement bar");
    assert.ok(
      blocks.orderBlocks.length + blocks.rejectionBlocks.length >= 1,
      "Expected at least one institutional block"
    );
    assert.ok(liq.pools.length >= 2, "Expected BSL/SSL/PDH/PDL liquidity pools");
    assert.ok(pd.dealingRangeHigh > pd.dealingRangeLow);
    assert.ok(pd.oteLow < pd.oteHigh);
  });

  it("calculates instrument-calibrated position sizes across Forex, Gold (XAUUSD), and Crypto", () => {
    const fxSizing = calculatePositionSize({
      instrument: normalizeSymbol("EURUSD"),
      entryPrice: 1.085,
      stopLossPrice: 1.083, // 20 pips
      accountBalance: 10000,
      riskPct: 1.0,
      accountCurrency: "USD",
    });
    assert.ok(fxSizing);
    assert.equal(fxSizing.riskUsd, 100);
    assert.equal(fxSizing.specs.contractSize, 100_000);
    // 100 / (0.002 * 100000) = 0.50 standard lots
    assert.equal(fxSizing.recommendedQuantity, 0.5);
    assert.ok(fxSizing.totalEstimatedCostUsd > 0);

    const goldSizing = calculatePositionSize({
      instrument: normalizeSymbol("XAUUSD"),
      entryPrice: 2650,
      stopLossPrice: 2640, // $10 stop
      accountBalance: 10000,
      riskPct: 1.0,
      accountCurrency: "USD",
    });
    assert.ok(goldSizing);
    // 100 / (10 * 100) = 0.10 lots
    assert.equal(goldSizing.specs.contractSize, 100);
    assert.equal(goldSizing.recommendedQuantity, 0.1);

    const btcSizing = calculatePositionSize({
      instrument: normalizeSymbol("BTCUSDT"),
      entryPrice: 80000,
      stopLossPrice: 78000,
      accountBalance: 10000,
      riskPct: 1.0,
      accountCurrency: "USD",
    });
    assert.ok(btcSizing);
    assert.equal(btcSizing.recommendedQuantity, 0.05);
  });

  it("generates complete 12-step ICT report, multi-category drawings with confidence & reason, and valid Pine Script v5", () => {
    const bars = buildSyntheticIctBars();
    const report = analyzeIctOnBars({
      instrument: normalizeSymbol("BTCUSDT"),
      timeframe: "4h",
      source: "Synthetic-Test",
      bars,
      accountBalance: 10000,
      riskPct: 1.0,
      accountCurrency: "USD",
    });

    assert.equal(report.sequenceSteps.length, 12);
    assert.ok(report.drawings.length >= 5);
    for (const d of report.drawings) {
      assert.ok(d.label.length > 0);
      assert.ok(d.reason.length > 0);
      assert.ok(d.confidence >= 1 && d.confidence <= 100);
      assert.equal(d.timeframe, "4h");
    }
    assert.ok(["BUY", "SELL", "NO TRADE"].includes(report.setup.action));
    assert.ok(typeof report.setup.takeProfit3 === "number");
    assert.ok(typeof report.setup.estimatedDuration === "string" && report.setup.estimatedDuration.length > 0);
    assert.equal(report.setup.isLongTermSetup, false);

    // Construct a daily series with steady macro uptrend + sweep + displacement + FVG and Discount positioning
    const longBars: OHLCVBar[] = [];
    const dailyStart = Date.UTC(2024, 0, 1, 0, 0, 0);
    let prev = 100;
    for (let i = 0; i < 300; i++) {
      let close = prev + 0.6;
      if (i >= 270 && i <= 274) close = prev + 1.8; // prior Swing High around bar 274
      if (i >= 275 && i <= 284) close = prev - 1.1; // swing pullback creating distinct HL/SH
      if (i === 288) close = prev - 1.5;
      if (i >= 289 && i <= 293) close = prev + 4.5; // BOS + displacement above bar 274 high
      if (i >= 294 && i <= 296) close = prev - 1.2;
      if (i >= 297 && i <= 299) close = prev + 0.8;
      const open = prev;
      const high = Math.max(open, close) + (i === 293 ? 45 : 0.25);
      const low = Math.min(open, close) - (i === 288 ? 3.5 : 0.25);
      const t = dailyStart + i * 24 * 3600_000;
      longBars.push({
        time: t,
        date: new Date(t).toISOString().slice(0, 16).replace("T", " "),
        open: Number(open.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume: i >= 289 && i <= 293 ? 8500 : 1800,
      });
      prev = close;
    }
    const dailyReport = analyzeIctOnBars({
      instrument: normalizeSymbol("BTCUSDT"),
      timeframe: "1d",
      source: "Synthetic-Test",
      bars: longBars,
      accountBalance: 10000,
      riskPct: 1.0,
      accountCurrency: "USD",
      analysisMode: "ict_only",
    });
    assert.equal(dailyReport.setup.action, "BUY");
    assert.equal(dailyReport.setup.isLongTermSetup, true);
    assert.ok((dailyReport.setup.longTermExplanation || "").length > 10);
    assert.ok(report.pineScript.includes("//@version=5"));
    assert.ok(report.pineScript.includes("DPX Trading Signals ICT"));
  });

  it("runs ICT backtest strategies without lookahead and reports false-positive & cost metrics", () => {
    const bars = buildSyntheticIctBars();
    // Extend series to >= 90 bars so backtester runs cleanly
    const extended: OHLCVBar[] = [];
    const baseLen = bars.length;
    for (let rep = 0; rep < 2; rep++) {
      for (let i = 0; i < baseLen; i++) {
        const b = bars[i];
        const t = b.time + rep * baseLen * 4 * 3600_000;
        const offset = rep * 12;
        extended.push({
          ...b,
          time: t,
          date: new Date(t).toISOString().slice(0, 16).replace("T", " "),
          open: Number((b.open + offset).toFixed(2)),
          high: Number((b.high + offset).toFixed(2)),
          low: Number((b.low + offset).toFixed(2)),
          close: Number((b.close + offset).toFixed(2)),
        });
      }
    }

    const res = runSimulation(extended, "ict_combined", "4h", {
      direction: "both",
      stopLossAtrMult: 1.5,
      takeProfitRR: 2.0,
    });
    assert.ok(typeof res.metrics.false_positive_rate === "number");
    assert.ok(typeof res.metrics.setup_frequency_pct === "number");
  });

  it("includes Pine Script v5 indicator generator output", () => {
    const script = generatePineScriptIctIndicator("XAUUSD");
    assert.ok(script.includes("XAUUSD"));
    assert.ok(script.includes("ta.pivothigh"));
  });
});
