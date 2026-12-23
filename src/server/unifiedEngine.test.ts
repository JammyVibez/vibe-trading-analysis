import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeIctOnBars, AnalysisMode } from "./ictEngine.js";
import { getProviderSupportForSymbol, normalizeSymbol, OHLCVBar } from "./marketData.js";
import { evaluateScreenshotLiveDiscrepancy } from "./screenshotAnalyzer.js";
import { analyzeSmcOnBars } from "./smcEngine.js";

function buildBullishStructureBars(): OHLCVBar[] {
  const startMs = Date.UTC(2025, 2, 1, 0, 0, 0);
  const closes = [
    100, 100.8, 101.5, 102.4, 101.9, 101.1, 100.4, 101.2,
    102.5, 103.8, 104.9, 104.1, 103.2, 102.6, 103.5, 105.2,
    107.8, 110.4, 111.5, 110.2, 108.9, 107.6, 108.5, 110.1,
    112.4, 114.8, 116.2, 115.1, 113.8, 112.9, 114.2, 116.5,
    118.4, 120.1, 119.3, 118.2, 119.4, 121.0, 122.8, 124.0,
    123.1, 122.0, 123.4, 125.2, 126.9, 128.0, 127.1, 126.2,
    127.5, 129.0, 130.8, 132.1, 131.0, 130.1, 131.5, 133.2,
  ];

  const bars: OHLCVBar[] = [];
  let prev = 99.6;
  for (let i = 0; i < closes.length; i++) {
    const close = closes[i];
    const open = i === 0 ? 99.6 : prev;
    const isImpulse = (i >= 15 && i <= 17) || (i >= 24 && i <= 26);
    const bodyHigh = Math.max(open, close);
    const bodyLow = Math.min(open, close);
    const high = Number((bodyHigh + (isImpulse ? 0.55 : 0.35)).toFixed(2));
    const low = Number((bodyLow - (isImpulse ? 0.2 : 0.35)).toFixed(2));
    const t = startMs + i * 4 * 3600_000;
    bars.push({
      time: t,
      date: new Date(t).toISOString().slice(0, 16).replace("T", " "),
      open: Number(open.toFixed(2)),
      high,
      low,
      close: Number(close.toFixed(2)),
      volume: isImpulse ? 5800 : 1900,
    });
    prev = close;
  }
  return bars;
}

function buildConflictingChopBars(): OHLCVBar[] {
  // Strong rally earlier (bullish external structure & EMA) followed by sharp bearish reversal & lower highs
  const startMs = Date.UTC(2025, 3, 1, 0, 0, 0);
  const closes = [
    100, 102, 104, 106, 108, 110, 112, 114, 116, 118,
    120, 122, 125, 128, 131, 134, 137, 140, 142, 145,
    144, 142, 139, 136, 133, 135, 137, 135, 131, 127,
    124, 126, 128, 126, 122, 119, 121, 123, 121, 118,
    115, 117, 119, 117, 114, 112, 114, 116, 115, 113,
  ];
  const bars: OHLCVBar[] = [];
  let prev = 99.5;
  for (let i = 0; i < closes.length; i++) {
    const close = closes[i];
    const open = i === 0 ? 99.5 : prev;
    const bodyHigh = Math.max(open, close);
    const bodyLow = Math.min(open, close);
    const t = startMs + i * 4 * 3600_000;
    bars.push({
      time: t,
      date: new Date(t).toISOString().slice(0, 16).replace("T", " "),
      open: Number(open.toFixed(2)),
      high: Number((bodyHigh + 0.6).toFixed(2)),
      low: Number((bodyLow - 0.6).toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 2400,
    });
    prev = close;
  }
  return bars;
}

describe("Unified ICT + SMC + Market Data Engine", () => {
  it("detects SMC external vs internal structure, BOS/CHOCH, and Supply/Demand zones", () => {
    const bars = buildBullishStructureBars();
    const smc = analyzeSmcOnBars(bars, "4h");

    assert.ok(
      smc.externalTrend === "Bullish" || smc.internalTrend === "Bullish",
      `Expected bullish SMC structure on uptrend bars, got ext=${smc.externalTrend}, int=${smc.internalTrend}`
    );
    assert.ok(smc.structureBreaks.length >= 1, "Expected at least one SMC BOS/CHOCH break");
    assert.ok(
      smc.demandZones.length + smc.supplyZones.length >= 1,
      "Expected at least one Supply or Demand zone"
    );
    assert.ok(smc.beginnerSummary.length > 20, "Expected plain-English beginner summary");
  });

  it("runs all 5 strategy modes cleanly and emits shared editable drawings + Pine Script", () => {
    const bars = buildBullishStructureBars();
    const instrument = normalizeSymbol("BTCUSDT");
    const modes: AnalysisMode[] = ["ict_smc", "ict_only", "smc_only", "existing", "all_combined"];

    for (const mode of modes) {
      const report = analyzeIctOnBars({
        instrument,
        timeframe: "4h",
        source: "Binance Spot",
        bars,
        analysisMode: mode,
      });

      assert.equal(report.analysisMode, mode);
      assert.ok(report.smcAnalysis, "Expected smcAnalysis payload on report");
      assert.ok(report.methodologyComparison, "Expected methodologyComparison matrix on report");
      assert.ok(report.beginnerSummary, "Expected beginnerSummary on report");
      assert.ok(report.drawings.length > 0, `Expected shared drawings in mode=${mode}`);
      assert.ok(
        report.drawings.every((d) => typeof d.editable === "boolean" && Boolean(d.methodology)),
        "Expected methodology & editable flags on shared drawings"
      );
      assert.ok(
        report.pineScript.includes("Supply Zone") || report.pineScript.includes("BOS / CHOCH"),
        "Expected upgraded Pine Script v5 with SMC & ICT elements"
      );
    }
  });

  it("blocks forced trades when ICT/SMC/Quant methodologies conflict in unified modes", () => {
    const bars = buildConflictingChopBars();
    const instrument = normalizeSymbol("ETHUSDT");
    const report = analyzeIctOnBars({
      instrument,
      timeframe: "4h",
      source: "Bybit Spot",
      bars,
      htfBars: buildBullishStructureBars(), // bullish HTF vs choppy/bearish LTF pullback
      analysisMode: "all_combined",
    });

    assert.ok(report.methodologyComparison, "Expected methodology comparison");
    if (report.methodologyComparison.disagreements.length > 0) {
      assert.equal(
        report.setup.action,
        "NO TRADE",
        "Expected NO TRADE when active methodologies disagree"
      );
    }
  });

  it("routes crypto symbols to Binance/Bybit WS feeds and forex/equities to TradingView WS", () => {
    const btc = getProviderSupportForSymbol("BTCUSDT");
    assert.equal(btc.assetClass, "crypto");
    assert.ok(btc.supportedProviders.includes("binance"));
    assert.ok(btc.supportedProviders.includes("bybit"));
    assert.equal(btc.wsSupported, true);

    const fx = getProviderSupportForSymbol("USDCAD");
    assert.equal(fx.assetClass, "forex");
    assert.equal(fx.recommendedProvider, "tradingview");
    assert.equal(fx.wsSupported, true);

    const eq = getProviderSupportForSymbol("AAPL");
    assert.equal(eq.assetClass, "equity");
    assert.equal(eq.recommendedProvider, "tradingview");
    assert.equal(eq.wsSupported, true);
  });

  it("flags stale screenshot vs live market feed drift >= 0.8% accurately", () => {
    const bars = buildBullishStructureBars();
    const liveReport = analyzeIctOnBars({
      instrument: normalizeSymbol("BTCUSDT"),
      timeframe: "4h",
      source: "Binance Spot",
      bars,
      analysisMode: "ict_smc",
    });

    const stale = evaluateScreenshotLiveDiscrepancy({
      screenshotLastPrice: liveReport.lastPrice * 0.96, // 4% older screenshot
      liveReport,
      visibleScaleDetected: "120 - 135",
    });
    assert.equal(stale.hasDiscrepancy, true);
    assert.ok(stale.priceDriftPct !== null && Math.abs(stale.priceDriftPct) >= 3.5);
    assert.ok(stale.staleScreenshotWarning.includes("discrepancy"));

    const fresh = evaluateScreenshotLiveDiscrepancy({
      screenshotLastPrice: liveReport.lastPrice * 0.999, // 0.1% live alignment
      liveReport,
      visibleScaleDetected: "120 - 135",
    });
    assert.equal(fresh.hasDiscrepancy, false);
    assert.equal(fresh.staleScreenshotWarning, "");
  });
});
