import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  DEFAULT_SIGNAL_EXECUTION_NOTE,
  SIGNAL_CATEGORIES,
  buildDefaultBreakevenRule,
  formatBreakevenLine,
  formatCapitalAllocationLine,
  formatEntryPointLabel,
  formatRiskAllocationLine,
  formatSignalCallText,
  formatSignalDirectionLabel,
  formatSignalSymbolDisplay,
  isCryptoSignalCategory,
  isStructuredSignalCategory,
  normalizeLeverageLabel,
} from "../../shared/cryptoSignalFormat";
import { apiRequest } from "../apiClient";
import { PlatformViewTab, PublicSignalView, SignalLifecycleStateView, UserProfile } from "../types";
import { RoleBadge } from "./RoleBadge";

interface SignalsCentreViewProps {
  user: UserProfile;
  onNavigate: (tab: PlatformViewTab) => void;
}

const CATEGORIES = ["All", ...SIGNAL_CATEGORIES] as const;

function buildTradeTicketText(sig: PublicSignalView): string {
  if (!sig.locked && isStructuredSignalCategory(sig.category, sig.symbol)) {
    const isCrypto = isCryptoSignalCategory(sig.category, sig.symbol);
    return formatSignalCallText({
      direction: sig.direction === "SELL" ? "SELL" : "BUY",
      symbol: sig.symbol,
      category: sig.category,
      entryZone: formatEntryPointLabel(sig.entryZone, isCrypto),
      leverage: isCrypto ? sig.leverage : undefined,
      breakevenRule: isCrypto
        ? undefined
        : sig.breakevenRule || buildDefaultBreakevenRule(sig.entryZone, sig.takeProfit1),
      takeProfit1: sig.takeProfit1,
      takeProfit2: sig.takeProfit2,
      takeProfit3: sig.takeProfit3,
      stopLoss: sig.stopLoss,
      capitalAllocationPct: sig.capitalAllocationPct,
      executionNote: sig.executionNote,
    });
  }
  const lines = [
    `${sig.symbol} · ${sig.direction} (${sig.timeframe.toUpperCase()})${sig.isLongTermSetup ? " [Long-Term Setup]" : ""}`,
    `Entry: ${sig.entryZone || "-"}`,
    `Stop Loss: ${sig.stopLoss || "-"}`,
    `Take Profit 1: ${sig.takeProfit1 || "-"}`,
  ];
  if (sig.takeProfit2) {
    lines.push(`Take Profit 2: ${sig.takeProfit2}`);
  }
  if (sig.takeProfit3) {
    lines.push(`Take Profit 3: ${sig.takeProfit3}`);
  }
  if (sig.estimatedDuration) {
    lines.push(`Estimated Duration: ${sig.estimatedDuration}`);
  }
  if (sig.riskRewardRatio) {
    lines.push(`R:R: ${sig.riskRewardRatio}`);
  }
  if (sig.invalidationLevel) {
    lines.push(`Invalidation: ${sig.invalidationLevel}`);
  }
  return lines.join("\n");
}

function outcomeTextClass(status: PublicSignalView["outcomeStatus"]): string {
  switch (status) {
    case "TP_HIT":
      return "text-[#16A34A] dark:text-[#22C55E]";
    case "SL_HIT":
      return "text-[#DC2626] dark:text-[#EF4444]";
    case "INVALIDATED":
    case "CLOSED":
      return "text-[#D97706] dark:text-[#F59E0B]";
    default:
      return "text-[#0B847A] dark:text-[#17C6B8]";
  }
}

function lifecycleLabel(state: SignalLifecycleStateView): string {
  switch (state) {
    case "UPCOMING":
      return "Awaiting Entry";
    case "WAITING_FOR_CONFIRMATION":
      return "Awaiting Confirmation";
    case "ENTRY_TRIGGERED":
      return "Entry Triggered";
    case "MISSED_ENTRY":
      return "Missed Entry";
    case "INVALIDATED":
      return "Invalidated";
    case "EXPIRED":
      return "Expired";
    case "TP_REACHED":
      return "TP Reached";
    case "SL_REACHED":
      return "SL Reached";
    default:
      return "Active";
  }
}

function lifecycleTextClass(state: SignalLifecycleStateView): string {
  switch (state) {
    case "MISSED_ENTRY":
    case "INVALIDATED":
    case "EXPIRED":
      return "text-[#6B7280] dark:text-[#9CA3AF]";
    case "ENTRY_TRIGGERED":
    case "ACTIVE":
      return "text-[#16A34A] dark:text-[#22C55E]";
    case "SL_REACHED":
      return "text-[#DC2626] dark:text-[#EF4444]";
    default:
      return "text-[#D97706] dark:text-[#F59E0B]";
  }
}

function formatEvidenceAge(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.round(minutes / 60)}h ago`;
}

export const SignalsCentreView: React.FC<SignalsCentreViewProps> = ({ user, onNavigate }) => {
  const [signals, setSignals] = useState<PublicSignalView[]>([]);
  const [hasPremiumAccess, setHasPremiumAccess] = useState(false);
  const [category, setCategory] = useState<string>("All");
  const [tierFilter, setTierFilter] = useState<"all" | "free" | "premium">("all");
  const [selectedSignalId, setSelectedSignalId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSignals = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{
        signals: PublicSignalView[];
        hasPremiumAccess: boolean;
      }>("/api/signals");
      setSignals(data.signals || []);
      setHasPremiumAccess(Boolean(data.hasPremiumAccess));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSignals();
    const onLive = (e: Event) => {
      const detail = (e as CustomEvent).detail as { type?: string } | undefined;
      if (detail?.type === "signal:updated") {
        void loadSignals();
      }
    };
    window.addEventListener("dpx:platform-event", onLive);
    return () => window.removeEventListener("dpx:platform-event", onLive);
  }, []);

  const handleCopy = async (key: string, value: string | null | undefined) => {
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const filtered = useMemo(() => {
    return signals.filter((s) => {
      if (category !== "All" && s.category !== category) return false;
      if (tierFilter !== "all" && s.tier !== tierFilter) return false;
      return true;
    });
  }, [signals, category, tierFilter]);

  const activeSignal = useMemo(
    () => signals.find((s) => s.id === selectedSignalId) || null,
    [signals, selectedSignalId]
  );

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSignal || !commentText.trim()) return;
    setCommentBusy(true);
    try {
      const data = await apiRequest<{ signal: PublicSignalView }>(
        `/api/signals/${activeSignal.id}/comments`,
        "POST",
        { text: commentText.trim() }
      );
      setSignals((prev) => prev.map((s) => (s.id === data.signal.id ? data.signal : s)));
      setCommentText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCommentBusy(false);
    }
  };

  const renderCopyButton = (key: string, value: string | null | undefined, label?: string) => {
    const isCopied = copiedKey === key;
    return (
      <button
        type="button"
        onClick={() => void handleCopy(key, value)}
        disabled={!value}
        title={`Copy ${label || "value"}`}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-sans font-semibold transition cursor-pointer shrink-0 ${
          isCopied
            ? "bg-[#16A34A]/15 text-[#16A34A] dark:text-[#22C55E]"
            : "border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] text-[#5A6270] dark:text-[#8E96A4] hover:border-[#17C6B8] hover:text-[#0B847A] dark:hover:text-[#17C6B8]"
        }`}
      >
        {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
        <span>{isCopied ? "Copied" : "Copy"}</span>
      </button>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#E4E7EC] dark:border-[#1E242E]">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
            DPX Signals Centre
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#111318] dark:text-[#F0F2F5] mt-1">
            Trade Tickets &amp; Structure Notes
          </h1>
          <p className="text-xs sm:text-sm text-[#5A6270] dark:text-[#8E96A4] mt-1">
            Copy exact Entry, Stop Loss, and Take Profit levels directly, with educational breakdown and invalidation logic on every setup.
          </p>
        </div>

        {!hasPremiumAccess && (
          <button
            type="button"
            onClick={() => onNavigate("membership")}
            className="h-10 inline-flex items-center gap-2 px-4 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Unlock All Signals · ₦5,000/mo
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Category & Tier Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`h-9 px-3.5 rounded-md text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? "bg-[#17C6B8] text-[#090B0E]"
                  : "border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] text-[#5A6270] dark:text-[#8E96A4] hover:text-[#111318] dark:hover:text-white"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] self-start">
          {(
            [
              { id: "all", label: "All" },
              { id: "free", label: "Free" },
              { id: "premium", label: "Premium" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTierFilter(t.id)}
              className={`h-7 px-3 rounded text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                tierFilter === t.id
                  ? "bg-[#F2F4F7] dark:bg-[#171C24] text-[#111318] dark:text-white"
                  : "text-[#5A6270] dark:text-[#8E96A4] hover:text-[#111318] dark:hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-[#DC2626]/35 bg-[#DC2626]/8 px-4 py-3 text-xs text-[#DC2626] dark:text-[#EF4444]">
          {error}
        </div>
      )}

      {/* Signal Feed */}
      {loading && signals.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-60 rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-10 text-center space-y-2">
          <Compass className="w-7 h-7 text-[#0B847A] dark:text-[#17C6B8] mx-auto" />
          <div className="text-base font-display font-semibold text-[#111318] dark:text-white">
            No published signals match this filter yet
          </div>
          <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] max-w-md mx-auto">
            DPX Analysts and Admins publish verified Free and Premium setups with full teaching notes from the Admin Signal Queue.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div
            className={`${
              activeSignal ? "lg:col-span-7" : "lg:col-span-12"
            } grid grid-cols-1 md:grid-cols-2 gap-4`}
          >
            {filtered.map((sig) => {
              const isSelected = activeSignal?.id === sig.id;
              const isBuy = sig.direction === "BUY";
              const isStructured = isStructuredSignalCategory(sig.category, sig.symbol);
              const isCrypto = isCryptoSignalCategory(sig.category, sig.symbol);
              const displaySymbol = formatSignalSymbolDisplay(sig.symbol, sig.category);
              const displayDirection = formatSignalDirectionLabel(
                sig.direction,
                sig.category,
                sig.symbol
              );
              const explicitLeverage = isCrypto ? normalizeLeverageLabel(sig.leverage, "") : "";
              const explicitAllocation = sig.capitalAllocationPct
                ? isCrypto
                  ? formatCapitalAllocationLine(sig.capitalAllocationPct, "")
                  : formatRiskAllocationLine(sig.capitalAllocationPct, "")
                : "";
              const entryDisplay = formatEntryPointLabel(sig.entryZone, isCrypto);
              const breakevenDisplay = !isCrypto
                ? formatBreakevenLine(sig.breakevenRule, entryDisplay, sig.takeProfit1).replace(
                    /^BE:\s*/i,
                    ""
                  )
                : "";
              const teachingCopy =
                sig.educationalExplanation ||
                sig.marketContext ||
                sig.previewSummary ||
                "Structured institutional liquidity setup following higher-timeframe order flow.";
              const ticketCopied = copiedKey === `ticket-${sig.id}`;

              return (
                <article
                  key={sig.id}
                  className={`rounded-lg border p-5 space-y-4 transition bg-white dark:bg-[#0D1015] ${
                    isSelected
                      ? "border-[#17C6B8]"
                      : "border-[#E4E7EC] dark:border-[#1E242E]"
                  }`}
                >
                  {/* Ticket Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-[#5A6270] dark:text-[#8E96A4]">
                        <span className="font-semibold text-[#111318] dark:text-white">
                          {sig.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{sig.timeframe.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            sig.tier === "premium"
                              ? "text-[#B45309] dark:text-[#D6A63D]"
                              : "text-[#0B847A] dark:text-[#17C6B8]"
                          }`}
                        >
                          {sig.tier === "premium" ? "VIP" : "Free"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${outcomeTextClass(sig.outcomeStatus)}`}>
                          {sig.outcomeStatus.replace("_", " ")}
                        </span>
                        {sig.lifecycleState && sig.lifecycleState !== "ACTIVE" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${lifecycleTextClass(sig.lifecycleState)}`}>
                              {lifecycleLabel(sig.lifecycleState)}
                            </span>
                          </>
                        )}
                        {sig.entryTriggered && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#16A34A] dark:text-[#22C55E]">
                              Entry Filled
                            </span>
                          </>
                        )}
                        {sig.publicationTrack === "educational_breakdown" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#6B7280] dark:text-[#9CA3AF]">
                              Educational Breakdown
                            </span>
                          </>
                        )}
                        {sig.analysisStatus && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
                                sig.analysisStatus === "QUALIFIED"
                                  ? "text-[#16A34A] dark:text-[#22C55E]"
                                  : sig.analysisStatus === "REJECTED" ||
                                      sig.analysisStatus === "INVALIDATED" ||
                                      sig.analysisStatus === "DATA_ERROR"
                                    ? "text-[#DC2626] dark:text-[#EF4444]"
                                    : "text-[#D97706] dark:text-[#F59E0B]"
                              }`}
                            >
                              {sig.analysisStatus}
                            </span>
                          </>
                        )}
                        {sig.isLongTermSetup && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#D97706] dark:text-[#F59E0B]">
                              Long-Term Setup
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-1.5">
                        <h2 className="text-xl font-display font-bold text-[#111318] dark:text-[#F0F2F5] tracking-tight">
                          {displaySymbol}
                        </h2>
                        {!sig.locked && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(`sym-${sig.id}`, displaySymbol)}
                            className="p-1 rounded text-[#5A6270] hover:text-[#17C6B8] cursor-pointer"
                            title="Copy symbol"
                          >
                            {copiedKey === `sym-${sig.id}` ? (
                              <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                        <span>Analyst:</span>
                        <span className="font-semibold text-[#111318] dark:text-white">
                          {sig.createdByName}
                        </span>
                        <RoleBadge
                          role={sig.createdByName.toLowerCase() === "ceo" ? "ceo" : "admin"}
                        />
                      </div>

                      {sig.lifecycleEvidence && (
                        <div className="mt-1 text-[10px] font-mono text-[#8A93A3] dark:text-[#6B7280]">
                          Feed: {sig.lifecycleEvidence.source} ·{" "}
                          {formatEvidenceAge(sig.lifecycleEvidence.ageMs)}
                          {sig.lifecycleEvidence.spreadBps != null
                            ? ` · spread ${sig.lifecycleEvidence.spreadBps.toFixed(1)}bps`
                            : ""}
                          {sig.lifecycleEvidence.stale ? " · STALE" : ""}
                          {sig.expiresAt ? ` · setup expires ${new Date(sig.expiresAt).toLocaleTimeString()}` : ""}
                        </div>
                      )}
                    </div>

                    {sig.locked ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] shrink-0">
                        <Lock className="w-3.5 h-3.5" />
                        VIP
                      </div>
                    ) : (
                      <div
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono font-bold shrink-0 ${
                          isBuy
                            ? "bg-[#16A34A]/12 text-[#16A34A] dark:text-[#22C55E] border border-[#16A34A]/30"
                            : "bg-[#DC2626]/12 text-[#DC2626] dark:text-[#EF4444] border border-[#DC2626]/30"
                        }`}
                      >
                        {isBuy ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        )}
                        {displayDirection}
                      </div>
                    )}
                  </div>

                  {sig.locked ? (
                    /* Paywalled Preview */
                    <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#1E242E] space-y-3">
                      <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] leading-relaxed">
                        {sig.previewSummary}
                      </p>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <span className="text-xs font-medium text-[#111318] dark:text-white flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#0B847A] dark:text-[#17C6B8]" />
                          Upgrade to copy Entry, SL, TP1–TP3 &amp; breakdown
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigate("membership")}
                          className="h-9 inline-flex items-center justify-center gap-1.5 px-4 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold transition cursor-pointer shrink-0"
                        >
                          Upgrade
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Unlocked Signal Ticket: Structured Multi-Asset Call or Execution Matrix */
                    <div className="space-y-3.5">
                      {isStructured ? (
                        <div className="rounded-md border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden">
                          <div className="px-3 py-2 bg-[#F7F8FA] dark:bg-[#11151B] border-b border-[#E4E7EC] dark:border-[#1E242E] flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono font-semibold text-[#5A6270] dark:text-[#8E96A4] tabular-nums">
                              {displayDirection}
                              {isCrypto && explicitLeverage ? ` · Leverage: ${explicitLeverage}` : ""}
                              {!isCrypto && explicitAllocation ? ` · ${explicitAllocation}` : ""}
                              {sig.riskRewardRatio ? ` · ${sig.riskRewardRatio} R:R` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(`ticket-${sig.id}`, buildTradeTicketText(sig))
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                ticketCopied
                                  ? "bg-[#16A34A] text-white"
                                  : "bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E]"
                              }`}
                            >
                              {ticketCopied ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Copied Call
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy Full Trade
                                </>
                              )}
                            </button>
                          </div>

                          <div className="divide-y divide-[#E4E7EC] dark:divide-[#1E242E] bg-white dark:bg-[#0D1015] text-xs font-mono tabular-nums">
                            <div className="px-3 py-2 flex items-center justify-between gap-2">
                              <span className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                                {isCrypto ? "Entry" : "Entry Point"}
                              </span>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-[#111318] dark:text-white truncate">
                                  {entryDisplay}
                                </span>
                                {renderCopyButton(
                                  `entry-${sig.id}`,
                                  entryDisplay,
                                  isCrypto ? "Entry" : "Entry Point"
                                )}
                              </div>
                            </div>

                            {isCrypto && explicitLeverage && (
                              <div className="px-3 py-2 flex items-center justify-between gap-2">
                                <span className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                                  Leverage
                                </span>
                                <span className="font-bold text-[#111318] dark:text-white">
                                  {explicitLeverage}
                                </span>
                              </div>
                            )}

                            <div className="px-3 py-2 flex items-center justify-between gap-2">
                              <span className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                                {sig.takeProfit2 || sig.takeProfit3 ? "TP1" : "TP"}
                              </span>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-[#16A34A] dark:text-[#22C55E] truncate">
                                  {sig.takeProfit1}
                                </span>
                                {renderCopyButton(`tp1-${sig.id}`, sig.takeProfit1, "TP")}
                              </div>
                            </div>

                            {sig.takeProfit2 && (
                              <div className="px-3 py-2 flex items-center justify-between gap-2">
                                <span className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                                  TP2
                                </span>
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-bold text-[#16A34A] dark:text-[#22C55E] truncate">
                                    {sig.takeProfit2}
                                  </span>
                                  {renderCopyButton(`tp2-${sig.id}`, sig.takeProfit2, "TP2")}
                                </div>
                              </div>
                            )}

                            {sig.takeProfit3 && (
                              <div className="px-3 py-2 flex items-center justify-between gap-2">
                                <span className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                                  TP3
                                </span>
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-bold text-[#16A34A] dark:text-[#22C55E] truncate">
                                    {sig.takeProfit3}
                                  </span>
                                  {renderCopyButton(`tp3-${sig.id}`, sig.takeProfit3, "TP3")}
                                </div>
                              </div>
                            )}

                            <div className="px-3 py-2 flex items-center justify-between gap-2">
                              <span className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                                SL
                              </span>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-[#DC2626] dark:text-[#EF4444] truncate">
                                  {sig.stopLoss}
                                </span>
                                {renderCopyButton(`sl-${sig.id}`, sig.stopLoss, "SL")}
                              </div>
                            </div>

                            {!isCrypto && (
                              <div className="px-3 py-2 flex items-center justify-between gap-2.5">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="font-sans text-[10px] uppercase tracking-wider text-[#5A6270] dark:text-[#8E96A4]">
                                    BE Logic
                                  </div>
                                  <div className="font-sans font-semibold text-[#0B847A] dark:text-[#17C6B8] leading-snug break-words">
                                    {breakevenDisplay}
                                  </div>
                                </div>
                                {renderCopyButton(
                                  `be-${sig.id}`,
                                  `BE: ${breakevenDisplay}`,
                                  "BE Rule"
                                )}
                              </div>
                            )}

                            {sig.estimatedDuration && (
                              <div className="px-3 py-2 flex items-center justify-between gap-2">
                                <span className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                                  Est. Duration
                                </span>
                                <span className="font-sans font-semibold text-[#111318] dark:text-white">
                                  {sig.estimatedDuration}
                                </span>
                              </div>
                            )}

                            <div className="px-3 py-2 bg-[#F7F8FA]/70 dark:bg-[#11151B]/70 font-sans text-[11px] flex flex-wrap items-center justify-between gap-2">
                              {explicitAllocation ? (
                                <span className="font-semibold text-[#111318] dark:text-white">
                                  {explicitAllocation}
                                </span>
                              ) : (
                                <span className="font-semibold text-[#5A6270] dark:text-[#8E96A4]">
                                  Size per your own risk plan
                                </span>
                              )}
                              <span className="text-[#5A6270] dark:text-[#8E96A4]">
                                {sig.executionNote || DEFAULT_SIGNAL_EXECUTION_NOTE}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-md border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden">
                          <div className="px-3 py-2 bg-[#F7F8FA] dark:bg-[#11151B] border-b border-[#E4E7EC] dark:border-[#1E242E] flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono font-semibold text-[#5A6270] dark:text-[#8E96A4] tabular-nums">
                              Execution Levels · {sig.riskRewardRatio || "1:2"} R:R
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(`ticket-${sig.id}`, buildTradeTicketText(sig))
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                ticketCopied
                                  ? "bg-[#16A34A] text-white"
                                  : "bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E]"
                              }`}
                            >
                              {ticketCopied ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Copied Ticket
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy Full Trade
                                </>
                              )}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-[#E4E7EC] dark:bg-[#1E242E] text-xs font-mono tabular-nums">
                            <div className="bg-white dark:bg-[#0D1015] px-3 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-sans text-[#5A6270] dark:text-[#8E96A4]">
                                  Entry Zone
                                </div>
                                <div className="font-bold text-[#111318] dark:text-white truncate">
                                  {sig.entryZone}
                                </div>
                              </div>
                              {renderCopyButton(`entry-${sig.id}`, sig.entryZone, "Entry")}
                            </div>

                            <div className="bg-white dark:bg-[#0D1015] px-3 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-sans text-[#5A6270] dark:text-[#8E96A4]">
                                  Stop Loss
                                </div>
                                <div className="font-bold text-[#DC2626] dark:text-[#EF4444] truncate">
                                  {sig.stopLoss}
                                </div>
                              </div>
                              {renderCopyButton(`sl-${sig.id}`, sig.stopLoss, "Stop Loss")}
                            </div>

                            <div className="bg-white dark:bg-[#0D1015] px-3 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-sans text-[#5A6270] dark:text-[#8E96A4]">
                                  Take Profit 1
                                </div>
                                <div className="font-bold text-[#16A34A] dark:text-[#22C55E] truncate">
                                  {sig.takeProfit1}
                                </div>
                              </div>
                              {renderCopyButton(`tp1-${sig.id}`, sig.takeProfit1, "TP1")}
                            </div>

                            {sig.takeProfit2 && (
                              <div className="bg-white dark:bg-[#0D1015] px-3 py-2 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[10px] font-sans text-[#5A6270] dark:text-[#8E96A4]">
                                    Take Profit 2
                                  </div>
                                  <div className="font-bold text-[#16A34A] dark:text-[#22C55E] truncate">
                                    {sig.takeProfit2}
                                  </div>
                                </div>
                                {renderCopyButton(`tp2-${sig.id}`, sig.takeProfit2, "TP2")}
                              </div>
                            )}

                            {sig.takeProfit3 && (
                              <div className="bg-white dark:bg-[#0D1015] px-3 py-2 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[10px] font-sans text-[#5A6270] dark:text-[#8E96A4]">
                                    Take Profit 3
                                  </div>
                                  <div className="font-bold text-[#16A34A] dark:text-[#22C55E] truncate">
                                    {sig.takeProfit3}
                                  </div>
                                </div>
                                {renderCopyButton(`tp3-${sig.id}`, sig.takeProfit3, "TP3")}
                              </div>
                            )}

                            {sig.estimatedDuration && (
                              <div className="bg-white dark:bg-[#0D1015] px-3 py-2 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[10px] font-sans text-[#5A6270] dark:text-[#8E96A4]">
                                    Est. Duration
                                  </div>
                                  <div className="font-sans font-semibold text-[#111318] dark:text-white truncate">
                                    {sig.estimatedDuration}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {sig.chartImageUrl && (
                        <button
                          type="button"
                          onClick={() => setSelectedSignalId(sig.id)}
                          className="w-full rounded-md overflow-hidden border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#080A0E] block cursor-pointer hover:border-[#17C6B8] transition"
                          title="Inspect annotated chart"
                        >
                          <img
                            src={sig.chartImageUrl}
                            alt={`${displaySymbol} annotated chart`}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-56 object-contain"
                          />
                        </button>
                      )}

                      {/* Teaching & Invalidation Inline Section */}
                      <div className="pt-1 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                          <span className="uppercase tracking-wider font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                            Structure &amp; Reasoning
                          </span>
                          {(typeof sig.directionalConfidence === "number" ||
                            typeof sig.setupQuality === "number" ||
                            typeof sig.confidenceScore === "number") && (
                            <span className="text-[#5A6270] dark:text-[#8E96A4] tabular-nums">
                              {typeof sig.directionalConfidence === "number" &&
                              typeof sig.setupQuality === "number"
                                ? `Dir ${sig.directionalConfidence}% · Setup ${sig.setupQuality}%`
                                : typeof sig.directionalConfidence === "number"
                                  ? `Dir ${sig.directionalConfidence}%`
                                  : typeof sig.setupQuality === "number"
                                    ? `Setup ${sig.setupQuality}%`
                                    : `Score ${sig.confidenceScore}%`}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#111318] dark:text-[#D1D5DB] leading-relaxed line-clamp-3">
                          {teachingCopy}
                        </p>
                        {sig.invalidationLevel && (
                          <div className="text-[11px] text-[#92400E] dark:text-[#F59E0B] flex items-start gap-1.5">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              <strong>Invalidation:</strong> {sig.invalidationLevel}
                            </span>
                          </div>
                        )}
                        {sig.ictSmcEvidence.length > 0 && (
                          <div className="text-[11px] font-mono text-[#5A6270] dark:text-[#8E96A4] truncate">
                            {sig.ictSmcEvidence.slice(0, 3).join(" · ")}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-[#E4E7EC] dark:border-[#1E242E] text-xs">
                        <span className="text-[#5A6270] dark:text-[#8E96A4] inline-flex items-center gap-1.5 tabular-nums">
                          <MessageSquare className="w-3.5 h-3.5" />
                          {sig.commentsCount} {sig.commentsCount === 1 ? "note" : "notes"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedSignalId(isSelected ? null : sig.id)}
                          className="h-8 px-3 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] hover:border-[#17C6B8] text-[#111318] dark:text-white font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <BookOpenCheck className="w-3.5 h-3.5 text-[#0B847A] dark:text-[#17C6B8]" />
                          {isSelected ? "Close Breakdown" : "Full Breakdown & Chat"}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Signal Breakdown & Discussion Drawer */}
          {activeSignal && !activeSignal.locked && (
            <div className="lg:col-span-5 rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-5 space-y-5 lg:sticky lg:top-20">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E4E7EC] dark:border-[#1E242E]">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#0B847A] dark:text-[#17C6B8]">
                    <span>Setup Breakdown · {activeSignal.createdByName}</span>
                    <RoleBadge
                      role={activeSignal.createdByName.toLowerCase() === "ceo" ? "ceo" : "admin"}
                    />
                  </div>
                  <h3 className="text-xl font-display font-bold text-[#111318] dark:text-white mt-1">
                    {formatSignalSymbolDisplay(activeSignal.symbol, activeSignal.category)} (
                    {formatSignalDirectionLabel(
                      activeSignal.direction,
                      activeSignal.category,
                      activeSignal.symbol
                    )}{" "}
                    · {activeSignal.timeframe.toUpperCase()})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSignalId(null)}
                  className="text-xs font-medium text-[#5A6270] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>

              {/* Compact Copy Ticket Row */}
              <div className="rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] p-3 flex items-center justify-between gap-3 text-xs">
                <div className="font-mono tabular-nums space-y-0.5 min-w-0">
                  {(() => {
                    const activeIsCrypto = isCryptoSignalCategory(
                      activeSignal.category,
                      activeSignal.symbol
                    );
                    const activeEntryDisplay = formatEntryPointLabel(
                      activeSignal.entryZone,
                      activeIsCrypto
                    );
                    const activeExplicitLev = activeIsCrypto
                      ? normalizeLeverageLabel(activeSignal.leverage, "")
                      : "";
                    const activeExplicitAlloc = activeSignal.capitalAllocationPct
                      ? activeIsCrypto
                        ? formatCapitalAllocationLine(activeSignal.capitalAllocationPct, "")
                        : formatRiskAllocationLine(activeSignal.capitalAllocationPct, "")
                      : "";
                    return (
                      <>
                        <div className="truncate">
                          <span className="text-[#5A6270] dark:text-[#8E96A4]">
                            {activeIsCrypto ? "Entry:" : "Entry Point:"}
                          </span>{" "}
                          <strong className="text-[#111318] dark:text-white">
                            {activeEntryDisplay}
                          </strong>
                          {activeIsCrypto && activeExplicitLev && (
                            <>
                              {" "}·{" "}
                              <span className="text-[#5A6270] dark:text-[#8E96A4]">Leverage:</span>{" "}
                              <strong className="text-[#111318] dark:text-white">
                                {activeExplicitLev}
                              </strong>
                            </>
                          )}
                        </div>
                        <div className="truncate">
                          <span className="text-[#5A6270] dark:text-[#8E96A4]">SL:</span>{" "}
                          <strong className="text-[#DC2626] dark:text-[#EF4444]">
                            {activeSignal.stopLoss}
                          </strong>{" "}
                          · <span className="text-[#5A6270] dark:text-[#8E96A4]">TP:</span>{" "}
                          <strong className="text-[#16A34A] dark:text-[#22C55E]">
                            {activeSignal.takeProfit1}
                            {activeSignal.takeProfit2 ? ` / ${activeSignal.takeProfit2}` : ""}
                            {activeSignal.takeProfit3 ? ` / ${activeSignal.takeProfit3}` : ""}
                          </strong>
                        </div>
                        {!activeIsCrypto && (
                          <div className="font-sans text-[11px] text-[#0B847A] dark:text-[#17C6B8] font-medium truncate">
                            {formatBreakevenLine(
                              activeSignal.breakevenRule,
                              activeEntryDisplay,
                              activeSignal.takeProfit1
                            )}
                          </div>
                        )}
                        <div className="font-sans text-[11px] text-[#5A6270] dark:text-[#8E96A4] leading-snug">
                          {activeExplicitAlloc ? `${activeExplicitAlloc} · ` : ""}
                          {activeSignal.executionNote || DEFAULT_SIGNAL_EXECUTION_NOTE}
                        </div>
                      </>
                    );
                  })()}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(`drawer-${activeSignal.id}`, buildTradeTicketText(activeSignal))
                  }
                  className="h-8 px-3 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedKey === `drawer-${activeSignal.id}` ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Ticket
                    </>
                  )}
                </button>
              </div>

              {activeSignal.chartImageUrl && (
                <div className="rounded-md overflow-hidden border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#080A0E]">
                  <img
                    src={activeSignal.chartImageUrl}
                    alt={`${activeSignal.symbol} chart setup`}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-80 object-contain"
                  />
                </div>
              )}

              <div className="space-y-3 text-xs leading-relaxed">
                {activeSignal.marketContext && (
                  <div>
                    <div className="font-semibold text-[#111318] dark:text-white mb-1">
                      Market Context
                    </div>
                    <p className="text-[#5A6270] dark:text-[#8E96A4]">
                      {activeSignal.marketContext}
                    </p>
                  </div>
                )}

                <div>
                  <div className="font-semibold text-[#111318] dark:text-white mb-1">
                    Teaching &amp; Setup Logic
                  </div>
                  <p className="text-[#5A6270] dark:text-[#8E96A4]">
                    {activeSignal.educationalExplanation ||
                      activeSignal.previewSummary ||
                      "Wait for price to tap the marked entry zone cleanly and respect invalidation strictly."}
                  </p>
                </div>

                {activeSignal.invalidationLevel && (
                  <div className="border-l-2 border-[#D97706] pl-3 py-1 space-y-0.5">
                    <div className="font-semibold text-[#111318] dark:text-white flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F59E0B]" />
                      Invalidation Rule
                    </div>
                    <div className="text-[#5A6270] dark:text-[#8E96A4]">
                      {activeSignal.invalidationLevel}
                    </div>
                  </div>
                )}

                {activeSignal.ictSmcEvidence.length > 0 && (
                  <div>
                    <div className="font-semibold text-[#111318] dark:text-white mb-1.5">
                      ICT / SMC Evidence
                    </div>
                    <ul className="space-y-1">
                      {activeSignal.ictSmcEvidence.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-[#5A6270] dark:text-[#8E96A4]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0B847A] dark:text-[#17C6B8] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Signal Discussion */}
              <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#1E242E] space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111318] dark:text-white">
                  <MessageSquare className="w-3.5 h-3.5 text-[#0B847A] dark:text-[#17C6B8]" />
                  Signal Discussion ({activeSignal.comments.length})
                </div>

                <div className="max-h-52 overflow-y-auto divide-y divide-[#E4E7EC] dark:divide-[#1E242E] pr-1">
                  {activeSignal.comments.length === 0 ? (
                    <div className="text-xs text-[#5A6270] dark:text-[#8E96A4] py-2">
                      No questions yet. Ask about structure or invalidation below.
                    </div>
                  ) : (
                    activeSignal.comments.map((c) => (
                      <div key={c.id} className="py-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5A6270] dark:text-[#8E96A4]">
                          <span className="font-semibold text-[#111318] dark:text-white inline-flex items-center gap-1.5 min-w-0">
                            <span className="truncate">
                              {c.userRole === "ceo" ? "CEO" : c.userName}
                            </span>
                            <RoleBadge role={c.userRole} />
                          </span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {new Date(c.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="text-[#111318] dark:text-[#E5E7EB]">{c.text}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleAddComment} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={`Ask as ${user.displayName}...`}
                    className="flex-1 h-9 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] px-3 text-xs text-[#111318] dark:text-white focus:outline-none focus:border-[#17C6B8]"
                  />
                  <button
                    type="submit"
                    disabled={commentBusy || !commentText.trim()}
                    className="h-9 w-9 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] disabled:opacity-45 text-[#090B0E] inline-flex items-center justify-center cursor-pointer"
                    aria-label="Post signal comment"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
