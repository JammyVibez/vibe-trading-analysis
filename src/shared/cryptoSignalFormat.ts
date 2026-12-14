export const DEFAULT_CRYPTO_LEVERAGE = "10X";
export const DEFAULT_CRYPTO_CAPITAL_PCT = "5%";
export const DEFAULT_NON_CRYPTO_RISK_PCT = "1%";
export const DEFAULT_CRYPTO_EXECUTION_NOTE = "Always use proper risk management.";
export const DEFAULT_SIGNAL_EXECUTION_NOTE = DEFAULT_CRYPTO_EXECUTION_NOTE;
export const DEFAULT_BREAKEVEN_RULE = "Move SL to BE once TP1 hits";

export const SIGNAL_CATEGORIES = [
  "Crypto",
  "Forex",
  "Indices",
  "Commodities",
  "Bonds",
  "Gold",
  "Stocks",
] as const;

export type SignalCategory = (typeof SIGNAL_CATEGORIES)[number];

/**
 * Only Crypto Perpetual / Futures signals carry recommended Leverage.
 * Forex, Indices, Commodities, Bonds, Gold, and Stocks use BUY/SELL + Entry Point + TP/SL + Break-Even (BE) + Risk %.
 */
export const DEFAULT_LEVERAGE_BY_CATEGORY: Record<SignalCategory, string> = {
  Crypto: "10X",
  Forex: "",
  Indices: "",
  Commodities: "",
  Bonds: "",
  Gold: "",
  Stocks: "",
};

export const DEFAULT_CAPITAL_PCT_BY_CATEGORY: Record<SignalCategory, string> = {
  Crypto: "5%",
  Forex: "1%",
  Indices: "1%",
  Commodities: "1%",
  Bonds: "1%",
  Gold: "1%",
  Stocks: "1%",
};

export const DEFAULT_RISK_PCT_BY_CATEGORY = DEFAULT_CAPITAL_PCT_BY_CATEGORY;

const KNOWN_CRYPTO_BASES = new Set([
  "BTC",
  "ETH",
  "SOL",
  "BNB",
  "XRP",
  "ADA",
  "DOGE",
  "AVAX",
  "LINK",
  "LTC",
  "TON",
  "SUI",
  "PEPE",
  "ARB",
  "OP",
  "DOT",
  "MATIC",
  "POL",
  "UNI",
  "ATOM",
  "NEAR",
  "APT",
  "INJ",
  "TRX",
  "BCH",
  "SHIB",
  "FET",
  "WIF",
  "RNDR",
  "RENDER",
  "SEI",
  "TIA",
  "AAVE",
]);

const KNOWN_QUOTES = ["USDT", "USDC", "BUSD", "FDUSD", "USD", "EUR", "BTC", "ETH"] as const;

const KNOWN_BOND_SYMBOLS = new Set([
  "US10Y",
  "US02Y",
  "US2Y",
  "US05Y",
  "US5Y",
  "US30Y",
  "TNX",
  "IRX",
  "FVX",
  "TYX",
  "ZB",
  "ZBF",
  "ZN",
  "ZNF",
  "ZF",
  "ZFF",
  "ZT",
  "ZTF",
  "USBOND",
  "US10YF",
  "TLT",
  "IEF",
  "SHY",
  "BND",
  "AGG",
  "HYG",
  "LQD",
  "TIP",
  "DE10Y",
  "UK10Y",
  "JP10Y",
  "BUND",
  "GILT",
]);

const KNOWN_COMMODITY_SYMBOLS = new Set([
  "USOIL",
  "UKOIL",
  "WTI",
  "BRENT",
  "CLF",
  "BZF",
  "NGAS",
  "NATGAS",
  "NGF",
  "COPPER",
  "HGF",
  "XCUUSD",
  "PLATINUM",
  "XPTUSD",
  "PLF",
  "PALLADIUM",
  "XPDUSD",
  "CORN",
  "ZCF",
  "WHEAT",
  "ZWF",
  "SOYBEAN",
  "ZSF",
  "USOILM",
]);

const KNOWN_INDEX_SYMBOLS = new Set([
  "NAS100",
  "USTEC",
  "NDX",
  "US30",
  "DJI",
  "DJ30",
  "SPX500",
  "US500",
  "SPX",
  "GSPC",
  "GER40",
  "DE40",
  "DAX",
  "GDAXI",
  "UK100",
  "FTSE",
  "JP225",
  "NIKKEI",
  "N225",
  "FRA40",
  "CAC40",
  "FCHI",
  "HK50",
  "HSI",
  "AUS200",
  "ASX200",
  "DXY",
  "VIX",
  "SPY",
  "QQQ",
  "DIA",
  "IWM",
]);

const KNOWN_STOCK_SYMBOLS = new Set([
  "AAPL",
  "NVDA",
  "TSLA",
  "MSFT",
  "AMZN",
  "META",
  "GOOGL",
  "GOOG",
  "NFLX",
  "AMD",
  "AVGO",
  "PLTR",
  "COIN",
  "MSTR",
  "ORCL",
  "INTC",
]);

export function resolveSignalCategory(
  category?: string | null,
  symbol?: string | null
): SignalCategory {
  const cat = String(category || "").trim().toLowerCase();
  if (cat === "crypto") return "Crypto";
  if (cat === "forex" || cat === "fx") return "Forex";
  if (cat === "indices" || cat === "index") return "Indices";
  if (cat === "commodities" || cat === "commodity") return "Commodities";
  if (cat === "bonds" || cat === "bond" || cat === "yields" || cat === "treasuries") return "Bonds";
  if (cat === "gold" || cat === "metals") return "Gold";
  if (cat === "stocks" || cat === "equities" || cat === "equity") return "Stocks";

  const rawUpper = String(symbol || "").trim().toUpperCase().replace(/^.*:/, "");
  const clean = rawUpper.replace(/[^A-Z0-9]/g, "");
  if (!clean) return "Crypto";

  if (/^(XAU|XAG|GOLD|SILVER)/.test(clean) || clean === "GCF" || clean === "SIF") return "Gold";
  if (KNOWN_BOND_SYMBOLS.has(clean) || /^(US\d{2}Y|DE\d{2}Y|UK\d{2}Y|JP\d{2}Y)$/.test(clean)) {
    return "Bonds";
  }
  if (KNOWN_COMMODITY_SYMBOLS.has(clean)) return "Commodities";
  if (KNOWN_INDEX_SYMBOLS.has(clean)) return "Indices";
  if (/^(EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY){2}$/.test(clean)) return "Forex";
  if (KNOWN_STOCK_SYMBOLS.has(clean)) return "Stocks";
  if (/(USDT|USDC|BUSD|FDUSD|PERP)$/.test(clean) || KNOWN_CRYPTO_BASES.has(clean)) {
    return "Crypto";
  }
  for (const base of KNOWN_CRYPTO_BASES) {
    if (clean.startsWith(base) && clean.endsWith("USD")) return "Crypto";
  }
  return "Crypto";
}

export function isCryptoSignalCategory(
  category?: string | null,
  symbol?: string | null
): boolean {
  const cat = String(category || "").trim().toLowerCase();
  if (cat === "crypto") return true;
  if (cat && ["forex", "fx", "gold", "metals", "stocks", "equities", "equity", "indices", "index", "commodities", "commodity", "bonds", "bond", "yields", "treasuries"].includes(cat)) {
    return false;
  }

  const rawUpper = String(symbol || "").trim().toUpperCase().replace(/^.*:/, "");
  const clean = rawUpper
    .replace(/\.P$/i, "")
    .replace(/[^A-Z0-9]/g, "");
  if (!clean) return false;
  if (/^(XAU|XAG|GOLD|SILVER)/.test(clean) || clean === "GCF" || clean === "SIF") return false;
  if (KNOWN_BOND_SYMBOLS.has(clean) || /^(US\d{2}Y|DE\d{2}Y|UK\d{2}Y|JP\d{2}Y)$/.test(clean)) return false;
  if (KNOWN_COMMODITY_SYMBOLS.has(clean)) return false;
  if (KNOWN_INDEX_SYMBOLS.has(clean)) return false;
  if (/^(EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY){2}$/.test(clean)) return false;
  if (KNOWN_STOCK_SYMBOLS.has(clean)) return false;
  if (/(USDT|USDC|BUSD|FDUSD|PERP)$/.test(clean)) return true;
  if (KNOWN_CRYPTO_BASES.has(clean)) return true;
  for (const base of KNOWN_CRYPTO_BASES) {
    if (clean.startsWith(base) && clean.endsWith("USD")) return true;
  }
  return false;
}

export function isLeverageSignalCategory(
  category?: string | null,
  symbol?: string | null
): boolean {
  return isCryptoSignalCategory(category, symbol);
}

export function isStructuredSignalCategory(
  category?: string | null,
  symbol?: string | null
): boolean {
  const resolved = resolveSignalCategory(category, symbol);
  return SIGNAL_CATEGORIES.includes(resolved);
}

export function getDefaultLeverageForCategory(
  category?: string | null,
  symbol?: string | null
): string {
  return isCryptoSignalCategory(category, symbol) ? DEFAULT_CRYPTO_LEVERAGE : "";
}

export function getDefaultCapitalPctForCategory(
  category?: string | null,
  symbol?: string | null
): string {
  const resolved = resolveSignalCategory(category, symbol);
  return DEFAULT_CAPITAL_PCT_BY_CATEGORY[resolved] ?? (resolved === "Crypto" ? DEFAULT_CRYPTO_CAPITAL_PCT : DEFAULT_NON_CRYPTO_RISK_PCT);
}

export function splitCryptoPair(symbol: string): { base: string; quote: string } {
  const raw = String(symbol || "BTCUSDT")
    .trim()
    .toUpperCase()
    .replace(/\.P$/i, "");

  if (raw.includes("/")) {
    const [b, q] = raw.split("/").map((p) => p.replace(/[^A-Z0-9]/g, ""));
    if (b && q) return { base: b, quote: q };
  }
  if (raw.includes("-") || raw.includes("_")) {
    const [b, q] = raw.split(/[-_]/).map((p) => p.replace(/[^A-Z0-9]/g, ""));
    if (b && q) return { base: b, quote: q };
  }

  const compact = raw.replace(/[^A-Z0-9]/g, "");
  for (const quote of KNOWN_QUOTES) {
    if (compact.endsWith(quote) && compact.length > quote.length) {
      return {
        base: compact.slice(0, compact.length - quote.length),
        quote,
      };
    }
  }

  return {
    base: compact || "BTC",
    quote: "USDT",
  };
}

export function formatCryptoPairSlash(symbol: string): string {
  const { base, quote } = splitCryptoPair(symbol);
  return `${base}/${quote}`;
}

export function formatCryptoPairSpacedSlash(symbol: string): string {
  const { base, quote } = splitCryptoPair(symbol);
  return `${base} /${quote}`;
}

export function formatSignalSymbolDisplay(
  symbol: string,
  category?: string | null
): string {
  const raw = String(symbol || "").trim().toUpperCase().replace(/^.*:/, "");
  if (!raw) return "BTC /USDT";
  const resolved = resolveSignalCategory(category, raw);
  if (resolved === "Crypto") {
    return formatCryptoPairSpacedSlash(raw);
  }
  const compact = raw.replace(/[^A-Z0-9]/g, "");
  if (
    resolved === "Forex" ||
    (resolved === "Gold" && /^(XAU|XAG)[A-Z]{3}$/.test(compact))
  ) {
    if (compact.length === 6) {
      return `${compact.slice(0, 3)} /${compact.slice(3, 6)}`;
    }
  }
  return raw;
}

export function formatCryptoDirectionLabel(direction: string): "LONG" | "SHORT" {
  const up = String(direction || "").trim().toUpperCase();
  if (up === "SELL" || up === "SHORT" || up === "BEARISH") return "SHORT";
  return "LONG";
}

export function formatTraditionalDirectionLabel(direction: string): "BUY" | "SELL" {
  const up = String(direction || "").trim().toUpperCase();
  if (up === "SELL" || up === "SHORT" || up === "BEARISH") return "SELL";
  return "BUY";
}

export function formatSignalDirectionLabel(
  direction: string,
  category?: string | null,
  symbol?: string | null
): "LONG" | "SHORT" | "BUY" | "SELL" {
  return isCryptoSignalCategory(category, symbol)
    ? formatCryptoDirectionLabel(direction)
    : formatTraditionalDirectionLabel(direction);
}

export function normalizeLeverageLabel(
  raw?: string | null,
  fallback = DEFAULT_CRYPTO_LEVERAGE
): string {
  const clean = String(raw || "").trim();
  if (!clean) return fallback;
  const numericOnly = clean.match(/^(\d+(?:\.\d+)?)$/);
  if (numericOnly) return `${numericOnly[1]}X`;
  const withX = clean.match(/^(\d+(?:\.\d+)?)\s*x$/i);
  if (withX) return `${withX[1]}X`;
  return clean.toUpperCase();
}

export function normalizeCapitalPctLabel(
  raw?: string | null,
  fallback = DEFAULT_CRYPTO_CAPITAL_PCT
): string {
  const clean = String(raw || "").trim();
  if (!clean) return fallback;
  const stripped = clean
    .replace(/^use\s+/i, "")
    .replace(/^risk\s+/i, "")
    .replace(/\s+of\s+capital$/i, "")
    .replace(/\s+per\s+trade$/i, "")
    .trim();
  if (/^\d+(?:\.\d+)?$/.test(stripped)) return `${stripped}%`;
  return stripped || fallback;
}

export function formatCapitalAllocationLine(
  raw?: string | null,
  fallback = DEFAULT_CRYPTO_CAPITAL_PCT
): string {
  const clean = String(raw || "").trim();
  if (/^use\s+.+\s+of\s+capital$/i.test(clean)) return clean;
  const pct = normalizeCapitalPctLabel(clean, fallback);
  return `Use ${pct} of capital`;
}

export function formatRiskAllocationLine(
  raw?: string | null,
  fallback = DEFAULT_NON_CRYPTO_RISK_PCT
): string {
  const clean = String(raw || "").trim();
  if (/^risk\s+.+\s+per\s+trade$/i.test(clean)) return clean;
  const pct = normalizeCapitalPctLabel(clean, fallback);
  return `Risk ${pct} per trade`;
}

export function formatEntryPointLabel(
  rawEntry?: string | null,
  isCrypto = false
): string {
  const clean = String(rawEntry || "").trim();
  if (isCrypto) {
    if (!clean || /^market(\s*\/\s*zone|\s+price|\s+execution)?$/i.test(clean)) {
      return "Market Price";
    }
    return clean;
  }
  if (!clean || /^market(\s*\/\s*zone|\s+price|\s+execution)?$/i.test(clean)) {
    return "Market Execution";
  }
  return clean.replace(/^entry(\s+point)?\s*:\s*/i, "").trim() || "Market Execution";
}

export function buildDefaultBreakevenRule(
  entry?: string | null,
  takeProfit1?: string | null
): string {
  const cleanEntry = String(entry || "").trim();
  const numericMatch = cleanEntry.replace(/,/g, "").match(/^\d+(?:\.\d+)?$/);
  const hasRangeOrPrice =
    Boolean(numericMatch) ||
    /^\d[\d,.]*\s*[–-]\s*\d[\d,.]*$/.test(cleanEntry);
  const cleanTp1 = String(takeProfit1 || "").trim();
  const tpTarget =
    cleanTp1 && !/^target\s*1$/i.test(cleanTp1) && cleanTp1 !== "—"
      ? "TP1"
      : "TP1";
  if (hasRangeOrPrice && cleanEntry) {
    return `Move SL to BE @ ${cleanEntry} once ${tpTarget} hits`;
  }
  return DEFAULT_BREAKEVEN_RULE;
}

export function formatBreakevenLine(
  raw?: string | null,
  entry?: string | null,
  takeProfit1?: string | null
): string {
  const clean = String(raw || "").trim();
  if (!clean) {
    return `BE: ${buildDefaultBreakevenRule(entry, takeProfit1)}`;
  }
  if (/^(be|break[-\s]*even)\s*:/i.test(clean)) {
    return `BE: ${clean.replace(/^(be|break[-\s]*even)\s*:\s*/i, "").trim()}`;
  }
  return `BE: ${clean}`;
}

export function inferRecommendedLeverage(params: {
  entry?: string | number | null;
  stopLoss?: string | number | null;
  category?: string | null;
  symbol?: string | null;
}): string {
  if (!isCryptoSignalCategory(params.category, params.symbol)) {
    return "";
  }
  const defaultLev = DEFAULT_CRYPTO_LEVERAGE;
  const extractNum = (v?: string | number | null): number | null => {
    if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
    if (!v || typeof v !== "string") return null;
    const nums = v.replace(/,/g, "").match(/\d+(?:\.\d+)?/g);
    if (!nums || nums.length === 0) return null;
    const vals = nums.slice(0, 2).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (vals.length === 0) return null;
    return vals.length === 2 ? (vals[0] + vals[1]) / 2 : vals[0];
  };

  const e = extractNum(params.entry);
  const sl = extractNum(params.stopLoss);
  if (!e || !sl || e <= 0) return defaultLev;
  const slDistPct = (Math.abs(e - sl) / e) * 100;
  if (slDistPct > 7) return "3X";
  if (slDistPct > 4) return "5X";
  return defaultLev;
}

export interface CryptoSignalFormatInput {
  symbol: string;
  category?: string | null;
  direction: "BUY" | "SELL" | "LONG" | "SHORT";
  entryZone?: string | null;
  leverage?: string | null;
  breakevenRule?: string | null;
  takeProfit1?: string | null;
  takeProfit2?: string | null;
  takeProfit3?: string | null;
  stopLoss?: string | null;
  capitalAllocationPct?: string | null;
  executionNote?: string | null;
}

export type SignalFormatInput = CryptoSignalFormatInput;

export function formatSignalCallText(input: SignalFormatInput): string {
  const isCrypto = isCryptoSignalCategory(input.category, input.symbol);
  const side = formatSignalDirectionLabel(input.direction, input.category, input.symbol);
  const pair = formatSignalSymbolDisplay(input.symbol, input.category);
  const entryDisplay = formatEntryPointLabel(input.entryZone, isCrypto);
  const defaultCap = getDefaultCapitalPctForCategory(input.category, input.symbol);
  const tp1 = String(input.takeProfit1 || "").trim();
  const tp2 = String(input.takeProfit2 || "").trim();
  const tp3 = String(input.takeProfit3 || "").trim();
  const sl = String(input.stopLoss || "").trim() || "—";
  const noteLine =
    String(input.executionNote || "").trim() || DEFAULT_CRYPTO_EXECUTION_NOTE;

  const blocks: string[] = isCrypto
    ? [
        side,
        pair,
        entryDisplay,
        `Leverage: ${normalizeLeverageLabel(input.leverage, DEFAULT_CRYPTO_LEVERAGE)}`,
      ]
    : [
        `${side} ${pair}`,
        `Entry Point: ${entryDisplay}`,
      ];

  if (tp1 && !tp2 && !tp3) {
    blocks.push(`TP: ${tp1}`);
  } else {
    if (tp1) blocks.push(`TP1: ${tp1}`);
    if (tp2) blocks.push(`TP2: ${tp2}`);
    if (tp3) blocks.push(`TP3: ${tp3}`);
    if (!tp1 && !tp2 && !tp3) blocks.push("TP: —");
  }

  blocks.push(`SL: ${sl}`);

  if (isCrypto) {
    blocks.push(formatCapitalAllocationLine(input.capitalAllocationPct, defaultCap));
  } else {
    blocks.push(formatBreakevenLine(input.breakevenRule, entryDisplay, tp1));
    blocks.push(formatRiskAllocationLine(input.capitalAllocationPct, defaultCap));
  }

  blocks.push(noteLine);

  return blocks.join("\n\n");
}

export function formatCryptoCallText(input: CryptoSignalFormatInput): string {
  return formatSignalCallText({ ...input, category: input.category ?? "Crypto" });
}

export function formatSignalNotificationContent(input: SignalFormatInput): {
  title: string;
  message: string;
} {
  const isCrypto = isCryptoSignalCategory(input.category, input.symbol);
  const side = formatSignalDirectionLabel(input.direction, input.category, input.symbol);
  const pair = formatSignalSymbolDisplay(input.symbol, input.category);
  const defaultCap = getDefaultCapitalPctForCategory(input.category, input.symbol);

  if (isCrypto) {
    const leverage = normalizeLeverageLabel(input.leverage, DEFAULT_CRYPTO_LEVERAGE);
    const capitalLine = formatCapitalAllocationLine(input.capitalAllocationPct, defaultCap);
    return {
      title: `${side} · ${pair} · Leverage: ${leverage}`,
      message: formatSignalCallText({
        ...input,
        leverage,
        capitalAllocationPct: capitalLine,
      }),
    };
  }

  const entryDisplay = formatEntryPointLabel(input.entryZone, false);
  const riskLine = formatRiskAllocationLine(input.capitalAllocationPct, defaultCap);
  const beRule = String(input.breakevenRule || "").trim() || buildDefaultBreakevenRule(entryDisplay, input.takeProfit1);
  return {
    title: `${side} · ${pair} · Entry Point: ${entryDisplay}`,
    message: formatSignalCallText({
      ...input,
      entryZone: entryDisplay,
      breakevenRule: beRule,
      capitalAllocationPct: riskLine,
      leverage: undefined,
    }),
  };
}

export function formatCryptoNotificationContent(input: CryptoSignalFormatInput): {
  title: string;
  message: string;
} {
  return formatSignalNotificationContent({ ...input, category: input.category ?? "Crypto" });
}
