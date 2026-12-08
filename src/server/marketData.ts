export interface OHLCVBar {
  time: number; // unix ms
  date: string; // ISO string or YYYY-MM-DD HH:mm
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Timeframe = "5m" | "15m" | "30m" | "1h" | "4h" | "1d" | "1w" | "1M";
export type PreferredExchange = "auto" | "binance" | "okx" | "bybit" | "gate" | "yahoo";

export type MarketDataFreshness =
  | "live_ws"
  | "live_rest"
  | "delayed"
  | "historical_cache"
  | "unavailable";

export interface NormalizedInstrument {
  raw: string;
  display: string;
  assetClass: "crypto" | "forex" | "commodity" | "equity";
  binanceSymbol?: string;
  okxInstId?: string;
  bybitSymbol?: string;
  gatePair?: string;
  yahooSymbol: string;
}

export interface MarketFeedStatus {
  provider: string;
  dataFreshness: MarketDataFreshness;
  lastUpdatedAt: string;
  wsSupported: boolean;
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
        gatePair: `${base}_${quote}`,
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
      gatePair: `${base}_USDT`,
      yahooSymbol: `${base}-USD`,
    };
  }

  // Precious metals / commodities (MT5 / Exness standard symbols)
  if (compact === "XAUUSD" || compact === "GOLD" || compact === "GC=F") {
    return { raw: rawInput, display: "XAUUSD", assetClass: "commodity", yahooSymbol: "GC=F" };
  }
  if (compact === "XAGUSD" || compact === "SILVER" || compact === "SI=F") {
    return { raw: rawInput, display: "XAGUSD", assetClass: "commodity", yahooSymbol: "SI=F" };
  }
  if (compact === "USOIL" || compact === "WTI" || compact === "CL=F" || compact === "USOILM") {
    return { raw: rawInput, display: "USOIL", assetClass: "commodity", yahooSymbol: "CL=F" };
  }
  if (compact === "US30" || compact === "DJI" || compact === "DJ30") {
    return { raw: rawInput, display: "US30", assetClass: "equity", yahooSymbol: "^DJI" };
  }
  if (compact === "NAS100" || compact === "USTEC" || compact === "NDX") {
    return { raw: rawInput, display: "NAS100", assetClass: "equity", yahooSymbol: "^NDX" };
  }
  if (compact === "SPX500" || compact === "US500" || compact === "SPX") {
    return { raw: rawInput, display: "US500", assetClass: "equity", yahooSymbol: "^GSPC" };
  }

  // Major FX pairs
  if (/^(EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY){2}$/.test(compact) && compact.length === 6) {
    return {
      raw: rawInput,
      display: compact,
      assetClass: "forex",
      yahooSymbol: `${compact}=X`,
    };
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
    yahooSymbol: yahooSym,
  };
}

function formatBarDate(ms: number, tf: Timeframe): string {
  const iso = new Date(ms).toISOString();
  return tf === "1d" || tf === "1w" || tf === "1M" ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
}

function dedupeSortBars(bars: OHLCVBar[]): OHLCVBar[] {
  const byTime = new Map<number, OHLCVBar>();
  for (const b of bars) {
    if (Number.isFinite(b.time) && Number.isFinite(b.close)) {
      byTime.set(b.time, b);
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

    // Bybit returns newest first: [startTime, open, high, low, close, volume, turnover]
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

async function fetchGateKlines(
  pair: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const intervalMap: Record<Timeframe, string> = {
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "7d",
    "1M": "30d",
  };
  const url = `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${encodeURIComponent(pair)}&interval=${intervalMap[tf]}&limit=${Math.min(limit, 1000)}`;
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
  return { source: "Gate.io", bars: dedupeSortBars(bars) };
}

function aggregateHourlyTo4h(hourly: OHLCVBar[]): OHLCVBar[] {
  const buckets = new Map<number, OHLCVBar>();
  const fourHoursMs = 4 * 3600_000;
  for (const bar of hourly) {
    const bucket = Math.floor(bar.time / fourHoursMs) * fourHoursMs;
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, {
        time: bucket,
        date: formatBarDate(bucket, "4h"),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchYahooKlines(
  yahooSymbol: string,
  tf: Timeframe,
  limit = 260
): Promise<{ source: string; bars: OHLCVBar[]; note?: string }> {
  const extended = limit > 350;
  const configMap: Record<Timeframe, { interval: string; range: string; aggregate4h?: boolean }> = {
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
      if (cfg.aggregate4h) {
        return {
          source: "Yahoo Finance (1H->4H aggregated)",
          bars: aggregateHourlyTo4h(bars),
          note: "4H bars aggregated from Yahoo Finance 1H series.",
        };
      }
      return { source: "Yahoo Finance", bars };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr ?? new Error("Yahoo Finance unavailable");
}

export function getProviderSupportForSymbol(rawSymbol: string): SymbolProviderSupport {
  const inst = normalizeSymbol(rawSymbol);
  if (inst.assetClass === "crypto") {
    return {
      symbol: inst.display,
      assetClass: "crypto",
      supportedProviders: ["binance", "bybit", "okx", "gate", "yahoo"],
      recommendedProvider: "binance",
      wsSupported: true,
      reason: "Crypto spot & perpetual derivatives supported via Binance/Bybit WebSocket & REST.",
    };
  }
  const label =
    inst.assetClass === "forex"
      ? "Forex pair"
      : inst.assetClass === "commodity"
        ? "Commodity / metal"
        : "Index / Equity";
  return {
    symbol: inst.display,
    assetClass: inst.assetClass,
    supportedProviders: ["yahoo"],
    recommendedProvider: "yahoo",
    wsSupported: false,
    reason: `${label} (${inst.display}) is not listed on Binance or Bybit spot feeds; routed to Yahoo Finance delayed/REST market feed.`,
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

  let res: { source: string; bars: OHLCVBar[]; note?: string } | null = null;
  const errors: string[] = [];
  let providerWarning: string | undefined;

  if (preferredExchange !== "auto" && instrument.assetClass !== "crypto" && preferredExchange !== "yahoo") {
    providerWarning = `${preferredExchange.toUpperCase()} does not cover ${instrument.display} (${instrument.assetClass}). Routed automatically to Yahoo Finance.`;
  }

  const tryProvider = async (provider: Exclude<PreferredExchange, "auto">) => {
    if (provider === "binance" && instrument.binanceSymbol) {
      return await fetchBinanceKlines(instrument.binanceSymbol, tf, limit);
    }
    if (provider === "okx" && instrument.okxInstId) {
      return await fetchOkxKlines(instrument.okxInstId, tf, limit);
    }
    if (provider === "bybit" && instrument.bybitSymbol) {
      return await fetchBybitKlines(instrument.bybitSymbol, tf, limit);
    }
    if (provider === "gate" && instrument.gatePair) {
      return await fetchGateKlines(instrument.gatePair, tf, limit);
    }
    if (provider === "yahoo") {
      return await fetchYahooKlines(instrument.yahooSymbol, tf, limit);
    }
    return null;
  };

  const order: Array<Exclude<PreferredExchange, "auto">> =
    preferredExchange !== "auto"
      ? [preferredExchange, "binance", "bybit", "okx", "gate", "yahoo"]
      : instrument.assetClass === "crypto"
        ? ["binance", "bybit", "okx", "gate", "yahoo"]
        : ["yahoo"];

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

  const trimmed = res.bars.slice(-limit);
  const isYahoo = res.source.toLowerCase().includes("yahoo");
  const out: MarketDataResult = {
    instrument,
    timeframe: tf,
    source: res.source,
    bars: trimmed,
    note: providerWarning || res.note,
    feedStatus: {
      provider: res.source,
      dataFreshness: isYahoo ? "delayed" : "live_rest",
      lastUpdatedAt: new Date().toISOString(),
      wsSupported: instrument.assetClass === "crypto",
      warning: providerWarning,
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

  // Non-crypto (Forex / Commodities / Indices / Equities): Yahoo quote snapshot (never fake order book)
  try {
    const y = await fetchYahooKlines(inst.yahooSymbol, "5m", 30);
    const lastBar = y.bars[y.bars.length - 1];
    const snap: LiveMicrostructureSnapshot = {
      symbol: inst.display,
      assetClass: inst.assetClass,
      provider: "Yahoo Finance",
      dataFreshness: "delayed",
      fetchedAt: new Date().toISOString(),
      lastPrice: lastBar?.close ?? null,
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
      derivativesNote: `Order book depth & crypto funding rates do not apply to ${inst.assetClass} feeds (${inst.display}). Latest delayed OHLC quote is synced.`,
      note: `${inst.display} uses Yahoo Finance delayed/REST market data.`,
    };
    microCache.set(key, { expiresAt: Date.now() + 15_000, data: snap });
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

