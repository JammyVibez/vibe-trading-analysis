import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import {
  JournalEntry,
  JournalOutcome,
  JournalStats,
  LiveReadinessReport,
  PaperWalletState,
  SuggestedAction,
} from "../types";

interface PaperJournalViewProps {
  entries: JournalEntry[];
  stats: JournalStats;
  accountBalance: number;
  wallet: PaperWalletState | null;
  liveReadiness: LiveReadinessReport | null;
  onRefresh: () => Promise<void>;
  onWalletUpdated: (
    wallet?: PaperWalletState | null,
    liveReadiness?: LiveReadinessReport | null
  ) => Promise<void>;
}

const OUTCOMES: JournalOutcome[] = [
  "OPEN",
  "WON",
  "LOST",
  "BREAKEVEN",
  "EXPIRED",
  "SAVED_BY_WAIT",
];

type BrokerFormat = "auto" | "mt5" | "exness" | "bybit" | "binance" | "generic";

export const PaperJournalView: React.FC<PaperJournalViewProps> = ({
  entries,
  stats,
  accountBalance,
  wallet,
  liveReadiness,
  onRefresh,
  onWalletUpdated,
}) => {
  const [filter, setFilter] = useState<"ALL" | "OPEN" | "Buy" | "Sell" | "Wait">("ALL");
  const [showForm, setShowForm] = useState(false);
  const [showBrokerSync, setShowBrokerSync] = useState(false);

  const [pnlKind, setPnlKind] = useState<"profit" | "loss">("profit");
  const [pnlAmount, setPnlAmount] = useState("");
  const [pnlSymbol, setPnlSymbol] = useState("");
  const [pnlNote, setPnlNote] = useState("");
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  const [autoCheckBusy, setAutoCheckBusy] = useState(false);
  const [autoCheckMsg, setAutoCheckMsg] = useState<string | null>(null);

  const [brokerFormat, setBrokerFormat] = useState<BrokerFormat>("auto");
  const [csvText, setCsvText] = useState("");
  const [brokerBusy, setBrokerBusy] = useState(false);
  const [brokerMsg, setBrokerMsg] = useState<string | null>(null);
  const [brokerErr, setBrokerErr] = useState<string | null>(null);
  const [exchangeStatus, setExchangeStatus] = useState<{
    bybit?: { configured: boolean };
    binance?: { configured: boolean };
  } | null>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);

  const [symbol, setSymbol] = useState("BTCUSDT");
  const [timeframe, setTimeframe] = useState("4h");
  const [action, setAction] = useState<SuggestedAction>("Buy");
  const [entryZone, setEntryZone] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!showBrokerSync || exchangeStatus) return;
    void fetchJsonWithWarmup("/api/broker/status")
      .then(({ ok, data }) => {
        if (ok) setExchangeStatus(data);
      })
      .catch(() => {
        // non-fatal
      });
  }, [showBrokerSync, exchangeStatus]);

  const filtered = entries.filter((e) => {
    if (filter === "ALL") return true;
    if (filter === "OPEN") return e.outcome === "OPEN";
    return e.action === filter;
  });

  const handlePatch = async (id: string, patch: { outcome?: JournalOutcome; pnlPct?: number; notes?: string }) => {
    await fetchJsonWithWarmup(`/api/journal/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await fetchJsonWithWarmup(`/api/journal/${id}`, { method: "DELETE" });
    await onRefresh();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim()) return;
    await fetchJsonWithWarmup("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: symbol.trim().toUpperCase(),
        timeframe,
        action,
        confidence: "Medium",
        visualBias: action === "Buy" ? "Bullish" : action === "Sell" ? "Bearish" : "Neutral",
        quantBias: action === "Buy" ? "Bullish" : action === "Sell" ? "Bearish" : "Neutral",
        aligned: action !== "Wait",
        entryZone: entryZone || "Market / Limit",
        stopLoss: stopLoss || "1x ATR invalidation",
        takeProfit: takeProfit || "2R target",
        holdingPeriod: timeframe === "4h" ? "1 - 3 days" : "Intraday / Swing",
        riskUsd: Number((accountBalance * 0.01).toFixed(2)),
        outcome: "OPEN",
        pnlPct: 0,
        notes,
      }),
    });
    setShowForm(false);
    setEntryZone("");
    setStopLoss("");
    setTakeProfit("");
    setNotes("");
    await onRefresh();
  };

  const handleRecordPnl = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(pnlAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setWalletError("Enter a positive dollar amount.");
      return;
    }
    setWalletBusy(true);
    setWalletError(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/wallet/pnl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: pnlKind,
          amountUsd: amt,
          symbol: pnlSymbol.trim() || undefined,
          note: pnlNote.trim() || undefined,
        }),
      });
      if (!ok) {
        setWalletError(data.detail || "Could not record P&L");
        return;
      }
      setPnlAmount("");
      setPnlSymbol("");
      setPnlNote("");
      await onWalletUpdated(data.wallet ?? null, data.liveReadiness ?? null);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : String(err));
    } finally {
      setWalletBusy(false);
    }
  };

  const handleResetWallet = async () => {
    setWalletBusy(true);
    setWalletError(null);
    const resetTarget = Math.max(15, wallet?.startingBalance ?? 15);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/wallet/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset",
          amountUsd: resetTarget,
          note: `Reset Wallet to $${resetTarget}`,
        }),
      });
      if (ok) {
        await onWalletUpdated(data.wallet ?? null, data.liveReadiness ?? null);
      }
    } finally {
      setWalletBusy(false);
    }
  };

  const handleAutoCheckOutcomes = async () => {
    if (autoCheckBusy) return;
    setAutoCheckBusy(true);
    setAutoCheckMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/journal/check-outcomes", {
        method: "POST",
      });
      if (!ok) {
        setAutoCheckMsg(data.detail || "Could not check open setups.");
        return;
      }
      const s = data.summary;
      if (s.openFound === 0) {
        setAutoCheckMsg("No OPEN setups in the Paper Journal right now.");
      } else if (s.updatedCount > 0) {
        const list = (s.updates as Array<{ symbol: string; newOutcome: string; pnlUsd: number }>)
          .map((u) => `${u.symbol} -> ${u.newOutcome} (${u.pnlUsd >= 0 ? "+" : ""}$${u.pnlUsd})`)
          .join(", ");
        setAutoCheckMsg(`Auto-graded ${s.updatedCount} setup(s): ${list}. Wallet & AI Memory updated.`);
      } else {
        setAutoCheckMsg(
          `Checked ${s.checkedCount} setup(s) against live candles (${s.skippedCount} missing numeric SL/TP) — none hit TP or SL yet.`
        );
      }
      await onWalletUpdated(data.wallet ?? null, data.liveReadiness ?? null);
    } catch (err) {
      setAutoCheckMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAutoCheckBusy(false);
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim() || brokerBusy) return;
    setBrokerBusy(true);
    setBrokerErr(null);
    setBrokerMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/broker/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          broker: brokerFormat,
          csvText,
        }),
      });
      if (!ok) throw new Error(data.detail || "Failed to import broker CSV");
      const r = data.report;
      setBrokerMsg(
        `Imported ${r.importedCount} fill(s) from ${r.broker} (Net ${r.totalNetPnlUsd >= 0 ? "+" : ""}$${r.totalNetPnlUsd.toFixed(2)}, Fees $${r.totalFeesUsd.toFixed(2)}). Skipped ${r.skippedDuplicateCount} duplicate(s).`
      );
      setCsvText("");
      await onWalletUpdated(data.wallet ?? null, data.liveReadiness ?? null);
    } catch (err) {
      setBrokerErr(err instanceof Error ? err.message : String(err));
    } finally {
      setBrokerBusy(false);
    }
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setBrokerErr(null);
  };

  const handleSyncExchange = async (exchange: "bybit" | "binance") => {
    if (brokerBusy) return;
    setBrokerBusy(true);
    setBrokerErr(null);
    setBrokerMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/broker/sync-exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exchange }),
      });
      if (!ok) throw new Error(data.detail || "Exchange API sync failed");
      const r = data.report;
      setBrokerMsg(
        `Synced ${r.importedCount} new closed fill(s) from ${r.broker} (${r.skippedDuplicateCount} already synced).`
      );
      await onWalletUpdated(data.wallet ?? null, data.liveReadiness ?? null);
    } catch (err) {
      setBrokerErr(err instanceof Error ? err.message : String(err));
    } finally {
      setBrokerBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Paper Wallet & Live-Trade Readiness Gate */}
      {wallet && liveReadiness && (
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0A0A0A] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Paper Wallet &amp; Live-Trade Readiness Gate
              </div>
              <div className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                {liveReadiness.headline}
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-3xl leading-relaxed">
                {liveReadiness.guidance}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Readiness Score</div>
                <div
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    liveReadiness.verdict === "READY_FOR_SMALL_LIVE"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : liveReadiness.verdict === "CAUTION"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {liveReadiness.score}/100
                </div>
                <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                  Live risk cap: {liveReadiness.recommendedLiveRiskPct}%
                </div>
              </div>
              <button
                type="button"
                disabled={walletBusy}
                onClick={handleResetWallet}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset ${Math.max(15, Math.round(wallet.startingBalance))}
              </button>
            </div>
          </div>

          {/* Wallet Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800 font-mono tabular-nums">
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Wallet Balance</div>
              <div className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                ${wallet.balance.toFixed(2)}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Start ${wallet.startingBalance.toFixed(0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Realized Net P&amp;L</div>
              <div
                className={`text-lg font-bold ${
                  wallet.netPnlUsd >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {wallet.netPnlUsd >= 0 ? "+" : "-"}${Math.abs(wallet.netPnlUsd).toFixed(2)}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {wallet.netReturnPct >= 0 ? "+" : ""}
                {wallet.netReturnPct}% return
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Profit / Loss</div>
              <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                +${wallet.totalRealizedProfitUsd.toFixed(2)}
              </div>
              <div className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                -${wallet.totalRealizedLossUsd.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Profit Factor</div>
              <div className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                {wallet.profitFactor === null ? "—" : wallet.profitFactor === 99 ? "∞" : wallet.profitFactor}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {wallet.tradeCount} wallet trades
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Drawdown &amp; Streak</div>
              <div className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                {wallet.maxDrawdownPct}% max
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {wallet.consecutiveLosses} losses in a row
              </div>
            </div>
          </div>

          {/* 5-Gate Checklist */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {liveReadiness.checks.map((chk) => (
              <div
                key={chk.id}
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  chk.passed
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : "border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 font-semibold text-neutral-900 dark:text-neutral-100">
                  <span className="truncate">{chk.label}</span>
                  {chk.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-neutral-400 shrink-0" />
                  )}
                </div>
                <div className="font-mono text-[11px] text-neutral-700 dark:text-neutral-300">{chk.actual}</div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Goal: {chk.target}</div>
              </div>
            ))}
          </div>

          {/* Quick P&L Entry + Tell-AI Tip */}
          <form onSubmit={handleRecordPnl} className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                Record Profit or Loss (or tell the AI in chat, e.g. &quot;I made $180 on BTCUSDT&quot;)
              </span>
              {wallet.consecutiveLosses >= 3 && (
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  3+ loss streak active — pause before live trading
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <select
                value={pnlKind}
                onChange={(e) => setPnlKind(e.target.value as "profit" | "loss")}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-semibold"
              >
                <option value="profit">Profit (+$)</option>
                <option value="loss">Loss (-$)</option>
              </select>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={pnlAmount}
                onChange={(e) => setPnlAmount(e.target.value)}
                placeholder="Amount USD (e.g. 150)"
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
              />
              <input
                type="text"
                value={pnlSymbol}
                onChange={(e) => setPnlSymbol(e.target.value)}
                placeholder="Symbol (optional, BTCUSDT)"
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
              />
              <input
                type="text"
                value={pnlNote}
                onChange={(e) => setPnlNote(e.target.value)}
                placeholder="Notes (optional)"
                className="min-h-[40px] sm:col-span-2 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
              />
              <button
                type="submit"
                disabled={walletBusy}
                className="min-h-[40px] px-4 py-1.5 rounded-lg bg-neutral-900 dark:bg-emerald-500 text-white dark:text-neutral-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {walletBusy ? "Saving..." : "Update Wallet"}
              </button>
            </div>
            {walletError && <div className="text-xs text-rose-600 dark:text-rose-400">{walletError}</div>}
          </form>

          {wallet.transactions.length > 0 && (
            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Recent Wallet Ledger
              </div>
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs max-h-48 overflow-y-auto">
                {wallet.transactions.slice(0, 10).map((tx) => (
                  <div key={tx.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold uppercase text-neutral-800 dark:text-neutral-200">
                        {tx.type}
                      </span>
                      {tx.symbol && (
                        <span className="ml-2 font-mono text-emerald-600 dark:text-emerald-400">{tx.symbol}</span>
                      )}
                      <span className="ml-2 text-neutral-600 dark:text-neutral-400">{tx.note}</span>
                    </div>
                    <div className="font-mono tabular-nums flex items-center gap-3 shrink-0">
                      <span
                        className={`font-semibold ${
                          tx.amountUsd >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {tx.amountUsd >= 0 ? "+" : "-"}${Math.abs(tx.amountUsd).toFixed(2)}
                      </span>
                      <span className="text-neutral-500 dark:text-neutral-400">
                        → ${tx.balanceAfter.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2-4 Week Paper Audit KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-px bg-neutral-200 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <div className="p-4 bg-white dark:bg-[#0A0A0A]">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Overall Win Rate</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100 mt-1">
            {stats.winRate}%
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
            {stats.closedTrades} closed · {stats.openTrades} open
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-[#0A0A0A]">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Expectancy / Trade</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              stats.expectancyPct >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {stats.expectancyPct >= 0 ? "+" : ""}
            {stats.expectancyPct}%
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">1% virtual risk model</div>
        </div>
        <div className="p-4 bg-white dark:bg-[#0A0A0A]">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Aligned Signal Win Rate</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.alignedWinRate}%
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Visual + Quant agree</div>
        </div>
        <div className="p-4 bg-white dark:bg-[#0A0A0A]">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Saved by &quot;Wait&quot;</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {stats.savedByWait}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
            {stats.totalWaits} Wait calls logged
          </div>
        </div>
        <div className="col-span-2 md:col-span-1 p-4 bg-white dark:bg-[#0A0A0A]">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Total Logged Setups</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100 mt-1">
            {stats.totalLogged}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">2–4 week paper audit</div>
        </div>
      </div>

      {/* Filter & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "OPEN", "Buy", "Sell", "Wait"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                filter === tab
                  ? "bg-neutral-900 text-white border-neutral-900 dark:bg-emerald-500 dark:text-neutral-950 dark:border-emerald-500"
                  : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800"
              }`}
            >
              {tab === "ALL" ? "All Setups" : tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={autoCheckBusy}
            onClick={handleAutoCheckOutcomes}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0A0A0A] text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-60"
          >
            {autoCheckBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-emerald-500" />
            )}
            Auto-Check Open Setups
          </button>

          <button
            type="button"
            onClick={() => setShowBrokerSync((v) => !v)}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0A0A0A] text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
            {showBrokerSync ? "Hide Broker Sync" : "Import Broker Fills"}
          </button>

          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {showForm ? "Cancel" : "Log Manual Paper Setup"}
          </button>
        </div>
      </div>

      {autoCheckMsg && (
        <div className="px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-900 dark:text-emerald-200">
          {autoCheckMsg}
        </div>
      )}

      {/* Broker CSV Import & Read-Only Exchange API Sync */}
      {showBrokerSync && (
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Broker CSV Trade Import &amp; Read-Only Exchange Fill Sync
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Imports real closed fills with fees/swaps and SHA-256 deduplication so re-imports never double-count your wallet or readiness score.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={brokerBusy || !exchangeStatus?.bybit?.configured}
                onClick={() => handleSyncExchange("bybit")}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
                title={
                  exchangeStatus?.bybit?.configured
                    ? "Fetch closed P&L fills from Bybit V5 API"
                    : "Set BYBIT_API_KEY and BYBIT_API_SECRET in Settings > Secrets"
                }
              >
                {exchangeStatus?.bybit?.configured ? "Sync Bybit API" : "Bybit API (Set Secret)"}
              </button>
              <button
                type="button"
                disabled={brokerBusy || !exchangeStatus?.binance?.configured}
                onClick={() => handleSyncExchange("binance")}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
                title={
                  exchangeStatus?.binance?.configured
                    ? "Fetch closed futures fills from Binance API"
                    : "Set BINANCE_API_KEY and BINANCE_API_SECRET in Settings > Secrets"
                }
              >
                {exchangeStatus?.binance?.configured ? "Sync Binance API" : "Binance API (Set Secret)"}
              </button>
            </div>
          </div>

          <form onSubmit={handleImportCsv} className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={brokerFormat}
                onChange={(e) => setBrokerFormat(e.target.value as BrokerFormat)}
                aria-label="Broker format"
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium"
              >
                <option value="auto">Auto-Detect Broker CSV</option>
                <option value="mt5">MetaTrader 5 (MT5)</option>
                <option value="exness">Exness Terminal / Report</option>
                <option value="bybit">Bybit Closed P&amp;L CSV</option>
                <option value="binance">Binance Trade History CSV</option>
                <option value="generic">Generic CSV (Symbol, Side, Profit, Fee)</option>
              </select>

              <button
                type="button"
                onClick={() => csvFileRef.current?.click()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload .CSV File
              </button>
              <input
                ref={csvFileRef}
                type="file"
                accept=".csv,.txt,text/csv"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
            </div>

            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={4}
              placeholder="Paste CSV trade history export from MetaTrader 5, Exness, Bybit, or Binance (e.g. Ticket,Symbol,Type,Volume,Price,Close Time,Commission,Swap,Profit)..."
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Read-only API credentials (BYBIT_API_KEY / BINANCE_API_KEY) are read strictly from server environment secrets.
              </span>
              <button
                type="submit"
                disabled={brokerBusy || !csvText.trim()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {brokerBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Import Fills to Wallet
              </button>
            </div>
          </form>

          {brokerMsg && (
            <div className="px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
              {brokerMsg}
            </div>
          )}
          {brokerErr && (
            <div className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-200">
              {brokerErr}
            </div>
          )}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0A0A0A] p-4 grid grid-cols-1 md:grid-cols-6 gap-3"
        >
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Symbol"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm font-mono"
          />
          <input
            type="text"
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            placeholder="Timeframe (4h)"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm font-mono"
          />
          <select
            value={action}
            onChange={(e) => setAction(e.target.value as SuggestedAction)}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-base sm:text-sm"
          >
            <option value="Buy">Buy</option>
            <option value="Sell">Sell</option>
            <option value="Wait">Wait</option>
          </select>
          <input
            type="text"
            value={entryZone}
            onChange={(e) => setEntryZone(e.target.value)}
            placeholder="Entry Price (e.g. 90000)"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm"
          />
          <input
            type="text"
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            placeholder="Stop Loss (e.g. 88500)"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
          >
            Save Entry
          </button>
          <input
            type="text"
            value={takeProfit}
            onChange={(e) => setTakeProfit(e.target.value)}
            placeholder="Take Profit (e.g. 93500)"
            className="min-h-[44px] md:col-span-2 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Setup reasoning / review notes..."
            className="min-h-[44px] md:col-span-4 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-base sm:text-sm"
          />
        </form>
      )}

      {/* Journal Cards (Mobile) + Table (Desktop) */}
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0A0A0A] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
            No paper journal entries yet. Analyze a chart in <strong>DPX Signal Studio</strong> and click{" "}
            <strong>Log to Paper Journal</strong> to start your 2–4 week audit.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {filtered.map((item) => (
                <div key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                        {item.symbol} · {item.timeframe}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                        {item.createdAt.slice(0, 10)} · {item.visualBias}/{item.quantBias} ({item.aligned ? "Aligned" : "Mixed"})
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-bold ${
                          item.action === "Buy"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : item.action === "Sell"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {item.action}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-neutral-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Delete entry"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-neutral-700 dark:text-neutral-300 space-y-0.5">
                    <div>Entry: {item.entryZone}</div>
                    <div className="text-rose-600 dark:text-rose-400">SL: {item.stopLoss}</div>
                    <div className="text-emerald-600 dark:text-emerald-400">TP: {item.takeProfit}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={item.outcome}
                      onChange={(e) => handlePatch(item.id, { outcome: e.target.value as JournalOutcome })}
                      className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-mono text-base sm:text-xs"
                    >
                      {OUTCOMES.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                    <input
                      key={`${item.id}-m-pnl-${item.pnlPct}`}
                      type="number"
                      step="0.1"
                      defaultValue={item.pnlPct}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val !== item.pnlPct) {
                          handlePatch(item.id, { pnlPct: val });
                        }
                      }}
                      aria-label="P&L percent"
                      className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums text-base sm:text-xs"
                    />
                  </div>
                  <input
                    key={`${item.id}-m-notes-${item.notes}`}
                    type="text"
                    defaultValue={item.notes}
                    placeholder="Add lesson..."
                    onBlur={(e) => {
                      if (e.target.value !== item.notes) {
                        handlePatch(item.id, { notes: e.target.value });
                      }
                    }}
                    className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent text-base sm:text-xs"
                  />
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                    <th className="py-3 px-4">Symbol · TF</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Visual / Quant</th>
                    <th className="py-3 px-3">Entry / Stop / TP</th>
                    <th className="py-3 px-3">Outcome</th>
                    <th className="py-3 px-3">P&amp;L %</th>
                    <th className="py-3 px-3">Notes</th>
                    <th className="py-3 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.symbol}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                          {item.timeframe} · {item.createdAt.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            item.action === "Buy"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : item.action === "Sell"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {item.action}
                        </span>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {item.confidence} · ${item.riskUsd}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-neutral-700 dark:text-neutral-300">
                        <div>
                          {item.visualBias} / {item.quantBias}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {item.aligned ? "Aligned" : "Mixed / Conflict"}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-neutral-700 dark:text-neutral-300 max-w-xs">
                        <div>E: {item.entryZone}</div>
                        <div className="text-rose-600 dark:text-rose-400">SL: {item.stopLoss}</div>
                        <div className="text-emerald-600 dark:text-emerald-400">TP: {item.takeProfit}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          value={item.outcome}
                          onChange={(e) => handlePatch(item.id, { outcome: e.target.value as JournalOutcome })}
                          className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-mono text-xs"
                        >
                          {OUTCOMES.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <input
                          key={`${item.id}-d-pnl-${item.pnlPct}`}
                          type="number"
                          step="0.1"
                          defaultValue={item.pnlPct}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val !== item.pnlPct) {
                              handlePatch(item.id, { pnlPct: val });
                            }
                          }}
                          className="w-20 px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono tabular-nums text-xs"
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[180px]">
                        <input
                          key={`${item.id}-d-notes-${item.notes}`}
                          type="text"
                          defaultValue={item.notes}
                          placeholder="Add lesson..."
                          onBlur={(e) => {
                            if (e.target.value !== item.notes) {
                              handlePatch(item.id, { notes: e.target.value });
                            }
                          }}
                          className="w-full px-2 py-1 rounded border border-neutral-200 dark:border-neutral-800 bg-transparent text-xs"
                        />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-1.5 rounded text-neutral-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Delete entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
