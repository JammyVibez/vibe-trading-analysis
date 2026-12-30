import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeMacroReleaseSurprise,
  classifyEconomicEvent,
  decideNewsExecutionTiming,
  evaluateNewsSignalLifecycle,
  mapEventToAffectedInstruments,
} from "./newsFundamentalEngine.js";

test("classifies all required economic event types including PCE and central bank speeches", () => {
  assert.equal(classifyEconomicEvent("US Non-Farm Employment Change"), "NFP");
  assert.equal(classifyEconomicEvent("Core CPI m/m"), "Core CPI");
  assert.equal(classifyEconomicEvent("CPI y/y"), "CPI");
  assert.equal(classifyEconomicEvent("PPI m/m"), "PPI");
  assert.equal(classifyEconomicEvent("Core PCE Price Index m/m"), "PCE");
  assert.equal(classifyEconomicEvent("FOMC Statement"), "FOMC");
  assert.equal(classifyEconomicEvent("ECB Interest Rate Decision"), "Interest Rate");
  assert.equal(classifyEconomicEvent("Advance GDP q/q"), "GDP");
  assert.equal(classifyEconomicEvent("Unemployment Claims"), "Unemployment");
  assert.equal(classifyEconomicEvent("ISM Manufacturing PMI"), "PMI");
  assert.equal(classifyEconomicEvent("Retail Sales m/m"), "Retail Sales");
  assert.equal(classifyEconomicEvent("Fed Chair Powell Speaks"), "Central Bank");
});

test("handles inverted Unemployment Claims indicator accurately", () => {
  const res = analyzeMacroReleaseSurprise({
    title: "Unemployment Claims",
    currency: "USD",
    actualValue: "245K",
    forecastValue: "215K",
    previousValue: "212K",
  });
  assert.equal(res.isInvertedIndicator, true);
  assert.equal(res.surprise, "beat");
  assert.equal(res.policyImplication, "dovish");
  assert.equal(res.currencyBias, "Bearish");
});

test("detects revision conflict when headline beat contradicts downward prior revision", () => {
  const res = analyzeMacroReleaseSurprise({
    title: "Non-Farm Payrolls",
    currency: "USD",
    actualValue: "210K",
    forecastValue: "180K",
    previousValue: "200K",
    revisedPreviousValue: "160K",
  });
  assert.equal(res.revisionConflict, true);
  assert.equal(res.policyImplication, "mixed");
  assert.equal(res.currencyBias, "Neutral");
});

test("flags missing forecast or pending release as insufficient data", () => {
  const pending = analyzeMacroReleaseSurprise({
    title: "Core PCE Price Index m/m",
    currency: "USD",
    forecastValue: "0.3%",
    previousValue: "0.2%",
  });
  assert.equal(pending.surprise, "pending");
  assert.equal(pending.hasSufficientData, false);

  const noFcst = analyzeMacroReleaseSurprise({
    title: "Core PCE Price Index m/m",
    currency: "USD",
    actualValue: "0.4%",
    previousValue: "0.2%",
  });
  assert.equal(noFcst.surprise, "insufficient_data");
  assert.equal(noFcst.hasSufficientData, false);
});

test("produces all four execution timing verdicts and never forces conflicted trades", () => {
  const hotCpi = analyzeMacroReleaseSurprise({
    title: "Core CPI m/m",
    currency: "USD",
    actualValue: "0.5%",
    forecastValue: "0.2%",
    previousValue: "0.2%",
  });
  assert.equal(hotCpi.policyImplication, "hawkish");
  const affected = mapEventToAffectedInstruments(hotCpi);
  assert.ok(affected.some((a) => a.symbol === "EURUSD" && a.expectedDirection === "Bearish"));

  const nowMs = Date.parse("2026-12-30T14:30:00Z");

  // 1) Immediate spike window (<12m) -> Wait for volatility to settle
  const spike = decideNewsExecutionTiming({
    assessment: hotCpi,
    affected,
    technical: {
      symbol: "EURUSD",
      timeframe: "15m",
      currentPrice: 1.082,
      direction: "SELL",
      riskRewardRatio: "1:2.6",
      confidenceScore: 76,
      dataAvailable: true,
    },
    scheduledAtUtc: new Date(nowMs - 5 * 60_000).toISOString(),
    nowMs,
  });
  assert.equal(spike.verdict, "Wait for volatility to settle");

  // 2) Settled + aligned + good R:R -> Enter immediately
  const ready = decideNewsExecutionTiming({
    assessment: hotCpi,
    affected,
    technical: {
      symbol: "EURUSD",
      timeframe: "15m",
      currentPrice: 1.082,
      direction: "SELL",
      riskRewardRatio: "1:2.8",
      confidenceScore: 78,
      liquiditySwept: true,
      dataAvailable: true,
    },
    scheduledAtUtc: new Date(nowMs - 25 * 60_000).toISOString(),
    nowMs,
  });
  assert.equal(ready.verdict, "Enter immediately");
  assert.equal(ready.actionDirection, "SELL");

  // 3) Settled + fundamental vs ICT conflict -> Avoid trading (never force!)
  const conflict = decideNewsExecutionTiming({
    assessment: hotCpi,
    affected,
    technical: {
      symbol: "EURUSD",
      timeframe: "15m",
      currentPrice: 1.082,
      direction: "BUY",
      riskRewardRatio: "1:2.8",
      confidenceScore: 78,
      dataAvailable: true,
    },
    scheduledAtUtc: new Date(nowMs - 25 * 60_000).toISOString(),
    nowMs,
  });
  assert.equal(conflict.verdict, "Avoid trading");
  assert.equal(conflict.actionDirection, "NO TRADE");

  // 4) Settled + ICT WAIT -> Wait for price confirmation
  const wait = decideNewsExecutionTiming({
    assessment: hotCpi,
    affected,
    technical: {
      symbol: "EURUSD",
      timeframe: "15m",
      currentPrice: 1.082,
      direction: "WAIT",
      dataAvailable: true,
    },
    scheduledAtUtc: new Date(nowMs - 25 * 60_000).toISOString(),
    nowMs,
  });
  assert.equal(wait.verdict, "Wait for price confirmation");
  assert.equal(wait.actionDirection, "NO TRADE");
});

test("tracks post-release signal lifecycle transitions accurately", () => {
  const activated = evaluateNewsSignalLifecycle({
    currentStatus: "waiting_confirmation",
    direction: "SELL",
    entryZone: "1.0840 - 1.0850",
    stopLoss: "1.0875",
    takeProfit1: "1.0780",
    livePrice: 1.0845,
  });
  assert.equal(activated.nextStatus, "active");
  assert.equal(activated.changed, true);

  const tpHit = evaluateNewsSignalLifecycle({
    currentStatus: "active",
    direction: "SELL",
    entryZone: "1.0840 - 1.0850",
    stopLoss: "1.0875",
    takeProfit1: "1.0780",
    livePrice: 1.0775,
  });
  assert.equal(tpHit.nextStatus, "tp_hit");

  const invalidated = evaluateNewsSignalLifecycle({
    currentStatus: "waiting_confirmation",
    direction: "SELL",
    entryZone: "1.0840 - 1.0850",
    stopLoss: "1.0875",
    takeProfit1: "1.0780",
    livePrice: 1.0855,
    liveTechnicalDirection: "BUY",
  });
  assert.equal(invalidated.nextStatus, "invalidated");

  const expired = evaluateNewsSignalLifecycle({
    currentStatus: "monitoring",
    direction: "BUY",
    entryZone: "1.0840 - 1.0850",
    expiresAtUtc: "2026-12-30T10:00:00Z",
    livePrice: 1.081,
    nowMs: Date.parse("2026-12-30T11:00:00Z"),
  });
  assert.equal(expired.nextStatus, "expired");
});
