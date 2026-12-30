import { Request, Response, Router } from "express";
import { formatProviderErrorMessage } from "../server/aiProviders.js";
import {
  flushConvexWrites,
  getCurrentUserProfile,
  listNotifications,
  UserProfile,
} from "../server/journalStore.js";
import {
  addOrUpdateVerifiedEconomicEvent,
  dispatchMarketIntelligenceAlert,
  generateArticleAiImpact,
  getAdminMarketIntelligenceOverview,
  getUserMarketAlertPreferences,
  listMarketIntelligenceForUser,
  monitorReleasedEventSignals,
  publishAiEconomicAnalysis,
  refreshAllMarketIntelligence,
  reviewProposedEconomicSignal,
  runEconomicEventAiAnalysis,
  toggleNewsSourceEnabled,
  updateUserMarketAlertPreferences,
} from "../server/marketIntelligence.js";
import { canAccessPremiumContent, isStaffRole } from "../server/rbac.js";

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);

async function flushIfServerless() {
  if (IS_SERVERLESS) {
    await flushConvexWrites(4000);
  }
}

function requireAuth(_req: Request, res: Response): UserProfile | null {
  const user = getCurrentUserProfile();
  if (!user) {
    res.status(401).json({ detail: "Please sign in to continue." });
    return null;
  }
  return user;
}

function requireStaff(res: Response): UserProfile | null {
  const user = getCurrentUserProfile();
  if (!user) {
    res.status(401).json({ detail: "Please sign in to continue." });
    return null;
  }
  if (!isStaffRole(user.role)) {
    res.status(403).json({ detail: "DPX Staff or Admin privileges required." });
    return null;
  }
  return user;
}

export const marketIntelligenceRouter = Router();

// --- Student & Premium Market Intelligence Feed ---
marketIntelligenceRouter.get("/api/market-intelligence/overview", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;

    let snapshot = listMarketIntelligenceForUser(user);
    if (snapshot.articles.length === 0 && snapshot.calendarEvents.length === 0) {
      await Promise.race([
        refreshAllMarketIntelligence({ autoAnalyzeMajorReleases: false }),
        new Promise<void>((r) => setTimeout(r, 8500)),
      ]);
      snapshot = listMarketIntelligenceForUser(user);
      await flushIfServerless();
    }

    const recentEconomicAlerts = listNotifications(60).filter(
      (n) => n.kind === "economic_alert" || n.kind === "breaking_news"
    );

    res.json({
      ...snapshot,
      recentEconomicAlerts,
    });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

marketIntelligenceRouter.post("/api/market-intelligence/refresh", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    if (!canAccessPremiumContent(user) && !isStaffRole(user.role)) {
      res.status(403).json({
        detail: "Upgrade to DPX Premium to trigger live on-demand market news & calendar refreshes.",
        premiumRequired: true,
      });
      return;
    }
    const syncResult = await refreshAllMarketIntelligence({ autoAnalyzeMajorReleases: false });
    await flushIfServerless();
    const snapshot = listMarketIntelligenceForUser(user);
    const recentEconomicAlerts = listNotifications(60).filter(
      (n) => n.kind === "economic_alert" || n.kind === "breaking_news"
    );
    res.json({
      ...snapshot,
      recentEconomicAlerts,
      syncResult,
    });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

marketIntelligenceRouter.post("/api/market-intelligence/news/:id/impact", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    if (!canAccessPremiumContent(user) && !isStaffRole(user.role)) {
      res.status(403).json({
        detail: "DPX Premium is required to unlock AI market impact breakdowns.",
        premiumRequired: true,
      });
      return;
    }
    const article = await generateArticleAiImpact(String(req.params.id));
    await flushIfServerless();
    res.json({ article });
  } catch (err) {
    res.status(400).json({ detail: formatProviderErrorMessage(err) });
  }
});

marketIntelligenceRouter.post(
  "/api/market-intelligence/calendar/:eventId/analyze-live",
  async (req: Request, res: Response) => {
    try {
      const user = requireAuth(req, res);
      if (!user) return;
      if (!canAccessPremiumContent(user) && !isStaffRole(user.role)) {
        res.status(403).json({
          detail: "Upgrade to DPX Premium to run live fundamental + ICT/SMC event analysis.",
          premiumRequired: true,
        });
        return;
      }
      const body = req.body ?? {};
      const result = await runEconomicEventAiAnalysis({
        eventId: String(req.params.eventId),
        verifiedActual:
          isStaffRole(user.role) && typeof body.verifiedActual === "string"
            ? body.verifiedActual
            : undefined,
        revisedPrevious:
          isStaffRole(user.role) && typeof body.revisedPrevious === "string"
            ? body.revisedPrevious
            : undefined,
        triggerType: "manual_trigger",
        actingUser: user,
      });
      await flushIfServerless();
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ detail: formatProviderErrorMessage(err) });
    }
  }
);

marketIntelligenceRouter.get("/api/market-intelligence/preferences", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ preferences: getUserMarketAlertPreferences(user.id) });
});

marketIntelligenceRouter.put("/api/market-intelligence/preferences", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const preferences = updateUserMarketAlertPreferences(user.id, req.body ?? {});
    await flushIfServerless();
    res.json({ preferences });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- Admin Market Intelligence Control Centre ---
marketIntelligenceRouter.get("/api/admin/market-intelligence/overview", (_req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    res.json(getAdminMarketIntelligenceOverview(staff));
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

marketIntelligenceRouter.post("/api/admin/market-intelligence/sync", async (_req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const syncResult = await refreshAllMarketIntelligence({ autoAnalyzeMajorReleases: true });
    await flushIfServerless();
    res.json({
      syncResult,
      overview: getAdminMarketIntelligenceOverview(staff),
    });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

marketIntelligenceRouter.patch("/api/admin/market-intelligence/sources/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const source = toggleNewsSourceEnabled(String(req.params.id), Boolean(req.body?.enabled));
    await flushIfServerless();
    res.json({ source });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

marketIntelligenceRouter.post("/api/admin/market-intelligence/events", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const body = req.body ?? {};
    const event = addOrUpdateVerifiedEconomicEvent({
      id: typeof body.id === "string" ? body.id : undefined,
      title: String(body.title || ""),
      currency: String(body.currency || "USD"),
      impact: body.impact,
      scheduledAtUtc: String(body.scheduledAtUtc || new Date().toISOString()),
      previousValue: typeof body.previousValue === "string" ? body.previousValue : undefined,
      forecastValue: typeof body.forecastValue === "string" ? body.forecastValue : undefined,
      actualValue: typeof body.actualValue === "string" ? body.actualValue : undefined,
      sourceName: typeof body.sourceName === "string" ? body.sourceName : undefined,
      sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
    });
    await flushIfServerless();
    res.status(201).json({ event });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

marketIntelligenceRouter.post(
  "/api/admin/market-intelligence/events/:id/analyze",
  async (req: Request, res: Response) => {
    try {
      const staff = requireStaff(res);
      if (!staff) return;
      const body = req.body ?? {};
      const result = await runEconomicEventAiAnalysis({
        eventId: String(req.params.id),
        verifiedActual: typeof body.verifiedActual === "string" ? body.verifiedActual : undefined,
        revisedPrevious: typeof body.revisedPrevious === "string" ? body.revisedPrevious : undefined,
        sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
        triggerType: body.triggerType,
        actingUser: staff,
      });
      await flushIfServerless();
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ detail: formatProviderErrorMessage(err) });
    }
  }
);

marketIntelligenceRouter.post(
  "/api/admin/market-intelligence/monitor-released",
  async (_req: Request, res: Response) => {
    try {
      const staff = requireStaff(res);
      if (!staff) return;
      const monitorResult = await monitorReleasedEventSignals();
      await flushIfServerless();
      res.json({ monitorResult, overview: getAdminMarketIntelligenceOverview(staff) });
    } catch (err) {
      res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  }
);

marketIntelligenceRouter.post(
  "/api/admin/market-intelligence/analyses/:id/publish",
  async (req: Request, res: Response) => {
    try {
      const staff = requireStaff(res);
      if (!staff) return;
      const notifyPremium = req.body?.notifyPremium !== false;
      const result = publishAiEconomicAnalysis(staff, String(req.params.id), notifyPremium);
      await flushIfServerless();
      res.json(result);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  }
);

marketIntelligenceRouter.post(
  "/api/admin/market-intelligence/proposals/:id/review",
  async (req: Request, res: Response) => {
    try {
      const staff = requireStaff(res);
      if (!staff) return;
      const decision = req.body?.decision === "reject" ? "reject" : "approve";
      const tier = req.body?.tier === "free" ? "free" : "premium";
      const reviewNote = typeof req.body?.reviewNote === "string" ? req.body.reviewNote : undefined;
      const result = reviewProposedEconomicSignal({
        actingUser: staff,
        proposalId: String(req.params.id),
        decision,
        reviewNote,
        tier,
      });
      await flushIfServerless();
      res.json(result);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  }
);

marketIntelligenceRouter.post(
  "/api/admin/market-intelligence/alerts/broadcast",
  async (req: Request, res: Response) => {
    try {
      const staff = requireStaff(res);
      if (!staff) return;
      const body = req.body ?? {};
      const title = String(body.title || "").trim();
      const message = String(body.message || "").trim();
      if (!title || !message) {
        res.status(400).json({ detail: "Title and message are required." });
        return;
      }
      const delivery = dispatchMarketIntelligenceAlert({
        actingUserName: staff.displayName,
        triggerKind: String(body.triggerKind || "breaking_news"),
        kind: body.kind === "breaking_news" ? "breaking_news" : "economic_alert",
        title,
        message,
        symbol: String(body.symbol || "MACRO").toUpperCase(),
        timeframe: String(body.timeframe || "LIVE"),
        targetTier: body.targetTier === "all" ? "all" : "premium",
        targetTab: "market_intel",
      });
      await flushIfServerless();
      res.status(201).json({ delivery });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  }
);
