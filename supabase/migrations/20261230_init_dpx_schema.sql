-- ============================================================================
-- DPX Trading Signals — Complete Supabase PostgreSQL Schema Migration
-- Migrated from Convex (48 tables + indexes + Row Level Security).
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

-- Table: users (51 columns)
CREATE TABLE IF NOT EXISTS public.users (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  handle TEXT NOT NULL,
  bio TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  experience_level TEXT NOT NULL,
  trading_style TEXT NOT NULL,
  preferred_markets TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  preferred_platform TEXT NOT NULL,
  preferred_analysis_mode TEXT NOT NULL,
  default_risk_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  starting_capital_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  account_currency TEXT NOT NULL,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  auth_provider TEXT,
  has_password BOOLEAN,
  google_sub TEXT,
  avatar_url TEXT,
  role TEXT,
  email_verified BOOLEAN,
  email_verification_code_hash TEXT,
  email_verification_expires_at TEXT,
  onboarding_step DOUBLE PRECISION,
  learning_interests TEXT[],
  learning_goals TEXT[],
  risk_disclosure_accepted_at TEXT,
  team_title TEXT,
  team_availability TEXT,
  team_bio TEXT,
  membership_tier TEXT,
  premium_started_at TEXT,
  premium_expires_at TEXT,
  paystack_customer_code TEXT,
  xp_points DOUBLE PRECISION,
  streak_days DOUBLE PRECISION,
  followed_user_ids TEXT[],
  reminded_class_ids TEXT[],
  notification_settings_json TEXT,
  privacy_settings_json TEXT,
  is_banned BOOLEAN,
  banned_at TEXT,
  ban_reason TEXT,
  banned_by TEXT,
  is_muted BOOLEAN,
  muted_until TEXT,
  mute_reason TEXT,
  muted_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (email);
CREATE INDEX IF NOT EXISTS idx_users_google_sub ON public.users (google_sub);
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- Table: auth_sessions (4 columns)
CREATE TABLE IF NOT EXISTS public.auth_sessions (
  token_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON public.auth_sessions (user_id);
ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY;

-- Table: agent_sessions (5 columns)
CREATE TABLE IF NOT EXISTS public.agent_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_user_id ON public.agent_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_updated_at ON public.agent_sessions (updated_at);
ALTER TABLE public.agent_sessions ENABLE ROW LEVEL SECURITY;

-- Table: chat_turns (15 columns)
CREATE TABLE IF NOT EXISTS public.chat_turns (
  turn_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  user_id TEXT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  has_image BOOLEAN,
  brief_json TEXT,
  quant_json TEXT,
  htf_quant_json TEXT,
  scan_results_json TEXT,
  backtest_json TEXT,
  sources_json TEXT,
  screenshot_report_json TEXT,
  tools_used TEXT[]
);
CREATE INDEX IF NOT EXISTS idx_chat_turns_session_id ON public.chat_turns (session_id);
CREATE INDEX IF NOT EXISTS idx_chat_turns_user_id ON public.chat_turns (user_id);
CREATE INDEX IF NOT EXISTS idx_chat_turns_created_at ON public.chat_turns (created_at);
ALTER TABLE public.chat_turns ENABLE ROW LEVEL SECURITY;

-- Table: journal_entries (18 columns)
CREATE TABLE IF NOT EXISTS public.journal_entries (
  entry_id TEXT PRIMARY KEY,
  user_id TEXT,
  created_at TEXT NOT NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  action TEXT NOT NULL,
  confidence TEXT NOT NULL,
  visual_bias TEXT NOT NULL,
  quant_bias TEXT NOT NULL,
  aligned BOOLEAN NOT NULL DEFAULT FALSE,
  entry_zone TEXT NOT NULL,
  stop_loss TEXT NOT NULL,
  take_profit TEXT NOT NULL,
  holding_period TEXT NOT NULL,
  risk_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  outcome TEXT NOT NULL,
  pnl_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_journal_entries_user_id ON public.journal_entries (user_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_symbol ON public.journal_entries (symbol);
CREATE INDEX IF NOT EXISTS idx_journal_entries_outcome ON public.journal_entries (outcome);
CREATE INDEX IF NOT EXISTS idx_journal_entries_created_at ON public.journal_entries (created_at);
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;

-- Table: ai_memories (12 columns)
CREATE TABLE IF NOT EXISTS public.ai_memories (
  memory_id TEXT PRIMARY KEY,
  user_id TEXT,
  created_at TEXT NOT NULL,
  category TEXT NOT NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  title TEXT NOT NULL,
  lesson TEXT NOT NULL,
  mistake_tag TEXT,
  source_type TEXT NOT NULL,
  source_ref_id TEXT,
  importance DOUBLE PRECISION NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ai_memories_user_id ON public.ai_memories (user_id);
CREATE INDEX IF NOT EXISTS idx_ai_memories_symbol ON public.ai_memories (symbol);
CREATE INDEX IF NOT EXISTS idx_ai_memories_category ON public.ai_memories (category);
CREATE INDEX IF NOT EXISTS idx_ai_memories_created_at ON public.ai_memories (created_at);
ALTER TABLE public.ai_memories ENABLE ROW LEVEL SECURITY;

-- Table: paper_wallets (10 columns)
CREATE TABLE IF NOT EXISTS public.paper_wallets (
  wallet_id TEXT PRIMARY KEY,
  user_id TEXT,
  starting_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  peak_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_realized_profit_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_realized_loss_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  max_drawdown_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  consecutive_losses DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_wallets_user_id ON public.paper_wallets (user_id);
ALTER TABLE public.paper_wallets ENABLE ROW LEVEL SECURITY;

-- Table: wallet_transactions (13 columns)
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  tx_id TEXT PRIMARY KEY,
  user_id TEXT,
  created_at TEXT NOT NULL,
  type TEXT NOT NULL,
  amount_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  balance_before DOUBLE PRECISION NOT NULL DEFAULT 0,
  balance_after DOUBLE PRECISION NOT NULL DEFAULT 0,
  symbol TEXT,
  timeframe TEXT,
  journal_entry_id TEXT,
  external_ref TEXT,
  note TEXT NOT NULL,
  source TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON public.wallet_transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_created_at ON public.wallet_transactions (created_at);
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

-- Table: password_resets (7 columns)
CREATE TABLE IF NOT EXISTS public.password_resets (
  reset_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_password_resets_email ON public.password_resets (email);
ALTER TABLE public.password_resets ENABLE ROW LEVEL SECURITY;

-- Table: analysis_reports (14 columns)
CREATE TABLE IF NOT EXISTS public.analysis_reports (
  report_id TEXT PRIMARY KEY,
  user_id TEXT,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  platform TEXT,
  analysis_mode TEXT,
  direction TEXT NOT NULL,
  action TEXT NOT NULL,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  image_data_url TEXT
);
CREATE INDEX IF NOT EXISTS idx_analysis_reports_user_id ON public.analysis_reports (user_id);
CREATE INDEX IF NOT EXISTS idx_analysis_reports_created_at ON public.analysis_reports (created_at);
ALTER TABLE public.analysis_reports ENABLE ROW LEVEL SECURITY;

-- Table: notifications (26 columns)
CREATE TABLE IF NOT EXISTS public.notifications (
  notification_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  bias TEXT NOT NULL,
  action TEXT NOT NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  entry_zone TEXT,
  stop_loss TEXT,
  take_profit TEXT,
  risk_reward_ratio DOUBLE PRECISION,
  source TEXT,
  ai_reasoning TEXT,
  target_tab TEXT,
  target_context_json TEXT,
  admin_only_radar BOOLEAN,
  leverage TEXT,
  breakeven_rule TEXT,
  capital_allocation_pct TEXT,
  execution_note TEXT,
  chart_image_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications (created_at);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Table: alert_preferences (10 columns)
CREATE TABLE IF NOT EXISTS public.alert_preferences (
  user_id TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  interval_minutes DOUBLE PRECISION NOT NULL DEFAULT 0,
  min_confidence DOUBLE PRECISION NOT NULL DEFAULT 0,
  markets TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  timeframes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  browser_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  email_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_scan_at TEXT,
  updated_at TEXT NOT NULL
);
ALTER TABLE public.alert_preferences ENABLE ROW LEVEL SECURITY;

-- Table: ai_routing_configs (6 columns)
CREATE TABLE IF NOT EXISTS public.ai_routing_configs (
  config_key TEXT PRIMARY KEY,
  priority_order TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  enabled_providers_json TEXT NOT NULL,
  model_overrides_json TEXT NOT NULL,
  auto_failover BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TEXT NOT NULL
);
ALTER TABLE public.ai_routing_configs ENABLE ROW LEVEL SECURITY;

-- Table: platform_snapshots (3 columns)
CREATE TABLE IF NOT EXISTS public.platform_snapshots (
  snapshot_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
ALTER TABLE public.platform_snapshots ENABLE ROW LEVEL SECURITY;

-- Table: signals (34 columns)
CREATE TABLE IF NOT EXISTS public.signals (
  signal_id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  category TEXT NOT NULL,
  direction TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  tier TEXT NOT NULL,
  status TEXT NOT NULL,
  outcome_status TEXT NOT NULL,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  preview_summary TEXT NOT NULL,
  entry_zone TEXT NOT NULL,
  stop_loss TEXT NOT NULL,
  take_profit1 TEXT NOT NULL,
  take_profit2 TEXT,
  take_profit3 TEXT,
  estimated_duration TEXT,
  is_long_term_setup BOOLEAN,
  leverage TEXT,
  breakeven_rule TEXT,
  capital_allocation_pct TEXT,
  execution_note TEXT,
  risk_reward_ratio TEXT NOT NULL,
  invalidation_level TEXT NOT NULL,
  market_context TEXT NOT NULL,
  educational_explanation TEXT NOT NULL,
  ict_smc_evidence TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  chart_image_url TEXT,
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  approved_by_id TEXT,
  published_at TEXT,
  comments_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_signals_status ON public.signals (status);
ALTER TABLE public.signals ENABLE ROW LEVEL SECURITY;

-- Table: community_spaces (11 columns)
CREATE TABLE IF NOT EXISTS public.community_spaces (
  space_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  avatar_url TEXT,
  access_tier TEXT NOT NULL,
  post_permission TEXT NOT NULL,
  pinned_notice TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_community_spaces_slug ON public.community_spaces (slug);
ALTER TABLE public.community_spaces ENABLE ROW LEVEL SECURITY;

-- Table: community_messages (25 columns)
CREATE TABLE IF NOT EXISTS public.community_messages (
  message_id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_handle TEXT NOT NULL,
  user_role TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  avatar_url TEXT,
  text TEXT NOT NULL,
  image_url TEXT,
  video_url TEXT,
  voice_url TEXT,
  voice_duration_sec DOUBLE PRECISION,
  file_name TEXT,
  file_size_bytes DOUBLE PRECISION,
  reply_to_id TEXT,
  reply_preview_json TEXT,
  reactions_json TEXT NOT NULL,
  reposted_by TEXT[],
  bookmarked_by TEXT[],
  forwarded_from_json TEXT,
  poll_json TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  edited_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_community_messages_space_id ON public.community_messages (space_id);
CREATE INDEX IF NOT EXISTS idx_community_messages_user_id ON public.community_messages (user_id);
ALTER TABLE public.community_messages ENABLE ROW LEVEL SECURITY;

-- Table: content_reports (12 columns)
CREATE TABLE IF NOT EXISTS public.content_reports (
  report_id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  space_id TEXT,
  reporter_id TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  snippet TEXT,
  status TEXT NOT NULL,
  resolution_note TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_content_reports_status ON public.content_reports (status);
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

-- Table: direct_threads (8 columns)
CREATE TABLE IF NOT EXISTS public.direct_threads (
  thread_id TEXT PRIMARY KEY,
  participant_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  subject TEXT,
  department TEXT,
  last_message_text TEXT NOT NULL,
  last_message_at TEXT NOT NULL,
  unread_by_user_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
ALTER TABLE public.direct_threads ENABLE ROW LEVEL SECURITY;

-- Table: direct_messages (20 columns)
CREATE TABLE IF NOT EXISTS public.direct_messages (
  message_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  text TEXT NOT NULL,
  attachment_url TEXT,
  attachment_type TEXT,
  voice_url TEXT,
  voice_duration_sec DOUBLE PRECISION,
  file_name TEXT,
  file_size_bytes DOUBLE PRECISION,
  reply_to_id TEXT,
  reply_preview_json TEXT,
  reactions_json TEXT,
  forwarded_from_json TEXT,
  is_pinned BOOLEAN,
  edited_at TEXT,
  read_by TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_direct_messages_thread_id ON public.direct_messages (thread_id);
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;

-- Table: academy_courses (14 columns)
CREATE TABLE IF NOT EXISTS public.academy_courses (
  course_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  category TEXT NOT NULL,
  level TEXT NOT NULL,
  access_tier TEXT NOT NULL,
  description TEXT NOT NULL,
  cover_image_url TEXT,
  instructor_id TEXT NOT NULL,
  instructor_name TEXT NOT NULL,
  published BOOLEAN NOT NULL DEFAULT FALSE,
  xp_reward DOUBLE PRECISION NOT NULL DEFAULT 0,
  sort_order DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_academy_courses_slug ON public.academy_courses (slug);
CREATE INDEX IF NOT EXISTS idx_academy_courses_sort_order ON public.academy_courses (sort_order);
ALTER TABLE public.academy_courses ENABLE ROW LEVEL SECURITY;

-- Table: academy_modules (5 columns)
CREATE TABLE IF NOT EXISTS public.academy_modules (
  module_id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  order_index DOUBLE PRECISION NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_academy_modules_course_id ON public.academy_modules (course_id);
ALTER TABLE public.academy_modules ENABLE ROW LEVEL SECURITY;

-- Table: academy_lessons (10 columns)
CREATE TABLE IF NOT EXISTS public.academy_lessons (
  lesson_id TEXT PRIMARY KEY,
  module_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  content_markdown TEXT NOT NULL,
  video_url TEXT,
  duration_minutes DOUBLE PRECISION NOT NULL DEFAULT 0,
  order_index DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_free_preview BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_academy_lessons_course_id ON public.academy_lessons (course_id);
CREATE INDEX IF NOT EXISTS idx_academy_lessons_module_id ON public.academy_lessons (module_id);
ALTER TABLE public.academy_lessons ENABLE ROW LEVEL SECURITY;

-- Table: course_enrollments (7 columns)
CREATE TABLE IF NOT EXISTS public.course_enrollments (
  enrollment_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  enrolled_at TEXT NOT NULL,
  completed_lesson_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  last_lesson_id TEXT,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_course_enrollments_user_id ON public.course_enrollments (user_id);
CREATE INDEX IF NOT EXISTS idx_course_enrollments_course_id ON public.course_enrollments (course_id);
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;

-- Table: lesson_notes (5 columns)
CREATE TABLE IF NOT EXISTS public.lesson_notes (
  note_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  note TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lesson_notes_user_id ON public.lesson_notes (user_id);
ALTER TABLE public.lesson_notes ENABLE ROW LEVEL SECURITY;

-- Table: lesson_questions (11 columns)
CREATE TABLE IF NOT EXISTS public.lesson_questions (
  question_id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_role TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT,
  answered_by_name TEXT,
  created_at TEXT NOT NULL,
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_lesson_questions_course_id ON public.lesson_questions (course_id);
CREATE INDEX IF NOT EXISTS idx_lesson_questions_lesson_id ON public.lesson_questions (lesson_id);
ALTER TABLE public.lesson_questions ENABLE ROW LEVEL SECURITY;

-- Table: upcoming_classes (12 columns)
CREATE TABLE IF NOT EXISTS public.upcoming_classes (
  class_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  category TEXT NOT NULL,
  instructor_id TEXT NOT NULL,
  instructor_name TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  duration_minutes DOUBLE PRECISION NOT NULL DEFAULT 0,
  access_tier TEXT NOT NULL,
  join_url TEXT,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_upcoming_classes_scheduled_at ON public.upcoming_classes (scheduled_at);
ALTER TABLE public.upcoming_classes ENABLE ROW LEVEL SECURITY;

-- Table: stream_videos (16 columns)
CREATE TABLE IF NOT EXISTS public.stream_videos (
  video_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  caption TEXT NOT NULL,
  category TEXT NOT NULL,
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  creator_id TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  creator_handle TEXT NOT NULL,
  creator_role TEXT NOT NULL,
  access_tier TEXT NOT NULL,
  likes_user_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  views_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  shares_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  comments_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stream_videos_creator_id ON public.stream_videos (creator_id);
ALTER TABLE public.stream_videos ENABLE ROW LEVEL SECURITY;

-- Table: challenges (14 columns)
CREATE TABLE IF NOT EXISTS public.challenges (
  challenge_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  access_tier TEXT NOT NULL,
  xp_reward DOUBLE PRECISION NOT NULL DEFAULT 0,
  badge_title TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  questions_json TEXT NOT NULL,
  task_checklist TEXT[],
  created_by_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_challenges_status ON public.challenges (status);
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;

-- Table: challenge_submissions (10 columns)
CREATE TABLE IF NOT EXISTS public.challenge_submissions (
  submission_id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  score_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  correct_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_questions DOUBLE PRECISION NOT NULL DEFAULT 0,
  xp_awarded DOUBLE PRECISION NOT NULL DEFAULT 0,
  reflection_note TEXT,
  submitted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_challenge_submissions_challenge_id ON public.challenge_submissions (challenge_id);
CREATE INDEX IF NOT EXISTS idx_challenge_submissions_user_id ON public.challenge_submissions (user_id);
ALTER TABLE public.challenge_submissions ENABLE ROW LEVEL SECURITY;

-- Table: announcements (9 columns)
CREATE TABLE IF NOT EXISTS public.announcements (
  announcement_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tag TEXT NOT NULL,
  cta_label TEXT,
  cta_tab TEXT,
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON public.announcements (created_at);
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

-- Table: payment_transactions (14 columns)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  tx_id TEXT PRIMARY KEY,
  reference TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL,
  user_name TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  amount_ngn DOUBLE PRECISION NOT NULL DEFAULT 0,
  amount_kobo DOUBLE PRECISION NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  channel TEXT,
  authorization_url TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_reference ON public.payment_transactions (reference);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_user_id ON public.payment_transactions (user_id);
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

-- Table: student_ai_sessions (6 columns)
CREATE TABLE IF NOT EXISTS public.student_ai_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  turns_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_student_ai_sessions_user_id ON public.student_ai_sessions (user_id);
ALTER TABLE public.student_ai_sessions ENABLE ROW LEVEL SECURITY;

-- Table: stories (15 columns)
CREATE TABLE IF NOT EXISTS public.stories (
  story_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_handle TEXT NOT NULL,
  user_role TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  avatar_url TEXT,
  media_url TEXT NOT NULL,
  media_type TEXT NOT NULL,
  caption TEXT,
  symbol_tag TEXT,
  viewed_by_user_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  reactions_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stories_user_id ON public.stories (user_id);
CREATE INDEX IF NOT EXISTS idx_stories_expires_at ON public.stories (expires_at);
ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;

-- Table: user_follows (4 columns)
CREATE TABLE IF NOT EXISTS public.user_follows (
  follow_key TEXT PRIMARY KEY,
  follower_id TEXT NOT NULL,
  following_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_follows_follower_id ON public.user_follows (follower_id);
CREATE INDEX IF NOT EXISTS idx_user_follows_following_id ON public.user_follows (following_id);
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;

-- Table: notes (14 columns)
CREATE TABLE IF NOT EXISTS public.notes (
  note_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_handle TEXT NOT NULL,
  user_role TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  avatar_url TEXT,
  text TEXT NOT NULL,
  image_url TEXT,
  symbol_tag TEXT,
  visibility TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_user_id ON public.notes (user_id);
CREATE INDEX IF NOT EXISTS idx_notes_expires_at ON public.notes (expires_at);
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

-- Table: space_reads (4 columns)
CREATE TABLE IF NOT EXISTS public.space_reads (
  read_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  space_id TEXT NOT NULL,
  last_read_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_space_reads_user_id ON public.space_reads (user_id);
ALTER TABLE public.space_reads ENABLE ROW LEVEL SECURITY;

-- Table: media_assets (8 columns)
CREATE TABLE IF NOT EXISTS public.media_assets (
  asset_id TEXT PRIMARY KEY,
  uploader_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  size_bytes DOUBLE PRECISION NOT NULL DEFAULT 0,
  storage_id TEXT,
  public_url TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_assets_uploader_id ON public.media_assets (uploader_id);
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;

-- Table: news_sources (12 columns)
CREATE TABLE IF NOT EXISTS public.news_sources (
  source_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  category TEXT NOT NULL,
  reporting_type TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL,
  last_fetched_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  article_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
ALTER TABLE public.news_sources ENABLE ROW LEVEL SECURITY;

-- Table: news_articles (16 columns)
CREATE TABLE IF NOT EXISTS public.news_articles (
  article_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  source_name TEXT NOT NULL,
  author TEXT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  url TEXT NOT NULL,
  image_url TEXT,
  category TEXT NOT NULL,
  reporting_type TEXT NOT NULL,
  is_breaking BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  ai_summary TEXT,
  ai_market_impact_json TEXT,
  dedupe_key TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_articles_published_at ON public.news_articles (published_at);
CREATE INDEX IF NOT EXISTS idx_news_articles_category ON public.news_articles (category);
CREATE INDEX IF NOT EXISTS idx_news_articles_dedupe_key ON public.news_articles (dedupe_key);
ALTER TABLE public.news_articles ENABLE ROW LEVEL SECURITY;

-- Table: economic_calendar_events (16 columns)
CREATE TABLE IF NOT EXISTS public.economic_calendar_events (
  event_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  country TEXT NOT NULL,
  currency TEXT NOT NULL,
  category TEXT NOT NULL,
  impact TEXT NOT NULL,
  scheduled_at_utc TEXT NOT NULL,
  previous_value TEXT,
  forecast_value TEXT,
  actual_value TEXT,
  actual_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  ai_analysis_id TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_economic_calendar_events_scheduled_at_utc ON public.economic_calendar_events (scheduled_at_utc);
CREATE INDEX IF NOT EXISTS idx_economic_calendar_events_category ON public.economic_calendar_events (category);
ALTER TABLE public.economic_calendar_events ENABLE ROW LEVEL SECURITY;

-- Table: ai_economic_analyses (27 columns)
CREATE TABLE IF NOT EXISTS public.ai_economic_analyses (
  analysis_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  event_title TEXT NOT NULL,
  currency TEXT NOT NULL,
  category TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  status TEXT NOT NULL,
  is_ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  actual_value TEXT,
  forecast_value TEXT,
  previous_value TEXT,
  overall_interpretation TEXT NOT NULL,
  bullish_instruments_json TEXT NOT NULL,
  bearish_instruments_json TEXT NOT NULL,
  bullish_scenario TEXT NOT NULL,
  bearish_scenario TEXT NOT NULL,
  market_reasoning TEXT NOT NULL,
  technical_confirmation TEXT NOT NULL,
  support_resistance_json TEXT NOT NULL,
  invalidation_conditions TEXT NOT NULL,
  proposed_signal_id TEXT,
  published_signal_id TEXT,
  created_by_id TEXT NOT NULL,
  approved_by_id TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_economic_analyses_event_id ON public.ai_economic_analyses (event_id);
CREATE INDEX IF NOT EXISTS idx_ai_economic_analyses_status ON public.ai_economic_analyses (status);
ALTER TABLE public.ai_economic_analyses ENABLE ROW LEVEL SECURITY;

-- Table: proposed_economic_signals (29 columns)
CREATE TABLE IF NOT EXISTS public.proposed_economic_signals (
  proposal_id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  category TEXT NOT NULL,
  direction TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  entry_zone TEXT NOT NULL,
  stop_loss TEXT NOT NULL,
  take_profit1 TEXT NOT NULL,
  take_profit2 TEXT NOT NULL,
  take_profit3 TEXT NOT NULL,
  risk_reward_ratio TEXT NOT NULL,
  estimated_duration TEXT NOT NULL,
  is_long_term_setup BOOLEAN NOT NULL DEFAULT FALSE,
  long_term_explanation TEXT,
  invalidation_conditions TEXT NOT NULL,
  economic_rationale TEXT NOT NULL,
  technical_evidence TEXT NOT NULL,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  confidence_meaning TEXT NOT NULL,
  approval_status TEXT NOT NULL,
  published_signal_id TEXT,
  reviewed_by_id TEXT,
  reviewed_by_name TEXT,
  reviewed_at TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_proposed_economic_signals_analysis_id ON public.proposed_economic_signals (analysis_id);
CREATE INDEX IF NOT EXISTS idx_proposed_economic_signals_approval_status ON public.proposed_economic_signals (approval_status);
ALTER TABLE public.proposed_economic_signals ENABLE ROW LEVEL SECURITY;

-- Table: market_alert_preferences (12 columns)
CREATE TABLE IF NOT EXISTS public.market_alert_preferences (
  user_id TEXT PRIMARY KEY,
  cpi_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  nfp_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  fomc_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  rate_decision_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  breaking_news_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  ai_analysis_published_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  approved_signal_alerts BOOLEAN NOT NULL DEFAULT FALSE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  browser_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TEXT NOT NULL
);
ALTER TABLE public.market_alert_preferences ENABLE ROW LEVEL SECURITY;

-- Table: alert_delivery_records (13 columns)
CREATE TABLE IF NOT EXISTS public.alert_delivery_records (
  delivery_id TEXT PRIMARY KEY,
  trigger_kind TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  target_tier TEXT NOT NULL,
  recipient_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  channels TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  event_id TEXT,
  analysis_id TEXT,
  signal_id TEXT,
  status TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alert_delivery_records_created_at ON public.alert_delivery_records (created_at);
ALTER TABLE public.alert_delivery_records ENABLE ROW LEVEL SECURITY;

-- Table: intelligence_scan_runs (15 columns)
CREATE TABLE IF NOT EXISTS public.intelligence_scan_runs (
  scan_id TEXT PRIMARY KEY,
  trigger_kind TEXT NOT NULL,
  markets_json TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  min_qualification_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  scanned_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  qualified_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  highest_quality_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  data_error_count DOUBLE PRECISION NOT NULL DEFAULT 0,
  results_json TEXT NOT NULL,
  heatmap_json TEXT NOT NULL,
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  duration_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_intelligence_scan_runs_created_at ON public.intelligence_scan_runs (created_at);
ALTER TABLE public.intelligence_scan_runs ENABLE ROW LEVEL SECURITY;

-- Table: intelligence_scanner_config (11 columns)
CREATE TABLE IF NOT EXISTS public.intelligence_scanner_config (
  config_id TEXT PRIMARY KEY,
  auto_scan_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  interval_minutes DOUBLE PRECISION NOT NULL DEFAULT 0,
  min_qualification_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  enabled_markets_json TEXT NOT NULL,
  default_timeframe TEXT NOT NULL,
  crypto_discovery_limit DOUBLE PRECISION NOT NULL DEFAULT 0,
  ai_reasoning_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_auto_scan_at TEXT,
  updated_by_id TEXT,
  updated_at TEXT NOT NULL
);
ALTER TABLE public.intelligence_scanner_config ENABLE ROW LEVEL SECURITY;

-- Table: intelligence_admin_decisions (14 columns)
CREATE TABLE IF NOT EXISTS public.intelligence_admin_decisions (
  decision_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  decision TEXT NOT NULL,
  final_status TEXT NOT NULL,
  directional_confidence DOUBLE PRECISION NOT NULL DEFAULT 0,
  setup_quality DOUBLE PRECISION NOT NULL DEFAULT 0,
  rank_category TEXT NOT NULL,
  published_signal_id TEXT,
  note TEXT,
  decided_by_id TEXT NOT NULL,
  decided_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_intelligence_admin_decisions_symbol ON public.intelligence_admin_decisions (symbol);
CREATE INDEX IF NOT EXISTS idx_intelligence_admin_decisions_created_at ON public.intelligence_admin_decisions (created_at);
ALTER TABLE public.intelligence_admin_decisions ENABLE ROW LEVEL SECURITY;

-- Additional uniqueness & storage helpers
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON public.users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_transactions_reference_unique ON public.payment_transactions (reference);
CREATE UNIQUE INDEX IF NOT EXISTS idx_news_articles_dedupe_key_unique ON public.news_articles (dedupe_key);

-- Public media bucket (dpx-media) policy for read-only delivery of uploaded images/videos/voice notes
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('dpx-media', 'dpx-media', TRUE, 25165824)
ON CONFLICT (id) DO UPDATE SET public = TRUE, file_size_limit = 25165824;

-- Ask PostgREST to reload schema cache immediately after migration
NOTIFY pgrst, 'reload schema';
