import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Award,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Flame,
  Grid,
  Lock,
  LogOut,
  Moon,
  Save,
  Settings,
  ShieldAlert,
  Sun,
  Upload,
  UserCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { apiRequest, isClientDirectMessageExec, isClientPremium } from "../apiClient";
import { PlatformViewTab, PublicMemberProfile, UserProfile } from "../types";
import { RoleBadge } from "./RoleBadge";

interface ProfileSettingsViewProps {
  user: UserProfile;
  dark: boolean;
  onToggleTheme: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (tab: PlatformViewTab, context?: { threadId?: string; memberId?: string }) => void;
  onBack?: () => void;
  onLogout: () => void;
}

const AVATAR_COLORS = ["#17C6B8", "#0B847A", "#20B879", "#4F7BF5", "#E05C65", "#A86CF5"];

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  user,
  dark,
  onToggleTheme,
  onUserUpdated,
  onNavigate,
  onBack,
  onLogout,
}) => {
  const isPremium = isClientPremium(user);
  const isExecDm = isClientDirectMessageExec(user.role);

  const [activeTab, setActiveTab] = useState<"posts" | "followers" | "following" | "settings">("posts");
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [publicSnapshot, setPublicSnapshot] = useState<PublicMemberProfile | null>(null);
  const [noteLightboxUrl, setNoteLightboxUrl] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<{
    id: string;
    text: string;
    imageUrl?: string;
    videoUrl?: string;
    createdAt: string;
  } | null>(null);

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
      allowDirectMessages: false,
      showProgressOnLeaderboard: true,
    }
  );

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDisclosure, setShowDisclosure] = useState(false);

  const loadMySocialProfile = () => {
    apiRequest<{ member: PublicMemberProfile }>(`/api/members/${encodeURIComponent(user.id)}`)
      .then((res) => setPublicSnapshot(res.member))
      .catch(() => {});
  };

  useEffect(() => {
    loadMySocialProfile();
  }, [user.id]);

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
      setEditModalOpen(false);
      loadMySocialProfile();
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

  const recentPosts = publicSnapshot?.activity?.recentPosts || [];
  const postsCount = publicSnapshot?.activity?.postsCount ?? recentPosts.length;
  const followersCount = publicSnapshot?.followersCount ?? 0;
  const followingCount = publicSnapshot?.followingCount ?? user.followedUserIds?.length ?? 0;

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] bg-white dark:bg-[#0B0D12] pb-24 lg:pb-10">
      {/* Top Handle Bar */}
      <div className="sticky top-14 z-20 border-b border-black/8 dark:border-white/10 bg-white/95 dark:bg-[#0B0D12]/95 backdrop-blur px-4 sm:px-8 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[36px] px-3 rounded-xl border border-black/10 dark:border-white/12 hover:border-[#17C6B8] text-xs font-semibold text-[#0D1016] dark:text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            )}
            <h1 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white truncate">
              @{user.handle}
            </h1>
            <RoleBadge
              role={user.role}
              membershipTier={user.membershipTier}
              premiumExpiresAt={user.premiumExpiresAt}
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="w-9 h-9 rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] flex items-center justify-center text-[#0D1016] dark:text-white hover:border-[#17C6B8] cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4 text-[#17C6B8]" /> : <Moon className="w-4 h-4 text-[#17C6B8]" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab((t) => (t === "settings" ? "posts" : "settings"))}
              aria-label="Profile settings"
              className={`w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer transition ${
                activeTab === "settings"
                  ? "border-[#17C6B8] bg-[#17C6B8]/15 text-[#17C6B8]"
                  : "border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-[#0D1016] dark:text-white hover:border-[#17C6B8]"
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Unboxed Full-Page Profile Header */}
        <div className="space-y-5">
          <div className="flex items-center gap-5 sm:gap-9">
          {/* Circular Profile Ring Avatar */}
          <button
            type="button"
            onClick={() => setEditModalOpen(true)}
            className="relative group shrink-0 cursor-pointer"
            title="Change profile photo"
          >
            <div className="p-[3px] rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF]">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 sm:w-28 sm:h-28 rounded-full object-cover border-[3px] border-white dark:border-[#0E1014]"
                />
              ) : (
                <div
                  className="w-20 h-20 sm:w-28 sm:h-28 rounded-full border-[3px] border-white dark:border-[#0E1014] flex items-center justify-center text-2xl sm:text-3xl font-display font-bold text-[#08090B]"
                  style={{ backgroundColor: avatarColor }}
                >
                  {initials}
                </div>
              )}
            </div>
            <span className="absolute bottom-1 right-1 w-7 h-7 rounded-full bg-[#0095F6] text-white border-2 border-white dark:border-[#0E1014] flex items-center justify-center shadow">
              <Camera className="w-3.5 h-3.5" />
            </span>
          </button>

          {/* Stats + Desktop Actions */}
          <div className="flex-1 min-w-0 space-y-3.5">
            <div className="hidden sm:flex flex-wrap items-center gap-2.5">
              <span className="text-lg font-display font-bold text-[#0D1016] dark:text-white truncate">
                {user.displayName}
              </span>
              <RoleBadge
                role={user.role}
                membershipTier={user.membershipTier}
                premiumExpiresAt={user.premiumExpiresAt}
              />
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className="ml-2 px-4 py-1.5 rounded-lg bg-[#EFEFEF] dark:bg-[#222631] hover:opacity-90 text-xs font-bold text-[#0D1016] dark:text-white cursor-pointer"
              >
                Edit profile
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                className="px-4 py-1.5 rounded-lg bg-[#EFEFEF] dark:bg-[#222631] hover:opacity-90 text-xs font-bold text-[#0D1016] dark:text-white cursor-pointer"
              >
                Settings
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 max-w-sm">
              <button
                type="button"
                onClick={() => setActiveTab("posts")}
                className="text-left sm:text-left py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 px-2 cursor-pointer"
              >
                <div className="text-base sm:text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                  {postsCount}
                </div>
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">posts</div>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("followers")}
                className="text-left py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 px-2 cursor-pointer"
              >
                <div className="text-base sm:text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                  {followersCount}
                </div>
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">followers</div>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("following")}
                className="text-left py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 px-2 cursor-pointer"
              >
                <div className="text-base sm:text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                  {followingCount}
                </div>
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">following</div>
              </button>
            </div>
          </div>
        </div>

          {/* Bio + XP/Streak Summary */}
          <div className="space-y-2">
            <div className="flex sm:hidden items-center gap-2">
              <span className="text-sm font-bold text-[#0D1016] dark:text-white">{user.displayName}</span>
              <RoleBadge
                role={user.role}
                membershipTier={user.membershipTier}
                premiumExpiresAt={user.premiumExpiresAt}
              />
            </div>

            {user.bio ? (
              <p className="text-xs sm:text-sm text-[#262B35] dark:text-[#D5DBE5] whitespace-pre-wrap leading-relaxed">
                {user.bio}
              </p>
            ) : (
              <p className="text-xs text-[#737B89] italic">
                Tap Edit profile to add your trading bio and focus markets.
              </p>
            )}

            {publicSnapshot?.activity?.activeNote && (
              <div className="mt-2 rounded-2xl border border-[#17C6B8]/30 bg-[#F4F7FA] dark:bg-[#141822] p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                {publicSnapshot.activity.activeNote.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setNoteLightboxUrl(publicSnapshot.activity!.activeNote!.imageUrl!)}
                    className="shrink-0 w-full sm:w-24 h-32 sm:h-24 rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-black cursor-pointer"
                  >
                    <img
                      src={publicSnapshot.activity.activeNote.imageUrl}
                      alt="Your 24h note media"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                      Your 24h Note
                      {publicSnapshot.activity.activeNote.symbolTag && (
                        <span className="ml-1.5 font-mono font-bold">
                          · ${publicSnapshot.activity.activeNote.symbolTag}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#5C6472] dark:text-[#8B93A1] font-mono tabular-nums">
                      <Clock className="w-3 h-3" />
                      {new Date(publicSnapshot.activity.activeNote.expiresAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  {publicSnapshot.activity.activeNote.text && (
                    <p className="text-xs sm:text-sm text-[#0D1016] dark:text-white leading-snug whitespace-pre-wrap">
                      {publicSnapshot.activity.activeNote.text}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums pt-1">
              <span className="inline-flex items-center gap-1 text-[#D6A63D] font-bold">
                <Award className="w-3.5 h-3.5" />
                Level {xpLevel} · {xp} XP ({xpPct}%)
              </span>
              <span className="inline-flex items-center gap-1 text-[#20B879] font-bold">
                <Flame className="w-3.5 h-3.5" />
                {user.streakDays || 1}d streak
              </span>
              <span className="text-[#5C6472] dark:text-[#8B93A1]">
                {user.experienceLevel} · {user.tradingStyle}
              </span>
            </div>

            {/* Mobile Edit Profile / Settings buttons */}
            <div className="flex sm:hidden items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className="flex-1 py-2 rounded-xl bg-[#EFEFEF] dark:bg-[#222631] text-xs font-bold text-[#0D1016] dark:text-white cursor-pointer"
              >
                Edit profile
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                className="flex-1 py-2 rounded-xl bg-[#EFEFEF] dark:bg-[#222631] text-xs font-bold text-[#0D1016] dark:text-white cursor-pointer"
              >
                Settings
              </button>
            </div>
          </div>

          {/* Strict DM Rule Notice */}
          <div className="border-y border-black/8 dark:border-white/8 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#5C6472] dark:text-[#8B93A1] min-w-0">
              <Lock className="w-3.5 h-3.5 text-[#17C6B8] shrink-0" />
              <span className="truncate">
                {isExecDm
                  ? "Executive inbox active — you can message members directly."
                  : "Member-to-member DMs are disabled. Direct messages open exclusively with Super Admin & CEO."}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("team_dm")}
              className="text-xs font-bold text-[#0095F6] hover:underline shrink-0 cursor-pointer"
            >
              Open DMs
            </button>
          </div>

          {/* Quick DPX Shortcuts */}
          <div className="flex items-center gap-4 overflow-x-auto pb-1 no-scrollbar pt-1">
            {[
              {
                label: isPremium ? "VIP Active" : "Upgrade",
                icon: CreditCard,
                onClick: () => onNavigate("membership"),
              },
              {
                label: "Journal",
                icon: BookOpenCheck,
                onClick: () => onNavigate("journal"),
              },
              {
                label: "Backtest",
                icon: Activity,
                onClick: () => onNavigate("backtest"),
              },
              {
                label: dark ? "Light Mode" : "Dark Mode",
                icon: dark ? Sun : Moon,
                onClick: onToggleTheme,
              },
            ].map((hl) => {
              const Icon = hl.icon;
              return (
                <button
                  key={hl.label}
                  type="button"
                  onClick={hl.onClick}
                  className="shrink-0 flex flex-col items-center gap-1.5 group cursor-pointer"
                >
                  <div className="w-14 h-14 rounded-full p-[2px] border border-black/15 dark:border-white/20 group-hover:border-[#17C6B8] transition">
                    <div className="w-full h-full rounded-full bg-[#F4F6F9] dark:bg-[#161922] flex items-center justify-center text-[#17C6B8]">
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-[#5C6472] dark:text-[#9CA5B4]">
                    {hl.label}
                  </span>
                </button>
              );
            })}
          </div>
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

      {/* Instagram Profile Tabs */}
      <div className="border-t border-[#E3E7EE] dark:border-[#20242C]">
        <div className="grid grid-cols-4 max-w-xl mx-auto">
          {(
            [
              { id: "posts", label: "POSTS", icon: Grid },
              { id: "followers", label: "FOLLOWERS", icon: Users },
              { id: "following", label: "FOLLOWING", icon: UserCheck },
              { id: "settings", label: "SETTINGS", icon: Settings },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`py-3 text-[11px] font-bold tracking-wider inline-flex items-center justify-center gap-1.5 border-t-2 -mt-px transition cursor-pointer ${
                  active
                    ? "border-[#0D1016] dark:border-white text-[#0D1016] dark:text-white"
                    : "border-transparent text-[#737B89] hover:text-[#0D1016] dark:hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Instagram 3-Column Posts Grid */}
      {activeTab === "posts" && (
        <div>
          {recentPosts.length === 0 ? (
            <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] py-14 text-center space-y-3">
              <div className="w-14 h-14 rounded-full border-2 border-[#0D1016]/20 dark:border-white/20 flex items-center justify-center mx-auto text-[#5C6472]">
                <Camera className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-[#0D1016] dark:text-white">Share Posts</div>
              <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] max-w-xs mx-auto">
                Your community posts, chart setups, and success stories appear here in your profile grid.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("community")}
                className="px-4 py-2 rounded-xl bg-[#0095F6] text-white text-xs font-bold cursor-pointer"
              >
                Post in Community
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1 sm:gap-2">
              {recentPosts.map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => setSelectedPost(post)}
                  className="aspect-square relative rounded-md sm:rounded-xl overflow-hidden bg-white dark:bg-[#0E1014] border border-[#E3E7EE] dark:border-[#20242C] group cursor-pointer text-left"
                >
                  {post.imageUrl ? (
                    <img
                      src={post.imageUrl}
                      alt="Post"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  ) : post.videoUrl ? (
                    <>
                      <video
                        src={post.videoUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover bg-black"
                      />
                      <Video className="w-4 h-4 text-white absolute top-2 right-2 drop-shadow" />
                    </>
                  ) : (
                    <div className="w-full h-full p-3 flex items-center justify-center text-center bg-gradient-to-br from-[#F8F9FB] to-[#E9EEF5] dark:from-[#151923] dark:to-[#0C0F15]">
                      <p className="text-xs text-[#0D1016] dark:text-[#E5E8EE] line-clamp-5 leading-snug">
                        {post.text}
                      </p>
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Followers List */}
      {activeTab === "followers" && (
        <div className="divide-y divide-black/8 dark:divide-white/10 border-y border-black/8 dark:border-white/10">
          {(publicSnapshot?.followersList || []).length === 0 ? (
            <div className="py-10 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
              No followers yet.
            </div>
          ) : (
            publicSnapshot?.followersList.map((person) => (
              <button
                key={person.id}
                type="button"
                onClick={() => onNavigate("member_profile", { memberId: person.id })}
                className="w-full flex items-center gap-3 py-3 px-2 hover:bg-black/3 dark:hover:bg-white/4 transition text-left cursor-pointer"
              >
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
                  style={{ backgroundColor: person.avatarColor || "#17C6B8" }}
                >
                  {person.avatarUrl ? (
                    <img
                      src={person.avatarUrl}
                      alt={person.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    person.displayName.slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-[#0D1016] dark:text-white truncate">
                      {person.displayName}
                    </span>
                    <RoleBadge role={person.role} />
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                    @{person.handle}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#8B93A1] shrink-0" />
              </button>
            ))
          )}
        </div>
      )}

      {/* Tab 3: Following List */}
      {activeTab === "following" && (
        <div className="divide-y divide-black/8 dark:divide-white/10 border-y border-black/8 dark:border-white/10">
          {(publicSnapshot?.followingList || []).length === 0 ? (
            <div className="py-10 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
              Not following anyone yet.
            </div>
          ) : (
            publicSnapshot?.followingList.map((person) => (
              <button
                key={person.id}
                type="button"
                onClick={() => onNavigate("member_profile", { memberId: person.id })}
                className="w-full flex items-center gap-3 py-3 px-2 hover:bg-black/3 dark:hover:bg-white/4 transition text-left cursor-pointer"
              >
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
                  style={{ backgroundColor: person.avatarColor || "#17C6B8" }}
                >
                  {person.avatarUrl ? (
                    <img
                      src={person.avatarUrl}
                      alt={person.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    person.displayName.slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-[#0D1016] dark:text-white truncate">
                      {person.displayName}
                    </span>
                    <RoleBadge role={person.role} />
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                    @{person.handle}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#8B93A1] shrink-0" />
              </button>
            ))
          )}
        </div>
      )}

      {/* Tab 4: Settings, Security & Notifications */}
      {activeTab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 space-y-5"
          >
            <h2 className="text-base font-display font-bold">Notifications &amp; Privacy</h2>

            <div className="space-y-2.5 text-xs">
              {[
                { key: "signals" as const, label: "New signal drops & outcome updates" },
                { key: "announcements" as const, label: "Platform announcements & updates" },
                { key: "community" as const, label: "Community & Success Stories replies" },
                { key: "academy" as const, label: "Academy courses, live classes & Q&A" },
                { key: "directMessages" as const, label: "Direct messages" },
                { key: "emailAlerts" as const, label: "Email notification alerts" },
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

              <label className="flex items-center justify-between cursor-pointer pt-2 border-t border-[#E3E7EE] dark:border-[#20242C]">
                <span className="text-[#5C6472] dark:text-[#8B93A1]">
                  Show profile &amp; public 24h notes publicly
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(privacyPrefs.showProfilePublicly)}
                  onChange={(e) =>
                    setPrivacyPrefs((prev) => ({ ...prev, showProfilePublicly: e.target.checked }))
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
              Save Settings
            </button>
          </form>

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
      )}

      {/* Instagram Edit Profile Modal */}
      {editModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditModalOpen(false)}
        >
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Edit Profile</h3>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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
                    !avatarUrl && avatarColor === c
                      ? "border-[#0D1016] dark:border-white"
                      : "border-transparent"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] text-xs font-medium cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Photo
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
                  className="w-full min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#141821] px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[#5C6472] dark:text-[#8B93A1] mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                  className="w-full min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#141821] px-3 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#5C6472] dark:text-[#8B93A1] mb-1">Bio</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="ICT trader · London & NY sessions..."
                className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#141821] p-3 text-xs"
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
                className="w-full min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#141821] px-3 text-xs"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Systematic">Systematic</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[42px] rounded-xl bg-[#0095F6] hover:bg-[#1877F2] text-white text-xs font-bold cursor-pointer"
            >
              {saving ? "Saving..." : "Done"}
            </button>
          </form>
        </div>
      )}

      {/* Post Lightbox Modal */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0E1014] border border-white/10 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#0D1016] dark:text-white">
                  @{user.handle}
                </span>
                <RoleBadge
                  role={user.role}
                  membershipTier={user.membershipTier}
                  premiumExpiresAt={user.premiumExpiresAt}
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="p-1 text-[#5C6472] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {selectedPost.imageUrl && (
              <img
                src={selectedPost.imageUrl}
                alt="Post"
                referrerPolicy="no-referrer"
                className="w-full max-h-80 object-cover bg-black"
              />
            )}
            {selectedPost.videoUrl && (
              <video
                src={selectedPost.videoUrl}
                controls
                playsInline
                className="w-full max-h-80 bg-black"
              />
            )}
            <div className="p-4 space-y-1.5">
              {selectedPost.text && (
                <p className="text-xs sm:text-sm text-[#0D1016] dark:text-white whitespace-pre-wrap">
                  {selectedPost.text}
                </p>
              )}
              <div className="text-[11px] text-[#737B89]">
                {new Date(selectedPost.createdAt).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      )}

      {noteLightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setNoteLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setNoteLightboxUrl(null)}
            aria-label="Close image"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={noteLightboxUrl}
            alt="Your 24h note media"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[88dvh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      </div>
    </div>
  );
};
