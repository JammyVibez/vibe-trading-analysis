import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickData,
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  LineStyle,
  SeriesMarker,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Radio,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  DrawingCategory,
  DrawingMethodology,
  IctDrawing,
  MarketFeedStatus,
  OHLCVBar,
} from "../types";

interface IctLightweightChartProps {
  symbol: string;
  timeframe: string;
  exchange?: string;
  sourceLabel?: string;
  feedStatus?: MarketFeedStatus;
  beginnerMode?: boolean;
  bars: OHLCVBar[];
  drawings: IctDrawing[];
  defaultEnabledCategories?: Partial<Record<DrawingCategory, boolean>>;
}

type MethodologyFilter = "ALL" | DrawingMethodology;

const CATEGORY_META: Array<{ id: DrawingCategory; label: string; colorClass: string }> = [
  { id: "order_block", label: "Order Blocks", colorClass: "bg-emerald-500" },
  { id: "supply_demand", label: "Supply / Demand", colorClass: "bg-green-500" },
  { id: "fvg", label: "FVG / IFVG", colorClass: "bg-teal-500" },
  { id: "pdh_pdl", label: "PDH / PDL", colorClass: "bg-neutral-300" },
  { id: "entry_zone", label: "Entry Zone", colorClass: "bg-emerald-400" },
  { id: "sl_tp", label: "SL / TP", colorClass: "bg-rose-500" },
  { id: "structure_events", label: "BOS / CHOCH / Sweeps", colorClass: "bg-amber-500" },
  { id: "liquidity_pool", label: "Liquidity / IDM", colorClass: "bg-amber-400" },
  { id: "support_resistance", label: "Support / Res.", colorClass: "bg-neutral-400" },
  { id: "pwh_pwl", label: "PWH / PWL", colorClass: "bg-neutral-500" },
  { id: "fibonacci", label: "Fibonacci / OTE", colorClass: "bg-emerald-300" },
  { id: "premium_discount", label: "Premium / Discount", colorClass: "bg-neutral-600" },
  { id: "sessions", label: "Kill Zones / Sessions", colorClass: "bg-teal-400" },
];

const DEFAULT_ENABLED: Record<DrawingCategory, boolean> = {
  order_block: true,
  supply_demand: true,
  fvg: true,
  pdh_pdl: true,
  entry_zone: true,
  sl_tp: true,
  structure_events: true,
  liquidity_pool: false,
  support_resistance: false,
  pwh_pwl: false,
  fibonacci: false,
  premium_discount: false,
  sessions: false,
};

interface OverlayBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  color: string;
  kind: "zone" | "session_band";
}

function formatPriceNum(val: number): string {
  if (!Number.isFinite(val)) return "-";
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toFixed(2);
  if (abs >= 10) return val.toFixed(3);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

export const IctLightweightChart: React.FC<IctLightweightChartProps> = ({
  symbol,
  timeframe,
  exchange = "auto",
  sourceLabel,
  feedStatus,
  beginnerMode = false,
  bars,
  drawings,
  defaultEnabledCategories,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick", Time> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const [enabledCats, setEnabledCats] = useState<Record<DrawingCategory, boolean>>(() =>
    defaultEnabledCategories ? { ...DEFAULT_ENABLED, ...defaultEnabledCategories } : DEFAULT_ENABLED
  );
  const [methodologyFilter, setMethodologyFilter] = useState<MethodologyFilter>("ALL");
  const [localDrawings, setLocalDrawings] = useState<IctDrawing[]>(drawings);
  const [hiddenDrawingIds, setHiddenDrawingIds] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editReason, setEditReason] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLineLabel, setNewLineLabel] = useState("My Key Level");
  const [newLinePrice, setNewLinePrice] = useState("");
  const [newLineNote, setNewLineNote] = useState("Custom user annotation");

  const [liveTick, setLiveTick] = useState<{
    price: number | null;
    provider: string;
    connectionState: string;
    freshness: string;
    updatedAt: string;
  } | null>(null);

  const [overlayBoxes, setOverlayBoxes] = useState<OverlayBox[]>([]);
  const [showInventory, setShowInventory] = useState(false);
  const [hoverOhlc, setHoverOhlc] = useState<{
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
  } | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : true
  );

  // Sync incoming AI drawings when symbol/timeframe/analysis changes
  useEffect(() => {
    setLocalDrawings(drawings);
    setHiddenDrawingIds({});
    setEditingId(null);
  }, [drawings]);

  // Real-time SSE stream for live WebSocket/REST quotes on port 3000
  useEffect(() => {
    if (!symbol) return;
    setLiveTick(null);
    const url = `/api/market-data/stream?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&exchange=${encodeURIComponent(exchange)}`;
    const es = new EventSource(url);
    es.onmessage = (event) => {
      try {
        const evt = JSON.parse(event.data || "{}") as {
          lastPrice?: number | null;
          provider?: string;
          connectionState?: string;
          dataFreshness?: string;
          timestamp?: string;
          candle?: { time: number; open: number; high: number; low: number; close: number };
        };
        setLiveTick((prev) => ({
          price: evt.lastPrice ?? prev?.price ?? null,
          provider: evt.provider || prev?.provider || sourceLabel || "Market Feed",
          connectionState: evt.connectionState || prev?.connectionState || "polling_rest",
          freshness: evt.dataFreshness || prev?.freshness || "live_rest",
          updatedAt: evt.timestamp || new Date().toISOString(),
        }));

        // Update live forming candlestick cleanly if candle matches or is newer
        if (evt.candle && seriesRef.current && evt.candle.time > 0) {
          const sec = Math.floor(evt.candle.time / 1000) as UTCTimestamp;
          try {
            seriesRef.current.update({
              time: sec,
              open: evt.candle.open,
              high: evt.candle.high,
              low: evt.candle.low,
              close: evt.candle.close,
            });
          } catch {
            // ignore out-of-order candle update if timeframe bars haven't caught up
          }
        }
      } catch {
        // ignore parse glitch
      }
    };
    es.onerror = () => {
      setLiveTick((prev) =>
        prev ? { ...prev, connectionState: "reconnecting", freshness: "delayed" } : null
      );
    };
    return () => {
      es.close();
    };
  }, [symbol, timeframe, exchange, sourceLabel]);

  // Watch light/dark theme toggle
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains("dark"));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  // Deduplicate & sort candles strictly ascending in UTC seconds
  const candleData = useMemo<Array<CandlestickData<UTCTimestamp> & { dateStr: string }>>(() => {
    const map = new Map<number, CandlestickData<UTCTimestamp> & { dateStr: string }>();
    for (const b of bars) {
      const sec = Math.floor(b.time / 1000);
      if (!Number.isFinite(sec) || sec <= 0) continue;
      map.set(sec, {
        time: sec as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        dateStr: b.date,
      });
    }
    return Array.from(map.values()).sort((a, b) => Number(a.time) - Number(b.time));
  }, [bars]);

  const nearestBarTimeSec = useCallback(
    (targetMs?: number): UTCTimestamp | null => {
      if (candleData.length === 0) return null;
      if (!targetMs || !Number.isFinite(targetMs)) return candleData[candleData.length - 1].time;
      const targetSec = Math.floor(targetMs / 1000);
      let best = candleData[0].time;
      let bestDiff = Math.abs(Number(best) - targetSec);
      for (const c of candleData) {
        const diff = Math.abs(Number(c.time) - targetSec);
        if (diff < bestDiff) {
          best = c.time;
          bestDiff = diff;
        }
      }
      return best;
    },
    [candleData]
  );

  const activeDrawings = useMemo(
    () =>
      localDrawings.filter((d) => {
        if (!enabledCats[d.category]) return false;
        if (hiddenDrawingIds[d.id]) return false;
        if (methodologyFilter !== "ALL") {
          const meth = d.methodology ?? "SHARED";
          if (methodologyFilter === "ICT" && meth !== "ICT" && meth !== "SHARED") return false;
          if (methodologyFilter === "SMC" && meth !== "SMC" && meth !== "SHARED") return false;
          if (methodologyFilter === "EXISTING" && meth !== "EXISTING" && meth !== "SHARED") return false;
        }
        return true;
      }),
    [localDrawings, enabledCats, hiddenDrawingIds, methodologyFilter]
  );

  const recomputeOverlayBoxes = useCallback(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const el = containerRef.current;
    if (!chart || !series || !el || candleData.length === 0) {
      setOverlayBoxes([]);
      return;
    }

    const width = el.clientWidth;
    const height = el.clientHeight;
    if (width <= 0 || height <= 0) return;

    const firstTime = candleData[0].time;
    const lastTime = candleData[candleData.length - 1].time;
    const timeScale = chart.timeScale();
    const next: OverlayBox[] = [];

    for (const d of activeDrawings) {
      if (d.shape === "zone" && d.priceLow !== undefined && d.priceHigh !== undefined) {
        const yTop = series.priceToCoordinate(Math.max(d.priceLow, d.priceHigh));
        const yBot = series.priceToCoordinate(Math.min(d.priceLow, d.priceHigh));
        if (yTop === null || yBot === null) continue;

        const t1 = nearestBarTimeSec(d.startTime) ?? firstTime;
        const xStartRaw = timeScale.timeToCoordinate(t1);
        const xEndRaw = timeScale.timeToCoordinate(lastTime);
        const x1 = xStartRaw !== null ? Math.max(0, xStartRaw) : Math.max(0, width * 0.25);
        const x2 = xEndRaw !== null ? Math.min(width - 56, Math.max(x1 + 28, xEndRaw + 18)) : width - 56;
        const boxHeight = Math.max(4, yBot - yTop);
        if (yTop > height || yBot < 0) continue;

        next.push({
          id: d.id,
          x: x1,
          y: yTop,
          width: Math.max(24, x2 - x1),
          height: boxHeight,
          label: d.label,
          color: d.color,
          kind: "zone",
        });
      } else if (d.shape === "session_band" && d.startTime && d.endTime) {
        const t1 = nearestBarTimeSec(d.startTime);
        const t2 = nearestBarTimeSec(d.endTime);
        if (!t1 || !t2) continue;
        const x1 = timeScale.timeToCoordinate(t1);
        const x2 = timeScale.timeToCoordinate(t2);
        if (x1 === null || x2 === null) continue;
        const left = Math.max(0, Math.min(x1, x2));
        const right = Math.min(width - 56, Math.max(x1, x2));
        if (right <= left) continue;
        next.push({
          id: d.id,
          x: left,
          y: 0,
          width: right - left,
          height,
          label: d.label,
          color: d.color,
          kind: "session_band",
        });
      }
    }

    setOverlayBoxes(next);
  }, [activeDrawings, candleData, nearestBarTimeSec]);

  // Initialize / update TradingView Lightweight Chart
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 430,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#000000" : "#ffffff" },
        textColor: isDark ? "#a3a3a3" : "#404040",
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? "rgba(163, 163, 163, 0.08)" : "rgba(10, 10, 10, 0.06)" },
        horzLines: { color: isDark ? "rgba(163, 163, 163, 0.08)" : "rgba(10, 10, 10, 0.06)" },
      },
      rightPriceScale: {
        borderColor: isDark ? "#262626" : "#d4d4d4",
        scaleMargins: { top: 0.14, bottom: 0.14 },
      },
      timeScale: {
        borderColor: isDark ? "#262626" : "#d4d4d4",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
      },
      crosshair: {
        mode: 0,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    });

    const markersPlugin = createSeriesMarkers(candleSeries, []);

    chartRef.current = chart;
    seriesRef.current = candleSeries;
    markersPluginRef.current = markersPlugin;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverOhlc(null);
        return;
      }
      const match = candleData.find((c) => Number(c.time) === Number(param.time));
      if (match) {
        setHoverOhlc({
          date: match.dateStr,
          open: match.open,
          high: match.high,
          low: match.low,
          close: match.close,
        });
      }
    });

    const ro = new ResizeObserver(() => {
      if (!containerRef.current || !chartRef.current) return;
      chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      requestAnimationFrame(recomputeOverlayBoxes);
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      priceLinesRef.current = [];
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      markersPluginRef.current = null;
    };
  }, [isDark]); // rebuild cleanly on theme change

  // Set candle data & zoom to fit
  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || candleData.length === 0) return;
    series.setData(candleData);
    chart.timeScale().fitContent();
    requestAnimationFrame(recomputeOverlayBoxes);
  }, [candleData, recomputeOverlayBoxes]);

  // Apply price lines, bar markers, and zone overlays whenever activeDrawings change
  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    const markersPlugin = markersPluginRef.current;
    if (!series || !chart || !markersPlugin || candleData.length === 0) return;

    // Clear previous price lines
    for (const pl of priceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // ignore if already removed
      }
    }
    priceLinesRef.current = [];

    const markers: SeriesMarker<Time>[] = [];
    for (const d of activeDrawings) {
      if (d.shape === "line" && d.price !== undefined && Number.isFinite(d.price)) {
        const lineStyle =
          d.lineStyle === "dotted"
            ? LineStyle.Dotted
            : d.lineStyle === "dashed"
              ? LineStyle.Dashed
              : LineStyle.Solid;
        const pl = series.createPriceLine({
          price: d.price,
          color: d.color,
          lineWidth: d.category === "sl_tp" || d.category === "pdh_pdl" ? 2 : 1,
          lineStyle,
          axisLabelVisible: true,
          title: d.label.slice(0, 28),
        });
        priceLinesRef.current.push(pl);
      } else if (d.shape === "marker" && d.startTime) {
        const t = nearestBarTimeSec(d.startTime);
        if (!t) continue;
        markers.push({
          time: t,
          position: d.direction === "bullish" ? "belowBar" : "aboveBar",
          shape: d.direction === "bullish" ? "arrowUp" : "arrowDown",
          color: d.color,
          text: d.label.slice(0, 20),
        });
      }
    }

    markers.sort((a, b) => Number(a.time) - Number(b.time));
    markersPlugin.setMarkers(markers);

    const handleVisibleRange = () => requestAnimationFrame(recomputeOverlayBoxes);
    chart.timeScale().subscribeVisibleTimeRangeChange(handleVisibleRange);
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleRange);
    requestAnimationFrame(recomputeOverlayBoxes);

    return () => {
      try {
        chart.timeScale().unsubscribeVisibleTimeRangeChange(handleVisibleRange);
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleRange);
      } catch {
        // chart already disposed
      }
    };
  }, [activeDrawings, candleData, nearestBarTimeSec, recomputeOverlayBoxes]);

  const toggleCategory = (cat: DrawingCategory) => {
    setEnabledCats((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const setAllCategories = (on: boolean) => {
    const next = { ...DEFAULT_ENABLED };
    for (const c of CATEGORY_META) next[c.id] = on;
    setEnabledCats(next);
  };

  const startEdit = (d: IctDrawing) => {
    setEditingId(d.id);
    setEditLabel(d.label);
    setEditPrice(d.price !== undefined ? String(d.price) : d.priceLow !== undefined ? String(d.priceLow) : "");
    setEditReason(d.reason);
  };

  const saveEdit = (d: IctDrawing) => {
    const numPrice = Number(editPrice);
    setLocalDrawings((prev) =>
      prev.map((item) => {
        if (item.id !== d.id) return item;
        const next = { ...item, label: editLabel.trim() || item.label, reason: editReason.trim() || item.reason };
        if (Number.isFinite(numPrice) && numPrice > 0) {
          if (item.price !== undefined) next.price = numPrice;
          else if (item.priceLow !== undefined && item.priceHigh !== undefined) {
            const span = Math.abs(item.priceHigh - item.priceLow);
            next.priceLow = numPrice;
            next.priceHigh = Number((numPrice + span).toFixed(4));
          }
        }
        return next;
      })
    );
    setEditingId(null);
  };

  const deleteDrawing = (id: string) => {
    setLocalDrawings((prev) => prev.filter((item) => item.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const addCustomLevel = () => {
    const px = Number(newLinePrice);
    if (!Number.isFinite(px) || px <= 0) return;
    const custom: IctDrawing = {
      id: `user_line_${Date.now()}`,
      category: "support_resistance",
      methodology: "SHARED",
      shape: "line",
      label: newLineLabel.trim() || `Level ${px}`,
      price: px,
      direction: "neutral",
      reason: newLineNote.trim() || "Custom user price level",
      plainEnglishHelp: "Your custom marked price level on the chart.",
      editable: true,
      confidence: 100,
      timeframe,
      color: "#10b981",
      lineStyle: "solid",
    };
    setLocalDrawings((prev) => [custom, ...prev]);
    setEnabledCats((prev) => ({ ...prev, support_resistance: true }));
    setNewLinePrice("");
    setShowAddForm(false);
    setShowInventory(true);
  };

  const lastBar = candleData[candleData.length - 1];
  const livePriceShown = liveTick?.price ?? lastBar?.close ?? null;
  const providerShown = liveTick?.provider || feedStatus?.provider || sourceLabel || "Market Feed";
  const connState = liveTick?.connectionState || (feedStatus?.wsSupported ? "polling_rest" : feedStatus?.dataFreshness || "live_rest");
  const updatedTimeStr = (liveTick?.updatedAt || feedStatus?.lastUpdatedAt || "")
    .slice(11, 19);

  const displayOhlc = hoverOhlc ?? (lastBar
    ? {
        date: lastBar.dateStr,
        open: lastBar.open,
        high: lastBar.high,
        low: lastBar.low,
        close: livePriceShown ?? lastBar.close,
      }
    : null);

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] overflow-hidden">
      {/* Live Market Feed Status & OHLC Header */}
      <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold font-mono text-neutral-900 dark:text-neutral-100">
            {symbol} · {timeframe.toUpperCase()}
          </span>
          {livePriceShown !== null && (
            <span className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatPriceNum(livePriceShown)}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
            <Radio
              className={`w-3 h-3 ${
                connState === "connected_ws"
                  ? "text-emerald-500"
                  : connState === "unavailable"
                    ? "text-rose-500"
                    : "text-amber-500"
              }`}
            />
            <span>{providerShown}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                connState === "connected_ws"
                  ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                  : connState === "unavailable"
                    ? "text-rose-600 dark:text-rose-400 font-semibold"
                    : "text-amber-600 dark:text-amber-400"
              }
            >
              {connState === "connected_ws"
                ? "Live WS"
                : connState === "polling_rest"
                  ? "Live REST"
                  : connState === "delayed"
                    ? "Delayed Feed"
                    : connState === "reconnecting"
                      ? "Reconnecting"
                      : connState}
            </span>
            {updatedTimeStr && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{updatedTimeStr} UTC</span>
              </>
            )}
          </div>
          {displayOhlc && (
            <div className="hidden xl:flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
              <span>O {formatPriceNum(displayOhlc.open)}</span>
              <span>H {formatPriceNum(displayOhlc.high)}</span>
              <span>L {formatPriceNum(displayOhlc.low)}</span>
              <span
                className={
                  displayOhlc.close >= displayOhlc.open
                    ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                    : "text-rose-600 dark:text-rose-400 font-semibold"
                }
              >
                C {formatPriceNum(displayOhlc.close)}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {/* Shared Methodology Layer Switcher */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-neutral-100 dark:bg-black border border-neutral-200 dark:border-neutral-800 mr-1">
            {(
              [
                { id: "ALL", label: "Combined" },
                { id: "ICT", label: "ICT" },
                { id: "SMC", label: "SMC" },
                { id: "EXISTING", label: "Existing" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMethodologyFilter(m.id)}
                className={`min-h-[28px] px-2.5 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition whitespace-nowrap ${
                  methodologyFilter === m.id
                    ? "bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-sm"
                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            Add Level
          </button>
          <button
            type="button"
            onClick={() => {
              setEnabledCats(DEFAULT_ENABLED);
              setMethodologyFilter("ALL");
              setHiddenDrawingIds({});
              setLocalDrawings(drawings);
            }}
            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => setAllCategories(true)}
            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3" />
            All
          </button>
          <button
            type="button"
            onClick={() => setAllCategories(false)}
            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
          >
            <EyeOff className="w-3 h-3" />
            Hide All
          </button>
        </div>
      </div>

      {/* Add Custom Price Level Form */}
      {showAddForm && (
        <div className="px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-emerald-50/50 dark:bg-emerald-950/15 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={newLineLabel}
            onChange={(e) => setNewLineLabel(e.target.value)}
            placeholder="Label (e.g. Key Support)"
            className="min-h-[34px] px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900"
          />
          <input
            type="number"
            step="any"
            value={newLinePrice}
            onChange={(e) => setNewLinePrice(e.target.value)}
            placeholder={`Price (e.g. ${livePriceShown ?? 100})`}
            className="min-h-[34px] w-36 px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-mono tabular-nums"
          />
          <input
            type="text"
            value={newLineNote}
            onChange={(e) => setNewLineNote(e.target.value)}
            placeholder="Note / reasoning"
            className="min-h-[34px] flex-1 min-w-[160px] px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900"
          />
          <button
            type="button"
            onClick={addCustomLevel}
            className="min-h-[34px] px-3 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
          >
            Save Level
          </button>
        </div>
      )}

      {/* Feed Provider Warning Notice (if asset class routed) */}
      {feedStatus?.warning && (
        <div className="px-4 py-2 border-b border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 text-[11px] text-amber-800 dark:text-amber-200">
          {feedStatus.warning}
        </div>
      )}

      {/* Interactive Category Toggles */}
      <div className="px-3 sm:px-4 py-2 sm:py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-black/60 flex flex-nowrap overflow-x-auto sm:flex-wrap gap-1.5">
        {CATEGORY_META.map((cat) => {
          const count = localDrawings.filter((d) => d.category === cat.id).length;
          const active = enabledCats[cat.id];
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => toggleCategory(cat.id)}
              aria-pressed={active}
              className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? "border-neutral-900 dark:border-emerald-500/60 bg-neutral-900 text-white dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${cat.colorClass}`} />
              <span>{cat.label}</span>
              <span className="font-mono tabular-nums opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* TradingView Lightweight Charts Canvas + SVG Zone Overlay */}
      <div className="relative w-full h-[300px] sm:h-[430px]">
        <div ref={containerRef} className="w-full h-full" data-testid="ict-lightweight-chart" />
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full overflow-hidden"
          aria-hidden="true"
        >
          {overlayBoxes.map((b) => (
            <g key={b.id}>
              <rect
                x={b.x}
                y={b.y}
                width={b.width}
                height={b.height}
                fill={b.color}
                fillOpacity={b.kind === "session_band" ? 0.08 : 0.14}
                stroke={b.color}
                strokeOpacity={b.kind === "session_band" ? 0.25 : 0.65}
                strokeWidth={1}
                strokeDasharray={b.kind === "session_band" ? "4 4" : undefined}
              />
              {b.width > 42 && (
                <text
                  x={b.x + 5}
                  y={Math.max(12, b.y + 12)}
                  fill={b.color}
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="ui-monospace, monospace"
                >
                  {b.label.slice(0, 32)}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>

      {/* Shared Automated Chart Drawings Inventory (Inspect / Edit / Hide / Delete) */}
      <div className="border-t border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setShowInventory((v) => !v)}
          className="w-full min-h-[42px] px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Shared Automated Drawings ({activeDrawings.length} visible / {localDrawings.length} total)
          </span>
          <span className="text-emerald-600 dark:text-emerald-400">
            {showInventory ? "Hide Editor" : "Inspect & Edit Drawings"}
          </span>
        </button>

        {showInventory && (
          <div className="border-t border-neutral-200 dark:border-neutral-800 overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                  <th className="py-2 px-4">Label &amp; Method</th>
                  <th className="py-2 px-3">Price / Range</th>
                  <th className="py-2 px-3">Conf.</th>
                  <th className="py-2 px-3">{beginnerMode ? "Plain-English Guide" : "Technical Reasoning"}</th>
                  <th className="py-2 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {localDrawings
                  .filter((d) => enabledCats[d.category])
                  .map((d) => {
                    const isHidden = Boolean(hiddenDrawingIds[d.id]);
                    const isEditing = editingId === d.id;
                    return (
                      <tr key={d.id} className={isHidden ? "opacity-50" : ""}>
                        <td className="py-2 px-4 font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs w-40"
                            />
                          ) : (
                            <div>
                              <span>{d.label}</span>
                              <span className="block text-[10px] font-mono font-normal text-neutral-500">
                                {d.methodology ?? "SHARED"} · {d.timeframe.toUpperCase()}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap text-neutral-700 dark:text-neutral-300">
                          {isEditing && d.shape !== "session_band" ? (
                            <input
                              type="number"
                              step="any"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs w-28 font-mono"
                            />
                          ) : d.price !== undefined ? (
                            formatPriceNum(d.price)
                          ) : d.priceLow !== undefined && d.priceHigh !== undefined ? (
                            `${formatPriceNum(d.priceLow)} – ${formatPriceNum(d.priceHigh)}`
                          ) : (
                            "Session window"
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums">{d.confidence}%</td>
                        <td className="py-2 px-3 text-neutral-600 dark:text-neutral-400">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs w-full min-w-[180px]"
                            />
                          ) : beginnerMode && d.plainEnglishHelp ? (
                            d.plainEnglishHelp
                          ) : (
                            d.reason
                          )}
                        </td>
                        <td className="py-2 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => saveEdit(d)}
                                aria-label={`Save ${d.label}`}
                                className="p-1.5 rounded bg-emerald-600 text-white cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                aria-label="Cancel editing"
                                className="p-1.5 rounded border border-neutral-300 dark:border-neutral-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setHiddenDrawingIds((prev) => ({ ...prev, [d.id]: !isHidden }))
                                }
                                aria-label={isHidden ? `Show ${d.label}` : `Hide ${d.label}`}
                                className="p-1.5 rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                              >
                                {isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(d)}
                                aria-label={`Edit ${d.label}`}
                                className="p-1.5 rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteDrawing(d.id)}
                                aria-label={`Delete ${d.label}`}
                                className="p-1.5 rounded border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {activeDrawings.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 px-4 text-center text-neutral-500">
                      No drawing layers visible. Toggle one or more categories above or add a custom level.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
