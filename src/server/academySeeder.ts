import { listAllUsersSanitized, flushConvexWrites, type UserProfile } from "./journalStore.js";
import {
  upsertAcademyCourse,
  upsertAcademyModule,
  upsertAcademyLesson,
  listCoursesForUser,
  getCourseDetailForUser,
} from "./platformStore.js";
import { ACADEMY_CATALOG, countCatalog, validateCatalog } from "./academyCatalog/index.js";
import { youtubeUrlFor, type CatalogCourse } from "./academyCatalog/types.js";

export interface SeedAcademyResult {
  courses: number;
  modules: number;
  lessons: number;
  videos: number;
  totalMinutes: number;
  createdCourses: number;
  updatedCourses: number;
}

export function resolveSeedActor(): UserProfile {
  const staff = listAllUsersSanitized().find((u) => u.role === "super_admin" || u.role === "admin");
  if (staff) return staff;
  const now = new Date().toISOString();
  return {
    id: "usr_dpx_academy",
    email: "academy@dpx.local",
    displayName: "DPX Academy",
    handle: "dpxacademy",
    bio: "Curriculum authoring account.",
    avatarColor: "#0B847A",
    role: "super_admin",
    emailVerified: true,
    onboardingStep: 99,
    learningInterests: [],
    learningGoals: [],
    membershipTier: "free",
    xpPoints: 0,
    streakDays: 0,
    followedUserIds: [],
    remindedClassIds: [],
    notificationSettings: {
      signals: false,
      community: false,
      academy: false,
      directMessages: false,
      announcements: false,
      emailAlerts: false,
    },
    privacySettings: {
      showProfilePublicly: false,
      allowDirectMessages: false,
      showProgressOnLeaderboard: false,
    },
    experienceLevel: "Beginner",
    tradingStyle: "Intraday",
    preferredMarkets: ["Forex"],
    preferredPlatform: "TradingView",
    preferredAnalysisMode: "all_combined",
    defaultRiskPct: 1,
    startingCapitalUsd: 10000,
    accountCurrency: "USD",
    onboardingCompleted: true,
    createdAt: now,
    updatedAt: now,
  };
}

function seedCourse(actor: UserProfile, course: CatalogCourse, position: number): { created: boolean } {
  const alreadyExists = listCoursesForUser(actor, true).some((c) => c.id === course.id);

  upsertAcademyCourse(actor, {
    id: course.id,
    title: course.title,
    category: course.category,
    level: course.level,
    accessTier: course.accessTier,
    description: course.description,
    published: true,
    xpReward: course.xpReward,
    sortOrder: (position + 1) * 10,
  });

  course.modules.forEach((mod, modIndex) => {
    upsertAcademyModule(actor, {
      id: mod.id,
      courseId: course.id,
      title: mod.title,
      description: mod.description,
      orderIndex: modIndex + 1,
    });

    mod.lessons.forEach((item, lessonIndex) => {
      upsertAcademyLesson(actor, {
        id: item.id,
        courseId: course.id,
        moduleId: mod.id,
        title: item.title,
        summary: item.summary,
        contentMarkdown: item.contentMarkdown,
        videoUrl: item.video ? youtubeUrlFor(item.video.id) : undefined,
        durationMinutes: item.durationMinutes,
        orderIndex: lessonIndex + 1,
        isFreePreview: Boolean(item.isFreePreview),
      });
    });
  });

  return { created: !alreadyExists };
}

/**
 * Pushes the shipped catalogue into the platform store, which writes through to
 * Supabase. Safe to re-run: ids are stable, so existing rows are updated in place
 * and no duplicate courses, modules or lessons are created.
 */
export async function seedAcademyCatalog(options?: {
  flushTimeoutMs?: number;
}): Promise<SeedAcademyResult> {
  const problems = validateCatalog();
  if (problems.length > 0) {
    throw new Error(`Academy catalogue is invalid:\n- ${problems.join("\n- ")}`);
  }

  const actor = resolveSeedActor();
  let createdCourses = 0;

  ACADEMY_CATALOG.forEach((course, position) => {
    if (seedCourse(actor, course, position).created) createdCourses += 1;
  });

  await flushConvexWrites(options?.flushTimeoutMs ?? 120_000);

  const counts = countCatalog();
  return {
    ...counts,
    createdCourses,
    updatedCourses: counts.courses - createdCourses,
  };
}

/** Reads the catalogue back out of the store, the way the Academy UI does. */
export function verifySeededCatalog(): { courses: number; lessons: number; missing: string[] } {
  const actor = resolveSeedActor();
  const listed = listCoursesForUser(actor, true);
  const missing: string[] = [];
  let lessons = 0;
  for (const course of ACADEMY_CATALOG) {
    if (!listed.some((c) => c.id === course.id)) {
      missing.push(course.id);
      continue;
    }
    const detail = getCourseDetailForUser(actor, course.id);
    lessons += detail.lessons.length;
    const expected = course.modules.reduce((sum, m) => sum + m.lessons.length, 0);
    if (detail.lessons.length !== expected) {
      missing.push(`${course.id}: expected ${expected} lessons, found ${detail.lessons.length}`);
    }
  }
  return { courses: listed.filter((c) => ACADEMY_CATALOG.some((x) => x.id === c.id)).length, lessons, missing };
}
