import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    userId: v.string(),
    email: v.string(),
    passwordHash: v.string(),
    displayName: v.string(),
    handle: v.string(),
    bio: v.string(),
    avatarColor: v.string(),
    experienceLevel: v.string(),
    tradingStyle: v.string(),
    preferredMarkets: v.array(v.string()),
    preferredPlatform: v.string(),
    preferredAnalysisMode: v.string(),
    defaultRiskPct: v.number(),
    startingCapitalUsd: v.number(),
    accountCurrency: v.string(),
    onboardingCompleted: v.boolean(),
    authProvider: v.optional(v.string()),
    hasPassword: v.optional(v.boolean()),
    googleSub: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    role: v.optional(
      v.union(
        v.literal("super_admin"),
        v.literal("admin"),
        v.literal("ceo"),
        v.literal("instructor"),
        v.literal("investor"),
        v.literal("premium_student"),
        v.literal("free_student"),
        v.literal("member")
      )
    ),
    emailVerified: v.optional(v.boolean()),
    emailVerificationCodeHash: v.optional(v.string()),
    emailVerificationExpiresAt: v.optional(v.string()),
    onboardingStep: v.optional(v.number()),
    learningInterests: v.optional(v.array(v.string())),
    learningGoals: v.optional(v.array(v.string())),
    riskDisclosureAcceptedAt: v.optional(v.string()),
    teamTitle: v.optional(v.string()),
    teamAvailability: v.optional(v.string()),
    teamBio: v.optional(v.string()),
    membershipTier: v.optional(v.string()),
    premiumStartedAt: v.optional(v.string()),
    premiumExpiresAt: v.optional(v.string()),
    paystackCustomerCode: v.optional(v.string()),
    xpPoints: v.optional(v.number()),
    streakDays: v.optional(v.number()),
    followedUserIds: v.optional(v.array(v.string())),
    remindedClassIds: v.optional(v.array(v.string())),
    notificationSettingsJson: v.optional(v.string()),
    privacySettingsJson: v.optional(v.string()),
    isBanned: v.optional(v.boolean()),
    bannedAt: v.optional(v.string()),
    banReason: v.optional(v.string()),
    bannedBy: v.optional(v.string()),
    isMuted: v.optional(v.boolean()),
    mutedUntil: v.optional(v.string()),
    muteReason: v.optional(v.string()),
    mutedBy: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_user_id", ["userId"])
    .index("by_email", ["email"])
    .index("by_google_sub", ["googleSub"]),

  authSessions: defineTable({
    tokenId: v.string(),
    userId: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
  })
    .index("by_token_id", ["tokenId"])
    .index("by_user_id", ["userId"]),

  agentSessions: defineTable({
    sessionId: v.string(),
    userId: v.optional(v.string()),
    title: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_session_id", ["sessionId"])
    .index("by_user_id", ["userId"])
    .index("by_updated_at", ["updatedAt"]),

  chatTurns: defineTable({
    turnId: v.string(),
    sessionId: v.string(),
    userId: v.optional(v.string()),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    createdAt: v.string(),
    hasImage: v.optional(v.boolean()),
    briefJson: v.optional(v.string()),
    quantJson: v.optional(v.string()),
    htfQuantJson: v.optional(v.string()),
    scanResultsJson: v.optional(v.string()),
    backtestJson: v.optional(v.string()),
    sourcesJson: v.optional(v.string()),
    screenshotReportJson: v.optional(v.string()),
    toolsUsed: v.optional(v.array(v.string())),
  })
    .index("by_session_id", ["sessionId"])
    .index("by_user_id", ["userId"])
    .index("by_created_at", ["createdAt"]),

  journalEntries: defineTable({
    entryId: v.string(),
    userId: v.optional(v.string()),
    createdAt: v.string(),
    symbol: v.string(),
    timeframe: v.string(),
    action: v.union(v.literal("Buy"), v.literal("Sell"), v.literal("Wait")),
    confidence: v.union(v.literal("Low"), v.literal("Medium"), v.literal("High")),
    visualBias: v.string(),
    quantBias: v.string(),
    aligned: v.boolean(),
    entryZone: v.string(),
    stopLoss: v.string(),
    takeProfit: v.string(),
    holdingPeriod: v.string(),
    riskUsd: v.number(),
    outcome: v.union(
      v.literal("OPEN"),
      v.literal("WON"),
      v.literal("LOST"),
      v.literal("BREAKEVEN"),
      v.literal("EXPIRED"),
      v.literal("SAVED_BY_WAIT")
    ),
    pnlPct: v.number(),
    notes: v.string(),
  })
    .index("by_entry_id", ["entryId"])
    .index("by_user_id", ["userId"])
    .index("by_symbol", ["symbol"])
    .index("by_outcome", ["outcome"])
    .index("by_created_at", ["createdAt"]),

  aiMemories: defineTable({
    memoryId: v.string(),
    userId: v.optional(v.string()),
    createdAt: v.string(),
    category: v.union(
      v.literal("mistake_lesson"),
      v.literal("winning_pattern"),
      v.literal("user_preference"),
      v.literal("market_insight")
    ),
    symbol: v.string(),
    timeframe: v.string(),
    title: v.string(),
    lesson: v.string(),
    mistakeTag: v.optional(v.string()),
    sourceType: v.union(
      v.literal("journal_review"),
      v.literal("chat_memory"),
      v.literal("manual")
    ),
    sourceRefId: v.optional(v.string()),
    importance: v.number(),
  })
    .index("by_memory_id", ["memoryId"])
    .index("by_user_id", ["userId"])
    .index("by_symbol", ["symbol"])
    .index("by_category", ["category"])
    .index("by_created_at", ["createdAt"]),

  paperWallets: defineTable({
    walletId: v.string(),
    userId: v.optional(v.string()),
    startingBalance: v.number(),
    balance: v.number(),
    peakBalance: v.number(),
    totalRealizedProfitUsd: v.number(),
    totalRealizedLossUsd: v.number(),
    maxDrawdownPct: v.number(),
    consecutiveLosses: v.number(),
    updatedAt: v.string(),
  })
    .index("by_wallet_id", ["walletId"])
    .index("by_user_id", ["userId"]),

  walletTransactions: defineTable({
    txId: v.string(),
    userId: v.optional(v.string()),
    createdAt: v.string(),
    type: v.union(
      v.literal("profit"),
      v.literal("loss"),
      v.literal("deposit"),
      v.literal("withdrawal"),
      v.literal("reset"),
      v.literal("adjustment")
    ),
    amountUsd: v.number(),
    balanceBefore: v.number(),
    balanceAfter: v.number(),
    symbol: v.optional(v.string()),
    timeframe: v.optional(v.string()),
    journalEntryId: v.optional(v.string()),
    externalRef: v.optional(v.string()),
    note: v.string(),
    source: v.union(
      v.literal("ai_chat"),
      v.literal("journal"),
      v.literal("manual"),
      v.literal("broker_csv"),
      v.literal("broker_api"),
      v.literal("auto_tracker")
    ),
  })
    .index("by_tx_id", ["txId"])
    .index("by_user_id", ["userId"])
    .index("by_created_at", ["createdAt"]),

  passwordResets: defineTable({
    resetId: v.string(),
    userId: v.string(),
    email: v.string(),
    tokenHash: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
    usedAt: v.optional(v.string()),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_email", ["email"]),

  analysisReports: defineTable({
    reportId: v.string(),
    userId: v.optional(v.string()),
    createdAt: v.string(),
    kind: v.union(v.literal("ict_market"), v.literal("screenshot")),
    symbol: v.string(),
    timeframe: v.string(),
    platform: v.optional(v.string()),
    analysisMode: v.optional(v.string()),
    direction: v.union(v.literal("Bullish"), v.literal("Bearish"), v.literal("Neutral")),
    action: v.union(v.literal("BUY"), v.literal("SELL"), v.literal("NO TRADE")),
    confidenceScore: v.number(),
    summary: v.string(),
    payloadJson: v.string(),
    imageDataUrl: v.optional(v.string()),
  })
    .index("by_report_id", ["reportId"])
    .index("by_user_id", ["userId"])
    .index("by_created_at", ["createdAt"]),

  notifications: defineTable({
    notificationId: v.string(),
    userId: v.string(),
    createdAt: v.string(),
    kind: v.union(
      v.literal("trade_signal"),
      v.literal("market_opportunity"),
      v.literal("outcome_update"),
      v.literal("system"),
      v.literal("signal_drop"),
      v.literal("announcement"),
      v.literal("community"),
      v.literal("direct_message"),
      v.literal("academy"),
      v.literal("economic_alert"),
      v.literal("breaking_news"),
      v.literal("trade_exit_alert")
    ),
    bias: v.union(v.literal("Bullish"), v.literal("Bearish"), v.literal("Neutral")),
    action: v.union(v.literal("BUY"), v.literal("SELL"), v.literal("WAIT")),
    symbol: v.string(),
    timeframe: v.string(),
    title: v.string(),
    message: v.string(),
    confidenceScore: v.number(),
    entryZone: v.optional(v.string()),
    stopLoss: v.optional(v.string()),
    takeProfit: v.optional(v.string()),
    riskRewardRatio: v.optional(v.number()),
    source: v.optional(v.string()),
    aiReasoning: v.optional(v.string()),
    targetTab: v.optional(v.string()),
    targetContextJson: v.optional(v.string()),
    adminOnlyRadar: v.optional(v.boolean()),
    leverage: v.optional(v.string()),
    breakevenRule: v.optional(v.string()),
    capitalAllocationPct: v.optional(v.string()),
    executionNote: v.optional(v.string()),
    chartImageUrl: v.optional(v.string()),
    isRead: v.boolean(),
  })
    .index("by_notification_id", ["notificationId"])
    .index("by_user_id", ["userId"])
    .index("by_created_at", ["createdAt"]),

  alertPreferences: defineTable({
    userId: v.string(),
    enabled: v.boolean(),
    intervalMinutes: v.number(),
    minConfidence: v.number(),
    markets: v.array(v.string()),
    timeframes: v.array(v.string()),
    browserPushEnabled: v.boolean(),
    emailAlertsEnabled: v.boolean(),
    lastScanAt: v.optional(v.string()),
    updatedAt: v.string(),
  }).index("by_user_id", ["userId"]),

  aiRoutingConfigs: defineTable({
    configKey: v.string(),
    priorityOrder: v.array(v.string()),
    enabledProvidersJson: v.string(),
    modelOverridesJson: v.string(),
    autoFailover: v.boolean(),
    updatedAt: v.string(),
  }).index("by_config_key", ["configKey"]),

  platformSnapshots: defineTable({
    snapshotKey: v.string(),
    payloadJson: v.string(),
    updatedAt: v.string(),
  }).index("by_snapshot_key", ["snapshotKey"]),

  signals: defineTable({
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
  })
    .index("by_signal_id", ["signalId"])
    .index("by_status", ["status"]),

  communitySpaces: defineTable({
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
  })
    .index("by_space_id", ["spaceId"])
    .index("by_slug", ["slug"]),

  communityMessages: defineTable({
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
  })
    .index("by_message_id", ["messageId"])
    .index("by_space_id", ["spaceId"])
    .index("by_user_id", ["userId"]),

  contentReports: defineTable({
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
  })
    .index("by_report_id", ["reportId"])
    .index("by_status", ["status"]),

  directThreads: defineTable({
    threadId: v.string(),
    participantIds: v.array(v.string()),
    subject: v.optional(v.string()),
    department: v.optional(v.string()),
    lastMessageText: v.string(),
    lastMessageAt: v.string(),
    unreadByUserJson: v.string(),
    createdAt: v.string(),
  }).index("by_thread_id", ["threadId"]),

  directMessages: defineTable({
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
  })
    .index("by_message_id", ["messageId"])
    .index("by_thread_id", ["threadId"]),

  academyCourses: defineTable({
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
  })
    .index("by_course_id", ["courseId"])
    .index("by_slug", ["slug"]),

  academyModules: defineTable({
    moduleId: v.string(),
    courseId: v.string(),
    title: v.string(),
    description: v.string(),
    orderIndex: v.number(),
  })
    .index("by_module_id", ["moduleId"])
    .index("by_course_id", ["courseId"]),

  academyLessons: defineTable({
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
  })
    .index("by_lesson_id", ["lessonId"])
    .index("by_course_id", ["courseId"])
    .index("by_module_id", ["moduleId"]),

  courseEnrollments: defineTable({
    enrollmentId: v.string(),
    userId: v.string(),
    courseId: v.string(),
    enrolledAt: v.string(),
    completedLessonIds: v.array(v.string()),
    lastLessonId: v.optional(v.string()),
    completedAt: v.optional(v.string()),
  })
    .index("by_enrollment_id", ["enrollmentId"])
    .index("by_user_id", ["userId"])
    .index("by_course_id", ["courseId"]),

  lessonNotes: defineTable({
    noteKey: v.string(),
    userId: v.string(),
    lessonId: v.string(),
    note: v.string(),
    updatedAt: v.string(),
  })
    .index("by_note_key", ["noteKey"])
    .index("by_user_id", ["userId"]),

  lessonQuestions: defineTable({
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
  })
    .index("by_question_id", ["questionId"])
    .index("by_course_id", ["courseId"])
    .index("by_lesson_id", ["lessonId"]),

  upcomingClasses: defineTable({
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
  })
    .index("by_class_id", ["classId"])
    .index("by_scheduled_at", ["scheduledAt"]),

  streamVideos: defineTable({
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
  })
    .index("by_video_id", ["videoId"])
    .index("by_creator_id", ["creatorId"]),

  challenges: defineTable({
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
  })
    .index("by_challenge_id", ["challengeId"])
    .index("by_status", ["status"]),

  challengeSubmissions: defineTable({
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
  })
    .index("by_submission_id", ["submissionId"])
    .index("by_challenge_id", ["challengeId"])
    .index("by_user_id", ["userId"]),

  announcements: defineTable({
    announcementId: v.string(),
    title: v.string(),
    body: v.string(),
    tag: v.string(),
    ctaLabel: v.optional(v.string()),
    ctaTab: v.optional(v.string()),
    pinned: v.boolean(),
    createdByName: v.string(),
    createdAt: v.string(),
  })
    .index("by_announcement_id", ["announcementId"])
    .index("by_created_at", ["createdAt"]),

  paymentTransactions: defineTable({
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
  })
    .index("by_tx_id", ["txId"])
    .index("by_reference", ["reference"])
    .index("by_user_id", ["userId"]),

  studentAiSessions: defineTable({
    sessionId: v.string(),
    userId: v.string(),
    title: v.string(),
    turnsJson: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_session_id", ["sessionId"])
    .index("by_user_id", ["userId"]),

  stories: defineTable({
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
  })
    .index("by_story_id", ["storyId"])
    .index("by_user_id", ["userId"])
    .index("by_expires_at", ["expiresAt"]),

  userFollows: defineTable({
    followKey: v.string(),
    followerId: v.string(),
    followingId: v.string(),
    createdAt: v.string(),
  })
    .index("by_follow_key", ["followKey"])
    .index("by_follower", ["followerId"])
    .index("by_following", ["followingId"]),

  notes: defineTable({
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
  })
    .index("by_note_id", ["noteId"])
    .index("by_user_id", ["userId"])
    .index("by_expires_at", ["expiresAt"]),

  spaceReads: defineTable({
    readKey: v.string(),
    userId: v.string(),
    spaceId: v.string(),
    lastReadAt: v.string(),
  })
    .index("by_read_key", ["readKey"])
    .index("by_user_id", ["userId"]),

  mediaAssets: defineTable({
    assetId: v.string(),
    uploaderId: v.string(),
    mimeType: v.string(),
    fileName: v.string(),
    sizeBytes: v.number(),
    storageId: v.optional(v.id("_storage")),
    publicUrl: v.string(),
    createdAt: v.string(),
  })
    .index("by_asset_id", ["assetId"])
    .index("by_uploader_id", ["uploaderId"]),

  newsSources: defineTable({
    sourceId: v.string(),
    name: v.string(),
    url: v.string(),
    category: v.string(),
    reportingType: v.string(),
    enabled: v.boolean(),
    status: v.string(),
    lastFetchedAt: v.optional(v.string()),
    lastSuccessAt: v.optional(v.string()),
    lastError: v.optional(v.string()),
    articleCount: v.number(),
    updatedAt: v.string(),
  }).index("by_source_id", ["sourceId"]),

  newsArticles: defineTable({
    articleId: v.string(),
    sourceId: v.string(),
    sourceName: v.string(),
    author: v.optional(v.string()),
    title: v.string(),
    summary: v.string(),
    url: v.string(),
    imageUrl: v.optional(v.string()),
    category: v.string(),
    reportingType: v.string(),
    isBreaking: v.boolean(),
    publishedAt: v.string(),
    fetchedAt: v.string(),
    aiSummary: v.optional(v.string()),
    aiMarketImpactJson: v.optional(v.string()),
    dedupeKey: v.string(),
  })
    .index("by_article_id", ["articleId"])
    .index("by_published_at", ["publishedAt"])
    .index("by_category", ["category"])
    .index("by_dedupe_key", ["dedupeKey"]),

  economicCalendarEvents: defineTable({
    eventId: v.string(),
    title: v.string(),
    country: v.string(),
    currency: v.string(),
    category: v.string(),
    impact: v.string(),
    scheduledAtUtc: v.string(),
    previousValue: v.optional(v.string()),
    forecastValue: v.optional(v.string()),
    actualValue: v.optional(v.string()),
    actualVerified: v.boolean(),
    status: v.string(),
    sourceName: v.string(),
    sourceUrl: v.optional(v.string()),
    aiAnalysisId: v.optional(v.string()),
    updatedAt: v.string(),
  })
    .index("by_event_id", ["eventId"])
    .index("by_scheduled_at", ["scheduledAtUtc"])
    .index("by_category", ["category"]),

  aiEconomicAnalyses: defineTable({
    analysisId: v.string(),
    eventId: v.string(),
    eventTitle: v.string(),
    currency: v.string(),
    category: v.string(),
    triggerType: v.string(),
    status: v.string(),
    isAiGenerated: v.boolean(),
    actualValue: v.optional(v.string()),
    forecastValue: v.optional(v.string()),
    previousValue: v.optional(v.string()),
    overallInterpretation: v.string(),
    bullishInstrumentsJson: v.string(),
    bearishInstrumentsJson: v.string(),
    bullishScenario: v.string(),
    bearishScenario: v.string(),
    marketReasoning: v.string(),
    technicalConfirmation: v.string(),
    supportResistanceJson: v.string(),
    invalidationConditions: v.string(),
    proposedSignalId: v.optional(v.string()),
    publishedSignalId: v.optional(v.string()),
    createdById: v.string(),
    approvedById: v.optional(v.string()),
    publishedAt: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_analysis_id", ["analysisId"])
    .index("by_event_id", ["eventId"])
    .index("by_status", ["status"]),

  proposedEconomicSignals: defineTable({
    proposalId: v.string(),
    analysisId: v.string(),
    eventId: v.string(),
    symbol: v.string(),
    category: v.string(),
    direction: v.string(),
    timeframe: v.string(),
    entryZone: v.string(),
    stopLoss: v.string(),
    takeProfit1: v.string(),
    takeProfit2: v.string(),
    takeProfit3: v.string(),
    riskRewardRatio: v.string(),
    estimatedDuration: v.string(),
    isLongTermSetup: v.boolean(),
    longTermExplanation: v.optional(v.string()),
    invalidationConditions: v.string(),
    economicRationale: v.string(),
    technicalEvidence: v.string(),
    confidenceScore: v.number(),
    confidenceMeaning: v.string(),
    approvalStatus: v.string(),
    publishedSignalId: v.optional(v.string()),
    reviewedById: v.optional(v.string()),
    reviewedByName: v.optional(v.string()),
    reviewedAt: v.optional(v.string()),
    reviewNote: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_proposal_id", ["proposalId"])
    .index("by_analysis_id", ["analysisId"])
    .index("by_approval_status", ["approvalStatus"]),

  marketAlertPreferences: defineTable({
    userId: v.string(),
    cpiAlerts: v.boolean(),
    nfpAlerts: v.boolean(),
    fomcAlerts: v.boolean(),
    rateDecisionAlerts: v.boolean(),
    breakingNewsAlerts: v.boolean(),
    aiAnalysisPublishedAlerts: v.boolean(),
    approvedSignalAlerts: v.boolean(),
    inAppEnabled: v.boolean(),
    browserPushEnabled: v.boolean(),
    emailEnabled: v.boolean(),
    updatedAt: v.string(),
  }).index("by_user_id", ["userId"]),

  alertDeliveryRecords: defineTable({
    deliveryId: v.string(),
    triggerKind: v.string(),
    title: v.string(),
    summary: v.string(),
    targetTier: v.string(),
    recipientCount: v.number(),
    channels: v.array(v.string()),
    eventId: v.optional(v.string()),
    analysisId: v.optional(v.string()),
    signalId: v.optional(v.string()),
    status: v.string(),
    createdByName: v.string(),
    createdAt: v.string(),
  })
    .index("by_delivery_id", ["deliveryId"])
    .index("by_created_at", ["createdAt"]),

  intelligenceScanRuns: defineTable({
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
  })
    .index("by_scan_id", ["scanId"])
    .index("by_created_at", ["createdAt"]),

  intelligenceScannerConfig: defineTable({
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
  }).index("by_config_id", ["configId"]),

  intelligenceAdminDecisions: defineTable({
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
  })
    .index("by_decision_id", ["decisionId"])
    .index("by_symbol", ["symbol"])
    .index("by_created_at", ["createdAt"]),
});
