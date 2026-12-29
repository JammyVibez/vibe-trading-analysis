import { fetchMarketOHLCV } from "./marketData.js";
import { getMarketIntelligenceRawSnapshot, syncEconomicCalendar } from "./marketIntelligence.js";

export interface CryptoDerivativesFlow {
  venue: "binance" | "bybit" | "combined";
  openInterestUsd: number | null;
  oiDelta1hPct: number | null;
  fundingRatePct: number | null; // e.g., +0.01 = 0.01% per 8h
  fundingBias: "CROWDED_LONG" | "CROWDED_SHORT" | "NEUTRAL";
  longShortRatio: number | null; // global account ratio (>1.4 crowded long, <0.75 crowded short)
  spotPerpBasisBps: number | null; // positive = perp trading above spot
  summary: string;
}

export interface MacroBenchmarkReading {
  symbol: string;
  price: number;
  changePctIntraday: number;
  direction: "UP" | "DOWN" | "FLAT";
  momentumNote: string;
}

export interface EventBlackoutStatus {
  blackoutActive: boolean;
  cautionActive: boolean;
  severity: "NONE" | "CAUTION" | "BLACKOUT";
  eventTitle: string | null;
  currency: string | null;
  minutesUntil: number | null;
  scheduledAtUtc: string | null;
  calendarFreshness: "live" | "cached" | "empty";
  reason: string;
}

export interface ExternalFlowReport {
  checkedAt: string;
  assetClass: "crypto" | "forex" | "metals" | "indices" | "commodities" | "bonds";
  cryptoDerivatives: CryptoDerivativesFlow | null;
  macroBenchmarks: MacroBenchmarkReading[];
  alignment: "CONFIRMS" | "NEUTRAL" | "HEADWIND" | "VETO";
  vetoActive: boolean;
  vetoReason: string | null;
  confirmations: string[];
  headwinds: string[];
  summary: string;
}

const TTL_MS = 2 * 60 * 1000;
const cryptoCache = new Map<string, { expiresAt: number; data: CryptoDerivativesFlow | null }>();
let macroCache: { expiresAt: number; benchmarks: MacroBenchmarkReading[] } | null = null;
let lastCalendarSyncAttempt = 0;

function detectAssetClass(symbol: string): ExternalFlowReport["assetClass"] {
  const s = String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.includes("XAU") || s.includes("GOLD") || s.includes("XAG") || s.includes("SILVER")) {
    return "metals";
  }
  if (s.includes("BTC") || s.includes("ETH") || s.includes("SOL") || s.includes("BNB") || s.includes("XRP") || s.endsWith("USDT") || s.endsWith("PERP")) {
    return "crypto";
  }
  if (s.includes("US30") || s.includes("NAS") || s.includes("NDX") || s.includes("SPX") || s.includes("DJI") || s.includes("DAX") || s.includes("GER40")) {
    return "indices";
  }
  if (s.includes("OIL") || s.includes("WTI") || s.includes("BRENT") || s.includes("NGAS")) {
    return "commodities";
  }
  if (s.includes("US10Y") || s.includes("US02Y") || s.includes("US30Y") || s.includes("TLT")) {
    return "bonds";
  }
  return "forex";
}

function getRelevantCurrenciesForSymbol(symbol: string): Set<string> {
  const s = String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const out = new Set<string>(["USD"]); // USD moves almost every global asset
  if (s.includes("EUR")) out.add("EUR");
  if (s.includes("GBP")) out.add("GBP");
  if (s.includes("JPY")) out.add("JPY");
  if (s.includes("AUD")) out.add("AUD");
  if (s.includes("CAD")) out.add("CAD");
  if (s.includes("CHF")) out.add("CHF");
  if (s.includes("NZD")) out.add("NZD");
  return out;
}

const MAJOR_BLACKOUT_KEYWORDS = [
  "cpi",
  "nfp",
  "non-farm",
  "nonfarm",
  "payroll",
  "fomc",
  "fed interest",
  "federal funds",
  "rate decision",
  "powell",
  "pce",
  "ecb",
  "boe",
  "boj",
  "unemployment rate",
  "gdp",
];

/**
 * Pure event-blackout evaluation (unit-testable with synthetic timestamps/events).
 */
export function evaluateEconomicEventBlackout(params: {
  symbol: string;
  events: Array<{
    title: string;
    currency: string;
    impact: string;
    scheduledAtUtc: string;
    actualValue?: string;
  }>;
  nowMs?: number;
  calendarFreshness?: EventBlackoutStatus["calendarFreshness"];
}): EventBlackoutStatus {
  const nowMs = params.nowMs ?? Date.now();
  const currencies = getRelevantCurrenciesForSymbol(params.symbol);
  const freshness = params.calendarFreshness ?? (params.events.length > 0 ? "live" : "empty");

  let closestBlackout: { title: string; currency: string; minutes: number; iso: string } | null = null;
  let closestCaution: { title: string; currency: string; minutes: number; iso: string } | null = null;

  for (const ev of params.events) {
    if (!ev || ev.impact !== "High") continue;
    const evCur = String(ev.currency || "").toUpperCase();
    if (evCur && !currencies.has(evCur) && evCur !== "ALL") continue;

    const scheduledMs = Date.parse(ev.scheduledAtUtc);
    if (!Number.isFinite(scheduledMs)) continue;
    const minutesUntil = Math.round((scheduledMs - nowMs) / 60_000);
    const titleLower = String(ev.title || "").toLowerCase();
    const isTierOne = MAJOR_BLACKOUT_KEYWORDS.some((kw) => titleLower.includes(kw));

    // Hard blackout window: 45 min before to 30 min after tier-1 high-impact release
    if (minutesUntil >= -30 && minutesUntil <= 45) {
      if (isTierOne || (minutesUntil >= -15 && minutesUntil <= 20)) {
        if (!closestBlackout || Math.abs(minutesUntil) < Math.abs(closestBlackout.minutes)) {
          closestBlackout = {
            title: ev.title,
            currency: evCur || "USD",
            minutes: minutesUntil,
            iso: ev.scheduledAtUtc,
          };
        }
      }
    } else if (minutesUntil > 45 && minutesUntil <= 120) {
      if (!closestCaution || minutesUntil < closestCaution.minutes) {
        closestCaution = {
          title: ev.title,
          currency: evCur || "USD",
          minutes: minutesUntil,
          iso: ev.scheduledAtUtc,
        };
      }
    }
  }

  if (closestBlackout) {
    const timing =
      closestBlackout.minutes > 0
        ? `in ${closestBlackout.minutes} min`
        : closestBlackout.minutes === 0
          ? "RIGHT NOW"
          : `${Math.abs(closestBlackout.minutes)} min ago`;
    return {
      blackoutActive: true,
      cautionActive: true,
      severity: "BLACKOUT",
      eventTitle: closestBlackout.title,
      currency: closestBlackout.currency,
      minutesUntil: closestBlackout.minutes,
      scheduledAtUtc: closestBlackout.iso,
      calendarFreshness: freshness,
      reason: `High-impact news blackout: ${closestBlackout.currency} ${closestBlackout.title} (${timing}). Stand aside until spread & post-release structure settle.`,
    };
  }

  if (closestCaution) {
    return {
      blackoutActive: false,
      cautionActive: true,
      severity: "CAUTION",
      eventTitle: closestCaution.title,
      currency: closestCaution.currency,
      minutesUntil: closestCaution.minutes,
      scheduledAtUtc: closestCaution.iso,
      calendarFreshness: freshness,
      reason: `Upcoming high-impact event in ${closestCaution.minutes} min: ${closestCaution.currency} ${closestCaution.title}. Tight risk only.`,
    };
  }

  return {
    blackoutActive: false,
    cautionActive: false,
    severity: "NONE",
    eventTitle: null,
    currency: null,
    minutesUntil: null,
    scheduledAtUtc: null,
    calendarFreshness: freshness,
    reason:
      freshness === "empty"
        ? "No economic calendar data loaded yet — verify macro news manually before execution."
        : "No high-impact news blackout inside the next 45 min.",
  };
}

export async function getLiveEconomicEventBlackout(symbol: string): Promise<EventBlackoutStatus> {
  let snap = getMarketIntelligenceRawSnapshot();
  const now = Date.now();
  // Best-effort refresh if calendar is empty and we haven't tried recently
  if (snap.calendarEvents.length === 0 && now - lastCalendarSyncAttempt > 5 * 60_000) {
    lastCalendarSyncAttempt = now;
    try {
      await Promise.race([
        syncEconomicCalendar(),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
      snap = getMarketIntelligenceRawSnapshot();
    } catch {
      // keep cached/empty safely
    }
  }
  return evaluateEconomicEventBlackout({
    symbol,
    events: snap.calendarEvents,
    nowMs: now,
    calendarFreshness: snap.calendarEvents.length > 0 ? "live" : "empty",
  });
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCryptoPerpSymbol(symbol: string): string {
  const raw = String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.endsWith("USDT")) return raw;
  if (raw.endsWith("USD")) return `${raw}T`;
  return `${raw}USDT`;
}

/**
 * Fetches REAL public crypto derivatives flow from Binance Futures & Bybit Linear (zero API keys).
 */
export async function fetchCryptoDerivativesFlow(symbol: string): Promise<CryptoDerivativesFlow | null> {
  const perpSym = normalizeCryptoPerpSymbol(symbol);
  const cached = cryptoCache.get(perpSym);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  try {
    const [
      bnPremium,
      bnOi,
      bnOiHist,
      bnLsRatio,
      bnSpot,
      bybitTicker,
    ] = await Promise.all([
      fetchJsonWithTimeout<{ lastFundingRate?: string; markPrice?: string; indexPrice?: string }>(
        `https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${encodeURIComponent(perpSym)}`
      ),
      fetchJsonWithTimeout<{ openInterest?: string }>(
        `https://fapi.binance.com/fapi/v1/openInterest?symbol=${encodeURIComponent(perpSym)}`
      ),
      fetchJsonWithTimeout<Array<{ sumOpenInterestValue?: string }>>(
        `https://fapi.binance.com/futures/data/openInterestHist?symbol=${encodeURIComponent(perpSym)}&period=1h&limit=2`
      ),
      fetchJsonWithTimeout<Array<{ longShortRatio?: string }>>(
        `https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${encodeURIComponent(perpSym)}&period=1h&limit=1`
      ),
      fetchJsonWithTimeout<{ price?: string }>(
        `https://data-api.binance.vision/api/v3/ticker/price?symbol=${encodeURIComponent(perpSym)}`
      ),
      fetchJsonWithTimeout<{
        result?: { list?: Array<{ fundingRate?: string; openInterestValue?: string; markPrice?: string; indexPrice?: string }> };
      }>(
        `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${encodeURIComponent(perpSym)}`
      ),
    ]);

    const bybitRow = bybitTicker?.result?.list?.[0];
    const markPrice = Number(bnPremium?.markPrice || bybitRow?.markPrice || 0);
    const spotPrice = Number(bnSpot?.price || bnPremium?.indexPrice || bybitRow?.indexPrice || 0);

    const fundingCandidates: number[] = [];
    if (bnPremium?.lastFundingRate !== undefined && Number.isFinite(Number(bnPremium.lastFundingRate))) {
      fundingCandidates.push(Number(bnPremium.lastFundingRate) * 100);
    }
    if (bybitRow?.fundingRate !== undefined && Number.isFinite(Number(bybitRow.fundingRate))) {
      fundingCandidates.push(Number(bybitRow.fundingRate) * 100);
    }
    const fundingRatePct =
      fundingCandidates.length > 0
        ? Number((fundingCandidates.reduce((a, b) => a + b, 0) / fundingCandidates.length).toFixed(4))
        : null;

    let openInterestUsd: number | null = null;
    const bnOiContracts = Number(bnOi?.openInterest || 0);
    const bybitOiUsd = Number(bybitRow?.openInterestValue || 0);
    if (bnOiContracts > 0 && markPrice > 0) openInterestUsd = Math.round(bnOiContracts * markPrice);
    if (bybitOiUsd > 0) openInterestUsd = (openInterestUsd ?? 0) + Math.round(bybitOiUsd);

    let oiDelta1hPct: number | null = null;
    if (Array.isArray(bnOiHist) && bnOiHist.length >= 2) {
      const prev = Number(bnOiHist[0]?.sumOpenInterestValue || 0);
      const curr = Number(bnOiHist[1]?.sumOpenInterestValue || 0);
      if (prev > 0 && curr > 0) {
        oiDelta1hPct = Number((((curr - prev) / prev) * 100).toFixed(2));
      }
    }

    const lsRaw = Number(bnLsRatio?.[0]?.longShortRatio || 0);
    const longShortRatio = lsRaw > 0 ? Number(lsRaw.toFixed(2)) : null;

    let spotPerpBasisBps: number | null = null;
    if (markPrice > 0 && spotPrice > 0) {
      spotPerpBasisBps = Number((((markPrice - spotPrice) / spotPrice) * 10_000).toFixed(1));
    }

    if (fundingRatePct === null && openInterestUsd === null && longShortRatio === null) {
      cryptoCache.set(perpSym, { expiresAt: Date.now() + TTL_MS, data: null });
      return null;
    }

    let fundingBias: CryptoDerivativesFlow["fundingBias"] = "NEUTRAL";
    if ((fundingRatePct !== null && fundingRatePct >= 0.03) || (longShortRatio !== null && longShortRatio >= 1.6)) {
      fundingBias = "CROWDED_LONG";
    } else if ((fundingRatePct !== null && fundingRatePct <= -0.02) || (longShortRatio !== null && longShortRatio <= 0.68)) {
      fundingBias = "CROWDED_SHORT";
    }

    const venue: CryptoDerivativesFlow["venue"] =
      bnPremium && bybitRow ? "combined" : bnPremium ? "binance" : "bybit";

    const parts: string[] = [];
    if (fundingRatePct !== null) parts.push(`Funding ${fundingRatePct >= 0 ? "+" : ""}${fundingRatePct.toFixed(4)}%`);
    if (oiDelta1hPct !== null) parts.push(`OI 1h ${oiDelta1hPct >= 0 ? "+" : ""}${oiDelta1hPct.toFixed(2)}%`);
    if (longShortRatio !== null) parts.push(`L/S ${longShortRatio.toFixed(2)}`);
    if (spotPerpBasisBps !== null) parts.push(`Basis ${spotPerpBasisBps >= 0 ? "+" : ""}${spotPerpBasisBps.toFixed(1)} bps`);
    if (fundingBias !== "NEUTRAL") {
      parts.push(fundingBias === "CROWDED_LONG" ? "(crowded longs — squeeze risk)" : "(crowded shorts — squeeze risk)");
    }

    const data: CryptoDerivativesFlow = {
      venue,
      openInterestUsd,
      oiDelta1hPct,
      fundingRatePct,
      fundingBias,
      longShortRatio,
      spotPerpBasisBps,
      summary: `${venue.toUpperCase()} perp flow: ${parts.join(" · ")}.`,
    };
    cryptoCache.set(perpSym, { expiresAt: Date.now() + TTL_MS, data });
    return data;
  } catch {
    cryptoCache.set(perpSym, { expiresAt: Date.now() + 30_000, data: null });
    return null;
  }
}

/**
 * Fetches live macro benchmarks (DXY, US10Y, XAGUSD, NAS100) via existing TradingView feed.
 */
async function fetchMacroBenchmarks(): Promise<MacroBenchmarkReading[]> {
  if (macroCache && macroCache.expiresAt > Date.now()) {
    return macroCache.benchmarks;
  }
  const symbols = ["DXY", "US10Y", "XAGUSD", "NAS100"];
  const settled = await Promise.allSettled(
    symbols.map(async (sym) => {
      const m = await fetchMarketOHLCV(sym, "1h", 30, "auto");
      const bars = m.bars;
      if (!bars || bars.length < 6) return null;
      const last = bars[bars.length - 1];
      const lookback = bars[Math.max(0, bars.length - 7)]; // ~6h intraday momentum
      const pct = lookback.close > 0 ? ((last.close - lookback.close) / lookback.close) * 100 : 0;
      const rounded = Number(pct.toFixed(2));
      const direction: MacroBenchmarkReading["direction"] =
        rounded >= 0.12 ? "UP" : rounded <= -0.12 ? "DOWN" : "FLAT";
      return {
        symbol: sym,
        price: last.close,
        changePctIntraday: rounded,
        direction,
        momentumNote: `${sym} ${rounded >= 0 ? "+" : ""}${rounded.toFixed(2)}% (6h)`,
      } satisfies MacroBenchmarkReading;
    })
  );

  const benchmarks: MacroBenchmarkReading[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && r.value) benchmarks.push(r.value);
  }
  macroCache = { expiresAt: Date.now() + TTL_MS, benchmarks };
  return benchmarks;
}

/**
 * Pure alignment/veto scorer comparing trade direction against independent
 * macro benchmarks (DXY, US10Y, Silver) and crypto derivatives flow.
 */
export function evaluateExternalFlowAlignment(params: {
  symbol: string;
  action: "BUY" | "SELL" | "NO TRADE";
  cryptoDerivatives: CryptoDerivativesFlow | null;
  macroBenchmarks: MacroBenchmarkReading[];
}): ExternalFlowReport {
  const s = String(params.symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const assetClass = detectAssetClass(params.symbol);
  const action = params.action;
  const bySym = new Map(params.macroBenchmarks.map((b) => [b.symbol.toUpperCase(), b]));
  const dxy = bySym.get("DXY");
  const us10y = bySym.get("US10Y");
  const xag = bySym.get("XAGUSD");

  const confirmations: string[] = [];
  const headwinds: string[] = [];
  let vetoActive = false;
  let vetoReason: string | null = null;

  if (action === "BUY" || action === "SELL") {
    // 1. Gold / Silver vs DXY + US10Y Yields (strongest inverse correlation in global macro)
    if (assetClass === "metals") {
      if (action === "BUY") {
        if (dxy?.direction === "UP" && us10y?.direction === "UP") {
          vetoActive = true;
          vetoReason = `Veto: both ${dxy.momentumNote} and ${us10y.momentumNote} are surging — hostile macro backdrop for Gold/Silver longs.`;
          headwinds.push(vetoReason);
        } else if (dxy?.direction === "UP") {
          headwinds.push(`Headwind: ${dxy.momentumNote} rising against long metals.`);
        } else if (dxy?.direction === "DOWN" && us10y?.direction === "DOWN") {
          confirmations.push(`Macro tailwind: ${dxy.momentumNote} & ${us10y.momentumNote} both easing.`);
        } else if (dxy?.direction === "DOWN") {
          confirmations.push(`USD easing (${dxy.momentumNote}) supports long metals.`);
        }
        if (s.includes("XAU") && xag?.direction === "UP") {
          confirmations.push(`Silver confirming upside (${xag.momentumNote}).`);
        } else if (s.includes("XAU") && xag?.direction === "DOWN") {
          headwinds.push(`Inter-metal divergence: ${xag.momentumNote} lagging lower.`);
        }
      } else {
        if (dxy?.direction === "DOWN" && us10y?.direction === "DOWN") {
          vetoActive = true;
          vetoReason = `Veto: both ${dxy.momentumNote} and ${us10y.momentumNote} are falling — hostile macro backdrop for Gold/Silver shorts.`;
          headwinds.push(vetoReason);
        } else if (dxy?.direction === "UP" && us10y?.direction === "UP") {
          confirmations.push(`Macro tailwind: ${dxy.momentumNote} & ${us10y.momentumNote} both rising.`);
        }
      }
    }

    // 2. FX Majors vs DXY
    if (assetClass === "forex" && dxy) {
      const usdQuote = s.endsWith("USD"); // EURUSD, GBPUSD, AUDUSD
      const usdBase = s.startsWith("USD"); // USDJPY, USDCAD, USDCHF
      if (usdQuote) {
        if (action === "BUY" && dxy.changePctIntraday >= 0.3) {
          vetoActive = true;
          vetoReason = `Veto: ${dxy.momentumNote} surging aggressively against ${params.symbol} BUY.`;
          headwinds.push(vetoReason);
        } else if (action === "SELL" && dxy.changePctIntraday <= -0.3) {
          vetoActive = true;
          vetoReason = `Veto: ${dxy.momentumNote} falling sharply against ${params.symbol} SELL.`;
          headwinds.push(vetoReason);
        } else if ((action === "BUY" && dxy.direction === "DOWN") || (action === "SELL" && dxy.direction === "UP")) {
          confirmations.push(`DXY flow aligned (${dxy.momentumNote}).`);
        } else if ((action === "BUY" && dxy.direction === "UP") || (action === "SELL" && dxy.direction === "DOWN")) {
          headwinds.push(`DXY opposing bias (${dxy.momentumNote}).`);
        }
      } else if (usdBase) {
        if (action === "BUY" && dxy.changePctIntraday <= -0.3) {
          vetoActive = true;
          vetoReason = `Veto: ${dxy.momentumNote} dropping sharply against ${params.symbol} BUY.`;
          headwinds.push(vetoReason);
        } else if (action === "SELL" && dxy.changePctIntraday >= 0.3) {
          vetoActive = true;
          vetoReason = `Veto: ${dxy.momentumNote} surging sharply against ${params.symbol} SELL.`;
          headwinds.push(vetoReason);
        } else if ((action === "BUY" && dxy.direction === "UP") || (action === "SELL" && dxy.direction === "DOWN")) {
          confirmations.push(`DXY flow aligned (${dxy.momentumNote}).`);
        }
      }
    }

    // 3. Indices vs Yields & USD
    if (assetClass === "indices" && us10y) {
      if (action === "BUY" && us10y.changePctIntraday >= 0.65) {
        headwinds.push(`Yield spike headwind (${us10y.momentumNote}) pressuring equity longs.`);
      } else if (action === "BUY" && us10y.direction === "DOWN") {
        confirmations.push(`Easing yields (${us10y.momentumNote}) support risk-on longs.`);
      }
    }

    // 4. Crypto Derivatives Flow (Funding / OI / L-S / Basis)
    if (assetClass === "crypto" && params.cryptoDerivatives) {
      const cd = params.cryptoDerivatives;
      if (action === "BUY") {
        if (cd.fundingBias === "CROWDED_LONG" && (cd.oiDelta1hPct ?? 0) > 1.5) {
          vetoActive = true;
          vetoReason = `Veto: crowded longs + rising OI (${cd.summary}) — high long-squeeze risk at entry.`;
          headwinds.push(vetoReason);
        } else if (cd.fundingBias === "CROWDED_LONG") {
          headwinds.push(`Positioning warning: ${cd.summary}`);
        } else if (cd.fundingBias === "CROWDED_SHORT") {
          confirmations.push(`Short-squeeze tailwind: ${cd.summary}`);
        } else {
          confirmations.push(`Balanced derivatives positioning (${cd.summary})`);
        }
      } else {
        if (cd.fundingBias === "CROWDED_SHORT" && (cd.oiDelta1hPct ?? 0) > 1.5) {
          vetoActive = true;
          vetoReason = `Veto: crowded shorts + rising OI (${cd.summary}) — high short-squeeze risk at entry.`;
          headwinds.push(vetoReason);
        } else if (cd.fundingBias === "CROWDED_SHORT") {
          headwinds.push(`Positioning warning: ${cd.summary}`);
        } else if (cd.fundingBias === "CROWDED_LONG") {
          confirmations.push(`Long-liquidation tailwind: ${cd.summary}`);
        } else {
          confirmations.push(`Balanced derivatives positioning (${cd.summary})`);
        }
      }
    }
  }

  let alignment: ExternalFlowReport["alignment"] = "NEUTRAL";
  if (vetoActive) alignment = "VETO";
  else if (confirmations.length > headwinds.length && confirmations.length > 0) alignment = "CONFIRMS";
  else if (headwinds.length > confirmations.length && headwinds.length > 0) alignment = "HEADWIND";

  const summary =
    vetoReason ||
    confirmations[0] ||
    headwinds[0] ||
    (params.macroBenchmarks.length > 0
      ? `Cross-market neutral (${params.macroBenchmarks.map((b) => b.momentumNote).slice(0, 2).join(" · ")}).`
      : "No external flow reading available.");

  return {
    checkedAt: new Date().toISOString(),
    assetClass,
    cryptoDerivatives: params.cryptoDerivatives,
    macroBenchmarks: params.macroBenchmarks,
    alignment,
    vetoActive,
    vetoReason,
    confirmations,
    headwinds,
    summary,
  };
}

/**
 * Live end-to-end external flow fetch & evaluation.
 */
export async function analyzeExternalFlow(params: {
  symbol: string;
  action: "BUY" | "SELL" | "NO TRADE";
}): Promise<ExternalFlowReport> {
  const assetClass = detectAssetClass(params.symbol);
  const [cryptoDerivatives, macroBenchmarks] = await Promise.all([
    assetClass === "crypto" ? fetchCryptoDerivativesFlow(params.symbol) : Promise.resolve(null),
    fetchMacroBenchmarks(),
  ]);
  return evaluateExternalFlowAlignment({
    symbol: params.symbol,
    action: params.action,
    cryptoDerivatives,
    macroBenchmarks,
  });
}
