import React, { Suspense, lazy, useEffect, useState } from "react";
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
import heroTerminalImg from "../../assets/images/hero_dpx_terminal_1796772164141-full.webp";
import capitalPrecisionImg from "../../assets/images/dpx_capital_precision_1796772163555-full.webp";

const LiveLandingChart = lazy(() =>
  import("./LiveLandingChart").then((m) => ({ default: m.LiveLandingChart }))
);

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

const PILLARS = [
  {
    index: "01",
    icon: GraduationCap,
    title: "DPX Academy",
    desc: "Structured lessons covering market structure, ICT concepts, risk sizing, and execution psychology with personal notes and Q&A.",
  },
  {
    index: "02",
    icon: Compass,
    title: "Signal Centre",
    desc: "Actionable Free and Premium setups with exact Entry, Stop Loss, TP1/TP2/TP3, duration horizon, invalidation rules, and teaching context.",
  },
  {
    index: "03",
    icon: MessageSquare,
    title: "Community Rooms",
    desc: "Focused spaces including Newbies Lounge, Trade with DPX, Market Education, and verified member Success Stories.",
  },
  {
    index: "04",
    icon: BookOpen,
    title: "AI Tutor & Practice Labs",
    desc: "Study ICT order flow with DPX AI, log setups in the Paper Journal, and test rules inside the historical Backtest Lab.",
  },
  {
    index: "05",
    icon: Trophy,
    title: "Challenges & Rankings",
    desc: "Stay consistent with weekly market quizzes, study streaks, and peer accountability on the Academy leaderboard.",
  },
  {
    index: "06",
    icon: ShieldCheck,
    title: "Direct Mentor Access",
    desc: "Message DPX mentors, instructors, and support directly through dedicated team threads whenever you need chart feedback.",
  },
];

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
    <div className="min-h-[100dvh] bg-[#F7F8FA] text-[#111318] dark:bg-[#090B0E] dark:text-[#F0F2F5] overflow-x-clip">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#090B0E]/95 backdrop-blur-sm border-b border-[#E4E7EC] dark:border-[#1E242E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
          <DpxLogo size="md" />

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-[#5A6270] dark:text-[#8E96A4]">
            <a href="#live-pulse" className="hover:text-[#111318] dark:hover:text-white transition">
              Live Markets
            </a>
            <a href="#pillars" className="hover:text-[#111318] dark:hover:text-white transition">
              Academy &amp; AI
            </a>
            <a
              href="#signals-community"
              className="hover:text-[#111318] dark:hover:text-white transition"
            >
              Methodology
            </a>
            <a href="#membership" className="hover:text-[#111318] dark:hover:text-white transition">
              Membership
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#E4E7EC] dark:border-[#1E242E] text-[#5A6270] dark:text-[#8E96A4] hover:text-[#111318] dark:hover:text-white transition cursor-pointer shrink-0"
              aria-label="Toggle color theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="h-9 px-3.5 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] hover:border-[#17C6B8] text-[#111318] dark:text-white text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="h-9 px-3.5 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create account
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Hero */}
      <section className="border-b border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#090B0E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 min-w-0 space-y-6">
              <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#0B847A] dark:text-[#17C6B8]">
                DPX Trading Desk · Academy · Community
              </div>

              <h1 className="font-display font-bold tracking-tight leading-[1.06] text-3xl sm:text-5xl lg:text-[3.25rem] text-[#111318] dark:text-[#F0F2F5] text-balance">
                Trade with structure. Learn why every setup works.
              </h1>

              <p className="text-sm sm:text-base text-[#5A6270] dark:text-[#8E96A4] leading-relaxed max-w-xl">
                DPX pairs a disciplined{" "}
                <strong className="text-[#111318] dark:text-white font-semibold">Academy</strong>{" "}
                with transparent{" "}
                <strong className="text-[#111318] dark:text-white font-semibold">
                  Market Signals
                </strong>
                , live{" "}
                <strong className="text-[#111318] dark:text-white font-semibold">
                  Community Rooms
                </strong>
                , and a personal{" "}
                <strong className="text-[#111318] dark:text-white font-semibold">
                  AI Study Mentor
                </strong>
                —built for clarity over noise.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth("register")}
                  className="h-11 px-5 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-sm font-bold transition cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
                >
                  Create Free Account
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth("login")}
                  className="h-11 px-5 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] hover:border-[#17C6B8] text-[#111318] dark:text-white text-sm font-semibold transition cursor-pointer whitespace-nowrap"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={onStartOnboarding}
                  className="h-11 px-3 text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  30s Guided Setup
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="pt-6 border-t border-[#E4E7EC] dark:border-[#1E242E] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="font-display font-bold text-[#111318] dark:text-white text-sm">
                    7 Spaces
                  </div>
                  <div className="text-[#5A6270] dark:text-[#8E96A4] mt-0.5">Community rooms</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#111318] dark:text-white text-sm">
                    ICT &amp; SMC
                  </div>
                  <div className="text-[#5A6270] dark:text-[#8E96A4] mt-0.5">Structured modules</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#111318] dark:text-white text-sm">
                    DPX AI Tutor
                  </div>
                  <div className="text-[#5A6270] dark:text-[#8E96A4] mt-0.5">24/7 study guide</div>
                </div>
                <div>
                  <div className="font-display font-bold text-[#0B847A] dark:text-[#17C6B8] text-sm tabular-nums">
                    ₦5,000/mo
                  </div>
                  <div className="text-[#5A6270] dark:text-[#8E96A4] mt-0.5">Paystack Premium</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 min-w-0">
              <div className="rounded-lg overflow-hidden border border-[#E4E7EC] dark:border-[#1E242E] bg-[#0D1015]">
                <div className="aspect-[16/10] overflow-hidden">
                  <img
                    src={heroTerminalImg}
                    alt="DPX financial education and chart intelligence workspace"
                    referrerPolicy="no-referrer"
                    decoding="async"
                    fetchPriority="high"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="px-4 py-3 border-t border-[#1E242E] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-white">
                    DPX Intelligence &amp; Academy Desk
                  </span>
                  <span className="text-[#8E96A4] font-mono text-[11px] tabular-nums">
                    Crypto · Forex · Gold · Indices
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Market Snapshot */}
      <section
        id="live-pulse"
        className="border-b border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#0D1015] py-12"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
                Live Market Pulse
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#111318] dark:text-white mt-1">
                Real-time quotes &amp; bias across Crypto, Forex, and Gold
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#5A6270] dark:text-[#8E96A4] font-mono tabular-nums">
              {scanTime && <span>Updated {scanTime.slice(11, 19)} UTC</span>}
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                disabled={scanLoading}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] text-[#111318] dark:text-white hover:border-[#17C6B8] transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanLoading ? "animate-spin" : ""}`} />
                Refresh Feed
              </button>
            </div>
          </div>

          {scanLoading && liveItems.length === 0 ? (
            <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[#E4E7EC] dark:bg-[#1E242E]">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="h-20 bg-white dark:bg-[#090B0E] p-4 flex flex-col justify-between"
                >
                  <div className="h-3 w-20 bg-[#E4E7EC] dark:bg-[#1E242E] rounded" />
                  <div className="h-4 w-24 bg-[#E4E7EC] dark:bg-[#1E242E] rounded" />
                </div>
              ))}
            </div>
          ) : scanError && liveItems.length === 0 ? (
            <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#090B0E] p-4 text-xs text-[#5A6270] dark:text-[#8E96A4] flex flex-wrap items-center justify-between gap-2">
              <span>{scanError}</span>
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                className="font-semibold text-[#0B847A] dark:text-[#17C6B8] cursor-pointer"
              >
                Retry Live Scan
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[#E4E7EC] dark:bg-[#1E242E] font-mono tabular-nums">
              {liveItems.map((item) => {
                const up = item.changePct >= 0;
                return (
                  <div
                    key={item.symbol}
                    className="bg-white dark:bg-[#090B0E] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#111318] dark:text-white">
                        {item.symbol}{" "}
                        <span className="text-[#5A6270] dark:text-[#8E96A4] font-normal text-xs">
                          · {item.timeframe.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-[11px] font-sans text-[#5A6270] dark:text-[#8E96A4] truncate mt-0.5">
                        {item.quantBias} · {item.trend}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-[#111318] dark:text-white">
                        ${formatPrice(item.lastPrice)}
                      </div>
                      <div
                        className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                          up
                            ? "text-[#16A34A] dark:text-[#22C55E]"
                            : "text-[#DC2626] dark:text-[#EF4444]"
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
      <section id="pillars" className="max-w-7xl mx-auto px-4 sm:px-8 py-14 lg:py-20 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
            Platform Architecture
          </div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance text-[#111318] dark:text-white">
            Built for structured education, peer accountability, and disciplined execution.
          </h2>
        </div>

        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-[#E4E7EC] dark:bg-[#1E242E]">
          {PILLARS.map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="bg-white dark:bg-[#0D1015] p-6 space-y-3">
                <div className="flex items-center justify-between text-xs font-mono text-[#5A6270] dark:text-[#8E96A4]">
                  <span>{feat.index}</span>
                  <Icon className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8]" />
                </div>
                <h3 className="text-base font-display font-semibold text-[#111318] dark:text-white">
                  {feat.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#5A6270] dark:text-[#8E96A4]">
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
        className="border-y border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] py-14 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 min-w-0">
            <div className="rounded-lg overflow-hidden border border-[#E4E7EC] dark:border-[#1E242E] aspect-4/3">
              <img
                src={capitalPrecisionImg}
                alt="Disciplined capital risk sizing and educational trade review"
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 space-y-4">
            <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
              Learn Before You Risk
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance text-[#111318] dark:text-white">
              Every signal explains the structure behind the trade—not just where to click.
            </h2>
            <p className="text-sm sm:text-base text-[#5A6270] dark:text-[#8E96A4] leading-relaxed">
              Whether you are learning market foundations or refining Smart Money Concepts, DPX pairs
              live market context with invalidation logic, Paper Journal tracking, and mentor Q&amp;A
              so you build repeatable process.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onStartOnboarding}
                className="h-11 inline-flex items-center gap-2 px-5 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-sm font-bold transition cursor-pointer"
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
            <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
              DPX Membership
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance text-[#111318] dark:text-white">
              Start free, or unlock full DPX Premium for ₦5,000 / month.
            </h2>
            <p className="text-sm sm:text-base text-[#5A6270] dark:text-[#8E96A4] leading-relaxed max-w-2xl">
              Free accounts include introductory Academy modules, public signals, community rooms,
              DPX AI learning Q&amp;A, Paper Journal, and Backtest Lab. Upgrade anytime via Paystack
              to unlock all Premium signals, advanced courses, exclusive challenges, and the VIP
              lounge.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth("register")}
                className="h-11 inline-flex items-center gap-2 px-5 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-sm font-bold transition cursor-pointer"
              >
                Create Free Account
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="h-11 inline-flex items-center gap-2 px-5 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] text-sm font-semibold text-[#111318] dark:text-white hover:border-[#17C6B8] transition cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <Suspense
              fallback={
                <div className="h-[320px] rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] flex items-center justify-center text-xs text-[#5A6270] dark:text-[#8E96A4]">
                  Loading live chart…
                </div>
              }
            >
              <LiveLandingChart />
            </Suspense>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] py-8 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5A6270] dark:text-[#8E96A4]">
          <DpxLogo size="sm" />
          <div className="text-center">
            DPX provides financial education and analytical market commentary, not personalized investment advice.
          </div>
          <div className="flex items-center gap-4 font-medium">
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="hover:text-[#111318] dark:hover:text-white transition cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="hover:text-[#111318] dark:hover:text-white transition cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
