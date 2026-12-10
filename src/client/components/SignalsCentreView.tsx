import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiRequest, formatRoleLabel } from "../apiClient";
import { PlatformViewTab, PublicSignalView, UserProfile } from "../types";

interface SignalsCentreViewProps {
  user: UserProfile;
  onNavigate: (tab: PlatformViewTab) => void;
}

const CATEGORIES = ["All", "Crypto", "Forex", "Gold", "Stocks", "Indices"] as const;

export const SignalsCentreView: React.FC<SignalsCentreViewProps> = ({ user, onNavigate }) => {
  const [signals, setSignals] = useState<PublicSignalView[]>([]);
  const [hasPremiumAccess, setHasPremiumAccess] = useState(false);
  const [category, setCategory] = useState<string>("All");
  const [tierFilter, setTierFilter] = useState<"all" | "free" | "premium">("all");
  const [selectedSignalId, setSelectedSignalId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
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

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C69122] dark:text-[#D6A63D]">
            DPX Signals Centre
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-1">
            Structured Trade Setups &amp; Market Context
          </h1>
          <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#9299A3] mt-1">
            Every setup includes invalidation rules and educational reasoning. Practice setups are not financial advice.
          </p>
        </div>

        {!hasPremiumAccess && (
          <button
            type="button"
            onClick={() => onNavigate("membership")}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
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
                  ? "bg-[#D6A63D] text-[#08090B]"
                  : "border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] text-[#5C6472] dark:text-[#9299A3] hover:text-[#0D1016] dark:hover:text-[#F5F5F5]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] self-start">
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
                  ? "bg-[#F1F3F7] dark:bg-[#1C2026] text-[#0D1016] dark:text-[#F5F5F5]"
                  : "text-[#5C6472] dark:text-[#9299A3]"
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
              className="h-48 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-10 text-center space-y-2">
          <Compass className="w-8 h-8 text-[#C69122] dark:text-[#D6A63D] mx-auto" />
          <div className="text-base font-display font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
            No published signals match this filter yet
          </div>
          <p className="text-xs text-[#5C6472] dark:text-[#9299A3] max-w-md mx-auto">
            DPX Analysts and Admins publish verified Free and Premium educational setups from the Admin Signal Queue.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`${activeSignal ? "lg:col-span-7" : "lg:col-span-12"} grid grid-cols-1 md:grid-cols-2 gap-4`}>
            {filtered.map((sig) => {
              const isSelected = activeSignal?.id === sig.id;
              const isBuy = sig.direction === "BUY";
              return (
                <div
                  key={sig.id}
                  className={`rounded-2xl border p-5 space-y-4 transition ${
                    isSelected
                      ? "border-[#D6A63D] bg-[#FFFFFF] dark:bg-[#15181D]"
                      : "border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D]"
                  }`}
                >
                  {/* Card Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#5C6472] dark:text-[#9299A3]">
                        <span>{sig.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{sig.timeframe.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sig.tier === "premium" ? "Premium" : "Free"}</span>
                      </div>
                      <h2 className="text-lg font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5">
                        {sig.symbol}
                      </h2>
                    </div>

                    {sig.locked ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">
                        <Lock className="w-3.5 h-3.5" />
                        Locked
                      </div>
                    ) : (
                      <div
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-bold ${
                          isBuy
                            ? "bg-[#20B879]/15 text-[#169C65] dark:text-[#20B879]"
                            : "bg-[#E05C65]/15 text-[#CF444E] dark:text-[#E05C65]"
                        }`}
                      >
                        {isBuy ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                        {sig.direction}
                      </div>
                    )}
                  </div>

                  {sig.locked ? (
                    /* Paywalled Signal View */
                    <div className="space-y-4">
                      <p className="text-xs text-[#5C6472] dark:text-[#9299A3] leading-relaxed">
                        {sig.previewSummary}
                      </p>
                      <div className="rounded-xl border border-[#D6A63D]/35 bg-[#D6A63D]/8 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">
                          <Lock className="w-4 h-4 shrink-0" />
                          Premium Members Only
                        </div>
                        <p className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                          Upgrade to view exact Entry Zone, Stop Loss, Take Profit levels, R:R, and full ICT/SMC breakdown.
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate("membership")}
                          className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold transition cursor-pointer"
                        >
                          Upgrade Now
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Unlocked Signal Details */
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5 text-xs font-mono tabular-nums">
                        <div className="rounded-xl bg-[#F8F9FB] dark:bg-[#1C2026] p-2.5">
                          <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#9299A3]">Entry</div>
                          <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5 truncate">
                            {sig.entryZone}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F8F9FB] dark:bg-[#1C2026] p-2.5">
                          <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#9299A3]">Stop Loss</div>
                          <div className="font-semibold text-[#CF444E] dark:text-[#E05C65] mt-0.5 truncate">
                            {sig.stopLoss}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F8F9FB] dark:bg-[#1C2026] p-2.5">
                          <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#9299A3]">Take Profit</div>
                          <div className="font-semibold text-[#169C65] dark:text-[#20B879] mt-0.5 truncate">
                            {sig.takeProfit1}
                            {sig.takeProfit2 ? ` · ${sig.takeProfit2}` : ""}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F8F9FB] dark:bg-[#1C2026] p-2.5">
                          <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#9299A3]">R:R &amp; Status</div>
                          <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5">
                            {sig.riskRewardRatio} · {sig.outcomeStatus.replace("_", " ")}
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-[#5C6472] dark:text-[#9299A3] line-clamp-2 leading-relaxed">
                        {sig.previewSummary}
                      </p>

                      <div className="flex items-center justify-between pt-2 border-t border-[#E3E7EE] dark:border-[#292D34] text-xs">
                        <span className="text-[#5C6472] dark:text-[#9299A3]">
                          Confidence {sig.confidenceScore}% · {sig.commentsCount} notes
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedSignalId(isSelected ? null : sig.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-[#F1F3F7] dark:bg-[#1C2026] hover:text-[#C69122] dark:hover:text-[#D6A63D] font-semibold transition cursor-pointer"
                        >
                          {isSelected ? "Close Breakdown" : "Study Setup"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Signal Breakdown & Discussion Drawer */}
          {activeSignal && !activeSignal.locked && (
            <div className="lg:col-span-5 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-5 space-y-5 lg:sticky lg:top-20">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E3E7EE] dark:border-[#292D34]">
                <div>
                  <div className="text-xs font-semibold text-[#0E9F93] dark:text-[#17C6B8]">
                    Educational Breakdown · {activeSignal.createdByName}
                  </div>
                  <h3 className="text-xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5">
                    {activeSignal.symbol} ({activeSignal.direction})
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

              {activeSignal.chartImageUrl && (
                <div className="rounded-xl overflow-hidden border border-[#E3E7EE] dark:border-[#292D34]">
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
                    <p className="text-[#5C6472] dark:text-[#9299A3]">{activeSignal.marketContext}</p>
                  </div>
                )}

                {activeSignal.educationalExplanation && (
                  <div>
                    <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] mb-1">
                      Why This Setup Exists
                    </div>
                    <p className="text-[#5C6472] dark:text-[#9299A3]">
                      {activeSignal.educationalExplanation}
                    </p>
                  </div>
                )}

                {activeSignal.invalidationLevel && (
                  <div className="rounded-xl border border-[#E6AD43]/40 bg-[#E6AD43]/10 p-3 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#C88D1D] dark:text-[#E6AD43] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                        Invalidation Rule
                      </div>
                      <div className="text-[#5C6472] dark:text-[#9299A3]">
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
                        <li key={idx} className="flex items-start gap-2 text-[#5C6472] dark:text-[#9299A3]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#17C6B8] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Signal Discussion */}
              <div className="pt-4 border-t border-[#E3E7EE] dark:border-[#292D34] space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                  <MessageSquare className="w-3.5 h-3.5 text-[#D6A63D]" />
                  Signal Discussion ({activeSignal.comments.length})
                </div>

                <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                  {activeSignal.comments.length === 0 ? (
                    <div className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                      No questions yet. Ask about the structure or invalidation below.
                    </div>
                  ) : (
                    activeSignal.comments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-xl bg-[#F8F9FB] dark:bg-[#1C2026] p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px] text-[#5C6472] dark:text-[#9299A3]">
                          <span className="font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                            {c.userName} · {formatRoleLabel(c.userRole)}
                          </span>
                          <span>{new Date(c.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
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
                    className="flex-1 min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#111317] px-3 text-xs text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#D6A63D]"
                  />
                  <button
                    type="submit"
                    disabled={commentBusy || !commentText.trim()}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] disabled:opacity-45 text-[#08090B] inline-flex items-center justify-center cursor-pointer"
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
