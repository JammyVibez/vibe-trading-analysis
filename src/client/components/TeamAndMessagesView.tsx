import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  BellOff,
  Check,
  CheckCheck,
  ChevronDown,
  Copy,
  Crown,
  Download,
  Edit3,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Paperclip,
  Pin,
  PinOff,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Square,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  apiRequest,
  canClientMessageMember,
  formatRoleLabel,
  isClientDirectMessageExec,
  isClientStaffRole,
  uploadMediaFromDevice,
} from "../apiClient";
import {
  DirectMessageView,
  DirectThreadView,
  PlatformViewTab,
  PublicMemberSummary,
  TeamContactMember,
  UserProfile,
} from "../types";
import { MemberProfileModal } from "./MemberProfileModal";
import {
  extractStandaloneEmojis,
  TELEGRAM_QUICK_REACTIONS,
  TelegramEmoji,
  TelegramEmojiPicker,
  TelegramMessageText,
  TelegramVoicePlayer,
} from "./TelegramEmoji";

interface TeamAndMessagesViewProps {
  user: UserProfile;
  initialThreadId?: string;
  onNavigate?: (tab: PlatformViewTab) => void;
}

const MUTED_DM_THREADS_KEY = "dpx_tg_muted_dm_threads";

const EXECUTIVE_DESK_CARDS: Array<{
  roleTarget: "ceo" | "super_admin";
  department: "CEO" | "Admin";
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    roleTarget: "ceo",
    department: "CEO",
    title: "CEO Desk",
    subtitle: "Executive leadership & direct desk",
    icon: Crown,
  },
  {
    roleTarget: "super_admin",
    department: "Admin",
    title: "Super Admin",
    subtitle: "Account governance & priority support",
    icon: ShieldCheck,
  },
];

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

export const TeamAndMessagesView: React.FC<TeamAndMessagesViewProps> = ({
  user,
  initialThreadId,
  onNavigate,
}) => {
  const isViewerExecDm = isClientDirectMessageExec(user.role);
  const isStaff = isClientStaffRole(user.role);

  const [team, setTeam] = useState<TeamContactMember[]>([]);
  const [threads, setThreads] = useState<DirectThreadView[]>([]);
  const [threadFolder, setThreadFolder] = useState<"All" | "Unread" | "Executives" | "Muted">("All");
  const [threadSearch, setThreadSearch] = useState("");
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreadId || "");
  const [messages, setMessages] = useState<DirectMessageView[]>([]);
  const [mobileChatOpen, setMobileChatOpen] = useState(Boolean(initialThreadId));

  const [mutedIds, setMutedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(MUTED_DM_THREADS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  // In-chat search & Info drawer
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<"profile" | "media" | "files">("profile");

  // Composer state
  const [text, setText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentType, setAttachmentType] = useState<"image" | "video" | "audio" | "file" | "">("");
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentBytes, setAttachmentBytes] = useState<number | undefined>(undefined);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<DirectMessageView | null>(null);
  const [editingTarget, setEditingTarget] = useState<DirectMessageView | null>(null);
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

  // Directory search & feedback
  const [memberSearch, setMemberSearch] = useState("");
  const [directoryMembers, setDirectoryMembers] = useState<PublicMemberSummary[]>([]);
  const [profileModalMemberId, setProfileModalMemberId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const loadDirectoryAndThreads = async () => {
    try {
      const [tRes, thRes] = await Promise.all([
        apiRequest<{ team: TeamContactMember[] }>("/api/team"),
        apiRequest<{ threads: DirectThreadView[] }>("/api/dm/threads"),
      ]);
      setTeam(tRes.team || []);
      const list = thRes.threads || [];
      setThreads(list);
      setActiveThreadId((prev) => {
        if (initialThreadId && list.some((t) => t.id === initialThreadId)) return initialThreadId;
        if (prev && list.some((t) => t.id === prev)) return prev;
        return list[0]?.id || "";
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const loadMessages = async (threadId: string) => {
    if (!threadId) return;
    try {
      const data = await apiRequest<{ messages: DirectMessageView[] }>(
        `/api/dm/threads/${encodeURIComponent(threadId)}/messages`
      );
      setMessages(data.messages || []);
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
      );
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "auto" }), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void loadDirectoryAndThreads();
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      apiRequest<{ members: PublicMemberSummary[] }>(
        `/api/members${memberSearch.trim() ? `?q=${encodeURIComponent(memberSearch.trim())}` : ""}`
      )
        .then((res) => setDirectoryMembers(res.members || []))
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(t);
  }, [memberSearch]);

  useEffect(() => {
    if (initialThreadId) {
      setActiveThreadId(initialThreadId);
      setMobileChatOpen(true);
    }
  }, [initialThreadId]);

  useEffect(() => {
    setReplyTarget(null);
    setEditingTarget(null);
    setSelectMode(false);
    setSelectedIds([]);
    setInChatQuery("");
    setInChatSearchOpen(false);
    if (activeThreadId) {
      void loadMessages(activeThreadId);
    } else {
      setMessages([]);
    }
  }, [activeThreadId]);

  useEffect(() => {
    const onLive = (e: Event) => {
      const evt = (e as CustomEvent).detail as {
        type?: string;
        threadId?: string;
        messageId?: string;
        message?: DirectMessageView;
        thread?: DirectThreadView;
      };
      if (evt?.type === "dm:message" && evt.message) {
        if (evt.threadId === activeThreadId) {
          setMessages((prev) =>
            prev.some((m) => m.id === evt.message!.id) ? prev : [...prev, evt.message!]
          );
          void apiRequest(`/api/dm/threads/${encodeURIComponent(evt.threadId)}/messages`).catch(() => {});
        }
        void loadDirectoryAndThreads();
      } else if (evt?.type === "dm:edit" && evt.message && evt.threadId === activeThreadId) {
        setMessages((prev) => prev.map((m) => (m.id === evt.message!.id ? evt.message! : m)));
      } else if (evt?.type === "dm:delete" && evt.messageId && evt.threadId === activeThreadId) {
        setMessages((prev) => prev.filter((m) => m.id !== evt.messageId));
      }
    };
    window.addEventListener("dpx:platform-event", onLive);
    return () => window.removeEventListener("dpx:platform-event", onLive);
  }, [activeThreadId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );

  // Strict Super Admin + CEO executive list
  const execTeamContacts = useMemo(
    () => team.filter((m) => isClientDirectMessageExec(m.role) && m.id !== user.id),
    [team, user.id]
  );

  const visibleThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return threads.filter((t) => {
      const muted = mutedIds.includes(t.id);
      if (threadFolder === "Unread" && t.unreadCount <= 0) return false;
      if (threadFolder === "Muted" && !muted) return false;
      if (threadFolder === "Executives" && t.peer && !isClientDirectMessageExec(t.peer.role)) {
        return false;
      }
      if (!q) return true;
      const title = (t.peer?.displayName || t.subject || t.department || "").toLowerCase();
      return (
        title.includes(q) ||
        (t.peer?.handle || "").toLowerCase().includes(q) ||
        (t.lastMessageText || "").toLowerCase().includes(q)
      );
    });
  }, [threads, threadFolder, threadSearch, mutedIds]);

  const filteredMessages = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.fileName || "").toLowerCase().includes(q)
    );
  }, [messages, inChatQuery]);

  const pinnedMessages = useMemo(() => messages.filter((m) => m.isPinned), [messages]);
  const [pinnedIdx, setPinnedIdx] = useState(0);
  const currentPinned = pinnedMessages[pinnedIdx % Math.max(1, pinnedMessages.length)] || null;

  const sharedMedia = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.attachmentUrl &&
          (m.attachmentType === "image" ||
            m.attachmentType === "video" ||
            /\.(png|jpe?g|webp|gif|mp4|webm|mov)(\?|$)/i.test(m.attachmentUrl))
      ),
    [messages]
  );

  const sharedFiles = useMemo(
    () => messages.filter((m) => m.attachmentUrl && m.attachmentType === "file"),
    [messages]
  );

  const toggleMute = (threadId: string) => {
    setMutedIds((prev) => {
      const next = prev.includes(threadId) ? prev.filter((id) => id !== threadId) : [...prev, threadId];
      try {
        localStorage.setItem(MUTED_DM_THREADS_KEY, JSON.stringify(next));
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

  const openExecutiveDeskChat = async (roleTarget: "ceo" | "super_admin", department: "CEO" | "Admin") => {
    setError(null);
    const matchingMember =
      team.find((m) => m.role === roleTarget && m.id !== user.id) ||
      team.find((m) => isClientDirectMessageExec(m.role) && m.id !== user.id);

    if (!matchingMember) {
      setError(
        roleTarget === "ceo"
          ? "CEO desk account is currently unavailable."
          : "Super Admin desk account is currently unavailable."
      );
      return;
    }

    try {
      const data = await apiRequest<{ thread: DirectThreadView }>("/api/dm/threads", "POST", {
        recipientId: matchingMember.id,
        department,
        subject: roleTarget === "ceo" ? "CEO Direct Desk" : "Super Admin Support",
      });
      setThreads((prev) =>
        prev.some((t) => t.id === data.thread.id) ? prev : [data.thread, ...prev]
      );
      setActiveThreadId(data.thread.id);
      setMobileChatOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const openMemberDm = async (member: {
    id: string;
    displayName: string;
    role: UserProfile["role"];
    teamTitle?: string;
    teamCategory?: string;
  }) => {
    if (!canClientMessageMember(user.role, member.role)) {
      setProfileModalMemberId(member.id);
      return;
    }
    setError(null);
    const maskedLabel = member.role === "ceo" ? "CEO" : member.displayName;
    try {
      const data = await apiRequest<{ thread: DirectThreadView }>("/api/dm/threads", "POST", {
        recipientId: member.id,
        department: member.role === "ceo" ? "CEO" : member.role === "super_admin" ? "Admin" : "Peer",
        subject: member.teamTitle ? `${maskedLabel} (${member.teamTitle})` : maskedLabel,
      });
      setThreads((prev) =>
        prev.some((t) => t.id === data.thread.id) ? prev : [data.thread, ...prev]
      );
      setActiveThreadId(data.thread.id);
      setMobileChatOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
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
      setAttachmentType(asset.mediaType);
      setAttachmentName(asset.fileName);
      setAttachmentBytes(asset.sizeBytes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload attachment from device.");
    } finally {
      setUploadingMedia(false);
    }
  };

  // Voice recorder (Telegram hold/tap mic)
  const startVoiceRecording = async () => {
    if (!activeThread || recordingVoice) return;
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
          const res = await apiRequest<{ message: DirectMessageView }>(
            `/api/dm/threads/${encodeURIComponent(activeThread.id)}/messages`,
            "POST",
            {
              text: "",
              voiceUrl: asset.url,
              voiceDurationSec: duration,
              attachmentUrl: asset.url,
              attachmentType: "audio",
              replyToId: replyTarget?.id,
            }
          );
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
          setReplyTarget(null);
          window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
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
      setError("Microphone permission is required to record Telegram voice messages.");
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

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeThread || (!text.trim() && !attachmentUrl)) return;

    if (editingTarget) {
      if (!text.trim()) return;
      setSending(true);
      setError(null);
      try {
        const res = await apiRequest<{ message: DirectMessageView }>(
          `/api/dm/threads/${encodeURIComponent(activeThread.id)}/messages/${encodeURIComponent(editingTarget.id)}`,
          "PATCH",
          { text: text.trim() }
        );
        setMessages((prev) => prev.map((m) => (m.id === editingTarget.id ? res.message : m)));
        setEditingTarget(null);
        setText("");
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
        text: text.trim(),
        replyToId: replyTarget?.id,
      };
      if (attachmentUrl) {
        payload.attachmentUrl = attachmentUrl;
        payload.attachmentType = attachmentType || "image";
        if (attachmentType === "audio") payload.voiceUrl = attachmentUrl;
        if (attachmentType === "file") {
          payload.fileName = attachmentName;
          payload.fileSizeBytes = attachmentBytes;
        }
      }

      const data = await apiRequest<{ message: DirectMessageView }>(
        `/api/dm/threads/${encodeURIComponent(activeThread.id)}/messages`,
        "POST",
        payload
      );
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setText("");
      setAttachmentUrl("");
      setAttachmentType("");
      setAttachmentName("");
      setAttachmentBytes(undefined);
      setReplyTarget(null);
      void loadDirectoryAndThreads();
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    if (!activeThread) return;
    setReactPickerMsgId(null);
    try {
      const res = await apiRequest<{ message: DirectMessageView }>(
        `/api/dm/threads/${encodeURIComponent(activeThread.id)}/messages/${encodeURIComponent(msgId)}/react`,
        "POST",
        { emoji }
      );
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
    } catch {
      // ignore
    }
  };

  const handlePin = async (msgId: string) => {
    if (!activeThread) return;
    try {
      const res = await apiRequest<{ message: DirectMessageView }>(
        `/api/dm/threads/${encodeURIComponent(activeThread.id)}/messages/${encodeURIComponent(msgId)}/pin`,
        "POST"
      );
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
      flashToast(res.message.isPinned ? "Pinned in chat" : "Unpinned message");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeThread) return;
    try {
      await apiRequest(
        `/api/dm/threads/${encodeURIComponent(activeThread.id)}/messages/${encodeURIComponent(msgId)}`,
        "DELETE"
      );
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      flashToast("Message deleted");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleBulkDelete = async () => {
    if (!activeThread || selectedIds.length === 0) return;
    for (const id of selectedIds) {
      try {
        await apiRequest(
          `/api/dm/threads/${encodeURIComponent(activeThread.id)}/messages/${encodeURIComponent(id)}`,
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

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-20 lg:pb-6">
      {/* Header + Community Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#0D1016] dark:text-white flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-[#2AABEE] text-white inline-flex items-center justify-center shadow-sm">
              <Send className="w-4 h-4 -ml-0.5" />
            </span>
            Executive DMs
          </h1>
          {onNavigate && (
            <div className="inline-flex items-center p-1 rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-xs font-semibold">
              <button
                type="button"
                onClick={() => onNavigate("community")}
                className="px-3.5 py-1 rounded-full text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-white cursor-pointer"
              >
                Community
              </button>
              <span className="px-3.5 py-1 rounded-full bg-[#2AABEE] text-white font-bold">
                Direct Messages
              </span>
            </div>
          )}
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#2AABEE]/10 border border-[#2AABEE]/30 text-[11px] font-semibold text-[#0B7BB5] dark:text-[#64B5F6]">
          <Lock className="w-3.5 h-3.5" />
          <span>Direct messages connect exclusively with CEO &amp; Super Admin</span>
        </div>
      </div>

      {/* Executive Desks: Strictly CEO & Super Admin ONLY */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {EXECUTIVE_DESK_CARDS.map((desk) => {
          const Icon = desk.icon;
          const matched = team.find((m) => m.role === desk.roleTarget);
          const isSelf = matched?.id === user.id;
          return (
            <button
              key={desk.roleTarget}
              type="button"
              onClick={() => void openExecutiveDeskChat(desk.roleTarget, desk.department)}
              className="group rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#17212B] hover:border-[#2AABEE] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative w-12 h-12 rounded-2xl bg-gradient-to-br from-[#2AABEE]/25 to-[#17C6B8]/15 border border-[#2AABEE]/35 text-[#2AABEE] flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                  <Icon className="w-5.5 h-5.5" />
                  {matched?.availability === "Online" && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#20B879] border-2 border-white dark:border-[#17212B]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[#0D1016] dark:text-white truncate">
                      {desk.title}
                    </span>
                    <BadgeCheck className="w-4 h-4 text-[#2AABEE] shrink-0" />
                  </div>
                  <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                    {isSelf
                      ? "Your executive inbox"
                      : matched
                        ? `${matched.teamTitle || desk.subtitle} · ${matched.availability}`
                        : desk.subtitle}
                  </div>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-full bg-[#2AABEE]/12 text-[#2AABEE] text-xs font-bold shrink-0">
                Message
              </span>
            </button>
          );
        })}
      </div>

      {/* Executive Quick Contacts & Member Directory Discovery */}
      <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#17212B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0D1016] dark:text-white">
            <Users className="w-4 h-4 text-[#2AABEE]" />
            <span>
              {isViewerExecDm
                ? "Executive Contacts & Member Directory (You can message any trader)"
                : "Executives & Trader Profiles (Follow traders or message CEO / Super Admin)"}
            </span>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#5C6472] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Search members to view profile..."
              className="w-full min-h-[34px] rounded-full border border-[#E3E7EE] dark:border-[#242F3D] bg-[#F1F3F6] dark:bg-[#0E1621] pl-8 pr-3 text-xs text-[#0D1016] dark:text-white focus:outline-none focus:border-[#2AABEE]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {execTeamContacts.map((member) => {
            const label = member.role === "ceo" ? "CEO" : member.displayName;
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => void openMemberDm(member)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#2AABEE]/40 bg-[#2AABEE]/10 hover:border-[#2AABEE] text-xs cursor-pointer"
              >
                <BadgeCheck className="w-3.5 h-3.5 text-[#2AABEE]" />
                <span className="font-bold text-[#0D1016] dark:text-white">{label}</span>
                <span className="text-[#5C6472] dark:text-[#8B93A1]">
                  · {formatRoleLabel(member.role)} · {member.availability}
                </span>
              </button>
            );
          })}

          {directoryMembers
            .filter((m) => m.id !== user.id && !execTeamContacts.some((e) => e.id === m.id))
            .slice(0, 10)
            .map((m) => {
              const canMsg = canClientMessageMember(user.role, m.role);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    canMsg && memberSearch.trim()
                      ? void openMemberDm(m)
                      : setProfileModalMemberId(m.id)
                  }
                  title={canMsg ? "Click to open profile or DM" : "View Instagram Profile (DMs: Super Admin & CEO only)"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#E3E7EE] dark:border-[#242F3D] bg-[#F8F9FB] dark:bg-[#0E1621] hover:border-[#2AABEE] text-xs cursor-pointer"
                >
                  <span className="font-semibold text-[#0D1016] dark:text-white">
                    {m.role === "ceo" ? "CEO" : m.displayName}
                  </span>
                  <span className="text-[#5C6472] dark:text-[#8B93A1]">@{m.handle}</span>
                  {!canMsg && <Lock className="w-3 h-3 text-[#8B93A1]" />}
                </button>
              );
            })}
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-[#2AABEE]/40 bg-[#2AABEE]/10 px-4 py-2 text-xs font-semibold text-[#0B7BB5] dark:text-[#64B5F6]">
          {toast}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Telegram Web Split DM Window */}
      <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#242F3D] bg-white dark:bg-[#17212B] overflow-hidden shadow-xl flex h-[640px] max-h-[78dvh]">
        {/* Left Sidebar: Chat Folders + Thread Search + Thread List */}
        <aside
          className={`w-full lg:w-[320px] xl:w-[340px] shrink-0 border-r border-[#E3E7EE] dark:border-[#242F3D] flex flex-col bg-white dark:bg-[#17212B] ${
            mobileChatOpen ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="p-3 border-b border-[#E3E7EE] dark:border-[#242F3D] space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#7B8B9A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Search Telegram DMs..."
                className="w-full min-h-[36px] rounded-full bg-[#F1F3F6] dark:bg-[#0E1621] pl-9 pr-3 text-xs text-[#0D1016] dark:text-white outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(["All", "Unread", "Executives", "Muted"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setThreadFolder(tab)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer shrink-0 ${
                    threadFolder === tab
                      ? "bg-[#2AABEE] text-white"
                      : "text-[#5C6472] dark:text-[#8B93A1] hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
            {visibleThreads.length === 0 ? (
              <div className="py-14 px-5 text-center text-xs text-[#5C6472] dark:text-[#8B93A1] space-y-2">
                <MessageSquare className="w-7 h-7 text-[#2AABEE] mx-auto" />
                <div className="font-semibold text-[#0D1016] dark:text-white">
                  No direct conversations
                </div>
                <p>Click CEO Desk or Super Admin above to start a private Telegram-style thread.</p>
              </div>
            ) : (
              visibleThreads.map((t) => {
                const selected = t.id === activeThread?.id;
                const muted = mutedIds.includes(t.id);
                const title =
                  t.peer?.role === "ceo"
                    ? "CEO"
                    : t.peer?.displayName || t.subject || `DPX ${t.department || "Executive"}`;
                const isExecPeer = isClientDirectMessageExec(t.peer?.role);

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(t.id);
                      setMobileChatOpen(true);
                    }}
                    className={`w-full px-3.5 py-3 text-left transition cursor-pointer flex items-center gap-3 ${
                      selected
                        ? "bg-[#2AABEE]/15 dark:bg-[#2B5278]/50"
                        : "hover:bg-[#F8F9FB] dark:hover:bg-[#202B36]"
                    }`}
                  >
                    <div className="relative shrink-0">
                      {t.peer?.avatarUrl ? (
                        <img
                          src={t.peer.avatarUrl}
                          alt={title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover"
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-black"
                          style={{ backgroundColor: t.peer?.avatarColor || "#2AABEE" }}
                        >
                          {title.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      {t.peer?.teamAvailability === "Online" && (
                        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#20B879] border-2 border-white dark:border-[#17212B]" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-sm font-bold text-[#0D1016] dark:text-white truncate">
                            {title}
                          </span>
                          {isExecPeer && <BadgeCheck className="w-3.5 h-3.5 text-[#2AABEE] shrink-0" />}
                          {muted && <BellOff className="w-3 h-3 text-[#7B8B9A] shrink-0" />}
                        </div>
                        <span className="text-[10px] text-[#7B8B9A] shrink-0 tabular-nums">
                          {t.lastMessageAt ? formatShortTime(t.lastMessageAt) : ""}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                          {t.lastMessageText || "Tap to open executive chat"}
                        </span>
                        {t.unreadCount > 0 && (
                          <span
                            className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0 ${
                              muted ? "bg-neutral-400 text-white" : "bg-[#2AABEE] text-white"
                            }`}
                          >
                            {t.unreadCount}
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

        {/* Center Telegram DM Stage */}
        <section
          className={`flex-1 flex flex-col min-w-0 relative bg-[#E7EBF0] dark:bg-[#0E1621] ${
            mobileChatOpen ? "flex" : "hidden lg:flex"
          }`}
        >
          {!activeThread ? (
            <div className="m-auto p-8 text-center space-y-2 max-w-sm">
              <div className="w-14 h-14 rounded-full bg-[#2AABEE]/15 text-[#2AABEE] flex items-center justify-center mx-auto">
                <Send className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-[#0D1016] dark:text-white">
                DPX Telegram Executive Messaging
              </div>
              <p className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                Select a conversation on the left or tap CEO Desk / Super Admin above. Direct messaging is restricted strictly to CEO and Super Admin.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="px-4 py-2.5 bg-white dark:bg-[#17212B] border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileChatOpen(false)}
                    className="lg:hidden min-h-[36px] min-w-[36px] rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (activeThread.peer?.id) setProfileModalMemberId(activeThread.peer.id);
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                  >
                    {activeThread.peer?.avatarUrl ? (
                      <img
                        src={activeThread.peer.avatarUrl}
                        alt={activeThread.peer.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-black shrink-0"
                        style={{ backgroundColor: activeThread.peer?.avatarColor || "#2AABEE" }}
                      >
                        {(activeThread.peer?.displayName || activeThread.subject || "D")
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-sm font-bold text-[#0D1016] dark:text-white group-hover:text-[#2AABEE] truncate">
                          {activeThread.peer?.role === "ceo"
                            ? "CEO"
                            : activeThread.peer?.displayName || activeThread.subject || "Executive Desk"}
                        </span>
                        {isClientDirectMessageExec(activeThread.peer?.role) && (
                          <BadgeCheck className="w-3.5 h-3.5 text-[#2AABEE] shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] truncate">
                        {activeThread.peer
                          ? `${activeThread.peer.teamTitle || formatRoleLabel(activeThread.peer.role)} · ${activeThread.peer.teamAvailability || "Online"}`
                          : `${activeThread.department || "Executive"} Desk`}
                      </div>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setInChatSearchOpen((s) => !s)}
                    title="Search in conversation"
                    className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#5C6472] dark:text-[#8B93A1] cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMute(activeThread.id)}
                    title={mutedIds.includes(activeThread.id) ? "Unmute notifications" : "Mute notifications"}
                    className={`w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer ${
                      mutedIds.includes(activeThread.id) ? "text-[#2AABEE]" : "text-[#5C6472] dark:text-[#8B93A1]"
                    }`}
                  >
                    <BellOff className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setInfoDrawerOpen((o) => !o)}
                    title="Chat info & shared media"
                    className={`w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer ${
                      infoDrawerOpen ? "text-[#2AABEE]" : "text-[#5C6472] dark:text-[#8B93A1]"
                    }`}
                  >
                    <Users className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* In-Chat Search Bar */}
              {inChatSearchOpen && (
                <div className="px-4 py-2 bg-white dark:bg-[#17212B] border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#7B8B9A]" />
                  <input
                    type="text"
                    autoFocus
                    value={inChatQuery}
                    onChange={(e) => setInChatQuery(e.target.value)}
                    placeholder="Search messages or files in this DM..."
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

              {/* Pinned Banner */}
              {currentPinned && (
                <div
                  onClick={() => {
                    scrollToMessage(currentPinned.id);
                    if (pinnedMessages.length > 1) setPinnedIdx((i) => i + 1);
                  }}
                  className="px-4 py-2 bg-white/95 dark:bg-[#17212B]/95 border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-0.5 h-7 rounded-full bg-[#2AABEE] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[#2AABEE] flex items-center gap-1">
                        <Pin className="w-3 h-3" />
                        Pinned Message {pinnedMessages.length > 1 ? `(${(pinnedIdx % pinnedMessages.length) + 1}/${pinnedMessages.length})` : ""}
                      </div>
                      <div className="text-xs text-[#0D1016] dark:text-neutral-200 truncate">
                        {currentPinned.text || currentPinned.fileName || "Pinned attachment"}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handlePin(currentPinned.id);
                    }}
                    className="p-1 text-[#7B8B9A] hover:text-rose-500 cursor-pointer shrink-0"
                    title="Unpin"
                  >
                    <PinOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Multi-Select Toolbar */}
              {selectMode && (
                <div className="px-4 py-2 bg-[#2AABEE] text-white flex items-center justify-between gap-2 text-xs font-bold">
                  <span>{selectedIds.length} selected</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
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

              {/* Telegram Messages Canvas */}
              <div
                className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-1.5"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 20% 25%, rgba(42,171,238,0.08) 0, transparent 45%), radial-gradient(circle at 80% 75%, rgba(23,198,184,0.07) 0, transparent 45%)",
                }}
              >
                {filteredMessages.length === 0 ? (
                  <div className="py-16 text-center">
                    <span className="inline-block px-4 py-1.5 rounded-full bg-black/10 dark:bg-white/10 text-xs text-[#5C6472] dark:text-neutral-300">
                      {inChatQuery
                        ? "No matching messages in this conversation."
                        : "Start the executive DM below. Replies appear in real time."}
                    </span>
                  </div>
                ) : (
                  filteredMessages.map((m, idx) => {
                    const isMine = m.senderId === user.id;
                    const prevMsg = idx > 0 ? filteredMessages[idx - 1] : null;
                    const dayChanged =
                      !prevMsg || formatDayDivider(prevMsg.createdAt) !== formatDayDivider(m.createdAt);
                    const isGrouped =
                      !dayChanged &&
                      prevMsg?.senderId === m.senderId &&
                      new Date(m.createdAt).getTime() - new Date(prevMsg.createdAt).getTime() <
                        4 * 60 * 1000;

                    const standaloneEmojis =
                      !m.attachmentUrl && !m.voiceUrl && m.text
                        ? extractStandaloneEmojis(m.text)
                        : null;
                    const canModify = isMine || isStaff;
                    const isSelected = selectedIds.includes(m.id);
                    const reactionEntries = Object.entries(m.reactions || {}).filter(
                      ([, uids]) => uids.length > 0
                    );

                    return (
                      <React.Fragment key={m.id}>
                        {dayChanged && (
                          <div className="sticky top-2 z-10 flex justify-center my-2 pointer-events-none">
                            <span className="px-3 py-0.5 rounded-full bg-black/25 dark:bg-[#17212B]/90 backdrop-blur-xs text-[11px] font-semibold text-white">
                              {formatDayDivider(m.createdAt)}
                            </span>
                          </div>
                        )}

                        <div
                          ref={(el) => {
                            msgRefs.current[m.id] = el;
                          }}
                          onClick={() => {
                            if (!selectMode) return;
                            setSelectedIds((prev) =>
                              prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                            );
                          }}
                          className={`group flex items-end gap-2 ${isGrouped ? "mt-0.5" : "mt-2.5"} ${
                            isMine ? "justify-end" : "justify-start"
                          } ${isSelected ? "bg-[#2AABEE]/20 rounded-xl px-1.5 py-0.5" : ""}`}
                        >
                          {selectMode && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              readOnly
                              className="mb-2 accent-[#2AABEE]"
                            />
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
                            {/* Quick Hover Actions */}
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
                                    setReactPickerMsgId((id) => (id === m.id ? null : m.id))
                                  }
                                  className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                >
                                  <Smile className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Reply"
                                  onClick={() => setReplyTarget(m)}
                                  className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                >
                                  <Reply className="w-3.5 h-3.5" />
                                </button>
                                {m.text && (
                                  <button
                                    type="button"
                                    title="Copy text"
                                    onClick={() => {
                                      void navigator.clipboard?.writeText(m.text);
                                      flashToast("Copied to clipboard");
                                    }}
                                    className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {isMine && m.text && (
                                  <button
                                    type="button"
                                    title="Edit message"
                                    onClick={() => {
                                      setEditingTarget(m);
                                      setText(m.text);
                                    }}
                                    className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title={m.isPinned ? "Unpin" : "Pin"}
                                  onClick={() => void handlePin(m.id)}
                                  className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                >
                                  <Pin className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Select messages"
                                  onClick={() => {
                                    setSelectMode(true);
                                    setSelectedIds([m.id]);
                                  }}
                                  className="p-1 hover:text-[#2AABEE] cursor-pointer"
                                >
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                                {canModify && (
                                  <button
                                    type="button"
                                    title="Delete"
                                    onClick={() => void handleDeleteMessage(m.id)}
                                    className="p-1 text-rose-500 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Reaction Picker Popover */}
                            {reactPickerMsgId === m.id && (
                              <div
                                className={`absolute -top-12 z-30 flex items-center gap-1 rounded-full bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 px-2 py-1 shadow-xl ${
                                  isMine ? "right-0" : "left-0"
                                }`}
                              >
                                {TELEGRAM_QUICK_REACTIONS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => void handleReact(m.id, em)}
                                    className="p-0.5 hover:scale-125 transition cursor-pointer"
                                  >
                                    <TelegramEmoji emoji={em} size={22} />
                                  </button>
                                ))}
                              </div>
                            )}

                            {!isGrouped && !standaloneEmojis && (
                              <div
                                className={`text-[11px] font-bold mb-0.5 flex items-center gap-1 ${
                                  isMine ? "text-[#389B38] dark:text-[#64B5F6]" : "text-[#2AABEE]"
                                }`}
                              >
                                <span>{m.senderRole === "ceo" ? "CEO" : m.senderName}</span>
                                {isClientDirectMessageExec(m.senderRole) && (
                                  <BadgeCheck className="w-3 h-3 shrink-0" />
                                )}
                                <span className="text-[10px] font-normal opacity-75">
                                  · {formatRoleLabel(m.senderRole)}
                                </span>
                              </div>
                            )}

                            {m.replyPreview && (
                              <div
                                onClick={() => {
                                  if (m.replyToId) scrollToMessage(m.replyToId);
                                }}
                                className="mb-1.5 pl-2.5 border-l-2 border-[#2AABEE] rounded-r-md bg-black/5 dark:bg-white/5 py-1 pr-2 text-[11px] cursor-pointer"
                              >
                                <div className="font-bold text-[#2AABEE] truncate">
                                  {m.replyPreview.senderName}
                                </div>
                                <div className="opacity-80 truncate">{m.replyPreview.text}</div>
                              </div>
                            )}

                            {standaloneEmojis ? (
                              <div className="flex items-center gap-1.5 py-1">
                                {standaloneEmojis.map((em, i) => (
                                  <TelegramEmoji key={i} emoji={em} size={56} />
                                ))}
                              </div>
                            ) : (
                              <>
                                {(m.voiceUrl || m.attachmentType === "audio") && (
                                  <TelegramVoicePlayer
                                    src={m.voiceUrl || m.attachmentUrl || ""}
                                    durationSec={m.voiceDurationSec}
                                    isOwn={isMine}
                                  />
                                )}

                                {m.attachmentUrl && m.attachmentType === "file" && (
                                  <a
                                    href={m.attachmentUrl}
                                    download={m.fileName || "attachment"}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="mb-1.5 flex items-center gap-2.5 p-2.5 rounded-xl bg-black/5 dark:bg-white/10 hover:bg-black/10 transition"
                                  >
                                    <span className="w-9 h-9 rounded-full bg-[#2AABEE] text-white flex items-center justify-center shrink-0">
                                      <FileText className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-bold truncate">
                                        {m.fileName || "Document"}
                                      </div>
                                      {m.fileSizeBytes && (
                                        <div className="text-[10px] opacity-70">
                                          {formatBytes(m.fileSizeBytes)}
                                        </div>
                                      )}
                                    </div>
                                    <Download className="w-4 h-4 opacity-70 shrink-0" />
                                  </a>
                                )}

                                {m.attachmentUrl &&
                                  m.attachmentType !== "audio" &&
                                  m.attachmentType !== "file" &&
                                  (m.attachmentType === "video" ||
                                  /\.(mp4|webm|mov)(\?|$)/i.test(m.attachmentUrl) ||
                                  m.attachmentUrl.startsWith("data:video/") ? (
                                    <video
                                      src={m.attachmentUrl}
                                      controls
                                      playsInline
                                      className="rounded-xl max-h-60 w-full bg-black mb-1"
                                    />
                                  ) : (
                                    <img
                                      src={m.attachmentUrl}
                                      alt="Attachment"
                                      referrerPolicy="no-referrer"
                                      className="rounded-xl max-h-60 object-cover mb-1"
                                    />
                                  ))}

                                {m.text && (
                                  <TelegramMessageText text={m.text} className="text-xs sm:text-sm leading-relaxed" />
                                )}
                              </>
                            )}

                            {/* Reactions Row */}
                            {reactionEntries.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                {reactionEntries.map(([emoji, uids]) => {
                                  const reacted = uids.includes(user.id);
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => void handleReact(m.id, emoji)}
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

                            {/* Timestamp + Double Checkmarks + Edited */}
                            <div
                              className={`flex items-center justify-end gap-1 mt-0.5 text-[10px] tabular-nums ${
                                standaloneEmojis
                                  ? "px-2 py-0.5 rounded-full bg-black/30 text-white w-fit ml-auto"
                                  : "opacity-65"
                              }`}
                            >
                              {m.editedAt && <span>edited</span>}
                              <span>{formatShortTime(m.createdAt)}</span>
                              {isMine &&
                                (m.readBy.length > 1 ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#389B38] dark:text-[#64B5F6]" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                ))}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {/* Telegram Composer */}
              <form
                onSubmit={handleSend}
                className="p-2.5 sm:p-3 bg-white dark:bg-[#17212B] border-t border-[#E3E7EE] dark:border-[#242F3D] space-y-2 relative"
              >
                {emojiPickerOpen && (
                  <div className="absolute bottom-full left-3 mb-2 z-40">
                    <TelegramEmojiPicker
                      onSelect={(em) => setText((prev) => prev + em)}
                      onClose={() => setEmojiPickerOpen(false)}
                    />
                  </div>
                )}

                {attachMenuOpen && (
                  <div className="absolute bottom-full right-14 mb-2 z-40 w-48 rounded-2xl bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 shadow-2xl p-1.5 space-y-1 text-xs font-semibold">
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
                  </div>
                )}

                {(replyTarget || editingTarget) && (
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] border-l-2 border-[#2AABEE] text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#2AABEE]">
                        {editingTarget
                          ? "Editing message"
                          : `Reply to ${replyTarget?.senderRole === "ceo" ? "CEO" : replyTarget?.senderName}`}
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
                        if (editingTarget) setText("");
                      }}
                      className="p-1 text-[#7B8B9A] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {attachmentUrl && (
                  <div className="relative inline-flex items-center gap-2 p-2 rounded-xl bg-[#F1F3F6] dark:bg-[#0E1621] border border-black/10 dark:border-white/10">
                    {attachmentType === "video" ? (
                      <video src={attachmentUrl} className="h-14 rounded-lg bg-black" />
                    ) : attachmentType === "file" ? (
                      <div className="flex items-center gap-2 text-xs px-2">
                        <FileText className="w-4 h-4 text-[#2AABEE]" />
                        <span className="font-semibold truncate max-w-[180px]">{attachmentName}</span>
                      </div>
                    ) : (
                      <img src={attachmentUrl} alt="Preview" className="h-14 rounded-lg object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAttachmentUrl("");
                        setAttachmentType("");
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
                      <span>Recording voice... {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, "0")}</span>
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
                      title="Animated Telegram emojis"
                      className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#5C6472] dark:text-[#8B93A1] hover:text-[#2AABEE] cursor-pointer shrink-0"
                    >
                      <Smile className="w-5 h-5" />
                    </button>

                    <input
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Write a message (use ||spoiler|| for hidden text)..."
                      className="flex-1 min-h-[42px] rounded-full bg-[#F1F3F6] dark:bg-[#0E1621] px-4 text-sm text-[#0D1016] dark:text-white outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
                    />

                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => setAttachMenuOpen((o) => !o)}
                      title="Attach photo, video, or PDF from device"
                      className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center text-[#5C6472] dark:text-[#8B93A1] hover:text-[#2AABEE] cursor-pointer shrink-0"
                    >
                      {uploadingMedia ? (
                        <Loader2 className="w-5 h-5 animate-spin text-[#2AABEE]" />
                      ) : (
                        <Paperclip className="w-5 h-5" />
                      )}
                    </button>

                    {!text.trim() && !attachmentUrl && !editingTarget ? (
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
            </>
          )}
        </section>

        {/* Right Info / Shared Media & Files Drawer */}
        {infoDrawerOpen && activeThread && (
          <aside className="hidden md:flex w-72 shrink-0 border-l border-[#E3E7EE] dark:border-[#242F3D] bg-white dark:bg-[#17212B] flex-col">
            <div className="px-4 py-3 border-b border-[#E3E7EE] dark:border-[#242F3D] flex items-center justify-between">
              <span className="text-xs font-bold text-[#0D1016] dark:text-white">
                Executive Chat Info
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
              {(["profile", "media", "files"] as const).map((t) => (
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
              {infoTab === "profile" && (
                <div className="space-y-3 text-center pt-2">
                  <div
                    className="w-16 h-16 rounded-full mx-auto flex items-center justify-center text-lg font-bold text-black"
                    style={{ backgroundColor: activeThread.peer?.avatarColor || "#2AABEE" }}
                  >
                    {(activeThread.peer?.displayName || "DPX").slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#0D1016] dark:text-white inline-flex items-center gap-1">
                      {activeThread.peer?.role === "ceo"
                        ? "CEO"
                        : activeThread.peer?.displayName || activeThread.subject}
                      <BadgeCheck className="w-4 h-4 text-[#2AABEE]" />
                    </div>
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                      {activeThread.peer
                        ? `@${activeThread.peer.handle} · ${formatRoleLabel(activeThread.peer.role)}`
                        : "DPX Executive Support"}
                    </div>
                  </div>
                  {activeThread.peer?.id && (
                    <button
                      type="button"
                      onClick={() => setProfileModalMemberId(activeThread.peer!.id)}
                      className="w-full py-2 rounded-xl bg-[#2AABEE]/12 text-[#2AABEE] text-xs font-bold cursor-pointer"
                    >
                      Open Instagram Profile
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
                      <div key={m.id} className="aspect-square rounded-lg overflow-hidden bg-black">
                        {m.attachmentType === "video" ? (
                          <video src={m.attachmentUrl} className="w-full h-full object-cover" />
                        ) : (
                          <img
                            src={m.attachmentUrl}
                            alt="Shared media"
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
                        href={m.attachmentUrl}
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
            </div>
          </aside>
        )}
      </div>

      <MemberProfileModal
        memberId={profileModalMemberId}
        currentUserId={user.id}
        currentUserRole={user.role}
        onClose={() => setProfileModalMemberId(null)}
        onSelectMember={(id) => setProfileModalMemberId(id)}
        onMessageMember={(threadId) => {
          setActiveThreadId(threadId);
          setMobileChatOpen(true);
          void loadDirectoryAndThreads();
        }}
      />
    </div>
  );
};
