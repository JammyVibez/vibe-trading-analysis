import React, { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, ShieldCheck, Sliders, Wallet } from "lucide-react";
import { fetchJsonWithWarmup, setAuthToken } from "../apiClient";
import { AuthResponse, UserProfile } from "../types";
import { DpxLogo } from "./DpxLogo";

interface OnboardingFlowProps {
  user: UserProfile;
  onCompleted: (payload: AuthResponse) => void;
  onLogout: () => void;
}

const MARKET_OPTIONS = ["Crypto", "Forex", "Gold & Commodities", "US Stocks", "Indices"];
const CAPITAL_PRESETS = [15, 50, 100, 250, 1000, 5000];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  user,
  onCompleted,
  onLogout,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(user.displayName || "");
  const [experienceLevel, setExperienceLevel] = useState<UserProfile["experienceLevel"]>(
    user.experienceLevel || "Intermediate"
  );
  const [tradingStyle, setTradingStyle] = useState<UserProfile["tradingStyle"]>(
    user.tradingStyle || "Intraday"
  );
  const [preferredMarkets, setPreferredMarkets] = useState<string[]>(
    user.preferredMarkets?.length ? user.preferredMarkets : ["Crypto", "Forex"]
  );
  const [startingCapitalInput, setStartingCapitalInput] = useState<string>("15");
  const [defaultRiskPct, setDefaultRiskPct] = useState<number>(user.defaultRiskPct || 1.0);
  const [preferredPlatform, setPreferredPlatform] = useState<UserProfile["preferredPlatform"]>(
    user.preferredPlatform || "TradingView"
  );
  const [preferredAnalysisMode, setPreferredAnalysisMode] =
    useState<UserProfile["preferredAnalysisMode"]>(user.preferredAnalysisMode || "ict_smc");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedCapital = Number(startingCapitalInput);
  const validCapital = Number.isFinite(parsedCapital) && parsedCapital >= 15;
  const riskUsd = validCapital ? Number(((parsedCapital * defaultRiskPct) / 100).toFixed(2)) : 0;

  const toggleMarket = (market: string) => {
    setPreferredMarkets((prev) =>
      prev.includes(market)
        ? prev.length > 1
          ? prev.filter((m) => m !== market)
          : prev
        : [...prev, market]
    );
  };

  const handleFinish = async () => {
    setError(null);
    if (!validCapital) {
      setError("Starting wallet balance must be at least $15.00.");
      setStep(2);
      return;
    }
    setSubmitting(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup<AuthResponse & { detail?: string }>(
        "/api/auth/onboarding",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName: displayName.trim() || user.displayName,
            experienceLevel,
            tradingStyle,
            preferredMarkets,
            startingCapitalUsd: parsedCapital,
            defaultRiskPct,
            preferredPlatform,
            preferredAnalysisMode,
            accountCurrency: "USD",
          }),
        }
      );
      if (!ok) {
        throw new Error(data.detail || "Could not complete onboarding.");
      }
      if (data.token) {
        setAuthToken(data.token);
      }
      onCompleted(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-white text-neutral-950 dark:bg-black dark:text-neutral-100 flex flex-col justify-between p-4 sm:p-10 overflow-x-clip">
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
        <DpxLogo size="md" showSubtitle />
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[40px] px-2 text-xs font-medium text-neutral-500 hover:text-neutral-950 dark:hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
        >
          Sign out<span className="hidden sm:inline"> ({user.email})</span>
        </button>
      </div>

      <div className="max-w-2xl w-full mx-auto my-auto py-6 sm:py-8">
        {/* Progress Indicator */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-6 sm:mb-8">
          {[
            { num: 1, label: "Profile" },
            { num: 2, label: "Wallet ($15+)" },
            { num: 3, label: "Signal Engine" },
          ].map((item) => {
            const active = step === item.num;
            const completed = step > item.num;
            return (
              <div key={item.num} className="space-y-2 min-w-0">
                <div
                  className={`h-1 rounded-full transition ${
                    completed || active
                      ? "bg-emerald-500"
                      : "bg-neutral-200 dark:bg-neutral-800"
                  }`}
                />
                <div
                  className={`text-[11px] sm:text-xs font-medium flex items-center gap-1 sm:gap-1.5 ${
                    active
                      ? "text-neutral-950 dark:text-white"
                      : completed
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-neutral-400"
                  }`}
                >
                  <span className="tabular-nums shrink-0">0{item.num}</span>
                  <span className="truncate">{item.label}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-[#0A0A0A] p-5 sm:p-8 space-y-6">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-display font-bold text-neutral-950 dark:text-white">
                  Tailor your trader profile
                </h1>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                  DPX adapts chart explanations, timeframes, and signal context to your workflow.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black px-3.5 py-2.5 text-sm text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Experience Level
                  </label>
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2">
                    {(["Beginner", "Intermediate", "Systematic"] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setExperienceLevel(lvl)}
                        className={`min-h-[40px] py-2 px-2 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          experienceLevel === lvl
                            ? "bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black border-neutral-950 dark:border-emerald-500"
                            : "bg-white dark:bg-black border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300"
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Primary Style
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["Scalp", "Intraday", "Swing", "Position"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setTradingStyle(st)}
                        className={`py-2 px-2 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          tradingStyle === st
                            ? "bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black border-neutral-950 dark:border-emerald-500"
                            : "bg-white dark:bg-black border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Markets You Trade
                </label>
                <div className="flex flex-wrap gap-2">
                  {MARKET_OPTIONS.map((m) => {
                    const active = preferredMarkets.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => toggleMarket(m)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          active
                            ? "bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                            : "bg-white dark:bg-black border-neutral-300 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400"
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-2xl font-display font-bold text-neutral-950 dark:text-white">
                    Fund your signal wallet ($15 minimum)
                  </h1>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                    Choose the exact starting balance you trade with—from $15 upward. The AI uses
                    this live wallet balance to size every signal, lot, and fractional unit.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  Quick Starting Presets (USD)
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-3">
                  {CAPITAL_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setStartingCapitalInput(String(amt))}
                      className={`py-2 rounded-lg text-xs font-mono font-semibold border transition tabular-nums cursor-pointer ${
                        Number(startingCapitalInput) === amt
                          ? "bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black border-neutral-950 dark:border-emerald-500"
                          : "bg-white dark:bg-black border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-emerald-500/60"
                      }`}
                    >
                      ${amt.toLocaleString()}
                    </button>
                  ))}
                </div>

                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Or Enter Custom Starting Capital ($15.00+)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-neutral-500">
                    $
                  </span>
                  <input
                    type="number"
                    min={15}
                    step="0.01"
                    value={startingCapitalInput}
                    onChange={(e) => setStartingCapitalInput(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black pl-8 pr-4 py-3 text-base font-mono font-semibold text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500 tabular-nums"
                  />
                </div>
                {!validCapital && (
                  <p className="text-xs text-rose-500 mt-1.5">
                    Please enter at least $15.00 to activate micro-capital sizing.
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Risk Per Trade
                  </label>
                  <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {defaultRiskPct}% = ${riskUsd.toFixed(2)} max risk/trade
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {[0.5, 1.0, 1.5, 2.0, 3.0].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setDefaultRiskPct(pct)}
                      className={`min-h-[40px] py-2 rounded-lg text-xs font-mono font-semibold border transition tabular-nums cursor-pointer ${
                        defaultRiskPct === pct
                          ? "bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                          : "bg-white dark:bg-black border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300"
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-4 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                <strong className="text-neutral-950 dark:text-white">How AI uses this:</strong>{" "}
                On a{" "}
                <span className="font-mono text-neutral-950 dark:text-white tabular-nums">
                  ${validCapital ? parsedCapital.toFixed(2) : "15.00"}
                </span>{" "}
                wallet risking{" "}
                <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {defaultRiskPct}% (${riskUsd.toFixed(2)})
                </span>
                , DPX automatically computes fractional crypto quantities and alerts you whenever a
                standard forex 0.01 micro-lot would exceed your risk budget.
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-2xl font-display font-bold text-neutral-950 dark:text-white">
                    Configure your signal engine
                  </h1>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                    Pick your primary execution venue and chart methodology. You can change these
                    anytime in your Profile.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  Primary Broker / Chart Platform
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(["TradingView", "Bybit", "Binance", "Exness", "MetaTrader"] as const).map(
                    (plat) => (
                      <button
                        key={plat}
                        type="button"
                        onClick={() => setPreferredPlatform(plat)}
                        className={`py-2.5 px-2 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          preferredPlatform === plat
                            ? "bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black border-neutral-950 dark:border-emerald-500"
                            : "bg-white dark:bg-black border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300"
                        }`}
                      >
                        {plat}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  Default Signal Methodology
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      id: "ict_smc" as const,
                      title: "ICT + SMC Unified",
                      desc: "Liquidity sweeps, Order Blocks, FVGs, and BOS/CHOCH structure.",
                    },
                    {
                      id: "ict_only" as const,
                      title: "Pure ICT Concepts",
                      desc: "Kill Zones, OTE 0.705, PDH/PDL, and Judas Swings.",
                    },
                    {
                      id: "smc_only" as const,
                      title: "Smart Money Structure",
                      desc: "External/internal swings and fresh Supply & Demand zones.",
                    },
                    {
                      id: "all_combined" as const,
                      title: "Full Quant + ICT + SMC",
                      desc: "All institutional zones combined with EMA, RSI, ADX, and VWAP.",
                    },
                  ].map((modeOpt) => (
                    <button
                      key={modeOpt.id}
                      type="button"
                      onClick={() => setPreferredAnalysisMode(modeOpt.id)}
                      className={`text-left p-3.5 rounded-lg border transition cursor-pointer ${
                        preferredAnalysisMode === modeOpt.id
                          ? "bg-emerald-500/10 border-emerald-500"
                          : "bg-white dark:bg-black border-neutral-300 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-700"
                      }`}
                    >
                      <div className="text-xs font-semibold text-neutral-950 dark:text-white">
                        {modeOpt.title}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                        {modeOpt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    Workspace Summary Ready
                  </div>
                  <div className="text-xs text-neutral-700 dark:text-neutral-300 mt-1 tabular-nums">
                    Starting Wallet: <strong>${parsedCapital.toFixed(2)}</strong> · Risk:{" "}
                    <strong>{defaultRiskPct}% (${riskUsd.toFixed(2)})</strong> · Platform:{" "}
                    <strong>{preferredPlatform}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between pt-4 border-t border-neutral-200 dark:border-neutral-800">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Previous
              </button>
            ) : (
              <span className="text-xs text-neutral-400">Step 1 of 3</span>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 2 && !validCapital) {
                    setError("Starting wallet balance must be at least $15.00.");
                    return;
                  }
                  setError(null);
                  setStep((s) => (s === 1 ? 2 : 3));
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-emerald-400 transition cursor-pointer"
              >
                Continue
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinish}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-600 dark:bg-emerald-500 text-white dark:text-black text-xs font-semibold hover:bg-emerald-500 dark:hover:bg-emerald-400 disabled:opacity-50 transition cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Initializing Studio...
                  </>
                ) : (
                  <>
                    Launch DPX Workspace
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="text-center text-xs text-neutral-500">
        You can top up, withdraw, or reset your starting capital anytime in Portfolio.
      </div>
    </div>
  );
};
