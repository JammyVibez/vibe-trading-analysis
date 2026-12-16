import assert from "node:assert/strict";
import test from "node:test";
import { buildRadarSnapshotFromReport, inferSignalCategoryFromSymbol } from "./aiAlertEngine.js";
import { IctAnalysisReport } from "./ictEngine.js";
import {
  addNotification,
  getNotificationById,
  runWithUserContext,
} from "./journalStore.js";
import { createApiApp } from "../app.js";

test("inferSignalCategoryFromSymbol maps asset classes accurately", () => {
  assert.equal(inferSignalCategoryFromSymbol("BTCUSDT"), "Crypto");
  assert.equal(inferSignalCategoryFromSymbol("XAUUSD"), "Gold");
  assert.equal(inferSignalCategoryFromSymbol("EURUSD"), "Forex");
  assert.equal(inferSignalCategoryFromSymbol("SPY"), "Indices");
  assert.equal(inferSignalCategoryFromSymbol("NVDA"), "Stocks");
});

test("buildRadarSnapshotFromReport extracts 3 TPs, duration, and ICT/SMC metadata", () => {
  const mockReport = {
    id: "ict_test_1",
    createdAt: "2026-12-10T10:00:00.000Z",
    symbol: "BTCUSDT",
    timeframe: "15m",
    source: "Binance Spot",
    lastPrice: 102450,
    atr14: 240,
    dailyBias: "Bullish",
    weeklyBias: "Bullish",
    htfBias: "Bullish",
    htfTimeframe: "1h",
    marketStructure: {
      trend: "Bullish (HH/HL)",
      swings: [],
      events: [],
      latestEvent: "Bullish BOS above 102,200",
    },
    liquidity: {
      pools: [],
      sweeps: [],
      nearestBsl: null,
      nearestSsl: null,
      pdh: 103800,
      pdl: 100900,
      pwh: null,
      pwl: null,
      nearestTarget: "BSL 103,800",
    },
    imbalances: { fvgs: [], ifvgs: [], volumeImbalances: [], displacements: [] },
    institutionalZones: { orderBlocks: [], breakerBlocks: [], mitigationBlocks: [], rejectionBlocks: [] },
    premiumDiscount: {
      dealingRangeHigh: 103500,
      dealingRangeLow: 101200,
      equilibrium50: 102350,
      currentZone: "Discount",
      inOteZone: true,
      oteLow: 101700,
      oteHigh: 102000,
      oteSweetSpot705: 101850,
      fibLevels: [],
    },
    advanced: {
      amdPhase: "Distribution",
      amdDetail: "Expansion higher",
      judasSwing: "None",
      inducement: "Minor",
      turtleSoup: "None",
      smtDivergence: null,
    },
    sessions: { currentUtcHour: 13, activeSessions: ["New York"], inKillZone: true, windows: [], asianRange: null },
    sequenceSteps: [],
    drawings: [],
    setup: {
      instrument: "BTCUSDT",
      action: "BUY",
      marketDirection: "Bullish",
      higherTimeframeBias: "Bullish",
      setupType: "SSL Sweep + Discount FVG Displacement",
      entryZone: { low: 102150, high: 102350, triggerPrice: 102250 },
      entryConfirmationConditions: ["15m displacement close above 102,200"],
      stopLoss: 101750,
      takeProfit1: 103100,
      takeProfit2: 103600,
      takeProfit3: 104200,
      riskRewardRatio: 3.1,
      estimatedDuration: "1–3 hours",
      horizonCategory: "intraday_1_4h",
      isLongTermSetup: false,
      positionSizing: {
        accountBalance: 1000,
        accountCurrency: "USD",
        riskPct: 1,
        riskUsd: 10,
        entryPrice: 102250,
        stopLossPrice: 101750,
        stopDistance: 500,
        stopDistancePct: 0.49,
        stopDistancePipsOrPoints: 500,
        recommendedQuantity: 0.02,
        recommendedLotsOrUnitsText: "0.02 BTC ($10 risk)",
        estimatedSpreadCostUsd: 0.5,
        estimatedCommissionUsd: 0.5,
        totalEstimatedCostUsd: 1,
        netRiskAfterCostsUsd: 9,
        specs: {
          assetClass: "crypto",
          contractSize: 1,
          pipSize: 1,
          unitLabel: "BTC",
          estimatedSpreadBps: 2,
          commissionPerRoundTurnPct: 0.05,
        },
      },
      keyInvalidationLevel: 101700,
      supportingConcepts: ["SSL Sweep", "Bullish FVG", "OTE Discount"],
      reasonsFor: ["HTF 1H aligned bullish", "Discount OTE confluence"],
      reasonsAgainst: ["Approaching PDH resistance"],
      confidenceScore: 86,
      timeframe: "15m",
      timestamp: "2026-12-10T10:00:00.000Z",
    },
    bars: [],
    quant: {
      quantBias: "Bullish",
    } as any,
    pineScript: "",
  } as unknown as IctAnalysisReport;

  const snap = buildRadarSnapshotFromReport(mockReport, {
    aiHeadline: "BTCUSDT 15m Discount FVG Sweep",
    aiReasoning: "Strong NY killzone displacement after SSL sweep.",
    aiProviderLabel: "Gemini",
  });

  assert.equal(snap.symbol, "BTCUSDT");
  assert.equal(snap.category, "Crypto");
  assert.equal(snap.action, "BUY");
  assert.equal(snap.takeProfit1, "103,100");
  assert.equal(snap.takeProfit2, "103,600");
  assert.equal(snap.takeProfit3, "104,200");
  assert.equal(snap.estimatedDuration, "1–3 hours");
  assert.equal(snap.isLongTermSetup, false);
  assert.equal(snap.invalidationLevel, "101,700");
  assert.equal(snap.inOteZone, true);
  assert.equal(snap.recommendedLotsOrUnitsText, "0.02 BTC ($10 risk)");
});

test("Admin radar overview & direct publish-signal endpoints enforce RBAC and drive premium signals", async () => {
  const app = await createApiApp({ attachErrorHandler: true });
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  try {
    const addr = server.address() as import("node:net").AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Register first user -> super_admin (or log in if state already has users)
    const uniqueSuffix = Date.now();
    const adminReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: `radartest_admin_${uniqueSuffix}@dpx.local`,
        password: "StrongPassword!123",
        displayName: "Radar Exec",
      }),
    });
    const adminAuth = (await adminReg.json()) as {
      user: { id: string; role: string };
      token?: string;
    };

    const secondReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: `radartest_student_${uniqueSuffix}@dpx.local`,
        password: "StrongPassword!123",
        displayName: "Free Student",
      }),
    });
    const studentAuth = (await secondReg.json()) as {
      user: { id: string; role: string };
      token?: string;
    };

    // Unauthenticated or non-admin student is blocked (403)
    const deniedResp = await fetch(`${baseUrl}/api/admin/radar/notifications/ntf_missing/overview`, {
      headers: studentAuth.token ? { "X-DPX-Session": studentAuth.token } : {},
    });
    assert.equal(deniedResp.status, 403);

    if (adminAuth.user?.role === "super_admin" || adminAuth.user?.role === "admin" || adminAuth.user?.role === "ceo") {
      // Seed an admin radar notification directly in this admin's workspace
      const seeded = runWithUserContext(adminAuth.user.id, () =>
        addNotification({
          kind: "trade_signal",
          bias: "Bullish",
          action: "BUY",
          symbol: "ETHUSDT",
          timeframe: "15m",
          title: "ETHUSDT 15m Discount Swept Setup",
          message: "Live price 3,120 · Bullish 85% confluence",
          confidenceScore: 85,
          entryZone: "3,105 – 3,125",
          stopLoss: "3,065",
          takeProfit: "3,210",
          riskRewardRatio: 2.6,
          source: "Binance Spot · AI (Gemini)",
          aiReasoning: "HTF 1H aligned bullish with fresh 15m FVG displacement.",
          targetTab: "admin",
          adminOnlyRadar: true,
          radarAnalysisSnapshot: {
            symbol: "ETHUSDT",
            timeframe: "15m",
            category: "Crypto",
            source: "Binance Spot",
            lastPrice: 3120,
            scannedAt: new Date().toISOString(),
            bias: "Bullish",
            action: "BUY",
            setupType: "SSL Sweep + Bullish FVG",
            confidenceScore: 85,
            htfBias: "Bullish",
            htfTimeframe: "1h",
            dailyBias: "Bullish",
            weeklyBias: "Neutral",
            marketStructureTrend: "Bullish (HH/HL)",
            latestStructureEvent: "Bullish BOS above 3,115",
            currentZone: "Discount",
            inOteZone: true,
            equilibrium50: 3110,
            amdPhase: "Distribution",
            entryZone: "3,105 – 3,125",
            entryLow: 3105,
            entryHigh: 3125,
            triggerPrice: 3115,
            stopLoss: "3,065",
            takeProfit1: "3,220",
            takeProfit2: "3,265",
            takeProfit3: "3,310",
            riskRewardRatio: 2.1,
            invalidationLevel: "3,060",
            estimatedDuration: "1–3 hours",
            horizonCategory: "intraday_1_4h",
            isLongTermSetup: false,
            reasonsFor: ["SSL swept below Asian low", "15m FVG respected"],
            reasonsAgainst: ["ETH/BTC intraday resistance"],
            supportingConcepts: ["SSL Sweep", "Bullish FVG", "OTE"],
            entryConfirmations: ["Hold above 3,110 on 15m close"],
            nearestTarget: "BSL 3,220",
            aiHeadline: "ETHUSDT 15m Discount Swept Setup",
            aiReasoning: "HTF 1H aligned bullish with fresh 15m FVG displacement.",
          },
          dedupeMinutes: 0,
        })
      );
      assert.ok(seeded, "Seeded radar notification should exist");

      const overviewResp = await fetch(
        `${baseUrl}/api/admin/radar/notifications/${seeded!.id}/overview`,
        {
          headers: adminAuth.token ? { "X-DPX-Session": adminAuth.token } : {},
        }
      );
      assert.equal(overviewResp.status, 200);
      const overviewBody = (await overviewResp.json()) as {
        overview: { symbol: string; takeProfit1: string; takeProfit2?: string; takeProfit3?: string };
      };
      assert.equal(overviewBody.overview.symbol, "ETHUSDT");
      assert.equal(overviewBody.overview.takeProfit1, "3,220");
      assert.equal(overviewBody.overview.takeProfit3, "3,310");

      const publishResp = await fetch(
        `${baseUrl}/api/admin/radar/notifications/${seeded!.id}/publish-signal`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(adminAuth.token ? { "X-DPX-Session": adminAuth.token } : {}),
          },
          body: JSON.stringify({ tier: "premium" }),
        }
      );
      assert.equal(publishResp.status, 201);
      const pubBody = (await publishResp.json()) as {
        signal: { id: string; symbol: string; tier: string; status: string; takeProfit3?: string };
        notification: { radarAnalysisSnapshot?: { publishedSignalId?: string; publishedTier?: string } };
      };
      assert.equal(pubBody.signal.symbol, "ETHUSDT");
      assert.equal(pubBody.signal.tier, "premium");
      assert.equal(pubBody.signal.status, "published");
      assert.equal(pubBody.signal.takeProfit3, "3,310");
      assert.equal(pubBody.notification.radarAnalysisSnapshot?.publishedSignalId, pubBody.signal.id);
      assert.equal(pubBody.notification.radarAnalysisSnapshot?.publishedTier, "premium");

      const storedAfter = runWithUserContext(adminAuth.user.id, () => getNotificationById(seeded!.id));
      assert.equal(storedAfter?.isRead, true);

      // Signal action buttons: Mark TP_HIT, comment, archive, delete
      const tpPatchResp = await fetch(`${baseUrl}/api/admin/signals/${pubBody.signal.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(adminAuth.token ? { "X-DPX-Session": adminAuth.token } : {}),
        },
        body: JSON.stringify({ outcomeStatus: "TP_HIT" }),
      });
      assert.equal(tpPatchResp.status, 200);
      const tpPatchBody = (await tpPatchResp.json()) as {
        signal: { id: string; outcomeStatus: string };
      };
      assert.equal(tpPatchBody.signal.outcomeStatus, "TP_HIT");

      const commentResp = await fetch(`${baseUrl}/api/signals/${pubBody.signal.id}/comments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(adminAuth.token ? { "X-DPX-Session": adminAuth.token } : {}),
        },
        body: JSON.stringify({ text: "TP1 hit cleanly from London sweep." }),
      });
      assert.equal(commentResp.status, 200);

      const archiveResp = await fetch(`${baseUrl}/api/admin/signals/${pubBody.signal.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(adminAuth.token ? { "X-DPX-Session": adminAuth.token } : {}),
        },
        body: JSON.stringify({ status: "archived" }),
      });
      assert.equal(archiveResp.status, 200);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Convex schema mismatch / Server Error detection triggers legacy fallback cleanly", async () => {
  const { isMissingConvexFunctionError } = await import("./journalStore.js");
  const { buildCompactSnapshotJson } = await import("./platformStore.js");

  assert.equal(
    isMissingConvexFunctionError(new Error("[Request ID: 10878b0e1bd11aa0] Server Error")),
    true
  );
  assert.equal(
    isMissingConvexFunctionError(new Error("ArgumentValidationError: Object contains extra field `takeProfit3`")),
    true
  );
  assert.equal(isMissingConvexFunctionError(new Error("ECONNREFUSED 127.0.0.1:443")), false);

  const compact = buildCompactSnapshotJson();
  assert.ok(Buffer.byteLength(compact, "utf8") <= 850_000);
});

test("Non-Crypto signals (Forex/Indices) omit leverage, populate breakevenRule & 1% risk, and paywall breakevenRule for Free users", async () => {
  const { createOrDraftAdminSignal } = await import("./platformStore.js");
  const { sanitizeSignalForUser } = await import("./rbac.js");

  const adminUser = {
    id: "usr_fx_test_admin",
    email: "fxadmin@dpx.local",
    displayName: "FX Admin",
    handle: "fxadmin",
    bio: "",
    avatarColor: "#10b981",
    role: "super_admin" as const,
    emailVerified: true,
    onboardingStep: 11,
    learningInterests: ["Forex", "Indices"],
    learningGoals: ["Execution"],
    membershipTier: "premium" as const,
    xpPoints: 100,
    streakDays: 1,
    followedUserIds: [],
    remindedClassIds: [],
    notificationSettings: {
      signals: true,
      community: true,
      academy: true,
      directMessages: true,
      announcements: true,
      economicAlerts: true,
      breakingNews: true,
      emailAlerts: false,
    },
    privacySettings: {
      showProfilePublicly: true,
      allowDirectMessages: true,
      showProgressOnLeaderboard: true,
    },
    experienceLevel: "Systematic" as const,
    tradingStyle: "Intraday" as const,
    preferredMarkets: ["Forex"],
    preferredPlatform: "TradingView" as const,
    preferredAnalysisMode: "ict_smc" as const,
    defaultRiskPct: 1,
    startingCapitalUsd: 1000,
    accountCurrency: "USD",
    onboardingCompleted: true,
    authProvider: "password" as const,
    hasPassword: true,
    isBanned: false,
    isMuted: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const fxSignal = createOrDraftAdminSignal(adminUser, {
    symbol: "EURUSD",
    category: "Forex",
    direction: "BUY",
    timeframe: "15m",
    tier: "premium",
    status: "draft",
    confidenceScore: 84,
    previewSummary: "EURUSD 15m London sweep",
    entryZone: "1.0850",
    stopLoss: "1.0815",
    takeProfit1: "1.0920",
    takeProfit2: "1.0965",
    leverage: "20X", // Should be stripped because Forex does not use leverage
    riskRewardRatio: "1:2.0",
    invalidationLevel: "1.0815",
    marketContext: "London sweep",
    educationalExplanation: "15m FVG displacement.",
  });

  assert.equal(fxSignal.leverage, undefined);
  assert.equal(fxSignal.breakevenRule, "Move SL to BE @ 1.0850 once TP1 hits");
  assert.equal(fxSignal.capitalAllocationPct, undefined);

  const lockedView = sanitizeSignalForUser(fxSignal, false);
  assert.equal(lockedView.locked, true);
  assert.equal(lockedView.leverage, null);
  assert.equal(lockedView.breakevenRule, null);
  assert.equal(lockedView.entryZone, null);

  const unlockedView = sanitizeSignalForUser(fxSignal, true);
  assert.equal(unlockedView.locked, false);
  assert.equal(unlockedView.leverage, null);
  assert.equal(unlockedView.breakevenRule, "Move SL to BE @ 1.0850 once TP1 hits");
});


