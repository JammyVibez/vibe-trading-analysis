import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Flag,
  Heart,
  Lock,
  MessageCircle,
  Play,
  Plus,
  Send,
  Share2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { apiRequest, isClientStaffRole } from "../apiClient";
import { PlatformViewTab, StreamVideoView, UserProfile } from "../types";

interface StreamViewProps {
  user: UserProfile;
  onNavigate: (tab: PlatformViewTab) => void;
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

export const StreamView: React.FC<StreamViewProps> = ({ user, onNavigate }) => {
  const isStaff = isClientStaffRole(user.role);

  const [tab, setTab] = useState<"for_you" | "following" | "educational" | "trending">("for_you");
  const [videos, setVideos] = useState<StreamVideoView[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentDrawerId, setCommentDrawerId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCaption, setNewCaption] = useState("");
  const [newVideoUrl, setNewVideoUrl] = useState("");
  const [newCategory, setNewCategory] =
    useState<StreamVideoView["category"]>("Educational");
  const [newTier, setNewTier] = useState<"free" | "premium">("free");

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

  useEffect(() => {
    void loadVideos(tab);
  }, [tab]);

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

  const handlePublishVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newVideoUrl.trim()) return;
    try {
      const res = await apiRequest<{ video: StreamVideoView }>("/api/stream/videos", "POST", {
        title: newTitle.trim(),
        caption: newCaption.trim(),
        videoUrl: newVideoUrl.trim(),
        category: newCategory,
        accessTier: newTier,
      });
      setVideos((prev) => [res.video, ...prev]);
      setUploadOpen(false);
      setNewTitle("");
      setNewCaption("");
      setNewVideoUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const activeCommentVideo = videos.find((v) => v.id === commentDrawerId) || null;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20 lg:pb-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C69122] dark:text-[#D6A63D]">
            DPX Stream
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-1">
            Short Educational Market Clips
          </h1>
        </div>
        {isStaff && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Publish Video
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {STREAM_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
              tab === t.id
                ? "bg-[#D6A63D] text-[#08090B]"
                : "border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] text-[#5C6472] dark:text-[#9299A3]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {shareNote && (
        <div className="rounded-xl border border-[#17C6B8]/40 bg-[#17C6B8]/10 px-4 py-2.5 text-xs text-[#0E9F93] dark:text-[#17C6B8]">
          {shareNote}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((n) => (
            <div
              key={n}
              className="h-72 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] animate-pulse"
            />
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-10 text-center space-y-2">
          <Play className="w-8 h-8 text-[#17C6B8] mx-auto" />
          <div className="text-base font-display font-semibold">No stream clips in this feed yet</div>
          <p className="text-xs text-[#5C6472] dark:text-[#9299A3] max-w-md mx-auto">
            Short-form market structure and trading psychology videos published by DPX Instructors appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {videos.map((vid) => {
            const media = vid.locked ? null : toEmbedUrl(vid.videoUrl);
            return (
              <div
                key={vid.id}
                className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] overflow-hidden flex flex-col justify-between"
              >
                {vid.locked ? (
                  <div className="aspect-video bg-[#15181D] p-6 flex flex-col items-center justify-center text-center space-y-3">
                    <Lock className="w-7 h-7 text-[#D6A63D]" />
                    <div className="text-xs font-semibold text-[#F5F5F5]">Premium Stream Video</div>
                    <button
                      type="button"
                      onClick={() => onNavigate("membership")}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#D6A63D] text-[#08090B] text-xs font-semibold cursor-pointer"
                    >
                      Upgrade Now
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : media?.kind === "iframe" ? (
                  <div className="aspect-video bg-black">
                    <iframe
                      src={media.src}
                      title={vid.title}
                      className="w-full h-full"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <div className="aspect-video bg-black">
                    <video
                      src={media?.src}
                      poster={vid.thumbnailUrl}
                      controls
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#5C6472] dark:text-[#9299A3]">
                      <span>{vid.category}</span>
                      <span>{vid.accessTier === "premium" ? "Premium" : "Open"}</span>
                    </div>
                    <h2 className="text-sm font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                      {vid.title}
                    </h2>
                    {vid.caption && (
                      <p className="text-xs text-[#5C6472] dark:text-[#9299A3] line-clamp-2">
                        {vid.caption}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 pt-2 border-t border-[#E3E7EE] dark:border-[#292D34]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs min-w-0">
                        <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                          {vid.creatorName}
                        </div>
                        <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3]">
                          @{vid.creatorHandle}
                        </div>
                      </div>
                      {vid.creatorId !== user.id && (
                        <button
                          type="button"
                          onClick={() => void handleFollowCreator(vid.creatorId)}
                          className={`min-h-[34px] inline-flex items-center gap-1 px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                            vid.followingCreator
                              ? "border border-[#E3E7EE] dark:border-[#292D34]"
                              : "bg-[#D6A63D] text-[#08090B]"
                          }`}
                        >
                          {vid.followingCreator ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              Following
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3.5 h-3.5" />
                              Follow
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#5C6472] dark:text-[#9299A3] tabular-nums">
                      <button
                        type="button"
                        onClick={() => void handleToggleLike(vid.id)}
                        className={`inline-flex items-center gap-1.5 cursor-pointer ${
                          vid.likedByMe ? "text-[#E05C65] font-semibold" : "hover:text-[#0D1016] dark:hover:text-[#F5F5F5]"
                        }`}
                      >
                        <Heart className="w-4 h-4" />
                        {vid.likesCount}
                      </button>

                      <button
                        type="button"
                        onClick={() => setCommentDrawerId(vid.id)}
                        className="inline-flex items-center gap-1.5 hover:text-[#0D1016] dark:hover:text-[#F5F5F5] cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                        {vid.comments.length}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleShare(vid)}
                        className="inline-flex items-center gap-1.5 hover:text-[#0D1016] dark:hover:text-[#F5F5F5] cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                        {vid.sharesCount}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleReportVideo(vid)}
                        aria-label="Report video"
                        className="hover:text-[#E05C65] cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Video Comments Modal */}
      {activeCommentVideo && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold truncate">
                Comments · {activeCommentVideo.title}
              </h3>
              <button
                type="button"
                onClick={() => setCommentDrawerId(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#292D34] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {activeCommentVideo.comments.length === 0 ? (
                <div className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                  No comments yet. Share your takeaway below.
                </div>
              ) : (
                activeCommentVideo.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-[#F8F9FB] dark:bg-[#15181D] p-2.5 text-xs space-y-0.5"
                  >
                    <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                      {c.userName}
                    </div>
                    <div className="text-[#5C6472] dark:text-[#9299A3]">{c.text}</div>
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
                className="flex-1 min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3 text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#D6A63D] text-[#08090B] inline-flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Publish Video Modal (Staff) */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handlePublishVideo}
            className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Publish DPX Stream Clip</h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#292D34] cursor-pointer"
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
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3 text-xs"
            />
            <input
              type="url"
              required
              value={newVideoUrl}
              onChange={(e) => setNewVideoUrl(e.target.value)}
              placeholder="YouTube, Vimeo, or MP4 video URL"
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as StreamVideoView["category"])}
                className="min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3 text-xs"
              >
                <option value="Educational">Educational</option>
                <option value="Market Breakdown">Market Breakdown</option>
                <option value="Psychology">Psychology</option>
                <option value="Platform Tip">Platform Tip</option>
              </select>
              <select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as "free" | "premium")}
                className="min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3 text-xs"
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
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-3 text-xs"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#D6A63D] text-[#08090B] text-xs font-semibold cursor-pointer"
            >
              Publish to DPX Stream
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
