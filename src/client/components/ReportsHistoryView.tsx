import React, { useEffect, useState } from "react";
import { FileSearch, Image as ImageIcon, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { HistoricalAnalysisReport } from "../types";

export const ReportsHistoryView: React.FC = () => {
  const [reports, setReports] = useState<HistoricalAnalysisReport[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [filterKind, setFilterKind] = useState<"all" | "ict_market" | "screenshot">("all");
  const [searchSymbol, setSearchSymbol] = useState("");
  const [loading, setLoading] = useState(true);

  const loadReports = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterKind !== "all") params.set("kind", filterKind);
      if (searchSymbol.trim()) params.set("symbol", searchSymbol.trim());
      const { ok, data } = await fetchJsonWithWarmup(`/api/reports?${params.toString()}`);
      if (ok && Array.isArray(data.reports)) {
        setReports(data.reports);
        if (data.reports.length > 0) {
          setSelectedId((prev) =>
            data.reports.some((r: HistoricalAnalysisReport) => r.id === prev) ? prev : data.reports[0].id
          );
        } else {
          setSelectedId("");
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports();
  }, [filterKind]);

  const handleDelete = async (id: string) => {
    const { ok } = await fetchJsonWithWarmup(`/api/reports/${id}`, { method: "DELETE" });
    if (ok) {
      setReports((prev) => prev.filter((r) => r.id !== id));
      if (selectedId === id) setSelectedId("");
    }
  };

  const selected = reports.find((r) => r.id === selectedId) ?? reports[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
            Historical Analysis Reports
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Persistent archive of ICT market studies and uploaded chart screenshot audits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={searchSymbol}
            onChange={(e) => setSearchSymbol(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void loadReports()}
            placeholder="Filter symbol..."
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono w-36"
          />
          <select
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value as "all" | "ict_market" | "screenshot")}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
          >
            <option value="all">All Reports</option>
            <option value="ict_market">ICT Market Analysis</option>
            <option value="screenshot">Screenshot Audits</option>
          </select>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading && reports.length === 0 ? (
        <div className="p-10 flex items-center justify-center text-xs text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading historical reports...
        </div>
      ) : reports.length === 0 ? (
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-10 text-center space-y-2">
          <FileSearch className="w-7 h-7 mx-auto text-neutral-400" />
          <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
            No saved analysis reports yet
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            Run an analysis inside DPX Signal Studio or ICT Market &amp; Signals to archive reports automatically here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] divide-y divide-neutral-200 dark:divide-neutral-800 overflow-hidden max-h-[640px] overflow-y-auto">
            {reports.map((r) => {
              const isSelected = selected?.id === r.id;
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={`p-3.5 cursor-pointer transition flex items-start justify-between gap-2 ${
                    isSelected
                      ? "bg-emerald-50/60 dark:bg-emerald-950/25"
                      : "hover:bg-neutral-50 dark:hover:bg-neutral-800/30"
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold font-mono text-neutral-900 dark:text-neutral-100">
                        {r.symbol} · {r.timeframe.toUpperCase()}
                      </span>
                      <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                        {r.kind === "screenshot" ? `Screenshot (${r.platform || "Chart"})` : "ICT Live"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                      <span
                        className={`font-semibold ${
                          r.action === "BUY"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : r.action === "SELL"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {r.action}
                      </span>
                      <span className="text-neutral-500">· {r.direction}</span>
                      <span className="text-neutral-500">· Conf {r.confidenceScore}%</span>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2">
                      {r.summary}
                    </p>
                    <div className="text-[10px] font-mono text-neutral-400">
                      {r.createdAt.slice(0, 16).replace("T", " ")} UTC
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(r.id);
                    }}
                    aria-label={`Delete report ${r.symbol}`}
                    className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-neutral-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-4">
            {selected && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                  <div>
                    <div className="text-base font-bold font-mono text-neutral-900 dark:text-neutral-100">
                      {selected.symbol} · {selected.timeframe.toUpperCase()}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      {selected.kind === "screenshot"
                        ? `Screenshot Analysis (${selected.platform || "Auto"} · ${(selected.analysisMode || "combined").toUpperCase()})`
                        : "12-Step ICT Live Market Analysis"}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div
                      className={`text-sm font-bold ${
                        selected.action === "BUY"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : selected.action === "SELL"
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {selected.action} · {selected.direction}
                    </div>
                    <div className="text-xs text-neutral-500">Confidence {selected.confidenceScore}%</div>
                  </div>
                </div>

                {selected.imageDataUrl && (
                  <div className="rounded-lg overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-950">
                    <div className="px-3 py-1.5 text-[11px] text-neutral-400 flex items-center gap-1.5 border-b border-neutral-800">
                      <ImageIcon className="w-3.5 h-3.5" /> Captured Screenshot Reference
                    </div>
                    <img
                      src={selected.imageDataUrl}
                      alt={`${selected.symbol} chart snapshot`}
                      className="w-full max-h-72 object-contain mx-auto"
                    />
                  </div>
                )}

                <div className="text-xs space-y-3">
                  <div>
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200 mb-1">
                      Summary
                    </div>
                    <p className="text-neutral-600 dark:text-neutral-400">{selected.summary}</p>
                  </div>

                  {selected.payload?.setup && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] text-neutral-500">Entry Zone</div>
                        <div className="font-semibold">
                          {selected.payload.setup.entryZone?.low} – {selected.payload.setup.entryZone?.high}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-neutral-500">Stop Loss</div>
                        <div className="font-semibold text-rose-600 dark:text-rose-400">
                          {selected.payload.setup.stopLoss ?? "N/A"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-neutral-500">TP1 / TP2</div>
                        <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {selected.payload.setup.takeProfit1 ?? "—"} / {selected.payload.setup.takeProfit2 ?? "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-neutral-500">Sizing</div>
                        <div className="font-semibold">
                          {selected.payload.setup.positionSizing?.recommendedLotsOrUnitsText ?? "No Trade"}
                        </div>
                      </div>
                    </div>
                  )}

                  {Array.isArray(selected.payload?.sequenceSteps) && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                        12-Step Sequence Snapshot
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {selected.payload.sequenceSteps.slice(0, 8).map((st: any) => (
                          <div
                            key={st.step}
                            className="p-2 rounded border border-neutral-200 dark:border-neutral-800 text-[11px]"
                          >
                            <span className="font-semibold">
                              {st.step}. {st.title}:
                            </span>{" "}
                            <span className="text-neutral-600 dark:text-neutral-400">{st.finding}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selected.kind === "screenshot" && selected.payload?.bullishScenario && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-0.5">
                          Bullish Scenario
                        </div>
                        <p className="text-neutral-600 dark:text-neutral-300">
                          {selected.payload.bullishScenario}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/15">
                        <div className="font-semibold text-rose-700 dark:text-rose-400 mb-0.5">
                          Bearish Scenario
                        </div>
                        <p className="text-neutral-600 dark:text-neutral-300">
                          {selected.payload.bearishScenario}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
