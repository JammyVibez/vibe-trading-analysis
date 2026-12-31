import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  BookOpenCheck,
  Brain,
  Compass,
  Crown,
  GraduationCap,
  Home,
  LayoutGrid,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  Newspaper,
  ShieldCheck,
  Sun,
  Trophy,
  User as UserIcon,
  Users,
  X,
  Zap,
  Target,
} from "lucide-react";
import {
  clearAuthToken,
  fetchJsonWithWarmup,
  formatRoleLabel,
  getAuthToken,
  getCachedUserProfile,
  isClientExecutiveAdmin,
  isClientPremium,
  isClientStaffRole,
  setAuthToken,
  setCachedUserProfile,
  setStoredAiRouting,
} from "./apiClient";
import {
  DEFAULT_SIGNAL_EXECUTION_NOTE,
  buildDefaultBreakevenRule,
  isCryptoSignalCategory,
  resolveSignalCategory,
} from "../shared/cryptoSignalFormat";
import { AuthView } from "./components/AuthView";
import { DpxLogo } from "./components/DpxLogo";
import { DpxSplashLoader } from "./components/DpxSplashLoader";
import { HomeDashboardView } from "./components/HomeDashboardView";
import { LandingPage } from "./components/LandingPage";
import { OfflineIndicator, PWAInstallButton } from "./components/NetworkStatusBanner";
import { NotificationCenter, NotificationToast } from "./components/NotificationCenter";
import type { PreAuthOnboardingData } from "./components/PreAuthOnboarding";
import { PremiumGateCard } from "./components/PremiumGateCard";
import { RoleBadge } from "./components/RoleBadge";
import { WELCOME_SEEN_STORAGE_KEY, WelcomeShowcase } from "./components/WelcomeShowcase";
import type { AdminSignalDraft } from "./signalExtractor";
import { prefetchHandlers } from "./viewPrefetch";

const AcademyView = lazy(() =>
  import("./components/AcademyView").then((m) => ({ default: m.AcademyView }))
);
const AdminView = lazy(() =>
  import("./components/AdminView").then((m) => ({ default: m.AdminView }))
);
const AiRoutingModal = lazy(() =>
  import("./components/AiRoutingModal").then((m) => ({ default: m.AiRoutingModal }))
);
const BacktestView = lazy(() =>
  import("./components/BacktestView").then((m) => ({ default: m.BacktestView }))
);
const ChallengesView = lazy(() =>
  import("./components/ChallengesView").then((m) => ({ default: m.ChallengesView }))
);
const CommunityView = lazy(() =>
  import("./components/CommunityView").then((m) => ({ default: m.CommunityView }))
);
const MarketIntelligenceView = lazy(() =>
  import("./components/MarketIntelligenceView").then((m) => ({ default: m.MarketIntelligenceView }))
);
const MemberProfilePage = lazy(() =>
  import("./components/MemberProfilePage").then((m) => ({ default: m.MemberProfilePage }))
);
const MembershipView = lazy(() =>
  import("./components/MembershipView").then((m) => ({ default: m.MembershipView }))
);
const OnboardingFlow = lazy(() =>
  import("./components/OnboardingFlow").then((m) => ({ default: m.OnboardingFlow }))
);
const PaperJournalView = lazy(() =>
  import("./components/PaperJournalView").then((m) => ({ default: m.PaperJournalView }))
);
const PreAuthOnboarding = lazy(() =>
  import("./components/PreAuthOnboarding").then((m) => ({ default: m.PreAuthOnboarding }))
);
const ProfileSettingsView = lazy(() =>
  import("./components/ProfileSettingsView").then((m) => ({ default: m.ProfileSettingsView }))
);
const SignalsCentreView = lazy(() =>
  import("./components/SignalsCentreView").then((m) => ({ default: m.SignalsCentreView }))
);
const ScalpingModeView = lazy(() =>
  import("./components/ScalpingModeView").then((m) => ({ default: m.ScalpingModeView }))
);

const StrategyDeskView = lazy(() =>
  import("./components/StrategyDeskView").then((m) => ({ default: m.StrategyDeskView }))
);
const StreamView = lazy(() =>
  import("./components/StreamView").then((m) => ({ default: m.StreamView }))
);
const StudentAiView = lazy(() =>
  import("./components/StudentAiView").then((m) => ({ default: m.StudentAiView }))
);
const TeamAndMessagesView = lazy(() =>
  import("./components/TeamAndMessagesView").then((m) => ({ default: m.TeamAndMessagesView }))
);

/**
 * A skeleton in the shape of a dashboard, not a spinner. The layout is already painted when the
 * chunk lands, so the page appears to fill in rather than to arrive.
 */
const ViewChunkFallback: React.FC = () => (
  <div className="min-h-[42dvh] p-4 sm:p-6" aria-busy="true" aria-label="Loading view">
    <div className="animate-pulse space-y-4">
      <div className="h-6 w-52 rounded-md bg-neutral-200/70 dark:bg-[#1B222C]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[76px] rounded-xl bg-neutral-200/60 dark:bg-[#161C25]" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="h-56 rounded-xl bg-neutral-200/60 dark:bg-[#161C25] lg:col-span-2" />
        <div className="h-56 rounded-xl bg-neutral-200/60 dark:bg-[#161C25]" />
      </div>
    </div>
  </div>
);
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
  PlatformViewTab,
  RadarScanSummary,
  RadarScannedAnalysisSnapshot,
  RadarStatusSnapshot,
  TradeNotification,
  TradingMemory,
  UserNotificationSettings,
  UserProfile,
} from "./types";

const NAV_ITEMS: Array<{
  id: PlatformViewTab;
  label: string;
  group: "main" | "tools" | "account";
  icon: React.ComponentType<{ className?: string }>;
  staffOnly?: boolean;
  premiumOnly?: boolean;
}> = [
  { id: "home", label: "Home", group: "main", icon: Home },
  { id: "community", label: "Community", group: "main", icon: Users },
  { id: "signals", label: "Signals", group: "main", icon: Compass },
  { id: "market_intel", label: "News & Calendar", group: "main", icon: Newspaper },
  { id: "academy", label: "DPX Academy", group: "main", icon: GraduationCap },
  { id: "challenges", label: "Challenges", group: "main", icon: Award },
  { id: "dpx_ai", label: "DPX AI", group: "main", icon: Brain, premiumOnly: true },
  { id: "stream", label: "Success Stories", group: "main", icon: Trophy },
  { id: "team_dm", label: "DPX Team & DMs", group: "main", icon: MessageSquare },
  { id: "scalping", label: "Scalping Mode", group: "tools", icon: Zap, premiumOnly: true },
  { id: "strategies", label: "Strategy Desk", group: "tools", icon: Target, premiumOnly: true },
  { id: "journal", label: "Paper Journal", group: "tools", icon: BookOpenCheck, premiumOnly: true },
  { id: "backtest", label: "Backtest Lab", group: "tools", icon: Activity, premiumOnly: true },
  { id: "membership", label: "Membership", group: "account", icon: Crown },
  { id: "profile", label: "Profile & Settings", group: "account", icon: UserIcon },
  { id: "admin", label: "Admin Console", group: "account", icon: ShieldCheck, staffOnly: true },
];

const MOBILE_BAR_TABS: Array<{
  id: "home" | "community" | "stream" | "academy" | "challenges";
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Home", icon: Home },
  { id: "community", label: "Messages", icon: MessageSquare },
  { id: "stream", label: "Stories", icon: Trophy },
  { id: "academy", label: "Academy", icon: BookOpen },
  { id: "challenges", label: "Challenges", icon: Award },
];

function readPreAuthStorage(): PreAuthOnboardingData | null {
  try {
    const raw = sessionStorage.getItem("dpx_pre_onboarding");
    if (!raw) return null;
    return JSON.parse(raw) as PreAuthOnboardingData;
  } catch {
    return null;
  }
}

export const App: React.FC = () => {
  const [nav, setNav] = useState<PlatformViewTab>("home");
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [navContext, setNavContext] = useState<{
    spaceId?: string;
    courseId?: string;
    threadId?: string;
    memberId?: string;
    signalId?: string;
    subtab?: string;
    journalEntryId?: string;
    symbol?: string;
    timeframe?: string;
  }>({});
  const [navHistory, setNavHistory] = useState<
    Array<{
      tab: PlatformViewTab;
      context: {
        spaceId?: string;
        courseId?: string;
        threadId?: string;
        memberId?: string;
        signalId?: string;
        subtab?: string;
        journalEntryId?: string;
        symbol?: string;
        timeframe?: string;
      };
    }>
  >([]);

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
  const [pendingPaystackRef, setPendingPaystackRef] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get("paystack_ref")?.trim() || "";
    } catch {
      return "";
    }
  });

  const [user, setUser] = useState<UserProfile | null>(() =>
    getAuthToken() ? getCachedUserProfile<UserProfile>() : null
  );
  const [authBooting, setAuthBooting] = useState<boolean>(() => {
    try {
      if (window.location.hash.startsWith("#dpx_oauth=")) return true;
    } catch {
      // ignore hash check errors
    }
    return Boolean(getAuthToken() && !getCachedUserProfile<UserProfile>());
  });
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [unauthView, setUnauthView] = useState<"landing" | "onboarding" | "auth">(() =>
    initialResetToken ? "auth" : "landing"
  );
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "register">("register");
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("welcome") === "1") return true;
      if (params.has("reset_token") || params.has("paystack_ref")) return false;
      return window.localStorage.getItem(WELCOME_SEEN_STORAGE_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const [splashPhase, setSplashPhase] = useState<"shown" | "exiting" | "done">("shown");
  const splashMountTimeRef = useRef<number>(Date.now());
  const [preAuthData, setPreAuthData] = useState<PreAuthOnboardingData | null>(() =>
    readPreAuthStorage()
  );
  const [verificationNotice, setVerificationNotice] = useState<AuthResponse["verification"] | null>(
    null
  );

  useEffect(() => {
    if (authBooting || splashPhase !== "shown") return;
    const elapsed = Date.now() - splashMountTimeRef.current;
    const minHoldMs = 750;
    const waitMs = Math.max(0, minHoldMs - elapsed);
    const exitTimer = window.setTimeout(() => {
      setSplashPhase("exiting");
    }, waitMs);
    return () => window.clearTimeout(exitTimer);
  }, [authBooting, splashPhase]);

  useEffect(() => {
    if (splashPhase !== "exiting") return;
    const doneTimer = window.setTimeout(() => {
      setSplashPhase("done");
    }, 320);
    return () => window.clearTimeout(doneTimer);
  }, [splashPhase]);

  useEffect(() => {
    if (user) setCachedUserProfile(user);
  }, [user]);

  // Clean URL query params on mount
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      let changed = false;
      if (url.searchParams.has("reset_token")) {
        url.searchParams.delete("reset_token");
        setUnauthView("auth");
        changed = true;
      }
      if (url.searchParams.has("paystack_ref")) {
        url.searchParams.delete("paystack_ref");
        changed = true;
      }
      if (url.searchParams.has("welcome")) {
        url.searchParams.delete("welcome");
        changed = true;
      }
      if (changed) {
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore history errors
    }
  }, [initialResetToken]);

  useEffect(() => {
    if (pendingPaystackRef && user?.onboardingCompleted) {
      setNav("membership");
    }
  }, [pendingPaystackRef, user?.onboardingCompleted]);

  // Student + Executive Admin shared/private state
  const [accountBalance, setAccountBalance] = useState<number>(100);
  const [wallet, setWallet] = useState<PaperWalletState | null>(null);
  const [liveReadiness, setLiveReadiness] = useState<LiveReadinessReport | null>(null);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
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

  // Executive Admin Private AI Studio state
  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [memories, setMemories] = useState<TradingMemory[]>([]);
  const [storageStatus, setStorageStatus] = useState<MemoryStorageStatus | null>(null);
  const [aiProvidersStatus, setAiProvidersStatus] = useState<AiProviderStatusResponse | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  // Notifications & Trade Radar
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
  const [radarComposerDraft, setRadarComposerDraft] = useState<{
    key: number;
    draft: AdminSignalDraft;
  } | null>(null);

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
      ? nav === "member_profile"
        ? "Trader Profile"
        : NAV_ITEMS.find((n) => n.id === nav)?.label
      : undefined;
    document.title = activeLabel
      ? `${activeLabel} — DPX`
      : "DPX — Trading, Learning & Growth";
  }, [nav, user?.onboardingCompleted]);

  const loadMemories = async (roleOverride?: UserProfile["role"]) => {
    if (!isClientExecutiveAdmin(roleOverride ?? user?.role)) return;
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/memories");
      if (!ok) return;
      setMemories(data.memories || []);
      if (data.status) setStorageStatus(data.status);
    } catch {
      // ignore transient failure
    }
  };

  const loadWallet = async (userOverride?: UserProfile | null) => {
    if (!isClientPremium(userOverride ?? user)) return;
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

  const loadJournal = async (roleOverride?: UserProfile["role"], userOverride?: UserProfile | null) => {
    const targetUser = userOverride ?? user;
    if (!isClientPremium(targetUser)) return;
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/journal");
      if (!ok) return;
      setJournalEntries(data.entries || []);
      if (data.stats) setJournalStats(data.stats);
      await Promise.all([
        isClientExecutiveAdmin(roleOverride ?? targetUser?.role) ? loadMemories(roleOverride) : Promise.resolve(),
        loadWallet(targetUser),
      ]);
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

  const reloadAllState = async (roleOverride?: UserProfile["role"], userOverride?: UserProfile | null) => {
    const targetUser = userOverride ?? user;
    const isExec = isClientExecutiveAdmin(roleOverride ?? targetUser?.role);
    const hasPremium = isClientPremium(roleOverride ? { ...(targetUser || {}), role: roleOverride } : targetUser);
    try {
      const [jRes, wRes, nRes, cRes, sRes, mRes, aiRes] = await Promise.all([
        hasPremium ? fetchJsonWithWarmup("/api/journal") : Promise.resolve(null),
        hasPremium ? fetchJsonWithWarmup("/api/wallet") : Promise.resolve(null),
        fetchJsonWithWarmup("/api/notifications"),
        fetchJsonWithWarmup("/api/connections"),
        isExec ? fetchJsonWithWarmup("/api/agent-sessions") : Promise.resolve(null),
        isExec ? fetchJsonWithWarmup("/api/memories") : Promise.resolve(null),
        isExec ? fetchJsonWithWarmup("/api/ai-providers") : Promise.resolve(null),
      ]);

      if (jRes?.ok) {
        setJournalEntries(jRes.data.entries || []);
        if (jRes.data.stats) setJournalStats(jRes.data.stats);
      }
      if (wRes?.ok) {
        if (wRes.data.wallet) {
          setWallet(wRes.data.wallet);
          setAccountBalance(wRes.data.wallet.balance);
        }
        if (wRes.data.liveReadiness) setLiveReadiness(wRes.data.liveReadiness);
      }
      if (nRes.ok) {
        setNotifications(nRes.data.notifications || []);
        setUnreadNotifCount(Number(nRes.data.unreadCount) || 0);
        if (nRes.data.preferences) setAlertPrefs(nRes.data.preferences);
        if (isExec && nRes.data.radarStatus) {
          setRadarStatus(nRes.data.radarStatus);
        } else {
          setRadarStatus(null);
        }
      }
      if (cRes.ok && cRes.data?.integrations) {
        setHasResendEmail(Boolean(cRes.data.integrations.resendEmail));
      }
      if (sRes?.ok) {
        const list: AgentSession[] = sRes.data.sessions || [];
        setSessions(list);
        if (list.length > 0) {
          setActiveSessionId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0].id));
        } else {
          setActiveSessionId("");
        }
      }
      if (mRes?.ok) {
        setMemories(mRes.data.memories || []);
        if (mRes.data.status) setStorageStatus(mRes.data.status);
      }
      if (aiRes?.ok && aiRes.data?.providers) {
        const aiData = aiRes.data as AiProviderStatusResponse;
        setAiProvidersStatus(aiData);
        if (aiData.routing) {
          setStoredAiRouting(aiData.routing);
        }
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
        const { ok, status, data } = await fetchJsonWithWarmup<AuthResponse>("/api/auth/me", {
          maxWarmupRetries: 3,
          timeoutMs: 12000,
        });
        if (cancelled) return;
        if (status === 401) {
          clearAuthToken();
          setUser(null);
          return;
        }
        if (!ok || !data?.user) {
          // Keep cached user & token during transient server/network blips
          return;
        }
        setUser(data.user);
        setCachedUserProfile(data.user);
        if (data.wallet) {
          setWallet(data.wallet);
          setAccountBalance(data.wallet.balance);
        }
        if (data.liveReadiness) setLiveReadiness(data.liveReadiness);
        setAuthBooting(false);
        if (data.user.onboardingCompleted) {
          void reloadAllState(data.user.role, data.user);
        }
      } catch {
        // Keep cached session on flaky/offline connections so users aren't kicked out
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
    setVerificationNotice(payload.verification ?? null);
    if (payload.wallet) {
      setWallet(payload.wallet);
      setAccountBalance(payload.wallet.balance);
    }
    if (payload.liveReadiness) setLiveReadiness(payload.liveReadiness);
    setNav(pendingPaystackRef ? "membership" : "home");
    if (payload.user.onboardingCompleted) {
      await reloadAllState(payload.user.role, payload.user);
    }
  };

  const handleOnboardingCompleted = async (payload: AuthResponse) => {
    setUser(payload.user);
    setVerificationNotice(null);
    if (payload.wallet) {
      setWallet(payload.wallet);
      setAccountBalance(payload.wallet.balance);
    }
    if (payload.liveReadiness) setLiveReadiness(payload.liveReadiness);
    setNav(pendingPaystackRef ? "membership" : "home");
    await reloadAllState(payload.user.role, payload.user);
  };

  // Real-time Platform SSE (Signals, Community, DMs, Stream, Announcements)
  useEffect(() => {
    if (!user || !user.onboardingCompleted) return;
    const token = getAuthToken();
    if (!token || typeof EventSource === "undefined") return;

    const es = new EventSource(`/api/platform/stream?token=${encodeURIComponent(token)}`);
    es.onmessage = (evt) => {
      try {
        const payload = JSON.parse(evt.data);
        window.dispatchEvent(new CustomEvent("dpx:platform-event", { detail: payload }));
      } catch {
        // ignore keepalive payloads
      }
    };
    return () => es.close();
  }, [user?.id, user?.onboardingCompleted]);

  // Notifications & Radar SSE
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
        if (payload.radarStatus && isClientExecutiveAdmin(user?.role)) {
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
        }
      } catch {
        // ignore keepalive payloads
      }
    };

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      es.close();
    };
  }, [user?.id, user?.onboardingCompleted]);

  const handleLogout = async () => {
    try {
      await fetchJsonWithWarmup("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore signout network errors
    }
    clearAuthToken();
    setUser(null);
    setVerificationNotice(null);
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
    setMoreSheetOpen(false);
    setNavHistory([]);
    setNavContext({});
    setUnauthView("landing");
  };

  const handleNavigate = (
    tab: PlatformViewTab,
    context?: {
      spaceId?: string;
      courseId?: string;
      threadId?: string;
      memberId?: string;
      signalId?: string;
      subtab?: string;
      journalEntryId?: string;
    }
  ) => {
    if (tab === "admin" && !isClientStaffRole(user?.role)) {
      setNav("home");
      setNavHistory([]);
      setMoreSheetOpen(false);
      return;
    }
    if (tab === "member_profile") {
      const targetId = context?.memberId;
      if (!targetId) {
        setNav("community");
        setMoreSheetOpen(false);
        return;
      }
      if (targetId === user?.id) {
        setNavHistory((prev) => [...prev.slice(-14), { tab: nav, context: navContext }]);
        setNav("profile");
        setNavContext({});
        setMoreSheetOpen(false);
        return;
      }
      if (nav === "member_profile" && navContext.memberId === targetId) {
        setMoreSheetOpen(false);
        return;
      }
      setNavHistory((prev) => [...prev.slice(-14), { tab: nav, context: navContext }]);
      setNav("member_profile");
      setNavContext({ memberId: targetId });
      setMoreSheetOpen(false);
      return;
    }
    setNavHistory([]);
    setNav(tab);
    setNavContext(context || {});
    setMoreSheetOpen(false);
  };

  const handleBackFromProfile = () => {
    const last = navHistory[navHistory.length - 1];
    if (last) {
      setNavHistory((prev) => prev.slice(0, -1));
      setNav(last.tab);
      setNavContext(last.context);
    } else {
      setNav("community");
      setNavContext({});
    }
  };

  // --- Executive Admin Private AI Studio Helpers ---
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;

  const handleCreateSession = async () => {
    if (!isClientExecutiveAdmin(user?.role)) return;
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
    } catch {
      // ignore transient failure
    }
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isClientExecutiveAdmin(user?.role)) return;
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

  // Notification handlers
  const handleScanMarketsNow = async () => {
    if (!isClientExecutiveAdmin(user?.role)) return;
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

  const handleUpdateUserNotificationSettings = async (
    patch: Partial<UserNotificationSettings>
  ) => {
    if (!user) return;
    const currentSettings: UserNotificationSettings = user.notificationSettings ?? {
      signals: true,
      community: true,
      academy: true,
      directMessages: true,
      announcements: true,
      emailAlerts: false,
    };
    const nextSettings: UserNotificationSettings = { ...currentSettings, ...patch };
    const { ok, data } = await fetchJsonWithWarmup("/api/notifications/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        notificationSettings: nextSettings,
        ...(typeof patch.emailAlerts === "boolean"
          ? { emailAlertsEnabled: patch.emailAlerts }
          : {}),
      }),
    });
    if (!ok) return;
    if (data.preferences) setAlertPrefs(data.preferences);
    if (data.user) {
      setUser(data.user);
    } else {
      setUser((prev) => (prev ? { ...prev, notificationSettings: nextSettings } : prev));
    }
  };

  const handleInspectNotifChart = (symbol: string, timeframe: string) => {
    setNotifDrawerOpen(false);
    if (isClientExecutiveAdmin(user?.role)) {
      setIctFocusTarget({ symbol, timeframe, key: Date.now() });
      setNav("admin");
    } else {
      setNav("signals");
    }
  };

  const handleNavigateFromNotification = (n: TradeNotification) => {
    if (!n.isRead) {
      void handleMarkNotifRead(n.id, true);
    }
    setNotifDrawerOpen(false);

    if (n.entryZone === "DPX Premium Required" && !isClientPremium(user)) {
      handleNavigate("membership");
      return;
    }

    if (n.targetTab) {
      if (n.targetTab === "admin" && isClientExecutiveAdmin(user?.role) && n.symbol && n.timeframe) {
        setIctFocusTarget({ symbol: n.symbol, timeframe: n.timeframe, key: Date.now() });
      }
      handleNavigate(n.targetTab, n.targetContext);
      return;
    }

    if (n.kind === "signal_drop" || n.kind === "outcome_update") {
      handleNavigate("signals");
      return;
    }
    if (n.kind === "announcement") {
      handleNavigate("home");
      return;
    }
    if (n.kind === "community") {
      handleNavigate("community", n.targetContext);
      return;
    }
    if (n.kind === "direct_message") {
      handleNavigate("team_dm", n.targetContext);
      return;
    }
    if (n.kind === "academy") {
      handleNavigate("academy", n.targetContext);
      return;
    }
    if (n.kind === "economic_alert" || n.kind === "breaking_news") {
      handleNavigate("market_intel");
      return;
    }

    handleInspectNotifChart(n.symbol, n.timeframe);
  };

  const handleFetchRadarOverview = async (
    notifId: string,
    refresh = false
  ): Promise<{ notification: TradeNotification; overview: RadarScannedAnalysisSnapshot }> => {
    const { ok, data } = await fetchJsonWithWarmup<{
      notification?: TradeNotification;
      overview?: RadarScannedAnalysisSnapshot;
      detail?: string;
    }>(
      `/api/admin/radar/notifications/${encodeURIComponent(notifId)}/overview${refresh ? "?refresh=1" : ""}`
    );
    if (!ok || !data?.overview || !data?.notification) {
      throw new Error(data?.detail || "Could not load scanned analysis overview.");
    }
    setNotifications((prev) =>
      prev.map((item) => (item.id === data.notification!.id ? data.notification! : item))
    );
    return { notification: data.notification, overview: data.overview };
  };

  const handlePublishRadarSignal = async (
    notifId: string,
    payload?: {
      tier?: "free" | "premium";
      direction?: "BUY" | "SELL";
      publicationTrack?: "private_review" | "educational_breakdown" | "approved_signal";
    }
  ): Promise<{ signalId: string; tier: "free" | "premium" }> => {
    const { ok, data } = await fetchJsonWithWarmup<{
      signal?: { id: string; tier: "free" | "premium" };
      notification?: TradeNotification;
      notifications?: TradeNotification[];
      unreadCount?: number;
      detail?: string;
    }>(`/api/admin/radar/notifications/${encodeURIComponent(notifId)}/publish-signal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? { tier: "premium" }),
    });
    if (!ok || !data?.signal) {
      throw new Error(data?.detail || "Could not publish signal to students.");
    }
    if (Array.isArray(data.notifications)) {
      setNotifications(data.notifications);
    } else if (data.notification) {
      setNotifications((prev) =>
        prev.map((item) => (item.id === data.notification!.id ? data.notification! : item))
      );
    }
    if (typeof data.unreadCount === "number") {
      setUnreadNotifCount(data.unreadCount);
    }
    window.dispatchEvent(
      new CustomEvent("dpx:platform-event", {
        detail: { type: "signal:updated", signalId: data.signal.id, action: "published" },
      })
    );
    return { signalId: data.signal.id, tier: data.signal.tier };
  };

  const handleClosePositionFromAlert = async (n: TradeNotification) => {
    if (!isClientExecutiveAdmin(user?.role)) return;
    if (n.targetContext?.signalId) {
      const { ok, data } = await fetchJsonWithWarmup<{
        signal?: { id: string };
        detail?: string;
      }>(
        `/api/admin/signals/${encodeURIComponent(n.targetContext.signalId)}/close-and-learn`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            outcomeStatus: "INVALIDATED",
            closeReason: n.message || n.aiReasoning || "Admin closed deviating position.",
            notifId: n.id,
          }),
        }
      );
      if (!ok) {
        throw new Error(data?.detail || "Failed to close deviating signal.");
      }
      window.dispatchEvent(
        new CustomEvent("dpx:platform-event", {
          detail: { type: "signal:updated", signalId: n.targetContext.signalId, action: "updated" },
        })
      );
    } else if (n.targetContext?.journalEntryId) {
      const { ok, data } = await fetchJsonWithWarmup<{ detail?: string }>(
        `/api/journal/${encodeURIComponent(n.targetContext.journalEntryId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            outcome: "LOST",
            closeReason: n.message || n.aiReasoning || "Admin closed deviating journal position.",
          }),
        }
      );
      if (!ok) {
        throw new Error(data?.detail || "Failed to close deviating journal trade.");
      }
      await loadJournal();
    }
    if (!n.isRead) {
      await handleMarkNotifRead(n.id, true);
    }
    await loadMemories();
  };

  const handleCustomizeRadarSignal = (
    notif: TradeNotification,
    overview?: RadarScannedAnalysisSnapshot | null
  ) => {
    if (!isClientExecutiveAdmin(user?.role)) return;
    if (!notif.isRead) {
      void handleMarkNotifRead(notif.id, true);
    }
    const snap = overview || notif.radarAnalysisSnapshot;
    const rawAction = snap?.action || notif.action;
    const direction: "BUY" | "SELL" =
      rawAction === "SELL" || (rawAction === "WAIT" && (snap?.bias || notif.bias) === "Bearish")
        ? "SELL"
        : "BUY";
    const symbol = (snap?.symbol || notif.symbol || "BTCUSDT").toUpperCase();
    const category = snap?.category || resolveSignalCategory(undefined, symbol);
    const rrNum = Number(snap?.riskRewardRatio ?? notif.riskRewardRatio);
    const isCrypto = isCryptoSignalCategory(category, symbol);
    const conf = snap?.directionalConfidence ?? snap?.confidenceScore ?? notif.confidenceScore ?? 0;
    const entryZone =
      snap?.entryZone ||
      notif.entryZone ||
      (isCrypto ? "Market Price" : "Market Execution");
    const takeProfit1 = snap?.takeProfit1 || notif.takeProfit || "Target 1";

    setRadarComposerDraft({
      key: Date.now(),
      draft: {
        symbol,
        category,
        direction,
        timeframe: snap?.timeframe || notif.timeframe || "15m",
        tier: "premium",
        confidenceScore: conf,
        directionalConfidence: snap?.directionalConfidence ?? conf,
        setupQuality: snap?.setupQuality,
        institutionalGate: snap?.institutionalGate,
        dataQuality: snap?.dataQuality,
        dealingZone: snap?.dealingZone,
        finalStatus: snap?.finalStatus,
        publicationEligibility: snap?.publicationEligibility,
        entryZone,
        stopLoss: snap?.stopLoss || notif.stopLoss || "Defined Invalidation",
        takeProfit1,
        takeProfit2: snap?.takeProfit2 || "",
        takeProfit3: snap?.takeProfit3 || "",
        leverage: isCrypto ? snap?.leverage || notif.leverage || undefined : undefined,
        breakevenRule: !isCrypto
          ? snap?.breakevenRule ||
            notif.breakevenRule ||
            buildDefaultBreakevenRule(entryZone, takeProfit1)
          : undefined,
        capitalAllocationPct: snap?.capitalAllocationPct || notif.capitalAllocationPct || undefined,
        executionNote:
          snap?.executionNote || notif.executionNote || DEFAULT_SIGNAL_EXECUTION_NOTE,
        estimatedDuration: snap?.estimatedDuration || "1–4 hours",
        isLongTermSetup: Boolean(snap?.isLongTermSetup),
        riskRewardRatio: Number.isFinite(rrNum) && rrNum > 0 ? `1:${rrNum.toFixed(1)}` : "",
        invalidationLevel: snap?.invalidationLevel || snap?.stopLoss || notif.stopLoss || "Structure invalidation",
        previewSummary: snap?.aiHeadline || notif.title,
        marketContext: snap
          ? `${snap.setupType} · HTF (${snap.htfTimeframe}) ${snap.htfBias} · Spot: ${snap.dealingZone?.currentPriceLocation ?? snap.currentZone}${snap.dealingZone?.proposedZoneLocation ? ` / Zone: ${snap.dealingZone.proposedZoneLocation}` : ""}`
          : notif.message,
        educationalExplanation: snap?.aiReasoning || notif.aiReasoning || notif.message,
        ictSmcEvidence: snap
          ? [...snap.supportingConcepts.slice(0, 4), ...snap.reasonsFor.slice(0, 2)]
          : [],
        chartImageUrl: snap?.chartImageUrl || notif.chartImageUrl || undefined,
        wasWaitOrNoTrade: rawAction === "WAIT" || (snap?.finalStatus !== undefined && snap.finalStatus !== "QUALIFIED"),
        sourceLabel: "Admin Radar Scan",
      },
    });
    setNotifDrawerOpen(false);
    setNav("admin");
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
        holdingPeriod: `${n.timeframe.toUpperCase()} Alert`,
        riskUsd: Number(((accountBalance * riskPctVal) / 100).toFixed(2)),
        outcome: "OPEN",
        pnlPct: 0,
        notes: `${n.title}: ${n.aiReasoning || n.message}`,
      }),
    });
    if (!ok) {
      throw new Error(data.detail || "Failed to log signal to Paper Journal");
    }
    await loadJournal();
  };

  const splashOverlay =
    splashPhase !== "done" ? <DpxSplashLoader exiting={splashPhase === "exiting"} /> : null;

  // Boot splash loader
  if (authBooting) {
    return (
      <>
        <DpxSplashLoader />
        <OfflineIndicator />
      </>
    );
  }

  // Unauthenticated Funnel: 3-Screen Welcome -> Landing -> Pre-Auth Onboarding (Screens 1-7) -> Auth (Screen 8)
  if (!user) {
    if (unauthView === "onboarding") {
      return (
        <>
          <Suspense fallback={<ViewChunkFallback />}>
            <PreAuthOnboarding
              dark={dark}
              onToggleTheme={() => setDark((d) => !d)}
              onBackToLanding={() => setUnauthView("landing")}
              onSignIn={() => {
                setAuthInitialMode("login");
                setUnauthView("auth");
              }}
              onCompletePreAuth={(data) => {
                setPreAuthData(data);
                setAuthInitialMode("register");
                setUnauthView("auth");
              }}
            />
          </Suspense>
          {splashOverlay}
          <OfflineIndicator />
        </>
      );
    }
    if (unauthView === "auth") {
      return (
        <>
          <AuthView
            initialMode={authInitialMode}
            preAuthData={preAuthData}
            initialResetToken={initialResetToken}
            onConsumeResetToken={() => setInitialResetToken("")}
            initialOAuthError={oauthError}
            onConsumeOAuthError={() => setOauthError(null)}
            dark={dark}
            onToggleTheme={() => setDark((d) => !d)}
            onBackToLanding={() => setUnauthView("landing")}
            onAuthenticated={handleAuthenticated}
          />
          {splashOverlay}
          <OfflineIndicator />
        </>
      );
    }
    if (showWelcome) {
      return (
        <>
          <WelcomeShowcase
            onSkip={() => setShowWelcome(false)}
            onSignIn={() => {
              setShowWelcome(false);
              setAuthInitialMode("login");
              setUnauthView("auth");
            }}
            onCreateAccount={() => {
              setShowWelcome(false);
              setAuthInitialMode("register");
              setUnauthView("auth");
            }}
          />
          {splashOverlay}
          <OfflineIndicator />
        </>
      );
    }
    return (
      <>
        <LandingPage
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
          onStartOnboarding={() => setUnauthView("onboarding")}
          onOpenAuth={(mode) => {
            setAuthInitialMode(mode);
            setUnauthView("auth");
          }}
        />
        {splashOverlay}
        <OfflineIndicator />
      </>
    );
  }

  // Post-Auth Gate (Screens 9-11: Email Verification, Profile Setup, Welcome)
  if (!user.onboardingCompleted) {
    return (
      <>
        <Suspense fallback={<ViewChunkFallback />}>
          <OnboardingFlow
            user={user}
            verificationNotice={verificationNotice}
            onUserUpdated={(updated) => setUser(updated)}
            onCompleted={handleOnboardingCompleted}
            onLogout={handleLogout}
          />
        </Suspense>
        {splashOverlay}
        <OfflineIndicator />
      </>
    );
  }

  const isStaff = isClientStaffRole(user.role);
  const isExec = isClientExecutiveAdmin(user.role);
  const isPremium = isClientPremium(user);
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.staffOnly || isStaff);
  const currentTitle =
    nav === "member_profile"
      ? "Trader Profile"
      : visibleNavItems.find((n) => n.id === nav)?.label ?? "Home";

  const initials = (user.displayName || user.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const renderNavGroup = (group: "main" | "tools" | "account", title?: string) => {
    const items = visibleNavItems.filter((i) => i.group === group);
    if (items.length === 0) return null;
    return (
      <div className="space-y-0.5">
        {title && (
          <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-semibold tracking-wide text-neutral-500 dark:text-[#9BA3B0]">
            {title}
          </div>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          const lockedForFree = Boolean(item.premiumOnly && !isPremium);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              {...prefetchHandlers(item.id)}
              className={`relative w-full min-h-[38px] flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13.5px] transition cursor-pointer whitespace-nowrap ${
                active
                  ? "bg-neutral-100 dark:bg-[#171C24] text-[#0D1016] dark:text-white font-semibold"
                  : "text-neutral-700 dark:text-[#B4BAC6] hover:bg-neutral-100/80 dark:hover:bg-[#141820] hover:text-[#0D1016] dark:hover:text-white font-medium"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-full bg-dpx-teal"
                />
              )}
              <span className="flex items-center gap-2.5 truncate">
                <Icon
                  className={`w-4 h-4 shrink-0 stroke-[2] ${
                    active
                      ? "text-dpx-teal"
                      : "text-neutral-500 dark:text-[#8E96A4]"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {lockedForFree ? (
                <Lock className="w-3.5 h-3.5 shrink-0 text-amber-500/85" />
              ) : item.id === "journal" && journalStats.totalLogged > 0 ? (
                <span className="text-[11px] font-mono font-medium tabular-nums text-neutral-500 dark:text-[#9BA3B0]">
                  {journalStats.totalLogged}
                </span>
              ) : item.id === "membership" && !isPremium ? (
                <span className="text-[11px] font-mono font-semibold text-dpx-teal">
                  ₦5k
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] flex bg-dpx-bg text-neutral-950 dark:text-[#F3F5F8] overflow-x-clip">
      {/* Desktop Left Navigation */}
      <aside className="hidden lg:flex flex-col w-[244px] shrink-0 border-r border-dpx-border bg-dpx-surface sticky top-0 h-[100dvh]">
        <div className="px-4 h-14 flex items-center border-b border-dpx-border">
          <DpxLogo size="sm" showSubtitle subtitle="Trading · Learning · Growth" />
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {renderNavGroup("main")}
          {renderNavGroup("tools", "Practice & Analysis")}
          {renderNavGroup("account", "Account")}
        </div>

        {/* User Footer Card */}
        <div className="p-2.5 border-t border-dpx-border space-y-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => handleNavigate("profile")}
            className="w-full p-2 rounded-md bg-transparent hover:bg-neutral-100 dark:hover:bg-[#141820] flex items-center gap-2.5 text-left transition cursor-pointer"
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-dpx-border"
              />
            ) : (
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-black shrink-0"
                style={{ backgroundColor: user.avatarColor || "#17C6B8" }}
              >
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold text-neutral-950 dark:text-white truncate">
                  {user.displayName}
                </span>
                <RoleBadge
                  role={user.role}
                  membershipTier={user.membershipTier}
                  premiumExpiresAt={user.premiumExpiresAt}
                />
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-dpx-muted truncate tabular-nums">
                {formatRoleLabel(user.role)} · {user.xpPoints ?? 0} XP
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-dpx-border bg-white/95 dark:bg-[#0D1015]/95 backdrop-blur px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden shrink-0">
              <DpxLogo size="sm" compact />
            </div>
            <h1 className="text-[15px] sm:text-base font-display font-bold text-[#0D1016] dark:text-white truncate">
              <span className="lg:hidden text-[#0A7E74] dark:text-[#17C6B8] mr-1">DPX</span>
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isPremium && (
              <button
                type="button"
                onClick={() => handleNavigate("membership")}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0A7E74] dark:bg-dpx-teal text-white dark:text-[#090B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition shadow-[0_1px_2px_rgba(10,126,116,0.2)] dark:shadow-none"
              >
                <Crown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Go Premium</span>
                <span className="sm:hidden">₦5k</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setNotifDrawerOpen(true)}
              className="relative min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border border-dpx-border bg-white dark:bg-[#11151B] text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:border-dpx-teal whitespace-nowrap shrink-0 cursor-pointer transition shadow-[0_1px_2px_rgba(13,16,22,0.03)] dark:shadow-none"
              aria-label="Notifications"
            >
              <Bell className={`w-4 h-4 stroke-[2] ${unreadNotifCount > 0 ? "text-dpx-teal" : ""}`} />
              {unreadNotifCount > 0 && (
                <span className="px-1.5 py-0 rounded text-[10px] font-mono font-bold bg-dpx-teal text-[#090B0E] tabular-nums leading-4">
                  {unreadNotifCount > 99 ? "99+" : unreadNotifCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-dpx-border bg-white dark:bg-[#11151B] text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:border-dpx-teal shrink-0 cursor-pointer transition shadow-[0_1px_2px_rgba(13,16,22,0.03)] dark:shadow-none"
              aria-label="Toggle color theme"
            >
              {dark ? <Sun className="w-4 h-4 stroke-[2]" /> : <Moon className="w-4 h-4 stroke-[2]" />}
            </button>

            <button
              type="button"
              onClick={() => setMoreSheetOpen((v) => !v)}
              className="lg:hidden min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-dpx-border bg-white dark:bg-[#11151B] text-xs font-semibold text-[#0D1016] dark:text-white hover:border-dpx-teal whitespace-nowrap shrink-0 cursor-pointer shadow-[0_1px_2px_rgba(13,16,22,0.03)] dark:shadow-none"
              aria-label="Explore all DPX tools"
            >
              <LayoutGrid className="w-4 h-4 text-dpx-teal" />
              <span>Menu</span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigate("profile")}
              className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full overflow-hidden border border-dpx-border cursor-pointer shrink-0"
              aria-label="Profile & Settings"
            >
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.displayName} className="w-full h-full object-cover" />
              ) : (
                <span
                  className="w-full h-full flex items-center justify-center text-[11px] font-bold text-black"
                  style={{ backgroundColor: user.avatarColor || "#17C6B8" }}
                >
                  {initials}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Modals & Drawers */}
        {isExec && aiModalOpen && (
          <Suspense fallback={null}>
            <AiRoutingModal
              open={aiModalOpen}
              status={aiProvidersStatus}
              onClose={() => setAiModalOpen(false)}
              onUpdated={(next) => {
                setAiProvidersStatus(next);
                if (next.routing) setStoredAiRouting(next.routing);
              }}
            />
          </Suspense>
        )}

        <NotificationCenter
          open={notifDrawerOpen}
          isAdmin={isExec}
          notifications={notifications}
          unreadCount={unreadNotifCount}
          preferences={alertPrefs}
          userNotificationSettings={user.notificationSettings}
          radarStatus={isExec ? radarStatus : null}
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
          onUpdateUserNotificationSettings={handleUpdateUserNotificationSettings}
          onNavigateToNotification={handleNavigateFromNotification}
          onLogAlertToJournal={handleLogAlertToJournal}
          onFetchRadarOverview={isExec ? handleFetchRadarOverview : undefined}
          onPublishRadarSignal={isExec ? handlePublishRadarSignal : undefined}
          onCustomizeRadarSignal={isExec ? handleCustomizeRadarSignal : undefined}
          onClosePositionFromAlert={isExec ? handleClosePositionFromAlert : undefined}
        />

        <NotificationToast
          notification={toastNotif}
          onDismiss={() => setToastNotif(null)}
          onOpen={handleNavigateFromNotification}
          onClosePositionFromAlert={isExec ? handleClosePositionFromAlert : undefined}
        />

        {/* Active View Content */}
        <main
          className={
            nav === "community"
              ? "flex-1 w-full min-w-0 px-0 pt-0 pb-16 lg:pb-0"
              : nav === "stream" || nav === "member_profile" || nav === "profile"
                ? "flex-1 w-full min-w-0 px-0 pt-0 pb-20 lg:pb-8"
                : "flex-1 w-full min-w-0 px-3 sm:px-5 lg:px-8 pt-4 pb-24 lg:pb-8 max-w-7xl mx-auto"
          }
        >
          <Suspense fallback={<ViewChunkFallback />}>
          {nav === "home" && (
            <HomeDashboardView
              user={user}
              unreadNotifications={unreadNotifCount}
              onOpenNotifications={() => setNotifDrawerOpen(true)}
              onNavigate={handleNavigate}
            />
          )}

          {nav === "community" && (
            <CommunityView
              user={user}
              initialSpaceId={navContext.spaceId}
              onNavigate={handleNavigate}
            />
          )}

          {nav === "signals" && (
            <SignalsCentreView user={user} onNavigate={handleNavigate} />
          )}

          {nav === "scalping" && (
            <ScalpingModeView
              user={user}
              initialSymbol={navContext.symbol}
              initialTimeframe={navContext.timeframe}
              onNavigate={handleNavigate}
            />
          )}

          {nav === "strategies" && <StrategyDeskView />}

          {nav === "market_intel" && (
            <MarketIntelligenceView user={user} onNavigate={handleNavigate} />
          )}

          {nav === "academy" && (
            <AcademyView
              user={user}
              initialCourseId={navContext.courseId}
              onUserUpdated={(updated) => setUser(updated)}
              onNavigate={handleNavigate}
            />
          )}

          {nav === "challenges" && (
            <ChallengesView
              user={user}
              onUserUpdated={(updated) => setUser(updated)}
              onNavigate={handleNavigate}
            />
          )}

          {nav === "dpx_ai" &&
            (isPremium ? (
              <StudentAiView user={user} onNavigate={handleNavigate} />
            ) : (
              <PremiumGateCard
                featureName="DPX AI Tutor"
                headline="Your 24/7 Institutional ICT & SMC Study Assistant"
                description="Ask unlimited chart structure, liquidity sweep, risk sizing, and execution questions tailored to your DPX Academy curriculum."
                highlights={[
                  "Unlimited interactive trading study threads",
                  "ICT, Smart Money Concepts & risk discipline breakdowns",
                  "Direct recommendations to exact DPX Academy lessons",
                  "Step-by-step guidance from beginner to consistency",
                ]}
                onUpgrade={() => handleNavigate("membership")}
              />
            ))}

          {nav === "stream" && (
            <StreamView user={user} onNavigate={handleNavigate} />
          )}

          {nav === "team_dm" && (
            <TeamAndMessagesView
              user={user}
              initialThreadId={navContext.threadId}
              onNavigate={handleNavigate}
            />
          )}

          {nav === "membership" && (
            <MembershipView
              user={user}
              pendingPaystackRef={pendingPaystackRef}
              onConsumePaystackRef={() => setPendingPaystackRef("")}
              onUserUpdated={(updated) => setUser(updated)}
              onNavigate={handleNavigate}
            />
          )}

          {nav === "profile" && (
            <ProfileSettingsView
              user={user}
              dark={dark}
              onToggleTheme={() => setDark((d) => !d)}
              onUserUpdated={(updated) => setUser(updated)}
              onNavigate={handleNavigate}
              onBack={navHistory.length > 0 ? handleBackFromProfile : undefined}
              onLogout={handleLogout}
            />
          )}

          {nav === "member_profile" && navContext.memberId && (
            <MemberProfilePage
              memberId={navContext.memberId}
              currentUserId={user.id}
              currentUserRole={user.role}
              onBack={handleBackFromProfile}
              onSelectMember={(id) => handleNavigate("member_profile", { memberId: id })}
              onMessageMember={(threadId) => handleNavigate("team_dm", { threadId })}
            />
          )}

          {nav === "journal" &&
            (isPremium ? (
              <PaperJournalView
                entries={journalEntries}
                stats={journalStats}
                accountBalance={accountBalance}
                wallet={wallet}
                liveReadiness={liveReadiness}
                onRefresh={() => loadJournal()}
                onWalletUpdated={handleWalletUpdated}
              />
            ) : (
              <PremiumGateCard
                featureName="Paper Journal & Wallet"
                headline="Track Every Trade With Live-Readiness Analytics"
                description="Log simulated setups, monitor profit factor, consecutive losses, drawdown discipline, and unlock small-live capital readiness checks."
                highlights={[
                  "Real-time simulated paper wallet & PnL curve",
                  "Aligned vs unaligned ICT win-rate analytics",
                  "Automated Live-Readiness risk discipline score",
                  "Full trade execution history synced to your account",
                ]}
                onUpgrade={() => handleNavigate("membership")}
              />
            ))}

          {nav === "backtest" &&
            (isPremium ? (
              <BacktestView />
            ) : (
              <PremiumGateCard
                featureName="Backtest Lab"
                headline="Validate Strategies Across Real Historical Market Data"
                description="Run institutional ICT, FVG sweep, order block, and traditional backtests side-by-side before risking real capital."
                highlights={[
                  "Multi-strategy comparison across Crypto, Forex & Gold",
                  "Full equity curve vs buy-and-hold benchmark",
                  "Sharpe ratio, max drawdown, and profit factor metrics",
                  "Exportable trade-by-trade execution logs",
                ]}
                onUpgrade={() => handleNavigate("membership")}
              />
            ))}

          {nav === "admin" && isStaff && (
            <AdminView
              currentUser={user}
              onCurrentUserRoleSync={(updated) => setUser(updated)}
              sessions={sessions}
              activeSession={activeSession}
              accountBalance={accountBalance}
              memories={memories}
              storageStatus={storageStatus}
              aiProvidersStatus={aiProvidersStatus}
              ictFocusTarget={ictFocusTarget}
              radarComposerDraft={radarComposerDraft}
              onCreateSession={handleCreateSession}
              onSelectSession={setActiveSessionId}
              onDeleteSession={handleDeleteSession}
              onSessionUpdated={handleSessionUpdated}
              onLogToJournal={handleLogToJournal}
              onJournalChanged={() => loadJournal()}
              onWalletUpdated={handleWalletUpdated}
              onRefreshMemories={() => loadMemories()}
              onFullRestore={() => reloadAllState()}
              onOpenAiModal={() => setAiModalOpen(true)}
              onOpenNotifDrawer={() => setNotifDrawerOpen(true)}
              navContext={navContext}
              onNavigate={handleNavigate}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 pb-safe border-t border-dpx-border bg-white/95 dark:bg-[#0D1015]/95 backdrop-blur px-2 grid grid-cols-5 items-center"
      >
        {MOBILE_BAR_TABS.map((t) => {
          const Icon = t.icon;
          const active =
            (nav === t.id || (t.id === "community" && nav === "team_dm")) && !moreSheetOpen;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleNavigate(t.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] cursor-pointer whitespace-nowrap transition ${
                active
                  ? "text-[#0A7E74] dark:text-[#17C6B8] font-semibold"
                  : "text-neutral-600 dark:text-[#9BA3B0] font-medium"
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? "stroke-[2.2]" : "stroke-[1.9]"}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile "Explore DPX" Drawer Sheet */}
      {moreSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div className="flex-1 bg-black/70" onClick={() => setMoreSheetOpen(false)} />
          <div className="rounded-t-xl border-t border-dpx-border bg-dpx-surface p-5 pb-8 space-y-4 max-h-[82dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Explore DPX
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="p-1.5 rounded-md text-neutral-500 cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {visibleNavItems
                .filter((item) => !["home", "community", "stream", "academy", "challenges"].includes(item.id))
                .map((item) => {
                  const Icon = item.icon;
                  const active = nav === item.id;
                  const lockedForFree = Boolean(item.premiumOnly && !isPremium);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`p-3 rounded-md border text-left flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer ${
                        active
                          ? "bg-dpx-teal text-black border-dpx-teal"
                          : "border-dpx-border bg-dpx-card text-neutral-900 dark:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? "text-black" : "text-dpx-teal"}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {lockedForFree && (
                        <Lock className={`w-3.5 h-3.5 shrink-0 ${active ? "text-black/75" : "text-amber-500"}`} />
                      )}
                    </button>
                  );
                })}
            </div>

            <div className="pt-2 border-t border-dpx-border flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDark((d) => !d)}
                  className="min-h-[38px] px-3 rounded-md border border-dpx-border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  {dark ? "Light Mode" : "Dark Mode"}
                </button>
                <PWAInstallButton compact />
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="min-h-[38px] px-3 rounded-md border border-rose-500/30 text-rose-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {splashOverlay}
      <OfflineIndicator />
    </div>
  );
};
