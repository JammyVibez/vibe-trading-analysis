import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_BREAKEVEN_RULE,
  DEFAULT_CRYPTO_EXECUTION_NOTE,
  buildDefaultBreakevenRule,
  formatBreakevenLine,
  formatCapitalAllocationLine,
  formatCryptoCallText,
  formatCryptoNotificationContent,
  formatCryptoPairSlash,
  formatCryptoPairSpacedSlash,
  formatEntryPointLabel,
  formatRiskAllocationLine,
  formatSignalCallText,
  formatSignalDirectionLabel,
  formatSignalNotificationContent,
  formatSignalSymbolDisplay,
  getDefaultCapitalPctForCategory,
  getDefaultLeverageForCategory,
  inferRecommendedLeverage,
  isCryptoSignalCategory,
  isLeverageSignalCategory,
  isStructuredSignalCategory,
  normalizeCapitalPctLabel,
  normalizeLeverageLabel,
  resolveSignalCategory,
} from "./cryptoSignalFormat";

test("detects crypto category vs non-crypto asset classes accurately", () => {
  assert.equal(isCryptoSignalCategory("Crypto", "BTCUSDT"), true);
  assert.equal(isCryptoSignalCategory(undefined, "SOLUSDT"), true);
  assert.equal(isCryptoSignalCategory("Forex", "EURUSD"), false);
  assert.equal(isCryptoSignalCategory("Gold", "XAUUSD"), false);
  assert.equal(isCryptoSignalCategory("Indices", "NAS100"), false);
  assert.equal(isCryptoSignalCategory("Bonds", "US10Y"), false);
  assert.equal(isCryptoSignalCategory("Commodities", "USOIL"), false);
  assert.equal(isCryptoSignalCategory("Stocks", "NVDA"), false);

  assert.equal(isLeverageSignalCategory("Crypto", "BTCUSDT"), true);
  assert.equal(isLeverageSignalCategory("Forex", "EURUSD"), false);
  assert.equal(isLeverageSignalCategory("Indices", "NAS100"), false);

  assert.equal(formatCryptoPairSlash("BTCUSDT"), "BTC/USDT");
  assert.equal(formatCryptoPairSlash("BTCUSDT.P"), "BTC/USDT");
  assert.equal(formatCryptoPairSpacedSlash("BTCUSDT"), "BTC /USDT");
  assert.equal(formatCryptoPairSpacedSlash("ETH/USDT"), "ETH /USDT");
});

test("resolves categories, direction labels, and defaults for Crypto vs Traditional markets", () => {
  assert.equal(resolveSignalCategory(undefined, "NAS100"), "Indices");
  assert.equal(resolveSignalCategory(undefined, "US30"), "Indices");
  assert.equal(resolveSignalCategory(undefined, "GER40"), "Indices");
  assert.equal(resolveSignalCategory(undefined, "US10Y"), "Bonds");
  assert.equal(resolveSignalCategory(undefined, "TLT"), "Bonds");
  assert.equal(resolveSignalCategory(undefined, "ZB"), "Bonds");
  assert.equal(resolveSignalCategory(undefined, "USOIL"), "Commodities");
  assert.equal(resolveSignalCategory(undefined, "UKOIL"), "Commodities");
  assert.equal(resolveSignalCategory(undefined, "NGAS"), "Commodities");
  assert.equal(resolveSignalCategory(undefined, "XAUUSD"), "Gold");
  assert.equal(resolveSignalCategory(undefined, "EURUSD"), "Forex");
  assert.equal(resolveSignalCategory(undefined, "NVDA"), "Stocks");

  assert.equal(formatSignalDirectionLabel("BUY", "Crypto", "BTCUSDT"), "LONG");
  assert.equal(formatSignalDirectionLabel("SELL", "Crypto", "ETHUSDT"), "SHORT");
  assert.equal(formatSignalDirectionLabel("BUY", "Forex", "EURUSD"), "BUY");
  assert.equal(formatSignalDirectionLabel("LONG", "Forex", "EURUSD"), "BUY");
  assert.equal(formatSignalDirectionLabel("SELL", "Indices", "NAS100"), "SELL");
  assert.equal(formatSignalDirectionLabel("SHORT", "Commodities", "USOIL"), "SELL");

  assert.equal(formatSignalSymbolDisplay("BTCUSDT", "Crypto"), "BTC /USDT");
  assert.equal(formatSignalSymbolDisplay("EURUSD", "Forex"), "EUR /USD");
  assert.equal(formatSignalSymbolDisplay("XAUUSD", "Gold"), "XAU /USD");
  assert.equal(formatSignalSymbolDisplay("NAS100", "Indices"), "NAS100");
  assert.equal(formatSignalSymbolDisplay("US10Y", "Bonds"), "US10Y");
  assert.equal(formatSignalSymbolDisplay("USOIL", "Commodities"), "USOIL");
  assert.equal(formatSignalSymbolDisplay("NVDA", "Stocks"), "NVDA");

  assert.equal(isStructuredSignalCategory("Indices", "NAS100"), true);
  assert.equal(isStructuredSignalCategory("Bonds", "TLT"), true);
  assert.equal(isStructuredSignalCategory("Commodities", "USOIL"), true);

  assert.equal(getDefaultLeverageForCategory("Crypto", "BTCUSDT"), "");
  assert.equal(getDefaultLeverageForCategory("Forex", "EURUSD"), "");
  assert.equal(getDefaultLeverageForCategory("Indices", "NAS100"), "");
  assert.equal(getDefaultLeverageForCategory("Bonds", "US10Y"), "");
  assert.equal(getDefaultLeverageForCategory("Commodities", "USOIL"), "");
  assert.equal(getDefaultCapitalPctForCategory("Crypto", "BTCUSDT"), "");
  assert.equal(getDefaultCapitalPctForCategory("Forex", "EURUSD"), "");
  assert.equal(getDefaultCapitalPctForCategory("Bonds", "US10Y"), "");
  assert.equal(getDefaultCapitalPctForCategory("Commodities", "USOIL"), "");
});

test("normalizes leverage, risk, entry point, and break-even rules cleanly", () => {
  assert.equal(normalizeLeverageLabel("10"), "10X");
  assert.equal(normalizeLeverageLabel("10x"), "10X");
  assert.equal(normalizeLeverageLabel(""), "");
  assert.equal(normalizeCapitalPctLabel("5"), "5%");
  assert.equal(normalizeCapitalPctLabel("Use 5% of capital"), "5%");
  assert.equal(normalizeCapitalPctLabel("Risk 1% per trade"), "1%");
  assert.equal(formatCapitalAllocationLine("5"), "Use 5% of capital");
  assert.equal(formatRiskAllocationLine("1"), "Risk 1% per trade");
  assert.equal(formatCapitalAllocationLine(""), "");
  assert.equal(formatRiskAllocationLine(""), "");
  assert.equal(formatEntryPointLabel("Market Price", true), "Market Price");
  assert.equal(formatEntryPointLabel("Market Price", false), "Market Execution");
  assert.equal(formatEntryPointLabel("Entry Point: 1.0850", false), "1.0850");
  assert.equal(buildDefaultBreakevenRule("1.0850", "1.0920"), "Move SL to BE @ 1.0850 once TP1 hits");
  assert.equal(buildDefaultBreakevenRule("Market Execution", "21,850"), DEFAULT_BREAKEVEN_RULE);
  assert.equal(formatBreakevenLine("", "1.0850", "1.0920"), "BE: Move SL to BE @ 1.0850 once TP1 hits");
  assert.equal(inferRecommendedLeverage({ entry: 46441.9, stopLoss: 45354.6, category: "Crypto", symbol: "BTCUSDT" }), "");
  assert.equal(inferRecommendedLeverage({ entry: 50000, stopLoss: 46000, category: "Crypto", symbol: "BTCUSDT" }), "");
  assert.equal(inferRecommendedLeverage({ entry: 1.085, stopLoss: 1.081, category: "Forex", symbol: "EURUSD" }), "");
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

test("formatSignalCallText and formatSignalNotificationContent use BUY/SELL, Entry Point, BE logic, Risk % and NO leverage for Forex, Gold, Indices, Bonds, and Commodities", () => {
  const fxCall = formatSignalCallText({
    symbol: "EURUSD",
    category: "Forex",
    direction: "BUY",
    entryZone: "1.0850",
    leverage: "20X", // ignored for non-crypto
    takeProfit1: "1.0920",
    takeProfit2: "1.0965",
    stopLoss: "1.0815",
  });
  assert.equal(
    fxCall,
    [
      "BUY EUR /USD",
      "Entry Point: 1.0850",
      "TP1: 1.0920",
      "TP2: 1.0965",
      "SL: 1.0815",
      "BE: Move SL to BE @ 1.0850 once TP1 hits",
      "Always use proper risk management.",
    ].join("\n\n")
  );
  assert.equal(fxCall.includes("Leverage"), false);
  assert.equal(fxCall.includes("LONG"), false);
  assert.equal(fxCall.includes("Risk 1%"), false);

  const indexNotif = formatSignalNotificationContent({
    symbol: "NAS100",
    category: "Indices",
    direction: "SELL",
    entryZone: "21,500",
    takeProfit1: "21,200",
    stopLoss: "21,680",
  });
  assert.equal(indexNotif.title, "SELL · NAS100 · Entry Point: 21,500");
  assert.equal(indexNotif.title.includes("Leverage"), false);
  assert.equal(indexNotif.message.includes("Leverage"), false);
  assert.equal(indexNotif.message.includes("SHORT"), false);
  assert.match(indexNotif.message, /^SELL NAS100\n\nEntry Point: 21,500\n\nTP: 21,200\n\nSL: 21,680/);
  assert.match(indexNotif.message, /BE: Move SL to BE @ 21,500 once TP1 hits/);
  assert.equal(indexNotif.message.includes("Risk 1%"), false);

  const bondNotif = formatSignalNotificationContent({
    symbol: "TLT",
    category: "Bonds",
    direction: "SELL",
    entryZone: "91.40 - 91.65",
    leverage: "10X",
    takeProfit1: "89.90",
    takeProfit2: "88.80",
    stopLoss: "92.35",
    breakevenRule: "Move SL to BE @ 91.50 after +0.80 move",
    capitalAllocationPct: "1%",
  });
  assert.equal(bondNotif.title, "SELL · TLT · Entry Point: 91.40 - 91.65");
  assert.equal(bondNotif.message.includes("Leverage"), false);
  assert.match(bondNotif.message, /BE: Move SL to BE @ 91\.50 after \+0\.80 move/);
  assert.match(bondNotif.message, /Risk 1% per trade/);

  const oilCall = formatSignalCallText({
    symbol: "USOIL",
    category: "Commodities",
    direction: "BUY",
    entryZone: "Market Price",
    takeProfit1: "73.40",
    stopLoss: "69.80",
  });
  assert.match(oilCall, /^BUY USOIL\n\nEntry Point: Market Execution\n\nTP: 73\.40/);
  assert.match(oilCall, /BE: Move SL to BE once TP1 hits/);
  assert.equal(oilCall.includes("Risk 1%"), false);
  assert.equal(oilCall.includes("Leverage"), false);

  const goldCall = formatSignalCallText({
    symbol: "XAUUSD",
    category: "Gold",
    direction: "BUY",
    entryZone: "2,652.5",
    takeProfit1: "2,670.0",
    stopLoss: "2,642.0",
  });
  assert.match(goldCall, /^BUY XAU \/USD\n\nEntry Point: 2,652\.5/);
  assert.equal(goldCall.includes("Leverage"), false);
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
