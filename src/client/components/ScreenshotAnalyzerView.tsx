import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  BookmarkPlus,
  Camera,
  Download,
  Eye,
  Loader2,
  Radio,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import {
  ChartPlatform,
  ScreenshotAnalysisMode,
  ScreenshotAnalysisReport,
  VisualAnnotation,
} from "../types";

interface ScreenshotAnalyzerViewProps {
  accountBalance: number;
  onJournalLogged?: () => Promise<void> | void;
}

const PLATFORMS: ChartPlatform[] = ["TradingView", "Exness", "MetaTrader", "Mobile", "Auto"];
const MODES: Array<{ id: ScreenshotAnalysisMode; label: string }> = [
  { id: "ict_smc", label: "ICT + SMC Combined" },
  { id: "ict_only", label: "ICT Only" },
  { id: "smc_only", label: "SMC Only" },
  { id: "traditional", label: "Traditional TA" },
  { id: "all_combined", label: "All Strategies Combined" },
];
const TIMEFRAMES = ["5m", "15m", "30m", "1h", "4h", "1d", "1w", "1M"];

function colorForAnnotation(a: VisualAnnotation): string {
  if (a.category === "sl_tp") return a.label.toLowerCase().includes("stop") ? "#ef4444" : "#10b981";
  if (a.category === "entry_zone") return "#38bdf8";
  if (a.category === "supply_demand") return a.direction === "bearish" ? "#fb7185" : "#22c55e";
  if (a.category === "fvg") return a.direction === "bearish" ? "#f43f5e" : "#14b8a6";
  if (a.category === "order_block") return a.direction === "bearish" ? "#ef4444" : "#10b981";
  if (a.category === "liquidity_pool") return "#f59e0b";
  if (a.category === "premium_discount") return "#818cf8";
  return "#94a3b8";
}

export const ScreenshotAnalyzerView: React.FC<ScreenshotAnalyzerViewProps> = ({
  accountBalance,
  onJournalLogged,
}) => {
  const [platform, setPlatform] = useState<ChartPlatform>("TradingView");
  const [analysisMode, setAnalysisMode] = useState<ScreenshotAnalysisMode>("ict_smc");
  const [symbol, setSymbol] = useState("");
  const [timeframe, setTimeframe] = useState("");
  const [visibleScaleHint, setVisibleScaleHint] = useState("");
  const [contextNote, setContextNote] = useState("");

  const [imageBase64, setImageBase64] = useState<string>("");
  const [imageMimeType, setImageMimeType] = useState<string>("image/png");
  const [previewUrl, setPreviewUrl] = useState<string>("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ScreenshotAnalysisReport | null>(null);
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const loadImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx > 0) {
        const header = dataUrl.slice(0, commaIdx);
        const mimeMatch = header.match(/data:([^;]+);base64/);
        setImageMimeType(mimeMatch ? mimeMatch[1] : file.type || "image/png");
        setImageBase64(dataUrl.slice(commaIdx + 1));
        setPreviewUrl(dataUrl);
        setReport(null);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  // Support Ctrl+V clipboard screenshot paste directly onto the page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const f = items[i].getAsFile();
          if (f) {
            loadImageFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const visibleAnnotations = useMemo(
    () => (report?.visualAnnotations ?? []).filter((a) => enabledCategories[a.category] !== false),
    [report, enabledCategories]
  );

  // Render uploaded screenshot + vector annotations onto HTML5 Canvas for inspection & PNG download
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !previewUrl) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const targetW = Math.min(1400, Math.max(800, img.naturalWidth || 1000));
      const scale = targetW / (img.naturalWidth || 1000);
      const targetH = Math.round((img.naturalHeight || 560) * scale);
      canvas.width = targetW;
      canvas.height = targetH;

      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      if (visibleAnnotations.length > 0) {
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
            ctx.fillStyle = `${color}28`;
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.fillRect(left, top, w, h);
            ctx.strokeRect(left, top, w, h);

            const tag = `${a.label}${a.priceText ? ` (${a.priceText})` : ""}`;
            ctx.font = "bold 12px ui-monospace, monospace";
            const textW = ctx.measureText(tag).width + 10;
            ctx.fillStyle = "rgba(11, 15, 23, 0.86)";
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
            ctx.fillStyle = "rgba(11, 15, 23, 0.86)";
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
            ctx.fillStyle = "rgba(11, 15, 23, 0.88)";
            ctx.fillRect(x1 + 8, Math.max(0, y1 - 10), textW, 18);
            ctx.fillStyle = "#f8fafc";
            ctx.fillText(tag, x1 + 13, Math.max(12, y1 + 3));
          }
          ctx.restore();
        }

        // Verification footer stamp inside exported chart
        if (report) {
          const stamp = `${report.instrument} ${report.timeframe.toUpperCase()} · ${report.platform} · ${
            report.priceVerificationMode === "verified_ohlcv_fused"
              ? "Verified Live OHLCV + Vision"
              : "Visually Estimated Levels"
          }`;
          ctx.save();
          ctx.font = "11px ui-monospace, monospace";
          const sw = ctx.measureText(stamp).width + 14;
          ctx.fillStyle = "rgba(11, 15, 23, 0.85)";
          ctx.fillRect(10, targetH - 26, sw, 20);
          ctx.fillStyle = "#e2e8f0";
          ctx.fillText(stamp, 17, targetH - 12);
          ctx.restore();
        }
      }
    };
    img.src = previewUrl;
  }, [previewUrl, visibleAnnotations, report]);

  const handleAnalyze = async () => {
    if (!imageBase64) {
      setError("Upload or paste a chart screenshot first.");
      return;
    }
    setLoading(true);
    setError(null);
    setLoggedNote(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/screenshot/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          imageMimeType,
          platform,
          analysisMode,
          symbol: symbol.trim() || undefined,
          timeframe: timeframe || undefined,
          visibleScaleHint: visibleScaleHint.trim() || undefined,
          contextNote: contextNote.trim() || undefined,
          accountBalance,
        }),
      });
      if (!ok) throw new Error(data.detail || "Screenshot analysis failed");
      setReport(data as ScreenshotAnalysisReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadAnnotated = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `annotated_${(report?.instrument || "chart").replace(/[^a-zA-Z0-9]/g, "_")}_${Date.now()}.png`;
    a.click();
  };

  const handleLogSetup = async () => {
    if (!report) return;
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
              ? `TP1 ${s.takeProfit1}${s.takeProfit2 !== null ? ` / TP2 ${s.takeProfit2}` : ""}`
              : "N/A",
          holdingPeriod: `Screenshot (${report.platform} · ${report.analysisMode.toUpperCase()})`,
          riskUsd: s.positionSizing?.riskUsd ?? Number((accountBalance * 0.01).toFixed(2)),
          outcome: "OPEN",
          pnlPct: 0,
          notes: `${report.priceVerificationNote} | ${report.marketBehavior.slice(0, 220)}`,
        }),
      });
      if (!ok) throw new Error(data.detail || "Failed to log screenshot setup");
      setLoggedNote("Logged to Paper Journal.");
      if (onJournalLogged) await onJournalLogged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLogging(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls & Upload Panel */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Chart Screenshot Analyzer &amp; Auto-Annotation Studio
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload screenshots from TradingView, Exness, MetaTrader, or Mobile. Distinguishes strictly between visually estimated levels and verified live OHLCV market data.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Chart Platform
            </label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as ChartPlatform)}
              className="w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Analysis Mode
            </label>
            <select
              value={analysisMode}
              onChange={(e) => setAnalysisMode(e.target.value as ScreenshotAnalysisMode)}
              className="w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            >
              {MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Instrument (Recommended)
            </label>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="e.g. XAUUSD, BTCUSDT, EURUSD"
              className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Timeframe (Recommended)
            </label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
            >
              <option value="">Auto-detect</option>
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Visible Price Scale Hint
            </label>
            <input
              type="text"
              value={visibleScaleHint}
              onChange={(e) => setVisibleScaleHint(e.target.value)}
              placeholder="e.g. 2630 - 2685"
              className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-7">
            <input
              type="text"
              value={contextNote}
              onChange={(e) => setContextNote(e.target.value)}
              placeholder="Optional chart context (e.g. Looking for NY Kill Zone continuation after Asian low sweep)..."
              className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
            />
          </div>
          <div className="lg:col-span-5 flex flex-wrap items-center gap-2 justify-end">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) loadImageFile(f);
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
                if (f) loadImageFile(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Screenshot
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Capture
            </button>
            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={loading || !imageBase64}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
              {loading ? "Analyzing Chart..." : "Analyze Screenshot"}
            </button>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Drop Zone / Annotated Canvas + Report */}
      {!previewUrl ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith("image/")) loadImageFile(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-[#111722] p-12 text-center cursor-pointer hover:border-sky-500 transition space-y-2"
        >
          <Upload className="w-8 h-8 mx-auto text-slate-400" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Drop, upload, or paste (Ctrl+V) a TradingView, Exness, MetaTrader, or mobile chart screenshot
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
            For the highest accuracy, include the visible right-hand price scale and choose the instrument + timeframe above so live market prices can cross-verify visual levels.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Annotated Chart Canvas */}
          <div className="lg:col-span-6 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {report ? `Annotated Chart (${visibleAnnotations.length} overlays)` : "Screenshot Preview Ready"}
              </div>
              <button
                type="button"
                onClick={handleDownloadAnnotated}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 text-white dark:bg-sky-600 text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Annotated PNG
              </button>
            </div>

            {report && (
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0F17]/60 flex flex-wrap gap-1.5">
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
                      className={`min-h-[28px] px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                        active
                          ? "border-slate-900 bg-slate-900 text-white dark:border-sky-500/60 dark:bg-sky-500/20 dark:text-sky-300"
                          : "border-slate-200 dark:border-slate-800 text-slate-500"
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="p-3 bg-slate-950 flex justify-center">
              <canvas ref={canvasRef} className="max-w-full h-auto rounded" />
            </div>
          </div>

          {/* Right: 11-Point Professional Screenshot Report */}
          <div className="lg:col-span-6 space-y-4">
            {!report ? (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-6 text-center space-y-2">
                <ScanSearch className="w-7 h-7 mx-auto text-sky-500" />
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Screenshot loaded — click &ldquo;Analyze Screenshot&rdquo;
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your vision AI + live OHLCV cross-verification engine will produce an 11-point breakdown and annotated downloadable chart.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-5 space-y-4 text-xs">
                {/* Price Verification Banner */}
                <div
                  className={`p-3 rounded-lg border flex items-start gap-2 ${
                    report.priceVerificationMode === "verified_ohlcv_fused"
                      ? "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200"
                      : "border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200"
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
                          : "Visually Estimated Price Levels Only"}
                    </div>
                    <p className="mt-0.5 opacity-90">{report.priceVerificationNote}</p>
                    {report.clarityWarning && (
                      <p className="mt-1 font-medium text-rose-700 dark:text-rose-300">
                        Clarity Warning: {report.clarityWarning}
                      </p>
                    )}
                  </div>
                </div>

                {/* Stale Screenshot / Live Feed Discrepancy Warning */}
                {report.feedDiscrepancies?.hasDiscrepancy && (
                  <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 text-rose-900 dark:text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        Screenshot vs Live Feed Discrepancy Detected
                        {report.feedDiscrepancies.priceDriftPct !== null
                          ? ` (${report.feedDiscrepancies.priceDriftPct}% drift)`
                          : ""}
                      </div>
                      <p>{report.feedDiscrepancies.staleScreenshotWarning}</p>
                      <p className="text-[11px] opacity-80">
                        {report.feedDiscrepancies.timestampComparison}
                      </p>
                    </div>
                  </div>
                )}

                {/* Beginner Plain-English Summary */}
                {report.beginnerSummary && (
                  <div className="p-3 rounded-lg border border-sky-200 dark:border-sky-900/50 bg-sky-50/50 dark:bg-sky-950/15 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                      <BookOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      {report.beginnerSummary.headline}
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">
                      <strong>What You See:</strong> {report.beginnerSummary.whatYouSee}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      <strong>What To Do:</strong> {report.beginnerSummary.whatToDo}
                    </p>
                  </div>
                )}

                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100">
                      {report.instrument} · {report.timeframe.toUpperCase()} ({report.platform})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Mode: {report.analysisMode.toUpperCase()} · Scale: {report.visibleScaleDetected} · Engine:{" "}
                      {report.providerMeta.providerLabel}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Direction: {report.overallDirection}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Setup: {report.setup.action} ({report.setup.confidenceScore}%)
                    </div>
                  </div>
                </div>

                {/* 4 Explicit Cross-Analysis Observation Buckets */}
                {(report.screenshotObservations?.length ||
                  report.liveMarketObservations?.length ||
                  report.aiInterpretations?.length ||
                  report.unverifiedAssumptions?.length) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        <Eye className="w-3.5 h-3.5 text-sky-500" />
                        Screenshot Observations
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                        {(report.screenshotObservations ?? []).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        <Radio className="w-3.5 h-3.5 text-emerald-500" />
                        Live Market Observations
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                        {(report.liveMarketObservations ?? []).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                        AI Interpretations
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                        {(report.aiInterpretations ?? []).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-amber-200 dark:border-amber-900/50 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                        Unverified Assumptions
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                        {(report.unverifiedAssumptions ?? []).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* 1 & 2: Current Behavior & Direction */}
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    1–2. Market Behavior &amp; Candlesticks
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {report.marketBehavior}
                  </p>
                  {report.candlestickFormations.length > 0 && (
                    <div className="text-[11px] text-slate-500">
                      Formations: {report.candlestickFormations.join(" · ")}
                    </div>
                  )}
                </div>

                {/* 3: Identified ICT + SMC Concepts */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      3. Identified ICT &amp; SMC Concepts
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                      {report.identifiedIctConcepts.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                      {(report.identifiedSmcConcepts ?? []).map((c, i) => (
                        <li key={`smc-${i}`} className="text-sky-700 dark:text-sky-300">
                          SMC: {c}
                        </li>
                      ))}
                      {report.identifiedIctConcepts.length === 0 &&
                        !(report.identifiedSmcConcepts?.length) && <li>No clear ICT/SMC evidence visible.</li>}
                    </ul>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Traditional Signals &amp; Reversal Zones
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                      {report.traditionalSignals.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                      {report.potentialReversalAreas.map((r, i) => (
                        <li key={`rev-${i}`}>Reversal area: {r}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* 4–7: Liquidity, Order Blocks, Supply/Demand, FVGs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      4. Liquidity Levels
                    </div>
                    {report.liquidityLevels.map((l, i) => (
                      <div key={i} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                        <span className="font-mono font-semibold">{l.label}: {l.priceText}</span>{" "}
                        <span className="text-[10px] text-slate-500">
                          [{l.origin === "verified_ohlc" ? "Verified OHLC" : "Visually Est."}]
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      5. Order Blocks, Supply/Demand &amp; 6. FVGs
                    </div>
                    {[
                      ...report.orderBlocks,
                      ...(report.supplyDemandZones ?? []),
                      ...report.fairValueGaps,
                    ].map((l, i) => (
                      <div key={i} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                        <span className="font-mono font-semibold">{l.label}: {l.priceText}</span>{" "}
                        <span className="text-[10px] text-slate-500">
                          [{l.origin === "verified_ohlc" ? "Verified OHLC" : "Visually Est."}]
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {report.supportAndResistance.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      7. Support &amp; Resistance · Premium/Discount
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{report.premiumDiscountSummary}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {report.supportAndResistance.map((sr, i) => (
                        <span
                          key={i}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-800 font-mono text-[11px]"
                        >
                          {sr.label}: {sr.priceText}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* 8–10: Bullish & Bearish Scenarios + Invalidations */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-1">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                      8. Bullish Scenario
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{report.bullishScenario}</p>
                    <div className="text-[11px] text-slate-500 pt-1">
                      <strong>Invalidation:</strong> {report.bullishInvalidation}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/15 space-y-1">
                    <div className="font-semibold text-rose-700 dark:text-rose-400">
                      9–10. Bearish Scenario
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{report.bearishScenario}</p>
                    <div className="text-[11px] text-slate-500 pt-1">
                      <strong>Invalidation:</strong> {report.bearishInvalidation}
                    </div>
                  </div>
                </div>

                {/* 11: Setup Outcome */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      11. Trade Setup Verdict: {report.setup.action} ({report.setup.setupType})
                    </div>
                    <div className="flex items-center gap-2">
                      {loggedNote && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          {loggedNote}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleLogSetup()}
                        disabled={logging}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 text-white dark:bg-sky-600 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        Log to Journal
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-[11px]">
                    <div>Entry: {report.setup.entryZone.low} – {report.setup.entryZone.high}</div>
                    <div>SL: {report.setup.stopLoss ?? "N/A"}</div>
                    <div>TP1/TP2: {report.setup.takeProfit1 ?? "—"} / {report.setup.takeProfit2 ?? "—"}</div>
                    <div>Size: {report.setup.positionSizing?.recommendedLotsOrUnitsText ?? "N/A"}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
