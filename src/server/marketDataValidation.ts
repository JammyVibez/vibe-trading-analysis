/**
 * Market-data validation for the analysis feed.
 *
 * Answers the "why does the AI's price differ from my broker?" class of
 * questions by exposing, per instrument: the resolved symbol mapping, live
 * bid/ask/spread, feed latency, candle synchronisation, timezone handling,
 * price precision and a cross-provider sanity check.
 *
 * A feed is only reported as tradable when this validation passes. The signal
 * lifecycle engine separately refuses to advance any setup on a stale quote.
 */

import {
  compareCrossProviderPrice,
  fetchLiveMarketMicrostructure,
  fetchMarketOHLCV,
  getInstrumentMarketMetadata,
  normalizeSymbol,
  timeframeIntervalMs,
  type NormalizedInstrument,
  type Timeframe,
} from "./marketData.js";

export interface InstrumentDataValidation {
  requestedSymbol: string;
  mappedSymbol: string;
  assetClass: NormalizedInstrument["assetClass"];
  providerSymbols: Record<string, string | undefined>;
  metadata: {
    pipSize: number;
    tickSize: number;
    priceDecimals: number;
    tradingSession: string;
    sessionLikelyOpen: boolean;
  } | null;
  quote: {
    source: string;
    lastPrice: number | null;
    bid: number | null;
    ask: number | null;
    spreadBps: number | null;
    fetchedAtIso: string;
    ageMs: number;
    latencyMs: number;
    stale: boolean;
  } | null;
  candles: {
    source: string;
    barCount: number;
    latestBarIso: string | null;
    latestBarAgeMs: number | null;
    expectedIntervalMs: number;
    detectedIntervalMs: number | null;
    syncedToInterval: boolean;
    timezoneOffsetMinutes: number | null;
    precisionDecimals: number | null;
    gaps: number;
  } | null;
  crossProvider: {
    secondaryProvider: string | null;
    secondaryPrice: number | null;
    divergencePct: number | null;
    status: string;
  } | null;
  tradable: boolean;
  warnings: string[];
  errors: string[];
  checkedAtIso: string;
}

const round = (v: number, d = 6): number => Math.round(v * 10 ** d) / 10 ** d;

function decimalPlaces(values: number[]): number | null {
  let max = 0;
  let seen = false;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    const s = String(v);
    const dot = s.indexOf(".");
    if (dot === -1) continue;
    seen = true;
    max = Math.max(max, s.length - dot - 1);
  }
  return seen ? max : null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Full feed validation for one instrument. Never throws: failures are reported
 * in `errors` and force `tradable: false`.
 */
export async function validateInstrumentFeed(
  rawSymbol: string,
  timeframe: string
): Promise<InstrumentDataValidation> {
  const requestedSymbol = String(rawSymbol || "").trim();
  const result: InstrumentDataValidation = {
    requestedSymbol,
    mappedSymbol: requestedSymbol,
    assetClass: "crypto",
    providerSymbols: {},
    metadata: null,
    quote: null,
    candles: null,
    crossProvider: null,
    tradable: false,
    warnings: [],
    errors: [],
    checkedAtIso: new Date().toISOString(),
  };

  if (!requestedSymbol) {
    result.errors.push("No symbol supplied.");
    return result;
  }

  const inst = normalizeSymbol(requestedSymbol);
  result.mappedSymbol = inst.display;
  result.assetClass = inst.assetClass;
  result.providerSymbols = {
    binance: inst.binanceSymbol,
    bybit: inst.bybitSymbol,
    okx: inst.okxInstId,
    coinbase: inst.coinbasePair,
    oanda: inst.oandaInstrument,
    finnhub: inst.finnhubSymbol,
    twelveData: inst.twelveDataSymbol,
    yahoo: inst.yahooSymbol,
  };

  const meta = getInstrumentMarketMetadata(inst.display);
  if (meta) {
    result.metadata = {
      pipSize: meta.pipSize,
      tickSize: meta.tickSize,
      priceDecimals: meta.priceDecimals,
      tradingSession: meta.tradingSession,
      sessionLikelyOpen: meta.isSessionLikelyOpen,
    };
    if (!meta.isSessionLikelyOpen) {
      result.warnings.push(`${inst.display} session is closed — candles will lag until it reopens.`);
    }
  }

  // --- Quote: bid / ask / spread / latency ---
  const quoteStart = Date.now();
  try {
    const micro = await fetchLiveMarketMicrostructure(inst.display, "auto");
    const latencyMs = Date.now() - quoteStart;
    if (micro.lastPrice !== null && Number.isFinite(micro.lastPrice) && micro.lastPrice > 0) {
      const fetchedMs = Date.parse(micro.fetchedAt);
      const ageMs = Number.isFinite(fetchedMs) ? Math.max(0, Date.now() - fetchedMs) : 0;
      const stale = micro.dataFreshness === "stale" || ageMs > 90_000;
      result.quote = {
        source: micro.provider,
        lastPrice: micro.lastPrice,
        bid: micro.bestBid,
        ask: micro.bestAsk,
        spreadBps: micro.spreadBps,
        fetchedAtIso: micro.fetchedAt,
        ageMs,
        latencyMs,
        stale,
      };
      if (stale) result.errors.push(`Quote from ${micro.provider} is stale (${Math.round(ageMs / 1000)}s old).`);
      if (latencyMs > 2500) result.warnings.push(`Quote latency ${latencyMs}ms is high.`);
      if (micro.bestBid !== null && micro.bestAsk !== null && micro.bestBid >= micro.bestAsk) {
        result.errors.push("Crossed quote: bid >= ask.");
      }
      if (micro.bestBid === null || micro.bestAsk === null) {
        result.warnings.push(
          `Bid/ask unavailable from ${micro.provider} — spread cannot be verified, so entry-tolerance classification is approximate.`
        );
      }
    }
  } catch (err) {
    result.warnings.push(
      `Live quote unavailable (${err instanceof Error ? err.message : String(err)}); falling back to candles.`
    );
  }

  // --- Candles: sync / timezone / precision / gaps ---
  try {
    const tf = timeframe as Timeframe;
    const market = await fetchMarketOHLCV(inst.display, tf, 60, "auto", true);
    const bars = market.bars;
    const expectedIntervalMs = timeframeIntervalMs(tf);
    const latest = bars[bars.length - 1];
    const latestMs = latest ? (Number.isFinite(latest.time) ? latest.time : Date.parse(latest.date)) : null;
    const latestAgeMs = latestMs !== null ? Math.max(0, Date.now() - latestMs) : null;

    const deltas: number[] = [];
    for (let i = 1; i < bars.length; i++) {
      const prev = bars[i - 1].time;
      const curr = bars[i].time;
      if (Number.isFinite(prev) && Number.isFinite(curr) && curr > prev) deltas.push(curr - prev);
    }
    const detectedIntervalMs = median(deltas);
    const syncedToInterval =
      detectedIntervalMs !== null &&
      Math.abs(detectedIntervalMs - expectedIntervalMs) <= expectedIntervalMs * 0.1;

    const precisionDecimals = decimalPlaces(bars.slice(-20).map((b) => b.close));
    const latestDate = latestMs !== null ? new Date(latestMs) : null;
    const timezoneOffsetMinutes = latestDate
      ? latestDate.getUTCHours() * 60 + latestDate.getUTCMinutes()
      : null;

    let gaps = 0;
    if (detectedIntervalMs !== null) {
      for (const d of deltas) if (d > detectedIntervalMs * 1.5) gaps += 1;
    }

    result.candles = {
      source: market.source,
      barCount: bars.length,
      latestBarIso: latestMs !== null ? new Date(latestMs).toISOString() : null,
      latestBarAgeMs: latestAgeMs,
      expectedIntervalMs,
      detectedIntervalMs,
      syncedToInterval,
      timezoneOffsetMinutes,
      precisionDecimals,
      gaps,
    };

    if (bars.length < 30) result.errors.push(`Only ${bars.length} candles returned; 30+ required.`);
    if (!syncedToInterval) {
      result.warnings.push(
        `Candle cadence ${detectedIntervalMs}ms does not match ${tf} (${expectedIntervalMs}ms) — provider may be serving a different interval.`
      );
    }
    if (gaps > 0) result.warnings.push(`${gaps} missing-candle gap(s) detected.`);
    if (latestAgeMs !== null && latestAgeMs > expectedIntervalMs * 3) {
      result.errors.push(`Latest candle is ${Math.round(latestAgeMs / 60_000)}m old — feed is stale.`);
    }
    if (meta && precisionDecimals !== null && precisionDecimals < meta.priceDecimals) {
      result.warnings.push(
        `Feed precision (${precisionDecimals}dp) is coarser than instrument precision (${meta.priceDecimals}dp).`
      );
    }
  } catch (err) {
    result.errors.push(`Candle feed failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  // --- Cross-provider sanity ---
  const refPrice = result.quote?.lastPrice ?? null;
  const refProvider = result.quote?.source ?? result.candles?.source;
  if (refPrice !== null && refPrice > 0 && refProvider) {
    try {
      const cross = await compareCrossProviderPrice(inst.display, refPrice, refProvider);
      result.crossProvider = {
        secondaryProvider: cross.secondaryProvider ?? null,
        secondaryPrice: cross.secondaryPrice ?? null,
        divergencePct: cross.divergencePct ?? null,
        status: cross.status,
      };
      if (cross.status === "divergent") {
        result.warnings.push(
          `Cross-provider divergence ${cross.divergencePct}% (${refProvider} vs ${cross.secondaryProvider}).`
        );
      }
    } catch {
      // optional check — absence is not a failure
    }
  }

  result.tradable =
    result.errors.length === 0 &&
    result.candles !== null &&
    result.candles.barCount >= 30 &&
    (result.quote === null || !result.quote.stale);

  return result;
}

/** One-line summary suitable for a UI badge. */
export function summarizeValidation(v: InstrumentDataValidation): string {
  const parts: string[] = [`${v.mappedSymbol} (${v.assetClass})`];
  if (v.quote) {
    parts.push(`src=${v.quote.source}`);
    if (v.quote.spreadBps !== null) parts.push(`spread=${round(v.quote.spreadBps, 1)}bps`);
    parts.push(`latency=${v.quote.latencyMs}ms`);
  } else if (v.candles) {
    parts.push(`src=${v.candles.source}`);
  }
  if (v.candles?.latestBarIso) parts.push(`lastBar=${v.candles.latestBarIso}`);
  parts.push(v.tradable ? "TRADABLE" : "NOT TRADABLE");
  return parts.join(" · ");
}
