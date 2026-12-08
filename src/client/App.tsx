import React, { useEffect, useState } from "react";
import {
  Activity,
  BookOpenCheck,
  Brain,
  CandlestickChart,
  Compass,
  Cpu,
  FlaskConical,
  History,
  Menu,
  MessageSquarePlus,
  Moon,
  ScanSearch,
  Sun,
  X,
} from "lucide-react";
import { fetchJsonWithWarmup } from "./apiClient";
import { AiRoutingModal } from "./components/AiRoutingModal";
import { BacktestView } from "./components/BacktestView";
import { HybridWorkspace } from "./components/HybridWorkspace";
import { IctAnalysisView } from "./components/IctAnalysisView";
import { MemoryView } from "./components/MemoryView";
import { PaperJournalView } from "./components/PaperJournalView";
import { QuantStudioView } from "./components/QuantStudioView";
import { ReportsHistoryView } from "./components/ReportsHistoryView";
import { ScreenshotAnalyzerView } from "./components/ScreenshotAnalyzerView";
import {
  AgentSession,
  AiProviderStatusResponse,
  ConfluenceReport,
  HybridBrief,
  JournalEntry,
  JournalStats,
  LiveReadinessReport,
  MemoryStorageStatus,
  PaperWalletState,
  TradingMemory,
} from "./types";

type NavSection =
  | "hybrid"
  | "ict"
  | "screenshot"
  | "backtest"
  | "reports"
  | "journal"
  | "memory"
  | "quant";

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "hybrid", label: "AI Analyst Chat", icon: CandlestickChart },
  { id: "ict", label: "ICT Market & Signals", icon: Compass },
  { id: "screenshot", label: "Screenshot Analyzer", icon: ScanSearch },
  { id: "backtest", label: "Backtest Lab", icon: Activity },
  { id: "reports", label: "Analysis Reports", icon: History },
  { id: "journal", label: "Paper Journal", icon: BookOpenCheck },
  { id: "memory", label: "AI Memory", icon: Brain },
  { id: "quant", label: "Quant Studio", icon: FlaskConical },
];

export const App: React.FC = () => {
  const [nav, setNav] = useState<NavSection>("hybrid");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("vt_theme") !== "light";
    } catch {
      return true;
    }
  });

  const [accountBalance, setAccountBalance] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("vt_paper_balance"));
      return saved > 0 ? saved : 10000;
    } catch {
      return 10000;
    }
  });

  const [wallet, setWallet] = useState<PaperWalletState | null>(null);
  const [liveReadiness, setLiveReadiness] = useState<LiveReadinessReport | null>(null);

  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [memories, setMemories] = useState<TradingMemory[]>([]);
  const [storageStatus, setStorageStatus] = useState<MemoryStorageStatus | null>(null);
  const [aiProvidersStatus, setAiProvidersStatus] = useState<AiProviderStatusResponse | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [journalStats, setJournalStats] = useState<JournalStats>({
    totalLogged: 0,
    openTrades: 0,
    closedTrades: 0,
    winRate: 0,
    expectancyPct: 0,
    alignedWinRate: 0,
    totalWaits: 0,
    savedByWait: 0,
  });

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add("dark");
    else root.classList.remove("dark");
    try {
      localStorage.setItem("vt_theme", dark ? "dark" : "light");
    } catch {
      // ignore storage failure
    }
  }, [dark]);

  const loadMemories = async () => {
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/memories");
      if (!ok) return;
      setMemories(data.memories || []);
      if (data.status) setStorageStatus(data.status);
    } catch {
      // ignore transient startup failure
    }
  };

  const loadWallet = async () => {
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/wallet");
      if (!ok) return;
      if (data.wallet) {
        setWallet(data.wallet);
        setAccountBalance(data.wallet.balance);
      }
      if (data.liveReadiness) setLiveReadiness(data.liveReadiness);
    } catch {
      // ignore transient startup failure
    }
  };

  const loadJournal = async () => {
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/journal");
      if (!ok) return;
      setJournalEntries(data.entries || []);
      if (data.stats) setJournalStats(data.stats);
      await Promise.all([loadMemories(), loadWallet()]);
    } catch {
      // ignore transient startup failure
    }
  };

  const handleWalletUpdated = async (
    nextWallet?: PaperWalletState | null,
    nextReadiness?: LiveReadinessReport | null
  ) => {
    if (nextWallet) {
      setWallet(nextWallet);
      setAccountBalance(nextWallet.balance);
    }
    if (nextReadiness) {
      setLiveReadiness(nextReadiness);
    }
    await loadJournal();
  };

  const commitSidebarBalance = async (newBalance: number) => {
    if (!Number.isFinite(newBalance) || newBalance < 0) return;
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/wallet/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_balance",
          amountUsd: newBalance,
          note: "Updated Paper Wallet equity from sidebar",
        }),
      });
      if (ok && data.wallet) {
        setWallet(data.wallet);
        setAccountBalance(data.wallet.balance);
        if (data.liveReadiness) setLiveReadiness(data.liveReadiness);
      }
    } catch {
      // non-fatal
    }
  };

  const reloadAllState = async () => {
    try {
      const [sRes, jRes, mRes, wRes, aiRes] = await Promise.all([
        fetchJsonWithWarmup("/api/agent-sessions"),
        fetchJsonWithWarmup("/api/journal"),
        fetchJsonWithWarmup("/api/memories"),
        fetchJsonWithWarmup("/api/wallet"),
        fetchJsonWithWarmup("/api/ai-providers"),
      ]);
      if (sRes.ok) {
        const list: AgentSession[] = sRes.data.sessions || [];
        setSessions(list);
        if (list.length > 0) setActiveSessionId((prev) => prev || list[0].id);
      }
      if (jRes.ok) {
        setJournalEntries(jRes.data.entries || []);
        if (jRes.data.stats) setJournalStats(jRes.data.stats);
      }
      if (mRes.ok) {
        setMemories(mRes.data.memories || []);
        if (mRes.data.status) setStorageStatus(mRes.data.status);
      }
      if (wRes.ok) {
        if (wRes.data.wallet) {
          setWallet(wRes.data.wallet);
          setAccountBalance(wRes.data.wallet.balance);
        }
        if (wRes.data.liveReadiness) setLiveReadiness(wRes.data.liveReadiness);
      }
      if (aiRes.ok && aiRes.data?.providers) {
        setAiProvidersStatus(aiRes.data as AiProviderStatusResponse);
      }
    } catch {
      // ignore transient startup failure
    }
  };

  useEffect(() => {
    void reloadAllState();
  }, []);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;

  const handleCreateSession = async () => {
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/agent-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Chat" }),
      });
      if (!ok) return;
      const created: AgentSession = data.session;
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      setNav("hybrid");
      setMobileMenu(false);
    } catch {
      // ignore transient failure
    }
  };

  const handleSessionUpdated = (updated: AgentSession) => {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((s) => (s.id === updated.id ? updated : s));
    });
    setActiveSessionId(updated.id);
  };

  const handleLogToJournal = async (brief: HybridBrief, quant?: ConfluenceReport) => {
    const aligned =
      brief.visualBias.bias !== "Neutral" &&
      brief.visualBias.bias === brief.quantitativeBias.bias;
    const parts = brief.symbolAndTimeframe.split(/[\s—·-]+/).filter(Boolean);
    const symbol = quant?.symbol || parts[0] || "UNKNOWN";
    const timeframe = quant?.timeframe || parts[1] || "4h";

    const { ok, data } = await fetchJsonWithWarmup("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol,
        timeframe,
        action: brief.suggestedAction,
        confidence: brief.confidence,
        visualBias: brief.visualBias.bias,
        quantBias: brief.quantitativeBias.bias,
        aligned,
        entryZone: brief.howToPlaceTrade.entryZone,
        stopLoss: brief.howToPlaceTrade.stopLossOrder,
        takeProfit: brief.howToPlaceTrade.takeProfitOrder,
        holdingPeriod: `${brief.holdingPeriod.type} (${brief.holdingPeriod.approximateDuration})`,
        riskUsd: Number((accountBalance * 0.01).toFixed(2)),
        outcome: "OPEN",
        pnlPct: 0,
        notes: brief.teachingNote,
      }),
    });
    if (!ok) {
      throw new Error(data.detail || "Failed to log trade to Paper Journal");
    }
    await loadJournal();
  };

  const currentTitle = NAV_ITEMS.find((n) => n.id === nav)?.label ?? "AI Analyst Chat";

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div>
          <div className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Vibe-Trading
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Hybrid Chart & Quant AI
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenu(false)}
          className="lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Prominent Gemini-Style New Chat Button */}
      <div className="p-3 pb-1">
        <button
          type="button"
          onClick={handleCreateSession}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-sm font-medium text-slate-900 dark:text-slate-100 transition cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          New Chat
        </button>
      </div>

      <div className="p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setNav(item.id);
                setMobileMenu(false);
              }}
              className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                active
                  ? "bg-slate-900 text-white dark:bg-sky-500/15 dark:text-sky-400"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {item.label}
              </span>
              {item.id === "journal" && journalStats.totalLogged > 0 && (
                <span className="text-xs font-mono tabular-nums opacity-75">
                  {journalStats.totalLogged}
                </span>
              )}
              {item.id === "memory" && memories.length > 0 && (
                <span className="text-xs font-mono tabular-nums opacity-75">
                  {memories.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Recent Chats */}
      <div className="px-4 pt-3 pb-1.5 border-t border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Recent Chats
        </span>
      </div>
      <div className="flex-1 overflow-y-auto px-3 space-y-1">
        {sessions.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setActiveSessionId(s.id);
              setNav("hybrid");
              setMobileMenu(false);
            }}
            className={`w-full min-h-[44px] sm:min-h-[36px] text-left px-2.5 py-2 rounded-lg text-xs truncate cursor-pointer transition ${
              activeSession?.id === s.id && nav === "hybrid"
                ? "bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50"
            }`}
          >
            {s.title}
          </button>
        ))}
      </div>

      {/* Paper Wallet Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <label className="text-slate-500 dark:text-slate-400 font-medium">
            Paper Wallet ($)
          </label>
          {wallet && (
            <span
              className={`font-mono tabular-nums font-semibold ${
                wallet.netPnlUsd >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {wallet.netPnlUsd >= 0 ? "+" : ""}${wallet.netPnlUsd.toFixed(2)}
            </span>
          )}
        </div>
        <input
          type="number"
          min={0}
          step={100}
          value={accountBalance}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val)) {
              setAccountBalance(val);
            }
          }}
          onBlur={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val) && wallet && val !== wallet.balance) {
              void commitSidebarBalance(val);
            }
          }}
          className="w-full min-h-[44px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
        />
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span>1% Risk = ${(accountBalance * 0.01).toFixed(2)}</span>
          {liveReadiness && (
            <button
              type="button"
              onClick={() => {
                setNav("journal");
                setMobileMenu(false);
              }}
              className={`font-semibold hover:underline cursor-pointer ${
                liveReadiness.verdict === "READY_FOR_SMALL_LIVE"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : liveReadiness.verdict === "CAUTION"
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Live: {liveReadiness.score}/100
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-[#0F141F] h-full border-r border-slate-200 dark:border-slate-800">
            {sidebarContent}
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenu(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 sm:h-12 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B0F17]/90 backdrop-blur px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
              Vibe-Trading / <span className="text-slate-900 dark:text-slate-100 font-semibold">{currentTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Configure AI provider priority"
            >
              <Cpu className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span className="hidden sm:inline">AI:</span>
              <span>
                {aiProvidersStatus?.providers.find((p) => p.enabled)?.label.replace("Google ", "").replace(" (Grok)", "").replace(" (Claude)", "") ||
                  "Gemini"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Toggle color theme"
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {dark ? "Light" : "Dark"}
            </button>
          </div>
        </header>

        <AiRoutingModal
          open={aiModalOpen}
          status={aiProvidersStatus}
          onClose={() => setAiModalOpen(false)}
          onUpdated={(next) => setAiProvidersStatus(next)}
        />

        <main className="flex-1 w-full px-4 lg:px-8 py-4">
          {nav === "hybrid" && (
            <HybridWorkspace
              session={activeSession}
              accountBalance={accountBalance}
              onSessionUpdated={handleSessionUpdated}
              onLogToJournal={handleLogToJournal}
              onWalletUpdated={handleWalletUpdated}
            />
          )}
          {nav === "ict" && (
            <div className="max-w-7xl mx-auto py-2">
              <IctAnalysisView
                accountBalance={accountBalance}
                onJournalLogged={loadJournal}
              />
            </div>
          )}
          {nav === "screenshot" && (
            <div className="max-w-7xl mx-auto py-2">
              <ScreenshotAnalyzerView
                accountBalance={accountBalance}
                onJournalLogged={loadJournal}
              />
            </div>
          )}
          {nav === "reports" && (
            <div className="max-w-6xl mx-auto py-2">
              <ReportsHistoryView />
            </div>
          )}
          {nav === "journal" && (
            <div className="max-w-6xl mx-auto py-2">
              <PaperJournalView
                entries={journalEntries}
                stats={journalStats}
                accountBalance={accountBalance}
                wallet={wallet}
                liveReadiness={liveReadiness}
                onRefresh={loadJournal}
                onWalletUpdated={handleWalletUpdated}
              />
            </div>
          )}
          {nav === "memory" && (
            <div className="max-w-6xl mx-auto py-2">
              <MemoryView
                memories={memories}
                storageStatus={storageStatus}
                onRefresh={loadMemories}
                onFullRestore={reloadAllState}
              />
            </div>
          )}
          {nav === "backtest" && (
            <div className="max-w-6xl mx-auto py-2">
              <BacktestView />
            </div>
          )}
          {nav === "quant" && (
            <div className="max-w-6xl mx-auto py-2">
              <QuantStudioView />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
