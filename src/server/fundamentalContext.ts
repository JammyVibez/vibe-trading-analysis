import {
  type EconomicCalendarEvent,
  getMarketIntelligenceRawSnapshot,
  initMarketIntelligenceStore,
  type NewsArticleRecord,
  refreshAllMarketIntelligence,
} from "./marketIntelligence.js";

export interface FundamentalNewsHeadline {
  title: string;
  sourceName: string;
  category: string;
  publishedAt: string;
  url: string;
  isBreaking: boolean;
  summary: string;
}

export interface FundamentalCalendarHighlight {
  id: string;
  title: string;
  currency: string;
  category: string;
  impact: string;
  status: string;
  scheduledAtUtc: string;
  previousValue?: string;
  forecastValue?: string;
  actualValue?: string;
  actualVerified: boolean;
  surpriseSummary: string;
  minutesFromNow: number | null;
}

export interface FundamentalContextSnapshot {
  symbol: string;
  assetCategory: "Crypto" | "Forex" | "Indices" | "Commodities" | "Bonds" | "Gold" | "Stocks";
  relatedCurrencies: string[];
  dataFreshness: "live" | "delayed" | "unavailable";
  lastSyncedAt?: string;
  staleOrUnavailableNote?: string;
  highImpactCautionActive: boolean;
  highImpactCautionReason: string | null;
  relevantNews: FundamentalNewsHeadline[];
  upcomingOrRecentEvents: FundamentalCalendarHighlight[];
  verifiedFactsSummary: string[];
  fundamentalInterpretationNote: string;
}

export function inferInstrumentAssetMeta(symbolRaw: string): {
  assetCategory: FundamentalContextSnapshot["assetCategory"];
  currencies: string[];
  keywords: string[];
} {
  const sym = symbolRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

  if (/^(XAU|XAG|GOLD|SILVER)/.test(sym) || sym === "GCF" || sym === "SIF") {
    return {
      assetCategory: "Gold",
      currencies: ["USD", "EUR"],
      keywords: ["gold", "xau", "bullion", "real yield", "treasury", "inflation", "cpi", "fed", "fomc", "nfp", "dollar", "dxy"],
    };
  }

  if (
    /^(US\d{2}Y|DE\d{2}Y|UK\d{2}Y|JP\d{2}Y|TNX|TYX|IRX|FVX|TLT|IEF|SHY|BND|AGG|HYG|LQD|TIP|ZB|ZN|ZF|ZT|BUND|GILT)/.test(
      sym
    )
  ) {
    return {
      assetCategory: "Bonds",
      currencies: sym.startsWith("DE") ? ["EUR", "USD"] : sym.startsWith("UK") ? ["GBP", "USD"] : ["USD"],
      keywords: ["treasury", "yield", "bond", "auction", "fed", "fomc", "cpi", "ppi", "pce", "rate", "ecb", "boe"],
    };
  }

  if (
    /^(USOIL|UKOIL|WTI|BRENT|NGAS|NATGAS|COPPER|PLATINUM|CORN|WHEAT|SOYBEAN|CLF|BZF|NGF|HGF|XCUUSD|XPTUSD)/.test(
      sym
    )
  ) {
    return {
      assetCategory: "Commodities",
      currencies: ["USD"],
      keywords: ["oil", "wti", "brent", "opec", "energy", "gas", "copper", "commodit", "inventory", "eia", "china", "dollar"],
    };
  }

  if (/(US30|NAS100|NDX|SPX|SP500|US500|GER40|DE40|DAX|UK100|FTSE|JP225|NIKKEI|FRA40|HK50|DOW|QQQ|SPY|DXY|VIX)/.test(sym)) {
    return {
      assetCategory: "Indices",
      currencies: sym.includes("GER") || sym.includes("DE40") || sym.includes("FRA") ? ["EUR", "USD"] : sym.includes("UK") ? ["GBP", "USD"] : sym.includes("JP") ? ["JPY", "USD"] : ["USD"],
      keywords: ["s&p", "nasdaq", "dow", "dax", "ftse", "equities", "wall street", "fed", "fomc", "cpi", "nfp", "gdp", "treasury", "rate"],
    };
  }

  if (/(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|SUI|TON|PEPE|SHIB|CRYPTO)/.test(sym) || sym.endsWith("USDT") || sym.endsWith("USDC")) {
    const base = sym.replace(/(USDT|USDC|USD|PERP)$/i, "");
    const extraKw = base === "BTC" ? ["bitcoin", "btc", "etf"] : base === "ETH" ? ["ethereum", "eth"] : [base.toLowerCase()];
    return {
      assetCategory: "Crypto",
      currencies: ["USD"],
      keywords: [...extraKw, "crypto", "bitcoin", "etf", "sec", "fed", "fomc", "cpi", "liquidity", "rate"],
    };
  }

  const fxCurrencies = ["EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF", "USD"];
  const matchedCurrencies = fxCurrencies.filter((c) => sym.includes(c));
  if (matchedCurrencies.length >= 2 || (sym.length === 6 && matchedCurrencies.length >= 1)) {
    return {
      assetCategory: "Forex",
      currencies: matchedCurrencies.length > 0 ? matchedCurrencies : ["USD"],
      keywords: [
        ...matchedCurrencies.map((c) => c.toLowerCase()),
        "forex",
        "dollar",
        "dxy",
        "central bank",
        "rate",
        "cpi",
        "nfp",
        "fomc",
        "ecb",
        "boe",
        "boj",
      ],
    };
  }

  return {
    assetCategory: "Stocks",
    currencies: ["USD"],
    keywords: [sym.toLowerCase(), "stocks", "equities", "earnings", "fed", "fomc", "cpi", "gdp", "rate"],
  };
}

export function parseNumericMacroValue(raw?: string): number | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.replace(/[,%\s]/g, "").replace(/[KMBT]$/i, (m) => {
    const upper = m.toUpperCase();
    if (upper === "K") return "e3";
    if (upper === "M") return "e6";
    if (upper === "B") return "e9";
    if (upper === "T") return "e12";
    return "";
  });
  const match = cleaned.match(/^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

export function computeMacroSurprise(actual?: string, forecast?: string, previous?: string): string {
  if (!actual || !actual.trim()) {
    if (forecast || previous) {
      return `Pending release (Forecast: ${forecast || "N/A"}, Previous: ${previous || "N/A"})`;
    }
    return "Pending release";
  }

  const actNum = parseNumericMacroValue(actual);
  const fcNum = parseNumericMacroValue(forecast);
  if (actNum !== null && fcNum !== null) {
    const diff = actNum - fcNum;
    const pctNote = fcNum !== 0 ? ` (${diff >= 0 ? "+" : ""}${((diff / Math.abs(fcNum)) * 100).toFixed(1)}% vs forecast)` : "";
    if (Math.abs(diff) < 1e-9) {
      return `Inline with forecast: Actual ${actual} vs Forecast ${forecast} (Prev ${previous || "N/A"})`;
    }
    return `${diff > 0 ? "Above forecast" : "Below forecast"}: Actual ${actual} vs Forecast ${forecast}${pctNote} (Prev ${previous || "N/A"})`;
  }

  return `Released: Actual ${actual} (Forecast ${forecast || "N/A"}, Prev ${previous || "N/A"})`;
}

export function buildFundamentalContextSnapshotFromData(params: {
  symbol: string;
  articles: NewsArticleRecord[];
  calendarEvents: EconomicCalendarEvent[];
  lastSuccessfulSyncAt?: string;
  nowMs?: number;
}): FundamentalContextSnapshot {
  const nowMs = params.nowMs ?? Date.now();
  const meta = inferInstrumentAssetMeta(params.symbol || "BTCUSDT");

  const scoredArticles = params.articles
    .map((art) => {
      const hay = `${art.title} ${art.summary} ${art.category}`.toLowerCase();
      let score = 0;
      for (const kw of meta.keywords) {
        if (hay.includes(kw)) score += 3;
      }
      if (art.category === "Central Banks" || art.category === "Macro") score += 2;
      if (meta.assetCategory === "Crypto" && art.category === "Crypto") score += 4;
      if (meta.assetCategory === "Forex" && art.category === "Forex") score += 4;
      if ((meta.assetCategory === "Gold" || meta.assetCategory === "Commodities") && art.category === "Commodities") score += 4;
      if (meta.assetCategory === "Bonds" && (art.category === "Central Banks" || art.category === "Macro")) score += 4;
      if ((meta.assetCategory === "Stocks" || meta.assetCategory === "Indices") && art.category === "Stocks") score += 4;
      if (art.isBreaking) score += 3;
      const ageHours = Math.max(0, (nowMs - Date.parse(art.publishedAt)) / 3600_000);
      if (Number.isFinite(ageHours) && ageHours <= 12) score += 2;
      return { art, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.art.publishedAt.localeCompare(a.art.publishedAt))
    .slice(0, 6)
    .map(({ art }) => ({
      title: art.title,
      sourceName: art.sourceName,
      category: art.category,
      publishedAt: art.publishedAt,
      url: art.url,
      isBreaking: art.isBreaking,
      summary: art.summary,
    }));

  const relevantEventsRaw = params.calendarEvents
    .map((ev) => {
      const evMs = Date.parse(ev.scheduledAtUtc);
      const minutesFromNow = Number.isFinite(evMs) ? Math.round((evMs - nowMs) / 60_000) : null;
      let relevance = 0;
      if (meta.currencies.includes(ev.currency.toUpperCase())) relevance += 5;
      else if (ev.currency.toUpperCase() === "USD") relevance += 3;
      if (ev.impact === "High") relevance += 5;
      else if (ev.impact === "Medium") relevance += 2;
      if (["CPI", "Core CPI", "NFP", "FOMC", "Interest Rate", "GDP", "PPI"].includes(ev.category)) {
        relevance += 3;
      }
      const withinWindow = minutesFromNow !== null && minutesFromNow >= -24 * 60 && minutesFromNow <= 48 * 60;
      if (!withinWindow) relevance -= 6;
      return { ev, relevance, minutesFromNow };
    })
    .filter((x) => x.relevance >= 3)
    .sort((a, b) => {
      const aAbs = a.minutesFromNow !== null ? Math.abs(a.minutesFromNow) : 99999;
      const bAbs = b.minutesFromNow !== null ? Math.abs(b.minutesFromNow) : 99999;
      return b.relevance - a.relevance || aAbs - bAbs;
    })
    .slice(0, 6);

  const upcomingOrRecentEvents: FundamentalCalendarHighlight[] = relevantEventsRaw.map(({ ev, minutesFromNow }) => ({
    id: ev.id,
    title: ev.title,
    currency: ev.currency,
    category: ev.category,
    impact: ev.impact,
    status: ev.status,
    scheduledAtUtc: ev.scheduledAtUtc,
    previousValue: ev.previousValue,
    forecastValue: ev.forecastValue,
    actualValue: ev.actualValue,
    actualVerified: ev.actualVerified,
    surpriseSummary: computeMacroSurprise(ev.actualValue, ev.forecastValue, ev.previousValue),
    minutesFromNow,
  }));

  const imminentHighImpact = upcomingOrRecentEvents.find(
    (ev) =>
      ev.impact === "High" &&
      ev.minutesFromNow !== null &&
      ev.minutesFromNow >= -35 &&
      ev.minutesFromNow <= 45
  );

  const lastSyncMs = params.lastSuccessfulSyncAt ? Date.parse(params.lastSuccessfulSyncAt) : NaN;
  const ageMin = Number.isFinite(lastSyncMs) ? (nowMs - lastSyncMs) / 60_000 : Infinity;
  const hasAnyData = params.articles.length > 0 || params.calendarEvents.length > 0;
  const dataFreshness: FundamentalContextSnapshot["dataFreshness"] = !hasAnyData
    ? "unavailable"
    : ageMin <= 45
      ? "live"
      : "delayed";

  const staleOrUnavailableNote =
    dataFreshness === "unavailable"
      ? "Live macro RSS & economic calendar feeds have not loaded yet — fundamental catalyst check unavailable."
      : dataFreshness === "delayed"
        ? `Fundamental feeds last synced ${Math.round(ageMin)} minutes ago (delayed) — verify breaking headlines on calendar.`
        : undefined;

  const verifiedFactsSummary: string[] = [];
  if (upcomingOrRecentEvents.length > 0) {
    for (const ev of upcomingOrRecentEvents.slice(0, 3)) {
      const timing =
        ev.minutesFromNow === null
          ? ev.scheduledAtUtc
          : ev.minutesFromNow > 0
            ? `in ${ev.minutesFromNow}m`
            : `${Math.abs(ev.minutesFromNow)}m ago`;
      verifiedFactsSummary.push(
        `[${ev.impact} ${ev.currency}] ${ev.title} (${timing}): ${ev.surpriseSummary}`
      );
    }
  } else {
    verifiedFactsSummary.push("No high/medium-impact macro releases matched within +/-24–48h in the loaded calendar.");
  }
  if (scoredArticles.length > 0) {
    verifiedFactsSummary.push(
      `Latest verified headline (${scoredArticles[0].sourceName}): "${scoredArticles[0].title}"`
    );
  }

  return {
    symbol: params.symbol,
    assetCategory: meta.assetCategory,
    relatedCurrencies: meta.currencies,
    dataFreshness,
    lastSyncedAt: params.lastSuccessfulSyncAt,
    staleOrUnavailableNote,
    highImpactCautionActive: Boolean(imminentHighImpact),
    highImpactCautionReason: imminentHighImpact
      ? `High-impact ${imminentHighImpact.currency} catalyst (${imminentHighImpact.title}) is active/imminent (${
          imminentHighImpact.minutesFromNow !== null && imminentHighImpact.minutesFromNow >= 0
            ? `in ${imminentHighImpact.minutesFromNow}m`
            : `${Math.abs(imminentHighImpact.minutesFromNow ?? 0)}m ago`
        }) — spreads, slippage, and liquidity sweeps are elevated.`
      : null,
    relevantNews: scoredArticles,
    upcomingOrRecentEvents,
    verifiedFactsSummary,
    fundamentalInterpretationNote:
      "Verified Facts above come strictly from DPX RSS & Calendar feeds; directional market reaction is AI interpretation and must align with technical structure before entering.",
  };
}

export async function getFundamentalContextForSymbol(symbol: string): Promise<FundamentalContextSnapshot> {
  await initMarketIntelligenceStore();
  let snap = getMarketIntelligenceRawSnapshot();
  if (snap.articles.length === 0 && snap.calendarEvents.length === 0) {
    try {
      await Promise.race([
        refreshAllMarketIntelligence({ autoAnalyzeMajorReleases: false }),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
      snap = getMarketIntelligenceRawSnapshot();
    } catch {
      // keep non-fatal fallback reporting unavailable state
    }
  }
  return buildFundamentalContextSnapshotFromData({
    symbol,
    articles: snap.articles,
    calendarEvents: snap.calendarEvents,
    lastSuccessfulSyncAt: snap.lastSuccessfulSyncAt,
  });
}

export function formatFundamentalContextForPrompt(ctx: FundamentalContextSnapshot): string {
  const lines = [
    `FUNDAMENTAL & MACRO CONTEXT (${ctx.symbol} · ${ctx.assetCategory} · Currencies: ${ctx.relatedCurrencies.join(", ")} · Feed: ${ctx.dataFreshness.toUpperCase()}):`,
    ...(ctx.staleOrUnavailableNote ? [`- Feed Notice: ${ctx.staleOrUnavailableNote}`] : []),
    ...(ctx.highImpactCautionReason ? [`- EVENT RISK ALERT: ${ctx.highImpactCautionReason}`] : []),
    "- Verified Calendar Events:",
    ...(ctx.upcomingOrRecentEvents.length > 0
      ? ctx.upcomingOrRecentEvents.map(
          (ev) =>
            `  * [${ev.impact} | ${ev.currency} | ${ev.status}] ${ev.title} (${ev.scheduledAtUtc}) -> ${ev.surpriseSummary}`
        )
      : ["  * None matched in current +/-24-48h window."]),
    "- Verified Financial Headlines:",
    ...(ctx.relevantNews.length > 0
      ? ctx.relevantNews.map(
          (n) => `  * [${n.sourceName} | ${n.category}${n.isBreaking ? " | BREAKING" : ""}] ${n.title} — ${n.summary.slice(0, 140)}`
        )
      : ["  * No matching headlines cached yet."]),
    `- Rule: ${ctx.fundamentalInterpretationNote}`,
  ];
  return lines.join("\n");
}
