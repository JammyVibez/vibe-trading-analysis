import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Download,
  ExternalLink,
  Eye,
  Newspaper,
  ShieldCheck,
} from "lucide-react";
import {
  AnnotatedChartResult,
  Bias,
  ConfluenceReport,
  FundamentalContextSnapshot,
  IctAnalysisReport,
  VisualAnnotation,
} from "../types";
import { IctLightweightChart } from "./IctLightweightChart";

const CATEGORY_FILTER_ITEMS: Array<{
  id: VisualAnnotation["category"];
  label: string;
}> = [
  { id: "entry_zone", label: "Entry" },
  { id: "sl_tp", label: "SL / TP" },
  { id: "order_block", label: "Order Blocks" },
  { id: "supply_demand", label: "Supply / Demand" },
  { id: "fvg", label: "FVG" },
  { id: "liquidity_pool", label: "Liquidity / Sweeps" },
  { id: "support_resistance", label: "S/R" },
  { id: "structure_events", label: "BOS / CHOCH" },
];

function detectIsLightCanvas(
  ctx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number
): boolean {
  try {
    const sampleX = Math.max(0, Math.round(targetW * 0.62));
    const sampleY = Math.max(0, Math.round(targetH * 0.14));
    const sampleW = Math.min(48, Math.max(8, targetW - sampleX));
    const sampleH = Math.min(48, Math.max(8, targetH - sampleY));
    const data = ctx.getImageData(sampleX, sampleY, sampleW, sampleH).data;
    let totalLum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      totalLum += (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      count++;
    }
    if (count === 0) return false;
    return totalLum / count >= 0.56;
  } catch {
    return false;
  }
}

function colorForVisualAnnotation(a: VisualAnnotation, isLightBg = false): string {
  const lbl = a.label.toLowerCase();
  if (a.category === "sl_tp") {
    if (lbl.includes("sl") || lbl.includes("stop") || lbl.includes("inval")) {
      return isLightBg ? "#dc2626" : "#ef4444";
    }
    return isLightBg ? "#059669" : "#10b981";
  }
  if (a.category === "entry_zone") return isLightBg ? "#334155" : "#34d399";
  if (a.category === "supply_demand") {
    return a.direction === "bearish"
      ? isLightBg
        ? "#e11d48"
        : "#fb7185"
      : isLightBg
        ? "#059669"
        : "#22c55e";
  }
  if (a.category === "fvg") {
    return a.direction === "bearish"
      ? isLightBg
        ? "#e11d48"
        : "#f43f5e"
      : isLightBg
        ? "#0d9488"
        : "#14b8a6";
  }
  if (a.category === "order_block") {
    return a.direction === "bearish"
      ? isLightBg
        ? "#dc2626"
        : "#ef4444"
      : isLightBg
        ? "#0f172a"
        : "#10b981";
  }
  if (a.category === "liquidity_pool") return isLightBg ? "#b45309" : "#f59e0b";
  if (a.category === "structure_events") {
    return a.direction === "bearish"
      ? isLightBg
        ? "#dc2626"
        : "#fb7185"
      : a.direction === "bullish"
        ? isLightBg
          ? "#0f172a"
          : "#34d399"
        : isLightBg
          ? "#475569"
          : "#eab308";
  }
  if (a.category === "support_resistance") {
    return a.direction === "bearish"
      ? isLightBg
        ? "#e11d48"
        : "#fb7185"
      : isLightBg
        ? "#0284c7"
        : "#38bdf8";
  }
  return isLightBg ? "#475569" : "#94a3b8";
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: "right" | "up" | "down",
  size: number
) {
  ctx.beginPath();
  if (dir === "right") {
    ctx.moveTo(x, y);
    ctx.lineTo(x - size, y - size * 0.6);
    ctx.moveTo(x, y);
    ctx.lineTo(x - size, y + size * 0.6);
  } else if (dir === "up") {
    ctx.moveTo(x, y);
    ctx.lineTo(x - size * 0.6, y + size);
    ctx.moveTo(x, y);
    ctx.lineTo(x + size * 0.6, y + size);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x - size * 0.6, y - size);
    ctx.moveTo(x, y);
    ctx.lineTo(x + size * 0.6, y - size);
  }
  ctx.stroke();
}

function renderOriginalChartOverlay(params: {
  ctx: CanvasRenderingContext2D;
  img: HTMLImageElement;
  targetW: number;
  targetH: number;
  annotations: VisualAnnotation[];
  showAnnotations: boolean;
  markupStyle: "tv_pro" | "detailed";
  instrument: string;
  timeframe: string;
  platform: string;
  overallDirection: Bias;
  setupAction: "BUY" | "SELL" | "NO TRADE";
}) {
  const { ctx, img, targetW, targetH, annotations, showAnnotations, markupStyle } = params;
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  if (!showAnnotations) return;

  const isLightBg = detectIsLightCanvas(ctx, targetW, targetH);
  const fontScale = Math.max(0.85, Math.min(1.25, targetW / 1000));
  const labelFontSize = Math.round(11 * fontScale);
  const tagH = Math.round(18 * fontScale);

  const entryLine = annotations.find((a) => a.category === "entry_zone");
  const slLine = annotations.find(
    (a) =>
      a.category === "sl_tp" &&
      /sl|stop|inval/i.test(a.label)
  );
  const tpLines = annotations.filter(
    (a) =>
      a.category === "sl_tp" &&
      !/sl|stop|inval/i.test(a.label)
  );
  const primaryTpLine =
    tpLines.find((a) => /tp1|take profit 1|\btp\b/i.test(a.label)) || tpLines[0];

  // 0. TradingView Long / Short Risk-Reward Position Tool projection shading
  if (
    params.setupAction !== "NO TRADE" &&
    entryLine &&
    slLine &&
    primaryTpLine
  ) {
    const yEntry = (entryLine.y1Pct / 100) * targetH;
    const ySl = (slLine.y1Pct / 100) * targetH;
    const yTp = (primaryTpLine.y1Pct / 100) * targetH;
    const rrLeft = Math.max(
      targetW * 0.56,
      Math.min(targetW * 0.84, (Math.min(entryLine.x1Pct, 68) / 100) * targetW)
    );
    const rrRight = Math.min(
      targetW * 0.932,
      Math.max(rrLeft + 44, (Math.max(entryLine.x2Pct, 90) / 100) * targetW)
    );
    const rrWidth = Math.max(28, rrRight - rrLeft);

    const profitTop = Math.min(yEntry, yTp);
    const profitHeight = Math.max(6, Math.abs(yTp - yEntry));
    const riskTop = Math.min(yEntry, ySl);
    const riskHeight = Math.max(6, Math.abs(ySl - yEntry));

    ctx.save();
    ctx.fillStyle = isLightBg ? "rgba(16, 185, 129, 0.16)" : "rgba(16, 185, 129, 0.18)";
    ctx.fillRect(rrLeft, profitTop, rrWidth, profitHeight);

    ctx.fillStyle = isLightBg ? "rgba(239, 68, 68, 0.16)" : "rgba(239, 68, 68, 0.18)";
    ctx.fillRect(rrLeft, riskTop, rrWidth, riskHeight);

    // Subtle crisp dividing line at Entry
    ctx.strokeStyle = isLightBg ? "rgba(51, 65, 85, 0.72)" : "rgba(148, 163, 184, 0.78)";
    ctx.lineWidth = Math.max(1, 1.2 * fontScale);
    ctx.beginPath();
    ctx.moveTo(rrLeft, yEntry);
    ctx.lineTo(rrRight, yEntry);
    ctx.stroke();
    ctx.restore();
  }

  const isTradeLevelCat = (a: VisualAnnotation) =>
    a.category === "entry_zone" || a.category === "sl_tp";
  const boxes = annotations.filter(
    (a) => a.shape === "box" && (!isTradeLevelCat(a) || Math.abs(a.y2Pct - a.y1Pct) >= 2.5)
  );
  const lines = annotations.filter((a) => a.shape === "line" || isTradeLevelCat(a));
  const markers = annotations.filter((a) => a.shape === "marker" && !isTradeLevelCat(a));

  // 1. Clean Order Block / Supply-Demand / FVG / S&R boxes
  const usedBoxTagRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const a of boxes) {
    const x1 = (a.x1Pct / 100) * targetW;
    const y1 = (a.y1Pct / 100) * targetH;
    const x2 = (a.x2Pct / 100) * targetW;
    const y2 = (a.y2Pct / 100) * targetH;
    const color = colorForVisualAnnotation(a, isLightBg);

    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const w = Math.max(32, Math.abs(x2 - x1));
    const h = Math.max(14, Math.abs(y2 - y1));

    ctx.save();
    ctx.fillStyle = isLightBg ? `${color}16` : `${color}22`;
    ctx.strokeStyle = isLightBg ? `${color}b8` : `${color}d8`;
    ctx.lineWidth = Math.max(1.1, 1.35 * fontScale);
    ctx.fillRect(left, top, w, h);
    ctx.strokeRect(left, top, w, h);

    if (markupStyle === "detailed" || a.category === "fvg" || a.category === "order_block" || a.category === "supply_demand") {
      const tag =
        markupStyle === "tv_pro"
          ? a.label
          : `${a.label}${a.priceText ? ` (${a.priceText})` : ""}`;
      ctx.font = `600 ${Math.max(10, labelFontSize - 1)}px ui-sans-serif, system-ui, sans-serif`;
      const textW = ctx.measureText(tag).width + 10;

      if (markupStyle === "tv_pro") {
        // Subtle inline label inside/above left corner of zone — no black capsule over candles
        const insideY = h >= 18 ? top + 12 : Math.max(14, top - 4);
        ctx.fillStyle = isLightBg ? "rgba(15, 23, 42, 0.78)" : color;
        ctx.fillText(tag, left + 6, insideY);
      } else {
        const tagX = Math.min(targetW - textW - 8, Math.max(6, left));
        let tagY = Math.max(6, top - tagH - 2);
        for (let guard = 0; guard < 5; guard++) {
          const collides = usedBoxTagRects.some(
            (r) =>
              tagX < r.x + r.w + 4 &&
              tagX + textW + 4 > r.x &&
              tagY < r.y + r.h + 2 &&
              tagY + tagH + 2 > r.y
          );
          if (!collides) break;
          tagY = Math.min(targetH - tagH - 30, tagY + tagH + 3);
        }
        usedBoxTagRects.push({ x: tagX, y: tagY, w: textW, h: tagH });
        ctx.fillStyle = isLightBg ? "rgba(255, 255, 255, 0.92)" : "rgba(9, 11, 15, 0.90)";
        drawRoundedRectPath(ctx, tagX, tagY, textW, tagH, 4);
        ctx.fill();
        ctx.strokeStyle = `${color}99`;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillText(tag, tagX + 5, tagY + tagH - 5);
      }
    }
    ctx.restore();
  }

  // 2. Horizontal rays (Entry, SL, TP1/2/3, BOS/CHOCH lines, Liquidity lines) + crisp right-axis tags
  const sortedLines = [...lines].sort((a, b) => a.y1Pct - b.y1Pct);
  let lastRightTagBottom = 0;
  for (const a of sortedLines) {
    const isTradeLevel = a.category === "entry_zone" || a.category === "sl_tp";
    const isStructureRay = a.category === "structure_events" || a.category === "liquidity_pool";
    const x1 = Math.max(10, (a.x1Pct / 100) * targetW);
    const x2 = isTradeLevel
      ? targetW * 0.935
      : Math.min(targetW - 12, Math.max(x1 + 56, (a.x2Pct / 100) * targetW));
    const y = Math.min(targetH - 24, Math.max(18, (a.y1Pct / 100) * targetH));
    const color = colorForVisualAnnotation(a, isLightBg);
    const isEntry = a.category === "entry_zone";
    const isSl = /sl|stop|inval/i.test(a.label);

    ctx.save();
    if (markupStyle === "tv_pro" && isTradeLevel) {
      // Minimal dashed/thin line across right side + solid TradingView axis price tag on the right scale
      ctx.strokeStyle = isEntry
        ? isLightBg
          ? "rgba(51, 65, 85, 0.72)"
          : "rgba(148, 163, 184, 0.75)"
        : `${color}b8`;
      ctx.lineWidth = Math.max(1, 1.2 * fontScale);
      if (!isEntry) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(Math.max(x1, targetW * 0.56), y);
      ctx.lineTo(targetW - 4, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const tagText = a.priceText
        ? `${a.label === "Entry" ? "Entry" : a.label} ${a.priceText}`
        : a.label;
      ctx.font = `700 ${Math.max(10, labelFontSize - 1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const pillW = Math.min(126, Math.max(58, ctx.measureText(tagText).width + 12));
      const pillH = Math.round(17 * fontScale);
      const pillX = targetW - pillW - 2;
      const desiredY = y - pillH / 2;
      const pillY = Math.min(
        targetH - pillH - 22,
        Math.max(lastRightTagBottom + 2, desiredY)
      );
      lastRightTagBottom = pillY + pillH;

      ctx.fillStyle = isEntry
        ? isLightBg
          ? "#475569"
          : "#334155"
        : isSl
          ? "#ef4444"
          : "#10b981";
      drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 3);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(tagText, pillX + 6, pillY + pillH - 4.5);
    } else if (markupStyle === "tv_pro" && isStructureRay) {
      // Crisp horizontal ray with centered BOS / CHOCH or arrow for liquidity sweep
      ctx.strokeStyle = isLightBg ? "rgba(30, 41, 59, 0.85)" : color;
      ctx.lineWidth = Math.max(1.1, 1.25 * fontScale);
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
      if (a.category === "liquidity_pool") {
        drawArrowHead(ctx, x2, y, "right", 6 * fontScale);
      }
      ctx.font = `600 ${Math.max(9.5, labelFontSize - 1.5)}px ui-sans-serif, system-ui, sans-serif`;
      const midX = (x1 + x2) / 2;
      const tw = ctx.measureText(a.label).width;
      ctx.fillStyle = isLightBg ? "#0f172a" : "#e2e8f0";
      ctx.fillText(a.label, midX - tw / 2, y - 4);
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = isEntry ? Math.max(2, 2.2 * fontScale) : Math.max(1.5, 1.7 * fontScale);
      if (!isEntry) ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const tag = `${a.label}${a.priceText ? ` ${a.priceText}` : ""}`;
      ctx.font = `700 ${labelFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const badgeW = ctx.measureText(tag).width + 14;
      const badgeX = Math.min(targetW - badgeW - 6, Math.max(x1, x2 - badgeW));
      const desiredTop = y - tagH / 2;
      const badgeY = Math.min(
        targetH - tagH - 28,
        Math.max(lastRightTagBottom + 3, desiredTop)
      );
      lastRightTagBottom = badgeY + tagH;

      ctx.fillStyle = isLightBg ? "rgba(255, 255, 255, 0.94)" : "rgba(9, 11, 15, 0.92)";
      drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, tagH, 4);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(tag, badgeX + 7, badgeY + tagH - 5);
    }
    ctx.restore();
  }

  // 3. Directional BOS / CHOCH / Liquidity Sweep markers
  for (const a of markers) {
    const cx = Math.min(targetW - 36, Math.max(20, (a.x1Pct / 100) * targetW));
    const cy = Math.min(targetH - 36, Math.max(24, (a.y1Pct / 100) * targetH));
    const color = colorForVisualAnnotation(a, isLightBg);
    const isBull = a.direction === "bullish";

    ctx.save();
    if (markupStyle === "tv_pro") {
      // Crisp horizontal ray with subtle label (TradingView style)
      const rayHalf = Math.min(72, targetW * 0.065);
      const xStart = Math.max(12, cx - rayHalf);
      const xEnd = Math.min(targetW - 70, cx + rayHalf);
      ctx.strokeStyle = isLightBg ? "rgba(30, 41, 59, 0.85)" : color;
      ctx.lineWidth = Math.max(1.1, 1.2 * fontScale);
      ctx.beginPath();
      ctx.moveTo(xStart, cy);
      ctx.lineTo(xEnd, cy);
      ctx.stroke();

      if (a.category === "liquidity_pool") {
        drawArrowHead(ctx, xEnd, cy, "right", 5.5 * fontScale);
      }

      const shortLbl = a.label;
      ctx.font = `600 ${Math.max(9.5, labelFontSize - 1.5)}px ui-sans-serif, system-ui, sans-serif`;
      const tw = ctx.measureText(shortLbl).width;
      ctx.fillStyle = isLightBg ? "#0f172a" : color;
      ctx.fillText(shortLbl, (xStart + xEnd - tw) / 2, isBull ? cy - 4 : cy + 12);
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      if (isBull) {
        ctx.moveTo(cx, cy - 7);
        ctx.lineTo(cx - 5.5, cy + 4);
        ctx.lineTo(cx + 5.5, cy + 4);
      } else {
        ctx.moveTo(cx, cy + 7);
        ctx.lineTo(cx - 5.5, cy - 4);
        ctx.lineTo(cx + 5.5, cy - 4);
      }
      ctx.closePath();
      ctx.fill();

      const tag = `${a.label}${a.priceText ? ` ${a.priceText}` : ""}`;
      ctx.font = `700 ${labelFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const tagW = ctx.measureText(tag).width + 10;
      const tagX = Math.min(targetW - tagW - 8, Math.max(6, cx + 8));
      const tagY = isBull ? cy - tagH / 2 - 2 : cy - tagH / 2 + 2;

      ctx.fillStyle = isLightBg ? "rgba(255, 255, 255, 0.94)" : "rgba(9, 11, 15, 0.92)";
      drawRoundedRectPath(ctx, tagX, tagY, tagW, tagH, 4);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = isLightBg ? "#0f172a" : "#f8fafc";
      ctx.fillText(tag, tagX + 5, tagY + tagH - 5);
    }
    ctx.restore();
  }

  // 4. In Detailed mode, include bottom-left stamp; in TV Pro mode keep chart clean like TradingView
  if (markupStyle === "detailed") {
    const dirLabel =
      params.overallDirection === "Bullish"
        ? "BULLISH"
        : params.overallDirection === "Bearish"
          ? "BEARISH"
          : "NEUTRAL";
    const stamp = `DPX SIGNALS · ${params.instrument} ${params.timeframe.toUpperCase()} (${params.platform}) · ${dirLabel} · ${params.setupAction}`;
    ctx.save();
    ctx.font = `700 ${Math.max(10.5, labelFontSize - 0.5)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const sw = ctx.measureText(stamp).width + 16;
    const sh = Math.round(21 * fontScale);
    ctx.fillStyle = isLightBg ? "rgba(255, 255, 255, 0.94)" : "rgba(9, 11, 15, 0.88)";
    drawRoundedRectPath(ctx, 10, targetH - sh - 8, sw, sh, 4);
    ctx.fill();
    ctx.strokeStyle =
      params.setupAction === "BUY"
        ? "#10b981"
        : params.setupAction === "SELL"
          ? "#ef4444"
          : "#f59e0b";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = isLightBg ? "#0f172a" : "#e2e8f0";
    ctx.fillText(stamp, 18, targetH - 14);
    ctx.restore();
  }
}

export const AnnotatedOriginalScreenshot: React.FC<{
  imageUrl?: string;
  annotations: VisualAnnotation[];
  instrument: string;
  timeframe: string;
  platform: string;
  overallDirection: Bias;
  setupAction: "BUY" | "SELL" | "NO TRADE";
  visibleScaleDetected?: string;
  exportAnnotatedRef?: React.MutableRefObject<(() => string | null) | null>;
}> = ({
  imageUrl,
  annotations,
  instrument,
  timeframe,
  platform,
  overallDirection,
  setupAction,
  visibleScaleDetected,
  exportAnnotatedRef,
}) => {
  const [viewMode, setViewMode] = useState<"annotated" | "original">("annotated");
  const [markupStyle, setMarkupStyle] = useState<"tv_pro" | "detailed">("tv_pro");
  const [enabledCategories, setEnabledCategories] = useState<Record<string, boolean>>({
    entry_zone: true,
    sl_tp: true,
    order_block: true,
    supply_demand: true,
    fvg: true,
    liquidity_pool: true,
    support_resistance: true,
    structure_events: true,
    premium_discount: true,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  const visibleAnnotations = useMemo(
    () => (annotations ?? []).filter((a) => enabledCategories[a.category] !== false),
    [annotations, enabledCategories]
  );

  const buildExportDataUrl = (mime: "image/png" | "image/jpeg" = "image/png"): string | null => {
    const img = loadedImageRef.current;
    if (!img && !canvasRef.current) return null;

    const exportCanvas = document.createElement("canvas");
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const targetW = Math.min(1440, img.naturalWidth);
      const scale = targetW / img.naturalWidth;
      const targetH = Math.max(240, Math.round(img.naturalHeight * scale));
      exportCanvas.width = targetW;
      exportCanvas.height = targetH;
      const ctx = exportCanvas.getContext("2d");
      if (ctx) {
        renderOriginalChartOverlay({
          ctx,
          img,
          targetW,
          targetH,
          annotations: visibleAnnotations,
          showAnnotations: viewMode === "annotated",
          markupStyle,
          instrument,
          timeframe,
          platform,
          overallDirection,
          setupAction,
        });
      }
    } else if (canvasRef.current) {
      exportCanvas.width = canvasRef.current.width;
      exportCanvas.height = canvasRef.current.height;
      const ctx = exportCanvas.getContext("2d");
      if (ctx) ctx.drawImage(canvasRef.current, 0, 0);
    }

    return mime === "image/jpeg"
      ? exportCanvas.toDataURL("image/jpeg", 0.9)
      : exportCanvas.toDataURL("image/png");
  };

  useEffect(() => {
    if (!exportAnnotatedRef) return;
    exportAnnotatedRef.current = () => buildExportDataUrl("image/png");
    return () => {
      exportAnnotatedRef.current = null;
    };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageUrl) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      loadedImageRef.current = img;
      const targetW = Math.min(1440, Math.max(840, img.naturalWidth || 960));
      const scale = targetW / (img.naturalWidth || 960);
      const targetH = Math.max(240, Math.round((img.naturalHeight || 540) * scale));
      canvas.width = targetW;
      canvas.height = targetH;

      renderOriginalChartOverlay({
        ctx,
        img,
        targetW,
        targetH,
        annotations: visibleAnnotations,
        showAnnotations: viewMode === "annotated",
        markupStyle,
        instrument,
        timeframe,
        platform,
        overallDirection,
        setupAction,
      });
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [
    imageUrl,
    visibleAnnotations,
    viewMode,
    markupStyle,
    instrument,
    timeframe,
    platform,
    overallDirection,
    setupAction,
  ]);

  const handleDownloadAnnotatedPng = () => {
    const url = buildExportDataUrl("image/png");
    if (!url) return;
    const link = document.createElement("a");
    link.href = url;
    link.download = `dpx_annotated_${(instrument || "chart").replace(/[^a-zA-Z0-9]/g, "_")}_${Date.now()}.png`;
    link.click();
  };

  if (!imageUrl) return null;

  return (
    <div className="border border-neutral-200 dark:border-dpx-border rounded-xl overflow-hidden bg-neutral-950">
      <div className="px-3.5 py-2.5 border-b border-neutral-800 bg-[#0A0C10] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold text-neutral-100 text-xs">
            Original Screenshot Markup ({visibleAnnotations.length} verified zones)
          </span>
          {visibleScaleDetected && (
            <span className="text-[11px] font-mono text-neutral-400">
              Axis: {visibleScaleDetected}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === "annotated" && (
            <div className="inline-flex rounded-lg border border-neutral-800 bg-black p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMarkupStyle("tv_pro")}
                className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition ${
                  markupStyle === "tv_pro"
                    ? "bg-neutral-800 text-emerald-400"
                    : "text-neutral-400 hover:text-neutral-200"
                }`}
              >
                TV Clean
              </button>
              <button
                type="button"
                onClick={() => setMarkupStyle("detailed")}
                className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition ${
                  markupStyle === "detailed"
                    ? "bg-neutral-800 text-white"
                    : "text-neutral-400 hover:text-neutral-200"
                }`}
              >
                Detailed
              </button>
            </div>
          )}

          <div className="inline-flex rounded-lg border border-neutral-800 bg-black p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode("annotated")}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                viewMode === "annotated"
                  ? "bg-emerald-500 text-black"
                  : "text-neutral-400 hover:text-neutral-200"
              }`}
            >
              Annotated
            </button>
            <button
              type="button"
              onClick={() => setViewMode("original")}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                viewMode === "original"
                  ? "bg-neutral-800 text-white"
                  : "text-neutral-400 hover:text-neutral-200"
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <Eye className="w-3 h-3" />
                Original
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadAnnotatedPng}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-semibold text-[11px] hover:bg-emerald-400 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PNG
          </button>
        </div>
      </div>

      {viewMode === "annotated" && (
        <div className="px-3 py-2 border-b border-neutral-800 bg-[#060709] flex flex-nowrap overflow-x-auto sm:flex-wrap gap-1.5">
          {CATEGORY_FILTER_ITEMS.map((cat) => {
            const count = (annotations ?? []).filter((a) => a.category === cat.id).length;
            const active = enabledCategories[cat.id] !== false;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() =>
                  setEnabledCategories((prev) => ({ ...prev, [cat.id]: !active }))
                }
                className={`px-2 py-0.5 rounded text-[11px] font-medium border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-neutral-800 text-neutral-500 hover:text-neutral-300"
                }`}
              >
                {cat.label}
                {count > 0 ? ` (${count})` : ""}
              </button>
            );
          })}
        </div>
      )}

      <div className="p-2 flex justify-center bg-black">
        <canvas
          ref={canvasRef}
          data-testid="annotated-screenshot-canvas"
          className="max-w-full h-auto rounded border border-neutral-900"
        />
      </div>
    </div>
  );
};

export const VerifiedAnnotatedMarketChart: React.FC<{
  annotatedChart?: AnnotatedChartResult | null;
  ictReport?: IctAnalysisReport | null;
  quant?: ConfluenceReport | null;
  fallbackChart?: React.ReactNode;
}> = ({ annotatedChart, ictReport, quant, fallbackChart }) => {
  const hasInteractiveIct = Boolean(ictReport && ictReport.bars && ictReport.bars.length >= 10);
  const hasSvgSnapshot = Boolean(annotatedChart?.available && annotatedChart.svgDataUrl);

  const [tab, setTab] = useState<"interactive" | "snapshot">(
    hasSvgSnapshot && !hasInteractiveIct ? "snapshot" : hasInteractiveIct ? "interactive" : "snapshot"
  );

  const effectiveTab =
    tab === "interactive" && !hasInteractiveIct && hasSvgSnapshot
      ? "snapshot"
      : tab === "snapshot" && !hasSvgSnapshot && hasInteractiveIct
        ? "interactive"
        : tab;

  const handleDownloadSnapshotPng = () => {
    if (!annotatedChart?.svgDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1920;
      canvas.height = 1040;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#090B0F";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `dpx_chart_${(annotatedChart.symbol || "market").replace(/[^a-zA-Z0-9]/g, "_")}_${Date.now()}.png`;
      link.click();
    };
    img.src = annotatedChart.svgDataUrl;
  };

  if (annotatedChart && !annotatedChart.available && !hasInteractiveIct) {
    return (
      <div className="border border-amber-500/35 bg-amber-500/10 rounded-xl p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold">
            Annotated Market Chart Unavailable ({annotatedChart.symbol} · {annotatedChart.timeframe.toUpperCase()})
          </div>
          <p className="opacity-90 leading-relaxed">
            {annotatedChart.reason ||
              "Verified historical or live candlesticks could not be retrieved right now. No synthetic chart was generated."}
          </p>
        </div>
      </div>
    );
  }

  if (!hasInteractiveIct && !hasSvgSnapshot) {
    return <>{fallbackChart ?? null}</>;
  }

  return (
    <div className="space-y-2.5">
      {(hasInteractiveIct || hasSvgSnapshot) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-700 dark:text-neutral-300">
              Verified OHLCV Chart
            </span>
            {annotatedChart && (
              <span className="font-mono text-[11px] text-neutral-500">
                Source: {annotatedChart.sourceLabel} ({annotatedChart.dataFreshness})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasInteractiveIct && hasSvgSnapshot && (
              <div className="inline-flex rounded-lg border border-neutral-200 dark:border-dpx-border p-0.5 bg-neutral-100 dark:bg-black text-[11px]">
                <button
                  type="button"
                  onClick={() => setTab("interactive")}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                    effectiveTab === "interactive"
                      ? "bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-xs"
                      : "text-neutral-500"
                  }`}
                >
                  Interactive Chart
                </button>
                <button
                  type="button"
                  onClick={() => setTab("snapshot")}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                    effectiveTab === "snapshot"
                      ? "bg-emerald-500 text-black"
                      : "text-neutral-500"
                  }`}
                >
                  Annotated Snapshot
                </button>
              </div>
            )}

            {hasSvgSnapshot && (
              <button
                type="button"
                onClick={handleDownloadSnapshotPng}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-[11px] font-semibold text-neutral-800 dark:text-neutral-100 hover:border-emerald-500 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-500" />
                Export Chart PNG
              </button>
            )}
          </div>
        </div>
      )}

      {effectiveTab === "interactive" && ictReport && (
        <IctLightweightChart
          symbol={ictReport.symbol}
          timeframe={ictReport.timeframe}
          sourceLabel={ictReport.source}
          feedStatus={ictReport.feedStatus}
          bars={ictReport.bars}
          drawings={ictReport.drawings}
        />
      )}

      {effectiveTab === "snapshot" && annotatedChart?.svgDataUrl && (
        <div className="border border-neutral-200 dark:border-dpx-border rounded-xl overflow-hidden bg-[#090B0F]">
          <img
            src={annotatedChart.svgDataUrl}
            alt={`${annotatedChart.symbol} ${annotatedChart.timeframe} annotated market chart`}
            data-testid="verified-annotated-chart-img"
            className="w-full h-auto block"
          />
          {annotatedChart.levelsMarked && annotatedChart.levelsMarked.length > 0 && (
            <div className="px-3.5 py-2 border-t border-neutral-800 bg-[#0D1016] flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-neutral-300">
              {annotatedChart.levelsMarked.map((lvl, idx) => (
                <span key={`${lvl.label}-${idx}`}>
                  <span className="text-neutral-500">{lvl.label}:</span>{" "}
                  <strong className="text-neutral-100">{lvl.price}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {!hasInteractiveIct && !hasSvgSnapshot && quant && fallbackChart}
    </div>
  );
};

export const FundamentalContextSection: React.FC<{
  context?: FundamentalContextSnapshot | null;
}> = ({ context }) => {
  if (!context) return null;

  return (
    <div className="border border-neutral-200 dark:border-dpx-border rounded-xl bg-neutral-50/70 dark:bg-black/60 overflow-hidden divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 font-semibold text-neutral-950 dark:text-white">
          <Calendar className="w-3.5 h-3.5 text-emerald-500" />
          <span>Fundamental &amp; Macro Context</span>
          <span className="font-mono text-[11px] font-normal text-neutral-500">
            {context.assetCategory} · Drivers: {context.relatedCurrencies.join(", ")}
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <span
            className={`w-2 h-2 rounded-full ${
              context.dataFreshness === "live"
                ? "bg-emerald-500"
                : context.dataFreshness === "delayed"
                  ? "bg-amber-500"
                  : "bg-rose-500"
            }`}
          />
          <span className="text-neutral-600 dark:text-neutral-300 uppercase">
            {context.dataFreshness}
          </span>
          {context.lastSyncedAt && (
            <span className="text-neutral-500">
              ({context.lastSyncedAt.slice(11, 16)} UTC)
            </span>
          )}
        </div>
      </div>

      {context.highImpactCautionActive && context.highImpactCautionReason && (
        <div className="px-4 py-2.5 bg-amber-500/12 text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold uppercase tracking-wide text-[11px]">
              Imminent High-Impact Event Risk
            </div>
            <p className="mt-0.5 leading-relaxed">{context.highImpactCautionReason}</p>
          </div>
        </div>
      )}

      {context.staleOrUnavailableNote && (
        <div className="px-4 py-2 bg-neutral-100 dark:bg-neutral-900/70 text-neutral-600 dark:text-neutral-400">
          {context.staleOrUnavailableNote}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
        <div className="p-3.5 space-y-2">
          <div className="font-semibold uppercase tracking-wide text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-emerald-500" />
            Verified Macro Releases
          </div>
          {context.upcomingOrRecentEvents.length === 0 ? (
            <p className="text-neutral-500">No high/medium-impact releases matched in +/-48h.</p>
          ) : (
            <div className="space-y-2">
              {context.upcomingOrRecentEvents.slice(0, 4).map((ev) => (
                <div
                  key={ev.id}
                  className="border-l-2 pl-2.5 border-neutral-300 dark:border-neutral-700 space-y-0.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                      [{ev.impact} · {ev.currency}] {ev.title}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-neutral-500">
                      {ev.minutesFromNow === null
                        ? ev.scheduledAtUtc.slice(0, 16)
                        : ev.minutesFromNow > 0
                          ? `in ${ev.minutesFromNow}m`
                          : `${Math.abs(ev.minutesFromNow)}m ago`}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                    {ev.surpriseSummary}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-3.5 space-y-2">
          <div className="font-semibold uppercase tracking-wide text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <Newspaper className="w-3.5 h-3.5 text-emerald-500" />
            Asset-Matched Market Headlines
          </div>
          {context.relevantNews.length === 0 ? (
            <p className="text-neutral-500">No matching headlines cached in feed yet.</p>
          ) : (
            <div className="space-y-2">
              {context.relevantNews.slice(0, 4).map((n, idx) => (
                <div key={`${n.url}-${idx}`} className="space-y-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-neutral-900 dark:text-neutral-100 hover:text-emerald-600 dark:hover:text-emerald-400 inline-flex items-start gap-1 leading-snug"
                    >
                      <span>{n.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 mt-0.5 text-neutral-400" />
                    </a>
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {n.sourceName} · {n.category}
                    {n.isBreaking ? " · BREAKING" : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="px-4 py-2 bg-neutral-100/70 dark:bg-neutral-950/60 flex items-start gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
        <span>
          <strong className="text-neutral-800 dark:text-neutral-200">Data vs Interpretation:</strong>{" "}
          {context.fundamentalInterpretationNote}
        </span>
      </div>
    </div>
  );
};
