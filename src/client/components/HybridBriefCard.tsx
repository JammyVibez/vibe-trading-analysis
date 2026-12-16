import React, { useState } from "react";
import { BookmarkCheck, BookmarkPlus, Radio } from "lucide-react";
import { AdminSignalDraft, buildSignalDraftFromBrief } from "../signalExtractor";
import { AnnotatedChartResult, ConfluenceReport, HybridBrief, IctAnalysisReport } from "../types";
import { FundamentalContextSection, VerifiedAnnotatedMarketChart } from "./AnnotatedChartPanel";
import { MarketPriceChart } from "./PriceChart";

interface HybridBriefCardProps {
  brief: HybridBrief;
  quant?: ConfluenceReport;
  htfQuant?: ConfluenceReport;
  annotatedChart?: AnnotatedChartResult | null;
  ictReport?: IctAnalysisReport | null;
  accountBalance: number;
  onLogToJournal: (brief: HybridBrief, quant?: ConfluenceReport) => Promise<void>;
  onAddToSignal?: (draft: AdminSignalDraft) => void;
}

function biasTextColor(bias: string): string {
  if (bias === "Bullish") return "text-emerald-600 dark:text-emerald-400";
  if (bias === "Bearish") return "text-rose-600 dark:text-rose-400";
  return "text-amber-600 dark:text-amber-400";
}

function actionBannerStyle(action: HybridBrief["suggestedAction"]): string {
  if (action === "Buy") {
    return "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/70";
  }
  if (action === "Sell") {
    return "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/70";
  }
  return "bg-amber-50/80 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60";
}

export const HybridBriefCard: React.FC<HybridBriefCardProps> = ({
  brief,
  quant,
  htfQuant,
  annotatedChart,
  ictReport,
  accountBalance,
  onLogToJournal,
  onAddToSignal,
}) => {
  const [logging, setLogging] = useState(false);
  const [logged, setLogged] = useState(false);
  const [platformTab, setPlatformTab] = useState<"mt5" | "bybit" | "exness" | "other">("mt5");

  const handleLog = async () => {
    if (logging || logged) return;
    setLogging(true);
    try {
      await onLogToJournal(brief, quant);
      setLogged(true);
    } finally {
      setLogging(false);
    }
  };

  const maxRiskUsd = (accountBalance * 0.01).toFixed(2);

  return (
    <div className="border border-neutral-200 dark:border-dpx-border rounded-2xl bg-white dark:bg-dpx-card overflow-hidden divide-y divide-neutral-200 dark:divide-dpx-border">
      {/* Verdict Header */}
      <div className={`px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b ${actionBannerStyle(brief.suggestedAction)}`}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-400">
            <span className="font-mono font-semibold text-neutral-950 dark:text-neutral-100">
              {brief.symbolAndTimeframe}
            </span>
            <span>·</span>
            <span>Combined Bias: <strong className={biasTextColor(brief.combinedBias)}>{brief.combinedBias}</strong></span>
            <span>·</span>
            <span>Directional: <strong className="font-mono text-neutral-950 dark:text-neutral-100">{brief.qualification ? `${brief.qualification.directionalConfidence}%` : brief.confidence}</strong></span>
            {brief.qualification && (
              <>
                <span>·</span>
                <span>Setup Quality: <strong className="font-mono text-neutral-950 dark:text-neutral-100">{brief.qualification.setupQuality}%</strong></span>
                <span>·</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                    brief.qualification.finalStatus === "QUALIFIED"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : brief.qualification.finalStatus === "AWAITING_CONFIRMATION"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {brief.qualification.finalStatus}
                </span>
              </>
            )}
            <span>·</span>
            <span>R:R <strong className="font-mono tabular-nums text-neutral-950 dark:text-neutral-100">{brief.riskRewardCheck.ratio}</strong></span>
          </div>
          <div className="flex items-baseline gap-3">
            <span className="text-xs uppercase tracking-wider text-neutral-500 dark:text-neutral-400 font-semibold">
              Suggested Action
            </span>
            <span
              className={`text-2xl font-bold tracking-tight ${
                brief.suggestedAction === "Buy"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : brief.suggestedAction === "Sell"
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-amber-700 dark:text-amber-400"
              }`}
            >
              {brief.suggestedAction}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAddToSignal && (
            <button
              type="button"
              onClick={() => {
                const draft = buildSignalDraftFromBrief(brief, quant);
                if (annotatedChart?.svgDataUrl) {
                  draft.chartImageUrl = annotatedChart.svgDataUrl;
                }
                onAddToSignal(draft);
              }}
              className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-dpx-teal text-black hover:opacity-90 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              Add to Signal
            </button>
          )}
          <button
            type="button"
            onClick={handleLog}
            disabled={logging || logged}
            className={`min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 cursor-pointer ${
              logged
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-white dark:bg-dpx-elevated text-neutral-900 dark:text-neutral-100 border-neutral-300 dark:border-dpx-border hover:bg-neutral-50 dark:hover:bg-neutral-800"
            }`}
          >
            {logged ? <BookmarkCheck className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
            {logged ? "Logged to Paper Journal" : logging ? "Logging..." : "Log to Paper Journal"}
          </button>
        </div>
      </div>

      {brief.qualification && (
        <div className="px-5 py-3 bg-neutral-50/80 dark:bg-neutral-950/40 text-xs space-y-1.5 border-b border-neutral-200 dark:border-dpx-border">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
            <span className="text-neutral-700 dark:text-neutral-300">
              Dealing Zone: Spot <strong>{brief.qualification.dealingZone.currentPriceLocation}</strong> · Proposed Entry{" "}
              <strong>{brief.qualification.dealingZone.proposedZoneLocation}</strong> (Swing {brief.qualification.dealingZone.relevantSwingLow} – {brief.qualification.dealingZone.relevantSwingHigh}, EQ50 {brief.qualification.dealingZone.equilibrium})
            </span>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {brief.qualification.publicationEligibility.canPublishApprovedSignal
                ? "Signal Eligible"
                : "Private / Educational Only"}
            </span>
          </div>
          {brief.qualification.institutionalGate.failedCriteria.length > 0 && (
            <div className="text-[11px] font-mono text-rose-700 dark:text-rose-400">
              Failed Criteria: {brief.qualification.institutionalGate.failedCriteria.join(" · ")}
            </div>
          )}
          {brief.qualification.dataQuality.warnings.length > 0 && (
            <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
              Data Warnings: {brief.qualification.dataQuality.warnings.join(" · ")}
            </div>
          )}
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Scores are deterministic multi-factor heuristics — not statistical probabilities.
          </div>
        </div>
      )}

      {brief.suggestedAction === "Wait" && (
        <div className="px-5 py-3.5 bg-rose-50/90 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 space-y-1">
          <div className="font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            {brief.qualification?.finalStatus || "REJECTED"} — NO APPROVED TRADE SIGNAL
          </div>
          <p className="leading-relaxed">
            Setup failed deterministic institutional qualification (alignment, structure evidence, dealing zone, data freshness, or R:R &ge; 2.0:1). Saved for educational review only.
          </p>
        </div>
      )}

      {/* Visual vs Quantitative vs HTF */}
      <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Visual Bias
            </span>
            <span className={`font-semibold ${biasTextColor(brief.visualBias.bias)}`}>
              {brief.visualBias.bias}
            </span>
          </div>
          <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">{brief.visualBias.reason}</p>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Quantitative Bias
            </span>
            <span className={`font-semibold ${biasTextColor(brief.quantitativeBias.bias)}`}>
              {brief.quantitativeBias.bias}
            </span>
          </div>
          <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
            {brief.quantitativeBias.reason}
          </p>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Higher-Timeframe Check
            </span>
            {htfQuant && (
              <span className={`font-mono font-semibold ${biasTextColor(htfQuant.quantBias)}`}>
                {htfQuant.timeframe.toUpperCase()} {htfQuant.quantBias}
              </span>
            )}
          </div>
          <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
            {brief.higherTimeframeContext}
          </p>
        </div>
      </div>

      {/* Live Quant Telemetry + Chart */}
      {quant && (
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div>
              <div className="text-neutral-500 dark:text-neutral-400">Last Price</div>
              <div className="font-mono tabular-nums font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                {quant.lastPrice}{" "}
                <span className={quant.changePct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                  ({quant.changePct >= 0 ? "+" : ""}{quant.changePct}%)
                </span>
              </div>
            </div>
            <div>
              <div className="text-neutral-500 dark:text-neutral-400">RSI(14) · ADX(14)</div>
              <div className="font-mono tabular-nums font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                {quant.indicators.rsi14} · {quant.indicators.adx14.adx}
              </div>
            </div>
            <div>
              <div className="text-neutral-500 dark:text-neutral-400">ATR(14) · Stretch</div>
              <div className="font-mono tabular-nums font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                {quant.indicators.atr14} ({quant.indicators.stretchFromEma20Atr}x)
              </div>
            </div>
            <div>
              <div className="text-neutral-500 dark:text-neutral-400">PDH / PDL</div>
              <div className="font-mono tabular-nums font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                {quant.institutional.pdh ?? "—"} / {quant.institutional.pdl ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-neutral-500 dark:text-neutral-400">VWAP · POC</div>
              <div className="font-mono tabular-nums font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                {quant.indicators.vwap ?? "—"} · {quant.institutional.volumeProfilePoc ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-neutral-500 dark:text-neutral-400">Zone · OBV</div>
              <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                {quant.structure.priceZone.split(" ")[0]} · {quant.indicators.obvTrend}
              </div>
            </div>
          </div>

          <VerifiedAnnotatedMarketChart
            annotatedChart={annotatedChart}
            ictReport={ictReport}
            quant={quant}
            fallbackChart={<MarketPriceChart quant={quant} />}
          />
        </div>
      )}

      {!quant && (annotatedChart || ictReport) && (
        <div className="p-4">
          <VerifiedAnnotatedMarketChart
            annotatedChart={annotatedChart}
            ictReport={ictReport}
          />
        </div>
      )}

      {brief.fundamentalContext && (
        <div className="p-4">
          <FundamentalContextSection context={brief.fundamentalContext} />
        </div>
      )}

      {/* How the Analysis Was Done & Why Price Moves This Way */}
      {(brief.howAnalysisWasDone?.length || brief.whyPriceMayMoveThisWay) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
          {brief.howAnalysisWasDone && brief.howAnalysisWasDone.length > 0 && (
            <div className="p-4 space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                How This Analysis Was Done (Tools & Process)
              </h4>
              <ol className="space-y-1.5 text-sm text-neutral-700 dark:text-neutral-300 list-decimal pl-4">
                {brief.howAnalysisWasDone.map((step, i) => (
                  <li key={i} className="leading-relaxed">
                    {step.replace(/^\d+[.)]\s*/, "")}
                  </li>
                ))}
              </ol>
            </div>
          )}
          {brief.whyPriceMayMoveThisWay && (
            <div className="p-4 space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Why Price Is Likely To Move This Way
              </h4>
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                {brief.whyPriceMayMoveThisWay}
              </p>
            </div>
          )}
        </div>
      )}

      {/* All 6 TradingView & Institutional Skills Evaluated */}
      {brief.toolsSkillChecklist && (
        <div className="p-4 space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            All 6 Analytical Tool Pillars Checked
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-neutral-700 dark:text-neutral-300">
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">1. Market Structure</div>
              <p className="mt-0.5 leading-relaxed">{brief.toolsSkillChecklist.marketStructure}</p>
            </div>
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">2. Institutional & SMC</div>
              <p className="mt-0.5 leading-relaxed">{brief.toolsSkillChecklist.institutionalSmc}</p>
            </div>
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">3. Technical Indicators</div>
              <p className="mt-0.5 leading-relaxed">{brief.toolsSkillChecklist.technicalIndicators}</p>
            </div>
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">4. Volume Profile & Flow</div>
              <p className="mt-0.5 leading-relaxed">{brief.toolsSkillChecklist.volumeProfileAndFlow}</p>
            </div>
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">5. Fibonacci & Measurement</div>
              <p className="mt-0.5 leading-relaxed">{brief.toolsSkillChecklist.fibAndMeasurement}</p>
            </div>
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">6. Higher-TF & Risk Gate</div>
              <p className="mt-0.5 leading-relaxed">{brief.toolsSkillChecklist.higherTimeframeAndRisk}</p>
            </div>
          </div>
        </div>
      )}

      {/* Placement + Holding + Levels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              How to Place the Trade (Paper / Demo Guide)
            </h4>
            <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              Paper Study Ref (1%): ${maxRiskUsd}
            </span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Order Type</dt>
              <dd className="font-medium text-neutral-900 dark:text-neutral-100">{brief.howToPlaceTrade.orderType}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Entry</dt>
              <dd className="font-mono tabular-nums font-medium text-neutral-900 dark:text-neutral-100">
                {brief.howToPlaceTrade.entryZone}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Stop-Loss (SL)</dt>
              <dd className="font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400">
                {brief.howToPlaceTrade.stopLossOrder}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Take-Profit Levels</dt>
              <dd className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 space-y-0.5">
                {brief.howToPlaceTrade.takeProfit1 || brief.howToPlaceTrade.takeProfit2 || brief.howToPlaceTrade.takeProfit3 ? (
                  <>
                    <div>TP1: {brief.howToPlaceTrade.takeProfit1 || brief.howToPlaceTrade.takeProfitOrder}</div>
                    {brief.howToPlaceTrade.takeProfit2 && <div>TP2: {brief.howToPlaceTrade.takeProfit2}</div>}
                    {brief.howToPlaceTrade.takeProfit3 && <div>TP3: {brief.howToPlaceTrade.takeProfit3}</div>}
                  </>
                ) : (
                  <div>{brief.howToPlaceTrade.takeProfitOrder}</div>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Position Sizing</dt>
              <dd className="text-neutral-800 dark:text-neutral-200">{brief.howToPlaceTrade.positionSizingRule}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Recommended Units</dt>
              <dd className="font-mono tabular-nums font-medium text-neutral-900 dark:text-neutral-100">
                {brief.howToPlaceTrade.recommendedUnits}
              </dd>
            </div>
          </dl>
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800/70 text-xs text-neutral-600 dark:text-neutral-400 flex flex-wrap gap-x-4 gap-y-1">
            <span>Risk: <strong className="font-mono text-neutral-800 dark:text-neutral-200">{brief.riskRewardCheck.estimatedRisk}</strong></span>
            <span>Reward: <strong className="font-mono text-neutral-800 dark:text-neutral-200">{brief.riskRewardCheck.estimatedReward}</strong></span>
            <span>R:R: <strong className="font-mono text-neutral-800 dark:text-neutral-200">{brief.riskRewardCheck.ratio}</strong></span>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Estimated Duration, Key Levels &amp; Invalidation
            </h4>
            {(brief.holdingPeriod.isLongTermSetup || brief.holdingPeriod.type === "Long-Term Setup") && (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                Long-Term Setup (&gt;4h)
              </span>
            )}
          </div>
          <div className="text-sm space-y-1">
            <div className="font-medium text-neutral-900 dark:text-neutral-100">
              {brief.holdingPeriod.type} · <span className="font-mono">{brief.holdingPeriod.approximateDuration}</span>
            </div>
            {brief.holdingPeriod.longTermReason && (
              <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                <strong>Expected Holding Window:</strong> {brief.holdingPeriod.longTermReason}
              </p>
            )}
            <p className="text-neutral-700 dark:text-neutral-300 text-xs leading-relaxed">
              {brief.holdingPeriod.reasoningAndExample}
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-3 text-xs pt-1">
            <div>
              <dt className="text-neutral-500 dark:text-neutral-400">Support</dt>
              <dd className="font-mono tabular-nums font-semibold text-neutral-900 dark:text-neutral-100">
                {brief.keyLevels.support}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500 dark:text-neutral-400">Resistance</dt>
              <dd className="font-mono tabular-nums font-semibold text-neutral-900 dark:text-neutral-100">
                {brief.keyLevels.resistance}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500 dark:text-neutral-400">Invalidation</dt>
              <dd className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                {brief.keyLevels.invalidation}
              </dd>
            </div>
          </dl>
          <div className="text-xs text-neutral-700 dark:text-neutral-300 space-y-1 pt-1">
            <div><strong className="text-neutral-900 dark:text-neutral-100">Take-Profit Idea:</strong> {brief.exitLogic.takeProfitIdea}</div>
            <div><strong className="text-neutral-900 dark:text-neutral-100">Stop Invalidation:</strong> {brief.exitLogic.stopInvalidationIdea}</div>
            <div><strong className="text-neutral-900 dark:text-neutral-100">Time Exit:</strong> {brief.exitLogic.timeBasedExit}</div>
          </div>
        </div>
      </div>

      {/* Platform-Specific Execution Guides (MT5, Bybit, Exness, Any App) */}
      {brief.platformExecutionGuides && (
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Step-by-Step Entry by Trading App
            </h4>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "mt5", label: "MetaTrader 5" },
                  { id: "bybit", label: "Bybit" },
                  { id: "exness", label: "Exness" },
                  { id: "other", label: "Any App" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPlatformTab(tab.id)}
                  className={`min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition whitespace-nowrap ${
                    platformTab === tab.id
                      ? "bg-neutral-900 text-white border-neutral-900 dark:bg-emerald-500 dark:text-neutral-950 dark:border-emerald-500"
                      : "border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {platformTab === "mt5" && (
            <div className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
              <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono">
                <span>Symbol: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.metaTrader5.symbolFormat}</strong></span>
                <span>Order: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.metaTrader5.orderType}</strong></span>
                <span>Lot Size: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.metaTrader5.lotSizeTip}</strong></span>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-sm">
                {brief.platformExecutionGuides.metaTrader5.steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ol>
            </div>
          )}

          {platformTab === "bybit" && (
            <div className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
              <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono">
                <span>Market: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.bybit.marketAndMode}</strong></span>
                <span>Order: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.bybit.orderType}</strong></span>
                <span>Qty & TP/SL: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.bybit.quantityAndTpSl}</strong></span>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-sm">
                {brief.platformExecutionGuides.bybit.steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ol>
            </div>
          )}

          {platformTab === "exness" && (
            <div className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
              <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono">
                <span>Instrument: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.exness.instrumentAndAccount}</strong></span>
                <span>Order: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.exness.orderType}</strong></span>
                <span>Lot Size: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.exness.lotSizeTip}</strong></span>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-sm">
                {brief.platformExecutionGuides.exness.steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ol>
            </div>
          )}

          {platformTab === "other" && (
            <div className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
              <div className="font-mono">
                Ticket: <strong className="text-neutral-900 dark:text-neutral-100">{brief.platformExecutionGuides.otherApps.universalTicket}</strong>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-sm">
                {brief.platformExecutionGuides.otherApps.steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {/* Risk, Teaching Note & Summary */}
      <div className="p-4 space-y-2.5 text-sm bg-neutral-50/60 dark:bg-neutral-950/40">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Risk Notes:{" "}
          </span>
          <span className="text-neutral-700 dark:text-neutral-300">{brief.riskNotes}</span>
        </div>
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            Teaching Note:{" "}
          </span>
          <span className="text-neutral-800 dark:text-neutral-200">{brief.teachingNote}</span>
        </div>
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Summary:{" "}
          </span>
          <span className="text-neutral-900 dark:text-neutral-100 font-medium">{brief.summary}</span>
        </div>
      </div>
    </div>
  );
};
