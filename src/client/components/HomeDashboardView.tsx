import React, { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Calendar,
  Compass,
  Cpu,
  GraduationCap,
  Megaphone,
  MessageSquare,
  Play,
  Settings,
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
  UpcomingClassItem,
  UserProfile,
  WatchlistScanItem,
} from "../types";
import { PremiumCrownArtwork } from "./DpxArtwork";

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
  const [announcements, setAnnouncements] = useState<PlatformAnnouncementView[]>([]);
  const [selectedClass, setSelectedClass] = useState<UpcomingClassItem | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [clsRes, mktRes, crsRes, spcRes, sigRes, vidRes, annRes] = await Promise.allSettled([
        apiRequest<{ classes: UpcomingClassItem[] }>("/api/academy/classes"),
        fetchJsonWithWarmup<{ items?: WatchlistScanItem[] }>("/api/market-scan?category=all&timeframe=4h"),
        apiRequest<{ courses: AcademyCourseSummary[] }>("/api/academy/courses"),
        apiRequest<{ spaces: CommunitySpaceView[] }>("/api/community/spaces"),
        apiRequest<{ signals: PublicSignalView[] }>("/api/signals"),
        apiRequest<{ videos: StreamVideoView[] }>("/api/stream/videos?tab=for_you"),
        apiRequest<{ announcements: PlatformAnnouncementView[] }>("/api/announcements"),
      ]);

      if (clsRes.status === "fulfilled") setClasses(clsRes.value.classes || []);
      if (mktRes.status === "fulfilled" && mktRes.value.ok) {
        setMarketItems((mktRes.value.data.items || []).slice(0, 4));
      }
      if (crsRes.status === "fulfilled") setCourses(crsRes.value.courses || []);
      if (spcRes.status === "fulfilled") setSpaces(spcRes.value.spaces || []);
      if (sigRes.status === "fulfilled") setSignals((sigRes.value.signals || []).slice(0, 3));
      if (vidRes.status === "fulfilled") setVideos((vidRes.value.videos || []).slice(0, 3));
      if (annRes.status === "fulfilled") setAnnouncements((annRes.value.announcements || []).slice(0, 2));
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
      const out = await apiRequest<{ reminded: boolean }>(`/api/academy/classes/${classId}/remind`, "POST");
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

  const initials = (user.displayName || user.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-6">
      {/* Greeting Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-[#D6A63D]/40 shrink-0"
            />
          ) : (
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold text-[#08090B] shrink-0"
              style={{ backgroundColor: user.avatarColor || "#D6A63D" }}
            >
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] truncate">
              Hello, {user.displayName.split(" ")[0] || user.displayName}
            </h1>
            <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#9299A3]">
              Keep learning. Keep improving. · {(user.xpPoints || 0).toLocaleString()} XP
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Open notifications"
            className="relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] text-[#0D1016] dark:text-[#F5F5F5] hover:border-[#D6A63D] transition cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D6A63D] text-[#08090B] text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            aria-label="Profile and settings"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] text-[#0D1016] dark:text-[#F5F5F5] hover:border-[#D6A63D] transition cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Announcements Banner */}
      {announcements.length > 0 && (
        <div className="rounded-2xl border border-[#D6A63D]/40 bg-[#D6A63D]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#D6A63D] text-[#08090B] flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">
                {announcements[0].tag} · {announcements[0].createdByName}
              </div>
              <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                {announcements[0].title}
              </div>
              <p className="text-xs text-[#5C6472] dark:text-[#9299A3] mt-0.5 line-clamp-2">
                {announcements[0].body}
              </p>
            </div>
          </div>
          {announcements[0].ctaLabel && announcements[0].ctaTab && (
            <button
              type="button"
              onClick={() => onNavigate(announcements[0].ctaTab as PlatformViewTab)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D6A63D] text-[#08090B] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {announcements[0].ctaLabel}
            </button>
          )}
        </div>
      )}

      {/* Hero Premium Card + 4 Quick Tiles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 rounded-2xl border border-[#D6A63D]/35 bg-gradient-to-br from-[#15181D] via-[#111317] to-[#1D1810] text-[#F5F5F5] p-5 sm:p-6 flex items-center justify-between gap-4">
          <div className="space-y-3 min-w-0">
            <div className="text-xs font-semibold text-[#D6A63D]">
              {isPremium ? "DPX Premium Active" : "DPX Membership"}
            </div>
            <h2 className="text-xl sm:text-2xl font-display font-bold leading-snug text-balance">
              {isPremium
                ? "Full access unlocked across signals, Academy, and VIP community."
                : "DPX Premium — Unlock full signals, courses, and mentor access."}
            </h2>
            <p className="text-xs sm:text-sm text-[#9299A3] max-w-md">
              {isPremium && user.premiumExpiresAt
                ? `Active through ${new Date(user.premiumExpiresAt).toLocaleDateString()}`
                : isPremium
                  ? "All educational resources, signal details, and community lounges are open."
                  : "₦5,000 / month via Paystack · Instant activation on verification."}
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onNavigate("membership")}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                {isPremium ? "Manage Membership" : "Upgrade Now"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="hidden sm:flex shrink-0 items-center justify-center">
            <PremiumCrownArtwork size="lg" />
          </div>
        </div>

        {/* 4 Quick Access Tiles */}
        <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3">
          {[
            {
              id: "signals" as const,
              label: "Signals",
              sub: `${signals.length} recent`,
              icon: Compass,
              accent: "text-[#C69122] dark:text-[#D6A63D]",
            },
            {
              id: "academy" as const,
              label: "Academy",
              sub: `${courses.length} courses`,
              icon: GraduationCap,
              accent: "text-[#0E9F93] dark:text-[#17C6B8]",
            },
            {
              id: "community" as const,
              label: "Community",
              sub: `${spaces.length} spaces`,
              icon: MessageSquare,
              accent: "text-[#C69122] dark:text-[#D6A63D]",
            },
            {
              id: "dpx_ai" as const,
              label: "DPX AI",
              sub: "Study tutor",
              icon: Cpu,
              accent: "text-[#0E9F93] dark:text-[#17C6B8]",
            },
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => onNavigate(tile.id)}
                className="min-h-[96px] rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] hover:border-[#D6A63D] p-4 flex flex-col items-start justify-between text-left transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-[#F8F9FB] dark:bg-[#1C2026] flex items-center justify-center">
                  <Icon className={`w-4 h-4 ${tile.accent}`} />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                    {tile.label}
                  </div>
                  <div className="text-[11px] text-[#5C6472] dark:text-[#9299A3]">{tile.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Upcoming Classes & Live Market Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upcoming Classes */}
        <section className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
              Upcoming Classes
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("academy")}
              className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              See all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading && classes.length === 0 ? (
            <div className="h-28 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] animate-pulse" />
          ) : classes.length === 0 ? (
            <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-5 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                  No upcoming live classes scheduled yet
                </div>
                <p className="text-xs text-[#5C6472] dark:text-[#9299A3] mt-1">
                  Explore DPX Academy self-paced courses or check Announcements for the next live session.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("academy")}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] text-xs font-semibold whitespace-nowrap shrink-0 hover:border-[#D6A63D] cursor-pointer"
              >
                Open Academy
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {classes.slice(0, 3).map((cls) => (
                <div
                  key={cls.id}
                  className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedClass(cls)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#D6A63D]/14 text-[#C69122] dark:text-[#D6A63D] flex items-center justify-center shrink-0">
                      <Calendar className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                        {cls.title}
                      </div>
                      <div className="text-xs text-[#5C6472] dark:text-[#9299A3] truncate">
                        {new Date(cls.scheduledAt).toLocaleString()} · {cls.instructorName}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleReminder(cls.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                      cls.reminded
                        ? "bg-[#17C6B8]/15 text-[#0E9F93] dark:text-[#17C6B8] border border-[#17C6B8]/40"
                        : "bg-[#D6A63D] text-[#08090B] hover:bg-[#E2B54E]"
                    }`}
                  >
                    {cls.reminded ? "Reminded" : "Remind Me"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live Market Overview */}
        <section className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
              Market Overview
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("signals")}
              className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Signals Centre
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono tabular-nums">
            {marketItems.length === 0 ? (
              <div className="sm:col-span-2 rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-5 text-xs font-sans text-[#5C6472] dark:text-[#9299A3]">
                Live market feeds are loading. Visit Signals Centre for active trade setups.
              </div>
            ) : (
              marketItems.map((item) => {
                const up = item.changePct >= 0;
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => onNavigate("signals")}
                    className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] hover:border-[#D6A63D] p-4 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                        {item.symbol}
                      </div>
                      <div className="text-sm font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-1">
                        ${formatPrice(item.lastPrice)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                          up ? "text-[#169C65] dark:text-[#20B879]" : "text-[#CF444E] dark:text-[#E05C65]"
                        }`}
                      >
                        {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                        {up ? "+" : ""}
                        {item.changePct.toFixed(2)}%
                      </div>
                      <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#9299A3] mt-0.5">
                        {item.quantBias}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Featured Courses, Spaces & Stream Highlights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
              Featured Courses
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("academy")}
              className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D] cursor-pointer"
            >
              View all
            </button>
          </div>
          {courses.length === 0 ? (
            <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-5 text-xs text-[#5C6472] dark:text-[#9299A3]">
              Courses published by DPX Instructors will appear here.
            </div>
          ) : (
            <div className="space-y-2.5">
              {courses.slice(0, 3).map((course) => (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => onNavigate("academy", { courseId: course.id })}
                  className="w-full rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] hover:border-[#D6A63D] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#17C6B8]/12 text-[#0E9F93] dark:text-[#17C6B8] flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                        {course.title}
                      </div>
                      <div className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                        {course.category} · {course.lessonCount} lessons
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#C69122] dark:text-[#D6A63D] tabular-nums shrink-0">
                    {course.progressPct}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
              Community Spaces
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("community")}
              className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D] cursor-pointer"
            >
              Open spaces
            </button>
          </div>
          <div className="space-y-2.5">
            {spaces.slice(0, 3).map((spc) => (
              <button
                key={spc.id}
                type="button"
                onClick={() => onNavigate("community", { spaceId: spc.id })}
                className="w-full rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] hover:border-[#D6A63D] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#D6A63D]/12 text-[#C69122] dark:text-[#D6A63D] flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                      {spc.name}
                    </div>
                    <div className="text-xs text-[#5C6472] dark:text-[#9299A3] truncate">
                      {spc.lastMessagePreview || spc.description}
                    </div>
                  </div>
                </div>
                {spc.unreadCount > 0 && (
                  <span className="text-xs font-mono font-bold text-[#C69122] dark:text-[#D6A63D] tabular-nums shrink-0">
                    {spc.unreadCount} new
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
              DPX Stream Highlights
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("stream")}
              className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D] cursor-pointer"
            >
              Watch feed
            </button>
          </div>
          {videos.length === 0 ? (
            <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] p-5 text-xs text-[#5C6472] dark:text-[#9299A3]">
              Short educational video breakdowns published by DPX Instructors will appear here.
            </div>
          ) : (
            <div className="space-y-2.5">
              {videos.map((vid) => (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => onNavigate("stream")}
                  className="w-full rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] hover:border-[#D6A63D] p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#17C6B8]/12 text-[#0E9F93] dark:text-[#17C6B8] flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate">
                        {vid.title}
                      </div>
                      <div className="text-xs text-[#5C6472] dark:text-[#9299A3]">
                        {vid.creatorName} · {vid.category}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Upcoming Class Modal */}
      {selectedClass && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">
                  {selectedClass.category} · {selectedClass.accessTier === "premium" ? "Premium" : "Open Class"}
                </div>
                <h3 className="text-lg font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5">
                  {selectedClass.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClass(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl border border-[#E3E7EE] dark:border-[#292D34] inline-flex items-center justify-center cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#5C6472] dark:text-[#9299A3] space-y-1">
              <div>Host: {selectedClass.instructorName}</div>
              <div>
                Scheduled: {new Date(selectedClass.scheduledAt).toLocaleString()} ({selectedClass.durationMinutes} min)
              </div>
            </div>
            <p className="text-sm text-[#0D1016] dark:text-[#F5F5F5] leading-relaxed">
              {selectedClass.description || selectedClass.topic}
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleToggleReminder(selectedClass.id)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-xs font-semibold cursor-pointer"
              >
                {selectedClass.reminded ? "Remove Reminder" : "Remind Me"}
              </button>
              {selectedClass.joinUrl && (
                <a
                  href={selectedClass.joinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl border border-[#E3E7EE] dark:border-[#292D34] text-xs font-semibold hover:border-[#17C6B8]"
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
