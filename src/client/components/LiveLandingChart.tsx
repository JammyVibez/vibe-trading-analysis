import React, { useEffect, useRef, useState } from "react";
import {
  CandlestickData,
  CandlestickSeries,
  ColorType,
  createChart,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import { ArrowDownRight, ArrowUpRight, Radio, RefreshCw } from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { ConfluenceReport, MarketFeedStatus } from "../types";

const LANDING_CHART_SYMBOLS = ["BTCUSDT", "EURUSD", "XAUUSD"] as const;

function formatPrice(val: number): string {
  if (!Number.isFinite(val)) return "-";
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (abs >= 10) return val.toFixed(2);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

export const LiveLandingChart: React.FC = () => {
  const [symbol, setSymbol] = useState<(typeof LANDING_CHART_SYMBOLS)[number]>("BTCUSDT");
  const [quant, setQuant] = useState<ConfluenceReport | null>(null);
  const [feedStatus, setFeedStatus] = useState<MarketFeedStatus | null>(null);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : true
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick", Time> | null>(null);
  const linesRef = useRef<IPriceLine[]>([]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains("dark"));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const loadMarketData = async (targetSymbol: string) => {
    setLoading(true);
    setError(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup<{
        quant?: ConfluenceReport;
        feedStatus?: MarketFeedStatus;
        detail?: string;
      }>(`/api/market-data?symbol=${encodeURIComponent(targetSymbol)}&timeframe=4h`);
      if (!ok || !data.quant) {
        throw new Error(data.detail || "Could not load live chart feed.");
      }
      setQuant(data.quant);
      setFeedStatus(data.feedStatus || null);
      setLivePrice(data.quant.lastPrice);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live market feed temporarily unavailable.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMarketData(symbol);
  }, [symbol]);

  useEffect(() => {
    if (!symbol) return;
    const url = `/api/market-data/stream?symbol=${encodeURIComponent(symbol)}&timeframe=4h&exchange=auto`;
    const es = new EventSource(url);
    es.onmessage = (event) => {
      try {
        const evt = JSON.parse(event.data || "{}") as {
          lastPrice?: number | null;
          candle?: { time: number; open: number; high: number; low: number; close: number };
        };
        if (typeof evt.lastPrice === "number" && Number.isFinite(evt.lastPrice)) {
          setLivePrice(evt.lastPrice);
        }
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
            // ignore out-of-order candle tick
          }
        }
      } catch {
        // ignore parse glitch
      }
    };
    return () => {
      es.close();
    };
  }, [symbol]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !quant?.seriesForChart?.length) return;

    const chart = createChart(el, {
      width: el.clientWidth || 440,
      height: 270,
      layout: {
        background: {
          type: ColorType.Solid,
          color: isDark ? "#000000" : "#FFFFFF",
        },
        textColor: isDark ? "#8B93A1" : "#5C6472",
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)" },
        horzLines: { color: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)" },
      },
      rightPriceScale: {
        borderColor: isDark ? "#20242C" : "#E3E7EE",
      },
      timeScale: {
        borderColor: isDark ? "#20242C" : "#E3E7EE",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "#17C6B8", labelBackgroundColor: "#0B847A" },
        horzLine: { color: "#17C6B8", labelBackgroundColor: "#0B847A" },
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#17C6B8",
      downColor: "#E05C65",
      borderUpColor: "#17C6B8",
      borderDownColor: "#E05C65",
      wickUpColor: "#17C6B8",
      wickDownColor: "#E05C65",
    });

    const candleMap = new Map<number, CandlestickData<UTCTimestamp>>();
    for (const pt of quant.seriesForChart) {
      const ms = Date.parse(pt.date);
      if (!Number.isFinite(ms)) continue;
      const sec = Math.floor(ms / 1000) as UTCTimestamp;
      candleMap.set(Number(sec), {
        time: sec,
        open: pt.open,
        high: pt.high,
        low: pt.low,
        close: pt.close,
      });
    }
    const candles = Array.from(candleMap.values()).sort((a, b) => Number(a.time) - Number(b.time));
    series.setData(candles);

    linesRef.current = [];
    const structureLevels: Array<{ price: number | null; title: string; color: string }> = [
      { price: quant.institutional.pdh, title: "PDH", color: "#17C6B8" },
      { price: quant.structure.equilibrium50, title: "EQ 50%", color: "#8B93A1" },
      { price: quant.institutional.pdl, title: "PDL", color: "#E05C65" },
    ];
    for (const lvl of structureLevels) {
      if (lvl.price !== null && Number.isFinite(lvl.price)) {
        linesRef.current.push(
          series.createPriceLine({
            price: lvl.price,
            color: lvl.color,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: lvl.title,
          })
        );
      }
    }

    chart.timeScale().fitContent();
    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width;
      if (width && width > 0) {
        chart.applyOptions({ width });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      linesRef.current = [];
    };
  }, [quant, isDark]);

  const currentPrice = livePrice ?? quant?.lastPrice ?? null;
  const isUp = (quant?.changePct ?? 0) >= 0;

  return (
    <div className="rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014]">
      {/* Live Market Structure Header */}
      <div className="px-4 py-3 border-b border-[#E3E7EE] dark:border-[#20242C] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="w-3.5 h-3.5 text-[#0B847A] dark:text-[#17C6B8] shrink-0" />
          <span className="text-xs font-mono font-bold text-[#0D1016] dark:text-white whitespace-nowrap">
            {symbol} · 4H
          </span>
          {currentPrice !== null && (
            <span className="text-xs font-mono font-bold tabular-nums text-[#0B847A] dark:text-[#17C6B8]">
              {formatPrice(currentPrice)}
            </span>
          )}
          {quant && (
            <span
              className={`text-[11px] font-mono font-semibold tabular-nums inline-flex items-center ${
                isUp ? "text-[#169C65] dark:text-[#20B879]" : "text-[#CF444E] dark:text-[#E05C65]"
              }`}
            >
              {isUp ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
              {isUp ? "+" : ""}
              {quant.changePct.toFixed(2)}%
            </span>
          )}
        </div>

        <div className="inline-flex items-center p-0.5 rounded-xl bg-[#F1F3F7] dark:bg-[#000000] border border-[#E3E7EE] dark:border-[#20242C]">
          {LANDING_CHART_SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => setSymbol(sym)}
              className={`min-h-[28px] px-2.5 py-0.5 rounded-lg text-[11px] font-mono font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                symbol === sym
                  ? "bg-[#17C6B8] text-black"
                  : "text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-white"
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      {/* Live Candlestick Chart Viewport */}
      <div className="relative h-[270px] w-full bg-white dark:bg-[#000000]">
        {loading && !quant ? (
          <div className="h-full w-full flex flex-col items-center justify-center gap-2 text-xs text-[#5C6472] dark:text-[#8B93A1]">
            <RefreshCw className="w-4 h-4 animate-spin text-[#17C6B8]" />
            Loading live {symbol} structure...
          </div>
        ) : error && !quant ? (
          <div className="h-full w-full flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadMarketData(symbol)}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-[#17C6B8] text-black font-bold cursor-pointer"
            >
              Retry Chart
            </button>
          </div>
        ) : (
          <div ref={containerRef} className="w-full h-full" />
        )}
      </div>

      {/* Structure Summary Footer */}
      <div className="p-4 sm:p-5 border-t border-[#E3E7EE] dark:border-[#20242C] flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8]">
            {quant ? `${quant.quantBias} Structure · ${quant.structure.priceZone}` : "Live Market Structure"}
          </div>
          <div className="text-sm font-semibold text-[#0D1016] dark:text-white mt-0.5">
            Transparent educational platform · Real market structure overlays
          </div>
        </div>
        {feedStatus?.provider && (
          <span className="text-[11px] font-mono text-[#5C6472] dark:text-[#8B93A1] whitespace-nowrap">
            Feed: {feedStatus.provider}
          </span>
        )}
      </div>
    </div>
  );
};
