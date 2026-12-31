import React, { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  BellRing,
  BookOpen,
  Brain,
  Calendar,
  CalendarPlus,
  Compass,
  Crown,
  GraduationCap,
  Heart,
  MessageCircle,
  Newspaper,
  Settings,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { apiRequest, fetchJsonWithWarmup, isClientPremium } from "../apiClient";
import {
  AcademyCourseSummary,
  CommunityMessageView,
  CommunitySpaceView,
  PlatformAnnouncementView,
  PlatformViewTab,
  PublicSignalView,
  TeamContactMember,
  UpcomingClassItem,
  UserProfile,
  WatchlistScanItem,
} from "../types";
import { NotesBarAndModal } from "./NotesBarAndModal";
import { RoleBadge } from "./RoleBadge";
import { StatTile } from "./ui/DashboardKit";

interface HomeDashboardViewProps {
  user: UserProfile;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onNavigate: (
    tab: PlatformViewTab,
    context?: { spaceId?: string; courseId?: string; threadId?: string; memberId?: string }
  ) => void;
}

function formatPrice(val: number): string {
  if (Math.abs(val) >= 1000) return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (Math.abs(val) >= 10) return val.toFixed(2);
  if (Math.abs(val) >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  user,
  unreadNotifications,
  onOpenNotifications,
  onNavigate,
}) => {
  const isPremium = isClientPremium(user);

  const [classes, setClasses] = useState<UpcomingClassItem[]>([]);
  const [marketItems, setMarketItems] = useState<WatchlistScanItem[]>([]);
  const [courses, setCourses] = useState<AcademyCourseSummary[]>([]);
  const [coursesFailed, setCoursesFailed] = useState(false);
  const [spaces, setSpaces] = useState<CommunitySpaceView[]>([]);
  const [signals, setSignals] = useState<PublicSignalView[]>([]);
  const [recentStories, setRecentStories] = useState<CommunityMessageView[]>([]);
  const [team, setTeam] = useState<TeamContactMember[]>([]);
  const [announcements, setAnnouncements] = useState<PlatformAnnouncementView[]>([]);
  const [selectedClass, setSelectedClass] = useState<UpcomingClassItem | null>(null);
  const [alertBannerDismissed, setAlertBannerDismissed] = useState(false);
  const [nextClassDismissed, setNextClassDismissed] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [clsRes, mktRes, crsRes, spcRes, sigRes, annRes, teamRes] =
        await Promise.allSettled([
          apiRequest<{ classes: UpcomingClassItem[] }>("/api/academy/classes"),
          fetchJsonWithWarmup<{ items?: WatchlistScanItem[] }>(
            "/api/market-scan?category=all&timeframe=4h"
          ),
          apiRequest<{ courses: AcademyCourseSummary[] }>("/api/academy/courses"),
          apiRequest<{ spaces: CommunitySpaceView[] }>("/api/community/spaces"),
          apiRequest<{ signals: PublicSignalView[] }>("/api/signals"),
          apiRequest<{ announcements: PlatformAnnouncementView[] }>("/api/announcements"),
          apiRequest<{ team: TeamContactMember[] }>("/api/team"),
        ]);

      if (clsRes.status === "fulfilled") setClasses(clsRes.value.classes || []);
      if (mktRes.status === "fulfilled" && mktRes.value.ok) {
        setMarketItems((mktRes.value.data.items || []).slice(0, 4));
      }
      if (crsRes.status === "fulfilled") {
        setCourses(crsRes.value.courses || []);
        setCoursesFailed(false);
      } else {
        setCoursesFailed(true);
      }
      if (spcRes.status === "fulfilled") {
        const spList = spcRes.value.spaces || [];
        setSpaces(spList);
        const storiesSpace = spList.find(
          (s) => s.id === "spc_success_stories" || s.category === "Success Stories"
        );
        if (storiesSpace && !storiesSpace.locked) {
          apiRequest<{ messages: CommunityMessageView[] }>(
            `/api/community/spaces/${storiesSpace.id}/messages`
          )
            .then((mRes) => {
              const tops = [...(mRes.messages || [])].reverse().filter((m) => !m.replyToId);
              setRecentStories(tops.slice(0, 3));
            })
            .catch(() => {});
        }
      }
      if (sigRes.status === "fulfilled") setSignals((sigRes.value.signals || []).slice(0, 3));
      if (annRes.status === "fulfilled") {
        setAnnouncements((annRes.value.announcements || []).slice(0, 1));
      }
      if (teamRes.status === "fulfilled") setTeam(teamRes.value.team || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    const handleLive = () => void loadDashboard();
    window.addEventListener("dpx:platform-event", handleLive);
    return () => window.removeEventListener("dpx:platform-event", handleLive);
  }, []);

  const handleToggleReminder = async (classId: string) => {
    try {
      const out = await apiRequest<{ reminded: boolean }>(
        `/api/academy/classes/${classId}/remind`,
        "POST"
      );
      setClasses((prev) =>
        prev.map((c) => (c.id === classId ? { ...c, reminded: out.reminded } : c))
      );
      if (selectedClass?.id === classId) {
        setSelectedClass((prev) => (prev ? { ...prev, reminded: out.reminded } : null));
      }
    } catch {
      // ignore transient error
    }
  };

  const firstName = user.displayName.split(" ")[0] || user.displayName;
  const initials = (user.displayName || user.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const nextClass = classes[0] || null;
  const freeCourses = courses.filter((c) => c.accessTier === "free");
  const featuredCourses = freeCourses.length > 0 ? freeCourses : courses;

  const findSpaceId = (keyword: string): string | undefined =>
    spaces.find(
      (s) =>
        s.name.toLowerCase().includes(keyword.toLowerCase()) ||
        s.category.toLowerCase().includes(keyword.toLowerCase())
    )?.id;

  const primaryMentor =
    team.find((m) => m.teamCategory === "CEO" || m.teamCategory === "Instructor") || team[0];
  const mentorDeskTitle = primaryMentor?.teamCategory === "CEO" ? "CEO Desk" : "DPX Mentorship";

  const getClassHostLabel = (cls: UpcomingClassItem): string => {
    const matched = team.find(
      (m) =>
        m.id === cls.instructorId ||
        m.displayName.toLowerCase() === cls.instructorName.toLowerCase()
    );
    if (matched?.teamCategory === "CEO" || matched?.role === "ceo") return "CEO";
    return "DPX Mentorship";
  };

  // Everything in the snapshot is derived from data already on the page, so the strip costs no
  // extra request and can never disagree with the sections below it.
  const liveSignals = signals.filter(
    (s) => s.status === "published" && (s.outcomeStatus === "ACTIVE" || s.outcomeStatus === "TP_HIT")
  );
  const openSignalCount = signals.filter(
    (s) => s.status === "published" && s.outcomeStatus === "ACTIVE"
  ).length;
  const marketUp = marketItems.filter((i) => i.changePct >= 0).length;
  const classCountdown = (() => {
    if (!nextClass) return "No class scheduled";
    const ms = new Date(nextClass.scheduledAt).getTime() - Date.now();
    if (Number.isNaN(ms)) return nextClass.title;
    if (ms <= 0) return "Starting now";
    const hours = Math.floor(ms / 3_600_000);
    if (hours >= 24) return `In ${Math.floor(hours / 24)}d ${hours % 24}h`;
    if (hours >= 1) return `In ${hours}h ${Math.floor((ms % 3_600_000) / 60_000)}m`;
    return `In ${Math.max(1, Math.floor(ms / 60_000))}m`;
  })();

  const directoryItems = [
    {
      title: "Signals",
      sub: signals.length > 0 ? `${signals.length} active calls` : "Live trade calls",
      icon: BarChart2,
      iconWrap:
        "bg-[#0A7E74]/10 border-[#0A7E74]/20 text-[#0A7E74] dark:bg-[#17C6B8]/12 dark:border-[#17C6B8]/25 dark:text-[#17C6B8]",
      onClick: () => onNavigate("signals"),
    },
    {
      title: "Newbies Lounge",
      sub: "Learn & ask questions",
      icon: MessageCircle,
      iconWrap:
        "bg-emerald-600/10 border-emerald-600/20 text-emerald-700 dark:bg-emerald-500/12 dark:border-emerald-500/25 dark:text-emerald-400",
      onClick: () => onNavigate("community", { spaceId: findSpaceId("new") }),
    },
    {
      title: "Trade with DPX",
      sub: "Community trade chat",
      icon: Heart,
      iconWrap:
        "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:bg-rose-500/12 dark:border-rose-500/25 dark:text-rose-400",
      onClick: () =>
        onNavigate("community", {
          spaceId: findSpaceId("trade") || findSpaceId("market") || spaces[0]?.id,
        }),
    },
    {
      title: "DPX AI Tutor",
      sub: "Ask ICT & SMC questions",
      icon: Brain,
      iconWrap:
        "bg-amber-500/12 border-amber-500/25 text-amber-700 dark:bg-amber-500/12 dark:border-amber-500/25 dark:text-amber-400",
      onClick: () => onNavigate("dpx_ai"),
    },
    {
      title: "Success Stories",
      sub: "Wins from the community",
      icon: Trophy,
      iconWrap:
        "bg-yellow-500/14 border-yellow-600/25 text-[#A16207] dark:bg-yellow-500/12 dark:border-yellow-500/25 dark:text-[#FACC15]",
      onClick: () => onNavigate("stream"),
    },
    {
      title: mentorDeskTitle,
      sub: "1:1 Class & Mentorship",
      icon: Users,
      iconWrap:
        "bg-cyan-600/10 border-cyan-600/20 text-cyan-700 dark:bg-cyan-500/12 dark:border-cyan-500/25 dark:text-cyan-400",
      onClick: () => onNavigate("team_dm"),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 lg:pb-6">
      {/* Subtle Notification Bar */}
      {!alertBannerDismissed && (
        <div className="rounded-xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] shadow-[0_1px_2px_rgba(13,16,22,0.03)] dark:shadow-none px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BellRing className="w-4 h-4 text-[#0A7E74] dark:text-[#17C6B8] shrink-0" />
            <div className="min-w-0 text-xs text-[#4B5563] dark:text-[#9BA3B0] truncate">
              <strong className="font-semibold text-[#0D1016] dark:text-white">
                Trade alerts:
              </strong>{" "}
              Open notification drawer to follow signal drops and updates
              {unreadNotifications > 0 ? (
                <span className="font-mono font-semibold text-[#0A7E74] dark:text-[#17C6B8]">
                  {" "}
                  · {unreadNotifications} unread
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenNotifications}
              className="h-8 px-3 rounded-lg bg-[#0A7E74] hover:bg-[#086960] dark:bg-[#17C6B8] dark:hover:bg-[#1FD4C5] text-white dark:text-[#090B0E] text-xs font-semibold cursor-pointer whitespace-nowrap transition"
            >
              Open Inbox
            </button>
            <button
              type="button"
              onClick={() => setAlertBannerDismissed(true)}
              className="p-1 rounded-md text-[#4B5563] dark:text-[#9BA3B0] hover:text-[#0D1016] dark:hover:text-white cursor-pointer"
              aria-label="Dismiss alert banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Member Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate("profile")}
          className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-[#E4E7EC] dark:border-[#1E242E] shrink-0"
            />
          ) : (
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-[#090B0E] shrink-0"
              style={{ backgroundColor: user.avatarColor || "#17C6B8" }}
            >
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#0D1016] dark:text-white truncate group-hover:text-[#0A7E74] dark:group-hover:text-[#17C6B8] transition">
                Welcome back, {firstName}
              </h1>
              <RoleBadge
                role={user.role}
                membershipTier={user.membershipTier}
                premiumExpiresAt={user.premiumExpiresAt}
              />
            </div>
            <p className="text-xs font-mono font-medium tabular-nums text-[#4B5563] dark:text-[#9BA3B0]">
              {(user.xpPoints || 0).toLocaleString()} XP · {user.streakDays || 1}d streak
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("profile")}
          aria-label="Profile and settings"
          className="h-9 px-3.5 inline-flex items-center justify-center gap-2 rounded-lg border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] shadow-[0_1px_2px_rgba(13,16,22,0.03)] dark:shadow-none text-xs font-semibold text-[#0D1016] dark:text-white hover:border-[#0A7E74] dark:hover:border-[#17C6B8] transition cursor-pointer"
        >
          <Settings className="w-4 h-4 text-[#4B5563] dark:text-[#9BA3B0]" />
          <span>Settings</span>
        </button>
      </div>

      {/* Desk snapshot: the four numbers a member checks before anything else */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <StatTile
          label="Open signals"
          value={loading && signals.length === 0 ? "—" : openSignalCount}
          sub={
            liveSignals.length > 0
              ? `${liveSignals.length} live · ${liveSignals[0]?.symbol ?? ""}`
              : "Nothing live right now"
          }
          tone={openSignalCount > 0 ? "teal" : "neutral"}
          icon={BarChart2}
          onClick={() => onNavigate("signals")}
        />
        <StatTile
          label="Market pulse"
          value={`${marketUp}/${marketItems.length || 0}`}
          sub={marketItems.length > 0 ? "Symbols trading up" : "Quotes loading"}
          tone={marketUp * 2 >= marketItems.length && marketItems.length > 0 ? "success" : "warning"}
          icon={Compass}
          onClick={() => onNavigate("signals")}
        />
        <StatTile
          label="Streak"
          value={`${user.streakDays || 1}d`}
          sub={`${(user.xpPoints || 0).toLocaleString()} XP earned`}
          tone="teal"
          icon={Trophy}
          onClick={() => onNavigate("profile")}
        />
        <StatTile
          label="Next live class"
          value={classCountdown}
          sub={nextClass ? nextClass.title : "Check the Academy calendar"}
          tone={nextClass ? "neutral" : "warning"}
          icon={Calendar}
          onClick={() => onNavigate("academy")}
        />
      </div>

      {/* 24h Member Notes Strip */}
      <div className="border-y border-[#E4E7EC] dark:border-[#1E242E] py-3">
        <NotesBarAndModal
          currentUser={user}
          onOpenMemberProfile={(id) => onNavigate("member_profile", { memberId: id })}
          onNavigateToDm={(threadId) => onNavigate("team_dm", { threadId })}
        />
      </div>

      {/* Announcement Row */}
      {announcements.length > 0 && (
        <div className="rounded-lg border border-[#17C6B8]/35 bg-[#17C6B8]/5 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#0B847A] dark:text-[#17C6B8]">
              {announcements[0].tag} · {announcements[0].createdByName}
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#111318] dark:text-white truncate mt-0.5">
              {announcements[0].title}
            </div>
          </div>
          {announcements[0].ctaLabel && announcements[0].ctaTab && (
            <button
              type="button"
              onClick={() => onNavigate(announcements[0].ctaTab as PlatformViewTab)}
              className="h-8 px-3 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {announcements[0].ctaLabel}
            </button>
          )}
        </div>
      )}

      {/* Next Class + Membership */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {!nextClassDismissed && (
          <div className="lg:col-span-7 rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] shadow-[0_1px_3px_rgba(13,16,22,0.04)] dark:shadow-none p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0A7E74] dark:text-[#17C6B8]">
                <Calendar className="w-4 h-4" />
                <span>Next Live Class</span>
                {nextClass && (
                  <span className="font-medium text-[#4B5563] dark:text-[#9BA3B0]">
                    ·{" "}
                    {new Date(nextClass.scheduledAt).toLocaleString([], {
                      weekday: "short",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setNextClassDismissed(true)}
                className="text-[#4B5563] dark:text-[#9BA3B0] hover:text-[#0D1016] dark:hover:text-white cursor-pointer"
                aria-label="Hide next class card"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {nextClass ? (
              <>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white truncate">
                    {nextClass.title}
                  </h2>
                  <div className="text-[13px] text-[#4B5563] dark:text-[#9BA3B0] mt-1 truncate">
                    Host: {getClassHostLabel(nextClass)} · {nextClass.durationMinutes} min session
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleReminder(nextClass.id)}
                    className={`flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-xl text-xs sm:text-[13px] font-semibold transition cursor-pointer ${
                      nextClass.reminded
                        ? "bg-[#0A7E74]/10 dark:bg-[#17C6B8]/12 text-[#0A7E74] dark:text-[#17C6B8] border border-[#0A7E74]/30 dark:border-[#17C6B8]/40"
                        : "bg-[#0A7E74] hover:bg-[#086960] dark:bg-[#17C6B8] dark:hover:bg-[#1FD4C5] text-white dark:text-[#090B0E]"
                    }`}
                  >
                    <CalendarPlus className="w-4 h-4" />
                    {nextClass.reminded ? "Reminder Set" : "Remind Me"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedClass(nextClass)}
                    className="h-10 px-4 rounded-xl border border-[#E2E6EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] text-xs sm:text-[13px] font-semibold text-[#0D1016] dark:text-white hover:border-[#0A7E74] dark:hover:border-[#17C6B8] transition cursor-pointer"
                  >
                    Session Details
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white">
                    Self-paced courses &amp; upcoming live workshops
                  </h2>
                  <p className="text-[13px] text-[#4B5563] dark:text-[#9BA3B0] mt-1">
                    {coursesFailed
                      ? "The course catalogue is unavailable right now."
                      : `${courses.length} structured courses available in DPX Academy.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("academy")}
                  className="h-10 px-4 rounded-xl bg-[#0A7E74] hover:bg-[#086960] dark:bg-[#17C6B8] dark:hover:bg-[#1FD4C5] text-white dark:text-[#090B0E] text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  Open Academy
                </button>
              </div>
            )}
          </div>
        )}

        {/* Membership Card */}
        <div
          className={`${
            nextClassDismissed ? "lg:col-span-12" : "lg:col-span-5"
          } rounded-2xl border border-[#C8E4DF] dark:border-[#1E242E] bg-gradient-to-br from-[#F0FAF8] via-white to-[#E6F5F2] dark:from-[#11151B] dark:via-[#11151B] dark:to-[#0D1015] shadow-[0_1px_3px_rgba(10,126,116,0.06)] dark:shadow-none text-[#0D1016] dark:text-white p-5 flex flex-col justify-between gap-4`}
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A7E74] dark:text-[#17C6B8]">
              <Crown className="w-4 h-4" />
              {isPremium ? "DPX Premium Active" : "DPX Membership"}
            </div>
            <h2 className="text-base sm:text-lg font-display font-bold leading-snug">
              {isPremium
                ? "All Premium signals, courses & VIP lounges unlocked."
                : "Unlock Premium Signals & All Academy Courses."}
            </h2>
            <p className="text-[13px] text-[#4B5563] dark:text-[#9BA3B0]">
              {isPremium
                ? user.premiumExpiresAt
                  ? `Active through ${new Date(user.premiumExpiresAt).toLocaleDateString()}`
                  : "Unlimited educational access active."
                : "₦5,000 / month via Paystack · Instant activation"}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("membership")}
            className="h-10 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0A7E74] hover:bg-[#086960] dark:bg-[#17C6B8] dark:hover:bg-[#1FD4C5] text-white dark:text-[#090B0E] text-xs sm:text-[13px] font-semibold cursor-pointer transition"
          >
            {isPremium ? "Manage Membership" : "Upgrade to Premium · ₦5,000"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Workspace Directory Grid — Shared 2-column (3-column desktop) layout in White & Dark Themes */}
      <section className="space-y-3.5 pt-1 dpx-defer">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-display font-bold tracking-tight text-[#0D1016] dark:text-white">
            Workspace Directory
          </h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {directoryItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={item.onClick}
                className="group rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] hover:border-[#0A7E74]/45 dark:hover:border-[#17C6B8]/45 hover:bg-[#FAFDFC] dark:hover:bg-[#151A22] shadow-[0_1px_3px_rgba(13,16,22,0.04)] hover:shadow-[0_6px_18px_rgba(10,126,116,0.08)] dark:shadow-none px-3.5 py-6 sm:px-5 sm:py-7 flex flex-col items-center justify-center text-center gap-3 transition duration-150 cursor-pointer min-h-[154px] sm:min-h-[168px]"
              >
                <div
                  className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${item.iconWrap}`}
                >
                  <Icon className="w-7 h-7 sm:w-8 sm:h-8 stroke-[1.9]" />
                </div>
                <div className="min-w-0 w-full space-y-1">
                  <div className="text-[14.5px] sm:text-[15.5px] font-display font-semibold text-[#0D1016] dark:text-white leading-snug truncate">
                    {item.title}
                  </div>
                  <div className="text-[12px] sm:text-[12.5px] font-normal text-[#4B5563] dark:text-[#9BA3B0] leading-snug line-clamp-2">
                    {item.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Success Stories Preview */}
      <section className="space-y-3.5 pt-1 dpx-defer">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-display font-bold tracking-tight text-[#0D1016] dark:text-white">
            Success Stories
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("stream")}
            className="text-xs sm:text-[13px] font-semibold text-[#0A7E74] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            Open feed
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading && recentStories.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="h-24 rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B]"
              />
            ))}
          </div>
        ) : recentStories.length === 0 ? (
          <button
            type="button"
            onClick={() => onNavigate("stream")}
            className="w-full rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] hover:border-[#0A7E74]/50 dark:hover:border-[#17C6B8]/50 shadow-[0_1px_3px_rgba(13,16,22,0.04)] dark:shadow-none p-4 sm:p-5 flex items-center justify-between gap-3 text-left cursor-pointer transition"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl border border-yellow-600/20 bg-yellow-500/12 text-[#A16207] dark:border-yellow-500/25 dark:bg-yellow-500/12 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm sm:text-[15px] font-display font-semibold text-[#0D1016] dark:text-white">
                  Explore DPX Success Stories
                </div>
                <div className="text-[13px] text-[#4B5563] dark:text-[#9BA3B0] mt-0.5">
                  Verified member wins, payout milestones &amp; trade lessons
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#0A7E74] dark:text-[#17C6B8] shrink-0" />
          </button>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            {recentStories.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onNavigate("stream")}
                className="rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] hover:border-[#0A7E74]/50 dark:hover:border-[#17C6B8]/50 shadow-[0_1px_3px_rgba(13,16,22,0.04)] dark:shadow-none p-4 sm:p-5 flex flex-col justify-between gap-3 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[13px] font-semibold text-[#0D1016] dark:text-white truncate">
                    {st.userRole === "ceo" ? "CEO" : st.userName}
                  </span>
                  <RoleBadge role={st.userRole} membershipTier={st.userMembershipTier} />
                </div>
                <p className="text-[13px] text-[#4B5563] dark:text-[#9BA3B0] line-clamp-2 leading-relaxed">
                  {st.text || "Shared a verified trade win screenshot"}
                </p>
                <div className="text-xs font-mono font-medium text-[#0A7E74] dark:text-[#17C6B8]">
                  @{st.userHandle} · View story →
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Academy Courses — Visually Highlighted Section */}
      <section className="rounded-2xl border border-[#CBE0DD] dark:border-[#1E3030] bg-gradient-to-b from-[#EEF7F5] to-[#F7FBFA] dark:from-[#0E1618] dark:to-[#0B1113] shadow-[0_2px_10px_rgba(10,126,116,0.06)] dark:shadow-none p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl border border-[#0A7E74]/20 dark:border-[#17C6B8]/25 bg-[#0A7E74]/10 dark:bg-[#17C6B8]/14 text-[#0A7E74] dark:text-[#17C6B8] flex items-center justify-center shrink-0 mt-0.5">
              <GraduationCap className="w-5 h-5 stroke-[2]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-display font-bold tracking-tight text-[#0D1016] dark:text-white">
                Academy Courses
              </h2>
              <p className="text-[13.5px] font-normal text-[#4B5563] dark:text-[#9BA3B0] mt-1 leading-relaxed">
                Watch structured video modules and master DPX lesson notes step by step
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("academy")}
            className="min-h-[42px] px-4 rounded-xl bg-[#0A7E74] hover:bg-[#086960] dark:bg-[#17C6B8] dark:hover:bg-[#22D3C5] text-white dark:text-[#090B0E] text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition shadow-[0_2px_6px_rgba(10,126,116,0.2)] dark:shadow-none"
          >
            All Courses
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {featuredCourses.length === 0 ? (
          <div className="rounded-xl border border-[#DCE7E5] dark:border-[#1F2C2F] bg-white dark:bg-[#11181C] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[13px] text-[#4B5563] dark:text-[#9BA3B0]">
              {coursesFailed
                ? "Courses could not be loaded. Check your connection and try again."
                : "Courses published by DPX Instructors will appear here."}
            </p>
            <button
              type="button"
              onClick={() => onNavigate("academy")}
              className="text-xs font-semibold text-[#0A7E74] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              Visit Academy
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
            {featuredCourses.slice(0, 3).map((course) => (
              <button
                key={course.id}
                type="button"
                onClick={() => onNavigate("academy", { courseId: course.id })}
                className="group rounded-xl border border-[#D8E5E3] dark:border-[#202E32] bg-white dark:bg-[#11181C] hover:border-[#0A7E74]/55 dark:hover:border-[#17C6B8]/55 shadow-[0_1px_3px_rgba(13,16,22,0.04)] hover:shadow-[0_6px_16px_rgba(10,126,116,0.09)] dark:shadow-none p-4 sm:p-5 flex flex-col justify-between gap-4 text-left transition cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg border border-[#0A7E74]/15 dark:border-[#17C6B8]/20 bg-[#0A7E74]/10 dark:bg-[#17C6B8]/12 text-[#0A7E74] dark:text-[#17C6B8] flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4 stroke-[2]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#4B5563] dark:text-[#9BA3B0]">
                      <span
                        className={
                          course.accessTier === "free"
                            ? "font-semibold text-[#0A7E74] dark:text-[#17C6B8]"
                            : "font-semibold text-[#A16207] dark:text-[#F4C95D]"
                        }
                      >
                        {course.accessTier === "free" ? "Free" : "Pro"}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">{course.lessonCount} lessons</span>
                    </div>
                    <div className="text-[14.5px] font-display font-semibold text-[#0D1016] dark:text-white leading-snug line-clamp-2 mt-1 group-hover:text-[#0A7E74] dark:group-hover:text-[#17C6B8] transition">
                      {course.title}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-1.5 rounded-full bg-[#E5EDEC] dark:bg-[#1E2A2E] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0A7E74] dark:bg-[#17C6B8] transition-all"
                      style={{ width: `${Math.max(4, Math.min(100, course.progressPct || 0))}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#0A7E74] dark:text-[#17C6B8] tabular-nums shrink-0">
                    {course.progressPct}%
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Live Market Overview */}
      <section className="space-y-3.5 pt-1 dpx-defer">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-display font-bold tracking-tight text-[#0D1016] dark:text-white">
            Live Market Overview
          </h2>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate("market_intel")}
              className="text-xs sm:text-[13px] font-semibold text-[#0A7E74] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              News &amp; Calendar
              <Newspaper className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("signals")}
              className="text-xs sm:text-[13px] font-semibold text-[#0A7E74] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              Signals Centre
              <Compass className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 font-mono tabular-nums">
          {marketItems.length === 0 ? (
            <div className="col-span-2 lg:col-span-4 rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] shadow-[0_1px_3px_rgba(13,16,22,0.04)] dark:shadow-none p-4 text-[13px] font-sans text-[#4B5563] dark:text-[#9BA3B0]">
              Live market quotes loading. Open Signals Centre for full setups.
            </div>
          ) : (
            marketItems.map((item) => {
              const up = item.changePct >= 0;
              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => onNavigate("signals")}
                  className="rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] hover:border-[#0A7E74]/50 dark:hover:border-[#17C6B8]/50 shadow-[0_1px_3px_rgba(13,16,22,0.04)] dark:shadow-none p-4 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#4B5563] dark:text-[#9BA3B0]">
                      {item.symbol}
                    </div>
                    <div className="text-sm sm:text-[15px] font-bold text-[#0D1016] dark:text-white mt-0.5 truncate">
                      ${formatPrice(item.lastPrice)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                        up
                          ? "text-[#15803D] dark:text-[#22C55E]"
                          : "text-[#B91C1C] dark:text-[#EF4444]"
                      }`}
                    >
                      {up ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                      {up ? "+" : ""}
                      {item.changePct.toFixed(2)}%
                    </div>
                    <div className="text-[11px] font-sans font-medium text-[#4B5563] dark:text-[#9BA3B0] mt-0.5">
                      {item.quantBias}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Upcoming Class Modal */}
      {selectedClass && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#0B847A] dark:text-[#17C6B8]">
                  {selectedClass.category} ·{" "}
                  {selectedClass.accessTier === "premium" ? "Premium" : "Open Class"}
                </div>
                <h3 className="text-lg font-display font-bold text-[#111318] dark:text-white mt-0.5">
                  {selectedClass.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClass(null)}
                className="h-8 w-8 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] inline-flex items-center justify-center cursor-pointer text-[#5A6270] hover:text-[#111318] dark:hover:text-white"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#5A6270] dark:text-[#8E96A4] space-y-1">
              <div>Host: {getClassHostLabel(selectedClass)}</div>
              <div>
                Scheduled: {new Date(selectedClass.scheduledAt).toLocaleString()} (
                {selectedClass.durationMinutes} min)
              </div>
            </div>
            <p className="text-sm text-[#111318] dark:text-[#E5E7EB] leading-relaxed">
              {selectedClass.description || selectedClass.topic}
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleToggleReminder(selectedClass.id)}
                className="flex-1 h-10 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold cursor-pointer"
              >
                {selectedClass.reminded ? "Remove Reminder" : "Remind Me"}
              </button>
              {selectedClass.joinUrl && (
                <a
                  href={selectedClass.joinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 h-10 inline-flex items-center justify-center rounded-md border border-[#E4E7EC] dark:border-[#1E242E] text-xs font-semibold text-[#111318] dark:text-white hover:border-[#17C6B8]"
                >
                  Open Class Link
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
