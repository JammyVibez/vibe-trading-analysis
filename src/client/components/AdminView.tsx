import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
  Wallet,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { AdminOverviewData, AdminUserSummary, UserProfile, UserRole } from "../types";

interface AdminViewProps {
  currentUser: UserProfile;
  onCurrentUserRoleSync?: (user: UserProfile) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ currentUser, onCurrentUserRoleSync }) => {
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "member">("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup<AdminOverviewData & { detail?: string }>(
        "/api/admin/overview"
      );
      if (!ok || !data?.users) {
        throw new Error(data?.detail || "Could not load admin workspace overview.");
      }
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadOverview(false);
  }, []);

  const handleSetRole = async (target: AdminUserSummary, nextRole: UserRole) => {
    setBusyUserId(target.id);
    setError(null);
    setNotice(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup<{
        user?: UserProfile;
        overview?: AdminOverviewData;
        detail?: string;
      }>(`/api/admin/users/${encodeURIComponent(target.id)}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      if (!ok || !data?.overview) {
        throw new Error(data?.detail || "Failed to update user role.");
      }
      setOverview(data.overview);
      if (data.user && data.user.id === currentUser.id) {
        onCurrentUserRoleSync?.(data.user);
      }
      setNotice(
        nextRole === "admin"
          ? `${target.displayName} (@${target.handle}) has been granted Admin privileges.`
          : `${target.displayName} (@${target.handle}) has been changed to Member.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const users = overview?.users ?? [];
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q)
      );
    });
  }, [overview, search, roleFilter]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-neutral-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
        Loading DPX Admin Governance Console...
      </div>
    );
  }

  const stats = overview?.stats;

  return (
    <div className="space-y-6 text-xs">
      {/* Header */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            DPX Role Governance &amp; Workspace Oversight
          </div>
          <h1 className="text-xl font-display font-bold text-neutral-950 dark:text-white">
            Admin Console
          </h1>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-2xl">
            The first trader to register is automatically promoted to Admin. Admins can grant or revoke Admin access for any registered trader while ensuring at least one Admin always remains.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview(true)}
          disabled={refreshing}
          className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-semibold text-neutral-900 dark:text-neutral-100 hover:border-emerald-500 transition cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-emerald-500" : ""}`} />
          Refresh Directory
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Grid */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
              <span>Registered Traders</span>
              <Users className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-display font-bold tabular-nums text-neutral-950 dark:text-white">
              {stats.totalUsers}
            </div>
            <div className="text-[11px] text-neutral-500">
              {stats.onboardedCount} onboarded · {stats.totalUsers - stats.onboardedCount} pending
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
              <span>Role Distribution</span>
              <Crown className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-display font-bold tabular-nums text-neutral-950 dark:text-white">
              {stats.adminCount} <span className="text-sm font-normal text-neutral-500">Admin</span>
            </div>
            <div className="text-[11px] text-neutral-500">
              {stats.memberCount} standard member{stats.memberCount === 1 ? "" : "s"}
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
              <span>Total Paper Capital</span>
              <Wallet className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums text-neutral-950 dark:text-white">
              ${stats.totalCapitalManagedUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-neutral-500">
              {stats.totalJournalTrades} journal trades · {stats.totalChatSessions} sessions
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
              <span>Autonomous Radars</span>
              <Radar className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-display font-bold tabular-nums text-neutral-950 dark:text-white">
              {stats.activeRadars}
            </div>
            <div className="text-[11px] text-neutral-500">
              Active 10–15m 80%+ signal scanners
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] overflow-hidden">
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trader by name, @handle, or email..."
              className="w-full min-h-[38px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black pl-9 pr-3 py-1.5 text-xs text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 p-0.5 bg-neutral-100 dark:bg-black">
            {(["all", "admin", "member"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRoleFilter(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition cursor-pointer ${
                  roleFilter === tab
                    ? "bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-xs"
                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200"
                }`}
              >
                {tab === "all" ? "All Users" : `${tab}s`}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
          {filteredUsers.map((u, idx) => {
            const isSelf = u.id === currentUser.id;
            const isLastAdmin = u.role === "admin" && (stats?.adminCount ?? 1) <= 1;
            const busy = busyUserId === u.id;
            return (
              <div key={u.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {u.avatarUrl ? (
                      <img
                        src={u.avatarUrl}
                        alt={u.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0 border border-neutral-700"
                      />
                    ) : (
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                        style={{ backgroundColor: u.avatarColor || "#10b981" }}
                      >
                        {u.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-neutral-950 dark:text-white truncate flex items-center gap-1.5">
                        {u.displayName}
                        {idx === 0 && (
                          <span className="text-[10px] font-mono text-emerald-500">#1</span>
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-500 truncate">
                        @{u.handle} · {u.email}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold uppercase ${
                      u.role === "admin"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                        : "bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800"
                    }`}
                  >
                    {u.role}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                  <div>
                    <div className="text-neutral-400">Wallet</div>
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                      ${u.walletBalanceUsd.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Trades</div>
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                      {u.journalCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Auth</div>
                    <div className="uppercase">{u.authProvider}</div>
                  </div>
                </div>

                <div className="flex justify-end">
                  {u.role === "member" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSetRole(u, "admin")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
                      Make Admin
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || isSelf || isLastAdmin}
                      onClick={() => void handleSetRole(u, "member")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-rose-500 hover:text-rose-500 font-semibold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserMinus className="w-3.5 h-3.5" />}
                      {isSelf ? "You (Admin)" : isLastAdmin ? "Primary Admin" : "Revoke Admin"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                <th className="py-3 px-4">Trader</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Auth / Status</th>
                <th className="py-3 px-3 text-right">Wallet</th>
                <th className="py-3 px-3 text-right">Net PnL</th>
                <th className="py-3 px-3 text-right">Activity</th>
                <th className="py-3 px-3">Joined</th>
                <th className="py-3 px-4 text-right">Governance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredUsers.map((u, idx) => {
                const isSelf = u.id === currentUser.id;
                const isLastAdmin = u.role === "admin" && (stats?.adminCount ?? 1) <= 1;
                const busy = busyUserId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {u.avatarUrl ? (
                          <img
                            src={u.avatarUrl}
                            alt={u.displayName}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover shrink-0 border border-neutral-700"
                          />
                        ) : (
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                            style={{ backgroundColor: u.avatarColor || "#10b981" }}
                          >
                            {u.displayName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-neutral-950 dark:text-white flex items-center gap-1.5">
                            <span>{u.displayName}</span>
                            {isSelf && (
                              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                                (You)
                              </span>
                            )}
                            {idx === 0 && roleFilter === "all" && !search && (
                              <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                                First Signup
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            @{u.handle} · {u.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold uppercase ${
                          u.role === "admin"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                            : "bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800"
                        }`}
                      >
                        {u.role === "admin" ? <Crown className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                      <div className="capitalize font-medium">{u.authProvider}</div>
                      <div className="text-[11px] text-neutral-500">
                        {u.onboardingCompleted ? `${u.tradingStyle} · ${u.preferredPlatform}` : "Onboarding pending"}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-neutral-950 dark:text-white whitespace-nowrap">
                      ${u.walletBalanceUsd.toFixed(2)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        u.netPnlUsd >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {u.netPnlUsd >= 0 ? "+" : ""}${u.netPnlUsd.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                      {u.journalCount} trades · {u.sessionCount} chats
                    </td>
                    <td className="py-3 px-3 text-neutral-500 font-mono text-[11px] whitespace-nowrap">
                      {u.createdAt.slice(0, 10)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {u.role === "member" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSetRole(u, "admin")}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition cursor-pointer disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                          Make Admin
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || isSelf || isLastAdmin}
                          onClick={() => void handleSetRole(u, "member")}
                          title={
                            isSelf
                              ? "You cannot revoke your own admin access while signed in"
                              : isLastAdmin
                                ? "At least one admin must remain"
                                : "Revoke Admin privileges"
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-rose-500 hover:text-rose-500 font-semibold text-xs transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UserMinus className="w-3.5 h-3.5" />
                          )}
                          {isSelf ? "Active Admin" : isLastAdmin ? "Protected" : "Revoke Admin"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-neutral-500">
                    No registered traders match your current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
