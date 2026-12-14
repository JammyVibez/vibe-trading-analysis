export const DEFAULT_CRYPTO_LEVERAGE = "10X";
export const DEFAULT_CRYPTO_CAPITAL_PCT = "5%";
export const DEFAULT_CRYPTO_EXECUTION_NOTE = "Always use proper risk management.";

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

export function isCryptoSignalCategory(
  category?: string | null,
  symbol?: string | null
): boolean {
  const cat = String(category || "").trim().toLowerCase();
  if (cat === "crypto") return true;
  if (cat && ["forex", "gold", "stocks", "indices"].includes(cat)) return false;

  const clean = String(symbol || "")
    .trim()
    .toUpperCase()
    .replace(/\.P$/i, "")
    .replace(/[^A-Z0-9]/g, "");
  if (!clean) return false;
  if (/(USDT|USDC|BUSD|FDUSD|PERP)$/.test(clean)) return true;
  if (KNOWN_CRYPTO_BASES.has(clean)) return true;
  for (const base of KNOWN_CRYPTO_BASES) {
    if (clean.startsWith(base) && clean.endsWith("USD")) return true;
  }
  return false;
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

export function formatCryptoDirectionLabel(direction: string): "LONG" | "SHORT" {
  const up = String(direction || "").trim().toUpperCase();
  if (up === "SELL" || up === "SHORT" || up === "BEARISH") return "SHORT";
  return "LONG";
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
    .replace(/\s+of\s+capital$/i, "")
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

export function inferRecommendedLeverage(params: {
  entry?: string | number | null;
  stopLoss?: string | number | null;
}): string {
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
  if (!e || !sl || e <= 0) return DEFAULT_CRYPTO_LEVERAGE;
  const slDistPct = (Math.abs(e - sl) / e) * 100;
  if (slDistPct > 7) return "3X";
  if (slDistPct > 4) return "5X";
  return DEFAULT_CRYPTO_LEVERAGE;
}

export interface CryptoSignalFormatInput {
  symbol: string;
  direction: "BUY" | "SELL" | "LONG" | "SHORT";
  entryZone?: string | null;
  leverage?: string | null;
  takeProfit1?: string | null;
  takeProfit2?: string | null;
  takeProfit3?: string | null;
  stopLoss?: string | null;
  capitalAllocationPct?: string | null;
  executionNote?: string | null;
}

export function formatCryptoCallText(input: CryptoSignalFormatInput): string {
  const side = formatCryptoDirectionLabel(input.direction);
  const pair = formatCryptoPairSpacedSlash(input.symbol);
  const rawEntry = String(input.entryZone || "").trim();
  const entryLine =
    !rawEntry || /^market(\s*\/\s*zone|\s+price)?$/i.test(rawEntry)
      ? "Market Price"
      : rawEntry;
  const leverage = normalizeLeverageLabel(input.leverage, DEFAULT_CRYPTO_LEVERAGE);
  const tp1 = String(input.takeProfit1 || "").trim();
  const tp2 = String(input.takeProfit2 || "").trim();
  const tp3 = String(input.takeProfit3 || "").trim();
  const sl = String(input.stopLoss || "").trim() || "—";
  const capitalLine = formatCapitalAllocationLine(
    input.capitalAllocationPct,
    DEFAULT_CRYPTO_CAPITAL_PCT
  );
  const noteLine =
    String(input.executionNote || "").trim() || DEFAULT_CRYPTO_EXECUTION_NOTE;

  const blocks: string[] = [
    side,
    pair,
    entryLine,
    `Leverage: ${leverage}`,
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
  blocks.push(capitalLine);
  blocks.push(noteLine);

  return blocks.join("\n\n");
}

export function formatCryptoNotificationContent(input: CryptoSignalFormatInput): {
  title: string;
  message: string;
} {
  const side = formatCryptoDirectionLabel(input.direction);
  const pair = formatCryptoPairSpacedSlash(input.symbol);
  const leverage = normalizeLeverageLabel(input.leverage, DEFAULT_CRYPTO_LEVERAGE);
  const capitalLine = formatCapitalAllocationLine(
    input.capitalAllocationPct,
    DEFAULT_CRYPTO_CAPITAL_PCT
  );

  return {
    title: `${side} · ${pair} · Leverage: ${leverage}`,
    message: formatCryptoCallText({
      ...input,
      leverage,
      capitalAllocationPct: capitalLine,
    }),
  };
}
