/**
 * Pushes the shipped Academy catalogue into Supabase (and the local store).
 *
 *   npm run seed:academy            # write through to Supabase
 *   DPX_DISABLE_REMOTE=1 npm run seed:academy   # local store only
 */
import "dotenv/config";
import { seedAcademyCatalog, verifySeededCatalog } from "../src/server/academySeeder.js";
import { countCatalog } from "../src/server/academyCatalog/index.js";
import { getSupabaseConfig } from "../src/server/supabaseClient.js";

async function main(): Promise<void> {
  const counts = countCatalog();
  console.log(
    `Catalogue: ${counts.courses} courses, ${counts.modules} modules, ${counts.lessons} lessons, ${counts.videos} videos, ${counts.totalMinutes} minutes of reading.`
  );

  const supabase = getSupabaseConfig();
  console.log(
    supabase.configured
      ? `Supabase target: ${supabase.url} (remote writes enabled)`
      : "Supabase is not configured — writing to the local store only."
  );

  const started = Date.now();
  const result = await seedAcademyCatalog();
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  console.log(
    `Seeded in ${seconds}s: ${result.createdCourses} created, ${result.updatedCourses} updated, ${result.lessons} lessons, ${result.videos} videos.`
  );

  const verified = verifySeededCatalog();
  console.log(`Read-back: ${verified.courses} courses, ${verified.lessons} lessons.`);
  console.log(
    "Running servers hold platform data in memory: restart them (or wait for a cold start) to serve the new catalogue."
  );
  if (verified.missing.length > 0) {
    console.error("Verification problems:", verified.missing);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
