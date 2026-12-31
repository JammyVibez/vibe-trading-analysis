import "dotenv/config";

const url = (process.env.SUPABASE_URL || "").trim();
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();

if (!url || !key) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEY in .env");
  process.exit(1);
}

const EXPECTED_TABLES = [
  "users", "auth_sessions", "agent_sessions", "chat_turns", "journal_entries",
  "ai_memories", "paper_wallets", "wallet_transactions", "password_resets",
  "analysis_reports", "notifications", "alert_preferences", "ai_routing_configs",
  "platform_snapshots", "signals", "community_spaces", "community_messages",
  "content_reports", "direct_threads", "direct_messages", "academy_courses",
  "academy_modules", "academy_lessons", "course_enrollments", "lesson_notes",
  "lesson_questions", "upcoming_classes", "stream_videos", "challenges",
  "challenge_submissions", "announcements", "payment_transactions",
  "student_ai_sessions", "stories", "user_follows", "notes", "space_reads",
  "media_assets", "news_sources", "news_articles", "economic_calendar_events",
  "ai_economic_analyses", "proposed_economic_signals", "market_alert_preferences",
  "alert_delivery_records", "intelligence_scan_runs", "intelligence_scanner_config",
  "intelligence_admin_decisions",
];

const res = await fetch(`${url}/rest/v1/`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
if (!res.ok) {
  console.error(`Supabase REST check failed: HTTP ${res.status}`);
  process.exit(1);
}
const spec = await res.json();
const existing = new Set(
  Object.keys(spec.paths || {})
    .filter((p) => p.startsWith("/") && !p.startsWith("/rpc/") && p !== "/")
    .map((p) => p.slice(1))
);
const missing = EXPECTED_TABLES.filter((t) => !existing.has(t));

const bucketRes = await fetch(`${url}/storage/v1/bucket`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
const buckets = bucketRes.ok ? await bucketRes.json() : [];
const hasMediaBucket = Array.isArray(buckets) && buckets.some((b) => b.id === "dpx-media");

console.log(`Supabase URL: ${url}`);
console.log(`Storage bucket 'dpx-media': ${hasMediaBucket ? "READY" : "MISSING"}`);
console.log(`Tables present: ${EXPECTED_TABLES.length - missing.length}/${EXPECTED_TABLES.length}`);
if (missing.length > 0) {
  console.log(`Missing tables (${missing.length}): ${missing.join(", ")}`);
  console.log("Run supabase/migrations/20261230_init_dpx_schema.sql in the Supabase SQL Editor, then re-run this script.");
}
