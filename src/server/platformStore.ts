import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import {
  activatePremiumForUser,
  assertUserNotMuted,
  awardUserXp,
  broadcastAppNotification,
  getPlatformConvexSync,
  getUserByIdUnsafe,
  isMissingConvexFunctionError,
  listAllUsersSanitized,
  pushUserNotification,
  type UserProfile,
} from "./journalStore.js";
import {
  canAccessPremiumContent,
  isDirectMessageExec,
  isExecutiveAdminRole,
  isStaffRole,
  type PublishedSignalRecord,
  type PublicSignalView,
  type SignalFrozenSnapshot,
  type SignalSnapshotMetadataSummary,
  sanitizeSignalForUser,
  type UserRole,
} from "./rbac.js";
import {
  DEFAULT_SIGNAL_EXECUTION_NOTE,
  buildDefaultBreakevenRule,
  formatSignalNotificationContent,
  isCryptoSignalCategory,
  normalizeCapitalPctLabel,
  normalizeLeverageLabel,
  resolveSignalCategory,
} from "../shared/cryptoSignalFormat.js";
import {
  normalizeLegacyStatusToWorkflowState,
  SCORING_METHODOLOGY,
  transitionPublicationWorkflowState,
  validateRiskRewardAndGeometry,
  workflowStateToLegacyStatus,
  type AnalysisDecisionStatus,
  type DataQualityReport,
  type DealingZoneReport,
  type InstitutionalGateResult,
  type PublicationEligibility,
  type PublicationTrack,
  type PublicationWorkflowState,
  type ScoreFactorsBreakdown,
  type ScoringMethodologyDoc,
} from "./analysisQualification.js";
import {
  DEFAULT_LIFECYCLE_POLICY,
  canRecordSignalOutcome,
  computeSignalPerformanceBreakdown,
  computeSignalPerformanceCounters,
  evaluateSignalLifecycle,
  isTerminalLifecycleState,
  type LifecycleEvent,
  type PriceEvidence,
  type SignalLifecycleState,
  type SignalPerformanceInput,
} from "./signalLifecycle.js";
import { fetchLiveMarketMicrostructure, fetchMarketOHLCV } from "./marketData.js";

export type { PublishedSignalRecord, PublicSignalView };

const DEFAULT_SIGNAL_VALIDITY_MINUTES = DEFAULT_LIFECYCLE_POLICY.defaultValidityMinutes;

function computeDefaultSignalExpiry(publishedAtIso: string, minutes = DEFAULT_SIGNAL_VALIDITY_MINUTES): string {
  const base = Date.parse(publishedAtIso);
  const start = Number.isFinite(base) ? base : Date.now();
  return new Date(start + minutes * 60_000).toISOString();
}

export class PublicationRestrictionError extends Error {
  statusCode = 422;
  constructor(message: string) {
    super(message);
    this.name = "PublicationRestrictionError";
  }
}

export type CommunityPostPermission = "all" | "premium" | "free" | "staff";

export interface CommunitySpace {
  id: string;
  name: string;
  slug: string;
  category: "General" | "Learning" | "Market Analysis" | "Announcements" | "Success Stories" | "Premium";
  description: string;
  avatarUrl?: string;
  accessTier: "all" | "premium";
  postPermission: CommunityPostPermission;
  pinnedNotice?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityPollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface CommunityPoll {
  question: string;
  options: CommunityPollOption[];
}

export interface CommunityMessage {
  id: string;
  spaceId: string;
  userId: string;
  userName: string;
  userHandle: string;
  userRole: UserRole;
  userMembershipTier?: "free" | "premium";
  isVerifiedAuthor?: boolean;
  avatarColor: string;
  avatarUrl?: string;
  text: string;
  imageUrl?: string;
  videoUrl?: string;
  voiceUrl?: string;
  voiceDurationSec?: number;
  fileName?: string;
  fileSizeBytes?: number;
  replyToId?: string;
  replyPreview?: { userName: string; text: string };
  reactions: Record<string, string[]>;
  repostedBy?: string[];
  bookmarkedBy?: string[];
  forwardedFrom?: { userName: string; spaceName?: string };
  poll?: CommunityPoll;
  isPinned: boolean;
  editedAt?: string;
  createdAt: string;
}

export interface ContentReport {
  id: string;
  targetType: "community_message" | "stream_video" | "signal_comment" | "user";
  targetId: string;
  spaceId?: string;
  reporterId: string;
  reporterName: string;
  reason: string;
  snippet?: string;
  status: "open" | "resolved" | "dismissed";
  resolutionNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface DirectMessageThread {
  id: string;
  participantIds: string[];
  subject?: string;
  department?: "CEO" | "Admin" | "Instructor" | "Support" | "Peer";
  lastMessageText: string;
  lastMessageAt: string;
  unreadByUser: Record<string, number>;
  createdAt: string;
}

export interface DirectMessageRecord {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  attachmentUrl?: string;
  attachmentType?: "image" | "video" | "audio" | "file";
  voiceUrl?: string;
  voiceDurationSec?: number;
  fileName?: string;
  fileSizeBytes?: number;
  replyToId?: string;
  replyPreview?: { userName: string; text: string };
  reactions?: Record<string, string[]>;
  forwardedFrom?: { userName: string; spaceName?: string };
  isPinned?: boolean;
  editedAt?: string;
  readBy: string[];
  createdAt: string;
}

export type NoteVisibility = "everyone" | "followers" | "private";

export interface UserNote {
  id: string;
  userId: string;
  userName: string;
  userHandle: string;
  userRole: UserRole;
  avatarColor: string;
  avatarUrl?: string;
  text: string;
  imageUrl?: string;
  symbolTag?: string;
  visibility: NoteVisibility;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface AcademyLesson {
  id: string;
  moduleId: string;
  courseId: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  videoUrl?: string;
  durationMinutes: number;
  orderIndex: number;
  isFreePreview: boolean;
}

export interface AcademyModule {
  id: string;
  courseId: string;
  title: string;
  description: string;
  orderIndex: number;
}

export interface AcademyCourse {
  id: string;
  title: string;
  slug: string;
  category: "Trading Basics" | "ICT Concepts" | "Risk Management" | "Market Structure" | "Psychology" | "Crypto & Forex";
  level: "Beginner" | "Intermediate" | "Advanced";
  accessTier: "free" | "premium";
  description: string;
  coverImageUrl?: string;
  instructorId: string;
  instructorName: string;
  published: boolean;
  xpReward: number;
  /** Curriculum position: lower sorts first in the catalog. */
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CourseEnrollment {
  id: string;
  userId: string;
  courseId: string;
  enrolledAt: string;
  completedLessonIds: string[];
  lastLessonId?: string;
  completedAt?: string;
}

export interface LessonNote {
  userId: string;
  lessonId: string;
  note: string;
  updatedAt: string;
}

export interface LessonQuestion {
  id: string;
  lessonId: string;
  courseId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  question: string;
  answer?: string;
  answeredByName?: string;
  createdAt: string;
  answeredAt?: string;
}

export interface UpcomingLiveClass {
  id: string;
  title: string;
  topic: string;
  category: string;
  instructorId: string;
  instructorName: string;
  scheduledAt: string;
  durationMinutes: number;
  accessTier: "free" | "premium";
  joinUrl?: string;
  description: string;
  createdAt: string;
}

export interface StreamVideoItem {
  id: string;
  title: string;
  caption: string;
  category: "Educational" | "Market Breakdown" | "Psychology" | "Platform Tip";
  videoUrl: string;
  thumbnailUrl?: string;
  creatorId: string;
  creatorName: string;
  creatorHandle: string;
  creatorRole: UserRole;
  accessTier: "free" | "premium";
  likesUserIds: string[];
  viewsCount: number;
  sharesCount: number;
  comments: Array<{
    id: string;
    userId: string;
    userName: string;
    text: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export interface ChallengeQuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LearningChallenge {
  id: string;
  title: string;
  description: string;
  type: "weekly_quiz" | "learning_task" | "consistency";
  status: "active" | "upcoming" | "past";
  accessTier: "free" | "premium";
  xpReward: number;
  badgeTitle: string;
  startsAt: string;
  endsAt: string;
  questions: ChallengeQuizQuestion[];
  taskChecklist?: string[];
  createdById: string;
  createdAt: string;
}

export interface ChallengeSubmission {
  id: string;
  challengeId: string;
  userId: string;
  userName: string;
  scorePct: number;
  correctCount: number;
  totalQuestions: number;
  xpAwarded: number;
  reflectionNote?: string;
  submittedAt: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  tag: "Update" | "Class" | "Challenge" | "System";
  ctaLabel?: string;
  ctaTab?: string;
  pinned: boolean;
  createdByName: string;
  createdAt: string;
}

export interface PaystackTransactionRecord {
  id: string;
  reference: string;
  userId: string;
  userEmail: string;
  userName: string;
  planCode: "dpx_premium_monthly";
  amountNgn: number;
  amountKobo: number;
  currency: "NGN";
  status: "pending" | "success" | "failed";
  channel?: string;
  authorizationUrl?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface StudentAiTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  recommendedCourseIds?: string[];
  providerLabel?: string;
  createdAt: string;
}

export interface StudentAiSession {
  id: string;
  userId: string;
  title: string;
  turns: StudentAiTurn[];
  createdAt: string;
  updatedAt: string;
}

interface PlatformStateData {
  version: number;
  updatedAt: string;
  signals: PublishedSignalRecord[];
  spaces: CommunitySpace[];
  spaceMessages: CommunityMessage[];
  spaceReadMap: Record<string, Record<string, string>>;
  reports: ContentReport[];
  directThreads: DirectMessageThread[];
  directMessages: DirectMessageRecord[];
  courses: AcademyCourse[];
  modules: AcademyModule[];
  lessons: AcademyLesson[];
  enrollments: CourseEnrollment[];
  lessonNotes: LessonNote[];
  lessonQuestions: LessonQuestion[];
  upcomingClasses: UpcomingLiveClass[];
  streamVideos: StreamVideoItem[];
  challenges: LearningChallenge[];
  challengeSubmissions: ChallengeSubmission[];
  announcements: PlatformAnnouncement[];
  paymentTransactions: PaystackTransactionRecord[];
  studentAiSessions: StudentAiSession[];
  notes: UserNote[];
}

export type PlatformRealtimeEvent =
  | { type: "connected"; connectedAt: string }
  | { type: "community:message"; spaceId: string; message: CommunityMessage }
  | { type: "community:edit"; spaceId: string; message: CommunityMessage }
  | { type: "community:reaction"; spaceId: string; messageId: string; reactions: Record<string, string[]> }
  | { type: "community:pin"; spaceId: string; messageId: string; isPinned: boolean }
  | { type: "community:delete"; spaceId: string; messageId: string }
  | { type: "dm:message"; thread: DirectMessageThread; message: DirectMessageRecord }
  | { type: "dm:edit"; threadId: string; message: DirectMessageRecord }
  | { type: "dm:reaction"; threadId: string; messageId: string; reactions: Record<string, string[]> }
  | { type: "dm:pin"; threadId: string; messageId: string; isPinned: boolean }
  | { type: "dm:delete"; threadId: string; messageId: string }
  | { type: "signal:updated"; signalId: string; action: "published" | "updated" | "deleted" }
  | { type: "announcement:created"; announcement: PlatformAnnouncement }
  | { type: "stream:updated"; videoId: string }
  | { type: "note:updated"; noteId: string; userId: string; action: "created" | "updated" | "deleted" };

const platformBus = new EventEmitter();
platformBus.setMaxListeners(400);

function defaultCoreCommunitySpaces(): CommunitySpace[] {
  const now = new Date().toISOString();
  return [
    {
      id: "spc_general",
      name: "General Community",
      slug: "general-community",
      category: "General",
      description: "Main DPX student lounge for introductions, questions, and daily market conversation.",
      avatarUrl: "/assets/channels/general.jpg",
      accessTier: "all",
      postPermission: "all",
      pinnedNotice: "Keep discussions educational and respectful. Never guarantee profits or solicit funds.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "spc_new_students",
      name: "New Students Lounge",
      slug: "new-students-lounge",
      category: "General",
      description: "Start here! Introduce yourself, share your learning goals, and get oriented on DPX.",
      avatarUrl: "/assets/channels/new-students.jpg",
      accessTier: "all",
      postPermission: "all",
      pinnedNotice: "Welcome to DPX! Complete your Academy fundamentals first and ask questions anytime.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "spc_learning_discussions",
      name: "Learning Discussions",
      slug: "learning-discussions",
      category: "Learning",
      description: "Discuss Academy lessons, ICT concepts, Smart Money structure, and risk discipline.",
      avatarUrl: "/assets/channels/learning.jpg",
      accessTier: "all",
      postPermission: "all",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "spc_market_education",
      name: "Market Education",
      slug: "market-education",
      category: "Market Analysis",
      description: "Chart breakdowns, liquidity maps, and macro context for Crypto, Forex, Gold & Indices.",
      avatarUrl: "/assets/channels/market-education.jpg",
      accessTier: "all",
      postPermission: "all",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "spc_admin_announcements",
      name: "Admin Announcements",
      slug: "admin-announcements",
      category: "Announcements",
      description: "Official platform updates, class schedules, and releases from the DPX Team.",
      avatarUrl: "/assets/channels/announcements.svg",
      accessTier: "all",
      postPermission: "staff",
      pinnedNotice: "Official DPX Team broadcast channel (staff posting only).",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "spc_success_stories",
      name: "Success Stories",
      slug: "success-stories",
      category: "Success Stories",
      description: "Celebrate completed courses, quiz milestones, and disciplined journaling streaks.",
      avatarUrl: "/assets/channels/success-stories.jpg",
      accessTier: "all",
      postPermission: "all",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "spc_premium_community",
      name: "Premium Community",
      slug: "premium-community",
      category: "Premium",
      description: "Exclusive mentor breakdown room and deep signal walkthroughs for DPX Premium learners.",
      avatarUrl: "/assets/channels/premium.jpg",
      accessTier: "premium",
      postPermission: "all",
      pinnedNotice: "DPX Premium learning room — signal walkthroughs & direct mentor Q&A.",
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createEmptyPlatformState(): PlatformStateData {
  return {
    version: 2,
    updatedAt: "",
    signals: [],
    spaces: defaultCoreCommunitySpaces(),
    spaceMessages: [],
    spaceReadMap: {},
    reports: [],
    directThreads: [],
    directMessages: [],
    courses: [],
    modules: [],
    lessons: [],
    enrollments: [],
    lessonNotes: [],
    lessonQuestions: [],
    upcomingClasses: [],
    streamVideos: [],
    challenges: [],
    challengeSubmissions: [],
    announcements: [],
    paymentTransactions: [],
    studentAiSessions: [],
    notes: [],
  };
}

let state: PlatformStateData = createEmptyPlatformState();
let loadedFromDisk = false;
let initializedFromConvex = false;

function getPlatformFilePath(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "platform.json");
}

function mergeMissingCoreSpaces(target: PlatformStateData): boolean {
  let changed = false;
  const defaults = defaultCoreCommunitySpaces();
  for (const def of defaults) {
    const existing = target.spaces.find((s) => s.id === def.id || s.slug === def.slug);
    if (!existing) {
      target.spaces.push(def);
      changed = true;
    } else if (!existing.avatarUrl && def.avatarUrl) {
      existing.avatarUrl = def.avatarUrl;
      changed = true;
    }
  }
  return changed;
}

function loadPlatformFromDisk(): void {
  if (loadedFromDisk) return;
  loadedFromDisk = true;
  try {
    const fp = getPlatformFilePath();
    if (!fs.existsSync(fp)) {
      state = createEmptyPlatformState();
      return;
    }
    const raw = JSON.parse(fs.readFileSync(fp, "utf-8")) as Partial<PlatformStateData>;
    state = {
      ...createEmptyPlatformState(),
      ...raw,
      spaces: Array.isArray(raw.spaces) && raw.spaces.length > 0 ? raw.spaces : defaultCoreCommunitySpaces(),
      notes: Array.isArray(raw.notes) ? raw.notes : [],
    };
    if (mergeMissingCoreSpaces(state)) {
      savePlatformState(false);
    }
  } catch {
    state = createEmptyPlatformState();
  }
}

export function buildCompactSnapshotJson(): string {
  const raw = JSON.stringify(state);
  if (Buffer.byteLength(raw, "utf8") <= 750_000) return raw;
  // Strip large inline data: URIs from snapshot copy only (normalized tables still store full records)
  const trimDataUri = (val?: string) =>
    val && val.startsWith("data:") && val.length > 16_000 ? undefined : val;

  const makeCompact = (opts: {
    spaceLimit: number;
    dmLimit: number;
    noteLimit: number;
    stripSignalImages?: boolean;
  }) => {
    const compact: PlatformStateData = {
      ...state,
      signals: state.signals.map((s) => ({
        ...s,
        chartImageUrl: opts.stripSignalImages ? undefined : trimDataUri(s.chartImageUrl),
      })),
      courses: state.courses.map((c) => ({
        ...c,
        coverImageUrl: trimDataUri(c.coverImageUrl),
      })),
      spaceMessages: state.spaceMessages.slice(-opts.spaceLimit).map((m) => ({
        ...m,
        avatarUrl: trimDataUri(m.avatarUrl),
        imageUrl: trimDataUri(m.imageUrl),
        videoUrl: trimDataUri(m.videoUrl),
        voiceUrl: trimDataUri(m.voiceUrl),
      })),
      directMessages: state.directMessages.slice(-opts.dmLimit).map((m) => ({
        ...m,
        attachmentUrl: trimDataUri(m.attachmentUrl),
        voiceUrl: trimDataUri(m.voiceUrl),
      })),
      streamVideos: state.streamVideos.map((v) => ({
        ...v,
        videoUrl: trimDataUri(v.videoUrl) || v.videoUrl.slice(0, 500),
        thumbnailUrl: trimDataUri(v.thumbnailUrl),
      })),
      notes: state.notes.slice(-opts.noteLimit).map((n) => ({
        ...n,
        avatarUrl: trimDataUri(n.avatarUrl),
        imageUrl: trimDataUri(n.imageUrl),
      })),
    };
    return JSON.stringify(compact);
  };

  const tiers = [
    { spaceLimit: 500, dmLimit: 350, noteLimit: 200, stripSignalImages: false },
    { spaceLimit: 150, dmLimit: 120, noteLimit: 80, stripSignalImages: false },
    { spaceLimit: 40, dmLimit: 30, noteLimit: 40, stripSignalImages: true },
    { spaceLimit: 10, dmLimit: 10, noteLimit: 15, stripSignalImages: true },
  ];

  for (const tier of tiers) {
    const candidate = makeCompact(tier);
    if (Buffer.byteLength(candidate, "utf8") <= 850_000) {
      return candidate;
    }
  }
  return makeCompact({
    spaceLimit: 0,
    dmLimit: 0,
    noteLimit: 0,
    stripSignalImages: true,
  });
}

function savePlatformState(syncRemote = true): void {
  state.updatedAt = new Date().toISOString();
  try {
    const fp = getPlatformFilePath();
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    const tmp = `${fp}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf-8");
    fs.renameSync(tmp, fp);
  } catch {
    // non-fatal disk fallback
  }

  if (syncRemote) {
    const { convexClient, fireConvexWrite } = getPlatformConvexSync();
    if (convexClient) {
      const payloadJson = buildCompactSnapshotJson();
      const updatedAt = state.updatedAt;
      fireConvexWrite(
        () =>
          convexClient.mutation("tradingMemory.upsertPlatformSnapshot", {
            snapshotKey: "main",
            payloadJson,
            updatedAt,
          }),
        { optionalSchema: true, label: "upsertPlatformSnapshot" }
      );
    }
  }
}

function fireConvexTableWrite(
  fn: (client: NonNullable<ReturnType<typeof getPlatformConvexSync>["convexClient"]>) => Promise<unknown>,
  opts?: { optionalSchema?: boolean; label?: string }
): void {
  const { convexClient, fireConvexWrite } = getPlatformConvexSync();
  if (convexClient) {
    fireConvexWrite(() => fn(convexClient), opts);
  }
}

async function mutateWithLegacyFallback(
  runPrimary: () => Promise<unknown>,
  runFallback?: () => Promise<unknown>
): Promise<unknown> {
  try {
    return await runPrimary();
  } catch (err) {
    if (!runFallback || !isMissingConvexFunctionError(err)) {
      throw err;
    }
    return await runFallback();
  }
}

function isSafeMediaUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^(\/assets\/|https:\/\/|http:\/\/|\/api\/media\/|data:image\/|data:video\/|data:audio\/|data:application\/pdf)/i.test(trimmed)) {
    return trimmed.slice(0, 600_000);
  }
  return undefined;
}

function syncSignalToConvex(sig: PublishedSignalRecord): void {
  const baseArgs = {
    signalId: sig.id,
    symbol: sig.symbol,
    category: sig.category,
    direction: sig.direction,
    timeframe: sig.timeframe,
    tier: sig.tier,
    status: sig.status,
    outcomeStatus: sig.outcomeStatus,
    confidenceScore: sig.confidenceScore,
    previewSummary: sig.previewSummary,
    entryZone: sig.entryZone,
    stopLoss: sig.stopLoss,
    takeProfit1: sig.takeProfit1,
    takeProfit2: sig.takeProfit2,
    riskRewardRatio: sig.riskRewardRatio,
    invalidationLevel: sig.invalidationLevel,
    marketContext: sig.marketContext,
    educationalExplanation: sig.educationalExplanation,
    ictSmcEvidence: sig.ictSmcEvidence,
    chartImageUrl: sig.chartImageUrl,
    createdById: sig.createdById,
    createdByName: sig.createdByName,
    approvedById: sig.approvedById,
    publishedAt: sig.publishedAt,
    commentsJson: JSON.stringify(sig.comments || []),
    createdAt: sig.createdAt,
    updatedAt: sig.updatedAt,
  };
  const safeFallbackImage =
    sig.chartImageUrl && sig.chartImageUrl.startsWith("data:") && sig.chartImageUrl.length > 200_000
      ? undefined
      : sig.chartImageUrl;

  fireConvexTableWrite(
    (c) =>
      mutateWithLegacyFallback(
        () =>
          c.mutation("platformTables.upsertSignal", {
            ...baseArgs,
            takeProfit3: sig.takeProfit3,
            estimatedDuration: sig.estimatedDuration,
            isLongTermSetup: sig.isLongTermSetup,
            leverage: sig.leverage,
            breakevenRule: sig.breakevenRule,
            capitalAllocationPct: sig.capitalAllocationPct,
            executionNote: sig.executionNote,
          }),
        () =>
          c.mutation("platformTables.upsertSignal", {
            ...baseArgs,
            chartImageUrl: safeFallbackImage,
          })
      ),
    { optionalSchema: true, label: "upsertSignal" }
  );
}

function syncNoteToConvex(note: UserNote): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertNote", {
        noteId: note.id,
        userId: note.userId,
        userName: note.userName,
        userHandle: note.userHandle,
        userRole: note.userRole,
        avatarColor: note.avatarColor,
        avatarUrl: note.avatarUrl || undefined,
        text: note.text,
        imageUrl: note.imageUrl || undefined,
        symbolTag: note.symbolTag || undefined,
        visibility: note.visibility,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
        expiresAt: note.expiresAt,
      }),
    { optionalSchema: true, label: "upsertNote" }
  );
}

function syncSpaceReadToConvex(userId: string, spaceId: string, lastReadAt: string): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertSpaceRead", {
        readKey: `${userId}:${spaceId}`,
        userId,
        spaceId,
        lastReadAt,
      }),
    { optionalSchema: true, label: "upsertSpaceRead" }
  );
}

function syncReportToConvex(rep: ContentReport): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertContentReport", {
        reportId: rep.id,
        targetType: rep.targetType,
        targetId: rep.targetId,
        spaceId: rep.spaceId || undefined,
        reporterId: rep.reporterId,
        reporterName: rep.reporterName,
        reason: rep.reason,
        snippet: rep.snippet || undefined,
        status: rep.status,
        resolutionNote: rep.resolutionNote || undefined,
        createdAt: rep.createdAt,
        resolvedAt: rep.resolvedAt || undefined,
      }),
    { optionalSchema: true, label: "upsertContentReport" }
  );
}

function syncCourseToConvex(course: AcademyCourse): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertAcademyCourse", {
        courseId: course.id,
        title: course.title,
        slug: course.slug,
        category: course.category,
        level: course.level,
        accessTier: course.accessTier,
        description: course.description,
        coverImageUrl: course.coverImageUrl || undefined,
        instructorId: course.instructorId,
        instructorName: course.instructorName,
        published: course.published,
        xpReward: course.xpReward,
        sortOrder: course.sortOrder,
        createdAt: course.createdAt,
        updatedAt: course.updatedAt,
      }),
    { optionalSchema: true, label: "upsertAcademyCourse" }
  );
}

function syncModuleToConvex(mod: AcademyModule): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertAcademyModule", {
        moduleId: mod.id,
        courseId: mod.courseId,
        title: mod.title,
        description: mod.description,
        orderIndex: mod.orderIndex,
      }),
    { optionalSchema: true, label: "upsertAcademyModule" }
  );
}

function syncLessonToConvex(lesson: AcademyLesson): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertAcademyLesson", {
        lessonId: lesson.id,
        moduleId: lesson.moduleId,
        courseId: lesson.courseId,
        title: lesson.title,
        summary: lesson.summary,
        contentMarkdown: lesson.contentMarkdown,
        videoUrl: lesson.videoUrl || undefined,
        durationMinutes: lesson.durationMinutes,
        orderIndex: lesson.orderIndex,
        isFreePreview: lesson.isFreePreview,
      }),
    { optionalSchema: true, label: "upsertAcademyLesson" }
  );
}

function syncEnrollmentToConvex(enr: CourseEnrollment): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertCourseEnrollment", {
        enrollmentId: enr.id,
        userId: enr.userId,
        courseId: enr.courseId,
        enrolledAt: enr.enrolledAt,
        completedLessonIds: enr.completedLessonIds,
        lastLessonId: enr.lastLessonId || undefined,
        completedAt: enr.completedAt || undefined,
      }),
    { optionalSchema: true, label: "upsertCourseEnrollment" }
  );
}

function syncLessonNoteToConvex(note: LessonNote): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertLessonNote", {
        userId: note.userId,
        lessonId: note.lessonId,
        note: note.note,
        updatedAt: note.updatedAt,
      }),
    { optionalSchema: true, label: "upsertLessonNote" }
  );
}

function syncLessonQuestionToConvex(q: LessonQuestion): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertLessonQuestion", {
        questionId: q.id,
        lessonId: q.lessonId,
        courseId: q.courseId,
        userId: q.userId,
        userName: q.userName,
        userRole: q.userRole,
        question: q.question,
        answer: q.answer || undefined,
        answeredByName: q.answeredByName || undefined,
        createdAt: q.createdAt,
        answeredAt: q.answeredAt || undefined,
      }),
    { optionalSchema: true, label: "upsertLessonQuestion" }
  );
}

function syncUpcomingClassToConvex(cls: UpcomingLiveClass): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertUpcomingClass", {
        classId: cls.id,
        title: cls.title,
        topic: cls.topic,
        category: cls.category,
        instructorId: cls.instructorId,
        instructorName: cls.instructorName,
        scheduledAt: cls.scheduledAt,
        durationMinutes: cls.durationMinutes,
        accessTier: cls.accessTier,
        joinUrl: cls.joinUrl || undefined,
        description: cls.description,
        createdAt: cls.createdAt,
      }),
    { optionalSchema: true, label: "upsertUpcomingClass" }
  );
}

function syncStreamVideoToConvex(v: StreamVideoItem): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertStreamVideo", {
        videoId: v.id,
        title: v.title,
        caption: v.caption,
        category: v.category,
        videoUrl: v.videoUrl,
        thumbnailUrl: v.thumbnailUrl || undefined,
        creatorId: v.creatorId,
        creatorName: v.creatorName,
        creatorHandle: v.creatorHandle,
        creatorRole: v.creatorRole,
        accessTier: v.accessTier,
        likesUserIds: v.likesUserIds,
        viewsCount: v.viewsCount,
        sharesCount: v.sharesCount,
        commentsJson: JSON.stringify(v.comments || []),
        createdAt: v.createdAt,
      }),
    { optionalSchema: true, label: "upsertStreamVideo" }
  );
}

function syncChallengeToConvex(ch: LearningChallenge): void {
  const baseArgs = {
    challengeId: ch.id,
    title: ch.title,
    description: ch.description,
    type: ch.type,
    status: ch.status,
    accessTier: ch.accessTier,
    xpReward: ch.xpReward,
    badgeTitle: ch.badgeTitle,
    startsAt: ch.startsAt,
    endsAt: ch.endsAt,
    questionsJson: JSON.stringify(ch.questions || []),
    createdById: ch.createdById,
    createdAt: ch.createdAt,
  };
  fireConvexTableWrite(
    (c) =>
      mutateWithLegacyFallback(
        () =>
          c.mutation("platformTables.upsertChallenge", {
            ...baseArgs,
            taskChecklist: ch.taskChecklist || [],
          }),
        () => c.mutation("platformTables.upsertChallenge", baseArgs)
      ),
    { optionalSchema: true, label: "upsertChallenge" }
  );
}

function syncChallengeSubmissionToConvex(sub: ChallengeSubmission): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertChallengeSubmission", {
        submissionId: sub.id,
        challengeId: sub.challengeId,
        userId: sub.userId,
        userName: sub.userName,
        scorePct: sub.scorePct,
        correctCount: sub.correctCount,
        totalQuestions: sub.totalQuestions,
        xpAwarded: sub.xpAwarded,
        reflectionNote: sub.reflectionNote || undefined,
        submittedAt: sub.submittedAt,
      }),
    { optionalSchema: true, label: "upsertChallengeSubmission" }
  );
}

function syncAnnouncementToConvex(ann: PlatformAnnouncement): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertAnnouncement", {
        announcementId: ann.id,
        title: ann.title,
        body: ann.body,
        tag: ann.tag,
        ctaLabel: ann.ctaLabel || undefined,
        ctaTab: ann.ctaTab || undefined,
        pinned: ann.pinned,
        createdByName: ann.createdByName,
        createdAt: ann.createdAt,
      }),
    { optionalSchema: true, label: "upsertAnnouncement" }
  );
}

function syncPaymentTransactionToConvex(tx: PaystackTransactionRecord): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertPaymentTransaction", {
        txId: tx.id,
        reference: tx.reference,
        userId: tx.userId,
        userEmail: tx.userEmail,
        userName: tx.userName,
        planCode: tx.planCode,
        amountNgn: tx.amountNgn,
        amountKobo: tx.amountKobo,
        currency: tx.currency,
        status: tx.status,
        channel: tx.channel || undefined,
        authorizationUrl: tx.authorizationUrl || undefined,
        verifiedAt: tx.verifiedAt || undefined,
        createdAt: tx.createdAt,
      }),
    { optionalSchema: true, label: "upsertPaymentTransaction" }
  );
}

function syncStudentAiSessionToConvex(sess: StudentAiSession): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertStudentAiSession", {
        sessionId: sess.id,
        userId: sess.userId,
        title: sess.title,
        turnsJson: JSON.stringify(sess.turns || []),
        createdAt: sess.createdAt,
        updatedAt: sess.updatedAt,
      }),
    { optionalSchema: true, label: "upsertStudentAiSession" }
  );
}

function syncCommunitySpaceToConvex(spc: CommunitySpace): void {
  const baseArgs = {
    spaceId: spc.id,
    name: spc.name,
    slug: spc.slug,
    category: spc.category,
    description: spc.description,
    accessTier: spc.accessTier,
    postPermission: spc.postPermission,
    pinnedNotice: spc.pinnedNotice,
    createdAt: spc.createdAt,
    updatedAt: spc.updatedAt,
  };
  fireConvexTableWrite(
    (c) =>
      mutateWithLegacyFallback(
        () =>
          c.mutation("platformTables.upsertCommunitySpace", {
            ...baseArgs,
            avatarUrl: spc.avatarUrl,
          }),
        () => c.mutation("platformTables.upsertCommunitySpace", baseArgs)
      ),
    { optionalSchema: true, label: "upsertCommunitySpace" }
  );
}

function syncCommunityMessageToConvex(msg: CommunityMessage): void {
  const coreArgs = {
    messageId: msg.id,
    spaceId: msg.spaceId,
    userId: msg.userId,
    userName: msg.userName,
    userHandle: msg.userHandle,
    userRole: msg.userRole,
    avatarColor: msg.avatarColor,
    avatarUrl: msg.avatarUrl,
    text: msg.text,
    imageUrl: msg.imageUrl,
    reactionsJson: JSON.stringify(msg.reactions || {}),
    isPinned: msg.isPinned,
    editedAt: msg.editedAt,
    createdAt: msg.createdAt,
  };
  fireConvexTableWrite(
    (c) =>
      mutateWithLegacyFallback(
        () =>
          c.mutation("platformTables.upsertCommunityMessage", {
            ...coreArgs,
            videoUrl: msg.videoUrl,
            voiceUrl: msg.voiceUrl,
            voiceDurationSec: msg.voiceDurationSec,
            fileName: msg.fileName,
            fileSizeBytes: msg.fileSizeBytes,
            replyToId: msg.replyToId,
            replyPreviewJson: msg.replyPreview ? JSON.stringify(msg.replyPreview) : undefined,
            repostedBy: msg.repostedBy,
            bookmarkedBy: msg.bookmarkedBy,
            forwardedFromJson: msg.forwardedFrom ? JSON.stringify(msg.forwardedFrom) : undefined,
            pollJson: msg.poll ? JSON.stringify(msg.poll) : undefined,
          }),
        () => c.mutation("platformTables.upsertCommunityMessage", coreArgs)
      ),
    { optionalSchema: true, label: "upsertCommunityMessage" }
  );
}

function syncDirectThreadToConvex(thread: DirectMessageThread): void {
  fireConvexTableWrite(
    (c) =>
      c.mutation("platformTables.upsertDirectThread", {
        threadId: thread.id,
        participantIds: thread.participantIds,
        subject: thread.subject,
        department: thread.department,
        lastMessageText: thread.lastMessageText,
        lastMessageAt: thread.lastMessageAt,
        unreadByUserJson: JSON.stringify(thread.unreadByUser || {}),
        createdAt: thread.createdAt,
      }),
    { optionalSchema: true, label: "upsertDirectThread" }
  );
}

function syncDirectMessageToConvex(msg: DirectMessageRecord): void {
  const coreArgs = {
    messageId: msg.id,
    threadId: msg.threadId,
    senderId: msg.senderId,
    senderName: msg.senderName,
    senderRole: msg.senderRole,
    text: msg.text,
    attachmentUrl: msg.attachmentUrl,
    attachmentType: msg.attachmentType,
    readBy: msg.readBy,
    createdAt: msg.createdAt,
  };
  fireConvexTableWrite(
    (c) =>
      mutateWithLegacyFallback(
        () =>
          c.mutation("platformTables.upsertDirectMessage", {
            ...coreArgs,
            voiceUrl: msg.voiceUrl,
            voiceDurationSec: msg.voiceDurationSec,
            fileName: msg.fileName,
            fileSizeBytes: msg.fileSizeBytes,
            replyToId: msg.replyToId,
            replyPreviewJson: msg.replyPreview ? JSON.stringify(msg.replyPreview) : undefined,
            reactionsJson: msg.reactions ? JSON.stringify(msg.reactions) : undefined,
            forwardedFromJson: msg.forwardedFrom ? JSON.stringify(msg.forwardedFrom) : undefined,
            isPinned: Boolean(msg.isPinned),
            editedAt: msg.editedAt,
          }),
        () => c.mutation("platformTables.upsertDirectMessage", coreArgs)
      ),
    { optionalSchema: true, label: "upsertDirectMessage" }
  );
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function initPlatformStore(): Promise<void> {
  loadPlatformFromDisk();
  if (initializedFromConvex) return;
  const { convexClient } = getPlatformConvexSync();
  if (!convexClient) return;

  try {
    const [snap, tables] = await Promise.all([
      convexClient
        .query("tradingMemory.getPlatformSnapshot", { snapshotKey: "main" })
        .catch((err) => {
          console.warn("[Supabase] getPlatformSnapshot warning:", err instanceof Error ? err.message : String(err));
          return null;
        }) as Promise<{ payloadJson?: string; updatedAt?: string } | null>,
      convexClient
        .query("platformTables.listPlatformTablesState", {})
        .catch((err) => {
          console.warn("[Supabase] listPlatformTablesState warning:", err instanceof Error ? err.message : String(err));
          return null;
        }) as Promise<Record<string, any[]> | null>,
    ]);

    if (snap?.payloadJson) {
      const parsed = JSON.parse(snap.payloadJson) as Partial<PlatformStateData>;
      const remoteTs = Date.parse(parsed.updatedAt || snap.updatedAt || "0");
      const localTs = Date.parse(state.updatedAt || "0");
      const localIsFresh =
        !state.updatedAt ||
        (state.signals.length === 0 &&
          state.courses.length === 0 &&
          state.spaceMessages.length === 0 &&
          state.directMessages.length === 0 &&
          state.announcements.length === 0 &&
          state.challenges.length === 0 &&
          state.notes.length === 0);
      if (localIsFresh || (Number.isFinite(remoteTs) && (!Number.isFinite(localTs) || remoteTs >= localTs))) {
        state = {
          ...createEmptyPlatformState(),
          ...parsed,
          spaces:
            Array.isArray(parsed.spaces) && parsed.spaces.length > 0
              ? parsed.spaces
              : defaultCoreCommunitySpaces(),
          notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        };
        mergeMissingCoreSpaces(state);
      }
    }

    if (tables) {
      const preferRemoteById = <T extends { id: string }>(arr: T[], incoming: T[]) => {
        const map = new Map(arr.map((item) => [item.id, item]));
        for (const row of incoming) {
          if (row?.id) map.set(row.id, row);
        }
        return Array.from(map.values());
      };

      if (Array.isArray(tables.notes) && tables.notes.length > 0) {
        const mappedNotes: UserNote[] = tables.notes.map((r) => ({
          id: r.noteId,
          userId: r.userId,
          userName: r.userName,
          userHandle: r.userHandle,
          userRole: r.userRole,
          avatarColor: r.avatarColor,
          avatarUrl: r.avatarUrl || undefined,
          text: r.text,
          imageUrl: r.imageUrl || undefined,
          symbolTag: r.symbolTag || undefined,
          visibility:
            r.visibility === "private" || r.visibility === "followers" ? r.visibility : "everyone",
          createdAt: r.createdAt,
          updatedAt: r.updatedAt || r.createdAt,
          expiresAt: r.expiresAt,
        }));
        state.notes = preferRemoteById(state.notes, mappedNotes);
      }

      if (Array.isArray(tables.spaceReads) && tables.spaceReads.length > 0) {
        for (const r of tables.spaceReads) {
          if (!r?.userId || !r?.spaceId || !r?.lastReadAt) continue;
          if (!state.spaceReadMap[r.userId]) state.spaceReadMap[r.userId] = {};
          const existing = state.spaceReadMap[r.userId][r.spaceId];
          if (!existing || r.lastReadAt > existing) {
            state.spaceReadMap[r.userId][r.spaceId] = r.lastReadAt;
          }
        }
      }

      if (Array.isArray(tables.signals) && tables.signals.length > 0) {
        const existingById = new Map(state.signals.map((s) => [s.id, s]));
        const mappedSignals: PublishedSignalRecord[] = tables.signals.map((r) => {
          const snapSig = existingById.get(r.signalId);
          const sameOrNewerSnap = Boolean(snapSig && (!r.updatedAt || snapSig.updatedAt >= r.updatedAt));
          return {
            id: r.signalId,
            symbol: r.symbol,
            category: r.category,
            direction: r.direction,
            timeframe: r.timeframe,
            tier: r.tier,
            status: r.status,
            outcomeStatus: r.outcomeStatus,
            confidenceScore: r.confidenceScore,
            previewSummary: r.previewSummary,
            entryZone: r.entryZone,
            stopLoss: r.stopLoss,
            takeProfit1: r.takeProfit1,
            takeProfit2: r.takeProfit2 || undefined,
            takeProfit3: r.takeProfit3 || (sameOrNewerSnap ? snapSig?.takeProfit3 : undefined) || undefined,
            estimatedDuration:
              r.estimatedDuration || (sameOrNewerSnap ? snapSig?.estimatedDuration : undefined) || undefined,
            isLongTermSetup:
              typeof r.isLongTermSetup === "boolean"
                ? r.isLongTermSetup
                : sameOrNewerSnap
                  ? Boolean(snapSig?.isLongTermSetup)
                  : false,
            leverage: isCryptoSignalCategory(r.category, r.symbol)
              ? r.leverage || (sameOrNewerSnap ? snapSig?.leverage : undefined) || undefined
              : undefined,
            breakevenRule: !isCryptoSignalCategory(r.category, r.symbol)
              ? r.breakevenRule || (sameOrNewerSnap ? snapSig?.breakevenRule : undefined) || undefined
              : undefined,
            capitalAllocationPct:
              r.capitalAllocationPct ||
              (sameOrNewerSnap ? snapSig?.capitalAllocationPct : undefined) ||
              undefined,
            executionNote:
              r.executionNote || (sameOrNewerSnap ? snapSig?.executionNote : undefined) || undefined,
            riskRewardRatio: r.riskRewardRatio,
            invalidationLevel: r.invalidationLevel,
            marketContext: r.marketContext,
            educationalExplanation: r.educationalExplanation,
            ictSmcEvidence: Array.isArray(r.ictSmcEvidence) ? r.ictSmcEvidence : [],
            chartImageUrl: r.chartImageUrl || (sameOrNewerSnap ? snapSig?.chartImageUrl : undefined) || undefined,
            createdById: r.createdById,
            createdByName: r.createdByName,
            approvedById: r.approvedById || undefined,
            publishedAt: r.publishedAt || undefined,
            comments: safeJsonParse(r.commentsJson, []),
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          };
        });
        state.signals = preferRemoteById(state.signals, mappedSignals);
      }

      if (Array.isArray(tables.communitySpaces) && tables.communitySpaces.length > 0) {
        const mappedSpaces: CommunitySpace[] = tables.communitySpaces.map((r) => ({
          id: r.spaceId,
          name: r.name,
          slug: r.slug,
          category: r.category,
          description: r.description,
          avatarUrl: r.avatarUrl || undefined,
          accessTier: r.accessTier,
          postPermission: r.postPermission,
          pinnedNotice: r.pinnedNotice || undefined,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }));
        state.spaces = preferRemoteById(state.spaces, mappedSpaces);
        mergeMissingCoreSpaces(state);
      }

      if (Array.isArray(tables.communityMessages) && tables.communityMessages.length > 0) {
        const mappedMsgs: CommunityMessage[] = tables.communityMessages.map((r) => ({
          id: r.messageId,
          spaceId: r.spaceId,
          userId: r.userId,
          userName: r.userName,
          userHandle: r.userHandle,
          userRole: r.userRole,
          avatarColor: r.avatarColor,
          avatarUrl: r.avatarUrl || undefined,
          text: r.text,
          imageUrl: r.imageUrl || undefined,
          videoUrl: r.videoUrl || undefined,
          voiceUrl: r.voiceUrl || undefined,
          voiceDurationSec: r.voiceDurationSec,
          fileName: r.fileName || undefined,
          fileSizeBytes: r.fileSizeBytes,
          replyToId: r.replyToId || undefined,
          replyPreview: safeJsonParse(r.replyPreviewJson, undefined),
          reactions: safeJsonParse(r.reactionsJson, {}),
          repostedBy: Array.isArray(r.repostedBy) ? r.repostedBy : undefined,
          bookmarkedBy: Array.isArray(r.bookmarkedBy) ? r.bookmarkedBy : undefined,
          forwardedFrom: safeJsonParse(r.forwardedFromJson, undefined),
          poll: safeJsonParse(r.pollJson, undefined),
          isPinned: Boolean(r.isPinned),
          editedAt: r.editedAt || undefined,
          createdAt: r.createdAt,
        }));
        state.spaceMessages = preferRemoteById(state.spaceMessages, mappedMsgs);
      }

      if (Array.isArray(tables.contentReports) && tables.contentReports.length > 0) {
        const mappedReports: ContentReport[] = tables.contentReports.map((r) => ({
          id: r.reportId,
          targetType: r.targetType,
          targetId: r.targetId,
          spaceId: r.spaceId || undefined,
          reporterId: r.reporterId,
          reporterName: r.reporterName,
          reason: r.reason,
          snippet: r.snippet || undefined,
          status: r.status,
          resolutionNote: r.resolutionNote || undefined,
          createdAt: r.createdAt,
          resolvedAt: r.resolvedAt || undefined,
        }));
        state.reports = preferRemoteById(state.reports, mappedReports);
      }

      if (Array.isArray(tables.directThreads) && tables.directThreads.length > 0) {
        const mappedThreads: DirectMessageThread[] = tables.directThreads.map((r) => ({
          id: r.threadId,
          participantIds: Array.isArray(r.participantIds) ? r.participantIds : [],
          subject: r.subject || undefined,
          department: r.department || undefined,
          lastMessageText: r.lastMessageText,
          lastMessageAt: r.lastMessageAt,
          unreadByUser: safeJsonParse(r.unreadByUserJson, {}),
          createdAt: r.createdAt,
        }));
        state.directThreads = preferRemoteById(state.directThreads, mappedThreads);
      }

      if (Array.isArray(tables.directMessages) && tables.directMessages.length > 0) {
        const mappedDms: DirectMessageRecord[] = tables.directMessages.map((r) => ({
          id: r.messageId,
          threadId: r.threadId,
          senderId: r.senderId,
          senderName: r.senderName,
          senderRole: r.senderRole,
          text: r.text,
          attachmentUrl: r.attachmentUrl || undefined,
          attachmentType: r.attachmentType || undefined,
          voiceUrl: r.voiceUrl || undefined,
          voiceDurationSec: r.voiceDurationSec,
          fileName: r.fileName || undefined,
          fileSizeBytes: r.fileSizeBytes,
          replyToId: r.replyToId || undefined,
          replyPreview: safeJsonParse(r.replyPreviewJson, undefined),
          reactions: safeJsonParse(r.reactionsJson, undefined),
          forwardedFrom: safeJsonParse(r.forwardedFromJson, undefined),
          isPinned: Boolean(r.isPinned),
          editedAt: r.editedAt || undefined,
          readBy: Array.isArray(r.readBy) ? r.readBy : [],
          createdAt: r.createdAt,
        }));
        state.directMessages = preferRemoteById(state.directMessages, mappedDms);
      }

      if (Array.isArray(tables.academyCourses) && tables.academyCourses.length > 0) {
        const mappedCourses: AcademyCourse[] = tables.academyCourses.map((r) => ({
          id: r.courseId,
          title: r.title,
          slug: r.slug,
          category: r.category,
          level: r.level,
          accessTier: r.accessTier,
          description: r.description,
          coverImageUrl: r.coverImageUrl || undefined,
          instructorId: r.instructorId,
          instructorName: r.instructorName,
          published: Boolean(r.published),
          xpReward: r.xpReward,
          sortOrder: Number(r.sortOrder ?? 0),
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }));
        state.courses = preferRemoteById(state.courses, mappedCourses);
      }

      if (Array.isArray(tables.academyModules) && tables.academyModules.length > 0) {
        const mappedMods: AcademyModule[] = tables.academyModules.map((r) => ({
          id: r.moduleId,
          courseId: r.courseId,
          title: r.title,
          description: r.description,
          orderIndex: r.orderIndex,
        }));
        state.modules = preferRemoteById(state.modules, mappedMods);
      }

      if (Array.isArray(tables.academyLessons) && tables.academyLessons.length > 0) {
        const mappedLessons: AcademyLesson[] = tables.academyLessons.map((r) => ({
          id: r.lessonId,
          moduleId: r.moduleId,
          courseId: r.courseId,
          title: r.title,
          summary: r.summary,
          contentMarkdown: r.contentMarkdown,
          videoUrl: r.videoUrl || undefined,
          durationMinutes: r.durationMinutes,
          orderIndex: r.orderIndex,
          isFreePreview: Boolean(r.isFreePreview),
        }));
        state.lessons = preferRemoteById(state.lessons, mappedLessons);
      }

      if (Array.isArray(tables.courseEnrollments) && tables.courseEnrollments.length > 0) {
        const mappedEnrollments: CourseEnrollment[] = tables.courseEnrollments.map((r) => ({
          id: r.enrollmentId,
          userId: r.userId,
          courseId: r.courseId,
          enrolledAt: r.enrolledAt,
          completedLessonIds: Array.isArray(r.completedLessonIds) ? r.completedLessonIds : [],
          lastLessonId: r.lastLessonId || undefined,
          completedAt: r.completedAt || undefined,
        }));
        state.enrollments = preferRemoteById(state.enrollments, mappedEnrollments);
      }

      if (Array.isArray(tables.lessonNotes) && tables.lessonNotes.length > 0) {
        const noteMap = new Map(state.lessonNotes.map((n) => [`${n.userId}:${n.lessonId}`, n]));
        for (const r of tables.lessonNotes) {
          if (r?.userId && r?.lessonId) {
            noteMap.set(`${r.userId}:${r.lessonId}`, {
              userId: r.userId,
              lessonId: r.lessonId,
              note: r.note,
              updatedAt: r.updatedAt,
            });
          }
        }
        state.lessonNotes = Array.from(noteMap.values());
      }

      if (Array.isArray(tables.lessonQuestions) && tables.lessonQuestions.length > 0) {
        const mappedQs: LessonQuestion[] = tables.lessonQuestions.map((r) => ({
          id: r.questionId,
          lessonId: r.lessonId,
          courseId: r.courseId,
          userId: r.userId,
          userName: r.userName,
          userRole: r.userRole,
          question: r.question,
          answer: r.answer || undefined,
          answeredByName: r.answeredByName || undefined,
          createdAt: r.createdAt,
          answeredAt: r.answeredAt || undefined,
        }));
        state.lessonQuestions = preferRemoteById(state.lessonQuestions, mappedQs);
      }

      if (Array.isArray(tables.upcomingClasses) && tables.upcomingClasses.length > 0) {
        const mappedClasses: UpcomingLiveClass[] = tables.upcomingClasses.map((r) => ({
          id: r.classId,
          title: r.title,
          topic: r.topic,
          category: r.category,
          instructorId: r.instructorId,
          instructorName: r.instructorName,
          scheduledAt: r.scheduledAt,
          durationMinutes: r.durationMinutes,
          accessTier: r.accessTier,
          joinUrl: r.joinUrl || undefined,
          description: r.description,
          createdAt: r.createdAt,
        }));
        state.upcomingClasses = preferRemoteById(state.upcomingClasses, mappedClasses);
      }

      if (Array.isArray(tables.streamVideos) && tables.streamVideos.length > 0) {
        const mappedVideos: StreamVideoItem[] = tables.streamVideos.map((r) => ({
          id: r.videoId,
          title: r.title,
          caption: r.caption,
          category: r.category,
          videoUrl: r.videoUrl,
          thumbnailUrl: r.thumbnailUrl || undefined,
          creatorId: r.creatorId,
          creatorName: r.creatorName,
          creatorHandle: r.creatorHandle,
          creatorRole: r.creatorRole,
          accessTier: r.accessTier,
          likesUserIds: Array.isArray(r.likesUserIds) ? r.likesUserIds : [],
          viewsCount: r.viewsCount || 0,
          sharesCount: r.sharesCount || 0,
          comments: safeJsonParse(r.commentsJson, []),
          createdAt: r.createdAt,
        }));
        state.streamVideos = preferRemoteById(state.streamVideos, mappedVideos);
      }

      if (Array.isArray(tables.challenges) && tables.challenges.length > 0) {
        const mappedChallenges: LearningChallenge[] = tables.challenges.map((r) => ({
          id: r.challengeId,
          title: r.title,
          description: r.description,
          type: r.type,
          status: r.status,
          accessTier: r.accessTier,
          xpReward: r.xpReward,
          badgeTitle: r.badgeTitle,
          startsAt: r.startsAt,
          endsAt: r.endsAt,
          questions: safeJsonParse(r.questionsJson, []),
          taskChecklist: Array.isArray(r.taskChecklist) ? r.taskChecklist : [],
          createdById: r.createdById,
          createdAt: r.createdAt,
        }));
        state.challenges = preferRemoteById(state.challenges, mappedChallenges);
      }

      if (Array.isArray(tables.challengeSubmissions) && tables.challengeSubmissions.length > 0) {
        const mappedSubs: ChallengeSubmission[] = tables.challengeSubmissions.map((r) => ({
          id: r.submissionId,
          challengeId: r.challengeId,
          userId: r.userId,
          userName: r.userName,
          scorePct: r.scorePct,
          correctCount: r.correctCount,
          totalQuestions: r.totalQuestions,
          xpAwarded: r.xpAwarded,
          reflectionNote: r.reflectionNote || undefined,
          submittedAt: r.submittedAt,
        }));
        state.challengeSubmissions = preferRemoteById(state.challengeSubmissions, mappedSubs);
      }

      if (Array.isArray(tables.announcements) && tables.announcements.length > 0) {
        const mappedAnns: PlatformAnnouncement[] = tables.announcements.map((r) => ({
          id: r.announcementId,
          title: r.title,
          body: r.body,
          tag: r.tag,
          ctaLabel: r.ctaLabel || undefined,
          ctaTab: r.ctaTab || undefined,
          pinned: Boolean(r.pinned),
          createdByName: r.createdByName,
          createdAt: r.createdAt,
        }));
        state.announcements = preferRemoteById(state.announcements, mappedAnns);
      }

      if (Array.isArray(tables.paymentTransactions) && tables.paymentTransactions.length > 0) {
        const mappedTxs: PaystackTransactionRecord[] = tables.paymentTransactions.map((r) => ({
          id: r.txId,
          reference: r.reference,
          userId: r.userId,
          userEmail: r.userEmail,
          userName: r.userName,
          planCode: r.planCode,
          amountNgn: r.amountNgn,
          amountKobo: r.amountKobo,
          currency: r.currency,
          status: r.status,
          channel: r.channel || undefined,
          authorizationUrl: r.authorizationUrl || undefined,
          verifiedAt: r.verifiedAt || undefined,
          createdAt: r.createdAt,
        }));
        state.paymentTransactions = preferRemoteById(state.paymentTransactions, mappedTxs);
      }

      if (Array.isArray(tables.studentAiSessions) && tables.studentAiSessions.length > 0) {
        const mappedSai: StudentAiSession[] = tables.studentAiSessions.map((r) => ({
          id: r.sessionId,
          userId: r.userId,
          title: r.title,
          turns: safeJsonParse(r.turnsJson, []),
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }));
        state.studentAiSessions = preferRemoteById(state.studentAiSessions, mappedSai);
      }
    }

    // Ensure default core community spaces exist in Convex without clobbering user data
    for (const spc of state.spaces) {
      syncCommunitySpaceToConvex(spc);
    }
    savePlatformState(false);
    initializedFromConvex = true;
  } catch (err) {
    console.warn("[Convex] initPlatformStore fallback:", err instanceof Error ? err.message : String(err));
  }
}

loadPlatformFromDisk();

export function subscribePlatformEvents(
  listener: (event: PlatformRealtimeEvent) => void
): () => void {
  platformBus.on("event", listener);
  return () => {
    platformBus.off("event", listener);
  };
}

function emitPlatformEvent(evt: PlatformRealtimeEvent): void {
  platformBus.emit("event", evt);
}

// ============================================================================
// 1. SIGNALS CENTRE (Admin Publish Queue + Strict Student Paywall)
// ============================================================================

export function listPublishedSignalsForUser(
  user: UserProfile | null,
  filters?: { category?: string; tier?: "free" | "premium" }
): PublicSignalView[] {
  loadPlatformFromDisk();
  const hasPremium = user
    ? canAccessPremiumContent({
        role: user.role,
        membershipTier: user.membershipTier,
        premiumExpiresAt: user.premiumExpiresAt,
      })
    : false;

  return state.signals
    .filter((s) => s.status === "published")
    .filter((s) => !filters?.category || filters.category === "All" || s.category === filters.category)
    .filter((s) => !filters?.tier || s.tier === filters.tier)
    .slice()
    .sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt))
    .map((s) => sanitizeSignalForUser(s, hasPremium));
}

/**
 * Directions of signals still live on an instrument. Used to refuse a new
 * setup that would hedge against an existing call on the same symbol.
 */
export function listActiveSignalDirections(symbol: string): ("BUY" | "SELL")[] {
  loadPlatformFromDisk();
  const key = String(symbol ?? "").trim().toUpperCase();
  if (!key) return [];
  const terminal = new Set(["TP_HIT", "SL_HIT", "INVALIDATED", "CLOSED", "EXPIRED"]);
  return state.signals
    .filter((s) => String(s.symbol ?? "").trim().toUpperCase() === key)
    .filter((s) => s.status === "published" || s.status === "approved")
    .filter((s) => !terminal.has(String(s.outcomeStatus ?? "")))
    .map((s) => s.direction)
    .filter((d): d is "BUY" | "SELL" => d === "BUY" || d === "SELL");
}

export function getPublishedSignalDetailForUser(
  user: UserProfile | null,
  signalId: string
): PublicSignalView | null {
  loadPlatformFromDisk();
  const sig = state.signals.find((s) => s.id === signalId);
  if (!sig) return null;
  const isStaff = user ? isStaffRole(user.role) : false;
  if (sig.status !== "published" && !isStaff) return null;
  const hasPremium = user
    ? canAccessPremiumContent({
        role: user.role,
        membershipTier: user.membershipTier,
        premiumExpiresAt: user.premiumExpiresAt,
      })
    : false;
  return sanitizeSignalForUser(sig, hasPremium);
}

export function listAdminSignals(actingUser: UserProfile): PublishedSignalRecord[] {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required to view signal drafts.");
  }
  loadPlatformFromDisk();
  return state.signals
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function listActivePublishedSignals(): PublishedSignalRecord[] {
  loadPlatformFromDisk();
  return state.signals
    .filter((s) => s.status === "published" && s.outcomeStatus === "ACTIVE")
    .slice();
}

function parseEntryPriceForGate(raw?: string | null): number | null {
  if (!raw) return null;
  const matches = String(raw).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches
    .slice(0, 2)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  return nums.length === 2 ? (nums[0] + nums[1]) / 2 : nums[0];
}

function parseSinglePriceForGate(raw?: string | null): number | null {
  if (!raw) return null;
  const m = String(raw).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function validateSignalPublicationTrack(params: {
  status: PublishedSignalRecord["status"];
  publicationTrack: PublicationTrack;
  direction: "BUY" | "SELL";
  analysisStatus?: AnalysisDecisionStatus;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  publicationEligibility?: PublicationEligibility;
  wasWaitOrNoTrade?: boolean;
  entryZone?: string;
  stopLoss?: string;
  takeProfit1?: string;
  takeProfit2?: string;
  takeProfit3?: string;
  invalidationLevel?: string;
  triggerPrice?: number | null;
}): void {
  const {
    status,
    publicationTrack,
    direction,
    analysisStatus,
    institutionalGate,
    dataQuality,
    publicationEligibility,
    wasWaitOrNoTrade,
  } = params;

  if (status === "draft" || status === "under_review" || status === "archived" || publicationTrack === "private_review") {
    if (status === "published" && publicationTrack === "private_review") {
      throw new PublicationRestrictionError(
        "Private review analyses must remain drafts and cannot be published publicly."
      );
    }
    return;
  }

  if (publicationTrack === "educational_breakdown") {
    if (dataQuality && dataQuality.status === "DATA_ERROR") {
      throw new PublicationRestrictionError(
        `Cannot publish an Educational Breakdown when market data has DATA_ERROR (${dataQuality.errors[0] || "corrupt feed"}). Save as Private Review instead.`
      );
    }
    return;
  }

  // Strict server-side gate for Approved Signal publication
  if (wasWaitOrNoTrade) {
    throw new PublicationRestrictionError(
      "Cannot publish a NO TRADE / WAIT analysis as an Approved Signal. Save as Private Review or Educational Breakdown instead."
    );
  }
  if (dataQuality && (!dataQuality.isTradableData || dataQuality.status === "DATA_ERROR")) {
    throw new PublicationRestrictionError(
      `Publication blocked by data-quality gate: ${dataQuality.errors[0] || "DATA_ERROR"}.`
    );
  }
  if (analysisStatus && analysisStatus !== "QUALIFIED") {
    throw new PublicationRestrictionError(
      `Rejected/unqualified analysis (${analysisStatus}) cannot be published as an Approved Signal. Preserve it for Private Review or publish as an Educational Breakdown.`
    );
  }
  if (institutionalGate && !institutionalGate.passed) {
    throw new PublicationRestrictionError(
      `Approved Signal blocked by institutional gate: ${institutionalGate.mandatoryFailures[0] || institutionalGate.failedCriteria[0] || "Mandatory qualification rule failed."}`
    );
  }
  if (publicationEligibility && !publicationEligibility.canPublishApprovedSignal) {
    throw new PublicationRestrictionError(
      publicationEligibility.blockedReason || "Analysis is not eligible for Approved Signal publication."
    );
  }

  const entryPrice =
    params.triggerPrice && Number.isFinite(params.triggerPrice) && params.triggerPrice > 0
      ? params.triggerPrice
      : parseEntryPriceForGate(params.entryZone);
  const slPrice = parseSinglePriceForGate(params.stopLoss);
  const tp1Price = parseSinglePriceForGate(params.takeProfit1);
  const tp2Price = parseSinglePriceForGate(params.takeProfit2);
  const tp3Price = parseSinglePriceForGate(params.takeProfit3);
  const invPrice = parseSinglePriceForGate(params.invalidationLevel);

  if (entryPrice === null || slPrice === null || tp1Price === null) {
    throw new PublicationRestrictionError(
      "Approved Signals require valid numeric Entry, Stop Loss, and TP1 levels validated on the server before sending."
    );
  }
  const rrCheck = validateRiskRewardAndGeometry({
    direction,
    entryPrice,
    stopLoss: slPrice,
    takeProfit1: tp1Price,
    takeProfit2: tp2Price,
    takeProfit3: tp3Price,
    invalidationLevel: invPrice ?? slPrice,
    minRiskReward: institutionalGate?.minRiskReward ?? 2.0,
  });
  if (!rrCheck.validGeometry || !rrCheck.meetsMinimumRr) {
    throw new PublicationRestrictionError(
      `Approved Signal blocked by server Risk/Reward & geometry validation: ${rrCheck.errors.join(" ")}`
    );
  }
}

function notifyPublishedSignal(
  sig: PublishedSignalRecord,
  eventKind: "new_signal" | "outcome_update"
): void {
  // Never blast active trade-signal drop notifications for educational breakdowns of non-approved setups
  if (sig.publicationTrack === "educational_breakdown" || sig.publicationTrack === "private_review") {
    return;
  }
  const rrNumeric = Number.parseFloat(String(sig.riskRewardRatio || "").replace(/^1:/, ""));
  const cleanRr = Number.isFinite(rrNumeric) && rrNumeric > 0 ? rrNumeric : undefined;
  const signalBias = sig.direction === "SELL" ? "Bearish" : "Bullish";

  broadcastAppNotification({
    settingKey: "signals",
    buildForUser: (recipient) => {
      const hasPremium = canAccessPremiumContent({
        role: recipient.role,
        membershipTier: recipient.membershipTier,
        premiumExpiresAt: recipient.premiumExpiresAt,
      });
      const locked = sig.tier === "premium" && !hasPremium;

      if (eventKind === "new_signal") {
        const isCrypto = isCryptoSignalCategory(sig.category, sig.symbol);
        const resolvedLev = isCrypto && sig.leverage ? normalizeLeverageLabel(sig.leverage, "") : undefined;
        const resolvedBe = !isCrypto
          ? sig.breakevenRule || buildDefaultBreakevenRule(sig.entryZone, sig.takeProfit1)
          : undefined;
        const formattedCall = !locked
          ? formatSignalNotificationContent({
              symbol: sig.symbol,
              category: sig.category,
              direction: sig.direction,
              entryZone: sig.entryZone,
              leverage: resolvedLev,
              breakevenRule: resolvedBe,
              takeProfit1: sig.takeProfit1,
              takeProfit2: sig.takeProfit2,
              takeProfit3: sig.takeProfit3,
              stopLoss: sig.stopLoss,
              capitalAllocationPct: sig.capitalAllocationPct || undefined,
              executionNote: sig.executionNote || DEFAULT_SIGNAL_EXECUTION_NOTE,
            })
          : null;

        return {
          kind: "signal_drop",
          bias: signalBias,
          action: locked ? "WAIT" : sig.direction,
          symbol: sig.symbol,
          timeframe: sig.timeframe,
          title: locked
            ? `New Premium Signal Dropped: ${sig.symbol} (${sig.timeframe.toUpperCase()})`
            : formattedCall
              ? formattedCall.title
              : `New ${sig.direction} Signal: ${sig.symbol} (${sig.timeframe.toUpperCase()})`,
          message: locked
            ? `${sig.previewSummary} · Upgrade to DPX Premium to unlock entry zone, SL, and TP targets.`
            : formattedCall
              ? formattedCall.message
              : `${sig.previewSummary} · Entry ${sig.entryZone} · SL ${sig.stopLoss} · TP1 ${sig.takeProfit1}`,
          confidenceScore: sig.confidenceScore,
          entryZone: locked ? "DPX Premium Required" : sig.entryZone,
          stopLoss: locked ? "DPX Premium Required" : sig.stopLoss,
          takeProfit: locked ? "DPX Premium Required" : sig.takeProfit1,
          riskRewardRatio: locked ? undefined : cleanRr,
          leverage: locked ? undefined : resolvedLev,
          breakevenRule: locked ? undefined : resolvedBe,
          capitalAllocationPct: locked ? undefined : sig.capitalAllocationPct || undefined,
          executionNote: locked ? undefined : sig.executionNote || DEFAULT_SIGNAL_EXECUTION_NOTE,
          chartImageUrl: locked ? undefined : sig.chartImageUrl,
          source: `DPX Signals Desk · ${sig.createdByName}`,
          aiReasoning: locked ? undefined : (sig.educationalExplanation || sig.marketContext || undefined),
          sourceRefId: `sig_drop:${sig.id}`,
          targetTab: "signals",
          targetContext: { signalId: sig.id },
          dedupeMinutes: 5,
        };
      }

      const outcomeLabel = sig.outcomeStatus.replace(/_/g, " ");
      return {
        kind: "outcome_update",
        bias: signalBias,
        action: locked ? "WAIT" : sig.direction,
        symbol: sig.symbol,
        timeframe: sig.timeframe,
        title: `Signal Outcome Update: ${sig.symbol} · ${outcomeLabel}`,
        message: locked
          ? `${sig.symbol} (${sig.timeframe.toUpperCase()}) was updated to ${outcomeLabel}.`
          : `${sig.symbol} ${sig.direction} (${sig.timeframe.toUpperCase()}) marked ${outcomeLabel}.`,
        confidenceScore: sig.confidenceScore,
        source: "DPX Signals Desk",
        sourceRefId: `sig_out:${sig.id}:${sig.outcomeStatus}`,
        targetTab: "signals",
        targetContext: { signalId: sig.id },
        dedupeMinutes: 5,
      };
    },
  });
}

export function createOrDraftAdminSignal(
  actingUser: UserProfile,
  input: {
    symbol: string;
    category: PublishedSignalRecord["category"];
    direction: "BUY" | "SELL";
    timeframe: string;
    tier: "free" | "premium";
    status?: PublishedSignalRecord["status"];
    publicationTrack?: PublicationTrack;
    analysisStatus?: AnalysisDecisionStatus;
    workflowState?: PublicationWorkflowState;
    confidenceScore: number;
    directionalConfidence?: number;
    setupQuality?: number;
    scoreFactors?: ScoreFactorsBreakdown;
    snapshotId?: string;
    versionNumber?: number;
    snapshotMetadata?: SignalSnapshotMetadataSummary;
    institutionalGate?: InstitutionalGateResult;
    dataQuality?: DataQualityReport;
    dealingZone?: DealingZoneReport;
    publicationEligibility?: PublicationEligibility;
    scoringMethodology?: ScoringMethodologyDoc;
    wasWaitOrNoTrade?: boolean;
    triggerPrice?: number | null;
    previewSummary: string;
    entryZone: string;
    stopLoss: string;
    takeProfit1: string;
    takeProfit2?: string;
    takeProfit3?: string;
    estimatedDuration?: string;
    isLongTermSetup?: boolean;
    leverage?: string;
    breakevenRule?: string;
    capitalAllocationPct?: string;
    executionNote?: string;
    riskRewardRatio: string;
    invalidationLevel: string;
    marketContext: string;
    educationalExplanation: string;
    ictSmcEvidence?: string[];
    chartImageUrl?: string;
  }
): PublishedSignalRecord {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Only Admins or Instructors can author signals.");
  }
  loadPlatformFromDisk();
  const symbol = String(input.symbol || "").trim().toUpperCase();
  if (!symbol) throw new Error("Instrument symbol is required.");
  const now = new Date().toISOString();
  const requestedStatus = input.status ?? "draft";
  const publicationTrack: PublicationTrack =
    input.publicationTrack ??
    (requestedStatus === "draft" ? "private_review" : "approved_signal");
  const status: PublishedSignalRecord["status"] =
    publicationTrack === "private_review" ? "draft" : requestedStatus;
  const direction: "BUY" | "SELL" = input.direction === "SELL" ? "SELL" : "BUY";
  const category = resolveSignalCategory(input.category, symbol);
  const isCrypto = isCryptoSignalCategory(category, symbol);
  const entryZone =
    String(input.entryZone || "").trim() ||
    (isCrypto ? "Market Price" : "Market Execution");
  const takeProfit1 = String(input.takeProfit1 || "").trim() || "Target 1";
  const leverage = isCrypto && input.leverage?.trim()
    ? normalizeLeverageLabel(input.leverage, "")
    : undefined;
  const breakevenRule = !isCrypto
    ? input.breakevenRule?.trim() || buildDefaultBreakevenRule(entryZone, takeProfit1)
    : undefined;
  const capitalAllocationPct = input.capitalAllocationPct?.trim()
    ? normalizeCapitalPctLabel(input.capitalAllocationPct, "") || undefined
    : undefined;
  const executionNote = input.executionNote?.trim() || DEFAULT_SIGNAL_EXECUTION_NOTE;
  const stopLoss = String(input.stopLoss || "").trim() || "Defined Invalidation";

  validateSignalPublicationTrack({
    status,
    publicationTrack,
    direction,
    analysisStatus: input.analysisStatus,
    institutionalGate: input.institutionalGate,
    dataQuality: input.dataQuality,
    publicationEligibility: input.publicationEligibility,
    wasWaitOrNoTrade: input.wasWaitOrNoTrade,
    entryZone,
    stopLoss,
    takeProfit1,
    takeProfit2: input.takeProfit2,
    takeProfit3: input.takeProfit3,
    invalidationLevel: input.invalidationLevel,
    triggerPrice: input.triggerPrice,
  });

  const resolvedDirConf = Math.max(
    0,
    Math.min(100, Math.round(Number(input.directionalConfidence ?? input.confidenceScore ?? 0)))
  );
  const workflowState: PublicationWorkflowState =
    input.workflowState ?? normalizeLegacyStatusToWorkflowState(status, "ACTIVE");
  const frozenSnapshot: SignalFrozenSnapshot | undefined =
    status === "published"
      ? {
          frozenAt: now,
          direction,
          entryZone,
          stopLoss,
          takeProfit1,
          takeProfit2: input.takeProfit2?.trim() || undefined,
          takeProfit3: input.takeProfit3?.trim() || undefined,
          reason: "Initial published snapshot locked",
        }
      : undefined;

  const record: PublishedSignalRecord = {
    id: `sig_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    symbol,
    category,
    direction,
    timeframe: String(input.timeframe || "").trim() || "1h",
    tier: input.tier === "free" ? "free" : "premium",
    status,
    workflowState,
    outcomeStatus: "ACTIVE",
    publicationTrack,
    analysisStatus:
      input.analysisStatus ??
      (publicationTrack === "approved_signal" && status === "published" ? "QUALIFIED" : undefined),
    confidenceScore: resolvedDirConf,
    directionalConfidence: resolvedDirConf,
    setupQuality:
      typeof input.setupQuality === "number" && Number.isFinite(input.setupQuality)
        ? Math.max(0, Math.min(100, Math.round(input.setupQuality)))
        : undefined,
    scoreFactors: input.scoreFactors,
    snapshotId: input.snapshotId,
    versionNumber: input.versionNumber,
    snapshotMetadata: input.snapshotMetadata,
    historicalSnapshotFrozen: frozenSnapshot,
    institutionalGate: input.institutionalGate,
    dataQuality: input.dataQuality,
    dealingZone: input.dealingZone,
    publicationEligibility: input.publicationEligibility,
    scoringMethodology: input.scoringMethodology ?? SCORING_METHODOLOGY,
    previewSummary:
      String(input.previewSummary || "").trim() || `${symbol} ${input.timeframe || "1h"} setup review`,
    entryZone,
    stopLoss,
    takeProfit1,
    takeProfit2: input.takeProfit2?.trim() || undefined,
    takeProfit3: input.takeProfit3?.trim() || undefined,
    estimatedDuration: input.estimatedDuration?.trim() || undefined,
    isLongTermSetup: Boolean(input.isLongTermSetup),
    leverage,
    breakevenRule,
    capitalAllocationPct,
    executionNote,
    riskRewardRatio: String(input.riskRewardRatio || "").trim() || "1:2.0",
    invalidationLevel: String(input.invalidationLevel || "").trim() || stopLoss || "Key structure break",
    marketContext: String(input.marketContext || "").trim(),
    educationalExplanation: String(input.educationalExplanation || "").trim(),
    ictSmcEvidence: Array.isArray(input.ictSmcEvidence)
      ? input.ictSmcEvidence.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
      : [],
    chartImageUrl: isSafeMediaUrl(input.chartImageUrl) || input.chartImageUrl?.trim() || undefined,
    createdById: actingUser.id,
    createdByName: actingUser.displayName,
    approvedById: status === "approved" || status === "published" ? actingUser.id : undefined,
    publishedAt: status === "published" ? now : undefined,
    lifecycleState: status === "published" ? "UPCOMING" : undefined,
    entryTriggered: false,
    entryTriggeredAt: undefined,
    entryFillPrice: null,
    expiresAt: status === "published" ? computeDefaultSignalExpiry(now) : undefined,
    lastLifecycleCheckAt: undefined,
    createdAt: now,
    updatedAt: now,
    comments: [],
  };

  state.signals.unshift(record);
  savePlatformState();
  syncSignalToConvex(record);
  if (status === "published") {
    emitPlatformEvent({ type: "signal:updated", signalId: record.id, action: "published" });
    notifyPublishedSignal(record, "new_signal");
  }
  return record;
}

export function updateAdminSignal(
  actingUser: UserProfile,
  signalId: string,
  patch: Partial<
    Pick<
      PublishedSignalRecord,
      | "symbol"
      | "category"
      | "direction"
      | "timeframe"
      | "tier"
      | "status"
      | "workflowState"
      | "outcomeStatus"
      | "publicationTrack"
      | "analysisStatus"
      | "confidenceScore"
      | "directionalConfidence"
      | "setupQuality"
      | "scoreFactors"
      | "snapshotId"
      | "versionNumber"
      | "snapshotMetadata"
      | "institutionalGate"
      | "dataQuality"
      | "dealingZone"
      | "publicationEligibility"
      | "previewSummary"
      | "entryZone"
      | "stopLoss"
      | "takeProfit1"
      | "takeProfit2"
      | "takeProfit3"
      | "estimatedDuration"
      | "isLongTermSetup"
      | "leverage"
      | "breakevenRule"
      | "capitalAllocationPct"
      | "executionNote"
      | "riskRewardRatio"
      | "invalidationLevel"
      | "marketContext"
      | "educationalExplanation"
      | "ictSmcEvidence"
      | "chartImageUrl"
    >
  >
): PublishedSignalRecord {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  const sig = state.signals.find((s) => s.id === signalId);
  if (!sig) throw new Error("Signal record not found.");

  // Protect already-published signals from silent level/direction overwrites
  if (sig.status === "published") {
    const triesGeometryOverwrite =
      (patch.direction !== undefined && patch.direction !== sig.direction) ||
      (typeof patch.entryZone === "string" && patch.entryZone.trim() !== sig.entryZone) ||
      (typeof patch.stopLoss === "string" && patch.stopLoss.trim() !== sig.stopLoss) ||
      (typeof patch.takeProfit1 === "string" && patch.takeProfit1.trim() !== sig.takeProfit1) ||
      (typeof patch.takeProfit2 === "string" && (patch.takeProfit2.trim() || undefined) !== sig.takeProfit2) ||
      (typeof patch.takeProfit3 === "string" && (patch.takeProfit3.trim() || undefined) !== sig.takeProfit3) ||
      (typeof patch.invalidationLevel === "string" && patch.invalidationLevel.trim() !== sig.invalidationLevel);
    if (triesGeometryOverwrite) {
      throw new PublicationRestrictionError(
        "Already published signals cannot be silently overwritten. Mark the signal INVALIDATED or EXPIRED and publish a new signal version instead."
      );
    }
  }

  const nextStatus =
    patch.status && ["draft", "under_review", "approved", "published", "archived"].includes(patch.status)
      ? patch.status
      : sig.status;
  const nextTrack: PublicationTrack =
    patch.publicationTrack ??
    sig.publicationTrack ??
    (nextStatus === "draft" ? "private_review" : "approved_signal");
  const nextDirection =
    patch.direction === "BUY" || patch.direction === "SELL" ? patch.direction : sig.direction;

  validateSignalPublicationTrack({
    status: nextStatus,
    publicationTrack: nextTrack,
    direction: nextDirection,
    analysisStatus: patch.analysisStatus ?? sig.analysisStatus,
    institutionalGate: patch.institutionalGate ?? sig.institutionalGate,
    dataQuality: patch.dataQuality ?? sig.dataQuality,
    publicationEligibility: patch.publicationEligibility ?? sig.publicationEligibility,
    entryZone: typeof patch.entryZone === "string" ? patch.entryZone.trim() : sig.entryZone,
    stopLoss: typeof patch.stopLoss === "string" ? patch.stopLoss.trim() : sig.stopLoss,
    takeProfit1: typeof patch.takeProfit1 === "string" ? patch.takeProfit1.trim() : sig.takeProfit1,
    takeProfit2: typeof patch.takeProfit2 === "string" ? patch.takeProfit2.trim() : sig.takeProfit2,
    takeProfit3: typeof patch.takeProfit3 === "string" ? patch.takeProfit3.trim() : sig.takeProfit3,
    invalidationLevel:
      typeof patch.invalidationLevel === "string" ? patch.invalidationLevel.trim() : sig.invalidationLevel,
  });

  const prevStatus = sig.status;
  const prevOutcome = sig.outcomeStatus;

  const now = new Date().toISOString();
  if (typeof patch.symbol === "string" && patch.symbol.trim()) sig.symbol = patch.symbol.trim().toUpperCase();
  if (patch.category) sig.category = resolveSignalCategory(patch.category, sig.symbol);
  if (patch.direction === "BUY" || patch.direction === "SELL") sig.direction = patch.direction;
  if (typeof patch.timeframe === "string" && patch.timeframe.trim()) sig.timeframe = patch.timeframe.trim();
  if (patch.tier === "free" || patch.tier === "premium") sig.tier = patch.tier;
  if (patch.outcomeStatus) {
    if (patch.outcomeStatus === "TP_HIT" || patch.outcomeStatus === "SL_HIT") {
      const gate = canRecordSignalOutcome({
        requestedOutcome: patch.outcomeStatus,
        entryTriggered: Boolean(sig.entryTriggered),
        lifecycleState: sig.lifecycleState ?? "UPCOMING",
      });
      if (!gate.allowed) {
        throw new PublicationRestrictionError(gate.reason ?? "Outcome rejected: entry never triggered.");
      }
    }
    sig.outcomeStatus = patch.outcomeStatus;
    if (patch.outcomeStatus === "TP_HIT") sig.lifecycleState = "TP_REACHED";
    else if (patch.outcomeStatus === "SL_HIT") sig.lifecycleState = "SL_REACHED";
    else if (patch.outcomeStatus === "MISSED_ENTRY") sig.lifecycleState = "MISSED_ENTRY";
    else if (patch.outcomeStatus === "INVALIDATED") sig.lifecycleState = "INVALIDATED";
    else if (patch.outcomeStatus === "EXPIRED") sig.lifecycleState = "EXPIRED";
  }
  sig.publicationTrack = nextTrack;
  if (patch.analysisStatus) sig.analysisStatus = patch.analysisStatus;
  if (patch.scoreFactors) sig.scoreFactors = patch.scoreFactors;
  if (typeof patch.snapshotId === "string") sig.snapshotId = patch.snapshotId;
  if (typeof patch.versionNumber === "number") sig.versionNumber = patch.versionNumber;
  if (patch.snapshotMetadata) sig.snapshotMetadata = patch.snapshotMetadata;
  if (patch.institutionalGate) sig.institutionalGate = patch.institutionalGate;
  if (patch.dataQuality) sig.dataQuality = patch.dataQuality;
  if (patch.dealingZone) sig.dealingZone = patch.dealingZone;
  if (patch.publicationEligibility) sig.publicationEligibility = patch.publicationEligibility;
  if (typeof patch.confidenceScore === "number" && Number.isFinite(patch.confidenceScore)) {
    sig.confidenceScore = Math.max(0, Math.min(100, Math.round(patch.confidenceScore)));
  }
  if (typeof patch.directionalConfidence === "number" && Number.isFinite(patch.directionalConfidence)) {
    sig.directionalConfidence = Math.max(0, Math.min(100, Math.round(patch.directionalConfidence)));
  }
  if (typeof patch.setupQuality === "number" && Number.isFinite(patch.setupQuality)) {
    sig.setupQuality = Math.max(0, Math.min(100, Math.round(patch.setupQuality)));
  }
  if (typeof patch.previewSummary === "string") sig.previewSummary = patch.previewSummary.trim();
  if (typeof patch.entryZone === "string") sig.entryZone = patch.entryZone.trim();
  if (typeof patch.stopLoss === "string") sig.stopLoss = patch.stopLoss.trim();
  if (typeof patch.takeProfit1 === "string") sig.takeProfit1 = patch.takeProfit1.trim();
  if (typeof patch.takeProfit2 === "string") sig.takeProfit2 = patch.takeProfit2.trim() || undefined;
  if (typeof patch.takeProfit3 === "string") sig.takeProfit3 = patch.takeProfit3.trim() || undefined;
  if (typeof patch.estimatedDuration === "string") sig.estimatedDuration = patch.estimatedDuration.trim() || undefined;
  if (typeof patch.isLongTermSetup === "boolean") sig.isLongTermSetup = patch.isLongTermSetup;

  const isCrypto = isCryptoSignalCategory(sig.category, sig.symbol);
  if (isCrypto) {
    sig.breakevenRule = undefined;
    if (typeof patch.leverage === "string") {
      sig.leverage = patch.leverage.trim() ? normalizeLeverageLabel(patch.leverage, "") || undefined : undefined;
    }
  } else {
    sig.leverage = undefined;
    if (typeof patch.breakevenRule === "string") {
      sig.breakevenRule = patch.breakevenRule.trim() || buildDefaultBreakevenRule(sig.entryZone, sig.takeProfit1);
    } else if (!sig.breakevenRule) {
      sig.breakevenRule = buildDefaultBreakevenRule(sig.entryZone, sig.takeProfit1);
    }
  }
  if (typeof patch.capitalAllocationPct === "string") {
    sig.capitalAllocationPct = patch.capitalAllocationPct.trim()
      ? normalizeCapitalPctLabel(patch.capitalAllocationPct, "") || undefined
      : undefined;
  }
  if (typeof patch.executionNote === "string") {
    sig.executionNote = patch.executionNote.trim() || undefined;
  }
  if (typeof patch.riskRewardRatio === "string") sig.riskRewardRatio = patch.riskRewardRatio.trim();
  if (typeof patch.invalidationLevel === "string") sig.invalidationLevel = patch.invalidationLevel.trim();
  if (typeof patch.marketContext === "string") sig.marketContext = patch.marketContext.trim();
  if (typeof patch.educationalExplanation === "string") sig.educationalExplanation = patch.educationalExplanation.trim();
  if (Array.isArray(patch.ictSmcEvidence)) {
    sig.ictSmcEvidence = patch.ictSmcEvidence.map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
  }
  if (typeof patch.chartImageUrl === "string") sig.chartImageUrl = patch.chartImageUrl.trim() || undefined;

  if (patch.status && ["draft", "under_review", "approved", "published", "archived"].includes(patch.status)) {
    sig.status = patch.status;
    if (patch.status === "approved" || patch.status === "published") {
      sig.approvedById = actingUser.id;
    }
    if (patch.status === "published" && !sig.publishedAt) {
      sig.publishedAt = now;
    }
    if (patch.status === "published" && !sig.historicalSnapshotFrozen) {
      sig.historicalSnapshotFrozen = {
        frozenAt: now,
        direction: sig.direction,
        entryZone: sig.entryZone,
        stopLoss: sig.stopLoss,
        takeProfit1: sig.takeProfit1,
        takeProfit2: sig.takeProfit2,
        takeProfit3: sig.takeProfit3,
        reason: "Published snapshot locked",
      };
    }
  }
  if (patch.outcomeStatus === "INVALIDATED" || patch.outcomeStatus === "EXPIRED") {
    sig.workflowState = patch.outcomeStatus;
  } else if (patch.workflowState) {
    sig.workflowState = patch.workflowState;
  } else if (patch.status) {
    sig.workflowState = normalizeLegacyStatusToWorkflowState(sig.status, sig.outcomeStatus);
  }

  sig.updatedAt = now;
  savePlatformState();
  syncSignalToConvex(sig);
  emitPlatformEvent({
    type: "signal:updated",
    signalId: sig.id,
    action: sig.status === "published" && prevStatus !== "published" ? "published" : "updated",
  });
  if (sig.status === "published" && prevStatus !== "published") {
    notifyPublishedSignal(sig, "new_signal");
  } else if (
    sig.status === "published" &&
    patch.outcomeStatus &&
    patch.outcomeStatus !== prevOutcome &&
    patch.outcomeStatus !== "ACTIVE"
  ) {
    notifyPublishedSignal(sig, "outcome_update");
  }
  return sig;
}

export function transitionAdminSignalWorkflow(
  actingUser: UserProfile,
  signalId: string,
  nextState: PublicationWorkflowState,
  reason?: string
): PublishedSignalRecord {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  const sig = state.signals.find((s) => s.id === signalId);
  if (!sig) throw new Error("Signal record not found.");

  const previousState: PublicationWorkflowState =
    sig.workflowState ?? normalizeLegacyStatusToWorkflowState(sig.status, sig.outcomeStatus);

  const transition = transitionPublicationWorkflowState({
    previousState,
    nextState,
    publicationTrack: sig.publicationTrack ?? "approved_signal",
    analysisStatus: sig.analysisStatus,
    canPublishApprovedSignal: sig.publicationEligibility?.canPublishApprovedSignal,
    reason,
  });

  if (!transition.valid) {
    throw new PublicationRestrictionError(transition.reason);
  }

  const nextLegacyStatus = workflowStateToLegacyStatus(nextState);
  validateSignalPublicationTrack({
    status: nextLegacyStatus,
    publicationTrack: sig.publicationTrack ?? "approved_signal",
    direction: sig.direction,
    analysisStatus: sig.analysisStatus,
    institutionalGate: sig.institutionalGate,
    dataQuality: sig.dataQuality,
    publicationEligibility: sig.publicationEligibility,
    entryZone: sig.entryZone,
    stopLoss: sig.stopLoss,
    takeProfit1: sig.takeProfit1,
    takeProfit2: sig.takeProfit2,
    takeProfit3: sig.takeProfit3,
    invalidationLevel: sig.invalidationLevel,
  });

  const prevStatus = sig.status;
  const prevOutcome = sig.outcomeStatus;
  const now = new Date().toISOString();

  sig.workflowState = nextState;
  sig.status = nextLegacyStatus;

  if (nextState === "APPROVED" || nextState === "PUBLISHED") {
    sig.approvedById = actingUser.id;
  }
  if (nextState === "PUBLISHED") {
    if (!sig.publishedAt) sig.publishedAt = now;
    if (!sig.historicalSnapshotFrozen) {
      sig.historicalSnapshotFrozen = {
        frozenAt: now,
        direction: sig.direction,
        entryZone: sig.entryZone,
        stopLoss: sig.stopLoss,
        takeProfit1: sig.takeProfit1,
        takeProfit2: sig.takeProfit2,
        takeProfit3: sig.takeProfit3,
        reason: "Published snapshot locked",
      };
    }
  } else if (nextState === "INVALIDATED" || nextState === "EXPIRED") {
    if (!sig.historicalSnapshotFrozen) {
      sig.historicalSnapshotFrozen = {
        frozenAt: now,
        direction: sig.direction,
        entryZone: sig.entryZone,
        stopLoss: sig.stopLoss,
        takeProfit1: sig.takeProfit1,
        takeProfit2: sig.takeProfit2,
        takeProfit3: sig.takeProfit3,
        reason: reason?.trim() || `Marked ${nextState}`,
      };
    } else if (reason?.trim()) {
      sig.historicalSnapshotFrozen.reason = reason.trim();
    }
    sig.outcomeStatus = nextState;
    sig.analysisStatus = nextState;
    if (reason?.trim()) {
      sig.executionNote = `${nextState}: ${reason.trim()}`;
    }
  }

  sig.updatedAt = now;
  savePlatformState();
  syncSignalToConvex(sig);
  emitPlatformEvent({
    type: "signal:updated",
    signalId: sig.id,
    action: sig.status === "published" && prevStatus !== "published" ? "published" : "updated",
  });
  if (sig.status === "published" && prevStatus !== "published") {
    notifyPublishedSignal(sig, "new_signal");
  } else if (
    sig.status === "published" &&
    sig.outcomeStatus !== prevOutcome &&
    sig.outcomeStatus !== "ACTIVE"
  ) {
    notifyPublishedSignal(sig, "outcome_update");
  }
  return sig;
}

export function evaluatePublishedSignalsAgainstSnapshot(params: {
  symbol: string;
  timeframe: string;
  lastPrice: number;
  qualificationStatus?: AnalysisDecisionStatus;
  reason?: string;
}): PublishedSignalRecord[] {
  loadPlatformFromDisk();
  const symUpper = params.symbol.trim().toUpperCase();
  const tfLower = params.timeframe.trim().toLowerCase();
  const updated: PublishedSignalRecord[] = [];
  const now = new Date().toISOString();

  for (const sig of state.signals) {
    if (sig.status !== "published" || sig.outcomeStatus !== "ACTIVE") continue;
    if (sig.symbol.trim().toUpperCase() !== symUpper || sig.timeframe.trim().toLowerCase() !== tfLower) {
      continue;
    }

    const invNum = parseSinglePriceForGate(sig.invalidationLevel) ?? parseSinglePriceForGate(sig.stopLoss);
    const breachedPrice =
      invNum !== null &&
      Number.isFinite(params.lastPrice) &&
      params.lastPrice > 0 &&
      ((sig.direction === "BUY" && params.lastPrice <= invNum) ||
        (sig.direction === "SELL" && params.lastPrice >= invNum));

    let nextLifecycle: "INVALIDATED" | "EXPIRED" | null = null;
    let nextReason = params.reason || "";

    if (params.qualificationStatus === "EXPIRED") {
      nextLifecycle = "EXPIRED";
      if (!nextReason) nextReason = "Setup validity window expired during market refresh.";
    } else if (params.qualificationStatus === "INVALIDATED" || breachedPrice) {
      nextLifecycle = "INVALIDATED";
      if (!nextReason) {
        nextReason = breachedPrice
          ? `Live spot (${params.lastPrice}) breached published invalidation (${invNum}).`
          : "Market refresh detected structural invalidation of active published signal.";
      }
    }

    if (!nextLifecycle) continue;

    if (!sig.historicalSnapshotFrozen) {
      sig.historicalSnapshotFrozen = {
        frozenAt: sig.publishedAt ?? now,
        direction: sig.direction,
        entryZone: sig.entryZone,
        stopLoss: sig.stopLoss,
        takeProfit1: sig.takeProfit1,
        takeProfit2: sig.takeProfit2,
        takeProfit3: sig.takeProfit3,
        reason: nextReason,
      };
    } else {
      sig.historicalSnapshotFrozen.reason = nextReason;
    }
    sig.workflowState = nextLifecycle;
    sig.outcomeStatus = nextLifecycle;
    sig.analysisStatus = nextLifecycle;
    sig.executionNote = `${nextLifecycle}: ${nextReason}`;
    sig.updatedAt = now;
    updated.push(sig);
  }

  if (updated.length > 0) {
    savePlatformState();
    for (const sig of updated) {
      syncSignalToConvex(sig);
      emitPlatformEvent({ type: "signal:updated", signalId: sig.id, action: "updated" });
      notifyPublishedSignal(sig, "outcome_update");
    }
  }
  return updated;
}

// ---------------------------------------------------------------------------
// Evidence-based lifecycle monitoring
// ---------------------------------------------------------------------------

const LIFECYCLE_TO_OUTCOME: Record<SignalLifecycleState, PublishedSignalRecord["outcomeStatus"]> = {
  UPCOMING: "ACTIVE",
  WAITING_FOR_CONFIRMATION: "ACTIVE",
  ENTRY_TRIGGERED: "ACTIVE",
  ACTIVE: "ACTIVE",
  TP_REACHED: "TP_HIT",
  SL_REACHED: "SL_HIT",
  MISSED_ENTRY: "MISSED_ENTRY",
  INVALIDATED: "INVALIDATED",
  EXPIRED: "EXPIRED",
};

const LIFECYCLE_EVENT_NOTIFICATION: Partial<Record<LifecycleEvent, string>> = {
  entry_triggered: "Entry zone reached — the setup is now live.",
  tp_reached: "Take-profit reached.",
  sl_reached: "Stop-loss reached.",
  missed_entry: "Entry zone was never filled — opportunity missed.",
  invalidated: "Setup invalidated before entry.",
  expired: "Setup expired without a fill.",
};

/**
 * Resolves the freshest trustworthy price for a symbol, preferring a live
 * microstructure quote (bid/ask/spread) and falling back to the latest candle
 * close. Returns null when nothing verifiable is available.
 */
async function resolveLifecyclePrice(
  symbol: string,
  timeframe: string
): Promise<PriceEvidence | null> {
  const fetchedAtMs = Date.now();
  try {
    const micro = await fetchLiveMarketMicrostructure(symbol, "auto").catch(() => null);
    if (micro && micro.lastPrice !== null && Number.isFinite(micro.lastPrice) && micro.lastPrice > 0) {
      const quoteMs = Date.parse(micro.fetchedAt);
      const ageMs = Number.isFinite(quoteMs) ? Math.max(0, fetchedAtMs - quoteMs) : 0;
      return {
        price: micro.lastPrice,
        bid: micro.bestBid,
        ask: micro.bestAsk,
        spreadBps: micro.spreadBps,
        source: micro.provider,
        fetchedAtIso: micro.fetchedAt,
        ageMs,
        stale: micro.dataFreshness === "stale" || ageMs > DEFAULT_LIFECYCLE_POLICY.staleFeedMs,
      };
    }
  } catch {
    // fall through to candle close
  }

  try {
    const tf = (timeframe || "1h") as Parameters<typeof fetchMarketOHLCV>[1];
    const market = await fetchMarketOHLCV(symbol, tf, 2, "auto", false);
    const lastBar = market.bars[market.bars.length - 1];
    if (!lastBar || !Number.isFinite(lastBar.close) || lastBar.close <= 0) return null;
    const barMs = Number.isFinite(lastBar.time) ? lastBar.time : Date.parse(lastBar.date);
    const ageMs = Number.isFinite(barMs) ? Math.max(0, fetchedAtMs - barMs) : DEFAULT_LIFECYCLE_POLICY.staleFeedMs + 1;
    // A closed candle lags by up to one interval; treat it as usable only when
    // it is no older than two intervals plus the staleness budget.
    const intervalMs = timeframeToMs(timeframe);
    const stale = ageMs > intervalMs * 2 + DEFAULT_LIFECYCLE_POLICY.staleFeedMs;
    return {
      price: lastBar.close,
      source: market.source,
      fetchedAtIso: Number.isFinite(barMs) ? new Date(barMs).toISOString() : new Date(fetchedAtMs).toISOString(),
      ageMs,
      stale,
    };
  } catch {
    return null;
  }
}

function timeframeToMs(timeframe: string): number {
  const m = String(timeframe || "").trim().toLowerCase().match(/^(\d+)\s*(m|h|d|w)?$/);
  if (!m) return 60 * 60_000;
  const n = Number(m[1]);
  const unit = m[2] ?? "m";
  const mult = unit === "h" ? 3_600_000 : unit === "d" ? 86_400_000 : unit === "w" ? 604_800_000 : 60_000;
  return n * mult;
}

export interface LifecycleMonitorResult {
  evaluated: number;
  advanced: { signalId: string; from: SignalLifecycleState; to: SignalLifecycleState; reason: string }[];
  skipped: string[];
}

/** Published signals older than this are archived history, not live setups. */
const LIFECYCLE_BACKLOG_DAYS = 14;

/**
 * Re-evaluates every open published signal against live price. This is the only
 * path that may advance a signal to TP/SL, which is what prevents stop-outs
 * being attributed to setups that were never filled.
 */
export async function monitorPublishedSignalLifecycles(): Promise<LifecycleMonitorResult> {
  loadPlatformFromDisk();
  const backlogFloor = Date.now() - LIFECYCLE_BACKLOG_DAYS * 24 * 60 * 60 * 1000;
  const open = state.signals.filter((s) => {
    if (s.status !== "published" || s.outcomeStatus !== "ACTIVE") return false;
    if (isTerminalLifecycleState(s.lifecycleState ?? "UPCOMING")) return false;
    const publishedMs = Date.parse(s.publishedAt ?? s.createdAt);
    // Older signals are historical record, not live opportunity: leave them alone.
    return Number.isFinite(publishedMs) && publishedMs >= backlogFloor;
  });
  const result: LifecycleMonitorResult = { evaluated: 0, advanced: [], skipped: [] };
  if (open.length === 0) return result;

  const priceCache = new Map<string, PriceEvidence | null>();

  for (const sig of open) {
    const key = `${sig.symbol.toUpperCase()}::${sig.timeframe.toLowerCase()}`;
    if (!priceCache.has(key)) {
      priceCache.set(key, await resolveLifecyclePrice(sig.symbol, sig.timeframe));
    }
    const evidence = priceCache.get(key) ?? null;
    result.evaluated += 1;
    if (!evidence) {
      result.skipped.push(`${sig.id}: no verifiable price`);
      continue;
    }

    const now = Date.now();
    const previousState = sig.lifecycleState ?? "UPCOMING";
    const evaluation = evaluateSignalLifecycle(
      {
        id: sig.id,
        direction: sig.direction,
        entryZone: sig.entryZone,
        stopLoss: sig.stopLoss,
        takeProfit1: sig.takeProfit1,
        takeProfit2: sig.takeProfit2,
        takeProfit3: sig.takeProfit3,
        invalidationLevel: sig.invalidationLevel,
        publishedAtIso: sig.publishedAt ?? sig.createdAt,
        lifecycleState: previousState,
        entryTriggered: Boolean(sig.entryTriggered),
        entryTriggeredAtIso: sig.entryTriggeredAt ?? null,
        entryFillPrice: sig.entryFillPrice ?? null,
        expiresAtIso: sig.expiresAt ?? null,
      },
      evidence,
      DEFAULT_LIFECYCLE_POLICY,
      now
    );

    sig.lastLifecycleCheckAt = new Date(now).toISOString();
    sig.lifecycleEvidence = {
      price: evidence.price,
      source: evidence.source,
      fetchedAtIso: evidence.fetchedAtIso,
      ageMs: evidence.ageMs,
      stale: evidence.stale,
      spreadBps: evidence.spreadBps ?? null,
      bid: evidence.bid ?? null,
      ask: evidence.ask ?? null,
    };

    if (!evaluation.changed) {
      sig.lifecycleReason = evaluation.reason;
      continue;
    }

    sig.lifecycleState = evaluation.state;
    sig.lifecycleReason = evaluation.reason;
    sig.entryTriggered = evaluation.entryTriggered;
    if (evaluation.entryTriggered) {
      sig.entryTriggeredAt = evaluation.entryTriggeredAtIso ?? sig.entryTriggeredAt;
      sig.entryFillPrice = evaluation.entryFillPrice ?? sig.entryFillPrice;
    }
    sig.outcomeStatus = LIFECYCLE_TO_OUTCOME[evaluation.state];
    sig.analysisStatus = evaluation.state === "INVALIDATED" || evaluation.state === "EXPIRED" ? evaluation.state : sig.analysisStatus;
    sig.executionNote = `${evaluation.state}: ${evaluation.reason}`;
    sig.updatedAt = new Date(now).toISOString();

    result.advanced.push({
      signalId: sig.id,
      from: previousState,
      to: evaluation.state,
      reason: evaluation.reason,
    });
  }

  if (result.advanced.length > 0) {
    savePlatformState();
    for (const sig of open) {
      const advance = result.advanced.find((a) => a.signalId === sig.id);
      if (!advance) continue;
      syncSignalToConvex(sig);
      emitPlatformEvent({ type: "signal:updated", signalId: sig.id, action: "updated" });
      notifySignalLifecycleEvent(sig, advance.to);
    }
  }
  return result;
}

function notifySignalLifecycleEvent(sig: PublishedSignalRecord, nextState: SignalLifecycleState): void {
  const eventKey =
    nextState === "TP_REACHED"
      ? "tp_reached"
      : nextState === "SL_REACHED"
        ? "sl_reached"
        : nextState === "MISSED_ENTRY"
          ? "missed_entry"
          : nextState === "INVALIDATED"
            ? "invalidated"
            : nextState === "EXPIRED"
              ? "expired"
              : nextState === "ENTRY_TRIGGERED" || nextState === "ACTIVE"
                ? "entry_triggered"
                : null;
  if (!eventKey) return;
  const headline = LIFECYCLE_EVENT_NOTIFICATION[eventKey as LifecycleEvent];
  if (!headline) return;
  const actionable = eventKey === "entry_triggered";

  broadcastAppNotification({
    settingKey: "signals",
    buildForUser: (recipient) => {
      const hasPremium = canAccessPremiumContent({
        role: recipient.role,
        membershipTier: recipient.membershipTier,
        premiumExpiresAt: recipient.premiumExpiresAt,
      });
      const locked = sig.tier === "premium" && !hasPremium;
      return {
        kind: actionable ? "signal_drop" : "outcome_update",
        bias: sig.direction === "SELL" ? "Bearish" : "Bullish",
        action: sig.direction,
        symbol: sig.symbol,
        timeframe: sig.timeframe.toUpperCase(),
        title: `${sig.symbol} ${sig.timeframe.toUpperCase()} ${sig.direction} — ${nextState.replace(/_/g, " ")}`,
        message: locked
          ? `${headline} Upgrade to premium to view the full setup.`
          : `${headline} Entry ${sig.entryZone} · SL ${sig.stopLoss} · TP1 ${sig.takeProfit1}.`,
        confidenceScore: sig.confidenceScore ?? 0,
        entryZone: locked ? undefined : sig.entryZone,
        stopLoss: locked ? undefined : sig.stopLoss,
        takeProfit: locked ? undefined : sig.takeProfit1,
        sourceRefId: `sig_life:${sig.id}:${nextState}`,
        targetTab: "signals",
        dedupeMinutes: 1,
      };
    },
  });
}

export interface SignalPerformanceReport {
  generatedAt: string;
  overall: ReturnType<typeof computeSignalPerformanceCounters>;
  byInstrument: ReturnType<typeof computeSignalPerformanceBreakdown>;
  byTimeframe: ReturnType<typeof computeSignalPerformanceBreakdown>;
  bySetupType: ReturnType<typeof computeSignalPerformanceBreakdown>;
}

/** Legacy records carry an outcome but no lifecycle state; map it faithfully. */
function legacyLifecycleState(s: PublishedSignalRecord): SignalLifecycleState {
  if (s.lifecycleState) return s.lifecycleState;
  switch (s.outcomeStatus) {
    case "TP_HIT":
      return "TP_REACHED";
    case "SL_HIT":
      return "SL_REACHED";
    case "INVALIDATED":
      return "INVALIDATED";
    case "EXPIRED":
      return "EXPIRED";
    case "MISSED_ENTRY":
      return "MISSED_ENTRY";
    default:
      return s.entryTriggered ? "ACTIVE" : "UPCOMING";
  }
}

/** Performance statistics computed over published signals, triggered-only for win rate. */
export function getSignalPerformanceReport(): SignalPerformanceReport {
  loadPlatformFromDisk();
  const inputs: SignalPerformanceInput[] = state.signals
    .filter((s) => s.status === "published")
    .map((s) => ({
      symbol: s.symbol,
      timeframe: s.timeframe,
      setupType: String(s.category ?? "unknown"),
      lifecycleState: legacyLifecycleState(s),
      entryTriggered: Boolean(s.entryTriggered),
    }));

  return {
    generatedAt: new Date().toISOString(),
    overall: computeSignalPerformanceCounters(inputs),
    byInstrument: computeSignalPerformanceBreakdown(inputs, "symbol"),
    byTimeframe: computeSignalPerformanceBreakdown(inputs, "timeframe"),
    bySetupType: computeSignalPerformanceBreakdown(inputs, "setupType"),
  };
}

let signalLifecycleMonitorStarted = false;

/**
 * Starts the background entry-timing monitor. Runs faster than the analysis
 * scanner because late entries and missed fills are decided by intra-setup
 * price movement, not by the scan cadence.
 */
export function startSignalLifecycleMonitor(intervalMs = 20_000): void {
  if (signalLifecycleMonitorStarted) return;
  signalLifecycleMonitorStarted = true;
  const tick = () => {
    void monitorPublishedSignalLifecycles()
      .then((res) => {
        if (res.advanced.length > 0) {
          console.log(`[SignalLifecycle] Advanced ${res.advanced.length} signal(s).`);
        }
      })
      .catch((err) => {
        console.warn("[SignalLifecycle] monitor tick failed:", err instanceof Error ? err.message : String(err));
      });
  };
  setTimeout(tick, 12_000);
  setInterval(tick, intervalMs);
}

export function deleteAdminSignal(actingUser: UserProfile, signalId: string): boolean {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  const idx = state.signals.findIndex((s) => s.id === signalId);
  if (idx < 0) return false;
  state.signals.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite(
    (c) => c.mutation("platformTables.deleteSignal", { signalId }),
    { optionalSchema: true, label: "deleteSignal" }
  );
  emitPlatformEvent({ type: "signal:updated", signalId, action: "deleted" });
  return true;
}

export function addSignalComment(
  user: UserProfile,
  signalId: string,
  text: string
): PublicSignalView {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  if (!user.emailVerified && !isStaffRole(user.role)) {
    throw new Error("Please verify your email before posting signal comments.");
  }
  const sig = state.signals.find((s) => s.id === signalId && s.status === "published");
  if (!sig) throw new Error("Published signal not found.");

  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  if (sig.tier === "premium" && !hasPremium) {
    throw new Error("Upgrade to DPX Premium to participate in premium signal discussions.");
  }

  const clean = text.trim().slice(0, 600);
  if (!clean) throw new Error("Comment cannot be empty.");

  sig.comments.push({
    id: `sgc_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    userId: user.id,
    userName: user.displayName,
    userHandle: user.handle,
    userRole: user.role,
    text: clean,
    createdAt: new Date().toISOString(),
  });
  sig.updatedAt = new Date().toISOString();
  savePlatformState();
  syncSignalToConvex(sig);
  emitPlatformEvent({ type: "signal:updated", signalId: sig.id, action: "updated" });
  return sanitizeSignalForUser(sig, hasPremium);
}

// ============================================================================
// 2. COMMUNITY SPACES, REAL-TIME MESSAGES & MODERATION
// ============================================================================

export function listCommunitySpacesForUser(user: UserProfile) {
  loadPlatformFromDisk();
  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  const readMap = state.spaceReadMap[user.id] || {};

  return state.spaces.map((spc) => {
    const msgs = state.spaceMessages.filter((m) => m.spaceId === spc.id);
    const lastMsg = msgs[msgs.length - 1];
    const lastReadAt = readMap[spc.id] || "";
    const unreadCount = msgs.filter((m) => (!lastReadAt || m.createdAt > lastReadAt) && m.userId !== user.id).length;
    const uniqueSenders = new Set(msgs.map((m) => m.userId)).size;
    const locked = spc.accessTier === "premium" && !hasPremium;
    return {
      ...spc,
      locked,
      messageCount: msgs.length,
      activeParticipants: uniqueSenders,
      unreadCount: locked ? 0 : unreadCount,
      lastMessagePreview: locked
        ? "Premium Community room — upgrade to join mentor discussions."
        : lastMsg
          ? `${lastMsg.userName}: ${lastMsg.text}`
          : "No messages yet. Start the conversation.",
      lastActivityAt: lastMsg?.createdAt || spc.updatedAt,
    };
  });
}

export function createCommunitySpace(
  actingUser: UserProfile,
  input: {
    name: string;
    category: CommunitySpace["category"];
    description: string;
    avatarUrl?: string;
    accessTier?: "all" | "premium";
    postPermission?: CommunityPostPermission;
    pinnedNotice?: string;
  }
): CommunitySpace {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Only Admins can create new community spaces.");
  }
  loadPlatformFromDisk();
  const name = input.name.trim().slice(0, 60);
  if (!name) throw new Error("Space name is required.");
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const now = new Date().toISOString();
  const perm: CommunityPostPermission =
    input.postPermission === "staff" || input.postPermission === "premium" || input.postPermission === "free"
      ? input.postPermission
      : "all";
  const spc: CommunitySpace = {
    id: `spc_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    name,
    slug: `${slug}-${Math.floor(10 + Math.random() * 89)}`,
    category: input.category || "General",
    description: input.description.trim().slice(0, 240) || "DPX Community space",
    avatarUrl: isSafeMediaUrl(input.avatarUrl),
    accessTier: input.accessTier === "premium" ? "premium" : "all",
    postPermission: perm,
    pinnedNotice: input.pinnedNotice?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  state.spaces.push(spc);
  savePlatformState();
  syncCommunitySpaceToConvex(spc);
  return spc;
}

export function updateCommunitySpace(
  actingUser: UserProfile,
  spaceId: string,
  patch: {
    name?: string;
    description?: string;
    avatarUrl?: string | null;
    accessTier?: "all" | "premium";
    postPermission?: CommunityPostPermission;
    pinnedNotice?: string | null;
    category?: CommunitySpace["category"];
  }
): CommunitySpace {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Only Admins or Staff can edit community channels.");
  }
  loadPlatformFromDisk();
  const spc = state.spaces.find((s) => s.id === spaceId);
  if (!spc) throw new Error("Community channel not found.");

  if (typeof patch.name === "string" && patch.name.trim()) {
    spc.name = patch.name.trim().slice(0, 60);
  }
  if (typeof patch.description === "string") {
    spc.description = patch.description.trim().slice(0, 300);
  }
  if (patch.avatarUrl === null || patch.avatarUrl === "") {
    spc.avatarUrl = undefined;
  } else if (typeof patch.avatarUrl === "string") {
    spc.avatarUrl = isSafeMediaUrl(patch.avatarUrl) || spc.avatarUrl;
  }
  if (patch.accessTier === "all" || patch.accessTier === "premium") {
    spc.accessTier = patch.accessTier;
  }
  if (
    patch.postPermission === "all" ||
    patch.postPermission === "premium" ||
    patch.postPermission === "free" ||
    patch.postPermission === "staff"
  ) {
    spc.postPermission = patch.postPermission;
  }
  if (patch.pinnedNotice === null || patch.pinnedNotice === "") {
    spc.pinnedNotice = undefined;
  } else if (typeof patch.pinnedNotice === "string") {
    spc.pinnedNotice = patch.pinnedNotice.trim().slice(0, 280);
  }
  if (patch.category) {
    spc.category = patch.category;
  }

  spc.updatedAt = new Date().toISOString();
  savePlatformState();
  syncCommunitySpaceToConvex(spc);
  return spc;
}

function hydrateCommunityMessageAuthor(m: CommunityMessage): CommunityMessage {
  const author = getUserByIdUnsafe(m.userId);
  const currentRole = author?.role || m.userRole;
  const currentTier = author?.membershipTier || (canAccessPremiumContent({ role: currentRole }) ? "premium" : "free");
  return {
    ...m,
    userName: author?.displayName || m.userName,
    userHandle: author?.handle || m.userHandle,
    userRole: currentRole,
    userMembershipTier: currentTier,
    isVerifiedAuthor:
      isStaffRole(currentRole) || currentRole === "investor" || currentTier === "premium",
    avatarColor: author?.avatarColor || m.avatarColor,
    avatarUrl: author?.avatarUrl || m.avatarUrl,
  };
}

export function listCommunityMessages(user: UserProfile, spaceId: string, limit = 150): CommunityMessage[] {
  loadPlatformFromDisk();
  const spc = state.spaces.find((s) => s.id === spaceId);
  if (!spc) throw new Error("Community space not found.");
  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  if (spc.accessTier === "premium" && !hasPremium) {
    throw new Error("Upgrade to DPX Premium to access the Premium Community channel.");
  }
  const all = state.spaceMessages.filter((m) => m.spaceId === spaceId);
  return all.slice(-Math.max(10, Math.min(300, limit))).map(hydrateCommunityMessageAuthor);
}

export function markCommunitySpaceRead(userId: string, spaceId: string): void {
  loadPlatformFromDisk();
  if (!state.spaceReadMap[userId]) state.spaceReadMap[userId] = {};
  const now = new Date().toISOString();
  state.spaceReadMap[userId][spaceId] = now;
  savePlatformState();
  syncSpaceReadToConvex(userId, spaceId, now);
}

export function postCommunityMessage(
  user: UserProfile,
  spaceId: string,
  input: {
    text: string;
    imageUrl?: string;
    videoUrl?: string;
    voiceUrl?: string;
    voiceDurationSec?: number;
    fileName?: string;
    fileSizeBytes?: number;
    replyToId?: string;
    forwardedFrom?: { userName: string; spaceName?: string };
    poll?: { question: string; options: string[] };
  }
): CommunityMessage {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  if (!user.emailVerified && !isStaffRole(user.role)) {
    throw new Error("Verify your email address before posting in Community.");
  }
  const spc = state.spaces.find((s) => s.id === spaceId);
  if (!spc) throw new Error("Community space not found.");

  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  if (spc.accessTier === "premium" && !hasPremium) {
    throw new Error("Upgrade to DPX Premium to post in this channel.");
  }
  const isStaff = isStaffRole(user.role);
  if (spc.postPermission === "staff" && !isStaff) {
    throw new Error(`Only the DPX Team can send messages in ${spc.name}.`);
  }
  if (spc.postPermission === "premium" && !isStaff && !hasPremium) {
    throw new Error(`Only VIP/Premium members and DPX Team can send messages in ${spc.name}.`);
  }
  if (spc.postPermission === "free" && !isStaff && hasPremium) {
    throw new Error(`Sending messages in ${spc.name} is configured for free members and DPX Team.`);
  }

  const text = (input.text || "").trim().slice(0, 1500);
  const imageUrl = isSafeMediaUrl(input.imageUrl);
  const videoUrl = isSafeMediaUrl(input.videoUrl);
  const voiceUrl = isSafeMediaUrl(input.voiceUrl);
  const fileName = input.fileName?.trim().slice(0, 120) || undefined;
  const fileSizeBytes =
    typeof input.fileSizeBytes === "number" && Number.isFinite(input.fileSizeBytes)
      ? Math.max(0, Math.round(input.fileSizeBytes))
      : undefined;

  let poll: CommunityPoll | undefined;
  if (input.poll && typeof input.poll.question === "string" && input.poll.question.trim()) {
    const cleanOpts = (input.poll.options || [])
      .map((o) => String(o || "").trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 6);
    if (cleanOpts.length >= 2) {
      poll = {
        question: input.poll.question.trim().slice(0, 160),
        options: cleanOpts.map((opt, idx) => ({
          id: `opt_${idx}_${crypto.randomBytes(2).toString("hex")}`,
          text: opt,
          voterIds: [],
        })),
      };
    }
  }

  if (!text && !imageUrl && !videoUrl && !voiceUrl && !poll && !fileName) {
    throw new Error("Enter a message or attach media, a voice note, file, or poll.");
  }

  const replyTarget = input.replyToId
    ? state.spaceMessages.find((m) => m.id === input.replyToId && m.spaceId === spaceId)
    : undefined;

  const now = new Date().toISOString();
  const msg: CommunityMessage = {
    id: `cmsg_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    spaceId,
    userId: user.id,
    userName: user.displayName,
    userHandle: user.handle,
    userRole: user.role,
    userMembershipTier: user.membershipTier,
    isVerifiedAuthor: isStaff || user.role === "investor" || hasPremium,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
    text:
      text ||
      (poll
        ? poll.question
        : voiceUrl
          ? "Voice message"
          : videoUrl
            ? "Shared a video"
            : imageUrl
              ? "Shared a photo"
              : fileName
                ? `Shared file: ${fileName}`
                : "Message"),
    imageUrl,
    videoUrl,
    voiceUrl,
    voiceDurationSec:
      typeof input.voiceDurationSec === "number" && Number.isFinite(input.voiceDurationSec)
        ? Math.max(1, Math.min(600, Math.round(input.voiceDurationSec)))
        : undefined,
    fileName,
    fileSizeBytes,
    replyToId: replyTarget?.id,
    replyPreview: replyTarget
      ? { userName: replyTarget.userName, text: replyTarget.text.slice(0, 90) }
      : undefined,
    reactions: {},
    repostedBy: [],
    bookmarkedBy: [],
    forwardedFrom: input.forwardedFrom?.userName
      ? {
          userName: input.forwardedFrom.userName.slice(0, 60),
          spaceName: input.forwardedFrom.spaceName?.slice(0, 60),
        }
      : undefined,
    poll,
    isPinned: false,
    createdAt: now,
  };

  state.spaceMessages.push(msg);
  if (state.spaceMessages.length > 3500) {
    state.spaceMessages.splice(0, state.spaceMessages.length - 3500);
  }
  spc.updatedAt = now;
  if (!state.spaceReadMap[user.id]) state.spaceReadMap[user.id] = {};
  state.spaceReadMap[user.id][spaceId] = now;

  savePlatformState();
  syncCommunityMessageToConvex(msg);
  syncSpaceReadToConvex(user.id, spaceId, now);
  awardUserXp(user.id, 3);
  const hydrated = hydrateCommunityMessageAuthor(msg);
  emitPlatformEvent({ type: "community:message", spaceId, message: hydrated });

  if (spaceId === "spc_admin_announcements" || spc.category === "Announcements") {
    broadcastAppNotification({
      settingKey: "announcements",
      excludeUserId: user.id,
      buildForUser: (recipient) => {
        if (recipient.notificationSettings && recipient.notificationSettings.community === false) {
          return null;
        }
        return {
          kind: "announcement",
          bias: "Neutral",
          action: "WAIT",
          symbol: "DPX",
          timeframe: "Update",
          title: `${spc.name} · ${user.displayName}`,
          message: msg.text.slice(0, 180),
          confidenceScore: 100,
          source: spc.name,
          sourceRefId: `cmsg:${msg.id}`,
          targetTab: "community",
          targetContext: { spaceId },
          dedupeMinutes: 1,
        };
      },
    });
  } else if (replyTarget && replyTarget.userId !== user.id) {
    const replyUser = getUserByIdUnsafe(replyTarget.userId);
    const replyCanAccess =
      replyUser &&
      !replyUser.isBanned &&
      (spc.accessTier !== "premium" || canAccessPremiumContent(replyUser)) &&
      (!replyUser.notificationSettings || replyUser.notificationSettings.community !== false);
    if (replyCanAccess && replyUser) {
      pushUserNotification(replyUser.id, "community", {
        kind: "community",
        bias: "Neutral",
        action: "WAIT",
        symbol: spc.name.slice(0, 24),
        timeframe: "Reply",
        title: `${user.displayName} replied to you in ${spc.name}`,
        message: msg.text.slice(0, 180),
        confidenceScore: 100,
        source: spc.name,
        sourceRefId: `creply:${msg.id}`,
        targetTab: spc.id === "spc_success_stories" ? "stream" : "community",
        targetContext: { spaceId },
        dedupeMinutes: 1,
      });
    }
  }

  return hydrated;
}

export function editCommunityMessage(
  actingUser: UserProfile,
  spaceId: string,
  messageId: string,
  newText: string
): CommunityMessage {
  loadPlatformFromDisk();
  assertUserNotMuted(actingUser);
  const msg = state.spaceMessages.find((m) => m.id === messageId && m.spaceId === spaceId);
  if (!msg) throw new Error("Message not found.");
  if (msg.userId !== actingUser.id && !isStaffRole(actingUser.role)) {
    throw new Error("You can only edit your own messages.");
  }
  const clean = newText.trim().slice(0, 1500);
  if (!clean) throw new Error("Message text cannot be empty.");
  msg.text = clean;
  msg.editedAt = new Date().toISOString();
  savePlatformState();
  syncCommunityMessageToConvex(msg);
  const hydrated = hydrateCommunityMessageAuthor(msg);
  emitPlatformEvent({ type: "community:edit", spaceId, message: hydrated });
  return hydrated;
}

export function toggleCommunityReaction(
  user: UserProfile,
  spaceId: string,
  messageId: string,
  emoji: string
): CommunityMessage {
  loadPlatformFromDisk();
  const msg = state.spaceMessages.find((m) => m.id === messageId && m.spaceId === spaceId);
  if (!msg) throw new Error("Message not found.");
  const cleanEmoji = emoji.trim().slice(0, 8);
  if (!cleanEmoji) throw new Error("Reaction emoji is required.");

  const current = msg.reactions[cleanEmoji] || [];
  if (current.includes(user.id)) {
    msg.reactions[cleanEmoji] = current.filter((id) => id !== user.id);
    if (msg.reactions[cleanEmoji].length === 0) delete msg.reactions[cleanEmoji];
  } else {
    msg.reactions[cleanEmoji] = [...current, user.id];
  }

  savePlatformState();
  syncCommunityMessageToConvex(msg);
  emitPlatformEvent({ type: "community:reaction", spaceId, messageId, reactions: msg.reactions });
  return hydrateCommunityMessageAuthor(msg);
}

export function toggleCommunityRepost(
  user: UserProfile,
  spaceId: string,
  messageId: string
): CommunityMessage {
  loadPlatformFromDisk();
  const msg = state.spaceMessages.find((m) => m.id === messageId && m.spaceId === spaceId);
  if (!msg) throw new Error("Post not found.");
  const list = msg.repostedBy || [];
  msg.repostedBy = list.includes(user.id)
    ? list.filter((id) => id !== user.id)
    : [...list, user.id];
  savePlatformState();
  syncCommunityMessageToConvex(msg);
  const hydrated = hydrateCommunityMessageAuthor(msg);
  emitPlatformEvent({ type: "community:edit", spaceId, message: hydrated });
  return hydrated;
}

export function toggleCommunityBookmark(
  user: UserProfile,
  spaceId: string,
  messageId: string
): CommunityMessage {
  loadPlatformFromDisk();
  const msg = state.spaceMessages.find((m) => m.id === messageId && m.spaceId === spaceId);
  if (!msg) throw new Error("Post not found.");
  const list = msg.bookmarkedBy || [];
  msg.bookmarkedBy = list.includes(user.id)
    ? list.filter((id) => id !== user.id)
    : [...list, user.id];
  savePlatformState();
  syncCommunityMessageToConvex(msg);
  const hydrated = hydrateCommunityMessageAuthor(msg);
  emitPlatformEvent({ type: "community:edit", spaceId, message: hydrated });
  return hydrated;
}

export function voteCommunityPoll(
  user: UserProfile,
  spaceId: string,
  messageId: string,
  optionId: string
): CommunityMessage {
  loadPlatformFromDisk();
  const msg = state.spaceMessages.find((m) => m.id === messageId && m.spaceId === spaceId);
  if (!msg || !msg.poll) throw new Error("Poll not found.");
  for (const opt of msg.poll.options) {
    opt.voterIds = opt.voterIds.filter((uid) => uid !== user.id);
    if (opt.id === optionId) {
      opt.voterIds.push(user.id);
    }
  }
  savePlatformState();
  syncCommunityMessageToConvex(msg);
  const hydrated = hydrateCommunityMessageAuthor(msg);
  emitPlatformEvent({ type: "community:edit", spaceId, message: hydrated });
  return hydrated;
}

export function toggleCommunityMessagePin(
  actingUser: UserProfile,
  spaceId: string,
  messageId: string
): CommunityMessage {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Only Admins or Instructors can pin messages.");
  }
  loadPlatformFromDisk();
  const msg = state.spaceMessages.find((m) => m.id === messageId && m.spaceId === spaceId);
  if (!msg) throw new Error("Message not found.");
  msg.isPinned = !msg.isPinned;
  savePlatformState();
  syncCommunityMessageToConvex(msg);
  emitPlatformEvent({ type: "community:pin", spaceId, messageId, isPinned: msg.isPinned });
  return hydrateCommunityMessageAuthor(msg);
}

export function deleteCommunityMessage(
  actingUser: UserProfile,
  spaceId: string,
  messageId: string
): boolean {
  loadPlatformFromDisk();
  const idx = state.spaceMessages.findIndex((m) => m.id === messageId && m.spaceId === spaceId);
  if (idx < 0) return false;
  const msg = state.spaceMessages[idx];
  if (msg.userId !== actingUser.id && !isStaffRole(actingUser.role)) {
    throw new Error("You do not have permission to delete this message.");
  }
  state.spaceMessages.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteCommunityMessage", { messageId }));
  emitPlatformEvent({ type: "community:delete", spaceId, messageId });
  return true;
}

export function listAllCommunityMessagesForAdmin(actingUser: UserProfile): CommunityMessage[] {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  return state.spaceMessages
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200)
    .map(hydrateCommunityMessageAuthor);
}

export function createContentReport(
  user: UserProfile,
  input: {
    targetType: ContentReport["targetType"];
    targetId: string;
    spaceId?: string;
    reason: string;
    snippet?: string;
  }
): ContentReport {
  loadPlatformFromDisk();
  const rep: ContentReport = {
    id: `rpt_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    targetType: input.targetType,
    targetId: input.targetId,
    spaceId: input.spaceId,
    reporterId: user.id,
    reporterName: user.displayName,
    reason: input.reason.trim().slice(0, 300) || "Inappropriate content",
    snippet: input.snippet?.trim().slice(0, 160),
    status: "open",
    createdAt: new Date().toISOString(),
  };
  state.reports.unshift(rep);
  savePlatformState();
  syncReportToConvex(rep);
  return rep;
}

export function listContentReports(actingUser: UserProfile): ContentReport[] {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  return state.reports.slice();
}

export function resolveContentReport(
  actingUser: UserProfile,
  reportId: string,
  action: "resolved" | "dismissed",
  note?: string
): ContentReport {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  const rep = state.reports.find((r) => r.id === reportId);
  if (!rep) throw new Error("Report not found.");
  rep.status = action;
  rep.resolutionNote = note?.trim() || undefined;
  rep.resolvedAt = new Date().toISOString();
  savePlatformState();
  syncReportToConvex(rep);
  return rep;
}

// ============================================================================
// 3. REAL-TIME DIRECT MESSAGING & DPX TEAM INBOX
// ============================================================================

export function listDirectThreadsForUser(user: UserProfile, scope: "personal" | "staff_inbox" = "personal") {
  loadPlatformFromDisk();
  const isStaff = isStaffRole(user.role);
  const allThreads = state.directThreads.filter((t) => {
    if (scope === "staff_inbox" && isStaff) {
      return (
        t.participantIds.includes(user.id) ||
        t.department === "CEO" ||
        t.department === "Admin" ||
        t.department === "Instructor" ||
        t.department === "Support"
      );
    }
    return t.participantIds.includes(user.id);
  });

  return allThreads
    .slice()
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    .map((t) => {
      const otherIds = t.participantIds.filter((id) => id !== user.id);
      const participants = t.participantIds
        .map((id) => getUserByIdUnsafe(id))
        .filter((p): p is UserProfile => Boolean(p))
        .map((p) => ({
          id: p.id,
          displayName: p.displayName,
          handle: p.handle,
          role: p.role,
          teamTitle: p.teamTitle,
          teamAvailability: p.teamAvailability,
          avatarColor: p.avatarColor,
          avatarUrl: p.avatarUrl,
        }));
      const peer = participants.find((p) => otherIds.includes(p.id)) || participants[0];
      return {
        ...t,
        unreadCount: t.unreadByUser[user.id] || 0,
        peer,
        participants,
      };
    });
}

function canUserAccessThread(user: UserProfile, thread: DirectMessageThread): boolean {
  if (thread.participantIds.includes(user.id)) return true;
  if (
    isStaffRole(user.role) &&
    (thread.department === "Admin" || thread.department === "Support" || thread.department === "CEO" || thread.department === "Instructor")
  ) {
    return true;
  }
  return false;
}

export function getOrCreateDirectThread(
  user: UserProfile,
  input: {
    recipientId?: string;
    department?: DirectMessageThread["department"];
    subject?: string;
  }
): DirectMessageThread {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  if (!user.emailVerified && !isStaffRole(user.role)) {
    throw new Error("Verify your email address before sending direct messages.");
  }

  let recipient: UserProfile | null = null;
  const senderIsExec = isDirectMessageExec(user.role);

  if (input.recipientId) {
    recipient = getUserByIdUnsafe(input.recipientId);
    if (!recipient) throw new Error("Recipient account was not found.");
    if (recipient.id === user.id) throw new Error("You cannot open a DM thread with yourself.");
    if (!senderIsExec && !isDirectMessageExec(recipient.role)) {
      throw new Error("Direct messages are only enabled with the DPX CEO and Super Admin.");
    }
  } else if (input.department && input.department !== "Peer") {
    const allUsers = listAllUsersSanitized();
    recipient =
      allUsers.find((u) => {
        if (u.id === user.id) return false;
        if (input.department === "CEO") return u.role === "ceo";
        return u.role === "super_admin";
      }) ||
      allUsers.find((u) => u.id !== user.id && isDirectMessageExec(u.role)) ||
      null;
    if (!recipient) {
      throw new Error("No DPX CEO or Super Admin account is available yet.");
    }
  } else {
    throw new Error("Specify a DPX CEO or Super Admin recipient.");
  }

  const department: DirectMessageThread["department"] =
    recipient.role === "ceo"
      ? "CEO"
      : isDirectMessageExec(recipient.role)
        ? "Admin"
        : senderIsExec
          ? user.role === "ceo"
            ? "CEO"
            : "Admin"
          : "Peer";

  const sortedPair = [user.id, recipient.id].sort();
  const existing = state.directThreads.find(
    (t) =>
      t.participantIds.length === 2 &&
      t.participantIds.slice().sort().join(":") === sortedPair.join(":")
  );
  if (existing) return existing;

  const now = new Date().toISOString();
  const thread: DirectMessageThread = {
    id: `dm_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    participantIds: [user.id, recipient.id],
    subject: input.subject?.trim().slice(0, 80) || undefined,
    department,
    lastMessageText: "",
    lastMessageAt: now,
    unreadByUser: { [user.id]: 0, [recipient.id]: 0 },
    createdAt: now,
  };
  state.directThreads.unshift(thread);
  savePlatformState();
  syncDirectThreadToConvex(thread);
  return thread;
}

export function listDirectMessages(user: UserProfile, threadId: string): DirectMessageRecord[] {
  loadPlatformFromDisk();
  const thread = state.directThreads.find((t) => t.id === threadId);
  if (!thread || !canUserAccessThread(user, thread)) {
    throw new Error("Direct message conversation not found or access denied.");
  }
  thread.unreadByUser[user.id] = 0;
  const msgs = state.directMessages.filter((m) => m.threadId === threadId);
  for (const m of msgs) {
    if (!m.readBy.includes(user.id)) m.readBy.push(user.id);
  }
  savePlatformState();
  syncDirectThreadToConvex(thread);
  return msgs;
}

export function sendDirectMessage(
  user: UserProfile,
  threadId: string,
  input: {
    text: string;
    attachmentUrl?: string;
    attachmentType?: "image" | "video" | "audio" | "file";
    voiceUrl?: string;
    voiceDurationSec?: number;
    fileName?: string;
    fileSizeBytes?: number;
    replyToId?: string;
    forwardedFrom?: { userName: string; spaceName?: string };
  }
): DirectMessageRecord {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  if (!user.emailVerified && !isStaffRole(user.role)) {
    throw new Error("Verify your email address before sending direct messages.");
  }
  const thread = state.directThreads.find((t) => t.id === threadId);
  if (!thread || !canUserAccessThread(user, thread)) {
    throw new Error("Direct message conversation not found or access denied.");
  }

  const participants = thread.participantIds
    .map((pid) => getUserByIdUnsafe(pid))
    .filter((u): u is UserProfile => Boolean(u));
  if (!participants.some((p) => isDirectMessageExec(p.role)) && !isDirectMessageExec(user.role)) {
    throw new Error("Direct messaging is only available with DPX CEO and Super Admin.");
  }

  const text = (input.text || "").trim().slice(0, 1500);
  const attachmentUrl = isSafeMediaUrl(input.attachmentUrl);
  const voiceUrl = isSafeMediaUrl(input.voiceUrl);
  const fileName = input.fileName?.trim().slice(0, 120) || undefined;
  const fileSizeBytes =
    typeof input.fileSizeBytes === "number" && Number.isFinite(input.fileSizeBytes)
      ? Math.max(0, Math.round(input.fileSizeBytes))
      : undefined;

  const attachmentType = attachmentUrl
    ? input.attachmentType ||
      (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(attachmentUrl) || attachmentUrl.startsWith("data:video/")
        ? "video"
        : /\.(mp3|wav|ogg|m4a|weba|aac)(\?|$)/i.test(attachmentUrl) || attachmentUrl.startsWith("data:audio/")
          ? "audio"
          : /\.(pdf|txt|csv|doc|docx|zip|json)(\?|$)/i.test(attachmentUrl)
            ? "file"
            : "image")
    : undefined;

  if (!text && !attachmentUrl && !voiceUrl) {
    throw new Error("Enter a message or attach media, a voice note, or file.");
  }

  const replyTarget = input.replyToId
    ? state.directMessages.find((m) => m.id === input.replyToId && m.threadId === threadId)
    : undefined;

  const now = new Date().toISOString();
  const msg: DirectMessageRecord = {
    id: `dmsg_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    threadId,
    senderId: user.id,
    senderName: user.displayName,
    senderRole: user.role,
    text:
      text ||
      (voiceUrl
        ? "Voice message"
        : attachmentType === "video"
          ? "Sent a video"
          : attachmentType === "file"
            ? fileName || "Sent a document"
            : "Sent a photo"),
    attachmentUrl,
    attachmentType,
    voiceUrl,
    voiceDurationSec:
      typeof input.voiceDurationSec === "number" && Number.isFinite(input.voiceDurationSec)
        ? Math.max(1, Math.min(600, Math.round(input.voiceDurationSec)))
        : undefined,
    fileName,
    fileSizeBytes,
    replyToId: replyTarget?.id,
    replyPreview: replyTarget
      ? { userName: replyTarget.senderName, text: replyTarget.text.slice(0, 90) }
      : undefined,
    reactions: {},
    forwardedFrom: input.forwardedFrom?.userName
      ? {
          userName: input.forwardedFrom.userName.slice(0, 60),
          spaceName: input.forwardedFrom.spaceName?.slice(0, 60),
        }
      : undefined,
    isPinned: false,
    readBy: [user.id],
    createdAt: now,
  };

  state.directMessages.push(msg);
  if (state.directMessages.length > 4000) {
    state.directMessages.splice(0, state.directMessages.length - 4000);
  }

  thread.lastMessageText = msg.text.slice(0, 120);
  thread.lastMessageAt = now;
  for (const pid of thread.participantIds) {
    if (pid !== user.id) {
      thread.unreadByUser[pid] = (thread.unreadByUser[pid] || 0) + 1;
    } else {
      thread.unreadByUser[pid] = 0;
    }
  }

  savePlatformState();
  syncDirectThreadToConvex(thread);
  syncDirectMessageToConvex(msg);
  emitPlatformEvent({ type: "dm:message", thread, message: msg });

  for (const pid of thread.participantIds) {
    if (pid === user.id) continue;
    const recipient = getUserByIdUnsafe(pid);
    if (!recipient || recipient.isBanned) continue;
    if (recipient.notificationSettings && recipient.notificationSettings.directMessages === false) {
      continue;
    }
    pushUserNotification(pid, "directMessages", {
      kind: "direct_message",
      bias: "Neutral",
      action: "WAIT",
      symbol: "DM",
      timeframe: thread.department || "Direct",
      title: `New message from ${user.displayName}`,
      message: msg.text.slice(0, 180),
      confidenceScore: 100,
      source: "DPX Direct Messages",
      sourceRefId: `dm:${msg.id}`,
      targetTab: "team_dm",
      targetContext: { threadId: thread.id },
      dedupeMinutes: 1,
    });
  }

  return msg;
}

export function editDirectMessage(
  user: UserProfile,
  threadId: string,
  messageId: string,
  newText: string
): DirectMessageRecord {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  const thread = state.directThreads.find((t) => t.id === threadId);
  if (!thread || !canUserAccessThread(user, thread)) {
    throw new Error("Conversation not found or access denied.");
  }
  const msg = state.directMessages.find((m) => m.id === messageId && m.threadId === threadId);
  if (!msg) throw new Error("Message not found.");
  if (msg.senderId !== user.id && !isDirectMessageExec(user.role)) {
    throw new Error("You can only edit your own messages.");
  }
  const clean = newText.trim().slice(0, 1500);
  if (!clean) throw new Error("Message text cannot be empty.");
  msg.text = clean;
  msg.editedAt = new Date().toISOString();
  savePlatformState();
  syncDirectMessageToConvex(msg);
  emitPlatformEvent({ type: "dm:edit", threadId, message: msg });
  return msg;
}

export function reactToDirectMessage(
  user: UserProfile,
  threadId: string,
  messageId: string,
  emoji: string
): DirectMessageRecord {
  loadPlatformFromDisk();
  const thread = state.directThreads.find((t) => t.id === threadId);
  if (!thread || !canUserAccessThread(user, thread)) {
    throw new Error("Conversation not found or access denied.");
  }
  const msg = state.directMessages.find((m) => m.id === messageId && m.threadId === threadId);
  if (!msg) throw new Error("Message not found.");
  const clean = emoji.trim().slice(0, 8);
  if (!clean) throw new Error("Reaction emoji required.");
  const reactions = msg.reactions || {};
  const list = reactions[clean] || [];
  if (list.includes(user.id)) {
    reactions[clean] = list.filter((id) => id !== user.id);
    if (reactions[clean].length === 0) delete reactions[clean];
  } else {
    reactions[clean] = [...list, user.id];
  }
  msg.reactions = reactions;
  savePlatformState();
  syncDirectMessageToConvex(msg);
  emitPlatformEvent({ type: "dm:reaction", threadId, messageId, reactions });
  return msg;
}

export function pinDirectMessage(
  user: UserProfile,
  threadId: string,
  messageId: string
): DirectMessageRecord {
  loadPlatformFromDisk();
  const thread = state.directThreads.find((t) => t.id === threadId);
  if (!thread || !canUserAccessThread(user, thread)) {
    throw new Error("Conversation not found or access denied.");
  }
  const msg = state.directMessages.find((m) => m.id === messageId && m.threadId === threadId);
  if (!msg) throw new Error("Message not found.");
  msg.isPinned = !msg.isPinned;
  savePlatformState();
  syncDirectMessageToConvex(msg);
  emitPlatformEvent({ type: "dm:pin", threadId, messageId, isPinned: Boolean(msg.isPinned) });
  return msg;
}

export function deleteDirectMessage(
  user: UserProfile,
  threadId: string,
  messageId: string
): boolean {
  loadPlatformFromDisk();
  const thread = state.directThreads.find((t) => t.id === threadId);
  if (!thread || !canUserAccessThread(user, thread)) {
    throw new Error("Conversation not found or access denied.");
  }
  const idx = state.directMessages.findIndex((m) => m.id === messageId && m.threadId === threadId);
  if (idx < 0) return false;
  const msg = state.directMessages[idx];
  if (msg.senderId !== user.id && !isDirectMessageExec(user.role)) {
    throw new Error("You can only delete your own messages.");
  }
  state.directMessages.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteDirectMessage", { messageId }));
  emitPlatformEvent({ type: "dm:delete", threadId, messageId });
  return true;
}

// ============================================================================
// 4. DPX ACADEMY LMS & UPCOMING LIVE CLASSES
// ============================================================================

export function listCoursesForUser(user: UserProfile | null, includeDrafts = false) {
  loadPlatformFromDisk();
  const isStaff = user ? isStaffRole(user.role) : false;
  const hasPremium = user
    ? canAccessPremiumContent({
        role: user.role,
        membershipTier: user.membershipTier,
        premiumExpiresAt: user.premiumExpiresAt,
      })
    : false;

  return state.courses
    .filter((c) => (includeDrafts && isStaff ? true : c.published))
    .slice()
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || b.updatedAt.localeCompare(a.updatedAt))
    .map((course) => {
      const modules = state.modules
        .filter((m) => m.courseId === course.id)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const lessons = state.lessons
        .filter((l) => l.courseId === course.id)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const enrollment = user
        ? state.enrollments.find((e) => e.userId === user.id && e.courseId === course.id)
        : undefined;
      const completedCount = enrollment
        ? enrollment.completedLessonIds.filter((lid) => lessons.some((l) => l.id === lid)).length
        : 0;
      const progressPct = lessons.length > 0 ? Math.round((completedCount / lessons.length) * 100) : 0;
      const totalMinutes = lessons.reduce((acc, l) => acc + (l.durationMinutes || 0), 0);
      const locked = course.accessTier === "premium" && !hasPremium;

      return {
        ...course,
        moduleCount: modules.length,
        lessonCount: lessons.length,
        totalMinutes,
        enrolled: Boolean(enrollment),
        completedLessonsCount: completedCount,
        progressPct,
        completedAt: enrollment?.completedAt,
        locked,
      };
    });
}

export function getCourseDetailForUser(user: UserProfile, courseId: string) {
  loadPlatformFromDisk();
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) throw new Error("Course not found.");
  const isStaff = isStaffRole(user.role);
  if (!course.published && !isStaff) throw new Error("Course is not published yet.");

  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  const courseLocked = course.accessTier === "premium" && !hasPremium;

  const modules = state.modules
    .filter((m) => m.courseId === courseId)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const rawLessons = state.lessons
    .filter((l) => l.courseId === courseId)
    .sort((a, b) => a.orderIndex - b.orderIndex);

  const lessons = rawLessons.map((l) => {
    const lessonLocked = courseLocked && !l.isFreePreview && !isStaff;
    const note = state.lessonNotes.find((n) => n.userId === user.id && n.lessonId === l.id)?.note || "";
    const questions = state.lessonQuestions
      .filter((q) => q.lessonId === l.id)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (lessonLocked) {
      return {
        ...l,
        locked: true,
        contentMarkdown: "Upgrade to DPX Premium to unlock this lesson.",
        videoUrl: undefined,
        userNote: "",
        questions: [],
      };
    }
    return {
      ...l,
      locked: false,
      userNote: note,
      questions,
    };
  });

  const enrollment = state.enrollments.find((e) => e.userId === user.id && e.courseId === courseId);
  const completedCount = enrollment
    ? enrollment.completedLessonIds.filter((lid) => rawLessons.some((l) => l.id === lid)).length
    : 0;
  const progressPct = rawLessons.length > 0 ? Math.round((completedCount / rawLessons.length) * 100) : 0;

  return {
    course: {
      ...course,
      locked: courseLocked,
      enrolled: Boolean(enrollment),
      completedLessonIds: enrollment?.completedLessonIds || [],
      progressPct,
      completedAt: enrollment?.completedAt,
    },
    modules,
    lessons,
  };
}

const SEEDED_RECORD_ID = /^(crs|mod|lsn|les)_[a-z0-9_]{3,60}$/;

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function upsertAcademyCourse(
  actingUser: UserProfile,
  input: {
    id?: string;
    title: string;
    category: AcademyCourse["category"];
    level: AcademyCourse["level"];
    accessTier: "free" | "premium";
    description: string;
    coverImageUrl?: string;
    published?: boolean;
    xpReward?: number;
    sortOrder?: number;
  }
): AcademyCourse {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Only Admins or Instructors can manage Academy courses.");
  }
  loadPlatformFromDisk();
  const title = input.title.trim().slice(0, 100);
  if (!title) throw new Error("Course title is required.");
  const now = new Date().toISOString();
  const requestedId = input.id?.trim();
  const existing = requestedId ? state.courses.find((c) => c.id === requestedId) : undefined;
  // A caller-supplied id that matches the seeded namespace may create a record;
  // anything else must already exist, so a typo can never silently duplicate a course.
  if (requestedId && !existing && !SEEDED_RECORD_ID.test(requestedId)) {
    throw new Error("Course not found.");
  }

  if (existing) {
    const wasPublished = existing.published;
    existing.title = title;
    existing.category = input.category;
    existing.level = input.level;
    existing.accessTier = input.accessTier === "premium" ? "premium" : "free";
    existing.description = input.description.trim();
    existing.coverImageUrl = input.coverImageUrl?.trim() || undefined;
    if (typeof input.published === "boolean") existing.published = input.published;
    if (typeof input.xpReward === "number") existing.xpReward = Math.max(10, Math.round(input.xpReward));
    if (typeof input.sortOrder === "number") existing.sortOrder = input.sortOrder;
    existing.updatedAt = now;
    savePlatformState();
    syncCourseToConvex(existing);
    if (!wasPublished && existing.published) {
      broadcastAppNotification({
        settingKey: "academy",
        excludeUserId: actingUser.id,
        buildForUser: () => ({
          kind: "academy",
          bias: "Neutral",
          action: "WAIT",
          symbol: "Academy",
          timeframe: existing.level,
          title: `New Course Released: ${existing.title}`,
          message: existing.description.slice(0, 180),
          confidenceScore: 100,
          source: `DPX Academy · ${existing.category}`,
          sourceRefId: `crs:${existing.id}`,
          targetTab: "academy",
          targetContext: { courseId: existing.id },
          dedupeMinutes: 10,
        }),
      });
    }
    return existing;
  }

  const baseSlug = slugifyTitle(title);
  const created: AcademyCourse = {
    id: requestedId || `crs_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    slug: requestedId ? baseSlug : `${baseSlug}-${Math.floor(100 + Math.random() * 899)}`,
    title,
    category: input.category || "Trading Basics",
    level: input.level || "Beginner",
    accessTier: input.accessTier === "premium" ? "premium" : "free",
    description: input.description.trim() || "Structured financial trading curriculum.",
    coverImageUrl: input.coverImageUrl?.trim() || undefined,
    instructorId: actingUser.id,
    instructorName: actingUser.displayName,
    published: input.published !== false,
    xpReward: Math.max(10, Math.round(input.xpReward || 120)),
    sortOrder:
      typeof input.sortOrder === "number"
        ? input.sortOrder
        : state.courses.reduce((max, c) => Math.max(max, c.sortOrder || 0), 0) + 10,
    createdAt: now,
    updatedAt: now,
  };
  state.courses.unshift(created);
  savePlatformState();
  syncCourseToConvex(created);
  if (created.published) {
    broadcastAppNotification({
      settingKey: "academy",
      excludeUserId: actingUser.id,
      buildForUser: () => ({
        kind: "academy",
        bias: "Neutral",
        action: "WAIT",
        symbol: "Academy",
        timeframe: created.level,
        title: `New Course Released: ${created.title}`,
        message: created.description.slice(0, 180),
        confidenceScore: 100,
        source: `DPX Academy · ${created.category}`,
        sourceRefId: `crs:${created.id}`,
        targetTab: "academy",
        targetContext: { courseId: created.id },
        dedupeMinutes: 10,
      }),
    });
  }
  return created;
}

export function deleteAcademyCourse(actingUser: UserProfile, courseId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.courses.findIndex((c) => c.id === courseId);
  if (idx < 0) return false;
  state.courses.splice(idx, 1);
  state.modules = state.modules.filter((m) => m.courseId !== courseId);
  state.lessons = state.lessons.filter((l) => l.courseId !== courseId);
  state.enrollments = state.enrollments.filter((e) => e.courseId !== courseId);
  state.lessonQuestions = state.lessonQuestions.filter((q) => q.courseId !== courseId);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteAcademyCourse", { courseId }));
  return true;
}

export function deleteAcademyLesson(actingUser: UserProfile, lessonId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.lessons.findIndex((l) => l.id === lessonId);
  if (idx < 0) return false;
  state.lessons.splice(idx, 1);
  state.lessonQuestions = state.lessonQuestions.filter((q) => q.lessonId !== lessonId);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteAcademyLesson", { lessonId }));
  return true;
}

export function upsertAcademyModule(
  actingUser: UserProfile,
  input: { id?: string; courseId: string; title: string; description?: string; orderIndex?: number }
): AcademyModule {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const course = state.courses.find((c) => c.id === input.courseId);
  if (!course) throw new Error("Course not found.");
  const title = input.title.trim().slice(0, 100);
  if (!title) throw new Error("Module title is required.");
  const requestedId = input.id?.trim();
  const existing = requestedId ? state.modules.find((m) => m.id === requestedId) : undefined;
  if (requestedId && !existing && !SEEDED_RECORD_ID.test(requestedId)) {
    throw new Error("Module not found.");
  }

  if (existing) {
    existing.title = title;
    existing.description = input.description?.trim() || existing.description;
    if (typeof input.orderIndex === "number") existing.orderIndex = input.orderIndex;
    course.updatedAt = new Date().toISOString();
    savePlatformState();
    syncModuleToConvex(existing);
    syncCourseToConvex(course);
    return existing;
  }

  const orderIndex =
    typeof input.orderIndex === "number"
      ? input.orderIndex
      : state.modules.filter((m) => m.courseId === input.courseId).length + 1;
  const created: AcademyModule = {
    id: requestedId || `mod_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    courseId: input.courseId,
    title,
    description: input.description?.trim() || "",
    orderIndex,
  };
  state.modules.push(created);
  course.updatedAt = new Date().toISOString();
  savePlatformState();
  syncModuleToConvex(created);
  syncCourseToConvex(course);
  return created;
}

export function upsertAcademyLesson(
  actingUser: UserProfile,
  input: {
    id?: string;
    courseId: string;
    moduleId: string;
    title: string;
    summary?: string;
    contentMarkdown: string;
    videoUrl?: string;
    durationMinutes?: number;
    orderIndex?: number;
    isFreePreview?: boolean;
  }
): AcademyLesson {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const course = state.courses.find((c) => c.id === input.courseId);
  if (!course) throw new Error("Course not found.");
  const mod = state.modules.find((m) => m.id === input.moduleId && m.courseId === input.courseId);
  if (!mod) throw new Error("Module not found in this course.");
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new Error("Lesson title is required.");
  const requestedId = input.id?.trim();
  const existing = requestedId ? state.lessons.find((l) => l.id === requestedId) : undefined;
  if (requestedId && !existing && !SEEDED_RECORD_ID.test(requestedId)) {
    throw new Error("Lesson not found.");
  }

  if (existing) {
    existing.title = title;
    existing.summary = input.summary?.trim() || existing.summary;
    existing.contentMarkdown = input.contentMarkdown.trim() || existing.contentMarkdown;
    existing.videoUrl = input.videoUrl?.trim() || undefined;
    if (typeof input.durationMinutes === "number") existing.durationMinutes = Math.max(1, Math.round(input.durationMinutes));
    if (typeof input.orderIndex === "number") existing.orderIndex = input.orderIndex;
    if (typeof input.isFreePreview === "boolean") existing.isFreePreview = input.isFreePreview;
    course.updatedAt = new Date().toISOString();
    savePlatformState();
    syncLessonToConvex(existing);
    syncCourseToConvex(course);
    return existing;
  }

  const orderIndex =
    typeof input.orderIndex === "number"
      ? input.orderIndex
      : state.lessons.filter((l) => l.moduleId === input.moduleId).length + 1;
  const created: AcademyLesson = {
    id: requestedId || `les_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    courseId: input.courseId,
    moduleId: input.moduleId,
    title,
    summary: input.summary?.trim() || "",
    contentMarkdown: input.contentMarkdown.trim() || "Lesson notes coming soon.",
    videoUrl: input.videoUrl?.trim() || undefined,
    durationMinutes: Math.max(1, Math.round(input.durationMinutes || 10)),
    orderIndex,
    isFreePreview: Boolean(input.isFreePreview),
  };
  state.lessons.push(created);
  course.updatedAt = new Date().toISOString();
  savePlatformState();
  syncLessonToConvex(created);
  syncCourseToConvex(course);
  return created;
}

export function enrollInCourse(user: UserProfile, courseId: string): CourseEnrollment {
  loadPlatformFromDisk();
  const course = state.courses.find((c) => c.id === courseId && c.published);
  if (!course) throw new Error("Course not found.");
  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  if (course.accessTier === "premium" && !hasPremium) {
    throw new Error("Upgrade to DPX Premium to enroll in this course.");
  }

  const existing = state.enrollments.find((e) => e.userId === user.id && e.courseId === courseId);
  if (existing) return existing;

  const enrollment: CourseEnrollment = {
    id: `enr_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    userId: user.id,
    courseId,
    enrolledAt: new Date().toISOString(),
    completedLessonIds: [],
  };
  state.enrollments.push(enrollment);
  savePlatformState();
  syncEnrollmentToConvex(enrollment);
  return enrollment;
}

export function toggleLessonCompletion(user: UserProfile, courseId: string, lessonId: string) {
  loadPlatformFromDisk();
  const lesson = state.lessons.find((l) => l.id === lessonId && l.courseId === courseId);
  if (!lesson) throw new Error("Lesson not found.");
  const enrollment = enrollInCourse(user, courseId);

  const already = enrollment.completedLessonIds.includes(lessonId);
  if (already) {
    enrollment.completedLessonIds = enrollment.completedLessonIds.filter((id) => id !== lessonId);
    enrollment.completedAt = undefined;
  } else {
    enrollment.completedLessonIds.push(lessonId);
    enrollment.lastLessonId = lessonId;
    awardUserXp(user.id, 20);
  }

  const courseLessons = state.lessons.filter((l) => l.courseId === courseId);
  const allDone =
    courseLessons.length > 0 && courseLessons.every((l) => enrollment.completedLessonIds.includes(l.id));
  if (allDone && !enrollment.completedAt) {
    enrollment.completedAt = new Date().toISOString();
    const course = state.courses.find((c) => c.id === courseId);
    awardUserXp(user.id, course?.xpReward || 100);
  }

  savePlatformState();
  syncEnrollmentToConvex(enrollment);
  return getCourseDetailForUser(user, courseId);
}

export function saveLessonNote(user: UserProfile, lessonId: string, note: string): LessonNote {
  loadPlatformFromDisk();
  const clean = note.slice(0, 2000);
  const existing = state.lessonNotes.find((n) => n.userId === user.id && n.lessonId === lessonId);
  const now = new Date().toISOString();
  if (existing) {
    existing.note = clean;
    existing.updatedAt = now;
    savePlatformState();
    syncLessonNoteToConvex(existing);
    return existing;
  }
  const created: LessonNote = { userId: user.id, lessonId, note: clean, updatedAt: now };
  state.lessonNotes.push(created);
  savePlatformState();
  syncLessonNoteToConvex(created);
  return created;
}

export function addLessonQuestion(user: UserProfile, courseId: string, lessonId: string, question: string): LessonQuestion {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  if (!user.emailVerified && !isStaffRole(user.role)) {
    throw new Error("Verify your email before asking lesson questions.");
  }
  const clean = question.trim().slice(0, 600);
  if (!clean) throw new Error("Question cannot be empty.");
  const item: LessonQuestion = {
    id: `lq_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    courseId,
    lessonId,
    userId: user.id,
    userName: user.displayName,
    userRole: user.role,
    question: clean,
    createdAt: new Date().toISOString(),
  };
  state.lessonQuestions.unshift(item);
  savePlatformState();
  syncLessonQuestionToConvex(item);
  return item;
}

export function answerLessonQuestion(actingUser: UserProfile, questionId: string, answer: string): LessonQuestion {
  if (!isStaffRole(actingUser.role)) throw new Error("Only staff can publish official lesson answers.");
  loadPlatformFromDisk();
  const q = state.lessonQuestions.find((x) => x.id === questionId);
  if (!q) throw new Error("Question not found.");
  q.answer = answer.trim().slice(0, 1200);
  q.answeredByName = actingUser.displayName;
  q.answeredAt = new Date().toISOString();
  savePlatformState();
  syncLessonQuestionToConvex(q);

  if (q.userId && q.userId !== actingUser.id) {
    const asker = getUserByIdUnsafe(q.userId);
    if (asker && !asker.isBanned && (!asker.notificationSettings || asker.notificationSettings.academy !== false)) {
      pushUserNotification(q.userId, "academy", {
        kind: "academy",
        bias: "Neutral",
        action: "WAIT",
        symbol: "Q&A",
        timeframe: "Lesson",
        title: `${actingUser.displayName} answered your Academy question`,
        message: q.answer.slice(0, 180),
        confidenceScore: 100,
        source: "DPX Academy Q&A",
        sourceRefId: `lq:${q.id}`,
        targetTab: "academy",
        targetContext: { courseId: q.courseId },
        dedupeMinutes: 1,
      });
    }
  }

  return q;
}

export function listUpcomingClasses(user: UserProfile | null) {
  loadPlatformFromDisk();
  const remindedIds = new Set(user?.remindedClassIds || []);
  return state.upcomingClasses
    .slice()
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
    .map((c) => ({
      ...c,
      reminded: remindedIds.has(c.id),
    }));
}

export function upsertUpcomingClass(
  actingUser: UserProfile,
  input: {
    id?: string;
    title: string;
    topic: string;
    category?: string;
    scheduledAt: string;
    durationMinutes?: number;
    accessTier?: "free" | "premium";
    joinUrl?: string;
    description?: string;
  }
): UpcomingLiveClass {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new Error("Class title is required.");
  if (input.id) {
    const existing = state.upcomingClasses.find((c) => c.id === input.id);
    if (!existing) throw new Error("Class not found.");
    existing.title = title;
    existing.topic = input.topic.trim() || existing.topic;
    existing.category = input.category?.trim() || existing.category;
    existing.scheduledAt = input.scheduledAt || existing.scheduledAt;
    if (typeof input.durationMinutes === "number") existing.durationMinutes = input.durationMinutes;
    existing.accessTier = input.accessTier === "premium" ? "premium" : "free";
    existing.joinUrl = input.joinUrl?.trim() || undefined;
    existing.description = input.description?.trim() || existing.description;
    savePlatformState();
    syncUpcomingClassToConvex(existing);
    return existing;
  }
  const created: UpcomingLiveClass = {
    id: `cls_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    title,
    topic: input.topic.trim() || title,
    category: input.category?.trim() || "Market Structure",
    instructorId: actingUser.id,
    instructorName: actingUser.displayName,
    scheduledAt: input.scheduledAt || new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    durationMinutes: Math.max(15, Math.round(input.durationMinutes || 60)),
    accessTier: input.accessTier === "premium" ? "premium" : "free",
    joinUrl: input.joinUrl?.trim() || undefined,
    description: input.description?.trim() || "Live interactive DPX Academy session.",
    createdAt: new Date().toISOString(),
  };
  state.upcomingClasses.push(created);
  savePlatformState();
  syncUpcomingClassToConvex(created);
  broadcastAppNotification({
    settingKey: "academy",
    excludeUserId: actingUser.id,
    buildForUser: () => ({
      kind: "academy",
      bias: "Neutral",
      action: "WAIT",
      symbol: "Class",
      timeframe: `${created.durationMinutes}m`,
      title: `Live Class Scheduled: ${created.title}`,
      message: `With ${created.instructorName} · ${new Date(created.scheduledAt).toLocaleString()}`,
      confidenceScore: 100,
      source: "DPX Live Classes",
      sourceRefId: `cls:${created.id}`,
      targetTab: "academy",
      dedupeMinutes: 5,
    }),
  });
  return created;
}

export function deleteUpcomingClass(actingUser: UserProfile, classId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.upcomingClasses.findIndex((c) => c.id === classId);
  if (idx < 0) return false;
  state.upcomingClasses.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteUpcomingClass", { classId }), {
    label: "deleteUpcomingClass",
  });
  return true;
}

// ============================================================================
// 5. DPX STREAM (Short-Form Educational Videos)
// ============================================================================

export function listStreamVideos(
  user: UserProfile | null,
  tab: "for_you" | "following" | "educational" | "trending" = "for_you"
) {
  loadPlatformFromDisk();
  const hasPremium = user
    ? canAccessPremiumContent({
        role: user.role,
        membershipTier: user.membershipTier,
        premiumExpiresAt: user.premiumExpiresAt,
      })
    : false;
  const followed = new Set(user?.followedUserIds || []);

  let items = state.streamVideos.slice();
  if (tab === "following" && user) {
    items = items.filter((v) => followed.has(v.creatorId));
  } else if (tab === "educational") {
    items = items.filter((v) => v.category === "Educational" || v.category === "Market Breakdown");
  }

  if (tab === "trending") {
    items.sort(
      (a, b) =>
        b.likesUserIds.length * 3 + b.viewsCount - (a.likesUserIds.length * 3 + a.viewsCount)
    );
  } else {
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return items.map((v) => {
    const locked = v.accessTier === "premium" && !hasPremium;
    return {
      ...v,
      locked,
      videoUrl: locked ? "" : v.videoUrl,
      likesCount: v.likesUserIds.length,
      likedByMe: user ? v.likesUserIds.includes(user.id) : false,
      followingCreator: followed.has(v.creatorId),
    };
  });
}

export function publishStreamVideo(
  actingUser: UserProfile,
  input: {
    title: string;
    caption: string;
    category: StreamVideoItem["category"];
    videoUrl: string;
    thumbnailUrl?: string;
    accessTier?: "free" | "premium";
  }
): StreamVideoItem {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Only authorized DPX instructors and admins can publish Stream videos.");
  }
  loadPlatformFromDisk();
  const title = input.title.trim().slice(0, 100);
  const videoUrl = input.videoUrl.trim();
  if (!title || !videoUrl) throw new Error("Title and video URL are required.");
  const item: StreamVideoItem = {
    id: `vid_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    title,
    caption: input.caption.trim().slice(0, 400),
    category: input.category || "Educational",
    videoUrl,
    thumbnailUrl: input.thumbnailUrl?.trim() || undefined,
    creatorId: actingUser.id,
    creatorName: actingUser.displayName,
    creatorHandle: actingUser.handle,
    creatorRole: actingUser.role,
    accessTier: input.accessTier === "premium" ? "premium" : "free",
    likesUserIds: [],
    viewsCount: 0,
    sharesCount: 0,
    comments: [],
    createdAt: new Date().toISOString(),
  };
  state.streamVideos.unshift(item);
  savePlatformState();
  syncStreamVideoToConvex(item);
  emitPlatformEvent({ type: "stream:updated", videoId: item.id });
  return item;
}

export function deleteStreamVideo(actingUser: UserProfile, videoId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.streamVideos.findIndex((v) => v.id === videoId);
  if (idx < 0) return false;
  state.streamVideos.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteStreamVideo", { videoId }), {
    label: "deleteStreamVideo",
  });
  return true;
}

export function toggleStreamLike(user: UserProfile, videoId: string) {
  loadPlatformFromDisk();
  const v = state.streamVideos.find((x) => x.id === videoId);
  if (!v) throw new Error("Video not found.");
  if (v.likesUserIds.includes(user.id)) {
    v.likesUserIds = v.likesUserIds.filter((id) => id !== user.id);
  } else {
    v.likesUserIds.push(user.id);
  }
  savePlatformState();
  syncStreamVideoToConvex(v);
  return { likesCount: v.likesUserIds.length, likedByMe: v.likesUserIds.includes(user.id) };
}

export function addStreamComment(user: UserProfile, videoId: string, text: string) {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  if (!user.emailVerified && !isStaffRole(user.role)) {
    throw new Error("Verify your email before commenting on Stream videos.");
  }
  const v = state.streamVideos.find((x) => x.id === videoId);
  if (!v) throw new Error("Video not found.");
  const clean = text.trim().slice(0, 400);
  if (!clean) throw new Error("Comment cannot be empty.");
  v.comments.push({
    id: `svc_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    userId: user.id,
    userName: user.displayName,
    text: clean,
    createdAt: new Date().toISOString(),
  });
  savePlatformState();
  syncStreamVideoToConvex(v);
  return v.comments;
}

export function trackStreamEngagement(videoId: string, action: "view" | "share") {
  loadPlatformFromDisk();
  const v = state.streamVideos.find((x) => x.id === videoId);
  if (!v) return null;
  if (action === "view") v.viewsCount += 1;
  else v.sharesCount += 1;
  savePlatformState();
  syncStreamVideoToConvex(v);
  return { viewsCount: v.viewsCount, sharesCount: v.sharesCount };
}

// ============================================================================
// 6. EDUCATIONAL CHALLENGES, QUIZZES & LEADERBOARD
// ============================================================================

export function listChallengesForUser(user: UserProfile) {
  loadPlatformFromDisk();
  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  return state.challenges
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((ch) => {
      const mySub = state.challengeSubmissions.find(
        (s) => s.challengeId === ch.id && s.userId === user.id
      );
      const participantsCount = state.challengeSubmissions.filter((s) => s.challengeId === ch.id).length;
      const locked = ch.accessTier === "premium" && !hasPremium;
      return {
        ...ch,
        locked,
        questions: locked
          ? []
          : ch.questions.map((q) => ({
              id: q.id,
              prompt: q.prompt,
              options: q.options,
              // Hide correctIndex prior to submission unless staff
              correctIndex: isStaffRole(user.role) || Boolean(mySub) ? q.correctIndex : undefined,
              explanation: isStaffRole(user.role) || Boolean(mySub) ? q.explanation : undefined,
            })),
        mySubmission: mySub || null,
        participantsCount,
      };
    });
}

export function upsertChallenge(
  actingUser: UserProfile,
  input: {
    id?: string;
    title: string;
    description: string;
    type: LearningChallenge["type"];
    status: LearningChallenge["status"];
    accessTier: "free" | "premium";
    xpReward: number;
    badgeTitle: string;
    startsAt?: string;
    endsAt?: string;
    questions?: ChallengeQuizQuestion[];
    taskChecklist?: string[];
  }
): LearningChallenge {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new Error("Challenge title is required.");
  const now = new Date();
  const ch: LearningChallenge = {
    id: input.id || `chl_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    title,
    description: input.description.trim() || "Test your trading knowledge and earn XP.",
    type: input.type || "weekly_quiz",
    status: input.status || "active",
    accessTier: input.accessTier === "premium" ? "premium" : "free",
    xpReward: Math.max(25, Math.round(input.xpReward || 150)),
    badgeTitle: input.badgeTitle.trim() || "DPX Achiever",
    startsAt: input.startsAt || now.toISOString(),
    endsAt: input.endsAt || new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString(),
    questions: Array.isArray(input.questions) ? input.questions : [],
    taskChecklist: Array.isArray(input.taskChecklist) ? input.taskChecklist : [],
    createdById: actingUser.id,
    createdAt: now.toISOString(),
  };

  if (input.id) {
    const idx = state.challenges.findIndex((c) => c.id === input.id);
    if (idx >= 0) state.challenges[idx] = ch;
    else state.challenges.unshift(ch);
  } else {
    state.challenges.unshift(ch);
  }
  savePlatformState();
  syncChallengeToConvex(ch);
  return ch;
}

export function deleteChallenge(actingUser: UserProfile, challengeId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.challenges.findIndex((c) => c.id === challengeId);
  if (idx < 0) return false;
  state.challenges.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteChallenge", { challengeId }), {
    label: "deleteChallenge",
  });
  return true;
}

export function submitChallengeAttempt(
  user: UserProfile,
  challengeId: string,
  input: { answers?: number[]; reflectionNote?: string }
) {
  loadPlatformFromDisk();
  const ch = state.challenges.find((c) => c.id === challengeId);
  if (!ch) throw new Error("Challenge not found.");
  const hasPremium = canAccessPremiumContent({
    role: user.role,
    membershipTier: user.membershipTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  if (ch.accessTier === "premium" && !hasPremium) {
    throw new Error("Upgrade to DPX Premium to participate in exclusive challenges.");
  }

  const existing = state.challengeSubmissions.find(
    (s) => s.challengeId === challengeId && s.userId === user.id
  );
  if (existing) return existing;

  const totalQuestions = ch.questions.length;
  let correctCount = 0;
  if (totalQuestions > 0 && Array.isArray(input.answers)) {
    ch.questions.forEach((q, idx) => {
      if (input.answers![idx] === q.correctIndex) correctCount++;
    });
  }
  const scorePct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 100;
  const xpAwarded = totalQuestions > 0 ? Math.max(25, Math.round((scorePct / 100) * ch.xpReward)) : ch.xpReward;

  const sub: ChallengeSubmission = {
    id: `csub_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    challengeId,
    userId: user.id,
    userName: user.displayName,
    scorePct,
    correctCount,
    totalQuestions,
    xpAwarded,
    reflectionNote: input.reflectionNote?.trim().slice(0, 500),
    submittedAt: new Date().toISOString(),
  };

  state.challengeSubmissions.push(sub);
  savePlatformState();
  syncChallengeSubmissionToConvex(sub);
  awardUserXp(user.id, xpAwarded);
  return {
    submission: sub,
    explanations: ch.questions.map((q) => ({
      questionId: q.id,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    })),
  };
}

export function getEducationalLeaderboard(viewer: UserProfile) {
  loadPlatformFromDisk();
  const users = listAllUsersSanitized().filter(
    (u) => u.privacySettings.showProgressOnLeaderboard || u.id === viewer.id
  );

  const rows = users.map((u) => {
    const userEnrollments = state.enrollments.filter((e) => e.userId === u.id);
    const lessonsCompleted = userEnrollments.reduce((acc, e) => acc + e.completedLessonIds.length, 0);
    const coursesCompleted = userEnrollments.filter((e) => Boolean(e.completedAt)).length;
    const challengeSubs = state.challengeSubmissions.filter((s) => s.userId === u.id);
    const avgQuizScore =
      challengeSubs.length > 0
        ? Math.round(challengeSubs.reduce((acc, s) => acc + s.scorePct, 0) / challengeSubs.length)
        : 0;
    const helpfulMessages = state.spaceMessages.filter((m) => m.userId === u.id).length;
    const score = u.xpPoints + lessonsCompleted * 15 + helpfulMessages * 4;

    return {
      userId: u.id,
      displayName: u.displayName,
      handle: u.handle,
      role: u.role,
      membershipTier: u.membershipTier,
      avatarColor: u.avatarColor,
      avatarUrl: u.avatarUrl,
      xpPoints: u.xpPoints,
      streakDays: u.streakDays,
      lessonsCompleted,
      coursesCompleted,
      challengesCompleted: challengeSubs.length,
      avgQuizScore,
      helpfulMessages,
      score,
    };
  });

  return rows.sort((a, b) => b.score - a.score).slice(0, 50);
}

// ============================================================================
// 7. ANNOUNCEMENTS
// ============================================================================

export function listAnnouncements(limit = 10): PlatformAnnouncement[] {
  loadPlatformFromDisk();
  return state.announcements
    .slice()
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, limit);
}

export function createAnnouncement(
  actingUser: UserProfile,
  input: { title: string; body: string; tag?: PlatformAnnouncement["tag"]; ctaLabel?: string; ctaTab?: string; pinned?: boolean }
): PlatformAnnouncement {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const title = input.title.trim().slice(0, 120);
  const body = input.body.trim().slice(0, 600);
  if (!title || !body) throw new Error("Title and body are required.");
  const item: PlatformAnnouncement = {
    id: `ann_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    title,
    body,
    tag: input.tag || "Update",
    ctaLabel: input.ctaLabel?.trim() || undefined,
    ctaTab: input.ctaTab?.trim() || undefined,
    pinned: Boolean(input.pinned),
    createdByName: actingUser.displayName,
    createdAt: new Date().toISOString(),
  };
  state.announcements.unshift(item);
  savePlatformState();
  syncAnnouncementToConvex(item);
  emitPlatformEvent({ type: "announcement:created", announcement: item });
  broadcastAppNotification({
    settingKey: "announcements",
    excludeUserId: actingUser.id,
    buildForUser: () => ({
      kind: "announcement",
      bias: "Neutral",
      action: "WAIT",
      symbol: item.tag,
      timeframe: "Notice",
      title: item.title,
      message: item.body.slice(0, 180),
      confidenceScore: 100,
      source: `DPX Announcement · ${item.createdByName}`,
      sourceRefId: `ann:${item.id}`,
      targetTab: item.ctaTab || "home",
      dedupeMinutes: 5,
    }),
  });
  return item;
}

export function deleteAnnouncement(actingUser: UserProfile, announcementId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.announcements.findIndex((a) => a.id === announcementId);
  if (idx < 0) return false;
  state.announcements.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteAnnouncement", { announcementId }), {
    label: "deleteAnnouncement",
  });
  return true;
}

// ============================================================================
// 8. PAYSTACK BILLING (NGN 5,000 / MONTH SERVER VERIFICATION)
// ============================================================================

export const PREMIUM_MONTHLY_NGN = 5000;
export const PREMIUM_MONTHLY_KOBO = PREMIUM_MONTHLY_NGN * 100;

export function createPendingPaystackTransaction(
  user: UserProfile,
  reference: string,
  authorizationUrl?: string
): PaystackTransactionRecord {
  loadPlatformFromDisk();
  const tx: PaystackTransactionRecord = {
    id: `ptx_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    reference,
    userId: user.id,
    userEmail: user.email,
    userName: user.displayName,
    planCode: "dpx_premium_monthly",
    amountNgn: PREMIUM_MONTHLY_NGN,
    amountKobo: PREMIUM_MONTHLY_KOBO,
    currency: "NGN",
    status: "pending",
    authorizationUrl,
    createdAt: new Date().toISOString(),
  };
  state.paymentTransactions.unshift(tx);
  savePlatformState();
  syncPaymentTransactionToConvex(tx);
  return tx;
}

export function completePaystackTransaction(params: {
  reference: string;
  userId?: string;
  amountKobo: number;
  currency: string;
  channel?: string;
  customerCode?: string;
}): { transaction: PaystackTransactionRecord; user: UserProfile } {
  loadPlatformFromDisk();
  if (params.currency.toUpperCase() !== "NGN" || params.amountKobo < PREMIUM_MONTHLY_KOBO) {
    throw new Error("Paid Paystack amount/currency does not match NGN 5,000 Premium plan.");
  }

  let tx = state.paymentTransactions.find((t) => t.reference === params.reference);
  const targetUserId = tx?.userId || params.userId;
  if (!targetUserId) {
    throw new Error("Transaction does not map to a valid DPX user.");
  }
  const existingUser = getUserByIdUnsafe(targetUserId);
  if (!existingUser) throw new Error("DPX user account not found for payment.");

  if (tx?.status === "success") {
    return { transaction: tx, user: existingUser };
  }

  const now = new Date().toISOString();
  if (!tx) {
    tx = {
      id: `ptx_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
      reference: params.reference,
      userId: existingUser.id,
      userEmail: existingUser.email,
      userName: existingUser.displayName,
      planCode: "dpx_premium_monthly",
      amountNgn: Math.round(params.amountKobo / 100),
      amountKobo: params.amountKobo,
      currency: "NGN",
      status: "success",
      channel: params.channel,
      verifiedAt: now,
      createdAt: now,
    };
    state.paymentTransactions.unshift(tx);
  } else {
    tx.status = "success";
    tx.channel = params.channel || tx.channel;
    tx.verifiedAt = now;
  }

  const updatedUser = activatePremiumForUser(existingUser.id, 1, params.customerCode);
  savePlatformState();
  syncPaymentTransactionToConvex(tx);
  return { transaction: tx, user: updatedUser };
}

export function listPaystackTransactionsForUser(userId: string): PaystackTransactionRecord[] {
  loadPlatformFromDisk();
  return state.paymentTransactions
    .filter((t) => t.userId === userId)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function listAllPaystackTransactionsForAdmin(actingUser: UserProfile): PaystackTransactionRecord[] {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive admin privileges required to view billing ledger.");
  }
  loadPlatformFromDisk();
  return state.paymentTransactions.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ============================================================================
// 9. ISOLATED STUDENT DPX AI SESSIONS & REAL PLATFORM ANALYTICS
// ============================================================================

export function listStudentAiSessions(userId: string): StudentAiSession[] {
  loadPlatformFromDisk();
  return state.studentAiSessions
    .filter((s) => s.userId === userId)
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createStudentAiSession(userId: string, title = "DPX Tutor Session"): StudentAiSession {
  loadPlatformFromDisk();
  const now = new Date().toISOString();
  const sess: StudentAiSession = {
    id: `sai_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    userId,
    title: title.trim().slice(0, 80) || "DPX Tutor Session",
    turns: [],
    createdAt: now,
    updatedAt: now,
  };
  state.studentAiSessions.unshift(sess);
  savePlatformState();
  syncStudentAiSessionToConvex(sess);
  return sess;
}

export function getStudentAiSession(userId: string, sessionId: string): StudentAiSession | null {
  loadPlatformFromDisk();
  return state.studentAiSessions.find((s) => s.id === sessionId && s.userId === userId) || null;
}

export function appendStudentAiTurn(
  userId: string,
  sessionId: string,
  turn: Omit<StudentAiTurn, "id" | "createdAt">,
  titleHint?: string
): StudentAiSession {
  loadPlatformFromDisk();
  let sess = state.studentAiSessions.find((s) => s.id === sessionId && s.userId === userId);
  if (!sess) sess = createStudentAiSession(userId, titleHint || "DPX Tutor Session");
  const fullTurn: StudentAiTurn = {
    ...turn,
    id: `st_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  sess.turns.push(fullTurn);
  if (sess.turns.length > 60) sess.turns.splice(0, sess.turns.length - 60);
  if (titleHint && sess.title === "DPX Tutor Session") {
    sess.title = titleHint.slice(0, 48);
  }
  sess.updatedAt = new Date().toISOString();
  savePlatformState();
  syncStudentAiSessionToConvex(sess);
  return sess;
}

export function deleteStudentAiSession(userId: string, sessionId: string): boolean {
  loadPlatformFromDisk();
  const idx = state.studentAiSessions.findIndex((s) => s.id === sessionId && s.userId === userId);
  if (idx < 0) return false;
  state.studentAiSessions.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite(
    (c) => c.mutation("platformTables.deleteStudentAiSession", { sessionId }),
    { label: "deleteStudentAiSession" }
  );
  return true;
}

export function getPlatformAnalyticsForAdmin(actingUser: UserProfile) {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  const successfulTx = state.paymentTransactions.filter((t) => t.status === "success");
  const totalRevenueNgn = successfulTx.reduce((acc, t) => acc + t.amountNgn, 0);
  const publishedSignals = state.signals.filter((s) => s.status === "published");
  const resolvedSignals = publishedSignals.filter(
    (s) => s.outcomeStatus === "TP_HIT" || s.outcomeStatus === "SL_HIT"
  );
  const tpHitCount = publishedSignals.filter((s) => s.outcomeStatus === "TP_HIT").length;
  const openReportsCount = state.reports.filter((r) => r.status === "open").length;
  const openSupportThreadsCount = state.directThreads.filter(
    (t) => t.department && t.department !== "Peer" && Object.values(t.unreadByUser).some((c) => c > 0)
  ).length;

  return {
    signalsTotal: state.signals.length,
    signalsPublished: publishedSignals.length,
    signalsDraft: state.signals.filter((s) => s.status === "draft").length,
    signalWinRatePct:
      resolvedSignals.length > 0 ? Math.round((tpHitCount / resolvedSignals.length) * 100) : null,
    coursesPublished: state.courses.filter((c) => c.published).length,
    coursesTotal: state.courses.length,
    lessonsTotal: state.lessons.length,
    enrollmentsTotal: state.enrollments.length,
    communitySpacesCount: state.spaces.length,
    communityMessagesCount: state.spaceMessages.length,
    openReportsCount,
    openSupportThreadsCount,
    streamVideosCount: state.streamVideos.length,
    challengesCount: state.challenges.length,
    challengeSubmissionsCount: state.challengeSubmissions.length,
    totalRevenueNgn,
    successfulPaymentsCount: successfulTx.length,
  };
}

// ============================================================================
// 10. INSTAGRAM-STYLE 24H NOTES & MEMBER ACTIVITY SUMMARY
// ============================================================================

function purgeExpiredNotes(): boolean {
  const nowIso = new Date().toISOString();
  const active = state.notes.filter((n) => n.expiresAt > nowIso);
  if (active.length !== state.notes.length) {
    state.notes = active;
    return true;
  }
  return false;
}

function canViewerSeeNote(note: UserNote, viewer: UserProfile | null): boolean {
  if (!viewer) return false;
  if (note.userId === viewer.id || isStaffRole(viewer.role)) return true;
  if (note.visibility === "private") return false;
  const author = getUserByIdUnsafe(note.userId);
  if (author && !author.privacySettings.showProfilePublicly) {
    // When author restricts public profile, only people they follow (mutual/inner circle) can view non-private notes
    return author.followedUserIds.includes(viewer.id);
  }
  if (note.visibility === "followers") {
    return (
      viewer.followedUserIds.includes(note.userId) ||
      Boolean(author && author.followedUserIds.includes(viewer.id))
    );
  }
  return true;
}

function hydrateNoteAuthor(note: UserNote): UserNote {
  const author = getUserByIdUnsafe(note.userId);
  if (!author) return note;
  return {
    ...note,
    userName: author.displayName,
    userHandle: author.handle,
    userRole: author.role,
    avatarColor: author.avatarColor,
    avatarUrl: author.avatarUrl || note.avatarUrl,
  };
}

export function listActiveNotesForUser(viewer: UserProfile) {
  loadPlatformFromDisk();
  if (purgeExpiredNotes()) {
    savePlatformState();
  }

  const visible = state.notes
    .filter((n) => canViewerSeeNote(n, viewer))
    .map(hydrateNoteAuthor)
    .sort((a, b) => {
      if (a.userId === viewer.id) return -1;
      if (b.userId === viewer.id) return 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  return visible;
}

export function upsertUserNote(
  user: UserProfile,
  input: { text?: string; imageUrl?: string; symbolTag?: string; visibility?: NoteVisibility }
): UserNote {
  loadPlatformFromDisk();
  assertUserNotMuted(user);
  purgeExpiredNotes();
  const cleanText = String(input.text || "").trim().slice(0, 140);
  const rawImage = isSafeMediaUrl(input.imageUrl);
  const cleanImageUrl =
    rawImage && /^(https:\/\/|http:\/\/|\/api\/media\/|data:image\/)/i.test(rawImage)
      ? rawImage
      : undefined;
  if (!cleanText && !cleanImageUrl) {
    throw new Error("Enter a short note (up to 140 characters) or attach an image.");
  }

  const rawVisibility = input.visibility;
  let visibility: NoteVisibility =
    rawVisibility === "private" || rawVisibility === "followers" || rawVisibility === "everyone"
      ? rawVisibility
      : user.privacySettings.showProfilePublicly
        ? "everyone"
        : "followers";
  if (!user.privacySettings.showProfilePublicly && visibility === "everyone") {
    visibility = "followers";
  }

  const cleanSymbol = input.symbolTag?.trim().toUpperCase().replace(/[^A-Z0-9/_-]/g, "").slice(0, 16) || undefined;
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  const existingIdx = state.notes.findIndex((n) => n.userId === user.id);
  const existing = existingIdx >= 0 ? state.notes[existingIdx] : null;
  const action: "created" | "updated" = existing ? "updated" : "created";

  const note: UserNote = {
    id: existing?.id || `nte_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    userId: user.id,
    userName: user.displayName,
    userHandle: user.handle,
    userRole: user.role,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
    text: cleanText,
    imageUrl: cleanImageUrl,
    symbolTag: cleanSymbol,
    visibility,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
    expiresAt,
  };

  // Enforce a single active 24h note per user (Instagram Notes style)
  state.notes = state.notes.filter((n) => n.userId !== user.id);
  state.notes.unshift(note);
  if (state.notes.length > 500) {
    state.notes.splice(500);
  }

  savePlatformState();
  syncNoteToConvex(note);
  if (action === "created") {
    awardUserXp(user.id, 5);
  }
  emitPlatformEvent({ type: "note:updated", noteId: note.id, userId: user.id, action });
  return hydrateNoteAuthor(note);
}

export function deleteUserNote(actingUser: UserProfile, noteId: string): boolean {
  loadPlatformFromDisk();
  const idx = state.notes.findIndex((n) => n.id === noteId);
  if (idx < 0) return false;
  const target = state.notes[idx];
  if (target.userId !== actingUser.id && !isStaffRole(actingUser.role)) {
    throw new Error("You can only delete your own note.");
  }
  state.notes.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation("platformTables.deleteNote", { noteId }), {
    optionalSchema: true,
    label: "deleteNote",
  });
  emitPlatformEvent({ type: "note:updated", noteId, userId: target.userId, action: "deleted" });
  return true;
}

export function listAllNotesForAdmin(actingUser: UserProfile): UserNote[] {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  if (purgeExpiredNotes()) {
    savePlatformState();
  }
  return state.notes
    .slice()
    .map(hydrateNoteAuthor)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getMemberActivitySummary(targetUserId: string, viewer: UserProfile | null = null) {
  loadPlatformFromDisk();
  if (purgeExpiredNotes()) {
    savePlatformState();
  }
  const posts = state.spaceMessages.filter((m) => m.userId === targetUserId);
  const enrolledCoursesCount = state.enrollments.filter((e) => e.userId === targetUserId).length;
  const activeNoteRaw = state.notes.find((n) => n.userId === targetUserId && n.expiresAt > new Date().toISOString());
  const activeNote =
    activeNoteRaw && (!viewer || canViewerSeeNote(activeNoteRaw, viewer))
      ? hydrateNoteAuthor(activeNoteRaw)
      : null;
  return {
    postsCount: posts.length,
    enrolledCoursesCount,
    activeNotesCount: activeNote ? 1 : 0,
    activeNote,
    recentPosts: posts
      .slice(-12)
      .reverse()
      .map((m) => ({
        id: m.id,
        spaceId: m.spaceId,
        text: m.text,
        imageUrl: m.imageUrl,
        videoUrl: m.videoUrl,
        createdAt: m.createdAt,
      })),
  };
}

export function purgeUserPlatformData(userId: string): void {
  loadPlatformFromDisk();
  const deletedNoteIds = state.notes.filter((n) => n.userId === userId).map((n) => n.id);
  const deletedSessionIds = state.studentAiSessions
    .filter((s) => s.userId === userId)
    .map((s) => s.id);
  const deletedStreamIds = state.streamVideos
    .filter((v) => v.creatorId === userId)
    .map((v) => v.id);
  const deletedCommunityMsgIds = state.spaceMessages
    .filter((m) => m.userId === userId)
    .map((m) => m.id);

  state.notes = state.notes.filter((n) => n.userId !== userId);
  state.streamVideos = state.streamVideos.filter((v) => v.creatorId !== userId);
  state.spaceMessages = state.spaceMessages.filter((m) => m.userId !== userId);
  state.enrollments = state.enrollments.filter((e) => e.userId !== userId);
  state.lessonNotes = state.lessonNotes.filter((n) => n.userId !== userId);
  state.lessonQuestions = state.lessonQuestions.filter((q) => q.userId !== userId);
  state.studentAiSessions = state.studentAiSessions.filter((s) => s.userId !== userId);
  state.challengeSubmissions = state.challengeSubmissions.filter((s) => s.userId !== userId);
  delete state.spaceReadMap[userId];

  const remainingThreads: DirectMessageThread[] = [];
  const removedThreadIds = new Set<string>();
  for (const t of state.directThreads) {
    if (!t.participantIds.includes(userId)) {
      remainingThreads.push(t);
    } else {
      removedThreadIds.add(t.id);
    }
  }
  state.directThreads = remainingThreads;
  if (removedThreadIds.size > 0) {
    state.directMessages = state.directMessages.filter((m) => !removedThreadIds.has(m.threadId));
  }

  savePlatformState();

  for (const noteId of deletedNoteIds) {
    fireConvexTableWrite((c) => c.mutation("platformTables.deleteNote", { noteId }), {
      optionalSchema: true,
      label: "deleteNote",
    });
  }
  for (const videoId of deletedStreamIds) {
    fireConvexTableWrite((c) => c.mutation("platformTables.deleteStreamVideo", { videoId }), {
      optionalSchema: true,
      label: "deleteStreamVideo",
    });
  }
  for (const messageId of deletedCommunityMsgIds) {
    fireConvexTableWrite(
      (c) => c.mutation("platformTables.deleteCommunityMessage", { messageId }),
      { optionalSchema: true, label: "deleteCommunityMessage" }
    );
  }
  for (const sessionId of deletedSessionIds) {
    fireConvexTableWrite(
      (c) => c.mutation("platformTables.deleteStudentAiSession", { sessionId }),
      { label: "deleteStudentAiSession" }
    );
  }
  fireConvexTableWrite(
    (c) => c.mutation("platformTables.purgeUserPlatformData", { userId }),
    { optionalSchema: true, label: "purgeUserPlatformData" }
  );
}

