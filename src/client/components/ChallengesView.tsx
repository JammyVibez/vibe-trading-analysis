import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Crown,
  Flame,
  Lock,
  Trophy,
  X,
} from "lucide-react";
import { apiRequest } from "../apiClient";
import {
  LeaderboardEntryView,
  LearningChallengeView,
  PlatformViewTab,
  UserProfile,
} from "../types";
import { GrowTogetherArtwork } from "./DpxArtwork";

interface ChallengesViewProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (tab: PlatformViewTab) => void;
}

export const ChallengesView: React.FC<ChallengesViewProps> = ({
  user,
  onUserUpdated,
  onNavigate,
}) => {
  const [challenges, setChallenges] = useState<LearningChallengeView[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryView[]>([]);
  const [tab, setTab] = useState<"active" | "upcoming" | "past">("active");
  const [activeChallenge, setActiveChallenge] = useState<LearningChallengeView | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [reflectionNote, setReflectionNote] = useState("");
  const [submitResult, setSubmitResult] = useState<{
    scorePct: number;
    xpAwarded: number;
    gradedAnswers: Array<{
      questionId: string;
      selectedIndex: number;
      correctIndex: number;
      isCorrect: boolean;
      explanation?: string;
    }>;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cRes, lRes] = await Promise.all([
        apiRequest<{ challenges: LearningChallengeView[] }>("/api/challenges"),
        apiRequest<{ leaderboard: LeaderboardEntryView[] }>("/api/leaderboard"),
      ]);
      setChallenges(cRes.challenges || []);
      setLeaderboard(lRes.leaderboard || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filtered = useMemo(
    () => challenges.filter((c) => c.status === tab),
    [challenges, tab]
  );

  const openChallengeModal = (ch: LearningChallengeView) => {
    setActiveChallenge(ch);
    setAnswers(ch.questions.map(() => -1));
    setReflectionNote("");
    setSubmitResult(null);
    setError(null);
  };

  const handleSubmitChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallenge) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        submission: { scorePct: number; xpAwarded: number };
        gradedAnswers: Array<{
          questionId: string;
          selectedIndex: number;
          correctIndex: number;
          isCorrect: boolean;
          explanation?: string;
        }>;
        user?: UserProfile;
      }>(`/api/challenges/${activeChallenge.id}/submit`, "POST", {
        answers,
        reflectionNote: reflectionNote.trim() || undefined,
      });
      setSubmitResult({
        scorePct: res.submission.scorePct,
        xpAwarded: res.submission.xpAwarded,
        gradedAnswers: res.gradedAnswers || [],
      });
      if (res.user) onUserUpdated(res.user);
      void loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-6">
      {/* Hero Banner */}
      <div className="rounded-3xl border border-[#D6A63D]/35 bg-gradient-to-br from-[#15181D] via-[#111317] to-[#1D1810] text-[#F5F5F5] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-xl">
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D6A63D]">
            DPX Learning Challenges
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-balance">
            Learn. Participate. Earn educational mastery XP.
          </h1>
          <p className="text-xs sm:text-sm text-[#9299A3] leading-relaxed">
            Test your grasp of market structure, liquidity concepts, and risk discipline in weekly
            quizzes and study challenges.
          </p>
          <div className="text-xs font-mono text-[#17C6B8] tabular-nums pt-1">
            Your Score: {(user.xpPoints || 0).toLocaleString()} XP · {user.streakDays || 1} day streak
          </div>
        </div>
        <div className="hidden sm:block shrink-0">
          <GrowTogetherArtwork className="w-36 h-32" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Challenges Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D]">
            {(["active", "upcoming", "past"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold capitalize transition cursor-pointer ${
                  tab === t
                    ? "bg-[#D6A63D] text-[#08090B]"
                    : "text-[#5C6472] dark:text-[#9299A3]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="h-44 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] animate-pulse" />
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-8 text-center space-y-2">
              <Trophy className="w-7 h-7 text-[#D6A63D] mx-auto" />
              <div className="text-sm font-semibold">No {tab} challenges right now</div>
              <p className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                Weekly quizzes and study tasks created by DPX Educators appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">
                      {ch.type.replace("_", " ")} · +{ch.xpReward} XP ·{" "}
                      {ch.accessTier === "premium" ? "Premium" : "Open"}
                    </div>
                    <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                      {ch.title}
                    </h2>
                    <p className="text-xs text-[#5C6472] dark:text-[#9299A3] leading-relaxed">
                      {ch.description}
                    </p>
                    <div className="text-[11px] font-mono text-[#5C6472] dark:text-[#9299A3] tabular-nums">
                      Ends {new Date(ch.endsAt).toLocaleDateString()} · {ch.participantsCount} submissions
                      {ch.mySubmission ? ` · Your score: ${ch.mySubmission.scorePct}%` : ""}
                    </div>
                  </div>

                  {ch.locked ? (
                    <button
                      type="button"
                      onClick={() => onNavigate("membership")}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D6A63D] text-[#08090B] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Upgrade
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openChallengeModal(ch)}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {ch.mySubmission ? "Review / Retake" : "Join"}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Educational Leaderboard */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                Educational Leaderboard
              </h2>
              <p className="text-[11px] text-[#5C6472] dark:text-[#9299A3]">
                Ranked by XP, study streaks, lessons, and quiz mastery
              </p>
            </div>
            <Award className="w-5 h-5 text-[#D6A63D]" />
          </div>

          {leaderboard.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5C6472] dark:text-[#9299A3]">
              Complete lessons or weekly quizzes to appear on the leaderboard.
            </div>
          ) : (
            <div className="space-y-2 font-mono tabular-nums">
              {leaderboard.slice(0, 15).map((row, idx) => (
                <div
                  key={row.userId}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                    row.userId === user.id
                      ? "border-[#D6A63D] bg-[#D6A63D]/10"
                      : "border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 font-sans">
                    <span className="w-5 text-xs font-mono font-bold text-[#C69122] dark:text-[#D6A63D] shrink-0">
                      {idx + 1}
                    </span>
                    {idx === 0 && <Crown className="w-4 h-4 text-[#D6A63D] shrink-0" />}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                        {row.displayName}
                      </div>
                      <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3] inline-flex items-center gap-1.5">
                        <Flame className="w-3 h-3 text-[#D6A63D]" />
                        {row.streakDays}d · {row.lessonsCompleted} lessons
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-bold text-[#0E9F93] dark:text-[#17C6B8] shrink-0">
                    {row.score} pts
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Interactive Challenge Modal */}
      {activeChallenge && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[85dvh] overflow-y-auto rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">
                  +{activeChallenge.xpReward} XP · {activeChallenge.badgeTitle}
                </div>
                <h3 className="text-lg font-display font-bold mt-0.5">{activeChallenge.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveChallenge(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#292D34] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {submitResult ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#20B879]/40 bg-[#20B879]/10 p-4 text-center space-y-1">
                  <CheckCircle2 className="w-7 h-7 text-[#20B879] mx-auto" />
                  <div className="text-lg font-display font-bold">
                    Score: {submitResult.scorePct}% (+{submitResult.xpAwarded} XP)
                  </div>
                </div>

                {submitResult.gradedAnswers.map((g, idx) => (
                  <div
                    key={g.questionId}
                    className="rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-3.5 text-xs space-y-1"
                  >
                    <div className="font-semibold">
                      Q{idx + 1}: {g.isCorrect ? "Correct" : "Review Answer"}
                    </div>
                    {g.explanation && (
                      <div className="text-[#5C6472] dark:text-[#9299A3]">{g.explanation}</div>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => setActiveChallenge(null)}
                  className="w-full min-h-[44px] rounded-xl bg-[#D6A63D] text-[#08090B] text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitChallenge} className="space-y-4">
                {activeChallenge.questions.map((q, qIdx) => (
                  <div key={q.id} className="space-y-2">
                    <div className="text-sm font-semibold">
                      {qIdx + 1}. {q.prompt}
                    </div>
                    <div className="space-y-1.5">
                      {q.options.map((opt, oIdx) => (
                        <button
                          key={oIdx}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => prev.map((a, i) => (i === qIdx ? oIdx : a)))
                          }
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs transition cursor-pointer ${
                            answers[qIdx] === oIdx
                              ? "border-[#D6A63D] bg-[#D6A63D]/14 font-semibold"
                              : "border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D]"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                {activeChallenge.questions.length === 0 && (
                  <textarea
                    rows={4}
                    required
                    value={reflectionNote}
                    onChange={(e) => setReflectionNote(e.target.value)}
                    placeholder="Write your study checklist notes or chart reflection..."
                    className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-3 text-xs"
                  />
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold cursor-pointer"
                >
                  {submitting ? "Submitting..." : "Submit Challenge"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
