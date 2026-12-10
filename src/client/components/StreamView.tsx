import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Flag,
  Flame,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Play,
  Plus,
  Send,
  Share2,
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

  // Success Stories (real community space messages)
  const [storiesSpaceId, setStoriesSpaceId] = useState<string>("");
  const [stories, setStories] = useState<CommunityMessageView[]>([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [followedAuthors, setFollowedAuthors] = useState<Record<string, boolean>>({});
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
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Success Stories Twitter/X-style Feed matching Screenshot_20261209-220323 */
        <div className="max-w-2xl mx-auto space-y-3">
          <div className="text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
            Real wins &amp; milestones from DPX members. Tap to react or share your own.
          </div>

          {storiesLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((n) => (
                <div
                  key={n}
                  className="h-32 rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014]"
                />
              ))}
            </div>
          ) : stories.length === 0 ? (
            <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-10 text-center space-y-3">
              <Trophy className="w-8 h-8 text-[#17C6B8] mx-auto" />
              <div className="text-base font-display font-bold text-[#0D1016] dark:text-white">
                No success stories posted yet
              </div>
              <p className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                Share your first backtest breakthrough, passed quiz, or disciplined setup review with the DPX community.
              </p>
              <button
                type="button"
                onClick={() => setWinComposerOpen(true)}
                className="min-h-[42px] px-5 rounded-full bg-[#17C6B8] text-black text-xs font-bold cursor-pointer"
              >
                Share First Story
              </button>
            </div>
          ) : (
            stories.map((st) => {
              const heartCount = (st.reactions["❤️"] || []).length;
              const fireCount = (st.reactions["🔥"] || []).length;
              const clapCount = (st.reactions["👏"] || []).length;
              const isStaffAuthor = isClientStaffRole(st.userRole);
              const following = followedAuthors[st.userId];
              return (
                <article
                  key={st.id}
                  className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setProfileModalMemberId(st.userId)}
                      className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                    >
                      {st.avatarUrl ? (
                        <img
                          src={st.avatarUrl}
                          alt={st.userName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold text-black shrink-0"
                          style={{ backgroundColor: st.avatarColor || "#17C6B8" }}
                        >
                          {st.userName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-[#0D1016] dark:text-white group-hover:text-[#17C6B8] truncate">
                            {st.userName}
                          </span>
                          {isStaffAuthor && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#17C6B8] shrink-0" />
                          )}
                          <span className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                            @{st.userHandle} · {relativeTimeLabel(st.createdAt)}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                          {formatRoleLabel(st.userRole)}
                        </div>
                      </div>
                    </button>

                    {st.userId !== user.id && (
                      <button
                        type="button"
                        onClick={() => void handleFollowCreator(st.userId)}
                        className={`min-h-[32px] inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold cursor-pointer shrink-0 ${
                          following
                            ? "border border-[#E3E7EE] dark:border-[#20242C] text-[#0D1016] dark:text-white"
                            : "bg-[#17C6B8] text-black"
                        }`}
                      >
                        {following ? (
                          <>
                            <UserCheck className="w-3 h-3" />
                            Following
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3 h-3" />
                            Follow
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {st.text && (
                    <p className="text-sm text-[#0D1016] dark:text-neutral-100 whitespace-pre-wrap leading-relaxed">
                      {st.text}
                    </p>
                  )}

                  {st.imageUrl && (
                    <img
                      src={st.imageUrl}
                      alt="Member win screenshot"
                      referrerPolicy="no-referrer"
                      className="rounded-2xl max-h-72 object-cover border border-[#E3E7EE] dark:border-[#20242C]"
                    />
                  )}
                  {st.videoUrl && (
                    <video
                      src={st.videoUrl}
                      controls
                      playsInline
                      className="rounded-2xl max-h-72 w-full bg-black border border-[#E3E7EE] dark:border-[#20242C]"
                    />
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-[#E3E7EE] dark:border-[#20242C] text-xs text-[#5C6472] dark:text-[#8B93A1] tabular-nums">
                    <button
                      type="button"
                      onClick={() => void handleReactStory(st.id, "👏")}
                      className="inline-flex items-center gap-1.5 hover:text-[#17C6B8] cursor-pointer"
                    >
                      <span>👏</span>
                      <span>{clapCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleReactStory(st.id, "🔥")}
                      className="inline-flex items-center gap-1.5 hover:text-[#17C6B8] cursor-pointer"
                    >
                      <Flame className="w-4 h-4" />
                      <span>{fireCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleReactStory(st.id, "❤️")}
                      className={`inline-flex items-center gap-1.5 cursor-pointer ${
                        (st.reactions["❤️"] || []).includes(user.id)
                          ? "text-rose-500 font-semibold"
                          : "hover:text-rose-500"
                      }`}
                    >
                      <Heart className="w-4 h-4" />
                      <span>{heartCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate("community")}
                      className="inline-flex items-center gap-1.5 hover:text-[#17C6B8] cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Open Room</span>
                    </button>
                  </div>
                </article>
              );
            })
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
        onClose={() => setProfileModalMemberId(null)}
        onSelectMember={(id) => setProfileModalMemberId(id)}
        onMessageMember={(threadId) => onNavigate("team_dm", { threadId })}
      />
    </div>
  );
};
