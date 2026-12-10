import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Flag,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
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
  PublicMemberSummary,
  UserProfile,
} from "../types";
import { MemberProfileModal } from "./MemberProfileModal";
import { StoriesBarAndViewer } from "./StoriesBarAndViewer";

interface CommunityViewProps {
  user: UserProfile;
  initialSpaceId?: string;
  onNavigate: (tab: PlatformViewTab, context?: { threadId?: string }) => void;
}

const SPACE_CATEGORIES = [
  "All",
  "General",
  "Learning",
  "Market Analysis",
  "Announcements",
  "Success Stories",
  "Premium",
] as const;

const QUICK_EMOJIS = ["👋", "🔥", "🎯", "💡"];

function spaceBadgeStyle(category: CommunitySpaceView["category"]): string {
  if (category === "Announcements") return "bg-rose-950/60 text-rose-400 border-rose-500/20";
  if (category === "Success Stories") return "bg-[#17C6B8]/15 text-[#17C6B8] border-[#17C6B8]/30";
  if (category === "Premium") return "bg-[#17C6B8]/15 text-[#17C6B8] border-[#17C6B8]/30";
  if (category === "Market Analysis") return "bg-[#17C6B8]/15 text-[#17C6B8] border-[#17C6B8]/25";
  return "bg-[#161920] text-[#17C6B8] border-[#20242C]";
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  user,
  initialSpaceId,
  onNavigate,
}) => {
  const isStaff = isClientStaffRole(user.role);

  const [spaces, setSpaces] = useState<CommunitySpaceView[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSpaceId, setActiveSpaceId] = useState<string>(initialSpaceId || "");
  const [messages, setMessages] = useState<CommunityMessageView[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [pinnedExpanded, setPinnedExpanded] = useState(false);

  const [composerText, setComposerText] = useState("");
  const [composerImage, setComposerImage] = useState<string>("");
  const [composerVideo, setComposerVideo] = useState<string>("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [replyTarget, setReplyTarget] = useState<CommunityMessageView | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [profileModalMemberId, setProfileModalMemberId] = useState<string | null>(null);
  const [membersDrawerOpen, setMembersDrawerOpen] = useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = useState("");
  const [directoryMembers, setDirectoryMembers] = useState<PublicMemberSummary[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<CommunityMessageView | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState("");
  const [newSpaceCategory, setNewSpaceCategory] =
    useState<CommunitySpaceView["category"]>("General");
  const [newSpaceDesc, setNewSpaceDesc] = useState("");

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadSpaces = async () => {
    try {
      const data = await apiRequest<{ spaces: CommunitySpaceView[] }>("/api/community/spaces");
      const list = data.spaces || [];
      setSpaces(list);
      setActiveSpaceId((prev) => {
        if (initialSpaceId && list.some((s) => s.id === initialSpaceId)) return initialSpaceId;
        if (prev && list.some((s) => s.id === prev)) return prev;
        return list[0]?.id || "";
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingSpaces(false);
    }
  };

  const loadMessages = async (spaceId: string) => {
    if (!spaceId) return;
    setLoadingMsgs(true);
    setError(null);
    try {
      const data = await apiRequest<{ messages: CommunityMessageView[] }>(
        `/api/community/spaces/${spaceId}/messages`
      );
      setMessages(data.messages || []);
      setSpaces((prev) =>
        prev.map((s) => (s.id === spaceId ? { ...s, unreadCount: 0 } : s))
      );
    } catch (err) {
      setMessages([]);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingMsgs(false);
    }
  };

  useEffect(() => {
    void loadSpaces();
  }, []);

  useEffect(() => {
    if (initialSpaceId) setActiveSpaceId(initialSpaceId);
  }, [initialSpaceId]);

  const activeSpace = useMemo(
    () => spaces.find((s) => s.id === activeSpaceId) || null,
    [spaces, activeSpaceId]
  );

  useEffect(() => {
    if (activeSpace && !activeSpace.locked) {
      void loadMessages(activeSpace.id);
    } else {
      setMessages([]);
    }
  }, [activeSpace?.id, activeSpace?.locked]);

  useEffect(() => {
    const onLive = (e: Event) => {
      const evt = (e as CustomEvent).detail as {
        type?: string;
        spaceId?: string;
        message?: CommunityMessageView;
        messageId?: string;
        space?: CommunitySpaceView;
      };
      if (!evt?.type) return;
      if (evt.type === "community:space" && evt.space) {
        setSpaces((prev) => [...prev, evt.space!]);
      } else if (evt.type === "community:message" && evt.message) {
        if (evt.spaceId === activeSpaceId) {
          setMessages((prev) =>
            prev.some((m) => m.id === evt.message!.id) ? prev : [...prev, evt.message!]
          );
          void apiRequest(`/api/community/spaces/${evt.spaceId}/read`, "POST").catch(() => {});
        } else {
          setSpaces((prev) =>
            prev.map((s) =>
              s.id === evt.spaceId
                ? {
                    ...s,
                    unreadCount: s.unreadCount + 1,
                    messageCount: s.messageCount + 1,
                    lastMessagePreview: evt.message!.text.slice(0, 90),
                  }
                : s
            )
          );
        }
      } else if (evt.type === "community:reaction" && evt.message && evt.spaceId === activeSpaceId) {
        setMessages((prev) => prev.map((m) => (m.id === evt.message!.id ? evt.message! : m)));
      } else if (evt.type === "community:pin" && evt.message && evt.spaceId === activeSpaceId) {
        setMessages((prev) => prev.map((m) => (m.id === evt.message!.id ? evt.message! : m)));
      } else if (evt.type === "community:delete" && evt.messageId && evt.spaceId === activeSpaceId) {
        setMessages((prev) => prev.filter((m) => m.id !== evt.messageId));
      }
    };
    window.addEventListener("dpx:platform-event", onLive);
    return () => window.removeEventListener("dpx:platform-event", onLive);
  }, [activeSpaceId]);

  const filteredSpaces = useMemo(() => {
    return spaces.filter((s) => {
      if (selectedCategory !== "All" && s.category !== selectedCategory) return false;
      if (
        searchQuery.trim() &&
        !`${s.name} ${s.description}`.toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [spaces, selectedCategory, searchQuery]);

  const loadDirectoryMembers = async (q = memberSearchQuery) => {
    setLoadingMembers(true);
    try {
      const res = await apiRequest<{ members: PublicMemberSummary[] }>(
        `/api/members${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`
      );
      setDirectoryMembers(res.members || []);
    } catch {
      // ignore
    } finally {
      setLoadingMembers(false);
    }
  };

  useEffect(() => {
    if (!membersDrawerOpen) return;
    const t = window.setTimeout(() => void loadDirectoryMembers(memberSearchQuery), 180);
    return () => window.clearTimeout(t);
  }, [membersDrawerOpen, memberSearchQuery]);

  const handleQuickFollowToggle = async (memberId: string) => {
    setFollowBusyId(memberId);
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/members/${encodeURIComponent(memberId)}/follow`,
        "POST"
      );
      setDirectoryMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? { ...m, isFollowing: res.following, followersCount: res.followersCount }
            : m
        )
      );
    } catch {
      // ignore
    } finally {
      setFollowBusyId(null);
    }
  };

  const handleMediaPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingMedia(true);
    setError(null);
    try {
      const asset = await uploadMediaFromDevice(file, "any");
      if (asset.mediaType === "video") {
        setComposerVideo(asset.url);
        setComposerImage("");
      } else {
        setComposerImage(asset.url);
        setComposerVideo("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload media from device.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpace || (!composerText.trim() && !composerImage && !composerVideo)) return;
    setSending(true);
    setError(null);
    try {
      const data = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${activeSpace.id}/messages`,
        "POST",
        {
          text: composerText.trim(),
          imageUrl: composerImage || undefined,
          videoUrl: composerVideo || undefined,
          replyToId: replyTarget?.id,
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setComposerText("");
      setComposerImage("");
      setComposerVideo("");
      setReplyTarget(null);
      window.setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    if (!activeSpace) return;
    try {
      const data = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${activeSpace.id}/messages/${msgId}/react`,
        "POST",
        { emoji }
      );
      setMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
    } catch {
      // ignore
    }
  };

  const handleTogglePin = async (msgId: string) => {
    if (!activeSpace) return;
    try {
      const data = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${activeSpace.id}/messages/${msgId}/pin`,
        "POST"
      );
      setMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
    } catch {
      // ignore
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    if (!activeSpace) return;
    try {
      await apiRequest(`/api/community/spaces/${activeSpace.id}/messages/${msgId}`, "DELETE");
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const openMemberProfile = (memberId: string) => {
    setProfileModalMemberId(memberId);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || !reportReason.trim()) return;
    setReportSubmitting(true);
    try {
      await apiRequest("/api/reports/content", "POST", {
        targetType: "community_message",
        targetId: reportTarget.id,
        spaceId: reportTarget.spaceId,
        reason: reportReason.trim(),
        snippet: reportTarget.text.slice(0, 140),
      });
      setReportTarget(null);
      setReportReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    try {
      const data = await apiRequest<{ space: CommunitySpaceView }>("/api/community/spaces", "POST", {
        name: newSpaceName.trim(),
        category: newSpaceCategory,
        description: newSpaceDesc.trim(),
      });
      setSpaces((prev) => [...prev, data.space]);
      setActiveSpaceId(data.space.id);
      setCreateSpaceOpen(false);
      setNewSpaceName("");
      setNewSpaceDesc("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const [mobileRoomOpen, setMobileRoomOpen] = useState(Boolean(initialSpaceId));

  const canPostHere =
    activeSpace && !activeSpace.locked && (activeSpace.postPermission === "all" || isStaff);

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-20 lg:pb-6">
      {/* Top Messages Header Bar + Community / DPX Team Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#0D1016] dark:text-white">
            Messages
          </h1>
          <div className="inline-flex items-center p-1 rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-xs font-semibold">
            <span className="px-3.5 py-1 rounded-full bg-[#17C6B8] text-black font-bold">
              Community
            </span>
            <button
              type="button"
              onClick={() => onNavigate("team_dm")}
              className="px-3.5 py-1 rounded-full text-[#5C6472] dark:text-[#8B93A1] hover:text-white cursor-pointer"
            >
              DPX Team &amp; DMs
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMembersDrawerOpen((v) => !v)}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-full border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition ${
              membersDrawerOpen
                ? "border-[#17C6B8] bg-[#17C6B8]/15 text-[#17C6B8]"
                : "border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-[#0D1016] dark:text-white hover:border-[#17C6B8]"
            }`}
          >
            <Users className="w-4 h-4 text-[#17C6B8]" />
            <span>Traders</span>
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search spaces"
            className="min-h-[40px] min-w-[40px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] inline-flex items-center justify-center text-[#0D1016] dark:text-white cursor-pointer hover:border-[#17C6B8]"
          >
            <Search className="w-4.5 h-4.5" />
          </button>
          {isStaff && (
            <button
              type="button"
              onClick={() => setCreateSpaceOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-full bg-[#17C6B8] text-black text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4.5 h-4.5" />
              New Space
            </button>
          )}
        </div>
      </div>

      {/* Instagram-style Stories Strip */}
      {!mobileRoomOpen && (
        <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#050608] px-4 py-3">
          <StoriesBarAndViewer
            currentUser={user}
            onOpenMemberProfile={(id) => setProfileModalMemberId(id)}
            onNavigateToDm={(threadId) => onNavigate("team_dm", { threadId })}
            compact
          />
        </div>
      )}

      {/* Traders Discovery & Follow Panel */}
      {membersDrawerOpen && (
        <div className="rounded-3xl border border-[#17C6B8]/30 bg-white dark:bg-[#090B0F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#17C6B8]/15 text-[#17C6B8] flex items-center justify-center">
                <Users className="w-4.5 h-4.5" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#0D1016] dark:text-white">
                  DPX Member Directory
                </div>
                <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                  Tap any trader to view profile, XP, followers, or follow
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMembersDrawerOpen(false)}
              className="p-1.5 rounded-xl text-[#5C6472] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#5C6472] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberSearchQuery}
              onChange={(e) => setMemberSearchQuery(e.target.value)}
              placeholder="Search traders by name or @handle..."
              className="w-full min-h-[40px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] pl-10 pr-4 text-xs text-[#0D1016] dark:text-white focus:outline-none focus:border-[#17C6B8]"
            />
          </div>

          {loadingMembers ? (
            <div className="py-4 flex items-center justify-center gap-2 text-xs text-[#8B93A1]">
              <Loader2 className="w-4 h-4 animate-spin text-[#17C6B8]" />
              Loading traders...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
              {directoryMembers
                .filter((m) => m.id !== user.id)
                .map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014]"
                  >
                    <button
                      type="button"
                      onClick={() => setProfileModalMemberId(m.id)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-black overflow-hidden shrink-0"
                        style={{ backgroundColor: m.avatarColor || "#17C6B8" }}
                      >
                        {m.avatarUrl ? (
                          <img src={m.avatarUrl} alt={m.displayName} className="w-full h-full object-cover" />
                        ) : (
                          m.displayName.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0D1016] dark:text-white truncate group-hover:text-[#17C6B8]">
                          {m.displayName}
                        </div>
                        <div className="text-[10px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                          @{m.handle} · {m.followersCount} followers
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={followBusyId === m.id}
                      onClick={() => void handleQuickFollowToggle(m.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 cursor-pointer transition ${
                        m.isFollowing
                          ? "border border-[#E3E7EE] dark:border-[#2A303D] text-[#0D1016] dark:text-white"
                          : "bg-[#17C6B8] text-black"
                      }`}
                    >
                      {m.isFollowing ? "Following" : "Follow"}
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Search + Category Filter Chips */}
      {(searchOpen || selectedCategory !== "All") && (
        <div className="relative">
          <Search className="w-4 h-4 text-[#5C6472] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search community channels..."
            className="w-full min-h-[42px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] pl-10 pr-4 text-xs text-[#0D1016] dark:text-white focus:outline-none focus:border-[#17C6B8]"
          />
        </div>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {SPACE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === cat
                ? "bg-[#17C6B8] text-black font-bold"
                : "border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-[#5C6472] dark:text-[#8B93A1]"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Clean Pure-Black Channel List (matching reference screenshot) */}
        <div
          className={`lg:col-span-4 rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#000000] overflow-hidden divide-y divide-[#E3E7EE] dark:divide-[#151820] ${
            mobileRoomOpen ? "hidden lg:block" : "block"
          }`}
        >
          {loadingSpaces ? (
            <div className="p-4 space-y-3">
              {[0, 1, 2, 3].map((n) => (
                <div key={n} className="h-14 rounded-2xl bg-[#F8F9FB] dark:bg-[#0E1014]" />
              ))}
            </div>
          ) : filteredSpaces.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
              No spaces match your filter.
            </div>
          ) : (
            filteredSpaces.map((spc) => {
              const selected = spc.id === activeSpace?.id;
              return (
                <button
                  key={spc.id}
                  type="button"
                  onClick={() => {
                    setActiveSpaceId(spc.id);
                    setMobileRoomOpen(true);
                  }}
                  className={`w-full px-4 py-3.5 text-left transition cursor-pointer flex items-center gap-3.5 ${
                    selected
                      ? "bg-[#17C6B8]/8 dark:bg-[#0E1014]"
                      : "hover:bg-[#F8F9FB] dark:hover:bg-[#0B0D11]"
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-full border flex items-center justify-center text-sm font-display font-bold shrink-0 ${spaceBadgeStyle(
                      spc.category
                    )}`}
                  >
                    {spc.name.slice(0, 1).toUpperCase()}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-[#0D1016] dark:text-white truncate">
                          {spc.name}
                        </span>
                        {spc.locked && <Lock className="w-3.5 h-3.5 text-[#17C6B8] shrink-0" />}
                      </div>
                      <span className="text-[11px] font-mono text-[#5C6472] dark:text-[#8B93A1] shrink-0">
                        {spc.messageCount > 0 ? `${spc.messageCount}` : ""}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                        {spc.lastMessagePreview || spc.description || "No messages yet"}
                      </p>
                      {spc.unreadCount > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#17C6B8] text-black text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                          {spc.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Active Room Chat (matching reference Newbies Lounge screenshot) */}
        <div
          className={`lg:col-span-8 rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#000000] flex flex-col min-h-[540px] max-h-[75dvh] overflow-hidden ${
            mobileRoomOpen ? "flex" : "hidden lg:flex"
          }`}
        >
          {!activeSpace ? (
            <div className="m-auto p-8 text-center text-sm text-[#5C6472] dark:text-[#8B93A1]">
              Select a DPX community space to start reading and collaborating.
            </div>
          ) : (
            <>
              {/* Room Header */}
              <div className="px-4 py-3 border-b border-[#E3E7EE] dark:border-[#20242C] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileRoomOpen(false)}
                    className="lg:hidden min-h-[38px] min-w-[38px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] inline-flex items-center justify-center cursor-pointer"
                    aria-label="Back to spaces"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div
                    className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-display font-bold shrink-0 ${spaceBadgeStyle(
                      activeSpace.category
                    )}`}
                  >
                    {activeSpace.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <h2 className="text-sm sm:text-base font-display font-bold text-[#0D1016] dark:text-white truncate">
                        {activeSpace.name}
                      </h2>
                      <ChevronRight className="w-4 h-4 text-[#8B93A1] shrink-0" />
                    </div>
                    <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                      {activeSpace.activeParticipants} active · {activeSpace.category}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate("team_dm")}
                    title="Ask DPX Support or Mentors"
                    className="w-9 h-9 rounded-full bg-[#17C6B8]/12 text-[#17C6B8] inline-flex items-center justify-center cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* PINNED Notice Banner matching reference screenshot */}
              {activeSpace.pinnedNotice && (
                <button
                  type="button"
                  onClick={() => setPinnedExpanded((v) => !v)}
                  className="w-full px-4 py-2.5 bg-[#17C6B8]/10 dark:bg-[#081A18] border-b border-[#17C6B8]/25 text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Pin className="w-4 h-4 text-[#17C6B8] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#17C6B8]">
                        PINNED
                      </div>
                      <div
                        className={`text-xs text-[#0D1016] dark:text-neutral-200 ${
                          pinnedExpanded ? "" : "truncate"
                        }`}
                      >
                        {activeSpace.pinnedNotice}
                      </div>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-[#8B93A1] shrink-0 transition ${
                      pinnedExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>
              )}

              {activeSpace.locked ? (
                <div className="m-auto p-8 max-w-md text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#17C6B8]/15 text-[#17C6B8] flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-display font-bold text-[#0D1016] dark:text-white">
                    Premium Community Lounge
                  </h3>
                  <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#8B93A1]">
                    Connect with DPX Premium members, share chart setups, and join private mentor Q&amp;A threads.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate("membership")}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#17C6B8] text-black text-xs font-bold cursor-pointer"
                  >
                    Upgrade Now · ₦5,000/mo
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  {/* Clean Pure-Black Chat Stream */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {error && (
                      <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-3.5 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
                        {error}
                      </div>
                    )}

                    {loadingMsgs ? (
                      <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                        Loading discussion...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="py-12 text-center space-y-3">
                        <div className="w-14 h-14 rounded-2xl bg-[#17C6B8]/15 border border-[#17C6B8]/30 text-[#17C6B8] flex items-center justify-center mx-auto">
                          <MessageSquare className="w-7 h-7" />
                        </div>
                        <div className="text-sm font-semibold text-[#0D1016] dark:text-white">
                          No messages in {activeSpace.name} yet
                        </div>
                        <p className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                          {canPostHere
                            ? "Start the conversation by saying hi or asking a trading question."
                            : "Staff announcements posted by DPX Admins will appear here."}
                        </p>
                        {canPostHere && (
                          <button
                            type="button"
                            onClick={() => setComposerText("👋 Hey everyone! Excited to learn and trade with DPX.")}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#17C6B8]/15 border border-[#17C6B8]/40 text-xs font-bold text-[#0B847A] dark:text-[#17C6B8] cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Wave &amp; Say Hi
                          </button>
                        )}
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = msg.userId === user.id;
                        const waveCount = (msg.reactions["👋"] || []).length;
                        const hasWaved = (msg.reactions["👋"] || []).includes(user.id);
                        return (
                          <div key={msg.id} className="flex items-start gap-3 group">
                            <button
                              type="button"
                              onClick={() => void openMemberProfile(msg.userId)}
                              className="shrink-0 cursor-pointer"
                            >
                              {msg.avatarUrl ? (
                                <img
                                  src={msg.avatarUrl}
                                  alt={msg.userName}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover"
                                />
                              ) : (
                                <div
                                  className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-black"
                                  style={{ backgroundColor: msg.avatarColor || "#17C6B8" }}
                                >
                                  {msg.userName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                            </button>

                            <div className="flex-1 min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => void openMemberProfile(msg.userId)}
                                    className="text-xs sm:text-sm font-bold text-[#0D1016] dark:text-white hover:text-[#17C6B8] cursor-pointer"
                                  >
                                    {msg.userName}
                                  </button>
                                  <span className="px-2 py-0.5 rounded-md bg-[#F1F3F7] dark:bg-[#161920] text-[10px] font-semibold text-[#5C6472] dark:text-[#9CA3AF]">
                                    {formatRoleLabel(msg.userRole)}
                                  </span>
                                  <span className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                                    {new Date(msg.createdAt).toLocaleTimeString([], {
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                  {msg.isPinned && (
                                    <span className="text-[10px] font-bold text-[#17C6B8]">
                                      PINNED
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100">
                                  {isStaff && (
                                    <button
                                      type="button"
                                      onClick={() => void handleTogglePin(msg.id)}
                                      title="Pin / Unpin"
                                      className="p-1 text-[#5C6472] hover:text-[#17C6B8] cursor-pointer"
                                    >
                                      <Pin className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {!isMine && (
                                    <button
                                      type="button"
                                      onClick={() => setReportTarget(msg)}
                                      title="Report message"
                                      className="p-1 text-[#5C6472] hover:text-[#E05C65] cursor-pointer"
                                    >
                                      <Flag className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {(isMine || isStaff) && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteMsg(msg.id)}
                                      title="Delete message"
                                      className="p-1 text-[#5C6472] hover:text-[#E05C65] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {msg.replyPreview && (
                                <div className="rounded-xl bg-[#F8F9FB] dark:bg-[#0E1014] border-l-2 border-[#17C6B8] px-3 py-1.5 text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                                  Replying to <strong>{msg.replyPreview.userName}</strong>:{" "}
                                  {msg.replyPreview.text}
                                </div>
                              )}

                              {msg.text && (
                                <p className="text-xs sm:text-sm text-[#0D1016] dark:text-neutral-100 whitespace-pre-wrap leading-relaxed">
                                  {msg.text}
                                </p>
                              )}

                              {msg.imageUrl && (
                                <img
                                  src={msg.imageUrl}
                                  alt="Shared chart attachment"
                                  referrerPolicy="no-referrer"
                                  className="rounded-2xl max-h-72 object-cover border border-[#E3E7EE] dark:border-[#20242C]"
                                />
                              )}

                              {msg.videoUrl && (
                                <video
                                  src={msg.videoUrl}
                                  controls
                                  playsInline
                                  className="rounded-2xl max-h-72 w-full bg-black border border-[#E3E7EE] dark:border-[#20242C]"
                                />
                              )}

                              {/* Wave & Quick Reactions Row */}
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => void handleReact(msg.id, "👋")}
                                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                                    hasWaved
                                      ? "border-[#17C6B8] bg-[#17C6B8]/15 text-[#17C6B8]"
                                      : "border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#14171D] text-[#0D1016] dark:text-neutral-200"
                                  }`}
                                >
                                  👋 Wave{waveCount > 0 ? ` ${waveCount}` : ""}
                                </button>
                                {QUICK_EMOJIS.filter((e) => e !== "👋").map((em) => {
                                  const users = msg.reactions[em] || [];
                                  const reacted = users.includes(user.id);
                                  return (
                                    <button
                                      key={em}
                                      type="button"
                                      onClick={() => void handleReact(msg.id, em)}
                                      className={`px-2.5 py-1 rounded-full text-xs border transition cursor-pointer ${
                                        reacted
                                          ? "border-[#17C6B8] bg-[#17C6B8]/15"
                                          : "border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#14171D]"
                                      }`}
                                    >
                                      {em} {users.length > 0 ? users.length : ""}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() => setReplyTarget(msg)}
                                  className="px-2 py-1 text-[11px] font-medium text-[#5C6472] hover:text-[#17C6B8] cursor-pointer"
                                >
                                  Reply
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Rounded Pill Composer matching reference Newbies Lounge */}
                  {canPostHere ? (
                    <form
                      onSubmit={handleSendMessage}
                      className="p-3 border-t border-[#E3E7EE] dark:border-[#20242C] space-y-2 bg-white dark:bg-[#000000]"
                    >
                      {replyTarget && (
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F8F9FB] dark:bg-[#0E1014] px-3 py-1.5 text-xs">
                          <span className="truncate text-[#5C6472] dark:text-[#8B93A1]">
                            Replying to <strong>{replyTarget.userName}</strong>: {replyTarget.text}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyTarget(null)}
                            className="text-[#5C6472] hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {(composerImage || composerVideo) && (
                        <div className="relative inline-block">
                          {composerVideo ? (
                            <video
                              src={composerVideo}
                              controls
                              playsInline
                              className="h-24 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-black"
                            />
                          ) : (
                            <img
                              src={composerImage}
                              alt="Upload preview"
                              className="h-20 rounded-xl border border-[#E3E7EE] dark:border-[#20242C]"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setComposerImage("");
                              setComposerVideo("");
                            }}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black text-white inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <label
                          title="Upload photo or video from device"
                          className="min-h-[42px] min-w-[42px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#14171D] inline-flex items-center justify-center text-[#17C6B8] hover:border-[#17C6B8] cursor-pointer shrink-0"
                        >
                          {uploadingMedia ? (
                            <Loader2 className="w-4.5 h-4.5 animate-spin" />
                          ) : (
                            <ImageIcon className="w-4.5 h-4.5" />
                          )}
                          <input
                            type="file"
                            accept="image/*,video/*"
                            disabled={uploadingMedia}
                            onChange={(e) => void handleMediaPick(e)}
                            className="hidden"
                          />
                        </label>
                        <input
                          type="text"
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          placeholder={`Message #${activeSpace.name}`}
                          className="flex-1 min-h-[42px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#14171D] px-4 text-sm text-[#0D1016] dark:text-white focus:outline-none focus:border-[#17C6B8]"
                        />
                        <button
                          type="submit"
                          disabled={
                            sending ||
                            uploadingMedia ||
                            (!composerText.trim() && !composerImage && !composerVideo)
                          }
                          className="min-h-[42px] min-w-[42px] rounded-full bg-[#17C6B8] hover:opacity-90 disabled:opacity-40 text-black inline-flex items-center justify-center cursor-pointer shrink-0"
                          aria-label="Send message"
                        >
                          <Send className="w-4.5 h-4.5" />
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-3 border-t border-[#E3E7EE] dark:border-[#20242C] text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
                      Announcements in this room are posted by DPX Admins and Instructors.
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>

      <MemberProfileModal
        memberId={profileModalMemberId}
        currentUserId={user.id}
        onClose={() => setProfileModalMemberId(null)}
        onSelectMember={(id) => setProfileModalMemberId(id)}
        onMessageMember={(threadId) => onNavigate("team_dm", { threadId })}
        onFollowUpdated={() => void loadDirectoryMembers(memberSearchQuery)}
      />

      {/* Report Message Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-sm rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Report Message</h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
              Describe why this message violates DPX community standards (spam, scams, harassment, or misleading claims).
            </p>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Reason for report..."
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] p-3 text-xs focus:outline-none focus:border-[#17C6B8]"
            />
            <button
              type="submit"
              disabled={reportSubmitting}
              className="w-full min-h-[42px] rounded-xl bg-[#E05C65] text-white text-xs font-semibold cursor-pointer"
            >
              {reportSubmitting ? "Submitting..." : "Submit Report"}
            </button>
          </form>
        </div>
      )}

      {/* Create Space Modal (Staff) */}
      {createSpaceOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSpace}
            className="w-full max-w-sm rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Create Community Space</h3>
              <button
                type="button"
                onClick={() => setCreateSpaceOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newSpaceName}
              onChange={(e) => setNewSpaceName(e.target.value)}
              placeholder="Space title"
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] px-3 text-xs"
            />
            <select
              value={newSpaceCategory}
              onChange={(e) =>
                setNewSpaceCategory(e.target.value as CommunitySpaceView["category"])
              }
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] px-3 text-xs"
            >
              {SPACE_CATEGORIES.filter((c) => c !== "All").map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              value={newSpaceDesc}
              onChange={(e) => setNewSpaceDesc(e.target.value)}
              placeholder="Purpose of this space..."
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] p-3 text-xs"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#17C6B8] text-black text-xs font-bold cursor-pointer"
            >
              Create Space
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
