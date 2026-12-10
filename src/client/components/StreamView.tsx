import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  Flag,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Play,
  Plus,
  Repeat2,
  Send,
  Share,
  Share2,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import {
  apiRequest,
  formatRoleLabel,
  isClientStaffRole,
  uploadMediaFromDevice,
} from "../apiClient";
import {
  CommunityMessageView,
  CommunitySpaceView,
  PlatformViewTab,
  StreamVideoView,
  UserProfile,
} from "../types";
import { MemberProfileModal } from "./MemberProfileModal";

interface StreamViewProps {
  user: UserProfile;
  onNavigate: (tab: PlatformViewTab, context?: { threadId?: string }) => void;
}

const STREAM_TABS = [
  { id: "for_you" as const, label: "For You" },
  { id: "following" as const, label: "Following" },
  { id: "educational" as const, label: "Educational" },
  { id: "trending" as const, label: "Trending" },
];

function toEmbedUrl(url: string): { kind: "iframe" | "video"; src: string } {
  try {
    const parsed = new URL(url.trim());
    if (parsed.hostname.includes("youtube.com")) {
      const v = parsed.searchParams.get("v");
      if (v) return { kind: "iframe", src: `https://www.youtube.com/embed/${v}` };
      if (parsed.pathname.startsWith("/embed/")) return { kind: "iframe", src: url };
    }
    if (parsed.hostname === "youtu.be") {
      const id = parsed.pathname.replace(/^\//, "");
      if (id) return { kind: "iframe", src: `https://www.youtube.com/embed/${id}` };
    }
    if (parsed.hostname.includes("vimeo.com")) {
      const id = parsed.pathname.split("/").filter(Boolean).pop();
      if (id) return { kind: "iframe", src: `https://player.vimeo.com/video/${id}` };
    }
  } catch {
    // fall back to video tag
  }
  return { kind: "video", src: url };
}

function relativeTimeLabel(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export const StreamView: React.FC<StreamViewProps> = ({ user, onNavigate }) => {
  const isStaff = isClientStaffRole(user.role);

  const [section, setSection] = useState<"stream" | "stories">("stream");
  const [tab, setTab] = useState<"for_you" | "following" | "educational" | "trending">("for_you");
  const [videos, setVideos] = useState<StreamVideoView[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentDrawerId, setCommentDrawerId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Success Stories (X.com / Twitter post cards backed by real community space)
  const [storiesSpaceId, setStoriesSpaceId] = useState<string>("");
  const [stories, setStories] = useState<CommunityMessageView[]>([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [storiesTab, setStoriesTab] = useState<"for_you" | "following" | "bookmarked">("for_you");
  const [followedAuthors, setFollowedAuthors] = useState<Record<string, boolean>>({});
  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [openReplyPostId, setOpenReplyPostId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replySending, setReplySending] = useState(false);
  const [winComposerOpen, setWinComposerOpen] = useState(false);
  const [winText, setWinText] = useState("");
  const [winImageUrl, setWinImageUrl] = useState("");
  const [winVideoUrl, setWinVideoUrl] = useState("");
  const [winUploading, setWinUploading] = useState(false);
  const [winSubmitting, setWinSubmitting] = useState(false);

  // Staff video upload modal (device uploads)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCaption, setNewCaption] = useState("");
  const [newVideoUrl, setNewVideoUrl] = useState("");
  const [newThumbUrl, setNewThumbUrl] = useState("");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [newCategory, setNewCategory] =
    useState<StreamVideoView["category"]>("Educational");
  const [newTier, setNewTier] = useState<"free" | "premium">("free");
  const [profileModalMemberId, setProfileModalMemberId] = useState<string | null>(null);

  const loadVideos = async (activeTab = tab) => {
    setLoading(true);
    try {
      const data = await apiRequest<{ videos: StreamVideoView[] }>(
        `/api/stream/videos?tab=${activeTab}`
      );
      setVideos(data.videos || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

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
    void loadVideos(tab);
  }, [tab]);

  useEffect(() => {
    if (section === "stories") {
      void loadSuccessStories();
    }
  }, [section]);

  const handleToggleLike = async (videoId: string) => {
    try {
      const out = await apiRequest<{ likesCount: number; likedByMe: boolean }>(
        `/api/stream/videos/${videoId}/like`,
        "POST"
      );
      setVideos((prev) =>
        prev.map((v) =>
          v.id === videoId ? { ...v, likesCount: out.likesCount, likedByMe: out.likedByMe } : v
        )
      );
    } catch {
      // ignore
    }
  };

  const handleFollowCreator = async (creatorId: string) => {
    try {
      const out = await apiRequest<{ following: boolean }>(
        `/api/members/${creatorId}/follow`,
        "POST"
      );
      setFollowedAuthors((prev) => ({ ...prev, [creatorId]: out.following }));
      setVideos((prev) =>
        prev.map((v) =>
          v.creatorId === creatorId ? { ...v, followingCreator: out.following } : v
        )
      );
    } catch {
      // ignore
    }
  };

  const handleShare = async (vid: StreamVideoView) => {
    try {
      await apiRequest(`/api/stream/videos/${vid.id}/track`, "POST", { action: "share" });
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${vid.title} — ${vid.videoUrl || window.location.href}`);
      }
      setShareNote(`Copied link for "${vid.title}"`);
      window.setTimeout(() => setShareNote(null), 2500);
      setVideos((prev) =>
        prev.map((v) => (v.id === vid.id ? { ...v, sharesCount: v.sharesCount + 1 } : v))
      );
    } catch {
      // ignore
    }
  };

  const handleReportVideo = async (vid: StreamVideoView) => {
    try {
      await apiRequest("/api/reports/content", "POST", {
        targetType: "stream_video",
        targetId: vid.id,
        reason: "User reported video from DPX Stream feed",
        snippet: vid.title,
      });
      setShareNote("Video reported to DPX moderation.");
      window.setTimeout(() => setShareNote(null), 2500);
    } catch {
      // ignore
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentDrawerId || !commentText.trim()) return;
    try {
      const res = await apiRequest<{ comments: StreamVideoView["comments"] }>(
        `/api/stream/videos/${commentDrawerId}/comments`,
        "POST",
        { text: commentText.trim() }
      );
      setVideos((prev) =>
        prev.map((v) => (v.id === commentDrawerId ? { ...v, comments: res.comments } : v))
      );
      setCommentText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStreamVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingVideo(true);
    setError(null);
    try {
      const asset = await uploadMediaFromDevice(file, "video");
      setNewVideoUrl(asset.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload video from device.");
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleStreamThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingThumb(true);
    setError(null);
    try {
      const asset = await uploadMediaFromDevice(file, "image");
      setNewThumbUrl(asset.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload thumbnail from device.");
    } finally {
      setUploadingThumb(false);
    }
  };

  const handlePublishVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newVideoUrl.trim()) return;
    try {
      const res = await apiRequest<{ video: StreamVideoView }>("/api/stream/videos", "POST", {
        title: newTitle.trim(),
        caption: newCaption.trim(),
        videoUrl: newVideoUrl.trim(),
        thumbnailUrl: newThumbUrl.trim() || undefined,
        category: newCategory,
        accessTier: newTier,
      });
      setVideos((prev) => [res.video, ...prev]);
      setUploadOpen(false);
      setNewTitle("");
      setNewCaption("");
      setNewVideoUrl("");
      setNewThumbUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
    } catch {
      // ignore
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
    } catch {
      // ignore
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
    } catch {
      // ignore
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

  const handleDeleteStreamVideo = async (videoId: string) => {
    try {
      await apiRequest(`/api/stream/videos/${encodeURIComponent(videoId)}`, "DELETE");
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      setShareNote("Stream clip deleted.");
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
    } catch {
      // ignore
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
      setWinComposerOpen(false);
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

  const activeCommentVideo = videos.find((v) => v.id === commentDrawerId) || null;

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-20 lg:pb-6">
      {/* Top Centered Dual Tabs matching reference Stream & Success Stories screenshot */}
      <div className="flex items-center justify-between gap-3">
        <div className="hidden sm:block text-xs font-mono uppercase tracking-wider text-[#17C6B8] font-bold">
          DPX MEDIA
        </div>

        <div className="flex items-center gap-6 mx-auto sm:mx-0">
          <button
            type="button"
            onClick={() => setSection("stream")}
            className={`pb-2 text-sm sm:text-base font-display font-bold relative cursor-pointer transition ${
              section === "stream"
                ? "text-[#0D1016] dark:text-white"
                : "text-[#5C6472] dark:text-[#8B93A1]"
            }`}
          >
            Stream
            {section === "stream" && (
              <span className="absolute bottom-0 inset-x-0 h-0.5 rounded-full bg-[#0D1016] dark:bg-white" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSection("stories")}
            className={`pb-2 text-sm sm:text-base font-display font-bold relative cursor-pointer transition ${
              section === "stories"
                ? "text-[#0D1016] dark:text-white"
                : "text-[#5C6472] dark:text-[#8B93A1]"
            }`}
          >
            Success Stories
            {section === "stories" && (
              <span className="absolute bottom-0 inset-x-0 h-0.5 rounded-full bg-[#0D1016] dark:bg-white" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {section === "stories" ? (
            <button
              type="button"
              onClick={() => setWinComposerOpen(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#17C6B8] text-black text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Share a Win
            </button>
          ) : (
            isStaff && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#17C6B8] text-black text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Publish Clip
              </button>
            )
          )}
        </div>
      </div>

      {shareNote && (
        <div className="rounded-xl border border-[#17C6B8]/40 bg-[#17C6B8]/10 px-4 py-2.5 text-xs text-[#0B847A] dark:text-[#17C6B8]">
          {shareNote}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
          {error}
        </div>
      )}

      {section === "stream" ? (
        <>
          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {STREAM_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  tab === t.id
                    ? "bg-[#17C6B8] text-black font-bold"
                    : "border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-[#5C6472] dark:text-[#8B93A1]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[0, 1, 2].map((n) => (
                <div
                  key={n}
                  className="aspect-[9/14] rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014]"
                />
              ))}
            </div>
          ) : videos.length === 0 ? (
            <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-10 text-center space-y-2">
              <Play className="w-8 h-8 text-[#17C6B8] mx-auto" />
              <div className="text-base font-display font-semibold">
                No stream clips in this feed yet
              </div>
              <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] max-w-md mx-auto">
                Short-form market structure and trading psychology videos published by DPX Instructors appear here.
              </p>
            </div>
          ) : (
            /* Vertical 9:16 Reel Cards matching reference video feed */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {videos.map((vid) => {
                const media = vid.locked ? null : toEmbedUrl(vid.videoUrl);
                return (
                  <div
                    key={vid.id}
                    className="relative rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#000000] overflow-hidden aspect-[9/14] flex flex-col justify-between"
                  >
                    <div className="absolute inset-0">
                      {vid.locked ? (
                        <div className="w-full h-full bg-[#0E1014] p-6 flex flex-col items-center justify-center text-center space-y-3">
                          <Lock className="w-8 h-8 text-[#17C6B8]" />
                          <div className="text-sm font-bold text-white">Premium Stream Clip</div>
                          <button
                            type="button"
                            onClick={() => onNavigate("membership")}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#17C6B8] text-black text-xs font-bold cursor-pointer"
                          >
                            Upgrade Now
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : media?.kind === "iframe" ? (
                        <iframe
                          src={media.src}
                          title={vid.title}
                          className="w-full h-full"
                          allowFullScreen
                        />
                      ) : (
                        <video
                          src={media?.src}
                          poster={vid.thumbnailUrl}
                          controls
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>

                    {/* Top Category Tag */}
                    <div className="relative z-10 p-3 flex items-center justify-between pointer-events-none">
                      <span className="px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-xs text-[10px] font-semibold text-[#17C6B8]">
                        {vid.category}
                      </span>
                      {vid.accessTier === "premium" && (
                        <span className="px-2.5 py-1 rounded-full bg-[#17C6B8] text-black text-[10px] font-bold uppercase">
                          PRO
                        </span>
                      )}
                    </div>

                    {/* Bottom Gradient Overlay + Vertical Action Rail */}
                    <div className="relative z-10 mt-auto bg-gradient-to-t from-black/95 via-black/65 to-transparent p-4 pt-12 flex items-end justify-between gap-3">
                      <div className="min-w-0 space-y-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setProfileModalMemberId(vid.creatorId)}
                            className="text-xs font-bold text-white hover:text-[#17C6B8] truncate cursor-pointer"
                          >
                            @{vid.creatorHandle}
                          </button>
                          {vid.creatorId !== user.id && (
                            <button
                              type="button"
                              onClick={() => void handleFollowCreator(vid.creatorId)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                                vid.followingCreator
                                  ? "border border-white/30 text-white"
                                  : "bg-[#17C6B8] text-black"
                              }`}
                            >
                              {vid.followingCreator ? "Following" : "Follow"}
                            </button>
                          )}
                        </div>
                        <h2 className="text-sm font-display font-bold text-white line-clamp-2">
                          {vid.title}
                        </h2>
                        {vid.caption && (
                          <p className="text-xs text-neutral-300 line-clamp-2">{vid.caption}</p>
                        )}
                      </div>

                      {/* Right Vertical Action Rail */}
                      <div className="flex flex-col items-center gap-3 text-white text-[11px] font-mono tabular-nums shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleLike(vid.id)}
                          className="flex flex-col items-center gap-0.5 cursor-pointer"
                        >
                          <span
                            className={`w-10 h-10 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center ${
                              vid.likedByMe ? "text-rose-500" : "text-white"
                            }`}
                          >
                            <Heart className="w-4 h-4" />
                          </span>
                          <span>{vid.likesCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setCommentDrawerId(vid.id)}
                          className="flex flex-col items-center gap-0.5 cursor-pointer"
                        >
                          <span className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center">
                            <MessageCircle className="w-4 h-4" />
                          </span>
                          <span>{vid.comments.length}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleShare(vid)}
                          className="flex flex-col items-center gap-0.5 cursor-pointer"
                        >
                          <span className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center">
                            <Share2 className="w-4 h-4" />
                          </span>
                          <span>{vid.sharesCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleReportVideo(vid)}
                          aria-label="Report video"
                          className="w-8 h-8 rounded-full bg-black/55 flex items-center justify-center text-neutral-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>

                        {(isStaff || vid.creatorId === user.id) && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteStreamVideo(vid.id)}
                            aria-label="Delete stream video"
                            title="Delete clip"
                            className="w-8 h-8 rounded-full bg-black/55 flex items-center justify-center text-neutral-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Success Stories — X.com (Twitter) Timeline Feed with Verification Checkmarks */
        <div className="max-w-[600px] mx-auto border-x border-[#EFF3F4] dark:border-[#2F3336] bg-white dark:bg-[#000000] rounded-2xl overflow-hidden shadow-xs">
          {/* X.com Top Timeline Filter Tabs */}
          <div className="grid grid-cols-3 border-b border-[#EFF3F4] dark:border-[#2F3336] bg-white/90 dark:bg-black/90 backdrop-blur-sm">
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
                className="py-3.5 text-[13px] font-bold relative hover:bg-[#EFF3F4]/60 dark:hover:bg-white/[0.04] transition cursor-pointer"
              >
                <span
                  className={
                    storiesTab === t.id
                      ? "text-[#0F1419] dark:text-[#E7E9EA]"
                      : "text-[#536471] dark:text-[#71767B]"
                  }
                >
                  {t.label}
                </span>
                {storiesTab === t.id && (
                  <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-[3px] rounded-full bg-[#1D9BF0]" />
                )}
              </button>
            ))}
          </div>

          {storiesLoading ? (
            <div className="divide-y divide-[#EFF3F4] dark:divide-[#2F3336]">
              {[0, 1, 2].map((n) => (
                <div key={n} className="p-4 h-36 animate-pulse" />
              ))}
            </div>
          ) : topLevelStories.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Trophy className="w-8 h-8 text-[#1D9BF0] mx-auto" />
              <div className="text-base font-display font-bold text-[#0F1419] dark:text-[#E7E9EA]">
                {storiesTab === "bookmarked"
                  ? "No bookmarked posts yet"
                  : storiesTab === "following"
                    ? "Follow traders to see their wins here"
                    : "No success stories posted yet"}
              </div>
              <p className="text-xs text-[#536471] dark:text-[#71767B]">
                Share your disciplined setup review, passed quiz, or milestone with verified DPX traders.
              </p>
              {storiesTab === "for_you" && (
                <button
                  type="button"
                  onClick={() => setWinComposerOpen(true)}
                  className="min-h-[40px] px-5 rounded-full bg-[#1D9BF0] text-white text-xs font-bold cursor-pointer"
                >
                  Post Success Story
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#EFF3F4] dark:divide-[#2F3336]">
              {topLevelStories.map((st) => {
                const displayName = st.userRole === "ceo" ? "CEO" : st.userName;
                const isVerified =
                  st.isVerifiedAuthor ??
                  (isClientStaffRole(st.userRole) || (st.reactions && Object.keys(st.reactions).length > 0));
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
                        <span key={i} className="text-[#1D9BF0] hover:underline">
                          {tok}
                        </span>
                      );
                    }
                    return <React.Fragment key={i}>{tok}</React.Fragment>;
                  });

                return (
                  <article
                    key={st.id}
                    className="px-4 py-3.5 hover:bg-[#F7F9F9]/70 dark:hover:bg-white/[0.025] transition relative"
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => setProfileModalMemberId(st.userId)}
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
                          <div className="flex items-center gap-1 min-w-0 text-[14px]">
                            <button
                              type="button"
                              onClick={() => setProfileModalMemberId(st.userId)}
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

                        <div className="text-[11px] text-[#536471] dark:text-[#71767B] mb-1">
                          {formatRoleLabel(st.userRole)}
                        </div>

                        {st.text && (
                          <p className="text-[15px] leading-[1.45] text-[#0F1419] dark:text-[#E7E9EA] whitespace-pre-wrap break-words">
                            {renderFormattedPostText(st.text)}
                          </p>
                        )}

                        {st.imageUrl && (
                          <div className="mt-2.5 rounded-2xl overflow-hidden border border-[#CFD9DE] dark:border-[#2F3336]">
                            <img
                              src={st.imageUrl}
                              alt="Member win screenshot"
                              referrerPolicy="no-referrer"
                              className="w-full max-h-96 object-cover"
                            />
                          </div>
                        )}

                        {st.videoUrl && (
                          <div className="mt-2.5 rounded-2xl overflow-hidden border border-[#CFD9DE] dark:border-[#2F3336] bg-black">
                            <video
                              src={st.videoUrl}
                              controls
                              playsInline
                              className="w-full max-h-96 object-contain"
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
                                onChange={(e) => setReplyDraft(e.target.value)}
                                placeholder={`Post your reply to @${st.userHandle}`}
                                className="flex-1 min-h-[36px] rounded-full border border-[#CFD9DE] dark:border-[#2F3336] bg-transparent px-3.5 text-xs outline-none focus:border-[#1D9BF0]"
                              />
                              <button
                                type="submit"
                                disabled={replySending || !replyDraft.trim()}
                                className="px-4 min-h-[36px] rounded-full bg-[#1D9BF0] text-white text-xs font-bold disabled:opacity-45 cursor-pointer"
                              >
                                Reply
                              </button>
                            </form>

                            {replies.map((rep) => (
                              <div
                                key={rep.id}
                                className="pl-3 border-l-2 border-[#CFD9DE] dark:border-[#2F3336] py-1 flex items-start justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1">
                                    <span className="font-bold text-[#0F1419] dark:text-[#E7E9EA]">
                                      {rep.userRole === "ceo" ? "CEO" : rep.userName}
                                    </span>
                                    {isClientStaffRole(rep.userRole) && (
                                      <BadgeCheck className="w-3.5 h-3.5 text-[#1D9BF0]" />
                                    )}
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
      )}

      {/* Share a Win Modal */}
      {winComposerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleShareWin}
            className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-[#0D1016] dark:text-white">
                Share Your Success Story
              </h3>
              <button
                type="button"
                onClick={() => setWinComposerOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={4}
              value={winText}
              onChange={(e) => setWinText(e.target.value)}
              placeholder="Share a disciplined setup, completed module, or learning milestone..."
              className="w-full rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] p-3.5 text-sm text-[#0D1016] dark:text-white focus:outline-none focus:border-[#17C6B8]"
            />

            {(winImageUrl || winVideoUrl) ? (
              <div className="relative rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#20242C] bg-black max-h-44">
                {winVideoUrl ? (
                  <video src={winVideoUrl} controls playsInline className="w-full max-h-44 object-contain" />
                ) : (
                  <img src={winImageUrl} alt="Story attachment" className="w-full max-h-44 object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setWinImageUrl("");
                    setWinVideoUrl("");
                  }}
                  className="absolute top-2 right-2 p-1 rounded-full bg-black/75 text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <label className="w-full py-3 px-4 rounded-2xl border border-dashed border-[#17C6B8]/40 bg-[#F8F9FB] dark:bg-[#161920] flex items-center justify-center gap-2 text-xs font-semibold text-[#0D1016] dark:text-white cursor-pointer hover:border-[#17C6B8]">
                {winUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#17C6B8]" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-[#17C6B8]" />
                )}
                <span>{winUploading ? "Uploading from device..." : "Attach Screenshot or Clip from Device"}</span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  disabled={winUploading}
                  onChange={(e) => void handleWinMediaUpload(e)}
                  className="hidden"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={winSubmitting || winUploading || (!winText.trim() && !winImageUrl && !winVideoUrl)}
              className="w-full min-h-[44px] rounded-full bg-[#17C6B8] text-black text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {winSubmitting ? "Posting..." : "Post to Success Stories"}
            </button>
          </form>
        </div>
      )}

      {/* Video Comments Modal */}
      {activeCommentVideo && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold truncate">
                Comments · {activeCommentVideo.title}
              </h3>
              <button
                type="button"
                onClick={() => setCommentDrawerId(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {activeCommentVideo.comments.length === 0 ? (
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                  No comments yet. Share your takeaway below.
                </div>
              ) : (
                activeCommentVideo.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-[#F8F9FB] dark:bg-[#161920] p-2.5 text-xs space-y-0.5"
                  >
                    <div className="font-semibold text-[#0D1016] dark:text-white">
                      {c.userName}
                    </div>
                    <div className="text-[#5C6472] dark:text-[#8B93A1]">{c.text}</div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAddComment} className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 min-h-[40px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] px-4 text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#17C6B8] text-black inline-flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Publish Video Modal (Staff) */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handlePublishVideo}
            className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Publish DPX Stream Clip</h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Video title (e.g. Master Market Structure in 3 Minutes)"
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] px-3 text-xs"
            />

            <div className="space-y-2">
              <label className="w-full py-4 px-3 rounded-xl border border-dashed border-[#17C6B8]/45 bg-[#F8F9FB] dark:bg-[#161920] flex flex-col items-center justify-center gap-1.5 text-xs cursor-pointer hover:border-[#17C6B8]">
                {uploadingVideo ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-[#17C6B8]" />
                    <span>Uploading video from device...</span>
                  </>
                ) : newVideoUrl ? (
                  <>
                    <Video className="w-5 h-5 text-[#20B879]" />
                    <span className="font-semibold text-[#20B879]">Video ready from device (tap to replace)</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-[#17C6B8]" />
                    <span className="font-semibold">Select Stream Video from Device</span>
                    <span className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">MP4, WEBM, MOV · max 24 MB</span>
                  </>
                )}
                <input
                  type="file"
                  accept="video/*"
                  disabled={uploadingVideo}
                  onChange={(e) => void handleStreamVideoUpload(e)}
                  className="hidden"
                />
              </label>

              <label className="w-full py-2.5 px-3 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] flex items-center justify-center gap-2 text-xs cursor-pointer hover:border-[#17C6B8]">
                {uploadingThumb ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#17C6B8]" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-[#17C6B8]" />
                )}
                <span>
                  {uploadingThumb
                    ? "Uploading cover..."
                    : newThumbUrl
                      ? "Cover image attached (tap to replace)"
                      : "Optional: Upload Cover Thumbnail from Device"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingThumb}
                  onChange={(e) => void handleStreamThumbUpload(e)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as StreamVideoView["category"])}
                className="min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] px-3 text-xs"
              >
                <option value="Educational">Educational</option>
                <option value="Market Breakdown">Market Breakdown</option>
                <option value="Psychology">Psychology</option>
                <option value="Platform Tip">Platform Tip</option>
              </select>
              <select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as "free" | "premium")}
                className="min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] px-3 text-xs"
              >
                <option value="free">Free</option>
                <option value="premium">Premium</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={newCaption}
              onChange={(e) => setNewCaption(e.target.value)}
              placeholder="Short takeaway caption..."
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] p-3 text-xs"
            />
            <button
              type="submit"
              disabled={!newTitle.trim() || !newVideoUrl || uploadingVideo || uploadingThumb}
              className="w-full min-h-[44px] rounded-xl bg-[#17C6B8] disabled:opacity-50 text-black text-xs font-bold cursor-pointer"
            >
              Publish to DPX Stream
            </button>
          </form>
        </div>
      )}

      <MemberProfileModal
        memberId={profileModalMemberId}
        currentUserId={user.id}
        currentUserRole={user.role}
        onClose={() => setProfileModalMemberId(null)}
        onSelectMember={(id) => setProfileModalMemberId(id)}
        onMessageMember={(threadId) => onNavigate("team_dm", { threadId })}
      />
    </div>
  );
};
