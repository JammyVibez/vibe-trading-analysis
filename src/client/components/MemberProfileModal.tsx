import React, { useEffect, useState } from "react";
import {
  Award,
  BookOpen,
  Check,
  Flame,
  Loader2,
  MessageCircle,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { apiRequest, formatRoleLabel } from "../apiClient";
import { PublicMemberProfile } from "../types";

interface MemberProfileModalProps {
  memberId: string | null;
  currentUserId: string;
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
  onMessageMember: (threadId: string) => void;
  onFollowUpdated?: () => void;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  memberId,
  currentUserId,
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
  const [activeTab, setActiveTab] = useState<"activity" | "followers" | "following">("activity");

  useEffect(() => {
    if (!memberId) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveTab("activity");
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
    if (!profile || dmBusy || isMe) return;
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
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#0C0E13] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-20 bg-gradient-to-r from-[#0B847A]/25 via-[#17C6B8]/15 to-[#D6A63D]/20 relative shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close member profile"
            className="absolute top-3.5 right-3.5 p-2 rounded-xl bg-black/40 text-white hover:bg-black/60 transition cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="px-6 pb-6 -mt-10 overflow-y-auto flex-1">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-[#5C6472] dark:text-[#8B93A1]">
              <Loader2 className="w-6 h-6 animate-spin text-[#17C6B8]" />
              <span className="text-xs font-medium">Loading trader profile...</span>
            </div>
          ) : error && !profile ? (
            <div className="py-12 text-center">
              <p className="text-sm text-[#D95550]">{error}</p>
            </div>
          ) : profile ? (
            <>
              <div className="flex items-end justify-between gap-4">
                <div
                  className="w-20 h-20 rounded-2xl border-4 border-white dark:border-[#0C0E13] flex items-center justify-center text-2xl font-display font-bold text-white shadow-xl overflow-hidden shrink-0"
                  style={{ backgroundColor: profile.avatarColor || "#17C6B8" }}
                >
                  {profile.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={profile.displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    profile.displayName.slice(0, 1).toUpperCase()
                  )}
                </div>

                {!isMe && (
                  <div className="flex items-center gap-2 pb-1">
                    <button
                      type="button"
                      disabled={followBusy}
                      onClick={() => void toggleFollow()}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                        profile.isFollowing
                          ? "bg-[#F4F6F9] dark:bg-[#171B24] text-[#0D1016] dark:text-[#F5F5F5] border border-black/10 dark:border-white/15 hover:border-[#D95550]/50"
                          : "bg-[#17C6B8] hover:bg-[#14B5A8] text-[#07090C] shadow-md shadow-[#17C6B8]/20"
                      }`}
                    >
                      {followBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : profile.isFollowing ? (
                        <UserCheck className="w-4 h-4 text-[#17C6B8]" />
                      ) : (
                        <UserPlus className="w-4 h-4" />
                      )}
                      {profile.isFollowing ? "Following" : profile.followsMe ? "Follow Back" : "Follow"}
                    </button>

                    <button
                      type="button"
                      disabled={dmBusy}
                      onClick={() => void startDirectMessage()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#0D1016] dark:bg-white text-white dark:text-[#08090B] hover:opacity-90 transition cursor-pointer"
                    >
                      {dmBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageCircle className="w-4 h-4" />
                      )}
                      Message
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    {profile.displayName}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-[#17C6B8]/15 text-[#0B847A] dark:text-[#17C6B8]">
                    {formatRoleLabel(profile.role)}
                  </span>
                  {profile.followsMe && !isMe && (
                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-black/5 dark:bg-white/10 text-[#5C6472] dark:text-[#9CA5B4]">
                      Follows you
                    </span>
                  )}
                </div>
                <div className="text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mt-0.5">
                  @{profile.handle}
                  {profile.teamTitle ? ` · ${profile.teamTitle}` : ""}
                </div>
              </div>

              {profile.bio && (
                <p className="mt-3 text-xs sm:text-sm text-[#39414E] dark:text-[#C4CBD6] leading-relaxed">
                  {profile.bio}
                </p>
              )}

              {/* Metrics row */}
              <div className="mt-4 grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("followers")}
                  className="p-2.5 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] text-center hover:ring-1 hover:ring-[#17C6B8]/40 transition cursor-pointer"
                >
                  <div className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    {profile.followersCount}
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">Followers</div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("following")}
                  className="p-2.5 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] text-center hover:ring-1 hover:ring-[#17C6B8]/40 transition cursor-pointer"
                >
                  <div className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    {profile.followingCount}
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">Following</div>
                </button>
                <div className="p-2.5 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] text-center">
                  <div className="text-base font-display font-bold text-[#D6A63D] inline-flex items-center gap-1">
                    <Award className="w-3.5 h-3.5" />
                    {profile.xpPoints}
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">XP</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] text-center">
                  <div className="text-base font-display font-bold text-[#20B879] inline-flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    {profile.streakDays}d
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">Streak</div>
                </div>
              </div>

              {/* Trading snapshot */}
              <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                <span className="px-2.5 py-1 rounded-xl bg-black/5 dark:bg-white/5 text-[#5C6472] dark:text-[#9CA5B4] font-medium">
                  Level: <strong className="text-[#0D1016] dark:text-white">{profile.experienceLevel}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-black/5 dark:bg-white/5 text-[#5C6472] dark:text-[#9CA5B4] font-medium">
                  Style: <strong className="text-[#0D1016] dark:text-white">{profile.tradingStyle}</strong>
                </span>
                {profile.activity && (
                  <span className="px-2.5 py-1 rounded-xl bg-black/5 dark:bg-white/5 text-[#5C6472] dark:text-[#9CA5B4] font-medium inline-flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-[#17C6B8]" />
                    {profile.activity.enrolledCoursesCount} courses · {profile.activity.postsCount} posts
                  </span>
                )}
              </div>

              {error && <p className="mt-2 text-xs text-[#D95550]">{error}</p>}

              {/* Tabs: Activity / Followers / Following */}
              <div className="mt-5 flex border-b border-black/10 dark:border-white/10 gap-5">
                {(
                  [
                    { id: "activity", label: "Activity", icon: Sparkles },
                    { id: "followers", label: `Followers (${profile.followersCount})`, icon: Users },
                    { id: "following", label: `Following (${profile.followingCount})`, icon: Check },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`pb-2.5 text-xs font-bold inline-flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
                        active
                          ? "border-[#17C6B8] text-[#0B847A] dark:text-[#17C6B8]"
                          : "border-transparent text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-white"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 space-y-2.5">
                {activeTab === "activity" && (
                  <>
                    {(profile.activity?.recentPosts || []).length === 0 ? (
                      <div className="py-6 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
                        No recent public community posts yet.
                      </div>
                    ) : (
                      profile.activity?.recentPosts.map((post) => (
                        <div
                          key={post.id}
                          className="p-3 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] border border-black/5 dark:border-white/5"
                        >
                          <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] mb-1">
                            {new Date(post.createdAt).toLocaleString()}
                          </div>
                          {post.text && (
                            <p className="text-xs text-[#0D1016] dark:text-[#E5E8EE] whitespace-pre-wrap">
                              {post.text}
                            </p>
                          )}
                          {post.imageUrl && (
                            <img
                              src={post.imageUrl}
                              alt="Member post"
                              className="mt-2 max-h-40 rounded-xl object-cover"
                            />
                          )}
                          {post.videoUrl && (
                            <video
                              src={post.videoUrl}
                              controls
                              playsInline
                              className="mt-2 max-h-40 w-full rounded-xl bg-black"
                            />
                          )}
                        </div>
                      ))
                    )}
                  </>
                )}

                {activeTab === "followers" && (
                  <>
                    {profile.followersList.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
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
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
                            style={{ backgroundColor: person.avatarColor || "#17C6B8" }}
                          >
                            {person.avatarUrl ? (
                              <img src={person.avatarUrl} alt={person.displayName} className="w-full h-full object-cover" />
                            ) : (
                              person.displayName.slice(0, 1).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                              {person.displayName}
                            </div>
                            <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                              @{person.handle} · {formatRoleLabel(person.role)}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </>
                )}

                {activeTab === "following" && (
                  <>
                    {profile.followingList.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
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
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
                            style={{ backgroundColor: person.avatarColor || "#17C6B8" }}
                          >
                            {person.avatarUrl ? (
                              <img src={person.avatarUrl} alt={person.displayName} className="w-full h-full object-cover" />
                            ) : (
                              person.displayName.slice(0, 1).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                              {person.displayName}
                            </div>
                            <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                              @{person.handle} · {formatRoleLabel(person.role)}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
