import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  BookmarkPlus,
  BookOpen,
  CandlestickChart,
  Check,
  CheckCheck,
  Clock,
  Compass,
  Crown,
  Edit3,
  Globe,
  Loader2,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Newspaper,
  Radar,
  Radio,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  buildDefaultBreakevenRule,
  formatCapitalAllocationLine,
  formatEntryPointLabel,
  formatRiskAllocationLine,
  formatSignalDirectionLabel,
  formatSignalSymbolDisplay,
  isCryptoSignalCategory,
  normalizeLeverageLabel,
} from "../../shared/cryptoSignalFormat";
import {
  AnalysisDecisionStatus,
  AutoAlertPreferences,
  NotificationKind,
  PublicationTrack,
  RadarScanSummary,
  RadarScannedAnalysisSnapshot,
  RadarStatusSnapshot,
  TradeNotification,
  UserNotificationSettings,
} from "../types";

interface NotificationCenterProps {
  open: boolean;
  isAdmin: boolean;
  notifications: TradeNotification[];
  unreadCount: number;
  preferences: AutoAlertPreferences | null;
  userNotificationSettings?: UserNotificationSettings;
  radarStatus: RadarStatusSnapshot | null;
  scanning: boolean;
  lastScanSummary: RadarScanSummary | null;
  hasResendEmail?: boolean;
  onClose: () => void;
  onScanNow: () => Promise<void>;
  onMarkRead: (id: string, isRead?: boolean) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteNotification: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
  onUpdatePreferences: (patch: Partial<AutoAlertPreferences>) => Promise<void>;
  onUpdateUserNotificationSettings?: (patch: Partial<UserNotificationSettings>) => Promise<void>;
  onNavigateToNotification: (notif: TradeNotification) => void;
  onLogAlertToJournal: (notif: TradeNotification) => Promise<void>;
  onFetchRadarOverview?: (
    notifId: string,
    refresh?: boolean
  ) => Promise<{ notification: TradeNotification; overview: RadarScannedAnalysisSnapshot }>;
  onPublishRadarSignal?: (
    notifId: string,
    payload?: {
      tier?: "free" | "premium";
      direction?: "BUY" | "SELL";
      publicationTrack?: PublicationTrack;
    }
  ) => Promise<{ signalId: string; tier: "free" | "premium" }>;
  onCustomizeRadarSignal?: (
    notif: TradeNotification,
    overview?: RadarScannedAnalysisSnapshot | null
  ) => void;
  onClosePositionFromAlert?: (notif: TradeNotification) => Promise<void>;
}

function decisionStatusBadgeClass(status?: AnalysisDecisionStatus): string {
  switch (status) {
    case "QUALIFIED":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "AWAITING_CONFIRMATION":
    case "ANALYSING":
      return "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "REJECTED":
    case "INVALIDATED":
    case "EXPIRED":
    case "DATA_ERROR":
      return "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400";
    default:
      return "border-dpx-border bg-dpx-bg text-neutral-600 dark:text-neutral-300";
  }
}

function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function formatPriceClean(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n) || n === 0) return "—";
  if (Math.abs(n) >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 10) return n.toFixed(2);
  if (Math.abs(n) >= 1) return n.toFixed(4);
  return n.toFixed(5);
}

function isTradeCardKind(kind: NotificationKind): boolean {
  return (
    kind === "signal_drop" ||
    kind === "outcome_update" ||
    kind === "trade_signal" ||
    kind === "market_opportunity" ||
    kind === "trade_exit_alert"
  );
}

function isAdminRadarNotification(n: TradeNotification): boolean {
  return Boolean(
    (n.adminOnlyRadar && n.kind !== "trade_exit_alert") ||
      n.kind === "trade_signal" ||
      n.kind === "market_opportunity"
  );
}

function isCryptoTradeNotification(n: TradeNotification): boolean {
  return isCryptoSignalCategory(n.radarAnalysisSnapshot?.category, n.symbol);
}

function getKindMeta(n: TradeNotification): {
  label: string;
  ctaLabel: string;
  accentText: string;
} {
  const dirLabel =
    n.action === "BUY" || n.action === "SELL"
      ? formatSignalDirectionLabel(n.action, n.radarAnalysisSnapshot?.category, n.symbol)
      : n.action;
  switch (n.kind) {
    case "signal_drop":
      return {
        label:
          n.entryZone === "DPX Premium Required"
            ? "Premium Signal"
            : `Signal · ${n.bias} ${dirLabel}`,
        ctaLabel: n.entryZone === "DPX Premium Required" ? "Upgrade" : "View Signal",
        accentText:
          n.entryZone === "DPX Premium Required"
            ? "text-amber-600 dark:text-amber-400"
            : n.bias === "Bullish" || n.action === "BUY"
              ? "text-emerald-600 dark:text-emerald-400"
              : n.bias === "Bearish" || n.action === "SELL"
                ? "text-rose-600 dark:text-rose-400"
                : "text-neutral-600 dark:text-neutral-400",
      };
    case "outcome_update":
      return {
        label: "Signal Outcome",
        ctaLabel: "View Signal",
        accentText: "text-[#0A7E74] dark:text-[#17C6B8]",
      };
    case "trade_signal":
    case "market_opportunity":
      return {
        label: `AI Radar · ${n.bias} ${dirLabel}`,
        ctaLabel: "Inspect Chart",
        accentText:
          n.bias === "Bullish" || n.action === "BUY"
            ? "text-emerald-600 dark:text-emerald-400"
            : n.bias === "Bearish" || n.action === "SELL"
              ? "text-rose-600 dark:text-rose-400"
              : "text-[#0A7E74] dark:text-[#17C6B8]",
      };
    case "announcement":
      return {
        label: "Announcement",
        ctaLabel: "Open Update",
        accentText: "text-amber-600 dark:text-amber-400",
      };
    case "community":
      return {
        label: n.targetTab === "stream" ? "Success Stories" : "Community",
        ctaLabel: n.targetTab === "stream" ? "View Story" : "Open Channel",
        accentText: "text-sky-600 dark:text-sky-400",
      };
    case "direct_message":
      return {
        label: "Direct Message",
        ctaLabel: "Reply",
        accentText: "text-[#0A7E74] dark:text-[#17C6B8]",
      };
    case "academy":
      return {
        label: "DPX Academy",
        ctaLabel: "Open Academy",
        accentText: "text-[#0A7E74] dark:text-[#17C6B8]",
      };
    case "economic_alert":
      return {
        label: "Economic Alert",
        ctaLabel: "Macro Intel",
        accentText: "text-amber-600 dark:text-amber-400",
      };
    case "breaking_news":
      return {
        label: "Breaking News",
        ctaLabel: "Read News",
        accentText: "text-rose-600 dark:text-rose-400",
      };
    case "trade_exit_alert":
      return {
        label: "Close Position Alert",
        ctaLabel: "Inspect Position",
        accentText: "text-rose-600 dark:text-rose-400",
      };
    default:
      return {
        label: "Platform Update",
        ctaLabel: "Open",
        accentText: "text-neutral-600 dark:text-neutral-400",
      };
  }
}

function renderNotifIcon(n: TradeNotification) {
  switch (n.kind) {
    case "trade_exit_alert":
      return <AlertTriangle className="w-4 h-4" />;
    case "signal_drop":
    case "outcome_update":
    case "trade_signal":
    case "market_opportunity":
      if (n.entryZone === "DPX Premium Required") return <Crown className="w-4 h-4" />;
      if (n.bias === "Bullish" || n.action === "BUY") return <TrendingUp className="w-4 h-4" />;
      if (n.bias === "Bearish" || n.action === "SELL") return <TrendingDown className="w-4 h-4" />;
      return <Radio className="w-4 h-4" />;
    case "announcement":
      return <Megaphone className="w-4 h-4" />;
    case "community":
      return <MessageSquare className="w-4 h-4" />;
    case "direct_message":
      return <MessageCircle className="w-4 h-4" />;
    case "academy":
      return <BookOpen className="w-4 h-4" />;
    case "economic_alert":
      return <Globe className="w-4 h-4" />;
    case "breaking_news":
      return <Newspaper className="w-4 h-4" />;
    default:
      return <BellRing className="w-4 h-4" />;
  }
}

export const NotificationToast: React.FC<{
  notification: TradeNotification | null;
  onDismiss: () => void;
  onOpen: (notif: TradeNotification) => void;
  onClosePositionFromAlert?: (notif: TradeNotification) => Promise<void>;
}> = ({ notification, onDismiss, onOpen, onClosePositionFromAlert }) => {
  const [closingToast, setClosingToast] = useState(false);
  if (!notification) return null;

  const isTrade = isTradeCardKind(notification.kind);
  const meta = getKindMeta(notification);
  const canCloseExitAlert =
    notification.kind === "trade_exit_alert" &&
    Boolean(onClosePositionFromAlert) &&
    Boolean(notification.targetContext?.signalId || notification.targetContext?.journalEntryId);

  return (
    <div
      className={`fixed top-16 sm:top-auto sm:bottom-4 right-3 sm:right-4 z-50 w-[min(380px,calc(100vw-1.5rem))] rounded-lg border bg-white dark:bg-[#11151B] shadow-lg p-4 space-y-2.5 dpx-view-enter ${
        notification.kind === "trade_exit_alert" ? "border-rose-500/60" : "border-dpx-border"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className={`mt-0.5 shrink-0 ${meta.accentText}`}>
            {renderNotifIcon(notification)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium flex-wrap">
              <span className={meta.accentText}>{meta.label}</span>
              {isTrade && notification.symbol && (
                <>
                  <span className="text-neutral-300 dark:text-neutral-700">·</span>
                  <span className="font-mono font-semibold text-neutral-900 dark:text-white">
                    {formatSignalSymbolDisplay(
                      notification.symbol,
                      notification.radarAnalysisSnapshot?.category
                    )}
                    {notification.timeframe ? ` ${notification.timeframe.toUpperCase()}` : ""}
                  </span>
                </>
              )}
            </div>
            <div className="text-xs font-semibold text-neutral-950 dark:text-white truncate mt-0.5">
              {notification.title}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-md text-neutral-400 hover:text-neutral-800 dark:hover:text-white cursor-pointer"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-snug line-clamp-5 whitespace-pre-line">
        {notification.message.replace(/\n{2,}/g, "\n")}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-dpx-border">
        <span className="text-[11px] font-mono text-neutral-500 whitespace-nowrap tabular-nums">
          {isTrade && notification.confidenceScore > 0
            ? canCloseExitAlert
              ? `${notification.confidenceScore}% urgent`
              : `${notification.confidenceScore}% confidence`
            : notification.source || "DPX Platform"}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {canCloseExitAlert && onClosePositionFromAlert && (
            <button
              type="button"
              disabled={closingToast}
              onClick={() => {
                setClosingToast(true);
                void onClosePositionFromAlert(notification)
                  .then(() => onDismiss())
                  .finally(() => setClosingToast(false));
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 cursor-pointer disabled:opacity-60"
            >
              <span>{closingToast ? "Closing..." : "Close & Teach AI"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onOpen(notification);
              onDismiss();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-dpx-teal text-black text-xs font-semibold hover:opacity-90 cursor-pointer shrink-0"
          >
            <span>{meta.ctaLabel}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  open,
  isAdmin,
  notifications,
  unreadCount,
  preferences,
  userNotificationSettings,
  radarStatus,
  scanning,
  lastScanSummary,
  hasResendEmail,
  onClose,
  onScanNow,
  onMarkRead,
  onMarkAllRead,
  onDeleteNotification,
  onClearAll,
  onUpdatePreferences,
  onUpdateUserNotificationSettings,
  onNavigateToNotification,
  onLogAlertToJournal,
  onFetchRadarOverview,
  onPublishRadarSignal,
  onCustomizeRadarSignal,
  onClosePositionFromAlert,
}) => {
  const [filter, setFilter] = useState<"all" | "unread" | "signals" | "social" | "updates">("all");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [closingNotifId, setClosingNotifId] = useState<string | null>(null);
  const [closedExitIds, setClosedExitIds] = useState<Record<string, boolean>>({});
  const [browserPermission, setBrowserPermission] = useState<string>(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );

  // Scanned Analysis Overview + Direct Signal Publishing state (Executive Admins)
  const [inspectedNotifId, setInspectedNotifId] = useState<string | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewRefreshing, setOverviewRefreshing] = useState(false);
  const [overviewData, setOverviewData] = useState<RadarScannedAnalysisSnapshot | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [directionOverride, setDirectionOverride] = useState<"BUY" | "SELL" | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishFeedback, setPublishFeedback] = useState<{
    notifId: string;
    tier: "free" | "premium";
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const visibleNotifications = useMemo(() => {
    if (isAdmin) return notifications;
    return notifications.filter(
      (n) =>
        !n.adminOnlyRadar &&
        n.kind !== "trade_signal" &&
        n.kind !== "market_opportunity" &&
        n.kind !== "trade_exit_alert"
    );
  }, [notifications, isAdmin]);

  const filteredNotifications = useMemo(() => {
    return visibleNotifications.filter((n) => {
      if (filter === "unread") return !n.isRead;
      if (filter === "signals") {
        return (
          n.kind === "signal_drop" ||
          n.kind === "outcome_update" ||
          n.kind === "economic_alert" ||
          (isAdmin &&
            (n.kind === "trade_signal" ||
              n.kind === "market_opportunity" ||
              n.kind === "trade_exit_alert"))
        );
      }
      if (filter === "social") return n.kind === "community" || n.kind === "direct_message";
      if (filter === "updates") {
        return (
          n.kind === "announcement" ||
          n.kind === "academy" ||
          n.kind === "breaking_news" ||
          n.kind === "economic_alert" ||
          n.kind === "system"
        );
      }
      return true;
    });
  }, [visibleNotifications, filter, isAdmin]);

  const inspectedNotif = useMemo(
    () => (inspectedNotifId ? notifications.find((n) => n.id === inspectedNotifId) ?? null : null),
    [inspectedNotifId, notifications]
  );

  if (!open) return null;

  const requestBrowserPush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserPermission(perm);
      if (perm === "granted") {
        await onUpdatePreferences({ browserPushEnabled: true });
      }
    } catch {
      // ignore permission rejection
    }
  };

  const toggleMarket = (market: string) => {
    if (!preferences || !isAdmin) return;
    const exists = preferences.markets.includes(market);
    const next = exists
      ? preferences.markets.filter((m) => m !== market)
      : [...preferences.markets, market];
    if (next.length === 0) return;
    void onUpdatePreferences({ markets: next });
  };

  const handleLog = async (n: TradeNotification) => {
    setLoggingId(n.id);
    try {
      await onLogAlertToJournal(n);
      setLoggedIds((prev) => ({ ...prev, [n.id]: true }));
      if (!n.isRead) {
        await onMarkRead(n.id, true);
      }
    } finally {
      setLoggingId(null);
    }
  };

  const handleOpenRadarOverview = async (n: TradeNotification, refresh = false) => {
    if (!isAdmin) return;
    setInspectedNotifId(n.id);
    setOverviewError(null);
    setActionError(null);
    setDirectionOverride(null);
    if (n.radarAnalysisSnapshot && !refresh) {
      setOverviewData(n.radarAnalysisSnapshot);
    } else if (!refresh) {
      setOverviewData(null);
    }
    if (!n.isRead) {
      void onMarkRead(n.id, true);
    }
    if (!onFetchRadarOverview) return;
    if (refresh) setOverviewRefreshing(true);
    else setOverviewLoading(true);
    try {
      const res = await onFetchRadarOverview(n.id, refresh);
      setOverviewData(res.overview);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setOverviewLoading(false);
      setOverviewRefreshing(false);
    }
  };

  const handleSendSignalFromRadar = async (
    n: TradeNotification,
    tier: "free" | "premium",
    direction?: "BUY" | "SELL",
    publicationTrack: PublicationTrack = "approved_signal"
  ) => {
    if (!onPublishRadarSignal) return;
    setActionError(null);
    setPublishingId(n.id);
    try {
      const result = await onPublishRadarSignal(n.id, { tier, direction, publicationTrack });
      setPublishFeedback({ notifId: n.id, tier: result.tier });
      setOverviewData((prev) =>
        prev
          ? {
              ...prev,
              publishedSignalId: result.signalId,
              publishedTier: result.tier,
              publishedAt: new Date().toISOString(),
            }
          : prev
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setPublishingId(null);
    }
  };

  const appCategoryToggles: Array<{ key: keyof UserNotificationSettings; label: string }> = [
    { key: "signals", label: "Signal drops & TP/SL outcomes" },
    { key: "economicAlerts", label: "CPI / NFP & Economic Event Alerts" },
    { key: "breakingNews", label: "Breaking Market News Alerts" },
    { key: "announcements", label: "Platform announcements" },
    { key: "community", label: "Community & Success Stories replies" },
    { key: "directMessages", label: "Direct messages" },
    { key: "academy", label: "Academy courses, live classes & Q&A" },
  ];

  const activeOverview = overviewData || inspectedNotif?.radarAnalysisSnapshot || null;
  const resolvedOverviewStatus: AnalysisDecisionStatus =
    activeOverview?.finalStatus ??
    (activeOverview?.action === "WAIT" ? "AWAITING_CONFIRMATION" : "QUALIFIED");
  const canPublishApprovedSignal =
    activeOverview?.publicationEligibility?.canPublishApprovedSignal ??
    (resolvedOverviewStatus === "QUALIFIED" && activeOverview?.action !== "WAIT");
  const canPublishEduBreakdown =
    activeOverview?.publicationEligibility?.canPublishEducationalBreakdown ??
    resolvedOverviewStatus !== "DATA_ERROR";
  const resolvedOverviewDirection: "BUY" | "SELL" =
    directionOverride ||
    (activeOverview?.action === "BUY" || activeOverview?.action === "SELL"
      ? activeOverview.action
      : inspectedNotif?.action === "BUY" || inspectedNotif?.action === "SELL"
        ? inspectedNotif.action
        : (activeOverview?.bias || inspectedNotif?.bias) === "Bearish"
          ? "SELL"
          : "BUY");
  const isAlreadyPublished = Boolean(
    activeOverview?.publishedSignalId ||
      inspectedNotif?.radarAnalysisSnapshot?.publishedSignalId ||
      (inspectedNotif && publishFeedback?.notifId === inspectedNotif.id)
  );
  const publishedTierLabel =
    activeOverview?.publishedTier ||
    inspectedNotif?.radarAnalysisSnapshot?.publishedTier ||
    (inspectedNotif && publishFeedback?.notifId === inspectedNotif.id
      ? publishFeedback.tier
      : undefined);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="flex-1 bg-black/55" onClick={onClose} />

      <aside className="w-full max-w-[540px] bg-white dark:bg-[#0D1015] border-l border-dpx-border h-full flex flex-col">
        {/* Drawer Header */}
        <div className="px-4 sm:px-5 h-14 border-b border-dpx-border flex items-center justify-between gap-3 shrink-0">
          {inspectedNotif ? (
            <button
              type="button"
              onClick={() => {
                setInspectedNotifId(null);
                setOverviewError(null);
                setActionError(null);
              }}
              className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-800 dark:text-white hover:text-dpx-teal cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Notifications</span>
            </button>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              {isAdmin ? (
                <Radar className="w-4 h-4 text-dpx-teal shrink-0" />
              ) : (
                <Bell className="w-4 h-4 text-dpx-teal shrink-0" />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-display font-semibold text-neutral-950 dark:text-white truncate">
                    {isAdmin ? "Admin Radar & Notifications" : "Notifications"}
                  </h2>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0 rounded text-[11px] font-mono font-bold bg-dpx-teal text-black tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {inspectedNotif && onFetchRadarOverview ? (
              <button
                type="button"
                disabled={overviewRefreshing}
                onClick={() => void handleOpenRadarOverview(inspectedNotif, true)}
                className="min-h-[32px] px-2.5 py-1 rounded-md border border-dpx-border text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-dpx-teal inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${overviewRefreshing ? "animate-spin" : ""}`} />
                <span>Refresh Scan</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                  settingsOpen
                    ? "border-dpx-teal bg-dpx-teal/10 text-dpx-teal"
                    : "border-dpx-border text-neutral-600 dark:text-neutral-300 hover:border-dpx-teal"
                }`}
                title={isAdmin ? "Radar & notification preferences" : "Notification preferences"}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAdmin ? "Radar Setup" : "Preferences"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-md border border-dpx-border text-neutral-500 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
              aria-label="Close notifications"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* DETAIL VIEW: Admin Scanned Analysis Overview */}
        {inspectedNotif && isAdmin ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
              {/* Top Instrument Summary */}
              <div className="pb-4 border-b border-dpx-border space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="font-mono font-bold text-base text-neutral-950 dark:text-white">
                      {formatSignalSymbolDisplay(
                        activeOverview?.symbol || inspectedNotif.symbol,
                        activeOverview?.category
                      )}
                    </span>
                    <span className="text-neutral-400">·</span>
                    <span className="font-mono font-semibold text-neutral-700 dark:text-neutral-300">
                      {(activeOverview?.timeframe || inspectedNotif.timeframe).toUpperCase()}
                    </span>
                    <span className="text-neutral-400">·</span>
                    <span
                      className={`font-mono font-semibold ${
                        resolvedOverviewDirection === "BUY"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {activeOverview?.bias || inspectedNotif.bias} (
                      {formatSignalDirectionLabel(
                        resolvedOverviewDirection,
                        activeOverview?.category,
                        activeOverview?.symbol || inspectedNotif.symbol
                      )}
                      )
                    </span>
                    <span className="text-neutral-400">·</span>
                    <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                      {activeOverview?.confidenceScore ?? inspectedNotif.confidenceScore}% conf
                    </span>
                  </div>
                  {activeOverview?.lastPrice ? (
                    <span className="font-mono text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                      {formatPriceClean(activeOverview.lastPrice)}
                    </span>
                  ) : null}
                </div>

                <h3 className="text-sm font-display font-semibold text-neutral-950 dark:text-white">
                  {activeOverview?.aiHeadline || inspectedNotif.title}
                </h3>

                <div className="text-[11px] font-mono text-neutral-500 dark:text-dpx-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{activeOverview?.setupType || "ICT + SMC Institutional Scan"}</span>
                  <span>·</span>
                  <span>{activeOverview?.source || inspectedNotif.source || "Live Feed"}</span>
                  <span>·</span>
                  <span className="tabular-nums">
                    Scanned {formatRelativeTime(activeOverview?.scannedAt || inspectedNotif.createdAt)}
                  </span>
                </div>
              </div>

              {(activeOverview?.chartImageUrl || inspectedNotif.chartImageUrl) && (
                <div className="rounded-md overflow-hidden border border-dpx-border bg-neutral-50 dark:bg-[#080A0E]">
                  <img
                    src={activeOverview?.chartImageUrl || inspectedNotif.chartImageUrl}
                    alt={`${activeOverview?.symbol || inspectedNotif.symbol} annotated chart`}
                    className="w-full max-h-60 object-contain"
                  />
                </div>
              )}

              {overviewLoading && (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-neutral-500">
                  <Loader2 className="w-4 h-4 animate-spin text-dpx-teal" />
                  Loading full scanned analysis...
                </div>
              )}

              {overviewError && (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                  {overviewError}
                </div>
              )}

              {activeOverview && !overviewLoading && (
                <>
                  {/* Decision Status, Separated Scores & Publication Eligibility */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-dpx-muted">
                        Qualification &amp; Gate Audit
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-mono font-bold uppercase ${decisionStatusBadgeClass(
                          resolvedOverviewStatus
                        )}`}
                      >
                        {resolvedOverviewStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 divide-x divide-dpx-border rounded-md border border-dpx-border bg-dpx-bg text-xs">
                      <div className="p-2.5">
                        <div className="text-[10px] text-neutral-500 uppercase">Directional</div>
                        <div className="font-mono font-bold tabular-nums text-neutral-950 dark:text-white mt-0.5">
                          {activeOverview.directionalConfidence ?? activeOverview.confidenceScore}%
                        </div>
                      </div>
                      <div className="p-2.5">
                        <div className="text-[10px] text-neutral-500 uppercase">Setup Quality</div>
                        <div
                          className={`font-mono font-bold tabular-nums mt-0.5 ${
                            typeof activeOverview.setupQuality === "number" &&
                            activeOverview.setupQuality >= 75
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {typeof activeOverview.setupQuality === "number"
                            ? `${activeOverview.setupQuality}%`
                            : "—"}
                        </div>
                      </div>
                      <div className="p-2.5">
                        <div className="text-[10px] text-neutral-500 uppercase">Gate</div>
                        <div
                          className={`font-mono font-semibold mt-0.5 ${
                            activeOverview.institutionalGate?.passed
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {activeOverview.institutionalGate
                            ? activeOverview.institutionalGate.passed
                              ? "PASSED"
                              : "BLOCKED"
                            : resolvedOverviewStatus === "QUALIFIED"
                              ? "PASSED"
                              : "BLOCKED"}
                        </div>
                      </div>
                      <div className="p-2.5">
                        <div className="text-[10px] text-neutral-500 uppercase">Data Feed</div>
                        <div
                          className={`font-mono font-semibold mt-0.5 ${
                            activeOverview.dataQuality?.status === "DATA_ERROR"
                              ? "text-rose-600 dark:text-rose-400"
                              : activeOverview.dataQuality?.status === "DEGRADED"
                                ? "text-amber-600 dark:text-amber-300"
                                : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {activeOverview.dataQuality?.status || "OK"}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-snug">
                      {activeOverview.scoringMethodology?.disclaimer ||
                        "Scores are deterministic multi-factor heuristics (0–100), not statistically calibrated probabilities."}
                    </div>

                    {activeOverview.dataQuality &&
                      (activeOverview.dataQuality.errors.length > 0 ||
                        activeOverview.dataQuality.warnings.length > 0) && (
                        <div className="rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] space-y-1 text-amber-800 dark:text-amber-200">
                          <div className="font-semibold uppercase tracking-wider text-[10px]">
                            Data Quality Audit ({activeOverview.dataQuality.barCount} bars ·{" "}
                            {activeOverview.dataQuality.freshness})
                          </div>
                          {activeOverview.dataQuality.errors.map((err, idx) => (
                            <div key={`dqe-${idx}`} className="text-rose-600 dark:text-rose-400 font-medium">
                              • {err}
                            </div>
                          ))}
                          {activeOverview.dataQuality.warnings.map((w, idx) => (
                            <div key={`dqw-${idx}`}>• {w}</div>
                          ))}
                        </div>
                      )}

                    {activeOverview.institutionalGate && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-md border border-dpx-border bg-dpx-card p-2.5 space-y-1">
                          <div className="font-semibold text-emerald-700 dark:text-emerald-400 uppercase text-[10px]">
                            Passed Criteria ({activeOverview.institutionalGate.passedCriteria.length})
                          </div>
                          {activeOverview.institutionalGate.passedCriteria.length === 0 ? (
                            <div className="text-neutral-500">None logged</div>
                          ) : (
                            <ul className="space-y-0.5 text-neutral-700 dark:text-neutral-300">
                              {activeOverview.institutionalGate.passedCriteria.slice(0, 6).map((c, idx) => (
                                <li key={idx}>✓ {c}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="rounded-md border border-dpx-border bg-dpx-card p-2.5 space-y-1">
                          <div className="font-semibold text-rose-700 dark:text-rose-400 uppercase text-[10px]">
                            Failed / Blocking ({activeOverview.institutionalGate.failedCriteria.length})
                          </div>
                          {activeOverview.institutionalGate.failedCriteria.length === 0 ? (
                            <div className="text-emerald-600 dark:text-emerald-400">
                              All mandatory criteria passed
                            </div>
                          ) : (
                            <ul className="space-y-0.5 text-rose-700 dark:text-rose-300">
                              {activeOverview.institutionalGate.failedCriteria.map((c, idx) => (
                                <li key={idx}>✕ {c}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Multi-Timeframe & Market Structure + Dealing Range Separation */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-dpx-muted">
                      Structure, MTF Context &amp; Dealing Range
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-dpx-border rounded-md border border-dpx-border bg-dpx-bg text-xs">
                      <div className="p-2.5">
                        <div className="text-[10px] text-neutral-500 uppercase">
                          HTF ({activeOverview.htfTimeframe || "1H"})
                        </div>
                        <div
                          className={`font-semibold mt-0.5 ${
                            activeOverview.htfBias === "Bullish"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : activeOverview.htfBias === "Bearish"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-neutral-700 dark:text-neutral-300"
                          }`}
                        >
                          {activeOverview.htfBias}
                        </div>
                      </div>
                      <div className="p-2.5">
                        <div className="text-[10px] text-neutral-500 uppercase">Daily / Weekly</div>
                        <div className="font-medium mt-0.5 text-neutral-900 dark:text-neutral-200 truncate">
                          {activeOverview.dailyBias} · {activeOverview.weeklyBias}
                        </div>
                      </div>
                      <div className="p-2.5">
                        <div className="text-[10px] text-neutral-500 uppercase">
                          Spot vs Proposed Zone
                        </div>
                        <div className="font-medium mt-0.5 text-neutral-900 dark:text-neutral-200 truncate">
                          {activeOverview.dealingZone
                            ? `${activeOverview.dealingZone.currentPriceLocation} / ${
                                activeOverview.dealingZone.proposedZoneLocation || "N/A"
                              }`
                            : `${activeOverview.currentZone}${
                                activeOverview.inOteZone ? " · OTE" : ""
                              }`}
                        </div>
                      </div>
                    </div>

                    {activeOverview.dealingZone && (
                      <div className="grid grid-cols-3 divide-x divide-dpx-border rounded-md border border-dpx-border bg-dpx-card text-[11px] font-mono tabular-nums">
                        <div className="px-2.5 py-1.5">
                          <span className="text-[10px] font-sans text-neutral-500 block">Swing High</span>
                          <span className="text-neutral-900 dark:text-white font-semibold">
                            {formatPriceClean(activeOverview.dealingZone.relevantSwingHigh)}
                          </span>
                        </div>
                        <div className="px-2.5 py-1.5">
                          <span className="text-[10px] font-sans text-neutral-500 block">Equilibrium (50%)</span>
                          <span className="text-neutral-900 dark:text-white font-semibold">
                            {formatPriceClean(activeOverview.dealingZone.equilibrium)}
                          </span>
                        </div>
                        <div className="px-2.5 py-1.5">
                          <span className="text-[10px] font-sans text-neutral-500 block">Swing Low</span>
                          <span className="text-neutral-900 dark:text-white font-semibold">
                            {formatPriceClean(activeOverview.dealingZone.relevantSwingLow)}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="rounded-md border border-dpx-border bg-dpx-card px-3 py-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-neutral-500">Structure</span>
                        <span className="font-medium text-neutral-900 dark:text-white text-right">
                          {activeOverview.marketStructureTrend}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-neutral-500">Latest Event</span>
                        <span className="font-mono text-[11px] text-neutral-800 dark:text-neutral-200 text-right">
                          {activeOverview.latestStructureEvent}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-neutral-500">AMD / Target</span>
                        <span className="font-mono text-[11px] text-neutral-800 dark:text-neutral-200 text-right">
                          {activeOverview.amdPhase} · {activeOverview.nearestTarget}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Trade Levels Table (Entry / SL / TP1 / TP2 / TP3 / Duration) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-dpx-muted">
                        Trade Plan &amp; Take Profit Targets
                      </span>
                      {activeOverview.isLongTermSetup && (
                        <span className="text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                          Long-Term Setup (&gt;4h)
                        </span>
                      )}
                    </div>

                    {(() => {
                      const overviewIsCrypto = isCryptoSignalCategory(
                        activeOverview.category,
                        activeOverview.symbol
                      );
                      const overviewEntry = formatEntryPointLabel(
                        activeOverview.entryZone,
                        overviewIsCrypto
                      );
                      const levLabel = normalizeLeverageLabel(activeOverview.leverage, "");
                      const capLine = overviewIsCrypto
                        ? formatCapitalAllocationLine(activeOverview.capitalAllocationPct, "")
                        : formatRiskAllocationLine(activeOverview.capitalAllocationPct, "");
                      return (
                        <div className="rounded-md border border-dpx-border divide-y divide-dpx-border bg-dpx-card text-xs font-mono tabular-nums">
                          <div className="grid grid-cols-2 divide-x divide-dpx-border">
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">
                                {overviewIsCrypto ? "Entry Zone" : "Entry Point"}
                              </div>
                              <div className="font-semibold text-neutral-950 dark:text-white mt-0.5">
                                {overviewEntry}
                              </div>
                            </div>
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">
                                Stop Loss
                              </div>
                              <div className="font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                                {activeOverview.stopLoss}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 divide-x divide-dpx-border">
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">TP1</div>
                              <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {activeOverview.takeProfit1 || "—"}
                              </div>
                            </div>
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">TP2</div>
                              <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {activeOverview.takeProfit2 || "—"}
                              </div>
                            </div>
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">TP3</div>
                              <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {activeOverview.takeProfit3 || "—"}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 divide-x divide-dpx-border">
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">
                                Risk : Reward
                              </div>
                              <div className="font-semibold text-neutral-900 dark:text-neutral-200 mt-0.5">
                                {activeOverview.riskRewardRatio
                                  ? `1:${activeOverview.riskRewardRatio}`
                                  : "—"}
                              </div>
                            </div>
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">
                                Est. Duration
                              </div>
                              <div className="font-semibold text-neutral-900 dark:text-neutral-200 mt-0.5 font-sans">
                                {activeOverview.estimatedDuration || "1–4 hours"}
                              </div>
                            </div>
                            <div className="p-2.5">
                              <div className="text-[10px] font-sans text-neutral-500 uppercase">
                                Invalidation
                              </div>
                              <div className="font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                                {activeOverview.invalidationLevel || activeOverview.stopLoss}
                              </div>
                            </div>
                          </div>

                          {!overviewIsCrypto && (
                            <div className="px-2.5 py-2 bg-dpx-bg text-[11px] font-sans">
                              <span className="text-neutral-500 uppercase text-[10px] mr-1.5">
                                Break-Even (BE):
                              </span>
                              <span className="font-semibold text-[#0A7E74] dark:text-[#17C6B8]">
                                {activeOverview.breakevenRule ||
                                  buildDefaultBreakevenRule(overviewEntry, activeOverview.takeProfit1)}
                              </span>
                            </div>
                          )}

                          {(levLabel || capLine) && (
                            <div className="grid grid-cols-3 divide-x divide-dpx-border bg-dpx-bg">
                              {levLabel && (
                                <div className="p-2.5">
                                  <div className="text-[10px] font-sans text-neutral-500 uppercase">
                                    Leverage (Manual)
                                  </div>
                                  <div className="font-semibold text-neutral-900 dark:text-neutral-200 mt-0.5">
                                    {levLabel}
                                  </div>
                                </div>
                              )}
                              {capLine && (
                                <div className={`p-2.5 ${levLabel ? "col-span-2" : "col-span-3"}`}>
                                  <div className="text-[10px] font-sans text-neutral-500 uppercase">
                                    Allocation (Manual)
                                  </div>
                                  <div className="font-semibold text-neutral-900 dark:text-neutral-200 mt-0.5 font-sans">
                                    {capLine}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {activeOverview.isLongTermSetup && activeOverview.longTermExplanation && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 border-l-2 border-amber-500 pl-2.5 py-0.5">
                        {activeOverview.longTermExplanation}
                      </div>
                    )}
                  </div>

                  {/* AI Reasoning & Confluence */}
                  {(activeOverview.aiReasoning || activeOverview.reasonsFor.length > 0) && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-dpx-muted">
                        Market Observations &amp; Evidence
                      </div>
                      {activeOverview.aiReasoning && (
                        <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                          {activeOverview.aiReasoning}
                        </p>
                      )}
                      {activeOverview.supportingConcepts.length > 0 && (
                        <div className="text-[11px] font-mono text-dpx-teal">
                          {activeOverview.supportingConcepts.join(" · ")}
                        </div>
                      )}
                      {activeOverview.reasonsFor.length > 0 && (
                        <ul className="space-y-1 text-xs text-neutral-700 dark:text-neutral-300 list-disc pl-4">
                          {activeOverview.reasonsFor.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Risk Warnings & Confirmations */}
                  {(activeOverview.reasonsAgainst.length > 0 ||
                    activeOverview.entryConfirmations.length > 0 ||
                    activeOverview.recommendedLotsOrUnitsText) && (
                    <div className="space-y-2 pt-2 border-t border-dpx-border">
                      {activeOverview.entryConfirmations.length > 0 && (
                        <div>
                          <div className="text-[11px] font-medium text-neutral-500 mb-1">
                            Entry Confirmations
                          </div>
                          <ul className="space-y-1 text-xs text-neutral-700 dark:text-neutral-300 list-disc pl-4">
                            {activeOverview.entryConfirmations.map((c, idx) => (
                              <li key={idx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {activeOverview.reasonsAgainst.length > 0 && (
                        <div>
                          <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400 mb-1">
                            Risks / Invalidating Factors
                          </div>
                          <ul className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400 list-disc pl-4">
                            {activeOverview.reasonsAgainst.map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {activeOverview.recommendedLotsOrUnitsText && (
                        <div className="text-[11px] font-mono text-neutral-500">
                          Reference Sizing: {activeOverview.recommendedLotsOrUnitsText}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Direction Selector only when user customizes / publishes Educational Breakdown */}
                  {activeOverview.action === "WAIT" && canPublishApprovedSignal && (
                    <div className="pt-2 border-t border-dpx-border flex items-center justify-between gap-2 text-xs">
                      <span className="text-neutral-500">Direction if publishing:</span>
                      <div className="inline-flex rounded-md border border-dpx-border overflow-hidden">
                        {(["BUY", "SELL"] as const).map((dir) => (
                          <button
                            key={dir}
                            type="button"
                            onClick={() => setDirectionOverride(dir)}
                            className={`px-3 py-1 font-mono text-xs font-semibold cursor-pointer ${
                              resolvedOverviewDirection === dir
                                ? dir === "BUY"
                                  ? "bg-emerald-500 text-black"
                                  : "bg-rose-500 text-white"
                                : "bg-transparent text-neutral-500"
                            }`}
                          >
                            {dir}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {actionError && (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                  {actionError}
                </div>
              )}
            </div>

            {/* Sticky Footer Action Bar: Publication Eligibility & 3-Track Separation */}
            <div className="px-4 sm:px-5 py-3 border-t border-dpx-border bg-dpx-surface space-y-2 shrink-0">
              {!isAlreadyPublished && !canPublishApprovedSignal && activeOverview && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                  Approved Signal blocked:{" "}
                  {activeOverview.publicationEligibility?.blockedReason ||
                    `Status is ${resolvedOverviewStatus}. Only QUALIFIED setups may publish as Approved Signals.`}
                </div>
              )}

              {isAlreadyPublished ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCheck className="w-4 h-4" />
                    Published to {publishedTierLabel === "free" ? "Free" : "Premium"} Students
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateToNotification({
                        ...inspectedNotif,
                        targetTab: "signals",
                      })
                    }
                    className="min-h-[34px] px-3 rounded-md bg-dpx-teal text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>View in Signals</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {onPublishRadarSignal && (
                    <button
                      type="button"
                      disabled={publishingId === inspectedNotif.id || !canPublishApprovedSignal}
                      title={
                        canPublishApprovedSignal
                          ? "Publish Qualified Approved Signal to Premium Students"
                          : activeOverview?.publicationEligibility?.blockedReason ||
                            "Blocked: setup not QUALIFIED"
                      }
                      onClick={() =>
                        void handleSendSignalFromRadar(
                          inspectedNotif,
                          "premium",
                          resolvedOverviewDirection,
                          "approved_signal"
                        )
                      }
                      className="flex-1 min-h-[38px] px-3.5 rounded-md bg-dpx-teal text-black text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {publishingId === inspectedNotif.id ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Publishing...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {canPublishApprovedSignal
                              ? "Publish Approved Signal (VIP)"
                              : "Approved Signal Blocked"}
                          </span>
                        </>
                      )}
                    </button>
                  )}

                  {onPublishRadarSignal && canPublishEduBreakdown && (
                    <button
                      type="button"
                      disabled={publishingId === inspectedNotif.id}
                      onClick={() =>
                        void handleSendSignalFromRadar(
                          inspectedNotif,
                          "free",
                          resolvedOverviewDirection,
                          "educational_breakdown"
                        )
                      }
                      className="min-h-[38px] px-3 rounded-md border border-dpx-border text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-dpx-teal cursor-pointer"
                    >
                      Publish Educational Breakdown
                    </button>
                  )}

                  {onCustomizeRadarSignal && (
                    <button
                      type="button"
                      onClick={() => onCustomizeRadarSignal(inspectedNotif, activeOverview)}
                      className="min-h-[38px] px-3 rounded-md border border-dpx-border text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-dpx-teal inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Private Review / Edit</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigateToNotification(inspectedNotif)}
                    className="min-h-[38px] px-3 rounded-md border border-dpx-border text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-dpx-teal inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CandlestickChart className="w-3.5 h-3.5" />
                    <span>Live Chart</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Admin-Only Autonomous AI Radar Banner & Manual Trigger */}
            {isAdmin && (
              <div className="px-4 sm:px-5 py-3 border-b border-dpx-border bg-dpx-bg flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-medium text-neutral-900 dark:text-neutral-200">
                    <Activity className="w-3.5 h-3.5 text-dpx-teal shrink-0" />
                    <span className="truncate">
                      {scanning
                        ? "Scanning live Crypto, Forex, Indices, Commodities, Bonds & Stock charts..."
                        : lastScanSummary?.headline ||
                          radarStatus?.lastHeadline ||
                          "Admin AI Radar: checks live bars every 12m"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-neutral-500 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Last: {radarStatus?.lastScanAt ? formatRelativeTime(radarStatus.lastScanAt) : "Pending"}
                    </span>
                    {preferences?.enabled && radarStatus?.nextScanAt && (
                      <>
                        <span>·</span>
                        <span>
                          Next{" "}
                          {new Date(radarStatus.nextScanAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => void onScanNow()}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-dpx-teal text-black text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {scanning ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Scanning...</span>
                    </>
                  ) : (
                    <>
                      <Radar className="w-3.5 h-3.5" />
                      <span>Scan Live Now</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Collapsible Notification Preferences */}
            {settingsOpen && (
              <div className="px-4 sm:px-5 py-4 border-b border-dpx-border bg-dpx-bg space-y-3.5 text-xs max-h-[55vh] overflow-y-auto shrink-0">
                {isAdmin && preferences && (
                  <div className="space-y-3 pb-3 border-b border-dpx-border">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-950 dark:text-white">
                          Admin AI Market Radar
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          Private scanner for executives · drive verified setups directly to Premium
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onUpdatePreferences({ enabled: !preferences.enabled })}
                        className={`px-3 py-1 rounded-md font-semibold text-xs transition cursor-pointer shrink-0 ${
                          preferences.enabled
                            ? "bg-dpx-teal text-black"
                            : "bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
                        }`}
                      >
                        {preferences.enabled ? "Active" : "Paused"}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                          Auto-Scan Cadence
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {[10, 12, 15].map((mins) => (
                            <button
                              key={mins}
                              type="button"
                              onClick={() => void onUpdatePreferences({ intervalMinutes: mins })}
                              className={`py-1.5 rounded-md font-mono text-[11px] font-semibold border transition cursor-pointer ${
                                preferences.intervalMinutes === mins
                                  ? "border-dpx-teal bg-dpx-teal/10 text-dpx-teal"
                                  : "border-dpx-border text-neutral-600 dark:text-neutral-400"
                              }`}
                            >
                              {mins}m
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                          Min Conviction ({preferences.minConfidence}%)
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {[80, 85, 90].map((conf) => (
                            <button
                              key={conf}
                              type="button"
                              onClick={() => void onUpdatePreferences({ minConfidence: conf })}
                              className={`py-1.5 rounded-md font-mono text-[11px] font-semibold border transition cursor-pointer ${
                                preferences.minConfidence === conf
                                  ? "border-dpx-teal bg-dpx-teal/10 text-dpx-teal"
                                  : "border-dpx-border text-neutral-600 dark:text-neutral-400"
                              }`}
                            >
                              {conf}%+
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                        Monitored Markets
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {["Crypto", "Forex", "Indices", "Commodities", "Bonds", "Stocks"].map((m) => {
                          const active = preferences.markets.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => toggleMarket(m)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                                active
                                  ? "border-dpx-teal bg-dpx-teal/10 text-dpx-teal"
                                  : "border-dpx-border text-neutral-500"
                              }`}
                            >
                              {active ? "✓ " : ""}
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {userNotificationSettings && onUpdateUserNotificationSettings && (
                  <div className="space-y-2">
                    <div className="font-semibold text-neutral-950 dark:text-white">
                      Platform Alert Categories
                    </div>
                    <div className="space-y-1.5">
                      {appCategoryToggles.map((item) => {
                        const checked = Boolean(userNotificationSettings[item.key]);
                        return (
                          <label
                            key={item.key}
                            className="flex items-center justify-between gap-2 py-1 cursor-pointer"
                          >
                            <span className="text-[11px] text-neutral-700 dark:text-neutral-300">
                              {item.label}
                            </span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                void onUpdateUserNotificationSettings({
                                  [item.key]: e.target.checked,
                                })
                              }
                              className="accent-[#17C6B8] w-4 h-4 cursor-pointer"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-dpx-border">
                  {browserPermission !== "granted" ? (
                    <button
                      type="button"
                      onClick={() => void requestBrowserPush()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-dpx-border text-[11px] font-medium text-neutral-800 dark:text-neutral-200 hover:border-dpx-teal cursor-pointer"
                    >
                      <BellRing className="w-3.5 h-3.5 text-dpx-teal" />
                      Enable Browser Alerts
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      <Check className="w-3.5 h-3.5" />
                      Desktop Push Enabled
                    </span>
                  )}

                  {preferences && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextVal = !preferences.emailAlertsEnabled;
                        void onUpdatePreferences({ emailAlertsEnabled: nextVal });
                        if (onUpdateUserNotificationSettings) {
                          void onUpdateUserNotificationSettings({ emailAlerts: nextVal });
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer ${
                        preferences.emailAlertsEnabled
                          ? "border-dpx-teal bg-dpx-teal/10 text-dpx-teal"
                          : "border-dpx-border text-neutral-600 dark:text-neutral-400"
                      }`}
                      title={
                        hasResendEmail
                          ? "Send alert emails to your account email"
                          : "Requires RESEND_API_KEY in Secrets"
                      }
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Email Alerts: {preferences.emailAlertsEnabled ? "On" : "Off"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Filter & Bulk Actions Bar */}
            <div className="px-4 sm:px-5 py-2.5 border-b border-dpx-border flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "unread", label: `Unread (${unreadCount})` },
                    { id: "signals", label: "Signals" },
                    { id: "social", label: "Social & DMs" },
                    { id: "updates", label: "Updates" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                      filter === tab.id
                        ? "bg-neutral-950 text-white dark:bg-[#171C24] dark:text-dpx-teal"
                        : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-[#141820]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void onMarkAllRead()}
                    className="text-[11px] font-medium text-dpx-teal hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark read
                  </button>
                )}
                {visibleNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void onClearAll()}
                    className="p-1 text-neutral-400 hover:text-rose-500 cursor-pointer"
                    title="Clear all notifications"
                    aria-label="Clear all notifications"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {actionError && (
              <div className="mx-4 mt-3 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                {actionError}
              </div>
            )}

            {/* Notifications List (Hairline-Divided Feed) */}
            <div className="flex-1 overflow-y-auto divide-y divide-dpx-border">
              {filteredNotifications.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 space-y-2.5">
                  <Bell className="w-6 h-6 text-neutral-400" />
                  <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                    {filter === "unread" ? "All caught up" : "No notifications yet"}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-dpx-muted max-w-xs leading-relaxed">
                    {isAdmin
                      ? "Published signal drops, student replies, DMs, and private Admin AI Radar scans will appear here."
                      : "You will be notified here whenever a new signal drops in Signals, an announcement is posted, or someone replies or messages you."}
                  </p>
                </div>
              ) : (
                filteredNotifications.map((n) => {
                  const isTrade = isTradeCardKind(n.kind);
                  const isRadar = isAdmin && isAdminRadarNotification(n);
                  const meta = getKindMeta(n);
                  const isLockedPremium = n.entryZone === "DPX Premium Required";
                  const publishedId = n.radarAnalysisSnapshot?.publishedSignalId;
                  const publishedTier = n.radarAnalysisSnapshot?.publishedTier;

                  return (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (isRadar) {
                          void handleOpenRadarOverview(n, false);
                        } else {
                          if (!n.isRead) void onMarkRead(n.id, true);
                          onNavigateToNotification(n);
                        }
                      }}
                      className={`px-4 sm:px-5 py-3.5 space-y-2.5 transition cursor-pointer ${
                        n.isRead
                          ? "hover:bg-neutral-50/70 dark:hover:bg-[#11151B]/60"
                          : "bg-dpx-teal/[0.04] hover:bg-dpx-teal/[0.07]"
                      }`}
                    >
                      {/* Unboxed Metadata Row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                          {!n.isRead && (
                            <span className="w-1.5 h-1.5 rounded-full bg-dpx-teal shrink-0" />
                          )}
                          <span className={`font-semibold inline-flex items-center gap-1 ${meta.accentText}`}>
                            {renderNotifIcon(n)}
                            <span>{meta.label}</span>
                          </span>
                          {isTrade && n.symbol && (
                            <>
                              <span className="text-neutral-300 dark:text-neutral-700">·</span>
                              <span className="font-mono font-bold text-neutral-950 dark:text-white">
                                {formatSignalSymbolDisplay(
                                  n.symbol,
                                  n.radarAnalysisSnapshot?.category
                                )}
                                {n.timeframe ? ` ${n.timeframe.toUpperCase()}` : ""}
                              </span>
                            </>
                          )}
                          {isTrade && n.confidenceScore > 0 && (
                            <>
                              <span className="text-neutral-300 dark:text-neutral-700">·</span>
                              <span className="font-mono text-neutral-500 tabular-nums">
                                {n.confidenceScore}%
                              </span>
                            </>
                          )}
                          {publishedId && (
                            <>
                              <span className="text-neutral-300 dark:text-neutral-700">·</span>
                              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                Sent ({publishedTier === "free" ? "Free" : "Premium"})
                              </span>
                            </>
                          )}
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="text-[11px] font-mono tabular-nums text-neutral-400">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => void onMarkRead(n.id, true)}
                              className="p-1 rounded hover:bg-neutral-200/60 dark:hover:bg-[#171C24] text-dpx-teal cursor-pointer"
                              title="Mark as read"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeleteNotification(n.id)}
                            className="p-1 rounded hover:bg-neutral-200/60 dark:hover:bg-[#171C24] text-neutral-400 hover:text-rose-500 cursor-pointer"
                            title="Dismiss"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-neutral-950 dark:text-white">
                          {n.title}
                        </div>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 leading-relaxed whitespace-pre-line">
                          {n.message}
                        </p>
                      </div>

                      {isTrade && !isLockedPremium && (n.entryZone || n.stopLoss || n.takeProfit) && (() => {
                        const notifIsCrypto = isCryptoTradeNotification(n);
                        const notifLev = normalizeLeverageLabel(n.leverage, "");
                        const notifAlloc = notifIsCrypto
                          ? formatCapitalAllocationLine(n.capitalAllocationPct, "")
                          : formatRiskAllocationLine(n.capitalAllocationPct, "");
                        const beText =
                          !notifIsCrypto && (n.breakevenRule || n.radarAnalysisSnapshot?.breakevenRule)
                            ? n.breakevenRule ||
                              n.radarAnalysisSnapshot?.breakevenRule ||
                              buildDefaultBreakevenRule(n.entryZone, n.takeProfit)
                            : "";
                        return (
                          <div className="rounded-md border border-dpx-border bg-dpx-bg overflow-hidden text-[11px] font-mono tabular-nums divide-y divide-dpx-border">
                            <div className="grid grid-cols-3 divide-x divide-dpx-border">
                              <div className="px-2.5 py-1.5">
                                <div className="text-[10px] font-sans text-neutral-500">
                                  {notifIsCrypto ? "Entry" : "Entry Point"}
                                </div>
                                <div className="text-neutral-900 dark:text-neutral-200 truncate">
                                  {n.entryZone
                                    ? formatEntryPointLabel(n.entryZone, notifIsCrypto)
                                    : "—"}
                                </div>
                              </div>
                              <div className="px-2.5 py-1.5">
                                <div className="text-[10px] font-sans text-neutral-500">Stop Loss</div>
                                <div className="text-rose-600 dark:text-rose-400 truncate">
                                  {n.stopLoss || "—"}
                                </div>
                              </div>
                              <div className="px-2.5 py-1.5">
                                <div className="text-[10px] font-sans text-neutral-500">
                                  TP{n.riskRewardRatio ? ` (${n.riskRewardRatio}R)` : ""}
                                </div>
                                <div className="text-emerald-600 dark:text-emerald-400 truncate">
                                  {n.takeProfit || "—"}
                                </div>
                              </div>
                            </div>
                            {notifIsCrypto ? (
                              (notifLev || notifAlloc) && (
                                <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] text-neutral-600 dark:text-neutral-400">
                                  {notifLev && (
                                    <span>
                                      Leverage:{" "}
                                      <strong className="text-neutral-900 dark:text-neutral-200">
                                        {notifLev}
                                      </strong>
                                    </span>
                                  )}
                                  {notifAlloc && <span className="font-sans">{notifAlloc}</span>}
                                </div>
                              )
                            ) : (
                              (beText || notifAlloc) && (
                                <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] text-neutral-600 dark:text-neutral-400">
                                  {beText && (
                                    <span className="truncate font-sans">
                                      BE:{" "}
                                      <strong className="text-[#0A7E74] dark:text-[#17C6B8]">
                                        {beText}
                                      </strong>
                                    </span>
                                  )}
                                  {notifAlloc && <span className="font-sans shrink-0">{notifAlloc}</span>}
                                </div>
                              )
                            )}
                          </div>
                        );
                      })()}

                      {n.aiReasoning && (
                        <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed line-clamp-2">
                          {n.aiReasoning}
                        </p>
                      )}

                      {/* Action Footer */}
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 pt-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-[10px] font-mono text-neutral-400 truncate max-w-[160px]">
                          {n.source || "DPX Platform"}
                        </span>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {isRadar ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleOpenRadarOverview(n, false)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-dpx-border text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-dpx-teal cursor-pointer"
                              >
                                <Compass className="w-3 h-3 text-dpx-teal" />
                                <span>Audit Setup</span>
                              </button>

                              {onPublishRadarSignal &&
                                !publishedId &&
                                (n.radarAnalysisSnapshot?.publicationEligibility?.canPublishApprovedSignal ??
                                  n.action !== "WAIT") && (
                                  <button
                                    type="button"
                                    disabled={publishingId === n.id}
                                    onClick={() =>
                                      void handleSendSignalFromRadar(
                                        n,
                                        "premium",
                                        undefined,
                                        "approved_signal"
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-dpx-teal text-black text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                  >
                                    {publishingId === n.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Send className="w-3 h-3" />
                                    )}
                                    <span>Send to Premium</span>
                                  </button>
                                )}

                              {publishedId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigateToNotification({
                                      ...n,
                                      targetTab: "signals",
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>View Signal</span>
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              {n.kind === "trade_exit_alert" &&
                                isAdmin &&
                                onClosePositionFromAlert &&
                                (n.targetContext?.signalId || n.targetContext?.journalEntryId) && (
                                  <button
                                    type="button"
                                    disabled={closingNotifId === n.id || closedExitIds[n.id]}
                                    onClick={() => {
                                      setActionError(null);
                                      setClosingNotifId(n.id);
                                      void onClosePositionFromAlert(n)
                                        .then(() => {
                                          setClosedExitIds((prev) => ({ ...prev, [n.id]: true }));
                                        })
                                        .catch((err) => {
                                          setActionError(err instanceof Error ? err.message : String(err));
                                        })
                                        .finally(() => setClosingNotifId(null));
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer disabled:opacity-60 ${
                                      closedExitIds[n.id]
                                        ? "border border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                                        : "bg-rose-600 text-white hover:bg-rose-500"
                                    }`}
                                  >
                                    {closingNotifId === n.id ? (
                                      <>
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                        <span>Closing...</span>
                                      </>
                                    ) : closedExitIds[n.id] ? (
                                      <>
                                        <Check className="w-3 h-3" />
                                        <span>Closed · AI Learned</span>
                                      </>
                                    ) : (
                                      <>
                                        <AlertTriangle className="w-3 h-3" />
                                        <span>Close &amp; Teach AI</span>
                                      </>
                                    )}
                                  </button>
                                )}

                              {(n.action === "BUY" || n.action === "SELL") &&
                                n.kind !== "outcome_update" &&
                                n.kind !== "trade_exit_alert" &&
                                !isLockedPremium && (
                                  <button
                                    type="button"
                                    disabled={loggedIds[n.id] || loggingId === n.id}
                                    onClick={() => void handleLog(n)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-dpx-border text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-dpx-teal disabled:opacity-60 cursor-pointer"
                                  >
                                    {loggedIds[n.id] ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-500" />
                                        <span>Logged</span>
                                      </>
                                    ) : loggingId === n.id ? (
                                      <>
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                        <span>Logging...</span>
                                      </>
                                    ) : (
                                      <>
                                        <BookmarkPlus className="w-3 h-3 text-dpx-teal" />
                                        <span>Log Trade</span>
                                      </>
                                    )}
                                  </button>
                                )}

                              <button
                                type="button"
                                onClick={() => {
                                  if (!n.isRead) void onMarkRead(n.id, true);
                                  onNavigateToNotification(n);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-dpx-border hover:border-dpx-teal text-neutral-800 dark:text-neutral-200 text-[11px] font-semibold cursor-pointer"
                              >
                                <span>{meta.ctaLabel}</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
