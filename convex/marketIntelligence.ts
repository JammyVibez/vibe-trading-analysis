import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

// --- News Sources ---
export const listNewsSources = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("newsSources").collect();
  },
});

export const upsertNewsSource = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("newsSources")
      .withIndex("by_source_id", (q) => q.eq("sourceId", args.sourceId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("newsSources", args);
    return args.sourceId;
  },
});

// --- News Articles ---
export const listNewsArticles = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("newsArticles").collect();
    return rows.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 250);
  },
});

export const upsertNewsArticle = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("newsArticles")
      .withIndex("by_article_id", (q) => q.eq("articleId", args.articleId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("newsArticles", args);
    return args.articleId;
  },
});

// --- Economic Calendar Events ---
export const listEconomicCalendarEvents = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("economicCalendarEvents").collect();
    return rows.sort((a, b) => a.scheduledAtUtc.localeCompare(b.scheduledAtUtc)).slice(0, 300);
  },
});

export const upsertEconomicCalendarEvent = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("economicCalendarEvents")
      .withIndex("by_event_id", (q) => q.eq("eventId", args.eventId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("economicCalendarEvents", args);
    return args.eventId;
  },
});

// --- AI Economic Event Analyses ---
export const listAiEconomicAnalyses = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("aiEconomicAnalyses").collect();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 150);
  },
});

export const upsertAiEconomicAnalysis = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("aiEconomicAnalyses")
      .withIndex("by_analysis_id", (q) => q.eq("analysisId", args.analysisId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("aiEconomicAnalyses", args);
    return args.analysisId;
  },
});

// --- Proposed Economic Signals ---
export const listProposedEconomicSignals = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("proposedEconomicSignals").collect();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 150);
  },
});

export const upsertProposedEconomicSignal = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("proposedEconomicSignals")
      .withIndex("by_proposal_id", (q) => q.eq("proposalId", args.proposalId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("proposedEconomicSignals", args);
    return args.proposalId;
  },
});

// --- Market Alert Preferences & Delivery Records ---
export const listMarketAlertPreferences = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("marketAlertPreferences").collect();
  },
});

export const upsertMarketAlertPreference = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("marketAlertPreferences")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .first();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("marketAlertPreferences", args);
    return args.userId;
  },
});

export const listAlertDeliveryRecords = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("alertDeliveryRecords").collect();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 150);
  },
});

export const createAlertDeliveryRecord = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("alertDeliveryRecords")
      .withIndex("by_delivery_id", (q) => q.eq("deliveryId", args.deliveryId))
      .first();
    if (!existing) await ctx.db.insert("alertDeliveryRecords", args);
    return args.deliveryId;
  },
});
