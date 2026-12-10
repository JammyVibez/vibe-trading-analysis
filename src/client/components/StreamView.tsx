import React, { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Bookmark,
  Flag,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
  Share,
  ShieldAlert,
  Smile,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  apiRequest,
  isClientStaffRole,
  uploadMediaFromDevice,
} from "../apiClient";
import {
  CommunityMessageView,
  CommunitySpaceView,
  PlatformViewTab,
  UserProfile,
} from "../types";
import { RoleBadge } from "./RoleBadge";
import { TelegramEmojiPicker } from "./TelegramEmoji";

interface StreamViewProps {
  user: UserProfile;
  onNavigate: (
    tab: PlatformViewTab,
    context?: { threadId?: string; memberId?: string }
  ) => void;
}

function relativeTimeLabel(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export const StreamView: React.FC<StreamViewProps> = ({ user, onNavigate }) => {
  const isStaff = isClientStaffRole(user.role);

  const [shareNote, setShareNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Success Stories (X.com timeline feed backed by real community space)
  const [storiesSpaceId, setStoriesSpaceId] = useState<string>("");
  const [stories, setStories] = useState<CommunityMessageView[]>([]);
  const [storiesLoading, setStoriesLoading] = useState(true);
  const [storiesTab, setStoriesTab] = useState<"for_you" | "following" | "bookmarked">("for_you");
  const [followedAuthors, setFollowedAuthors] = useState<Record<string, boolean>>({});
  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [openReplyPostId, setOpenReplyPostId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replySending, setReplySending] = useState(false);

  // Inline X.com Composer
  const [winText, setWinText] = useState("");
  const [winImageUrl, setWinImageUrl] = useState("");
  const [winVideoUrl, setWinVideoUrl] = useState("");
  const [winUploading, setWinUploading] = useState(false);
  const [winSubmitting, setWinSubmitting] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  const loadSuccessStories = async () => {
    setStoriesLoading(true);
    try {
      const spRes = await apiRequest<{ spaces: CommunitySpaceView[] }>("/api/community/spaces");
      const target =
        (spRes.spaces || []).find(
          (s) =>
            s.category === "Success Stories" ||
            s.name.toLowerCase().includes("success") ||
            s.id === "spc_success_stories"
        ) || (spRes.spaces || [])[0];
      if (!target) {
        setStories([]);
        return;
      }
      setStoriesSpaceId(target.id);
      if (!target.locked) {
        const msgRes = await apiRequest<{ messages: CommunityMessageView[] }>(
          `/api/community/spaces/${target.id}/messages`
        );
        setStories([...(msgRes.messages || [])].reverse());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStoriesLoading(false);
    }
  };

  useEffect(() => {
    void loadSuccessStories();
    const onLive = (evt: Event) => {
      const detail = (evt as CustomEvent).detail as { type?: string; spaceId?: string } | undefined;
      if (detail?.type === "community:message" && (!storiesSpaceId || detail.spaceId === storiesSpaceId)) {
        void loadSuccessStories();
      }
    };
    window.addEventListener("dpx:platform-event", onLive);
    return () => window.removeEventListener("dpx:platform-event", onLive);
  }, [storiesSpaceId]);

  const handleFollowCreator = async (creatorId: string) => {
    try {
      const out = await apiRequest<{ following: boolean }>(
        `/api/members/${creatorId}/follow`,
        "POST"
      );
      setFollowedAuthors((prev) => ({ ...prev, [creatorId]: out.following }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update follow status.");
    }
  };

  const handleReactStory = async (msgId: string, emoji: string) => {
    if (!storiesSpaceId) return;
    try {
      const out = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${storiesSpaceId}/messages/${msgId}/react`,
        "POST",
        { emoji }
      );
      setStories((prev) => prev.map((m) => (m.id === msgId ? out.message : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update reaction.");
    }
  };

  const handleRepostStory = async (msgId: string) => {
    if (!storiesSpaceId) return;
    try {
      const out = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${storiesSpaceId}/messages/${msgId}/repost`,
        "POST"
      );
      setStories((prev) => prev.map((m) => (m.id === msgId ? out.message : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not repost right now.");
    }
  };

  const handleBookmarkStory = async (msgId: string) => {
    if (!storiesSpaceId) return;
    try {
      const out = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${storiesSpaceId}/messages/${msgId}/bookmark`,
        "POST"
      );
      setStories((prev) => prev.map((m) => (m.id === msgId ? out.message : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not bookmark right now.");
    }
  };

  const handleDeleteStoryPost = async (msgId: string) => {
    if (!storiesSpaceId) return;
    setOpenMenuPostId(null);
    try {
      await apiRequest(
        `/api/community/spaces/${storiesSpaceId}/messages/${msgId}`,
        "DELETE"
      );
      setStories((prev) => prev.filter((m) => m.id !== msgId && m.replyToId !== msgId));
      setShareNote("Post removed.");
      window.setTimeout(() => setShareNote(null), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleReportStoryPost = async (st: CommunityMessageView) => {
    setOpenMenuPostId(null);
    try {
      await apiRequest("/api/reports/content", "POST", {
        targetType: "community_message",
        targetId: st.id,
        spaceId: storiesSpaceId,
        reason: "Reported from DPX Success Stories",
        snippet: st.text.slice(0, 120),
      });
      setShareNote("Post reported to DPX moderation.");
      window.setTimeout(() => setShareNote(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit report.");
    }
  };

  const handleSendStoryReply = async (e: React.FormEvent, parentId: string) => {
    e.preventDefault();
    if (!storiesSpaceId || !replyDraft.trim()) return;
    setReplySending(true);
    try {
      const res = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${storiesSpaceId}/messages`,
        "POST",
        {
          text: replyDraft.trim(),
          replyToId: parentId,
        }
      );
      setStories((prev) => [res.message, ...prev]);
      setReplyDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReplySending(false);
    }
  };

  const handleWinMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setWinUploading(true);
    setError(null);
    try {
      const asset = await uploadMediaFromDevice(file, "any");
      if (asset.mediaType === "video") {
        setWinVideoUrl(asset.url);
        setWinImageUrl("");
      } else {
        setWinImageUrl(asset.url);
        setWinVideoUrl("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload media from device.");
    } finally {
      setWinUploading(false);
    }
  };

  const handleShareWin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storiesSpaceId || (!winText.trim() && !winImageUrl && !winVideoUrl)) return;
    setWinSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${storiesSpaceId}/messages`,
        "POST",
        {
          text: winText.trim(),
          imageUrl: winImageUrl || undefined,
          videoUrl: winVideoUrl || undefined,
        }
      );
      setStories((prev) => [res.message, ...prev]);
      setWinText("");
      setWinImageUrl("");
      setWinVideoUrl("");
      setEmojiPickerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setWinSubmitting(false);
    }
  };

  const topLevelStories = useMemo(() => {
    const parents = stories.filter((s) => !s.replyToId);
    if (storiesTab === "following") {
      return parents.filter((s) => followedAuthors[s.userId] || s.userId === user.id);
    }
    if (storiesTab === "bookmarked") {
      return parents.filter((s) => (s.bookmarkedBy || []).includes(user.id));
    }
    return parents;
  }, [stories, storiesTab, followedAuthors, user.id]);

  const repliesByParentId = useMemo(() => {
    const map = new Map<string, CommunityMessageView[]>();
    for (const s of stories) {
      if (!s.replyToId) continue;
      const list = map.get(s.replyToId) || [];
      list.push(s);
      map.set(s.replyToId, list);
    }
    return map;
  }, [stories]);

  const myInitials = (user.displayName || user.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] bg-white dark:bg-[#0B0D12]">
      {shareNote && (
        <div className="px-4 sm:px-6 lg:px-8 py-2.5 border-b border-[#1D9BF0]/30 bg-[#1D9BF0]/10 text-xs text-[#1D9BF0] font-semibold">
          {shareNote}
        </div>
      )}

      {error && (
        <div className="px-4 sm:px-6 lg:px-8 py-2.5 border-b border-[#E05C65]/30 bg-[#E05C65]/10 text-xs text-[#CF444E] dark:text-[#E05C65] flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 hover:opacity-75 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Full-Width Natural Timeline (No Outer Card Wrapper) */}
      <div className="w-full">
        {/* Sticky Top Header + Timeline Tabs */}
        <div className="sticky top-14 z-20 bg-white/90 dark:bg-[#0B0D12]/90 backdrop-blur-md border-b border-[#EFF3F4] dark:border-[#20242C]">
          <div className="px-4 sm:px-6 lg:px-8 pt-4 pb-2.5 flex items-center justify-between gap-3">
            <div>
              <h1 className="text-lg sm:text-xl font-display font-bold text-[#0F1419] dark:text-[#E7E9EA] leading-tight">
                Success Stories
              </h1>
              <p className="text-xs text-[#536471] dark:text-[#8B93A1]">
                Verified member trade wins, payout proofs &amp; lessons
              </p>
            </div>
            <div className="text-xs font-mono text-[#536471] dark:text-[#8B93A1] tabular-nums">
              {topLevelStories.length} posts
            </div>
          </div>

          <div className="grid grid-cols-3 border-t border-[#EFF3F4] dark:border-[#1B1F27]">
            {(
              [
                { id: "for_you", label: "For You" },
                { id: "following", label: "Following" },
                { id: "bookmarked", label: "Bookmarked" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStoriesTab(t.id)}
                className="py-3 text-[13px] font-bold relative hover:bg-[#EFF3F4]/60 dark:hover:bg-white/[0.04] transition cursor-pointer"
              >
                <span
                  className={
                    storiesTab === t.id
                      ? "text-[#0F1419] dark:text-[#E7E9EA]"
                      : "text-[#536471] dark:text-[#8B93A1]"
                  }
                >
                  {t.label}
                </span>
                {storiesTab === t.id && (
                  <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-[3px] rounded-full bg-[#1D9BF0]" />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Full-Width Inline Composer */}
        <form
          onSubmit={handleShareWin}
          className="px-4 sm:px-6 lg:px-8 py-4 border-b border-[#EFF3F4] dark:border-[#20242C] flex items-start gap-3.5"
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover shrink-0"
            />
          ) : (
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold text-black shrink-0"
              style={{ backgroundColor: user.avatarColor || "#17C6B8" }}
            >
              {myInitials}
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-2.5">
            {user.isMuted && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  Your account is currently muted
                  {user.mutedUntil ? ` until ${new Date(user.mutedUntil).toLocaleString()}` : ""}
                  {user.muteReason ? ` (${user.muteReason})` : ""}. Posting and replies are disabled.
                </span>
              </div>
            )}
            <textarea
              rows={3}
              value={winText}
              disabled={Boolean(user.isMuted)}
              onChange={(e) => setWinText(e.target.value)}
              placeholder="What's your trading win or lesson today? Tag $BTC $EURUSD #DPX..."
              className="w-full min-h-[88px] resize-y rounded-2xl border border-[#CFD9DE] dark:border-[#2F3336] bg-[#F7F9F9] dark:bg-[#141922] px-3.5 py-2.5 text-[15px] text-[#0F1419] dark:text-[#E7E9EA] placeholder:text-[#536471] dark:placeholder:text-[#8B93A1] focus:border-[#1D9BF0] focus:bg-white dark:focus:bg-[#0E131B] focus:outline-none leading-relaxed transition disabled:opacity-60"
            />

            {(winImageUrl || winVideoUrl) && (
              <div className="relative rounded-2xl overflow-hidden border border-[#CFD9DE] dark:border-[#2F3336] bg-black max-h-64">
                {winVideoUrl ? (
                  <video src={winVideoUrl} controls playsInline className="w-full max-h-64 object-contain" />
                ) : (
                  <img src={winImageUrl} alt="Upload preview" className="w-full max-h-64 object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setWinImageUrl("");
                    setWinVideoUrl("");
                  }}
                  aria-label="Remove media"
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {emojiPickerOpen && !user.isMuted && (
              <div className="relative z-20">
                <TelegramEmojiPicker
                  onSelect={(emoji) => setWinText((t) => `${t}${emoji}`)}
                  onClose={() => setEmojiPickerOpen(false)}
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#EFF3F4] dark:border-[#2F3336]">
              <div className="flex items-center gap-1">
                <label
                  title="Attach chart screenshot or clip"
                  className={`w-9 h-9 rounded-full hover:bg-[#1D9BF0]/10 text-[#1D9BF0] inline-flex items-center justify-center ${
                    user.isMuted ? "opacity-45 cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  {winUploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4.5 h-4.5" />
                  )}
                  <input
                    type="file"
                    accept="image/*,video/*"
                    disabled={winUploading || Boolean(user.isMuted)}
                    onChange={(e) => void handleWinMediaUpload(e)}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  disabled={Boolean(user.isMuted)}
                  onClick={() => setEmojiPickerOpen((v) => !v)}
                  title="Add animated emoji"
                  className="w-9 h-9 rounded-full hover:bg-[#1D9BF0]/10 text-[#1D9BF0] inline-flex items-center justify-center cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Smile className="w-4.5 h-4.5" />
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                {winText.length > 0 && (
                  <span className="text-[11px] font-mono text-[#536471] dark:text-[#71767B] tabular-nums">
                    {winText.length}/500
                  </span>
                )}
                <button
                  type="submit"
                  disabled={
                    Boolean(user.isMuted) ||
                    winSubmitting ||
                    winUploading ||
                    !storiesSpaceId ||
                    (!winText.trim() && !winImageUrl && !winVideoUrl)
                  }
                  className="min-h-[34px] px-4 rounded-full bg-[#1D9BF0] hover:bg-[#1A8CD8] disabled:opacity-45 text-white text-xs font-bold cursor-pointer transition"
                >
                  {winSubmitting ? "Posting..." : "Post"}
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* Feed Timeline */}
        {storiesLoading && stories.length === 0 ? (
          <div className="divide-y divide-[#EFF3F4] dark:divide-[#20242C]">
            {[0, 1, 2].map((n) => (
              <div key={n} className="px-4 sm:px-6 lg:px-8 py-5 flex items-start gap-3 animate-pulse">
                <div className="w-10 h-10 rounded-full bg-[#EAECEF] dark:bg-[#1B1F28] shrink-0" />
                <div className="flex-1 space-y-2.5">
                  <div className="h-3.5 w-40 rounded bg-[#EAECEF] dark:bg-[#1B1F28]" />
                  <div className="h-3 w-full max-w-xl rounded bg-[#EAECEF] dark:bg-[#1B1F28]" />
                  <div className="h-3 w-2/3 max-w-md rounded bg-[#EAECEF] dark:bg-[#1B1F28]" />
                </div>
              </div>
            ))}
          </div>
        ) : topLevelStories.length === 0 ? (
          <div className="px-4 sm:px-6 lg:px-8 py-16 text-center space-y-3">
            <Trophy className="w-9 h-9 text-[#1D9BF0] mx-auto" />
            <div className="text-base font-display font-bold text-[#0F1419] dark:text-[#E7E9EA]">
              {storiesTab === "bookmarked"
                ? "Save posts for later"
                : storiesTab === "following"
                  ? "Follow traders to see their wins here"
                  : "No success stories posted yet"}
            </div>
            <p className="text-xs text-[#536471] dark:text-[#8B93A1] max-w-sm mx-auto">
              {storiesTab === "bookmarked"
                ? "Tap the bookmark icon on any win or chart breakdown to keep it in your collection."
                : "Share your disciplined setup review, passed quiz, or milestone above."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EFF3F4] dark:divide-[#20242C]">
            {topLevelStories.map((st) => {
              const displayName = st.userRole === "ceo" ? "CEO" : st.userName;
              const isVerified =
                st.isVerifiedAuthor ??
                (isClientStaffRole(st.userRole) ||
                  st.userRole === "investor" ||
                  st.userMembershipTier === "premium" ||
                  (st.reactions && Object.keys(st.reactions).length > 0));
              const isExecGold = st.userRole === "ceo" || st.userRole === "super_admin";
              const likeUids = st.reactions["❤️"] || [];
              const liked = likeUids.includes(user.id);
              const likeCount = likeUids.length;
              const repostList = st.repostedBy || [];
              const reposted = repostList.includes(user.id);
              const bookmarkList = st.bookmarkedBy || [];
              const bookmarked = bookmarkList.includes(user.id);
              const replies = repliesByParentId.get(st.id) || [];
              const replyExpanded = openReplyPostId === st.id;
              const canDeletePost = isStaff || st.userId === user.id;
              const following = followedAuthors[st.userId];

              const renderFormattedPostText = (raw: string) =>
                raw.split(/(\s+)/).map((tok, i) => {
                  if (/^[$#][A-Za-z0-9_]+$/.test(tok)) {
                    return (
                      <span key={i} className="text-[#1D9BF0] hover:underline font-medium">
                        {tok}
                      </span>
                    );
                  }
                  return <React.Fragment key={i}>{tok}</React.Fragment>;
                });

              return (
                <article
                  key={st.id}
                  className="px-4 sm:px-6 lg:px-8 py-4 hover:bg-[#F7F9F9]/70 dark:hover:bg-white/[0.025] transition relative"
                >
                  {reposted && (
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[#536471] dark:text-[#71767B] mb-1.5 pl-7">
                      <Repeat2 className="w-3.5 h-3.5 text-[#00BA7C]" />
                      <span>You reposted</span>
                    </div>
                  )}

                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate("member_profile", { memberId: st.userId })}
                      className="shrink-0 cursor-pointer"
                    >
                      {st.avatarUrl ? (
                        <img
                          src={st.avatarUrl}
                          alt={displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover"
                        />
                      ) : (
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold text-black"
                          style={{ backgroundColor: st.avatarColor || "#17C6B8" }}
                        >
                          {displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </button>

                    <div className="flex-1 min-w-0">
                      {/* X Header Row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap text-[14px]">
                          <button
                            type="button"
                            onClick={() => onNavigate("member_profile", { memberId: st.userId })}
                            className="font-bold text-[#0F1419] dark:text-[#E7E9EA] hover:underline truncate cursor-pointer"
                          >
                            {displayName}
                          </button>
                          {isVerified && (
                            <BadgeCheck
                              className={`w-4 h-4 shrink-0 ${
                                isExecGold ? "text-[#E2B714]" : "text-[#1D9BF0]"
                              }`}
                            />
                          )}
                          <RoleBadge
                            role={st.userRole}
                            membershipTier={st.userMembershipTier}
                          />
                          <span className="text-[13px] text-[#536471] dark:text-[#71767B] truncate">
                            @{st.userHandle} · {relativeTimeLabel(st.createdAt)}
                          </span>
                        </div>

                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuPostId((id) => (id === st.id ? null : st.id))
                            }
                            aria-label="Post options"
                            className="w-8 h-8 rounded-full hover:bg-[#1D9BF0]/10 hover:text-[#1D9BF0] text-[#536471] dark:text-[#71767B] inline-flex items-center justify-center cursor-pointer"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {openMenuPostId === st.id && (
                            <div className="absolute right-0 top-9 z-30 w-44 rounded-2xl bg-white dark:bg-[#000000] border border-[#EFF3F4] dark:border-[#2F3336] shadow-2xl py-1 text-xs font-bold">
                              {st.userId !== user.id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuPostId(null);
                                    void handleFollowCreator(st.userId);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left hover:bg-[#EFF3F4] dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                                >
                                  {following ? (
                                    <>
                                      <UserCheck className="w-3.5 h-3.5 text-[#1D9BF0]" />
                                      <span>Unfollow @{st.userHandle}</span>
                                    </>
                                  ) : (
                                    <>
                                      <UserPlus className="w-3.5 h-3.5" />
                                      <span>Follow @{st.userHandle}</span>
                                    </>
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleReportStoryPost(st)}
                                className="w-full px-3.5 py-2.5 text-left hover:bg-[#EFF3F4] dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                              >
                                <Flag className="w-3.5 h-3.5" />
                                <span>Report Post</span>
                              </button>
                              {canDeletePost && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteStoryPost(st.id)}
                                  className="w-full px-3.5 py-2.5 text-left text-rose-500 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete Post</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {st.text && (
                        <p className="mt-1 text-[15px] leading-[1.45] text-[#0F1419] dark:text-[#E7E9EA] whitespace-pre-wrap break-words">
                          {renderFormattedPostText(st.text)}
                        </p>
                      )}

                      {st.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxImageUrl(st.imageUrl || null)}
                          className="mt-2.5 block w-full rounded-2xl overflow-hidden border border-[#CFD9DE] dark:border-[#2F3336] cursor-pointer"
                        >
                          <img
                            src={st.imageUrl}
                            alt="Member win screenshot"
                            referrerPolicy="no-referrer"
                            className="w-full max-h-[420px] object-cover"
                          />
                        </button>
                      )}

                      {st.videoUrl && (
                        <div className="mt-2.5 rounded-2xl overflow-hidden border border-[#CFD9DE] dark:border-[#2F3336] bg-black">
                          <video
                            src={st.videoUrl}
                            controls
                            playsInline
                            className="w-full max-h-[420px] object-contain"
                          />
                        </div>
                      )}

                      {/* Authentic X.com 5-Action Engagement Row */}
                      <div className="mt-2.5 flex items-center justify-between max-w-md text-[#536471] dark:text-[#71767B] text-xs tabular-nums">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenReplyPostId((id) => (id === st.id ? null : st.id))
                          }
                          className="group inline-flex items-center gap-1.5 hover:text-[#1D9BF0] cursor-pointer"
                          title="Reply"
                        >
                          <span className="w-8 h-8 -ml-2 rounded-full group-hover:bg-[#1D9BF0]/10 inline-flex items-center justify-center">
                            <MessageCircle className="w-4 h-4" />
                          </span>
                          <span>{replies.length}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleRepostStory(st.id)}
                          className={`group inline-flex items-center gap-1.5 cursor-pointer ${
                            reposted ? "text-[#00BA7C] font-semibold" : "hover:text-[#00BA7C]"
                          }`}
                          title="Repost"
                        >
                          <span className="w-8 h-8 rounded-full group-hover:bg-[#00BA7C]/10 inline-flex items-center justify-center">
                            <Repeat2 className="w-4 h-4" />
                          </span>
                          <span>{repostList.length}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleReactStory(st.id, "❤️")}
                          className={`group inline-flex items-center gap-1.5 cursor-pointer ${
                            liked ? "text-[#F91880] font-semibold" : "hover:text-[#F91880]"
                          }`}
                          title="Like"
                        >
                          <span className="w-8 h-8 rounded-full group-hover:bg-[#F91880]/10 inline-flex items-center justify-center">
                            <Heart className={`w-4 h-4 ${liked ? "fill-current" : ""}`} />
                          </span>
                          <span>{likeCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleBookmarkStory(st.id)}
                          className={`group inline-flex items-center gap-1.5 cursor-pointer ${
                            bookmarked ? "text-[#1D9BF0] font-semibold" : "hover:text-[#1D9BF0]"
                          }`}
                          title="Bookmark"
                        >
                          <span className="w-8 h-8 rounded-full group-hover:bg-[#1D9BF0]/10 inline-flex items-center justify-center">
                            <Bookmark className={`w-4 h-4 ${bookmarked ? "fill-current" : ""}`} />
                          </span>
                          {bookmarkList.length > 0 && <span>{bookmarkList.length}</span>}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(
                              `${displayName} (@${st.userHandle}): ${st.text || window.location.href}`
                            );
                            setShareNote("Post copied to clipboard");
                            window.setTimeout(() => setShareNote(null), 2200);
                          }}
                          className="group w-8 h-8 rounded-full hover:bg-[#1D9BF0]/10 hover:text-[#1D9BF0] inline-flex items-center justify-center cursor-pointer"
                          title="Share"
                        >
                          <Share className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Inline Expandable Replies & Composer */}
                      {replyExpanded && (
                        <div className="mt-3 pt-3 border-t border-[#EFF3F4] dark:border-[#2F3336] space-y-2.5">
                          <form
                            onSubmit={(e) => void handleSendStoryReply(e, st.id)}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="text"
                              value={replyDraft}
                              disabled={Boolean(user.isMuted)}
                              onChange={(e) => setReplyDraft(e.target.value)}
                              placeholder={
                                user.isMuted
                                  ? "Muted accounts cannot reply"
                                  : `Post your reply to @${st.userHandle}`
                              }
                              className="flex-1 min-h-[38px] rounded-full border border-[#CFD9DE] dark:border-[#2F3336] bg-[#F7F9F9] dark:bg-[#141922] px-3.5 text-xs text-[#0F1419] dark:text-[#E7E9EA] placeholder:text-[#536471] dark:placeholder:text-[#8B93A1] outline-none focus:border-[#1D9BF0] focus:bg-white dark:focus:bg-[#0E131B] disabled:opacity-60"
                            />
                            <button
                              type="submit"
                              disabled={Boolean(user.isMuted) || replySending || !replyDraft.trim()}
                              className="px-4 min-h-[38px] rounded-full bg-[#1D9BF0] text-white text-xs font-bold disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              Reply
                            </button>
                          </form>

                          {replies.map((rep) => (
                            <div
                              key={rep.id}
                              className="pl-3 border-l-2 border-[#CFD9DE] dark:border-[#2F3336] py-1 flex items-start justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => onNavigate("member_profile", { memberId: rep.userId })}
                                    className="font-bold text-[#0F1419] dark:text-[#E7E9EA] hover:underline cursor-pointer"
                                  >
                                    {rep.userRole === "ceo" ? "CEO" : rep.userName}
                                  </button>
                                  {(isClientStaffRole(rep.userRole) || rep.userRole === "investor" || rep.userMembershipTier === "premium") && (
                                    <BadgeCheck
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        rep.userRole === "ceo" || rep.userRole === "super_admin"
                                          ? "text-[#E2B714]"
                                          : "text-[#1D9BF0]"
                                      }`}
                                    />
                                  )}
                                  <RoleBadge
                                    role={rep.userRole}
                                    membershipTier={rep.userMembershipTier}
                                  />
                                  <span className="text-[#536471] dark:text-[#71767B]">
                                    @{rep.userHandle} · {relativeTimeLabel(rep.createdAt)}
                                  </span>
                                </div>
                                <p className="text-[#0F1419] dark:text-[#E7E9EA] mt-0.5">
                                  {rep.text}
                                </p>
                              </div>
                              {(isStaff || rep.userId === user.id) && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteStoryPost(rep.id)}
                                  className="text-neutral-400 hover:text-rose-500 p-1 cursor-pointer shrink-0"
                                  title="Delete reply"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Image Lightbox */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            aria-label="Close photo"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="Full screen post media"
            className="max-w-full max-h-[88dvh] rounded-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
