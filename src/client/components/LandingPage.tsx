import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  Brain,
  Check,
  Compass,
  Cpu,
  FlaskConical,
  Moon,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Sun,
  Wallet,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { WatchlistScanItem } from "../types";
import { DpxLogo } from "./DpxLogo";
import heroTerminalImg from "../../assets/images/hero_dpx_terminal_1796772164141.jpg";
import capitalPrecisionImg from "../../assets/images/dpx_capital_precision_1796772163555.jpg";
import analystPortraitImg from "../../assets/images/dpx_analyst_portrait_1796772166079.jpg";

interface LandingPageProps {
  dark: boolean;
  onToggleTheme: () => void;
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
    <div className="min-h-[100dvh] bg-white text-neutral-950 dark:bg-black dark:text-neutral-100 overflow-x-clip">
      {/* Strict 3-Zone Navigation Header */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-black/90 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-900">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6 md:gap-8">
          <DpxLogo size="md" />

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-600 dark:text-neutral-400">
            <a
              href="#live-pulse"
              className="hover:text-neutral-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              Live Markets
            </a>
            <a
              href="#features"
              className="hover:text-neutral-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              Platform Suite
            </a>
            <a
              href="#workflow"
              className="hover:text-neutral-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              Signal Pipeline
            </a>
            <a
              href="#capital"
              className="hover:text-neutral-950 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              $15+ Capital Engine
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:border-neutral-300 dark:hover:border-neutral-700 transition cursor-pointer shrink-0"
              aria-label="Toggle color theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="min-h-[40px] text-xs sm:text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white px-2.5 sm:px-3 py-2 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black text-xs sm:text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-emerald-400 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get Started
              <ArrowRight className="w-3.5 h-3.5 hidden min-[390px]:inline-block" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-10 pb-14 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 min-w-0 space-y-5 sm:space-y-6">
            <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] sm:tracking-[0.18em] text-emerald-600 dark:text-emerald-400">
              DPX Trading Signals · Multi-Asset Research Terminal
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-display font-bold tracking-tight leading-[1.08] text-balance text-neutral-950 dark:text-white">
              Institutional chart intelligence, sized to your real wallet.
            </h1>

            <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-xl">
              DPX Trading Signals combines <strong className="text-neutral-950 dark:text-white font-semibold">AI chart screenshot vision</strong>, a{" "}
              <strong className="text-neutral-950 dark:text-white font-semibold">12-step ICT &amp; Smart Money confluence engine</strong>,{" "}
              <strong className="text-neutral-950 dark:text-white font-semibold">1,500-bar backtesting</strong>, and{" "}
              <strong className="text-neutral-950 dark:text-white font-semibold">wallet-aware risk sizing from $15+</strong> across Crypto, Forex, Gold, and US Equities.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onOpenAuth("register")}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-emerald-400 transition cursor-pointer"
              >
                Open Private Workspace
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-neutral-300 dark:border-neutral-800 text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-500 dark:hover:border-neutral-600 transition cursor-pointer"
              >
                Sign In with Google or Email
              </button>
            </div>

            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-900 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs tabular-nums">
              <div>
                <div className="font-mono font-bold text-neutral-950 dark:text-white text-sm">$15.00+</div>
                <div className="text-neutral-500">Wallet minimum</div>
              </div>
              <div>
                <div className="font-mono font-bold text-neutral-950 dark:text-white text-sm">12 Steps</div>
                <div className="text-neutral-500">ICT + SMC checks</div>
              </div>
              <div>
                <div className="font-mono font-bold text-neutral-950 dark:text-white text-sm">1,500 Bars</div>
                <div className="text-neutral-500">Strategy backtester</div>
              </div>
              <div>
                <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">5 Gates</div>
                <div className="text-neutral-500">Live capital audit</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 space-y-4">
            <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-950 aspect-16/10 relative">
              <img
                src={heroTerminalImg}
                alt="DPX Trading Signals quantitative chart workstation"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-2 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-emerald-400 font-semibold">DPX SIGNAL ENGINE</div>
                  <div className="text-neutral-300 text-[11px]">
                    Vision + Live OHLCV Cross-Check · Order Blocks · FVG · Execution Ticket
                  </div>
                </div>
                <span className="text-neutral-200">MT5 · Exness · Bybit · Binance</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Real-Time Live Market Snapshot (Populated live from /api/market-scan) */}
      <section
        id="live-pulse"
        className="border-y border-neutral-200 dark:border-neutral-900 bg-neutral-50/70 dark:bg-[#060606] py-12"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
                Real-Time Market Feed Verification
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-neutral-950 dark:text-white mt-1">
                Live confluence snapshot directly from exchange &amp; market feeds
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs text-neutral-500 font-mono tabular-nums">
              {scanTime && <span>Updated {scanTime.slice(11, 19)} UTC</span>}
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                disabled={scanLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-emerald-500 transition cursor-pointer disabled:opacity-50"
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
                  className="h-24 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 flex flex-col justify-between animate-pulse"
                >
                  <div className="h-3 w-20 bg-neutral-200 dark:bg-neutral-800 rounded" />
                  <div className="h-5 w-24 bg-neutral-200 dark:bg-neutral-800 rounded" />
                </div>
              ))}
            </div>
          ) : scanError && liveItems.length === 0 ? (
            <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 text-xs text-neutral-600 dark:text-neutral-400 flex flex-wrap items-center justify-between gap-2">
              <span>{scanError}</span>
              <button
                type="button"
                onClick={() => void loadLiveMarketSnapshot()}
                className="font-semibold text-emerald-600 dark:text-emerald-400 cursor-pointer"
              >
                Retry Live Scan
              </button>
            </div>
          ) : (
            <>
              <div className="sm:hidden grid grid-cols-1 gap-2.5 font-mono tabular-nums">
                {liveItems.map((item) => {
                  const up = item.changePct >= 0;
                  return (
                    <div
                      key={item.symbol}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                            {item.symbol} <span className="text-neutral-400 font-normal text-xs">· {item.timeframe.toUpperCase()}</span>
                          </div>
                          <div className="text-[11px] font-sans text-neutral-500">
                            {item.trend} · {item.lastEvent}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                            ${formatPrice(item.lastPrice)}
                          </div>
                          <div className={`text-xs font-semibold ${up ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
                            {up ? "+" : ""}
                            {item.changePct.toFixed(2)}%
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-neutral-100 dark:border-neutral-900">
                        <span
                          className={`font-semibold ${
                            item.quantBias === "Bullish"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : item.quantBias === "Bearish"
                                ? "text-rose-500"
                                : "text-neutral-500"
                          }`}
                        >
                          {item.quantBias} ({item.score >= 0 ? "+" : ""}{item.score})
                        </span>
                        <span className="text-neutral-500">
                          RSI {item.rsi14.toFixed(1)} · {item.source}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden sm:block overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A]">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 uppercase text-[11px]">
                    <th className="py-3 px-4 font-medium">Instrument</th>
                    <th className="py-3 px-3 text-right font-medium">Live Price</th>
                    <th className="py-3 px-3 text-right font-medium">Bar Change</th>
                    <th className="py-3 px-3 font-medium">ICT / Quant Bias</th>
                    <th className="py-3 px-3 font-medium">Market Structure</th>
                    <th className="py-3 px-3 text-right font-medium">RSI(14)</th>
                    <th className="py-3 px-4 font-medium">Data Feed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-900">
                  {liveItems.map((item) => {
                    const up = item.changePct >= 0;
                    return (
                      <tr key={item.symbol} className="hover:bg-neutral-50 dark:hover:bg-neutral-950/60">
                        <td className="py-3 px-4 font-semibold text-neutral-950 dark:text-white whitespace-nowrap">
                          {item.symbol} <span className="text-neutral-400 font-normal">· {item.timeframe.toUpperCase()}</span>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-neutral-950 dark:text-white whitespace-nowrap">
                          ${formatPrice(item.lastPrice)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right whitespace-nowrap font-semibold ${
                            up ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                          }`}
                        >
                          <span className="inline-flex items-center justify-end gap-0.5">
                            {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                            {up ? "+" : ""}
                            {item.changePct.toFixed(2)}%
                          </span>
                        </td>
                        <td
                          className={`py-3 px-3 font-semibold whitespace-nowrap ${
                            item.quantBias === "Bullish"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : item.quantBias === "Bearish"
                                ? "text-rose-500"
                                : "text-neutral-500"
                          }`}
                        >
                          {item.quantBias} ({item.score >= 0 ? "+" : ""}
                          {item.score})
                        </td>
                        <td className="py-3 px-3 text-neutral-700 dark:text-neutral-300 max-w-xs truncate font-sans">
                          {item.trend} · {item.lastEvent}
                        </td>
                        <td className="py-3 px-3 text-right text-neutral-700 dark:text-neutral-300">
                          {item.rsi14.toFixed(1)}
                        </td>
                        <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">{item.source}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Complete Feature & Context Architecture Grid */}
      <section id="features" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-24 space-y-12">
        <div className="max-w-3xl space-y-3">
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
            Inside the Platform
          </div>
          <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-balance text-neutral-950 dark:text-white">
            Every tool required to research, verify, size, backtest, and audit trades in one workstation.
          </h2>
          <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
            Built to replace fragmented charting screenshots, manual lot spreadsheets, and unverified signal groups with one deterministic + AI-assisted research pipeline.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-l border-neutral-200 dark:border-neutral-900">
          {[
            {
              icon: ScanSearch,
              title: "Unified AI Signal Studio & Vision Canvas",
              desc: "Drop or paste any chart screenshot (TradingView, MT5, Exness, mobile) alongside natural-language questions. DPX detects the instrument and timeframe, verifies levels against live OHLCV bars, and draws Order Blocks, FVGs, Liquidity Pools, and Entry/SL/TP directly onto an interactive Canvas with PNG export.",
            },
            {
              icon: Compass,
              title: "12-Step ICT + Smart Money + Conflict Guard",
              desc: "Runs Weekly/Daily/HTF Bias, Market Structure Breaks (BOS/MSS/CHOCH), Judas Swings, Premium/Discount & OTE 0.705 Fibonacci zones, Kill Zones, and Traditional indicators (EMA, RSI, ADX, OBV, VWAP). When visual structure and live indicators conflict, DPX issues an explicit Wait signal.",
            },
            {
              icon: Wallet,
              title: "Exact $15+ Micro-Capital Sizing & Tickets",
              desc: "Set your starting equity from $15 upward during onboarding or in your Portfolio. Every Buy or Sell signal computes exact USD risk, fractional crypto units or forex lots, spread/commission drag, and step-by-step order tickets for Bybit, Binance, Exness, and MetaTrader 5.",
            },
            {
              icon: Activity,
              title: "1,500-Bar Backtest Lab & Pine Script Export",
              desc: "Audit 7 strategies—including ICT FVG Sweep, ICT OB + OTE, and ICT Combined vs EMA/RSI/ATR baselines—across up to 1,500 real market bars with realistic slippage and fee modeling. Export full Pine Script v5 overlays straight into TradingView.",
            },
            {
              icon: BookOpenCheck,
              title: "Paper Journal & 5-Gate Live Capital Readiness",
              desc: "Log signals in one click. The background outcome tracker automatically grades open setups against real market highs and lows, imports CSV exports from MT5/Exness/Bybit/Binance, and unlocks your 5-Gate Live Readiness score before you commit real capital.",
            },
            {
              icon: Brain,
              title: "Private Per-User Convex Memory & Multi-AI",
              desc: "Every trader owns isolated sessions, portfolio wallet transactions, historical reports, and distilled AI trading lessons backed by Convex. Configure automatic failover across Gemini, OpenAI, Claude, Groq, Grok, and OpenRouter.",
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="p-7 border-r border-b border-neutral-200 dark:border-neutral-900 bg-white dark:bg-black space-y-3"
              >
                <Icon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-base font-semibold text-neutral-950 dark:text-white">
                  {feat.title}
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Signal Pipeline Workflow */}
      <section
        id="workflow"
        className="border-y border-neutral-200 dark:border-neutral-900 bg-neutral-50/50 dark:bg-[#060606] py-16 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
              How Every Signal Is Verified
            </div>
            <h2 className="text-3xl font-display font-bold tracking-tight text-neutral-950 dark:text-white">
              From chart screenshot or ticker prompt to disciplined trade ticket.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {[
              {
                step: "01",
                title: "Ingest Chart & Live OHLCV",
                body: "Upload a screenshot or enter any pair (BTCUSDT, XAUUSD, EURUSD, NVDA). DPX fetches real candles, HTF trend, and Binance/Bybit order book depth where available.",
              },
              {
                step: "02",
                title: "Cross-Check Drift & Conflict",
                body: "Compares visible price on your screenshot against the live close to flag stale charts, and checks whether visual patterns agree with quantitative indicators.",
              },
              {
                step: "03",
                title: "Calibrate Risk to Wallet",
                body: "Calculates position size against your actual portfolio equity ($15+), risk percentage, stop-loss ATR distance, and estimated spread/fees.",
              },
              {
                step: "04",
                title: "Track & Learn in Convex",
                body: "Save the setup to Paper Journal, track live TP/SL resolution automatically, and distill wins and losses into your personal AI Memory rules.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-6 space-y-3"
              >
                <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  STEP {item.step}
                </div>
                <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Band: Micro-Capital Precision ($15+) */}
      <section id="capital" className="max-w-7xl mx-auto px-4 sm:px-8 py-14 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 min-w-0 order-2 lg:order-1">
            <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-950 aspect-4/3">
              <img
                src={capitalPrecisionImg}
                alt="Precision capital sizing and portfolio risk management"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 order-1 lg:order-2 space-y-5">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
              Micro-Account Friendly · Starting at $15.00
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance text-neutral-950 dark:text-white">
              Most trading tools assume $10,000. DPX builds plans for $15 wallets too.
            </h2>
            <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Small accounts fail from oversized lots—not lack of setups. During onboarding you define your exact capital ($15 minimum) and risk ceiling. Every brief calculates fractional crypto units or forex micro-lots and warns immediately if a minimum broker lot violates your risk budget.
            </p>
            <ul className="space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300">
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Live equity curve, realized P&amp;L ledger, and peak drawdown alerts in your Portfolio</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Direct CSV trade import (MT5, Exness, Bybit, Binance) + read-only exchange sync</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>5-Gate Live Capital Readiness check before scaling up real funds</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Feature Band: Quant Studio, Multi-Provider AI & Data Honesty */}
      <section className="border-t border-neutral-200 dark:border-neutral-900 bg-neutral-50/50 dark:bg-[#060606] py-14 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 min-w-0 space-y-5">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
              Live Data Honesty &amp; Quant Depth
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance text-neutral-950 dark:text-white">
              Transparent market feeds, cross-asset Quant Lab, and zero fabricated candles.
            </h2>
            <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Crypto pairs stream via live Binance &amp; Bybit WebSockets with real L2 order book depth, funding rates, and open interest. Forex, Gold, Indices, and US Equities pull from Yahoo Finance OHLCV and are explicitly tagged when delayed—never replaced with synthetic charts.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-950 dark:text-white">
                  <FlaskConical className="w-4 h-4 text-emerald-500" />
                  Quant Studio &amp; Options
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Pearson/Spearman correlation matrices, market regime switching, live alpha factor evaluation, and Black-Scholes Greeks tied to live spot prices.
                </p>
              </div>
              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-950 dark:text-white">
                  <Cpu className="w-4 h-4 text-emerald-500" />
                  Multi-Model AI Failover
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Route analysis through Gemini, OpenAI, Claude, Groq, Grok, or OpenRouter with priority ordering and automatic provider failover.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 flex justify-center lg:justify-end">
            <div className="w-full max-w-md rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-950">
              <div className="aspect-square overflow-hidden">
                <img
                  src={analystPortraitImg}
                  alt="Independent trader reviewing setups on DPX Trading Signals"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 bg-white dark:bg-[#0A0A0A] border-t border-neutral-200 dark:border-neutral-800 space-y-1">
                <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  ISOLATED CONVEX WORKSPACE
                </div>
                <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Sign in with Google or email—your chats, wallet, and reports stay yours.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-neutral-200 dark:border-neutral-900 py-16 text-center px-5">
        <div className="max-w-2xl mx-auto space-y-5">
          <h2 className="text-3xl font-display font-bold tracking-tight text-balance text-neutral-950 dark:text-white">
            Fund your wallet from $15 and run your first verified market brief.
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Create your DPX trader profile with Google or email in seconds—complete with private chat history, live chart analysis, backtesting, and portfolio tracking.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-emerald-400 transition cursor-pointer"
            >
              Create Account
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-neutral-300 dark:border-neutral-800 text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-500 transition cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-neutral-200 dark:border-neutral-900 py-8 px-5 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <DpxLogo size="sm" />
          <div className="text-center">
            DPX Trading Signals provides market research and educational risk sizing, not financial advice.
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="hover:text-neutral-950 dark:hover:text-white transition cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="hover:text-neutral-950 dark:hover:text-white transition cursor-pointer"
            >
              Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
