import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Crown,
  Flame,
  Lock,
  ShieldCheck,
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
import { RoleBadge } from "./RoleBadge";

interface ChallengesViewProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (
    tab: PlatformViewTab,
    context?: { threadId?: string; memberId?: string }
  ) => void;
}

type LeaderboardMetricTab = "points" | "active" | "streaks" | "academy";

export const ChallengesView: React.FC<ChallengesViewProps> = ({
  user,
  onUserUpdated,
  onNavigate,
}) => {
  const [arenaMode, setArenaMode] = useState<"challenges" | "leaderboard">("challenges");
  const [challenges, setChallenges] = useState<LearningChallengeView[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryView[]>([]);
  const [tab, setTab] = useState<"active" | "upcoming" | "past">("active");
  const [lbMetric, setLbMetric] = useState<LeaderboardMetricTab>("points");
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

  const sortedLeaderboard = useMemo(() => {
    const list = [...leaderboard];
    if (lbMetric === "streaks") {
      list.sort((a, b) => b.streakDays - a.streakDays || b.score - a.score);
    } else if (lbMetric === "academy") {
      list.sort((a, b) => b.lessonsCompleted - a.lessonsCompleted || b.score - a.score);
    } else if (lbMetric === "active") {
      list.sort((a, b) => b.challengesCompleted - a.challengesCompleted || b.score - a.score);
    }
    return list;
  }, [leaderboard, lbMetric]);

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
    <div className="max-w-5xl mx-auto space-y-6 pb-20 lg:pb-6">
      {/* Arena Header */}
      <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-6 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.18em] text-[#0B847A] dark:text-[#17C6B8]">
              DPX Arena
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#111318] dark:text-white">
              {arenaMode === "leaderboard" ? "Rankings & Streaks" : "Weekly Challenges"}
            </h1>
            <p className="text-xs sm:text-sm text-[#5A6270] dark:text-[#8E96A4] leading-relaxed">
              {arenaMode === "leaderboard"
                ? "Climb the ranks across XP, study streaks, and Academy mastery."
                : "Test your grasp of market structure, liquidity concepts, and risk discipline."}
            </p>
            <div className="text-xs font-mono text-[#0B847A] dark:text-[#17C6B8] tabular-nums pt-0.5">
              Your Score: {(user.xpPoints || 0).toLocaleString()} XP · {user.streakDays || 1} day streak
            </div>
          </div>

          <div className="inline-flex items-center p-1 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] self-start md:self-auto">
            <button
              type="button"
              onClick={() => setArenaMode("challenges")}
              className={`h-9 px-4 rounded text-xs font-semibold transition cursor-pointer ${
                arenaMode === "challenges"
                  ? "bg-[#17C6B8] text-[#090B0E]"
                  : "text-[#5A6270] dark:text-[#8E96A4] hover:text-[#111318] dark:hover:text-white"
              }`}
            >
              Challenges
            </button>
            <button
              type="button"
              onClick={() => setArenaMode("leaderboard")}
              className={`h-9 px-4 rounded text-xs font-semibold transition cursor-pointer ${
                arenaMode === "leaderboard"
                  ? "bg-[#17C6B8] text-[#090B0E]"
                  : "text-[#5A6270] dark:text-[#8E96A4] hover:text-[#111318] dark:hover:text-white"
              }`}
            >
              Leaderboard
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-4 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
          {error}
        </div>
      )}

      {arenaMode === "challenges" ? (
        <div className="space-y-4">
          <div className="flex items-center gap-6 border-b border-[#E3E7EE] dark:border-[#20242C] px-1">
            {(["active", "upcoming", "past"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`pb-3 text-xs sm:text-sm font-semibold capitalize transition relative cursor-pointer ${
                  tab === t
                    ? "text-[#0D1016] dark:text-white"
                    : "text-[#5C6472] dark:text-[#8B93A1]"
                }`}
              >
                {t}
                {tab === t && (
                  <span className="absolute bottom-0 inset-x-0 h-0.5 rounded-full bg-[#17C6B8]" />
                )}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="h-44 rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015]" />
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-10 text-center space-y-2">
              <Trophy className="w-7 h-7 text-[#0B847A] dark:text-[#17C6B8] mx-auto" />
              <div className="text-sm font-semibold text-[#111318] dark:text-white">
                No {tab} challenges right now
              </div>
              <p className="text-xs text-[#5A6270] dark:text-[#8E96A4]">
                Weekly quizzes and study tasks published by DPX Educators appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filtered.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-[#0B847A] dark:text-[#17C6B8] capitalize font-semibold">
                        {ch.type.replace("_", " ")} · +{ch.xpReward} XP
                      </span>
                      <span className="text-[10px] uppercase text-[#5A6270] dark:text-[#8E96A4]">
                        {ch.accessTier === "premium" ? "Premium" : "Open"}
                      </span>
                    </div>
                    <h2 className="text-base font-display font-bold text-[#111318] dark:text-white">
                      {ch.title}
                    </h2>
                    <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] leading-relaxed">
                      {ch.description}
                    </p>
                    <div className="text-[11px] font-mono text-[#5A6270] dark:text-[#8E96A4] tabular-nums pt-1">
                      Ends {new Date(ch.endsAt).toLocaleDateString()} · {ch.participantsCount}{" "}
                      submissions
                      {ch.mySubmission ? ` · Your score: ${ch.mySubmission.scorePct}%` : ""}
                    </div>
                  </div>

                  {ch.locked ? (
                    <button
                      type="button"
                      onClick={() => onNavigate("membership")}
                      className="h-10 w-full inline-flex items-center justify-center gap-1.5 px-4 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Upgrade to Join
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openChallengeModal(ch)}
                      className="h-10 w-full inline-flex items-center justify-center gap-1.5 px-4 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold cursor-pointer"
                    >
                      {ch.mySubmission ? "Review / Retake" : "Join Challenge"}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#17C6B8]">
              <Trophy className="w-4 h-4" />
              THIS WEEK
            </div>
            <span className="text-xs font-semibold text-[#17C6B8]">Live Rankings</span>
          </div>

          <div className="flex items-center gap-6 border-b border-[#E3E7EE] dark:border-[#20242C] px-1 overflow-x-auto">
            {(
              [
                { id: "points", label: "Points" },
                { id: "active", label: "Active" },
                { id: "streaks", label: "Streaks" },
                { id: "academy", label: "Academy" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLbMetric(m.id)}
                className={`pb-3 text-xs sm:text-sm font-semibold relative whitespace-nowrap shrink-0 cursor-pointer ${
                  lbMetric === m.id
                    ? "text-[#0D1016] dark:text-white"
                    : "text-[#5C6472] dark:text-[#8B93A1]"
                }`}
              >
                {m.label}
                {lbMetric === m.id && (
                  <span className="absolute bottom-0 inset-x-0 h-0.5 rounded-full bg-[#17C6B8]" />
                )}
              </button>
            ))}
          </div>

          <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] px-1">
            Lessons + quizzes + disciplined journaling
          </div>

          {sortedLeaderboard.length === 0 ? (
            <div className="py-16 text-center space-y-1.5">
              <div className="text-sm font-semibold text-[#111318] dark:text-white">
                No rankings yet
              </div>
              <p className="text-xs text-[#5A6270] dark:text-[#8E96A4]">
                Be the first to put yourself on the board this week.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] divide-y divide-[#E4E7EC] dark:divide-[#1E242E] font-mono tabular-nums overflow-hidden">
              {sortedLeaderboard.slice(0, 20).map((row, idx) => (
                <button
                  key={row.userId}
                  type="button"
                  onClick={() => onNavigate("member_profile", { memberId: row.userId })}
                  className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition hover:bg-[#F7F8FA] dark:hover:bg-[#11151B] cursor-pointer ${
                    row.userId === user.id ? "bg-[#17C6B8]/8" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 font-sans">
                    <span className="w-7 text-xs font-mono font-bold text-[#0B847A] dark:text-[#17C6B8] shrink-0">
                      #{idx + 1}
                    </span>
                    {idx === 0 && <Crown className="w-4 h-4 text-[#D6A63D] shrink-0" />}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-semibold text-[#111318] dark:text-white truncate">
                          {row.displayName}
                        </span>
                        <RoleBadge role={row.role} membershipTier={row.membershipTier} />
                      </div>
                      <div className="text-[11px] text-[#5A6270] dark:text-[#8E96A4] inline-flex items-center gap-1.5">
                        <Flame className="w-3 h-3 text-[#0B847A] dark:text-[#17C6B8]" />
                        {row.streakDays}d streak · {row.lessonsCompleted} lessons ·{" "}
                        {row.challengesCompleted} challenges
                      </div>
                    </div>
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-[#0B847A] dark:text-[#17C6B8] shrink-0">
                    {row.score} pts
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Goal Vault Footer Row */}
      <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-4 sm:p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <ShieldCheck className="w-5 h-5 text-[#0B847A] dark:text-[#17C6B8] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm sm:text-base font-display font-bold text-[#111318] dark:text-white">
                Goal Vault &amp; Paper Journal
              </span>
              <span className="text-[10px] font-mono font-bold uppercase text-[#0B847A] dark:text-[#17C6B8]">
                · Journal
              </span>
            </div>
            <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] truncate mt-0.5">
              Track trade rules, equity drawdown, and consistency inside your Paper Journal.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("journal")}
          aria-label="Open Paper Journal Goal Vault"
          className="h-9 px-3.5 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <span>Open</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Interactive Challenge Modal */}
      {activeChallenge && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[85dvh] overflow-y-auto rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#17C6B8]">
                  +{activeChallenge.xpReward} XP · {activeChallenge.badgeTitle}
                </div>
                <h3 className="text-lg font-display font-bold text-[#0D1016] dark:text-white mt-0.5">
                  {activeChallenge.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveChallenge(null)}
                className="p-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] cursor-pointer"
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
                    className="rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] p-3.5 text-xs space-y-1"
                  >
                    <div className="font-semibold">
                      Q{idx + 1}: {g.isCorrect ? "Correct" : "Review Answer"}
                    </div>
                    {g.explanation && (
                      <div className="text-[#5C6472] dark:text-[#8B93A1]">{g.explanation}</div>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => setActiveChallenge(null)}
                  className="w-full min-h-[44px] rounded-xl bg-[#17C6B8] text-black text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitChallenge} className="space-y-4">
                {activeChallenge.questions.map((q, qIdx) => (
                  <div key={q.id} className="space-y-2">
                    <div className="text-sm font-semibold text-[#0D1016] dark:text-white">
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
                              ? "border-[#17C6B8] bg-[#17C6B8]/14 font-semibold"
                              : "border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920]"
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
                    className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] p-3 text-xs"
                  />
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-[#17C6B8] hover:opacity-90 text-black text-xs font-bold cursor-pointer"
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
