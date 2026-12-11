import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BellOff,
  CheckCheck,
  Copy,
  Download,
  Edit3,
  FileText,
  Flag,
  Forward,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  PanelRight,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Send,
  Settings2,
  Smile,
  Square,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  apiRequest,
  isClientPremium,
  isClientStaffRole,
  uploadMediaFromDevice,
} from "../apiClient";
import {
  CommunityMessageView,
  CommunityPostPermission,
  CommunitySpaceView,
  PlatformViewTab,
  PublicMemberSummary,
  UserProfile,
} from "../types";
import { NotesBarAndModal } from "./NotesBarAndModal";
import { RoleBadge } from "./RoleBadge";
import {
  extractStandaloneEmojis,
  TELEGRAM_QUICK_REACTIONS,
  TelegramEmoji,
  TelegramEmojiPicker,
  TelegramMessageText,
  TelegramVoicePlayer,
} from "./TelegramEmoji";

interface CommunityViewProps {
  user: UserProfile;
  initialSpaceId?: string;
  onNavigate: (
    tab: PlatformViewTab,
    context?: { threadId?: string; memberId?: string }
  ) => void;
}

const CHANNEL_FOLDERS = [
  "All",
  "Unread",
  "General",
  "Learning",
  "Market Analysis",
  "Announcements",
  "Success Stories",
  "Premium",
] as const;

const MUTED_CHANNELS_KEY = "dpx_tg_muted_channels";

function formatDayDivider(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function formatShortTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPostPermissionLabel(perm: CommunityPostPermission): string {
  switch (perm) {
    case "staff":
      return "Admins Only";
    case "premium":
      return "VIP Only";
    case "free":
      return "Free Members";
    case "all":
    default:
      return "All Users";
  }
}

function canUserPostInSpace(space: CommunitySpaceView | null, user: UserProfile): boolean {
  if (!space || space.locked || user.isMuted) return false;
  const isStaff = isClientStaffRole(user.role);
  if (isStaff) return true;
  const hasPremium = isClientPremium(user);
  if (space.postPermission === "staff") return false;
  if (space.postPermission === "premium") return hasPremium;
  if (space.postPermission === "free") return !hasPremium;
  return true;
}

function channelAvatarColor(category: CommunitySpaceView["category"]): string {
  switch (category) {
    case "Announcements":
      return "#E05C65";
    case "Premium":
      return "#D6A63D";
    case "Success Stories":
      return "#20B879";
    case "Market Analysis":
      return "#17C6B8";
    case "Learning":
      return "#5B7CFA";
    default:
      return "#2AABEE";
  }
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  user,
  initialSpaceId,
  onNavigate,
}) => {
  const isStaff = isClientStaffRole(user.role);
  const hasPremium = isClientPremium(user);

  const [spaces, setSpaces] = useState<CommunitySpaceView[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>("All");
  const [channelSearch, setChannelSearch] = useState("");
  const [activeSpaceId, setActiveSpaceId] = useState<string>(initialSpaceId || "");
  const [messages, setMessages] = useState<CommunityMessageView[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [mobileRoomOpen, setMobileRoomOpen] = useState(Boolean(initialSpaceId));

  // Mute state
  const [mutedIds, setMutedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(MUTED_CHANNELS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  // In-chat search, pinned banner, info drawer, scroll button
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [pinnedIdx, setPinnedIdx] = useState(0);
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<"about" | "media" | "files" | "pinned">("about");
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Composer state
  const [composerText, setComposerText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentKind, setAttachmentKind] = useState<"image" | "video" | "file" | "">("");
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentBytes, setAttachmentBytes] = useState<number | undefined>(undefined);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<CommunityMessageView | null>(null);
  const [editingTarget, setEditingTarget] = useState<CommunityMessageView | null>(null);
  const [sending, setSending] = useState(false);

  // Voice recording
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordDurationRef = useRef(0);

  // Multi-select
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Poll creation modal
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["Bullish Continuation", "Bearish Reversal"]);

  // Forward modal
  const [forwardMessages, setForwardMessages] = useState<CommunityMessageView[]>([]);

  // Photo lightbox
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Traders directory modal/drawer
  const [membersDrawerOpen, setMembersDrawerOpen] = useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = useState("");
  const [directoryMembers, setDirectoryMembers] = useState<PublicMemberSummary[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  // Report modal
  const [reportTarget, setReportTarget] = useState<CommunityMessageView | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);

  // Create Space modal (Staff)
  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState("");
  const [newSpaceCategory, setNewSpaceCategory] =
    useState<CommunitySpaceView["category"]>("General");
  const [newSpaceDesc, setNewSpaceDesc] = useState("");
  const [newSpaceAvatarUrl, setNewSpaceAvatarUrl] = useState("");
  const [newSpaceAccessTier, setNewSpaceAccessTier] = useState<"all" | "premium">("all");
  const [newSpacePostPerm, setNewSpacePostPerm] = useState<CommunityPostPermission>("all");

  // Edit Channel modal (Staff)
  const [editSpaceOpen, setEditSpaceOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editAvatarUrl, setEditAvatarUrl] = useState("");
  const [editPinnedNotice, setEditPinnedNotice] = useState("");
  const [editAccessTier, setEditAccessTier] = useState<"all" | "premium">("all");
  const [editPostPerm, setEditPostPerm] = useState<CommunityPostPermission>("all");
  const [editCategory, setEditCategory] = useState<CommunitySpaceView["category"]>("General");
  const [editSaving, setEditSaving] = useState(false);
  const [uploadingSpacePfp, setUploadingSpacePfp] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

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
        `/api/community/spaces/${encodeURIComponent(spaceId)}/messages`
      );
      setMessages(data.messages || []);
      setSpaces((prev) =>
        prev.map((s) => (s.id === spaceId ? { ...s, unreadCount: 0 } : s))
      );
      window.setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "auto" }), 60);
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
    if (initialSpaceId) {
      setActiveSpaceId(initialSpaceId);
      setMobileRoomOpen(true);
    }
  }, [initialSpaceId]);

  const activeSpace = useMemo(
    () => spaces.find((s) => s.id === activeSpaceId) || null,
    [spaces, activeSpaceId]
  );

  useEffect(() => {
    setReplyTarget(null);
    setEditingTarget(null);
    setSelectMode(false);
    setSelectedIds([]);
    setInChatQuery("");
    setInChatSearchOpen(false);
    setEmojiPickerOpen(false);
    setAttachMenuOpen(false);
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
        setSpaces((prev) =>
          prev.some((s) => s.id === evt.space!.id)
            ? prev.map((s) => (s.id === evt.space!.id ? { ...s, ...evt.space! } : s))
            : [...prev, evt.space!]
        );
      } else if (evt.type === "community:message" && evt.message) {
        if (evt.spaceId === activeSpaceId) {
          setMessages((prev) =>
            prev.some((m) => m.id === evt.message!.id) ? prev : [...prev, evt.message!]
          );
          void apiRequest(`/api/community/spaces/${encodeURIComponent(evt.spaceId)}/read`, "POST").catch(() => {});
        } else {
          setSpaces((prev) =>
            prev.map((s) =>
              s.id === evt.spaceId
                ? {
                    ...s,
                    unreadCount: s.unreadCount + 1,
                    messageCount: s.messageCount + 1,
                    lastMessagePreview: evt.message!.text.slice(0, 90),
                    lastActivityAt: evt.message!.createdAt,
                  }
                : s
            )
          );
        }
      } else if (
        (evt.type === "community:reaction" ||
          evt.type === "community:pin" ||
          evt.type === "community:edit") &&
        evt.message &&
        evt.spaceId === activeSpaceId
      ) {
        setMessages((prev) => prev.map((m) => (m.id === evt.message!.id ? evt.message! : m)));
      } else if (evt.type === "community:delete" && evt.messageId && evt.spaceId === activeSpaceId) {
        setMessages((prev) => prev.filter((m) => m.id !== evt.messageId));
      }
    };
    window.addEventListener("dpx:platform-event", onLive);
    return () => window.removeEventListener("dpx:platform-event", onLive);
  }, [activeSpaceId]);

  const filteredSpaces = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    return spaces.filter((s) => {
      if (selectedFolder === "Unread" && s.unreadCount <= 0) return false;
      if (
        selectedFolder !== "All" &&
        selectedFolder !== "Unread" &&
        s.category !== selectedFolder
      ) {
        return false;
      }
      if (q && !`${s.name} ${s.description} ${s.category}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [spaces, selectedFolder, channelSearch]);

  const filteredMessages = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.userName.toLowerCase().includes(q) ||
        (m.fileName || "").toLowerCase().includes(q)
    );
  }, [messages, inChatQuery]);

  const pinnedMessages = useMemo(() => messages.filter((m) => m.isPinned), [messages]);
  const currentPinned = pinnedMessages[pinnedIdx % Math.max(1, pinnedMessages.length)] || null;

  const sharedMedia = useMemo(
    () =>
      messages.filter(
        (m) => (!m.fileName && m.imageUrl) || Boolean(m.videoUrl)
      ),
    [messages]
  );

  const sharedFiles = useMemo(
    () => messages.filter((m) => Boolean(m.fileName && (m.fileUrl || m.imageUrl))),
    [messages]
  );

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

  const toggleMute = (spaceId: string) => {
    setMutedIds((prev) => {
      const next = prev.includes(spaceId) ? prev.filter((id) => id !== spaceId) : [...prev, spaceId];
      try {
        localStorage.setItem(MUTED_CHANNELS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const scrollToMessage = (id: string) => {
    const el = msgRefs.current[id];
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-[#2AABEE]");
    window.setTimeout(() => el.classList.remove("ring-2", "ring-[#2AABEE]"), 1400);
  };

  const handleMediaPick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "any" | "file" = "any"
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    setAttachMenuOpen(false);
    if (!file) return;
    setUploadingMedia(true);
    setError(null);
    try {
      const asset = await uploadMediaFromDevice(file, kind);
      setAttachmentUrl(asset.url);
      setAttachmentKind(
        asset.mediaType === "video"
          ? "video"
          : asset.mediaType === "file" || kind === "file"
            ? "file"
            : "image"
      );
      setAttachmentName(asset.fileName);
      setAttachmentBytes(asset.sizeBytes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload attachment.");
    } finally {
      setUploadingMedia(false);
    }
  };

  // Voice recording (Telegram hold/tap mic)
  const startVoiceRecording = async () => {
    if (!activeSpace || recordingVoice) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Voice recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recordDurationRef.current = 0;
      setRecordingSeconds(0);
      setRecordingVoice(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const duration = Math.max(1, recordDurationRef.current);
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        setRecordingVoice(false);
        if (blob.size < 300) return;

        setUploadingMedia(true);
        try {
          const file = new File([blob], `voice-${Date.now()}.webm`, { type: "audio/webm" });
          const asset = await uploadMediaFromDevice(file, "audio");
          const data = await apiRequest<{ message: CommunityMessageView }>(
            `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages`,
            "POST",
            {
              text: "",
              voiceUrl: asset.url,
              voiceDurationSec: duration,
              replyToId: replyTarget?.id,
            }
          );
          setMessages((prev) =>
            prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
          );
          setReplyTarget(null);
          window.setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not send voice note.");
        } finally {
          setUploadingMedia(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        recordDurationRef.current += 1;
        setRecordingSeconds(recordDurationRef.current);
      }, 1000);
    } catch {
      setRecordingVoice(false);
      setError("Microphone access is required to record voice messages.");
    }
  };

  const stopVoiceRecording = (cancel = false) => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (cancel) {
      audioChunksRef.current = [];
      rec.onstop = () => {
        rec.stream?.getTracks().forEach((t) => t.stop());
      };
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setRecordingVoice(false);
    }
    if (rec.state !== "inactive") {
      rec.stop();
    }
    mediaRecorderRef.current = null;
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpace || (!composerText.trim() && !attachmentUrl)) return;

    if (editingTarget) {
      if (!composerText.trim()) return;
      setSending(true);
      setError(null);
      try {
        const res = await apiRequest<{ message: CommunityMessageView }>(
          `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages/${encodeURIComponent(editingTarget.id)}`,
          "PATCH",
          { text: composerText.trim() }
        );
        setMessages((prev) => prev.map((m) => (m.id === editingTarget.id ? res.message : m)));
        setEditingTarget(null);
        setComposerText("");
        flashToast("Message updated");
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        text: composerText.trim(),
        replyToId: replyTarget?.id,
      };
      if (attachmentUrl) {
        if (attachmentKind === "video") payload.videoUrl = attachmentUrl;
        else payload.imageUrl = attachmentUrl;
        if (attachmentKind === "file") {
          payload.fileName = attachmentName;
          payload.fileSizeBytes = attachmentBytes;
        }
      }

      const data = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages`,
        "POST",
        payload
      );
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setComposerText("");
      setAttachmentUrl("");
      setAttachmentKind("");
      setAttachmentName("");
      setAttachmentBytes(undefined);
      setReplyTarget(null);
      window.setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpace) return;
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOpts.length < 2) {
      setError("Enter a poll question and at least 2 options.");
      return;
    }
    setSending(true);
    try {
      const data = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages`,
        "POST",
        {
          text: pollQuestion.trim(),
          poll: { question: pollQuestion.trim(), options: cleanOpts },
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setPollModalOpen(false);
      setPollQuestion("");
      setPollOptions(["Bullish Continuation", "Bearish Reversal"]);
      window.setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const handleVotePoll = async (msgId: string, optionId: string) => {
    if (!activeSpace) return;
    try {
      const res = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages/${encodeURIComponent(msgId)}/poll-vote`,
        "POST",
        { optionId }
      );
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleForwardToSpace = async (targetSpace: CommunitySpaceView) => {
    if (forwardMessages.length === 0) return;
    for (const msg of forwardMessages) {
      try {
        await apiRequest(
          `/api/community/spaces/${encodeURIComponent(targetSpace.id)}/messages`,
          "POST",
          {
            text: msg.text,
            imageUrl: msg.imageUrl,
            videoUrl: msg.videoUrl,
            voiceUrl: msg.voiceUrl,
            voiceDurationSec: msg.voiceDurationSec,
            fileName: msg.fileName,
            fileSizeBytes: msg.fileSizeBytes,
            forwardedFrom: {
              userName: msg.userName,
              spaceName: activeSpace?.name,
            },
          }
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
    setForwardMessages([]);
    setSelectMode(false);
    setSelectedIds([]);
    flashToast(`Forwarded to ${targetSpace.name}`);
  };

  const handleReact = async (msgId: string, emoji: string) => {
    if (!activeSpace) return;
    setReactPickerMsgId(null);
    try {
      const data = await apiRequest<{ message: CommunityMessageView }>(
        `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages/${encodeURIComponent(msgId)}/react`,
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
        `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages/${encodeURIComponent(msgId)}/pin`,
        "POST"
      );
      setMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
      flashToast(data.message.isPinned ? "Message pinned" : "Message unpinned");
    } catch {
      // ignore
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    if (!activeSpace) return;
    try {
      await apiRequest(
        `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages/${encodeURIComponent(msgId)}`,
        "DELETE"
      );
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleBulkDelete = async () => {
    if (!activeSpace || selectedIds.length === 0) return;
    for (const id of selectedIds) {
      try {
        await apiRequest(
          `/api/community/spaces/${encodeURIComponent(activeSpace.id)}/messages/${encodeURIComponent(id)}`,
          "DELETE"
        );
      } catch {
        // skip unauthorized
      }
    }
    setMessages((prev) => prev.filter((m) => !selectedIds.includes(m.id)));
    setSelectMode(false);
    setSelectedIds([]);
  };

  const openEditSpaceModal = (space: CommunitySpaceView) => {
    setEditName(space.name);
    setEditDesc(space.description);
    setEditAvatarUrl(space.avatarUrl || "");
    setEditPinnedNotice(space.pinnedNotice || "");
    setEditAccessTier(space.accessTier);
    setEditPostPerm(space.postPermission);
    setEditCategory(space.category);
    setEditSpaceOpen(true);
  };

  const handleUploadSpacePfp = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "create" | "edit"
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingSpacePfp(true);
    try {
      const asset = await uploadMediaFromDevice(file, "image");
      if (target === "create") setNewSpaceAvatarUrl(asset.url);
      else setEditAvatarUrl(asset.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload channel PFP.");
    } finally {
      setUploadingSpacePfp(false);
    }
  };

  const handleSaveChannelSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpace) return;
    setEditSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ space: CommunitySpaceView }>(
        `/api/community/spaces/${encodeURIComponent(activeSpace.id)}`,
        "PATCH",
        {
          name: editName.trim(),
          description: editDesc.trim(),
          avatarUrl: editAvatarUrl.trim(),
          pinnedNotice: editPinnedNotice.trim(),
          accessTier: editAccessTier,
          postPermission: editPostPerm,
          category: editCategory,
        }
      );
      setSpaces((prev) =>
        prev.map((s) => (s.id === activeSpace.id ? { ...s, ...res.space } : s))
      );
      setEditSpaceOpen(false);
      flashToast("Channel settings updated");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEditSaving(false);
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
        avatarUrl: newSpaceAvatarUrl.trim() || undefined,
        accessTier: newSpaceAccessTier,
        postPermission: newSpacePostPerm,
      });
      setSpaces((prev) => [...prev, { ...data.space, locked: false, messageCount: 0, activeParticipants: 0, unreadCount: 0, lastMessagePreview: data.space.description, lastActivityAt: new Date().toISOString() }]);
      setActiveSpaceId(data.space.id);
      setCreateSpaceOpen(false);
      setNewSpaceName("");
      setNewSpaceDesc("");
      setNewSpaceAvatarUrl("");
      setNewSpaceAccessTier("all");
      setNewSpacePostPerm("all");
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
      flashToast("Report submitted to Admins");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReportSubmitting(false);
    }
  };

  const canPostHere = canUserPostInSpace(activeSpace, user);

  const postDeniedReason = useMemo(() => {
    if (user.isMuted) {
      return `Your account is muted${user.mutedUntil ? ` until ${new Date(user.mutedUntil).toLocaleString()}` : ""}${user.muteReason ? ` (${user.muteReason})` : ""}.`;
    }
    if (!activeSpace) return "";
    if (activeSpace.postPermission === "staff") {
      return `Only Admins & Instructors can send messages in ${activeSpace.name}.`;
    }
    if (activeSpace.postPermission === "premium" && !hasPremium) {
      return `Only VIP / Premium members can send messages in ${activeSpace.name}.`;
    }
    if (activeSpace.postPermission === "free" && hasPremium) {
      return `This channel is configured for Free DPX members and Staff only.`;
    }
    return "You cannot send messages in this channel.";
  }, [activeSpace, hasPremium, user.isMuted, user.mutedUntil, user.muteReason]);

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] flex flex-col bg-white dark:bg-[#0D1117]">
      {/* Top Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-[#E3E7EE] dark:border-[#1E2530] flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0D1117]">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-lg sm:text-xl font-display font-bold text-[#0D1016] dark:text-white flex items-center gap-2">
            <span className="w-7 h-7 rounded-full bg-[#2AABEE] text-white inline-flex items-center justify-center">
              <Send className="w-3.5 h-3.5 -ml-0.5" />
            </span>
            Community
          </h1>
          <div className="inline-flex items-center border-b border-transparent gap-1 text-xs font-semibold">
            <span className="px-3 py-1 rounded-lg bg-[#2AABEE]/15 text-[#0B7BB5] dark:text-[#2AABEE] font-bold">
              Channels
            </span>
            <button
              type="button"
              onClick={() => onNavigate("team_dm")}
              className="px-3 py-1 rounded-lg text-[#5C6472] dark:text-[#8B93A1] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#0D1016] dark:hover:text-white transition cursor-pointer"
            >
              Executive DMs
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMembersDrawerOpen((v) => !v)}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition ${
              membersDrawerOpen
                ? "border-[#2AABEE] bg-[#2AABEE]/15 text-[#2AABEE]"
                : "border-[#E3E7EE] dark:border-[#242F3D] text-[#0D1016] dark:text-white hover:border-[#2AABEE]"
            }`}
          >
            <Users className="w-4 h-4 text-[#2AABEE]" />
            <span>Traders</span>
          </button>
          {isStaff && (
            <button
              type="button"
              onClick={() => setCreateSpaceOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#2AABEE] hover:opacity-95 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              New Channel
            </button>
          )}
        </div>
      </div>

      {/* Instagram-style 24h Notes Strip (Unboxed, natural top bar) */}
      {!mobileRoomOpen && (
        <div className="px-4 sm:px-6 py-2.5 border-b border-[#E3E7EE] dark:border-[#1E2530] bg-[#FAFBFD] dark:bg-[#0B0E14]">
          <NotesBarAndModal
            currentUser={user}
            onOpenMemberProfile={(id) => onNavigate("member_profile", { memberId: id })}
            onNavigateToDm={(threadId) => onNavigate("team_dm", { threadId })}
            compact
          />
        </div>
      )}

      {/* Traders Directory Inline Section */}
      {membersDrawerOpen && (
        <div className="px-4 sm:px-6 py-4 border-b border-[#E3E7EE] dark:border-[#1E2530] bg-[#F8FAFC] dark:bg-[#121923] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#2AABEE]/15 text-[#2AABEE] flex items-center justify-center">
                <Users className="w-4.5 h-4.5" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#0D1016] dark:text-white">
                  DPX Member Directory
                </div>
                <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                  View profiles, badges, and follow active traders
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMembersDrawerOpen(false)}
              className="p-1.5 rounded-xl text-[#5C6472] hover:text-[#0D1016] dark:hover:text-white cursor-pointer"
              aria-label="Close member directory"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#5C6472] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberSearchQuery}
              onChange={(e) => setMemberSearchQuery(e.target.value)}
              placeholder="Search traders by name or @handle..."
              className="w-full min-h-[38px] rounded-xl border border-[#E3E7EE] dark:border-[#242F3D] bg-white dark:bg-[#0D1117] pl-10 pr-4 text-xs text-[#0D1016] dark:text-white focus:outline-none focus:border-[#2AABEE]"
            />
          </div>

          {loadingMembers ? (
            <div className="py-4 flex items-center gap-2 text-xs text-[#8B93A1]">
              <Loader2 className="w-4 h-4 animate-spin text-[#2AABEE]" />
              Loading traders...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {directoryMembers
                .filter((m) => m.id !== user.id)
                .map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#E3E7EE] dark:border-[#242F3D] bg-white dark:bg-[#0E1621]"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate("member_profile", { memberId: m.id })}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-black overflow-hidden shrink-0"
                        style={{ backgroundColor: m.avatarColor || "#2AABEE" }}
                      >
                        {m.avatarUrl ? (
                          <img
                            src={m.avatarUrl}
                            alt={m.displayName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          m.displayName.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs font-bold text-[#0D1016] dark:text-white truncate group-hover:text-[#2AABEE]">
                            {m.displayName}
                          </span>
                          <RoleBadge role={m.role} membershipTier={m.membershipTier} />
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
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition ${
                        m.isFollowing
                          ? "border border-[#E3E7EE] dark:border-[#2A303D] text-[#0D1016] dark:text-white"
                          : "bg-[#2AABEE] text-white"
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

      {error && (
        <div className="px-4 sm:px-6 py-2 bg-[#E05C65]/10 border-b border-[#E05C65]/30 text-xs text-[#CF444E] dark:text-[#E05C65] flex items-center justify-between gap-2">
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

      {toast && (
        <div className="px-4 sm:px-6 py-2 bg-[#2AABEE]/10 border-b border-[#2AABEE]/30 text-xs font-semibold text-[#0B7BB5] dark:text-[#64B5F6]">
          {toast}
        </div>
      )}

      {/* Full-Width 3-Column Community Workspace (Hairline Separators, No Outer Card) */}
      <div className="flex-1 flex min-h-[540px] lg:h-[calc(100dvh-13rem)] bg-white dark:bg-[#17212B] overflow-hidden">
        {/* Left Sidebar: Search + Folder Chips + Channel List */}
        <aside
          className={`w-full lg:w-[310px] xl:w-[340px] shrink-0 border-r border-[#E3E7EE] dark:border-[#242F3D] flex flex-col bg-white dark:bg-[#17212B] ${
            mobileRoomOpen ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="p-3 border-b border-[#E3E7EE] dark:border-[#242F3D] space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#7B8B9A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                placeholder="Search Telegram channels..."
                className="w-full min-h-[36px] rounded-full bg-[#F1F3F6] dark:bg-[#0E1621] pl-9 pr-3 text-xs text-[#0D1016] dark:text-white outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {CHANNEL_FOLDERS.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setSelectedFolder(folder)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer shrink-0 whitespace-nowrap ${
                    selectedFolder === folder
                      ? "bg-[#2AABEE] text-white"
                      : "text-[#5C6472] dark:text-[#8B93A1] hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                >
                  {folder}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
            {loadingSpaces ? (
              <div className="p-4 space-y-3">
                {[0, 1, 2, 3].map((n) => (
                  <div key={n} className="h-14 rounded-2xl bg-[#F1F3F6] dark:bg-[#0E1621]" />
                ))}
              </div>
            ) : filteredSpaces.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
                No channels match this folder or search.
              </div>
            ) : (
              filteredSpaces.map((spc) => {
                const selected = spc.id === activeSpace?.id;
                const muted = mutedIds.includes(spc.id);
                return (
                  <button
                    key={spc.id}
                    type="button"
                    onClick={() => {
                      setActiveSpaceId(spc.id);
                      setMobileRoomOpen(true);
                    }}
                    className={`w-full px-3.5 py-3 text-left transition cursor-pointer flex items-center gap-3 ${
                      selected
                        ? "bg-[#2AABEE]/15 dark:bg-[#2B5278]/50"
                        : "hover:bg-[#F8F9FB] dark:hover:bg-[#202B36]"
                    }`}
                  >
                    {spc.avatarUrl ? (
                      <img
                        src={spc.avatarUrl}
                        alt={spc.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/10"
                      />
                    ) : (
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-display font-bold text-white shrink-0"
                        style={{ backgroundColor: channelAvatarColor(spc.category) }}
                      >
                        {spc.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-sm font-bold text-[#0D1016] dark:text-white truncate">
                            {spc.name}
                          </span>
                          {spc.locked && <Lock className="w-3.5 h-3.5 text-[#D6A63D] shrink-0" />}
                          {muted && <BellOff className="w-3 h-3 text-[#7B8B9A] shrink-0" />}
                        </div>
                        <span className="text-[10px] text-[#7B8B9A] shrink-0 tabular-nums">
                          {spc.lastActivityAt ? formatShortTime(spc.lastActivityAt) : ""}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                          {spc.lastMessagePreview || spc.description}
                        </p>
                        {spc.unreadCount > 0 && (
                          <span
                            className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0 ${
                              muted ? "bg-neutral-400 text-white" : "bg-[#2AABEE] text-white"
                            }`}
                          >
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
        </aside>

        {/* Center Telegram Chat Canvas */}
        <section
          className={`flex-1 flex flex-col min-w-0 relative bg-[#E7EBF0] dark:bg-[#0E1621] ${
            mobileRoomOpen ? "flex" : "hidden lg:flex"
          }`}
        >
          {!activeSpace ? (
            <div className="m-auto p-8 text-center text-sm text-[#5C6472] dark:text-[#8B93A1]">
              Select a channel on the left to start chatting.
            </div>
          ) : (
            <>
              {/* Telegram Header */}
              <div className="px-4 py-2.5 bg-white dark:bg-[#17212B] border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileRoomOpen(false)}
                    className="lg:hidden min-h-[36px] min-w-[36px] rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Back to channels"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setInfoDrawerOpen((v) => !v)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                  >
                    {activeSpace.avatarUrl ? (
                      <img
                        src={activeSpace.avatarUrl}
                        alt={activeSpace.name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/10"
                      />
                    ) : (
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-display font-bold text-white shrink-0"
                        style={{ backgroundColor: channelAvatarColor(activeSpace.category) }}
                      >
                        {activeSpace.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-sm font-bold text-[#0D1016] dark:text-white group-hover:text-[#2AABEE] truncate">
                          {activeSpace.name}
                        </h2>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-[#2AABEE]/12 text-[#2AABEE] shrink-0">
                          {formatPostPermissionLabel(activeSpace.postPermission)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                        {activeSpace.activeParticipants} active · {activeSpace.description}
                      </div>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setInChatSearchOpen((s) => !s)}
                    title="Search messages"
                    className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#5C6472] dark:text-[#8B93A1] cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMute(activeSpace.id)}
                    title={mutedIds.includes(activeSpace.id) ? "Unmute channel" : "Mute channel"}
                    className={`w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer ${
                      mutedIds.includes(activeSpace.id)
                        ? "text-[#2AABEE]"
                        : "text-[#5C6472] dark:text-[#8B93A1]"
                    }`}
                  >
                    <BellOff className="w-4 h-4" />
                  </button>
                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => openEditSpaceModal(activeSpace)}
                      title="Edit channel PFP, description & posting permissions"
                      className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#2AABEE] cursor-pointer"
                    >
                      <Settings2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInfoDrawerOpen((o) => !o)}
                    title="Channel info, shared media & files"
                    className={`w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer ${
                      infoDrawerOpen ? "text-[#2AABEE]" : "text-[#5C6472] dark:text-[#8B93A1]"
                    }`}
                  >
                    <PanelRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* In-Chat Search */}
              {inChatSearchOpen && (
                <div className="px-4 py-2 bg-white dark:bg-[#17212B] border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#7B8B9A]" />
                  <input
                    type="text"
                    autoFocus
                    value={inChatQuery}
                    onChange={(e) => setInChatQuery(e.target.value)}
                    placeholder="Search messages, files, or senders..."
                    className="flex-1 bg-transparent text-xs outline-none text-[#0D1016] dark:text-white"
                  />
                  {inChatQuery && (
                    <span className="text-[11px] font-mono text-[#7B8B9A]">
                      {filteredMessages.length} found
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setInChatQuery("");
                      setInChatSearchOpen(false);
                    }}
                    className="p-1 text-[#7B8B9A] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Pinned Message or Channel Notice Banner */}
              {(currentPinned || activeSpace.pinnedNotice) && (
                <div
                  onClick={() => {
                    if (currentPinned) {
                      scrollToMessage(currentPinned.id);
                      if (pinnedMessages.length > 1) setPinnedIdx((i) => i + 1);
                    }
                  }}
                  className="px-4 py-2 bg-white/95 dark:bg-[#17212B]/95 border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-0.5 h-7 rounded-full bg-[#2AABEE] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[#2AABEE] flex items-center gap-1">
                        <Pin className="w-3 h-3" />
                        {currentPinned
                          ? `Pinned Message ${pinnedMessages.length > 1 ? `(${(pinnedIdx % pinnedMessages.length) + 1}/${pinnedMessages.length})` : ""}`
                          : "Channel Notice"}
                      </div>
                      <div className="text-xs text-[#0D1016] dark:text-neutral-200 truncate">
                        {currentPinned
                          ? currentPinned.text || currentPinned.fileName || "Pinned attachment"
                          : activeSpace.pinnedNotice}
                      </div>
                    </div>
                  </div>
                  {currentPinned && isStaff && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleTogglePin(currentPinned.id);
                      }}
                      className="p-1 text-[#7B8B9A] hover:text-rose-500 cursor-pointer shrink-0"
                      title="Unpin"
                    >
                      <PinOff className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Multi-Select Toolbar */}
              {selectMode && (
                <div className="px-4 py-2 bg-[#2AABEE] text-white flex items-center justify-between gap-2 text-xs font-bold">
                  <span>{selectedIds.length} selected</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedIds.length === 0}
                      onClick={() =>
                        setForwardMessages(messages.filter((m) => selectedIds.includes(m.id)))
                      }
                      className="px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 cursor-pointer inline-flex items-center gap-1"
                    >
                      <Forward className="w-3.5 h-3.5" />
                      Forward
                    </button>
                    <button
                      type="button"
                      disabled={selectedIds.length === 0}
                      onClick={() => void handleBulkDelete()}
                      className="px-3 py-1 rounded-lg bg-rose-600 text-white cursor-pointer"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectMode(false);
                        setSelectedIds([]);
                      }}
                      className="px-3 py-1 rounded-lg bg-black/20 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {activeSpace.locked ? (
                <div className="m-auto p-8 max-w-md text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#2AABEE]/15 text-[#2AABEE] flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-display font-bold text-[#0D1016] dark:text-white">
                    VIP Community Channel
                  </h3>
                  <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#8B93A1]">
                    Upgrade to DPX VIP / Premium to join private mentor discussions, live chart breakdowns, and setups.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate("membership")}
                    className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#2AABEE] text-white text-xs font-bold cursor-pointer"
                  >
                    Upgrade to VIP · ₦5,000/mo
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  {/* Telegram Chat Canvas */}
                  <div
                    ref={chatScrollRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
                      setShowScrollBottom(dist > 220);
                    }}
                    className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-1.5 relative"
                    style={{
                      backgroundImage:
                        "radial-gradient(circle at 20% 25%, rgba(42,171,238,0.09) 0, transparent 45%), radial-gradient(circle at 80% 75%, rgba(23,198,184,0.07) 0, transparent 45%)",
                    }}
                  >
                    {error && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between">
                        <span>{error}</span>
                        <button type="button" onClick={() => setError(null)} className="cursor-pointer">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {loadingMsgs ? (
                      <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#5C6472] dark:text-[#8B93A1]">
                        <Loader2 className="w-4 h-4 animate-spin text-[#2AABEE]" />
                        <span>Loading messages...</span>
                      </div>
                    ) : filteredMessages.length === 0 ? (
                      <div className="py-16 text-center space-y-2">
                        <div className="w-12 h-12 rounded-full bg-[#2AABEE]/15 text-[#2AABEE] flex items-center justify-center mx-auto">
                          <MessageSquare className="w-6 h-6" />
                        </div>
                        <div className="text-sm font-bold text-[#0D1016] dark:text-white">
                          {inChatQuery
                            ? "No matching messages"
                            : `Welcome to ${activeSpace.name}`}
                        </div>
                        <p className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                          {canPostHere
                            ? "Send a message, voice note, poll, or chart screenshot below."
                            : postDeniedReason}
                        </p>
                      </div>
                    ) : (
                      filteredMessages.map((msg, idx) => {
                        const isMine = msg.userId === user.id;
                        const prevMsg = idx > 0 ? filteredMessages[idx - 1] : null;
                        const dayChanged =
                          !prevMsg ||
                          formatDayDivider(prevMsg.createdAt) !== formatDayDivider(msg.createdAt);
                        const isGrouped =
                          !dayChanged &&
                          prevMsg?.userId === msg.userId &&
                          new Date(msg.createdAt).getTime() - new Date(prevMsg.createdAt).getTime() <
                            4 * 60 * 1000;

                        const isFileMsg = Boolean(msg.fileName);
                        const fileHref = msg.fileUrl || msg.imageUrl || "";
                        const standaloneEmojis =
                          !msg.imageUrl &&
                          !msg.videoUrl &&
                          !msg.voiceUrl &&
                          !msg.poll &&
                          !isFileMsg &&
                          msg.text
                            ? extractStandaloneEmojis(msg.text)
                            : null;

                        const canModify = isMine || isStaff;
                        const isSelected = selectedIds.includes(msg.id);
                        const reactionEntries = Object.entries(msg.reactions || {}).filter(
                          ([, uids]) => uids.length > 0
                        );

                        return (
                          <React.Fragment key={msg.id}>
                            {dayChanged && (
                              <div className="sticky top-2 z-10 flex justify-center my-2 pointer-events-none">
                                <span className="px-3 py-0.5 rounded-full bg-black/30 dark:bg-[#17212B]/90 backdrop-blur-xs text-[11px] font-semibold text-white">
                                  {formatDayDivider(msg.createdAt)}
                                </span>
                              </div>
                            )}

                            <div
                              ref={(el) => {
                                msgRefs.current[msg.id] = el;
                              }}
                              onClick={() => {
                                if (!selectMode) return;
                                setSelectedIds((prev) =>
                                  prev.includes(msg.id)
                                    ? prev.filter((id) => id !== msg.id)
                                    : [...prev, msg.id]
                                );
                              }}
                              className={`group flex items-end gap-2 ${
                                isGrouped ? "mt-0.5" : "mt-2.5"
                              } ${isMine ? "justify-end" : "justify-start"} ${
                                isSelected ? "bg-[#2AABEE]/20 rounded-xl px-1.5 py-0.5" : ""
                              }`}
                            >
                              {selectMode && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  readOnly
                                  className="mb-2 accent-[#2AABEE]"
                                />
                              )}

                              {/* Incoming Avatar on non-grouped message */}
                              {!isMine && (
                                <div className="w-8 shrink-0">
                                  {!isGrouped && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onNavigate("member_profile", { memberId: msg.userId });
                                      }}
                                      className="cursor-pointer"
                                    >
                                      {msg.avatarUrl ? (
                                        <img
                                          src={msg.avatarUrl}
                                          alt={msg.userName}
                                          referrerPolicy="no-referrer"
                                          className="w-8 h-8 rounded-full object-cover"
                                        />
                                      ) : (
                                        <div
                                          className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
                                          style={{ backgroundColor: msg.avatarColor || "#2AABEE" }}
                                        >
                                          {msg.userName.slice(0, 1).toUpperCase()}
                                        </div>
                                      )}
                                    </button>
                                  )}
                                </div>
                              )}

                              <div
                                className={`relative max-w-[85%] sm:max-w-[72%] ${
                                  standaloneEmojis
                                    ? "py-1 px-1"
                                    : `rounded-2xl px-3.5 py-2 shadow-xs ${
                                        isMine
                                          ? `bg-[#EFFDDE] dark:bg-[#2B5278] text-[#0D1016] dark:text-white ${
                                              isGrouped ? "" : "rounded-br-sm"
                                            }`
                                          : `bg-white dark:bg-[#182533] text-[#0D1016] dark:text-white ${
                                              isGrouped ? "" : "rounded-bl-sm"
                                            }`
                                      }`
                                }`}
                              >
                                {/* Hover Toolbar */}
                                {!selectMode && (
                                  <div
                                    className={`hidden group-hover:flex items-center gap-0.5 absolute -top-7 z-20 rounded-full bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 px-1.5 py-0.5 shadow-lg ${
                                      isMine ? "right-0" : "left-0"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      title="React"
                                      onClick={() =>
                                        setReactPickerMsgId((id) => (id === msg.id ? null : msg.id))
                                      }
                                      className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                    >
                                      <Smile className="w-3.5 h-3.5" />
                                    </button>
                                    {canPostHere && (
                                      <button
                                        type="button"
                                        title="Reply"
                                        onClick={() => setReplyTarget(msg)}
                                        className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                      >
                                        <Reply className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      title="Forward"
                                      onClick={() => setForwardMessages([msg])}
                                      className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                    >
                                      <Forward className="w-3.5 h-3.5" />
                                    </button>
                                    {msg.text && (
                                      <button
                                        type="button"
                                        title="Copy"
                                        onClick={() => {
                                          void navigator.clipboard?.writeText(msg.text);
                                          flashToast("Copied to clipboard");
                                        }}
                                        className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {isMine && msg.text && !msg.poll && (
                                      <button
                                        type="button"
                                        title="Edit"
                                        onClick={() => {
                                          setEditingTarget(msg);
                                          setComposerText(msg.text);
                                        }}
                                        className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {isStaff && (
                                      <button
                                        type="button"
                                        title={msg.isPinned ? "Unpin" : "Pin"}
                                        onClick={() => void handleTogglePin(msg.id)}
                                        className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                      >
                                        <Pin className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      title="Select"
                                      onClick={() => {
                                        setSelectMode(true);
                                        setSelectedIds([msg.id]);
                                      }}
                                      className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                    {!isMine && (
                                      <button
                                        type="button"
                                        title="Report"
                                        onClick={() => setReportTarget(msg)}
                                        className="p-1 hover:text-rose-500 cursor-pointer"
                                      >
                                        <Flag className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canModify && (
                                      <button
                                        type="button"
                                        title="Delete"
                                        onClick={() => void handleDeleteMsg(msg.id)}
                                        className="p-1 text-rose-500 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                )}

                                {/* Reaction Popover */}
                                {reactPickerMsgId === msg.id && (
                                  <div
                                    className={`absolute -top-12 z-30 flex items-center gap-1 rounded-full bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 px-2 py-1 shadow-xl ${
                                      isMine ? "right-0" : "left-0"
                                    }`}
                                  >
                                    {TELEGRAM_QUICK_REACTIONS.map((em) => (
                                      <button
                                        key={em}
                                        type="button"
                                        onClick={() => void handleReact(msg.id, em)}
                                        className="p-0.5 hover:scale-125 transition cursor-pointer"
                                      >
                                        <TelegramEmoji emoji={em} size={22} />
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* Author Name + RoleBadge */}
                                {!isGrouped && !standaloneEmojis && (
                                  <div
                                    className={`text-[11px] font-bold mb-1 flex items-center gap-1.5 flex-wrap ${
                                      isMine ? "text-[#389B38] dark:text-[#64B5F6]" : "text-[#2AABEE]"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => onNavigate("member_profile", { memberId: msg.userId })}
                                      className="hover:underline cursor-pointer truncate max-w-[160px]"
                                    >
                                      {msg.userName}
                                    </button>
                                    <RoleBadge
                                      role={msg.userRole}
                                      membershipTier={msg.userMembershipTier}
                                    />
                                    {msg.isPinned && (
                                      <Pin className="w-3 h-3 text-[#2AABEE] shrink-0" />
                                    )}
                                  </div>
                                )}

                                {/* Forwarded From */}
                                {msg.forwardedFrom && (
                                  <div className="text-[11px] text-[#2AABEE] font-semibold mb-1 flex items-center gap-1">
                                    <Forward className="w-3 h-3" />
                                    <span>
                                      Forwarded from {msg.forwardedFrom.userName}
                                      {msg.forwardedFrom.spaceName
                                        ? ` (${msg.forwardedFrom.spaceName})`
                                        : ""}
                                    </span>
                                  </div>
                                )}

                                {/* Reply Quote */}
                                {msg.replyPreview && (
                                  <div
                                    onClick={() => {
                                      if (msg.replyToId) scrollToMessage(msg.replyToId);
                                    }}
                                    className="mb-1.5 pl-2.5 border-l-2 border-[#2AABEE] rounded-r-md bg-black/5 dark:bg-white/5 py-1 pr-2 text-[11px] cursor-pointer"
                                  >
                                    <div className="font-bold text-[#2AABEE] truncate">
                                      {msg.replyPreview.userName}
                                    </div>
                                    <div className="opacity-80 truncate">{msg.replyPreview.text}</div>
                                  </div>
                                )}

                                {/* Standalone Animated Emojis OR Standard Bubble Body */}
                                {standaloneEmojis ? (
                                  <div className="flex items-center gap-1.5 py-1">
                                    {standaloneEmojis.map((em, i) => (
                                      <TelegramEmoji key={i} emoji={em} size={56} />
                                    ))}
                                  </div>
                                ) : (
                                  <>
                                    {msg.voiceUrl && (
                                      <TelegramVoicePlayer
                                        src={msg.voiceUrl}
                                        durationSec={msg.voiceDurationSec}
                                        isOwn={isMine}
                                      />
                                    )}

                                    {isFileMsg && fileHref && (
                                      <a
                                        href={fileHref}
                                        download={msg.fileName || "document"}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="mb-1.5 flex items-center gap-2.5 p-2.5 rounded-xl bg-black/5 dark:bg-white/10 hover:bg-black/10 transition"
                                      >
                                        <span className="w-9 h-9 rounded-full bg-[#2AABEE] text-white flex items-center justify-center shrink-0">
                                          <FileText className="w-4 h-4" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <div className="text-xs font-bold truncate">
                                            {msg.fileName}
                                          </div>
                                          {msg.fileSizeBytes && (
                                            <div className="text-[10px] opacity-70">
                                              {formatBytes(msg.fileSizeBytes)}
                                            </div>
                                          )}
                                        </div>
                                        <Download className="w-4 h-4 opacity-70 shrink-0" />
                                      </a>
                                    )}

                                    {!isFileMsg && msg.imageUrl && (
                                      <button
                                        type="button"
                                        onClick={() => setLightboxImage(msg.imageUrl!)}
                                        className="block mb-1.5 cursor-zoom-in"
                                      >
                                        <img
                                          src={msg.imageUrl}
                                          alt="Attachment"
                                          referrerPolicy="no-referrer"
                                          className="rounded-xl max-h-64 object-cover"
                                        />
                                      </button>
                                    )}

                                    {msg.videoUrl && (
                                      <video
                                        src={msg.videoUrl}
                                        controls
                                        playsInline
                                        className="rounded-xl max-h-64 w-full bg-black mb-1.5"
                                      />
                                    )}

                                    {/* Interactive Poll */}
                                    {msg.poll && (
                                      <div className="my-1.5 p-2.5 rounded-xl bg-black/5 dark:bg-white/6 space-y-2 min-w-[210px]">
                                        <div className="flex items-center gap-1.5 text-xs font-bold">
                                          <BarChart3 className="w-3.5 h-3.5 text-[#2AABEE]" />
                                          <span>{msg.poll.question}</span>
                                        </div>
                                        {(() => {
                                          const totalVotes = msg.poll!.options.reduce(
                                            (sum, o) => sum + o.voterIds.length,
                                            0
                                          );
                                          return (
                                            <div className="space-y-1.5">
                                              {msg.poll!.options.map((opt) => {
                                                const count = opt.voterIds.length;
                                                const pct =
                                                  totalVotes > 0
                                                    ? Math.round((count / totalVotes) * 100)
                                                    : 0;
                                                const voted = opt.voterIds.includes(user.id);
                                                return (
                                                  <button
                                                    key={opt.id}
                                                    type="button"
                                                    onClick={() => void handleVotePoll(msg.id, opt.id)}
                                                    className={`w-full relative overflow-hidden rounded-lg border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                                                      voted
                                                        ? "border-[#2AABEE] bg-[#2AABEE]/10 font-bold"
                                                        : "border-black/10 dark:border-white/10 hover:border-[#2AABEE]/50"
                                                    }`}
                                                  >
                                                    <div
                                                      className="absolute inset-y-0 left-0 bg-[#2AABEE]/20 transition-all"
                                                      style={{ width: `${pct}%` }}
                                                    />
                                                    <div className="relative flex items-center justify-between gap-2">
                                                      <span className="truncate">{opt.text}</span>
                                                      <span className="text-[11px] font-mono tabular-nums shrink-0">
                                                        {pct}% ({count})
                                                      </span>
                                                    </div>
                                                  </button>
                                                );
                                              })}
                                              <div className="text-[10px] opacity-70">
                                                {totalVotes} vote{totalVotes === 1 ? "" : "s"}
                                              </div>
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    )}

                                    {msg.text && (!msg.poll || msg.text !== msg.poll.question) && (
                                      <TelegramMessageText
                                        text={msg.text}
                                        className="text-xs sm:text-sm leading-relaxed"
                                      />
                                    )}
                                  </>
                                )}

                                {/* Reactions */}
                                {reactionEntries.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                    {reactionEntries.map(([emoji, uids]) => {
                                      const reacted = uids.includes(user.id);
                                      return (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => void handleReact(msg.id, emoji)}
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold transition cursor-pointer ${
                                            reacted
                                              ? "bg-[#2AABEE] text-white"
                                              : "bg-black/8 dark:bg-white/10 hover:bg-black/15"
                                          }`}
                                        >
                                          <TelegramEmoji emoji={emoji} size={16} />
                                          <span className="tabular-nums">{uids.length}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Timestamp + Edited + Checkmarks */}
                                <div
                                  className={`flex items-center justify-end gap-1 mt-0.5 text-[10px] tabular-nums ${
                                    standaloneEmojis
                                      ? "px-2 py-0.5 rounded-full bg-black/30 text-white w-fit ml-auto"
                                      : "opacity-65"
                                  }`}
                                >
                                  {msg.editedAt && <span>edited</span>}
                                  <span>{formatShortTime(msg.createdAt)}</span>
                                  {isMine && (
                                    <CheckCheck className="w-3.5 h-3.5 text-[#389B38] dark:text-[#64B5F6]" />
                                  )}
                                </div>
                              </div>
                            </div>
                          </React.Fragment>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />

                    {/* Scroll to bottom floating button */}
                    {showScrollBottom && (
                      <button
                        type="button"
                        onClick={() =>
                          messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
                        }
                        aria-label="Scroll to latest messages"
                        className="sticky bottom-3 left-full -translate-x-2 w-10 h-10 rounded-full bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 shadow-lg flex items-center justify-center text-[#5C6472] dark:text-white hover:text-[#2AABEE] cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Telegram Composer or Permission Notice */}
                  {canPostHere ? (
                    <form
                      onSubmit={handleSendMessage}
                      className="p-2.5 sm:p-3 bg-white dark:bg-[#17212B] border-t border-[#E3E7EE] dark:border-[#242F3D] space-y-2 relative"
                    >
                      {emojiPickerOpen && (
                        <div className="absolute bottom-full left-3 mb-2 z-40">
                          <TelegramEmojiPicker
                            onSelect={(em) => setComposerText((prev) => prev + em)}
                            onClose={() => setEmojiPickerOpen(false)}
                          />
                        </div>
                      )}

                      {attachMenuOpen && (
                        <div className="absolute bottom-full right-14 mb-2 z-40 w-52 rounded-2xl bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 shadow-2xl p-1.5 space-y-1 text-xs font-semibold">
                          <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#2AABEE]/10 cursor-pointer">
                            <ImageIcon className="w-4 h-4 text-[#2AABEE]" />
                            <span>Photo or Video</span>
                            <input
                              type="file"
                              accept="image/*,video/*"
                              className="hidden"
                              onChange={(e) => void handleMediaPick(e, "any")}
                            />
                          </label>
                          <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#2AABEE]/10 cursor-pointer">
                            <FileText className="w-4 h-4 text-[#17C6B8]" />
                            <span>Document (PDF/TXT/CSV)</span>
                            <input
                              type="file"
                              accept=".pdf,.txt,.csv,application/pdf,text/plain,text/csv"
                              className="hidden"
                              onChange={(e) => void handleMediaPick(e, "file")}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              setPollModalOpen(true);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#2AABEE]/10 cursor-pointer text-left"
                          >
                            <BarChart3 className="w-4 h-4 text-[#D6A63D]" />
                            <span>Create Poll</span>
                          </button>
                        </div>
                      )}

                      {(replyTarget || editingTarget) && (
                        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] border-l-2 border-[#2AABEE] text-xs">
                          <div className="min-w-0">
                            <div className="font-bold text-[#2AABEE]">
                              {editingTarget
                                ? "Editing message"
                                : `Reply to ${replyTarget?.userName}`}
                            </div>
                            <div className="text-[#5C6472] dark:text-[#8B93A1] truncate">
                              {(editingTarget || replyTarget)?.text || "Attachment"}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTarget(null);
                              setEditingTarget(null);
                              if (editingTarget) setComposerText("");
                            }}
                            className="p-1 text-[#7B8B9A] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {attachmentUrl && (
                        <div className="relative inline-flex items-center gap-2 p-2 rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] border border-black/10 dark:border-white/10">
                          {attachmentKind === "video" ? (
                            <video src={attachmentUrl} className="h-14 rounded-lg bg-black" />
                          ) : attachmentKind === "file" ? (
                            <div className="flex items-center gap-2 text-xs px-2">
                              <FileText className="w-4 h-4 text-[#2AABEE]" />
                              <span className="font-semibold truncate max-w-[180px]">
                                {attachmentName}
                              </span>
                            </div>
                          ) : (
                            <img src={attachmentUrl} alt="Preview" className="h-14 rounded-lg object-cover" />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAttachmentUrl("");
                              setAttachmentKind("");
                              setAttachmentName("");
                              setAttachmentBytes(undefined);
                            }}
                            className="w-5 h-5 rounded-full bg-black/75 text-white inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      {recordingVoice ? (
                        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-full bg-rose-500/10 border border-rose-500/30">
                          <div className="flex items-center gap-2 text-xs font-bold text-rose-500">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                            <span>
                              Recording voice... {Math.floor(recordingSeconds / 60)}:
                              {String(recordingSeconds % 60).padStart(2, "0")}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => stopVoiceRecording(true)}
                              className="px-3 py-1 rounded-full text-xs font-semibold text-[#5C6472] hover:text-rose-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => stopVoiceRecording(false)}
                              className="px-3.5 py-1.5 rounded-full bg-[#2AABEE] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Square className="w-3 h-3 fill-current" />
                              Send Voice
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEmojiPickerOpen((o) => !o)}
                            title="Animated Telegram emoji"
                            className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#5C6472] dark:text-[#8B93A1] hover:text-[#2AABEE] cursor-pointer shrink-0"
                          >
                            <Smile className="w-5 h-5" />
                          </button>

                          <input
                            type="text"
                            value={composerText}
                            onChange={(e) => setComposerText(e.target.value)}
                            placeholder={`Message ${activeSpace.name} (use ||spoiler|| for hidden text)...`}
                            className="flex-1 min-h-[42px] rounded-full bg-[#F1F3F6] dark:bg-[#0E1621] px-4 text-sm text-[#0D1016] dark:text-white outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
                          />

                          <button
                            type="button"
                            disabled={uploadingMedia}
                            onClick={() => setAttachMenuOpen((o) => !o)}
                            title="Attach media, document, or poll"
                            className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#5C6472] dark:text-[#8B93A1] hover:text-[#2AABEE] cursor-pointer shrink-0"
                          >
                            {uploadingMedia ? (
                              <Loader2 className="w-5 h-5 animate-spin text-[#2AABEE]" />
                            ) : (
                              <Paperclip className="w-5 h-5" />
                            )}
                          </button>

                          {!composerText.trim() && !attachmentUrl && !editingTarget ? (
                            <button
                              type="button"
                              onClick={() => void startVoiceRecording()}
                              title="Record voice note"
                              className="w-10 h-10 rounded-full bg-[#2AABEE] hover:opacity-90 text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Mic className="w-5 h-5" />
                            </button>
                          ) : (
                            <button
                              type="submit"
                              disabled={sending || uploadingMedia}
                              aria-label="Send message"
                              className="w-10 h-10 rounded-full bg-[#2AABEE] hover:opacity-90 disabled:opacity-45 text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Send className="w-4.5 h-4.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </form>
                  ) : (
                    <div className="p-3 bg-white dark:bg-[#17212B] border-t border-[#E3E7EE] dark:border-[#242F3D] text-center text-xs text-[#5C6472] dark:text-[#8B93A1] flex items-center justify-center gap-2">
                      <Lock className="w-3.5 h-3.5 text-[#2AABEE]" />
                      <span>{postDeniedReason}</span>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>

        {/* Right Telegram Channel Info Drawer */}
        {infoDrawerOpen && activeSpace && (
          <aside className="hidden md:flex w-72 shrink-0 border-l border-[#E3E7EE] dark:border-[#242F3D] bg-white dark:bg-[#17212B] flex-col">
            <div className="px-4 py-3 border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center justify-between">
              <span className="text-xs font-bold text-[#0D1016] dark:text-white">
                Channel Info
              </span>
              <button
                type="button"
                onClick={() => setInfoDrawerOpen(false)}
                className="p-1 text-[#7B8B9A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex border-b border-[#E3E7EE] dark:border-[#242F3D] text-[11px] font-bold">
              {(["about", "media", "files", "pinned"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setInfoTab(t)}
                  className={`flex-1 py-2.5 capitalize cursor-pointer ${
                    infoTab === t
                      ? "text-[#2AABEE] border-b-2 border-[#2AABEE]"
                      : "text-[#5C6472] dark:text-[#8B93A1]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {infoTab === "about" && (
                <div className="space-y-3 pt-1">
                  <div className="text-center space-y-2">
                    {activeSpace.avatarUrl ? (
                      <img
                        src={activeSpace.avatarUrl}
                        alt={activeSpace.name}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-full object-cover mx-auto border border-black/10 dark:border-white/15"
                      />
                    ) : (
                      <div
                        className="w-16 h-16 rounded-full mx-auto flex items-center justify-center text-lg font-bold text-white"
                        style={{ backgroundColor: channelAvatarColor(activeSpace.category) }}
                      >
                        {activeSpace.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="text-sm font-bold text-[#0D1016] dark:text-white">
                      {activeSpace.name}
                    </div>
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                      {activeSpace.description}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#F1F3F6] dark:bg-[#0E1621] p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#7B8B9A]">Access</span>
                      <span className="font-bold capitalize">{activeSpace.accessTier}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#7B8B9A]">Who can post</span>
                      <span className="font-bold text-[#2AABEE]">
                        {formatPostPermissionLabel(activeSpace.postPermission)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#7B8B9A]">Participants</span>
                      <span className="font-bold">{activeSpace.activeParticipants}</span>
                    </div>
                  </div>

                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => openEditSpaceModal(activeSpace)}
                      className="w-full py-2 rounded-xl bg-[#2AABEE] text-white text-xs font-bold cursor-pointer"
                    >
                      Edit Channel PFP &amp; Permissions
                    </button>
                  )}
                </div>
              )}

              {infoTab === "media" && (
                <div className="grid grid-cols-3 gap-1.5">
                  {sharedMedia.length === 0 ? (
                    <div className="col-span-3 py-8 text-center text-xs text-[#7B8B9A]">
                      No shared photos or videos yet.
                    </div>
                  ) : (
                    sharedMedia.map((m) => (
                      <div
                        key={m.id}
                        className="aspect-square rounded-lg overflow-hidden bg-black cursor-pointer"
                        onClick={() => {
                          if (m.imageUrl) setLightboxImage(m.imageUrl);
                        }}
                      >
                        {m.videoUrl ? (
                          <video src={m.videoUrl} className="w-full h-full object-cover" />
                        ) : (
                          <img
                            src={m.imageUrl}
                            alt="Shared"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {infoTab === "files" && (
                <div className="space-y-2">
                  {sharedFiles.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#7B8B9A]">
                      No shared documents yet.
                    </div>
                  ) : (
                    sharedFiles.map((m) => (
                      <a
                        key={m.id}
                        href={m.fileUrl || m.imageUrl}
                        download={m.fileName || "file"}
                        className="flex items-center gap-2.5 p-2 rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] text-xs hover:bg-[#2AABEE]/10"
                      >
                        <FileText className="w-4 h-4 text-[#2AABEE] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate">{m.fileName || "Document"}</div>
                          <div className="text-[10px] text-[#7B8B9A]">
                            {formatBytes(m.fileSizeBytes)}
                          </div>
                        </div>
                      </a>
                    ))
                  )}
                </div>
              )}

              {infoTab === "pinned" && (
                <div className="space-y-2">
                  {pinnedMessages.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#7B8B9A]">
                      No pinned messages yet.
                    </div>
                  ) : (
                    pinnedMessages.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => scrollToMessage(pm.id)}
                        className="w-full text-left p-2.5 rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] hover:bg-[#2AABEE]/10 text-xs space-y-1 cursor-pointer"
                      >
                        <div className="font-bold text-[#2AABEE]">{pm.userName}</div>
                        <div className="line-clamp-3">{pm.text}</div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Photo Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Full preview"
            className="max-w-full max-h-[88vh] rounded-2xl object-contain"
          />
        </div>
      )}

      {/* Poll Modal */}
      {pollModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPollModalOpen(false)}
        >
          <form
            onSubmit={handleCreatePoll}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 p-5 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#2AABEE]" />
                Create Telegram Poll
              </h3>
              <button
                type="button"
                onClick={() => setPollModalOpen(false)}
                className="p-1 text-[#7B8B9A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Ask a question (e.g., XAUUSD NY Session Bias?)"
              className="w-full min-h-[40px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
            />

            <div className="space-y-2">
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Option ${idx + 1}`}
                    className="flex-1 min-h-[38px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs outline-none"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 6 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ""])}
                  className="text-xs font-bold text-[#2AABEE] hover:underline cursor-pointer"
                >
                  + Add option
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full min-h-[40px] rounded-xl bg-[#2AABEE] text-white text-xs font-bold cursor-pointer"
            >
              Send Poll
            </button>
          </form>
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardMessages.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setForwardMessages([])}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-lg bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 p-5 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Forward className="w-4 h-4 text-[#2AABEE]" />
                Forward {forwardMessages.length} message{forwardMessages.length > 1 ? "s" : ""} to...
              </h3>
              <button
                type="button"
                onClick={() => setForwardMessages([])}
                className="p-1 text-[#7B8B9A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
              {spaces
                .filter((s) => canUserPostInSpace(s, user))
                .map((spc) => (
                  <button
                    key={spc.id}
                    type="button"
                    onClick={() => void handleForwardToSpace(spc)}
                    className="w-full py-2.5 px-2 flex items-center gap-3 hover:bg-[#2AABEE]/10 rounded-xl text-left cursor-pointer"
                  >
                    {spc.avatarUrl ? (
                      <img
                        src={spc.avatarUrl}
                        alt={spc.name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/10"
                      />
                    ) : (
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                        style={{ backgroundColor: channelAvatarColor(spc.category) }}
                      >
                        {spc.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{spc.name}</div>
                      <div className="text-[10px] text-[#7B8B9A] truncate">{spc.category}</div>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Report Message Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-sm rounded-lg border border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#17212B] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Report Message</h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#242F3D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Reason for report..."
              className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#242F3D] bg-[#F1F3F6] dark:bg-[#0E1621] p-3 text-xs focus:outline-none focus:border-[#2AABEE]"
            />
            <button
              type="submit"
              disabled={reportSubmitting}
              className="w-full min-h-[42px] rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
            >
              {reportSubmitting ? "Submitting..." : "Submit Report"}
            </button>
          </form>
        </div>
      )}

      {/* Edit Channel Modal (Staff) */}
      {editSpaceOpen && activeSpace && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditSpaceOpen(false)}
        >
          <form
            onSubmit={handleSaveChannelSettings}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#17212B] p-6 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Edit Channel Settings</h3>
              <button
                type="button"
                onClick={() => setEditSpaceOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#242F3D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              {editAvatarUrl ? (
                <img
                  src={editAvatarUrl}
                  alt="Channel PFP"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-full object-cover border border-white/15 shrink-0"
                />
              ) : (
                <div
                  className="w-14 h-14 rounded-full flex items-center justify-center text-base font-bold text-white shrink-0"
                  style={{ backgroundColor: channelAvatarColor(editCategory) }}
                >
                  {editName.slice(0, 2).toUpperCase() || "CH"}
                </div>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E3E7EE] dark:border-[#242F3D] text-xs font-semibold cursor-pointer hover:border-[#2AABEE]">
                {uploadingSpacePfp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2AABEE]" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#2AABEE]" />
                )}
                Upload Channel PFP
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadSpacePfp(e, "edit")}
                />
              </label>
            </div>

            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Channel name"
              className="w-full min-h-[40px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
            />
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder="Channel description..."
              className="w-full rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] p-3 text-xs"
            />
            <input
              type="text"
              value={editPinnedNotice}
              onChange={(e) => setEditPinnedNotice(e.target.value)}
              placeholder="Pinned channel notice (optional)"
              className="w-full min-h-[40px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#7B8B9A] mb-1">
                  Who Can View
                </label>
                <select
                  value={editAccessTier}
                  onChange={(e) => setEditAccessTier(e.target.value as "all" | "premium")}
                  className="w-full min-h-[38px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
                >
                  <option value="all">All Users</option>
                  <option value="premium">VIP / Premium Only</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#7B8B9A] mb-1">
                  Who Can Send Messages
                </label>
                <select
                  value={editPostPerm}
                  onChange={(e) => setEditPostPerm(e.target.value as CommunityPostPermission)}
                  className="w-full min-h-[38px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
                >
                  <option value="all">All Users</option>
                  <option value="premium">VIP / Premium Only</option>
                  <option value="free">Free Members Only</option>
                  <option value="staff">Admins / Staff Only</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={editSaving}
              className="w-full min-h-[42px] rounded-xl bg-[#2AABEE] text-white text-xs font-bold cursor-pointer"
            >
              {editSaving ? "Saving..." : "Save Channel Settings"}
            </button>
          </form>
        </div>
      )}

      {/* Create Space Modal (Staff) */}
      {createSpaceOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCreateSpaceOpen(false)}
        >
          <form
            onSubmit={handleCreateSpace}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#17212B] p-6 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Create Telegram Channel</h3>
              <button
                type="button"
                onClick={() => setCreateSpaceOpen(false)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#242F3D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              {newSpaceAvatarUrl ? (
                <img
                  src={newSpaceAvatarUrl}
                  alt="New Channel PFP"
                  className="w-12 h-12 rounded-full object-cover shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-[#2AABEE] text-white flex items-center justify-center font-bold text-sm shrink-0">
                  {newSpaceName.slice(0, 2).toUpperCase() || "DP"}
                </div>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E3E7EE] dark:border-[#242F3D] text-xs font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#2AABEE]" />
                Channel PFP
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadSpacePfp(e, "create")}
                />
              </label>
            </div>

            <input
              type="text"
              required
              value={newSpaceName}
              onChange={(e) => setNewSpaceName(e.target.value)}
              placeholder="Channel name"
              className="w-full min-h-[40px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
            />
            <select
              value={newSpaceCategory}
              onChange={(e) =>
                setNewSpaceCategory(e.target.value as CommunitySpaceView["category"])
              }
              className="w-full min-h-[40px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
            >
              {CHANNEL_FOLDERS.filter((c) => c !== "All" && c !== "Unread").map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              value={newSpaceDesc}
              onChange={(e) => setNewSpaceDesc(e.target.value)}
              placeholder="Channel description..."
              className="w-full rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] p-3 text-xs"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#7B8B9A] mb-1">
                  Who Can View
                </label>
                <select
                  value={newSpaceAccessTier}
                  onChange={(e) => setNewSpaceAccessTier(e.target.value as "all" | "premium")}
                  className="w-full min-h-[38px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
                >
                  <option value="all">All Users</option>
                  <option value="premium">VIP / Premium Only</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#7B8B9A] mb-1">
                  Who Can Send Messages
                </label>
                <select
                  value={newSpacePostPerm}
                  onChange={(e) => setNewSpacePostPerm(e.target.value as CommunityPostPermission)}
                  className="w-full min-h-[38px] rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] px-3 text-xs"
                >
                  <option value="all">All Users</option>
                  <option value="premium">VIP / Premium Only</option>
                  <option value="free">Free Members Only</option>
                  <option value="staff">Admins / Staff Only</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-[#2AABEE] text-white text-xs font-bold cursor-pointer"
            >
              Create Channel
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
