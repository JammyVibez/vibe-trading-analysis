import React, { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  BookOpenCheck,
  Brain,
  CandlestickChart,
  Compass,
  Cpu,
  FlaskConical,
  History,
  Loader2,
  LogOut,
  Menu,
  MessageSquarePlus,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import {
  clearAuthToken,
  fetchJsonWithWarmup,
  getAuthToken,
  setAuthToken,
  setStoredAiRouting,
} from "./apiClient";
import { AdminView } from "./components/AdminView";
import { AiRoutingModal } from "./components/AiRoutingModal";
import { AuthView } from "./components/AuthView";
import { BacktestView } from "./components/BacktestView";
import { DpxLogo } from "./components/DpxLogo";
import { IctAnalysisView } from "./components/IctAnalysisView";
import { LandingPage } from "./components/LandingPage";
import { MemoryView } from "./components/MemoryView";
import { NotificationCenter, NotificationToast } from "./components/NotificationCenter";
import { OnboardingFlow } from "./components/OnboardingFlow";
import { PaperJournalView } from "./components/PaperJournalView";
import { ProfilePortfolioView } from "./components/ProfilePortfolioView";
import { QuantStudioView } from "./components/QuantStudioView";
import { ReportsHistoryView } from "./components/ReportsHistoryView";
import { UnifiedAiStudio } from "./components/UnifiedAiStudio";
import {
  AgentSession,
  AiProviderStatusResponse,
  AuthResponse,
  AutoAlertPreferences,
  ConfluenceReport,
  HybridBrief,
  JournalEntry,
  JournalStats,
  LiveReadinessReport,
  MemoryStorageStatus,
  PaperWalletState,
  RadarScanSummary,
  RadarStatusSnapshot,
  TradeNotification,
  TradingMemory,
  UserProfile,
} from "./types";

type NavSection =
  | "studio"
  | "ict"
  | "backtest"
  | "reports"
  | "journal"
  | "memory"
  | "quant"
  | "portfolio"
  | "admin";

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: "studio", label: "DPX Signal Studio", icon: CandlestickChart },
  { id: "ict", label: "ICT Market & Signals", icon: Compass },
  { id: "backtest", label: "Backtest Lab", icon: Activity },
  { id: "reports", label: "Analysis Reports", icon: History },
  { id: "journal", label: "Paper Journal", icon: BookOpenCheck },
  { id: "memory", label: "AI Memory", icon: Brain },
  { id: "quant", label: "Quant Studio", icon: FlaskConical },
  { id: "portfolio", label: "Profile & Portfolio", icon: UserCheck },
  { id: "admin", label: "Admin Console", icon: ShieldCheck, adminOnly: true },
];

export const App: React.FC = () => {
  const [nav, setNav] = useState<NavSection>("studio");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("vt_theme") !== "light";
    } catch {
      return true;
    }
  });

  const [initialResetToken, setInitialResetToken] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get("reset_token")?.trim() || "";
    } catch {
      return "";
    }
  });
  const [authBooting, setAuthBooting] = useState<boolean>(() => {
    try {
      if (window.location.hash.startsWith("#dpx_oauth=")) return true;
    } catch {
      // ignore hash check errors
    }
    return Boolean(getAuthToken());
  });
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [unauthView, setUnauthView] = useState<"landing" | "auth">(() =>
    initialResetToken ? "auth" : "landing"
  );
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "register">("register");
  const [user, setUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (!initialResetToken) return;
    setUnauthView("auth");
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("reset_token")) {
        url.searchParams.delete("reset_token");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore history errors
    }
  }, [initialResetToken]);

  const [accountBalance, setAccountBalance] = useState<number>(100);
  const [wallet, setWallet] = useState<PaperWalletState | null>(null);
  const [liveReadiness, setLiveReadiness] = useState<LiveReadinessReport | null>(null);

  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [memories, setMemories] = useState<TradingMemory[]>([]);
  const [storageStatus, setStorageStatus] = useState<MemoryStorageStatus | null>(null);
  const [aiProvidersStatus, setAiProvidersStatus] = useState<AiProviderStatusResponse | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [notifications, setNotifications] = useState<TradeNotification[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [alertPrefs, setAlertPrefs] = useState<AutoAlertPreferences | null>(null);
  const [radarStatus, setRadarStatus] = useState<RadarStatusSnapshot | null>(null);
  const [radarScanning, setRadarScanning] = useState(false);
  const [lastScanSummary, setLastScanSummary] = useState<RadarScanSummary | null>(null);
  const [toastNotif, setToastNotif] = useState<TradeNotification | null>(null);
  const [hasResendEmail, setHasResendEmail] = useState(false);
  const [ictFocusTarget, setIctFocusTarget] = useState<{
    symbol: string;
    timeframe: string;
    key: number;
  } | null>(null);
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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const activeLabel = user?.onboardingCompleted
      ? NAV_ITEMS.find((n) => n.id === nav)?.label
      : undefined;
    document.title = activeLabel
      ? `${activeLabel} — DPX Trading Signals`
      : "DPX Trading Signals — Institutional AI & ICT Signal Studio";
    const currentUrl = window.location.origin + window.location.pathname;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute("href", currentUrl);
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute("content", currentUrl);
  }, [nav, user?.onboardingCompleted]);

  const loadMemories = async () => {
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/memories");
      if (!ok) return;
      setMemories(data.memories || []);
      if (data.status) setStorageStatus(data.status);
    } catch {
      // ignore transient failure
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
      // ignore transient failure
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
      // ignore transient failure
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
    const safeBalance = Math.max(15, newBalance);
    if (!Number.isFinite(safeBalance)) return;
    setAccountBalance(safeBalance);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/wallet/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_balance",
          amountUsd: safeBalance,
          note: "Updated wallet capital from sidebar",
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
      const [sRes, jRes, mRes, wRes, aiRes, nRes, cRes] = await Promise.all([
        fetchJsonWithWarmup("/api/agent-sessions"),
        fetchJsonWithWarmup("/api/journal"),
        fetchJsonWithWarmup("/api/memories"),
        fetchJsonWithWarmup("/api/wallet"),
        fetchJsonWithWarmup("/api/ai-providers"),
        fetchJsonWithWarmup("/api/notifications"),
        fetchJsonWithWarmup("/api/connections"),
      ]);
      if (sRes.ok) {
        const list: AgentSession[] = sRes.data.sessions || [];
        setSessions(list);
        if (list.length > 0) {
          setActiveSessionId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0].id));
        } else {
          setActiveSessionId("");
        }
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
        const aiData = aiRes.data as AiProviderStatusResponse;
        setAiProvidersStatus(aiData);
        if (aiData.routing) {
          setStoredAiRouting(aiData.routing);
        }
      }
      if (nRes.ok) {
        setNotifications(nRes.data.notifications || []);
        setUnreadNotifCount(Number(nRes.data.unreadCount) || 0);
        if (nRes.data.preferences) setAlertPrefs(nRes.data.preferences);
        if (nRes.data.radarStatus) setRadarStatus(nRes.data.radarStatus);
      }
      if (cRes.ok && cRes.data?.integrations) {
        setHasResendEmail(Boolean(cRes.data.integrations.resendEmail));
      }
    } catch {
      // ignore transient failure
    }
  };

  useEffect(() => {
    let cancelled = false;

    const consumeHashOAuth = (): { handled: boolean } => {
      try {
        const hash = window.location.hash || "";
        if (!hash.startsWith("#dpx_oauth=")) return { handled: false };
        const rawJson = decodeURIComponent(hash.slice("#dpx_oauth=".length));
        window.history.replaceState({}, "", window.location.pathname + window.location.search);
        const msg = JSON.parse(rawJson) as {
          type?: string;
          payload?: AuthResponse;
          error?: string;
        };
        if (msg.type === "DPX_GOOGLE_AUTH_SUCCESS" && msg.payload?.user) {
          if (msg.payload.token) {
            setAuthToken(msg.payload.token);
          }
          void handleAuthenticated(msg.payload).finally(() => {
            if (!cancelled) setAuthBooting(false);
          });
          return { handled: true };
        }
        if (msg.type === "DPX_GOOGLE_AUTH_ERROR") {
          setOauthError(String(msg.error || "Google Sign-In failed."));
          setUnauthView("auth");
          setAuthBooting(false);
          return { handled: true };
        }
      } catch {
        setOauthError("Could not complete Google Sign-In redirect. Please try again.");
        setUnauthView("auth");
        setAuthBooting(false);
        return { handled: true };
      }
      return { handled: false };
    };

    if (consumeHashOAuth().handled) {
      return () => {
        cancelled = true;
      };
    }

    const token = getAuthToken();
    if (!token) {
      setAuthBooting(false);
      return;
    }
    (async () => {
      try {
        const { ok, status, data } = await fetchJsonWithWarmup<AuthResponse>("/api/auth/me");
        if (cancelled) return;
        if (!ok || status === 401 || !data?.user) {
          clearAuthToken();
          setUser(null);
          return;
        }
        setUser(data.user);
        if (data.wallet) {
          setWallet(data.wallet);
          setAccountBalance(data.wallet.balance);
        }
        if (data.liveReadiness) setLiveReadiness(data.liveReadiness);
        if (data.user.onboardingCompleted) {
          await reloadAllState();
        }
      } catch {
        if (!cancelled) {
          clearAuthToken();
          setUser(null);
        }
      } finally {
        if (!cancelled) setAuthBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthenticated = async (payload: AuthResponse) => {
    setUser(payload.user);
    if (payload.wallet) {
      setWallet(payload.wallet);
      setAccountBalance(payload.wallet.balance);
    }
    if (payload.liveReadiness) setLiveReadiness(payload.liveReadiness);
    setNav("studio");
    if (payload.user.onboardingCompleted) {
      await reloadAllState();
    }
  };

  const handleOnboardingCompleted = async (payload: AuthResponse) => {
    setUser(payload.user);
    if (payload.wallet) {
      setWallet(payload.wallet);
      setAccountBalance(payload.wallet.balance);
    }
    if (payload.liveReadiness) setLiveReadiness(payload.liveReadiness);
    setNav("studio");
    await reloadAllState();
  };

  useEffect(() => {
    if (!user || !user.onboardingCompleted) return;
    const token = getAuthToken();
    if (!token || typeof EventSource === "undefined") return;

    let toastTimer: ReturnType<typeof setTimeout> | null = null;
    const es = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(token)}`);

    es.onmessage = (evt) => {
      try {
        const payload = JSON.parse(evt.data) as {
          type?: string;
          notification?: TradeNotification;
          unreadCount?: number;
          radarStatus?: RadarStatusSnapshot;
        };
        if (typeof payload.unreadCount === "number") {
          setUnreadNotifCount(payload.unreadCount);
        }
        if (payload.radarStatus) {
          setRadarStatus(payload.radarStatus);
        }
        if (payload.type === "notification" && payload.notification) {
          const incoming = payload.notification;
          setNotifications((prev) => {
            const deduped = prev.filter((item) => item.id !== incoming.id);
            return [incoming, ...deduped].slice(0, 80);
          });
          setToastNotif(incoming);
          if (toastTimer) clearTimeout(toastTimer);
          toastTimer = setTimeout(() => {
            setToastNotif((curr) => (curr?.id === incoming.id ? null : curr));
          }, 8000);

          if (
            alertPrefs?.browserPushEnabled &&
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            try {
              new Notification(`DPX ${incoming.bias} Signal: ${incoming.symbol}`, {
                body: `${incoming.action} (${incoming.timeframe.toUpperCase()} · ${incoming.confidenceScore}%) — ${incoming.message}`,
              });
            } catch {
              // ignore desktop notification failure in sandboxed iframes
            }
          }
        }
      } catch {
        // ignore malformed keepalive payloads
      }
    };

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      es.close();
    };
  }, [user?.id, user?.onboardingCompleted, alertPrefs?.browserPushEnabled]);

  const handleLogout = async () => {
    try {
      await fetchJsonWithWarmup("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore network errors on signout
    }
    clearAuthToken();
    setUser(null);
    setWallet(null);
    setLiveReadiness(null);
    setSessions([]);
    setActiveSessionId("");
    setJournalEntries([]);
    setMemories([]);
    setNotifications([]);
    setUnreadNotifCount(0);
    setAlertPrefs(null);
    setRadarStatus(null);
    setLastScanSummary(null);
    setToastNotif(null);
    setNotifDrawerOpen(false);
    setUnauthView("landing");
    setMobileMenu(false);
  };

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;

  const handleCreateSession = async () => {
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/agent-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Analysis" }),
      });
      if (!ok) return;
      const created: AgentSession = data.session;
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      setNav("studio");
      setMobileMenu(false);
    } catch {
      // ignore transient failure
    }
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const { ok } = await fetchJsonWithWarmup(`/api/agent-sessions/${sessionId}`, {
        method: "DELETE",
      });
      if (!ok) return;
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== sessionId);
        if (activeSessionId === sessionId) {
          setActiveSessionId(next[0]?.id ?? "");
        }
        return next;
      });
    } catch {
      // ignore failure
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
    const riskPct = user?.defaultRiskPct ?? 1;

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
        riskUsd: Number(((accountBalance * riskPct) / 100).toFixed(2)),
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

  const handleScanMarketsNow = async () => {
    setRadarScanning(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/notifications/scan-now", {
        method: "POST",
      });
      if (!ok) return;
      if (data.summary) setLastScanSummary(data.summary);
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
      if (typeof data.unreadCount === "number") setUnreadNotifCount(data.unreadCount);
      if (data.preferences) setAlertPrefs(data.preferences);
      if (data.radarStatus) setRadarStatus(data.radarStatus);
    } finally {
      setRadarScanning(false);
    }
  };

  const handleMarkNotifRead = async (id: string, isRead = true) => {
    const { ok, data } = await fetchJsonWithWarmup("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isRead }),
    });
    if (!ok) return;
    if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    if (typeof data.unreadCount === "number") setUnreadNotifCount(data.unreadCount);
  };

  const handleMarkAllNotifsRead = async () => {
    const { ok, data } = await fetchJsonWithWarmup("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    if (!ok) return;
    if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    setUnreadNotifCount(0);
  };

  const handleDeleteNotif = async (id: string) => {
    const { ok, data } = await fetchJsonWithWarmup(`/api/notifications/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!ok) return;
    if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    if (typeof data.unreadCount === "number") setUnreadNotifCount(data.unreadCount);
  };

  const handleClearNotifs = async () => {
    const { ok } = await fetchJsonWithWarmup("/api/notifications", { method: "DELETE" });
    if (!ok) return;
    setNotifications([]);
    setUnreadNotifCount(0);
  };

  const handleUpdateAlertPrefs = async (patch: Partial<AutoAlertPreferences>) => {
    const { ok, data } = await fetchJsonWithWarmup("/api/notifications/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!ok) return;
    if (data.preferences) setAlertPrefs(data.preferences);
    if (data.radarStatus) setRadarStatus(data.radarStatus);
  };

  const handleInspectNotifChart = (symbol: string, timeframe: string) => {
    setNotifDrawerOpen(false);
    setIctFocusTarget({ symbol, timeframe, key: Date.now() });
    setNav("ict");
  };

  const handleLogAlertToJournal = async (n: TradeNotification) => {
    const riskPctVal = user?.defaultRiskPct ?? 1;
    const { ok, data } = await fetchJsonWithWarmup("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: n.symbol,
        timeframe: n.timeframe,
        action: n.action === "BUY" ? "Buy" : n.action === "SELL" ? "Sell" : "Wait",
        confidence:
          n.confidenceScore >= 75 ? "High" : n.confidenceScore >= 60 ? "Medium" : "Low",
        visualBias: n.bias,
        quantBias: n.bias,
        aligned: n.bias !== "Neutral",
        entryZone: n.entryZone || "Live market trigger",
        stopLoss: n.stopLoss || "See chart invalidation",
        takeProfit: n.takeProfit || "See liquidity target",
        holdingPeriod: `${n.timeframe.toUpperCase()} Autonomous Radar`,
        riskUsd: Number(((accountBalance * riskPctVal) / 100).toFixed(2)),
        outcome: "OPEN",
        pnlPct: 0,
        notes: `${n.title}: ${n.aiReasoning || n.message}`,
      }),
    });
    if (!ok) {
      throw new Error(data.detail || "Failed to log radar signal to Paper Journal");
    }
    await loadJournal();
  };

  // Auth loading state
  if (authBooting) {
    return (
      <div className="min-h-[100dvh] bg-white text-neutral-950 dark:bg-black dark:text-neutral-100 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <DpxLogo size="lg" />
          <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
            Restoring your encrypted DPX workspace...
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Landing / Auth views
  if (!user) {
    if (unauthView === "auth") {
      return (
        <AuthView
          initialMode={authInitialMode}
          initialResetToken={initialResetToken}
          onConsumeResetToken={() => setInitialResetToken("")}
          initialOAuthError={oauthError}
          onConsumeOAuthError={() => setOauthError(null)}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
          onBackToLanding={() => setUnauthView("landing")}
          onAuthenticated={handleAuthenticated}
        />
      );
    }
    return (
      <LandingPage
        dark={dark}
        onToggleTheme={() => setDark((d) => !d)}
        onOpenAuth={(mode) => {
          setAuthInitialMode(mode);
          setUnauthView("auth");
        }}
      />
    );
  }

  // Multi-step onboarding gate
  if (!user.onboardingCompleted) {
    return (
      <OnboardingFlow
        user={user}
        onCompleted={handleOnboardingCompleted}
        onLogout={handleLogout}
      />
    );
  }

  const currentTitle = NAV_ITEMS.find((n) => n.id === nav)?.label ?? "DPX Signal Studio";
  const riskPct = user.defaultRiskPct || 1;
  const riskDollarValue = ((accountBalance * riskPct) / 100).toFixed(2);
  const initials = (user.displayName || user.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-neutral-900 flex items-center justify-between">
        <DpxLogo size="sm" showSubtitle subtitle="Signal Terminal" />
        <button
          type="button"
          onClick={() => setMobileMenu(false)}
          className="lg:hidden min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Prominent New Analysis Button */}
      <div className="p-3 pb-1">
        <button
          type="button"
          onClick={handleCreateSession}
          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-neutral-950 hover:bg-neutral-800 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/20 dark:border dark:border-emerald-500/30 text-sm font-medium text-white dark:text-emerald-300 transition cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4 text-emerald-400" />
          New Analysis
        </button>
      </div>

      <div className="p-3 space-y-1">
        {NAV_ITEMS.filter((item) => !item.adminOnly || user.role === "admin").map((item) => {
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
              className={`w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                active
                  ? "bg-neutral-950 text-white dark:bg-neutral-900 dark:text-emerald-400 dark:border dark:border-neutral-800"
                  : "text-neutral-700 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900/70 dark:hover:text-neutral-100"
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-emerald-400" : ""}`} />
                <span className="truncate">{item.label}</span>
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
      <div className="px-4 pt-3 pb-1.5 border-t border-neutral-200 dark:border-neutral-900 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-500">
          Your History
        </span>
        <span className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-600">
          {sessions.length}
        </span>
      </div>
      <div className="flex-1 overflow-y-auto px-3 space-y-1">
        {sessions.map((s) => {
          const isSelected = activeSession?.id === s.id && nav === "studio";
          return (
            <div
              key={s.id}
              onClick={() => {
                setActiveSessionId(s.id);
                setNav("studio");
                setMobileMenu(false);
              }}
              className={`group w-full min-h-[36px] flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition ${
                isSelected
                  ? "bg-neutral-200/80 dark:bg-neutral-900 text-neutral-950 dark:text-white font-semibold"
                  : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900/60"
              }`}
            >
              <span className="truncate">{s.title}</span>
              <button
                type="button"
                onClick={(e) => handleDeleteSession(s.id, e)}
                aria-label={`Delete ${s.title}`}
                className="opacity-75 lg:opacity-0 lg:group-hover:opacity-100 p-1.5 rounded hover:bg-neutral-300 dark:hover:bg-neutral-800 text-neutral-500 hover:text-rose-500 transition cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Wallet & Capital Footer */}
      <div className="p-3 border-t border-neutral-200 dark:border-neutral-900 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setNav("portfolio");
              setMobileMenu(false);
            }}
            className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white font-medium cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Capital (USD)
          </button>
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
          min={15}
          step={5}
          value={accountBalance}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val)) {
              setAccountBalance(val);
            }
          }}
          onBlur={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val) && (!wallet || Math.max(15, val) !== wallet.balance)) {
              void commitSidebarBalance(val);
            }
          }}
          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-sm sm:text-xs font-mono tabular-nums text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-emerald-500"
        />
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
          <span>
            {riskPct}% Risk = ${riskDollarValue}
          </span>
          {liveReadiness && (
            <button
              type="button"
              onClick={() => {
                setNav("portfolio");
                setMobileMenu(false);
              }}
              className={`font-semibold hover:underline cursor-pointer ${
                liveReadiness.verdict === "READY_FOR_SMALL_LIVE"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : liveReadiness.verdict === "CAUTION"
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              Live: {liveReadiness.score}/100
            </button>
          )}
        </div>

        {/* User Profile Strip */}
        <button
          type="button"
          onClick={() => {
            setNav("portfolio");
            setMobileMenu(false);
          }}
          className="w-full pt-2 mt-1 border-t border-neutral-200 dark:border-neutral-900 flex items-center gap-2.5 text-left hover:opacity-90 transition cursor-pointer"
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/10"
            />
          ) : (
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 border border-white/10"
              style={{ backgroundColor: user.avatarColor || "#10b981" }}
            >
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-neutral-950 dark:text-neutral-100 truncate flex items-center gap-1.5">
              <span className="truncate">{user.displayName}</span>
              {user.role === "admin" && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-mono text-[9px] font-bold uppercase shrink-0">
                  Admin
                </span>
              )}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-500 truncate">
              @{user.handle}
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex bg-white dark:bg-black text-neutral-950 dark:text-neutral-100 overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 border-r border-neutral-200 dark:border-neutral-900 bg-neutral-50 dark:bg-[#0A0A0A] sticky top-0 h-[100dvh]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[min(82vw,280px)] bg-white dark:bg-[#0A0A0A] h-full border-r border-neutral-200 dark:border-neutral-900">
            {sidebarContent}
          </div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileMenu(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-black">
        <header className="sticky top-0 z-30 h-14 sm:h-12 border-b border-neutral-200 dark:border-neutral-900 bg-white/95 dark:bg-black/95 backdrop-blur px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-neutral-500 dark:text-neutral-500 truncate min-w-0">
              <span className="hidden sm:inline">DPX Trading Signals / </span>
              <span className="text-neutral-950 dark:text-white font-semibold truncate">{currentTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotifDrawerOpen(true)}
              className="relative min-h-[38px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Open AI Trade Radar and Notifications"
              title="AI Trade Radar & Live Signal Alerts"
            >
              <Bell
                className={`w-3.5 h-3.5 ${
                  unreadNotifCount > 0 ? "text-emerald-500" : ""
                }`}
              />
              <span className="hidden md:inline">Radar</span>
              {unreadNotifCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-black text-[10px] font-mono font-bold tabular-nums leading-4">
                  {unreadNotifCount > 99 ? "99+" : unreadNotifCount}
                </span>
              )}
            </button>

            {(() => {
              const activeAi =
                aiProvidersStatus?.providers.find((p) => p.enabled && p.configured) ||
                aiProvidersStatus?.providers.find((p) => p.enabled);
              const shortLabel =
                activeAi?.label
                  .replace("Google ", "")
                  .replace(" (Grok)", "")
                  .replace(" (Claude)", "") || "Gemini";
              return (
                <button
                  type="button"
                  onClick={() => setAiModalOpen(true)}
                  className="min-h-[38px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-2 sm:px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap shrink-0 cursor-pointer"
                  aria-label="Configure AI provider priority"
                  title={
                    activeAi
                      ? `Active AI: ${activeAi.label} (${activeAi.selectedModel})`
                      : "Configure AI provider priority"
                  }
                >
                  <Cpu className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">AI:</span>
                  <span className="max-w-[56px] sm:max-w-none truncate">{shortLabel}</span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="min-h-[38px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-2 sm:px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Toggle color theme"
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{dark ? "Light" : "Dark"}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="min-h-[38px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <AiRoutingModal
          open={aiModalOpen}
          status={aiProvidersStatus}
          onClose={() => setAiModalOpen(false)}
          onUpdated={(next) => {
            setAiProvidersStatus(next);
            if (next.routing) setStoredAiRouting(next.routing);
          }}
        />

        <NotificationCenter
          open={notifDrawerOpen}
          notifications={notifications}
          unreadCount={unreadNotifCount}
          preferences={alertPrefs}
          radarStatus={radarStatus}
          scanning={radarScanning}
          lastScanSummary={lastScanSummary}
          hasResendEmail={hasResendEmail}
          onClose={() => setNotifDrawerOpen(false)}
          onScanNow={handleScanMarketsNow}
          onMarkRead={handleMarkNotifRead}
          onMarkAllRead={handleMarkAllNotifsRead}
          onDeleteNotification={handleDeleteNotif}
          onClearAll={handleClearNotifs}
          onUpdatePreferences={handleUpdateAlertPrefs}
          onInspectChart={handleInspectNotifChart}
          onLogAlertToJournal={handleLogAlertToJournal}
        />

        <NotificationToast
          notification={toastNotif}
          onDismiss={() => setToastNotif(null)}
          onInspect={handleInspectNotifChart}
        />

        <main className="flex-1 w-full min-w-0 px-3 sm:px-4 lg:px-8 py-3 sm:py-4 overflow-x-clip">
          {nav === "studio" && (
            <UnifiedAiStudio
              user={user}
              session={activeSession}
              accountBalance={accountBalance}
              onSessionUpdated={handleSessionUpdated}
              onLogToJournal={handleLogToJournal}
              onJournalChanged={loadJournal}
              onWalletUpdated={handleWalletUpdated}
              onOpenPortfolio={() => setNav("portfolio")}
            />
          )}
          {nav === "ict" && (
            <div className="max-w-7xl mx-auto py-2">
              <IctAnalysisView
                accountBalance={accountBalance}
                focusTarget={ictFocusTarget}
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
          {nav === "portfolio" && (
            <ProfilePortfolioView
              user={user}
              wallet={wallet}
              liveReadiness={liveReadiness}
              onUserUpdated={(updated) => setUser(updated)}
              onWalletUpdated={handleWalletUpdated}
              onWorkspaceImported={reloadAllState}
              onLogout={handleLogout}
            />
          )}
          {nav === "admin" && user.role === "admin" && (
            <div className="max-w-6xl mx-auto py-2">
              <AdminView
                currentUser={user}
                onCurrentUserRoleSync={(updated) => setUser(updated)}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
