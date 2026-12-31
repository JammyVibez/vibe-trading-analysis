import { Router, type NextFunction, type Request, type Response } from "express";
import { getCurrentUserId, getCurrentUserProfile } from "../server/journalStore.js";
import type { PreferredExchange } from "../server/marketData.js";
import { canAccessPremiumContent, isStaffRole } from "../server/rbac.js";
import { calculateScalpPositionSize } from "../server/scalpingEngineV2.js";
import {
  analyzeSymbolForScalping,
  deleteScalpingSignalForUser,
  dismissScalpingSignalForUser,
  getPremiumScalpingSignalsFeed,
  getScalpingStateForUser,
  runScalpingBacktestForUser,
  scanScalpingWatchlistForUser,
  setScalpingSignalPublishedForUser,
  subscribeScalpingEvents,
  updateScalpingConfigForUser,
} from "../server/scalpingService.js";

import {
  listTradingStrategies,
  runStrategyBacktestForUser,
} from "../server/strategies/strategyService.js";
import { measureStrategyReadiness } from "../server/strategies/strategyReadiness.js";
import { currentPairsSignals, currentPairsZ } from "../server/strategies/pairsSignals.js";
import {
  loadPaperAccount,
  createPaperAccount,
  savePaperAccount,
  summarisePaperAccount,
} from "../server/paperTrading.js";
import { lastStrategyReview, runStrategyReview } from "../server/strategies/strategyScheduler.js";

export const scalpingRouter = Router();

/** Strict Admin/Staff gate for the full AI Scalping Engine, scanner, backtester & settings. */
function requireStaffScalpingEngine(_req: Request, res: Response, next: NextFunction) {
  const user = getCurrentUserProfile();
  if (!user || !isStaffRole(user.role)) {
    res.status(403).json({
      detail: "Admin access required. Premium members can access live scalp signals via /api/scalping/premium-signals.",
    });
    return;
  }
  next();
}

/** Strict Premium/Staff gate for read-only published scalp signals & position sizing helper. */
function requirePremiumScalpSignals(_req: Request, res: Response, next: NextFunction) {
  const user = getCurrentUserProfile();
  if (!user || !canAccessPremiumContent(user)) {
    res.status(403).json({
      detail: "Premium membership required to view live AI scalp signals.",
    });
    return;
  }
  next();
}

// ============================================================================
// PREMIUM-ACCESSIBLE READ-ONLY SCALP SIGNALS FEED
// ============================================================================

scalpingRouter.get("/api/scalping/premium-signals", requirePremiumScalpSignals, (_req: Request, res: Response) => {
  res.json(getPremiumScalpingSignalsFeed());
});

scalpingRouter.post("/api/scalping/position-size", requirePremiumScalpSignals, (req: Request, res: Response) => {
  const body = req.body ?? {};
  const result = calculateScalpPositionSize({
    accountBalance: Number(body.accountBalance),
    riskPct: Number(body.riskPct),
    entryPrice: Number(body.entryPrice),
    stopLoss: Number(body.stopLoss),
    spreadBps: typeof body.spreadBps === "number" ? body.spreadBps : 0,
  });
  if (!result) {
    res.status(400).json({ detail: "Provide valid positive accountBalance, riskPct (0–10%), entryPrice, and stopLoss." });
    return;
  }
  res.json(result);
});

// ============================================================================
// ADMIN-ONLY FULL AI SCALPING ENGINE ENDPOINTS
// ============================================================================

scalpingRouter.get("/api/scalping/state", requireStaffScalpingEngine, (_req: Request, res: Response) => {
  const userId = getCurrentUserId();
  res.json(getScalpingStateForUser(userId));
});

scalpingRouter.patch("/api/scalping/config", requireStaffScalpingEngine, (req: Request, res: Response) => {
  try {
    const userId = getCurrentUserId();
    const state = updateScalpingConfigForUser(userId, req.body ?? {});
    res.json(state);
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : "Invalid scalping config" });
  }
});

scalpingRouter.post("/api/scalping/analyze", requireStaffScalpingEngine, async (req: Request, res: Response) => {
  try {
    const userId = getCurrentUserId();
    const body = req.body ?? {};
    const symbol = String(body.symbol || "").trim();
    if (!symbol) {
      res.status(400).json({ detail: "symbol is required" });
      return;
    }
    const timeframe = typeof body.timeframe === "string" ? body.timeframe : undefined;
    const exchange = typeof body.exchange === "string" ? (body.exchange as PreferredExchange) : "auto";
    const persistSignal = body.persistSignal !== false;

    const result = await analyzeSymbolForScalping({
      userId,
      symbol,
      timeframe,
      exchange,
      persistSignal,
    });
    res.json({
      ...result,
      state: getScalpingStateForUser(userId),
    });
  } catch (err) {
    res.status(502).json({
      detail: err instanceof Error ? err.message : "DATA UNAVAILABLE — live market analysis failed",
    });
  }
});

scalpingRouter.post("/api/scalping/scan-now", requireStaffScalpingEngine, async (_req: Request, res: Response) => {
  try {
    const userId = getCurrentUserId();
    const out = await scanScalpingWatchlistForUser(userId);
    res.json(out);
  } catch (err) {
    res.status(502).json({
      detail: err instanceof Error ? err.message : "Scalping watchlist scan failed",
    });
  }
});

scalpingRouter.post("/api/scalping/backtest", requireStaffScalpingEngine, async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const symbol = String(body.symbol || "").trim();
    if (!symbol) {
      res.status(400).json({ detail: "symbol is required" });
      return;
    }
    const out = await runScalpingBacktestForUser({
      symbol,
      timeframe: typeof body.timeframe === "string" ? body.timeframe : "5m",
      barsCount: typeof body.barsCount === "number" ? body.barsCount : 360,
      entryModel: typeof body.entryModel === "string" ? body.entryModel : "all",
      sessionFilter: typeof body.sessionFilter === "string" ? body.sessionFilter : "all",
      slAtrBuffer: typeof body.slAtrBuffer === "number" ? body.slAtrBuffer : 0.35,
      targetRR: typeof body.targetRR === "number" ? body.targetRR : 2.0,
      spreadBps: typeof body.spreadBps === "number" ? body.spreadBps : 2.0,
      commissionBps: typeof body.commissionBps === "number" ? body.commissionBps : 4.0,
      slippageBps: typeof body.slippageBps === "number" ? body.slippageBps : 1.0,
    });
    res.json(out);
  } catch (err) {
    res.status(502).json({
      detail: err instanceof Error ? err.message : "Backtest failed — real historical data unavailable",
    });
  }
});

scalpingRouter.get("/api/scalping/strategies", requireStaffScalpingEngine, (_req: Request, res: Response) => {
  res.json({ strategies: listTradingStrategies() });
});

scalpingRouter.get("/api/scalping/strategies/readiness", requireStaffScalpingEngine, async (_req: Request, res: Response) => {
  try {
    const readiness = await measureStrategyReadiness();
    res.json({
      timeframe: readiness[0]?.timeframe ?? "1h",
      publishable: readiness.filter((r) => r.assessment.validated).length,
      measured: readiness.length,
      readiness,
    });
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : "Readiness measurement failed" });
  }
});

scalpingRouter.get("/api/scalping/paper/account", requirePremiumScalpSignals, async (_req: Request, res: Response) => {
  const account = loadPaperAccount();
  const currentZ = await currentPairsZ().catch(() => ({}) as Record<string, number>);
  res.json({ account, summary: summarisePaperAccount(account, currentZ) });
});

scalpingRouter.post("/api/scalping/paper/reset", requireStaffScalpingEngine, (req: Request, res: Response) => {
  const body = req.body ?? {};
  const account = createPaperAccount({
    startingBalance: typeof body.startingBalance === "number" ? body.startingBalance : 5,
    riskPerTradePct: typeof body.riskPerTradePct === "number" ? body.riskPerTradePct : 1,
    riskMultiplier: typeof body.riskMultiplier === "number" ? body.riskMultiplier : 0.25,
  });
  savePaperAccount(account);
  res.json({ account });
});

scalpingRouter.get("/api/scalping/strategies/review", requireStaffScalpingEngine, (_req: Request, res: Response) => {
  res.json({ review: lastStrategyReview() });
});

scalpingRouter.post("/api/scalping/strategies/review/run", requireStaffScalpingEngine, async (_req: Request, res: Response) => {
  try {
    res.json({ review: await runStrategyReview() });
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : "Strategy review failed" });
  }
});

scalpingRouter.get("/api/scalping/strategies/pairs-signals", requirePremiumScalpSignals, async (req: Request, res: Response) => {
  try {
    const timeframe = typeof req.query.timeframe === "string" ? req.query.timeframe : "1h";
    const reports = await currentPairsSignals({ timeframe });
    const live = reports.filter((r) => r.plan?.publishable);
    res.json({
      timeframe,
      liveSignals: live.length,
      riskMultiplier: live[0]?.plan?.riskMultiplier ?? 0,
      reports,
    });
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : "Pairs scan failed" });
  }
});

scalpingRouter.post("/api/scalping/strategies/backtest", requireStaffScalpingEngine, async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const strategyId = String(body.strategyId || "").trim();
    const symbol = String(body.symbol || "").trim();
    if (!strategyId || !symbol) {
      res.status(400).json({ detail: "strategyId and symbol are required" });
      return;
    }
    const out = await runStrategyBacktestForUser({
      strategyId: strategyId as never,
      symbol,
      pairSymbol: typeof body.pairSymbol === "string" ? body.pairSymbol : undefined,
      timeframe: typeof body.timeframe === "string" ? body.timeframe : "15m",
      barsCount: typeof body.barsCount === "number" ? body.barsCount : 800,
      spreadBps: typeof body.spreadBps === "number" ? body.spreadBps : 2.0,
      commissionBps: typeof body.commissionBps === "number" ? body.commissionBps : 4.0,
      slippageBps: typeof body.slippageBps === "number" ? body.slippageBps : 1.0,
    });
    res.json(out);
  } catch (err) {
    res.status(502).json({
      detail: err instanceof Error ? err.message : "Strategy backtest failed — real historical data unavailable",
    });
  }
});

scalpingRouter.post("/api/scalping/signals/:id/publish", requireStaffScalpingEngine, (req: Request, res: Response) => {
  const userId = getCurrentUserId();
  const published = Boolean(req.body?.published);
  const updated = setScalpingSignalPublishedForUser(userId, String(req.params.id || ""), published);
  if (!updated) {
    res.status(404).json({ detail: "Scalping signal not found" });
    return;
  }
  res.json({ signal: updated, state: getScalpingStateForUser(userId) });
});

scalpingRouter.post("/api/scalping/signals/:id/dismiss", requireStaffScalpingEngine, (req: Request, res: Response) => {
  const userId = getCurrentUserId();
  const updated = dismissScalpingSignalForUser(userId, String(req.params.id || ""));
  if (!updated) {
    res.status(404).json({ detail: "Scalping signal not found" });
    return;
  }
  res.json({ signal: updated, state: getScalpingStateForUser(userId) });
});

scalpingRouter.delete("/api/scalping/signals/:id", requireStaffScalpingEngine, (req: Request, res: Response) => {
  const userId = getCurrentUserId();
  const deleted = deleteScalpingSignalForUser(userId, String(req.params.id || ""));
  if (!deleted) {
    res.status(404).json({ detail: "Scalping signal not found" });
    return;
  }
  res.json({ deleted: true, state: getScalpingStateForUser(userId) });
});

scalpingRouter.get("/api/scalping/stream", requireStaffScalpingEngine, (req: Request, res: Response) => {
  const userId = getCurrentUserId();
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (payload: unknown) => {
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // client disconnected
    }
  };

  send({ type: "connected", state: getScalpingStateForUser(userId) });

  const unsub = subscribeScalpingEvents(userId, (evt) => {
    send(evt);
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
    unsub();
  });
});
