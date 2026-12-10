import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Flag,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { apiRequest, formatRoleLabel, isClientStaffRole } from "../apiClient";
import {
  CommunityMessageView,
  CommunitySpaceView,
  PlatformViewTab,
  UserProfile,
} from "../types";

interface CommunityViewProps {
  user: UserProfile;
  initialSpaceId?: string;
  onNavigate: (tab: PlatformViewTab, context?: { threadId?: string }) => void;
}

interface MemberPublicProfile {
  id: string;
  displayName: string;
  handle: string;
  role: UserProfile["role"];
  bio: string;
  teamTitle?: string;
  teamAvailability?: "Online" | "Away" | "Offline";
  avatarColor: string;
  avatarUrl?: string;
  experienceLevel: string;
  learningInterests: string[];
  xpPoints: number;
  streakDays: number;
  isFollowing: boolean;
  followersCount: number;
  allowDirectMessages: boolean;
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

const QUICK_EMOJIS = ["👍", "🔥", "🎯", "💡"];

export const CommunityView: React.FC<CommunityViewProps> = ({
  user,
  initialSpaceId,
  onNavigate,
}) => {
  const isStaff = isClientStaffRole(user.role);

  const [spaces, setSpaces] = useState<CommunitySpaceView[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSpaceId, setActiveSpaceId] = useState<string>(initialSpaceId || "");
  const [messages, setMessages] = useState<CommunityMessageView[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [composerText, setComposerText] = useState("");
  const [composerImage, setComposerImage] = useState<string>("");
  const [replyTarget, setReplyTarget] = useState<CommunityMessageView | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [memberModal, setMemberModal] = useState<MemberPublicProfile | null>(null);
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

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 900;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setComposerImage(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpace || (!composerText.trim() && !composerImage)) return;
    setSending(true);
    setError(null);
    try {
      const data = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${activeSpace.id}/messages`,
        "POST",
        {
          text: composerText.trim(),
          imageUrl: composerImage || undefined,
          replyToId: replyTarget?.id,
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setComposerText("");
      setComposerImage("");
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

  const openMemberProfile = async (memberId: string) => {
    try {
      const data = await apiRequest<{ member: MemberPublicProfile }>(`/api/members/${memberId}`);
      setMemberModal(data.member);
    } catch {
      // ignore
    }
  };

  const handleFollowMember = async () => {
    if (!memberModal) return;
    try {
      const out = await apiRequest<{ following: boolean }>(
        `/api/members/${memberModal.id}/follow`,
        "POST"
      );
      setMemberModal((prev) =>
        prev
          ? {
              ...prev,
              isFollowing: out.following,
              followersCount: out.following
                ? prev.followersCount + 1
                : Math.max(0, prev.followersCount - 1),
            }
          : null
      );
    } catch {
      // ignore
    }
  };

  const handleStartDmWithMember = async (member: MemberPublicProfile) => {
    try {
      const data = await apiRequest<{ thread: { id: string } }>("/api/dm/threads", "POST", {
        targetUserId: member.id,
        department: "Peer",
      });
      setMemberModal(null);
      onNavigate("team_dm", { threadId: data.thread.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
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

  const [mobileRoomOpen, setMobileRoomOpen] = useState(false);

  const canPostHere =
    activeSpace && !activeSpace.locked && (activeSpace.postPermission === "all" || isStaff);

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 lg:pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C69122] dark:text-[#D6A63D]">
            DPX Community
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-1">
            Learn · Share · Grow Together
          </h1>
        </div>
        {isStaff && (
          <button
            type="button"
            onClick={() => setCreateSpaceOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            New Space
          </button>
        )}
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {SPACE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === cat
                ? "bg-[#D6A63D] text-[#08090B]"
                : "border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] text-[#5C6472] dark:text-[#9299A3]"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Spaces List */}
        <div
          className={`lg:col-span-4 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-4 space-y-3 ${
            mobileRoomOpen ? "hidden lg:block" : "block"
          }`}
        >
          <div className="relative">
            <Search className="w-4 h-4 text-[#5C6472] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search spaces..."
              className="w-full min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] pl-9 pr-3 text-xs text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#D6A63D]"
            />
          </div>

          <div className="space-y-2">
            {loadingSpaces ? (
              <div className="h-40 rounded-xl bg-[#F8F9FB] dark:bg-[#15181D] animate-pulse" />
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
                    className={`w-full rounded-2xl border p-3.5 text-left transition cursor-pointer flex items-start justify-between gap-3 ${
                      selected
                        ? "border-[#D6A63D] bg-[#D6A63D]/8"
                        : "border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] hover:border-[#D6A63D]/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                          {spc.name}
                        </span>
                        {spc.locked && <Lock className="w-3.5 h-3.5 text-[#D6A63D] shrink-0" />}
                      </div>
                      <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3] truncate mt-0.5">
                        {spc.lastMessagePreview || spc.description}
                      </div>
                      <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3] mt-1 font-mono tabular-nums">
                        {spc.category} · {spc.messageCount} posts
                      </div>
                    </div>
                    {spc.unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#D6A63D] text-[#08090B] text-[10px] font-mono font-bold tabular-nums shrink-0">
                        {spc.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Room Chat */}
        <div
          className={`lg:col-span-8 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] flex flex-col min-h-[540px] max-h-[75dvh] ${
            mobileRoomOpen ? "flex" : "hidden lg:flex"
          }`}
        >
          {!activeSpace ? (
            <div className="m-auto p-8 text-center text-sm text-[#5C6472] dark:text-[#9299A3]">
              Select a DPX community space to start reading and collaborating.
            </div>
          ) : (
            <>
              {/* Room Header */}
              <div className="p-4 border-b border-[#E3E7EE] dark:border-[#292D34] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileRoomOpen(false)}
                    className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] inline-flex items-center justify-center cursor-pointer"
                    aria-label="Back to spaces"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                      {activeSpace.name}
                    </h2>
                    <div className="text-xs text-[#5C6472] dark:text-[#9299A3] truncate">
                      {activeSpace.description}
                    </div>
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#5C6472] dark:text-[#9299A3] font-mono tabular-nums shrink-0">
                  <Users className="w-3.5 h-3.5 text-[#17C6B8]" />
                  {activeSpace.activeParticipants} active
                </div>
              </div>

              {/* Pinned Space Notice */}
              {activeSpace.pinnedNotice && (
                <div className="px-4 py-2.5 bg-[#D6A63D]/10 border-b border-[#E3E7EE] dark:border-[#292D34] text-xs text-[#0D1016] dark:text-[#F5F5F5] flex items-center gap-2">
                  <Pin className="w-3.5 h-3.5 text-[#D6A63D] shrink-0" />
                  <span className="truncate">{activeSpace.pinnedNotice}</span>
                </div>
              )}

              {activeSpace.locked ? (
                <div className="m-auto p-8 max-w-md text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#D6A63D]/15 text-[#D6A63D] flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    Premium Community Lounge
                  </h3>
                  <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#9299A3]">
                    Connect with DPX Premium members, share chart setups, and join private mentor Q&amp;A threads.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate("membership")}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold cursor-pointer"
                  >
                    Upgrade Now · ₦5,000/mo
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  {/* Messages List */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {error && (
                      <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-3.5 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
                        {error}
                      </div>
                    )}

                    {loadingMsgs ? (
                      <div className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                        Loading discussion...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="py-12 text-center space-y-2">
                        <MessageSquare className="w-7 h-7 text-[#D6A63D] mx-auto" />
                        <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                          No messages in {activeSpace.name} yet
                        </div>
                        <p className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                          {canPostHere
                            ? "Start the conversation by introducing yourself or asking a trading question."
                            : "Staff announcements posted by DPX Admins will appear here."}
                        </p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = msg.userId === user.id;
                        return (
                          <div
                            key={msg.id}
                            className={`rounded-2xl border p-3.5 space-y-2 ${
                              msg.isPinned
                                ? "border-[#D6A63D]/60 bg-[#D6A63D]/6"
                                : "border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => void openMemberProfile(msg.userId)}
                                className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 cursor-pointer"
                              >
                                {msg.avatarUrl ? (
                                  <img
                                    src={msg.avatarUrl}
                                    alt={msg.userName}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 rounded-full object-cover shrink-0"
                                  />
                                ) : (
                                  <div
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-[#08090B] shrink-0"
                                    style={{ backgroundColor: msg.avatarColor || "#D6A63D" }}
                                  >
                                    {msg.userName.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                                    {msg.userName}
                                    <span className="ml-1.5 text-[11px] font-normal text-[#C69122] dark:text-[#D6A63D]">
                                      {formatRoleLabel(msg.userRole)}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3]">
                                    @{msg.userHandle} ·{" "}
                                    {new Date(msg.createdAt).toLocaleTimeString([], {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </div>
                                </div>
                              </button>

                              <div className="flex items-center gap-1 shrink-0">
                                {msg.isPinned && (
                                  <span className="text-[11px] font-semibold text-[#D6A63D] mr-1">
                                    Pinned
                                  </span>
                                )}
                                {isStaff && (
                                  <button
                                    type="button"
                                    onClick={() => void handleTogglePin(msg.id)}
                                    title="Pin / Unpin"
                                    className="p-1.5 rounded-lg text-[#5C6472] hover:text-[#D6A63D] cursor-pointer"
                                  >
                                    <Pin className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {!isMine && (
                                  <button
                                    type="button"
                                    onClick={() => setReportTarget(msg)}
                                    title="Report message"
                                    className="p-1.5 rounded-lg text-[#5C6472] hover:text-[#E05C65] cursor-pointer"
                                  >
                                    <Flag className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {(isMine || isStaff) && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteMsg(msg.id)}
                                    title="Delete message"
                                    className="p-1.5 rounded-lg text-[#5C6472] hover:text-[#E05C65] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {msg.replyPreview && (
                              <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#111317] px-3 py-1.5 text-[11px] text-[#5C6472] dark:text-[#9299A3]">
                                Replying to <strong>{msg.replyPreview.userName}</strong>:{" "}
                                {msg.replyPreview.text}
                              </div>
                            )}

                            {msg.text && (
                              <p className="text-xs sm:text-sm text-[#0D1016] dark:text-[#F5F5F5] whitespace-pre-wrap leading-relaxed">
                                {msg.text}
                              </p>
                            )}

                            {msg.imageUrl && (
                              <img
                                src={msg.imageUrl}
                                alt="Shared chart attachment"
                                referrerPolicy="no-referrer"
                                className="rounded-xl max-h-64 object-cover border border-[#E3E7EE] dark:border-[#292D34]"
                              />
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-1.5">
                                {QUICK_EMOJIS.map((em) => {
                                  const users = msg.reactions[em] || [];
                                  const reacted = users.includes(user.id);
                                  return (
                                    <button
                                      key={em}
                                      type="button"
                                      onClick={() => void handleReact(msg.id, em)}
                                      className={`px-2 py-0.5 rounded-lg text-xs border transition cursor-pointer ${
                                        reacted
                                          ? "border-[#D6A63D] bg-[#D6A63D]/15"
                                          : "border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317]"
                                      }`}
                                    >
                                      {em} {users.length > 0 ? users.length : ""}
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                onClick={() => setReplyTarget(msg)}
                                className="text-[11px] font-medium text-[#5C6472] hover:text-[#D6A63D] cursor-pointer"
                              >
                                Reply
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Composer */}
                  {canPostHere ? (
                    <form
                      onSubmit={handleSendMessage}
                      className="p-3 border-t border-[#E3E7EE] dark:border-[#292D34] space-y-2"
                    >
                      {replyTarget && (
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F8F9FB] dark:bg-[#15181D] px-3 py-1.5 text-xs">
                          <span className="truncate text-[#5C6472] dark:text-[#9299A3]">
                            Replying to <strong>{replyTarget.userName}</strong>: {replyTarget.text}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyTarget(null)}
                            className="text-[#5C6472] hover:text-[#0D1016] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {composerImage && (
                        <div className="relative inline-block">
                          <img
                            src={composerImage}
                            alt="Upload preview"
                            className="h-16 rounded-xl border border-[#E3E7EE] dark:border-[#292D34]"
                          />
                          <button
                            type="button"
                            onClick={() => setComposerImage("")}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#08090B] text-white inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <label className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] inline-flex items-center justify-center text-[#5C6472] hover:text-[#D6A63D] cursor-pointer shrink-0">
                          <ImageIcon className="w-4 h-4" />
                          <input type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
                        </label>
                        <input
                          type="text"
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          placeholder={`Message ${activeSpace.name}...`}
                          className="flex-1 min-h-[44px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3.5 text-sm text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#D6A63D]"
                        />
                        <button
                          type="submit"
                          disabled={sending || (!composerText.trim() && !composerImage)}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] disabled:opacity-45 text-[#08090B] inline-flex items-center justify-center cursor-pointer shrink-0"
                          aria-label="Send message"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-3 border-t border-[#E3E7EE] dark:border-[#292D34] text-center text-xs text-[#5C6472] dark:text-[#9299A3]">
                      Announcements in this room are posted by DPX Admins and Instructors.
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Member Profile Modal */}
      {memberModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                {memberModal.avatarUrl ? (
                  <img
                    src={memberModal.avatarUrl}
                    alt={memberModal.displayName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover"
                  />
                ) : (
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold text-[#08090B]"
                    style={{ backgroundColor: memberModal.avatarColor || "#D6A63D" }}
                  >
                    {memberModal.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    {memberModal.displayName}
                  </h3>
                  <div className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                    @{memberModal.handle} · {formatRoleLabel(memberModal.role)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMemberModal(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#292D34] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {memberModal.bio && (
              <p className="text-xs text-[#5C6472] dark:text-[#9299A3] leading-relaxed">
                {memberModal.bio}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2 text-center rounded-2xl bg-[#F8F9FB] dark:bg-[#15181D] p-3 text-xs tabular-nums">
              <div>
                <div className="font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                  {memberModal.xpPoints}
                </div>
                <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3]">XP</div>
              </div>
              <div>
                <div className="font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                  {memberModal.followersCount}
                </div>
                <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3]">Followers</div>
              </div>
              <div>
                <div className="font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                  {memberModal.experienceLevel}
                </div>
                <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3]">Level</div>
              </div>
            </div>

            {memberModal.id !== user.id && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleFollowMember()}
                  className={`flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    memberModal.isFollowing
                      ? "border border-[#E3E7EE] dark:border-[#292D34] text-[#0D1016] dark:text-[#F5F5F5]"
                      : "bg-[#D6A63D] text-[#08090B]"
                  }`}
                >
                  {memberModal.isFollowing ? (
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
                {memberModal.allowDirectMessages && (
                  <button
                    type="button"
                    onClick={() => void handleStartDmWithMember(memberModal)}
                    className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#17C6B8]/50 text-[#0E9F93] dark:text-[#17C6B8] text-xs font-semibold cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Message
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Report Message Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-sm rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Report Message</h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#292D34] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#5C6472] dark:text-[#9299A3]">
              Describe why this message violates DPX community standards (spam, scams, harassment, or misleading claims).
            </p>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Reason for report..."
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-3 text-xs focus:outline-none focus:border-[#D6A63D]"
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
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSpace}
            className="w-full max-w-sm rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Create Community Space</h3>
              <button
                type="button"
                onClick={() => setCreateSpaceOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#292D34] cursor-pointer"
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
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3 text-xs"
            />
            <select
              value={newSpaceCategory}
              onChange={(e) =>
                setNewSpaceCategory(e.target.value as CommunitySpaceView["category"])
              }
              className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] px-3 text-xs"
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
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-3 text-xs"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#D6A63D] text-[#08090B] text-xs font-semibold cursor-pointer"
            >
              Create Space
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
