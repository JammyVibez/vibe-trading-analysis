import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CRYPTO_EXECUTION_NOTE,
  formatCapitalAllocationLine,
  formatCryptoCallText,
  formatCryptoNotificationContent,
  formatCryptoPairSlash,
  formatCryptoPairSpacedSlash,
  inferRecommendedLeverage,
  isCryptoSignalCategory,
  normalizeCapitalPctLabel,
  normalizeLeverageLabel,
} from "./cryptoSignalFormat";

test("detects crypto category and splits BTC/ETH/SOL pairs accurately", () => {
  assert.equal(isCryptoSignalCategory("Crypto", "BTCUSDT"), true);
  assert.equal(isCryptoSignalCategory(undefined, "SOLUSDT"), true);
  assert.equal(isCryptoSignalCategory("Forex", "EURUSD"), false);
  assert.equal(isCryptoSignalCategory("Gold", "XAUUSD"), false);

  assert.equal(formatCryptoPairSlash("BTCUSDT"), "BTC/USDT");
  assert.equal(formatCryptoPairSlash("BTCUSDT.P"), "BTC/USDT");
  assert.equal(formatCryptoPairSpacedSlash("BTCUSDT"), "BTC /USDT");
  assert.equal(formatCryptoPairSpacedSlash("ETH/USDT"), "ETH /USDT");
});

test("normalizes leverage and capital allocation helpers", () => {
  assert.equal(normalizeLeverageLabel("10"), "10X");
  assert.equal(normalizeLeverageLabel("10x"), "10X");
  assert.equal(normalizeLeverageLabel(""), "10X");
  assert.equal(normalizeCapitalPctLabel("5"), "5%");
  assert.equal(normalizeCapitalPctLabel("Use 5% of capital"), "5%");
  assert.equal(formatCapitalAllocationLine("5"), "Use 5% of capital");
  assert.equal(inferRecommendedLeverage({ entry: 46441.9, stopLoss: 45354.6 }), "10X");
  assert.equal(inferRecommendedLeverage({ entry: 50000, stopLoss: 46000 }), "3X");
});

test("formatCryptoCallText renders exact user crypto signal format", () => {
  const formatted = formatCryptoCallText({
    symbol: "BTCUSDT",
    direction: "BUY",
    entryZone: "Market Price",
    leverage: "10X",
    takeProfit1: "48,924",
    stopLoss: "45,354",
    capitalAllocationPct: "5%",
    executionNote: DEFAULT_CRYPTO_EXECUTION_NOTE,
  });

  assert.equal(
    formatted,
    [
      "LONG",
      "BTC /USDT",
      "Market Price",
      "Leverage: 10X",
      "TP: 48,924",
      "SL: 45,354",
      "Use 5% of capital",
      "Always use proper risk management.",
    ].join("\n\n")
  );
});

test("formatCryptoCallText supports SHORT and multi-TP levels", () => {
  const formatted = formatCryptoCallText({
    symbol: "ETHUSDT",
    direction: "SELL",
    entryZone: "3,420 - 3,450",
    leverage: "5x",
    takeProfit1: "3,310",
    takeProfit2: "3,220",
    takeProfit3: "3,140",
    stopLoss: "3,510",
    capitalAllocationPct: "3%",
  });

  assert.match(formatted, /^SHORT\n\nETH \/USDT\n\n3,420 - 3,450\n\nLeverage: 5X/);
  assert.match(formatted, /TP1: 3,310\n\nTP2: 3,220\n\nTP3: 3,140/);
  assert.match(formatted, /SL: 3,510\n\nUse 3% of capital\n\nAlways use proper risk management\./);
});

test("formatCryptoNotificationContent produces structured title and exact body", () => {
  const notif = formatCryptoNotificationContent({
    symbol: "BTCUSDT",
    direction: "BUY",
    entryZone: "Market Price",
    leverage: "10X",
    takeProfit1: "48,924",
    stopLoss: "45,354",
    capitalAllocationPct: "5%",
  });

  assert.equal(notif.title, "LONG · BTC /USDT · Leverage: 10X");
  assert.ok(notif.message.includes("Always use proper risk management."));
  assert.ok(notif.message.includes("Use 5% of capital"));
});
