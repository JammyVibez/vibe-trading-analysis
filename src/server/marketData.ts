export interface OHLCVBar {
  time: number; // unix ms
  date: string; // ISO string or YYYY-MM-DD HH:mm
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Timeframe = "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d" | "1w" | "1M";
export type PreferredExchange =
  | "auto"
  | "binance"
  | "okx"
  | "bybit"
  | "coinbase"
  | "gate"
  | "oanda"
  | "finnhub"
  | "twelvedata"
  | "yahoo";

export type MarketDataFreshness =
  | "live_ws"
  | "live_rest"
  | "delayed"
  | "stale"
  | "historical_cache"
  | "unavailable";

export interface NormalizedInstrument {
  raw: string;
  display: string;
  assetClass: "crypto" | "forex" | "commodity" | "index" | "bond" | "equity";
  binanceSymbol?: string;
  okxInstId?: string;
  bybitSymbol?: string;
  coinbasePair?: string;
  gatePair?: string;
  oandaInstrument?: string;
  finnhubSymbol?: string;
  twelveDataSymbol?: string;
  yahooSymbol: string;
}

export interface InstrumentMarketMetadata {
  display: string;
  assetClass: NormalizedInstrument["assetClass"];
  pipSize: number;
  tickSize: number;
  priceDecimals: number;
  tradingSession: string;
  isSessionLikelyOpen: boolean;
  weekendClosed: boolean;
  sessionNote: string;
}

export interface CrossProviderCheckResult {
  primaryProvider: string;
  secondaryProvider: string | null;
  primaryPrice: number;
  secondaryPrice: number | null;
  divergencePct: number | null;
  status: "aligned" | "minor_drift" | "divergent" | "unavailable";
  note: string;
}

export interface ProviderHealthEntry {
  provider: Exclude<PreferredExchange, "auto">;
  requests: number;
  successes: number;
  failures: number;
  successRatePct: number;
  avgLatencyMs: number;
  lastLatencyMs: number | null;
  lastError: string | null;
  lastUsedAt: string | null;
  configured: boolean;
  status: "healthy" | "degraded" | "unconfigured";
}

export interface MarketFeedStatus {
  provider: string;
  dataFreshness: MarketDataFreshness;
  lastUpdatedAt: string;
  wsSupported: boolean;
  incompleteAggregatedBars?: number;
  missingCandleGaps?: number;
  priceSpikeAnomalies?: number;
  sessionOpen?: boolean;
  sessionNote?: string;
  crossProviderCheck?: CrossProviderCheckResult;
  warning?: string;
}

export interface MarketDataResult {
  instrument: NormalizedInstrument;
  timeframe: Timeframe;
  source: string;
  bars: OHLCVBar[];
  note?: string;
  feedStatus?: MarketFeedStatus;
}

export interface OrderBookLevel {
  price: number;
  size: number;
}

export interface RecentTradePrint {
  id: string;
  price: number;
  qty: number;
  side: "buy" | "sell";
  time: string;
}

export interface LiveMicrostructureSnapshot {
  symbol: string;
  assetClass: NormalizedInstrument["assetClass"];
  provider: string;
  dataFreshness: MarketDataFreshness;
  fetchedAt: string;
  lastPrice: number | null;
  bestBid: number | null;
  bestAsk: number | null;
  spreadBps: number | null;
  bidVolumeTop10: number;
  askVolumeTop10: number;
  orderBookImbalancePct: number | null;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  recentTrades: RecentTradePrint[];
  volume24h: number | null;
  fundingRatePct: number | null;
  nextFundingTime: string | null;
  openInterest: number | null;
  derivativesNote: string;
  note?: string;
}

export interface SymbolProviderSupport {
  symbol: string;
  assetClass: NormalizedInstrument["assetClass"];
  supportedProviders: Array<Exclude<PreferredExchange, "auto">>;
  recommendedProvider: Exclude<PreferredExchange, "auto">;
  wsSupported: boolean;
  reason: string;
}

const CACHE_TTL_MS = 45_000;
const cache = new Map<string, { expiresAt: number; data: MarketDataResult }>();

const KNOWN_CRYPTO_BASES = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOGE", "AVAX", "LINK", "DOT", "SUI",
  "PEPE", "WIF", "BONK", "SHIB", "FLOKI", "PENGU", "TRUMP", "FARTCOIN", "HYPE",
  "TON", "TRX", "ARB", "OP", "APT", "NEAR", "INJ", "RENDER", "FET", "TAO",
  "ONDO", "SEI", "TIA", "JUP", "WLD", "LTC", "BCH", "UNI", "AAVE", "MATIC", "POL",
  "ATOM", "FIL", "ICP", "ALGO", "VET", "HBAR", "XLM", "KAS", "ETC", "FOMO",
]);

export function normalizeTimeframe(raw?: string | null): Timeframe {
  const rawTrim = (raw || "4h").trim().replace(/\s+/g, "");
  if (rawTrim === "1M" || rawTrim === "M" || rawTrim === "M1") return "1M";
  const s = rawTrim.toLowerCase();
  if (s === "1m" || s === "1min" || s === "m1") return "1m";
  if (s === "3m" || s === "3min" || s === "m3") return "3m";
  if (s === "5m" || s === "5min" || s === "m5") return "5m";
  if (s === "15m" || s === "15min" || s === "m15") return "15m";
  if (s === "30m" || s === "30min" || s === "m30") return "30m";
  if (s === "1h" || s === "60m" || s === "h1") return "1h";
  if (s === "4h" || s === "240m" || s === "h4") return "4h";
  if (s === "1d" || s === "d" || s === "d1" || s === "daily") return "1d";
  if (s === "1w" || s === "w" || s === "w1" || s === "weekly" || s === "1wk") return "1w";
  if (s === "1mo" || s === "monthly" || s === "month") return "1M";
  return "4h";
}

export function higherTimeframeOf(tf: Timeframe): Timeframe {
  switch (tf) {
    case "1m":
      return "15m";
    case "3m":
    case "5m":
      return "1h";
    case "15m":
    case "30m":
      return "4h";
    case "1h":
    case "4h":
      return "1d";
    case "1d":
      return "1w";
    case "1w":
    case "1M":
      return "1M";
  }
}

export function threeTierTimeframesOf(tf: Timeframe): {
  ltf: Timeframe;
  intermediate: Timeframe;
  htf: Timeframe;
} {
  switch (tf) {
    case "1m":
      return { ltf: "1m", intermediate: "5m", htf: "15m" };
    case "3m":
      return { ltf: "3m", intermediate: "15m", htf: "1h" };
    case "5m":
      return { ltf: "5m", intermediate: "15m", htf: "1h" };
    case "15m":
      return { ltf: "15m", intermediate: "1h", htf: "4h" };
    case "30m":
      return { ltf: "30m", intermediate: "4h", htf: "1d" };
    case "1h":
      return { ltf: "1h", intermediate: "4h", htf: "1d" };
    case "4h":
      return { ltf: "4h", intermediate: "1d", htf: "1w" };
    case "1d":
      return { ltf: "1d", intermediate: "1w", htf: "1M" };
    case "1w":
    case "1M":
      return { ltf: tf, intermediate: "1w", htf: "1M" };
  }
}

export function normalizeSymbol(rawInput: string): NormalizedInstrument {
  const cleaned = rawInput.trim().toUpperCase().replace(/\s+/g, "");
  const withoutExchange = cleaned.includes(":") ? cleaned.split(":").pop() || cleaned : cleaned;
  const compact = withoutExchange.replace(/[-/_]/g, "");

  // Explicit crypto pairs (USDT / USDC / BUSD)
  const cryptoQuotes = ["USDT", "USDC", "BUSD"];
  for (const quote of cryptoQuotes) {
    if (compact.endsWith(quote) && compact.length > quote.length) {
      const base = compact.slice(0, compact.length - quote.length);
      return {
        raw: rawInput,
        display: `${base}-${quote}`,
        assetClass: "crypto",
        binanceSymbol: `${base}${quote}`,
        okxInstId: `${base}-${quote}`,
        bybitSymbol: `${base}${quote}`,
        coinbasePair: `${base}-USD`,
        gatePair: `${base}_${quote}`,
        oandaInstrument: base === "BTC" || base === "ETH" || base === "LTC" || base === "BCH" ? `${base}_USD` : undefined,
        finnhubSymbol: `BINANCE:${base}${quote}`,
        twelveDataSymbol: `${base}/USD`,
        yahooSymbol: `${base}-USD`,
      };
    }
  }

  // Known bare crypto tickers or <CRYPTO>USD
  const baseIfUsd = compact.endsWith("USD") && compact.length > 3 ? compact.slice(0, -3) : compact;
  if (KNOWN_CRYPTO_BASES.has(compact) || (compact.endsWith("USD") && KNOWN_CRYPTO_BASES.has(baseIfUsd))) {
    const base = baseIfUsd;
    return {
      raw: rawInput,
      display: `${base}-USDT`,
      assetClass: "crypto",
      binanceSymbol: `${base}USDT`,
      okxInstId: `${base}-USDT`,
      bybitSymbol: `${base}USDT`,
      coinbasePair: `${base}-USD`,
      gatePair: `${base}_USDT`,
      oandaInstrument: base === "BTC" || base === "ETH" || base === "LTC" || base === "BCH" ? `${base}_USD` : undefined,
      finnhubSymbol: `BINANCE:${base}USDT`,
      twelveDataSymbol: `${base}/USD`,
      yahooSymbol: `${base}-USD`,
    };
  }

  // Precious metals & Commodities (MT5 / Exness / Futures standard symbols)
  if (compact === "XAUUSD" || compact === "GOLD" || compact === "GC=F") {
    return {
      raw: rawInput,
      display: "XAUUSD",
      assetClass: "commodity",
      oandaInstrument: "XAU_USD",
      finnhubSymbol: "OANDA:XAU_USD",
      twelveDataSymbol: "XAU/USD",
      yahooSymbol: "GC=F",
    };
  }
  if (compact === "XAGUSD" || compact === "SILVER" || compact === "SI=F") {
    return {
      raw: rawInput,
      display: "XAGUSD",
      assetClass: "commodity",
      oandaInstrument: "XAG_USD",
      finnhubSymbol: "OANDA:XAG_USD",
      twelveDataSymbol: "XAG/USD",
      yahooSymbol: "SI=F",
    };
  }
  if (compact === "USOIL" || compact === "WTI" || compact === "CL=F" || compact === "USOILM") {
    return {
      raw: rawInput,
      display: "USOIL",
      assetClass: "commodity",
      oandaInstrument: "WTICO_USD",
      finnhubSymbol: "OANDA:WTICO_USD",
      twelveDataSymbol: "WTI/USD",
      yahooSymbol: "CL=F",
    };
  }
  if (compact === "UKOIL" || compact === "BRENT" || compact === "BZ=F") {
    return {
      raw: rawInput,
      display: "UKOIL",
      assetClass: "commodity",
      oandaInstrument: "BCO_USD",
      finnhubSymbol: "OANDA:BCO_USD",
      twelveDataSymbol: "BRENT/USD",
      yahooSymbol: "BZ=F",
    };
  }
  if (compact === "NGAS" || compact === "NATGAS" || compact === "NG=F") {
    return {
      raw: rawInput,
      display: "NGAS",
      assetClass: "commodity",
      oandaInstrument: "NATGAS_USD",
      finnhubSymbol: "OANDA:NATGAS_USD",
      yahooSymbol: "NG=F",
    };
  }
  if (compact === "COPPER" || compact === "XCUUSD" || compact === "HG=F") {
    return {
      raw: rawInput,
      display: "COPPER",
      assetClass: "commodity",
      oandaInstrument: "XCU_USD",
      finnhubSymbol: "OANDA:XCU_USD",
      yahooSymbol: "HG=F",
    };
  }
  if (compact === "PLATINUM" || compact === "XPTUSD" || compact === "PL=F") {
    return {
      raw: rawInput,
      display: "XPTUSD",
      assetClass: "commodity",
      oandaInstrument: "XPT_USD",
      yahooSymbol: "PL=F",
    };
  }
  if (compact === "CORN" || compact === "ZC=F") {
    return {
      raw: rawInput,
      display: "CORN",
      assetClass: "commodity",
      oandaInstrument: "CORN_USD",
      yahooSymbol: "ZC=F",
    };
  }
  if (compact === "WHEAT" || compact === "ZW=F") {
    return {
      raw: rawInput,
      display: "WHEAT",
      assetClass: "commodity",
      oandaInstrument: "WHEAT_USD",
      yahooSymbol: "ZW=F",
    };
  }

  // Global Stock Indices & Benchmarks
  if (compact === "US30" || compact === "DJI" || compact === "DJ30" || compact === "^DJI") {
    return {
      raw: rawInput,
      display: "US30",
      assetClass: "index",
      oandaInstrument: "US30_USD",
      finnhubSymbol: "OANDA:US30_USD",
      twelveDataSymbol: "DJI",
      yahooSymbol: "^DJI",
    };
  }
  if (compact === "NAS100" || compact === "USTEC" || compact === "NDX" || compact === "^NDX") {
    return {
      raw: rawInput,
      display: "NAS100",
      assetClass: "index",
      oandaInstrument: "NAS100_USD",
      finnhubSymbol: "OANDA:NAS100_USD",
      twelveDataSymbol: "NDX",
      yahooSymbol: "^NDX",
    };
  }
  if (compact === "SPX500" || compact === "US500" || compact === "SPX" || compact === "^GSPC") {
    return {
      raw: rawInput,
      display: "SPX500",
      assetClass: "index",
      oandaInstrument: "SPX500_USD",
      finnhubSymbol: "OANDA:SPX500_USD",
      twelveDataSymbol: "SPX",
      yahooSymbol: "^GSPC",
    };
  }
  if (compact === "GER40" || compact === "DE40" || compact === "DAX" || compact === "^GDAXI") {
    return {
      raw: rawInput,
      display: "GER40",
      assetClass: "index",
      oandaInstrument: "DE30_EUR",
      finnhubSymbol: "OANDA:DE30_EUR",
      yahooSymbol: "^GDAXI",
    };
  }
  if (compact === "UK100" || compact === "FTSE" || compact === "^FTSE") {
    return {
      raw: rawInput,
      display: "UK100",
      assetClass: "index",
      oandaInstrument: "UK100_GBP",
      finnhubSymbol: "OANDA:UK100_GBP",
      yahooSymbol: "^FTSE",
    };
  }
  if (compact === "JP225" || compact === "NIKKEI" || compact === "^N225") {
    return {
      raw: rawInput,
      display: "JP225",
      assetClass: "index",
      oandaInstrument: "JP225_USD",
      finnhubSymbol: "OANDA:JP225_USD",
      yahooSymbol: "^N225",
    };
  }
  if (compact === "FRA40" || compact === "CAC40" || compact === "^FCHI") {
    return {
      raw: rawInput,
      display: "FRA40",
      assetClass: "index",
      oandaInstrument: "FR40_EUR",
      yahooSymbol: "^FCHI",
    };
  }
  if (compact === "HK50" || compact === "HSI" || compact === "^HSI") {
    return {
      raw: rawInput,
      display: "HK50",
      assetClass: "index",
      oandaInstrument: "HK33_HKD",
      yahooSymbol: "^HSI",
    };
  }
  if (compact === "AUS200" || compact === "ASX200" || compact === "^AXJO") {
    return {
      raw: rawInput,
      display: "AUS200",
      assetClass: "index",
      oandaInstrument: "AU200_AUD",
      yahooSymbol: "^AXJO",
    };
  }
  if (compact === "EU50" || compact === "EURO50" || compact === "^STOXX50E") {
    return {
      raw: rawInput,
      display: "EU50",
      assetClass: "index",
      oandaInstrument: "EU50_EUR",
      yahooSymbol: "^STOXX50E",
    };
  }
  if (compact === "US2000" || compact === "RUT" || compact === "^RUT") {
    return {
      raw: rawInput,
      display: "US2000",
      assetClass: "index",
      oandaInstrument: "US2000_USD",
      yahooSymbol: "^RUT",
    };
  }
  if (compact === "DXY" || compact === "DX-Y.NYB") {
    return {
      raw: rawInput,
      display: "DXY",
      assetClass: "index",
      yahooSymbol: "DX-Y.NYB",
    };
  }
  if (compact === "VIX" || compact === "^VIX") {
    return {
      raw: rawInput,
      display: "VIX",
      assetClass: "index",
      yahooSymbol: "^VIX",
    };
  }

  // Bonds, Treasury Yields & Fixed Income ETFs
  if (compact === "US10Y" || compact === "TNX" || compact === "^TNX") {
    return {
      raw: rawInput,
      display: "US10Y",
      assetClass: "bond",
      oandaInstrument: "USB10Y_USD",
      yahooSymbol: "^TNX",
    };
  }
  if (compact === "US30Y" || compact === "TYX" || compact === "^TYX") {
    return {
      raw: rawInput,
      display: "US30Y",
      assetClass: "bond",
      oandaInstrument: "USB30Y_USD",
      yahooSymbol: "^TYX",
    };
  }
  if (compact === "US05Y" || compact === "US5Y" || compact === "FVX" || compact === "^FVX") {
    return {
      raw: rawInput,
      display: "US05Y",
      assetClass: "bond",
      oandaInstrument: "USB05Y_USD",
      yahooSymbol: "^FVX",
    };
  }
  if (compact === "US02Y" || compact === "US2Y" || compact === "IRX" || compact === "^IRX") {
    return {
      raw: rawInput,
      display: "US02Y",
      assetClass: "bond",
      oandaInstrument: "USB02Y_USD",
      yahooSymbol: "^IRX",
    };
  }
  if (compact === "ZB" || compact === "ZB=F" || compact === "USBOND") {
    return {
      raw: rawInput,
      display: "ZB",
      assetClass: "bond",
      yahooSymbol: "ZB=F",
    };
  }
  if (compact === "ZN" || compact === "ZN=F" || compact === "US10YF") {
    return {
      raw: rawInput,
      display: "ZN",
      assetClass: "bond",
      yahooSymbol: "ZN=F",
    };
  }
  if (compact === "ZF" || compact === "ZF=F") {
    return {
      raw: rawInput,
      display: "ZF",
      assetClass: "bond",
      yahooSymbol: "ZF=F",
    };
  }
  if (["TLT", "IEF", "SHY", "BND", "AGG", "HYG", "LQD", "TIP"].includes(compact)) {
    return {
      raw: rawInput,
      display: compact,
      assetClass: "bond",
      finnhubSymbol: compact,
      twelveDataSymbol: compact,
      yahooSymbol: compact,
    };
  }

  // Majors, Minors & Selected Exotic FX pairs
  if (
    /^(EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY|SGD|MXN|ZAR|TRY|SEK|NOK|HKD|CNH|PLN){2}$/.test(compact) &&
    compact.length === 6
  ) {
    const base = compact.slice(0, 3);
    const quote = compact.slice(3, 6);
    if (base !== quote) {
      return {
        raw: rawInput,
        display: compact,
        assetClass: "forex",
        oandaInstrument: `${base}_${quote}`,
        finnhubSymbol: `OANDA:${base}_${quote}`,
        twelveDataSymbol: `${base}/${quote}`,
        yahooSymbol: `${compact}=X`,
      };
    }
  }

  // China A-shares
  if (/^\d{6}$/.test(compact)) {
    const suffix = compact.startsWith("6") || compact.startsWith("5") ? "SS" : "SZ";
    return {
      raw: rawInput,
      display: `${compact}.${suffix === "SS" ? "SH" : "SZ"}`,
      assetClass: "equity",
      yahooSymbol: `${compact}.${suffix}`,
    };
  }
  if (withoutExchange.endsWith(".SH")) {
    return {
      raw: rawInput,
      display: withoutExchange,
      assetClass: "equity",
      yahooSymbol: withoutExchange.replace(".SH", ".SS"),
    };
  }

  // HK shares
  if (/^\d{1,5}(\.HK)?$/.test(withoutExchange)) {
    const code = withoutExchange.replace(".HK", "").padStart(4, "0");
    return {
      raw: rawInput,
      display: `${code}.HK`,
      assetClass: "equity",
      yahooSymbol: `${code}.HK`,
    };
  }

  const yahooSym = withoutExchange.endsWith(".US") ? withoutExchange.slice(0, -3) : withoutExchange;
  return {
    raw: rawInput,
    display: yahooSym,
    assetClass: "equity",
    finnhubSymbol: /^[A-Z.]{1,8}$/.test(yahooSym) ? yahooSym : undefined,
    twelveDataSymbol: /^[A-Z.]{1,8}$/.test(yahooSym) ? yahooSym : undefined,
    yahooSymbol: yahooSym,
  };
}

function formatBarDate(ms: number, tf: Timeframe): string {
  const iso = new Date(ms).toISOString();
  return tf === "1d" || tf === "1w" || tf === "1M" ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
}

export function dedupeSortBars(bars: OHLCVBar[]): OHLCVBar[] {
  const byTime = new Map<number, OHLCVBar>();
  for (const b of bars) {
    const valid =
      Number.isFinite(b.time) &&
      b.time > 0 &&
      Number.isFinite(b.open) &&
      Number.isFinite(b.high) &&
      Number.isFinite(b.low) &&
      Number.isFinite(b.close) &&
      b.open > 0 &&
      b.high > 0 &&
      b.low > 0 &&
      b.close > 0 &&
      b.high >= b.low &&
      b.high >= Math.max(b.open, b.close) - 1e-12 &&
      b.low <= Math.min(b.open, b.close) + 1e-12;
    if (valid) {
      byTime.set(b.time, {
        ...b,
        volume: Number.isFinite(b.volume) && b.volume >= 0 ? b.volume : 0,
      });
    }
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

async function fetchBinanceKlines(
  symbol: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const intervalMap: Record<Timeframe, string> = {
    "1m": "1m",
    "3m": "3m",
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "1w",
    "1M": "1M",
  };
  const hosts = ["https://data-api.binance.vision", "https://api.binance.com"];
  const target = Math.min(Math.max(limit, 1), 2000);

  return Promise.any(
    hosts.map(async (host) => {
      const collected: OHLCVBar[] = [];
      let endTime: number | undefined;
      const maxPages = Math.ceil(target / 1000);

      for (let page = 0; page < maxPages && collected.length < target; page++) {
        const batchSize = Math.min(1000, target - collected.length);
        const endParam = endTime ? `&endTime=${endTime}` : "";
        const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${intervalMap[tf]}&limit=${batchSize}${endParam}`;
        const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (!resp.ok) throw new Error(`Binance ${resp.status}`);
        const rows = (await resp.json()) as any[];
        if (!Array.isArray(rows) || rows.length === 0) break;

        const batch: OHLCVBar[] = rows.map((r) => {
          const time = Number(r[0]);
          return {
            time,
            date: formatBarDate(time, tf),
            open: Number(r[1]),
            high: Number(r[2]),
            low: Number(r[3]),
            close: Number(r[4]),
            volume: Number(r[5]),
          };
        });
        collected.push(...batch);
        endTime = batch[0].time - 1;
        if (rows.length < batchSize) break;
      }

      const sorted = dedupeSortBars(collected);
      if (sorted.length === 0) throw new Error("Empty Binance response");
      return { source: `Binance (${host.includes("vision") ? "data-api" : "spot"})`, bars: sorted };
    })
  );
}

async function fetchOkxKlines(
  instId: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const barMap: Record<Timeframe, string> = {
    "1m": "1m",
    "3m": "3m",
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1H",
    "4h": "4H",
    "1d": "1D",
    "1w": "1W",
    "1M": "1M",
  };
  const target = Math.min(Math.max(limit, 1), 1800);
  const collected: OHLCVBar[] = [];
  let after: number | undefined;
  const maxPages = Math.ceil(target / 300);

  for (let page = 0; page < maxPages && collected.length < target; page++) {
    const batchSize = Math.min(300, target - collected.length);
    const afterParam = after ? `&after=${after}` : "";
    const url = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=${barMap[tf]}&limit=${batchSize}${afterParam}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!resp.ok) {
      if (collected.length > 0) break;
      throw new Error(`OKX ${resp.status}`);
    }
    const payload = (await resp.json()) as { code?: string; data?: any[] };
    const rows = payload?.data ?? [];
    if (rows.length === 0) break;

    const batch: OHLCVBar[] = rows
      .slice()
      .reverse()
      .map((r) => {
        const time = Number(r[0]);
        return {
          time,
          date: formatBarDate(time, tf),
          open: Number(r[1]),
          high: Number(r[2]),
          low: Number(r[3]),
          close: Number(r[4]),
          volume: Number(r[5]),
        };
      });
    collected.push(...batch);
    after = batch[0].time;
    if (rows.length < batchSize) break;
  }

  const sorted = dedupeSortBars(collected);
  if (sorted.length === 0) throw new Error("Empty OKX response");
  return { source: "OKX", bars: sorted };
}

async function fetchBybitKlines(
  symbol: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const intervalMap: Record<Timeframe, string> = {
    "1m": "1",
    "3m": "3",
    "5m": "5",
    "15m": "15",
    "30m": "30",
    "1h": "60",
    "4h": "240",
    "1d": "D",
    "1w": "W",
    "1M": "M",
  };
  const target = Math.min(Math.max(limit, 1), 2000);
  const collected: OHLCVBar[] = [];
  let end: number | undefined;
  const maxPages = Math.ceil(target / 1000);

  for (let page = 0; page < maxPages && collected.length < target; page++) {
    const batchSize = Math.min(1000, target - collected.length);
    const endParam = end ? `&end=${end}` : "";
    const url = `https://api.bybit.com/v5/market/kline?category=spot&symbol=${encodeURIComponent(symbol)}&interval=${intervalMap[tf]}&limit=${batchSize}${endParam}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!resp.ok) {
      if (collected.length > 0) break;
      throw new Error(`Bybit ${resp.status}`);
    }
    const payload = (await resp.json()) as { retCode?: number; result?: { list?: any[] } };
    const list = payload?.result?.list ?? [];
    if (list.length === 0) break;

    const batch: OHLCVBar[] = list
      .slice()
      .reverse()
      .map((r) => {
        const time = Number(r[0]);
        return {
          time,
          date: formatBarDate(time, tf),
          open: Number(r[1]),
          high: Number(r[2]),
          low: Number(r[3]),
          close: Number(r[4]),
          volume: Number(r[5]),
        };
      });
    collected.push(...batch);
    end = batch[0].time - 1;
    if (list.length < batchSize) break;
  }

  const sorted = dedupeSortBars(collected);
  if (sorted.length === 0) throw new Error("Empty Bybit response");
  return { source: "Bybit Spot", bars: sorted };
}

function aggregateBarsToBucket(bars: OHLCVBar[], bucketMs: number, outTf: Timeframe): {
  bars: OHLCVBar[];
  incompleteBuckets: number;
} {
  const clean = dedupeSortBars(bars);
  const buckets = new Map<number, { bar: OHLCVBar; count: number }>();
  for (const bar of clean) {
    const bucket = Math.floor(bar.time / bucketMs) * bucketMs;
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, {
        count: 1,
        bar: {
          time: bucket,
          date: formatBarDate(bucket, outTf),
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
        },
      });
    } else {
      existing.count += 1;
      existing.bar.high = Math.max(existing.bar.high, bar.high);
      existing.bar.low = Math.min(existing.bar.low, bar.low);
      existing.bar.close = bar.close;
      existing.bar.volume += bar.volume;
    }
  }
  const sortedEntries = Array.from(buckets.values()).sort((a, b) => a.bar.time - b.bar.time);
  return {
    bars: sortedEntries.map((e) => e.bar),
    incompleteBuckets: 0,
  };
}

async function fetchCoinbaseKlines(
  productId: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const granCfg: Record<Timeframe, { granularity: number; bucketMs?: number }> = {
    "1m": { granularity: 60 },
    "3m": { granularity: 60, bucketMs: 3 * 60_000 },
    "5m": { granularity: 300 },
    "15m": { granularity: 900 },
    "30m": { granularity: 900, bucketMs: 30 * 60_000 },
    "1h": { granularity: 3600 },
    "4h": { granularity: 3600, bucketMs: 4 * 3600_000 },
    "1d": { granularity: 86400 },
    "1w": { granularity: 86400, bucketMs: 7 * 86400_000 },
    "1M": { granularity: 86400, bucketMs: 30 * 86400_000 },
  };
  const cfg = granCfg[tf];
  const mult = cfg.bucketMs ? Math.max(1, Math.round(cfg.bucketMs / (cfg.granularity * 1000))) : 1;
  const needed = Math.min(300, limit * mult);
  const endSec = Math.floor(Date.now() / 1000);
  const startSec = endSec - needed * cfg.granularity;
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(productId)}/candles?granularity=${cfg.granularity}&start=${new Date(startSec * 1000).toISOString()}&end=${new Date(endSec * 1000).toISOString()}`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "DPX-Intelligence/2.0", Accept: "application/json" },
    signal: AbortSignal.timeout(4500),
  });
  if (!resp.ok) throw new Error(`Coinbase ${resp.status}`);
  const rows = (await resp.json()) as any[];
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Empty Coinbase response");

  // Coinbase returns [timestamp_sec, low, high, open, close, volume] newest first
  const bars: OHLCVBar[] = rows.map((r) => {
    const time = Number(r[0]) * 1000;
    return {
      time,
      date: formatBarDate(time, tf),
      open: Number(r[3]),
      high: Number(r[2]),
      low: Number(r[1]),
      close: Number(r[4]),
      volume: Number(r[5] ?? 0),
    };
  });
  const sorted = dedupeSortBars(bars);
  if (sorted.length === 0) throw new Error("No valid Coinbase bars");
  return {
    source: cfg.bucketMs ? "Coinbase Exchange (aggregated)" : "Coinbase Exchange",
    bars: cfg.bucketMs ? aggregateBarsToBucket(sorted, cfg.bucketMs, tf).bars : sorted,
  };
}

async function fetchGateKlines(
  pair: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const intervalMap: Record<Timeframe, string> = {
    "1m": "1m",
    "3m": "1m",
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "7d",
    "1M": "30d",
  };
  const fetchLimit = tf === "3m" ? Math.min(limit * 3, 1000) : Math.min(limit, 1000);
  const url = `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${encodeURIComponent(pair)}&interval=${intervalMap[tf]}&limit=${fetchLimit}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!resp.ok) throw new Error(`Gate.io ${resp.status}`);
  const rows = (await resp.json()) as any[];
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Empty Gate.io response");

  // Gate format: [timestamp_sec, quote_volume, close, high, low, open, base_volume, window_closed]
  const bars: OHLCVBar[] = rows.map((r) => {
    const time = Number(r[0]) * 1000;
    return {
      time,
      date: formatBarDate(time, tf),
      open: Number(r[5]),
      high: Number(r[3]),
      low: Number(r[4]),
      close: Number(r[2]),
      volume: Number(r[6] ?? r[1] ?? 0),
    };
  });
  const sorted = dedupeSortBars(bars);
  return {
    source: "Gate.io",
    bars: tf === "3m" ? aggregateBarsToBucket(sorted, 3 * 60_000, "3m").bars : sorted,
  };
}

export function aggregateHourlyTo4hWithMeta(hourly: OHLCVBar[]): {
  bars: OHLCVBar[];
  incompleteBuckets: number;
} {
  const cleanHourly = dedupeSortBars(hourly);
  const buckets = new Map<number, { bar: OHLCVBar; count: number }>();
  const fourHoursMs = 4 * 3600_000;
  for (const bar of cleanHourly) {
    const bucket = Math.floor(bar.time / fourHoursMs) * fourHoursMs;
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, {
        count: 1,
        bar: {
          time: bucket,
          date: formatBarDate(bucket, "4h"),
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
        },
      });
    } else {
      existing.count += 1;
      existing.bar.high = Math.max(existing.bar.high, bar.high);
      existing.bar.low = Math.min(existing.bar.low, bar.low);
      existing.bar.close = bar.close;
      existing.bar.volume += bar.volume;
    }
  }
  const sortedEntries = Array.from(buckets.values()).sort((a, b) => a.bar.time - b.bar.time);
  let incompleteBuckets = 0;
  for (let i = 0; i < sortedEntries.length; i++) {
    if (i < sortedEntries.length - 1 && sortedEntries[i].count < 4) {
      incompleteBuckets += 1;
    }
  }
  return {
    bars: sortedEntries.map((e) => e.bar),
    incompleteBuckets,
  };
}

function aggregateHourlyTo4h(hourly: OHLCVBar[]): OHLCVBar[] {
  return aggregateHourlyTo4hWithMeta(hourly).bars;
}

async function fetchYahooKlines(
  yahooSymbol: string,
  tf: Timeframe,
  limit = 260
): Promise<{
  source: string;
  bars: OHLCVBar[];
  note?: string;
  marketTimeMs?: number;
  regularMarketPrice?: number;
  incompleteAggregatedBars?: number;
}> {
  const extended = limit > 350;
  const configMap: Record<Timeframe, { interval: string; range: string; aggregate4h?: boolean; aggregate3m?: boolean }> = {
    "1m": { interval: "1m", range: "1d" },
    "3m": { interval: "1m", range: "2d", aggregate3m: true },
    "5m": { interval: "5m", range: extended ? "1mo" : "5d" },
    "15m": { interval: "15m", range: extended ? "1mo" : "1mo" },
    "30m": { interval: "30m", range: extended ? "1mo" : "1mo" },
    "1h": { interval: "60m", range: extended ? "6mo" : "3mo" },
    "4h": { interval: "60m", range: extended ? "1y" : "6mo", aggregate4h: true },
    "1d": { interval: "1d", range: limit > 1100 ? "10y" : extended ? "5y" : "2y" },
    "1w": { interval: "1wk", range: extended ? "10y" : "5y" },
    "1M": { interval: "1mo", range: "10y" },
  };
  const cfg = configMap[tf];
  const hosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

  let lastErr: Error | null = null;
  for (const host of hosts) {
    try {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${cfg.interval}&range=${cfg.range}`;
      const resp = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(5000),
      });
      if (!resp.ok) throw new Error(`Yahoo ${resp.status}`);
      const json = (await resp.json()) as any;
      const result = json?.chart?.result?.[0];
      if (!result || !Array.isArray(result.timestamp)) {
        throw new Error(json?.chart?.error?.description || "Symbol not found on Yahoo Finance");
      }
      const quote = result.indicators?.quote?.[0] || {};
      const bars: OHLCVBar[] = [];
      for (let i = 0; i < result.timestamp.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i] ?? 0;
        if (o == null || h == null || l == null || c == null) continue;
        const ms = Number(result.timestamp[i]) * 1000;
        bars.push({
          time: ms,
          date: formatBarDate(ms, cfg.aggregate4h ? "1h" : tf),
          open: Number(o),
          high: Number(h),
          low: Number(l),
          close: Number(c),
          volume: Number(v) || 0,
        });
      }
      if (bars.length === 0) throw new Error("No valid OHLCV bars returned");
      const meta = result.meta || {};
      const regularMarketPrice = Number.isFinite(Number(meta.regularMarketPrice))
        ? Number(meta.regularMarketPrice)
        : undefined;
      const marketTimeMs = Number.isFinite(Number(meta.regularMarketTime))
        ? Number(meta.regularMarketTime) * 1000
        : undefined;
      if (cfg.aggregate3m) {
        const agg = aggregateBarsToBucket(bars, 3 * 60_000, "3m");
        return {
          source: "Yahoo Finance (1m->3m aggregated)",
          bars: agg.bars,
          marketTimeMs,
          regularMarketPrice,
        };
      }
      if (cfg.aggregate4h) {
        const agg = aggregateHourlyTo4hWithMeta(bars);
        return {
          source: "Yahoo Finance (1H->4H aggregated)",
          bars: agg.bars,
          incompleteAggregatedBars: agg.incompleteBuckets,
          note:
            agg.incompleteBuckets > 0
              ? `4H bars aggregated from Yahoo Finance 1H series (${agg.incompleteBuckets} historical buckets had < 4 hourly bars).`
              : "4H bars aggregated from Yahoo Finance 1H series.",
          marketTimeMs,
          regularMarketPrice,
        };
      }
      return { source: "Yahoo Finance", bars: dedupeSortBars(bars), marketTimeMs, regularMarketPrice };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr ?? new Error("Yahoo Finance unavailable");
}

function getOandaBaseUrl(): string {
  const env = (process.env.OANDA_ENV || "practice").trim().toLowerCase();
  return env === "live" ? "https://api-fxtrade.oanda.com" : "https://api-fxpractice.oanda.com";
}

async function fetchOandaKlines(
  oandaInstrument: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const apiKey = (process.env.OANDA_API_KEY || "").trim();
  if (!apiKey) throw new Error("OANDA_API_KEY not configured");

  const granMap: Record<Timeframe, string> = {
    "1m": "M1",
    "3m": "M1",
    "5m": "M5",
    "15m": "M15",
    "30m": "M30",
    "1h": "H1",
    "4h": "H4",
    "1d": "D",
    "1w": "W",
    "1M": "M",
  };
  const count = Math.min(Math.max(tf === "3m" ? limit * 3 : limit, 10), 2000);
  const url = `${getOandaBaseUrl()}/v3/instruments/${encodeURIComponent(oandaInstrument)}/candles?granularity=${granMap[tf]}&count=${count}&price=M`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) throw new Error(`OANDA ${resp.status}`);
  const data = (await resp.json()) as { candles?: any[] };
  const bars: OHLCVBar[] = (data.candles || [])
    .filter((c) => c?.mid)
    .map((c) => {
      const time = Date.parse(String(c.time));
      return {
        time,
        date: formatBarDate(time, tf),
        open: Number(c.mid.o),
        high: Number(c.mid.h),
        low: Number(c.mid.l),
        close: Number(c.mid.c),
        volume: Number(c.volume || 0),
      };
    });
  const sorted = dedupeSortBars(bars);
  if (sorted.length === 0) throw new Error("Empty OANDA candle response");
  return {
    source: "OANDA v20 Live",
    bars: tf === "3m" ? aggregateBarsToBucket(sorted, 3 * 60_000, "3m").bars : sorted,
  };
}

async function fetchTwelveDataKlines(
  twelveSymbol: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const apiKey = (process.env.TWELVEDATA_API_KEY || "").trim();
  if (!apiKey) throw new Error("TWELVEDATA_API_KEY not configured");

  const intervalMap: Record<Timeframe, string> = {
    "1m": "1min",
    "3m": "1min",
    "5m": "5min",
    "15m": "15min",
    "30m": "30min",
    "1h": "1h",
    "4h": "4h",
    "1d": "1day",
    "1w": "1week",
    "1M": "1month",
  };
  const outputsize = Math.min(Math.max(tf === "3m" ? limit * 3 : limit, 10), 1500);
  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(twelveSymbol)}&interval=${intervalMap[tf]}&outputsize=${outputsize}&apikey=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!resp.ok) throw new Error(`TwelveData ${resp.status}`);
  const json = (await resp.json()) as { status?: string; message?: string; values?: any[] };
  if (json.status === "error" || !Array.isArray(json.values)) {
    throw new Error(json.message || "TwelveData empty series");
  }
  const bars: OHLCVBar[] = json.values
    .slice()
    .reverse()
    .map((v) => {
      const rawDate = String(v.datetime || "");
      const parsedMs = Date.parse(rawDate.includes("T") ? rawDate : `${rawDate.replace(" ", "T")}Z`);
      const time = Number.isFinite(parsedMs) ? parsedMs : Date.now();
      return {
        time,
        date: formatBarDate(time, tf),
        open: Number(v.open),
        high: Number(v.high),
        low: Number(v.low),
        close: Number(v.close),
        volume: Number(v.volume || 0),
      };
    });
  const sorted = dedupeSortBars(bars);
  if (sorted.length === 0) throw new Error("Empty TwelveData bars");
  return {
    source: "TwelveData Live",
    bars: tf === "3m" ? aggregateBarsToBucket(sorted, 3 * 60_000, "3m").bars : sorted,
  };
}

async function fetchFinnhubKlines(
  finnhubSymbol: string,
  tf: Timeframe,
  limit: number,
  assetClass: NormalizedInstrument["assetClass"]
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const apiKey = (process.env.FINNHUB_API_KEY || "").trim();
  if (!apiKey) throw new Error("FINNHUB_API_KEY not configured");

  const resMap: Record<Timeframe, { res: string; secPerBar: number }> = {
    "1m": { res: "1", secPerBar: 60 },
    "3m": { res: "1", secPerBar: 60 },
    "5m": { res: "5", secPerBar: 300 },
    "15m": { res: "15", secPerBar: 900 },
    "30m": { res: "30", secPerBar: 1800 },
    "1h": { res: "60", secPerBar: 3600 },
    "4h": { res: "60", secPerBar: 3600 },
    "1d": { res: "D", secPerBar: 86400 },
    "1w": { res: "W", secPerBar: 604800 },
    "1M": { res: "M", secPerBar: 2592000 },
  };
  const cfg = resMap[tf];
  const barMult = tf === "4h" ? 4 : tf === "3m" ? 3 : 1;
  const toSec = Math.floor(Date.now() / 1000);
  const fromSec = toSec - cfg.secPerBar * Math.min(limit * barMult + 20, 1800);
  const endpoint =
    assetClass === "forex" || assetClass === "commodity" || finnhubSymbol.startsWith("OANDA:")
      ? "forex/candle"
      : assetClass === "crypto"
        ? "crypto/candle"
        : "stock/candle";

  const url = `https://finnhub.io/api/v1/${endpoint}?symbol=${encodeURIComponent(finnhubSymbol)}&resolution=${cfg.res}&from=${fromSec}&to=${toSec}&token=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!resp.ok) throw new Error(`Finnhub ${resp.status}`);
  const data = (await resp.json()) as { s?: string; t?: number[]; o?: number[]; h?: number[]; l?: number[]; c?: number[]; v?: number[] };
  if (data.s !== "ok" || !Array.isArray(data.t)) {
    throw new Error("Finnhub candles unavailable");
  }
  const bars: OHLCVBar[] = data.t.map((ts, i) => {
    const ms = Number(ts) * 1000;
    return {
      time: ms,
      date: formatBarDate(ms, tf === "4h" ? "1h" : tf),
      open: Number(data.o?.[i]),
      high: Number(data.h?.[i]),
      low: Number(data.l?.[i]),
      close: Number(data.c?.[i]),
      volume: Number(data.v?.[i] ?? 0),
    };
  });
  const sorted = dedupeSortBars(bars);
  if (sorted.length === 0) throw new Error("Empty Finnhub bars");
  return {
    source: "Finnhub Live",
    bars:
      tf === "4h"
        ? aggregateHourlyTo4h(sorted)
        : tf === "3m"
          ? aggregateBarsToBucket(sorted, 3 * 60_000, "3m").bars
          : sorted,
  };
}

// --- Provider Telemetry & Exchange Rate-Limit Queue ---
interface ProviderTelemetryMutable {
  requests: number;
  successes: number;
  failures: number;
  totalLatencyMs: number;
  lastLatencyMs: number | null;
  lastError: string | null;
  lastUsedAt: string | null;
  nextAllowedAtMs: number;
}

const providerTelemetryMap = new Map<Exclude<PreferredExchange, "auto">, ProviderTelemetryMutable>();
const ALL_MARKET_PROVIDERS: Array<Exclude<PreferredExchange, "auto">> = [
  "binance",
  "bybit",
  "okx",
  "coinbase",
  "gate",
  "oanda",
  "finnhub",
  "twelvedata",
  "yahoo",
];

function getProviderTelemetry(provider: Exclude<PreferredExchange, "auto">): ProviderTelemetryMutable {
  let row = providerTelemetryMap.get(provider);
  if (!row) {
    row = {
      requests: 0,
      successes: 0,
      failures: 0,
      totalLatencyMs: 0,
      lastLatencyMs: null,
      lastError: null,
      lastUsedAt: null,
      nextAllowedAtMs: 0,
    };
    providerTelemetryMap.set(provider, row);
  }
  return row;
}

async function runWithProviderTelemetry<T>(
  provider: Exclude<PreferredExchange, "auto">,
  fn: () => Promise<T>
): Promise<T> {
  const row = getProviderTelemetry(provider);
  const minSpacingMs =
    provider === "yahoo" || provider === "twelvedata" || provider === "finnhub" ? 180 : 90;
  const now = Date.now();
  if (row.nextAllowedAtMs > now) {
    const waitMs = Math.min(400, row.nextAllowedAtMs - now);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  row.nextAllowedAtMs = Date.now() + minSpacingMs;
  row.requests += 1;
  row.lastUsedAt = new Date().toISOString();
  const started = Date.now();
  try {
    const res = await fn();
    const latency = Math.max(1, Date.now() - started);
    row.successes += 1;
    row.totalLatencyMs += latency;
    row.lastLatencyMs = latency;
    row.lastError = null;
    return res;
  } catch (err) {
    const latency = Math.max(1, Date.now() - started);
    row.failures += 1;
    row.totalLatencyMs += latency;
    row.lastLatencyMs = latency;
    row.lastError = err instanceof Error ? err.message : String(err);
    throw err;
  }
}

export function getMarketDataProviderHealth(): ProviderHealthEntry[] {
  const hasOanda = Boolean((process.env.OANDA_API_KEY || "").trim());
  const hasFinnhub = Boolean((process.env.FINNHUB_API_KEY || "").trim());
  const hasTwelveData = Boolean((process.env.TWELVEDATA_API_KEY || "").trim());

  return ALL_MARKET_PROVIDERS.map((provider) => {
    const row = getProviderTelemetry(provider);
    const configured =
      provider === "oanda"
        ? hasOanda
        : provider === "finnhub"
          ? hasFinnhub
          : provider === "twelvedata"
            ? hasTwelveData
            : true;
    const successRatePct =
      row.requests > 0 ? Math.round((row.successes / row.requests) * 100) : 100;
    const avgLatencyMs = row.requests > 0 ? Math.round(row.totalLatencyMs / row.requests) : 0;
    const status: ProviderHealthEntry["status"] = !configured
      ? "unconfigured"
      : row.requests > 0 && successRatePct < 60
        ? "degraded"
        : "healthy";
    return {
      provider,
      requests: row.requests,
      successes: row.successes,
      failures: row.failures,
      successRatePct,
      avgLatencyMs,
      lastLatencyMs: row.lastLatencyMs,
      lastError: row.lastError,
      lastUsedAt: row.lastUsedAt,
      configured,
      status,
    };
  });
}

// --- Session Awareness, Tick/Pip Metadata, Gap & Price Anomaly Detectors ---
export function getInstrumentMarketMetadata(
  rawSymbol: string,
  referenceDate = new Date()
): InstrumentMarketMetadata {
  const inst = normalizeSymbol(rawSymbol);
  const utcDay = referenceDate.getUTCDay(); // 0=Sun..6=Sat
  const utcHour = referenceDate.getUTCHours() + referenceDate.getUTCMinutes() / 60;

  let pipSize = 0.01;
  let tickSize = 0.01;
  let priceDecimals = 2;

  if (inst.assetClass === "forex") {
    const isJpy = inst.display.includes("JPY");
    pipSize = isJpy ? 0.01 : 0.0001;
    tickSize = isJpy ? 0.001 : 0.00001;
    priceDecimals = isJpy ? 3 : 5;
  } else if (inst.assetClass === "commodity") {
    if (inst.display === "XAUUSD") {
      pipSize = 0.1;
      tickSize = 0.01;
      priceDecimals = 2;
    } else if (inst.display === "XAGUSD") {
      pipSize = 0.01;
      tickSize = 0.001;
      priceDecimals = 3;
    } else {
      pipSize = 0.01;
      tickSize = 0.01;
      priceDecimals = 2;
    }
  } else if (inst.assetClass === "index" || inst.assetClass === "bond") {
    pipSize = 1;
    tickSize = inst.assetClass === "bond" ? 0.001 : 0.1;
    priceDecimals = inst.assetClass === "bond" ? 3 : 2;
  } else if (inst.assetClass === "crypto") {
    pipSize = 0.01;
    tickSize = 0.01;
    priceDecimals = 2;
  }

  if (inst.assetClass === "crypto") {
    return {
      display: inst.display,
      assetClass: inst.assetClass,
      pipSize,
      tickSize,
      priceDecimals,
      tradingSession: "24/7 Continuous Spot & Perpetuals",
      isSessionLikelyOpen: true,
      weekendClosed: false,
      sessionNote: "Crypto market trades 24/7 continuously.",
    };
  }

  // Traditional FX / Indices / Commodities / Bonds close Fri ~22:00 UTC until Sun ~22:00 UTC
  const weekendClosed =
    (utcDay === 5 && utcHour >= 22) ||
    utcDay === 6 ||
    (utcDay === 0 && utcHour < 22);

  let tradingSession = "Off-Peak Rollover";
  if (weekendClosed) {
    tradingSession = "Weekend Market Closure";
  } else if (utcHour >= 0 && utcHour < 7) {
    tradingSession = "Tokyo / Asian Session";
  } else if (utcHour >= 7 && utcHour < 12) {
    tradingSession = "London Session";
  } else if (utcHour >= 12 && utcHour < 16) {
    tradingSession = "London–New York Overlap";
  } else if (utcHour >= 16 && utcHour < 21) {
    tradingSession = "New York Afternoon";
  }

  return {
    display: inst.display,
    assetClass: inst.assetClass,
    pipSize,
    tickSize,
    priceDecimals,
    tradingSession,
    isSessionLikelyOpen: !weekendClosed,
    weekendClosed,
    sessionNote: weekendClosed
      ? `${inst.display} (${inst.assetClass}) is currently in weekend closure (last Friday settlement price).`
      : `${inst.display} active during ${tradingSession} (UTC ${Math.floor(utcHour)}:00).`,
  };
}

export function timeframeIntervalMs(tf: Timeframe): number {
  switch (tf) {
    case "1m":
      return 60_000;
    case "3m":
      return 3 * 60_000;
    case "5m":
      return 5 * 60_000;
    case "15m":
      return 15 * 60_000;
    case "30m":
      return 30 * 60_000;
    case "1h":
      return 3_600_000;
    case "4h":
      return 4 * 3_600_000;
    case "1d":
      return 24 * 3_600_000;
    case "1w":
      return 7 * 24 * 3_600_000;
    case "1M":
      return 30 * 24 * 3_600_000;
  }
}

export function detectMissingCandleGaps(
  bars: OHLCVBar[],
  tf: Timeframe,
  assetClass: NormalizedInstrument["assetClass"] = "crypto"
): number {
  if (bars.length < 3) return 0;
  const expectedMs = timeframeIntervalMs(tf);
  const lookback = bars.slice(-Math.min(bars.length, 60));
  let gapCount = 0;

  for (let i = 1; i < lookback.length; i++) {
    const dt = lookback[i].time - lookback[i - 1].time;
    if (dt <= expectedMs * 1.75) continue;

    // For non-crypto intraday markets, skip legitimate Fri->Sun weekend or overnight session breaks
    if (assetClass !== "crypto" && tf !== "1w" && tf !== "1M") {
      const prevDay = new Date(lookback[i - 1].time).getUTCDay();
      const curDay = new Date(lookback[i].time).getUTCDay();
      const spansWeekend = (prevDay === 5 || prevDay === 6) && (curDay === 0 || curDay === 1) && dt <= 60 * 3_600_000;
      const overnightEquityOrBond =
        (assetClass === "equity" || assetClass === "index" || assetClass === "bond") && dt <= 18 * 3_600_000;
      if (spansWeekend || overnightEquityOrBond) continue;
    }

    gapCount += 1;
  }
  return gapCount;
}

export function detectPriceSpikeAnomalies(
  bars: OHLCVBar[],
  assetClass: NormalizedInstrument["assetClass"] = "crypto"
): number {
  if (bars.length < 10) return 0;
  const recent = bars.slice(-Math.min(bars.length, 60));
  const maxBarMovePct = assetClass === "crypto" ? 28 : 14;
  let anomalyCount = 0;
  for (let i = 1; i < recent.length; i++) {
    const prevClose = recent[i - 1].close;
    if (prevClose <= 0) continue;
    const closeMovePct = Math.abs((recent[i].close - prevClose) / prevClose) * 100;
    const rangePct = ((recent[i].high - recent[i].low) / prevClose) * 100;
    if (closeMovePct > maxBarMovePct || rangePct > maxBarMovePct * 1.4) {
      anomalyCount += 1;
    }
  }
  return anomalyCount;
}

const spotCheckCache = new Map<string, { expiresAt: number; data: CrossProviderCheckResult }>();

export async function compareCrossProviderPrice(
  rawSymbol: string,
  primaryPrice: number,
  primaryProvider: string
): Promise<CrossProviderCheckResult> {
  const inst = normalizeSymbol(rawSymbol);
  const cacheKey = `${inst.display}::${primaryProvider}`;
  const cached = spotCheckCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && primaryPrice > 0) {
    const div =
      cached.data.secondaryPrice && cached.data.secondaryPrice > 0
        ? Number((Math.abs(primaryPrice - cached.data.secondaryPrice) / primaryPrice * 100).toFixed(3))
        : cached.data.divergencePct;
    return { ...cached.data, primaryPrice, divergencePct: div };
  }

  let secondaryProvider: string | null = null;
  let secondaryPrice: number | null = null;

  const isPrimary = (name: string) => primaryProvider.toLowerCase().includes(name);

  if (inst.assetClass === "crypto") {
    const candidates: Array<() => Promise<{ provider: string; price: number } | null>> = [];
    if (!isPrimary("bybit") && inst.bybitSymbol) {
      candidates.push(async () => {
        const r = await runWithProviderTelemetry("bybit", async () => {
          const resp = await fetch(
            `https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(inst.bybitSymbol!)}`,
            { signal: AbortSignal.timeout(3000) }
          );
          if (!resp.ok) throw new Error(`Bybit ticker ${resp.status}`);
          return resp.json() as Promise<any>;
        });
        const p = Number(r?.result?.list?.[0]?.lastPrice);
        return Number.isFinite(p) && p > 0 ? { provider: "Bybit Spot", price: p } : null;
      });
    }
    if (!isPrimary("okx") && inst.okxInstId) {
      candidates.push(async () => {
        const r = await runWithProviderTelemetry("okx", async () => {
          const resp = await fetch(
            `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(inst.okxInstId!)}`,
            { signal: AbortSignal.timeout(3000) }
          );
          if (!resp.ok) throw new Error(`OKX ticker ${resp.status}`);
          return resp.json() as Promise<any>;
        });
        const p = Number(r?.data?.[0]?.last);
        return Number.isFinite(p) && p > 0 ? { provider: "OKX", price: p } : null;
      });
    }
    if (!isPrimary("coinbase") && inst.coinbasePair) {
      candidates.push(async () => {
        const r = await runWithProviderTelemetry("coinbase", async () => {
          const resp = await fetch(
            `https://api.exchange.coinbase.com/products/${encodeURIComponent(inst.coinbasePair!)}/ticker`,
            { headers: { "User-Agent": "DPX-Intelligence/2.0" }, signal: AbortSignal.timeout(3000) }
          );
          if (!resp.ok) throw new Error(`Coinbase ticker ${resp.status}`);
          return resp.json() as Promise<any>;
        });
        const p = Number(r?.price);
        return Number.isFinite(p) && p > 0 ? { provider: "Coinbase Exchange", price: p } : null;
      });
    }

    for (const runCheck of candidates) {
      try {
        const hit = await runCheck();
        if (hit) {
          secondaryProvider = hit.provider;
          secondaryPrice = hit.price;
          break;
        }
      } catch {
        // try next secondary venue
      }
    }
  } else if (!isPrimary("yahoo")) {
    try {
      const y = await runWithProviderTelemetry("yahoo", () => fetchYahooKlines(inst.yahooSymbol, "15m", 10));
      const p = y.regularMarketPrice ?? y.bars[y.bars.length - 1]?.close;
      if (Number.isFinite(p) && p > 0) {
        secondaryProvider = "Yahoo Finance";
        secondaryPrice = p;
      }
    } catch {
      // unavailable
    }
  }

  let out: CrossProviderCheckResult;
  if (secondaryPrice !== null && secondaryProvider && primaryPrice > 0) {
    const divPct = Number(((Math.abs(primaryPrice - secondaryPrice) / primaryPrice) * 100).toFixed(3));
    const maxAligned = inst.assetClass === "crypto" ? 0.8 : 0.4;
    const maxMinor = inst.assetClass === "crypto" ? 2.5 : 1.5;
    const status: CrossProviderCheckResult["status"] =
      divPct <= maxAligned ? "aligned" : divPct <= maxMinor ? "minor_drift" : "divergent";
    out = {
      primaryProvider,
      secondaryProvider,
      primaryPrice,
      secondaryPrice,
      divergencePct: divPct,
      status,
      note: `${primaryProvider} (${primaryPrice}) vs ${secondaryProvider} (${secondaryPrice}): ${divPct}% spread (${status}).`,
    };
  } else {
    out = {
      primaryProvider,
      secondaryProvider: null,
      primaryPrice,
      secondaryPrice: null,
      divergencePct: null,
      status: "unavailable",
      note: "Secondary cross-provider quote unavailable at check time.",
    };
  }

  spotCheckCache.set(cacheKey, { expiresAt: Date.now() + 20_000, data: out });
  return out;
}

// --- Dynamic Liquid Crypto Pair Discovery ---
const CORE_CRYPTO_PAIRS = [
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
  "BNBUSDT",
  "XRPUSDT",
  "ADAUSDT",
  "AVAXUSDT",
  "LINKUSDT",
  "DOGEUSDT",
  "SUIUSDT",
  "DOTUSDT",
  "LTCUSDT",
];

const STABLE_OR_LEVERAGED_RE =
  /^(USDC|FDUSD|TUSD|BUSD|USDP|DAI|USDE|EUR|AEUR|EURI|GBP|PAXG)|(?:UP|DOWN|BULL|BEAR|3L|3S|5L|5S)USDT$/;

let cryptoDiscoveryCache: { expiresAt: number; pairs: string[]; source: string } | null = null;

export async function discoverLiquidCryptoPairs(limit = 16): Promise<{
  pairs: string[];
  source: string;
}> {
  if (cryptoDiscoveryCache && cryptoDiscoveryCache.expiresAt > Date.now()) {
    return { pairs: cryptoDiscoveryCache.pairs.slice(0, limit), source: cryptoDiscoveryCache.source };
  }

  const collected: Array<{ symbol: string; quoteVol: number }> = [];
  let source = "Core Liquid Fallback";

  try {
    const rows = await runWithProviderTelemetry("binance", async () => {
      const resp = await fetch("https://data-api.binance.vision/api/v3/ticker/24hr", {
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) throw new Error(`Binance ticker/24hr ${resp.status}`);
      return (await resp.json()) as any[];
    });
    if (Array.isArray(rows)) {
      for (const r of rows) {
        const sym = String(r?.symbol || "").toUpperCase();
        const qVol = Number(r?.quoteVolume || 0);
        if (!sym.endsWith("USDT")) continue;
        if (STABLE_OR_LEVERAGED_RE.test(sym)) continue;
        if (qVol >= 15_000_000) {
          collected.push({ symbol: sym, quoteVol: qVol });
        }
      }
      source = "Binance Live 24h Discovery";
    }
  } catch {
    // fallback to Bybit tickers
    try {
      const json = await runWithProviderTelemetry("bybit", async () => {
        const resp = await fetch("https://api.bybit.com/v5/market/tickers?category=spot", {
          signal: AbortSignal.timeout(4500),
        });
        if (!resp.ok) throw new Error(`Bybit tickers ${resp.status}`);
        return (await resp.json()) as any;
      });
      const list = json?.result?.list ?? [];
      for (const r of list) {
        const sym = String(r?.symbol || "").toUpperCase();
        const qVol = Number(r?.turnover24h || 0);
        if (!sym.endsWith("USDT") || STABLE_OR_LEVERAGED_RE.test(sym)) continue;
        if (qVol >= 10_000_000) {
          collected.push({ symbol: sym, quoteVol: qVol });
        }
      }
      source = "Bybit Live 24h Discovery";
    } catch {
      // use core liquid fallback
    }
  }

  collected.sort((a, b) => b.quoteVol - a.quoteVol);
  const discovered = collected.map((c) => c.symbol);
  const merged = Array.from(new Set([...CORE_CRYPTO_PAIRS.slice(0, 5), ...discovered, ...CORE_CRYPTO_PAIRS])).slice(
    0,
    Math.max(limit, 24)
  );

  cryptoDiscoveryCache = {
    expiresAt: Date.now() + 5 * 60_000,
    pairs: merged,
    source,
  };
  return { pairs: merged.slice(0, limit), source };
}

export function getProviderSupportForSymbol(rawSymbol: string): SymbolProviderSupport {
  const inst = normalizeSymbol(rawSymbol);
  const hasOanda = Boolean((process.env.OANDA_API_KEY || "").trim());
  const hasFinnhub = Boolean((process.env.FINNHUB_API_KEY || "").trim());
  const hasTwelveData = Boolean((process.env.TWELVEDATA_API_KEY || "").trim());

  if (inst.assetClass === "crypto") {
    const providers: Array<Exclude<PreferredExchange, "auto">> = ["binance", "bybit", "okx", "coinbase", "gate"];
    if (hasTwelveData && inst.twelveDataSymbol) providers.push("twelvedata");
    providers.push("yahoo");
    return {
      symbol: inst.display,
      assetClass: "crypto",
      supportedProviders: providers,
      recommendedProvider: "binance",
      wsSupported: true,
      reason: "Crypto spot & perpetual derivatives supported via Binance/Bybit/OKX/Coinbase live feeds.",
    };
  }

  const providers: Array<Exclude<PreferredExchange, "auto">> = [];
  if (hasOanda && inst.oandaInstrument) providers.push("oanda");
  if (hasFinnhub && inst.finnhubSymbol) providers.push("finnhub");
  if (hasTwelveData && inst.twelveDataSymbol) providers.push("twelvedata");
  providers.push("yahoo");

  const recommended = providers[0];
  const wsActive = Boolean(
    (hasOanda && (process.env.OANDA_ACCOUNT_ID || "").trim() && inst.oandaInstrument) ||
      (hasFinnhub && inst.finnhubSymbol)
  );
  const label =
    inst.assetClass === "forex"
      ? "Forex pair"
      : inst.assetClass === "commodity"
        ? "Commodity / metal"
        : inst.assetClass === "index"
          ? "Global index"
          : inst.assetClass === "bond"
            ? "Bond / Treasury yield"
            : "Equity";
  return {
    symbol: inst.display,
    assetClass: inst.assetClass,
    supportedProviders: providers,
    recommendedProvider: recommended,
    wsSupported: wsActive,
    reason:
      recommended !== "yahoo"
        ? `${label} (${inst.display}) connected via ${recommended.toUpperCase()} real-time market feed${wsActive ? " (live tick streaming enabled)" : ""}.`
        : `${label} (${inst.display}) uses fast Yahoo Finance 1m intraday quote sync (~3.5s refresh). Add OANDA_API_KEY, FINNHUB_API_KEY, or TWELVEDATA_API_KEY in Secrets for sub-second institutional feeds.`,
  };
}

export async function fetchMarketOHLCV(
  rawSymbol: string,
  rawTimeframe: string,
  limit = 260,
  preferredExchange: PreferredExchange = "auto",
  bypassCache = false
): Promise<MarketDataResult> {
  const instrument = normalizeSymbol(rawSymbol);
  const tf = normalizeTimeframe(rawTimeframe);
  const cacheKey = `${instrument.display}::${tf}::${limit}::${preferredExchange}`;
  const cached = cache.get(cacheKey);
  if (!bypassCache && cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.data,
      feedStatus: cached.data.feedStatus
        ? { ...cached.data.feedStatus, dataFreshness: "historical_cache" }
        : undefined,
    };
  }

  let res: { source: string; bars: OHLCVBar[]; note?: string; marketTimeMs?: number } | null = null;
  const errors: string[] = [];
  let providerWarning: string | undefined;

  if (
    preferredExchange !== "auto" &&
    instrument.assetClass !== "crypto" &&
    ["binance", "bybit", "okx", "coinbase", "gate"].includes(preferredExchange)
  ) {
    providerWarning = `${preferredExchange.toUpperCase()} does not cover ${instrument.display} (${instrument.assetClass}). Routed automatically to ${getProviderSupportForSymbol(rawSymbol).recommendedProvider.toUpperCase()}.`;
  }

  const tryProvider = async (provider: Exclude<PreferredExchange, "auto">) => {
    if (provider === "binance" && instrument.binanceSymbol) {
      return await runWithProviderTelemetry("binance", () => fetchBinanceKlines(instrument.binanceSymbol!, tf, limit));
    }
    if (provider === "okx" && instrument.okxInstId) {
      return await runWithProviderTelemetry("okx", () => fetchOkxKlines(instrument.okxInstId!, tf, limit));
    }
    if (provider === "bybit" && instrument.bybitSymbol) {
      return await runWithProviderTelemetry("bybit", () => fetchBybitKlines(instrument.bybitSymbol!, tf, limit));
    }
    if (provider === "coinbase" && instrument.coinbasePair) {
      return await runWithProviderTelemetry("coinbase", () => fetchCoinbaseKlines(instrument.coinbasePair!, tf, limit));
    }
    if (provider === "gate" && instrument.gatePair) {
      return await runWithProviderTelemetry("gate", () => fetchGateKlines(instrument.gatePair!, tf, limit));
    }
    if (provider === "oanda" && instrument.oandaInstrument && (process.env.OANDA_API_KEY || "").trim()) {
      return await runWithProviderTelemetry("oanda", () => fetchOandaKlines(instrument.oandaInstrument!, tf, limit));
    }
    if (provider === "finnhub" && instrument.finnhubSymbol && (process.env.FINNHUB_API_KEY || "").trim()) {
      return await runWithProviderTelemetry("finnhub", () =>
        fetchFinnhubKlines(instrument.finnhubSymbol!, tf, limit, instrument.assetClass)
      );
    }
    if (provider === "twelvedata" && instrument.twelveDataSymbol && (process.env.TWELVEDATA_API_KEY || "").trim()) {
      return await runWithProviderTelemetry("twelvedata", () =>
        fetchTwelveDataKlines(instrument.twelveDataSymbol!, tf, limit)
      );
    }
    if (provider === "yahoo") {
      return await runWithProviderTelemetry("yahoo", () => fetchYahooKlines(instrument.yahooSymbol, tf, limit));
    }
    return null;
  };

  const configuredNonCrypto: Array<Exclude<PreferredExchange, "auto">> = [];
  if ((process.env.OANDA_API_KEY || "").trim()) configuredNonCrypto.push("oanda");
  if ((process.env.FINNHUB_API_KEY || "").trim()) configuredNonCrypto.push("finnhub");
  if ((process.env.TWELVEDATA_API_KEY || "").trim()) configuredNonCrypto.push("twelvedata");
  configuredNonCrypto.push("yahoo");

  const order: Array<Exclude<PreferredExchange, "auto">> =
    preferredExchange !== "auto"
      ? [preferredExchange, "binance", "bybit", "okx", "coinbase", "gate", ...configuredNonCrypto]
      : instrument.assetClass === "crypto"
        ? ["binance", "bybit", "okx", "coinbase", "gate", "yahoo"]
        : configuredNonCrypto;

  const tried = new Set<string>();
  for (const provider of order) {
    if (tried.has(provider)) continue;
    tried.add(provider);
    try {
      const attempt = await tryProvider(provider);
      if (attempt) {
        res = attempt;
        break;
      }
    } catch (e) {
      errors.push(`${provider}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (!res) {
    throw new Error(
      `Unable to load live OHLCV data for ${instrument.display} (${tf}). ${errors.join("; ")}`
    );
  }

  const trimmed = dedupeSortBars(res.bars).slice(-limit);
  const incompleteAggregatedBars = Number((res as any).incompleteAggregatedBars || 0);
  const missingCandleGaps = detectMissingCandleGaps(trimmed, tf, instrument.assetClass);
  const priceSpikeAnomalies = detectPriceSpikeAnomalies(trimmed, instrument.assetClass);
  const marketMeta = getInstrumentMarketMetadata(instrument.display);

  const isYahoo = res.source.toLowerCase().includes("yahoo");
  const yahooFresh = Boolean(isYahoo && res.marketTimeMs && Date.now() - res.marketTimeMs < 120_000);
  const lastBarMs = trimmed[trimmed.length - 1]?.time ?? 0;
  const maxStaleByTfMs: Record<Timeframe, number> = {
    "1m": 30 * 60_000,
    "3m": 45 * 60_000,
    "5m": 60 * 60_000,
    "15m": 2 * 3_600_000,
    "30m": 4 * 3_600_000,
    "1h": 8 * 3_600_000,
    "4h": 24 * 3_600_000,
    "1d": 7 * 24 * 3_600_000,
    "1w": 21 * 24 * 3_600_000,
    "1M": 90 * 24 * 3_600_000,
  };
  const barAgeMs = lastBarMs > 0 ? Date.now() - lastBarMs : Number.POSITIVE_INFINITY;
  const isStale = barAgeMs > (maxStaleByTfMs[tf] ?? 12 * 3_600_000);
  const computedFreshness: MarketDataFreshness = isStale
    ? "stale"
    : isYahoo
      ? yahooFresh
        ? "live_rest"
        : "delayed"
      : "live_rest";
  const combinedWarning = [
    providerWarning,
    marketMeta.weekendClosed ? marketMeta.sessionNote : undefined,
    isStale ? `Latest ${tf.toUpperCase()} candle is stale (${Math.round(barAgeMs / 60_000)}m old).` : undefined,
    missingCandleGaps > 0 ? `${missingCandleGaps} missing-candle timestamp gap(s) detected.` : undefined,
    priceSpikeAnomalies > 0 ? `${priceSpikeAnomalies} extreme price-spike candle(s) detected.` : undefined,
    incompleteAggregatedBars > 0
      ? `${incompleteAggregatedBars} historical 4H buckets had fewer than 4 constituent 1H candles.`
      : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  const support = getProviderSupportForSymbol(rawSymbol);
  const out: MarketDataResult = {
    instrument,
    timeframe: tf,
    source: res.source,
    bars: trimmed,
    note: combinedWarning || res.note,
    feedStatus: {
      provider: res.source,
      dataFreshness: computedFreshness,
      lastUpdatedAt: new Date().toISOString(),
      wsSupported: support.wsSupported,
      incompleteAggregatedBars,
      missingCandleGaps,
      priceSpikeAnomalies,
      sessionOpen: marketMeta.isSessionLikelyOpen,
      sessionNote: marketMeta.sessionNote,
      warning: combinedWarning || undefined,
    },
  };
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: out });
  return out;
}

const microCache = new Map<string, { expiresAt: number; data: LiveMicrostructureSnapshot }>();

async function fetchBinanceMicrostructure(binanceSymbol: string): Promise<LiveMicrostructureSnapshot> {
  const hosts = ["https://data-api.binance.vision", "https://api.binance.com"];
  const spotData = await Promise.any(
    hosts.map(async (host) => {
      const [depthResp, tradesResp, tickerResp] = await Promise.all([
        fetch(`${host}/api/v3/depth?symbol=${encodeURIComponent(binanceSymbol)}&limit=15`, {
          signal: AbortSignal.timeout(4000),
        }),
        fetch(`${host}/api/v3/trades?symbol=${encodeURIComponent(binanceSymbol)}&limit=20`, {
          signal: AbortSignal.timeout(4000),
        }),
        fetch(`${host}/api/v3/ticker/24hr?symbol=${encodeURIComponent(binanceSymbol)}`, {
          signal: AbortSignal.timeout(4000),
        }),
      ]);
      if (!depthResp.ok) throw new Error(`Binance depth ${depthResp.status}`);
      const depth = (await depthResp.json()) as { bids?: [string, string][]; asks?: [string, string][] };
      const trades = tradesResp.ok ? ((await tradesResp.json()) as any[]) : [];
      const ticker = tickerResp.ok ? ((await tickerResp.json()) as any) : null;
      return { host, depth, trades, ticker };
    })
  );

  const bids: OrderBookLevel[] = (spotData.depth.bids || [])
    .slice(0, 12)
    .map(([p, s]) => ({ price: Number(p), size: Number(s) }))
    .filter((x) => Number.isFinite(x.price) && Number.isFinite(x.size));
  const asks: OrderBookLevel[] = (spotData.depth.asks || [])
    .slice(0, 12)
    .map(([p, s]) => ({ price: Number(p), size: Number(s) }))
    .filter((x) => Number.isFinite(x.price) && Number.isFinite(x.size));

  const bestBid = bids[0]?.price ?? null;
  const bestAsk = asks[0]?.price ?? null;
  const lastPrice =
    Number(spotData.ticker?.lastPrice) ||
    (bestBid && bestAsk ? (bestBid + bestAsk) / 2 : null);
  const spreadBps =
    bestBid && bestAsk && bestBid > 0
      ? Number((((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 10000).toFixed(2))
      : null;

  const bidVol = bids.slice(0, 10).reduce((s, l) => s + l.size, 0);
  const askVol = asks.slice(0, 10).reduce((s, l) => s + l.size, 0);
  const imbalancePct =
    bidVol + askVol > 0 ? Number((((bidVol - askVol) / (bidVol + askVol)) * 100).toFixed(1)) : null;

  const recentTrades: RecentTradePrint[] = (Array.isArray(spotData.trades) ? spotData.trades : [])
    .slice(-16)
    .reverse()
    .map((t, i) => ({
      id: String(t.id ?? i),
      price: Number(t.price),
      qty: Number(t.qty),
      side: t.isBuyerMaker ? "sell" : "buy",
      time: new Date(Number(t.time || Date.now())).toISOString(),
    }));

  // Derivatives metadata: try Binance FAPI first, fall back to Bybit Linear if geo-blocked
  let fundingRatePct: number | null = null;
  let nextFundingTime: string | null = null;
  let openInterest: number | null = null;
  let derivativesNote = "Spot feed active.";

  try {
    const [premResp, oiResp] = await Promise.all([
      fetch(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${encodeURIComponent(binanceSymbol)}`, {
        signal: AbortSignal.timeout(3000),
      }),
      fetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${encodeURIComponent(binanceSymbol)}`, {
        signal: AbortSignal.timeout(3000),
      }),
    ]);
    if (premResp.ok) {
      const prem = (await premResp.json()) as any;
      const fr = Number(prem.lastFundingRate);
      if (Number.isFinite(fr)) {
        fundingRatePct = Number((fr * 100).toFixed(4));
        nextFundingTime = prem.nextFundingTime ? new Date(Number(prem.nextFundingTime)).toISOString() : null;
      }
    }
    if (oiResp.ok) {
      const oi = (await oiResp.json()) as any;
      const oiNum = Number(oi.openInterest);
      if (Number.isFinite(oiNum)) openInterest = oiNum;
    }
    if (fundingRatePct !== null || openInterest !== null) {
      derivativesNote = "Binance USD-M Perpetual funding & open interest synced.";
    }
  } catch {
    // fallback silently to Bybit Linear derivatives below
  }

  if (fundingRatePct === null || openInterest === null) {
    try {
      const bybTickResp = await fetch(
        `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${encodeURIComponent(binanceSymbol)}`,
        { signal: AbortSignal.timeout(3000) }
      );
      if (bybTickResp.ok) {
        const bybJson = (await bybTickResp.json()) as any;
        const item = bybJson?.result?.list?.[0];
        if (item) {
          if (fundingRatePct === null && item.fundingRate != null) {
            fundingRatePct = Number((Number(item.fundingRate) * 100).toFixed(4));
            nextFundingTime = item.nextFundingTime
              ? new Date(Number(item.nextFundingTime)).toISOString()
              : null;
          }
          if (openInterest === null && item.openInterest != null) {
            openInterest = Number(item.openInterest);
          }
          derivativesNote = "Derivatives funding & OI bridged from Bybit Linear V5.";
        }
      }
    } catch {
      derivativesNote = "Derivatives funding/OI unavailable for this contract or region.";
    }
  }

  return {
    symbol: binanceSymbol,
    assetClass: "crypto",
    provider: "Binance",
    dataFreshness: "live_rest",
    fetchedAt: new Date().toISOString(),
    lastPrice,
    bestBid,
    bestAsk,
    spreadBps,
    bidVolumeTop10: Number(bidVol.toFixed(4)),
    askVolumeTop10: Number(askVol.toFixed(4)),
    orderBookImbalancePct: imbalancePct,
    bids,
    asks,
    recentTrades,
    volume24h: spotData.ticker?.volume ? Number(spotData.ticker.volume) : null,
    fundingRatePct,
    nextFundingTime,
    openInterest,
    derivativesNote,
  };
}

async function fetchBybitMicrostructure(bybitSymbol: string): Promise<LiveMicrostructureSnapshot> {
  const [obResp, tradesResp, spotTickResp, linTickResp] = await Promise.all([
    fetch(`https://api.bybit.com/v5/market/orderbook?category=spot&symbol=${encodeURIComponent(bybitSymbol)}&limit=15`, {
      signal: AbortSignal.timeout(4000),
    }),
    fetch(`https://api.bybit.com/v5/market/recent-trade?category=spot&symbol=${encodeURIComponent(bybitSymbol)}&limit=20`, {
      signal: AbortSignal.timeout(4000),
    }),
    fetch(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(bybitSymbol)}`, {
      signal: AbortSignal.timeout(4000),
    }),
    fetch(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${encodeURIComponent(bybitSymbol)}`, {
      signal: AbortSignal.timeout(3500),
    }).catch(() => null),
  ]);

  if (!obResp.ok) throw new Error(`Bybit orderbook ${obResp.status}`);
  const obJson = (await obResp.json()) as any;
  const bids: OrderBookLevel[] = (obJson?.result?.b || [])
    .slice(0, 12)
    .map(([p, s]: [string, string]) => ({ price: Number(p), size: Number(s) }));
  const asks: OrderBookLevel[] = (obJson?.result?.a || [])
    .slice(0, 12)
    .map(([p, s]: [string, string]) => ({ price: Number(p), size: Number(s) }));

  const tradesJson = tradesResp.ok ? ((await tradesResp.json()) as any) : null;
  const spotTickJson = spotTickResp.ok ? ((await spotTickResp.json()) as any) : null;
  const linTickJson = linTickResp && linTickResp.ok ? ((await linTickResp.json()) as any) : null;

  const spotTick = spotTickJson?.result?.list?.[0];
  const linTick = linTickJson?.result?.list?.[0];

  const bestBid = bids[0]?.price ?? (spotTick?.bid1Price ? Number(spotTick.bid1Price) : null);
  const bestAsk = asks[0]?.price ?? (spotTick?.ask1Price ? Number(spotTick.ask1Price) : null);
  const lastPrice = spotTick?.lastPrice ? Number(spotTick.lastPrice) : bestBid && bestAsk ? (bestBid + bestAsk) / 2 : null;
  const spreadBps =
    bestBid && bestAsk && bestBid > 0
      ? Number((((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 10000).toFixed(2))
      : null;

  const bidVol = bids.slice(0, 10).reduce((s, l) => s + l.size, 0);
  const askVol = asks.slice(0, 10).reduce((s, l) => s + l.size, 0);
  const imbalancePct =
    bidVol + askVol > 0 ? Number((((bidVol - askVol) / (bidVol + askVol)) * 100).toFixed(1)) : null;

  const recentTrades: RecentTradePrint[] = (tradesJson?.result?.list || [])
    .slice(0, 16)
    .map((t: any, i: number) => ({
      id: String(t.execId ?? i),
      price: Number(t.price),
      qty: Number(t.size),
      side: String(t.side).toLowerCase() === "sell" ? "sell" : "buy",
      time: new Date(Number(t.time || Date.now())).toISOString(),
    }));

  const fundingRatePct =
    linTick?.fundingRate != null ? Number((Number(linTick.fundingRate) * 100).toFixed(4)) : null;
  const nextFundingTime = linTick?.nextFundingTime
    ? new Date(Number(linTick.nextFundingTime)).toISOString()
    : null;
  const openInterest = linTick?.openInterest != null ? Number(linTick.openInterest) : null;

  return {
    symbol: bybitSymbol,
    assetClass: "crypto",
    provider: "Bybit V5",
    dataFreshness: "live_rest",
    fetchedAt: new Date().toISOString(),
    lastPrice,
    bestBid,
    bestAsk,
    spreadBps,
    bidVolumeTop10: Number(bidVol.toFixed(4)),
    askVolumeTop10: Number(askVol.toFixed(4)),
    orderBookImbalancePct: imbalancePct,
    bids,
    asks,
    recentTrades,
    volume24h: spotTick?.volume24h ? Number(spotTick.volume24h) : null,
    fundingRatePct,
    nextFundingTime,
    openInterest,
    derivativesNote: linTick
      ? "Bybit Linear V5 perpetual funding & open interest active."
      : "Spot order book & trades active (no perpetual contract matched).",
  };
}

export async function fetchLiveMarketMicrostructure(
  rawSymbol: string,
  preferredExchange: PreferredExchange = "auto"
): Promise<LiveMicrostructureSnapshot> {
  const inst = normalizeSymbol(rawSymbol);
  const key = `${inst.display}::${preferredExchange}`;
  const cached = microCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (inst.assetClass === "crypto") {
    const order =
      preferredExchange === "bybit"
        ? ["bybit", "binance"]
        : ["binance", "bybit"];
    const errs: string[] = [];
    for (const ex of order) {
      try {
        const snap =
          ex === "bybit" && inst.bybitSymbol
            ? await fetchBybitMicrostructure(inst.bybitSymbol)
            : inst.binanceSymbol
              ? await fetchBinanceMicrostructure(inst.binanceSymbol)
              : null;
        if (snap) {
          microCache.set(key, { expiresAt: Date.now() + 8_000, data: snap });
          return snap;
        }
      } catch (e) {
        errs.push(`${ex}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return {
      symbol: inst.display,
      assetClass: inst.assetClass,
      provider: preferredExchange.toUpperCase(),
      dataFreshness: "unavailable",
      fetchedAt: new Date().toISOString(),
      lastPrice: null,
      bestBid: null,
      bestAsk: null,
      spreadBps: null,
      bidVolumeTop10: 0,
      askVolumeTop10: 0,
      orderBookImbalancePct: null,
      bids: [],
      asks: [],
      recentTrades: [],
      volume24h: null,
      fundingRatePct: null,
      nextFundingTime: null,
      openInterest: null,
      derivativesNote: `Microstructure unavailable (${errs.join("; ")})`,
    };
  }

  // Non-crypto (Forex / Commodities / Indices / Equities): check OANDA / Finnhub live quotes first, then fast 1m Yahoo live quote
  const oandaKey = (process.env.OANDA_API_KEY || "").trim();
  const oandaAcct = (process.env.OANDA_ACCOUNT_ID || "").trim();
  if (oandaKey && oandaAcct && inst.oandaInstrument) {
    try {
      const pUrl = `${getOandaBaseUrl()}/v3/accounts/${encodeURIComponent(oandaAcct)}/pricing?instruments=${encodeURIComponent(inst.oandaInstrument)}`;
      const pResp = await fetch(pUrl, {
        headers: { Authorization: `Bearer ${oandaKey}` },
        signal: AbortSignal.timeout(3500),
      });
      if (pResp.ok) {
        const pJson = (await pResp.json()) as { prices?: any[] };
        const priceObj = pJson.prices?.[0];
        if (priceObj) {
          const bestBid = priceObj.bids?.[0]?.price ? Number(priceObj.bids[0].price) : null;
          const bestAsk = priceObj.asks?.[0]?.price ? Number(priceObj.asks[0].price) : null;
          const mid = bestBid && bestAsk ? (bestBid + bestAsk) / 2 : bestBid ?? bestAsk ?? null;
          const spreadBps =
            bestBid && bestAsk && bestBid > 0
              ? Number((((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 10000).toFixed(2))
              : null;
          const snap: LiveMicrostructureSnapshot = {
            symbol: inst.display,
            assetClass: inst.assetClass,
            provider: "OANDA v20 Live",
            dataFreshness: "live_rest",
            fetchedAt: new Date().toISOString(),
            lastPrice: mid,
            bestBid,
            bestAsk,
            spreadBps,
            bidVolumeTop10: 0,
            askVolumeTop10: 0,
            orderBookImbalancePct: null,
            bids: bestBid ? [{ price: bestBid, size: 1 }] : [],
            asks: bestAsk ? [{ price: bestAsk, size: 1 }] : [],
            recentTrades: [],
            volume24h: null,
            fundingRatePct: null,
            nextFundingTime: null,
            openInterest: null,
            derivativesNote: `Live OANDA v20 institutional bid/ask pricing synced for ${inst.oandaInstrument}.`,
          };
          microCache.set(key, { expiresAt: Date.now() + 2_500, data: snap });
          return snap;
        }
      }
    } catch {
      // fall through cleanly to Finnhub or Yahoo
    }
  }

  const finnhubKey = (process.env.FINNHUB_API_KEY || "").trim();
  if (finnhubKey && inst.finnhubSymbol && (inst.assetClass === "equity" || inst.assetClass === "bond") && !inst.finnhubSymbol.includes(":")) {
    try {
      const fResp = await fetch(
        `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(inst.finnhubSymbol)}&token=${encodeURIComponent(finnhubKey)}`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (fResp.ok) {
        const q = (await fResp.json()) as { c?: number; t?: number };
        if (Number.isFinite(Number(q.c)) && Number(q.c) > 0) {
          const snap: LiveMicrostructureSnapshot = {
            symbol: inst.display,
            assetClass: inst.assetClass,
            provider: "Finnhub Live",
            dataFreshness: "live_rest",
            fetchedAt: new Date().toISOString(),
            lastPrice: Number(q.c),
            bestBid: null,
            bestAsk: null,
            spreadBps: null,
            bidVolumeTop10: 0,
            askVolumeTop10: 0,
            orderBookImbalancePct: null,
            bids: [],
            asks: [],
            recentTrades: [],
            volume24h: null,
            fundingRatePct: null,
            nextFundingTime: null,
            openInterest: null,
            derivativesNote: `Real-time Finnhub quote active for ${inst.finnhubSymbol}.`,
          };
          microCache.set(key, { expiresAt: Date.now() + 2_500, data: snap });
          return snap;
        }
      }
    } catch {
      // fall through to Yahoo
    }
  }

  try {
    // Use 1m intraday bars when available for near-real-time non-crypto quote freshness
    const hosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
    let lastBar: OHLCVBar | undefined;
    let regularMarketPrice: number | null = null;
    let fresh = false;

    for (const host of hosts) {
      try {
        const url = `${host}/v8/finance/chart/${encodeURIComponent(inst.yahooSymbol)}?interval=1m&range=1d`;
        const resp = await fetch(url, {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(4000),
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as any;
        const result = json?.chart?.result?.[0];
        const meta = result?.meta || {};
        if (Number.isFinite(Number(meta.regularMarketPrice))) {
          regularMarketPrice = Number(meta.regularMarketPrice);
        }
        const mktTime = Number(meta.regularMarketTime) * 1000;
        if (Number.isFinite(mktTime) && Date.now() - mktTime < 120_000) {
          fresh = true;
        }
        const tsArr: number[] = result?.timestamp || [];
        const q = result?.indicators?.quote?.[0] || {};
        for (let i = tsArr.length - 1; i >= 0; i--) {
          if (q.close?.[i] != null) {
            lastBar = {
              time: tsArr[i] * 1000,
              date: formatBarDate(tsArr[i] * 1000, "5m"),
              open: Number(q.open?.[i] ?? q.close[i]),
              high: Number(q.high?.[i] ?? q.close[i]),
              low: Number(q.low?.[i] ?? q.close[i]),
              close: Number(q.close[i]),
              volume: Number(q.volume?.[i] ?? 0),
            };
            break;
          }
        }
        if (regularMarketPrice !== null || lastBar) break;
      } catch {
        // try next host
      }
    }

    const finalPrice = regularMarketPrice ?? lastBar?.close ?? null;
    const snap: LiveMicrostructureSnapshot = {
      symbol: inst.display,
      assetClass: inst.assetClass,
      provider: "Yahoo Finance (1m Live)",
      dataFreshness: fresh ? "live_rest" : "delayed",
      fetchedAt: new Date().toISOString(),
      lastPrice: finalPrice,
      bestBid: null,
      bestAsk: null,
      spreadBps: null,
      bidVolumeTop10: 0,
      askVolumeTop10: 0,
      orderBookImbalancePct: null,
      bids: [],
      asks: [],
      recentTrades: [],
      volume24h: lastBar?.volume ?? null,
      fundingRatePct: null,
      nextFundingTime: null,
      openInterest: null,
      derivativesNote: fresh
        ? `Live 1-minute ${inst.assetClass} quote active for ${inst.display} (~3.5s polling).`
        : `Latest ${inst.assetClass} quote synced for ${inst.display} (market outside active tick or delayed exchange feed).`,
      note: `${inst.display} fast 1m quote sync active.`,
    };
    microCache.set(key, { expiresAt: Date.now() + 3_000, data: snap });
    return snap;
  } catch (err) {
    return {
      symbol: inst.display,
      assetClass: inst.assetClass,
      provider: "Yahoo Finance",
      dataFreshness: "unavailable",
      fetchedAt: new Date().toISOString(),
      lastPrice: null,
      bestBid: null,
      bestAsk: null,
      spreadBps: null,
      bidVolumeTop10: 0,
      askVolumeTop10: 0,
      orderBookImbalancePct: null,
      bids: [],
      asks: [],
      recentTrades: [],
      volume24h: null,
      fundingRatePct: null,
      nextFundingTime: null,
      openInterest: null,
      derivativesNote: err instanceof Error ? err.message : "Feed unavailable",
    };
  }
}

