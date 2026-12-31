/**
 * Shape of the shipped Academy catalogue.
 *
 * Content lives in the repo (versioned, reviewable) and is pushed into the store
 * by `seedAcademyCatalog`, which makes Supabase the runtime source of truth.
 * Videos are stored as IDs so the seeder can reject anything that is not a real,
 * verified YouTube video.
 */

export type CatalogCategory =
  | "Trading Basics"
  | "ICT Concepts"
  | "Risk Management"
  | "Market Structure"
  | "Psychology"
  | "Crypto & Forex";

export type CatalogLevel = "Beginner" | "Intermediate" | "Advanced";

export interface CatalogVideo {
  /** YouTube video ID, verified against the oEmbed endpoint. */
  id: string;
  title: string;
  channel: string;
}

export interface CatalogLesson {
  id: string;
  title: string;
  summary: string;
  durationMinutes: number;
  contentMarkdown: string;
  video?: CatalogVideo;
  /** Free lessons inside a premium course, so buyers can sample it. */
  isFreePreview?: boolean;
}

export interface CatalogModule {
  id: string;
  title: string;
  description: string;
  lessons: CatalogLesson[];
}

export interface CatalogCourse {
  id: string;
  slug: string;
  title: string;
  category: CatalogCategory;
  level: CatalogLevel;
  accessTier: "free" | "premium";
  description: string;
  xpReward: number;
  modules: CatalogModule[];
}

export const youtubeUrlFor = (videoId: string): string =>
  `https://www.youtube.com/watch?v=${videoId}`;

export function lesson(
  id: string,
  title: string,
  summary: string,
  durationMinutes: number,
  contentMarkdown: string,
  extra?: { video?: CatalogVideo; isFreePreview?: boolean }
): CatalogLesson {
  return {
    id,
    title,
    summary,
    durationMinutes,
    contentMarkdown: contentMarkdown.trim(),
    ...(extra?.video ? { video: extra.video } : {}),
    ...(extra?.isFreePreview ? { isFreePreview: true } : {}),
  };
}

export function module(
  id: string,
  title: string,
  description: string,
  lessons: CatalogLesson[]
): CatalogModule {
  return { id, title, description, lessons };
}
