import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Loader2,
  MessageSquarePlus,
  Send,
  Trash2,
} from "lucide-react";
import { apiRequest, isClientExecutiveAdmin } from "../apiClient";
import {
  AcademyCourseSummary,
  PlatformViewTab,
  StudentAiSessionView,
  UserProfile,
} from "../types";
import { DpxAiEmblem } from "./DpxArtwork";

interface StudentAiViewProps {
  user: UserProfile;
  onNavigate: (tab: PlatformViewTab, context?: { courseId?: string }) => void;
}

const PROMPT_CHIPS = [
  "What is ICT?",
  "Explain liquidity",
  "What's FVG?",
  "How do I use DPX?",
  "Trading psychology tips",
];

export const StudentAiView: React.FC<StudentAiViewProps> = ({ user, onNavigate }) => {
  const [sessions, setSessions] = useState<StudentAiSessionView[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [coursesById, setCoursesById] = useState<Record<string, AcademyCourseSummary>>({});
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadSessions = async () => {
    try {
      const [sRes, cRes] = await Promise.all([
        apiRequest<{ sessions: StudentAiSessionView[] }>("/api/student-ai/sessions"),
        apiRequest<{ courses: AcademyCourseSummary[] }>("/api/academy/courses"),
      ]);
      const list = sRes.sessions || [];
      setSessions(list);
      setActiveId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0]?.id || ""));
      const map: Record<string, AcademyCourseSummary> = {};
      for (const c of cRes.courses || []) map[c.id] = c;
      setCoursesById(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) || null,
    [sessions, activeId]
  );

  const handleNewChat = async () => {
    try {
      const res = await apiRequest<{ session: StudentAiSessionView }>(
        "/api/student-ai/sessions",
        "POST",
        { title: "New Study Question" }
      );
      setSessions((prev) => [res.session, ...prev]);
      setActiveId(res.session.id);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      const res = await apiRequest<{ sessions: StudentAiSessionView[] }>(
        `/api/student-ai/sessions/${id}`,
        "DELETE"
      );
      const next = res.sessions || [];
      setSessions(next);
      if (activeId === id) setActiveId(next[0]?.id || "");
    } catch {
      // ignore
    }
  };

  const sendQuestion = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || sending) return;
    setSending(true);
    setError(null);
    setInput("");

    const prevSessions = sessions;
    const prevActiveId = activeId;
    const realSessionId =
      activeSession?.id && activeSession.id !== "__optimistic__" ? activeSession.id : undefined;
    const optimisticTurn = {
      id: `opt_user_${Date.now()}`,
      role: "user" as const,
      content: clean,
      createdAt: new Date().toISOString(),
    };

    if (activeSession) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id ? { ...s, turns: [...s.turns, optimisticTurn] } : s
        )
      );
    } else {
      const nowIso = new Date().toISOString();
      const optSession: StudentAiSessionView = {
        id: "__optimistic__",
        userId: user.id,
        title: clean.slice(0, 42),
        createdAt: nowIso,
        updatedAt: nowIso,
        turns: [optimisticTurn],
      };
      setSessions((prev) => [optSession, ...prev]);
      setActiveId("__optimistic__");
    }

    window.requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));

    try {
      const res = await apiRequest<{ session: StudentAiSessionView }>(
        "/api/student-ai/chat",
        "POST",
        {
          sessionId: realSessionId,
          message: clean,
        }
      );
      setSessions((prev) => {
        const cleaned = prev.filter((s) => s.id !== "__optimistic__");
        const exists = cleaned.some((s) => s.id === res.session.id);
        return exists
          ? cleaned.map((s) => (s.id === res.session.id ? res.session : s))
          : [res.session, ...cleaned];
      });
      setActiveId(res.session.id);
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      setSessions(prevSessions);
      setActiveId(prevActiveId);
      setInput(clean);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 pb-20 lg:pb-6">
      {/* Study Session History */}
      <div className="lg:col-span-3 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-4 space-y-3">
        <button
          type="button"
          onClick={() => void handleNewChat()}
          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] text-[#08090B] text-xs font-semibold cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
          New Study Thread
        </button>

        <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
          {sessions.length === 0 ? (
            <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] py-4 text-center">
              Your DPX AI study threads appear here.
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => setActiveId(s.id)}
                className={`group rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition ${
                  s.id === activeSession?.id
                    ? "bg-[#17C6B8]/14 text-[#0D1016] dark:text-[#F5F5F5] font-semibold"
                    : "text-[#5C6472] dark:text-[#8B93A1] hover:bg-[#F8F9FB] dark:hover:bg-[#15181D]"
                }`}
              >
                <span className="truncate">{s.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteSession(s.id);
                  }}
                  aria-label="Delete chat"
                  className="p-1 rounded hover:text-[#E05C65] shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main DPX AI Conversation */}
      <div className="lg:col-span-9 rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] flex flex-col min-h-[560px] max-h-[78dvh]">
        <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-5">
          {!activeSession || activeSession.turns.length === 0 ? (
            <div className="max-w-xl mx-auto text-center py-6 space-y-6">
              <DpxAiEmblem size="lg" />
              <div className="space-y-2">
                <h1 className="text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                  DPX AI Assistant
                </h1>
                <p className="text-sm text-[#5C6472] dark:text-[#8B93A1]">
                  Ask me anything about trading concepts, risk discipline, market structure, or using DPX, {user.displayName.split(" ")[0]}.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {PROMPT_CHIPS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] hover:border-[#17C6B8] text-xs font-medium text-[#0D1016] dark:text-[#F5F5F5] transition cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeSession.turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex flex-col ${turn.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-3 ${
                    turn.role === "user"
                      ? "bg-[#17C6B8] text-[#08090B] font-medium"
                      : "bg-[#F8F9FB] dark:bg-[#0E1014] border border-[#E3E7EE] dark:border-[#20242C] text-[#0D1016] dark:text-[#F5F5F5]"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{turn.content}</div>

                  {turn.recommendedCourseIds && turn.recommendedCourseIds.length > 0 && (
                    <div className="pt-2 border-t border-[#E3E7EE] dark:border-[#20242C] space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                        Recommended DPX Academy Courses
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {turn.recommendedCourseIds.map((cid) => {
                          const course = coursesById[cid];
                          if (!course) return null;
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => onNavigate("academy", { courseId: cid })}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#17C6B8]/40 bg-[#17C6B8]/10 text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] cursor-pointer"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              {course.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isClientExecutiveAdmin(user.role) && turn.providerLabel && (
                    <div className="text-[10px] text-[#5C6472] dark:text-[#8B93A1]">
                      {turn.providerLabel}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="inline-flex items-center gap-2 text-xs text-[#5C6472] dark:text-[#8B93A1]">
              <Loader2 className="w-4 h-4 animate-spin text-[#17C6B8]" />
              Thinking through your study question...
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
              {error}
            </div>
          )}

          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion(input);
          }}
          className="p-4 border-t border-[#E3E7EE] dark:border-[#20242C] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question..."
            className="flex-1 min-h-[46px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-4 text-sm text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="min-h-[46px] min-w-[46px] rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] disabled:opacity-45 text-[#08090B] inline-flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Send study question"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
