import React, { useState } from "react";
import {
  Activity,
  BookOpenCheck,
  CheckCircle2,
  CreditCard,
  Flame,
  Lock,
  LogOut,
  Moon,
  Save,
  ShieldAlert,
  Sun,
  Upload,
} from "lucide-react";
import { apiRequest, formatRoleLabel, isClientPremium } from "../apiClient";
import { PlatformViewTab, UserProfile } from "../types";

interface ProfileSettingsViewProps {
  user: UserProfile;
  dark: boolean;
  onToggleTheme: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (tab: PlatformViewTab) => void;
  onLogout: () => void;
}

const AVATAR_COLORS = ["#17C6B8", "#0B847A", "#20B879", "#4F7BF5", "#E05C65", "#A86CF5"];

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  user,
  dark,
  onToggleTheme,
  onUserUpdated,
  onNavigate,
  onLogout,
}) => {
  const isPremium = isClientPremium(user);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [handle, setHandle] = useState(user.handle);
  const [bio, setBio] = useState(user.bio || "");
  const [avatarColor, setAvatarColor] = useState(user.avatarColor || "#17C6B8");
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || "");
  const [experienceLevel, setExperienceLevel] = useState(user.experienceLevel);

  const [notifPrefs, setNotifPrefs] = useState(
    user.notificationSettings || {
      signals: true,
      community: true,
      academy: true,
      directMessages: true,
      announcements: true,
      emailAlerts: false,
    }
  );
  const [privacyPrefs, setPrivacyPrefs] = useState(
    user.privacySettings || {
      showProfilePublicly: true,
      allowDirectMessages: true,
      showProgressOnLeaderboard: true,
    }
  );

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDisclosure, setShowDisclosure] = useState(false);

  const xp = user.xpPoints || 0;
  const xpLevel = Math.floor(xp / 250) + 1;
  const xpPct = Math.min(100, Math.round(((xp % 250) / 250) * 100));

  const initials = (user.displayName || user.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        ctx.drawImage(
          img,
          (img.width - minSide) / 2,
          (img.height - minSide) / 2,
          minSide,
          minSide,
          0,
          0,
          256,
          256
        );
        setAvatarUrl(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ user: UserProfile }>("/api/profile", "PATCH", {
        displayName,
        handle,
        bio,
        avatarColor,
        avatarUrl,
        experienceLevel,
        notificationSettings: notifPrefs,
        privacySettings: privacyPrefs,
      });
      onUserUpdated(res.user);
      setStatusMsg("Profile and preferences saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ user: UserProfile }>("/api/profile/password", "POST", {
        currentPassword,
        newPassword,
      });
      onUserUpdated(res.user);
      setCurrentPassword("");
      setNewPassword("");
      setStatusMsg("Password updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20 lg:pb-6">
      {/* Member Identity Card */}
      <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border-2 border-[#17C6B8] shrink-0"
            />
          ) : (
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center text-lg font-bold text-[#08090B] shrink-0"
              style={{ backgroundColor: avatarColor }}
            >
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
              {user.displayName}
            </h1>
            <div className="text-xs sm:text-sm text-[#5C6472] dark:text-[#8B93A1]">
              @{user.handle} · {formatRoleLabel(user.role)}
            </div>
            <div className="mt-2 flex items-center gap-3 text-xs font-mono tabular-nums text-[#0B847A] dark:text-[#17C6B8]">
              <span>Level {xpLevel}</span>
              <span>{xp} XP</span>
              <span className="inline-flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                {user.streakDays || 1}d streak
              </span>
            </div>
          </div>
        </div>

        <div className="w-full sm:w-56 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Learning Journey</span>
            <span className="font-mono tabular-nums text-[#0B847A] dark:text-[#17C6B8]">{xpPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-[#F1F3F7] dark:bg-[#161920] overflow-hidden">
            <div className="h-full bg-[#17C6B8] rounded-full" style={{ width: `${xpPct}%` }} />
          </div>
        </div>
      </div>

      {/* Quick Tools Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate("membership")}
          className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] hover:border-[#17C6B8] p-4 text-left space-y-1 cursor-pointer"
        >
          <CreditCard className="w-4 h-4 text-[#17C6B8]" />
          <div className="text-xs font-semibold">{isPremium ? "Premium Active" : "Upgrade Plan"}</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("journal")}
          className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] hover:border-[#17C6B8] p-4 text-left space-y-1 cursor-pointer"
        >
          <BookOpenCheck className="w-4 h-4 text-[#17C6B8]" />
          <div className="text-xs font-semibold">Paper Journal</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("backtest")}
          className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] hover:border-[#17C6B8] p-4 text-left space-y-1 cursor-pointer"
        >
          <Activity className="w-4 h-4 text-[#17C6B8]" />
          <div className="text-xs font-semibold">Backtest Lab</div>
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] hover:border-[#17C6B8] p-4 text-left space-y-1 cursor-pointer"
        >
          {dark ? <Sun className="w-4 h-4 text-[#17C6B8]" /> : <Moon className="w-4 h-4 text-[#17C6B8]" />}
          <div className="text-xs font-semibold">{dark ? "Switch to Light" : "Switch to Dark"}</div>
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-[#20B879]/40 bg-[#20B879]/10 px-4 py-2.5 text-xs text-[#169C65] dark:text-[#20B879] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Edit Profile + Notification & Privacy Preferences */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 space-y-5"
        >
          <h2 className="text-base font-display font-bold">Profile &amp; Preferences</h2>

          <div className="flex flex-wrap items-center gap-2">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setAvatarColor(c);
                  setAvatarUrl("");
                }}
                className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                  !avatarUrl && avatarColor === c ? "border-[#F5F5F5]" : "border-transparent"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Photo
              <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#5C6472] dark:text-[#8B93A1] mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5C6472] dark:text-[#8B93A1] mb-1">Handle</label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#5C6472] dark:text-[#8B93A1] mb-1">Bio</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] p-3 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs text-[#5C6472] dark:text-[#8B93A1] mb-1">
              Experience Level
            </label>
            <select
              value={experienceLevel}
              onChange={(e) =>
                setExperienceLevel(e.target.value as UserProfile["experienceLevel"])
              }
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-xs"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Systematic">Systematic</option>
            </select>
          </div>

          <div className="pt-2 border-t border-[#E3E7EE] dark:border-[#20242C] space-y-2.5 text-xs">
            <div className="font-semibold">Notification &amp; Privacy Settings</div>
            {[
              { key: "signals" as const, label: "Signal updates" },
              { key: "community" as const, label: "Community replies & mentions" },
              { key: "academy" as const, label: "Academy classes & answers" },
              { key: "directMessages" as const, label: "Direct messages" },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between cursor-pointer">
                <span className="text-[#5C6472] dark:text-[#8B93A1]">{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(notifPrefs[item.key])}
                  onChange={(e) =>
                    setNotifPrefs((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="accent-[#17C6B8] w-4 h-4"
                />
              </label>
            ))}

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[#5C6472] dark:text-[#8B93A1]">Allow peer direct messages</span>
              <input
                type="checkbox"
                checked={Boolean(privacyPrefs.allowDirectMessages)}
                onChange={(e) =>
                  setPrivacyPrefs((prev) => ({ ...prev, allowDirectMessages: e.target.checked }))
                }
                className="accent-[#17C6B8] w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[#5C6472] dark:text-[#8B93A1]">Show XP on leaderboard</span>
              <input
                type="checkbox"
                checked={Boolean(privacyPrefs.showProgressOnLeaderboard)}
                onChange={(e) =>
                  setPrivacyPrefs((prev) => ({
                    ...prev,
                    showProgressOnLeaderboard: e.target.checked,
                  }))
                }
                className="accent-[#17C6B8] w-4 h-4"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] text-[#08090B] text-xs font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Profile &amp; Preferences
          </button>
        </form>

        {/* Security, Disclosure & Sign Out */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handlePasswordChange}
            className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-display font-bold">
              <Lock className="w-4 h-4 text-[#17C6B8]" />
              Password &amp; Account Security
            </div>
            {user.hasPassword && (
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="w-full min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-xs"
              />
            )}
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (6+ chars)"
              className="w-full min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-xs"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] hover:border-[#17C6B8] text-xs font-semibold cursor-pointer"
            >
              Update Password
            </button>
          </form>

          <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 space-y-3">
            <button
              type="button"
              onClick={() => setShowDisclosure((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#17C6B8]" />
                Terms &amp; Financial Risk Disclosure
              </span>
              <span className="text-[#0B847A] dark:text-[#17C6B8]">
                {showDisclosure ? "Hide" : "View"}
              </span>
            </button>
            {showDisclosure && (
              <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] leading-relaxed pt-2 border-t border-[#E3E7EE] dark:border-[#20242C]">
                DPX provides educational financial content, market commentary, and practice tools.
                Nothing on this platform is personalized financial advice or a promise of profits.
              </p>
            )}

            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#E05C65]/40 text-[#CF444E] dark:text-[#E05C65] text-xs font-semibold hover:bg-[#E05C65]/10 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
