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
      v.literal("system")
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
});
