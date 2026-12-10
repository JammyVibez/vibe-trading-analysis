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
import { LiveLandingChart } from "./LiveLandingChart";
import heroTerminalImg from "../../assets/images/hero_dpx_terminal_1796772164141.jpg";
import capitalPrecisionImg from "../../assets/images/dpx_capital_precision_1796772163555.jpg";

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
    <div className="min-h-[100dvh] bg-[#F8F9FB] text-[#0D1016] dark:bg-[#000000] dark:text-[#F5F7FA] overflow-x-clip">
      {/* Minimal Header */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-black/90 backdrop-blur-md border-b border-[#E3E7EE] dark:border-[#20242C]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <DpxLogo size="md" />

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5C6472] dark:text-[#8B93A1]">
            <a href="#live-pulse" className="hover:text-[#0D1016] dark:hover:text-white transition">
              Live Markets
            </a>
            <a href="#pillars" className="hover:text-[#0D1016] dark:hover:text-white transition">
              Academy &amp; AI
            </a>
            <a href="#signals-community" className="hover:text-[#0D1016] dark:hover:text-white transition">
              Signals
            </a>
            <a href="#membership" className="hover:text-[#0D1016] dark:hover:text-white transition">
              Membership
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-white transition cursor-pointer shrink-0"
              aria-label="Toggle color theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#17C6B8] hover:opacity-90 text-black text-xs sm:text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-black hover:opacity-90 text-xs sm:text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create account
            </button>
          </div>
        </div>
      </header>

      {/* Audacious Reference Hero */}
      <section className="relative overflow-hidden border-b border-[#E3E7EE] dark:border-[#20242C] dark:bg-[#000000]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 dark:opacity-100"
          style={{
            background:
              "radial-gradient(60% 50% at 62% 38%, rgba(23,198,184,0.22) 0%, rgba(23,198,184,0.06) 45%, rgba(0,0,0,0) 75%)",
          }}
        />
        <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-14 lg:pt-14 lg:pb-20 relative z-10">
          <div className="text-center lg:text-left text-[11px] font-mono font-semibold uppercase tracking-[0.28em] text-[#5C6472] dark:text-[#9CA3AF] mb-6">
            TRADE &nbsp;|&nbsp; LEARN &nbsp;|&nbsp; EARN &nbsp;|&nbsp; BELONG
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 min-w-0 space-y-5 text-center lg:text-left">
              <h1 className="font-display font-black tracking-tight uppercase leading-[0.95] text-4xl sm:text-5xl lg:text-[3.75rem]">
                <span className="block text-[#0B847A] dark:text-[#17C6B8]">BE AUDACIOUS</span>
                <span className="block text-[#0D1016] dark:text-white mt-1">
                  TRADE WITH CONFIDENCE
                </span>
              </h1>

              <p className="text-sm sm:text-base text-[#5C6472] dark:text-[#8B93A1] leading-relaxed max-w-xl mx-auto lg:mx-0">
                Making trading and market mastery clear. Structured{" "}
                <strong className="text-[#0D1016] dark:text-white font-semibold">DPX Academy</strong>,
                institutional <strong className="text-[#0D1016] dark:text-white font-semibold">Signals</strong>,
                live <strong className="text-[#0D1016] dark:text-white font-semibold">Community Spaces</strong>,
                and your personal <strong className="text-[#0D1016] dark:text-white font-semibold">DPX AI Tutor</strong>.
              </p>

              {/* Twin Primary CTAs matching reference screenshot */}
              <div className="grid grid-cols-2 sm:inline-flex gap-3 pt-2 max-w-md mx-auto lg:mx-0">
                <button
                  type="button"
                  onClick={() => onOpenAuth("login")}
                  className="min-h-[50px] sm:min-w-[164px] px-5 py-3 rounded-2xl bg-[#17C6B8] hover:opacity-90 text-black text-sm font-bold transition cursor-pointer whitespace-nowrap"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth("register")}
                  className="min-h-[50px] sm:min-w-[164px] px-5 py-3 rounded-2xl bg-neutral-950 text-white dark:bg-white dark:text-black hover:opacity-90 text-sm font-bold transition cursor-pointer whitespace-nowrap"
                >
                  Create account
                </button>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={onStartOnboarding}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline cursor-pointer"
                >
                  New here? Take our 30-second guided setup
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="pt-4 border-t border-[#E3E7EE] dark:border-[#20242C] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs text-left">
                <div>
                  <div className="font-display font-bold text-[#0D1016] dark:text-white text-sm">
                    7 Spaces
                  </div>
                  <div className="text-[#5C6472] dark:text-[#8B93A1]">Live community rooms</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#0D1016] dark:text-white text-sm">
                    ICT &amp; SMC
                  </div>
                  <div className="text-[#5C6472] dark:text-[#8B93A1]">Structured academy</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#0D1016] dark:text-white text-sm">
                    DPX AI Tutor
                  </div>
                  <div className="text-[#5C6472] dark:text-[#8B93A1]">24/7 study mentor</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#0B847A] dark:text-[#17C6B8] text-sm tabular-nums">
                    ₦5,000/mo
                  </div>
                  <div className="text-[#5C6472] dark:text-[#8B93A1]">Paystack Premium</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 min-w-0">
              <div className="relative rounded-3xl overflow-hidden border border-[#E3E7EE] dark:border-[#20242C] bg-[#000000] aspect-[16/11]">
                <img
                  src={heroTerminalImg}
                  alt="DPX financial education and chart intelligence workspace"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-transparent" />
                <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-end justify-between gap-2 text-xs">
                  <div>
                    <div className="text-[#17C6B8] font-bold">DPX Intelligence &amp; Academy</div>
                    <div className="text-neutral-300 text-[11px] mt-0.5">
                      Live Signals · Video Courses · Community · AI Mentor
                    </div>
                  </div>
                  <span className="text-[#17C6B8] font-mono text-[11px] font-semibold">
                    Crypto · Forex · Gold · Stocks
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="hidden dark:block -mt-12 opacity-75">
          <SplashGlobeArtwork className="h-24 sm:h-28" />
        </div>
      </section>

      {/* Live Market Snapshot */}
      <section
        id="live-pulse"
        className="border-b border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#000000] py-12"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
                Live Market Pulse
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#0D1016] dark:text-white mt-1">
                Real-time market context across Crypto, Forex, and Gold
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#5C6472] dark:text-[#8B93A1] font-mono tabular-nums">
              {scanTime && <span>Updated {scanTime.slice(11, 19)} UTC</span>}
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                disabled={scanLoading}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] text-[#0D1016] dark:text-white hover:border-[#17C6B8] transition cursor-pointer disabled:opacity-50"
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
                  className="h-24 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] p-4 flex flex-col justify-between"
                >
                  <div className="h-3 w-20 bg-[#E3E7EE] dark:bg-[#20242C] rounded" />
                  <div className="h-5 w-24 bg-[#E3E7EE] dark:bg-[#20242C] rounded" />
                </div>
              ))}
            </div>
          ) : scanError && liveItems.length === 0 ? (
            <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] p-4 text-xs text-[#5C6472] dark:text-[#8B93A1] flex flex-wrap items-center justify-between gap-2">
              <span>{scanError}</span>
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                className="font-semibold text-[#17C6B8] cursor-pointer"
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
                    className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0D1016] dark:text-white">
                        {item.symbol}{" "}
                        <span className="text-[#5C6472] dark:text-[#8B93A1] font-normal text-xs">
                          · {item.timeframe.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#8B93A1] truncate mt-0.5">
                        {item.quantBias} · {item.trend}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-[#0D1016] dark:text-white">
                        ${formatPrice(item.lastPrice)}
                      </div>
                      <div
                        className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                          up ? "text-[#169C65] dark:text-[#20B879]" : "text-[#CF444E] dark:text-[#E05C65]"
                        }`}
                      >
                        {up ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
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
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
            Inside DPX
          </div>
          <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-balance text-[#0D1016] dark:text-white">
            Built for structured learning, community accountability, and disciplined execution.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
              title: "Real-Time Community Spaces",
              desc: "Discuss charts in Newbies Lounge, Trade with DPX, Market Education, Success Stories, and connect directly with DPX mentors.",
            },
            {
              icon: BookOpen,
              title: "DPX AI Tutor & Practice Labs",
              desc: "Ask DPX AI to explain concepts like FVG, Order Blocks, and liquidity, plus practice setups inside the Paper Journal & Backtest Lab.",
            },
            {
              icon: Trophy,
              title: "The Arena: Challenges & Ranks",
              desc: "Compete in weekly quizzes and consistency challenges, maintain study streaks, and climb the educational XP leaderboard.",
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
                className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-[#17C6B8]/12 text-[#0B847A] dark:text-[#17C6B8] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-display font-semibold text-[#0D1016] dark:text-white">
                  {feat.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#5C6472] dark:text-[#8B93A1]">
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
        className="border-y border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#000000] py-14 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 min-w-0">
            <div className="rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#20242C] aspect-4/3">
              <img
                src={capitalPrecisionImg}
                alt="Disciplined capital risk sizing and educational trade review"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
              Learn Before You Risk
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance text-[#0D1016] dark:text-white">
              Every signal teaches why the setup exists — not just where to click.
            </h2>
            <p className="text-sm sm:text-base text-[#5C6472] dark:text-[#8B93A1] leading-relaxed">
              Whether you are starting out or refining Smart Money Concepts, DPX pairs actionable
              market context with invalidation logic, Paper Journal tracking, and mentor Q&amp;A so
              you understand the structure behind every decision.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onStartOnboarding}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#17C6B8] hover:opacity-90 text-black text-sm font-bold transition cursor-pointer"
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
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
              DPX Membership
            </div>
            <h2 className="text-3xl font-display font-bold tracking-tight text-balance text-[#0D1016] dark:text-white">
              Start free, or unlock full DPX Premium for ₦5,000 / month.
            </h2>
            <p className="text-sm sm:text-base text-[#5C6472] dark:text-[#8B93A1] leading-relaxed max-w-2xl">
              Free accounts include introductory Academy modules, public signals, community rooms,
              DPX AI learning Q&amp;A, Paper Journal, and Backtest Lab. Upgrade anytime via Paystack
              to unlock all Premium signals, advanced courses, exclusive challenges, and the Premium
              Community lounge.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth("register")}
                className="min-h-[44px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#17C6B8] hover:opacity-90 text-black text-sm font-bold transition cursor-pointer"
              >
                Create Free Account
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] text-sm font-medium text-[#0D1016] dark:text-white hover:border-[#17C6B8] transition cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <LiveLandingChart />
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E3E7EE] dark:border-[#20242C] py-8 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C6472] dark:text-[#8B93A1]">
          <DpxLogo size="sm" />
          <div className="text-center">
            DPX provides financial education and analytical market commentary, not personalized investment advice.
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="hover:text-[#0D1016] dark:hover:text-white transition cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="hover:text-[#0D1016] dark:hover:text-white transition cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
