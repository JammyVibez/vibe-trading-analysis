import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Crown,
  GraduationCap,
  Headphones,
  Image as ImageIcon,
  MessageSquare,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { apiRequest, formatRoleLabel } from "../apiClient";
import {
  DirectMessageView,
  DirectThreadView,
  PlatformViewTab,
  TeamContactMember,
  UserProfile,
} from "../types";

interface TeamAndMessagesViewProps {
  user: UserProfile;
  initialThreadId?: string;
  onNavigate?: (tab: PlatformViewTab) => void;
}

const DEPARTMENT_CARDS: Array<{
  category: "CEO" | "Admin" | "Instructor" | "Support";
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    category: "CEO",
    title: "CEO Desk",
    subtitle: "Executive leadership & vision",
    icon: Crown,
  },
  {
    category: "Admin",
    title: "Admin Team",
    subtitle: "Verification & governance",
    icon: ShieldCheck,
  },
  {
    category: "Instructor",
    title: "Mentorship",
    subtitle: "Guidance from DPX educators",
    icon: GraduationCap,
  },
  {
    category: "Support",
    title: "Support",
    subtitle: "We are here to help",
    icon: Headphones,
  },
];

export const TeamAndMessagesView: React.FC<TeamAndMessagesViewProps> = ({
  user,
  initialThreadId,
  onNavigate,
}) => {
  const [team, setTeam] = useState<TeamContactMember[]>([]);
  const [threads, setThreads] = useState<DirectThreadView[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreadId || "");
  const [messages, setMessages] = useState<DirectMessageView[]>([]);
  const [text, setText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [sending, setSending] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(Boolean(initialThreadId));
  const [error, setError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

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
        `/api/dm/threads/${threadId}/messages`
      );
      setMessages(data.messages || []);
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void loadDirectoryAndThreads();
  }, []);

  useEffect(() => {
    if (initialThreadId) {
      setActiveThreadId(initialThreadId);
      setMobileChatOpen(true);
    }
  }, [initialThreadId]);

  useEffect(() => {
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
        message?: DirectMessageView;
        thread?: DirectThreadView;
      };
      if (evt?.type === "dm:message" && evt.message && evt.thread) {
        if (evt.threadId === activeThreadId) {
          setMessages((prev) =>
            prev.some((m) => m.id === evt.message!.id) ? prev : [...prev, evt.message!]
          );
          void apiRequest(`/api/dm/threads/${evt.threadId}/messages`).catch(() => {});
        }
        void loadDirectoryAndThreads();
      }
    };
    window.addEventListener("dpx:platform-event", onLive);
    return () => window.removeEventListener("dpx:platform-event", onLive);
  }, [activeThreadId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );

  const openDepartmentChat = async (category: "CEO" | "Admin" | "Instructor" | "Support") => {
    setError(null);
    const matchingMember =
      team.find((m) => m.teamCategory === category && m.id !== user.id) ||
      team.find((m) => m.id !== user.id);

    try {
      const data = await apiRequest<{ thread: DirectThreadView }>("/api/dm/threads", "POST", {
        targetUserId: matchingMember?.id,
        department: category,
        subject: `DPX ${category} Desk`,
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

  const openStaffMemberChat = async (member: TeamContactMember) => {
    try {
      const data = await apiRequest<{ thread: DirectThreadView }>("/api/dm/threads", "POST", {
        targetUserId: member.id,
        department: member.teamCategory,
        subject: `${member.displayName} (${member.teamTitle})`,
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
        setAttachmentUrl(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || (!text.trim() && !attachmentUrl)) return;
    setSending(true);
    setError(null);
    try {
      const data = await apiRequest<{ message: DirectMessageView }>(
        `/api/dm/threads/${activeThread.id}/messages`,
        "POST",
        {
          text: text.trim(),
          attachmentUrl: attachmentUrl || undefined,
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setText("");
      setAttachmentUrl("");
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#0D1016] dark:text-white">
            Messages
          </h1>
          {onNavigate && (
            <div className="inline-flex items-center p-1 rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-xs font-semibold">
              <button
                type="button"
                onClick={() => onNavigate("community")}
                className="px-3.5 py-1 rounded-full text-[#5C6472] dark:text-[#8B93A1] hover:text-white cursor-pointer"
              >
                Community
              </button>
              <span className="px-3.5 py-1 rounded-full bg-[#17C6B8] text-black font-bold">
                DPX Team &amp; DMs
              </span>
            </div>
          )}
        </div>
      </div>

      {/* DPX Team Directory Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {DEPARTMENT_CARDS.map((dept) => {
          const Icon = dept.icon;
          const staffForDept = team.filter((m) => m.teamCategory === dept.category);
          const primary = staffForDept[0];
          return (
            <button
              key={dept.category}
              type="button"
              onClick={() => void openDepartmentChat(dept.category)}
              className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] hover:border-[#17C6B8] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full bg-[#17C6B8]/15 text-[#17C6B8] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0D1016] dark:text-white truncate">
                    {dept.title}
                  </div>
                  <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                    {primary
                      ? `${primary.displayName} · ${primary.availability}`
                      : dept.subtitle}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#5C6472] shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Individual Staff Contacts */}
      {team.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {team
            .filter((m) => m.id !== user.id)
            .map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => void openStaffMemberChat(member)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] hover:border-[#17C6B8] text-xs cursor-pointer"
              >
                <span className="font-semibold text-[#0D1016] dark:text-white">
                  {member.displayName}
                </span>
                <span className="text-[#5C6472] dark:text-[#8B93A1]">
                  {member.teamTitle} · {member.availability}
                </span>
              </button>
            ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
          {error}
        </div>
      )}

      {/* Split DM Inbox + Thread View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div
          className={`lg:col-span-4 rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#000000] overflow-hidden divide-y divide-[#E3E7EE] dark:divide-[#151820] ${
            mobileChatOpen ? "hidden lg:block" : "block"
          }`}
        >
          <div className="px-4 py-3 text-xs font-semibold text-[#5C6472] dark:text-[#8B93A1]">
            Direct Conversations ({threads.length})
          </div>
          {threads.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-[#5C6472] dark:text-[#8B93A1] space-y-2">
              <MessageSquare className="w-6 h-6 text-[#17C6B8] mx-auto" />
              <div>No direct conversations yet.</div>
              <div>Select a DPX Team card above to start a private message.</div>
            </div>
          ) : (
            threads.map((t) => {
              const selected = t.id === activeThread?.id;
              const title = t.peer?.displayName || t.subject || `DPX ${t.department || "Support"}`;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveThreadId(t.id);
                    setMobileChatOpen(true);
                  }}
                  className={`w-full px-4 py-3.5 text-left transition cursor-pointer flex items-center justify-between gap-3 ${
                    selected
                      ? "bg-[#17C6B8]/8 dark:bg-[#0E1014]"
                      : "hover:bg-[#F8F9FB] dark:hover:bg-[#0B0D11]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#161920] border border-[#20242C] text-[#17C6B8] flex items-center justify-center text-xs font-bold shrink-0">
                      {title.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#0D1016] dark:text-white truncate">
                        {title}
                      </div>
                      <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate mt-0.5">
                        {t.lastMessageText || "Tap to open conversation"}
                      </div>
                    </div>
                  </div>
                  {t.unreadCount > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#17C6B8] text-black text-[10px] font-mono font-bold flex items-center justify-center tabular-nums shrink-0">
                      {t.unreadCount}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div
          className={`lg:col-span-8 rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#000000] flex flex-col min-h-[480px] max-h-[70dvh] overflow-hidden ${
            mobileChatOpen ? "flex" : "hidden lg:flex"
          }`}
        >
          {!activeThread ? (
            <div className="m-auto p-8 text-center text-sm text-[#5C6472] dark:text-[#8B93A1]">
              Select a conversation or click any DPX Team role above to message us directly.
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-[#E3E7EE] dark:border-[#20242C] flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileChatOpen(false)}
                  className="lg:hidden min-h-[38px] min-w-[38px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] inline-flex items-center justify-center cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <div className="text-sm font-display font-bold text-[#0D1016] dark:text-white truncate">
                    {activeThread.peer?.displayName || activeThread.subject || "DPX Support"}
                  </div>
                  <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                    {activeThread.peer
                      ? `${activeThread.peer.teamTitle || formatRoleLabel(activeThread.peer.role)} · ${activeThread.peer.teamAvailability || "Online"}`
                      : `${activeThread.department || "DPX"} Inbox`}
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
                    Send your first message below. Responses appear here in real time.
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === user.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm space-y-1.5 ${
                            isMine
                              ? "bg-[#17C6B8] text-black font-medium"
                              : "bg-[#F8F9FB] dark:bg-[#0E1014] border border-[#E3E7EE] dark:border-[#20242C] text-[#0D1016] dark:text-white"
                          }`}
                        >
                          <div
                            className={`text-[10px] font-semibold ${
                              isMine ? "text-black/70" : "text-[#17C6B8]"
                            }`}
                          >
                            {m.senderName} · {formatRoleLabel(m.senderRole)}
                          </div>
                          {m.text && <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>}
                          {m.attachmentUrl && (
                            <img
                              src={m.attachmentUrl}
                              alt="Attachment"
                              referrerPolicy="no-referrer"
                              className="rounded-xl max-h-56 object-cover"
                            />
                          )}
                          <div
                            className={`text-[10px] text-right ${
                              isMine ? "text-black/70" : "text-[#5C6472] dark:text-[#8B93A1]"
                            }`}
                          >
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-3 border-t border-[#E3E7EE] dark:border-[#20242C] space-y-2 bg-white dark:bg-[#000000]"
              >
                {attachmentUrl && (
                  <div className="relative inline-block">
                    <img
                      src={attachmentUrl}
                      alt="Attachment preview"
                      className="h-14 rounded-xl border border-[#E3E7EE] dark:border-[#20242C]"
                    />
                    <button
                      type="button"
                      onClick={() => setAttachmentUrl("")}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black text-white inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <label className="min-h-[42px] min-w-[42px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#14171D] inline-flex items-center justify-center text-[#5C6472] hover:text-[#17C6B8] cursor-pointer shrink-0">
                    <ImageIcon className="w-4 h-4" />
                    <input type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
                  </label>
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Type a message..."
                    className="flex-1 min-h-[42px] rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#14171D] px-4 text-sm text-[#0D1016] dark:text-white focus:outline-none focus:border-[#17C6B8]"
                  />
                  <button
                    type="submit"
                    disabled={sending || (!text.trim() && !attachmentUrl)}
                    className="min-h-[42px] min-w-[42px] rounded-full bg-[#17C6B8] hover:opacity-90 disabled:opacity-40 text-black inline-flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Send direct message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
