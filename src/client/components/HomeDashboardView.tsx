import React, { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  Bell,
  BookOpen,
  Calendar,
  CalendarPlus,
  Compass,
  Crown,
  GraduationCap,
  Heart,
  MessageCircle,
  Play,
  Plus,
  Settings,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { apiRequest, fetchJsonWithWarmup, isClientPremium } from "../apiClient";
import {
  AcademyCourseSummary,
  CommunitySpaceView,
  PlatformAnnouncementView,
  PlatformViewTab,
  PublicSignalView,
  StreamVideoView,
  TeamContactMember,
  UpcomingClassItem,
  UserProfile,
  WatchlistScanItem,
} from "../types";

interface HomeDashboardViewProps {
  user: UserProfile;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onNavigate: (tab: PlatformViewTab, context?: { spaceId?: string; courseId?: string }) => void;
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
  const [videos, setVideos] = useState<StreamVideoView[]>([]);
  const [team, setTeam] = useState<TeamContactMember[]>([]);
  const [announcements, setAnnouncements] = useState<PlatformAnnouncementView[]>([]);
  const [selectedClass, setSelectedClass] = useState<UpcomingClassItem | null>(null);
  const [alertBannerDismissed, setAlertBannerDismissed] = useState(false);
  const [nextClassDismissed, setNextClassDismissed] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [clsRes, mktRes, crsRes, spcRes, sigRes, vidRes, annRes, teamRes] =
        await Promise.allSettled([
          apiRequest<{ classes: UpcomingClassItem[] }>("/api/academy/classes"),
          fetchJsonWithWarmup<{ items?: WatchlistScanItem[] }>(
            "/api/market-scan?category=all&timeframe=4h"
          ),
          apiRequest<{ courses: AcademyCourseSummary[] }>("/api/academy/courses"),
          apiRequest<{ spaces: CommunitySpaceView[] }>("/api/community/spaces"),
          apiRequest<{ signals: PublicSignalView[] }>("/api/signals"),
          apiRequest<{ videos: StreamVideoView[] }>("/api/stream/videos?tab=for_you"),
          apiRequest<{ announcements: PlatformAnnouncementView[] }>("/api/announcements"),
          apiRequest<{ team: TeamContactMember[] }>("/api/team"),
        ]);

      if (clsRes.status === "fulfilled") setClasses(clsRes.value.classes || []);
      if (mktRes.status === "fulfilled" && mktRes.value.ok) {
        setMarketItems((mktRes.value.data.items || []).slice(0, 4));
      }
      if (crsRes.status === "fulfilled") setCourses(crsRes.value.courses || []);
      if (spcRes.status === "fulfilled") setSpaces(spcRes.value.spaces || []);
      if (sigRes.status === "fulfilled") setSignals((sigRes.value.signals || []).slice(0, 3));
      if (vidRes.status === "fulfilled") setVideos((vidRes.value.videos || []).slice(0, 4));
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

  const primaryMentor = team.find((m) => m.teamCategory === "Instructor" || m.teamCategory === "CEO") || team[0];

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 lg:pb-6">
      {/* Top Alert CTA Banner (matching reference screenshot) */}
      {!alertBannerDismissed && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-50/90 dark:bg-[#190C0E] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-[#0D1016] dark:text-white truncate">
                Don&apos;t miss the next trade
              </div>
              <div className="text-[11px] sm:text-xs text-[#5C6472] dark:text-[#9CA3AF] truncate">
                Turn on alerts to get every signal and live update the second it drops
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

      {/* Hi, {FirstName} Header */}
      <div className="flex items-center justify-between gap-3">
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
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#0D1016] dark:text-white truncate group-hover:text-[#17C6B8] transition">
              Hi, {firstName}
            </h1>
            <p className="text-[11px] font-mono tabular-nums text-[#5C6472] dark:text-[#8B93A1]">
              {(user.xpPoints || 0).toLocaleString()} XP · {user.streakDays || 1}d streak
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Open notifications"
            className="relative min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-[#0D1016] dark:text-white hover:border-[#17C6B8] transition cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            aria-label="Profile and settings"
            className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-full border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] text-[#0D1016] dark:text-white hover:border-[#17C6B8] transition cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Active Stories / Mentors Strip */}
      <div className="flex items-center gap-4 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onNavigate("stream")}
          className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
        >
          <div className="w-14 h-14 rounded-full border-2 border-dashed border-[#5C6472]/50 dark:border-[#2E3440] bg-white dark:bg-[#0E1014] flex items-center justify-center text-[#0D1016] dark:text-white group-hover:border-[#17C6B8] transition">
            <Plus className="w-5 h-5" />
          </div>
          <span className="text-[11px] font-medium text-[#5C6472] dark:text-[#8B93A1]">Post</span>
        </button>

        {team.slice(0, 6).map((member) => (
          <button
            key={member.id}
            type="button"
            onClick={() => onNavigate("team_dm")}
            className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
          >
            <div className="p-0.5 rounded-full bg-gradient-to-tr from-[#17C6B8] to-[#20B879]">
              <div className="p-0.5 rounded-full bg-[#F8F9FB] dark:bg-black">
                {member.avatarUrl ? (
                  <img
                    src={member.avatarUrl}
                    alt={member.displayName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover"
                  />
                ) : (
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center text-xs font-bold text-black"
                    style={{ backgroundColor: member.avatarColor || "#17C6B8" }}
                  >
                    {member.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#0D1016] dark:text-neutral-200 max-w-[66px] truncate">
              @{member.displayName.split(" ")[0]}
            </span>
          </button>
        ))}

        {spaces.slice(0, Math.max(0, 4 - team.length)).map((spc) => (
          <button
            key={spc.id}
            type="button"
            onClick={() => onNavigate("community", { spaceId: spc.id })}
            className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <div className="p-0.5 rounded-full bg-gradient-to-tr from-[#17C6B8] to-[#17C6B8]">
              <div className="p-0.5 rounded-full bg-[#F8F9FB] dark:bg-black">
                <div className="w-12 h-12 rounded-full bg-[#0E1014] text-[#17C6B8] flex items-center justify-center text-xs font-display font-bold">
                  {spc.name.slice(0, 2).toUpperCase()}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#5C6472] dark:text-[#8B93A1] max-w-[66px] truncate">
              {spc.name.split(" ")[0]}
            </span>
          </button>
        ))}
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
                      with {nextClass.instructorName} · {nextClass.durationMinutes} min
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
                    <Bell className="w-4 h-4" />
                    {nextClass.reminded ? "Reminded" : "Remind me"}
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

      {/* Trending on Stream Horizontal Vertical-Card Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-white">
            Trending on Stream
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("stream")}
            className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            See all
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading && videos.length === 0 ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="aspect-[3/4] rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014]"
              />
            ))}
          </div>
        ) : videos.length === 0 ? (
          <button
            type="button"
            onClick={() => onNavigate("stream")}
            className="w-full rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] p-5 flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[#17C6B8] transition"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#17C6B8]/15 text-[#17C6B8] flex items-center justify-center">
                <Play className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#0D1016] dark:text-white">
                  Explore DPX Stream &amp; Success Stories
                </div>
                <div className="text-xs text-[#5C6472] dark:text-[#8B93A1]">
                  Short educational clips and verified member wins
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#17C6B8]" />
          </button>
        ) : (
          <div className="flex sm:grid sm:grid-cols-4 gap-3 overflow-x-auto pb-1">
            {videos.map((vid) => (
              <button
                key={vid.id}
                type="button"
                onClick={() => onNavigate("stream")}
                className="min-w-[140px] w-[42vw] sm:w-auto aspect-[3/4] rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#0E1014] overflow-hidden relative text-left shrink-0 cursor-pointer group"
              >
                {vid.thumbnailUrl ? (
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#0F2422] via-[#0B0E14] to-[#081515] flex items-center justify-center">
                    <Play className="w-8 h-8 text-[#17C6B8]" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                <div className="absolute bottom-2.5 inset-x-2.5 space-y-0.5">
                  <div className="text-[10px] font-semibold text-[#17C6B8] uppercase">
                    {vid.category}
                  </div>
                  <div className="text-xs font-bold text-white line-clamp-2 leading-tight">
                    {vid.title}
                  </div>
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
            ringBg: "bg-[#17C6B8]/15 text-[#17C6B8]",
            onClick: () => onNavigate("signals"),
          },
          {
            title: "Newbies Lounge",
            sub: "Learn & ask questions",
            icon: MessageCircle,
            ringBg: "bg-[#17C6B8]/15 text-[#17C6B8]",
            onClick: () => onNavigate("community", { spaceId: findSpaceId("new") }),
          },
          {
            title: "Trade with DPX",
            sub: "Community trade chat",
            icon: Heart,
            ringBg: "bg-[#17C6B8]/15 text-[#17C6B8]",
            onClick: () =>
              onNavigate("community", {
                spaceId: findSpaceId("trade") || findSpaceId("market") || spaces[0]?.id,
              }),
          },
          {
            title: "DPX AI Tutor",
            sub: "Ask ICT & SMC questions",
            icon: Sparkles,
            ringBg: "bg-[#17C6B8]/15 text-[#17C6B8]",
            onClick: () => onNavigate("dpx_ai"),
          },
          {
            title: "Success Stories",
            sub: "Wins from the community",
            icon: Trophy,
            ringBg: "bg-[#17C6B8]/15 text-[#17C6B8]",
            onClick: () => onNavigate("stream"),
          },
          {
            title: primaryMentor ? primaryMentor.displayName.split(" ")[0] : "DPX Mentorship",
            sub: "1:1 Team & Support",
            icon: Users,
            avatarUrl: primaryMentor?.avatarUrl,
            ringBg: "bg-[#17C6B8]/15 text-[#17C6B8]",
            onClick: () => onNavigate("team_dm"),
          },
        ].map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.title}
              type="button"
              onClick={tile.onClick}
              className="min-h-[144px] rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-white dark:bg-[#0E1014] hover:border-[#17C6B8]/70 p-4 flex flex-col items-center justify-center text-center gap-2.5 transition cursor-pointer"
            >
              {tile.avatarUrl ? (
                <img
                  src={tile.avatarUrl}
                  alt={tile.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover border border-[#20242C]"
                />
              ) : (
                <div className={`w-12 h-12 rounded-full flex items-center justify-center ${tile.ringBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
              )}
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
              <div>Host: {selectedClass.instructorName}</div>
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
    </div>
  );
};
