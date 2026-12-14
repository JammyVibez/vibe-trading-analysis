import type { ConfluenceReport } from "./confluence.js";
import type { IctAnalysisReport, OHLCVBar } from "./ictEngine.js";
import type { VisualAnnotation } from "./screenshotAnalyzer.js";

export interface AnnotatedChartBuildResult {
  available: boolean;
  reason?: string;
  symbol: string;
  timeframe: string;
  sourceLabel: string;
  dataFreshness: string;
  svgDataUrl: string | null;
  levelsMarked: Array<{ label: string; price: number; category: string }>;
}

export function extractPrimaryNumericPrice(raw?: string | number | null): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (!raw || typeof raw !== "string") return null;
  if (/none|n\/a|unconfirmed|stand aside|blocked/i.test(raw)) return null;
  const nums = raw.replace(/,/g, "").match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return null;
  const parsed = nums.slice(0, 2).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (parsed.length === 0) return null;
  if (parsed.length === 2 && /[-–to]/i.test(raw)) {
    return Number(((parsed[0] + parsed[1]) / 2).toFixed(5));
  }
  return parsed[0];
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatAxisPrice(price: number): string {
  const abs = Math.abs(price);
  if (abs >= 1000) return price.toFixed(2);
  if (abs >= 10) return price.toFixed(3);
  if (abs >= 1) return price.toFixed(4);
  return price.toFixed(5);
}

export function buildVerifiedAnnotatedChartSvg(params: {
  symbol: string;
  timeframe: string;
  bars: OHLCVBar[];
  ictReport?: IctAnalysisReport | null;
  quant?: ConfluenceReport | null;
  tradeLevels?: {
    action?: "BUY" | "SELL" | "NO TRADE" | "Buy" | "Sell" | "Wait";
    entry?: number | null;
    stopLoss?: number | null;
    tp1?: number | null;
    tp2?: number | null;
    tp3?: number | null;
    support?: number | null;
    resistance?: number | null;
    trendLabel?: string;
  };
  sourceLabel?: string;
  dataFreshness?: string;
}): AnnotatedChartBuildResult {
  const cleanBars = (params.bars || []).filter(
    (b) =>
      Number.isFinite(b.open) &&
      Number.isFinite(b.high) &&
      Number.isFinite(b.low) &&
      Number.isFinite(b.close) &&
      b.high >= b.low
  );

  if (cleanBars.length < 10) {
    return {
      available: false,
      reason: "Verified historical/live OHLCV candlesticks are unavailable — chart image omitted rather than fabricated.",
      symbol: params.symbol,
      timeframe: params.timeframe,
      sourceLabel: params.sourceLabel || "Unavailable",
      dataFreshness: params.dataFreshness || "unavailable",
      svgDataUrl: null,
      levelsMarked: [],
    };
  }

  const visibleBars = cleanBars.slice(-72);
  const width = 960;
  const height = 520;
  const padLeft = 18;
  const padRight = 132;
  const padTop = 54;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const setup = params.ictReport?.setup;
  const actionRaw = String(params.tradeLevels?.action ?? setup?.action ?? "NO TRADE").toUpperCase();
  const isTradeActive = actionRaw === "BUY" || actionRaw === "SELL";

  const candidateLevels: Array<{
    label: string;
    price: number;
    color: string;
    category: string;
    dashed?: boolean;
  }> = [];

  if (isTradeActive) {
    const entry = params.tradeLevels?.entry ?? setup?.entryZone.triggerPrice ?? null;
    const sl = params.tradeLevels?.stopLoss ?? setup?.stopLoss ?? null;
    const tp1 = params.tradeLevels?.tp1 ?? setup?.takeProfit1 ?? null;
    const tp2 = params.tradeLevels?.tp2 ?? setup?.takeProfit2 ?? null;
    const tp3 = params.tradeLevels?.tp3 ?? setup?.takeProfit3 ?? null;
    if (entry && Number.isFinite(entry)) candidateLevels.push({ label: "ENTRY", price: entry, color: "#34d399", category: "entry_zone" });
    if (sl && Number.isFinite(sl)) candidateLevels.push({ label: "SL", price: sl, color: "#ef4444", category: "sl_tp", dashed: true });
    if (tp1 && Number.isFinite(tp1)) candidateLevels.push({ label: "TP1", price: tp1, color: "#10b981", category: "sl_tp", dashed: true });
    if (tp2 && Number.isFinite(tp2)) candidateLevels.push({ label: "TP2", price: tp2, color: "#10b981", category: "sl_tp", dashed: true });
    if (tp3 && Number.isFinite(tp3)) candidateLevels.push({ label: "TP3", price: tp3, color: "#059669", category: "sl_tp", dashed: true });
  }

  const pdh = params.ictReport?.liquidity.pdh ?? params.quant?.institutional.pdh;
  const pdl = params.ictReport?.liquidity.pdl ?? params.quant?.institutional.pdl;
  if (pdh && Number.isFinite(pdh)) candidateLevels.push({ label: "PDH", price: pdh, color: "#f59e0b", category: "liquidity", dashed: true });
  if (pdl && Number.isFinite(pdl)) candidateLevels.push({ label: "PDL", price: pdl, color: "#f59e0b", category: "liquidity", dashed: true });
  const resPrice = params.tradeLevels?.resistance ?? params.quant?.structure.recentSwingHigh;
  const supPrice = params.tradeLevels?.support ?? params.quant?.structure.recentSwingLow;
  if (resPrice && Number.isFinite(resPrice)) {
    candidateLevels.push({ label: "RES", price: resPrice, color: "#fb7185", category: "sr", dashed: true });
  }
  if (supPrice && Number.isFinite(supPrice)) {
    candidateLevels.push({ label: "SUP", price: supPrice, color: "#22c55e", category: "sr", dashed: true });
  }

  let minP = Math.min(...visibleBars.map((b) => b.low));
  let maxP = Math.max(...visibleBars.map((b) => b.high));
  const barSpan = Math.max(1e-9, maxP - minP);

  // Only include price levels that sit realistically near visible price structure so axes don't squash candles
  const markedLevels = candidateLevels.filter(
    (lvl) => lvl.price >= minP - barSpan * 0.45 && lvl.price <= maxP + barSpan * 0.45
  );

  for (const lvl of markedLevels) {
    if (lvl.price < minP) minP = lvl.price;
    if (lvl.price > maxP) maxP = lvl.price;
  }

  const span = Math.max(1e-9, maxP - minP);
  minP -= span * 0.08;
  maxP += span * 0.08;
  const finalSpan = Math.max(1e-9, maxP - minP);

  const priceToY = (p: number) => padTop + ((maxP - p) / finalSpan) * plotH;
  const idxToX = (i: number) => padLeft + ((i + 0.5) / visibleBars.length) * plotW;

  const svgParts: string[] = [];
  svgParts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(params.symbol)} ${escapeXml(params.timeframe)} annotated chart">`
  );
  svgParts.push(`<rect width="${width}" height="${height}" fill="#090B0F" />`);

  // Horizontal grid + right price axis
  for (let i = 0; i <= 5; i++) {
    const frac = i / 5;
    const p = maxP - frac * finalSpan;
    const y = priceToY(p);
    svgParts.push(`<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="#1F242D" stroke-width="1" />`);
    svgParts.push(
      `<text x="${width - padRight + 8}" y="${(y + 4).toFixed(1)}" fill="#9CA3AF" font-size="11" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(formatAxisPrice(p))}</text>`
    );
  }
  svgParts.push(`<line x1="${width - padRight}" y1="${padTop}" x2="${width - padRight}" y2="${height - padBottom}" stroke="#2A303C" stroke-width="1" />`);

  // Highlight Order Blocks & FVGs strictly from verified ICT report or Confluence institutional summary
  const fvgBoxes: Array<{ direction: "bullish" | "bearish"; low: number; high: number }> = params.ictReport
    ? params.ictReport.imbalances.fvgs
        .filter((f) => !f.mitigated)
        .slice(-3)
        .map((f) => ({ direction: f.direction, low: f.low, high: f.high }))
    : [
        ...(params.quant?.institutional.nearestBullishFvg
          ? [{ direction: params.quant.institutional.nearestBullishFvg.type, low: params.quant.institutional.nearestBullishFvg.low, high: params.quant.institutional.nearestBullishFvg.high }]
          : []),
        ...(params.quant?.institutional.nearestBearishFvg
          ? [{ direction: params.quant.institutional.nearestBearishFvg.type, low: params.quant.institutional.nearestBearishFvg.low, high: params.quant.institutional.nearestBearishFvg.high }]
          : []),
      ];

  for (const fvg of fvgBoxes) {
    if (fvg.high < minP || fvg.low > maxP) continue;
    const yTop = Math.max(padTop, priceToY(fvg.high));
    const yBot = Math.min(height - padBottom, priceToY(fvg.low));
    const boxH = Math.max(6, yBot - yTop);
    const col = fvg.direction === "bullish" ? "#14b8a6" : "#f43f5e";
    const xStart = padLeft + plotW * 0.35;
    svgParts.push(
      `<rect x="${xStart.toFixed(1)}" y="${yTop.toFixed(1)}" width="${(width - padRight - xStart).toFixed(1)}" height="${boxH.toFixed(1)}" fill="${col}" fill-opacity="0.14" stroke="${col}" stroke-opacity="0.55" stroke-width="1" />`
    );
    svgParts.push(
      `<text x="${(xStart + 6).toFixed(1)}" y="${(yTop + 11).toFixed(1)}" fill="${col}" font-size="10" font-weight="600" font-family="ui-monospace, monospace">${fvg.direction === "bullish" ? "Bull FVG" : "Bear FVG"}</text>`
    );
  }

  const obBoxes: Array<{ direction: "bullish" | "bearish"; low: number; high: number }> = params.ictReport
    ? params.ictReport.institutionalZones.orderBlocks
        .filter((o) => !o.mitigated)
        .slice(-2)
        .map((o) => ({ direction: o.direction, low: o.low, high: o.high }))
    : [
        ...(params.quant?.institutional.nearestBullishOb
          ? [{ direction: params.quant.institutional.nearestBullishOb.type, low: params.quant.institutional.nearestBullishOb.low, high: params.quant.institutional.nearestBullishOb.high }]
          : []),
        ...(params.quant?.institutional.nearestBearishOb
          ? [{ direction: params.quant.institutional.nearestBearishOb.type, low: params.quant.institutional.nearestBearishOb.low, high: params.quant.institutional.nearestBearishOb.high }]
          : []),
      ];

  for (const ob of obBoxes) {
    if (ob.high < minP || ob.low > maxP) continue;
    const yTop = Math.max(padTop, priceToY(ob.high));
    const yBot = Math.min(height - padBottom, priceToY(ob.low));
    const boxH = Math.max(8, yBot - yTop);
    const col = ob.direction === "bullish" ? "#10b981" : "#ef4444";
    const xStart = padLeft + plotW * 0.2;
    svgParts.push(
      `<rect x="${xStart.toFixed(1)}" y="${yTop.toFixed(1)}" width="${(width - padRight - xStart).toFixed(1)}" height="${boxH.toFixed(1)}" fill="${col}" fill-opacity="0.16" stroke="${col}" stroke-opacity="0.7" stroke-width="1.2" />`
    );
    svgParts.push(
      `<text x="${(xStart + 6).toFixed(1)}" y="${(yTop + 12).toFixed(1)}" fill="${col}" font-size="10" font-weight="700" font-family="ui-monospace, monospace">${escapeXml(ob.direction === "bullish" ? "Bullish OB" : "Bearish OB")}</text>`
    );
  }

  // TradingView-style Long / Short Risk-Reward projection shading anchored from recent structure to right axis
  if (isTradeActive) {
    const entryLvl = markedLevels.find((l) => l.label === "ENTRY")?.price;
    const slLvl = markedLevels.find((l) => l.label === "SL")?.price;
    const tpLvl =
      markedLevels.find((l) => l.label === "TP1")?.price ??
      markedLevels.find((l) => l.label === "TP2")?.price ??
      markedLevels.find((l) => l.label === "TP3")?.price;

    if (entryLvl && slLvl && tpLvl) {
      const yEntry = priceToY(entryLvl);
      const ySl = priceToY(slLvl);
      const yTp = priceToY(tpLvl);
      const rrStartIdx = Math.max(0, visibleBars.length - 10);
      const rrX = Math.max(padLeft + plotW * 0.68, idxToX(rrStartIdx));
      const rrW = Math.max(24, width - padRight - rrX);

      const profitTop = Math.min(yEntry, yTp);
      const profitH = Math.max(4, Math.abs(yTp - yEntry));
      const riskTop = Math.min(yEntry, ySl);
      const riskH = Math.max(4, Math.abs(ySl - yEntry));

      svgParts.push(
        `<rect id="tv-rr-profit" x="${rrX.toFixed(1)}" y="${profitTop.toFixed(1)}" width="${rrW.toFixed(1)}" height="${profitH.toFixed(1)}" fill="#10b981" fill-opacity="0.16" stroke="#10b981" stroke-opacity="0.38" stroke-width="0.9" />`
      );
      svgParts.push(
        `<rect id="tv-rr-risk" x="${rrX.toFixed(1)}" y="${riskTop.toFixed(1)}" width="${rrW.toFixed(1)}" height="${riskH.toFixed(1)}" fill="#ef4444" fill-opacity="0.16" stroke="#ef4444" stroke-opacity="0.38" stroke-width="0.9" />`
      );
      svgParts.push(
        `<line x1="${rrX.toFixed(1)}" y1="${yEntry.toFixed(1)}" x2="${(rrX + rrW).toFixed(1)}" y2="${yEntry.toFixed(1)}" stroke="#94a3b8" stroke-width="1" />`
      );
    }
  }

  // Candlesticks
  const stepW = plotW / visibleBars.length;
  const candleW = Math.max(2.5, Math.min(9, stepW * 0.64));
  visibleBars.forEach((b, i) => {
    const cx = idxToX(i);
    const isUp = b.close >= b.open;
    const col = isUp ? "#10b981" : "#ef4444";
    const yHigh = priceToY(b.high);
    const yLow = priceToY(b.low);
    const yOpen = priceToY(b.open);
    const yClose = priceToY(b.close);
    const bodyTop = Math.min(yOpen, yClose);
    const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
    svgParts.push(`<line x1="${cx.toFixed(1)}" y1="${yHigh.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yLow.toFixed(1)}" stroke="${col}" stroke-width="1.2" />`);
    svgParts.push(
      `<rect x="${(cx - candleW / 2).toFixed(1)}" y="${bodyTop.toFixed(1)}" width="${candleW.toFixed(1)}" height="${bodyH.toFixed(1)}" fill="${col}" rx="0.5" />`
    );
  });

  // BOS / CHOCH / Liquidity Sweep markers matched to visible bars
  if (params.ictReport) {
    const timeToIdx = new Map<number, number>();
    visibleBars.forEach((b, idx) => timeToIdx.set(b.time, idx));
    const events = params.ictReport.marketStructure.events.slice(-4);
    for (const ev of events) {
      const idx = timeToIdx.get(ev.time);
      if (idx === undefined) continue;
      const bar = visibleBars[idx];
      const cx = idxToX(idx);
      const isBull = ev.direction === "bullish";
      const y = isBull ? Math.min(height - padBottom - 8, priceToY(bar.low) + 14) : Math.max(padTop + 14, priceToY(bar.high) - 10);
      const col = isBull ? "#34d399" : "#fb7185";
      svgParts.push(`<circle cx="${cx.toFixed(1)}" cy="${(isBull ? y - 8 : y + 4).toFixed(1)}" r="3.5" fill="${col}" />`);
      svgParts.push(
        `<text x="${cx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" fill="${col}" font-size="10" font-weight="700" font-family="ui-monospace, monospace">${escapeXml(ev.kind)}</text>`
      );
    }

    const sweeps = params.ictReport.liquidity.sweeps.slice(-2);
    for (const sw of sweeps) {
      const idx = timeToIdx.get(sw.time);
      if (idx === undefined) continue;
      const bar = visibleBars[idx];
      const cx = idxToX(idx);
      const y = sw.direction === "bullish" ? Math.min(height - padBottom - 6, priceToY(bar.low) + 24) : Math.max(padTop + 14, priceToY(bar.high) - 20);
      svgParts.push(
        `<text x="${cx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" fill="#f59e0b" font-size="9.5" font-weight="700" font-family="ui-monospace, monospace">SWEEP</text>`
      );
    }
  }

  // Price rays for Entry / SL / TP1 / TP2 / TP3 / PDH / PDL with anti-overlap badge stacking
  const sortedLevels = [...markedLevels].sort((a, b) => priceToY(a.price) - priceToY(b.price));
  let prevTagY = -999;
  for (const lvl of sortedLevels) {
    const y = priceToY(lvl.price);
    const dash = lvl.dashed ? ' stroke-dasharray="6 4"' : "";
    svgParts.push(
      `<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="${lvl.color}" stroke-width="1.6"${dash} />`
    );
    const tagY = Math.max(padTop + 10, Math.min(height - padBottom - 10, Math.max(y, prevTagY + 18)));
    prevTagY = tagY;
    const tagText = `${lvl.label} ${formatAxisPrice(lvl.price)}`;
    svgParts.push(
      `<rect x="${width - padRight + 2}" y="${(tagY - 9).toFixed(1)}" width="${padRight - 6}" height="17" rx="3" fill="${lvl.color}" />`
    );
    svgParts.push(
      `<text x="${width - padRight + 6}" y="${(tagY + 3).toFixed(1)}" fill="#06080B" font-size="10" font-weight="700" font-family="ui-monospace, monospace">${escapeXml(tagText.slice(0, 20))}</text>`
    );
  }

  // Top Header Bar & Time Labels
  const trendStr =
    params.tradeLevels?.trendLabel ||
    params.ictReport?.marketStructure.trend ||
    params.quant?.structure.trend ||
    "Verified OHLCV";
  const headerText = `${params.symbol} · ${params.timeframe.toUpperCase()} · ${trendStr} · Source: ${params.sourceLabel || params.ictReport?.source || "Market Feed"} (${params.dataFreshness || params.ictReport?.feedStatus?.dataFreshness || "live"})`;
  svgParts.push(`<rect x="0" y="0" width="${width}" height="38" fill="#10131A" />`);
  svgParts.push(`<line x1="0" y1="38" x2="${width}" y2="38" stroke="#232834" stroke-width="1" />`);
  svgParts.push(
    `<text x="16" y="24" fill="#E5E7EB" font-size="12" font-weight="700" font-family="ui-monospace, monospace">${escapeXml(headerText)}</text>`
  );
  svgParts.push(
    `<text x="${width - 14}" y="24" text-anchor="end" fill="${isTradeActive ? "#10B981" : "#F59E0B"}" font-size="11.5" font-weight="700" font-family="ui-monospace, monospace">${escapeXml(isTradeActive ? `VERIFIED ${actionRaw} SETUP` : "NO TRADE / STAND ASIDE")}</text>`
  );

  // Bottom date ticks
  const firstDate = visibleBars[0].date.slice(0, 16);
  const midDate = visibleBars[Math.floor(visibleBars.length / 2)].date.slice(0, 16);
  const lastDate = visibleBars[visibleBars.length - 1].date.slice(0, 16);
  svgParts.push(`<text x="${padLeft}" y="${height - 14}" fill="#6B7280" font-size="10" font-family="ui-monospace, monospace">${escapeXml(firstDate)}</text>`);
  svgParts.push(`<text x="${(padLeft + plotW / 2).toFixed(1)}" y="${height - 14}" text-anchor="middle" fill="#6B7280" font-size="10" font-family="ui-monospace, monospace">${escapeXml(midDate)}</text>`);
  svgParts.push(`<text x="${width - padRight}" y="${height - 14}" text-anchor="end" fill="#6B7280" font-size="10" font-family="ui-monospace, monospace">${escapeXml(lastDate)}</text>`);

  svgParts.push("</svg>");
  const svgString = svgParts.join("");
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svgString, "utf8").toString("base64")}`;

  return {
    available: true,
    symbol: params.symbol,
    timeframe: params.timeframe,
    sourceLabel: params.sourceLabel || params.ictReport?.source || "Market Feed",
    dataFreshness: params.dataFreshness || params.ictReport?.feedStatus?.dataFreshness || "live",
    svgDataUrl,
    levelsMarked: markedLevels.map((m) => ({ label: m.label, price: m.price, category: m.category })),
  };
}

function clampPct(n: number, min = 3, max = 96): number {
  return Math.max(min, Math.min(max, Number(n.toFixed(1))));
}

function priceToAxisYPct(price: number | null | undefined, scaleLow?: number | null, scaleHigh?: number | null): number | null {
  if (
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    typeof scaleLow !== "number" ||
    !Number.isFinite(scaleLow) ||
    typeof scaleHigh !== "number" ||
    !Number.isFinite(scaleHigh) ||
    scaleHigh <= scaleLow
  ) {
    return null;
  }
  const margin = (scaleHigh - scaleLow) * 0.25;
  if (price < scaleLow - margin || price > scaleHigh + margin) return null;
  // Standard TradingView/MT5 chart plots occupy roughly 7%..86% vertically
  const norm = (scaleHigh - price) / (scaleHigh - scaleLow);
  return clampPct(7 + norm * 78, 5, 88);
}

/**
 * Refines visual annotations strictly grounded in confirmed levels & detected screenshot coordinates.
 * Never invents missing price coordinates: levels with low confidence (< 55) or unreadable coordinates are omitted.
 */
export function refineScreenshotAnnotations(params: {
  rawAnnotations: VisualAnnotation[];
  action: "BUY" | "SELL" | "NO TRADE";
  isClear: boolean;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  scaleLow?: number | null;
  scaleHigh?: number | null;
}): VisualAnnotation[] {
  if (!params.isClear) return [];

  const filtered = params.rawAnnotations
    .filter((a) => a.label.trim().length > 0 && a.confidence >= 55)
    .map((a) => ({
      ...a,
      x1Pct: clampPct(a.x1Pct, 4, 88),
      y1Pct: clampPct(a.y1Pct, 5, 89),
      x2Pct: clampPct(a.x2Pct, 8, 93),
      y2Pct: clampPct(a.y2Pct, 6, 90),
    }));

  // If scale bounds are reliably detected AND action is BUY/SELL, ensure exact SL/TP/Entry lines align strictly to the price axis
  const hasPriceLine = (keyword: string) =>
    filtered.some((a) => (a.category === "sl_tp" || a.category === "entry_zone") && a.label.toLowerCase().includes(keyword));

  const tryInjectAxisLine = (
    keyword: string,
    label: string,
    price: number | null,
    category: "entry_zone" | "sl_tp",
    direction: "bullish" | "bearish" | "neutral"
  ) => {
    if (price === null || !Number.isFinite(price)) return;
    const yPct = priceToAxisYPct(price, params.scaleLow, params.scaleHigh);
    if (yPct === null) return;

    const existing = filtered.find(
      (a) => (a.category === "sl_tp" || a.category === "entry_zone") && a.label.toLowerCase().includes(keyword)
    );
    if (existing) {
      existing.y1Pct = yPct;
      existing.y2Pct = yPct;
      existing.priceText = formatAxisPrice(price);
      return;
    }

    if (!hasPriceLine(keyword)) {
      filtered.push({
        id: `vann_axis_${keyword}`,
        category,
        shape: "line",
        label,
        priceText: formatAxisPrice(price),
        priceOrigin: "visually_estimated",
        direction,
        x1Pct: 48,
        y1Pct: yPct,
        x2Pct: 91,
        y2Pct: yPct,
        confidence: 82,
        reason: `Anchored to detected screenshot price axis (${formatAxisPrice(price)}).`,
      });
    }
  };

  if (params.action === "BUY" || params.action === "SELL") {
    const dir = params.action === "BUY" ? "bullish" : "bearish";
    tryInjectAxisLine("entry", "Entry", params.entryPrice, "entry_zone", dir);
    tryInjectAxisLine("stop", "SL", params.stopLoss, "sl_tp", dir === "bullish" ? "bearish" : "bullish");
    tryInjectAxisLine("tp1", "TP1", params.takeProfit1, "sl_tp", dir);
    tryInjectAxisLine("tp2", "TP2", params.takeProfit2, "sl_tp", dir);
    tryInjectAxisLine("tp3", "TP3", params.takeProfit3, "sl_tp", dir);
  }

  return filtered.slice(0, 14);
}
