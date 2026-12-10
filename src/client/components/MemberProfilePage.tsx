import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Award,
  ChevronRight,
  Clock,
  Flame,
  Grid,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { apiRequest, canClientMessageMember } from "../apiClient";
import { PublicMemberProfile, UserRole } from "../types";
import { RoleBadge } from "./RoleBadge";

interface MemberProfilePageProps {
  memberId: string;
  currentUserId: string;
  currentUserRole?: UserRole;
  onBack: () => void;
  onSelectMember: (memberId: string) => void;
  onMessageMember: (threadId: string) => void;
  onFollowUpdated?: () => void;
}

function formatExpiryRemaining(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Expiring";
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours >= 1) return `${hours}h left`;
  const mins = Math.max(1, Math.floor(diffMs / 60_000));
  return `${mins}m left`;
}

export const MemberProfilePage: React.FC<MemberProfilePageProps> = ({
  memberId,
  currentUserId,
  currentUserRole,
  onBack,
  onSelectMember,
  onMessageMember,
  onFollowUpdated,
}) => {
  const [profile, setProfile] = useState<PublicMemberProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [dmBusy, setDmBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<"posts" | "followers" | "following">("posts");
  const [selectedPost, setSelectedPost] = useState<{
    id: string;
    text: string;
    imageUrl?: string;
    videoUrl?: string;
    createdAt: string;
  } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const loadMember = async (signal?: { cancelled: boolean }) => {
    setLoading(true);
    setError(null);
    setActiveTab("posts");
    setSelectedPost(null);
    setLightboxImage(null);
    try {
      const res = await apiRequest<{ member: PublicMemberProfile }>(
        `/api/members/${encodeURIComponent(memberId)}`
      );
      if (!signal?.cancelled) {
        setProfile(res.member);
      }
    } catch (err) {
      if (!signal?.cancelled) {
        setError(err instanceof Error ? err.message : "Could not load member profile.");
      }
    } finally {
      if (!signal?.cancelled) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const signal = { cancelled: false };
    void loadMember(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [memberId]);

  const isMe = profile?.id === currentUserId || memberId === currentUserId;
  const canDmThisMember = profile ? canClientMessageMember(currentUserRole, profile.role) : false;

  const toggleFollow = async () => {
    if (!profile || followBusy || isMe) return;
    setFollowBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/members/${encodeURIComponent(profile.id)}/follow`,
        "POST"
      );
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              isFollowing: res.following,
              followersCount: res.followersCount,
            }
          : prev
      );
      window.dispatchEvent(new CustomEvent("dpx:follow-updated"));
      onFollowUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update follow state.");
    } finally {
      setFollowBusy(false);
    }
  };

  const startDirectMessage = async () => {
    if (!profile || dmBusy || isMe || !canDmThisMember) return;
    setDmBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ thread: { id: string } }>("/api/dm/threads", "POST", {
        recipientId: profile.id,
        subject: `Chat with ${profile.displayName}`,
      });
      if (res?.thread?.id) {
        onMessageMember(res.thread.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open direct message.");
    } finally {
      setDmBusy(false);
    }
  };

  const recentPosts = profile?.activity?.recentPosts || [];

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] bg-white dark:bg-[#0B0D12] pb-24 lg:pb-12">
      {/* Top Page Sub-Header */}
      <div className="sticky top-14 z-20 border-b border-black/8 dark:border-white/10 bg-white/95 dark:bg-[#0B0D12]/95 backdrop-blur px-4 sm:px-8 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[38px] px-3 rounded-xl border border-black/10 dark:border-white/12 hover:border-[#17C6B8] text-xs font-semibold text-[#0D1016] dark:text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base font-display font-bold text-[#0D1016] dark:text-white truncate">
                {profile ? `@${profile.handle}` : "Trader Profile"}
              </h1>
              {profile && (
                <RoleBadge role={profile.role} membershipTier={profile.membershipTier} />
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadMember()}
            disabled={loading}
            aria-label="Refresh profile"
            className="min-h-[36px] px-2.5 rounded-xl border border-black/10 dark:border-white/12 text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-white hover:border-[#17C6B8] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-8 pt-6 sm:pt-8 space-y-7">
        {loading && !profile ? (
          <div className="space-y-8 animate-pulse">
            <div className="flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-10">
              <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-neutral-200 dark:bg-white/10 shrink-0" />
              <div className="flex-1 space-y-4">
                <div className="h-6 w-48 rounded-lg bg-neutral-200 dark:bg-white/10" />
                <div className="grid grid-cols-3 gap-4 max-w-sm">
                  <div className="h-10 rounded-lg bg-neutral-200 dark:bg-white/10" />
                  <div className="h-10 rounded-lg bg-neutral-200 dark:bg-white/10" />
                  <div className="h-10 rounded-lg bg-neutral-200 dark:bg-white/10" />
                </div>
                <div className="h-4 w-64 rounded bg-neutral-200 dark:bg-white/10" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="aspect-square rounded-lg bg-neutral-200 dark:bg-white/10" />
              ))}
            </div>
          </div>
        ) : error && !profile ? (
          <div className="py-16 text-center space-y-3 border-y border-black/8 dark:border-white/10">
            <p className="text-sm font-medium text-[#CF444E] dark:text-[#E05C65]">{error}</p>
            <button
              type="button"
              onClick={() => void loadMember()}
              className="min-h-[40px] px-4 rounded-xl bg-[#17C6B8] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try again
            </button>
          </div>
        ) : profile ? (
          <>
            {/* Unboxed Full-Page Profile Header */}
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-10">
                {/* Circular Avatar with Gradient Ring */}
                <div className="flex items-center gap-5">
                  <div className="p-[3px] rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] shrink-0">
                    <div
                      className="w-22 h-22 sm:w-32 sm:h-32 rounded-full border-[3px] border-white dark:border-[#0B0D12] flex items-center justify-center text-2xl sm:text-4xl font-display font-bold text-white overflow-hidden"
                      style={{ backgroundColor: profile.avatarColor || "#17C6B8" }}
                    >
                      {profile.avatarUrl ? (
                        <img
                          src={profile.avatarUrl}
                          alt={profile.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        profile.displayName.slice(0, 1).toUpperCase()
                      )}
                    </div>
                  </div>

                  {/* Mobile Stats Next to Avatar */}
                  <div className="flex-1 grid grid-cols-3 gap-2 text-center sm:hidden">
                    <button
                      type="button"
                      onClick={() => setActiveTab("posts")}
                      className="py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <div className="text-base font-bold text-[#0D1016] dark:text-white tabular-nums">
                        {profile.activity?.postsCount ?? 0}
                      </div>
                      <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">posts</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("followers")}
                      className="py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <div className="text-base font-bold text-[#0D1016] dark:text-white tabular-nums">
                        {profile.followersCount}
                      </div>
                      <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">followers</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("following")}
                      className="py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <div className="text-base font-bold text-[#0D1016] dark:text-white tabular-nums">
                        {profile.followingCount}
                      </div>
                      <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">following</div>
                    </button>
                  </div>
                </div>

                {/* Desktop Name + Actions + Stats + Bio */}
                <div className="flex-1 min-w-0 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-xl sm:text-2xl font-display font-bold text-[#0D1016] dark:text-white truncate">
                      {profile.displayName}
                    </h2>
                    <RoleBadge role={profile.role} membershipTier={profile.membershipTier} />
                    {profile.followsMe && !isMe && (
                      <span className="text-xs font-medium text-[#5C6472] dark:text-[#9CA5B4]">
                        · Follows you
                      </span>
                    )}

                    {!isMe && (
                      <div className="flex items-center gap-2 sm:ml-auto">
                        <button
                          type="button"
                          disabled={followBusy}
                          onClick={() => void toggleFollow()}
                          className={`min-h-[38px] px-5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                            profile.isFollowing
                              ? "bg-[#EFEFEF] dark:bg-[#222631] text-[#0D1016] dark:text-white hover:opacity-90"
                              : "bg-[#17C6B8] hover:opacity-90 text-black"
                          }`}
                        >
                          {followBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : profile.isFollowing ? (
                            <UserCheck className="w-4 h-4" />
                          ) : (
                            <UserPlus className="w-4 h-4" />
                          )}
                          {profile.isFollowing
                            ? "Following"
                            : profile.followsMe
                              ? "Follow Back"
                              : "Follow"}
                        </button>

                        {canDmThisMember && (
                          <button
                            type="button"
                            disabled={dmBusy}
                            onClick={() => void startDirectMessage()}
                            className="min-h-[38px] px-5 rounded-xl text-xs font-bold bg-[#EFEFEF] dark:bg-[#222631] text-[#0D1016] dark:text-white hover:opacity-90 inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                          >
                            {dmBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <MessageCircle className="w-4 h-4" />
                            )}
                            Message
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop Stats */}
                  <div className="hidden sm:flex items-center gap-8">
                    <button
                      type="button"
                      onClick={() => setActiveTab("posts")}
                      className="text-left hover:opacity-80 cursor-pointer flex items-baseline gap-1.5"
                    >
                      <span className="text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                        {profile.activity?.postsCount ?? 0}
                      </span>
                      <span className="text-sm text-[#5C6472] dark:text-[#8B93A1]">posts</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("followers")}
                      className="text-left hover:opacity-80 cursor-pointer flex items-baseline gap-1.5"
                    >
                      <span className="text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                        {profile.followersCount}
                      </span>
                      <span className="text-sm text-[#5C6472] dark:text-[#8B93A1]">followers</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("following")}
                      className="text-left hover:opacity-80 cursor-pointer flex items-baseline gap-1.5"
                    >
                      <span className="text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                        {profile.followingCount}
                      </span>
                      <span className="text-sm text-[#5C6472] dark:text-[#8B93A1]">following</span>
                    </button>
                  </div>

                  {/* Team Title, Bio & Trading Stats */}
                  <div className="space-y-2 max-w-2xl">
                    {profile.teamTitle && (
                      <div className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                        {profile.teamTitle}
                      </div>
                    )}

                    {profile.bio && (
                      <p className="text-sm text-[#262B35] dark:text-[#D5DBE5] leading-relaxed whitespace-pre-wrap">
                        {profile.bio}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6472] dark:text-[#8B93A1] tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#D6A63D]">
                        <Award className="w-3.5 h-3.5" />
                        {profile.xpPoints} XP
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#20B879]">
                        <Flame className="w-3.5 h-3.5" />
                        {profile.streakDays}d streak
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{profile.experienceLevel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{profile.tradingStyle}</span>
                      {profile.preferredMarkets?.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{profile.preferredMarkets.slice(0, 3).join(", ")}</span>
                        </>
                      )}
                    </div>

                    {!isMe && !canDmThisMember && (
                      <div className="flex items-center gap-1.5 text-[11px] text-[#5C6472] dark:text-[#8B93A1] pt-0.5">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Direct messages are only enabled with Super Admin &amp; CEO.</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Active 24h Note Showcase */}
              {profile.activity?.activeNote && (
                <div className="rounded-2xl border border-[#17C6B8]/30 bg-[#F4F7FA] dark:bg-[#141822] p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  {profile.activity.activeNote.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setLightboxImage(profile.activity!.activeNote!.imageUrl!)}
                      className="shrink-0 w-full sm:w-28 h-40 sm:h-28 rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-black cursor-pointer"
                    >
                      <img
                        src={profile.activity.activeNote.imageUrl}
                        alt="24h note media"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  )}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                        24h Note
                        {profile.activity.activeNote.symbolTag && (
                          <span className="ml-2 font-mono font-bold">
                            · ${profile.activity.activeNote.symbolTag}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-[#5C6472] dark:text-[#8B93A1]">
                        <Clock className="w-3 h-3" />
                        {formatExpiryRemaining(profile.activity.activeNote.expiresAt)}
                      </span>
                    </div>
                    {profile.activity.activeNote.text && (
                      <p className="text-sm text-[#0D1016] dark:text-white leading-relaxed whitespace-pre-wrap">
                        {profile.activity.activeNote.text}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
                  {error}
                </div>
              )}
            </section>

            {/* Full-Width Hairline Tab Bar */}
            <div className="border-t border-black/10 dark:border-white/10">
              <div className="grid grid-cols-3 max-w-md mx-auto">
                {(
                  [
                    { id: "posts", label: "POSTS", icon: Grid },
                    { id: "followers", label: "FOLLOWERS", icon: Users },
                    { id: "following", label: "FOLLOWING", icon: UserCheck },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`py-3 text-[11px] font-bold tracking-wider inline-flex items-center justify-center gap-1.5 border-t-2 -mt-px transition cursor-pointer whitespace-nowrap ${
                        active
                          ? "border-[#0D1016] dark:border-white text-[#0D1016] dark:text-white"
                          : "border-transparent text-[#737B89] hover:text-[#0D1016] dark:hover:text-white"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tab Panels */}
            {activeTab === "posts" && (
              <div>
                {recentPosts.length === 0 ? (
                  <div className="py-16 text-center text-sm text-[#5C6472] dark:text-[#8B93A1]">
                    No posts yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1 sm:gap-2">
                    {recentPosts.map((post) => (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => setSelectedPost(post)}
                        className="aspect-square relative rounded-md sm:rounded-xl overflow-hidden bg-[#F4F6F9] dark:bg-[#141821] border border-black/5 dark:border-white/8 group cursor-pointer text-left"
                      >
                        {post.imageUrl ? (
                          <img
                            src={post.imageUrl}
                            alt="Member post"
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
                          <div className="w-full h-full p-3 flex items-center justify-center text-center bg-gradient-to-br from-[#F4F6F9] to-[#E6EBF2] dark:from-[#161B26] dark:to-[#0E121A]">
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

            {activeTab === "followers" && (
              <div className="divide-y divide-black/8 dark:divide-white/10 border-y border-black/8 dark:border-white/10">
                {profile.followersList.length === 0 ? (
                  <div className="py-12 text-center text-sm text-[#5C6472] dark:text-[#8B93A1]">
                    No followers yet.
                  </div>
                ) : (
                  profile.followersList.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => onSelectMember(person.id)}
                      className="w-full flex items-center gap-3.5 py-3.5 px-2 hover:bg-black/3 dark:hover:bg-white/4 transition text-left cursor-pointer"
                    >
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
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
                          <span className="text-sm font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                            {person.displayName}
                          </span>
                          <RoleBadge role={person.role} />
                        </div>
                        <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                          @{person.handle}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#8B93A1] shrink-0" />
                    </button>
                  ))
                )}
              </div>
            )}

            {activeTab === "following" && (
              <div className="divide-y divide-black/8 dark:divide-white/10 border-y border-black/8 dark:border-white/10">
                {profile.followingList.length === 0 ? (
                  <div className="py-12 text-center text-sm text-[#5C6472] dark:text-[#8B93A1]">
                    Not following anyone yet.
                  </div>
                ) : (
                  profile.followingList.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => onSelectMember(person.id)}
                      className="w-full flex items-center gap-3.5 py-3.5 px-2 hover:bg-black/3 dark:hover:bg-white/4 transition text-left cursor-pointer"
                    >
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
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
                          <span className="text-sm font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                            {person.displayName}
                          </span>
                          <RoleBadge role={person.role} />
                        </div>
                        <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                          @{person.handle}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#8B93A1] shrink-0" />
                    </button>
                  ))
                )}
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* Post Detail Lightbox */}
      {selectedPost && profile && (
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
                  @{profile.handle}
                </span>
                <RoleBadge role={profile.role} membershipTier={profile.membershipTier} />
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                aria-label="Close post"
                className="p-1 text-[#5C6472] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {selectedPost.imageUrl && (
              <img
                src={selectedPost.imageUrl}
                alt="Post media"
                referrerPolicy="no-referrer"
                className="w-full max-h-96 object-cover bg-black"
              />
            )}
            {selectedPost.videoUrl && (
              <video
                src={selectedPost.videoUrl}
                controls
                playsInline
                className="w-full max-h-96 bg-black"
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

      {/* Full-Screen Note Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Close image"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="24h note media"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[88dvh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
