import React, { useMemo, useState } from "react";
import {
  Bell,
  BellRing,
  BookmarkPlus,
  Check,
  CheckCheck,
  Clock,
  Compass,
  Loader2,
  Mail,
  Radar,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  AutoAlertPreferences,
  RadarScanSummary,
  RadarStatusSnapshot,
  TradeNotification,
} from "../types";

interface NotificationCenterProps {
  open: boolean;
  notifications: TradeNotification[];
  unreadCount: number;
  preferences: AutoAlertPreferences | null;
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
  onInspectChart: (symbol: string, timeframe: string) => void;
  onLogAlertToJournal: (notif: TradeNotification) => Promise<void>;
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

export const NotificationToast: React.FC<{
  notification: TradeNotification | null;
  onDismiss: () => void;
  onInspect: (symbol: string, timeframe: string) => void;
}> = ({ notification, onDismiss, onInspect }) => {
  if (!notification) return null;

  const isBull = notification.bias === "Bullish" || notification.action === "BUY";
  const isBear = notification.bias === "Bearish" || notification.action === "SELL";

  return (
    <div className="fixed top-16 sm:top-auto sm:bottom-4 right-3 sm:right-4 z-50 w-[min(390px,calc(100vw-1.5rem))] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] shadow-2xl p-4 space-y-2.5 animate-in fade-in slide-in-from-bottom-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              isBull
                ? "bg-emerald-500/15 text-emerald-500"
                : isBear
                  ? "bg-rose-500/15 text-rose-500"
                  : "bg-neutral-500/15 text-neutral-400"
            }`}
          >
            {isBull ? (
              <TrendingUp className="w-4 h-4" />
            ) : isBear ? (
              <TrendingDown className="w-4 h-4" />
            ) : (
              <BellRing className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-mono">
              <span
                className={`font-bold ${
                  isBull
                    ? "text-emerald-600 dark:text-emerald-400"
                    : isBear
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-neutral-600 dark:text-neutral-400"
                }`}
              >
                {notification.bias.toUpperCase()} · {notification.action}
              </span>
              <span className="text-neutral-400">·</span>
              <span className="font-semibold text-neutral-900 dark:text-white">
                {notification.symbol} {notification.timeframe.toUpperCase()}
              </span>
            </div>
            <div className="text-xs font-semibold text-neutral-950 dark:text-white truncate">
              {notification.title}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg text-neutral-400 hover:text-neutral-800 dark:hover:text-white cursor-pointer"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed line-clamp-2">
        {notification.message}
      </p>

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] font-mono text-neutral-500">
          {notification.confidenceScore}% confidence
        </span>
        <button
          type="button"
          onClick={() => {
            onInspect(notification.symbol, notification.timeframe);
            onDismiss();
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black text-xs font-semibold hover:opacity-90 cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5" />
          Inspect Chart
        </button>
      </div>
    </div>
  );
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  open,
  notifications,
  unreadCount,
  preferences,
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
  onInspectChart,
  onLogAlertToJournal,
}) => {
  const [filter, setFilter] = useState<"all" | "unread" | "signals" | "outcomes">("all");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [browserPermission, setBrowserPermission] = useState<string>(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === "unread") return !n.isRead;
      if (filter === "signals") return n.kind === "trade_signal" || n.kind === "market_opportunity";
      if (filter === "outcomes") return n.kind === "outcome_update";
      return true;
    });
  }, [notifications, filter]);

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
    if (!preferences) return;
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

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="flex-1 bg-black/60 backdrop-blur-[1px]" onClick={onClose} />

      <aside className="w-full max-w-lg bg-white dark:bg-[#050505] border-l border-neutral-200 dark:border-neutral-800 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <Radar className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-display font-bold text-neutral-950 dark:text-white truncate">
                  AI Trade Radar &amp; Alerts
                </h2>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md text-[11px] font-mono font-bold bg-emerald-500 text-black tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                {preferences?.enabled
                  ? `Autonomous live chart scan every ${preferences.intervalMinutes} min`
                  : "Autonomous AI Radar paused"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className={`min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                settingsOpen
                  ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              }`}
              title="Radar schedule & alert settings"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Radar Setup</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
              aria-label="Close notifications"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Autonomous Scan Banner & Manual Trigger */}
        <div className="px-4 sm:px-5 py-3 border-b border-neutral-200 dark:border-neutral-900 bg-neutral-50 dark:bg-[#0E1014] flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-0.5 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
              <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">
                {scanning
                  ? "AI is scanning live Binance, Yahoo, OANDA & Finnhub charts..."
                  : lastScanSummary?.headline ||
                    radarStatus?.lastHeadline ||
                    "Checks Crypto, Forex & Stocks on live bars every 12m"}
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono text-neutral-500">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Last: {radarStatus?.lastScanAt ? formatRelativeTime(radarStatus.lastScanAt) : "Pending"}
              </span>
              {preferences?.enabled && radarStatus?.nextScanAt && (
                <span>Next: {new Date(radarStatus.nextScanAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={scanning}
            onClick={() => void onScanNow()}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {scanning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Scanning...
              </>
            ) : (
              <>
                <Radar className="w-3.5 h-3.5" />
                Scan Live Now
              </>
            )}
          </button>
        </div>

        {/* Collapsible Autonomous AI Radar Preferences */}
        {settingsOpen && preferences && (
          <div className="px-4 sm:px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-100/70 dark:bg-black space-y-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-neutral-950 dark:text-white">
                  Autonomous AI Market Radar
                </div>
                <div className="text-[11px] text-neutral-500">
                  AI inspects live charts on schedule and alerts you when strong setups form
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onUpdatePreferences({ enabled: !preferences.enabled })}
                className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition cursor-pointer shrink-0 ${
                  preferences.enabled
                    ? "bg-emerald-500 text-black"
                    : "bg-neutral-300 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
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
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "border-neutral-300 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400"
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
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "border-neutral-300 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400"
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
                {["Crypto", "Forex", "Stocks"].map((m) => {
                  const active = preferences.markets.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleMarket(m)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                        active
                          ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-neutral-300 dark:border-neutral-800 text-neutral-500"
                      }`}
                    >
                      {active ? "✓ " : ""}
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-200 dark:border-neutral-800">
              {browserPermission !== "granted" ? (
                <button
                  type="button"
                  onClick={() => void requestBrowserPush()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 hover:bg-white dark:hover:bg-neutral-900 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5 text-emerald-500" />
                  Enable Browser Desktop Alerts
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                  <Check className="w-3.5 h-3.5" />
                  Desktop Push Enabled
                </span>
              )}

              <button
                type="button"
                onClick={() =>
                  void onUpdatePreferences({ emailAlertsEnabled: !preferences.emailAlertsEnabled })
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                  preferences.emailAlertsEnabled
                    ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "border-neutral-300 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400"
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
            </div>
          </div>
        )}

        {/* Filter & Bulk Actions Bar */}
        <div className="px-5 py-2.5 border-b border-neutral-200 dark:border-neutral-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: "all", label: "All" },
                { id: "unread", label: `Unread (${unreadCount})` },
                { id: "signals", label: "AI Signals" },
                { id: "outcomes", label: "TP/SL" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                  filter === tab.id
                    ? "bg-neutral-950 text-white dark:bg-neutral-800 dark:text-emerald-400"
                    : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkAllRead()}
                className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark read
              </button>
            )}
            {notifications.length > 0 && (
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

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredNotifications.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-center">
                <Bell className="w-5 h-5 text-neutral-400" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                  {filter === "unread" ? "All caught up" : "No notifications yet"}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-xs leading-relaxed">
                  DPX AI Market Radar scans live Crypto, Forex, and Stock charts automatically every{" "}
                  {preferences?.intervalMinutes ?? 12} minutes. Click &ldquo;Scan Live Now&rdquo; to
                  check markets immediately.
                </p>
              </div>
            </div>
          ) : (
            filteredNotifications.map((n) => {
              const isBull = n.bias === "Bullish" || n.action === "BUY";
              const isBear = n.bias === "Bearish" || n.action === "SELL";

              return (
                <div
                  key={n.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                    n.isRead
                      ? "border-neutral-200 dark:border-neutral-800/80 bg-white dark:bg-[#0E1014]/70 opacity-85"
                      : "border-emerald-500/40 dark:border-emerald-500/35 bg-white dark:bg-[#0E1014] shadow-xs"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold ${
                          isBull
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : isBear
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                              : "bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
                        }`}
                      >
                        {isBull ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : isBear ? (
                          <TrendingDown className="w-3 h-3" />
                        ) : null}
                        {n.bias.toUpperCase()} · {n.action}
                      </span>

                      <span className="font-mono text-xs font-bold text-neutral-950 dark:text-white">
                        {n.symbol} · {n.timeframe.toUpperCase()}
                      </span>

                      <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                        {n.confidenceScore}%
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-neutral-400">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => void onMarkRead(n.id, true)}
                          className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-900 text-emerald-500 cursor-pointer"
                          title="Mark as read"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onDeleteNotification(n.id)}
                        className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-900 text-neutral-400 hover:text-rose-500 cursor-pointer"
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
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 leading-relaxed">
                      {n.message}
                    </p>
                  </div>

                  {(n.entryZone || n.stopLoss || n.takeProfit) && (
                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-2.5 py-2 text-[11px] font-mono">
                      <div>
                        <div className="text-[10px] text-neutral-500">ENTRY</div>
                        <div className="text-neutral-900 dark:text-neutral-200 truncate">
                          {n.entryZone || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-neutral-500">STOP LOSS</div>
                        <div className="text-rose-600 dark:text-rose-400 truncate">
                          {n.stopLoss || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-neutral-500">
                          TARGET{n.riskRewardRatio ? ` (${n.riskRewardRatio}R)` : ""}
                        </div>
                        <div className="text-emerald-600 dark:text-emerald-400 truncate">
                          {n.takeProfit || "—"}
                        </div>
                      </div>
                    </div>
                  )}

                  {n.aiReasoning && (
                    <div className="text-[11px] text-neutral-600 dark:text-neutral-400 bg-neutral-100/80 dark:bg-neutral-900/60 rounded-lg px-2.5 py-2 leading-relaxed">
                      {n.aiReasoning}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] font-mono text-neutral-400 truncate max-w-[180px]">
                      {n.source || "DPX Live Engine"}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {(n.action === "BUY" || n.action === "SELL") &&
                        n.kind !== "outcome_update" && (
                          <button
                            type="button"
                            disabled={loggedIds[n.id] || loggingId === n.id}
                            onClick={() => void handleLog(n)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-300 dark:border-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-60 cursor-pointer"
                          >
                            {loggedIds[n.id] ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" />
                                Logged
                              </>
                            ) : loggingId === n.id ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                Logging...
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="w-3 h-3 text-emerald-500" />
                                Log Trade
                              </>
                            )}
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!n.isRead) void onMarkRead(n.id, true);
                          onInspectChart(n.symbol, n.timeframe);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-neutral-950 dark:bg-emerald-500/15 dark:border dark:border-emerald-500/30 text-white dark:text-emerald-300 text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                      >
                        <Compass className="w-3 h-3" />
                        Inspect Chart
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
