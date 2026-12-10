import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { apiRequest, formatRoleLabel, isClientStaffRole, uploadMediaFromDevice } from "../apiClient";
import { StoryAuthorGroupView, UserProfile } from "../types";

interface StoriesBarAndViewerProps {
  currentUser: UserProfile;
  onOpenMemberProfile: (userId: string) => void;
  onNavigateToDm: (threadId: string) => void;
  compact?: boolean;
}

const IMAGE_STORY_DURATION_MS = 6000;
const STORY_EMOJIS = ["🔥", "🎯", "💎", "👏", "🚀"];

export const StoriesBarAndViewer: React.FC<StoriesBarAndViewerProps> = ({
  currentUser,
  onOpenMemberProfile,
  onNavigateToDm,
  compact = false,
}) => {
  const [authors, setAuthors] = useState<StoryAuthorGroupView[]>([]);
  const [loading, setLoading] = useState(true);

  // Story creation modal
  const [createOpen, setCreateOpen] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [caption, setCaption] = useState("");
  const [symbolTag, setSymbolTag] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Full-screen Story Viewer
  const [viewerAuthorIdx, setViewerAuthorIdx] = useState<number | null>(null);
  const [viewerStoryIdx, setViewerStoryIdx] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replySending, setReplySending] = useState(false);
  const [showViewersDrawer, setShowViewersDrawer] = useState(false);
  const [viewerToast, setViewerToast] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const loadStories = useCallback(async () => {
    try {
      const res = await apiRequest<{ authors: StoryAuthorGroupView[] }>("/api/stories");
      setAuthors(res.authors || []);
    } catch {
      // keep existing state on transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStories();
    const onPlatformEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ event?: string }>).detail;
      if (detail?.event === "story:updated") {
        void loadStories();
      }
    };
    window.addEventListener("dpx:platform-event", onPlatformEvent);
    return () => window.removeEventListener("dpx:platform-event", onPlatformEvent);
  }, [loadStories]);

  const myAuthorIdx = authors.findIndex((a) => a.authorId === currentUser.id);
  const myGroup = myAuthorIdx >= 0 ? authors[myAuthorIdx] : null;
  const otherAuthors = authors.filter((a) => a.authorId !== currentUser.id);

  const activeAuthor =
    viewerAuthorIdx !== null && authors[viewerAuthorIdx] ? authors[viewerAuthorIdx] : null;
  const activeStory =
    activeAuthor && activeAuthor.stories[viewerStoryIdx]
      ? activeAuthor.stories[viewerStoryIdx]
      : null;

  const closeViewer = useCallback(() => {
    setViewerAuthorIdx(null);
    setViewerStoryIdx(0);
    setProgressPct(0);
    setPaused(false);
    setShowViewersDrawer(false);
    setReplyText("");
    setViewerToast(null);
  }, []);

  const goNextStory = useCallback(() => {
    if (viewerAuthorIdx === null) return;
    const author = authors[viewerAuthorIdx];
    if (!author) {
      closeViewer();
      return;
    }
    if (viewerStoryIdx + 1 < author.stories.length) {
      setViewerStoryIdx((i) => i + 1);
      setProgressPct(0);
      setShowViewersDrawer(false);
      return;
    }
    if (viewerAuthorIdx + 1 < authors.length) {
      const nextAuthor = authors[viewerAuthorIdx + 1];
      const firstUnviewed = nextAuthor.stories.findIndex((s) => !s.viewedByMe);
      setViewerAuthorIdx(viewerAuthorIdx + 1);
      setViewerStoryIdx(firstUnviewed >= 0 ? firstUnviewed : 0);
      setProgressPct(0);
      setShowViewersDrawer(false);
      return;
    }
    closeViewer();
  }, [authors, closeViewer, viewerAuthorIdx, viewerStoryIdx]);

  const goPrevStory = useCallback(() => {
    if (viewerAuthorIdx === null) return;
    if (viewerStoryIdx > 0) {
      setViewerStoryIdx((i) => i - 1);
      setProgressPct(0);
      setShowViewersDrawer(false);
      return;
    }
    if (viewerAuthorIdx > 0) {
      const prevAuthor = authors[viewerAuthorIdx - 1];
      setViewerAuthorIdx(viewerAuthorIdx - 1);
      setViewerStoryIdx(Math.max(0, prevAuthor.stories.length - 1));
      setProgressPct(0);
      setShowViewersDrawer(false);
      return;
    }
    setProgressPct(0);
  }, [authors, viewerAuthorIdx, viewerStoryIdx]);

  // Mark story viewed when displayed
  useEffect(() => {
    if (!activeStory) return;
    if (!activeStory.viewedByMe) {
      apiRequest(`/api/stories/${encodeURIComponent(activeStory.id)}/view`, "POST")
        .then(() => {
          setAuthors((prev) =>
            prev.map((group) => {
              if (group.authorId !== activeStory.userId) return group;
              const updatedStories = group.stories.map((s) =>
                s.id === activeStory.id ? { ...s, viewedByMe: true } : s
              );
              return {
                ...group,
                hasUnviewed: updatedStories.some((s) => !s.viewedByMe),
                stories: updatedStories,
              };
            })
          );
        })
        .catch(() => {});
    }
  }, [activeStory?.id]);

  // Image auto-advance timer
  useEffect(() => {
    if (!activeStory || paused || showViewersDrawer || activeStory.mediaType === "video") {
      return;
    }
    const tickMs = 60;
    const step = (tickMs / IMAGE_STORY_DURATION_MS) * 100;
    const timer = window.setInterval(() => {
      setProgressPct((prev) => {
        if (prev + step >= 100) {
          window.setTimeout(() => goNextStory(), 0);
          return 100;
        }
        return prev + step;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [activeStory?.id, activeStory?.mediaType, paused, showViewersDrawer, goNextStory]);

  // Video pause sync
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (paused || showViewersDrawer) vid.pause();
    else void vid.play().catch(() => {});
  }, [paused, showViewersDrawer, activeStory?.id]);

  // Keyboard navigation
  useEffect(() => {
    if (viewerAuthorIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeViewer();
      else if (e.key === "ArrowRight") goNextStory();
      else if (e.key === "ArrowLeft") goPrevStory();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewerAuthorIdx, closeViewer, goNextStory, goPrevStory]);

  const openAuthorStories = (authorId: string) => {
    const idx = authors.findIndex((a) => a.authorId === authorId);
    if (idx < 0) return;
    const group = authors[idx];
    const firstUnviewed = group.stories.findIndex((s) => !s.viewedByMe);
    setViewerAuthorIdx(idx);
    setViewerStoryIdx(firstUnviewed >= 0 ? firstUnviewed : 0);
    setProgressPct(0);
    setPaused(false);
    setShowViewersDrawer(false);
  };

  const handleSelectDeviceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCreateError(null);
    setUploadingMedia(true);
    try {
      const asset = await uploadMediaFromDevice(file, "any");
      setMediaUrl(asset.url);
      setMediaType(asset.mediaType);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrl || publishing) return;
    setPublishing(true);
    setCreateError(null);
    try {
      const res = await apiRequest<{ authors: StoryAuthorGroupView[] }>("/api/stories", "POST", {
        mediaUrl,
        mediaType,
        caption: caption.trim(),
        symbolTag: symbolTag.trim().toUpperCase() || undefined,
      });
      setAuthors(res.authors || []);
      setMediaUrl("");
      setCaption("");
      setSymbolTag("");
      setCreateOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Could not publish story.");
    } finally {
      setPublishing(false);
    }
  };

  const handleReactToStory = async (emoji: string) => {
    if (!activeStory) return;
    try {
      const res = await apiRequest<{ story: StoryAuthorGroupView["stories"][0] }>(
        `/api/stories/${encodeURIComponent(activeStory.id)}/react`,
        "POST",
        { emoji }
      );
      setAuthors((prev) =>
        prev.map((g) => ({
          ...g,
          stories: g.stories.map((s) => (s.id === activeStory.id ? res.story : s)),
        }))
      );
      setViewerToast(`Reacted ${emoji}`);
      window.setTimeout(() => setViewerToast(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleSendStoryReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !replyText.trim() || replySending) return;
    setReplySending(true);
    try {
      const threadRes = await apiRequest<{ thread: { id: string } }>("/api/dm/threads", "POST", {
        recipientId: activeStory.userId,
        subject: `Story reply`,
      });
      const threadId = threadRes.thread.id;
      await apiRequest(`/api/dm/threads/${encodeURIComponent(threadId)}/messages`, "POST", {
        text: `Replied to your story${activeStory.symbolTag ? ` (${activeStory.symbolTag})` : ""}: ${replyText.trim()}`,
      });
      setReplyText("");
      setViewerToast("Reply sent via Direct Messages");
      window.setTimeout(() => {
        closeViewer();
        onNavigateToDm(threadId);
      }, 650);
    } catch (err) {
      setViewerToast(err instanceof Error ? err.message : "Could not send reply.");
    } finally {
      setReplySending(false);
    }
  };

  const handleDeleteActiveStory = async () => {
    if (!activeStory) return;
    try {
      await apiRequest(`/api/stories/${encodeURIComponent(activeStory.id)}`, "DELETE");
      await loadStories();
      closeViewer();
    } catch {
      setViewerToast("Could not delete story.");
    }
  };

  const ringClass = (hasUnviewed: boolean) =>
    hasUnviewed
      ? "bg-gradient-to-tr from-[#17C6B8] via-[#20B879] to-[#D6A63D] p-[2.5px]"
      : "bg-black/15 dark:bg-white/20 p-[2px]";

  return (
    <>
      <div className="flex items-center gap-3.5 overflow-x-auto pb-1.5 no-scrollbar">
        {/* Your Story / Add Story */}
        <div className="shrink-0 flex flex-col items-center gap-1.5 w-[70px]">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (myGroup && myGroup.stories.length > 0) {
                  openAuthorStories(currentUser.id);
                } else {
                  setCreateOpen(true);
                }
              }}
              className={`w-[62px] h-[62px] rounded-full transition hover:scale-105 cursor-pointer ${
                myGroup && myGroup.stories.length > 0
                  ? ringClass(myGroup.hasUnviewed)
                  : "border-2 border-dashed border-[#17C6B8]/55 p-[2px]"
              }`}
            >
              <div
                className="w-full h-full rounded-full flex items-center justify-center text-white font-display font-bold text-lg overflow-hidden border-2 border-white dark:border-[#08090B]"
                style={{ backgroundColor: currentUser.avatarColor || "#17C6B8" }}
              >
                {currentUser.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  currentUser.displayName.slice(0, 1).toUpperCase()
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              title="Add to your story"
              aria-label="Add to your story"
              className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#17C6B8] text-[#08090B] border-2 border-white dark:border-[#08090B] flex items-center justify-center shadow-md hover:scale-110 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
            </button>
          </div>
          <span className="text-[11px] font-semibold text-[#0D1016] dark:text-[#E5E8EE] truncate w-full text-center">
            Your Story
          </span>
        </div>

        {/* Active author rings */}
        {loading && otherAuthors.length === 0 ? (
          <div className="flex items-center gap-3 px-2 text-xs text-[#5C6472] dark:text-[#8B93A1]">
            <Loader2 className="w-4 h-4 animate-spin text-[#17C6B8]" />
            <span>Loading desk stories...</span>
          </div>
        ) : (
          otherAuthors.map((group) => {
            const isStaff = isClientStaffRole(group.userRole);
            const displayLabel =
              group.userRole === "ceo"
                ? "CEO"
                : group.userName.split(" ")[0] || group.userHandle;
            return (
              <div
                key={group.authorId}
                className="shrink-0 flex flex-col items-center gap-1.5 w-[70px]"
              >
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => openAuthorStories(group.authorId)}
                    className={`w-[62px] h-[62px] rounded-full transition hover:scale-105 cursor-pointer ${ringClass(
                      group.hasUnviewed
                    )}`}
                  >
                    <div
                      className="w-full h-full rounded-full flex items-center justify-center text-white font-display font-bold text-lg overflow-hidden border-2 border-white dark:border-[#08090B]"
                      style={{ backgroundColor: group.avatarColor || "#17C6B8" }}
                    >
                      {group.avatarUrl ? (
                        <img
                          src={group.avatarUrl}
                          alt={displayLabel}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        displayLabel.slice(0, 1).toUpperCase()
                      )}
                    </div>
                  </button>
                  {isStaff && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded-md text-[9px] font-extrabold uppercase tracking-wider bg-[#D6A63D] text-[#08090B] border border-white dark:border-[#08090B] shadow-xs">
                      {group.userRole === "ceo" ? "CEO" : "PRO"}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-medium text-[#5C6472] dark:text-[#C4CBD6] truncate w-full text-center">
                  {displayLabel}
                </span>
              </div>
            );
          })
        )}

        {!compact && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="shrink-0 ml-auto hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-[#F4F6F9] dark:bg-[#141821] border border-black/8 dark:border-white/10 text-xs font-semibold text-[#0D1016] dark:text-[#E5E8EE] hover:border-[#17C6B8]/50 transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#17C6B8]" />
            Share Trade Story
          </button>
        )}
      </div>

      {/* Create Story Modal (Device Upload Only) */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0C0E13] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#17C6B8]/15 flex items-center justify-center text-[#17C6B8]">
                  <Sparkles className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm text-[#0D1016] dark:text-[#F5F5F5]">
                    Create Story (24h)
                  </h3>
                  <p className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                    Upload a chart photo or trade clip from your device
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#5C6472] dark:text-[#8B93A1] cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <form onSubmit={handlePublishStory} className="p-5 space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={(e) => void handleSelectDeviceFile(e)}
                className="hidden"
              />

              {mediaUrl ? (
                <div className="relative rounded-2xl overflow-hidden bg-black aspect-[9/12] max-h-72 mx-auto flex items-center justify-center border border-white/10">
                  {mediaType === "video" ? (
                    <video src={mediaUrl} controls playsInline className="w-full h-full object-contain" />
                  ) : (
                    <img src={mediaUrl} alt="Story preview" className="w-full h-full object-contain" />
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-black cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Replace
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-10 rounded-2xl border-2 border-dashed border-[#17C6B8]/40 hover:border-[#17C6B8] bg-[#F4F6F9] dark:bg-[#131720] flex flex-col items-center justify-center gap-2.5 transition cursor-pointer"
                >
                  {uploadingMedia ? (
                    <>
                      <Loader2 className="w-7 h-7 animate-spin text-[#17C6B8]" />
                      <span className="text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                        Uploading from device...
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <div className="w-10 h-10 rounded-2xl bg-[#17C6B8]/15 text-[#17C6B8] flex items-center justify-center">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                        <div className="w-10 h-10 rounded-2xl bg-[#D6A63D]/15 text-[#D6A63D] flex items-center justify-center">
                          <Video className="w-5 h-5" />
                        </div>
                      </div>
                      <div className="text-xs font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                        Choose Image or Video from Device
                      </div>
                      <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                        PNG, JPG, WEBP, GIF, MP4, WEBM · up to 24 MB
                      </div>
                    </>
                  )}
                </button>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-[#5C6472] dark:text-[#8B93A1] mb-1">
                    Caption
                  </label>
                  <input
                    type="text"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="London KZ sweep into OTE..."
                    maxLength={280}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F6F9] dark:bg-[#141821] border border-black/10 dark:border-white/10 text-xs text-[#0D1016] dark:text-white outline-none focus:border-[#17C6B8]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#5C6472] dark:text-[#8B93A1] mb-1">
                    Pair Tag
                  </label>
                  <input
                    type="text"
                    value={symbolTag}
                    onChange={(e) => setSymbolTag(e.target.value)}
                    placeholder="BTCUSDT"
                    maxLength={18}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F6F9] dark:bg-[#141821] border border-black/10 dark:border-white/10 text-xs text-[#0D1016] dark:text-white uppercase outline-none focus:border-[#17C6B8]"
                  />
                </div>
              </div>

              {createError && <p className="text-xs text-[#D95550]">{createError}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-[#5C6472] dark:text-[#8B93A1] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!mediaUrl || publishing}
                  className="px-5 py-2 rounded-xl bg-[#17C6B8] hover:bg-[#14B5A8] disabled:opacity-50 text-[#08090B] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {publishing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Share to Story
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full-Screen Instagram-Style Story Viewer */}
      {activeAuthor && activeStory && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 flex items-center justify-center sm:p-4 select-none"
          onClick={closeViewer}
        >
          <div
            className="relative w-full h-full sm:h-[88vh] sm:max-w-[430px] sm:rounded-3xl bg-[#090B0F] overflow-hidden shadow-2xl flex flex-col border border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Segmented progress bars */}
            <div className="absolute top-0 inset-x-0 z-30 pt-3 px-3 bg-gradient-to-b from-black/80 via-black/40 to-transparent pb-5">
              <div className="flex items-center gap-1 mb-3">
                {activeAuthor.stories.map((story, idx) => {
                  const pct =
                    idx < viewerStoryIdx ? 100 : idx === viewerStoryIdx ? progressPct : 0;
                  return (
                    <div
                      key={story.id}
                      className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden"
                    >
                      <div
                        className="h-full bg-white transition-[width] duration-75"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = activeAuthor.authorId;
                    closeViewer();
                    onOpenMemberProfile(targetId);
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                >
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white border border-white/30 overflow-hidden shrink-0"
                    style={{ backgroundColor: activeAuthor.avatarColor || "#17C6B8" }}
                  >
                    {activeAuthor.avatarUrl ? (
                      <img
                        src={activeAuthor.avatarUrl}
                        alt={activeAuthor.userName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      activeAuthor.userName.slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate group-hover:text-[#17C6B8] transition">
                        {activeAuthor.userRole === "ceo" ? "CEO" : activeAuthor.userName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-white/15 text-[#5EEAD4]">
                        {formatRoleLabel(activeAuthor.userRole)}
                      </span>
                    </div>
                    <div className="text-[10px] text-white/70">
                      @{activeAuthor.userHandle} ·{" "}
                      {new Date(activeStory.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    title={paused ? "Resume" : "Pause"}
                    className="p-1.5 rounded-full bg-black/40 text-white/85 hover:text-white cursor-pointer"
                  >
                    {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  {(activeStory.userId === currentUser.id || isClientStaffRole(currentUser.role)) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteActiveStory()}
                      title="Delete story"
                      className="p-1.5 rounded-full bg-black/40 text-white/85 hover:text-[#FF7B77] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    aria-label="Close story viewer"
                    className="p-1.5 rounded-full bg-black/40 text-white hover:bg-black/70 cursor-pointer"
                  >
                    <X className="w-4.5 h-4.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Media stage with hold-to-pause and left/right tap zones */}
            <div
              className="relative flex-1 flex items-center justify-center bg-black overflow-hidden"
              onPointerDown={() => setPaused(true)}
              onPointerUp={() => setPaused(false)}
              onPointerCancel={() => setPaused(false)}
            >
              {activeStory.mediaType === "video" ? (
                <video
                  ref={videoRef}
                  key={activeStory.id}
                  src={activeStory.mediaUrl}
                  autoPlay
                  playsInline
                  onTimeUpdate={(e) => {
                    const el = e.currentTarget;
                    if (el.duration > 0) {
                      setProgressPct(Math.min(100, (el.currentTime / el.duration) * 100));
                    }
                  }}
                  onEnded={goNextStory}
                  className="w-full h-full object-contain"
                />
              ) : (
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || "Story"}
                  className="w-full h-full object-contain"
                />
              )}

              {/* Tap left/right overlays */}
              <button
                type="button"
                aria-label="Previous story"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrevStory();
                }}
                className="absolute inset-y-16 left-0 w-[34%] z-20 cursor-pointer flex items-center justify-start pl-2 opacity-0 hover:opacity-100 transition"
              >
                <span className="p-1.5 rounded-full bg-black/50 text-white">
                  <ChevronLeft className="w-5 h-5" />
                </span>
              </button>
              <button
                type="button"
                aria-label="Next story"
                onClick={(e) => {
                  e.stopPropagation();
                  goNextStory();
                }}
                className="absolute inset-y-16 right-0 w-[66%] z-20 cursor-pointer flex items-center justify-end pr-2 opacity-0 hover:opacity-100 transition"
              >
                <span className="p-1.5 rounded-full bg-black/50 text-white">
                  <ChevronRight className="w-5 h-5" />
                </span>
              </button>

              {viewerToast && (
                <div className="absolute top-24 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-black/80 text-white text-xs font-semibold border border-white/15">
                  {viewerToast}
                </div>
              )}
            </div>

            {/* Bottom caption, reactions & reply */}
            <div className="relative z-30 bg-gradient-to-t from-black via-black/90 to-transparent px-4 pt-6 pb-4 space-y-3">
              {(activeStory.symbolTag || activeStory.caption) && (
                <div className="space-y-1">
                  {activeStory.symbolTag && (
                    <span className="inline-block px-2 py-0.5 rounded-md bg-[#17C6B8]/20 text-[#5EEAD4] text-[10px] font-bold tracking-wider">
                      ${activeStory.symbolTag}
                    </span>
                  )}
                  {activeStory.caption && (
                    <p className="text-xs sm:text-sm text-white/95 leading-snug">
                      {activeStory.caption}
                    </p>
                  )}
                </div>
              )}

              {/* Reactions & Viewers */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {STORY_EMOJIS.map((emoji) => {
                    const count = activeStory.reactions?.[emoji]?.length || 0;
                    const reacted = activeStory.reactions?.[emoji]?.includes(currentUser.id);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void handleReactToStory(emoji)}
                        className={`px-2 py-1 rounded-full text-xs transition cursor-pointer inline-flex items-center gap-1 ${
                          reacted
                            ? "bg-[#17C6B8]/30 border border-[#17C6B8]"
                            : "bg-white/10 hover:bg-white/20 border border-transparent"
                        }`}
                      >
                        <span>{emoji}</span>
                        {count > 0 && <span className="text-[10px] text-white font-bold">{count}</span>}
                      </button>
                    );
                  })}
                </div>

                {(activeStory.userId === currentUser.id || isClientStaffRole(currentUser.role)) && (
                  <button
                    type="button"
                    onClick={() => setShowViewersDrawer((s) => !s)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/12 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#5EEAD4]" />
                    {activeStory.viewCount}
                  </button>
                )}
              </div>

              {/* Direct Reply bar for non-own stories */}
              {activeStory.userId !== currentUser.id && (
                <form onSubmit={handleSendStoryReply} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply to @${activeAuthor.userHandle}...`}
                    className="flex-1 px-3.5 py-2 rounded-full bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/50 outline-none focus:border-[#17C6B8]"
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim() || replySending}
                    className="p-2 rounded-full bg-[#17C6B8] text-[#08090B] disabled:opacity-40 cursor-pointer"
                  >
                    {replySending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </form>
              )}
            </div>

            {/* Story Viewers Drawer */}
            {showViewersDrawer && (
              <div className="absolute inset-x-0 bottom-0 z-40 max-h-[55%] bg-[#11151E] border-t border-white/15 rounded-t-3xl p-4 overflow-y-auto">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-[#17C6B8]" />
                    Seen by {activeStory.viewCount}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowViewersDrawer(false)}
                    className="text-white/70 hover:text-white p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {activeStory.viewers.length === 0 ? (
                  <p className="text-xs text-white/60 py-4 text-center">No views yet.</p>
                ) : (
                  <div className="space-y-2">
                    {activeStory.viewers.map((v) => (
                      <button
                        key={v.userId}
                        type="button"
                        onClick={() => {
                          closeViewer();
                          onOpenMemberProfile(v.userId);
                        }}
                        className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/5 text-left cursor-pointer"
                      >
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0"
                          style={{ backgroundColor: v.avatarColor || "#17C6B8" }}
                        >
                          {v.avatarUrl ? (
                            <img src={v.avatarUrl} alt={v.userName} className="w-full h-full object-cover" />
                          ) : (
                            v.userName.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">{v.userName}</div>
                          <div className="text-[10px] text-white/50">@{v.userHandle}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
