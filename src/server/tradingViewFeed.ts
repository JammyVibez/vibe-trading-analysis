import type { OHLCVBar, Timeframe } from "./marketData.js";

const TV_WS_URL = "wss://data.tradingview.com/socket.io/websocket?type=chart";
const TV_SCANNER_URL = "https://scanner.tradingview.com/global/scan";

const TV_INTERVAL_MAP: Record<Timeframe, string> = {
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

const CANONICAL_TV_TICKERS: Record<string, string> = {
  // Precious Metals
  XAUUSD: "OANDA:XAUUSD",
  GOLD: "OANDA:XAUUSD",
  XAGUSD: "OANDA:XAGUSD",
  SILVER: "OANDA:XAGUSD",
  XPTUSD: "OANDA:XPTUSD",
  PLATINUM: "OANDA:XPTUSD",
  XPDUSD: "OANDA:XPDUSD",
  COPPER: "OANDA:XCUUSD",
  // Energy & Commodities
  USOIL: "TVC:USOIL",
  WTI: "TVC:USOIL",
  UKOIL: "TVC:UKOIL",
  BRENT: "TVC:UKOIL",
  NGAS: "OANDA:NATGASUSD",
  NATGAS: "OANDA:NATGASUSD",
  CORN: "CBOT:ZC1!",
  WHEAT: "CBOT:ZW1!",
  // Global Indices
  NAS100: "NASDAQ:NDX",
  NDX: "NASDAQ:NDX",
  USTEC: "NASDAQ:NDX",
  US30: "TVC:DJI",
  DJI: "TVC:DJI",
  SPX: "SP:SPX",
  SPX500: "SP:SPX",
  US500: "SP:SPX",
  GER40: "XETR:DAX",
  DE40: "XETR:DAX",
  DAX: "XETR:DAX",
  UK100: "TVC:UKX",
  FTSE: "TVC:UKX",
  JP225: "TVC:NI225",
  NIKKEI: "TVC:NI225",
  FRA40: "EURONEXT:PX1",
  HK50: "HSI:HSI",
  AUS200: "ASX:XJO",
  EU50: "TVC:SX5E",
  US2000: "TVC:RUT",
  RUT: "TVC:RUT",
  DXY: "TVC:DXY",
  VIX: "TVC:VIX",
  // Bonds & Treasury Yields
  US10Y: "TVC:US10Y",
  TNX: "TVC:US10Y",
  US30Y: "TVC:US30Y",
  TYX: "TVC:US30Y",
  US05Y: "TVC:US05Y",
  US5Y: "TVC:US05Y",
  FVX: "TVC:US05Y",
  US02Y: "TVC:US02Y",
  US2Y: "TVC:US02Y",
  IRX: "TVC:US03MY",
  US03M: "TVC:US03MY",
  TLT: "NASDAQ:TLT",
  IEF: "NASDAQ:IEF",
  SHY: "NASDAQ:SHY",
  ZB: "CBOT:ZB1!",
  ZN: "CBOT:ZN1!",
  ZF: "CBOT:ZF1!",
};

export function resolveTradingViewTickerCandidates(
  rawSymbol: string,
  assetClass: "crypto" | "forex" | "commodity" | "index" | "bond" | "equity"
): string[] {
  const upper = String(rawSymbol || "").trim().toUpperCase();
  if (upper.includes(":")) {
    return [upper];
  }
  const compact = upper.replace(/[^A-Z0-9]/g, "");
  const mapped = CANONICAL_TV_TICKERS[compact] || CANONICAL_TV_TICKERS[upper];
  if (mapped) {
    return [mapped];
  }

  if (assetClass === "forex" && /^[A-Z]{6}$/.test(compact)) {
    return [`FX:${compact}`, `OANDA:${compact}`];
  }

  if (assetClass === "crypto") {
    const clean = compact.replace(/USD$/, "USDT");
    const basePair = /(USDT|USDC|BUSD|BTC|ETH)$/.test(compact) ? compact : clean;
    return [`BINANCE:${basePair}`, `BYBIT:${basePair}`];
  }

  if (assetClass === "equity") {
    const cleanSym = upper.replace(/\.US$/i, "").replace(/[^A-Z0-9.]/g, "");
    if (cleanSym.endsWith(".L")) return [`LSE:${cleanSym.slice(0, -2)}`];
    if (cleanSym.endsWith(".HK")) return [`HKEX:${cleanSym.slice(0, -3)}`];
    if (cleanSym.endsWith(".T")) return [`TSE:${cleanSym.slice(0, -2)}`];
    return [`NASDAQ:${cleanSym}`, `NYSE:${cleanSym}`, `AMEX:${cleanSym}`];
  }

  if (/^[A-Z]{6}$/.test(compact)) {
    return [`FX:${compact}`, `OANDA:${compact}`];
  }

  return [`NASDAQ:${compact}`, `NYSE:${compact}`, `TVC:${compact}`];
}

function formatTvPacket(msg: Record<string, unknown>): string {
  const str = JSON.stringify(msg);
  return `~m~${str.length}~m~${str}`;
}

function formatTvBarDate(ms: number, tf: Timeframe): string {
  const iso = new Date(ms).toISOString();
  if (tf === "1d" || tf === "1w" || tf === "1M") return iso.slice(0, 10);
  return iso.slice(0, 16).replace("T", " ");
}

function fetchSingleTvTickerBars(
  tvTicker: string,
  tf: Timeframe,
  limit: number,
  timeoutMs = 6500
): Promise<OHLCVBar[]> {
  const interval = TV_INTERVAL_MAP[tf] || "15";
  const count = Math.max(10, Math.min(800, Math.round(limit)));

  return new Promise((resolve, reject) => {
    const WsCtor = globalThis.WebSocket as unknown as
      | (new (url: string, opts?: { headers?: Record<string, string> }) => WebSocket)
      | undefined;
    if (!WsCtor) {
      reject(new Error("WebSocket client unavailable in this runtime."));
      return;
    }

    let settled = false;
    let bars: OHLCVBar[] = [];
    const session = `cs_${Math.random().toString(36).slice(2, 10)}`;
    let ws: WebSocket | null = null;

    const finish = (ok: boolean, payload: OHLCVBar[] | Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore close errors
      }
      if (ok) resolve(payload as OHLCVBar[]);
      else reject(payload as Error);
    };

    const timer = setTimeout(() => {
      if (bars.length > 0) {
        finish(true, bars);
      } else {
        finish(false, new Error(`TradingView timeout for ${tvTicker} (${tf})`));
      }
    }, timeoutMs);

    try {
      ws = new WsCtor(TV_WS_URL, {
        headers: { Origin: "https://www.tradingview.com" },
      });
    } catch (err) {
      finish(false, err instanceof Error ? err : new Error(String(err)));
      return;
    }

    ws.onopen = () => {
      try {
        ws?.send(formatTvPacket({ m: "set_auth_token", p: ["unauthorized_user_token"] }));
        ws?.send(formatTvPacket({ m: "chart_create_session", p: [session, ""] }));
        ws?.send(
          formatTvPacket({
            m: "resolve_symbol",
            p: [
              session,
              "sds_sym_1",
              `=${JSON.stringify({ adjustment: "splits", symbol: tvTicker })}`,
            ],
          })
        );
        ws?.send(
          formatTvPacket({
            m: "create_series",
            p: [session, "sds_1", "s1", "sds_sym_1", interval, count, ""],
          })
        );
      } catch (err) {
        finish(false, err instanceof Error ? err : new Error(String(err)));
      }
    };

    ws.onmessage = (ev: MessageEvent) => {
      const raw = typeof ev.data === "string" ? ev.data : String(ev.data ?? "");
      const parts = raw.split(/~m~\d+~m~/).filter(Boolean);
      for (const part of parts) {
        if (part.startsWith("~h~")) {
          try {
            ws?.send(`~m~${part.length}~m~${part}`);
          } catch {
            // ignore heartbeat errors
          }
          continue;
        }
        try {
          const msg = JSON.parse(part) as { m?: string; p?: unknown[] };
          if (msg.m === "timescale_update" || msg.m === "du") {
            const p1 = msg.p?.[1] as { sds_1?: { s?: Array<{ v?: number[] }> } } | undefined;
            const series = p1?.sds_1?.s;
            if (Array.isArray(series) && series.length > 0) {
              const parsed: OHLCVBar[] = [];
              for (const row of series) {
                const v = row?.v;
                if (!Array.isArray(v) || v.length < 5) continue;
                const tsMs = Number(v[0]) * 1000;
                const o = Number(v[1]);
                const h = Number(v[2]);
                const l = Number(v[3]);
                const c = Number(v[4]);
                const vol = Number(v[5] ?? 0);
                if (
                  !Number.isFinite(tsMs) ||
                  !Number.isFinite(o) ||
                  !Number.isFinite(h) ||
                  !Number.isFinite(l) ||
                  !Number.isFinite(c)
                ) {
                  continue;
                }
                parsed.push({
                  time: tsMs,
                  date: formatTvBarDate(tsMs, tf),
                  open: o,
                  high: h,
                  low: l,
                  close: c,
                  volume: Number.isFinite(vol) ? Math.max(0, vol) : 0,
                });
              }
              if (parsed.length > 0) {
                bars = parsed;
              }
            }
          } else if (msg.m === "series_completed") {
            if (bars.length > 0) finish(true, bars);
            else finish(false, new Error(`TradingView returned no bars for ${tvTicker}`));
            return;
          } else if (msg.m === "symbol_error" || msg.m === "series_error") {
            finish(false, new Error(`TradingView ${msg.m} for ${tvTicker}`));
            return;
          }
        } catch {
          // ignore non-JSON frame
        }
      }
    };

    ws.onerror = () => {
      finish(false, new Error(`TradingView WebSocket error for ${tvTicker}`));
    };

    ws.onclose = () => {
      if (!settled) {
        if (bars.length > 0) finish(true, bars);
        else finish(false, new Error(`TradingView WebSocket closed for ${tvTicker}`));
      }
    };
  });
}

export async function fetchTradingViewKlines(
  rawSymbol: string,
  assetClass: "crypto" | "forex" | "commodity" | "index" | "bond" | "equity",
  tf: Timeframe,
  limit = 260
): Promise<{
  source: string;
  ticker: string;
  bars: OHLCVBar[];
  marketTimeMs?: number;
}> {
  const candidates = resolveTradingViewTickerCandidates(rawSymbol, assetClass);
  let lastErr: Error | null = null;

  for (const ticker of candidates) {
    try {
      const bars = await fetchSingleTvTickerBars(ticker, tf, limit);
      if (bars.length > 0) {
        bars.sort((a, b) => a.time - b.time);
        const deduped: OHLCVBar[] = [];
        for (const b of bars) {
          if (deduped.length > 0 && deduped[deduped.length - 1].time === b.time) {
            deduped[deduped.length - 1] = b;
          } else {
            deduped.push(b);
          }
        }
        return {
          source: `TradingView (${ticker})`,
          ticker,
          bars: deduped.slice(-limit),
          marketTimeMs: deduped[deduped.length - 1]?.time,
        };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastErr ?? new Error(`TradingView feed unavailable for ${rawSymbol}`);
}

export async function fetchTradingViewLiveQuote(
  rawSymbol: string,
  assetClass: "crypto" | "forex" | "commodity" | "index" | "bond" | "equity"
): Promise<{
  ticker: string;
  close: number | null;
  volume: number | null;
  changePct: number | null;
  high: number | null;
  low: number | null;
  bid: number | null;
  ask: number | null;
  updateMode: string | null;
}> {
  const candidates = resolveTradingViewTickerCandidates(rawSymbol, assetClass);
  const resp = await fetch(TV_SCANNER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      symbols: { tickers: candidates, query: { types: [] } },
      columns: ["close", "volume", "change", "high", "low", "bid", "ask", "update_mode"],
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!resp.ok) {
    throw new Error(`TradingView scanner HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as {
    data?: Array<{ s?: string; d?: Array<number | null> }>;
  };
  const first = Array.isArray(json?.data) ? json.data[0] : null;
  if (!first || !Array.isArray(first.d)) {
    throw new Error(`TradingView quote unavailable for ${rawSymbol}`);
  }
  const [close, volume, changePct, high, low, bid, ask, updateMode] = first.d;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    ticker: first.s || candidates[0],
    close: num(close),
    volume: num(volume),
    changePct: num(changePct),
    high: num(high),
    low: num(low),
    bid: num(bid),
    ask: num(ask),
    updateMode: typeof updateMode === "string" ? updateMode : null,
  };
}
