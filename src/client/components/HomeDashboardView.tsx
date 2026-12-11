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
      if (crsRes.status === "fulfilled") setCourses(crsRes.value.courses || []);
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

  const directoryItems = [
    {
      title: "Signals Centre",
      sub: signals.length > 0 ? `${signals.length} active trade calls` : "Live trade calls & teaching",
      icon: BarChart2,
      onClick: () => onNavigate("signals"),
    },
    {
      title: "Newbies Lounge",
      sub: "Ask questions & study fundamentals",
      icon: MessageCircle,
      onClick: () => onNavigate("community", { spaceId: findSpaceId("new") }),
    },
    {
      title: "Trade with DPX",
      sub: "Active desk discussion & charts",
      icon: Heart,
      onClick: () =>
        onNavigate("community", {
          spaceId: findSpaceId("trade") || findSpaceId("market") || spaces[0]?.id,
        }),
    },
    {
      title: "DPX AI Tutor",
      sub: "ICT, SMC & risk Q&A mentor",
      icon: Brain,
      onClick: () => onNavigate("dpx_ai"),
    },
    {
      title: "Success Stories",
      sub: "Verified community wins & lessons",
      icon: Trophy,
      onClick: () => onNavigate("stream"),
    },
    {
      title: mentorDeskTitle,
      sub: "Direct 1:1 mentor messaging",
      icon: Users,
      onClick: () => onNavigate("team_dm"),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 lg:pb-6">
      {/* Subtle Notification Bar */}
      {!alertBannerDismissed && (
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BellRing className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8] shrink-0" />
            <div className="min-w-0 text-xs text-[#5A6270] dark:text-[#8E96A4] truncate">
              <strong className="font-semibold text-[#111318] dark:text-white">
                Trade alerts:
              </strong>{" "}
              Open notification drawer to follow signal drops and updates
              {unreadNotifications > 0 ? (
                <span className="font-mono font-semibold text-[#0B847A] dark:text-[#17C6B8]">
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
              className="h-8 px-3 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Open Inbox
            </button>
            <button
              type="button"
              onClick={() => setAlertBannerDismissed(true)}
              className="p-1 rounded-md text-[#5A6270] dark:text-[#8E96A4] hover:text-[#111318] dark:hover:text-white cursor-pointer"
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
              <h1 className="text-lg sm:text-xl font-display font-bold text-[#111318] dark:text-white truncate group-hover:text-[#0B847A] dark:group-hover:text-[#17C6B8] transition">
                Welcome back, {firstName}
              </h1>
              <RoleBadge
                role={user.role}
                membershipTier={user.membershipTier}
                premiumExpiresAt={user.premiumExpiresAt}
              />
            </div>
            <p className="text-xs font-mono tabular-nums text-[#5A6270] dark:text-[#8E96A4]">
              {(user.xpPoints || 0).toLocaleString()} XP · {user.streakDays || 1}d streak
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("profile")}
          aria-label="Profile and settings"
          className="h-9 px-3.5 inline-flex items-center justify-center gap-2 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] text-xs font-semibold text-[#111318] dark:text-white hover:border-[#17C6B8] transition cursor-pointer"
        >
          <Settings className="w-4 h-4 text-[#5A6270] dark:text-[#8E96A4]" />
          <span>Settings</span>
        </button>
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
          <div className="lg:col-span-7 rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#0B847A] dark:text-[#17C6B8]">
                <Calendar className="w-3.5 h-3.5" />
                <span>Next Live Class</span>
                {nextClass && (
                  <span className="text-[#5A6270] dark:text-[#8E96A4] normal-case">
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
                className="text-[#5A6270] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                aria-label="Hide next class card"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {nextClass ? (
              <>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-display font-bold text-[#111318] dark:text-white truncate">
                    {nextClass.title}
                  </h2>
                  <div className="text-xs text-[#5A6270] dark:text-[#8E96A4] mt-1 truncate">
                    Host: {getClassHostLabel(nextClass)} · {nextClass.durationMinutes} min session
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleReminder(nextClass.id)}
                    className={`flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-md text-xs font-bold transition cursor-pointer ${
                      nextClass.reminded
                        ? "bg-[#17C6B8]/12 text-[#0B847A] dark:text-[#17C6B8] border border-[#17C6B8]/40"
                        : "bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E]"
                    }`}
                  >
                    <CalendarPlus className="w-4 h-4" />
                    {nextClass.reminded ? "Reminder Set" : "Remind Me"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedClass(nextClass)}
                    className="h-10 px-4 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] bg-[#F7F8FA] dark:bg-[#11151B] text-xs font-semibold text-[#111318] dark:text-white hover:border-[#17C6B8] transition cursor-pointer"
                  >
                    Session Details
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base sm:text-lg font-display font-bold text-[#111318] dark:text-white">
                    Self-paced courses &amp; upcoming live workshops
                  </h2>
                  <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] mt-1">
                    {courses.length} structured courses available in DPX Academy.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("academy")}
                  className="h-10 px-4 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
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
          } rounded-lg border border-[#1E242E] bg-[#0D1015] dark:bg-[#11151B] text-white p-5 flex flex-col justify-between gap-4`}
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#17C6B8]">
              <Crown className="w-3.5 h-3.5" />
              {isPremium ? "DPX Premium Active" : "DPX Membership"}
            </div>
            <h2 className="text-base sm:text-lg font-display font-bold leading-snug">
              {isPremium
                ? "All Premium signals, courses & VIP lounges unlocked."
                : "Unlock Premium Signals & All Academy Courses."}
            </h2>
            <p className="text-xs text-[#8E96A4]">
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
            className="h-10 w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] text-xs font-bold cursor-pointer transition"
          >
            {isPremium ? "Manage Membership" : "Upgrade to Premium · ₦5,000"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Workspace Directory Matrix */}
      <section className="space-y-2.5">
        <div className="text-xs font-mono uppercase tracking-[0.14em] text-[#5A6270] dark:text-[#8E96A4]">
          Workspace Directory
        </div>
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[#E4E7EC] dark:bg-[#1E242E]">
          {directoryItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={item.onClick}
                className="group bg-white dark:bg-[#0D1015] hover:bg-[#F7F8FA] dark:hover:bg-[#11151B] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Icon className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-display font-semibold text-[#111318] dark:text-white truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-[#5A6270] dark:text-[#8E96A4] truncate mt-0.5">
                      {item.sub}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#5A6270] dark:text-[#8E96A4] group-hover:text-[#0B847A] dark:group-hover:text-[#17C6B8] shrink-0 transition" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Success Stories Preview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-bold text-[#111318] dark:text-white">
            Success Stories
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("stream")}
            className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Open feed
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading && recentStories.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="h-24 rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015]"
              />
            ))}
          </div>
        ) : recentStories.length === 0 ? (
          <button
            type="button"
            onClick={() => onNavigate("stream")}
            className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] hover:border-[#17C6B8] p-4 flex items-center justify-between gap-3 text-left cursor-pointer transition"
          >
            <div className="flex items-center gap-3">
              <Trophy className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8] shrink-0" />
              <div>
                <div className="text-sm font-semibold text-[#111318] dark:text-white">
                  Explore DPX Success Stories
                </div>
                <div className="text-xs text-[#5A6270] dark:text-[#8E96A4]">
                  Verified member wins, payout milestones &amp; trade lessons
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8]" />
          </button>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {recentStories.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onNavigate("stream")}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] hover:border-[#17C6B8] p-4 flex flex-col justify-between gap-2.5 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold text-[#111318] dark:text-white truncate">
                    {st.userRole === "ceo" ? "CEO" : st.userName}
                  </span>
                  <RoleBadge role={st.userRole} membershipTier={st.userMembershipTier} />
                </div>
                <p className="text-xs text-[#5A6270] dark:text-[#8E96A4] line-clamp-2 leading-relaxed">
                  {st.text || "Shared a verified trade win screenshot"}
                </p>
                <div className="text-[11px] font-mono text-[#0B847A] dark:text-[#17C6B8]">
                  @{st.userHandle} · View story
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Academy Courses */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-bold text-[#111318] dark:text-white">
              Academy Courses
            </h2>
            <p className="text-xs text-[#5A6270] dark:text-[#8E96A4]">
              Continue structured video modules and lesson notes
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("academy")}
            className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            All courses
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {featuredCourses.length === 0 ? (
          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] p-4 text-xs text-[#5A6270] dark:text-[#8E96A4]">
            Courses published by DPX Instructors will appear here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {featuredCourses.slice(0, 3).map((course) => (
              <button
                key={course.id}
                type="button"
                onClick={() => onNavigate("academy", { courseId: course.id })}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] hover:border-[#17C6B8] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <BookOpen className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-[#5A6270] dark:text-[#8E96A4]">
                      <span
                        className={
                          course.accessTier === "free"
                            ? "font-semibold text-[#0B847A] dark:text-[#17C6B8]"
                            : "font-semibold text-[#D6A63D]"
                        }
                      >
                        {course.accessTier === "free" ? "FREE" : "PRO"}
                      </span>{" "}
                      · {course.lessonCount} lessons
                    </div>
                    <div className="text-sm font-semibold text-[#111318] dark:text-white truncate mt-0.5">
                      {course.title}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-[#0B847A] dark:text-[#17C6B8] tabular-nums shrink-0">
                  {course.progressPct}%
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Live Market Overview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-display font-bold text-[#111318] dark:text-white">
            Live Market Overview
          </h2>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate("market_intel")}
              className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              News &amp; Calendar
              <Newspaper className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("signals")}
              className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Signals Centre
              <Compass className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#E4E7EC] dark:bg-[#1E242E] font-mono tabular-nums">
          {marketItems.length === 0 ? (
            <div className="col-span-2 lg:col-span-4 bg-white dark:bg-[#0D1015] p-4 text-xs font-sans text-[#5A6270] dark:text-[#8E96A4]">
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
                  className="bg-white dark:bg-[#0D1015] hover:bg-[#F7F8FA] dark:hover:bg-[#11151B] p-4 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#111318] dark:text-white">
                      {item.symbol}
                    </div>
                    <div className="text-sm font-bold text-[#111318] dark:text-white mt-0.5">
                      ${formatPrice(item.lastPrice)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                        up
                          ? "text-[#16A34A] dark:text-[#22C55E]"
                          : "text-[#DC2626] dark:text-[#EF4444]"
                      }`}
                    >
                      {up ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" />
                      )}
                      {up ? "+" : ""}
                      {item.changePct.toFixed(2)}%
                    </div>
                    <div className="text-[10px] font-sans text-[#5A6270] dark:text-[#8E96A4] mt-0.5">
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
