import { mutationGeneric as mutation, queryGeneric as query } from "convex/server";
import { v } from "convex/values";

const outcomeValidator = v.union(
  v.literal("OPEN"),
  v.literal("WON"),
  v.literal("LOST"),
  v.literal("BREAKEVEN"),
  v.literal("EXPIRED"),
  v.literal("SAVED_BY_WAIT")
);

const memoryCategoryValidator = v.union(
  v.literal("mistake_lesson"),
  v.literal("winning_pattern"),
  v.literal("user_preference"),
  v.literal("market_insight")
);

// --- Users & Auth Sessions ---

export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("users").collect();
    return rows.map((u) => ({
      id: u.userId,
      email: u.email,
      passwordHash: u.passwordHash,
      displayName: u.displayName,
      handle: u.handle,
      bio: u.bio,
      avatarColor: u.avatarColor,
      experienceLevel: u.experienceLevel,
      tradingStyle: u.tradingStyle,
      preferredMarkets: u.preferredMarkets,
      preferredPlatform: u.preferredPlatform,
      preferredAnalysisMode: u.preferredAnalysisMode,
      defaultRiskPct: u.defaultRiskPct,
      startingCapitalUsd: u.startingCapitalUsd,
      accountCurrency: u.accountCurrency,
      onboardingCompleted: u.onboardingCompleted,
      authProvider: u.authProvider ?? (u.passwordHash ? "password" : "google"),
      hasPassword: u.hasPassword ?? Boolean(u.passwordHash),
      googleSub: u.googleSub,
      avatarUrl: u.avatarUrl,
      role: u.role ?? "free_student",
      emailVerified: u.emailVerified,
      emailVerificationCodeHash: u.emailVerificationCodeHash,
      emailVerificationExpiresAt: u.emailVerificationExpiresAt,
      onboardingStep: u.onboardingStep,
      learningInterests: u.learningInterests,
      learningGoals: u.learningGoals,
      riskDisclosureAcceptedAt: u.riskDisclosureAcceptedAt,
      teamTitle: u.teamTitle,
      teamAvailability: u.teamAvailability,
      teamBio: u.teamBio,
      membershipTier: u.membershipTier,
      premiumStartedAt: u.premiumStartedAt,
      premiumExpiresAt: u.premiumExpiresAt,
      paystackCustomerCode: u.paystackCustomerCode,
      xpPoints: u.xpPoints,
      streakDays: u.streakDays,
      followedUserIds: u.followedUserIds,
      remindedClassIds: u.remindedClassIds,
      notificationSettingsJson: u.notificationSettingsJson,
      privacySettingsJson: u.privacySettingsJson,
      isBanned: u.isBanned,
      bannedAt: u.bannedAt,
      banReason: u.banReason,
      bannedBy: u.bannedBy,
      isMuted: u.isMuted,
      mutedUntil: u.mutedUntil,
      muteReason: u.muteReason,
      mutedBy: u.mutedBy,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));
  },
});

const roleValidator = v.union(
  v.literal("super_admin"),
  v.literal("admin"),
  v.literal("ceo"),
  v.literal("instructor"),
  v.literal("investor"),
  v.literal("premium_student"),
  v.literal("free_student"),
  v.literal("member")
);

export const upsertUser = mutation({
  args: {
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
    role: v.optional(roleValidator),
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        email: args.email,
        passwordHash: args.passwordHash,
        displayName: args.displayName,
        handle: args.handle,
        bio: args.bio,
        avatarColor: args.avatarColor,
        experienceLevel: args.experienceLevel,
        tradingStyle: args.tradingStyle,
        preferredMarkets: args.preferredMarkets,
        preferredPlatform: args.preferredPlatform,
        preferredAnalysisMode: args.preferredAnalysisMode,
        defaultRiskPct: args.defaultRiskPct,
        startingCapitalUsd: args.startingCapitalUsd,
        accountCurrency: args.accountCurrency,
        onboardingCompleted: args.onboardingCompleted,
        authProvider: args.authProvider,
        hasPassword: args.hasPassword,
        googleSub: args.googleSub,
        avatarUrl: args.avatarUrl,
        role: args.role,
        emailVerified: args.emailVerified,
        emailVerificationCodeHash: args.emailVerificationCodeHash,
        emailVerificationExpiresAt: args.emailVerificationExpiresAt,
        onboardingStep: args.onboardingStep,
        learningInterests: args.learningInterests,
        learningGoals: args.learningGoals,
        riskDisclosureAcceptedAt: args.riskDisclosureAcceptedAt,
        teamTitle: args.teamTitle,
        teamAvailability: args.teamAvailability,
        teamBio: args.teamBio,
        membershipTier: args.membershipTier,
        premiumStartedAt: args.premiumStartedAt,
        premiumExpiresAt: args.premiumExpiresAt,
        paystackCustomerCode: args.paystackCustomerCode,
        xpPoints: args.xpPoints,
        streakDays: args.streakDays,
        followedUserIds: args.followedUserIds,
        remindedClassIds: args.remindedClassIds,
        notificationSettingsJson: args.notificationSettingsJson,
        privacySettingsJson: args.privacySettingsJson,
        isBanned: args.isBanned,
        bannedAt: args.bannedAt,
        banReason: args.banReason,
        bannedBy: args.bannedBy,
        isMuted: args.isMuted,
        mutedUntil: args.mutedUntil,
        muteReason: args.muteReason,
        mutedBy: args.mutedBy,
        updatedAt: args.updatedAt,
      });
    } else {
      await ctx.db.insert("users", args);
    }
    return args.userId;
  },
});

export const deleteUserAccount = mutation({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const userRows = await ctx.db
      .query("users")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const row of userRows) {
      await ctx.db.delete(row._id);
    }

    const sessions = await ctx.db
      .query("authSessions")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const s of sessions) {
      await ctx.db.delete(s._id);
    }

    const notifs = await ctx.db
      .query("notifications")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const n of notifs) {
      await ctx.db.delete(n._id);
    }

    const alertPrefs = await ctx.db
      .query("alertPreferences")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const p of alertPrefs) {
      await ctx.db.delete(p._id);
    }

    const resets = await ctx.db.query("passwordResets").collect();
    for (const r of resets) {
      if (r.userId === args.userId) {
        await ctx.db.delete(r._id);
      }
    }

    const journalRows = await ctx.db
      .query("journalEntries")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const j of journalRows) {
      await ctx.db.delete(j._id);
    }

    const agentSessionRows = await ctx.db
      .query("agentSessions")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const s of agentSessionRows) {
      await ctx.db.delete(s._id);
    }

    const chatTurnRows = await ctx.db
      .query("chatTurns")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const c of chatTurnRows) {
      await ctx.db.delete(c._id);
    }

    const memoryRows = await ctx.db
      .query("aiMemories")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const m of memoryRows) {
      await ctx.db.delete(m._id);
    }

    const walletRows = await ctx.db
      .query("paperWallets")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const w of walletRows) {
      await ctx.db.delete(w._id);
    }

    const walletTxRows = await ctx.db
      .query("walletTransactions")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const t of walletTxRows) {
      await ctx.db.delete(t._id);
    }

    const reportRows = await ctx.db
      .query("analysisReports")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const rep of reportRows) {
      await ctx.db.delete(rep._id);
    }

    return true;
  },
});

export const listAuthSessions = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("authSessions").collect();
    return rows.map((s) => ({
      tokenId: s.tokenId,
      userId: s.userId,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    }));
  },
});

export const createAuthSession = mutation({
  args: {
    tokenId: v.string(),
    userId: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("authSessions")
      .withIndex("by_token_id", (q) => q.eq("tokenId", args.tokenId))
      .first();
    if (!existing) {
      await ctx.db.insert("authSessions", args);
    }
    return true;
  },
});

export const deleteAuthSession = mutation({
  args: { tokenId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("authSessions")
      .withIndex("by_token_id", (q) => q.eq("tokenId", args.tokenId))
      .first();
    if (existing) {
      await ctx.db.delete(existing._id);
    }
    return true;
  },
});

// --- Sessions & Chat Turns (Per-User Scoped) ---

export const listSessionsWithTurns = query({
  args: { userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const allSessions = args.userId
      ? await ctx.db
          .query("agentSessions")
          .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
          .collect()
      : await ctx.db.query("agentSessions").collect();

    const turns = args.userId
      ? await ctx.db
          .query("chatTurns")
          .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
          .collect()
      : await ctx.db.query("chatTurns").collect();

    const turnsBySession = new Map<string, typeof turns>();
    for (const t of turns) {
      const arr = turnsBySession.get(t.sessionId) ?? [];
      arr.push(t);
      turnsBySession.set(t.sessionId, arr);
    }

    return allSessions
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => ({
        id: s.sessionId,
        userId: s.userId ?? "default",
        title: s.title,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        turns: (turnsBySession.get(s.sessionId) ?? [])
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map((t) => ({
            id: t.turnId,
            role: t.role,
            content: t.content,
            createdAt: t.createdAt,
            hasImage: t.hasImage,
            brief: t.briefJson ? JSON.parse(t.briefJson) : undefined,
            quant: t.quantJson ? JSON.parse(t.quantJson) : undefined,
            htfQuant: t.htfQuantJson ? JSON.parse(t.htfQuantJson) : undefined,
            scanResults: t.scanResultsJson ? JSON.parse(t.scanResultsJson) : undefined,
            backtest: t.backtestJson ? JSON.parse(t.backtestJson) : undefined,
            sources: t.sourcesJson ? JSON.parse(t.sourcesJson) : undefined,
            screenshotReport: t.screenshotReportJson ? JSON.parse(t.screenshotReportJson) : undefined,
            toolsUsed: t.toolsUsed,
          })),
      }));
  },
});

export const createSession = mutation({
  args: {
    sessionId: v.string(),
    userId: v.optional(v.string()),
    title: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("agentSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();
    if (!existing) {
      await ctx.db.insert("agentSessions", args);
    }
    return {
      id: args.sessionId,
      userId: args.userId ?? "default",
      title: args.title,
      createdAt: args.createdAt,
      updatedAt: args.updatedAt,
      turns: [],
    };
  },
});

export const appendTurn = mutation({
  args: {
    sessionId: v.string(),
    userId: v.optional(v.string()),
    maybeTitle: v.optional(v.string()),
    turnId: v.string(),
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
  },
  handler: async (ctx, args) => {
    let session = await ctx.db
      .query("agentSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();

    if (!session) {
      await ctx.db.insert("agentSessions", {
        sessionId: args.sessionId,
        userId: args.userId,
        title: args.maybeTitle?.trim() || "New Signal Research",
        createdAt: args.createdAt,
        updatedAt: args.createdAt,
      });
      session = await ctx.db
        .query("agentSessions")
        .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
        .first();
    } else {
      const existingTurns = await ctx.db
        .query("chatTurns")
        .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
        .collect();
      const shouldRename =
        Boolean(args.maybeTitle) &&
        existingTurns.length === 0 &&
        (session.title === "DPX Signal Studio" ||
          session.title === "Chart Analysis Workspace" ||
          session.title === "New Signal Research" ||
          session.title === "New Chart Research" ||
          session.title === "New Chat");

      await ctx.db.patch(session._id, {
        title: shouldRename && args.maybeTitle ? args.maybeTitle : session.title,
        updatedAt: args.createdAt,
      });
    }

    await ctx.db.insert("chatTurns", {
      turnId: args.turnId,
      sessionId: args.sessionId,
      userId: args.userId,
      role: args.role,
      content: args.content,
      createdAt: args.createdAt,
      hasImage: args.hasImage,
      briefJson: args.briefJson,
      quantJson: args.quantJson,
      htfQuantJson: args.htfQuantJson,
      scanResultsJson: args.scanResultsJson,
      backtestJson: args.backtestJson,
      sourcesJson: args.sourcesJson,
      screenshotReportJson: args.screenshotReportJson,
      toolsUsed: args.toolsUsed,
    });
    return true;
  },
});

export const renameSession = mutation({
  args: { sessionId: v.string(), title: v.string() },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("agentSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();
    if (session) {
      await ctx.db.patch(session._id, {
        title: args.title.trim().slice(0, 80) || session.title,
        updatedAt: new Date().toISOString(),
      });
    }
    return true;
  },
});

export const deleteSession = mutation({
  args: { sessionId: v.string() },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("agentSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();
    if (session) {
      const turns = await ctx.db
        .query("chatTurns")
        .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
        .collect();
      for (const t of turns) {
        await ctx.db.delete(t._id);
      }
      await ctx.db.delete(session._id);
    }
    return true;
  },
});

// --- Journal Entries ---

export const listJournalEntries = query({
  args: { userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const rows = args.userId
      ? await ctx.db
          .query("journalEntries")
          .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
          .collect()
      : await ctx.db.query("journalEntries").collect();
    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        id: r.entryId,
        userId: r.userId ?? "default",
        createdAt: r.createdAt,
        symbol: r.symbol,
        timeframe: r.timeframe,
        action: r.action,
        confidence: r.confidence,
        visualBias: r.visualBias,
        quantBias: r.quantBias,
        aligned: r.aligned,
        entryZone: r.entryZone,
        stopLoss: r.stopLoss,
        takeProfit: r.takeProfit,
        holdingPeriod: r.holdingPeriod,
        riskUsd: r.riskUsd,
        outcome: r.outcome,
        pnlPct: r.pnlPct,
        notes: r.notes,
      }));
  },
});

export const addJournalEntry = mutation({
  args: {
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
    outcome: outcomeValidator,
    pnlPct: v.number(),
    notes: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("journalEntries", args);
    return args.entryId;
  },
});

export const updateJournalEntry = mutation({
  args: {
    entryId: v.string(),
    outcome: v.optional(outcomeValidator),
    pnlPct: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("journalEntries")
      .withIndex("by_entry_id", (q) => q.eq("entryId", args.entryId))
      .first();
    if (!doc) return null;

    const patch: Record<string, unknown> = {};
    if (args.outcome !== undefined) patch.outcome = args.outcome;
    if (args.pnlPct !== undefined) patch.pnlPct = args.pnlPct;
    if (args.notes !== undefined) patch.notes = args.notes;
    await ctx.db.patch(doc._id, patch);

    return {
      id: doc.entryId,
      userId: doc.userId ?? "default",
      createdAt: doc.createdAt,
      symbol: doc.symbol,
      timeframe: doc.timeframe,
      action: doc.action,
      confidence: doc.confidence,
      visualBias: doc.visualBias,
      quantBias: doc.quantBias,
      aligned: doc.aligned,
      entryZone: doc.entryZone,
      stopLoss: doc.stopLoss,
      takeProfit: doc.takeProfit,
      holdingPeriod: doc.holdingPeriod,
      riskUsd: doc.riskUsd,
      outcome: args.outcome ?? doc.outcome,
      pnlPct: args.pnlPct ?? doc.pnlPct,
      notes: args.notes ?? doc.notes,
    };
  },
});

export const deleteJournalEntry = mutation({
  args: { entryId: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("journalEntries")
      .withIndex("by_entry_id", (q) => q.eq("entryId", args.entryId))
      .first();
    if (!doc) return false;
    await ctx.db.delete(doc._id);
    return true;
  },
});

// --- AI Memories ---

export const listMemories = query({
  args: { userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const rows = args.userId
      ? await ctx.db
          .query("aiMemories")
          .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
          .collect()
      : await ctx.db.query("aiMemories").collect();
    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((m) => ({
        id: m.memoryId,
        userId: m.userId ?? "default",
        createdAt: m.createdAt,
        category: m.category,
        symbol: m.symbol,
        timeframe: m.timeframe,
        title: m.title,
        lesson: m.lesson,
        mistakeTag: m.mistakeTag,
        sourceType: m.sourceType,
        sourceRefId: m.sourceRefId,
        importance: m.importance,
      }));
  },
});

export const addMemory = mutation({
  args: {
    memoryId: v.string(),
    userId: v.optional(v.string()),
    createdAt: v.string(),
    category: memoryCategoryValidator,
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
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("aiMemories", args);
    return args.memoryId;
  },
});

export const deleteMemory = mutation({
  args: { memoryId: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("aiMemories")
      .withIndex("by_memory_id", (q) => q.eq("memoryId", args.memoryId))
      .first();
    if (!doc) return false;
    await ctx.db.delete(doc._id);
    return true;
  },
});

// --- Paper Wallets ---

export const listAllWalletsAndTransactions = query({
  args: {},
  handler: async (ctx) => {
    const wallets = await ctx.db.query("paperWallets").collect();
    const txRows = await ctx.db.query("walletTransactions").collect();
    return {
      wallets,
      transactions: txRows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  },
});

export const getWalletState = query({
  args: { walletId: v.optional(v.string()), userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const targetId = args.walletId ?? (args.userId ? `wallet_${args.userId}` : "default_paper_wallet");
    const wallet = await ctx.db
      .query("paperWallets")
      .withIndex("by_wallet_id", (q) => q.eq("walletId", targetId))
      .first();
    const txRows = args.userId
      ? await ctx.db
          .query("walletTransactions")
          .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
          .collect()
      : await ctx.db.query("walletTransactions").collect();
    const transactions = txRows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((t) => ({
        id: t.txId,
        createdAt: t.createdAt,
        type: t.type,
        amountUsd: t.amountUsd,
        balanceBefore: t.balanceBefore,
        balanceAfter: t.balanceAfter,
        symbol: t.symbol,
        timeframe: t.timeframe,
        journalEntryId: t.journalEntryId,
        externalRef: t.externalRef,
        note: t.note,
        source: t.source,
      }));
    return { wallet, transactions };
  },
});

export const upsertWalletState = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("paperWallets")
      .withIndex("by_wallet_id", (q) => q.eq("walletId", args.walletId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        userId: args.userId,
        startingBalance: args.startingBalance,
        balance: args.balance,
        peakBalance: args.peakBalance,
        totalRealizedProfitUsd: args.totalRealizedProfitUsd,
        totalRealizedLossUsd: args.totalRealizedLossUsd,
        maxDrawdownPct: args.maxDrawdownPct,
        consecutiveLosses: args.consecutiveLosses,
        updatedAt: args.updatedAt,
      });
    } else {
      await ctx.db.insert("paperWallets", args);
    }
    return true;
  },
});

export const addWalletTransaction = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("walletTransactions", args);
    return args.txId;
  },
});

// --- Password Resets ---

export const listPasswordResets = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("passwordResets").collect();
  },
});

export const createPasswordReset = mutation({
  args: {
    resetId: v.string(),
    userId: v.string(),
    email: v.string(),
    tokenHash: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("passwordResets", {
      resetId: args.resetId,
      userId: args.userId,
      email: args.email,
      tokenHash: args.tokenHash,
      createdAt: args.createdAt,
      expiresAt: args.expiresAt,
    });
    return args.resetId;
  },
});

export const markPasswordResetUsed = mutation({
  args: { tokenHash: v.string(), usedAt: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("passwordResets")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", args.tokenHash))
      .first();
    if (!doc) return false;
    await ctx.db.patch(doc._id, { usedAt: args.usedAt });
    return true;
  },
});

// --- Historical Analysis Reports ---

export const listAnalysisReports = query({
  args: { userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const rows = args.userId
      ? await ctx.db
          .query("analysisReports")
          .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
          .collect()
      : await ctx.db.query("analysisReports").collect();

    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        id: r.reportId,
        userId: r.userId ?? "default",
        createdAt: r.createdAt,
        kind: r.kind,
        symbol: r.symbol,
        timeframe: r.timeframe,
        platform: r.platform,
        analysisMode: r.analysisMode,
        direction: r.direction,
        action: r.action,
        confidenceScore: r.confidenceScore,
        summary: r.summary,
        payload: JSON.parse(r.payloadJson),
        imageDataUrl: r.imageDataUrl,
      }));
  },
});

export const saveAnalysisReport = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("analysisReports")
      .withIndex("by_report_id", (q) => q.eq("reportId", args.reportId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, args);
    } else {
      await ctx.db.insert("analysisReports", args);
    }
    return args.reportId;
  },
});

export const deleteAnalysisReport = mutation({
  args: { reportId: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("analysisReports")
      .withIndex("by_report_id", (q) => q.eq("reportId", args.reportId))
      .first();
    if (!doc) return false;
    await ctx.db.delete(doc._id);
    return true;
  },
});

// --- Notifications & Autonomous AI Radar Preferences ---

export const listNotifications = query({
  args: { userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const rows = args.userId
      ? await ctx.db
          .query("notifications")
          .withIndex("by_user_id", (q) => q.eq("userId", args.userId!))
          .collect()
      : await ctx.db.query("notifications").collect();

    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 150)
      .map((n) => ({
        id: n.notificationId,
        userId: n.userId,
        createdAt: n.createdAt,
        kind: n.kind,
        bias: n.bias,
        action: n.action,
        symbol: n.symbol,
        timeframe: n.timeframe,
        title: n.title,
        message: n.message,
        confidenceScore: n.confidenceScore,
        entryZone: n.entryZone,
        stopLoss: n.stopLoss,
        takeProfit: n.takeProfit,
        riskRewardRatio: n.riskRewardRatio,
        source: n.source,
        aiReasoning: n.aiReasoning,
        targetTab: n.targetTab,
        targetContextJson: n.targetContextJson,
        adminOnlyRadar: n.adminOnlyRadar,
        leverage: n.leverage,
        breakevenRule: n.breakevenRule,
        capitalAllocationPct: n.capitalAllocationPct,
        executionNote: n.executionNote,
        chartImageUrl: n.chartImageUrl,
        isRead: n.isRead,
      }));
  },
});

export const createNotification = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("notifications")
      .withIndex("by_notification_id", (q) => q.eq("notificationId", args.notificationId))
      .first();
    if (!existing) {
      await ctx.db.insert("notifications", args);
    }
    return args.notificationId;
  },
});

export const markNotificationRead = mutation({
  args: { notificationId: v.string(), isRead: v.boolean() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("notifications")
      .withIndex("by_notification_id", (q) => q.eq("notificationId", args.notificationId))
      .first();
    if (!doc) return false;
    await ctx.db.patch(doc._id, { isRead: args.isRead });
    return true;
  },
});

export const markAllNotificationsRead = mutation({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const r of rows) {
      if (!r.isRead) {
        await ctx.db.patch(r._id, { isRead: true });
      }
    }
    return true;
  },
});

export const deleteNotification = mutation({
  args: { notificationId: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("notifications")
      .withIndex("by_notification_id", (q) => q.eq("notificationId", args.notificationId))
      .first();
    if (!doc) return false;
    await ctx.db.delete(doc._id);
    return true;
  },
});

export const clearUserNotifications = mutation({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .collect();
    for (const r of rows) {
      await ctx.db.delete(r._id);
    }
    return true;
  },
});

export const listAlertPreferences = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("alertPreferences").collect();
  },
});

export const upsertAlertPreferences = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("alertPreferences")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, args);
    } else {
      await ctx.db.insert("alertPreferences", args);
    }
    return true;
  },
});

export const getAiRoutingConfig = query({
  args: {},
  handler: async (ctx) => {
    const doc = await ctx.db
      .query("aiRoutingConfigs")
      .withIndex("by_config_key", (q) => q.eq("configKey", "global"))
      .first();
    if (!doc) return null;
    return {
      priorityOrder: doc.priorityOrder,
      enabledProvidersJson: doc.enabledProvidersJson,
      modelOverridesJson: doc.modelOverridesJson,
      autoFailover: doc.autoFailover,
      updatedAt: doc.updatedAt,
    };
  },
});

export const upsertAiRoutingConfig = mutation({
  args: {
    priorityOrder: v.array(v.string()),
    enabledProvidersJson: v.string(),
    modelOverridesJson: v.string(),
    autoFailover: v.boolean(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("aiRoutingConfigs")
      .withIndex("by_config_key", (q) => q.eq("configKey", "global"))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        priorityOrder: args.priorityOrder,
        enabledProvidersJson: args.enabledProvidersJson,
        modelOverridesJson: args.modelOverridesJson,
        autoFailover: args.autoFailover,
        updatedAt: args.updatedAt,
      });
    } else {
      await ctx.db.insert("aiRoutingConfigs", {
        configKey: "global",
        priorityOrder: args.priorityOrder,
        enabledProvidersJson: args.enabledProvidersJson,
        modelOverridesJson: args.modelOverridesJson,
        autoFailover: args.autoFailover,
        updatedAt: args.updatedAt,
      });
    }
    return true;
  },
});

export const getPlatformSnapshot = query({
  args: { snapshotKey: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("platformSnapshots")
      .withIndex("by_snapshot_key", (q) => q.eq("snapshotKey", args.snapshotKey))
      .first();
    if (!doc) return null;
    return {
      snapshotKey: doc.snapshotKey,
      payloadJson: doc.payloadJson,
      updatedAt: doc.updatedAt,
    };
  },
});

export const upsertPlatformSnapshot = mutation({
  args: {
    snapshotKey: v.string(),
    payloadJson: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("platformSnapshots")
      .withIndex("by_snapshot_key", (q) => q.eq("snapshotKey", args.snapshotKey))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        payloadJson: args.payloadJson,
        updatedAt: args.updatedAt,
      });
    } else {
      await ctx.db.insert("platformSnapshots", args);
    }
    return true;
  },
});


