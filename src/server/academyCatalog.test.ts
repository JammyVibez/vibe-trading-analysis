import assert from "node:assert/strict";
import test from "node:test";
import {
  ACADEMY_CATALOG,
  allCatalogVideoIds,
  countCatalog,
  validateCatalog,
} from "./academyCatalog/index.js";
import { youtubeUrlFor } from "./academyCatalog/types.js";
import { seedAcademyCatalog, verifySeededCatalog } from "./academySeeder.js";

test("the shipped catalogue passes structural validation", () => {
  assert.deepEqual(validateCatalog(), []);
});

test("the catalogue covers a full beginner path", () => {
  const counts = countCatalog();
  assert.ok(counts.courses >= 8, `expected at least 8 courses, got ${counts.courses}`);
  assert.ok(counts.lessons >= 80, `expected at least 80 lessons, got ${counts.lessons}`);
  assert.ok(counts.videos >= 35, `expected at least 35 videos, got ${counts.videos}`);
  assert.ok(counts.totalMinutes >= 600, `expected at least 600 minutes, got ${counts.totalMinutes}`);
});

test("every category offered by the Academy UI has at least one course", () => {
  const categories = new Set(ACADEMY_CATALOG.map((c) => c.category));
  for (const required of [
    "Trading Basics",
    "ICT Concepts",
    "Risk Management",
    "Market Structure",
    "Psychology",
    "Crypto & Forex",
  ]) {
    assert.ok(categories.has(required as never), `no course in category ${required}`);
  }
});

test("every lesson carries real teaching content, not a placeholder", () => {
  for (const course of ACADEMY_CATALOG) {
    for (const mod of course.modules) {
      for (const item of mod.lessons) {
        assert.ok(item.contentMarkdown.length > 400, `${item.id} body is too short`);
        assert.ok(/^##\s/m.test(item.contentMarkdown), `${item.id} has no section headings`);
        assert.ok(
          !/coming soon|lorem ipsum|TODO/i.test(item.contentMarkdown),
          `${item.id} contains placeholder text`
        );
      }
    }
  }
});

test("video references are well-formed YouTube ids with attribution", () => {
  const ids = allCatalogVideoIds();
  assert.ok(ids.length > 0);
  for (const course of ACADEMY_CATALOG) {
    const seen = new Set<string>();
    for (const mod of course.modules) {
      for (const item of mod.lessons) {
        if (!item.video) continue;
        assert.match(item.video.id, /^[A-Za-z0-9_-]{11}$/);
        assert.ok(!seen.has(item.video.id), `${item.id} repeats a video inside the same course`);
        seen.add(item.video.id);
        assert.equal(youtubeUrlFor(item.video.id), `https://www.youtube.com/watch?v=${item.video.id}`);
      }
    }
  }
});

test("premium courses offer free preview lessons", () => {
  for (const course of ACADEMY_CATALOG) {
    if (course.accessTier !== "premium") continue;
    const previews = course.modules.flatMap((m) => m.lessons).filter((l) => l.isFreePreview);
    assert.ok(previews.length >= 1, `${course.id} has no free preview`);
  }
});

test("seeding is idempotent and matches the catalogue", async () => {
  const first = await seedAcademyCatalog({ flushTimeoutMs: 1 });
  const counts = countCatalog();
  assert.equal(first.courses, counts.courses);
  assert.equal(first.lessons, counts.lessons);
  assert.equal(first.videos, counts.videos);

  const second = await seedAcademyCatalog({ flushTimeoutMs: 1 });
  assert.equal(second.courses, counts.courses, "a second seed must not add courses");
  assert.equal(second.modules, counts.modules, "a second seed must not add modules");
  assert.equal(second.lessons, counts.lessons, "a second seed must not add lessons");
  assert.equal(second.createdCourses, 0);

  const verified = verifySeededCatalog();
  assert.deepEqual(verified.missing, []);
  assert.equal(verified.courses, counts.courses);
  assert.equal(verified.lessons, counts.lessons);
});

test("a rejected course id cannot silently create a record", async () => {
  const { upsertAcademyCourse } = await import("./platformStore.js");
  const { resolveSeedActor } = await import("./academySeeder.js");
  const staff = resolveSeedActor();
  assert.throws(
    () =>
      upsertAcademyCourse(staff, {
        id: "not-a-seeded-namespace",
        title: "Ghost course",
        category: "Trading Basics",
        level: "Beginner",
        accessTier: "free",
        description: "should never exist",
      }),
    /Course not found/
  );
});

test("a free student sees the free courses and only the premium previews", async () => {
  const { registerUser } = await import("./journalStore.js");
  const { getCourseDetailForUser, listCoursesForUser } = await import("./platformStore.js");
  const stamp = Date.now();
  process.env.DPX_ADMIN_EMAILS = "";
  const { user } = registerUser({
    email: `academy_student_${stamp}@dpx.test`,
    password: "test-password-9",
    displayName: "Academy Student",
  });

  const visible = listCoursesForUser(user, false);
  assert.ok(visible.some((c) => c.id === "crs_start_here"), "free course must be visible");
  const premium = visible.filter((c) => c.accessTier === "premium");
  assert.ok(premium.length > 0, "premium courses should be shown as an upsell");
  assert.ok(premium.every((c) => c.locked), "premium courses must be locked for a free student");
  assert.ok(
    visible.filter((c) => c.accessTier === "free").every((c) => !c.locked),
    "free courses must never be locked"
  );

  const ict = getCourseDetailForUser(user, "crs_ict");
  const unlocked = ict.lessons.filter((l) => !l.locked);
  assert.ok(unlocked.length >= 1, "premium course must expose its free preview");
  assert.ok(
    unlocked.every((l) => l.isFreePreview),
    "a free student must not unlock non-preview lessons"
  );

  const foundations = getCourseDetailForUser(user, "crs_start_here");
  assert.equal(
    foundations.lessons.filter((l) => l.locked).length,
    0,
    "free courses must be fully unlocked"
  );
});
