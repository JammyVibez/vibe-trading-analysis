import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  GraduationCap,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiRequest } from "../apiClient";
import { PlatformViewTab, PublicSignalView, UserProfile } from "../types";
import { RoleBadge } from "./RoleBadge";

interface SignalsCentreViewProps {
  user: UserProfile;
  onNavigate: (tab: PlatformViewTab) => void;
}

const CATEGORIES = ["All", "Crypto", "Forex", "Gold", "Stocks", "Indices"] as const;

function buildTradeTicketText(sig: PublicSignalView): string {
  const lines = [
    `${sig.symbol} · ${sig.direction} (${sig.timeframe.toUpperCase()})`,
    `Entry: ${sig.entryZone || "-"}`,
    `Stop Loss: ${sig.stopLoss || "-"}`,
    `Take Profit 1: ${sig.takeProfit1 || "-"}`,
  ];
  if (sig.takeProfit2) {
    lines.push(`Take Profit 2: ${sig.takeProfit2}`);
  }
  if (sig.riskRewardRatio) {
    lines.push(`R:R: ${sig.riskRewardRatio}`);
  }
  if (sig.invalidationLevel) {
    lines.push(`Invalidation: ${sig.invalidationLevel}`);
  }
  return lines.join("\n");
}

function outcomeBadgeClass(status: PublicSignalView["outcomeStatus"]): string {
  switch (status) {
    case "TP_HIT":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    case "SL_HIT":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30";
    case "INVALIDATED":
    case "CLOSED":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
    default:
      return "bg-[#17C6B8]/12 text-[#0B847A] dark:text-[#17C6B8] border-[#17C6B8]/30";
  }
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
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-sans font-bold transition cursor-pointer shrink-0 ${
          isCopied
            ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
            : "bg-white dark:bg-[#0E1014] border border-[#E3E7EE] dark:border-[#242933] text-[#5C6472] dark:text-[#9CA3AF] hover:border-[#17C6B8] hover:text-[#17C6B8]"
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
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
            DPX Signals Centre
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-1">
            Ready-to-Copy Trade Tickets &amp; Why They Work
          </h1>
          <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#8B93A1] mt-1">
            Tap Copy on any Entry, Stop Loss, or Take Profit to paste straight into your broker—and study the market teaching behind every call.
          </p>
        </div>

        {!hasPremiumAccess && (
          <button
            type="button"
            onClick={() => onNavigate("membership")}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] text-[#08090B] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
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
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? "bg-[#17C6B8] text-[#08090B]"
                  : "border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-[#F5F5F5]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] self-start">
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
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                tierFilter === t.id
                  ? "bg-[#F1F3F7] dark:bg-[#161920] text-[#0D1016] dark:text-[#F5F5F5]"
                  : "text-[#5C6472] dark:text-[#8B93A1]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-3 text-xs text-[#CF444E] dark:text-[#E05C65]">
          {error}
        </div>
      )}

      {/* Signal Feed Grid */}
      {loading && signals.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-64 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-10 text-center space-y-2">
          <Compass className="w-8 h-8 text-[#0B847A] dark:text-[#17C6B8] mx-auto" />
          <div className="text-base font-display font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
            No published signals match this filter yet
          </div>
          <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] max-w-md mx-auto">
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
              const teachingCopy =
                sig.educationalExplanation ||
                sig.marketContext ||
                sig.previewSummary ||
                "Structured institutional liquidity setup following higher-timeframe order flow.";
              const ticketCopied = copiedKey === `ticket-${sig.id}`;

              return (
                <div
                  key={sig.id}
                  className={`rounded-2xl border p-5 space-y-4 transition ${
                    isSelected
                      ? "border-[#17C6B8] bg-[#FFFFFF] dark:bg-[#0E1014] shadow-lg shadow-[#17C6B8]/5"
                      : "border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014]"
                  }`}
                >
                  {/* Card Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                        <span className="font-semibold text-[#0D1016] dark:text-white/80">
                          {sig.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold">{sig.timeframe.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            sig.tier === "premium" ? "text-[#D6A63D]" : "text-[#17C6B8]"
                          }`}
                        >
                          {sig.tier === "premium" ? "VIP Signal" : "Free"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${outcomeBadgeClass(
                            sig.outcomeStatus
                          )}`}
                        >
                          {sig.outcomeStatus.replace("_", " ")}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-1">
                        <h2 className="text-xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] tracking-tight">
                          {sig.symbol}
                        </h2>
                        {!sig.locked && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(`sym-${sig.id}`, sig.symbol)}
                            className="p-1 rounded-md text-[#5C6472] hover:text-[#17C6B8] cursor-pointer"
                            title="Copy symbol"
                          >
                            {copiedKey === `sym-${sig.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                        <span>Analyst:</span>
                        <span className="font-semibold text-[#0D1016] dark:text-white">
                          {sig.createdByName}
                        </span>
                        <RoleBadge
                          role={sig.createdByName.toLowerCase() === "ceo" ? "ceo" : "admin"}
                        />
                      </div>
                    </div>

                    {sig.locked ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#17C6B8]/10 border border-[#17C6B8]/25 text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] shrink-0">
                        <Lock className="w-3.5 h-3.5" />
                        Locked
                      </div>
                    ) : (
                      <div
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-mono font-bold shrink-0 ${
                          isBuy
                            ? "bg-[#20B879]/15 text-[#169C65] dark:text-[#20B879] border border-[#20B879]/30"
                            : "bg-[#E05C65]/15 text-[#CF444E] dark:text-[#E05C65] border border-[#E05C65]/30"
                        }`}
                      >
                        {isBuy ? (
                          <TrendingUp className="w-4 h-4" />
                        ) : (
                          <TrendingDown className="w-4 h-4" />
                        )}
                        {sig.direction}
                      </div>
                    )}
                  </div>

                  {sig.locked ? (
                    /* Paywalled Signal View */
                    <div className="space-y-4">
                      <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] leading-relaxed">
                        {sig.previewSummary}
                      </p>
                      <div className="rounded-xl border border-[#17C6B8]/35 bg-[#17C6B8]/8 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                          <Lock className="w-4 h-4 shrink-0" />
                          DPX VIP Members Only
                        </div>
                        <p className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                          Upgrade to copy exact Entry Zone, Stop Loss, Take Profit levels, R:R, and read the full ICT/SMC teaching breakdown.
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate("membership")}
                          className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] text-[#08090B] text-xs font-semibold transition cursor-pointer"
                        >
                          Upgrade Now
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Unlocked Signal Card: Instant Copy Ticket + Inline Teaching & Why */
                    <div className="space-y-3.5">
                      {/* Quick Copy Trade Ticket Bar */}
                      <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#13161C] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6472] dark:text-[#8B93A1]">
                            Execution Levels · {sig.riskRewardRatio || "1:2"} R:R
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(`ticket-${sig.id}`, buildTradeTicketText(sig))
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                              ticketCopied
                                ? "bg-emerald-500 text-black"
                                : "bg-[#17C6B8] hover:bg-[#22D7C8] text-black"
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

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                          <div className="rounded-xl bg-white dark:bg-[#0B0D11] border border-[#E3E7EE]/80 dark:border-[#20242C] px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] font-sans text-[#5C6472] dark:text-[#8B93A1]">
                                Entry Zone
                              </div>
                              <div className="font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                                {sig.entryZone}
                              </div>
                            </div>
                            {renderCopyButton(`entry-${sig.id}`, sig.entryZone, "Entry")}
                          </div>

                          <div className="rounded-xl bg-white dark:bg-[#0B0D11] border border-[#E3E7EE]/80 dark:border-[#20242C] px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] font-sans text-[#5C6472] dark:text-[#8B93A1]">
                                Stop Loss
                              </div>
                              <div className="font-bold text-[#CF444E] dark:text-[#E05C65] truncate">
                                {sig.stopLoss}
                              </div>
                            </div>
                            {renderCopyButton(`sl-${sig.id}`, sig.stopLoss, "Stop Loss")}
                          </div>

                          <div className="rounded-xl bg-white dark:bg-[#0B0D11] border border-[#E3E7EE]/80 dark:border-[#20242C] px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] font-sans text-[#5C6472] dark:text-[#8B93A1]">
                                Take Profit 1
                              </div>
                              <div className="font-bold text-[#169C65] dark:text-[#20B879] truncate">
                                {sig.takeProfit1}
                              </div>
                            </div>
                            {renderCopyButton(`tp1-${sig.id}`, sig.takeProfit1, "TP1")}
                          </div>

                          {sig.takeProfit2 ? (
                            <div className="rounded-xl bg-white dark:bg-[#0B0D11] border border-[#E3E7EE]/80 dark:border-[#20242C] px-3 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-sans text-[#5C6472] dark:text-[#8B93A1]">
                                  Take Profit 2
                                </div>
                                <div className="font-bold text-[#169C65] dark:text-[#20B879] truncate">
                                  {sig.takeProfit2}
                                </div>
                              </div>
                              {renderCopyButton(`tp2-${sig.id}`, sig.takeProfit2, "TP2")}
                            </div>
                          ) : (
                            <div className="rounded-xl bg-white dark:bg-[#0B0D11] border border-[#E3E7EE]/80 dark:border-[#20242C] px-3 py-2 flex items-center justify-between gap-2">
                              <div>
                                <div className="text-[10px] font-sans text-[#5C6472] dark:text-[#8B93A1]">
                                  Confidence
                                </div>
                                <div className="font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                                  {sig.confidenceScore ?? 80}% Conviction
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Teaching & Why Inline Educational Block */}
                      <div className="rounded-2xl border border-[#17C6B8]/25 bg-[#17C6B8]/[0.05] p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0B847A] dark:text-[#17C6B8]">
                            <GraduationCap className="w-3.5 h-3.5" />
                            Teaching &amp; Why This Setup
                          </span>
                          {sig.confidenceScore !== null && (
                            <span className="text-[10px] font-mono text-[#5C6472] dark:text-[#8B93A1]">
                              {sig.confidenceScore}% score
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#0D1016] dark:text-[#E5E7EB] leading-relaxed line-clamp-3">
                          {teachingCopy}
                        </p>
                        {sig.invalidationLevel && (
                          <div className="text-[11px] text-[#8C6512] dark:text-[#E6AD43] flex items-start gap-1.5 pt-0.5">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              <strong>Invalidation:</strong> {sig.invalidationLevel}
                            </span>
                          </div>
                        )}
                        {sig.ictSmcEvidence.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {sig.ictSmcEvidence.slice(0, 3).map((ev, i) => (
                              <span
                                key={i}
                                className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0E1014] border border-[#E3E7EE] dark:border-[#242933] text-[10px] text-[#5C6472] dark:text-[#9CA3AF]"
                              >
                                {ev}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#E3E7EE] dark:border-[#20242C] text-xs">
                        <span className="text-[#5C6472] dark:text-[#8B93A1] inline-flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-[#17C6B8]" />
                          {sig.commentsCount} discussion {sig.commentsCount === 1 ? "note" : "notes"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedSignalId(isSelected ? null : sig.id)}
                          className="min-h-[36px] px-3.5 rounded-xl bg-[#F1F3F7] dark:bg-[#161920] hover:text-[#0B847A] dark:hover:text-[#17C6B8] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <BookOpenCheck className="w-3.5 h-3.5 text-[#17C6B8]" />
                          {isSelected ? "Close Study Drawer" : "Full Breakdown & Chat"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Signal Breakdown, Teaching & Discussion Drawer */}
          {activeSignal && !activeSignal.locked && (
            <div className="lg:col-span-5 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-5 space-y-5 lg:sticky lg:top-20">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E3E7EE] dark:border-[#20242C]">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                    <span>Teaching &amp; Setup · {activeSignal.createdByName}</span>
                    <RoleBadge
                      role={activeSignal.createdByName.toLowerCase() === "ceo" ? "ceo" : "admin"}
                    />
                  </div>
                  <h3 className="text-xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-1">
                    {activeSignal.symbol} ({activeSignal.direction} · {activeSignal.timeframe.toUpperCase()})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSignalId(null)}
                  className="text-xs text-[#5C6472] hover:text-[#0D1016] dark:hover:text-[#F5F5F5] cursor-pointer"
                >
                  Close
                </button>
              </div>

              {/* Copy Full Ticket Action Inside Drawer */}
              <div className="rounded-xl bg-[#F8F9FB] dark:bg-[#161920] p-3 flex items-center justify-between gap-3 text-xs">
                <div className="font-mono space-y-0.5 min-w-0">
                  <div className="truncate">
                    <span className="text-[#5C6472]">Entry:</span>{" "}
                    <strong className="text-[#0D1016] dark:text-white">{activeSignal.entryZone}</strong>
                  </div>
                  <div className="truncate">
                    <span className="text-[#5C6472]">SL:</span>{" "}
                    <strong className="text-[#E05C65]">{activeSignal.stopLoss}</strong> ·{" "}
                    <span className="text-[#5C6472]">TP:</span>{" "}
                    <strong className="text-[#20B879]">
                      {activeSignal.takeProfit1}
                      {activeSignal.takeProfit2 ? ` / ${activeSignal.takeProfit2}` : ""}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(`drawer-${activeSignal.id}`, buildTradeTicketText(activeSignal))
                  }
                  className="px-3 py-2 rounded-xl bg-[#17C6B8] text-black font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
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
                <div className="rounded-xl overflow-hidden border border-[#E3E7EE] dark:border-[#20242C]">
                  <img
                    src={activeSignal.chartImageUrl}
                    alt={`${activeSignal.symbol} chart setup`}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-64 object-cover"
                  />
                </div>
              )}

              <div className="space-y-3 text-xs leading-relaxed">
                {activeSignal.marketContext && (
                  <div>
                    <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] mb-1">
                      Market Context
                    </div>
                    <p className="text-[#5C6472] dark:text-[#8B93A1]">{activeSignal.marketContext}</p>
                  </div>
                )}

                <div>
                  <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] mb-1">
                    Teaching &amp; Why This Setup Exists
                  </div>
                  <p className="text-[#5C6472] dark:text-[#8B93A1]">
                    {activeSignal.educationalExplanation ||
                      activeSignal.previewSummary ||
                      "Wait for price to tap the marked entry zone cleanly and protect downside strictly at invalidation."}
                  </p>
                </div>

                {activeSignal.invalidationLevel && (
                  <div className="rounded-xl border border-[#E6AD43]/40 bg-[#E6AD43]/10 p-3 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#C88D1D] dark:text-[#E6AD43] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                        Invalidation Rule
                      </div>
                      <div className="text-[#5C6472] dark:text-[#8B93A1]">
                        {activeSignal.invalidationLevel}
                      </div>
                    </div>
                  </div>
                )}

                {activeSignal.ictSmcEvidence.length > 0 && (
                  <div>
                    <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] mb-1.5">
                      ICT / SMC Evidence
                    </div>
                    <ul className="space-y-1">
                      {activeSignal.ictSmcEvidence.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-[#5C6472] dark:text-[#8B93A1]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#17C6B8] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Signal Discussion */}
              <div className="pt-4 border-t border-[#E3E7EE] dark:border-[#20242C] space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                  <MessageSquare className="w-3.5 h-3.5 text-[#17C6B8]" />
                  Signal Discussion ({activeSignal.comments.length})
                </div>

                <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                  {activeSignal.comments.length === 0 ? (
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                      No questions yet. Ask about the structure or invalidation below.
                    </div>
                  ) : (
                    activeSignal.comments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-xl bg-[#F8F9FB] dark:bg-[#161920] p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                          <span className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] inline-flex items-center gap-1.5 min-w-0">
                            <span className="truncate">
                              {c.userRole === "ceo" ? "CEO" : c.userName}
                            </span>
                            <RoleBadge role={c.userRole} />
                          </span>
                          <span className="shrink-0">
                            {new Date(c.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="text-[#0D1016] dark:text-[#F5F5F5]">{c.text}</p>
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
                    className="flex-1 min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-xs text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
                  />
                  <button
                    type="submit"
                    disabled={commentBusy || !commentText.trim()}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] disabled:opacity-45 text-[#08090B] inline-flex items-center justify-center cursor-pointer"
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
