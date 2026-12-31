import type { CatalogCourse } from "./types.js";
import { startHereCourse } from "./startHere.js";
import { marketStructureCourse } from "./marketStructure.js";
import { riskCourse } from "./risk.js";
import { ictCourse } from "./ict.js";
import { psychologyCourse } from "./psychology.js";
import { scalpingCourse } from "./scalping.js";
import { instrumentsCourse } from "./instruments.js";
import { toolkitCourse } from "./toolkit.js";

/** Order matters: this is the path a beginner is meant to walk. */
export const ACADEMY_CATALOG: CatalogCourse[] = [
  startHereCourse,
  riskCourse,
  marketStructureCourse,
  toolkitCourse,
  psychologyCourse,
  instrumentsCourse,
  scalpingCourse,
  ictCourse,
];

export interface CatalogCounts {
  courses: number;
  modules: number;
  lessons: number;
  videos: number;
  totalMinutes: number;
}

export function countCatalog(courses: CatalogCourse[] = ACADEMY_CATALOG): CatalogCounts {
  let modules = 0;
  let lessons = 0;
  let videos = 0;
  let totalMinutes = 0;
  for (const course of courses) {
    modules += course.modules.length;
    for (const mod of course.modules) {
      lessons += mod.lessons.length;
      for (const item of mod.lessons) {
        totalMinutes += item.durationMinutes;
        if (item.video) videos += 1;
      }
    }
  }
  return { courses: courses.length, modules, lessons, videos, totalMinutes };
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Structural checks that must hold before anything is written to the database.
 * Returns a list of human-readable problems; empty means the catalogue is sound.
 */
export function validateCatalog(courses: CatalogCourse[] = ACADEMY_CATALOG): string[] {
  const problems: string[] = [];
  const courseIds = new Set<string>();
  const moduleIds = new Set<string>();
  const lessonIds = new Set<string>();
  const slugs = new Set<string>();

  for (const course of courses) {
    if (courseIds.has(course.id)) problems.push(`Duplicate course id: ${course.id}`);
    courseIds.add(course.id);
    if (slugs.has(course.slug)) problems.push(`Duplicate course slug: ${course.slug}`);
    slugs.add(course.slug);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(course.slug)) {
      problems.push(`Course slug is not url-safe: ${course.slug}`);
    }
    if (!course.description.trim()) problems.push(`Course ${course.id} has no description`);
    if (course.modules.length === 0) problems.push(`Course ${course.id} has no modules`);
    if (course.xpReward <= 0) problems.push(`Course ${course.id} has no XP reward`);

    let freePreviewCount = 0;
    for (const mod of course.modules) {
      if (moduleIds.has(mod.id)) problems.push(`Duplicate module id: ${mod.id}`);
      moduleIds.add(mod.id);
      if (mod.lessons.length === 0) problems.push(`Module ${mod.id} has no lessons`);
      if (!mod.description.trim()) problems.push(`Module ${mod.id} has no description`);

      for (const item of mod.lessons) {
        if (lessonIds.has(item.id)) problems.push(`Duplicate lesson id: ${item.id}`);
        lessonIds.add(item.id);
        if (!item.title.trim()) problems.push(`Lesson ${item.id} has no title`);
        if (item.summary.trim().length < 20) problems.push(`Lesson ${item.id} summary is too short`);
        if (item.contentMarkdown.trim().length < 400) {
          problems.push(`Lesson ${item.id} body is too short (${item.contentMarkdown.length} chars)`);
        }
        if (item.durationMinutes <= 0) problems.push(`Lesson ${item.id} has no duration`);
        if (item.video && !YOUTUBE_ID.test(item.video.id)) {
          problems.push(`Lesson ${item.id} has an invalid YouTube id: ${item.video.id}`);
        }
        if (item.video && (!item.video.title.trim() || !item.video.channel.trim())) {
          problems.push(`Lesson ${item.id} video is missing attribution`);
        }
        if (item.isFreePreview) freePreviewCount += 1;
      }
    }

    if (course.accessTier === "premium" && freePreviewCount === 0) {
      problems.push(`Premium course ${course.id} has no free preview lesson`);
    }
  }

  return problems;
}

export function allCatalogVideoIds(courses: CatalogCourse[] = ACADEMY_CATALOG): string[] {
  const ids: string[] = [];
  for (const course of courses) {
    for (const mod of course.modules) {
      for (const item of mod.lessons) {
        if (item.video) ids.push(item.video.id);
      }
    }
  }
  return ids;
}
