import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// --- Convex File Storage for Device Image/Video Uploads ---
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

export const registerMediaAsset = mutation({
  args: {
    assetId: v.string(),
    uploaderId: v.string(),
    mimeType: v.string(),
    fileName: v.string(),
    sizeBytes: v.number(),
    storageId: v.optional(v.id("_storage")),
    publicUrl: v.optional(v.string()),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    let resolvedUrl = args.publicUrl || "";
    if (args.storageId && !resolvedUrl) {
      resolvedUrl = (await ctx.storage.getUrl(args.storageId)) || "";
    }
    const existing = await ctx.db
      .query("mediaAssets")
      .withIndex("by_asset_id", (q) => q.eq("assetId", args.assetId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        publicUrl: resolvedUrl,
        storageId: args.storageId,
      });
    } else {
      await ctx.db.insert("mediaAssets", {
        assetId: args.assetId,
        uploaderId: args.uploaderId,
        mimeType: args.mimeType,
        fileName: args.fileName,
        sizeBytes: args.sizeBytes,
        storageId: args.storageId,
        publicUrl: resolvedUrl,
        createdAt: args.createdAt,
      });
    }
    return { assetId: args.assetId, publicUrl: resolvedUrl };
  },
});

export const getMediaAsset = query({
  args: { assetId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("mediaAssets")
      .withIndex("by_asset_id", (q) => q.eq("assetId", args.assetId))
      .first();
  },
});

export const listMediaAssets = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("mediaAssets").collect();
  },
});

export const deleteMediaAsset = mutation({
  args: { assetId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("mediaAssets")
      .withIndex("by_asset_id", (q) => q.eq("assetId", args.assetId))
      .first();
    if (!existing) return false;
    if (existing.storageId) {
      try {
        await ctx.storage.delete(existing.storageId);
      } catch {
        // ignore if already removed from storage
      }
    }
    await ctx.db.delete(existing._id);
    return true;
  },
});

// --- Instagram-Style Stories ---
export const listStories = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("stories").collect();
  },
});

export const upsertStory = mutation({
  args: {
    storyId: v.string(),
    userId: v.string(),
    userName: v.string(),
    userHandle: v.string(),
    userRole: v.string(),
    avatarColor: v.string(),
    avatarUrl: v.optional(v.string()),
    mediaUrl: v.string(),
    mediaType: v.union(v.literal("image"), v.literal("video")),
    caption: v.optional(v.string()),
    symbolTag: v.optional(v.string()),
    viewedByUserIds: v.array(v.string()),
    reactionsJson: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("stories")
      .withIndex("by_story_id", (q) => q.eq("storyId", args.storyId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, args);
    } else {
      await ctx.db.insert("stories", args);
    }
    return args.storyId;
  },
});

export const deleteStory = mutation({
  args: { storyId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("stories")
      .withIndex("by_story_id", (q) => q.eq("storyId", args.storyId))
      .first();
    if (!existing) return false;
    await ctx.db.delete(existing._id);
    return true;
  },
});

// --- User Follow Graph ---
export const listFollows = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("userFollows").collect();
  },
});

export const setUserFollow = mutation({
  args: {
    followerId: v.string(),
    followingId: v.string(),
    following: v.boolean(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const followKey = `${args.followerId}:${args.followingId}`;
    const existing = await ctx.db
      .query("userFollows")
      .withIndex("by_follow_key", (q) => q.eq("followKey", followKey))
      .first();
    if (args.following) {
      if (!existing) {
        await ctx.db.insert("userFollows", {
          followKey,
          followerId: args.followerId,
          followingId: args.followingId,
          createdAt: args.createdAt,
        });
      }
    } else if (existing) {
      await ctx.db.delete(existing._id);
    }
    return true;
  },
});

// --- Normalized Platform Sync (Signals, Community, DMs, Academy, Stream, Challenges, Announcements, Payments, Reports, StudentAI) ---
export const upsertSignal = mutation({
  args: {
    signalId: v.string(),
    symbol: v.string(),
    category: v.string(),
    direction: v.string(),
    timeframe: v.string(),
    tier: v.string(),
    status: v.string(),
    outcomeStatus: v.string(),
    confidenceScore: v.number(),
    previewSummary: v.string(),
    entryZone: v.string(),
    stopLoss: v.string(),
    takeProfit1: v.string(),
    takeProfit2: v.optional(v.string()),
    takeProfit3: v.optional(v.string()),
    estimatedDuration: v.optional(v.string()),
    isLongTermSetup: v.optional(v.boolean()),
    leverage: v.optional(v.string()),
    breakevenRule: v.optional(v.string()),
    capitalAllocationPct: v.optional(v.string()),
    executionNote: v.optional(v.string()),
    riskRewardRatio: v.string(),
    invalidationLevel: v.string(),
    marketContext: v.string(),
    educationalExplanation: v.string(),
    ictSmcEvidence: v.array(v.string()),
    chartImageUrl: v.optional(v.string()),
    createdById: v.string(),
    createdByName: v.string(),
    approvedById: v.optional(v.string()),
    publishedAt: v.optional(v.string()),
    commentsJson: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("signals")
      .withIndex("by_signal_id", (q) => q.eq("signalId", args.signalId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("signals", args);
    return args.signalId;
  },
});

export const deleteSignal = mutation({
  args: { signalId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("signals")
      .withIndex("by_signal_id", (q) => q.eq("signalId", args.signalId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertCommunitySpace = mutation({
  args: {
    spaceId: v.string(),
    name: v.string(),
    slug: v.string(),
    category: v.string(),
    description: v.string(),
    avatarUrl: v.optional(v.string()),
    accessTier: v.string(),
    postPermission: v.string(),
    pinnedNotice: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("communitySpaces")
      .withIndex("by_space_id", (q) => q.eq("spaceId", args.spaceId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("communitySpaces", args);
    return args.spaceId;
  },
});

export const upsertCommunityMessage = mutation({
  args: {
    messageId: v.string(),
    spaceId: v.string(),
    userId: v.string(),
    userName: v.string(),
    userHandle: v.string(),
    userRole: v.string(),
    avatarColor: v.string(),
    avatarUrl: v.optional(v.string()),
    text: v.string(),
    imageUrl: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    voiceUrl: v.optional(v.string()),
    voiceDurationSec: v.optional(v.number()),
    fileName: v.optional(v.string()),
    fileSizeBytes: v.optional(v.number()),
    replyToId: v.optional(v.string()),
    replyPreviewJson: v.optional(v.string()),
    reactionsJson: v.string(),
    repostedBy: v.optional(v.array(v.string())),
    bookmarkedBy: v.optional(v.array(v.string())),
    forwardedFromJson: v.optional(v.string()),
    pollJson: v.optional(v.string()),
    isPinned: v.boolean(),
    editedAt: v.optional(v.string()),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("communityMessages")
      .withIndex("by_message_id", (q) => q.eq("messageId", args.messageId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("communityMessages", args);
    return args.messageId;
  },
});

export const deleteCommunityMessage = mutation({
  args: { messageId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("communityMessages")
      .withIndex("by_message_id", (q) => q.eq("messageId", args.messageId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertContentReport = mutation({
  args: {
    reportId: v.string(),
    targetType: v.string(),
    targetId: v.string(),
    spaceId: v.optional(v.string()),
    reporterId: v.string(),
    reporterName: v.string(),
    reason: v.string(),
    snippet: v.optional(v.string()),
    status: v.string(),
    resolutionNote: v.optional(v.string()),
    createdAt: v.string(),
    resolvedAt: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("contentReports")
      .withIndex("by_report_id", (q) => q.eq("reportId", args.reportId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("contentReports", args);
    return args.reportId;
  },
});

export const upsertDirectThread = mutation({
  args: {
    threadId: v.string(),
    participantIds: v.array(v.string()),
    subject: v.optional(v.string()),
    department: v.optional(v.string()),
    lastMessageText: v.string(),
    lastMessageAt: v.string(),
    unreadByUserJson: v.string(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("directThreads")
      .withIndex("by_thread_id", (q) => q.eq("threadId", args.threadId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("directThreads", args);
    return args.threadId;
  },
});

export const upsertDirectMessage = mutation({
  args: {
    messageId: v.string(),
    threadId: v.string(),
    senderId: v.string(),
    senderName: v.string(),
    senderRole: v.string(),
    text: v.string(),
    attachmentUrl: v.optional(v.string()),
    attachmentType: v.optional(v.string()),
    voiceUrl: v.optional(v.string()),
    voiceDurationSec: v.optional(v.number()),
    fileName: v.optional(v.string()),
    fileSizeBytes: v.optional(v.number()),
    replyToId: v.optional(v.string()),
    replyPreviewJson: v.optional(v.string()),
    reactionsJson: v.optional(v.string()),
    forwardedFromJson: v.optional(v.string()),
    isPinned: v.optional(v.boolean()),
    editedAt: v.optional(v.string()),
    readBy: v.array(v.string()),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("directMessages")
      .withIndex("by_message_id", (q) => q.eq("messageId", args.messageId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("directMessages", args);
    return args.messageId;
  },
});

export const deleteDirectMessage = mutation({
  args: { messageId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("directMessages")
      .withIndex("by_message_id", (q) => q.eq("messageId", args.messageId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertAcademyCourse = mutation({
  args: {
    courseId: v.string(),
    title: v.string(),
    slug: v.string(),
    category: v.string(),
    level: v.string(),
    accessTier: v.string(),
    description: v.string(),
    coverImageUrl: v.optional(v.string()),
    instructorId: v.string(),
    instructorName: v.string(),
    published: v.boolean(),
    xpReward: v.number(),
    createdAt: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("academyCourses")
      .withIndex("by_course_id", (q) => q.eq("courseId", args.courseId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("academyCourses", args);
    return args.courseId;
  },
});

export const deleteAcademyCourse = mutation({
  args: { courseId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("academyCourses")
      .withIndex("by_course_id", (q) => q.eq("courseId", args.courseId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    const modules = await ctx.db
      .query("academyModules")
      .withIndex("by_course_id", (q) => q.eq("courseId", args.courseId))
      .collect();
    for (const m of modules) await ctx.db.delete(m._id);
    const lessons = await ctx.db
      .query("academyLessons")
      .withIndex("by_course_id", (q) => q.eq("courseId", args.courseId))
      .collect();
    for (const l of lessons) await ctx.db.delete(l._id);
    const enrollments = await ctx.db
      .query("courseEnrollments")
      .withIndex("by_course_id", (q) => q.eq("courseId", args.courseId))
      .collect();
    for (const e of enrollments) await ctx.db.delete(e._id);
    const questions = await ctx.db
      .query("lessonQuestions")
      .withIndex("by_course_id", (q) => q.eq("courseId", args.courseId))
      .collect();
    for (const qn of questions) await ctx.db.delete(qn._id);
    return true;
  },
});

export const upsertAcademyModule = mutation({
  args: {
    moduleId: v.string(),
    courseId: v.string(),
    title: v.string(),
    description: v.string(),
    orderIndex: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("academyModules")
      .withIndex("by_module_id", (q) => q.eq("moduleId", args.moduleId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("academyModules", args);
    return args.moduleId;
  },
});

export const upsertAcademyLesson = mutation({
  args: {
    lessonId: v.string(),
    moduleId: v.string(),
    courseId: v.string(),
    title: v.string(),
    summary: v.string(),
    contentMarkdown: v.string(),
    videoUrl: v.optional(v.string()),
    durationMinutes: v.number(),
    orderIndex: v.number(),
    isFreePreview: v.boolean(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("academyLessons")
      .withIndex("by_lesson_id", (q) => q.eq("lessonId", args.lessonId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("academyLessons", args);
    return args.lessonId;
  },
});

export const deleteAcademyLesson = mutation({
  args: { lessonId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("academyLessons")
      .withIndex("by_lesson_id", (q) => q.eq("lessonId", args.lessonId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    const questions = await ctx.db
      .query("lessonQuestions")
      .withIndex("by_lesson_id", (q) => q.eq("lessonId", args.lessonId))
      .collect();
    for (const qn of questions) await ctx.db.delete(qn._id);
    return true;
  },
});

export const upsertCourseEnrollment = mutation({
  args: {
    enrollmentId: v.string(),
    userId: v.string(),
    courseId: v.string(),
    enrolledAt: v.string(),
    completedLessonIds: v.array(v.string()),
    lastLessonId: v.optional(v.string()),
    completedAt: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("courseEnrollments")
      .withIndex("by_enrollment_id", (q) => q.eq("enrollmentId", args.enrollmentId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("courseEnrollments", args);
    return args.enrollmentId;
  },
});

export const upsertLessonNote = mutation({
  args: {
    userId: v.string(),
    lessonId: v.string(),
    note: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const noteKey = `${args.userId}:${args.lessonId}`;
    const existing = await ctx.db
      .query("lessonNotes")
      .withIndex("by_note_key", (q) => q.eq("noteKey", noteKey))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { note: args.note, updatedAt: args.updatedAt });
    } else {
      await ctx.db.insert("lessonNotes", { noteKey, ...args });
    }
    return noteKey;
  },
});

export const upsertLessonQuestion = mutation({
  args: {
    questionId: v.string(),
    lessonId: v.string(),
    courseId: v.string(),
    userId: v.string(),
    userName: v.string(),
    userRole: v.string(),
    question: v.string(),
    answer: v.optional(v.string()),
    answeredByName: v.optional(v.string()),
    createdAt: v.string(),
    answeredAt: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("lessonQuestions")
      .withIndex("by_question_id", (q) => q.eq("questionId", args.questionId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("lessonQuestions", args);
    return args.questionId;
  },
});

export const upsertUpcomingClass = mutation({
  args: {
    classId: v.string(),
    title: v.string(),
    topic: v.string(),
    category: v.string(),
    instructorId: v.string(),
    instructorName: v.string(),
    scheduledAt: v.string(),
    durationMinutes: v.number(),
    accessTier: v.string(),
    joinUrl: v.optional(v.string()),
    description: v.string(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("upcomingClasses")
      .withIndex("by_class_id", (q) => q.eq("classId", args.classId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("upcomingClasses", args);
    return args.classId;
  },
});

export const deleteUpcomingClass = mutation({
  args: { classId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("upcomingClasses")
      .withIndex("by_class_id", (q) => q.eq("classId", args.classId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertStreamVideo = mutation({
  args: {
    videoId: v.string(),
    title: v.string(),
    caption: v.string(),
    category: v.string(),
    videoUrl: v.string(),
    thumbnailUrl: v.optional(v.string()),
    creatorId: v.string(),
    creatorName: v.string(),
    creatorHandle: v.string(),
    creatorRole: v.string(),
    accessTier: v.string(),
    likesUserIds: v.array(v.string()),
    viewsCount: v.number(),
    sharesCount: v.number(),
    commentsJson: v.string(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("streamVideos")
      .withIndex("by_video_id", (q) => q.eq("videoId", args.videoId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("streamVideos", args);
    return args.videoId;
  },
});

export const deleteStreamVideo = mutation({
  args: { videoId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("streamVideos")
      .withIndex("by_video_id", (q) => q.eq("videoId", args.videoId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertChallenge = mutation({
  args: {
    challengeId: v.string(),
    title: v.string(),
    description: v.string(),
    type: v.string(),
    status: v.string(),
    accessTier: v.string(),
    xpReward: v.number(),
    badgeTitle: v.string(),
    startsAt: v.string(),
    endsAt: v.string(),
    questionsJson: v.string(),
    taskChecklist: v.optional(v.array(v.string())),
    createdById: v.string(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("challenges")
      .withIndex("by_challenge_id", (q) => q.eq("challengeId", args.challengeId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("challenges", args);
    return args.challengeId;
  },
});

export const deleteChallenge = mutation({
  args: { challengeId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("challenges")
      .withIndex("by_challenge_id", (q) => q.eq("challengeId", args.challengeId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertChallengeSubmission = mutation({
  args: {
    submissionId: v.string(),
    challengeId: v.string(),
    userId: v.string(),
    userName: v.string(),
    scorePct: v.number(),
    correctCount: v.number(),
    totalQuestions: v.number(),
    xpAwarded: v.number(),
    reflectionNote: v.optional(v.string()),
    submittedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("challengeSubmissions")
      .withIndex("by_submission_id", (q) => q.eq("submissionId", args.submissionId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("challengeSubmissions", args);
    return args.submissionId;
  },
});

export const upsertAnnouncement = mutation({
  args: {
    announcementId: v.string(),
    title: v.string(),
    body: v.string(),
    tag: v.string(),
    ctaLabel: v.optional(v.string()),
    ctaTab: v.optional(v.string()),
    pinned: v.boolean(),
    createdByName: v.string(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("announcements")
      .withIndex("by_announcement_id", (q) => q.eq("announcementId", args.announcementId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("announcements", args);
    return args.announcementId;
  },
});

export const deleteAnnouncement = mutation({
  args: { announcementId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("announcements")
      .withIndex("by_announcement_id", (q) => q.eq("announcementId", args.announcementId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertPaymentTransaction = mutation({
  args: {
    txId: v.string(),
    reference: v.string(),
    userId: v.string(),
    userEmail: v.string(),
    userName: v.string(),
    planCode: v.string(),
    amountNgn: v.number(),
    amountKobo: v.number(),
    currency: v.string(),
    status: v.string(),
    channel: v.optional(v.string()),
    authorizationUrl: v.optional(v.string()),
    verifiedAt: v.optional(v.string()),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("paymentTransactions")
      .withIndex("by_tx_id", (q) => q.eq("txId", args.txId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("paymentTransactions", args);
    return args.txId;
  },
});

export const upsertStudentAiSession = mutation({
  args: {
    sessionId: v.string(),
    userId: v.string(),
    title: v.string(),
    turnsJson: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("studentAiSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("studentAiSessions", args);
    return args.sessionId;
  },
});

export const deleteStudentAiSession = mutation({
  args: { sessionId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("studentAiSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertNote = mutation({
  args: {
    noteId: v.string(),
    userId: v.string(),
    userName: v.string(),
    userHandle: v.string(),
    userRole: v.string(),
    avatarColor: v.string(),
    avatarUrl: v.optional(v.string()),
    text: v.string(),
    imageUrl: v.optional(v.string()),
    symbolTag: v.optional(v.string()),
    visibility: v.union(v.literal("everyone"), v.literal("followers"), v.literal("private")),
    createdAt: v.string(),
    updatedAt: v.string(),
    expiresAt: v.string(),
  },
  handler: async (ctx, args) => {
    // Enforce single active note per user in Convex as well
    const userNotes = await ctx.db
      .query("notes")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    let matchedId: typeof userNotes[number]["_id"] | null = null;
    for (const row of userNotes) {
      if (row.noteId === args.noteId && !matchedId) {
        matchedId = row._id;
      } else {
        await ctx.db.delete(row._id);
      }
    }
    const payload = {
      noteId: args.noteId,
      userId: args.userId,
      userName: args.userName,
      userHandle: args.userHandle,
      userRole: args.userRole,
      avatarColor: args.avatarColor,
      avatarUrl: args.avatarUrl,
      text: args.text,
      imageUrl: args.imageUrl,
      symbolTag: args.symbolTag,
      visibility: args.visibility,
      createdAt: args.createdAt,
      updatedAt: args.updatedAt,
      expiresAt: args.expiresAt,
    };
    if (matchedId) await ctx.db.patch(matchedId, payload);
    else await ctx.db.insert("notes", payload);
    return args.noteId;
  },
});

export const deleteNote = mutation({
  args: { noteId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("notes")
      .withIndex("by_note_id", (q) => q.eq("noteId", args.noteId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
    return true;
  },
});

export const upsertSpaceRead = mutation({
  args: {
    readKey: v.string(),
    userId: v.string(),
    spaceId: v.string(),
    lastReadAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("spaceReads")
      .withIndex("by_read_key", (q) => q.eq("readKey", args.readKey))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("spaceReads", args);
    return args.readKey;
  },
});

export const listPlatformTablesState = query({
  args: {},
  handler: async (ctx) => {
    const [
      stories,
      notes,
      spaceReads,
      userFollows,
      signals,
      communitySpaces,
      communityMessages,
      contentReports,
      directThreads,
      directMessages,
      academyCourses,
      academyModules,
      academyLessons,
      courseEnrollments,
      lessonNotes,
      lessonQuestions,
      upcomingClasses,
      streamVideos,
      challenges,
      challengeSubmissions,
      announcements,
      paymentTransactions,
      studentAiSessions,
      mediaAssets,
    ] = await Promise.all([
      ctx.db.query("stories").collect(),
      ctx.db.query("notes").collect(),
      ctx.db.query("spaceReads").collect(),
      ctx.db.query("userFollows").collect(),
      ctx.db.query("signals").collect(),
      ctx.db.query("communitySpaces").collect(),
      ctx.db.query("communityMessages").collect(),
      ctx.db.query("contentReports").collect(),
      ctx.db.query("directThreads").collect(),
      ctx.db.query("directMessages").collect(),
      ctx.db.query("academyCourses").collect(),
      ctx.db.query("academyModules").collect(),
      ctx.db.query("academyLessons").collect(),
      ctx.db.query("courseEnrollments").collect(),
      ctx.db.query("lessonNotes").collect(),
      ctx.db.query("lessonQuestions").collect(),
      ctx.db.query("upcomingClasses").collect(),
      ctx.db.query("streamVideos").collect(),
      ctx.db.query("challenges").collect(),
      ctx.db.query("challengeSubmissions").collect(),
      ctx.db.query("announcements").collect(),
      ctx.db.query("paymentTransactions").collect(),
      ctx.db.query("studentAiSessions").collect(),
      ctx.db.query("mediaAssets").collect(),
    ]);

    return {
      stories,
      notes,
      spaceReads,
      userFollows,
      signals,
      communitySpaces,
      communityMessages,
      contentReports,
      directThreads,
      directMessages,
      academyCourses,
      academyModules,
      academyLessons,
      courseEnrollments,
      lessonNotes,
      lessonQuestions,
      upcomingClasses,
      streamVideos,
      challenges,
      challengeSubmissions,
      announcements,
      paymentTransactions,
      studentAiSessions,
      mediaAssets,
    };
  },
});

export const purgeUserPlatformData = mutation({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const uid = args.userId;

    const [
      stories,
      notes,
      spaceReads,
      followingRows,
      followerRows,
      enrollments,
      lessonNotes,
      submissions,
      aiSessions,
      communityMsgs,
      mediaAssets,
      threads,
    ] = await Promise.all([
      ctx.db.query("stories").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("notes").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("spaceReads").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("userFollows").withIndex("by_follower", (q) => q.eq("followerId", uid)).collect(),
      ctx.db.query("userFollows").withIndex("by_following", (q) => q.eq("followingId", uid)).collect(),
      ctx.db.query("courseEnrollments").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("lessonNotes").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("challengeSubmissions").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("studentAiSessions").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("communityMessages").withIndex("by_user_id", (q) => q.eq("userId", uid)).collect(),
      ctx.db.query("mediaAssets").withIndex("by_uploader_id", (q) => q.eq("uploaderId", uid)).collect(),
      ctx.db.query("directThreads").collect(),
    ]);

    for (const row of [
      ...stories,
      ...notes,
      ...spaceReads,
      ...followingRows,
      ...followerRows,
      ...enrollments,
      ...lessonNotes,
      ...submissions,
      ...aiSessions,
      ...communityMsgs,
      ...mediaAssets,
    ]) {
      await ctx.db.delete(row._id);
    }

    for (const thread of threads) {
      if (thread.participantIds.includes(uid)) {
        const msgs = await ctx.db
          .query("directMessages")
          .withIndex("by_thread_id", (q) => q.eq("threadId", thread.threadId))
          .collect();
        for (const m of msgs) {
          await ctx.db.delete(m._id);
        }
        await ctx.db.delete(thread._id);
      }
    }

    return true;
  },
});

export const upsertIntelligenceScanRun = mutation({
  args: {
    scanId: v.string(),
    triggerKind: v.string(),
    marketsJson: v.string(),
    timeframe: v.string(),
    minQualificationScore: v.number(),
    scannedCount: v.number(),
    qualifiedCount: v.number(),
    highestQualityCount: v.number(),
    dataErrorCount: v.number(),
    resultsJson: v.string(),
    heatmapJson: v.string(),
    createdById: v.string(),
    createdByName: v.string(),
    durationMs: v.number(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("intelligenceScanRuns")
      .withIndex("by_scan_id", (q) => q.eq("scanId", args.scanId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }
    return await ctx.db.insert("intelligenceScanRuns", args);
  },
});

export const listIntelligenceScanRuns = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("intelligenceScanRuns").collect();
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return rows.slice(0, Math.min(50, Math.max(1, args.limit ?? 20)));
  },
});

export const upsertIntelligenceScannerConfig = mutation({
  args: {
    configId: v.string(),
    autoScanEnabled: v.boolean(),
    intervalMinutes: v.number(),
    minQualificationScore: v.number(),
    enabledMarketsJson: v.string(),
    defaultTimeframe: v.string(),
    cryptoDiscoveryLimit: v.number(),
    aiReasoningEnabled: v.boolean(),
    lastAutoScanAt: v.optional(v.string()),
    updatedById: v.optional(v.string()),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("intelligenceScannerConfig")
      .withIndex("by_config_id", (q) => q.eq("configId", args.configId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }
    return await ctx.db.insert("intelligenceScannerConfig", args);
  },
});

export const insertIntelligenceAdminDecision = mutation({
  args: {
    decisionId: v.string(),
    scanId: v.string(),
    symbol: v.string(),
    timeframe: v.string(),
    decision: v.string(),
    finalStatus: v.string(),
    directionalConfidence: v.number(),
    setupQuality: v.number(),
    rankCategory: v.string(),
    publishedSignalId: v.optional(v.string()),
    note: v.optional(v.string()),
    decidedById: v.string(),
    decidedByName: v.string(),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("intelligenceAdminDecisions")
      .withIndex("by_decision_id", (q) => q.eq("decisionId", args.decisionId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }
    return await ctx.db.insert("intelligenceAdminDecisions", args);
  },
});


