import React, { useMemo, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  Loader2,
  LogOut,
  Search,
  ShieldCheck,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import {
  LiveReadinessReport,
  PaperWalletState,
  UserProfile,
} from "../types";

interface ProfilePortfolioViewProps {
  user: UserProfile;
  wallet: PaperWalletState | null;
  liveReadiness: LiveReadinessReport | null;
  onUserUpdated: (user: UserProfile) => void;
  onWalletUpdated: (
    wallet?: PaperWalletState | null,
    liveReadiness?: LiveReadinessReport | null
  ) => Promise<void> | void;
  onWorkspaceImported: () => Promise<void>;
  onLogout: () => void;
}

const CAPITAL_PRESETS = [15, 50, 100, 500, 1000, 10000];
const MARKET_CHOICES = ["Crypto", "Forex", "Indices", "Commodities", "Bonds", "Gold", "US Stocks"];

export const ProfilePortfolioView: React.FC<ProfilePortfolioViewProps> = ({
  user,
  wallet,
  liveReadiness,
  onUserUpdated,
  onWalletUpdated,
  onWorkspaceImported,
  onLogout,
}) => {
  const [editingProfile, setEditingProfile] = useState(false);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [handle, setHandle] = useState(user.handle);
  const [bio, setBio] = useState(user.bio);
  const [experienceLevel, setExperienceLevel] = useState(user.experienceLevel);
  const [tradingStyle, setTradingStyle] = useState(user.tradingStyle);
  const [preferredPlatform, setPreferredPlatform] = useState(user.preferredPlatform);
  const [preferredAnalysisMode, setPreferredAnalysisMode] = useState(user.preferredAnalysisMode);
  const [preferredMarkets, setPreferredMarkets] = useState<string[]>(user.preferredMarkets);
  const [defaultRiskPct, setDefaultRiskPct] = useState<string>(String(user.defaultRiskPct));
  const [savingProfile, setSavingProfile] = useState(false);

  const [walletTab, setWalletTab] = useState<"reset" | "deposit" | "withdraw" | "pnl">("reset");
  const [amountInput, setAmountInput] = useState("15");
  const [pnlKind, setPnlKind] = useState<"profit" | "loss">("profit");
  const [pnlSymbol, setPnlSymbol] = useState("BTCUSDT");
  const [pnlNote, setPnlNote] = useState("");
  const [walletBusy, setWalletBusy] = useState(false);

  const [ledgerFilter, setLedgerFilter] = useState<"all" | "pnl" | "transfers" | "resets">("all");
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const balance = wallet?.balance ?? user.startingCapitalUsd;
  const starting = wallet?.startingBalance ?? user.startingCapitalUsd;
  const netPnl = wallet?.netPnlUsd ?? 0;
  const netReturn = wallet?.netReturnPct ?? 0;
  const maxRiskUsd = Number(((balance * user.defaultRiskPct) / 100).toFixed(2));
  const hasPassword = user.hasPassword !== false;

  const previewAmount = Number(amountInput);
  const previewCapitalAfter =
    walletTab === "reset"
      ? previewAmount > 0
        ? previewAmount
        : balance
      : walletTab === "deposit"
        ? balance + (previewAmount > 0 ? previewAmount : 0)
        : walletTab === "withdraw"
          ? Math.max(0, balance - (previewAmount > 0 ? previewAmount : 0))
          : balance + (pnlKind === "profit" ? 1 : -1) * (previewAmount > 0 ? previewAmount : 0);
  const previewRiskAfter = Number(((previewCapitalAfter * user.defaultRiskPct) / 100).toFixed(2));

  // Build chronological equity trajectory with hover metadata
  const equitySeries = useMemo(() => {
    const txs = [...(wallet?.transactions ?? [])].reverse();
    if (txs.length === 0) {
      return [
        {
          label: "Initial",
          val: starting,
          type: "Starting Capital",
          delta: 0,
          symbol: "",
        },
        {
          label: "Current",
          val: balance,
          type: "Active Equity",
          delta: Number((balance - starting).toFixed(2)),
          symbol: "",
        },
      ];
    }
    const pts = [
      {
        label: txs[0].createdAt.slice(0, 10),
        val: txs[0].balanceBefore,
        type: "Opening Balance",
        delta: 0,
        symbol: "",
      },
    ];
    for (const t of txs) {
      pts.push({
        label: t.createdAt.slice(0, 10),
        val: t.balanceAfter,
        type: t.type.toUpperCase(),
        delta: t.amountUsd,
        symbol: t.symbol || "",
      });
    }
    return pts;
  }, [wallet?.transactions, starting, balance]);

  const chart = useMemo(() => {
    const W = 680;
    const H = 220;
    const padL = 12;
    const padR = 70;
    const padT = 16;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const vals = [...equitySeries.map((p) => p.val), starting];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || Math.max(1, max * 0.12);
    const yMin = Math.max(0, min - span * 0.1);
    const yMax = max + span * 0.1;
    const ySpan = Math.max(1e-6, yMax - yMin);

    const toX = (idx: number) =>
      equitySeries.length === 1
        ? padL + plotW / 2
        : padL + (idx / (equitySeries.length - 1)) * plotW;
    const toY = (v: number) => padT + ((yMax - v) / ySpan) * plotH;

    const coords = equitySeries.map((p, idx) => ({
      x: toX(idx),
      y: toY(p.val),
      ...p,
    }));
    const line = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
    const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${padT + plotH} L ${coords[0].x.toFixed(1)} ${padT + plotH} Z`;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * ySpan);
    const baselineY = toY(starting);

    return { W, H, padL, padR, padT, padB, plotW, plotH, coords, line, area, ticks, baselineY, toY };
  }, [equitySeries, starting]);

  const activePoint =
    hoverIdx !== null && chart.coords[hoverIdx]
      ? chart.coords[hoverIdx]
      : chart.coords[chart.coords.length - 1];

  const filteredTransactions = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return (wallet?.transactions ?? []).filter((tx) => {
      if (ledgerFilter === "pnl" && tx.type !== "profit" && tx.type !== "loss") return false;
      if (ledgerFilter === "transfers" && tx.type !== "deposit" && tx.type !== "withdrawal") return false;
      if (ledgerFilter === "resets" && tx.type !== "reset" && tx.type !== "adjustment") return false;
      if (q) {
        const hay = `${tx.type} ${tx.symbol || ""} ${tx.note} ${tx.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [wallet?.transactions, ledgerFilter, ledgerSearch]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setBanner(null);
    try {
      const riskNum = Number(defaultRiskPct);
      const { ok, data } = await fetchJsonWithWarmup<{ user: UserProfile; detail?: string }>(
        "/api/profile",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName,
            handle,
            bio,
            experienceLevel,
            tradingStyle,
            preferredPlatform,
            preferredAnalysisMode,
            preferredMarkets,
            defaultRiskPct: Number.isFinite(riskNum) ? riskNum : user.defaultRiskPct,
          }),
        }
      );
      if (!ok) throw new Error(data.detail || "Could not update profile.");
      onUserUpdated(data.user);
      setEditingProfile(false);
      setBanner({ kind: "ok", text: "Trader profile & AI risk rules updated." });
    } catch (err) {
      setBanner({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleWalletSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      setBanner({ kind: "err", text: "Enter a positive dollar amount." });
      return;
    }
    if (walletTab === "reset" && amt < 15) {
      setBanner({ kind: "err", text: "Minimum starting wallet capital is $15.00." });
      return;
    }

    setWalletBusy(true);
    setBanner(null);
    try {
      if (walletTab === "pnl") {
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
        if (!ok) throw new Error(data.detail || "Could not record P&L.");
        await onWalletUpdated(data.wallet, data.liveReadiness);
        setBanner({
          kind: "ok",
          text: `Recorded ${pnlKind === "profit" ? "+" : "-"}$${amt.toFixed(2)} (${pnlSymbol || "Portfolio"}).`,
        });
        setPnlNote("");
      } else {
        const { ok, data } = await fetchJsonWithWarmup("/api/wallet/balance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: walletTab,
            amountUsd: amt,
          }),
        });
        if (!ok) throw new Error(data.detail || "Could not update wallet balance.");
        await onWalletUpdated(data.wallet, data.liveReadiness);
        if (walletTab === "reset") {
          onUserUpdated({ ...user, startingCapitalUsd: amt });
        }
        setBanner({
          kind: "ok",
          text:
            walletTab === "reset"
              ? `Starting capital calibrated to $${amt.toFixed(2)}. AI signals will now size for $${amt.toFixed(2)}.`
              : walletTab === "deposit"
                ? `Deposited $${amt.toFixed(2)} into your portfolio.`
                : `Withdrew $${amt.toFixed(2)} from your portfolio.`,
        });
      }
    } catch (err) {
      setBanner({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setWalletBusy(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordBusy(true);
    setBanner(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup<{
        updated?: boolean;
        user?: UserProfile;
        detail?: string;
      }>("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: hasPassword ? currentPassword : "",
          newPassword,
        }),
      });
      if (!ok) throw new Error(data.detail || "Password update failed.");
      if (data.user) {
        onUserUpdated(data.user);
      }
      setCurrentPassword("");
      setNewPassword("");
      setBanner({
        kind: "ok",
        text: hasPassword
          ? "Password updated securely."
          : "Local password created. You can now sign in with Google or email/password.",
      });
    } catch (err) {
      setBanner({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/state/export");
      if (!ok) throw new Error("Export failed.");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dpx_${user.handle}_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBanner({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleImportBackup = async (file: File) => {
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const { ok, data } = await fetchJsonWithWarmup("/api/state/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      if (!ok) throw new Error(data.detail || "Import failed.");
      await onWorkspaceImported();
      setBanner({ kind: "ok", text: "Personal workspace backup imported into Convex." });
    } catch (err) {
      setBanner({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const initials = user.displayName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="max-w-7xl mx-auto space-y-6 py-2">
      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.kind === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Editorial Trader Header */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4 sm:gap-5">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-2xl object-cover border border-neutral-200 dark:border-neutral-800 shrink-0"
              />
            ) : (
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-xl font-display font-bold text-black shrink-0"
                style={{ backgroundColor: user.avatarColor || "#10B981" }}
              >
                {initials || "DP"}
              </div>
            )}

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-neutral-950 dark:text-white">
                  {user.displayName}
                </h1>
                <span className="text-xs font-mono text-neutral-500">@{user.handle}</span>
                <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                  {user.authProvider === "both"
                    ? "Google + Password"
                    : user.authProvider === "google"
                      ? "Google Verified"
                      : "Email & Password"}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
                {user.bio}
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 font-mono tabular-nums">
                <span>{user.experienceLevel}</span>
                <span>·</span>
                <span>{user.tradingStyle}</span>
                <span>·</span>
                <span>{user.preferredPlatform}</span>
                <span>·</span>
                <span className="text-neutral-700 dark:text-neutral-300 font-sans">
                  {user.preferredMarkets.join(", ")}
                </span>
                <span>·</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {user.defaultRiskPct}% risk/trade
                </span>
                <span>·</span>
                <span>Member since {user.createdAt.slice(0, 10)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setEditingProfile((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-900 dark:text-white hover:border-emerald-500 transition cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editingProfile ? "Close Editor" : "Edit Preferences"}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-rose-500 hover:border-rose-500/40 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Inline Profile Editor */}
        {editingProfile && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-6 pt-6 border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs"
          >
            <div>
              <label className="block text-neutral-500 mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-neutral-500 mb-1">Handle</label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 font-mono text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-neutral-500 mb-1">Default Risk Per Trade (%)</label>
              <input
                type="number"
                min={0.1}
                max={10}
                step={0.1}
                value={defaultRiskPct}
                onChange={(e) => setDefaultRiskPct(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 font-mono text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-neutral-500 mb-1">Trader Bio</label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-neutral-500 mb-1">Experience</label>
              <select
                value={experienceLevel}
                onChange={(e) =>
                  setExperienceLevel(e.target.value as UserProfile["experienceLevel"])
                }
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Systematic">Systematic</option>
              </select>
            </div>
            <div>
              <label className="block text-neutral-500 mb-1">Trading Style</label>
              <select
                value={tradingStyle}
                onChange={(e) => setTradingStyle(e.target.value as UserProfile["tradingStyle"])}
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white"
              >
                <option value="Scalp">Scalp</option>
                <option value="Intraday">Intraday</option>
                <option value="Swing">Swing</option>
                <option value="Position">Position</option>
              </select>
            </div>
            <div>
              <label className="block text-neutral-500 mb-1">Primary Execution Venue</label>
              <select
                value={preferredPlatform}
                onChange={(e) =>
                  setPreferredPlatform(e.target.value as UserProfile["preferredPlatform"])
                }
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white"
              >
                <option value="TradingView">TradingView</option>
                <option value="Bybit">Bybit</option>
                <option value="Binance">Binance</option>
                <option value="Exness">Exness</option>
                <option value="MetaTrader">MetaTrader</option>
              </select>
            </div>

            <div>
              <label className="block text-neutral-500 mb-1">Default Signal Lens</label>
              <select
                value={preferredAnalysisMode}
                onChange={(e) =>
                  setPreferredAnalysisMode(e.target.value as UserProfile["preferredAnalysisMode"])
                }
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white"
              >
                <option value="ict_smc">ICT + SMC Unified</option>
                <option value="ict_only">ICT Only</option>
                <option value="smc_only">SMC Only</option>
                <option value="traditional">Traditional TA</option>
                <option value="all_combined">All Combined</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-neutral-500 mb-1">Focus Markets</label>
              <div className="flex flex-wrap gap-1.5">
                {MARKET_CHOICES.map((m) => {
                  const active = preferredMarkets.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setPreferredMarkets((prev) =>
                          prev.includes(m)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== m)
                              : prev
                            : [...prev, m]
                        )
                      }
                      className={`inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                        active
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-neutral-300 dark:border-neutral-800 text-neutral-500"
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save Preferences
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Single Hairline-Divided KPI Strip (Anti-Slop Dashboard Architecture) */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-200 dark:bg-neutral-800 grid grid-cols-2 lg:grid-cols-5 gap-px overflow-hidden tabular-nums">
        <div className="p-4 sm:p-5 bg-white dark:bg-[#0E1014]">
          <div className="text-[11px] text-neutral-500 uppercase tracking-wider">Wallet Equity</div>
          <div className="text-xl sm:text-2xl font-mono font-bold text-neutral-950 dark:text-white mt-1.5">
            ${balance.toFixed(2)}
          </div>
          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            {user.defaultRiskPct}% cap = ${maxRiskUsd.toFixed(2)}/trade
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-white dark:bg-[#0E1014]">
          <div className="text-[11px] text-neutral-500 uppercase tracking-wider">Starting Base</div>
          <div className="text-xl sm:text-2xl font-mono font-bold text-neutral-950 dark:text-white mt-1.5">
            ${starting.toFixed(2)}
          </div>
          <div className="text-[11px] font-mono text-neutral-500 mt-1">
            Peak ${wallet?.peakBalance.toFixed(2) ?? starting.toFixed(2)}
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-white dark:bg-[#0E1014]">
          <div className="text-[11px] text-neutral-500 uppercase tracking-wider">Net Realized P&amp;L</div>
          <div
            className={`text-xl sm:text-2xl font-mono font-bold mt-1.5 flex items-center gap-1 ${
              netPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
            }`}
          >
            {netPnl >= 0 ? <ArrowUpRight className="w-5 h-5" /> : <ArrowDownRight className="w-5 h-5" />}
            {netPnl >= 0 ? "+" : "-"}${Math.abs(netPnl).toFixed(2)}
          </div>
          <div className="text-[11px] font-mono text-neutral-500 mt-1">
            Return {netReturn >= 0 ? "+" : ""}
            {netReturn}%
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-white dark:bg-[#0E1014]">
          <div className="text-[11px] text-neutral-500 uppercase tracking-wider">Profit Factor</div>
          <div className="text-xl sm:text-2xl font-mono font-bold text-neutral-950 dark:text-white mt-1.5">
            {wallet?.profitFactor === 99
              ? "∞"
              : wallet?.profitFactor !== null && wallet?.profitFactor !== undefined
                ? wallet.profitFactor.toFixed(2)
                : "—"}
          </div>
          <div className="text-[11px] font-mono text-neutral-500 mt-1">
            Max DD {wallet?.maxDrawdownPct ?? 0}% · {wallet?.tradeCount ?? 0} trades
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 p-4 sm:p-5 bg-white dark:bg-[#0E1014]">
          <div className="text-[11px] text-neutral-500 uppercase tracking-wider">Live Readiness</div>
          <div className="text-xl sm:text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1.5">
            {liveReadiness?.score ?? 0}/100
          </div>
          <div className="text-[11px] font-mono text-neutral-500 mt-1">
            {liveReadiness?.verdict.replace(/_/g, " ") ?? "CALIBRATING"}
          </div>
        </div>
      </section>

      {/* Main Split: Interactive Equity Curve (7 Cols) + Wallet Capital Manager (5 Cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
                Portfolio Equity Curve
              </h2>
              <div className="text-[11px] font-mono text-neutral-500 tabular-nums mt-0.5">
                {activePoint.type}
                {activePoint.symbol ? ` · ${activePoint.symbol}` : ""} ·{" "}
                <strong className="text-neutral-950 dark:text-white">
                  ${activePoint.val.toFixed(2)}
                </strong>
                {activePoint.delta !== 0 && (
                  <span
                    className={
                      activePoint.delta >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-500"
                    }
                  >
                    {" "}
                    ({activePoint.delta >= 0 ? "+" : "-"}${Math.abs(activePoint.delta).toFixed(2)})
                  </span>
                )}
              </div>
            </div>
            <span className="text-[11px] font-mono text-neutral-500 tabular-nums">
              {activePoint.label} · {equitySeries.length} checkpoints
            </span>
          </div>

          <svg
            viewBox={`0 0 ${chart.W} ${chart.H}`}
            className="w-full h-auto select-none overflow-visible"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * chart.W;
              const idx = Math.round(((relX - chart.padL) / chart.plotW) * (chart.coords.length - 1));
              if (idx >= 0 && idx < chart.coords.length) setHoverIdx(idx);
            }}
          >
            <defs>
              <linearGradient id="dpxEqCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={netPnl >= 0 ? "#10B981" : "#F43F5E"} stopOpacity="0.24" />
                <stop offset="100%" stopColor={netPnl >= 0 ? "#10B981" : "#F43F5E"} stopOpacity="0" />
              </linearGradient>
            </defs>

            {chart.ticks.map((t, i) => {
              const y = chart.toY(t);
              return (
                <g key={i}>
                  <line
                    x1={chart.padL}
                    x2={chart.W - chart.padR}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    className="text-neutral-200 dark:text-neutral-900"
                  />
                  <text
                    x={chart.W - chart.padR + 6}
                    y={y + 3}
                    fontSize={10}
                    className="fill-neutral-500 font-mono"
                  >
                    ${t.toFixed(0)}
                  </text>
                </g>
              );
            })}

            <line
              x1={chart.padL}
              x2={chart.W - chart.padR}
              y1={chart.baselineY}
              y2={chart.baselineY}
              stroke="#737373"
              strokeDasharray="4 4"
              strokeWidth={1}
              opacity={0.6}
            />

            <path d={chart.area} fill="url(#dpxEqCurveFill)" />
            <path
              d={chart.line}
              fill="none"
              stroke={netPnl >= 0 ? "#10B981" : "#F43F5E"}
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {chart.coords.map((pt, idx) => (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r={hoverIdx === idx ? 4.5 : chart.coords.length <= 20 ? 2.5 : 0}
                fill={netPnl >= 0 ? "#10B981" : "#F43F5E"}
              />
            ))}

            {hoverIdx !== null && chart.coords[hoverIdx] && (
              <line
                x1={chart.coords[hoverIdx].x}
                x2={chart.coords[hoverIdx].x}
                y1={chart.padT}
                y2={chart.padT + chart.plotH}
                stroke="currentColor"
                className="text-neutral-400 dark:text-neutral-600"
                strokeDasharray="3 3"
              />
            )}

            <text x={chart.padL} y={chart.H - 6} fontSize={10} className="fill-neutral-400 font-mono">
              {equitySeries[0].label}
            </text>
            <text
              x={chart.W - chart.padR - 58}
              y={chart.H - 6}
              fontSize={10}
              className="fill-neutral-400 font-mono"
            >
              {equitySeries[equitySeries.length - 1].label}
            </text>
          </svg>
        </div>

        {/* Wallet Funding & P&L Controls */}
        <div className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-neutral-950 dark:text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-500" />
              Capital &amp; P&amp;L Console
            </h2>
            <span className="text-[11px] font-mono text-neutral-500">Min $15.00 USD</span>
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-black border border-neutral-200 dark:border-neutral-800 text-[11px] font-semibold">
            {(
              [
                { id: "reset", label: "Set Capital" },
                { id: "deposit", label: "Deposit" },
                { id: "withdraw", label: "Withdraw" },
                { id: "pnl", label: "Log P&L" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setWalletTab(t.id)}
                className={`min-h-[34px] rounded-md transition cursor-pointer ${
                  walletTab === t.id
                    ? "bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-xs"
                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleWalletSubmit} className="space-y-3 text-xs">
            {walletTab === "reset" && (
              <div>
                <div className="text-[11px] text-neutral-500 mb-1.5">Quick Capital Presets</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {CAPITAL_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountInput(String(amt))}
                      className={`min-h-[36px] rounded-md font-mono font-semibold border transition tabular-nums cursor-pointer ${
                        Number(amountInput) === amt
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400"
                      }`}
                    >
                      ${amt.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {walletTab === "pnl" && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPnlKind("profit")}
                  className={`min-h-[40px] rounded-lg border font-semibold cursor-pointer ${
                    pnlKind === "profit"
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "border-neutral-300 dark:border-neutral-800 text-neutral-500"
                  }`}
                >
                  + Realized Profit
                </button>
                <button
                  type="button"
                  onClick={() => setPnlKind("loss")}
                  className={`min-h-[40px] rounded-lg border font-semibold cursor-pointer ${
                    pnlKind === "loss"
                      ? "border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      : "border-neutral-300 dark:border-neutral-800 text-neutral-500"
                  }`}
                >
                  - Realized Loss
                </button>
              </div>
            )}

            <div>
              <label className="block text-neutral-500 mb-1">
                {walletTab === "reset"
                  ? "Starting Capital (USD, minimum $15)"
                  : walletTab === "pnl"
                    ? "P&L Amount (USD)"
                    : "Transfer Amount (USD)"}
              </label>
              <input
                type="number"
                step="0.01"
                min={walletTab === "reset" ? 15 : 0.01}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 font-mono font-semibold text-sm text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500 tabular-nums"
              />
              <div className="mt-1.5 text-[11px] font-mono text-neutral-500 tabular-nums">
                Projected Equity: <strong className="text-neutral-950 dark:text-white">${previewCapitalAfter.toFixed(2)}</strong> · AI Signal Risk Budget:{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">${previewRiskAfter.toFixed(2)}</strong> ({user.defaultRiskPct}%)
              </div>
            </div>

            {walletTab === "pnl" && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={pnlSymbol}
                  onChange={(e) => setPnlSymbol(e.target.value)}
                  placeholder="Symbol (BTCUSDT)"
                  className="min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 font-mono text-neutral-950 dark:text-white"
                />
                <input
                  type="text"
                  value={pnlNote}
                  onChange={(e) => setPnlNote(e.target.value)}
                  placeholder="Optional trade note"
                  className="min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={walletBusy}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black font-semibold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
            >
              {walletBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              {walletTab === "reset"
                ? "Apply Starting Capital"
                : walletTab === "deposit"
                  ? "Add Funds to Wallet"
                  : walletTab === "withdraw"
                    ? "Withdraw Funds"
                    : "Record Trade P&L"}
            </button>
          </form>
        </div>
      </section>

      {/* 5-Gate Live Capital Readiness Scorecard */}
      {liveReadiness && (
        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-5 sm:p-6 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-neutral-950 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                5-Gate Live Capital Readiness · {liveReadiness.headline}
              </div>
              <p className="text-neutral-600 dark:text-neutral-400">{liveReadiness.guidance}</p>
            </div>
            <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
              <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {liveReadiness.score}/100
              </div>
              <div className="text-[11px] text-neutral-500">
                Recommended risk: {liveReadiness.recommendedLiveRiskPct}%
              </div>
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${Math.max(4, Math.min(100, liveReadiness.score))}%` }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {liveReadiness.checks.map((chk) => (
              <div
                key={chk.id}
                className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-black flex items-start gap-2.5"
              >
                {chk.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold text-neutral-950 dark:text-white leading-snug">
                    {chk.label}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-500 tabular-nums">
                    Actual: {chk.actual}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                    Target: {chk.target}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filterable Ledger + Security & Workspace Backup */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-sm text-neutral-950 dark:text-white">
                Wallet Transaction Ledger
              </span>
              <span className="font-mono text-neutral-500 tabular-nums">
                {filteredTransactions.length} / {wallet?.transactions.length ?? 0}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-neutral-200 dark:border-neutral-800 p-0.5 bg-neutral-50 dark:bg-black text-[11px] font-semibold">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "pnl", label: "P&L" },
                    { id: "transfers", label: "Transfers" },
                    { id: "resets", label: "Resets" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLedgerFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                      ledgerFilter === f.id
                        ? "bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white"
                        : "text-neutral-500"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Filter symbol or note..."
                  className="min-h-[34px] pl-7 pr-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black text-xs text-neutral-950 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500">
              {wallet?.transactions.length
                ? "No transactions match your current filter."
                : "No wallet transactions recorded yet. Log trade results or fund your wallet above."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 uppercase text-[11px]">
                    <th className="py-2.5 px-4 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Type &amp; Symbol</th>
                    <th className="py-2.5 px-3 font-medium">Source</th>
                    <th className="py-2.5 px-3 text-right font-medium">Amount</th>
                    <th className="py-2.5 px-3 text-right font-medium">Balance</th>
                    <th className="py-2.5 px-4 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-900 tabular-nums">
                  {filteredTransactions.slice(0, 30).map((tx) => (
                    <tr key={tx.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-950/60">
                      <td className="py-2.5 px-4 font-mono text-neutral-500 whitespace-nowrap">
                        {tx.createdAt.slice(0, 10)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-neutral-950 dark:text-white uppercase whitespace-nowrap">
                        {tx.type}
                        {tx.symbol ? ` · ${tx.symbol}` : ""}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-neutral-500 whitespace-nowrap">
                        {tx.source}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-semibold whitespace-nowrap ${
                          tx.amountUsd >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-500"
                        }`}
                      >
                        {tx.amountUsd >= 0 ? "+" : "-"}${Math.abs(tx.amountUsd).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-neutral-950 dark:text-white whitespace-nowrap">
                        ${tx.balanceAfter.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-neutral-600 dark:text-neutral-400 max-w-xs truncate">
                        {tx.note}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Account Security & Personal Workspace JSON Backup */}
        <div className="lg:col-span-4 space-y-5">
          <form
            onSubmit={handlePasswordChange}
            className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <div className="font-semibold text-neutral-950 dark:text-white flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-emerald-500" />
                Account Security
              </div>
              <span className="text-[11px] font-mono text-neutral-500">
                {user.email}
              </span>
            </div>

            {!hasPassword && (
              <p className="text-[11px] text-neutral-500 leading-relaxed">
                Signed in with Google. Set an optional local password below if you also want email/password login.
              </p>
            )}

            {hasPassword && (
              <input
                type="password"
                required
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white"
              />
            )}

            <input
              type="password"
              required
              minLength={6}
              placeholder={hasPassword ? "New password (min 6 chars)" : "Create local password (min 6 chars)"}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-neutral-950 dark:text-white"
            />

            <button
              type="submit"
              disabled={passwordBusy}
              className="w-full min-h-[40px] py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 font-semibold text-neutral-900 dark:text-white hover:border-emerald-500 cursor-pointer disabled:opacity-50"
            >
              {passwordBusy ? "Saving..." : hasPassword ? "Update Password" : "Set Local Password"}
            </button>
          </form>

          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1014] p-5 space-y-3 text-xs">
            <div className="font-semibold text-neutral-950 dark:text-white">
              Personal Workspace Backup
            </div>
            <p className="text-neutral-500 leading-relaxed">
              Export or restore your isolated chats, journal trades, AI memories, and wallet ledger as JSON.
            </p>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportBackup(f);
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 font-semibold text-neutral-900 dark:text-white hover:border-emerald-500 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 font-semibold text-neutral-900 dark:text-white hover:border-emerald-500 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import JSON
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
