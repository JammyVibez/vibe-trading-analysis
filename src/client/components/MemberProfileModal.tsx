import React, { useEffect, useState } from "react";
import {
  Award,
  Flame,
  Grid,
  Loader2,
  Lock,
  MessageCircle,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { apiRequest, canClientMessageMember } from "../apiClient";
import { PublicMemberProfile, UserRole } from "../types";
import { RoleBadge } from "./RoleBadge";

interface MemberProfileModalProps {
  memberId: string | null;
  currentUserId: string;
  currentUserRole?: UserRole;
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
  onMessageMember: (threadId: string) => void;
  onFollowUpdated?: () => void;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  memberId,
  currentUserId,
  currentUserRole,
  onClose,
  onSelectMember,
  onMessageMember,
  onFollowUpdated,
}) => {
  const [profile, setProfile] = useState<PublicMemberProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [dmBusy, setDmBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<"posts" | "followers" | "following">("posts");

  useEffect(() => {
    if (!memberId) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveTab("posts");
    apiRequest<{ member: PublicMemberProfile }>(`/api/members/${encodeURIComponent(memberId)}`)
      .then((res) => {
        if (!cancelled) setProfile(res.member);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load member profile.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  if (!memberId) return null;

  const isMe = profile?.id === currentUserId || memberId === currentUserId;
  const canDmThisMember = profile ? canClientMessageMember(currentUserRole, profile.role) : false;

  const toggleFollow = async () => {
    if (!profile || followBusy || isMe) return;
    setFollowBusy(true);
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
    try {
      const res = await apiRequest<{ thread: { id: string } }>("/api/dm/threads", "POST", {
        recipientId: profile.id,
        subject: `Chat with ${profile.displayName}`,
      });
      if (res?.thread?.id) {
        onClose();
        onMessageMember(res.thread.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open direct message.");
    } finally {
      setDmBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#0C0E13] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Instagram-style Modal Top Bar */}
        <div className="px-5 py-3.5 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-bold text-[#0D1016] dark:text-white truncate">
              {profile ? `@${profile.handle}` : "Trader Profile"}
            </span>
            {profile && (
              <RoleBadge role={profile.role} membershipTier={profile.membershipTier} />
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close member profile"
            className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#5C6472] dark:text-[#8B93A1] cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-[#5C6472] dark:text-[#8B93A1]">
              <Loader2 className="w-6 h-6 animate-spin text-[#17C6B8]" />
              <span className="text-xs font-medium">Loading profile...</span>
            </div>
          ) : error && !profile ? (
            <div className="py-12 text-center">
              <p className="text-sm text-[#D95550]">{error}</p>
            </div>
          ) : profile ? (
            <>
              {/* Instagram Profile Header: Circular Avatar with Ring + Posts/Followers/Following */}
              <div className="flex items-center gap-5 sm:gap-7">
                <div className="p-[3px] rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] shrink-0">
                  <div
                    className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-[3px] border-white dark:border-[#0C0E13] flex items-center justify-center text-2xl font-display font-bold text-white overflow-hidden"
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

                <div className="flex-1 grid grid-cols-3 gap-2 text-center">
                  <button
                    type="button"
                    onClick={() => setActiveTab("posts")}
                    className="py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <div className="text-base sm:text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                      {profile.activity?.postsCount ?? 0}
                    </div>
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">posts</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("followers")}
                    className="py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <div className="text-base sm:text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                      {profile.followersCount}
                    </div>
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">followers</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("following")}
                    className="py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <div className="text-base sm:text-lg font-bold text-[#0D1016] dark:text-white tabular-nums">
                      {profile.followingCount}
                    </div>
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">following</div>
                  </button>
                </div>
              </div>

              {/* Name + RoleBadge + Bio + Trading Info */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-[#0D1016] dark:text-white">
                    {profile.displayName}
                  </h2>
                  <RoleBadge role={profile.role} membershipTier={profile.membershipTier} />
                  {profile.followsMe && !isMe && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/5 dark:bg-white/10 text-[#5C6472] dark:text-[#9CA5B4]">
                      Follows you
                    </span>
                  )}
                </div>

                {profile.teamTitle && (
                  <div className="text-xs font-medium text-[#5C6472] dark:text-[#8B93A1]">
                    {profile.teamTitle}
                  </div>
                )}

                {profile.bio && (
                  <p className="text-xs sm:text-sm text-[#262B35] dark:text-[#D5DBE5] leading-relaxed whitespace-pre-wrap">
                    {profile.bio}
                  </p>
                )}

                <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#D6A63D]">
                    <Award className="w-3.5 h-3.5" />
                    {profile.xpPoints} XP
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#20B879]">
                    <Flame className="w-3.5 h-3.5" />
                    {profile.streakDays}d streak
                  </span>
                  <span>·</span>
                  <span>{profile.experienceLevel}</span>
                  <span>·</span>
                  <span>{profile.tradingStyle}</span>
                </div>
              </div>

              {/* Instagram Action Buttons (Follow + Strict Exec-only Message) */}
              {!isMe && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={followBusy}
                      onClick={() => void toggleFollow()}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        profile.isFollowing
                          ? "bg-[#EFEFEF] dark:bg-[#262A34] text-[#0D1016] dark:text-white hover:opacity-90"
                          : "bg-[#0095F6] hover:bg-[#1877F2] text-white"
                      }`}
                    >
                      {followBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : profile.isFollowing ? (
                        <UserCheck className="w-4 h-4" />
                      ) : (
                        <UserPlus className="w-4 h-4" />
                      )}
                      {profile.isFollowing ? "Following" : profile.followsMe ? "Follow Back" : "Follow"}
                    </button>

                    {canDmThisMember && (
                      <button
                        type="button"
                        disabled={dmBusy}
                        onClick={() => void startDirectMessage()}
                        className="flex-1 py-2 rounded-xl text-xs font-bold bg-[#EFEFEF] dark:bg-[#262A34] text-[#0D1016] dark:text-white hover:opacity-90 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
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
                  {!canDmThisMember && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Direct messages are only enabled with Super Admin &amp; CEO.</span>
                    </div>
                  )}
                </div>
              )}

              {error && <p className="text-xs text-[#D95550]">{error}</p>}

              {/* Instagram-style Tab Selector */}
              <div className="border-t border-black/10 dark:border-white/10">
                <div className="grid grid-cols-3">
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
                        className={`py-2.5 text-[11px] font-bold tracking-wider inline-flex items-center justify-center gap-1.5 border-t-2 -mt-px transition cursor-pointer ${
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

              {/* Tab Content: 3-col Instagram Grid or Followers/Following */}
              <div>
                {activeTab === "posts" && (
                  <>
                    {(profile.activity?.recentPosts || []).length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
                        No posts yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
                        {profile.activity?.recentPosts.map((post) => (
                          <div
                            key={post.id}
                            className="aspect-square relative rounded-md overflow-hidden bg-[#F4F6F9] dark:bg-[#141821] border border-black/5 dark:border-white/5 group"
                          >
                            {post.imageUrl ? (
                              <img
                                src={post.imageUrl}
                                alt="Post"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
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
                                <Video className="w-4 h-4 text-white absolute top-1.5 right-1.5 drop-shadow" />
                              </>
                            ) : (
                              <div className="w-full h-full p-2.5 flex items-center justify-center text-center bg-gradient-to-br from-[#F4F6F9] to-[#E6EBF2] dark:from-[#161B26] dark:to-[#0E121A]">
                                <p className="text-[11px] text-[#0D1016] dark:text-[#E5E8EE] line-clamp-5 leading-snug">
                                  {post.text}
                                </p>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {activeTab === "followers" && (
                  <div className="space-y-2">
                    {profile.followersList.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
                        No followers yet.
                      </div>
                    ) : (
                      profile.followersList.map((person) => (
                        <button
                          key={person.id}
                          type="button"
                          onClick={() => onSelectMember(person.id)}
                          className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] hover:ring-1 hover:ring-[#17C6B8]/40 transition text-left cursor-pointer"
                        >
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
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
                              <span className="text-xs font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                                {person.displayName}
                              </span>
                              <RoleBadge role={person.role} />
                            </div>
                            <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                              @{person.handle}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {activeTab === "following" && (
                  <div className="space-y-2">
                    {profile.followingList.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
                        Not following anyone yet.
                      </div>
                    ) : (
                      profile.followingList.map((person) => (
                        <button
                          key={person.id}
                          type="button"
                          onClick={() => onSelectMember(person.id)}
                          className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] hover:ring-1 hover:ring-[#17C6B8]/40 transition text-left cursor-pointer"
                        >
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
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
                              <span className="text-xs font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                                {person.displayName}
                              </span>
                              <RoleBadge role={person.role} />
                            </div>
                            <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                              @{person.handle}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
