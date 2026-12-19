import {
  fetchLiveMarketMicrostructure,
  getProviderSupportForSymbol,
  LiveMicrostructureSnapshot,
  normalizeSymbol,
  normalizeTimeframe,
  PreferredExchange,
  Timeframe,
} from "./marketData.js";

export type StreamConnectionState =
  | "connected_ws"
  | "polling_rest"
  | "reconnecting"
  | "delayed"
  | "unavailable";

export interface LiveTickEvent {
  type: "tick" | "status" | "microstructure" | "error";
  symbol: string;
  timeframe: Timeframe;
  provider: string;
  connectionState: StreamConnectionState;
  dataFreshness: "live_ws" | "live_rest" | "delayed" | "unavailable";
  lastPrice: number | null;
  bidPrice?: number | null;
  askPrice?: number | null;
  volume24h?: number | null;
  candle?: {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  };
  microstructure?: LiveMicrostructureSnapshot;
  message?: string;
  timestamp: string;
}

type Subscriber = (evt: LiveTickEvent) => void;

interface ActiveChannel {
  key: string;
  symbol: string;
  timeframe: Timeframe;
  provider: Exclude<PreferredExchange, "auto">;
  binanceSymbol?: string;
  bybitSymbol?: string;
  oandaInstrument?: string;
  finnhubSymbol?: string;
  subscribers: Set<Subscriber>;
  ws: WebSocket | null;
  streamAbort: AbortController | null;
  reconnectTimer: NodeJS.Timeout | null;
  pollTimer: NodeJS.Timeout | null;
  heartbeatTimer: NodeJS.Timeout | null;
  reconnectAttempts: number;
  stopped: boolean;
  lastTick: LiveTickEvent | null;
}

const MAX_RECONNECT_DELAY_MS = 20_000;

function binanceInterval(tf: Timeframe): string {
  return tf;
}

function bybitInterval(tf: Timeframe): string {
  switch (tf) {
    case "1m":
      return "1";
    case "3m":
      return "3";
    case "5m":
      return "5";
    case "15m":
      return "15";
    case "30m":
      return "30";
    case "1h":
      return "60";
    case "4h":
      return "240";
    case "1d":
      return "D";
    case "1w":
      return "W";
    case "1M":
      return "M";
  }
}

class MarketStreamManager {
  private channels = new Map<string, ActiveChannel>();
  private latestPrices = new Map<string, { price: number; updatedAtMs: number }>();

  getLatestPrice(rawSymbol: string): number | null {
    const inst = normalizeSymbol(rawSymbol);
    const entry = this.latestPrices.get(inst.display);
    if (!entry) return null;
    if (Date.now() - entry.updatedAtMs > 120_000) return null;
    return entry.price;
  }

  subscribe(
    rawSymbol: string,
    rawTimeframe: string,
    preferredExchange: PreferredExchange,
    cb: Subscriber
  ): () => void {
    const inst = normalizeSymbol(rawSymbol);
    const tf = normalizeTimeframe(rawTimeframe);
    const support = getProviderSupportForSymbol(rawSymbol);

    let chosenProvider: Exclude<PreferredExchange, "auto"> =
      preferredExchange !== "auto" && support.supportedProviders.includes(preferredExchange)
        ? preferredExchange
        : support.recommendedProvider;

    if (inst.assetClass !== "crypto" && ["binance", "bybit", "okx", "coinbase", "gate"].includes(chosenProvider)) {
      chosenProvider = support.recommendedProvider;
    }

    const key = `${inst.display}::${tf}::${chosenProvider}`;
    let channel = this.channels.get(key);

    if (!channel) {
      channel = {
        key,
        symbol: inst.display,
        timeframe: tf,
        provider: chosenProvider,
        binanceSymbol: inst.binanceSymbol,
        bybitSymbol: inst.bybitSymbol,
        oandaInstrument: inst.oandaInstrument,
        finnhubSymbol: inst.finnhubSymbol,
        subscribers: new Set(),
        ws: null,
        streamAbort: null,
        reconnectTimer: null,
        pollTimer: null,
        heartbeatTimer: null,
        reconnectAttempts: 0,
        stopped: false,
        lastTick: null,
      };
      this.channels.set(key, channel);
      this.startChannel(channel);
    }

    channel.subscribers.add(cb);

    const isWsBacked =
      chosenProvider === "binance" ||
      chosenProvider === "bybit" ||
      (chosenProvider === "oanda" && Boolean((process.env.OANDA_ACCOUNT_ID || "").trim())) ||
      (chosenProvider === "finnhub" && Boolean((process.env.FINNHUB_API_KEY || "").trim()));

    if (channel.lastTick) {
      cb(channel.lastTick);
    } else {
      cb({
        type: "status",
        symbol: channel.symbol,
        timeframe: channel.timeframe,
        provider: channel.provider,
        connectionState: isWsBacked ? "reconnecting" : "polling_rest",
        dataFreshness: chosenProvider === "yahoo" ? "delayed" : "live_rest",
        lastPrice: null,
        message: isWsBacked
          ? `Connecting to ${chosenProvider.toUpperCase()} live stream...`
          : `Syncing live ${chosenProvider.toUpperCase()} 1m quote feed (~3.5s interval).`,
        timestamp: new Date().toISOString(),
      });
    }

    return () => {
      const ch = this.channels.get(key);
      if (!ch) return;
      ch.subscribers.delete(cb);
      if (ch.subscribers.size === 0) {
        this.stopChannel(ch);
        this.channels.delete(key);
      }
    };
  }

  private emit(channel: ActiveChannel, evt: LiveTickEvent) {
    channel.lastTick = evt;
    if (typeof evt.lastPrice === "number" && Number.isFinite(evt.lastPrice) && evt.lastPrice > 0) {
      this.latestPrices.set(channel.symbol, { price: evt.lastPrice, updatedAtMs: Date.now() });
    }
    for (const sub of channel.subscribers) {
      try {
        sub(evt);
      } catch {
        // ignore subscriber write error
      }
    }
  }

  private startChannel(channel: ActiveChannel) {
    if (channel.provider === "binance" && channel.binanceSymbol) {
      this.connectBinanceWs(channel);
      this.startMicrostructurePolling(channel, 12_000);
      return;
    }
    if (channel.provider === "bybit" && channel.bybitSymbol) {
      this.connectBybitWs(channel);
      this.startMicrostructurePolling(channel, 12_000);
      return;
    }
    if (
      channel.provider === "oanda" &&
      channel.oandaInstrument &&
      (process.env.OANDA_API_KEY || "").trim() &&
      (process.env.OANDA_ACCOUNT_ID || "").trim()
    ) {
      this.connectOandaStream(channel);
      return;
    }
    if (
      channel.provider === "finnhub" &&
      channel.finnhubSymbol &&
      (process.env.FINNHUB_API_KEY || "").trim()
    ) {
      this.connectFinnhubWs(channel);
      this.startMicrostructurePolling(channel, 10_000);
      return;
    }
    // Non-WS feeds (OKX/Gate/TwelveData/Yahoo) poll live 1m REST quotes every 3.5s when subscribed
    this.startRestQuotePolling(channel, 3_500);
  }

  private connectOandaStream(channel: ActiveChannel) {
    const apiKey = (process.env.OANDA_API_KEY || "").trim();
    const accountId = (process.env.OANDA_ACCOUNT_ID || "").trim();
    if (channel.stopped || !apiKey || !accountId || !channel.oandaInstrument) return;

    const env = (process.env.OANDA_ENV || "practice").trim().toLowerCase();
    const host =
      env === "live"
        ? "https://stream-fxtrade.oanda.com"
        : "https://stream-fxpractice.oanda.com";
    const url = `${host}/v3/accounts/${encodeURIComponent(accountId)}/pricing/stream?instruments=${encodeURIComponent(channel.oandaInstrument)}`;

    const ac = new AbortController();
    channel.streamAbort = ac;

    void (async () => {
      try {
        const resp = await fetch(url, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: ac.signal,
        });
        if (!resp.ok || !resp.body) {
          throw new Error(`OANDA stream ${resp.status}`);
        }
        channel.reconnectAttempts = 0;
        this.emit(channel, {
          type: "status",
          symbol: channel.symbol,
          timeframe: channel.timeframe,
          provider: "OANDA Live Stream",
          connectionState: "connected_ws",
          dataFreshness: "live_ws",
          lastPrice: channel.lastTick?.lastPrice ?? null,
          message: `Connected to OANDA v20 real-time pricing (${channel.oandaInstrument})`,
          timestamp: new Date().toISOString(),
        });

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!channel.stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const msg = JSON.parse(trimmed) as { type?: string; bids?: any[]; asks?: any[] };
              if (msg.type === "PRICE") {
                const bid = msg.bids?.[0]?.price ? Number(msg.bids[0].price) : undefined;
                const ask = msg.asks?.[0]?.price ? Number(msg.asks[0].price) : undefined;
                const mid = bid && ask ? (bid + ask) / 2 : bid ?? ask ?? null;
                if (mid && Number.isFinite(mid)) {
                  this.emit(channel, {
                    type: "tick",
                    symbol: channel.symbol,
                    timeframe: channel.timeframe,
                    provider: "OANDA Live Stream",
                    connectionState: "connected_ws",
                    dataFreshness: "live_ws",
                    lastPrice: mid,
                    bidPrice: bid,
                    askPrice: ask,
                    timestamp: new Date().toISOString(),
                  });
                }
              }
            } catch {
              // ignore partial frame
            }
          }
        }
        if (!channel.stopped) {
          this.scheduleReconnect(channel, () => this.connectOandaStream(channel));
        }
      } catch {
        if (!channel.stopped) {
          this.scheduleReconnect(channel, () => this.connectOandaStream(channel));
        }
      }
    })();
  }

  private connectFinnhubWs(channel: ActiveChannel) {
    const apiKey = (process.env.FINNHUB_API_KEY || "").trim();
    if (channel.stopped || !apiKey || !channel.finnhubSymbol) return;
    const url = `wss://ws.finnhub.io?token=${encodeURIComponent(apiKey)}`;
    try {
      const ws = new WebSocket(url);
      channel.ws = ws;
      ws.onopen = () => {
        if (channel.stopped) return;
        channel.reconnectAttempts = 0;
        ws.send(JSON.stringify({ type: "subscribe", symbol: channel.finnhubSymbol }));
        this.emit(channel, {
          type: "status",
          symbol: channel.symbol,
          timeframe: channel.timeframe,
          provider: "Finnhub WebSocket",
          connectionState: "connected_ws",
          dataFreshness: "live_ws",
          lastPrice: channel.lastTick?.lastPrice ?? null,
          message: `Connected to Finnhub live WebSocket (${channel.finnhubSymbol})`,
          timestamp: new Date().toISOString(),
        });
      };
      ws.onmessage = (event) => {
        if (channel.stopped) return;
        try {
          const msg = JSON.parse(String(event.data || "{}")) as { type?: string; data?: Array<{ p?: number; v?: number; t?: number }> };
          if (msg.type === "trade" && Array.isArray(msg.data) && msg.data.length > 0) {
            const last = msg.data[msg.data.length - 1];
            const p = Number(last.p);
            if (Number.isFinite(p) && p > 0) {
              this.emit(channel, {
                type: "tick",
                symbol: channel.symbol,
                timeframe: channel.timeframe,
                provider: "Finnhub WebSocket",
                connectionState: "connected_ws",
                dataFreshness: "live_ws",
                lastPrice: p,
                timestamp: new Date(last.t || Date.now()).toISOString(),
              });
            }
          }
        } catch {
          // ignore malformed frame
        }
      };
      ws.onerror = () => {
        // handled cleanly in onclose
      };
      ws.onclose = () => {
        if (channel.stopped) return;
        channel.ws = null;
        this.scheduleReconnect(channel, () => this.connectFinnhubWs(channel));
      };
    } catch {
      this.scheduleReconnect(channel, () => this.connectFinnhubWs(channel));
    }
  }

  private connectBinanceWs(channel: ActiveChannel) {
    if (channel.stopped || !channel.binanceSymbol) return;
    const symLower = channel.binanceSymbol.toLowerCase();
    const interval = binanceInterval(channel.timeframe);
    const urls = [
      `wss://data-stream.binance.vision/stream?streams=${symLower}@ticker/${symLower}@kline_${interval}`,
      `wss://stream.binance.com:9443/stream?streams=${symLower}@ticker/${symLower}@kline_${interval}`,
    ];
    const url = urls[channel.reconnectAttempts % urls.length];

    try {
      const ws = new WebSocket(url);
      channel.ws = ws;

      ws.onopen = () => {
        if (channel.stopped) return;
        channel.reconnectAttempts = 0;
        this.emit(channel, {
          type: "status",
          symbol: channel.symbol,
          timeframe: channel.timeframe,
          provider: "Binance WebSocket",
          connectionState: "connected_ws",
          dataFreshness: "live_ws",
          lastPrice: channel.lastTick?.lastPrice ?? null,
          message: `Connected to Binance live stream (${channel.binanceSymbol})`,
          timestamp: new Date().toISOString(),
        });
      };

      ws.onmessage = (event) => {
        if (channel.stopped) return;
        try {
          const parsed = JSON.parse(String(event.data || "{}")) as { stream?: string; data?: any };
          const stream = parsed.stream || "";
          const data = parsed.data;
          if (!data) return;

          if (stream.includes("@ticker")) {
            const lastPrice = Number(data.c);
            const bidPrice = Number(data.b);
            const askPrice = Number(data.a);
            const volume24h = Number(data.v);
            if (Number.isFinite(lastPrice) && lastPrice > 0) {
              this.emit(channel, {
                type: "tick",
                symbol: channel.symbol,
                timeframe: channel.timeframe,
                provider: "Binance WebSocket",
                connectionState: "connected_ws",
                dataFreshness: "live_ws",
                lastPrice,
                bidPrice: Number.isFinite(bidPrice) ? bidPrice : undefined,
                askPrice: Number.isFinite(askPrice) ? askPrice : undefined,
                volume24h: Number.isFinite(volume24h) ? volume24h : undefined,
                candle: channel.lastTick?.candle,
                timestamp: new Date().toISOString(),
              });
            }
          } else if (stream.includes("@kline_") && data.k) {
            const k = data.k;
            const close = Number(k.c);
            if (Number.isFinite(close) && close > 0) {
              this.emit(channel, {
                type: "tick",
                symbol: channel.symbol,
                timeframe: channel.timeframe,
                provider: "Binance WebSocket",
                connectionState: "connected_ws",
                dataFreshness: "live_ws",
                lastPrice: close,
                candle: {
                  time: Number(k.t),
                  open: Number(k.o),
                  high: Number(k.h),
                  low: Number(k.l),
                  close,
                  volume: Number(k.v),
                },
                timestamp: new Date().toISOString(),
              });
            }
          }
        } catch {
          // ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        // handled cleanly in onclose
      };

      ws.onclose = () => {
        if (channel.stopped) return;
        channel.ws = null;
        this.scheduleReconnect(channel, () => this.connectBinanceWs(channel));
      };
    } catch {
      this.scheduleReconnect(channel, () => this.connectBinanceWs(channel));
    }
  }

  private connectBybitWs(channel: ActiveChannel) {
    if (channel.stopped || !channel.bybitSymbol) return;
    const url = "wss://stream.bybit.com/v5/public/spot";
    const interval = bybitInterval(channel.timeframe);

    try {
      const ws = new WebSocket(url);
      channel.ws = ws;

      ws.onopen = () => {
        if (channel.stopped) return;
        channel.reconnectAttempts = 0;
        ws.send(
          JSON.stringify({
            op: "subscribe",
            args: [
              `tickers.${channel.bybitSymbol}`,
              `kline.${interval}.${channel.bybitSymbol}`,
            ],
          })
        );
        if (channel.heartbeatTimer) clearInterval(channel.heartbeatTimer);
        channel.heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ op: "ping" }));
          }
        }, 18_000);

        this.emit(channel, {
          type: "status",
          symbol: channel.symbol,
          timeframe: channel.timeframe,
          provider: "Bybit WebSocket",
          connectionState: "connected_ws",
          dataFreshness: "live_ws",
          lastPrice: channel.lastTick?.lastPrice ?? null,
          message: `Connected to Bybit V5 live stream (${channel.bybitSymbol})`,
          timestamp: new Date().toISOString(),
        });
      };

      ws.onmessage = (event) => {
        if (channel.stopped) return;
        try {
          const msg = JSON.parse(String(event.data || "{}")) as { topic?: string; data?: any };
          const topic = msg.topic || "";
          const data = msg.data;
          if (!data) return;

          if (topic.startsWith("tickers.")) {
            const lastPrice = Number(data.lastPrice);
            const bidPrice = Number(data.bid1Price);
            const askPrice = Number(data.ask1Price);
            const volume24h = Number(data.volume24h);
            if (Number.isFinite(lastPrice) && lastPrice > 0) {
              this.emit(channel, {
                type: "tick",
                symbol: channel.symbol,
                timeframe: channel.timeframe,
                provider: "Bybit WebSocket",
                connectionState: "connected_ws",
                dataFreshness: "live_ws",
                lastPrice,
                bidPrice: Number.isFinite(bidPrice) ? bidPrice : undefined,
                askPrice: Number.isFinite(askPrice) ? askPrice : undefined,
                volume24h: Number.isFinite(volume24h) ? volume24h : undefined,
                candle: channel.lastTick?.candle,
                timestamp: new Date().toISOString(),
              });
            }
          } else if (topic.startsWith("kline.") && Array.isArray(data) && data[0]) {
            const k = data[0];
            const close = Number(k.close);
            if (Number.isFinite(close) && close > 0) {
              this.emit(channel, {
                type: "tick",
                symbol: channel.symbol,
                timeframe: channel.timeframe,
                provider: "Bybit WebSocket",
                connectionState: "connected_ws",
                dataFreshness: "live_ws",
                lastPrice: close,
                candle: {
                  time: Number(k.start),
                  open: Number(k.open),
                  high: Number(k.high),
                  low: Number(k.low),
                  close,
                  volume: Number(k.volume),
                },
                timestamp: new Date().toISOString(),
              });
            }
          }
        } catch {
          // ignore frame parse error
        }
      };

      ws.onerror = () => {
        // handled in onclose
      };

      ws.onclose = () => {
        if (channel.heartbeatTimer) {
          clearInterval(channel.heartbeatTimer);
          channel.heartbeatTimer = null;
        }
        if (channel.stopped) return;
        channel.ws = null;
        this.scheduleReconnect(channel, () => this.connectBybitWs(channel));
      };
    } catch {
      this.scheduleReconnect(channel, () => this.connectBybitWs(channel));
    }
  }

  private scheduleReconnect(channel: ActiveChannel, reconnectFn: () => void) {
    if (channel.stopped) return;
    channel.reconnectAttempts += 1;
    const delayMs = Math.min(MAX_RECONNECT_DELAY_MS, 1500 * Math.pow(1.6, Math.min(channel.reconnectAttempts, 6)));

    this.emit(channel, {
      type: "status",
      symbol: channel.symbol,
      timeframe: channel.timeframe,
      provider: channel.provider,
      connectionState: channel.reconnectAttempts > 2 ? "polling_rest" : "reconnecting",
      dataFreshness: "live_rest",
      lastPrice: channel.lastTick?.lastPrice ?? null,
      message: `WebSocket reconnecting in ${(delayMs / 1000).toFixed(1)}s (REST fallback active).`,
      timestamp: new Date().toISOString(),
    });

    // Pull immediate REST snapshot while WS reconnects
    void this.pollSnapshotOnce(channel);

    if (channel.reconnectTimer) clearTimeout(channel.reconnectTimer);
    channel.reconnectTimer = setTimeout(() => {
      if (!channel.stopped) reconnectFn();
    }, delayMs);
  }

  private async pollSnapshotOnce(channel: ActiveChannel) {
    if (channel.stopped) return;
    try {
      const micro = await fetchLiveMarketMicrostructure(channel.symbol, channel.provider);
      if (channel.stopped) return;
      const wsActive = channel.ws?.readyState === WebSocket.OPEN;
      this.emit(channel, {
        type: "microstructure",
        symbol: channel.symbol,
        timeframe: channel.timeframe,
        provider: micro.provider,
        connectionState: wsActive
          ? "connected_ws"
          : micro.dataFreshness === "delayed"
            ? "delayed"
            : "polling_rest",
        dataFreshness: wsActive
          ? "live_ws"
          : micro.dataFreshness === "delayed"
            ? "delayed"
            : "live_rest",
        lastPrice: micro.lastPrice,
        bidPrice: micro.bestBid,
        askPrice: micro.bestAsk,
        microstructure: micro,
        timestamp: micro.fetchedAt,
      });
    } catch (err) {
      if (channel.stopped) return;
      this.emit(channel, {
        type: "error",
        symbol: channel.symbol,
        timeframe: channel.timeframe,
        provider: channel.provider,
        connectionState: "unavailable",
        dataFreshness: "unavailable",
        lastPrice: channel.lastTick?.lastPrice ?? null,
        message: err instanceof Error ? err.message : "Live market feed temporarily unavailable",
        timestamp: new Date().toISOString(),
      });
    }
  }

  private startMicrostructurePolling(channel: ActiveChannel, intervalMs: number) {
    void this.pollSnapshotOnce(channel);
    if (channel.pollTimer) clearInterval(channel.pollTimer);
    channel.pollTimer = setInterval(() => {
      void this.pollSnapshotOnce(channel);
    }, intervalMs);
  }

  private startRestQuotePolling(channel: ActiveChannel, intervalMs: number) {
    void this.pollSnapshotOnce(channel);
    if (channel.pollTimer) clearInterval(channel.pollTimer);
    channel.pollTimer = setInterval(() => {
      void this.pollSnapshotOnce(channel);
    }, intervalMs);
  }

  private stopChannel(channel: ActiveChannel) {
    channel.stopped = true;
    if (channel.streamAbort) {
      try {
        channel.streamAbort.abort();
      } catch {
        // ignore abort error
      }
      channel.streamAbort = null;
    }
    if (channel.reconnectTimer) {
      clearTimeout(channel.reconnectTimer);
      channel.reconnectTimer = null;
    }
    if (channel.pollTimer) {
      clearInterval(channel.pollTimer);
      channel.pollTimer = null;
    }
    if (channel.heartbeatTimer) {
      clearInterval(channel.heartbeatTimer);
      channel.heartbeatTimer = null;
    }
    if (channel.ws) {
      try {
        channel.ws.close();
      } catch {
        // ignore close error
      }
      channel.ws = null;
    }
  }
}

export const marketStreamManager = new MarketStreamManager();
