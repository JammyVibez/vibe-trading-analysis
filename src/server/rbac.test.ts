import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessPremiumContent,
  canAssignUserRoles,
  canManageUsersAndBilling,
  canUsePrivateAdminAi,
  isExecutiveAdminRole,
  isSeniorAdminRole,
  isStaffRole,
  normalizeUserRole,
  PublishedSignalRecord,
  sanitizeSignalForUser,
} from "./rbac.js";

test("normalizeUserRole maps legacy and canonical roles safely", () => {
  assert.equal(normalizeUserRole("super_admin"), "super_admin");
  assert.equal(normalizeUserRole("ceo"), "ceo");
  assert.equal(normalizeUserRole("instructor"), "instructor");
  assert.equal(normalizeUserRole("member", { hasActivePremium: false }), "free_student");
  assert.equal(normalizeUserRole("member", { hasActivePremium: true }), "premium_student");
  assert.equal(normalizeUserRole(undefined, { isFirstUser: true }), "super_admin");
  assert.equal(normalizeUserRole(undefined, { isFirstUser: false }), "free_student");
});

test("RBAC staff & private AI gates isolate students from Admin AI Studio", () => {
  assert.equal(isStaffRole("super_admin"), true);
  assert.equal(isStaffRole("admin"), true);
  assert.equal(isStaffRole("ceo"), true);
  assert.equal(isStaffRole("instructor"), true);
  assert.equal(isStaffRole("premium_student"), false);
  assert.equal(isStaffRole("free_student"), false);

  assert.equal(canUsePrivateAdminAi("super_admin"), true);
  assert.equal(canUsePrivateAdminAi("admin"), true);
  assert.equal(canUsePrivateAdminAi("ceo"), true);
  assert.equal(canUsePrivateAdminAi("instructor"), false);
  assert.equal(canUsePrivateAdminAi("premium_student"), false);
  assert.equal(canUsePrivateAdminAi("free_student"), false);

  assert.equal(isExecutiveAdminRole("ceo"), true);
  assert.equal(isExecutiveAdminRole("instructor"), false);
});

test("CEO holds full senior admin functionality alongside Super Admin", () => {
  assert.equal(isSeniorAdminRole("super_admin"), true);
  assert.equal(isSeniorAdminRole("ceo"), true);
  assert.equal(isSeniorAdminRole("admin"), false);
  assert.equal(isSeniorAdminRole("instructor"), false);
  assert.equal(isSeniorAdminRole("free_student"), false);

  assert.equal(canAssignUserRoles("super_admin"), true);
  assert.equal(canAssignUserRoles("ceo"), true);
  assert.equal(canAssignUserRoles("admin"), false);
  assert.equal(canAssignUserRoles("instructor"), false);
  assert.equal(canAssignUserRoles("premium_student"), false);

  assert.equal(canManageUsersAndBilling("ceo"), true);
  assert.equal(canManageUsersAndBilling("super_admin"), true);
});

test("canAccessPremiumContent enforces expiry timestamp dynamically", () => {
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();

  assert.equal(canAccessPremiumContent({ role: "free_student", membershipTier: "free" }), false);
  assert.equal(
    canAccessPremiumContent({ role: "premium_student", membershipTier: "premium", premiumExpiresAt: future }),
    true
  );
  assert.equal(
    canAccessPremiumContent({ role: "premium_student", membershipTier: "premium", premiumExpiresAt: past }),
    false
  );
  assert.equal(canAccessPremiumContent({ role: "instructor", membershipTier: "free" }), true);
});

test("sanitizeSignalForUser strips locked premium fields from Free students", () => {
  const premiumSignal: PublishedSignalRecord = {
    id: "sig_123",
    symbol: "BTCUSDT",
    category: "Crypto",
    direction: "BUY",
    timeframe: "4h",
    tier: "premium",
    status: "published",
    outcomeStatus: "ACTIVE",
    confidenceScore: 88,
    previewSummary: "BTC sweeping 4H liquidity below Monday low.",
    entryZone: "102,450 - 102,700",
    stopLoss: "101,800",
    takeProfit1: "103,800",
    takeProfit2: "104,500",
    takeProfit3: "105,400",
    estimatedDuration: "1–4 hours",
    isLongTermSetup: false,
    riskRewardRatio: "1:3.2",
    invalidationLevel: "101,750",
    marketContext: "4H Discount FVG + SSL Sweep",
    educationalExplanation: "Notice how sell-side liquidity was swept prior to displacement.",
    ictSmcEvidence: ["SSL Sweep", "Bullish FVG", "HTF Alignment"],
    chartImageUrl: "https://example.com/chart.png",
    createdById: "usr_admin",
    createdByName: "Hamza",
    publishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    comments: [
      {
        id: "c1",
        userId: "u2",
        userName: "Ada",
        userHandle: "ada",
        userRole: "premium_student",
        text: "Clear FVG retest!",
        createdAt: new Date().toISOString(),
      },
    ],
  };

  const freeView = sanitizeSignalForUser(premiumSignal, false);
  assert.equal(freeView.locked, true);
  assert.equal(freeView.direction, "LOCKED");
  assert.equal(freeView.entryZone, null);
  assert.equal(freeView.stopLoss, null);
  assert.equal(freeView.takeProfit1, null);
  assert.equal(freeView.takeProfit2, null);
  assert.equal(freeView.takeProfit3, null);
  assert.equal(freeView.riskRewardRatio, null);
  assert.equal(freeView.invalidationLevel, null);
  assert.equal(freeView.educationalExplanation, null);
  assert.deepEqual(freeView.ictSmcEvidence, []);
  assert.deepEqual(freeView.comments, []);
  assert.equal(freeView.commentsCount, 1);

  const premiumView = sanitizeSignalForUser(premiumSignal, true);
  assert.equal(premiumView.locked, false);
  assert.equal(premiumView.direction, "BUY");
  assert.equal(premiumView.entryZone, "102,450 - 102,700");
  assert.equal(premiumView.stopLoss, "101,800");
  assert.equal(premiumView.takeProfit1, "103,800");
  assert.equal(premiumView.takeProfit3, "105,400");
  assert.equal(premiumView.estimatedDuration, "1–4 hours");
  assert.equal(premiumView.ictSmcEvidence.length, 3);
  assert.equal(premiumView.comments.length, 1);
});
