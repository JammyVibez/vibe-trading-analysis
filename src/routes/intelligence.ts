import { Request, Response, Router } from "express";
import { formatProviderErrorMessage } from "../server/aiProviders.js";
import {
  analyzeInstrumentForIntelligenceDesk,
  getInstrumentVersionHistory,
  getIntelligenceDeskOverview,
  getIntelligenceScanRunById,
  reassessIntelligenceOpportunity,
  recordIntelligenceAdminDecision,
  runMultiMarketIntelligenceScan,
  updateIntelligenceScannerConfig,
  type IntelligenceAdminDecision,
  type IntelligenceOpportunityItem,
  type ScannerMarketGroup,
} from "../server/intelligenceScanner.js";
import {
  flushConvexWrites,
  getCurrentUserProfile,
  listJournalEntries,
  type UserProfile,
} from "../server/journalStore.js";
import type { PreferredExchange } from "../server/marketData.js";
import { PublicationRestrictionError } from "../server/platformStore.js";
import { isExecutiveAdminRole } from "../server/rbac.js";
import {
  aggregatePaperTradingStats,
  runLiveShortTermEvaluation,
} from "../server/shortTermEvaluator.js";
import {
  getSniperScannerOverview,
  markFillRecordStatus,
  runAdminSniperScan,
  runOnlineResearchForSymbol,
  saveLearnedLessonForAdmin,
  updateSniperAutoScanConfig,
} from "../server/sniperScanner.js";
import type { FillQualityStatus } from "../server/institutionalDiscipline.js";
import type { MemoryCategory } from "../server/journalStore.js";
import {
  checkInVaultSignalsLive,
  clearUnsavedVaultSignals,
  deleteVaultSignal,
  getSignalVaultOverview,
  getVaultCalibrationOverview,
  recordIntelligenceItemsIntoVault,
  reviewVaultSignalWithAi,
  runVaultWalkForward,
  updateVaultSignalFollowUp,
  type VaultFollowUpStatus,
} from "../server/signalVault.js";

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);

async function flushIfServerless() {
  if (IS_SERVERLESS) {
    await flushConvexWrites(4000);
  }
}

function requireExecutiveAdmin(res: Response): UserProfile | null {
  const user = getCurrentUserProfile();
  if (!user) {
    res.status(401).json({ detail: "Please sign in to continue." });
    return null;
  }
  if (!isExecutiveAdminRole(user.role)) {
    res.status(403).json({ detail: "Executive Admin access required for Intelligence Desk." });
    return null;
  }
  return user;
}

export const intelligenceRouter = Router();

intelligenceRouter.get("/api/admin/intelligence/overview", (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    res.json(getIntelligenceDeskOverview(admin));
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.get("/api/admin/intelligence/runs/:scanId", (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const run = getIntelligenceScanRunById(admin, String(req.params.scanId));
    if (!run) {
      res.status(404).json({ detail: "Scan run not found." });
      return;
    }
    res.json({ run });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.get("/api/admin/intelligence/versions/:symbol", (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const timeframe = typeof req.query.timeframe === "string" ? req.query.timeframe : undefined;
    const versions = getInstrumentVersionHistory(admin, String(req.params.symbol), timeframe);
    res.json({ versions });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.post("/api/admin/intelligence/scan", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const body = (req.body || {}) as {
      markets?: ScannerMarketGroup[];
      timeframe?: string;
      minQualificationScore?: number;
      cryptoLimit?: number;
      customSymbols?: string[];
      bypassCache?: boolean;
    };
    const run = await runMultiMarketIntelligenceScan({
      actingUser: admin,
      markets: Array.isArray(body.markets) ? body.markets : undefined,
      timeframe: typeof body.timeframe === "string" ? body.timeframe : undefined,
      minQualificationScore:
        typeof body.minQualificationScore === "number" ? body.minQualificationScore : undefined,
      cryptoLimit: typeof body.cryptoLimit === "number" ? body.cryptoLimit : undefined,
      customSymbols: Array.isArray(body.customSymbols) ? body.customSymbols : undefined,
      triggerKind: "manual_multi_market",
      bypassCache: body.bypassCache !== false,
    });
    await flushIfServerless();
    res.status(201).json({
      run,
      overview: getIntelligenceDeskOverview(admin),
    });
  } catch (err) {
    res.status(500).json({ detail: formatProviderErrorMessage(err) });
  }
});

intelligenceRouter.post(
  "/api/admin/intelligence/analyze-instrument",
  async (req: Request, res: Response) => {
    try {
      const admin = requireExecutiveAdmin(res);
      if (!admin) return;
      const body = (req.body || {}) as {
        symbol?: string;
        timeframe?: string;
        exchange?: PreferredExchange;
        minQualificationScore?: number;
        bypassCache?: boolean;
      };
      const symbol = String(body.symbol || "").trim();
      if (!symbol) {
        res.status(400).json({ detail: "Instrument symbol is required (e.g. BTCUSDT, EURUSD, XAUUSD, NAS100)." });
        return;
      }

      const item = await analyzeInstrumentForIntelligenceDesk({
        symbol,
        timeframe: typeof body.timeframe === "string" ? body.timeframe : "15m",
        exchange: body.exchange ?? "auto",
        minQualificationScore:
          typeof body.minQualificationScore === "number" ? body.minQualificationScore : 80,
        includeAiReasoning: true,
        includeChartSvg: true,
        includeDeepMtfStack: true,
        bypassCache: body.bypassCache !== false,
      });
      try {
        recordIntelligenceItemsIntoVault([item], "manual_single");
      } catch {
        // non-fatal vault sync
      }
      res.json({ item });
    } catch (err) {
      res.status(400).json({ detail: formatProviderErrorMessage(err) });
    }
  }
);

intelligenceRouter.post("/api/admin/intelligence/reassess", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const body = (req.body || {}) as {
      item?: IntelligenceOpportunityItem;
      exchange?: PreferredExchange;
      minQualificationScore?: number;
    };
    if (!body.item || !body.item.symbol) {
      res.status(400).json({ detail: "Original opportunity item with symbol is required for reassessment." });
      return;
    }
    const result = await reassessIntelligenceOpportunity({
      originalItem: body.item,
      exchange: body.exchange ?? "auto",
      minQualificationScore:
        typeof body.minQualificationScore === "number" ? body.minQualificationScore : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ detail: formatProviderErrorMessage(err) });
  }
});

intelligenceRouter.post(
  "/api/admin/intelligence/evaluate-performance",
  async (req: Request, res: Response) => {
    try {
      const admin = requireExecutiveAdmin(res);
      if (!admin) return;
      const body = (req.body || {}) as {
        symbol?: string;
        timeframe?: string;
        barsCount?: number;
        spreadPips?: number;
        commissionPips?: number;
        stopAtrMult?: number;
      };
      const symbol = String(body.symbol || "").trim();
      if (!symbol) {
        res.status(400).json({ detail: "Instrument symbol is required for short-term performance evaluation." });
        return;
      }

      const evaluation = await runLiveShortTermEvaluation({
        symbol,
        timeframe: typeof body.timeframe === "string" ? body.timeframe : "15m",
        barsCount: typeof body.barsCount === "number" ? body.barsCount : undefined,
        spreadPips: typeof body.spreadPips === "number" ? body.spreadPips : undefined,
        commissionPips: typeof body.commissionPips === "number" ? body.commissionPips : undefined,
        stopAtrMult: typeof body.stopAtrMult === "number" ? body.stopAtrMult : undefined,
      });

      const journalEntries = listJournalEntries();
      const paperTrading = aggregatePaperTradingStats(
        journalEntries.map((entry) => ({
          symbol: entry.symbol,
          timeframe: entry.timeframe,
          outcome: entry.outcome,
          pnlUsd:
            Number.isFinite(entry.riskUsd) && Number.isFinite(entry.pnlPct)
              ? (entry.riskUsd * entry.pnlPct) / 100
              : 0,
        }))
      );

      res.json({ evaluation, paperTrading });
    } catch (err) {
      res.status(400).json({ detail: formatProviderErrorMessage(err) });
    }
  }
);

intelligenceRouter.put("/api/admin/intelligence/config", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const config = updateIntelligenceScannerConfig(admin, req.body || {});
    await flushIfServerless();
    res.json({ config });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.post("/api/admin/intelligence/decision", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const body = (req.body || {}) as {
      scanId?: string;
      item?: IntelligenceOpportunityItem;
      decision?: IntelligenceAdminDecision["decision"];
      tier?: "free" | "premium";
      note?: string;
    };
    if (!body.item || !body.decision) {
      res.status(400).json({ detail: "Both item payload and decision action are required." });
      return;
    }
    const result = recordIntelligenceAdminDecision({
      actingUser: admin,
      scanId: String(body.scanId || body.item.id || "manual_single"),
      item: body.item,
      decision: body.decision,
      tier: body.tier === "free" ? "free" : "premium",
      note: typeof body.note === "string" ? body.note : undefined,
    });
    await flushIfServerless();
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof PublicationRestrictionError) {
      res.status(err.statusCode).json({ detail: err.message });
      return;
    }
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- Admin-Only Multi-Source Sniper Scanner (Binance + Bybit + TradingView) ---
intelligenceRouter.get("/api/admin/sniper-scanner/overview", (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    res.json(getSniperScannerOverview(admin));
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.post("/api/admin/sniper-scanner/scan", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const body = (req.body || {}) as {
      symbols?: string[];
      timeframe?: string;
      dispatchAdminAlerts?: boolean;
      includeAiReasoning?: boolean;
    };
    const run = await runAdminSniperScan({
      actingUser: admin,
      symbols: Array.isArray(body.symbols) ? body.symbols : undefined,
      timeframe: typeof body.timeframe === "string" ? body.timeframe : "15m",
      dispatchAdminAlerts: body.dispatchAdminAlerts !== false,
      includeAiReasoning: body.includeAiReasoning !== false,
    });
    await flushIfServerless();
    res.status(201).json({
      run,
      overview: getSniperScannerOverview(admin),
    });
  } catch (err) {
    res.status(500).json({ detail: formatProviderErrorMessage(err) });
  }
});

intelligenceRouter.post(
  "/api/admin/sniper-scanner/online-brief",
  async (req: Request, res: Response) => {
    try {
      const admin = requireExecutiveAdmin(res);
      if (!admin) return;
      const body = (req.body || {}) as { symbol?: string; timeframe?: string };
      const symbol = String(body.symbol || "").trim();
      if (!symbol) {
        res.status(400).json({ detail: "Instrument symbol is required for online research." });
        return;
      }
      const brief = await runOnlineResearchForSymbol({
        actingUser: admin,
        symbol,
        timeframe: typeof body.timeframe === "string" ? body.timeframe : "15m",
      });
      await flushIfServerless();
      res.json({ brief });
    } catch (err) {
      res.status(400).json({ detail: formatProviderErrorMessage(err) });
    }
  }
);

intelligenceRouter.post(
  "/api/admin/sniper-scanner/save-lesson",
  async (req: Request, res: Response) => {
    try {
      const admin = requireExecutiveAdmin(res);
      if (!admin) return;
      const body = (req.body || {}) as {
        symbol?: string;
        timeframe?: string;
        category?: MemoryCategory;
        title?: string;
        lesson?: string;
        mistakeTag?: string;
        importance?: number;
      };
      const memory = saveLearnedLessonForAdmin({
        actingUser: admin,
        symbol: String(body.symbol || "GLOBAL"),
        timeframe: typeof body.timeframe === "string" ? body.timeframe : "15m",
        category: body.category || "mistake_lesson",
        title: String(body.title || ""),
        lesson: String(body.lesson || ""),
        mistakeTag: typeof body.mistakeTag === "string" ? body.mistakeTag : undefined,
        importance: typeof body.importance === "number" ? body.importance : 4,
      });
      await flushIfServerless();
      res.status(201).json({ memory });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  }
);

intelligenceRouter.put(
  "/api/admin/sniper-scanner/auto-scan",
  async (req: Request, res: Response) => {
    try {
      const admin = requireExecutiveAdmin(res);
      if (!admin) return;
      const body = (req.body || {}) as {
        enabled?: boolean;
        intervalMinutes?: number;
        timeframe?: string;
        symbols?: string[];
        dispatchAdminAlerts?: boolean;
        includeAiReasoning?: boolean;
      };
      const autoScanConfig = updateSniperAutoScanConfig(admin, body);
      await flushIfServerless();
      res.json({
        autoScanConfig,
        overview: getSniperScannerOverview(admin),
      });
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  }
);

intelligenceRouter.post(
  "/api/admin/sniper-scanner/fill-status",
  async (req: Request, res: Response) => {
    try {
      const admin = requireExecutiveAdmin(res);
      if (!admin) return;
      const body = (req.body || {}) as {
        recordId?: string;
        status?: FillQualityStatus;
        slippagePips?: number | null;
        note?: string;
      };
      if (!body.recordId || !body.status) {
        res.status(400).json({ detail: "Both recordId and status are required." });
        return;
      }
      const result = markFillRecordStatus({
        actingUser: admin,
        recordId: String(body.recordId),
        status: body.status,
        slippagePips: typeof body.slippagePips === "number" ? body.slippagePips : null,
        note: typeof body.note === "string" ? body.note : undefined,
      });
      await flushIfServerless();
      res.json(result);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- Persistent Admin Signal Vault (Survives Refreshes & Network Drops + Live Check-In) ---
intelligenceRouter.get("/api/admin/signal-vault", (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    res.json(getSignalVaultOverview(admin));
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.post("/api/admin/signal-vault/check-in", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const body = (req.body || {}) as {
      signalIds?: string[];
      savedOnly?: boolean;
    };
    const result = await checkInVaultSignalsLive({
      actingUser: admin,
      signalIds: Array.isArray(body.signalIds)
        ? body.signalIds.map((s) => String(s)).slice(0, 40)
        : undefined,
      savedOnly: body.savedOnly === true,
    });
    await flushIfServerless();
    res.json(result);
  } catch (err) {
    res.status(500).json({ detail: formatProviderErrorMessage(err) });
  }
});

intelligenceRouter.post("/api/admin/signal-vault/clear-unsaved", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const result = clearUnsavedVaultSignals(admin);
    await flushIfServerless();
    res.json({ ...result, overview: getSignalVaultOverview(admin) });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.get("/api/admin/signal-vault/calibration", (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    res.json({ calibration: getVaultCalibrationOverview(admin) });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.post("/api/admin/signal-vault/walk-forward", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const body = (req.body || {}) as {
      symbol?: string;
      timeframe?: string;
      spreadBps?: number;
      rrTarget?: number;
    };
    const symbol = String(body.symbol || "").trim().toUpperCase();
    if (!symbol) {
      res.status(400).json({ detail: "Symbol is required for walk-forward replay." });
      return;
    }
    const result = await runVaultWalkForward({
      actingUser: admin,
      symbol,
      timeframe: body.timeframe,
      spreadBps: typeof body.spreadBps === "number" ? body.spreadBps : undefined,
      rrTarget: typeof body.rrTarget === "number" ? body.rrTarget : undefined,
    });
    res.json({ replay: result });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.post("/api/admin/signal-vault/:id/ai-review", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const id = decodeURIComponent(String(req.params.id || ""));
    const signal = await reviewVaultSignalWithAi(admin, id);
    await flushIfServerless();
    res.json({ signal, overview: getSignalVaultOverview(admin) });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.put("/api/admin/signal-vault/:id", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const id = decodeURIComponent(String(req.params.id || ""));
    const body = (req.body || {}) as {
      saved?: boolean;
      followUpStatus?: VaultFollowUpStatus;
      adminNotes?: string;
    };
    const validStatuses: VaultFollowUpStatus[] = ["watching", "ready", "placed", "skipped", "closed"];
    const followUpStatus =
      body.followUpStatus && validStatuses.includes(body.followUpStatus)
        ? body.followUpStatus
        : undefined;
    const updated = updateVaultSignalFollowUp(admin, id, {
      saved: typeof body.saved === "boolean" ? body.saved : undefined,
      followUpStatus,
      adminNotes: typeof body.adminNotes === "string" ? body.adminNotes : undefined,
    });
    await flushIfServerless();
    res.json({ signal: updated, overview: getSignalVaultOverview(admin) });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

intelligenceRouter.delete("/api/admin/signal-vault/:id", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const id = decodeURIComponent(String(req.params.id || ""));
    const result = deleteVaultSignal(admin, id);
    await flushIfServerless();
    res.json({ ...result, overview: getSignalVaultOverview(admin) });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});
