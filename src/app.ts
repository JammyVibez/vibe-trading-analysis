import "dotenv/config";
import crypto from "node:crypto";
import cors from "cors";
import express, { Express, NextFunction, Request, Response } from "express";

import { alphaRouter } from "./routes/alpha.js";
import { intelligenceRouter } from "./routes/intelligence.js";
import { marketIntelligenceRouter } from "./routes/marketIntelligence.js";
import { optionsRouter } from "./routes/options.js";
import { platformRouter } from "./routes/platform.js";
import { portfolioAndPaperRouter } from "./routes/portfolioAndPaper.js";
import { runsRouter } from "./routes/runs.js";
import { scalpingRouter } from "./routes/scalping.js";
import { sessionsRouter } from "./routes/sessions.js";
import { stubsRouter } from "./routes/stubs.js";
import { systemRouter } from "./routes/system.js";
import {
  buildRadarSnapshotFromReport,
  getRadarStatusForUser,
  inferSignalCategoryFromSymbol,
  runAutonomousAiMarketScanForUser,
} from "./server/aiAlertEngine.js";
import {
  formatProviderErrorMessage,
  listAiProvidersStatus,
  pingAiProvider,
} from "./server/aiProviders.js";
import {
  BacktestDirection,
  compareStrategiesOnLiveMarket,
  runLiveBacktest,
  StrategyId,
} from "./server/backtester.js";
import {
  applyBrokerFillsToWallet,
  BrokerType,
  getExchangeSyncStatus,
  parseBrokerTradesCsv,
  syncReadOnlyExchange,
} from "./server/brokerSync.js";
import { analyzeConfluence } from "./server/confluence.js";
import {
  distillMemoriesFromChatsAndJournal,
  recordTradeOutcomeMemory,
  runHybridChartAnalysis,
  runResearchChatTurn,
} from "./server/hybridAgent.js";
import {
  AnalysisMode,
  calculatePositionSize,
  runLiveIctAnalysis,
  runMultiTimeframeIctAnalysis,
} from "./server/ictEngine.js";
import {
  addJournalEntry,
  addMemory,
  AiProviderId,
  appendSessionTurn,
  changeUserPassword,
  clearNotifications,
  completeUserOnboarding,
  computeJournalStats,
  computeLiveReadiness,
  createAgentSession,
  decodeAiProviderRoutingCookieValue,
  deleteAgentSession,
  deleteAnalysisReport,
  deleteJournalEntry,
  deleteMemory,
  deleteNotification,
  encodeAiProviderRoutingCookieValue,
  exportFullState,
  flushConvexWrites,
  getAdminOverviewForAdmin,
  getAgentSession,
  getAlertPreferences,
  getAnalysisReport,
  getCurrentUserId,
  getCurrentUserProfile,
  getNotificationById,
  getStorageStatus,
  getWalletSummary,
  importFullState,
  initMemoryStore,
  issueEmailVerificationCode,
  JournalOutcome,
  listAgentSessions,
  listAnalysisReports,
  listJournalEntries,
  listMemories,
  listNotifications,
  loginOrRegisterGoogleUser,
  loginUser,
  logoutAuthToken,
  markAllNotificationsRead,
  markNotificationRead,
  MemoryCategory,
  parseAiProviderRoutingHeader,
  reconcileAiProviderRouting,
  recordWalletTradePnl,
  registerUser,
  renameAgentSession,
  requestPasswordReset,
  resetPasswordWithToken,
  runWithConvexWriteBatch,
  runWithUserContext,
  saveAnalysisReport,
  setUserRoleByAdmin,
  signOAuthState,
  subscribeUserNotifications,
  TradeNotification,
  updateAiProviderRoutingConfig,
  updateAlertPreferences,
  updateJournalEntry,
  updateNotificationById,
  updateUserProfile,
  updateWalletBalance,
  UserProfile,
  UserRole,
  verifyAuthToken,
  verifyOAuthState,
} from "./server/journalStore.js";
import { evaluateAlphaOnLiveMarket } from "./server/liveQuant.js";
import {
  fetchLiveMarketMicrostructure,
  fetchMarketOHLCV,
  getProviderSupportForSymbol,
  higherTimeframeOf,
  normalizeSymbol,
  PreferredExchange,
} from "./server/marketData.js";
import { AssetWatchlistCategory, scanMarketWatchlist } from "./server/marketScanner.js";
import { marketStreamManager } from "./server/marketStream.js";
import { checkAllOpenJournalSetups } from "./server/outcomeTracker.js";
import { initMarketIntelligenceStore } from "./server/marketIntelligence.js";
import {
  PublicationRestrictionError,
  createOrDraftAdminSignal,
  initPlatformStore,
} from "./server/platformStore.js";
import type { PublicationTrack } from "./server/analysisQualification.js";
import {
  ALL_USER_ROLES,
  canAccessPremiumContent,
  canAssignUserRoles,
  canUsePrivateAdminAi,
  isExecutiveAdminRole,
  isStaffRole,
} from "./server/rbac.js";
import {
  analyzeChartScreenshot,
  ChartPlatform,
  ScreenshotAnalysisMode,
} from "./server/screenshotAnalyzer.js";
import {
  DEFAULT_SIGNAL_EXECUTION_NOTE,
  buildDefaultBreakevenRule,
  isCryptoSignalCategory,
  resolveSignalCategory,
} from "./shared/cryptoSignalFormat.js";

const PORT = Number(process.env.PORT) || 3000;
const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);

const VALID_STRATEGIES = new Set<StrategyId>([
  "ema_crossover",
  "rsi_pullback",
  "atr_breakout",
  "trend_discount",
  "ict_fvg_sweep",
  "ict_ob_ote",
  "ict_combined",
]);
const VALID_OUTCOMES = new Set<JournalOutcome>([
  "OPEN",
  "WON",
  "LOST",
  "BREAKEVEN",
  "EXPIRED",
  "SAVED_BY_WAIT",
]);
const VALID_EXCHANGES = new Set<PreferredExchange>([
  "auto",
  "binance",
  "okx",
  "bybit",
  "coinbase",
  "gate",
  "oanda",
  "finnhub",
  "twelvedata",
  "tradingview",
]);

function parsePreferredExchange(raw: unknown): PreferredExchange {
  const clean = String(raw || "auto").trim().toLowerCase() as PreferredExchange;
  return VALID_EXCHANGES.has(clean) ? clean : "auto";
}

function mapApiError(err: unknown): { status: number; detail: string } {
  if (err instanceof PublicationRestrictionError) {
    return { status: err.statusCode, detail: err.message };
  }
  const rawMsg = err instanceof Error ? err.message : String(err);
  const cleanMsg = formatProviderErrorMessage(err);
  if (rawMsg.includes("No enabled AI provider") || rawMsg.includes("GEMINI_API_KEY is not configured")) {
    return { status: 503, detail: cleanMsg };
  }
  if (rawMsg.includes("All enabled AI providers are currently unavailable")) {
    const is429 = /\b429\b|rate|quota|TPM|RPM|cooldown/i.test(rawMsg);
    return { status: is429 ? 429 : 503, detail: cleanMsg };
  }
  if (rawMsg.includes("Please specify a symbol") || rawMsg.includes("Unsupported") || rawMsg.includes("Could not load")) {
    return { status: 400, detail: cleanMsg };
  }
  if (/\b503\b|UNAVAILABLE|high demand|overloaded/i.test(rawMsg)) {
    return {
      status: 503,
      detail: `${cleanMsg} (Add backup AI keys like OPENROUTER_API_KEY or GROQ_API_KEY in Settings > Secrets for automatic failover.)`,
    };
  }
  if (/\b429\b|RESOURCE_EXHAUSTED|quota|rate[ _-]?limit|cooldown/i.test(rawMsg)) {
    const statusInfo = listAiProvidersStatus();
    const activeFirst = statusInfo.providers.find(
      (p) => p.enabled && p.configured && (p.healthyKeyCount ?? 1) > 0
    ) || statusInfo.providers.find((p) => p.enabled && p.configured);
    const activeLabel = activeFirst ? `${activeFirst.label} (${activeFirst.selectedModel})` : "AI provider";
    return {
      status: 429,
      detail: `AI Quota / Rate Limit (429) on ${activeLabel}: ${cleanMsg} Wait for cooldown reset, add backup or multi-key secrets (e.g. GROQ_API_KEY / OPENROUTER_API_KEY / GEMINI_API_KEYS) in Settings > Secrets, or switch provider/model in AI Routing.`,
    };
  }
  if (/401|402|403|API_KEY_INVALID|PERMISSION_DENIED|API key/i.test(rawMsg)) {
    return {
      status: 502,
      detail: `AI provider auth/billing error: ${cleanMsg}. Verify your provider secret in Settings > Secrets.`,
    };
  }
  return { status: 500, detail: cleanMsg || "Unexpected server error" };
}

export function attachFinalErrorHandler(app: Express): void {
  app.use((err: Error & { status?: number; statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[DPX Trading Signals] Unhandled error:", err);
    const status = err.status || err.statusCode || 500;
    res.status(status).json({ detail: err.message || "Internal server error" });
  });
}

export async function createApiApp(options?: { attachErrorHandler?: boolean }): Promise<Express> {
  const memoryInitPromise = initMemoryStore()
    .then(() => initPlatformStore())
    .then(() => initMarketIntelligenceStore())
    .catch((err) => {
      console.warn("[Convex] Startup init warning:", err instanceof Error ? err.message : String(err));
    });
  let memoryInitSettled = false;
  void memoryInitPromise.finally(() => {
    memoryInitSettled = true;
  });

  const waitForInit = async () => {
    if (!memoryInitSettled) {
      await Promise.race([
        memoryInitPromise,
        new Promise<void>((resolve) => setTimeout(resolve, IS_SERVERLESS ? 3000 : 2000)),
      ]);
    }
  };

  const flushIfServerless = async () => {
    if (IS_SERVERLESS) {
      await flushConvexWrites(4000);
    }
  };

  const app = express();
  app.set("trust proxy", 1);

  app.use(cors({ origin: true, credentials: true }));
  app.use(
    express.json({
      limit: "36mb",
      verify: (req, _res, buf) => {
        if ((req as Request).originalUrl?.includes("/api/billing/paystack/webhook")) {
          (req as Request & { rawBody?: string }).rawBody = buf.toString("utf-8");
        }
      },
    })
  );

  // Ensure initial Convex load completes before /api/* or /auth/google/* handlers inspect users or sessions
  app.use(["/api", "/auth/google"], async (req: Request, _res: Response, next: NextFunction) => {
    if (req.baseUrl === "/api" && req.path === "/") {
      runWithConvexWriteBatch(() => next());
      return;
    }
    await waitForInit();
    // Reconcile non-secret AI routing preferences carried across serverless Lambdas via cookie or header
    const rawCookieHeader = typeof req.headers.cookie === "string" ? req.headers.cookie : "";
    if (rawCookieHeader) {
      const match = /(?:^|;\s*)dpx_ai_routing=([^;]+)/.exec(rawCookieHeader);
      if (match?.[1]) {
        try {
          const decoded = decodeAiProviderRoutingCookieValue(decodeURIComponent(match[1]));
          if (decoded) reconcileAiProviderRouting(decoded);
        } catch {
          // ignore malformed cookie
        }
      }
    }
    const rawRoutingHeader = req.headers["x-dpx-ai-routing"];
    if (typeof rawRoutingHeader === "string" && rawRoutingHeader.trim()) {
      const parsed = parseAiProviderRoutingHeader(rawRoutingHeader.trim());
      if (parsed) reconcileAiProviderRouting(parsed);
    }
    runWithConvexWriteBatch(() => next());
  });

  // Optional Bearer token guard only when VIBE_TRADING_API_KEY is configured
  app.use((req: Request, res: Response, next: NextFunction) => {
    const configuredKey = (process.env.VIBE_TRADING_API_KEY || "").trim();
    if (!configuredKey) {
      next();
      return;
    }
    const isFrontendOrHealth =
      req.path === "/" ||
      req.path === "/live" ||
      req.path === "/health" ||
      req.path === "/ready" ||
      req.path === "/api" ||
      !req.path.startsWith("/api/");
    if (isFrontendOrHealth) {
      next();
      return;
    }
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const a = Buffer.from(token);
    const b = Buffer.from(configuredKey);
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ detail: "Unauthorized" });
      return;
    }
    next();
  });

  // --- Per-User DPX Session Context & Auth Guard ---
  const PUBLIC_API_PREFIXES = [
    "/api/health",
    "/api/auth/register",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
    "/api/auth/google",
    "/api/billing/paystack/webhook",
    "/api/market-scan",
    "/api/market-data",
    "/api/connections",
  ];

  const getDpxSessionToken = (req: Request): string => {
    const header = req.headers["x-dpx-session"];
    if (typeof header === "string" && header.trim()) return header.trim();
    const authHeader = req.headers.authorization || "";
    if (authHeader.startsWith("Bearer tok_")) {
      return authHeader.slice(7).trim();
    }
    if (
      (req.path === "/notifications/stream" ||
        req.path === "/platform/stream" ||
        req.path === "/scalping/stream") &&
      typeof req.query.token === "string" &&
      req.query.token.trim()
    ) {
      return req.query.token.trim();
    }
    return "";
  };

  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    const rawToken = getDpxSessionToken(req);
    const user: UserProfile | null = rawToken ? verifyAuthToken(rawToken) : null;
    if (user) {
      runWithUserContext(user.id, () => next());
      return;
    }
    const fullPath = `/api${req.path}`;
    const isPublic =
      fullPath === "/api" ||
      (req.method === "GET" && fullPath.startsWith("/api/media/")) ||
      PUBLIC_API_PREFIXES.some((prefix) => fullPath === prefix || fullPath.startsWith(`${prefix}/`));
    if (isPublic) {
      next();
      return;
    }
    res.status(401).json({ detail: "Please sign in to access your DPX Trading Signals workspace." });
  });

  // Strict RBAC guard isolating Admin Private AI Signal Generator from students
  const PRIVATE_ADMIN_AI_PREFIXES = [
    "/api/agent-sessions",
    "/api/hybrid",
    "/api/ict/analyze",
    "/api/ict/mtf",
    "/api/screenshot/analyze",
    "/api/reports",
    "/api/memories",
    "/api/notifications/scan-now",
  ];
  app.use(PRIVATE_ADMIN_AI_PREFIXES, (req: Request, res: Response, next: NextFunction) => {
    if (req.baseUrl === "/api/reports" && req.path === "/content") {
      next();
      return;
    }
    const user = getCurrentUserProfile();
    if (!user || !canUsePrivateAdminAi(user.role)) {
      res.status(403).json({
        detail: "Private AI Signal Studio is restricted to DPX Administrators. Use DPX AI Assistant for educational Q&A.",
      });
      return;
    }
    next();
  });

  // Strict Premium membership guard for Backtest Lab, Paper Journal & Portfolio, and DPX AI Tutor
  const PREMIUM_FEATURE_PREFIXES = [
    "/api/backtest",
    "/api/journal",
    "/api/broker",
    "/api/wallet",
    "/api/portfolio",
    "/api/paper-accounts",
    "/api/paper-trade",
    "/api/student-ai",
  ];
  app.use(PREMIUM_FEATURE_PREFIXES, (_req: Request, res: Response, next: NextFunction) => {
    const user = getCurrentUserProfile();
    if (!user) {
      res.status(401).json({ detail: "Please sign in to continue." });
      return;
    }
    if (
      !canAccessPremiumContent({
        role: user.role,
        membershipTier: user.membershipTier,
        premiumExpiresAt: user.premiumExpiresAt,
      })
    ) {
      res.status(403).json({
        detail: "DPX Premium membership is required to access Backtest Lab, Paper Journal, and DPX AI.",
        premiumRequired: true,
      });
      return;
    }
    next();
  });

  // --- Auth, Onboarding & Profile ---
  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const { user, token } = registerUser({
        email: String(body.email || ""),
        password: String(body.password || ""),
        displayName: String(body.displayName || ""),
        experienceLevel: body.experienceLevel,
        learningInterests: Array.isArray(body.learningInterests) ? body.learningInterests : undefined,
        learningGoals: Array.isArray(body.learningGoals) ? body.learningGoals : undefined,
        riskDisclosureAccepted: Boolean(body.riskDisclosureAccepted),
      });
      let verification: Awaited<ReturnType<typeof issueEmailVerificationCode>> | null = null;
      if (!user.emailVerified) {
        verification = await issueEmailVerificationCode(user.id).catch(() => null);
      }
      const out = runWithUserContext(user.id, () => ({
        user,
        token,
        verification,
        wallet: getWalletSummary(),
        liveReadiness: computeLiveReadiness(),
      }));
      await flushIfServerless();
      res.status(201).json(out);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const { user, token } = loginUser({
        email: String(body.email || ""),
        password: String(body.password || ""),
      });
      const out = runWithUserContext(user.id, () => ({
        user,
        token,
        wallet: getWalletSummary(),
        liveReadiness: computeLiveReadiness(),
      }));
      await flushIfServerless();
      res.json(out);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = /suspended|banned/i.test(msg) ? 403 : 401;
      res.status(status).json({ detail: msg });
    }
  });

  app.post("/api/auth/logout", async (req: Request, res: Response) => {
    try {
      const token = getDpxSessionToken(req);
      if (token) logoutAuthToken(token);
      await flushIfServerless();
      res.json({ ok: true });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.get("/api/auth/me", (_req: Request, res: Response) => {
    const user = getCurrentUserProfile();
    if (!user) {
      res.status(401).json({ detail: "Session expired" });
      return;
    }
    res.json({
      user,
      wallet: getWalletSummary(),
      liveReadiness: computeLiveReadiness(),
    });
  });

  app.post("/api/auth/onboarding", async (req: Request, res: Response) => {
    try {
      const user = getCurrentUserProfile();
      if (!user) {
        res.status(401).json({ detail: "Authentication required" });
        return;
      }
      const body = req.body ?? {};
      const rawCap = Number(body.startingCapitalUsd);
      const startingCapitalUsd = Number.isFinite(rawCap) && rawCap >= 15 ? rawCap : 100;
      const result = completeUserOnboarding(user.id, {
        displayName: typeof body.displayName === "string" ? body.displayName : undefined,
        handle: typeof body.handle === "string" ? body.handle : undefined,
        bio: typeof body.bio === "string" ? body.bio : undefined,
        avatarColor: typeof body.avatarColor === "string" ? body.avatarColor : undefined,
        avatarUrl: typeof body.avatarUrl === "string" ? body.avatarUrl : undefined,
        experienceLevel: body.experienceLevel,
        tradingStyle: body.tradingStyle,
        preferredMarkets: Array.isArray(body.preferredMarkets) ? body.preferredMarkets : undefined,
        learningInterests: Array.isArray(body.learningInterests) ? body.learningInterests : undefined,
        learningGoals: Array.isArray(body.learningGoals) ? body.learningGoals : undefined,
        riskDisclosureAccepted: Boolean(body.riskDisclosureAccepted),
        preferredPlatform: body.preferredPlatform,
        preferredAnalysisMode: body.preferredAnalysisMode,
        defaultRiskPct: Number.isFinite(Number(body.defaultRiskPct)) ? Number(body.defaultRiskPct) : undefined,
        startingCapitalUsd,
        accountCurrency: typeof body.accountCurrency === "string" ? body.accountCurrency : "USD",
      });
      await flushIfServerless();
      res.json({
        user: result.user,
        wallet: result.wallet,
        token: result.token,
        liveReadiness: runWithUserContext(user.id, () => computeLiveReadiness()),
      });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch("/api/profile", async (req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current) {
        res.status(401).json({ detail: "Authentication required" });
        return;
      }
      const user = updateUserProfile(current.id, req.body ?? {});
      await flushIfServerless();
      res.json({ user });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/profile/password", async (req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current) {
        res.status(401).json({ detail: "Authentication required" });
        return;
      }
      const body = req.body ?? {};
      const updatedUser = changeUserPassword(
        current.id,
        String(body.currentPassword || ""),
        String(body.newPassword || "")
      );
      await flushIfServerless();
      res.json({ updated: true, user: updatedUser });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- Admin Governance (6-Role RBAC) ---
  app.get("/api/admin/overview", (_req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current) {
        res.status(401).json({ detail: "Authentication required" });
        return;
      }
      if (!isStaffRole(current.role)) {
        res.status(403).json({ detail: "Staff or Admin privileges required." });
        return;
      }
      const overview = getAdminOverviewForAdmin(current.id);
      res.json(overview);
    } catch (err) {
      res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch("/api/admin/users/:id/role", async (req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current) {
        res.status(401).json({ detail: "Authentication required" });
        return;
      }
      if (!canAssignUserRoles(current.role)) {
        res.status(403).json({
          detail: "Senior Admin (Super Admin / CEO) privileges required to assign or change user roles.",
        });
        return;
      }
      const targetUserId = String(req.params.id || "").trim();
      const rawRole = String(req.body?.role || "").trim().toLowerCase() as UserRole;
      if (!targetUserId || !ALL_USER_ROLES.includes(rawRole)) {
        res.status(400).json({
          detail: `Valid target user id and role (${ALL_USER_ROLES.join(", ")}) are required.`,
        });
        return;
      }
      const result = setUserRoleByAdmin(current.id, targetUserId, rawRole, {
        teamTitle: typeof req.body?.teamTitle === "string" ? req.body.teamTitle : undefined,
        teamAvailability: req.body?.teamAvailability,
        teamBio: typeof req.body?.teamBio === "string" ? req.body.teamBio : undefined,
      });
      await flushIfServerless();
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(msg.includes("privileges") ? 403 : 400).json({ detail: msg });
    }
  });

  // --- Google OAuth 2.0 (Popup & Mobile Same-Tab Fallback for Preview & Vercel) ---
  const resolveGoogleOrigin = (req: Request, requestedOrigin?: string): string => {
    const clean = (val: string) => val.trim().replace(/\/+$/, "");
    if (requestedOrigin) {
      try {
        const u = new URL(requestedOrigin);
        const hostOk =
          u.hostname === "localhost" ||
          u.hostname === "127.0.0.1" ||
          u.hostname.endsWith(".run.app") ||
          u.hostname.endsWith(".vercel.app") ||
          (process.env.APP_URL && clean(process.env.APP_URL).startsWith(u.origin));
        if (hostOk && (u.protocol === "https:" || u.protocol === "http:")) {
          return u.origin;
        }
      } catch {
        // fallback below
      }
    }
    if (process.env.APP_URL && process.env.APP_URL.trim()) {
      return clean(process.env.APP_URL);
    }
    const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
    const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host") || `localhost:${PORT}`;
    return `${proto}://${host}`;
  };

  const getGoogleOAuthConfig = () => {
    const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
    const missingEnvVars: string[] = [];
    if (!clientId) missingEnvVars.push("GOOGLE_CLIENT_ID");
    if (!clientSecret) missingEnvVars.push("GOOGLE_CLIENT_SECRET");
    return {
      clientId,
      clientSecret,
      configured: Boolean(clientId && clientSecret),
      missingEnvVars,
    };
  };

  app.post("/api/auth/forgot-password", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const origin = resolveGoogleOrigin(
        req,
        typeof body.origin === "string" ? body.origin : req.get("origin")
      );
      const result = await requestPasswordReset({
        email: String(body.email || ""),
        origin,
      });
      await flushIfServerless();
      res.json(result);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/auth/reset-password", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const result = resetPasswordWithToken({
        token: String(body.token || ""),
        newPassword: String(body.newPassword || ""),
      });
      await flushIfServerless();
      res.json(result);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/auth/google/status", (req: Request, res: Response) => {
    const cfg = getGoogleOAuthConfig();
    const requestedOrigin = typeof req.query.origin === "string" ? req.query.origin : undefined;
    const origin = resolveGoogleOrigin(req, requestedOrigin);
    const primaryCallback = `${origin}/auth/google/callback`;
    const vercelCallback = "https://dpx-trading-signals.vercel.app/auth/google/callback";
    const redirectUris = Array.from(new Set([primaryCallback, vercelCallback]));
    res.json({
      configured: cfg.configured,
      missingEnvVars: cfg.missingEnvVars,
      callbackUrl: primaryCallback,
      redirectUris,
      hasResendEmail: Boolean((process.env.RESEND_API_KEY || "").trim()),
    });
  });

  app.get("/api/auth/google/url", (req: Request, res: Response) => {
    const cfg = getGoogleOAuthConfig();
    const requestedOrigin = typeof req.query.origin === "string" ? req.query.origin : undefined;
    const origin = resolveGoogleOrigin(req, requestedOrigin);
    const redirectUri = `${origin}/auth/google/callback`;

    if (!cfg.configured) {
      res.status(503).json({
        detail: `Google Sign-In requires ${cfg.missingEnvVars.join(" and ")} in Secrets. Add Authorized Redirect URI: ${redirectUri}`,
        callbackUrl: redirectUri,
        missingEnvVars: cfg.missingEnvVars,
      });
      return;
    }

    const mode = req.query.mode === "register" ? "register" : "login";
    const state = signOAuthState({ mode, redirectUri, returnOrigin: origin });
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "online",
      prompt: "select_account",
      state,
    });

    res.json({
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      callbackUrl: redirectUri,
    });
  });

  const renderGoogleOAuthPopupHtml = (
    message: Record<string, unknown>,
    title: string,
    returnOrigin: string
  ) => {
    const safeJson = JSON.stringify(message).replace(/</g, "\\u003c");
    const safeOrigin = JSON.stringify(returnOrigin).replace(/</g, "\\u003c");
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <style>
      body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#000;color:#f5f5f5;display:flex;align-items:center;justify-content:center;min-height:100dvh;text-align:center;padding:24px;box-sizing:border-box}
      .box{max-width:360px;width:100%;border:1px solid #262626;border-radius:12px;padding:24px;background:#0a0a0a}
      .ok{color:#10b981;font-weight:600;font-size:15px}
      .sub{color:#a3a3a3;font-size:13px;margin-top:8px;line-height:1.5}
      .btn{display:inline-block;margin-top:16px;padding:10px 16px;border-radius:8px;background:#10b981;color:#000;font-weight:600;font-size:13px;text-decoration:none}
    </style>
  </head>
  <body>
    <div class="box">
      <div class="ok">${title}</div>
      <div class="sub">Returning you to DPX Trading Signals...</div>
      <a id="dpx-return-link" class="btn" href="#">Continue to Workspace</a>
    </div>
    <script>
      (function(){
        var data = ${safeJson};
        var targetOrigin = ${safeOrigin};
        var hashUrl = targetOrigin + "/#dpx_oauth=" + encodeURIComponent(JSON.stringify(data));
        var link = document.getElementById("dpx-return-link");
        if (link) link.setAttribute("href", hashUrl);

        var sentToOpener = false;
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(data, "*");
            sentToOpener = true;
          }
        } catch (e) {}

        if (sentToOpener) {
          setTimeout(function(){ window.close(); }, 300);
          setTimeout(function(){ window.location.replace(hashUrl); }, 1800);
        } else {
          window.location.replace(hashUrl);
        }
      })();
    </script>
  </body>
</html>`;
  };

  app.get(["/auth/google/callback", "/auth/google/callback/"], async (req: Request, res: Response) => {
    const fallbackOrigin = resolveGoogleOrigin(req);
    const errParam = typeof req.query.error === "string" ? req.query.error : "";
    if (errParam) {
      res
        .status(400)
        .type("html")
        .send(
          renderGoogleOAuthPopupHtml(
            { type: "DPX_GOOGLE_AUTH_ERROR", error: `Google sign-in cancelled or denied (${errParam}).` },
            "Google Sign-In Cancelled",
            fallbackOrigin
          )
        );
      return;
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const stateRaw = typeof req.query.state === "string" ? req.query.state : "";
    const parsedState = stateRaw
      ? verifyOAuthState<{ mode?: string; redirectUri?: string; returnOrigin?: string }>(stateRaw)
      : null;
    const safeReturnOrigin = resolveGoogleOrigin(req, parsedState?.returnOrigin);

    if (!code || !parsedState?.redirectUri) {
      res
        .status(400)
        .type("html")
        .send(
          renderGoogleOAuthPopupHtml(
            { type: "DPX_GOOGLE_AUTH_ERROR", error: "Invalid or expired Google OAuth state. Please try again." },
            "Authentication Expired",
            safeReturnOrigin
          )
        );
      return;
    }

    const cfg = getGoogleOAuthConfig();
    if (!cfg.configured) {
      res
        .status(503)
        .type("html")
        .send(
          renderGoogleOAuthPopupHtml(
            { type: "DPX_GOOGLE_AUTH_ERROR", error: "Google OAuth credentials are not configured on the server." },
            "Google OAuth Not Configured",
            safeReturnOrigin
          )
        );
      return;
    }

    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: parsedState.redirectUri,
          grant_type: "authorization_code",
        }).toString(),
      });
      const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenRes.ok || !tokenJson.access_token) {
        throw new Error(tokenJson.error_description || tokenJson.error || "Google token exchange failed.");
      }

      const infoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const userInfo = (await infoRes.json().catch(() => ({}))) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };
      if (!infoRes.ok || !userInfo.sub || !userInfo.email) {
        throw new Error("Could not retrieve verified profile details from Google.");
      }
      if (userInfo.email_verified === false) {
        throw new Error("Please verify your email address with Google before signing in.");
      }

      const { user, token } = loginOrRegisterGoogleUser({
        email: userInfo.email,
        displayName: userInfo.name || userInfo.email.split("@")[0] || "DPX Trader",
        googleSub: userInfo.sub,
        avatarUrl: userInfo.picture,
      });

      const payload = runWithUserContext(user.id, () => ({
        user,
        token,
        wallet: getWalletSummary(),
        liveReadiness: computeLiveReadiness(),
      }));

      await flushIfServerless();

      res
        .status(200)
        .type("html")
        .send(
          renderGoogleOAuthPopupHtml(
            { type: "DPX_GOOGLE_AUTH_SUCCESS", payload },
            "Signed in with Google",
            safeReturnOrigin
          )
        );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res
        .status(/suspended|banned/i.test(msg) ? 403 : 400)
        .type("html")
        .send(
          renderGoogleOAuthPopupHtml(
            { type: "DPX_GOOGLE_AUTH_ERROR", error: msg },
            /suspended|banned/i.test(msg) ? "Account Suspended" : "Google Sign-In Failed",
            safeReturnOrigin
          )
        );
    }
  });

  // --- Hybrid Analyst Sessions (Per-User) ---
  app.get("/api/agent-sessions", (_req: Request, res: Response) => {
    res.json({ sessions: listAgentSessions() });
  });

  app.post("/api/agent-sessions", async (req: Request, res: Response) => {
    try {
      const title = typeof req.body?.title === "string" ? req.body.title : undefined;
      const session = createAgentSession(title);
      await flushIfServerless();
      res.status(201).json({ session });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.get("/api/agent-sessions/:id", (req: Request, res: Response) => {
    const session = getAgentSession(String(req.params.id));
    if (!session) {
      res.status(404).json({ detail: "Session not found" });
      return;
    }
    res.json({ session });
  });

  app.patch("/api/agent-sessions/:id", async (req: Request, res: Response) => {
    try {
      const title = typeof req.body?.title === "string" ? req.body.title : "";
      const updated = renameAgentSession(String(req.params.id), title);
      if (!updated) {
        res.status(404).json({ detail: "Session not found" });
        return;
      }
      await flushIfServerless();
      res.json({ session: updated });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.delete("/api/agent-sessions/:id", async (req: Request, res: Response) => {
    try {
      const ok = deleteAgentSession(String(req.params.id));
      if (!ok) {
        res.status(404).json({ detail: "Session not found" });
        return;
      }
      await flushIfServerless();
      res.json({ deleted: true, sessions: listAgentSessions() });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Hybrid Chart + Quant Analysis ---
  app.post("/api/hybrid/analyze", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : undefined;
      const imageMimeType = typeof body.imageMimeType === "string" ? body.imageMimeType.trim() : undefined;
      const symbolInput = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframeInput = typeof body.timeframe === "string" ? body.timeframe.trim() : "";
      const userMessage = typeof body.message === "string" ? body.message.trim() : "";
      const liveBalance = getWalletSummary().balance;
      const accountBalance =
        liveBalance > 0 ? liveBalance : Number(body.accountBalance) > 0 ? Number(body.accountBalance) : 10000;
      const requestedSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";

      if (!imageBase64 && !symbolInput) {
        res.status(400).json({
          detail: "Provide a TradingView screenshot or enter a ticker symbol (e.g., BTCUSDT, AAPL, EURUSD).",
        });
        return;
      }

      const activeSession =
        (requestedSessionId ? getAgentSession(requestedSessionId) : undefined) ||
        listAgentSessions()[0] ||
        createAgentSession();

      const result = await runHybridChartAnalysis({
        imageBase64,
        imageMimeType: imageMimeType || "image/png",
        symbolInput,
        timeframeInput,
        userMessage,
        accountBalance,
        sessionId: activeSession.id,
      });

      const promptLabel =
        userMessage ||
        `${symbolInput || result.vision?.detectedSymbol || "Uploaded chart"} ${timeframeInput || result.vision?.detectedTimeframe || ""}`.trim();

      const rawDataUrl =
        imageBase64 && imageMimeType
          ? imageBase64.startsWith("data:")
            ? imageBase64
            : `data:${imageMimeType};base64,${imageBase64}`
          : undefined;
      const boundedThumb = rawDataUrl && rawDataUrl.length <= 450_000 ? rawDataUrl : undefined;

      appendSessionTurn(
        activeSession.id,
        {
          id: `turn_${crypto.randomUUID().slice(0, 8)}`,
          role: "user",
          content: promptLabel || "Chart screenshot analysis",
          createdAt: new Date().toISOString(),
          hasImage: Boolean(imageBase64),
          imageDataUrl: boundedThumb,
        },
        result.brief.symbolAndTimeframe
      );

      const updatedSession = appendSessionTurn(activeSession.id, {
        id: `turn_${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        content: result.brief.summary,
        createdAt: new Date().toISOString(),
        brief: result.brief,
        quant: result.quant ?? undefined,
        htfQuant: result.htfQuant ?? undefined,
        annotatedChart: result.annotatedChart ?? null,
        toolsUsed: result.toolsUsed,
        providerMeta: result.providerMeta,
      });

      await flushIfServerless();
      res.json({
        session: updatedSession,
        ...result,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Multi-turn Research Follow-Up Chat ---
  app.post("/api/hybrid/chat", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message) {
        res.status(400).json({ detail: "Message is required" });
        return;
      }
      const requestedSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const session =
        (requestedSessionId ? getAgentSession(requestedSessionId) : undefined) ||
        listAgentSessions()[0] ||
        createAgentSession("Research Chat");

      const latestAssistantWithContext = [...session.turns]
        .reverse()
        .find((t) => t.role === "assistant" && (t.brief || t.quant));

      const history = session.turns.map((t) => ({
        role: t.role,
        content: t.content,
      }));

      const liveBalance = getWalletSummary().balance;
      const accountBalance =
        liveBalance > 0 ? liveBalance : Number(body.accountBalance) > 0 ? Number(body.accountBalance) : 10000;
      const chatResult = await runResearchChatTurn({
        message,
        history,
        accountBalance,
        sessionId: session.id,
        latestContext: latestAssistantWithContext
          ? {
              brief: latestAssistantWithContext.brief,
              quant: latestAssistantWithContext.quant,
              htfQuant: latestAssistantWithContext.htfQuant,
            }
          : undefined,
      });

      appendSessionTurn(
        session.id,
        {
          id: `turn_${crypto.randomUUID().slice(0, 8)}`,
          role: "user",
          content: message,
          createdAt: new Date().toISOString(),
        },
        message.slice(0, 42)
      );

      const updatedSession = appendSessionTurn(session.id, {
        id: `turn_${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        content: chatResult.reply,
        createdAt: new Date().toISOString(),
        brief: chatResult.brief,
        quant: chatResult.quant,
        htfQuant: chatResult.htfQuant,
        annotatedChart: chatResult.annotatedChart ?? null,
        ictReport: chatResult.ictReport ?? null,
        scanResults: chatResult.scanResults,
        backtest: chatResult.backtest,
        sources: chatResult.sources,
        walletUpdate: chatResult.walletUpdate,
        toolsUsed: chatResult.toolsUsed,
        providerMeta: chatResult.providerMeta,
      });

      await flushIfServerless();
      res.json({
        session: updatedSession,
        reply: chatResult.reply,
        brief: chatResult.brief ?? null,
        fetchedQuant: chatResult.quant ?? null,
        annotatedChart: chatResult.annotatedChart ?? null,
        ictReport: chatResult.ictReport ?? null,
        scanResults: chatResult.scanResults ?? null,
        backtest: chatResult.backtest ?? null,
        sources: chatResult.sources ?? [],
        walletUpdate: chatResult.walletUpdate ?? null,
        wallet: chatResult.wallet,
        liveReadiness: chatResult.liveReadiness,
        toolsUsed: chatResult.toolsUsed,
        providerMeta: chatResult.providerMeta ?? null,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Live Watchlist Scanner (Bullish/Bearish Crypto, Stocks, Forex) ---
  app.get("/api/market-scan", async (req: Request, res: Response) => {
    try {
      const rawCat = String(req.query.category || "crypto").toLowerCase();
      const category = (["crypto", "stocks", "forex", "all"].includes(rawCat)
        ? rawCat
        : "crypto") as AssetWatchlistCategory;
      const timeframe = String(req.query.timeframe || (category === "stocks" ? "1d" : "4h")).trim();
      const scan = await scanMarketWatchlist(category, timeframe);
      res.json(scan);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Live Market Data + Confluence ---
  app.get("/api/market-data", async (req: Request, res: Response) => {
    try {
      const symbol = String(req.query.symbol || "").trim();
      const timeframe = String(req.query.timeframe || "4h").trim();
      const includeHtf = String(req.query.includeHtf || "false") === "true";
      const exchange = parsePreferredExchange(req.query.exchange);

      if (!symbol) {
        res.status(400).json({ detail: "symbol query parameter is required" });
        return;
      }

      const market = await fetchMarketOHLCV(symbol, timeframe, 240, exchange);
      const quant = analyzeConfluence({
        symbol: market.instrument.display,
        timeframe: market.timeframe,
        source: market.source,
        bars: market.bars,
      });

      let htfQuant = null;
      if (includeHtf) {
        try {
          const htfMarket = await fetchMarketOHLCV(symbol, higherTimeframeOf(market.timeframe), 200, exchange);
          htfQuant = analyzeConfluence({
            symbol: htfMarket.instrument.display,
            timeframe: htfMarket.timeframe,
            source: htfMarket.source,
            bars: htfMarket.bars,
          });
        } catch {
          htfQuant = null;
        }
      }

      res.json({ quant, htfQuant, feedStatus: market.feedStatus });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Centralized Market Data Capabilities, Microstructure & Real-Time SSE Stream ---
  app.get("/api/market-data/providers", (req: Request, res: Response) => {
    const symbol = String(req.query.symbol || "BTCUSDT").trim();
    res.json(getProviderSupportForSymbol(symbol));
  });

  app.get("/api/market-data/microstructure", async (req: Request, res: Response) => {
    try {
      const symbol = String(req.query.symbol || "").trim();
      const exchange = parsePreferredExchange(req.query.exchange);
      if (!symbol) {
        res.status(400).json({ detail: "symbol query parameter is required" });
        return;
      }
      const snapshot = await fetchLiveMarketMicrostructure(symbol, exchange);
      res.json(snapshot);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.get("/api/market-data/stream", (req: Request, res: Response) => {
    const symbol = String(req.query.symbol || "BTCUSDT").trim();
    const timeframe = String(req.query.timeframe || "4h").trim();
    const exchange = parsePreferredExchange(req.query.exchange);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const unsubscribe = marketStreamManager.subscribe(symbol, timeframe, exchange, (evt) => {
      try {
        res.write(`data: ${JSON.stringify(evt)}\n\n`);
      } catch {
        // ignore closed socket
      }
    });

    const keepAlive = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
      } catch {
        // ignore
      }
    }, 20_000);

    req.on("close", () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // --- Live Alpha Factor Evaluation ---
  app.post("/api/alpha/evaluate", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const alphaId = typeof body.alphaId === "string" ? body.alphaId.trim() : "alpha_001";
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "1d";
      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }
      const evaluation = await evaluateAlphaOnLiveMarket({ alphaId, symbol, timeframe });
      res.json(evaluation);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Live Historical Backtest Runner ---
  app.post("/api/backtest/run", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "1d";
      const strategy = (typeof body.strategy === "string" ? body.strategy.trim() : "ema_crossover") as StrategyId;
      const initialCapital = Number(body.initialCapital) > 0 ? Number(body.initialCapital) : 10000;
      const direction = (["both", "long", "short"].includes(String(body.direction))
        ? String(body.direction)
        : "both") as BacktestDirection;
      const bars = Number(body.bars) > 0 ? Number(body.bars) : 750;
      const stopLossAtrMult =
        body.stopLossAtrMult !== undefined && Number.isFinite(Number(body.stopLossAtrMult))
          ? Math.max(0, Number(body.stopLossAtrMult))
          : 1.5;
      const takeProfitRR =
        body.takeProfitRR !== undefined && Number.isFinite(Number(body.takeProfitRR))
          ? Math.max(0, Number(body.takeProfitRR))
          : 2.0;
      const slippageBps =
        body.slippageBps !== undefined && Number.isFinite(Number(body.slippageBps))
          ? Math.max(0, Math.min(200, Number(body.slippageBps)))
          : 5;

      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }
      if (!VALID_STRATEGIES.has(strategy)) {
        res.status(400).json({ detail: "Unsupported strategy" });
        return;
      }

      const result = await runLiveBacktest({
        symbol,
        timeframe,
        strategy,
        initialCapital,
        direction,
        bars,
        stopLossAtrMult,
        takeProfitRR,
        slippageBps,
      });
      res.json(result);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/backtest/compare", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "4h";
      const initialCapital = Number(body.initialCapital) > 0 ? Number(body.initialCapital) : 10000;
      const direction = (["both", "long", "short"].includes(String(body.direction))
        ? String(body.direction)
        : "both") as BacktestDirection;
      const bars = Number(body.bars) > 0 ? Number(body.bars) : 750;
      const stopLossAtrMult =
        body.stopLossAtrMult !== undefined && Number.isFinite(Number(body.stopLossAtrMult))
          ? Math.max(0, Number(body.stopLossAtrMult))
          : 1.5;
      const takeProfitRR =
        body.takeProfitRR !== undefined && Number.isFinite(Number(body.takeProfitRR))
          ? Math.max(0, Number(body.takeProfitRR))
          : 2.0;
      const slippageBps =
        body.slippageBps !== undefined && Number.isFinite(Number(body.slippageBps))
          ? Math.max(0, Math.min(200, Number(body.slippageBps)))
          : 5;

      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }

      const comparison = await compareStrategiesOnLiveMarket({
        symbol,
        timeframe,
        initialCapital,
        direction,
        bars,
        stopLossAtrMult,
        takeProfitRR,
        slippageBps,
      });
      res.json(comparison);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- ICT Analysis Engine, Multi-Timeframe, Position Sizer, Screenshot Analyzer & Reports ---
  app.post("/api/ict/analyze", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "4h";
      const exchange = parsePreferredExchange(body.exchange);
      const userProfile = getCurrentUserProfile();
      const liveBalance = getWalletSummary().balance;
      const accountBalance =
        Number(body.accountBalance) > 0
          ? Number(body.accountBalance)
          : liveBalance > 0
            ? liveBalance
            : 100;
      const riskPct =
        Number(body.riskPct) > 0 && Number(body.riskPct) <= 10
          ? Number(body.riskPct)
          : (userProfile?.defaultRiskPct ?? 1.0);
      const accountCurrency =
        typeof body.accountCurrency === "string" && body.accountCurrency.trim()
          ? body.accountCurrency.trim().toUpperCase().slice(0, 6)
          : "USD";

      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }

      const rawMode = String(body.analysisMode || "ict_smc").toLowerCase();
      const analysisMode = (
        ["ict_only", "smc_only", "ict_smc", "existing", "all_combined"].includes(rawMode)
          ? rawMode
          : "ict_smc"
      ) as AnalysisMode;

      const report = await runLiveIctAnalysis({
        symbol,
        timeframe,
        exchange,
        accountBalance,
        riskPct,
        accountCurrency,
        includeSmt: body.includeSmt !== false,
        analysisMode,
      });

      if (body.saveReport !== false) {
        saveAnalysisReport({
          kind: "ict_market",
          symbol: report.symbol,
          timeframe: report.timeframe,
          analysisMode: analysisMode === "existing" ? "traditional" : analysisMode === "ict_only" ? "ict" : "combined",
          direction: report.setup.marketDirection,
          action: report.setup.action,
          confidenceScore: report.setup.confidenceScore,
          summary: `${report.setup.action} · ${report.setup.setupType} · HTF ${report.htfBias}`,
          payload: {
            ...report,
            bars: report.bars.slice(-60),
          },
        });
        await flushIfServerless();
      }

      res.json(report);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/ict/mtf", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframes = Array.isArray(body.timeframes)
        ? body.timeframes.filter((t: unknown): t is string => typeof t === "string" && t.trim().length > 0)
        : undefined;
      const exchange = parsePreferredExchange(body.exchange);
      const userProfile = getCurrentUserProfile();
      const liveBalance = getWalletSummary().balance;
      const accountBalance =
        Number(body.accountBalance) > 0
          ? Number(body.accountBalance)
          : liveBalance > 0
            ? liveBalance
            : 100;
      const riskPct =
        Number(body.riskPct) > 0 && Number(body.riskPct) <= 10
          ? Number(body.riskPct)
          : (userProfile?.defaultRiskPct ?? 1.0);
      const accountCurrency =
        typeof body.accountCurrency === "string" && body.accountCurrency.trim()
          ? body.accountCurrency.trim().toUpperCase().slice(0, 6)
          : "USD";

      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }

      const result = await runMultiTimeframeIctAnalysis({
        symbol,
        timeframes,
        exchange,
        accountBalance,
        riskPct,
        accountCurrency,
      });
      res.json(result);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/ict/position-size", (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const entryPrice = Number(body.entryPrice);
      const stopLoss = Number(body.stopLoss);
      const accountBalance = Number(body.accountBalance) > 0 ? Number(body.accountBalance) : 10000;
      const riskPct =
        Number(body.riskPct) > 0 && Number(body.riskPct) <= 20 ? Number(body.riskPct) : 1.0;
      const accountCurrency =
        typeof body.accountCurrency === "string" && body.accountCurrency.trim()
          ? body.accountCurrency.trim().toUpperCase().slice(0, 6)
          : "USD";

      if (!symbol || !Number.isFinite(entryPrice) || !Number.isFinite(stopLoss)) {
        res.status(400).json({ detail: "symbol, entryPrice, and stopLoss are required" });
        return;
      }

      const instrument = normalizeSymbol(symbol);
      const sizing = calculatePositionSize({
        instrument,
        entryPrice,
        stopLossPrice: stopLoss,
        accountBalance,
        riskPct,
        accountCurrency,
      });
      if (!sizing) {
        res.status(400).json({ detail: "Invalid entryPrice or stopLoss distance" });
        return;
      }
      res.json(sizing);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/screenshot/analyze", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
      if (!imageBase64) {
        res.status(400).json({ detail: "Chart screenshot imageBase64 is required" });
        return;
      }
      const imageMimeType =
        typeof body.imageMimeType === "string" && body.imageMimeType.trim()
          ? body.imageMimeType.trim()
          : "image/png";
      const platform = (
        ["TradingView", "Exness", "MetaTrader", "Mobile", "Auto"].includes(String(body.platform))
          ? String(body.platform)
          : "Auto"
      ) as ChartPlatform;
      const analysisMode = (
        ["ict", "traditional", "combined", "ict_only", "smc_only", "ict_smc", "all_combined"].includes(
          String(body.analysisMode)
        )
          ? String(body.analysisMode)
          : "ict_smc"
      ) as ScreenshotAnalysisMode;

      const userProfile = getCurrentUserProfile();
      const liveBalance = getWalletSummary().balance;
      const accountBalance =
        Number(body.accountBalance) > 0
          ? Number(body.accountBalance)
          : liveBalance > 0
            ? liveBalance
            : 100;
      const riskPct =
        Number(body.riskPct) > 0 && Number(body.riskPct) <= 10
          ? Number(body.riskPct)
          : (userProfile?.defaultRiskPct ?? 1.0);
      const accountCurrency =
        typeof body.accountCurrency === "string" && body.accountCurrency.trim()
          ? body.accountCurrency.trim().toUpperCase().slice(0, 6)
          : (userProfile?.accountCurrency || "USD");

      const report = await analyzeChartScreenshot({
        imageBase64,
        imageMimeType,
        platform,
        analysisMode,
        symbolInput: typeof body.symbol === "string" ? body.symbol.trim() : undefined,
        timeframeInput: typeof body.timeframe === "string" ? body.timeframe.trim() : undefined,
        visibleScaleHint:
          typeof body.visibleScaleHint === "string" ? body.visibleScaleHint.trim() : undefined,
        contextNote: typeof body.contextNote === "string" ? body.contextNote.trim() : undefined,
        accountBalance,
        riskPct,
        accountCurrency,
        memories: listMemories(),
      });

      const rawDataUrl = imageBase64.startsWith("data:")
        ? imageBase64
        : `data:${imageMimeType};base64,${imageBase64}`;
      const boundedThumb = rawDataUrl.length <= 550_000 ? rawDataUrl : undefined;

      saveAnalysisReport({
        id: report.id,
        createdAt: report.createdAt,
        kind: "screenshot",
        symbol: report.instrument,
        timeframe: report.timeframe,
        platform: report.platform,
        analysisMode: report.analysisMode,
        direction: report.overallDirection,
        action: report.setup.action,
        confidenceScore: report.setup.confidenceScore,
        summary: report.marketBehavior.slice(0, 180),
        payload: {
          ...report,
          verifiedLiveIct: report.verifiedLiveIct
            ? { ...report.verifiedLiveIct, bars: report.verifiedLiveIct.bars.slice(-50) }
            : null,
        },
        imageDataUrl: boundedThumb,
      });

      const requestedSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const saveToSession = Boolean(requestedSessionId || body.saveToSession);
      let updatedSession = null;
      if (saveToSession) {
        const activeSession =
          (requestedSessionId ? getAgentSession(requestedSessionId) : undefined) ||
          listAgentSessions()[0] ||
          createAgentSession();
        const userMessage = typeof body.userMessage === "string" ? body.userMessage.trim() : "";
        const titleHint = `${report.instrument} ${report.timeframe.toUpperCase()} Chart`;
        appendSessionTurn(
          activeSession.id,
          {
            id: `turn_${crypto.randomUUID().slice(0, 8)}`,
            role: "user",
            content: userMessage || `Deep Chart Annotation · ${titleHint} (${platform})`,
            createdAt: new Date().toISOString(),
            hasImage: true,
            imageDataUrl: boundedThumb,
          },
          titleHint
        );
        updatedSession = appendSessionTurn(activeSession.id, {
          id: `turn_${crypto.randomUUID().slice(0, 8)}`,
          role: "assistant",
          content: report.beginnerSummary?.headline
            ? `${report.beginnerSummary.headline}\n\n${report.marketBehavior}`
            : report.marketBehavior,
          createdAt: new Date().toISOString(),
          screenshotReport: {
            ...report,
            verifiedLiveIct: report.verifiedLiveIct
              ? { ...report.verifiedLiveIct, bars: report.verifiedLiveIct.bars.slice(-40) }
              : null,
          },
          imageDataUrl: boundedThumb,
          toolsUsed: [
            "DPX Deep Chart Annotation",
            `Mode: ${report.analysisMode}`,
            report.verifiedLiveIct ? `Live Cross-Check (${report.verifiedLiveIct.source})` : "Visual Estimate",
          ],
          providerMeta: report.providerMeta,
        });
      }

      await flushIfServerless();
      res.json({
        ...report,
        session: updatedSession,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.get("/api/reports", (req: Request, res: Response) => {
    const kind = typeof req.query.kind === "string" ? req.query.kind.trim() : "";
    const symbol = typeof req.query.symbol === "string" ? req.query.symbol.trim().toUpperCase() : "";
    let reports = listAnalysisReports();
    if (kind === "ict_market" || kind === "screenshot") {
      reports = reports.filter((r) => r.kind === kind);
    }
    if (symbol) {
      reports = reports.filter((r) => r.symbol.toUpperCase().includes(symbol));
    }
    res.json({ reports });
  });

  app.get("/api/reports/:id", (req: Request, res: Response) => {
    const report = getAnalysisReport(String(req.params.id));
    if (!report) {
      res.status(404).json({ detail: "Report not found" });
      return;
    }
    res.json({ report });
  });

  app.delete("/api/reports/:id", async (req: Request, res: Response) => {
    try {
      const ok = deleteAnalysisReport(String(req.params.id));
      if (!ok) {
        res.status(404).json({ detail: "Report not found" });
        return;
      }
      await flushIfServerless();
      res.json({ deleted: true });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Paper Trade Journal & 2-4 Week Audit ---
  app.get("/api/journal", (_req: Request, res: Response) => {
    res.json({
      entries: listJournalEntries(),
      stats: computeJournalStats(),
    });
  });

  app.post("/api/journal", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "4h";
      const action = body.action === "Buy" || body.action === "Sell" || body.action === "Wait" ? body.action : "Wait";
      const confidence =
        body.confidence === "Low" || body.confidence === "Medium" || body.confidence === "High"
          ? body.confidence
          : "Low";
      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }

      const entry = addJournalEntry({
        symbol,
        timeframe,
        action,
        confidence,
        visualBias: typeof body.visualBias === "string" ? body.visualBias : "Neutral",
        quantBias: typeof body.quantBias === "string" ? body.quantBias : "Neutral",
        aligned: Boolean(body.aligned),
        entryZone: typeof body.entryZone === "string" ? body.entryZone : "N/A",
        stopLoss: typeof body.stopLoss === "string" ? body.stopLoss : "N/A",
        takeProfit: typeof body.takeProfit === "string" ? body.takeProfit : "N/A",
        holdingPeriod: typeof body.holdingPeriod === "string" ? body.holdingPeriod : "N/A",
        riskUsd: Number.isFinite(Number(body.riskUsd)) ? Number(body.riskUsd) : 100,
        outcome: VALID_OUTCOMES.has(body.outcome) ? body.outcome : "OPEN",
        pnlPct: Number.isFinite(Number(body.pnlPct)) ? Number(body.pnlPct) : 0,
        notes: typeof body.notes === "string" ? body.notes : "",
      });

      await flushIfServerless();
      res.status(201).json({ entry, stats: computeJournalStats() });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.patch("/api/journal/:id", async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const body = req.body ?? {};
      const patch: { outcome?: JournalOutcome; pnlPct?: number; notes?: string } = {};
      if (body.outcome !== undefined) {
        if (!VALID_OUTCOMES.has(body.outcome)) {
          res.status(400).json({ detail: "Invalid outcome status" });
          return;
        }
        patch.outcome = body.outcome;
      }
      if (body.pnlPct !== undefined) {
        const n = Number(body.pnlPct);
        if (!Number.isFinite(n)) {
          res.status(400).json({ detail: "pnlPct must be a finite number" });
          return;
        }
        patch.pnlPct = n;
      }
      if (typeof body.notes === "string") {
        patch.notes = body.notes;
      }

      const closeReason =
        typeof body.closeReason === "string" && body.closeReason.trim()
          ? body.closeReason.trim().slice(0, 400)
          : undefined;
      const livePrice =
        Number.isFinite(Number(body.livePrice)) && Number(body.livePrice) > 0
          ? Number(body.livePrice)
          : null;
      if (closeReason && typeof patch.notes !== "string") {
        patch.notes = closeReason;
      }

      const updated = updateJournalEntry(id, patch);
      if (!updated) {
        res.status(404).json({ detail: "Journal entry not found" });
        return;
      }

      let memoryCreated = null;
      if (patch.outcome && patch.outcome !== "OPEN") {
        memoryCreated = await recordTradeOutcomeMemory(updated, { closeReason, livePrice });
      }

      await flushIfServerless();
      res.json({ entry: updated, stats: computeJournalStats(), memoryCreated });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.delete("/api/journal/:id", async (req: Request, res: Response) => {
    try {
      const ok = deleteJournalEntry(String(req.params.id));
      if (!ok) {
        res.status(404).json({ detail: "Journal entry not found" });
        return;
      }
      await flushIfServerless();
      res.json({ deleted: true, stats: computeJournalStats() });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/journal/check-outcomes", async (_req: Request, res: Response) => {
    try {
      const summary = await checkAllOpenJournalSetups();
      await flushIfServerless();
      res.json({
        summary,
        entries: listJournalEntries(),
        stats: computeJournalStats(),
        wallet: getWalletSummary(),
        liveReadiness: computeLiveReadiness(),
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Broker CSV Import & Read-Only Exchange API Fill Sync ---
  app.get("/api/broker/status", (_req: Request, res: Response) => {
    res.json(getExchangeSyncStatus());
  });

  app.post("/api/broker/import-csv", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const csvText = typeof body.csvText === "string" ? body.csvText : "";
      if (!csvText.trim()) {
        res.status(400).json({ detail: "csvText is required" });
        return;
      }
      const rawBroker = String(body.broker || "auto").toLowerCase();
      const brokerHint = (["auto", "mt5", "exness", "bybit", "binance", "generic"].includes(rawBroker)
        ? rawBroker
        : "auto") as BrokerType;

      const parsed = parseBrokerTradesCsv(csvText, brokerHint);
      const report = applyBrokerFillsToWallet(
        parsed.fills,
        "broker_csv",
        `${parsed.broker.toUpperCase()} CSV`
      );
      await flushIfServerless();
      res.status(201).json({
        report,
        wallet: getWalletSummary(),
        liveReadiness: computeLiveReadiness(),
        entries: listJournalEntries(),
        stats: computeJournalStats(),
      });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/broker/sync-exchange", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const rawEx = String(body.exchange || "auto").toLowerCase();
      const exchange = (["auto", "bybit", "binance"].includes(rawEx) ? rawEx : "auto") as
        | "auto"
        | "bybit"
        | "binance";
      const report = await syncReadOnlyExchange(exchange);
      await flushIfServerless();
      res.json({
        report,
        wallet: getWalletSummary(),
        liveReadiness: computeLiveReadiness(),
        entries: listJournalEntries(),
        stats: computeJournalStats(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(msg.includes("not configured") || msg.includes("No read-only") ? 400 : 502).json({
        detail: msg,
      });
    }
  });

  // --- Durable State Export / Import Backup ---
  app.get("/api/state/export", (_req: Request, res: Response) => {
    res.json(exportFullState());
  });

  app.post("/api/state/import", async (req: Request, res: Response) => {
    try {
      const imported = importFullState(req.body);
      await flushIfServerless();
      res.json({
        imported,
        status: getStorageStatus(),
        wallet: getWalletSummary(),
        liveReadiness: computeLiveReadiness(),
      });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- Paper Wallet & Live-Trade Readiness ---
  app.get("/api/wallet", (_req: Request, res: Response) => {
    res.json({
      wallet: getWalletSummary(),
      liveReadiness: computeLiveReadiness(),
    });
  });

  app.post("/api/wallet/pnl", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const kind = body.kind === "loss" ? "loss" : body.kind === "profit" ? "profit" : null;
      const amountUsd = Number(body.amountUsd);
      if (!kind) {
        res.status(400).json({ detail: "kind must be 'profit' or 'loss'" });
        return;
      }
      if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
        res.status(400).json({ detail: "amountUsd must be a positive number" });
        return;
      }
      const result = recordWalletTradePnl({
        kind,
        amountUsd,
        symbol: typeof body.symbol === "string" ? body.symbol.trim() : undefined,
        timeframe: typeof body.timeframe === "string" ? body.timeframe.trim() : undefined,
        journalEntryId: typeof body.journalEntryId === "string" ? body.journalEntryId.trim() : undefined,
        note: typeof body.note === "string" ? body.note.trim() : undefined,
        source: "manual",
      });
      await flushIfServerless();
      res.status(201).json({
        ...result,
        liveReadiness: computeLiveReadiness(),
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/wallet/balance", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const action = ["set_balance", "deposit", "withdraw", "reset"].includes(String(body.action))
        ? (String(body.action) as "set_balance" | "deposit" | "withdraw" | "reset")
        : null;
      const amountUsd = Number(body.amountUsd);
      if (!action) {
        res.status(400).json({ detail: "action must be set_balance, deposit, withdraw, or reset" });
        return;
      }
      if (!Number.isFinite(amountUsd) || amountUsd < 0) {
        res.status(400).json({ detail: "amountUsd must be a valid non-negative number" });
        return;
      }
      const result = updateWalletBalance({
        action,
        amountUsd,
        note: typeof body.note === "string" ? body.note.trim() : undefined,
        source: "manual",
      });
      await flushIfServerless();
      res.json({
        ...result,
        liveReadiness: computeLiveReadiness(),
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Convex AI Long-Term Memory & Mistake Lessons ---
  app.get("/api/memories", (req: Request, res: Response) => {
    const symbol = typeof req.query.symbol === "string" ? req.query.symbol : undefined;
    const category =
      typeof req.query.category === "string" &&
      ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(req.query.category)
        ? (req.query.category as MemoryCategory)
        : undefined;
    res.json({
      memories: listMemories({ symbol, category }),
      status: getStorageStatus(),
    });
  });

  app.post("/api/memories", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const lesson = typeof body.lesson === "string" ? body.lesson.trim() : "";
      if (!title || !lesson) {
        res.status(400).json({ detail: "Both title and lesson are required" });
        return;
      }
      const category = ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
        String(body.category)
      )
        ? (String(body.category) as MemoryCategory)
        : "user_preference";
      const created = addMemory({
        category,
        symbol: typeof body.symbol === "string" && body.symbol.trim() ? body.symbol.trim() : "GLOBAL",
        timeframe: typeof body.timeframe === "string" && body.timeframe.trim() ? body.timeframe.trim() : "ALL",
        title,
        lesson,
        mistakeTag: typeof body.mistakeTag === "string" ? body.mistakeTag.trim() : undefined,
        sourceType: "manual",
        importance: Number(body.importance) || 4,
      });
      await flushIfServerless();
      res.status(201).json({ memory: created, status: getStorageStatus() });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/memories/distill", async (_req: Request, res: Response) => {
    try {
      const added = await distillMemoriesFromChatsAndJournal();
      await flushIfServerless();
      res.json({
        added,
        memories: listMemories(),
        status: getStorageStatus(),
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.delete("/api/memories/:id", async (req: Request, res: Response) => {
    try {
      const ok = deleteMemory(String(req.params.id));
      if (!ok) {
        res.status(404).json({ detail: "Memory not found" });
        return;
      }
      await flushIfServerless();
      res.json({ deleted: true, status: getStorageStatus() });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Multi-Provider AI Priority & Auto-Failover Configuration (Admin-Only) ---
  app.get("/api/ai-providers", (_req: Request, res: Response) => {
    const current = getCurrentUserProfile();
    if (!current || !isExecutiveAdminRole(current.role)) {
      res.status(403).json({ detail: "Admin privileges required to view AI provider status." });
      return;
    }
    res.json(listAiProvidersStatus());
  });

  app.put("/api/ai-providers", async (req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current || !isExecutiveAdminRole(current.role)) {
        res.status(403).json({ detail: "Admin privileges required to update global AI routing." });
        return;
      }
      const body = req.body ?? {};
      const validIds = new Set<AiProviderId>([
        "gemini",
        "openrouter",
        "groq",
        "openai",
        "xai",
        "anthropic",
      ]);
      const priorityOrder = Array.isArray(body.priorityOrder)
        ? body.priorityOrder.filter((id: unknown): id is AiProviderId => validIds.has(id as AiProviderId))
        : undefined;
      const enabledProviders =
        body.enabledProviders && typeof body.enabledProviders === "object"
          ? body.enabledProviders
          : undefined;
      const modelOverrides =
        body.modelOverrides && typeof body.modelOverrides === "object"
          ? body.modelOverrides
          : undefined;
      const autoFailover = typeof body.autoFailover === "boolean" ? body.autoFailover : undefined;

      const updatedRouting = updateAiProviderRoutingConfig({
        priorityOrder,
        enabledProviders,
        modelOverrides,
        autoFailover,
      });
      const isHttps =
        req.secure ||
        String(req.headers["x-forwarded-proto"] || "")
          .split(",")[0]
          .trim() === "https";
      const cookieVal = encodeURIComponent(encodeAiProviderRoutingCookieValue(updatedRouting));
      res.setHeader(
        "Set-Cookie",
        `dpx_ai_routing=${cookieVal}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${isHttps ? "; Secure" : ""}`
      );
      await flushIfServerless();
      res.json(listAiProvidersStatus());
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/ai-providers/test", async (req: Request, res: Response) => {
    const current = getCurrentUserProfile();
    if (!current || !isExecutiveAdminRole(current.role)) {
      res.status(403).json({ detail: "Admin privileges required to test AI providers." });
      return;
    }
    const rawId = String(req.body?.providerId || "").trim() as AiProviderId;
    const validIds = new Set<AiProviderId>([
      "gemini",
      "openrouter",
      "groq",
      "openai",
      "xai",
      "anthropic",
    ]);
    if (!validIds.has(rawId)) {
      res.status(400).json({ detail: "Invalid providerId" });
      return;
    }
    const optionalModel =
      typeof req.body?.model === "string" && req.body.model.trim() ? req.body.model.trim() : undefined;
    const result = await pingAiProvider(rawId, optionalModel);
    res.json(result);
  });

  // --- Notifications & Admin-Only Autonomous AI Market Radar ---
  const isRadarOnlyNotification = (n: TradeNotification): boolean => {
    if (n.adminOnlyRadar) return true;
    if (n.kind === "trade_exit_alert") return true;
    if (n.kind === "market_opportunity") return true;
    if (n.kind === "trade_signal" && !n.targetTab) {
      return Boolean(
        n.source &&
          (/AI \(/i.test(n.source) || /^(Binance|Bybit|TradingView|OANDA|Finnhub|Twelve)/i.test(n.source))
      );
    }
    return false;
  };

  const listNotificationsForCurrentViewer = (limit: number) => {
    const current = getCurrentUserProfile();
    const isAdmin = Boolean(current && isExecutiveAdminRole(current.role));
    const all = listNotifications(isAdmin ? limit : Math.min(200, Math.max(limit * 3, 120)));
    const visible = isAdmin ? all : all.filter((n) => !isRadarOnlyNotification(n));
    return {
      isAdmin,
      notifications: visible.slice(0, limit),
      unreadCount: visible.filter((n) => !n.isRead).length,
      radarStatus: isAdmin ? getRadarStatusForUser(getCurrentUserId()) : null,
    };
  };

  app.get("/api/notifications", (req: Request, res: Response) => {
    const limit = Math.max(10, Math.min(120, Number(req.query.limit) || 60));
    const view = listNotificationsForCurrentViewer(limit);
    res.json({
      notifications: view.notifications,
      unreadCount: view.unreadCount,
      preferences: getAlertPreferences(),
      radarStatus: view.radarStatus,
    });
  });

  app.post("/api/notifications/read", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      if (body.all === true || !body.id) {
        markAllNotificationsRead();
      } else {
        markNotificationRead(String(body.id), body.isRead !== false);
      }
      await flushIfServerless();
      const view = listNotificationsForCurrentViewer(60);
      res.json({
        unreadCount: view.unreadCount,
        notifications: view.notifications,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.delete("/api/notifications/:id", async (req: Request, res: Response) => {
    try {
      const ok = deleteNotification(String(req.params.id));
      if (!ok) {
        res.status(404).json({ detail: "Notification not found" });
        return;
      }
      await flushIfServerless();
      const view = listNotificationsForCurrentViewer(60);
      res.json({
        deleted: true,
        unreadCount: view.unreadCount,
        notifications: view.notifications,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.delete("/api/notifications", async (_req: Request, res: Response) => {
    try {
      clearNotifications();
      await flushIfServerless();
      res.json({ cleared: true, unreadCount: 0, notifications: [] });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.put("/api/notifications/preferences", async (req: Request, res: Response) => {
    try {
      const uid = getCurrentUserId();
      const current = getCurrentUserProfile();
      const isAdmin = Boolean(current && isExecutiveAdminRole(current.role));
      const body = req.body ?? {};
      const updated = updateAlertPreferences(
        isAdmin
          ? {
              enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
              intervalMinutes: Number.isFinite(Number(body.intervalMinutes))
                ? Number(body.intervalMinutes)
                : undefined,
              minConfidence: Number.isFinite(Number(body.minConfidence))
                ? Number(body.minConfidence)
                : undefined,
              markets: Array.isArray(body.markets) ? body.markets : undefined,
              timeframes: Array.isArray(body.timeframes) ? body.timeframes : undefined,
              browserPushEnabled:
                typeof body.browserPushEnabled === "boolean" ? body.browserPushEnabled : undefined,
              emailAlertsEnabled:
                typeof body.emailAlertsEnabled === "boolean" ? body.emailAlertsEnabled : undefined,
            }
          : {
              browserPushEnabled:
                typeof body.browserPushEnabled === "boolean" ? body.browserPushEnabled : undefined,
              emailAlertsEnabled:
                typeof body.emailAlertsEnabled === "boolean" ? body.emailAlertsEnabled : undefined,
            }
      );
      let updatedUser = current;
      if (current && body.notificationSettings && typeof body.notificationSettings === "object") {
        updatedUser = updateUserProfile(current.id, {
          notificationSettings: body.notificationSettings,
        });
      }
      await flushIfServerless();
      res.json({
        preferences: updated,
        user: updatedUser,
        radarStatus: isAdmin ? getRadarStatusForUser(uid) : null,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/notifications/scan-now", async (_req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current || !isExecutiveAdminRole(current.role)) {
        res.status(403).json({ detail: "AI Market Radar is restricted to DPX Administrators." });
        return;
      }
      const uid = getCurrentUserId();
      const summary = await runAutonomousAiMarketScanForUser(uid, { manual: true });
      await flushIfServerless();
      const view = listNotificationsForCurrentViewer(60);
      res.json({
        summary,
        notifications: view.notifications,
        unreadCount: view.unreadCount,
        preferences: getAlertPreferences(),
        radarStatus: view.radarStatus,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.get("/api/admin/radar/notifications/:id/overview", async (req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current || !isExecutiveAdminRole(current.role)) {
        res.status(403).json({ detail: "AI Market Radar overview is restricted to DPX Administrators." });
        return;
      }
      const notifId = String(req.params.id || "").trim();
      const existing = getNotificationById(notifId);
      if (!existing) {
        res.status(404).json({ detail: "Radar notification not found." });
        return;
      }

      const shouldRefresh = req.query.refresh === "1";
      let overview = existing.radarAnalysisSnapshot;
      let refreshedLive = false;

      if (shouldRefresh || !overview) {
        try {
          const wallet = getWalletSummary();
          const balance = wallet.balance >= 15 ? wallet.balance : current.startingCapitalUsd || 100;
          const report = await runLiveIctAnalysis({
            symbol: existing.symbol,
            timeframe: existing.timeframe || "15m",
            exchange: "auto",
            accountBalance: balance,
            riskPct: current.defaultRiskPct || 1,
            accountCurrency: current.accountCurrency || "USD",
            includeSmt: false,
            analysisMode: "ict_smc",
          });
          const built = buildRadarSnapshotFromReport(report, {
            scannedAt: new Date().toISOString(),
            aiHeadline: existing.radarAnalysisSnapshot?.aiHeadline || existing.title,
            aiReasoning: existing.radarAnalysisSnapshot?.aiReasoning || existing.aiReasoning,
            aiProviderLabel: existing.radarAnalysisSnapshot?.aiProviderLabel,
          });
          overview = {
            ...built,
            publishedSignalId: existing.radarAnalysisSnapshot?.publishedSignalId,
            publishedTier: existing.radarAnalysisSnapshot?.publishedTier,
            publishedAt: existing.radarAnalysisSnapshot?.publishedAt,
          };
          updateNotificationById(notifId, (n) => ({
            ...n,
            radarAnalysisSnapshot: overview,
          }));
          refreshedLive = true;
          await flushIfServerless();
        } catch {
          // Graceful fallback to existing notification fields if live feed is temporarily unavailable
        }
      }

      if (!overview) {
        overview = {
          symbol: existing.symbol,
          timeframe: existing.timeframe,
          category: inferSignalCategoryFromSymbol(existing.symbol),
          source: existing.source || "DPX AI Market Radar",
          lastPrice: 0,
          scannedAt: existing.createdAt,
          bias: existing.bias,
          action: existing.action,
          setupType: existing.title,
          confidenceScore: existing.confidenceScore,
          htfBias: existing.bias,
          htfTimeframe: existing.timeframe,
          dailyBias: existing.bias,
          weeklyBias: "Neutral",
          marketStructureTrend: existing.bias === "Bullish" ? "Bullish (HH/HL)" : existing.bias === "Bearish" ? "Bearish (LH/LL)" : "Consolidation / Transition",
          latestStructureEvent: existing.title,
          currentZone: "Equilibrium",
          inOteZone: false,
          equilibrium50: 0,
          amdPhase: "Unclear",
          entryZone: existing.entryZone || "Market / Zone",
          entryLow: null,
          entryHigh: null,
          triggerPrice: null,
          stopLoss: existing.stopLoss || "Defined Invalidation",
          takeProfit1: existing.takeProfit || "Target 1",
          riskRewardRatio: existing.riskRewardRatio,
          invalidationLevel: existing.stopLoss || "Structure invalidation",
          reasonsFor: existing.aiReasoning ? [existing.aiReasoning] : [],
          reasonsAgainst: [],
          supportingConcepts: [],
          entryConfirmations: [],
          nearestTarget: existing.takeProfit || "Nearest liquidity pool",
          aiHeadline: existing.title,
          aiReasoning: existing.aiReasoning || existing.message,
        };
      }

      const latest = getNotificationById(notifId) ?? existing;
      res.json({
        notification: latest,
        overview,
        refreshedLive,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.post("/api/admin/radar/notifications/:id/publish-signal", async (req: Request, res: Response) => {
    try {
      const current = getCurrentUserProfile();
      if (!current || !isExecutiveAdminRole(current.role)) {
        res.status(403).json({ detail: "Only DPX Administrators can drive signals from AI Market Radar." });
        return;
      }
      const notifId = String(req.params.id || "").trim();
      const existing = getNotificationById(notifId);
      if (!existing) {
        res.status(404).json({ detail: "Radar notification not found." });
        return;
      }

      const body = req.body ?? {};
      const snap = existing.radarAnalysisSnapshot;
      const publicationTrack: PublicationTrack =
        body.publicationTrack === "private_review" ||
        body.publicationTrack === "educational_breakdown" ||
        body.publicationTrack === "approved_signal"
          ? body.publicationTrack
          : "approved_signal";
      const signalStatus: "draft" | "published" =
        publicationTrack === "private_review" ? "draft" : "published";

      // Block AI/admin override on rejected or unqualified radar analyses when publishing an Approved Signal
      if (publicationTrack === "approved_signal") {
        if (snap?.finalStatus && snap.finalStatus !== "QUALIFIED") {
          res.status(422).json({
            detail: `Rejected/unqualified radar analysis (${snap.finalStatus}) cannot be published as an Approved Signal. Save as Private Review or Educational Breakdown instead.`,
          });
          return;
        }
        if (snap?.institutionalGate && !snap.institutionalGate.passed) {
          res.status(422).json({
            detail: `Publication blocked by institutional gate: ${snap.institutionalGate.mandatoryFailures[0] || snap.institutionalGate.failedCriteria[0] || "Mandatory rule failed."}`,
          });
          return;
        }
        if (snap?.dataQuality && !snap.dataQuality.isTradableData) {
          res.status(422).json({
            detail: `Publication blocked by data-quality gate: ${snap.dataQuality.errors[0] || "DATA_ERROR"}.`,
          });
          return;
        }
        if (snap?.action === "WAIT" || existing.action === "WAIT") {
          res.status(422).json({
            detail: "WAIT / NO TRADE radar alerts cannot be published as Approved Signals. Preserve for Private Review or publish as an Educational Breakdown.",
          });
          return;
        }
      }

      const rawDirection = String(
        body.direction ||
          (snap?.action === "BUY" || snap?.action === "SELL"
            ? snap.action
            : existing.action === "BUY" || existing.action === "SELL"
              ? existing.action
              : (snap?.bias || existing.bias) === "Bullish"
                ? "BUY"
                : (snap?.bias || existing.bias) === "Bearish"
                  ? "SELL"
                  : "")
      )
        .trim()
        .toUpperCase();

      if (rawDirection !== "BUY" && rawDirection !== "SELL") {
        res.status(400).json({ detail: "Select a clear BUY or SELL direction before publishing." });
        return;
      }

      const tier: "free" | "premium" = body.tier === "free" ? "free" : "premium";
      const symbol = String(body.symbol || snap?.symbol || existing.symbol).trim().toUpperCase();
      const timeframe = String(body.timeframe || snap?.timeframe || existing.timeframe || "15m").trim();
      const category = body.category
        ? resolveSignalCategory(body.category, symbol)
        : snap?.category || inferSignalCategoryFromSymbol(symbol);

      const entryZone = String(body.entryZone || snap?.entryZone || existing.entryZone || "Market Price").trim();
      const stopLoss = String(body.stopLoss || snap?.stopLoss || existing.stopLoss || "Defined Invalidation").trim();
      const takeProfit1 = String(body.takeProfit1 || snap?.takeProfit1 || existing.takeProfit || "Target 1").trim();
      const takeProfit2 = String(body.takeProfit2 || snap?.takeProfit2 || "").trim() || undefined;
      const takeProfit3 = String(body.takeProfit3 || snap?.takeProfit3 || "").trim() || undefined;
      const estimatedDuration = String(body.estimatedDuration || snap?.estimatedDuration || "").trim() || undefined;
      const isLongTermSetup =
        typeof body.isLongTermSetup === "boolean"
          ? body.isLongTermSetup
          : Boolean(snap?.isLongTermSetup);
      const rrNum = Number(snap?.riskRewardRatio ?? existing.riskRewardRatio);
      const riskRewardRatio = String(
        body.riskRewardRatio ||
          (Number.isFinite(rrNum) && rrNum > 0 ? `1:${rrNum.toFixed(1)}` : "1:2.0")
      ).trim();
      const invalidationLevel = String(
        body.invalidationLevel || snap?.invalidationLevel || stopLoss || "Structure invalidation"
      ).trim();
      const previewSummary = String(
        body.previewSummary ||
          snap?.aiHeadline ||
          existing.title ||
          `${symbol} ${timeframe.toUpperCase()} ${rawDirection} Radar Setup`
      ).trim();
      const marketContext = String(
        body.marketContext ||
          (snap
            ? `${snap.setupType} · HTF (${snap.htfTimeframe}) ${snap.htfBias} · Proposed Zone: ${snap.dealingZone?.proposedZoneLocation || snap.currentZone} (Spot: ${snap.dealingZone?.currentPriceLocation || snap.currentZone}) · ${snap.latestStructureEvent}`
            : existing.message)
      ).trim();
      const educationalExplanation = String(
        body.educationalExplanation ||
          snap?.aiReasoning ||
          existing.aiReasoning ||
          existing.message
      ).trim();
      const ictSmcEvidence = Array.isArray(body.ictSmcEvidence)
        ? body.ictSmcEvidence.map((item: unknown) => String(item).trim()).filter(Boolean)
        : snap
          ? [
              ...snap.supportingConcepts.slice(0, 4),
              ...snap.reasonsFor.slice(0, 3),
            ].filter(Boolean)
          : [];
      const isCrypto = isCryptoSignalCategory(category, symbol);
      const leverage = isCrypto && typeof body.leverage === "string" && body.leverage.trim()
        ? body.leverage.trim()
        : undefined;
      const breakevenRule = !isCrypto
        ? typeof body.breakevenRule === "string" && body.breakevenRule.trim()
          ? body.breakevenRule.trim()
          : snap?.breakevenRule ||
            existing.breakevenRule ||
            buildDefaultBreakevenRule(entryZone, takeProfit1)
        : undefined;
      const capitalAllocationPct =
        typeof body.capitalAllocationPct === "string" && body.capitalAllocationPct.trim()
          ? body.capitalAllocationPct.trim()
          : undefined;
      const executionNote =
        typeof body.executionNote === "string" && body.executionNote.trim()
          ? body.executionNote.trim()
          : snap?.executionNote ||
            existing.executionNote ||
            DEFAULT_SIGNAL_EXECUTION_NOTE;
      const chartImageUrl =
        typeof body.chartImageUrl === "string" && body.chartImageUrl.trim()
          ? body.chartImageUrl.trim()
          : snap?.chartImageUrl || existing.chartImageUrl || undefined;

      const createdSignal = createOrDraftAdminSignal(current, {
        symbol,
        category,
        direction: rawDirection,
        timeframe,
        tier,
        status: signalStatus,
        publicationTrack,
        analysisStatus: snap?.finalStatus,
        confidenceScore: Number(body.confidenceScore ?? snap?.directionalConfidence ?? snap?.confidenceScore ?? existing.confidenceScore) || 80,
        directionalConfidence: snap?.directionalConfidence ?? snap?.confidenceScore,
        setupQuality: snap?.setupQuality,
        institutionalGate: snap?.institutionalGate,
        dataQuality: snap?.dataQuality,
        dealingZone: snap?.dealingZone,
        publicationEligibility: snap?.publicationEligibility,
        scoringMethodology: snap?.scoringMethodology,
        triggerPrice: snap?.triggerPrice ?? null,
        previewSummary,
        entryZone,
        stopLoss,
        takeProfit1,
        takeProfit2,
        takeProfit3,
        leverage,
        breakevenRule,
        capitalAllocationPct,
        executionNote,
        chartImageUrl,
        estimatedDuration,
        isLongTermSetup,
        riskRewardRatio,
        invalidationLevel,
        marketContext,
        educationalExplanation,
        ictSmcEvidence,
      });

      const publishedAt = createdSignal.publishedAt || new Date().toISOString();
      const updatedNotif = updateNotificationById(notifId, (n) => ({
        ...n,
        isRead: true,
        targetTab: "signals",
        targetContext: {
          ...(n.targetContext || {}),
          signalId: createdSignal.id,
        },
        radarAnalysisSnapshot: n.radarAnalysisSnapshot
          ? {
              ...n.radarAnalysisSnapshot,
              leverage: createdSignal.leverage,
              breakevenRule: createdSignal.breakevenRule,
              capitalAllocationPct: createdSignal.capitalAllocationPct,
              executionNote: createdSignal.executionNote,
              chartImageUrl: createdSignal.chartImageUrl || n.radarAnalysisSnapshot.chartImageUrl,
              publishedSignalId: createdSignal.id,
              publishedTier: createdSignal.tier,
              publishedAt,
            }
          : {
              symbol,
              timeframe,
              category,
              source: n.source || "DPX AI Market Radar",
              lastPrice: 0,
              scannedAt: n.createdAt,
              bias: n.bias,
              action: rawDirection,
              setupType: previewSummary,
              confidenceScore: n.confidenceScore,
              htfBias: n.bias,
              htfTimeframe: timeframe,
              dailyBias: n.bias,
              weeklyBias: "Neutral",
              marketStructureTrend: n.bias,
              latestStructureEvent: n.title,
              currentZone: "Equilibrium",
              inOteZone: false,
              equilibrium50: 0,
              amdPhase: "Unclear",
              entryZone,
              entryLow: null,
              entryHigh: null,
              triggerPrice: null,
              stopLoss,
              takeProfit1,
              takeProfit2,
              takeProfit3,
              leverage: createdSignal.leverage,
              capitalAllocationPct: createdSignal.capitalAllocationPct,
              executionNote: createdSignal.executionNote,
              chartImageUrl: createdSignal.chartImageUrl,
              riskRewardRatio: Number.isFinite(rrNum) ? rrNum : undefined,
              invalidationLevel,
              estimatedDuration,
              isLongTermSetup,
              reasonsFor: ictSmcEvidence,
              reasonsAgainst: [],
              supportingConcepts: ictSmcEvidence,
              entryConfirmations: [],
              nearestTarget: takeProfit1,
              aiHeadline: previewSummary,
              aiReasoning: educationalExplanation,
              publishedSignalId: createdSignal.id,
              publishedTier: createdSignal.tier,
              publishedAt,
            },
      }));

      await flushIfServerless();
      const view = listNotificationsForCurrentViewer(60);
      res.status(201).json({
        signal: createdSignal,
        notification: updatedNotif,
        notifications: view.notifications,
        unreadCount: view.unreadCount,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.get("/api/notifications/stream", (req: Request, res: Response) => {
    const uid = getCurrentUserId();
    const initial = listNotificationsForCurrentViewer(60);
    const viewerIsAdmin = initial.isAdmin;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (payload: unknown) => {
      try {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      } catch {
        // socket closed
      }
    };

    sendEvent({
      type: "connected",
      unreadCount: initial.unreadCount,
      radarStatus: initial.radarStatus,
    });

    const unsubscribe = subscribeUserNotifications(uid, (notification) => {
      if (!viewerIsAdmin && isRadarOnlyNotification(notification)) {
        return;
      }
      const refreshed = runWithUserContext(uid, () => listNotificationsForCurrentViewer(60));
      sendEvent({
        type: "notification",
        notification,
        unreadCount: refreshed.unreadCount,
      });
    });

    const keepAlive = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
      } catch {
        // ignore
      }
    }, 25_000);

    req.on("close", () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // --- DPX Financial Education & Community Platform Router ---
  app.use(platformRouter);
  app.use(marketIntelligenceRouter);
  app.use(intelligenceRouter);
  app.use(scalpingRouter);

  // --- Existing Vibe-Trading Core Routers ---
  app.use(systemRouter);
  app.use(runsRouter);
  app.use(sessionsRouter);
  app.use(alphaRouter);
  app.use(portfolioAndPaperRouter);
  app.use(optionsRouter);
  app.use(stubsRouter);

  if (options?.attachErrorHandler !== false) {
    attachFinalErrorHandler(app);
  }

  return app;
}
