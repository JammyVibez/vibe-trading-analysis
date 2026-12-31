import React, { useEffect, useMemo, useState } from "react";
import { LessonMarkdown } from "./LessonMarkdown.js";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  GraduationCap,
  Lock,
  MessageSquare,
  PlayCircle,
  Save,
  Send,
} from "lucide-react";
import { apiRequest, isClientPremium } from "../apiClient";
import {
  AcademyCourseSummary,
  AcademyLessonItem,
  AcademyModuleItem,
  PlatformViewTab,
  UpcomingClassItem,
  UserProfile,
} from "../types";
import analystPortraitImg from "../../assets/images/dpx_analyst_portrait_1796772166079-full.webp";
import { RoleBadge } from "./RoleBadge";

interface AcademyViewProps {
  user: UserProfile;
  initialCourseId?: string;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (tab: PlatformViewTab) => void;
}

const COURSE_CATEGORIES = [
  "All",
  "Trading Basics",
  "ICT Concepts",
  "Risk Management",
  "Market Structure",
  "Psychology",
  "Crypto & Forex",
] as const;

function toEmbedVideoUrl(url?: string): { kind: "iframe" | "video" | "none"; src: string } {
  const clean = (url || "").trim();
  if (!clean) return { kind: "none", src: "" };
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.includes("youtube.com")) {
      const vid = parsed.searchParams.get("v");
      if (vid) return { kind: "iframe", src: `https://www.youtube.com/embed/${vid}` };
      if (parsed.pathname.startsWith("/embed/")) return { kind: "iframe", src: clean };
    }
    if (parsed.hostname === "youtu.be") {
      const vid = parsed.pathname.replace(/^\//, "");
      if (vid) return { kind: "iframe", src: `https://www.youtube.com/embed/${vid}` };
    }
    if (parsed.hostname.includes("vimeo.com")) {
      const id = parsed.pathname.split("/").filter(Boolean).pop();
      if (id) return { kind: "iframe", src: `https://player.vimeo.com/video/${id}` };
    }
    return { kind: "video", src: clean };
  } catch {
    return { kind: "none", src: "" };
  }
}

export const AcademyView: React.FC<AcademyViewProps> = ({
  user,
  initialCourseId,
  onUserUpdated,
  onNavigate,
}) => {
  const isPremium = isClientPremium(user);

  const [courses, setCourses] = useState<AcademyCourseSummary[]>([]);
  const [classes, setClasses] = useState<UpcomingClassItem[]>([]);
  const [tab, setTab] = useState<"courses" | "my_learning">("courses");
  const [category, setCategory] = useState<string>("All");
  const [tierFilter, setTierFilter] = useState<"all" | "free" | "premium">("all");
  const [loading, setLoading] = useState(true);

  const [activeCourseDetail, setActiveCourseDetail] = useState<{
    course: AcademyCourseSummary;
    modules: AcademyModuleItem[];
    lessons: AcademyLessonItem[];
    completedLessonIds: string[];
  } | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string>("");
  const [noteDraft, setNoteDraft] = useState("");
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);
  const [questionDraft, setQuestionDraft] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = async () => {
    setLoading(true);
    try {
      const [cRes, clsRes] = await Promise.all([
        apiRequest<{ courses: AcademyCourseSummary[] }>("/api/academy/courses"),
        apiRequest<{ classes: UpcomingClassItem[] }>("/api/academy/classes"),
      ]);
      setCourses(cRes.courses || []);
      setClasses(clsRes.classes || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const openCourse = async (courseId: string) => {
    setError(null);
    try {
      const detail = await apiRequest<{
        course: AcademyCourseSummary;
        modules: AcademyModuleItem[];
        lessons: AcademyLessonItem[];
        enrollment: { completedLessonIds: string[] } | null;
      }>(`/api/academy/courses/${courseId}`);
      const completedIds = detail.enrollment?.completedLessonIds || [];
      setActiveCourseDetail({
        course: detail.course,
        modules: detail.modules || [],
        lessons: detail.lessons || [],
        completedLessonIds: completedIds,
      });
      const firstLesson = detail.lessons?.[0];
      if (firstLesson) {
        setActiveLessonId(firstLesson.id);
        setNoteDraft(firstLesson.userNote || "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  useEffect(() => {
    if (initialCourseId) {
      void openCourse(initialCourseId);
    }
  }, [initialCourseId]);

  const activeLesson = useMemo(
    () => activeCourseDetail?.lessons.find((l) => l.id === activeLessonId) || null,
    [activeCourseDetail, activeLessonId]
  );

  useEffect(() => {
    if (activeLesson) {
      setNoteDraft(activeLesson.userNote || "");
      setNoteSavedMsg(null);
    }
  }, [activeLesson?.id]);

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      if (tab === "my_learning" && !c.enrolled) return false;
      if (category !== "All" && c.category !== category) return false;
      if (tierFilter !== "all" && c.accessTier !== tierFilter) return false;
      return true;
    });
  }, [courses, tab, category, tierFilter]);

  const handleEnroll = async (courseId: string) => {
    setBusyAction(true);
    setError(null);
    try {
      await apiRequest(`/api/academy/courses/${courseId}/enroll`, "POST");
      await Promise.all([loadCatalog(), openCourse(courseId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleLessonComplete = async (lessonId: string) => {
    if (!activeCourseDetail) return;
    setBusyAction(true);
    setError(null);
    try {
      const res = await apiRequest<{
        course: AcademyCourseSummary;
        modules: AcademyModuleItem[];
        lessons: AcademyLessonItem[];
        enrollment: { completedLessonIds: string[] } | null;
        user?: UserProfile;
      }>(
        `/api/academy/courses/${activeCourseDetail.course.id}/lessons/${lessonId}/toggle`,
        "POST"
      );
      setActiveCourseDetail({
        course: res.course,
        modules: res.modules || [],
        lessons: res.lessons || [],
        completedLessonIds: res.enrollment?.completedLessonIds || [],
      });
      if (res.user) onUserUpdated(res.user);
      void loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveNote = async () => {
    if (!activeLesson) return;
    setBusyAction(true);
    try {
      await apiRequest(`/api/academy/lessons/${activeLesson.id}/note`, "PUT", {
        note: noteDraft,
      });
      setNoteSavedMsg("Note saved to your account.");
      setActiveCourseDetail((prev) =>
        prev
          ? {
              ...prev,
              lessons: prev.lessons.map((l) =>
                l.id === activeLesson.id ? { ...l, userNote: noteDraft } : l
              ),
            }
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourseDetail || !activeLesson || !questionDraft.trim()) return;
    setBusyAction(true);
    try {
      const res = await apiRequest<{ question: AcademyLessonItem["questions"][number] }>(
        `/api/academy/courses/${activeCourseDetail.course.id}/lessons/${activeLesson.id}/questions`,
        "POST",
        { question: questionDraft.trim() }
      );
      setActiveCourseDetail((prev) =>
        prev
          ? {
              ...prev,
              lessons: prev.lessons.map((l) =>
                l.id === activeLesson.id
                  ? { ...l, questions: [...l.questions, res.question] }
                  : l
              ),
            }
          : null
      );
      setQuestionDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleClassRemind = async (classId: string) => {
    try {
      const out = await apiRequest<{ reminded: boolean }>(`/api/academy/classes/${classId}/remind`, "POST");
      setClasses((prev) =>
        prev.map((c) => (c.id === classId ? { ...c, reminded: out.reminded } : c))
      );
    } catch {
      // ignore
    }
  };

  // --- Course & Lesson Player View ---
  if (activeCourseDetail) {
    const { course, modules, lessons, completedLessonIds } = activeCourseDetail;
    const videoInfo = toEmbedVideoUrl(activeLesson?.videoUrl);

    return (
      <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveCourseDetail(null)}
            className="min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-[#F5F5F5] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to DPX Academy
          </button>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-[#5C6472] dark:text-[#8B93A1]">
              Progress: <strong className="text-[#0B847A] dark:text-[#17C6B8]">{course.progressPct}%</strong>
            </span>
            {!course.enrolled && !course.locked && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleEnroll(course.id)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#17C6B8] text-[#08090B] font-sans font-semibold cursor-pointer"
              >
                Enroll in Course
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
            {error}
          </div>
        )}

        {/* Completion Certificate Card */}
        {course.progressPct === 100 && (
          <div className="rounded-2xl border border-[#17C6B8] bg-[#17C6B8]/12 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#17C6B8] text-[#08090B] flex items-center justify-center shrink-0">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                  Certificate of Completion
                </div>
                <div className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                  {user.displayName} completed {course.title}
                </div>
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                  Instructor: {course.instructorName} · +{course.xpReward} XP earned
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Syllabus Sidebar */}
          <div className="lg:col-span-4 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-4 space-y-4">
            <div>
              <div className="text-xs text-[#0B847A] dark:text-[#17C6B8] font-semibold">
                {course.category} · {course.level}
              </div>
              <h1 className="text-lg font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5">
                {course.title}
              </h1>
              <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] mt-1">{course.description}</p>
            </div>

            <div className="space-y-3">
              {modules.length === 0 && lessons.length === 0 ? (
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                  Lessons are being prepared by {course.instructorName}.
                </div>
              ) : (
                (modules.length > 0
                  ? modules
                  : [{ id: "default", courseId: course.id, title: "Curriculum", description: "", orderIndex: 0 }]
                ).map((mod) => {
                  const modLessons =
                    mod.id === "default"
                      ? lessons
                      : lessons.filter((l) => l.moduleId === mod.id);
                  if (modLessons.length === 0) return null;
                  return (
                    <div key={mod.id} className="space-y-1.5">
                      <div className="text-xs font-semibold text-[#5C6472] dark:text-[#8B93A1] px-1">
                        {mod.title}
                      </div>
                      {modLessons.map((les) => {
                        const completed = completedLessonIds.includes(les.id);
                        const selected = les.id === activeLesson?.id;
                        return (
                          <button
                            key={les.id}
                            type="button"
                            onClick={() => setActiveLessonId(les.id)}
                            className={`w-full rounded-xl border p-3 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                              selected
                                ? "border-[#17C6B8] bg-[#17C6B8]/10"
                                : "border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014]"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {les.locked ? (
                                <Lock className="w-4 h-4 text-[#17C6B8] shrink-0" />
                              ) : completed ? (
                                <CheckCircle2 className="w-4 h-4 text-[#20B879] shrink-0" />
                              ) : (
                                <Circle className="w-4 h-4 text-[#5C6472] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                                  {les.title}
                                </div>
                                <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                                  {les.durationMinutes} min {les.isFreePreview ? "· Free Preview" : ""}
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Lesson Player */}
          <div className="lg:col-span-8 space-y-5">
            {!activeLesson ? (
              <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-8 text-center text-sm text-[#5C6472] dark:text-[#8B93A1]">
                Select a lesson from the syllabus to start learning.
              </div>
            ) : activeLesson.locked ? (
              <div className="rounded-2xl border border-[#17C6B8]/40 bg-[#FFFFFF] dark:bg-[#0E1014] p-8 text-center space-y-4">
                <Lock className="w-8 h-8 text-[#17C6B8] mx-auto" />
                <h2 className="text-xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                  Premium Course Lesson
                </h2>
                <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#8B93A1] max-w-md mx-auto">
                  Upgrade to DPX Premium (₦5,000/month) to unlock all advanced modules, downloadable frameworks, and mentor Q&amp;A.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate("membership")}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] text-[#08090B] text-xs font-semibold cursor-pointer"
                >
                  Upgrade Now
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E3E7EE] dark:border-[#20242C]">
                  <div>
                    <h2 className="text-xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                      {activeLesson.title}
                    </h2>
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] mt-0.5 flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{activeLesson.durationMinutes} min</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleToggleLessonComplete(activeLesson.id)}
                    className={`min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      completedLessonIds.includes(activeLesson.id)
                        ? "bg-[#20B879]/15 text-[#169C65] dark:text-[#20B879] border border-[#20B879]/40"
                        : "bg-[#17C6B8] hover:bg-[#22D7C8] text-[#08090B]"
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {completedLessonIds.includes(activeLesson.id) ? "Completed" : "Mark Complete"}
                  </button>
                </div>

                {/* Video Player */}
                {videoInfo.kind === "iframe" && (
                  <div className="aspect-video rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#20242C] bg-black">
                    <iframe
                      src={videoInfo.src}
                      title={activeLesson.title}
                      className="w-full h-full"
                      allowFullScreen
                    />
                  </div>
                )}
                {videoInfo.kind === "video" && (
                  <div className="aspect-video rounded-2xl overflow-hidden border border-[#E3E7EE] dark:border-[#20242C] bg-black">
                    <video src={videoInfo.src} controls className="w-full h-full" />
                  </div>
                )}

                {/* Lesson Prose */}
                <div className="space-y-3 text-sm leading-relaxed text-[#0D1016] dark:text-[#F5F5F5]">
                  {activeLesson.summary && (
                    <p className="font-medium text-[#5C6472] dark:text-[#8B93A1]">
                      {activeLesson.summary}
                    </p>
                  )}
                  {activeLesson.contentMarkdown ? (
                    <LessonMarkdown markdown={activeLesson.contentMarkdown} />
                  ) : (
                    <p className="text-[#5C6472] dark:text-[#8B93A1]">Study notes will appear here.</p>
                  )}
                </div>

                {/* Personal Lesson Notes */}
                <div className="pt-4 border-t border-[#E3E7EE] dark:border-[#20242C] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                      Your Personal Lesson Notes
                    </div>
                    {noteSavedMsg && (
                      <span className="text-[11px] text-[#169C65] dark:text-[#20B879]">
                        {noteSavedMsg}
                      </span>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Write key takeaways from this lesson..."
                    className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] p-3 text-xs text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
                  />
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleSaveNote()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] text-xs font-semibold hover:border-[#17C6B8] cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-[#17C6B8]" />
                    Save Note
                  </button>
                </div>

                {/* Lesson Q&A */}
                <div className="pt-4 border-t border-[#E3E7EE] dark:border-[#20242C] space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                    <MessageSquare className="w-3.5 h-3.5 text-[#17C6B8]" />
                    Lesson Q&amp;A ({activeLesson.questions.length})
                  </div>

                  {activeLesson.questions.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl bg-[#F8F9FB] dark:bg-[#0E1014] p-3 space-y-2 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                            {q.userRole === "ceo" ? "CEO" : q.userName}
                          </span>
                          <RoleBadge role={q.userRole} />
                        </div>
                        <p className="text-[#5C6472] dark:text-[#8B93A1]">{q.question}</p>
                      </div>
                      {q.answer && (
                        <div className="rounded-lg bg-[#17C6B8]/10 p-2.5 text-[#0D1016] dark:text-[#F5F5F5] space-y-1">
                          <div className="flex items-center gap-1.5">
                            <strong className="text-[#0B847A] dark:text-[#17C6B8]">
                              {q.answeredByName || "DPX Instructor"}
                            </strong>
                            <RoleBadge role="admin" />
                          </div>
                          <div>{q.answer}</div>
                        </div>
                      )}
                    </div>
                  ))}

                  <form onSubmit={handleAskQuestion} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={questionDraft}
                      onChange={(e) => setQuestionDraft(e.target.value)}
                      placeholder="Ask the instructor a question about this lesson..."
                      className="flex-1 min-h-[40px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-xs focus:outline-none focus:border-[#17C6B8]"
                    />
                    <button
                      type="submit"
                      disabled={busyAction || !questionDraft.trim()}
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-[#17C6B8] text-[#08090B] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- Academy Home Catalog ---
  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-6">
      {/* Hero Banner */}
      <div className="rounded-lg border border-[#1E242E] bg-[#0D1015] text-[#F0F2F5] overflow-hidden grid grid-cols-1 md:grid-cols-12 items-center">
        <div className="md:col-span-7 p-6 sm:p-8 space-y-3">
          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#17C6B8]">
            DPX Academy
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold leading-tight text-balance">
            Structured courses from foundations to systematic execution.
          </h1>
          <p className="text-xs sm:text-sm text-[#8E96A4] max-w-lg leading-relaxed">
            Follow modules authored by DPX Educators, track lesson completion, save personal
            study notes, and ask questions inside every lesson.
          </p>
        </div>
        <div className="md:col-span-5 h-48 md:h-full border-t md:border-t-0 md:border-l border-[#1E242E]">
          <img
            src={analystPortraitImg}
            alt="DPX Academy trading course mentor"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] self-start">
          {[
            { id: "courses" as const, label: "Courses" },
            { id: "my_learning" as const, label: "My Learning" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === item.id
                  ? "bg-[#17C6B8] text-[#08090B]"
                  : "text-[#5C6472] dark:text-[#8B93A1]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] self-start">
          {(["all", "free", "premium"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTierFilter(t)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize transition cursor-pointer ${
                tierFilter === t
                  ? "bg-[#F1F3F7] dark:bg-[#161920] text-[#0D1016] dark:text-[#F5F5F5]"
                  : "text-[#5C6472] dark:text-[#8B93A1]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {COURSE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
              category === cat
                ? "bg-[#17C6B8]/15 text-[#0B847A] dark:text-[#17C6B8] border border-[#17C6B8]/40"
                : "border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] text-[#5C6472] dark:text-[#8B93A1]"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Course Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((n) => (
            <div
              key={n}
              className="h-44 rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015]"
            />
          ))}
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-10 text-center space-y-2">
          <GraduationCap className="w-8 h-8 text-[#0B847A] dark:text-[#17C6B8] mx-auto" />
          <div className="text-base font-display font-semibold text-[#111318] dark:text-white">
            {tab === "my_learning"
              ? "You have not enrolled in any courses yet"
              : "No courses published in this track yet"}
          </div>
          <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] max-w-md mx-auto">
            DPX Instructors and Admins publish structured courses from the Admin Academy CMS.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCourses.map((course) => (
            <div
              key={course.id}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-[#5A6270] dark:text-[#8E96A4]">
                  <span>
                    {course.category} · {course.level}
                  </span>
                  <span className="font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                    {course.accessTier === "premium" ? "Premium" : "Free"}
                  </span>
                </div>
                <h2 className="text-base font-display font-bold text-[#111318] dark:text-white">
                  {course.title}
                </h2>
                <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] line-clamp-2 leading-relaxed">
                  {course.description}
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5A6270] dark:text-[#8E96A4]">
                    <span>
                      {course.lessonCount} lessons · {course.totalMinutes} min
                    </span>
                    <span>{course.progressPct}%</span>
                  </div>
                  <div className="h-1 rounded-full bg-[#E4E7EC] dark:bg-[#1E242E] overflow-hidden">
                    <div
                      className="h-full bg-[#17C6B8]"
                      style={{ width: `${course.progressPct}%` }}
                    />
                  </div>
                </div>

                {course.locked && !isPremium ? (
                  <button
                    type="button"
                    onClick={() => onNavigate("membership")}
                    className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Unlock with Premium
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void openCourse(course.id)}
                    className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] hover:border-[#17C6B8] text-xs font-semibold text-[#111318] dark:text-white cursor-pointer"
                  >
                    <PlayCircle className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8]" />
                    {course.enrolled ? "Continue Course" : "Open Curriculum"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upcoming Live Classes */}
      {classes.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-base font-display font-bold text-[#111318] dark:text-white">
            Upcoming Live Classes
          </h2>
          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] divide-y divide-[#E4E7EC] dark:divide-[#1E242E]">
            {classes.map((cls) => (
              <div
                key={cls.id}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Calendar className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#111318] dark:text-white truncate">
                      {cls.title}
                    </div>
                    <div className="text-xs text-[#5A6270] dark:text-[#8E96A4] truncate">
                      {new Date(cls.scheduledAt).toLocaleString()} · {cls.instructorName}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleClassRemind(cls.id)}
                  className={`h-8 px-3.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    cls.reminded
                      ? "border border-[#17C6B8]/40 bg-[#17C6B8]/10 text-[#0B847A] dark:text-[#17C6B8]"
                      : "bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E]"
                  }`}
                >
                  {cls.reminded ? "Reminded" : "Remind Me"}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
