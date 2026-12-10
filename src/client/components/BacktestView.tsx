import React, { useState } from "react";
import { GitCompare, Loader2, Play, ShieldAlert } from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import {
  BacktestDirection,
  BacktestOutput,
  StrategyComparisonOutput,
  StrategyId,
} from "../types";
import { EquityCurveChart } from "./PriceChart";

const STRATEGIES: Array<{ id: StrategyId; group: "ICT" | "Traditional"; name: string; desc: string }> = [
  {
    id: "ict_fvg_sweep",
    group: "ICT",
    name: "ICT Liquidity Sweep + FVG",
    desc: "Enters on Fair Value Gap displacement following a stop-hunt liquidity sweep above/below recent swing liquidity.",
  },
  {
    id: "ict_ob_ote",
    group: "ICT",
    name: "ICT Order Block + OTE (61.8%–78.6%)",
    desc: "Enters inside institutional Order Blocks within the 61.8%–78.6% OTE retracement aligned with structural BOS.",
  },
  {
    id: "ict_combined",
    group: "ICT",
    name: "Combined ICT + EMA/RSI Confluence",
    desc: "Blends ICT sweeps/FVGs/OTE zones with EMA50 trend & RSI momentum filtering to curb false positives.",
  },
  {
    id: "ema_crossover",
    group: "Traditional",
    name: "EMA 20 / 50 Trend Crossover",
    desc: "Trades EMA20/EMA50 crossovers Long & Short on prior bar close with ATR SL/TP brackets.",
  },
  {
    id: "rsi_pullback",
    group: "Traditional",
    name: "RSI Pullback Trend Rider",
    desc: "Long dips (RSI < 42) above EMA50 and Short rallies (RSI > 58) below EMA50.",
  },
  {
    id: "atr_breakout",
    group: "Traditional",
    name: "20-Bar Channel Breakout",
    desc: "Breaks above 20-bar highs (Long) or below 20-bar lows (Short) with 10-bar trail & brackets.",
  },
  {
    id: "trend_discount",
    group: "Traditional",
    name: "EMA Discount / Premium Pullback",
    desc: "Pullbacks to EMA20 aligned with EMA50 trend in both Bullish and Bearish regimes.",
  },
];

export const BacktestView: React.FC = () => {
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [timeframe, setTimeframe] = useState("4h");
  const [strategy, setStrategy] = useState<StrategyId>("ict_combined");
  const [direction, setDirection] = useState<BacktestDirection>("both");
  const [bars, setBars] = useState(750);
  const [stopLossAtrMult, setStopLossAtrMult] = useState(1.5);
  const [takeProfitRR, setTakeProfitRR] = useState(2.0);
  const [slippageBps, setSlippageBps] = useState(5);
  const [capital, setCapital] = useState(10000);
  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestOutput | null>(null);
  const [comparison, setComparison] = useState<StrategyComparisonOutput | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/backtest/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: symbol.trim(),
          timeframe,
          strategy,
          direction,
          bars,
          stopLossAtrMult,
          takeProfitRR,
          slippageBps,
          initialCapital: capital,
        }),
      });
      if (!ok) throw new Error(data.detail || "Backtest failed");
      setResult(data as BacktestOutput);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCompare = async () => {
    if (!symbol.trim() || comparing) return;
    setComparing(true);
    setError(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/backtest/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: symbol.trim(),
          timeframe,
          direction,
          bars,
          stopLossAtrMult,
          takeProfitRR,
          slippageBps,
          initialCapital: capital,
        }),
      });
      if (!ok) throw new Error(data.detail || "Strategy comparison failed");
      setComparison(data as StrategyComparisonOutput);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div>
          <span className="font-semibold">Historical Backtest Sandbox:</span> Simulations run strictly without lookahead bias using historical OHLCV bars, commissions, and slippage. Backtest results remain isolated from your live Paper Wallet and Live-Trade Readiness scorecard.
        </div>
      </div>

      <form
        onSubmit={handleRun}
        className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              ICT &amp; Traditional Strategy Backtest Lab
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Validate ICT setups (FVG + Liquidity Sweep, Order Block + OTE, Combined) alongside traditional strategies with zero lookahead, Long &amp; Short legs, ATR brackets, slippage bps, and fees.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCompare}
            disabled={comparing || loading}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {comparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCompare className="w-3.5 h-3.5" />}
            {comparing ? "Comparing..." : "Compare ICT vs Traditional vs Combined"}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Symbol
            </label>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="BTCUSDT, AAPL, XAUUSD, EURUSD"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Timeframe
            </label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-base sm:text-sm font-mono"
            >
              {["15m", "1h", "4h", "1d", "1w"].map((tf) => (
                <option key={tf} value={tf}>
                  {tf.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Strategy
            </label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as StrategyId)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-base sm:text-sm"
            >
              <optgroup label="ICT Institutional Strategies">
                {STRATEGIES.filter((s) => s.group === "ICT").map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Traditional Technical Strategies">
                {STRATEGIES.filter((s) => s.group === "Traditional").map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Initial Capital ($)
            </label>
            <input
              type="number"
              value={capital}
              onChange={(e) => setCapital(Number(e.target.value) || 10000)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm font-mono tabular-nums"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loading || comparing}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {loading ? "Running..." : "Run Backtest"}
            </button>
          </div>
        </div>

        {/* Realistic Execution & Bracket Settings */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Direction
            </label>
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value as BacktestDirection)}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium"
            >
              <option value="both">Long + Short</option>
              <option value="long">Long Only</option>
              <option value="short">Short Only</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              History Depth
            </label>
            <select
              value={bars}
              onChange={(e) => setBars(Number(e.target.value))}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono"
            >
              <option value={300}>300 bars</option>
              <option value={750}>750 bars (~2–3y)</option>
              <option value={1500}>1500 bars (Max)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Stop-Loss (ATR14)
            </label>
            <select
              value={stopLossAtrMult}
              onChange={(e) => setStopLossAtrMult(Number(e.target.value))}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono"
            >
              <option value={0}>Off (Signal exit)</option>
              <option value={1.0}>1.0x ATR</option>
              <option value={1.5}>1.5x ATR</option>
              <option value={2.0}>2.0x ATR</option>
              <option value={2.5}>2.5x ATR</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Take-Profit (R:R)
            </label>
            <select
              value={takeProfitRR}
              onChange={(e) => setTakeProfitRR(Number(e.target.value))}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono"
            >
              <option value={0}>Off (Signal exit)</option>
              <option value={1.5}>1.5R</option>
              <option value={2.0}>2.0R</option>
              <option value={2.5}>2.5R</option>
              <option value={3.0}>3.0R</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Slippage (bps)
            </label>
            <select
              value={slippageBps}
              onChange={(e) => setSlippageBps(Number(e.target.value))}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono"
            >
              <option value={0}>0 bps (Zero)</option>
              <option value={5}>5 bps (0.05%)</option>
              <option value={10}>10 bps (0.10%)</option>
              <option value={20}>20 bps (0.20%)</option>
            </select>
          </div>
        </div>

        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          {STRATEGIES.find((s) => s.id === strategy)?.desc}
        </p>

        {error && (
          <div className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </form>

      {comparison && (
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Strategy Head-to-Head: ICT vs. Traditional vs. Combined ({comparison.symbol} ·{" "}
                {comparison.timeframe.toUpperCase()})
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                {comparison.bars_tested} bars · {comparison.start_date.slice(0, 10)} →{" "}
                {comparison.end_date.slice(0, 10)} · {comparison.source}
              </p>
            </div>
            <div className="text-xs font-mono text-neutral-600 dark:text-neutral-300">
              Top Return: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{comparison.bestByReturn}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                  <th className="py-2.5 px-4">Group</th>
                  <th className="py-2.5 px-3">Strategy</th>
                  <th className="py-2.5 px-3 text-right">Return</th>
                  <th className="py-2.5 px-3 text-right">Win Rate</th>
                  <th className="py-2.5 px-3 text-right">Avg R:R</th>
                  <th className="py-2.5 px-3 text-right">PF</th>
                  <th className="py-2.5 px-3 text-right">Max DD</th>
                  <th className="py-2.5 px-3 text-right">Setup Freq</th>
                  <th className="py-2.5 px-3 text-right">False Positives</th>
                  <th className="py-2.5 px-4 text-right">Costs ($)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {comparison.rows.map((row) => (
                  <tr key={row.strategy} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                    <td className="py-2.5 px-4 font-sans font-semibold text-neutral-700 dark:text-neutral-300">
                      {row.category}
                    </td>
                    <td className="py-2.5 px-3 font-sans text-neutral-900 dark:text-neutral-100">
                      {row.label}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        row.metrics.total_return >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {(row.metrics.total_return * 100).toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {(row.metrics.win_rate * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {row.metrics.avg_rr_achieved ?? "—"}R
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {row.metrics.profit_factor === 99 ? "∞" : row.metrics.profit_factor}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-600 dark:text-rose-400">
                      {(row.metrics.max_drawdown * 100).toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {row.metrics.setup_frequency_pct ?? 0}% ({row.metrics.trade_count})
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {row.metrics.false_positives ?? 0} ({row.metrics.false_positive_rate ?? 0}%)
                    </td>
                    <td className="py-2.5 px-4 text-right text-neutral-500 dark:text-neutral-400">
                      ${(row.metrics.total_costs_usd ?? 0).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-6 gap-px bg-neutral-200 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
            <div className="p-4 bg-white dark:bg-[#0E1014]">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Total Return</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  result.metrics.total_return >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {(result.metrics.total_return * 100).toFixed(2)}%
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                Final ${result.metrics.final_value.toLocaleString()}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-[#0E1014]">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Buy &amp; Hold</div>
              <div className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100 mt-1">
                {(result.metrics.benchmark_return * 100).toFixed(2)}%
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                {result.bars_tested} bars · {result.source}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-[#0E1014]">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Profit Factor · Avg R:R</div>
              <div className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100 mt-1">
                {result.metrics.profit_factor !== undefined
                  ? result.metrics.profit_factor === 99
                    ? "∞"
                    : result.metrics.profit_factor
                  : "—"}
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                Avg {result.metrics.avg_rr_achieved ?? "—"}R · Sharpe {result.metrics.sharpe}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-[#0E1014]">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Max Drawdown</div>
              <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                {(result.metrics.max_drawdown * 100).toFixed(2)}%
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                SL {result.config?.stop_loss_atr ?? 1.5}x ATR · TP {result.config?.take_profit_rr ?? 2}R
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-[#0E1014]">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Win Rate · Freq</div>
              <div className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100 mt-1">
                {(result.metrics.win_rate * 100).toFixed(1)}%
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                {result.metrics.trade_count} trades ({result.metrics.setup_frequency_pct ?? 0}% bars)
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-[#0E1014]">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">False Positives &amp; Fees</div>
              <div className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100 mt-1">
                {result.metrics.false_positives ?? 0} ({result.metrics.false_positive_rate ?? 0}%)
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                Costs ${(result.metrics.total_costs_usd ?? 0).toFixed(2)}
              </div>
            </div>
          </div>

          <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                Equity Curve vs. Buy &amp; Hold ({result.symbol} · {result.timeframe.toUpperCase()} ·{" "}
                {(result.direction ?? "both").toUpperCase()})
              </span>
              <span className="font-mono">
                {result.start_date.slice(0, 10)} → {result.end_date.slice(0, 10)}
              </span>
            </div>
            <EquityCurveChart curve={result.equity_curve} />
          </div>

          <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0E1014] overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Trade Log ({result.trade_log.length})
            </div>

            {/* Mobile Trade Cards */}
            <div className="sm:hidden divide-y divide-neutral-200 dark:divide-neutral-800 font-mono tabular-nums text-xs">
              {result.trade_log.slice().reverse().slice(0, 30).map((t, idx) => (
                <div key={idx} className="p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500 dark:text-neutral-400">
                      <span
                        className={`font-bold mr-1.5 ${
                          t.side === "SHORT"
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {t.side}
                      </span>
                      {t.entry_date.slice(0, 10)} → {t.exit_date.slice(0, 10)}
                    </span>
                    <span
                      className={`font-semibold ${
                        t.return_pct >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {t.return_pct >= 0 ? "+" : ""}
                      {t.return_pct}% ({t.pnl >= 0 ? "+" : ""}${t.pnl})
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-neutral-700 dark:text-neutral-300">
                    <span>
                      {t.entry_price} → {t.exit_price}
                    </span>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {t.exit_reason || "SIGNAL"}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                    <th className="py-2.5 px-4">Side</th>
                    <th className="py-2.5 px-3">Entry Date</th>
                    <th className="py-2.5 px-3">Exit Date</th>
                    <th className="py-2.5 px-3">Entry Price</th>
                    <th className="py-2.5 px-3">Exit Price</th>
                    <th className="py-2.5 px-3">Exit Trigger</th>
                    <th className="py-2.5 px-3">Return %</th>
                    <th className="py-2.5 px-4 text-right">Net P&amp;L ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {result.trade_log.slice().reverse().slice(0, 30).map((t, idx) => (
                    <tr key={idx}>
                      <td
                        className={`py-2.5 px-4 font-bold ${
                          t.side === "SHORT"
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {t.side}
                      </td>
                      <td className="py-2.5 px-3">{t.entry_date.slice(0, 16).replace("T", " ")}</td>
                      <td className="py-2.5 px-3">{t.exit_date.slice(0, 16).replace("T", " ")}</td>
                      <td className="py-2.5 px-3">{t.entry_price}</td>
                      <td className="py-2.5 px-3">{t.exit_price}</td>
                      <td className="py-2.5 px-3 text-neutral-500 dark:text-neutral-400">
                        {t.exit_reason || "SIGNAL"}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-semibold ${
                          t.return_pct >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {t.return_pct >= 0 ? "+" : ""}
                        {t.return_pct}%
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          t.pnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {t.pnl >= 0 ? "+" : ""}${t.pnl}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

