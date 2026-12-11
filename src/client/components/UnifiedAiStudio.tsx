import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  BookmarkPlus,
  BookOpen,
  Brain,
  Camera,
  Download,
  ExternalLink,
  Eye,
  ImagePlus,
  Loader2,
  Radar,
  Radio,
  ScanSearch,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { AdminSignalDraft, buildSignalDraftFromScreenshot } from "../signalExtractor";
import {
  AgentSession,
  ChartPlatform,
  ConfluenceReport,
  HybridBrief,
  LiveReadinessReport,
  PaperWalletState,
  ScreenshotAnalysisMode,
  ScreenshotAnalysisReport,
  UserProfile,
  VisualAnnotation,
  WatchlistScanItem,
} from "../types";
import { DpxLogo } from "./DpxLogo";
import { HybridBriefCard } from "./HybridBriefCard";
import { MarkdownMessage } from "./MarkdownMessage";
import { EquityCurveChart, MarketPriceChart } from "./PriceChart";

interface UnifiedAiStudioProps {
  user: UserProfile;
  session: AgentSession | null;
  accountBalance: number;
  onSessionUpdated: (session: AgentSession) => void;
  onLogToJournal: (brief: HybridBrief, quant?: ConfluenceReport) => Promise<void>;
  onJournalChanged?: () => Promise<void> | void;
  onWalletUpdated?: (
    wallet?: PaperWalletState | null,
    liveReadiness?: LiveReadinessReport | null
  ) => Promise<void> | void;
  onOpenPortfolio: () => void;
  onAddToSignal?: (draft: AdminSignalDraft) => void;
}

const TIMEFRAMES = ["5m", "15m", "30m", "1h", "4h", "1d", "1w"];
const PLATFORMS: ChartPlatform[] = ["TradingView", "Exness", "MetaTrader", "Mobile", "Auto"];
const ANNOTATION_MODES: Array<{ id: ScreenshotAnalysisMode; label: string }> = [
  { id: "ict_smc", label: "ICT + SMC" },
  { id: "ict_only", label: "ICT Only" },
  { id: "smc_only", label: "SMC Only" },
  { id: "traditional", label: "Traditional TA" },
  { id: "all_combined", label: "All Combined" },
];

function colorForAnnotation(a: VisualAnnotation): string {
  if (a.category === "sl_tp") return a.label.toLowerCase().includes("stop") ? "#ef4444" : "#10b981";
  if (a.category === "entry_zone") return "#34d399";
  if (a.category === "supply_demand") return a.direction === "bearish" ? "#fb7185" : "#22c55e";
  if (a.category === "fvg") return a.direction === "bearish" ? "#f43f5e" : "#14b8a6";
  if (a.category === "order_block") return a.direction === "bearish" ? "#ef4444" : "#10b981";
  if (a.category === "liquidity_pool") return "#f59e0b";
  if (a.category === "premium_discount") return "#a3a3a3";
  return "#a3a3a3";
}

const WatchlistScanTable: React.FC<{
  items: WatchlistScanItem[];
  onAnalyzeSymbol: (symbol: string, timeframe: string) => void;
}> = ({ items, onAnalyzeSymbol }) => {
  if (!items || items.length === 0) return null;
  const sorted = [...items].sort((a, b) => b.score - a.score);

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-neutral-950 dark:text-white">
          Live Market Scanner ({sorted.length} Assets Ranked Bullish → Bearish)
        </span>
        <span className="text-neutral-500 dark:text-neutral-400">
          Tap Analyze for wallet-sized entry, SL/TP &amp; broker steps
        </span>
      </div>

      <div className="sm:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
        {sorted.map((item) => (
          <div key={item.symbol} className="p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono font-semibold text-sm text-neutral-950 dark:text-white">
                  {item.symbol}
                </div>
                <div className="text-[11px] font-mono text-neutral-500">
                  {item.timeframe.toUpperCase()} · {item.source}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                  {item.lastPrice}
                </div>
                <div
                  className={`text-xs font-medium ${
                    item.changePct >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {item.changePct >= 0 ? "+" : ""}
                  {item.changePct}%
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span
                className={`font-semibold ${
                  item.quantBias === "Bullish"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : item.quantBias === "Bearish"
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {item.quantBias} · {item.trend}
              </span>
              <button
                type="button"
                onClick={() => onAnalyzeSymbol(item.symbol.replace("-", ""), item.timeframe)}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-900 dark:text-white hover:border-emerald-500 cursor-pointer"
              >
                Analyze
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
              <th className="py-2.5 px-4">Asset</th>
              <th className="py-2.5 px-3 text-right">Price</th>
              <th className="py-2.5 px-3 text-right">Change</th>
              <th className="py-2.5 px-3">Bias</th>
              <th className="py-2.5 px-3">Structure &amp; Zone</th>
              <th className="py-2.5 px-3 text-right">RSI · ADX</th>
              <th className="py-2.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {sorted.map((item) => (
              <tr key={item.symbol} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                <td className="py-2.5 px-4 whitespace-nowrap">
                  <div className="font-mono font-semibold text-neutral-950 dark:text-white">
                    {item.symbol}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-500">
                    {item.timeframe.toUpperCase()} · {item.source}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-950 dark:text-white">
                  {item.lastPrice}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                    item.changePct >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {item.changePct >= 0 ? "+" : ""}
                  {item.changePct}%
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <span
                    className={`font-semibold ${
                      item.quantBias === "Bullish"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : item.quantBias === "Bearish"
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {item.quantBias}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-neutral-700 dark:text-neutral-300">
                  <div>{item.trend}</div>
                  <div className="text-[11px] text-neutral-500">
                    {item.priceZone.split(" ")[0]} · {item.lastEvent}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                  {item.rsi14} · {item.adx14}
                </td>
                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onAnalyzeSymbol(item.symbol.replace("-", ""), item.timeframe)}
                    className="px-2.5 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-900 dark:text-white hover:border-emerald-500 cursor-pointer"
                  >
                    Analyze
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const AnnotatedScreenshotReportCard: React.FC<{
  report: ScreenshotAnalysisReport;
  imageUrl?: string;
  accountBalance: number;
  riskPct: number;
  onJournalChanged?: () => Promise<void> | void;
  onAddToSignal?: (draft: AdminSignalDraft) => void;
}> = ({ report, imageUrl, accountBalance, riskPct, onJournalChanged, onAddToSignal }) => {
  const [enabledCategories, setEnabledCategories] = useState<Record<string, boolean>>({
    order_block: true,
    supply_demand: true,
    fvg: true,
    liquidity_pool: true,
    support_resistance: true,
    structure_events: true,
    premium_discount: true,
    entry_zone: true,
    sl_tp: true,
  });
  const [logging, setLogging] = useState(false);
  const [loggedNote, setLoggedNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const visibleAnnotations = useMemo(
    () => (report.visualAnnotations ?? []).filter((a) => enabledCategories[a.category] !== false),
    [report, enabledCategories]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageUrl) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const targetW = Math.min(1320, Math.max(760, img.naturalWidth || 960));
      const scale = targetW / (img.naturalWidth || 960);
      const targetH = Math.round((img.naturalHeight || 540) * scale);
      canvas.width = targetW;
      canvas.height = targetH;

      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const a of visibleAnnotations) {
        const x1 = (a.x1Pct / 100) * targetW;
        const y1 = (a.y1Pct / 100) * targetH;
        const x2 = (a.x2Pct / 100) * targetW;
        const y2 = (a.y2Pct / 100) * targetH;
        const color = colorForAnnotation(a);

        ctx.save();
        if (a.shape === "box") {
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const w = Math.max(24, Math.abs(x2 - x1));
          const h = Math.max(14, Math.abs(y2 - y1));
          ctx.fillStyle = `${color}26`;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.fillRect(left, top, w, h);
          ctx.strokeRect(left, top, w, h);

          const tag = `${a.label}${a.priceText ? ` (${a.priceText})` : ""}`;
          ctx.font = "bold 12px ui-monospace, monospace";
          const textW = ctx.measureText(tag).width + 10;
          ctx.fillStyle = "rgba(0, 0, 0, 0.88)";
          ctx.fillRect(left, Math.max(0, top - 18), textW, 18);
          ctx.fillStyle = color;
          ctx.fillText(tag, left + 5, Math.max(13, top - 5));
        } else if (a.shape === "line") {
          const y = y1;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(Math.max(x1 + 40, x2), y);
          ctx.stroke();
          ctx.setLineDash([]);

          const tag = `${a.label}${a.priceText ? `: ${a.priceText}` : ""}`;
          ctx.font = "bold 12px ui-monospace, monospace";
          const textW = ctx.measureText(tag).width + 10;
          ctx.fillStyle = "rgba(0, 0, 0, 0.88)";
          ctx.fillRect(x1, Math.max(0, y - 19), textW, 18);
          ctx.fillStyle = color;
          ctx.fillText(tag, x1 + 5, Math.max(13, y - 6));
        } else {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x1, y1, 6, 0, Math.PI * 2);
          ctx.fill();
          const tag = `${a.label}`;
          ctx.font = "bold 12px ui-monospace, monospace";
          const textW = ctx.measureText(tag).width + 10;
          ctx.fillStyle = "rgba(0, 0, 0, 0.88)";
          ctx.fillRect(x1 + 8, Math.max(0, y1 - 10), textW, 18);
          ctx.fillStyle = "#ffffff";
          ctx.fillText(tag, x1 + 13, Math.max(12, y1 + 3));
        }
        ctx.restore();
      }

      const stamp = `DPX SIGNALS · ${report.instrument} ${report.timeframe.toUpperCase()} · ${report.platform}`;
      ctx.save();
      ctx.font = "11px ui-monospace, monospace";
      const sw = ctx.measureText(stamp).width + 14;
      ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
      ctx.fillRect(10, targetH - 26, sw, 20);
      ctx.fillStyle = "#10b981";
      ctx.fillText(stamp, 17, targetH - 12);
      ctx.restore();
    };
    img.src = imageUrl;
  }, [imageUrl, visibleAnnotations, report]);

  const handleDownloadAnnotated = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `dpx_${(report.instrument || "chart").replace(/[^a-zA-Z0-9]/g, "_")}_${Date.now()}.png`;
    a.click();
  };

  const handleLogSetup = async () => {
    setLogging(true);
    setLoggedNote(null);
    try {
      const s = report.setup;
      const mappedAction = s.action === "BUY" ? "Buy" : s.action === "SELL" ? "Sell" : "Wait";
      const mappedConf =
        s.confidenceScore >= 72 ? "High" : s.confidenceScore >= 52 ? "Medium" : "Low";
      const { ok, data } = await fetchJsonWithWarmup("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: report.instrument,
          timeframe: report.timeframe,
          action: mappedAction,
          confidence: mappedConf,
          visualBias: report.overallDirection,
          quantBias: report.verifiedLiveIct?.htfBias ?? report.overallDirection,
          aligned: report.setupExists,
          entryZone: `${s.entryZone.low} – ${s.entryZone.high}`,
          stopLoss: s.stopLoss !== null ? String(s.stopLoss) : "N/A",
          takeProfit:
            s.takeProfit1 !== null
              ? `TP1 ${s.takeProfit1}${s.takeProfit2 !== null ? ` / TP2 ${s.takeProfit2}` : ""}${s.takeProfit3 !== null && s.takeProfit3 !== undefined ? ` / TP3 ${s.takeProfit3}` : ""}`
              : "N/A",
          holdingPeriod: s.estimatedDuration || `Screenshot (${report.platform} · ${report.analysisMode.toUpperCase()})`,
          riskUsd:
            s.positionSizing?.riskUsd ??
            Number(((accountBalance * riskPct) / 100).toFixed(2)),
          outcome: "OPEN",
          pnlPct: 0,
          notes: `${report.priceVerificationNote} | ${report.marketBehavior.slice(0, 220)}`,
        }),
      });
      if (!ok) throw new Error(data.detail || "Failed to log screenshot setup");
      setLoggedNote("Saved to Journal");
      await onJournalChanged?.();
    } finally {
      setLogging(false);
    }
  };

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] overflow-hidden space-y-4 p-4 sm:p-5 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="text-base font-bold font-mono text-neutral-950 dark:text-white">
            {report.instrument} · {report.timeframe.toUpperCase()} ({report.platform})
          </div>
          <div className="text-[11px] text-neutral-500">
            Mode: {report.analysisMode.toUpperCase()} · Scale: {report.visibleScaleDetected} · Engine:{" "}
            {report.providerMeta.providerLabel}
          </div>
        </div>
        <div className="text-right font-mono tabular-nums">
          <div className="text-sm font-bold text-neutral-950 dark:text-white">
            Direction: {report.overallDirection}
          </div>
          <div
            className={`text-[11px] font-semibold ${
              report.setup.action === "BUY"
                ? "text-emerald-600 dark:text-emerald-400"
                : report.setup.action === "SELL"
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-amber-600 dark:text-amber-400"
            }`}
          >
            Signal: {report.setup.action} ({report.setup.confidenceScore}%)
          </div>
        </div>
      </div>

      {/* Annotated Canvas when image available */}
      {imageUrl && (
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-black">
          <div className="px-3.5 py-2.5 border-b border-neutral-800 bg-[#0A0A0A] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-neutral-200">
              Auto-Annotated Chart ({visibleAnnotations.length} zones)
            </span>
            <button
              type="button"
              onClick={handleDownloadAnnotated}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-500 text-black font-semibold text-[11px] hover:bg-emerald-400 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export PNG
            </button>
          </div>
          <div className="px-3 py-2 border-b border-neutral-800 bg-black flex flex-wrap gap-1.5">
            {[
              { id: "order_block", label: "Order Blocks" },
              { id: "supply_demand", label: "Supply / Demand" },
              { id: "fvg", label: "FVG" },
              { id: "liquidity_pool", label: "Liquidity" },
              { id: "support_resistance", label: "S/R" },
              { id: "structure_events", label: "Structure" },
              { id: "entry_zone", label: "Entry" },
              { id: "sl_tp", label: "SL / TP" },
            ].map((cat) => {
              const active = enabledCategories[cat.id] !== false;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    setEnabledCategories((prev) => ({ ...prev, [cat.id]: !active }))
                  }
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border transition cursor-pointer ${
                    active
                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                      : "border-neutral-800 text-neutral-500"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <div className="p-2 flex justify-center bg-black">
            <canvas ref={canvasRef} className="max-w-full h-auto rounded" />
          </div>
        </div>
      )}

      {/* Verification Banner */}
      <div
        className={`p-3 rounded-lg border flex items-start gap-2 ${
          report.priceVerificationMode === "verified_ohlcv_fused"
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
            : "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
        }`}
      >
        {report.priceVerificationMode === "verified_ohlcv_fused" ? (
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        )}
        <div>
          <div className="font-semibold">
            {report.priceVerificationMode === "verified_ohlcv_fused"
              ? "Verified Live Market Data Fused"
              : report.priceVerificationMode === "unclear_screenshot"
                ? "Unclear Screenshot — Precision Levels Withheld"
                : "Visually Estimated Levels"}
          </div>
          <p className="mt-0.5 opacity-90">{report.priceVerificationNote}</p>
        </div>
      </div>

      {report.feedDiscrepancies?.hasDiscrepancy && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
          <div>
            <div className="font-semibold">
              Screenshot vs Live Feed Drift ({report.feedDiscrepancies.priceDriftPct ?? 0}%)
            </div>
            <p>{report.feedDiscrepancies.staleScreenshotWarning}</p>
          </div>
        </div>
      )}

      {/* Summary */}
      {report.beginnerSummary && (
        <div className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-neutral-950 dark:text-white">
            <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
            {report.beginnerSummary.headline}
          </div>
          <p className="text-neutral-700 dark:text-neutral-300">
            <strong>Observation:</strong> {report.beginnerSummary.whatYouSee}
          </p>
          <p className="text-neutral-700 dark:text-neutral-300">
            <strong>Action Plan:</strong> {report.beginnerSummary.whatToDo}
          </p>
        </div>
      )}

      {/* 4 Buckets */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-neutral-950 dark:text-white">
            <Eye className="w-3.5 h-3.5 text-emerald-500" />
            Screenshot Facts
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-neutral-600 dark:text-neutral-400">
            {(report.screenshotObservations ?? []).slice(0, 4).map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-neutral-950 dark:text-white">
            <Radio className="w-3.5 h-3.5 text-emerald-500" />
            Live Market Cross-Check
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-neutral-600 dark:text-neutral-400">
            {(report.liveMarketObservations ?? []).slice(0, 4).map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-neutral-950 dark:text-white">
            <Brain className="w-3.5 h-3.5 text-emerald-500" />
            ICT / SMC Interpretation
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-neutral-600 dark:text-neutral-400">
            {(report.aiInterpretations ?? []).slice(0, 4).map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="p-2.5 rounded-lg bg-neutral-50 dark:bg-black border border-amber-500/30 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            Unverified Assumptions
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-neutral-600 dark:text-neutral-400">
            {(report.unverifiedAssumptions ?? []).slice(0, 4).map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Key Zones */}
      {(report.liquidityLevels.length > 0 ||
        report.orderBlocks.length > 0 ||
        report.fairValueGaps.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="font-semibold text-neutral-950 dark:text-white">Liquidity Levels</div>
            {report.liquidityLevels.slice(0, 4).map((l, i) => (
              <div
                key={i}
                className="p-2 rounded border border-neutral-200 dark:border-neutral-800 font-mono"
              >
                {l.label}: {l.priceText}
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-neutral-950 dark:text-white">
              Order Blocks &amp; FVGs
            </div>
            {[...report.orderBlocks, ...report.fairValueGaps].slice(0, 4).map((l, i) => (
              <div
                key={i}
                className="p-2 rounded border border-neutral-200 dark:border-neutral-800 font-mono"
              >
                {l.label}: {l.priceText}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Setup Execution & Journal Action */}
      <div className="p-3.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-neutral-950 dark:text-white">
            Setup Verdict: {report.setup.action} ({report.setup.setupType})
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {loggedNote && (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {loggedNote}
              </span>
            )}
            {onAddToSignal && (
              <button
                type="button"
                onClick={() => onAddToSignal(buildSignalDraftFromScreenshot(report))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dpx-teal text-black text-xs font-bold hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Radio className="w-3.5 h-3.5" />
                Add to Signal
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleLogSetup()}
              disabled={logging}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Log to Journal
            </button>
          </div>
        </div>
        {report.setup.action === "NO TRADE" && (
          <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200 text-xs space-y-1">
            <div className="font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
              FIRM NO-TRADE DECISION — DO NOT TRADE ({report.setup.confidenceScore}% &lt; 80% GATE)
            </div>
            <p className="leading-relaxed">
              This chart failed the strict 80–100% accuracy &amp; R:R gate. Stand aside — DPX never fakes signals. Entering anyway is <strong>strictly at your own risk</strong>.
            </p>
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-[11px] text-neutral-700 dark:text-neutral-300">
          <div>
            Entry: {report.setup.entryZone.low} – {report.setup.entryZone.high}
          </div>
          <div>SL: {report.setup.stopLoss ?? "N/A"}</div>
          <div>
            TP1/2/3: {report.setup.takeProfit1 ?? "—"} / {report.setup.takeProfit2 ?? "—"} / {report.setup.takeProfit3 ?? "—"}
          </div>
          <div className="text-emerald-600 dark:text-emerald-400">
            {report.setup.estimatedDuration || report.setup.positionSizing?.recommendedLotsOrUnitsText || "1–4h"}
          </div>
        </div>
      </div>
    </div>
  );
};

export const UnifiedAiStudio: React.FC<UnifiedAiStudioProps> = ({
  user,
  session,
  accountBalance,
  onSessionUpdated,
  onLogToJournal,
  onJournalChanged,
  onWalletUpdated,
  onOpenPortfolio,
  onAddToSignal,
}) => {
  const [prompt, setPrompt] = useState("");
  const [symbolOverride, setSymbolOverride] = useState("");
  const [timeframeOverride, setTimeframeOverride] = useState("1h");
  const [chartAnalysisStyle, setChartAnalysisStyle] = useState<"hybrid" | "annotate">("hybrid");
  const [platform, setPlatform] = useState<ChartPlatform>(
    user.preferredPlatform === "MetaTrader"
      ? "MetaTrader"
      : user.preferredPlatform === "Exness"
        ? "Exness"
        : "TradingView"
  );
  const [annotationMode, setAnnotationMode] = useState<ScreenshotAnalysisMode>(
    user.preferredAnalysisMode === "ict_only"
      ? "ict_only"
      : user.preferredAnalysisMode === "smc_only"
        ? "smc_only"
        : user.preferredAnalysisMode === "traditional"
          ? "traditional"
          : user.preferredAnalysisMode === "all_combined"
            ? "all_combined"
            : "ict_smc"
  );

  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>("image/png");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Analyzing chart & live market telemetry...");
  const [pendingUserTurn, setPendingUserTurn] = useState<{
    content: string;
    previewUrl?: string | null;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const maxRiskUsd = Number(((accountBalance * user.defaultRiskPct) / 100).toFixed(2));

  const readImageFile = (file: File) => {
    if (file.type && !file.type.startsWith("image/")) {
      setErrorMsg("Please select a PNG, JPG, or WEBP chart screenshot.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl.includes(",")) {
        setErrorMsg("Could not read image file.");
        return;
      }

      const supportedMime = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(dataUrl);
      if (supportedMime && file.size <= 180 * 1024) {
        const commaIdx = dataUrl.indexOf(",");
        setImageBase64(dataUrl.slice(commaIdx + 1));
        setImageMime(supportedMime[1].toLowerCase());
        setPreviewUrl(dataUrl);
        setErrorMsg(null);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxDim = 1120;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          const commaIdx = dataUrl.indexOf(",");
          setImageBase64(dataUrl.slice(commaIdx + 1));
          setImageMime(file.type || "image/png");
          setPreviewUrl(dataUrl);
          setErrorMsg(null);
          return;
        }
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL("image/jpeg", 0.82);
        const commaIdx = compressedUrl.indexOf(",");
        setImageBase64(compressedUrl.slice(commaIdx + 1));
        setImageMime("image/jpeg");
        setPreviewUrl(compressedUrl);
        setErrorMsg(null);
      };
      img.onerror = () => {
        setErrorMsg("Unsupported image format. Upload a PNG, JPG, or WEBP screenshot.");
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            readImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session?.turns.length, busy]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [prompt]);

  const clearImage = () => {
    setImageBase64(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  };

  const submitPrompt = async (customText?: string, forcedSymbol?: string, forcedTf?: string) => {
    if (busy) return;
    const text = (customText ?? prompt).trim();
    const sym = (forcedSymbol ?? symbolOverride).trim();
    const tf = forcedTf ?? timeframeOverride;

    if (!text && !imageBase64 && !sym) {
      setErrorMsg("Ask a market question, attach a chart screenshot, or enter a ticker.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);

    if (imageBase64) {
      const localPreview = previewUrl;
      setPendingUserTurn({
        content: text || `${sym || "Uploaded chart"} ${tf || ""}`.trim() || "Chart screenshot analysis",
        previewUrl: localPreview,
      });
      if (chartAnalysisStyle === "annotate") {
        setBusyLabel("Running Deep Chart Vision & Canvas Zone Annotation...");
        try {
          const { ok, status, data } = await fetchJsonWithWarmup("/api/screenshot/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: session?.id,
              saveToSession: true,
              userMessage: text || undefined,
              imageBase64,
              imageMimeType: imageMime,
              platform,
              analysisMode: annotationMode,
              symbol: sym || undefined,
              timeframe: tf || undefined,
              accountBalance,
              riskPct: user.defaultRiskPct,
            }),
            onWarmupRetry: (attempt, maxRetries) => {
              setBusyLabel(`Server waking up... retrying (${attempt}/${maxRetries})`);
            },
          });
          if (!ok) throw new Error(data.detail || `Annotation failed (HTTP ${status})`);
          if (data.session) {
            const updated: AgentSession = data.session;
            if (localPreview && updated.turns.length >= 2) {
              updated.turns[updated.turns.length - 2].previewUrl = localPreview;
              updated.turns[updated.turns.length - 1].previewUrl = localPreview;
            }
            onSessionUpdated(updated);
          }
          clearImage();
          if (!customText) setPrompt("");
          await onJournalChanged?.();
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        } finally {
          setPendingUserTurn(null);
          setBusy(false);
        }
        return;
      }

      setBusyLabel("Analyzing chart screenshot & live exchange candles...");
      const phaseTimer = window.setTimeout(() => {
        setBusyLabel("Calculating wallet-calibrated position sizing & execution steps...");
      }, 3200);
      try {
        const { ok, status, data } = await fetchJsonWithWarmup("/api/hybrid/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: session?.id,
            imageBase64,
            imageMimeType: imageMime,
            symbol: sym,
            timeframe: tf,
            message: text,
            accountBalance,
          }),
          onWarmupRetry: (attempt, maxRetries) => {
            setBusyLabel(`Server waking up... retrying (${attempt}/${maxRetries})`);
          },
        });
        if (!ok) throw new Error(data.detail || `Chart analysis failed (HTTP ${status})`);
        const updated: AgentSession = data.session;
        if (localPreview && updated?.turns?.length >= 2) {
          const userTurn = updated.turns[updated.turns.length - 2];
          if (userTurn.role === "user") userTurn.previewUrl = localPreview;
        }
        onSessionUpdated(updated);
        clearImage();
        if (!customText) setPrompt("");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        window.clearTimeout(phaseTimer);
        setPendingUserTurn(null);
        setBusy(false);
      }
      return;
    }

    const composedMessage = sym
      ? `${text || `Analyze ${sym} ${tf} and tell me whether to Buy, Sell, or Wait for my $${accountBalance.toFixed(2)} wallet.`} (${sym} ${tf})`
      : text;

    setPendingUserTurn({ content: composedMessage });
    setBusyLabel("Querying live market feeds, structure & wallet risk...");
    if (!customText) setPrompt("");

    try {
      const { ok, status, data } = await fetchJsonWithWarmup("/api/hybrid/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session?.id,
          message: composedMessage,
          accountBalance,
        }),
        onWarmupRetry: (attempt, maxRetries) => {
          setBusyLabel(`Server waking up... retrying (${attempt}/${maxRetries})`);
        },
      });
      if (!ok) throw new Error(data.detail || `Request failed (HTTP ${status})`);
      onSessionUpdated(data.session);
      if (data.wallet || data.liveReadiness) {
        await onWalletUpdated?.(data.wallet ?? null, data.liveReadiness ?? null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      if (!customText) setPrompt(text);
    } finally {
      setPendingUserTurn(null);
      setBusy(false);
    }
  };

  const turns = session?.turns ?? [];

  return (
    <div
      className="flex flex-col min-h-[calc(100dvh-5.5rem)]"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const f = e.dataTransfer.files?.[0];
        if (f) readImageFile(f);
      }}
    >
      {/* Wallet & Risk Context Ribbon */}
      <div className="max-w-4xl w-full mx-auto mb-3 sm:mb-4">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0E1014] px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-950 dark:text-white">
              <Wallet className="w-3.5 h-3.5 text-emerald-500" />
              Wallet: ${accountBalance.toFixed(2)}
            </span>
            <span className="text-neutral-500">·</span>
            <span className="text-neutral-600 dark:text-neutral-400">
              Risk ({user.defaultRiskPct}%):{" "}
              <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                ${maxRiskUsd.toFixed(2)}/trade
              </strong>
            </span>
            <span className="hidden sm:inline text-neutral-500">·</span>
            <span className="hidden sm:inline text-neutral-500">
              Venue: {user.preferredPlatform}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenPortfolio}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            Edit Capital / Risk →
          </button>
        </div>
      </div>

      {/* Unified Stream */}
      <div className="flex-1 max-w-4xl w-full mx-auto pb-8 space-y-6">
        {turns.length === 0 && !pendingUserTurn ? (
          <div className="pt-6 md:pt-10 pb-4 space-y-7">
            <div className="space-y-2.5 max-w-2xl">
              <div className="text-xs font-mono uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
                DPX Unified Signal Studio
              </div>
              <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-balance text-neutral-950 dark:text-white">
                Good to see you, {user.displayName.split(" ")[0]}. What chart are we sizing today?
              </h1>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Paste (<kbd className="font-mono text-xs px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-700">Ctrl+V</kbd>) or upload any chart screenshot for auto-annotations and signal briefs, or query live Crypto, Forex, Gold &amp; Equities—sized automatically to your{" "}
                <strong className="text-neutral-950 dark:text-white tabular-nums">
                  ${accountBalance.toFixed(2)}
                </strong>{" "}
                wallet.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setChartAnalysisStyle("annotate");
                  fileInputRef.current?.click();
                }}
                className="text-left p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] hover:border-emerald-500 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white">
                  <ScanSearch className="w-4 h-4 text-emerald-500" />
                  Annotate Chart Screenshot (PNG Export)
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Upload any TradingView, Exness, or MT5 chart to draw Order Blocks, FVGs, Liquidity &amp; SL/TP directly on Canvas.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setChartAnalysisStyle("hybrid");
                  fileInputRef.current?.click();
                }}
                className="text-left p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] hover:border-emerald-500 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white">
                  <ImagePlus className="w-4 h-4 text-emerald-500" />
                  Vision + Live Signal Brief
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Combine screenshot reading with live OHLCV telemetry and exact ${accountBalance.toFixed(2)} lot/unit sizing.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  submitPrompt(
                    `Scan top crypto pairs on 4H and tell me which setups look cleanest right now for my $${accountBalance.toFixed(2)} account.`
                  )
                }
                className="text-left p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] hover:border-emerald-500 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white">
                  <Radar className="w-4 h-4 text-emerald-500" />
                  Scan Crypto Signals (Live 4H)
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Rank BTC, ETH, SOL, BNB, XRP, AVAX, LINK &amp; DOGE by structure, momentum, and ATR stretch.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  submitPrompt(
                    `Analyze BTCUSDT 4h using ICT, SMC, and Quant confluence. Tell me Buy, Sell, or Wait and compute exact sizing for my $${accountBalance.toFixed(2)} wallet (${user.defaultRiskPct}% risk).`
                  )
                }
                className="text-left p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] hover:border-emerald-500 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                  Analyze BTCUSDT 4H for ${accountBalance.toFixed(2)} Wallet
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Full directional call, invalidation level, and step-by-step Bybit/Binance/MT5 execution plan.
                </p>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6 pt-2">
            {turns.map((turn) => (
              <div key={turn.id}>
                {turn.role === "user" ? (
                  <div className="flex justify-end">
                    <div className="max-w-[90%] sm:max-w-2xl min-w-0 break-words rounded-xl bg-neutral-100 dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 px-3.5 sm:px-4 py-3 text-sm text-neutral-950 dark:text-white space-y-2">
                      {(turn.previewUrl || turn.imageDataUrl) && (
                        <img
                          src={turn.previewUrl || turn.imageDataUrl}
                          alt="Uploaded chart screenshot"
                          className="max-h-56 rounded-lg border border-neutral-300 dark:border-neutral-700 object-contain bg-black"
                        />
                      )}
                      <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      <DpxLogo size="sm" compact />
                    </div>
                    <div className="flex-1 min-w-0 space-y-4">
                      {turn.toolsUsed && turn.toolsUsed.length > 0 && (
                        <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            Pipeline:
                          </span>
                          {turn.toolsUsed.map((tool, i) => (
                            <React.Fragment key={tool}>
                              {i > 0 && <span aria-hidden="true">·</span>}
                              <span>{tool}</span>
                            </React.Fragment>
                          ))}
                        </div>
                      )}

                      {turn.providerMeta && (
                        <div className="text-[11px] font-mono text-neutral-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>
                            Model:{" "}
                            <strong className="text-neutral-700 dark:text-neutral-300">
                              {turn.providerMeta.providerLabel}
                            </strong>{" "}
                            ({turn.providerMeta.model})
                          </span>
                          {turn.providerMeta.failoverNotes &&
                            turn.providerMeta.failoverNotes.length > 0 && (
                              <span className="text-amber-600 dark:text-amber-400">
                                · Failover: {turn.providerMeta.failoverNotes.join("; ")}
                              </span>
                            )}
                        </div>
                      )}

                      {(!turn.brief || turn.content !== turn.brief.summary) &&
                        !turn.screenshotReport && <MarkdownMessage content={turn.content} />}

                      {turn.screenshotReport && (
                        <AnnotatedScreenshotReportCard
                          report={turn.screenshotReport}
                          imageUrl={turn.previewUrl || turn.imageDataUrl}
                          accountBalance={accountBalance}
                          riskPct={user.defaultRiskPct}
                          onJournalChanged={onJournalChanged}
                          onAddToSignal={onAddToSignal}
                        />
                      )}

                      {turn.scanResults && turn.scanResults.length > 0 && (
                        <WatchlistScanTable
                          items={turn.scanResults}
                          onAnalyzeSymbol={(sym, tf) =>
                            submitPrompt(
                              `Analyze ${sym} ${tf} for my $${accountBalance.toFixed(2)} wallet (${user.defaultRiskPct}% risk). Tell me whether to Buy, Sell, or Wait and why.`,
                              sym,
                              tf
                            )
                          }
                        />
                      )}

                      {turn.brief && (
                        <HybridBriefCard
                          brief={turn.brief}
                          quant={turn.quant}
                          htfQuant={turn.htfQuant}
                          accountBalance={accountBalance}
                          onLogToJournal={onLogToJournal}
                          onAddToSignal={onAddToSignal}
                        />
                      )}

                      {!turn.brief && turn.quant && <MarketPriceChart quant={turn.quant} />}

                      {turn.walletUpdate && (
                        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-neutral-950 dark:text-white">
                              Wallet Updated ({turn.walletUpdate.transaction.type.toUpperCase()})
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                turn.walletUpdate.liveReadiness.verdict === "READY_FOR_SMALL_LIVE"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : turn.walletUpdate.liveReadiness.verdict === "CAUTION"
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {turn.walletUpdate.liveReadiness.verdict.replace(/_/g, " ")} ·{" "}
                              {turn.walletUpdate.liveReadiness.score}/100
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono tabular-nums">
                            <div>
                              <div className="text-[11px] text-neutral-500">Change</div>
                              <div
                                className={`font-semibold ${
                                  turn.walletUpdate.transaction.amountUsd >= 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-rose-600 dark:text-rose-400"
                                }`}
                              >
                                {turn.walletUpdate.transaction.amountUsd >= 0 ? "+" : "-"}$
                                {Math.abs(turn.walletUpdate.transaction.amountUsd).toFixed(2)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-neutral-500">Balance</div>
                              <div className="font-semibold text-neutral-950 dark:text-white">
                                ${turn.walletUpdate.transaction.balanceBefore.toFixed(2)} → $
                                {turn.walletUpdate.wallet.balance.toFixed(2)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-neutral-500">Net P&amp;L</div>
                              <div
                                className={`font-semibold ${
                                  turn.walletUpdate.wallet.netPnlUsd >= 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-rose-600 dark:text-rose-400"
                                }`}
                              >
                                {turn.walletUpdate.wallet.netPnlUsd >= 0 ? "+" : "-"}$
                                {Math.abs(turn.walletUpdate.wallet.netPnlUsd).toFixed(2)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-neutral-500">Max DD</div>
                              <div className="font-semibold text-neutral-950 dark:text-white">
                                {turn.walletUpdate.wallet.maxDrawdownPct}%
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {turn.backtest && (
                        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-neutral-950 dark:text-white">
                              Backtest: {turn.backtest.symbol} · {turn.backtest.timeframe.toUpperCase()} ·{" "}
                              {turn.backtest.strategy}
                            </span>
                            <span className="font-mono tabular-nums text-neutral-500">
                              Return {(turn.backtest.metrics.total_return * 100).toFixed(2)}% · PF{" "}
                              {turn.backtest.metrics.profit_factor ?? "—"} · Win{" "}
                              {(turn.backtest.metrics.win_rate * 100).toFixed(1)}%
                            </span>
                          </div>
                          <EquityCurveChart curve={turn.backtest.equity_curve} />
                        </div>
                      )}

                      {turn.sources && turn.sources.length > 0 && (
                        <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-neutral-500">
                          <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                            Sources:
                          </span>
                          {turn.sources.map((src) => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline max-w-[240px] truncate"
                            >
                              <span className="truncate">{src.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {busy && pendingUserTurn && (
              <div className="flex justify-end">
                <div className="max-w-[90%] sm:max-w-2xl min-w-0 break-words rounded-xl bg-neutral-100 dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 px-3.5 sm:px-4 py-3 text-sm text-neutral-950 dark:text-white space-y-2">
                  {pendingUserTurn.previewUrl && (
                    <img
                      src={pendingUserTurn.previewUrl}
                      alt="Uploaded chart screenshot"
                      className="max-h-56 rounded-lg border border-neutral-300 dark:border-neutral-700 object-contain bg-black"
                    />
                  )}
                  <div className="whitespace-pre-wrap leading-relaxed">{pendingUserTurn.content}</div>
                </div>
              </div>
            )}

            {busy && (
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
                <div className="text-sm text-neutral-600 dark:text-neutral-400 py-1">{busyLabel}</div>
              </div>
            )}
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Unified Bottom Prompt & Screenshot Composer */}
      <div className="sticky bottom-2 sm:bottom-3 z-20 max-w-4xl w-full mx-auto">
        {errorMsg && (
          <div className="mb-2 px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="p-1 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPrompt();
          }}
          className={`rounded-xl border bg-white/95 dark:bg-[#0E1014]/95 backdrop-blur transition ${
            dragActive
              ? "border-emerald-500 ring-2 ring-emerald-500/25"
              : "border-neutral-300 dark:border-neutral-800"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) readImageFile(f);
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) readImageFile(f);
            }}
          />

          {previewUrl && (
            <div className="px-3.5 pt-3 pb-2.5 border-b border-neutral-200 dark:border-neutral-800 space-y-2.5">
              <div className="flex items-center gap-3">
                <img
                  src={previewUrl}
                  alt="Attached chart screenshot"
                  className="h-14 w-auto rounded-md border border-neutral-300 dark:border-neutral-700 object-contain bg-black"
                />
                <div className="flex-1 min-w-0 text-xs">
                  <div className="font-semibold text-neutral-950 dark:text-white truncate">
                    Chart Attached (
                    {imageBase64 ? `${Math.round((imageBase64.length * 0.75) / 1024)} KB` : "ready"})
                  </div>
                  <div className="text-neutral-500">
                    Choose Hybrid Signal Brief or Deep Chart Annotation below
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearImage}
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-500 cursor-pointer"
                  aria-label="Remove attached image"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 p-0.5 bg-neutral-100 dark:bg-black">
                  <button
                    type="button"
                    onClick={() => setChartAnalysisStyle("hybrid")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      chartAnalysisStyle === "hybrid"
                        ? "bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-xs"
                        : "text-neutral-500"
                    }`}
                  >
                    Hybrid Signal Brief
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartAnalysisStyle("annotate")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      chartAnalysisStyle === "annotate"
                        ? "bg-emerald-500 text-black"
                        : "text-neutral-500"
                    }`}
                  >
                    Deep Chart Annotation
                  </button>
                </div>

                {chartAnalysisStyle === "annotate" && (
                  <>
                    <select
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value as ChartPlatform)}
                      className="px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black text-[11px] font-medium"
                    >
                      {PLATFORMS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <select
                      value={annotationMode}
                      onChange={(e) => setAnnotationMode(e.target.value as ScreenshotAnalysisMode)}
                      className="px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black text-[11px] font-medium"
                    >
                      {ANNOTATION_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="px-3 sm:px-4 pt-2.5 pb-1.5">
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitPrompt();
                }
              }}
              placeholder="Ask about any ticker, paste a screenshot (Ctrl+V), scan crypto/stocks, or log a trade P&L..."
              className="w-full resize-none bg-transparent text-sm sm:text-[15px] text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none leading-relaxed"
            />
          </div>

          <div className="px-2.5 sm:px-3 pb-2.5 flex items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4 text-emerald-500" />
                <span>Chart</span>
              </button>

              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 text-neutral-500" />
                <span>Capture</span>
              </button>

              <input
                type="text"
                value={symbolOverride}
                onChange={(e) => setSymbolOverride(e.target.value)}
                placeholder="Ticker"
                aria-label="Optional ticker symbol"
                className="w-20 sm:w-28 min-h-[40px] px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black text-sm sm:text-xs font-mono text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
              />

              <select
                value={timeframeOverride}
                onChange={(e) => setTimeframeOverride(e.target.value)}
                aria-label="Timeframe"
                className="min-h-[40px] px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black text-sm sm:text-xs font-mono text-neutral-900 dark:text-white focus:outline-none focus:border-emerald-500"
              >
                {TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={busy || (!prompt.trim() && !imageBase64 && !symbolOverride.trim())}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0 transition"
              aria-label="Send message"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
