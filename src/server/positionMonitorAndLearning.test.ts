import assert from "node:assert/strict";
import test from "node:test";
import type { TradingMemory } from "./journalStore.js";
import {
  classifyMistakeTag,
  findMatchingMistakeWarnings,
  formatMistakeGuardrailsForPrompt,
} from "./mistakeLearning.js";
import {
  evaluateActivePositionDeviation,
  parseEntryRangeMid,
  parsePrimaryNumericPrice,
} from "./tradePositionMonitor.js";

test("parsePrimaryNumericPrice and parseEntryRangeMid handle ranges, commas, and noise", () => {
  assert.equal(parsePrimaryNumericPrice("95,420.50"), 95420.5);
  assert.equal(parsePrimaryNumericPrice("1.0840 - 1.0860"), 1.085);
  assert.equal(parsePrimaryNumericPrice("TP1 98,500 (+2.1%)"), 98500);
  assert.equal(parsePrimaryNumericPrice("N/A"), null);

  const range = parseEntryRangeMid("84,000 - 84,500");
  assert.ok(range);
  assert.equal(range.low, 84000);
  assert.equal(range.high, 84500);
  assert.equal(range.mid, 84250);
});

test("evaluateActivePositionDeviation flags ON_TRACK when BUY trade moves favorably", () => {
  const res = evaluateActivePositionDeviation({
    id: "sig_buy_ok",
    sourceKind: "signal",
    symbol: "BTCUSDT",
    timeframe: "1h",
    direction: "BUY",
    entryMid: 90000,
    stopLoss: 89000,
    takeProfit1: 92000,
    invalidationLevel: 88900,
    livePrice: 90750,
    quantBias: "Bullish",
    htfBias: "Bullish",
    marketStructureTrend: "Bullish Uptrend",
    latestStructureEvent: "Bullish BOS ↑",
    ema20Slope: "rising",
    macdMomentum: "bullish",
  });

  assert.equal(res.status, "ON_TRACK");
  assert.equal(res.recommendedAction, "HOLD");
  assert.equal(res.adverseRatioToSl, 0);
  assert.equal(res.unrealizedR, 0.75);
});

test("evaluateActivePositionDeviation flags CLOSE_POSITION when BUY moves >=68% toward SL", () => {
  const res = evaluateActivePositionDeviation({
    id: "sig_buy_bad",
    sourceKind: "signal",
    symbol: "BTCUSDT",
    timeframe: "1h",
    direction: "BUY",
    entryMid: 90000,
    stopLoss: 89000,
    takeProfit1: 92000,
    invalidationLevel: 89100,
    livePrice: 89250,
    quantBias: "Bearish",
    htfBias: "Bearish",
    marketStructureTrend: "Bearish Breakdown",
    latestStructureEvent: "Bearish CHOCH ↓",
    ema20Slope: "falling",
    macdMomentum: "bearish",
  });

  assert.equal(res.status, "CLOSE_POSITION");
  assert.equal(res.recommendedAction, "CLOSE_POSITION");
  assert.equal(res.severity, "urgent");
  assert.ok(res.adverseRatioToSl >= 0.68);
  assert.match(res.closeInstruction, /CLOSE POSITION NOW/i);
  assert.ok(res.reasons.length >= 2);
});

test("evaluateActivePositionDeviation flags CLOSE_POSITION on SELL invalidation breach & imminent news", () => {
  const res = evaluateActivePositionDeviation({
    id: "sig_sell_inv",
    sourceKind: "journal",
    symbol: "EURUSD",
    timeframe: "15m",
    direction: "SELL",
    entryMid: 1.09,
    stopLoss: 1.092,
    invalidationLevel: 1.0912,
    livePrice: 1.0913,
    quantBias: "Bullish",
    htfBias: "Bullish",
    marketStructureTrend: "Bullish Shift",
    latestStructureEvent: "Bullish BOS ↑",
    ema20Slope: "rising",
    macdMomentum: "bullish",
    hasImminentContraNews: true,
    newsHeadline: "USD Non-Farm Payrolls",
  });

  assert.equal(res.status, "CLOSE_POSITION");
  assert.equal(res.recommendedAction, "CLOSE_POSITION");
  assert.ok(res.reasons.some((r) => /invalidation level/i.test(r)));
  assert.ok(res.reasons.some((r) => /macro catalyst/i.test(r)));
});

test("evaluateActivePositionDeviation flags CAUTION on early 40% adverse drift without structure flip", () => {
  const res = evaluateActivePositionDeviation({
    id: "sig_caution",
    sourceKind: "signal",
    symbol: "ETHUSDT",
    timeframe: "1h",
    direction: "BUY",
    entryMid: 3000,
    stopLoss: 2900,
    livePrice: 2960,
    quantBias: "Neutral",
    htfBias: "Bullish",
    marketStructureTrend: "Bullish Range",
    latestStructureEvent: "Higher Low Forming",
    ema20Slope: "flat",
    macdMomentum: "bullish",
  });

  assert.equal(res.status, "CAUTION");
  assert.equal(res.recommendedAction, "TIGHTEN_SL");
  assert.equal(res.severity, "warning");
});

test("classifyMistakeTag maps root causes deterministically", () => {
  assert.equal(
    classifyMistakeTag({ note: "High-impact CPI news spike triggered stop" }),
    "news_volatility_trap"
  );
  assert.equal(
    classifyMistakeTag({ note: "Took short against HTF bullish daily bias" }),
    "against_htf_bias"
  );
  assert.equal(
    classifyMistakeTag({ note: "Chasing overextended breakout far above EMA20" }),
    "chasing_overextended"
  );
  assert.equal(
    classifyMistakeTag({ note: "Bearish CHOCH invalidated bullish OB thesis" }),
    "invalidated_structure_flip"
  );
  assert.equal(
    classifyMistakeTag({ note: "Weak liquidity sweep wicked out Asian low" }),
    "weak_liquidity_sweep"
  );
  assert.equal(
    classifyMistakeTag({ note: "Spread widened with SL too tight" }),
    "poor_stop_placement"
  );
  assert.equal(classifyMistakeTag({ aligned: false }), "visual_quant_conflict");
  assert.equal(classifyMistakeTag({ outcome: "CLOSED", note: "Close position early" }), "early_exit_deviation");
  assert.equal(classifyMistakeTag({ note: "Hit stop" }), "auto_sl_hit");
});

test("formatMistakeGuardrailsForPrompt and findMatchingMistakeWarnings surface matching rules", () => {
  const now = new Date().toISOString();
  const memories: TradingMemory[] = [
    {
      id: "mem_1",
      userId: "u1",
      category: "mistake_lesson",
      symbol: "BTCUSDT",
      timeframe: "1h",
      title: "BTC Counter-Trend Mistake",
      lesson: "Do not short BTCUSDT when 4H HTF bias is strongly Bullish.",
      mistakeTag: "against_htf_bias",
      sourceType: "journal_review",
      importance: 5,
      createdAt: now,
    },
    {
      id: "mem_2",
      userId: "u1",
      category: "mistake_lesson",
      symbol: "GLOBAL",
      timeframe: "15m",
      title: "Visual Quant Conflict",
      lesson: "Avoid entering when chart reading disagrees with live Quant score.",
      mistakeTag: "visual_quant_conflict",
      sourceType: "journal_review",
      importance: 4,
      createdAt: now,
    },
    {
      id: "mem_3",
      userId: "u1",
      category: "winning_pattern",
      symbol: "BTCUSDT",
      timeframe: "1h",
      title: "London Sweep + FVG",
      lesson: "High win rate when SSL sweep aligns with Bullish HTF.",
      sourceType: "journal_review",
      importance: 4,
      createdAt: now,
    },
  ];

  const promptBlock = formatMistakeGuardrailsForPrompt(memories, "BTCUSDT");
  assert.match(promptBlock, /MANDATORY PAST MISTAKE GUARDRAILS/);
  assert.match(promptBlock, /#against_htf_bias/);
  assert.match(promptBlock, /PROVEN RULES & WINNING PATTERNS/);

  const warnings = findMatchingMistakeWarnings(memories, {
    symbol: "BTCUSDT",
    direction: "Bearish",
    htfBias: "Bullish",
    aligned: false,
  });
  assert.equal(warnings.length, 2);
  assert.ok(warnings.some((w) => /#against_htf_bias/.test(w)));
  assert.ok(warnings.some((w) => /#visual_quant_conflict/.test(w)));
  assert.deepEqual(
    findMatchingMistakeWarnings(memories, { symbol: "BTCUSDT", direction: "Neutral" }),
    []
  );
});
