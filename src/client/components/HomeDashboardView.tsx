import React, { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  BookOpen,
  Calendar,
  CalendarPlus,
  Compass,
  Crown,
  GraduationCap,
  Heart,
  MessageCircle,
  Settings,
  Sparkles,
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
import { DpxLogo } from "./DpxLogo";
import { MemberProfileModal } from "./MemberProfileModal";
import { RoleBadge } from "./RoleBadge";
import { StoriesBarAndViewer } from "./StoriesBarAndViewer";

interface HomeDashboardViewProps {
  user: UserProfile;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onNavigate: (tab: PlatformViewTab, context?: { spaceId?: string; courseId?: string; threadId?: string }) => void;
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
  const [profileModalMemberId, setProfileModalMemberId] = useState<string | null>(null);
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

  const primaryMentor = team.find((m) => m.teamCategory === "CEO" || m.teamCategory === "Instructor") || team[0];
  const mentorDeskTitle = primaryMentor?.teamCategory === "CEO" ? "CEO" : "DPX Mentorship";

  const getClassHostLabel = (cls: UpcomingClassItem): string => {
    const matched = team.find(
      (m) =>
        m.id === cls.instructorId ||
        m.displayName.toLowerCase() === cls.instructorName.toLowerCase()
    );
    if (matched?.teamCategory === "CEO" || matched?.role === "ceo") return "CEO";
    return "DPX Mentorship";
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 lg:pb-6">
      {/* Top Alert CTA Banner */}
      {!alertBannerDismissed && (
        <div className="rounded-2xl border border-[#17C6B8]/30 bg-gradient-to-r from-[#17C6B8]/10 via-white to-[#D6A63D]/10 dark:from-[#0C1D1B] dark:via-[#0E1014] dark:to-[#18140B] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#17C6B8]/25 to-[#20B879]/20 border border-[#17C6B8]/30 text-[#17C6B8] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-[#0D1016] dark:text-white truncate">
                Don&apos;t miss the next trade
              </div>
              <div className="text-[11px] sm:text-xs text-[#5C6472] dark:text-[#9CA3AF] truncate">
                Turn on alerts to get every signal and live update the second it drops
                {unreadNotifications > 0 ? ` (${unreadNotifications} unread)` : ""}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenNotifications}
              className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#17C6B8] hover:opacity-90 text-black text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Turn on
            </button>
            <button
              type="button"
              onClick={() => setAlertBannerDismissed(true)}
              className="p-1.5 rounded-lg text-[#5C6472] dark:text-[#8B93A1] hover:text-white cursor-pointer"
              aria-label="Dismiss alert banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Home Brand + Greeting Header (Single notification bell remains only in global top bar) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="hidden sm:block shrink-0 pr-3 border-r border-[#E3E7EE] dark:border-[#20242C]">
            <DpxLogo size="md" showSubtitle subtitle="Trading · Learning · Growth" />
          </div>
          <div className="sm:hidden shrink-0">
            <DpxLogo size="md" compact />
          </div>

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
                className="w-11 h-11 rounded-full object-cover border border-[#20242C] shrink-0"
              />
            ) : (
              <div
                className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-black shrink-0"
                style={{ backgroundColor: user.avatarColor || "#17C6B8" }}
              >
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-lg sm:text-xl font-display font-bold text-[#0D1016] dark:text-white truncate group-hover:text-[#17C6B8] transition">
                  Hi, {firstName}
                </h1>
                <RoleBadge
                  role={user.role}
                  membershipTier={user.membershipTier}
                  premiumExpiresAt={user.premiumExpiresAt}
                />
              </div>
              <p className="text-[11px] font-mono tabular-nums text-[#5C6472] dark:text-[#8B93A1]">
                {(user.xpPoints || 0).toLocaleString()} XP · {user.streakDays || 1}d streak
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            aria-label="Profile and settings"
            className="min-h-[42px] px-3.5 inline-flex items-center justify-center gap-2 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-xs font-semibold text-[#0D1016] dark:text-white hover:border-[#17C6B8] transition cursor-pointer"
          >
            <Settings className="w-4.5 h-4.5 text-[#17C6B8]" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* Instagram-style Stories Strip */}
      <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0C0E13] px-4 py-3.5">
        <StoriesBarAndViewer
          currentUser={user}
          onOpenMemberProfile={(id) => setProfileModalMemberId(id)}
          onNavigateToDm={(threadId) => onNavigate("team_dm", { threadId })}
        />
      </div>

      {/* Announcements Banner if present */}
      {announcements.length > 0 && (
        <div className="rounded-2xl border border-[#17C6B8]/35 bg-[#17C6B8]/10 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#0B847A] dark:text-[#17C6B8]">
              {announcements[0].tag} · {announcements[0].createdByName}
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#0D1016] dark:text-white truncate">
              {announcements[0].title}
            </div>
          </div>
          {announcements[0].ctaLabel && announcements[0].ctaTab && (
            <button
              type="button"
              onClick={() => onNavigate(announcements[0].ctaTab as PlatformViewTab)}
              className="min-h-[34px] px-3.5 rounded-xl bg-[#17C6B8] text-black text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {announcements[0].ctaLabel}
            </button>
          )}
        </div>
      )}

      {/* NEXT CLASS Showcase Card + Membership CTA on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {!nextClassDismissed && (
          <div className="lg:col-span-7 rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-gradient-to-b dark:from-[#1B1E24] dark:to-[#0C0E12] p-5 space-y-4 relative overflow-hidden">
            <button
              type="button"
              onClick={() => setNextClassDismissed(true)}
              className="text-neutral-500 hover:text-neutral-300 cursor-pointer"
              aria-label="Hide next class card"
            >
              <X className="w-4 h-4" />
            </button>

            {nextClass ? (
              <>
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-full bg-[#17C6B8]/15 border border-[#17C6B8]/40 text-[#17C6B8] flex items-center justify-center shrink-0">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 text-[#0B847A] dark:text-[#17C6B8] uppercase tracking-wider">
                        <Calendar className="w-3 h-3" />
                        NEXT CLASS
                      </span>
                      <span className="text-[#5C6472] dark:text-[#8B93A1]">
                        {new Date(nextClass.scheduledAt).toLocaleString([], {
                          weekday: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white truncate mt-0.5">
                      {nextClass.title}
                    </h2>
                    <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] truncate">
                      with {getClassHostLabel(nextClass)} · {nextClass.durationMinutes} min
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleToggleReminder(nextClass.id)}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                      nextClass.reminded
                        ? "bg-[#17C6B8]/15 text-[#17C6B8] border border-[#17C6B8]/40"
                        : "bg-[#17C6B8] hover:opacity-90 text-black"
                    }`}
                  >
                    <CalendarPlus className="w-4.5 h-4.5" />
                    {nextClass.reminded ? "Reminder Set" : "Remind me"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedClass(nextClass)}
                    aria-label="Add to calendar"
                    className="min-h-[44px] min-w-[44px] rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#161920] inline-flex items-center justify-center text-[#0D1016] dark:text-white cursor-pointer"
                  >
                    <CalendarPlus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedClass(nextClass)}
                    className="min-h-[44px] px-4 rounded-2xl text-xs font-semibold text-[#5C6472] dark:text-[#9CA3AF] hover:text-white cursor-pointer"
                  >
                    Details
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#17C6B8]">
                    DPX Academy Sessions
                  </div>
                  <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white mt-0.5">
                    Self-paced courses &amp; upcoming live workshops
                  </h2>
                  <p className="text-xs text-[#5C6472] dark:text-[#8B93A1] mt-1">
                    {courses.length} structured courses ready in Academy.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("academy")}
                  className="min-h-[44px] px-5 rounded-2xl bg-[#17C6B8] text-black text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Academy
                </button>
              </div>
            )}
          </div>
        )}

        {/* DPX Membership Card */}
        <div
          className={`${
            nextClassDismissed ? "lg:col-span-12" : "lg:col-span-5"
          } rounded-3xl border border-[#17C6B8]/35 bg-gradient-to-br from-[#081A18] via-[#0B0D10] to-[#000000] text-white p-5 flex flex-col justify-between gap-4`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#17C6B8]">
                <Crown className="w-3.5 h-3.5" />
                {isPremium ? "DPX Premium Active" : "DPX Membership"}
              </div>
              <h2 className="text-lg font-display font-bold leading-snug">
                {isPremium
                  ? "All Premium signals, courses & VIP lounges unlocked."
                  : "Unlock Premium Signals & All Academy Courses."}
              </h2>
              <p className="text-xs text-[#8B93A1]">
                {isPremium
                  ? user.premiumExpiresAt
                    ? `Active through ${new Date(user.premiumExpiresAt).toLocaleDateString()}`
                    : "Unlimited educational access active."
                  : "₦5,000 / month via Paystack · Instant activation"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("membership")}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#17C6B8] hover:opacity-90 text-black text-xs sm:text-sm font-bold cursor-pointer"
          >
            {isPremium ? "Manage Membership" : "Upgrade to Premium · ₦5,000"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Recent Success Stories Preview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white">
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
                className="h-28 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014]"
              />
            ))}
          </div>
        ) : recentStories.length === 0 ? (
          <button
            type="button"
            onClick={() => onNavigate("stream")}
            className="w-full rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-5 flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[#17C6B8] transition"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#1D9BF0]/15 text-[#1D9BF0] flex items-center justify-center">
                <Trophy className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#0D1016] dark:text-white">
                  Explore DPX Success Stories
                </div>
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                  Verified member wins, payout milestones &amp; trade lessons
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#17C6B8]" />
          </button>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {recentStories.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onNavigate("stream")}
                className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] hover:border-[#1D9BF0] p-4 flex flex-col justify-between gap-2.5 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold text-[#0D1016] dark:text-white truncate">
                    {st.userRole === "ceo" ? "CEO" : st.userName}
                  </span>
                  <RoleBadge role={st.userRole} membershipTier={st.userMembershipTier} />
                </div>
                <p className="text-xs text-[#5C6472] dark:text-[#9CA3AF] line-clamp-2 leading-relaxed">
                  {st.text || "Shared a verified trade win screenshot"}
                </p>
                <div className="text-[11px] text-[#1D9BF0] font-semibold">
                  @{st.userHandle} · View story →
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 6-Tile Reference Bento Hub */}
      <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {[
          {
            title: "Signals",
            sub: `${signals.length > 0 ? `${signals.length} active calls` : "Unlock live trade calls"}`,
            icon: BarChart2,
            ringBg:
              "bg-gradient-to-br from-[#17C6B8]/25 to-[#0B847A]/15 text-[#17C6B8] border border-[#17C6B8]/30 shadow-lg shadow-[#17C6B8]/10",
            onClick: () => onNavigate("signals"),
          },
          {
            title: "Newbies Lounge",
            sub: "Learn & ask questions",
            icon: MessageCircle,
            ringBg:
              "bg-gradient-to-br from-[#20B879]/25 to-[#17C6B8]/15 text-[#20B879] border border-[#20B879]/30 shadow-lg shadow-[#20B879]/10",
            onClick: () => onNavigate("community", { spaceId: findSpaceId("new") }),
          },
          {
            title: "Trade with DPX",
            sub: "Community trade chat",
            icon: Heart,
            ringBg:
              "bg-gradient-to-br from-rose-500/20 to-[#D6A63D]/15 text-rose-400 border border-rose-500/25 shadow-lg shadow-rose-500/10",
            onClick: () =>
              onNavigate("community", {
                spaceId: findSpaceId("trade") || findSpaceId("market") || spaces[0]?.id,
              }),
          },
          {
            title: "DPX AI Tutor",
            sub: "Ask ICT & SMC questions",
            icon: Sparkles,
            ringBg:
              "bg-gradient-to-br from-[#D6A63D]/25 to-[#17C6B8]/20 text-[#F4CA64] border border-[#D6A63D]/30 shadow-lg shadow-[#D6A63D]/10",
            onClick: () => onNavigate("dpx_ai"),
          },
          {
            title: "Success Stories",
            sub: "Wins from the community",
            icon: Trophy,
            ringBg:
              "bg-gradient-to-br from-amber-500/25 to-emerald-500/15 text-amber-400 border border-amber-500/30 shadow-lg shadow-amber-500/10",
            onClick: () => onNavigate("stream"),
          },
          {
            title: mentorDeskTitle,
            sub: "1:1 Class & Mentorship",
            icon: Users,
            ringBg:
              "bg-gradient-to-br from-[#17C6B8]/25 to-[#6366F1]/20 text-[#5EEAD4] border border-[#17C6B8]/30 shadow-lg shadow-[#17C6B8]/10",
            onClick: () => onNavigate("team_dm"),
          },
        ].map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.title}
              type="button"
              onClick={tile.onClick}
              className="group min-h-[146px] rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] hover:border-[#17C6B8]/70 p-4 flex flex-col items-center justify-center text-center gap-3 transition cursor-pointer"
            >
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${tile.ringBg}`}
              >
                <Icon className="w-6 h-6 stroke-[2.1]" />
              </div>
              <div>
                <div className="text-sm font-display font-bold text-[#0D1016] dark:text-white">
                  {tile.title}
                </div>
                <div className="text-[11px] text-[#5C6472] dark:text-[#8B93A1] mt-0.5 line-clamp-1">
                  {tile.sub}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Watch your free course now */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white">
            Watch your free course now
          </h2>
          <p className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
            Start structured Academy lessons right away
          </p>
        </div>

        {featuredCourses.length === 0 ? (
          <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-5 text-xs text-[#5C6472] dark:text-[#8B93A1]">
            Courses published by DPX Instructors will appear here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {featuredCourses.slice(0, 3).map((course) => (
              <button
                key={course.id}
                type="button"
                onClick={() => onNavigate("academy", { courseId: course.id })}
                className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] hover:border-[#17C6B8] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#17C6B8]/14 text-[#17C6B8] flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-[#17C6B8] text-black text-[10px] font-bold uppercase">
                        {course.accessTier === "free" ? "FREE" : "PRO"}
                      </span>
                      <span className="text-[11px] text-[#5C6472] dark:text-[#8B93A1]">
                        {course.lessonCount} lessons
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#0D1016] dark:text-white truncate mt-1">
                      {course.title}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-[#17C6B8] tabular-nums shrink-0">
                  {course.progressPct}%
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Live Market Overview Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-white">
            Live Market Overview
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("signals")}
            className="text-xs font-semibold text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Signals Centre
            <Compass className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
          {marketItems.length === 0 ? (
            <div className="col-span-2 lg:col-span-4 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-4 text-xs font-sans text-[#5C6472] dark:text-[#8B93A1]">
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
                  className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] hover:border-[#17C6B8] p-4 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0D1016] dark:text-white">
                      {item.symbol}
                    </div>
                    <div className="text-sm font-bold text-[#0D1016] dark:text-white mt-0.5">
                      ${formatPrice(item.lastPrice)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                        up ? "text-[#169C65] dark:text-[#20B879]" : "text-[#CF444E] dark:text-[#E05C65]"
                      }`}
                    >
                      {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                      {up ? "+" : ""}
                      {item.changePct.toFixed(2)}%
                    </div>
                    <div className="text-[10px] font-sans text-[#5C6472] dark:text-[#8B93A1] mt-0.5">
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
          <div className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#17C6B8]">
                  {selectedClass.category} ·{" "}
                  {selectedClass.accessTier === "premium" ? "Premium" : "Open Class"}
                </div>
                <h3 className="text-lg font-display font-bold text-[#0D1016] dark:text-white mt-0.5">
                  {selectedClass.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClass(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] inline-flex items-center justify-center cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#5C6472] dark:text-[#8B93A1] space-y-1">
              <div>Host: {getClassHostLabel(selectedClass)}</div>
              <div>
                Scheduled: {new Date(selectedClass.scheduledAt).toLocaleString()} (
                {selectedClass.durationMinutes} min)
              </div>
            </div>
            <p className="text-sm text-[#0D1016] dark:text-white leading-relaxed">
              {selectedClass.description || selectedClass.topic}
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleToggleReminder(selectedClass.id)}
                className="flex-1 min-h-[44px] rounded-2xl bg-[#17C6B8] hover:opacity-90 text-black text-xs font-bold cursor-pointer"
              >
                {selectedClass.reminded ? "Remove Reminder" : "Remind Me"}
              </button>
              {selectedClass.joinUrl && (
                <a
                  href={selectedClass.joinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] text-xs font-semibold hover:border-[#17C6B8]"
                >
                  Open Class Link
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      <MemberProfileModal
        memberId={profileModalMemberId}
        currentUserId={user.id}
        currentUserRole={user.role}
        onClose={() => setProfileModalMemberId(null)}
        onSelectMember={(id) => setProfileModalMemberId(id)}
        onMessageMember={(threadId) => onNavigate("team_dm", { threadId })}
      />
    </div>
  );
};
