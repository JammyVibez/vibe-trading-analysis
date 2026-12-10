import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { anyApi } from "convex/server";
import {
  activatePremiumForUser,
  awardUserXp,
  getPlatformConvexSync,
  getUserByIdUnsafe,
  listAllUsersSanitized,
  type UserProfile,
} from "./journalStore.js";
import {
  canAccessPremiumContent,
  isDirectMessageExec,
  isExecutiveAdminRole,
  isStaffRole,
  type PublishedSignalRecord,
  type PublicSignalView,
  sanitizeSignalForUser,
  type UserRole,
} from "./rbac.js";

export type { PublishedSignalRecord, PublicSignalView };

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

export interface StoryItem {
  id: string;
  userId: string;
  userName: string;
  userHandle: string;
  userRole: UserRole;
  avatarColor: string;
  avatarUrl?: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  caption?: string;
  symbolTag?: string;
  viewedByUserIds: string[];
  reactions: Record<string, string[]>;
  createdAt: string;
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
  stories: StoryItem[];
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
  | { type: "story:updated"; storyId: string; action: "created" | "deleted" };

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
    version: 1,
    updatedAt: new Date().toISOString(),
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
    stories: [],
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
    if (!target.spaces.some((s) => s.id === def.id || s.slug === def.slug)) {
      target.spaces.push(def);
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
      savePlatformState(false);
      return;
    }
    const raw = JSON.parse(fs.readFileSync(fp, "utf-8")) as Partial<PlatformStateData>;
    state = {
      ...createEmptyPlatformState(),
      ...raw,
      spaces: Array.isArray(raw.spaces) && raw.spaces.length > 0 ? raw.spaces : defaultCoreCommunitySpaces(),
    };
    if (mergeMissingCoreSpaces(state)) {
      savePlatformState(false);
    }
  } catch {
    state = createEmptyPlatformState();
  }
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
      fireConvexWrite(() =>
        convexClient.mutation(anyApi.tradingMemory.upsertPlatformSnapshot, {
          snapshotKey: "main",
          payloadJson: JSON.stringify(state),
          updatedAt: state.updatedAt,
        })
      );
    }
  }
}

function fireConvexTableWrite(fn: (client: NonNullable<ReturnType<typeof getPlatformConvexSync>["convexClient"]>) => Promise<unknown>): void {
  const { convexClient, fireConvexWrite } = getPlatformConvexSync();
  if (convexClient) {
    fireConvexWrite(() => fn(convexClient));
  }
}

function isSafeMediaUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^(https:\/\/|http:\/\/|\/api\/media\/|data:image\/|data:video\/|data:audio\/|data:application\/pdf)/i.test(trimmed)) {
    return trimmed.slice(0, 600_000);
  }
  return undefined;
}

function syncSignalToConvex(sig: PublishedSignalRecord): void {
  fireConvexTableWrite((c) =>
    c.mutation(anyApi.platformTables.upsertSignal, {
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
    })
  );
}

function syncStoryToConvex(story: StoryItem): void {
  fireConvexTableWrite((c) =>
    c.mutation(anyApi.platformTables.upsertStory, {
      storyId: story.id,
      userId: story.userId,
      userName: story.userName,
      userHandle: story.userHandle,
      userRole: story.userRole,
      avatarColor: story.avatarColor,
      avatarUrl: story.avatarUrl,
      mediaUrl: story.mediaUrl,
      mediaType: story.mediaType,
      caption: story.caption,
      symbolTag: story.symbolTag,
      viewedByUserIds: story.viewedByUserIds,
      reactionsJson: JSON.stringify(story.reactions || {}),
      createdAt: story.createdAt,
      expiresAt: story.expiresAt,
    })
  );
}

function syncCommunitySpaceToConvex(spc: CommunitySpace): void {
  fireConvexTableWrite((c) =>
    c.mutation(anyApi.platformTables.upsertCommunitySpace, {
      spaceId: spc.id,
      name: spc.name,
      slug: spc.slug,
      category: spc.category,
      description: spc.description,
      avatarUrl: spc.avatarUrl,
      accessTier: spc.accessTier,
      postPermission: spc.postPermission,
      pinnedNotice: spc.pinnedNotice,
      createdAt: spc.createdAt,
      updatedAt: spc.updatedAt,
    })
  );
}

function syncCommunityMessageToConvex(msg: CommunityMessage): void {
  fireConvexTableWrite((c) =>
    c.mutation(anyApi.platformTables.upsertCommunityMessage, {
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
      videoUrl: msg.videoUrl,
      voiceUrl: msg.voiceUrl,
      voiceDurationSec: msg.voiceDurationSec,
      fileName: msg.fileName,
      fileSizeBytes: msg.fileSizeBytes,
      replyToId: msg.replyToId,
      replyPreviewJson: msg.replyPreview ? JSON.stringify(msg.replyPreview) : undefined,
      reactionsJson: JSON.stringify(msg.reactions || {}),
      repostedBy: msg.repostedBy,
      bookmarkedBy: msg.bookmarkedBy,
      forwardedFromJson: msg.forwardedFrom ? JSON.stringify(msg.forwardedFrom) : undefined,
      pollJson: msg.poll ? JSON.stringify(msg.poll) : undefined,
      isPinned: msg.isPinned,
      editedAt: msg.editedAt,
      createdAt: msg.createdAt,
    })
  );
}

function syncDirectThreadToConvex(thread: DirectMessageThread): void {
  fireConvexTableWrite((c) =>
    c.mutation(anyApi.platformTables.upsertDirectThread, {
      threadId: thread.id,
      participantIds: thread.participantIds,
      subject: thread.subject,
      department: thread.department,
      lastMessageText: thread.lastMessageText,
      lastMessageAt: thread.lastMessageAt,
      unreadByUserJson: JSON.stringify(thread.unreadByUser || {}),
      createdAt: thread.createdAt,
    })
  );
}

function syncDirectMessageToConvex(msg: DirectMessageRecord): void {
  fireConvexTableWrite((c) =>
    c.mutation(anyApi.platformTables.upsertDirectMessage, {
      messageId: msg.id,
      threadId: msg.threadId,
      senderId: msg.senderId,
      senderName: msg.senderName,
      senderRole: msg.senderRole,
      text: msg.text,
      attachmentUrl: msg.attachmentUrl,
      attachmentType: msg.attachmentType,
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
      readBy: msg.readBy,
      createdAt: msg.createdAt,
    })
  );
}

export async function initPlatformStore(): Promise<void> {
  loadPlatformFromDisk();
  if (initializedFromConvex) return;
  const { convexClient } = getPlatformConvexSync();
  if (!convexClient) return;

  try {
    const [snap, tables] = await Promise.all([
      convexClient
        .query(anyApi.tradingMemory.getPlatformSnapshot, { snapshotKey: "main" })
        .catch(() => null) as Promise<{ payloadJson?: string; updatedAt?: string } | null>,
      convexClient
        .query(anyApi.platformTables.listPlatformTablesState, {})
        .catch(() => null) as Promise<Record<string, any[]> | null>,
    ]);

    if (snap?.payloadJson) {
      const parsed = JSON.parse(snap.payloadJson) as Partial<PlatformStateData>;
      const remoteTs = Date.parse(parsed.updatedAt || snap.updatedAt || "0");
      const localTs = Date.parse(state.updatedAt || "0");
      const localIsFresh =
        state.signals.length === 0 &&
        state.courses.length === 0 &&
        state.spaceMessages.length === 0 &&
        state.directMessages.length === 0 &&
        state.stories.length === 0;
      if (localIsFresh || (Number.isFinite(remoteTs) && remoteTs > localTs)) {
        state = {
          ...createEmptyPlatformState(),
          ...parsed,
          spaces:
            Array.isArray(parsed.spaces) && parsed.spaces.length > 0
              ? parsed.spaces
              : defaultCoreCommunitySpaces(),
          stories: Array.isArray(parsed.stories) ? parsed.stories : [],
        };
        mergeMissingCoreSpaces(state);
      }
    }

    if (tables) {
      const mergeById = <T extends { id: string }>(arr: T[], incoming: T[]) => {
        const map = new Map(arr.map((item) => [item.id, item]));
        for (const row of incoming) {
          if (row?.id && !map.has(row.id)) map.set(row.id, row);
        }
        return Array.from(map.values());
      };

      if (Array.isArray(tables.stories) && tables.stories.length > 0) {
        const mappedStories: StoryItem[] = tables.stories.map((r) => ({
          id: r.storyId,
          userId: r.userId,
          userName: r.userName,
          userHandle: r.userHandle,
          userRole: r.userRole,
          avatarColor: r.avatarColor,
          avatarUrl: r.avatarUrl,
          mediaUrl: r.mediaUrl,
          mediaType: r.mediaType === "video" ? "video" : "image",
          caption: r.caption,
          symbolTag: r.symbolTag,
          viewedByUserIds: Array.isArray(r.viewedByUserIds) ? r.viewedByUserIds : [],
          reactions: r.reactionsJson ? JSON.parse(r.reactionsJson) : {},
          createdAt: r.createdAt,
          expiresAt: r.expiresAt,
        }));
        state.stories = mergeById(state.stories, mappedStories);
      }
      if (Array.isArray(tables.signals) && tables.signals.length > 0 && state.signals.length === 0) {
        state.signals = tables.signals.map((r) => ({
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
          takeProfit2: r.takeProfit2,
          riskRewardRatio: r.riskRewardRatio,
          invalidationLevel: r.invalidationLevel,
          marketContext: r.marketContext,
          educationalExplanation: r.educationalExplanation,
          ictSmcEvidence: r.ictSmcEvidence || [],
          chartImageUrl: r.chartImageUrl,
          createdById: r.createdById,
          createdByName: r.createdByName,
          approvedById: r.approvedById,
          publishedAt: r.publishedAt,
          comments: r.commentsJson ? JSON.parse(r.commentsJson) : [],
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }));
      }
      if (Array.isArray(tables.communitySpaces) && tables.communitySpaces.length > 0) {
        const mappedSpaces: CommunitySpace[] = tables.communitySpaces.map((r) => ({
          id: r.spaceId,
          name: r.name,
          slug: r.slug,
          category: r.category,
          description: r.description,
          avatarUrl: r.avatarUrl,
          accessTier: r.accessTier,
          postPermission: r.postPermission,
          pinnedNotice: r.pinnedNotice,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }));
        state.spaces = mergeById(state.spaces, mappedSpaces);
        mergeMissingCoreSpaces(state);
      }
      if (Array.isArray(tables.communityMessages) && tables.communityMessages.length > 0 && state.spaceMessages.length === 0) {
        state.spaceMessages = tables.communityMessages.map((r) => ({
          id: r.messageId,
          spaceId: r.spaceId,
          userId: r.userId,
          userName: r.userName,
          userHandle: r.userHandle,
          userRole: r.userRole,
          avatarColor: r.avatarColor,
          avatarUrl: r.avatarUrl,
          text: r.text,
          imageUrl: r.imageUrl,
          videoUrl: r.videoUrl,
          voiceUrl: r.voiceUrl,
          voiceDurationSec: r.voiceDurationSec,
          fileName: r.fileName,
          fileSizeBytes: r.fileSizeBytes,
          replyToId: r.replyToId,
          replyPreview: r.replyPreviewJson ? JSON.parse(r.replyPreviewJson) : undefined,
          reactions: r.reactionsJson ? JSON.parse(r.reactionsJson) : {},
          repostedBy: Array.isArray(r.repostedBy) ? r.repostedBy : undefined,
          bookmarkedBy: Array.isArray(r.bookmarkedBy) ? r.bookmarkedBy : undefined,
          forwardedFrom: r.forwardedFromJson ? JSON.parse(r.forwardedFromJson) : undefined,
          poll: r.pollJson ? JSON.parse(r.pollJson) : undefined,
          isPinned: Boolean(r.isPinned),
          editedAt: r.editedAt,
          createdAt: r.createdAt,
        }));
      }
      if (Array.isArray(tables.directMessages) && tables.directMessages.length > 0 && state.directMessages.length === 0) {
        state.directMessages = tables.directMessages.map((r) => ({
          id: r.messageId,
          threadId: r.threadId,
          senderId: r.senderId,
          senderName: r.senderName,
          senderRole: r.senderRole,
          text: r.text,
          attachmentUrl: r.attachmentUrl,
          attachmentType: r.attachmentType,
          voiceUrl: r.voiceUrl,
          voiceDurationSec: r.voiceDurationSec,
          fileName: r.fileName,
          fileSizeBytes: r.fileSizeBytes,
          replyToId: r.replyToId,
          replyPreview: r.replyPreviewJson ? JSON.parse(r.replyPreviewJson) : undefined,
          reactions: r.reactionsJson ? JSON.parse(r.reactionsJson) : undefined,
          forwardedFrom: r.forwardedFromJson ? JSON.parse(r.forwardedFromJson) : undefined,
          isPinned: Boolean(r.isPinned),
          editedAt: r.editedAt,
          readBy: Array.isArray(r.readBy) ? r.readBy : [],
          createdAt: r.createdAt,
        }));
      }
      if (Array.isArray(tables.streamVideos) && tables.streamVideos.length > 0 && state.streamVideos.length === 0) {
        state.streamVideos = tables.streamVideos.map((r) => ({
          id: r.videoId,
          title: r.title,
          caption: r.caption,
          category: r.category,
          videoUrl: r.videoUrl,
          thumbnailUrl: r.thumbnailUrl,
          creatorId: r.creatorId,
          creatorName: r.creatorName,
          creatorHandle: r.creatorHandle,
          creatorRole: r.creatorRole,
          accessTier: r.accessTier,
          likesUserIds: r.likesUserIds || [],
          viewsCount: r.viewsCount || 0,
          sharesCount: r.sharesCount || 0,
          comments: r.commentsJson ? JSON.parse(r.commentsJson) : [],
          createdAt: r.createdAt,
        }));
      }
      if (Array.isArray(tables.announcements) && tables.announcements.length > 0 && state.announcements.length === 0) {
        state.announcements = tables.announcements.map((r) => ({
          id: r.announcementId,
          title: r.title,
          body: r.body,
          tag: r.tag,
          ctaLabel: r.ctaLabel,
          ctaTab: r.ctaTab,
          pinned: Boolean(r.pinned),
          createdByName: r.createdByName,
          createdAt: r.createdAt,
        }));
      }
    }

    // Backfill default core community spaces to Convex table
    for (const spc of state.spaces) {
      syncCommunitySpaceToConvex(spc);
    }
    savePlatformState(false);
    initializedFromConvex = true;
  } catch {
    // non-fatal remote read fallback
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

export function createOrDraftAdminSignal(
  actingUser: UserProfile,
  input: {
    symbol: string;
    category: PublishedSignalRecord["category"];
    direction: "BUY" | "SELL";
    timeframe: string;
    tier: "free" | "premium";
    status?: PublishedSignalRecord["status"];
    confidenceScore: number;
    previewSummary: string;
    entryZone: string;
    stopLoss: string;
    takeProfit1: string;
    takeProfit2?: string;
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
  const symbol = input.symbol.trim().toUpperCase();
  if (!symbol) throw new Error("Instrument symbol is required.");
  const now = new Date().toISOString();
  const status = input.status ?? "draft";
  const record: PublishedSignalRecord = {
    id: `sig_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    symbol,
    category: input.category || "Crypto",
    direction: input.direction === "SELL" ? "SELL" : "BUY",
    timeframe: input.timeframe.trim() || "4h",
    tier: input.tier === "free" ? "free" : "premium",
    status,
    outcomeStatus: "ACTIVE",
    confidenceScore: Math.max(1, Math.min(100, Math.round(Number(input.confidenceScore) || 75))),
    previewSummary: input.previewSummary.trim() || `${symbol} ${input.timeframe || "4h"} setup review`,
    entryZone: input.entryZone.trim() || "Market / Zone",
    stopLoss: input.stopLoss.trim() || "Defined Invalidation",
    takeProfit1: input.takeProfit1.trim() || "Target 1",
    takeProfit2: input.takeProfit2?.trim() || undefined,
    riskRewardRatio: input.riskRewardRatio.trim() || "1:2.0",
    invalidationLevel: input.invalidationLevel.trim() || input.stopLoss.trim() || "Key structure break",
    marketContext: input.marketContext.trim() || "",
    educationalExplanation: input.educationalExplanation.trim() || "",
    ictSmcEvidence: Array.isArray(input.ictSmcEvidence)
      ? input.ictSmcEvidence.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
      : [],
    chartImageUrl: input.chartImageUrl?.trim() || undefined,
    createdById: actingUser.id,
    createdByName: actingUser.displayName,
    approvedById: status === "approved" || status === "published" ? actingUser.id : undefined,
    publishedAt: status === "published" ? now : undefined,
    createdAt: now,
    updatedAt: now,
    comments: [],
  };

  state.signals.unshift(record);
  savePlatformState();
  syncSignalToConvex(record);
  if (status === "published") {
    emitPlatformEvent({ type: "signal:updated", signalId: record.id, action: "published" });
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
      | "outcomeStatus"
      | "confidenceScore"
      | "previewSummary"
      | "entryZone"
      | "stopLoss"
      | "takeProfit1"
      | "takeProfit2"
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

  const now = new Date().toISOString();
  if (typeof patch.symbol === "string" && patch.symbol.trim()) sig.symbol = patch.symbol.trim().toUpperCase();
  if (patch.category) sig.category = patch.category;
  if (patch.direction === "BUY" || patch.direction === "SELL") sig.direction = patch.direction;
  if (typeof patch.timeframe === "string" && patch.timeframe.trim()) sig.timeframe = patch.timeframe.trim();
  if (patch.tier === "free" || patch.tier === "premium") sig.tier = patch.tier;
  if (patch.outcomeStatus) sig.outcomeStatus = patch.outcomeStatus;
  if (typeof patch.confidenceScore === "number" && Number.isFinite(patch.confidenceScore)) {
    sig.confidenceScore = Math.max(1, Math.min(100, Math.round(patch.confidenceScore)));
  }
  if (typeof patch.previewSummary === "string") sig.previewSummary = patch.previewSummary.trim();
  if (typeof patch.entryZone === "string") sig.entryZone = patch.entryZone.trim();
  if (typeof patch.stopLoss === "string") sig.stopLoss = patch.stopLoss.trim();
  if (typeof patch.takeProfit1 === "string") sig.takeProfit1 = patch.takeProfit1.trim();
  if (typeof patch.takeProfit2 === "string") sig.takeProfit2 = patch.takeProfit2.trim() || undefined;
  if (typeof patch.riskRewardRatio === "string") sig.riskRewardRatio = patch.riskRewardRatio.trim();
  if (typeof patch.invalidationLevel === "string") sig.invalidationLevel = patch.invalidationLevel.trim();
  if (typeof patch.marketContext === "string") sig.marketContext = patch.marketContext.trim();
  if (typeof patch.educationalExplanation === "string") sig.educationalExplanation = patch.educationalExplanation.trim();
  if (Array.isArray(patch.ictSmcEvidence)) {
    sig.ictSmcEvidence = patch.ictSmcEvidence.map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
  }
  if (typeof patch.chartImageUrl === "string") sig.chartImageUrl = patch.chartImageUrl.trim() || undefined;

  if (patch.status && ["draft", "approved", "published", "archived"].includes(patch.status)) {
    sig.status = patch.status;
    if (patch.status === "approved" || patch.status === "published") {
      sig.approvedById = actingUser.id;
    }
    if (patch.status === "published" && !sig.publishedAt) {
      sig.publishedAt = now;
    }
  }

  sig.updatedAt = now;
  savePlatformState();
  syncSignalToConvex(sig);
  emitPlatformEvent({ type: "signal:updated", signalId: sig.id, action: "updated" });
  return sig;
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
  fireConvexTableWrite((c) => c.mutation(anyApi.platformTables.deleteSignal, { signalId }));
  emitPlatformEvent({ type: "signal:updated", signalId, action: "deleted" });
  return true;
}

export function addSignalComment(
  user: UserProfile,
  signalId: string,
  text: string
): PublicSignalView {
  loadPlatformFromDisk();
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
  state.spaceReadMap[userId][spaceId] = new Date().toISOString();
  savePlatformState();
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
  awardUserXp(user.id, 3);
  const hydrated = hydrateCommunityMessageAuthor(msg);
  emitPlatformEvent({ type: "community:message", spaceId, message: hydrated });
  return hydrated;
}

export function editCommunityMessage(
  actingUser: UserProfile,
  spaceId: string,
  messageId: string,
  newText: string
): CommunityMessage {
  loadPlatformFromDisk();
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
  fireConvexTableWrite((c) => c.mutation(anyApi.platformTables.deleteCommunityMessage, { messageId }));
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
  return msg;
}

export function editDirectMessage(
  user: UserProfile,
  threadId: string,
  messageId: string,
  newText: string
): DirectMessageRecord {
  loadPlatformFromDisk();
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
  fireConvexTableWrite((c) => c.mutation(anyApi.platformTables.deleteDirectMessage, { messageId }));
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
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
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
  }
): AcademyCourse {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Only Admins or Instructors can manage Academy courses.");
  }
  loadPlatformFromDisk();
  const title = input.title.trim().slice(0, 100);
  if (!title) throw new Error("Course title is required.");
  const now = new Date().toISOString();

  if (input.id) {
    const existing = state.courses.find((c) => c.id === input.id);
    if (!existing) throw new Error("Course not found.");
    existing.title = title;
    existing.category = input.category;
    existing.level = input.level;
    existing.accessTier = input.accessTier === "premium" ? "premium" : "free";
    existing.description = input.description.trim();
    existing.coverImageUrl = input.coverImageUrl?.trim() || undefined;
    if (typeof input.published === "boolean") existing.published = input.published;
    if (typeof input.xpReward === "number") existing.xpReward = Math.max(10, Math.round(input.xpReward));
    existing.updatedAt = now;
    savePlatformState();
    return existing;
  }

  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Math.floor(100 + Math.random() * 899)}`;
  const created: AcademyCourse = {
    id: `crs_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    title,
    slug,
    category: input.category || "Trading Basics",
    level: input.level || "Beginner",
    accessTier: input.accessTier === "premium" ? "premium" : "free",
    description: input.description.trim() || "Structured financial trading curriculum.",
    coverImageUrl: input.coverImageUrl?.trim() || undefined,
    instructorId: actingUser.id,
    instructorName: actingUser.displayName,
    published: input.published !== false,
    xpReward: Math.max(10, Math.round(input.xpReward || 120)),
    createdAt: now,
    updatedAt: now,
  };
  state.courses.unshift(created);
  savePlatformState();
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
  fireConvexTableWrite((c) => c.mutation(anyApi.platformTables.deleteAcademyCourse, { courseId }));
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
  fireConvexTableWrite((c) => c.mutation(anyApi.platformTables.deleteAcademyLesson, { lessonId }));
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

  if (input.id) {
    const mod = state.modules.find((m) => m.id === input.id);
    if (!mod) throw new Error("Module not found.");
    mod.title = title;
    mod.description = input.description?.trim() || mod.description;
    if (typeof input.orderIndex === "number") mod.orderIndex = input.orderIndex;
    course.updatedAt = new Date().toISOString();
    savePlatformState();
    return mod;
  }

  const orderIndex =
    typeof input.orderIndex === "number"
      ? input.orderIndex
      : state.modules.filter((m) => m.courseId === input.courseId).length + 1;
  const created: AcademyModule = {
    id: `mod_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    courseId: input.courseId,
    title,
    description: input.description?.trim() || "",
    orderIndex,
  };
  state.modules.push(created);
  course.updatedAt = new Date().toISOString();
  savePlatformState();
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

  if (input.id) {
    const lesson = state.lessons.find((l) => l.id === input.id);
    if (!lesson) throw new Error("Lesson not found.");
    lesson.title = title;
    lesson.summary = input.summary?.trim() || lesson.summary;
    lesson.contentMarkdown = input.contentMarkdown.trim() || lesson.contentMarkdown;
    lesson.videoUrl = input.videoUrl?.trim() || undefined;
    if (typeof input.durationMinutes === "number") lesson.durationMinutes = Math.max(1, Math.round(input.durationMinutes));
    if (typeof input.orderIndex === "number") lesson.orderIndex = input.orderIndex;
    if (typeof input.isFreePreview === "boolean") lesson.isFreePreview = input.isFreePreview;
    course.updatedAt = new Date().toISOString();
    savePlatformState();
    return lesson;
  }

  const orderIndex =
    typeof input.orderIndex === "number"
      ? input.orderIndex
      : state.lessons.filter((l) => l.moduleId === input.moduleId).length + 1;
  const created: AcademyLesson = {
    id: `les_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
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
    return existing;
  }
  const created: LessonNote = { userId: user.id, lessonId, note: clean, updatedAt: now };
  state.lessonNotes.push(created);
  savePlatformState();
  return created;
}

export function addLessonQuestion(user: UserProfile, courseId: string, lessonId: string, question: string): LessonQuestion {
  loadPlatformFromDisk();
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
  return created;
}

export function deleteUpcomingClass(actingUser: UserProfile, classId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.upcomingClasses.findIndex((c) => c.id === classId);
  if (idx < 0) return false;
  state.upcomingClasses.splice(idx, 1);
  savePlatformState();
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
  fireConvexTableWrite((c) => c.mutation(anyApi.platformTables.deleteStreamVideo, { videoId }));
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
  return { likesCount: v.likesUserIds.length, likedByMe: v.likesUserIds.includes(user.id) };
}

export function addStreamComment(user: UserProfile, videoId: string, text: string) {
  loadPlatformFromDisk();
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
  return v.comments;
}

export function trackStreamEngagement(videoId: string, action: "view" | "share") {
  loadPlatformFromDisk();
  const v = state.streamVideos.find((x) => x.id === videoId);
  if (!v) return null;
  if (action === "view") v.viewsCount += 1;
  else v.sharesCount += 1;
  savePlatformState();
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
  return ch;
}

export function deleteChallenge(actingUser: UserProfile, challengeId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.challenges.findIndex((c) => c.id === challengeId);
  if (idx < 0) return false;
  state.challenges.splice(idx, 1);
  savePlatformState();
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
  emitPlatformEvent({ type: "announcement:created", announcement: item });
  return item;
}

export function deleteAnnouncement(actingUser: UserProfile, announcementId: string): boolean {
  if (!isStaffRole(actingUser.role)) throw new Error("Staff privileges required.");
  loadPlatformFromDisk();
  const idx = state.announcements.findIndex((a) => a.id === announcementId);
  if (idx < 0) return false;
  state.announcements.splice(idx, 1);
  savePlatformState();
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
  return sess;
}

export function deleteStudentAiSession(userId: string, sessionId: string): boolean {
  loadPlatformFromDisk();
  const idx = state.studentAiSessions.findIndex((s) => s.id === sessionId && s.userId === userId);
  if (idx < 0) return false;
  state.studentAiSessions.splice(idx, 1);
  savePlatformState();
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
// 10. INSTAGRAM-STYLE 24H STORIES & MEMBER ACTIVITY SUMMARY
// ============================================================================

function purgeExpiredStories(): boolean {
  const nowIso = new Date().toISOString();
  const active = state.stories.filter((s) => s.expiresAt > nowIso);
  if (active.length !== state.stories.length) {
    state.stories = active;
    return true;
  }
  return false;
}

export function listActiveStoriesForUser(viewer: UserProfile) {
  loadPlatformFromDisk();
  if (purgeExpiredStories()) {
    savePlatformState();
  }

  const byAuthor = new Map<
    string,
    {
      authorId: string;
      userName: string;
      userHandle: string;
      userRole: UserRole;
      avatarColor: string;
      avatarUrl?: string;
      hasUnviewed: boolean;
      latestCreatedAt: string;
      stories: Array<
        StoryItem & {
          viewedByMe: boolean;
          viewCount: number;
          viewers: Array<{ id: string; displayName: string; handle: string; avatarColor: string; avatarUrl?: string }>;
        }
      >;
    }
  >();

  const sorted = state.stories.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  for (const s of sorted) {
    const author = getUserByIdUnsafe(s.userId);
    const viewedByMe = s.viewedByUserIds.includes(viewer.id);
    const isAuthorOrStaff = s.userId === viewer.id || isStaffRole(viewer.role);
    const viewers = isAuthorOrStaff
      ? s.viewedByUserIds
          .filter((uid) => uid !== s.userId)
          .map((uid) => getUserByIdUnsafe(uid))
          .filter((u): u is UserProfile => Boolean(u))
          .map((u) => ({
            id: u.id,
            displayName: u.displayName,
            handle: u.handle,
            avatarColor: u.avatarColor,
            avatarUrl: u.avatarUrl,
          }))
      : [];

    const existing = byAuthor.get(s.userId);
    const enriched = {
      ...s,
      userName: author?.displayName || s.userName,
      userHandle: author?.handle || s.userHandle,
      avatarColor: author?.avatarColor || s.avatarColor,
      avatarUrl: author?.avatarUrl || s.avatarUrl,
      viewedByMe,
      viewCount: s.viewedByUserIds.filter((uid) => uid !== s.userId).length,
      viewers,
    };

    if (!existing) {
      byAuthor.set(s.userId, {
        authorId: s.userId,
        userName: enriched.userName,
        userHandle: enriched.userHandle,
        userRole: s.userRole,
        avatarColor: enriched.avatarColor,
        avatarUrl: enriched.avatarUrl,
        hasUnviewed: !viewedByMe && s.userId !== viewer.id,
        latestCreatedAt: s.createdAt,
        stories: [enriched],
      });
    } else {
      existing.stories.push(enriched);
      if (!viewedByMe && s.userId !== viewer.id) existing.hasUnviewed = true;
      if (s.createdAt > existing.latestCreatedAt) existing.latestCreatedAt = s.createdAt;
    }
  }

  return Array.from(byAuthor.values()).sort((a, b) => {
    if (a.authorId === viewer.id) return -1;
    if (b.authorId === viewer.id) return 1;
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return b.latestCreatedAt.localeCompare(a.latestCreatedAt);
  });
}

export function createStory(
  user: UserProfile,
  input: { mediaUrl: string; mediaType?: "image" | "video"; caption?: string; symbolTag?: string }
): StoryItem {
  loadPlatformFromDisk();
  purgeExpiredStories();
  const mediaUrl = isSafeMediaUrl(input.mediaUrl);
  if (!mediaUrl) {
    throw new Error("Please select an image or video from your device.");
  }
  const mediaType: "image" | "video" =
    input.mediaType === "video" ||
    mediaUrl.startsWith("data:video/") ||
    /\.(mp4|webm|mov|m4v)(\?|$)/i.test(mediaUrl)
      ? "video"
      : "image";

  const now = new Date();
  const story: StoryItem = {
    id: `sty_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    userId: user.id,
    userName: user.displayName,
    userHandle: user.handle,
    userRole: user.role,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
    mediaUrl,
    mediaType,
    caption: input.caption?.trim().slice(0, 220) || undefined,
    symbolTag: input.symbolTag?.trim().toUpperCase().slice(0, 16) || undefined,
    viewedByUserIds: [user.id],
    reactions: {},
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
  };

  state.stories.push(story);
  if (state.stories.length > 400) {
    state.stories.splice(0, state.stories.length - 400);
  }
  savePlatformState();
  syncStoryToConvex(story);
  awardUserXp(user.id, 5);
  emitPlatformEvent({ type: "story:updated", storyId: story.id, action: "created" });
  return story;
}

export function markStoryViewed(viewer: UserProfile, storyId: string): StoryItem | null {
  loadPlatformFromDisk();
  const story = state.stories.find((s) => s.id === storyId);
  if (!story) return null;
  if (!story.viewedByUserIds.includes(viewer.id)) {
    story.viewedByUserIds.push(viewer.id);
    savePlatformState();
    syncStoryToConvex(story);
  }
  return story;
}

export function reactToStory(viewer: UserProfile, storyId: string, emoji: string): StoryItem {
  loadPlatformFromDisk();
  const story = state.stories.find((s) => s.id === storyId);
  if (!story) throw new Error("Story expired or not found.");
  const clean = emoji.trim().slice(0, 8);
  if (!clean) throw new Error("Reaction emoji is required.");
  const cur = story.reactions[clean] || [];
  if (cur.includes(viewer.id)) {
    story.reactions[clean] = cur.filter((id) => id !== viewer.id);
    if (story.reactions[clean].length === 0) delete story.reactions[clean];
  } else {
    story.reactions[clean] = [...cur, viewer.id];
  }
  savePlatformState();
  syncStoryToConvex(story);
  return story;
}

export function deleteStory(actingUser: UserProfile, storyId: string): boolean {
  loadPlatformFromDisk();
  const idx = state.stories.findIndex((s) => s.id === storyId);
  if (idx < 0) return false;
  const target = state.stories[idx];
  if (target.userId !== actingUser.id && !isStaffRole(actingUser.role)) {
    throw new Error("You can only delete your own stories.");
  }
  state.stories.splice(idx, 1);
  savePlatformState();
  fireConvexTableWrite((c) => c.mutation(anyApi.platformTables.deleteStory, { storyId }));
  emitPlatformEvent({ type: "story:updated", storyId, action: "deleted" });
  return true;
}

export function listAllStoriesForAdmin(actingUser: UserProfile): StoryItem[] {
  if (!isStaffRole(actingUser.role)) {
    throw new Error("Staff privileges required.");
  }
  loadPlatformFromDisk();
  if (purgeExpiredStories()) {
    savePlatformState();
  }
  return state.stories.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getMemberActivitySummary(targetUserId: string) {
  loadPlatformFromDisk();
  const posts = state.spaceMessages.filter((m) => m.userId === targetUserId);
  const enrolledCoursesCount = state.enrollments.filter((e) => e.userId === targetUserId).length;
  const activeStoriesCount = state.stories.filter(
    (s) => s.userId === targetUserId && s.expiresAt > new Date().toISOString()
  ).length;
  return {
    postsCount: posts.length,
    enrolledCoursesCount,
    activeStoriesCount,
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
