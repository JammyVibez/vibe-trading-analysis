import React, { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Compass,
  GraduationCap,
  MessageSquare,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trophy,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { WatchlistScanItem } from "../types";
import { DpxLogo } from "./DpxLogo";
import { SplashGlobeArtwork } from "./DpxArtwork";
import heroTerminalImg from "../../assets/images/hero_dpx_terminal_1796772164141.jpg";
import capitalPrecisionImg from "../../assets/images/dpx_capital_precision_1796772163555.jpg";
import analystPortraitImg from "../../assets/images/dpx_analyst_portrait_1796772166079.jpg";

interface LandingPageProps {
  dark: boolean;
  onToggleTheme: () => void;
  onStartOnboarding: () => void;
  onOpenAuth: (mode: "login" | "register") => void;
}

function formatPrice(val: number): string {
  if (Math.abs(val) >= 1000) return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (Math.abs(val) >= 10) return val.toFixed(2);
  if (Math.abs(val) >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

export const LandingPage: React.FC<LandingPageProps> = ({
  dark,
  onToggleTheme,
  onStartOnboarding,
  onOpenAuth,
}) => {
  const [liveItems, setLiveItems] = useState<WatchlistScanItem[]>([]);
  const [scanTime, setScanTime] = useState<string>("");
  const [scanLoading, setScanLoading] = useState<boolean>(true);
  const [scanError, setScanError] = useState<string | null>(null);

  const loadLiveMarketSnapshot = async () => {
    setScanLoading(true);
    setScanError(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup<{
        items?: WatchlistScanItem[];
        scannedAt?: string;
        detail?: string;
      }>("/api/market-scan?category=all&timeframe=4h");
      if (!ok || !Array.isArray(data.items)) {
        throw new Error(data.detail || "Live market feeds temporarily unavailable.");
      }
      setLiveItems(data.items.slice(0, 6));
      setScanTime(data.scannedAt || new Date().toISOString());
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Could not reach live feeds.");
    } finally {
      setScanLoading(false);
    }
  };

  useEffect(() => {
    void loadLiveMarketSnapshot();
  }, []);

  return (
    <div className="min-h-[100dvh] bg-[#F8F9FB] text-[#0D1016] dark:bg-[#08090B] dark:text-[#F5F5F5] overflow-x-clip">
      {/* 3-Zone Header */}
      <header className="sticky top-0 z-40 bg-[#FFFFFF]/90 dark:bg-[#08090B]/90 backdrop-blur-md border-b border-[#E3E7EE] dark:border-[#292D34]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4 md:gap-8">
          <DpxLogo size="md" />

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5C6472] dark:text-[#9299A3]">
            <a
              href="#pillars"
              className="hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition whitespace-nowrap shrink-0"
            >
              Academy
            </a>
            <a
              href="#live-pulse"
              className="hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition whitespace-nowrap shrink-0"
            >
              Live Markets
            </a>
            <a
              href="#signals-community"
              className="hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition whitespace-nowrap shrink-0"
            >
              Signals &amp; Spaces
            </a>
            <a
              href="#membership"
              className="hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition whitespace-nowrap shrink-0"
            >
              Membership
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] text-[#5C6472] dark:text-[#9299A3] hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition cursor-pointer shrink-0"
              aria-label="Toggle color theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="min-h-[40px] text-xs sm:text-sm font-medium text-[#0D1016] dark:text-[#F5F5F5] hover:text-[#C69122] dark:hover:text-[#D6A63D] px-2.5 sm:px-3 py-2 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onStartOnboarding}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs sm:text-sm font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get Started
              <ArrowRight className="w-3.5 h-3.5 hidden min-[390px]:inline-block" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section (Inspired by Screen 1 & 2) */}
      <section className="relative overflow-hidden border-b border-[#E3E7EE] dark:border-[#292D34]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 min-w-0 space-y-5 sm:space-y-6">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C69122] dark:text-[#D6A63D]">
                Trading · Learning · Growth
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[3.35rem] font-display font-bold tracking-tight leading-[1.08] text-balance text-[#0D1016] dark:text-[#F5F5F5]">
                Learn. Analyse. Grow with guided market education.
              </h1>

              <p className="text-base sm:text-lg text-[#5C6472] dark:text-[#9299A3] leading-relaxed max-w-xl">
                DPX brings together structured <strong className="text-[#0D1016] dark:text-[#F5F5F5] font-semibold">DPX Academy courses</strong>,
                transparent <strong className="text-[#0D1016] dark:text-[#F5F5F5] font-semibold">educational trade signals</strong>,
                real-time <strong className="text-[#0D1016] dark:text-[#F5F5F5] font-semibold">community spaces</strong>, and
                your personal <strong className="text-[#0D1016] dark:text-[#F5F5F5] font-semibold">DPX AI learning assistant</strong>.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onStartOnboarding}
                  className="min-h-[48px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  Get Started
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth("login")}
                  className="min-h-[48px] inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] text-sm font-medium text-[#0D1016] dark:text-[#F5F5F5] hover:border-[#D6A63D] transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  Sign In to Account
                </button>
              </div>

              <div className="pt-4 border-t border-[#E3E7EE] dark:border-[#292D34] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] text-sm">
                    7 Spaces
                  </div>
                  <div className="text-[#5C6472] dark:text-[#9299A3]">Live community rooms</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] text-sm">
                    ICT &amp; SMC
                  </div>
                  <div className="text-[#5C6472] dark:text-[#9299A3]">Structured curriculum</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] text-sm">
                    DPX AI Tutor
                  </div>
                  <div className="text-[#5C6472] dark:text-[#9299A3]">24/7 concept guidance</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#C69122] dark:text-[#D6A63D] text-sm tabular-nums">
                    ₦5,000/mo
                  </div>
                  <div className="text-[#5C6472] dark:text-[#9299A3]">Premium membership</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 min-w-0">
              <div className="rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#292D34] bg-[#111317] relative aspect-16/10">
                <img
                  src={heroTerminalImg}
                  alt="DPX financial education and chart intelligence workspace"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08090B]/90 via-[#08090B]/30 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-2 text-xs">
                  <div>
                    <div className="text-[#D6A63D] font-semibold">
                      DPX Financial Education &amp; Signal Hub
                    </div>
                    <div className="text-[#D8DCE3] text-[11px] mt-0.5">
                      Academy Lessons · Community Discussions · Signals · AI Mentor
                    </div>
                  </div>
                  <span className="text-[#17C6B8] font-mono text-[11px]">Crypto · Forex · Gold · Stocks</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="hidden dark:block -mt-12 opacity-80">
          <SplashGlobeArtwork className="h-24 sm:h-28" />
        </div>
      </section>

      {/* Live Market Snapshot */}
      <section
        id="live-pulse"
        className="border-b border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] py-12"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0E9F93] dark:text-[#17C6B8]">
                Live Market Pulse
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#0D1016] dark:text-[#F5F5F5] mt-1">
                Real-time market context across Crypto, Forex, and Gold
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#5C6472] dark:text-[#9299A3] font-mono tabular-nums">
              {scanTime && <span>Updated {scanTime.slice(11, 19)} UTC</span>}
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                disabled={scanLoading}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] text-[#0D1016] dark:text-[#F5F5F5] hover:border-[#D6A63D] transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanLoading ? "animate-spin" : ""}`} />
                Refresh Feed
              </button>
            </div>
          </div>

          {scanLoading && liveItems.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="h-24 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-4 flex flex-col justify-between animate-pulse"
                >
                  <div className="h-3 w-20 bg-[#E3E7EE] dark:bg-[#292D34] rounded" />
                  <div className="h-5 w-24 bg-[#E3E7EE] dark:bg-[#292D34] rounded" />
                </div>
              ))}
            </div>
          ) : scanError && liveItems.length === 0 ? (
            <div className="rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-4 text-xs text-[#5C6472] dark:text-[#9299A3] flex flex-wrap items-center justify-between gap-2">
              <span>{scanError}</span>
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                className="font-semibold text-[#C69122] dark:text-[#D6A63D] cursor-pointer"
              >
                Retry Live Scan
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 font-mono tabular-nums">
              {liveItems.map((item) => {
                const up = item.changePct >= 0;
                return (
                  <div
                    key={item.symbol}
                    className="rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                        {item.symbol} <span className="text-[#5C6472] dark:text-[#9299A3] font-normal text-xs">· {item.timeframe.toUpperCase()}</span>
                      </div>
                      <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#9299A3] truncate mt-0.5">
                        {item.quantBias} · {item.trend}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                        ${formatPrice(item.lastPrice)}
                      </div>
                      <div
                        className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                          up ? "text-[#169C65] dark:text-[#20B879]" : "text-[#CF444E] dark:text-[#E05C65]"
                        }`}
                      >
                        {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                        {up ? "+" : ""}
                        {item.changePct.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Core Pillars */}
      <section id="pillars" className="max-w-7xl mx-auto px-4 sm:px-8 py-14 lg:py-20 space-y-10">
        <div className="max-w-3xl space-y-3">
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C69122] dark:text-[#D6A63D]">
            Inside DPX
          </div>
          <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-balance text-[#0D1016] dark:text-[#F5F5F5]">
            Built for structured learning, community accountability, and disciplined execution.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              icon: GraduationCap,
              title: "DPX Academy LMS",
              desc: "Step-by-step modules on Trading Basics, ICT Concepts, Risk Management, and Psychology with video lessons, personal notes, and lesson Q&A.",
            },
            {
              icon: Compass,
              title: "Transparent Signal Centre",
              desc: "Follow Free and Premium market setups with clear Entry, Stop Loss, Take Profit, R:R, and plain-English educational breakdowns.",
            },
            {
              icon: MessageSquare,
              title: "7 Real-Time Community Spaces",
              desc: "Discuss charts in Learning Discussions, Market Education, Success Stories, New Students Lounge, and connect directly with DPX mentors.",
            },
            {
              icon: BookOpen,
              title: "DPX AI Tutor & Practice Labs",
              desc: "Ask DPX AI to explain concepts like FVG, Order Blocks, and liquidity, plus practice setups inside the Paper Journal & Backtest Lab.",
            },
            {
              icon: Trophy,
              title: "Weekly Quizzes & Challenges",
              desc: "Test your understanding through interactive weekly challenges, maintain study streaks, and climb the educational XP leaderboard.",
            },
            {
              icon: ShieldCheck,
              title: "Direct Access to DPX Team",
              desc: "Reach DPX Mentors, Instructors, Admin Team, CEO Desk, and Customer Support through private direct messaging threads.",
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-6 space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-[#D6A63D]/12 text-[#C69122] dark:text-[#D6A63D] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-display font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                  {feat.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#5C6472] dark:text-[#9299A3]">
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Visual Feature Split */}
      <section
        id="signals-community"
        className="border-y border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] py-14 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 min-w-0">
            <div className="rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#292D34] aspect-4/3">
              <img
                src={capitalPrecisionImg}
                alt="Disciplined capital risk sizing and educational trade review"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0E9F93] dark:text-[#17C6B8]">
              Learn Before You Risk
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance text-[#0D1016] dark:text-[#F5F5F5]">
              Every signal teaches why the setup exists — not just where to click.
            </h2>
            <p className="text-sm sm:text-base text-[#5C6472] dark:text-[#9299A3] leading-relaxed">
              Whether you are starting out or refining Smart Money Concepts, DPX pairs actionable
              market context with invalidation logic, Paper Journal tracking, and mentor Q&amp;A so
              you understand the structure behind every decision.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onStartOnboarding}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer"
              >
                Start Your Learning Path
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Membership Preview */}
      <section id="membership" className="max-w-7xl mx-auto px-4 sm:px-8 py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C69122] dark:text-[#D6A63D]">
              DPX Membership
            </div>
            <h2 className="text-3xl font-display font-bold tracking-tight text-balance text-[#0D1016] dark:text-[#F5F5F5]">
              Start free, or unlock full DPX Premium for ₦5,000 / month.
            </h2>
            <p className="text-sm sm:text-base text-[#5C6472] dark:text-[#9299A3] leading-relaxed max-w-2xl">
              Free accounts include introductory Academy modules, public signals, 6 community rooms,
              DPX AI learning Q&amp;A, Paper Journal, and Backtest Lab. Upgrade anytime via Paystack
              to unlock all Premium signals, advanced courses, exclusive challenges, and the Premium
              Community lounge.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onStartOnboarding}
                className="min-h-[44px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer"
              >
                Create Free Account
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] text-sm font-medium text-[#0D1016] dark:text-[#F5F5F5] hover:border-[#D6A63D] transition cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D]">
              <div className="aspect-4/3 overflow-hidden">
                <img
                  src={analystPortraitImg}
                  alt="DPX Academy member studying market structure"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 border-t border-[#E3E7EE] dark:border-[#292D34]">
                <div className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">
                  Verified Paystack Checkout · Instant Access
                </div>
                <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5] mt-1">
                  Transparent educational platform · Zero guaranteed-profit claims
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E3E7EE] dark:border-[#292D34] py-8 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C6472] dark:text-[#9299A3]">
          <DpxLogo size="sm" />
          <div className="text-center">
            DPX provides financial education and analytical market commentary, not personalized investment advice.
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onStartOnboarding}
              className="hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition cursor-pointer"
            >
              Get Started
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
