import { SignalCategory } from "../shared/cryptoSignalFormat.js";
import type {
  AnalysisDecisionStatus,
  DataQualityReport,
  DealingZoneReport,
  InstitutionalGateResult,
  PublicationEligibility,
  PublicationTrack,
  PublicationWorkflowState,
  ScoreFactorsBreakdown,
  ScoringMethodologyDoc,
} from "./analysisQualification.js";
import type { SignalLifecycleState } from "./signalLifecycle.js";

export type UserRole =
  | "super_admin"
  | "admin"
  | "ceo"
  | "instructor"
  | "investor"
  | "premium_student"
  | "free_student";

export const ALL_USER_ROLES: readonly UserRole[] = [
  "super_admin",
  "admin",
  "ceo",
  "instructor",
  "investor",
  "premium_student",
  "free_student",
] as const;

export const ADMIN_CONSOLE_ROLES: ReadonlySet<UserRole> = new Set([
  "super_admin",
  "admin",
  "ceo",
  "instructor",
]);

export const EXECUTIVE_ADMIN_ROLES: ReadonlySet<UserRole> = new Set([
  "super_admin",
  "admin",
  "ceo",
]);

export const SENIOR_ADMIN_ROLES: ReadonlySet<UserRole> = new Set([
  "super_admin",
  "ceo",
]);

export function isSeniorAdminRole(role: UserRole | string | undefined): boolean {
  if (!role) return false;
  return SENIOR_ADMIN_ROLES.has(normalizeUserRole(role));
}

export function normalizeUserRole(
  rawRole: unknown,
  opts?: { isFirstUser?: boolean; hasActivePremium?: boolean }
): UserRole {
  const clean = String(rawRole || "")
    .trim()
    .toLowerCase();
  if (
    clean === "super_admin" ||
    clean === "admin" ||
    clean === "ceo" ||
    clean === "instructor" ||
    clean === "investor" ||
    clean === "premium_student" ||
    clean === "free_student"
  ) {
    return clean;
  }
  if (clean === "admin") {
    return opts?.isFirstUser ? "super_admin" : "admin";
  }
  if (clean === "member" || clean === "student") {
    return opts?.hasActivePremium ? "premium_student" : "free_student";
  }
  return opts?.isFirstUser ? "super_admin" : "free_student";
}

/**
 * Emails listed in DPX_ADMIN_EMAILS (comma or space separated) are granted
 * super_admin on registration and re-checked on every sign-in, so an admin
 * account survives a database reset or a re-created user row.
 */
export function parseAdminEmailAllowlist(raw = process.env.DPX_ADMIN_EMAILS): Set<string> {
  return new Set(
    String(raw ?? "")
      .split(/[,\s]+/)
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.includes("@"))
  );
}

export function isAllowlistedAdminEmail(email: string | undefined | null): boolean {
  const clean = String(email ?? "").trim().toLowerCase();
  if (!clean) return false;
  return parseAdminEmailAllowlist().has(clean);
}

/** Role to assign when the email is on the admin allowlist, else the fallback. */
export function resolveRoleForEmail(
  email: string | undefined | null,
  fallback: UserRole
): UserRole {
  return isAllowlistedAdminEmail(email) ? "super_admin" : fallback;
}

export function isStaffRole(role: UserRole | string | undefined): boolean {
  if (!role) return false;
  return ADMIN_CONSOLE_ROLES.has(normalizeUserRole(role));
}

export function isExecutiveAdminRole(role: UserRole | string | undefined): boolean {
  if (!role) return false;
  return EXECUTIVE_ADMIN_ROLES.has(normalizeUserRole(role));
}

export function isDirectMessageExec(role: UserRole | string | undefined): boolean {
  if (!role) return false;
  const r = normalizeUserRole(role);
  return r === "ceo" || r === "super_admin";
}

export function canUsePrivateAdminAi(role: UserRole | string | undefined): boolean {
  return isExecutiveAdminRole(role);
}

export function canPublishSignals(role: UserRole | string | undefined): boolean {
  return isStaffRole(role);
}

export function canManageAcademyCourses(role: UserRole | string | undefined): boolean {
  return isStaffRole(role);
}

export function canManageUsersAndBilling(role: UserRole | string | undefined): boolean {
  return isExecutiveAdminRole(role);
}

export function canAssignUserRoles(role: UserRole | string | undefined): boolean {
  return isSeniorAdminRole(role);
}

export function canAccessPremiumContent(input: {
  role?: UserRole | string;
  membershipTier?: string;
  premiumExpiresAt?: string;
}): boolean {
  const role = normalizeUserRole(input.role);
  if (isStaffRole(role) || role === "investor") return true;
  if (role === "premium_student" || input.membershipTier === "premium") {
    if (!input.premiumExpiresAt) {
      return role === "premium_student";
    }
    const exp = Date.parse(input.premiumExpiresAt);
    return Number.isFinite(exp) ? exp > Date.now() : false;
  }
  return false;
}

export function roleDisplayLabel(role: UserRole | string | undefined): string {
  switch (normalizeUserRole(role)) {
    case "super_admin":
      return "Super Admin";
    case "admin":
      return "Admin";
    case "ceo":
      return "CEO";
    case "instructor":
      return "Instructor";
    case "investor":
      return "Investor";
    case "premium_student":
      return "VIP Member";
    default:
      return "DPX Member";
  }
}

export interface SignalFrozenSnapshot {
  frozenAt: string;
  direction: "BUY" | "SELL";
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2?: string;
  takeProfit3?: string;
  reason?: string;
}

export interface SignalSnapshotMetadataSummary {
  snapshotId: string;
  timeframe: string;
  provider: string;
  candleStartTimestamp: string;
  candleEndTimestamp: string;
  latestCompletedCandleTime: string;
  analysisTimestamp: string;
}

export interface PublishedSignalRecord {
  id: string;
  symbol: string;
  category: SignalCategory;
  direction: "BUY" | "SELL";
  timeframe: string;
  tier: "free" | "premium";
  status: "draft" | "under_review" | "approved" | "published" | "archived";
  workflowState?: PublicationWorkflowState;
  outcomeStatus: "ACTIVE" | "TP_HIT" | "SL_HIT" | "INVALIDATED" | "EXPIRED" | "CLOSED" | "MISSED_ENTRY";
  /**
   * Evidence-based lifecycle state. Unlike `outcomeStatus` this records what
   * actually happened to the entry, so a setup that was never filled can never
   * be reported as a stop-out.
   */
  lifecycleState?: SignalLifecycleState;
  entryTriggered?: boolean;
  entryTriggeredAt?: string;
  entryFillPrice?: number | null;
  expiresAt?: string;
  lifecycleReason?: string;
  lifecycleEvidence?: {
    price: number | null;
    source: string;
    fetchedAtIso: string;
    ageMs: number;
    stale: boolean;
    spreadBps?: number | null;
    bid?: number | null;
    ask?: number | null;
  } | null;
  lastLifecycleCheckAt?: string;
  publicationTrack?: PublicationTrack;
  analysisStatus?: AnalysisDecisionStatus;
  confidenceScore: number;
  directionalConfidence?: number;
  setupQuality?: number;
  scoreFactors?: ScoreFactorsBreakdown;
  snapshotId?: string;
  versionNumber?: number;
  snapshotMetadata?: SignalSnapshotMetadataSummary;
  historicalSnapshotFrozen?: SignalFrozenSnapshot;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
  previewSummary: string;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2?: string;
  takeProfit3?: string;
  estimatedDuration?: string;
  isLongTermSetup?: boolean;
  leverage?: string;
  breakevenRule?: string;
  capitalAllocationPct?: string;
  executionNote?: string;
  riskRewardRatio: string;
  invalidationLevel: string;
  marketContext: string;
  educationalExplanation: string;
  ictSmcEvidence: string[];
  chartImageUrl?: string;
  createdById: string;
  createdByName: string;
  approvedById?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
  comments: Array<{
    id: string;
    userId: string;
    userName: string;
    userHandle: string;
    userRole: UserRole;
    text: string;
    createdAt: string;
  }>;
}

export interface PublicSignalView {
  id: string;
  symbol: string;
  category: PublishedSignalRecord["category"];
  direction: "BUY" | "SELL" | "LOCKED";
  timeframe: string;
  tier: "free" | "premium";
  status: PublishedSignalRecord["status"];
  workflowState?: PublicationWorkflowState;
  outcomeStatus: PublishedSignalRecord["outcomeStatus"];
  lifecycleState: SignalLifecycleState | null;
  entryTriggered: boolean;
  entryTriggeredAt: string | null;
  entryFillPrice: number | null;
  expiresAt: string | null;
  lifecycleReason: string | null;
  lifecycleEvidence: PublishedSignalRecord["lifecycleEvidence"];
  lastLifecycleCheckAt: string | null;
  publicationTrack?: PublicationTrack;
  analysisStatus?: AnalysisDecisionStatus;
  confidenceScore: number | null;
  directionalConfidence: number | null;
  setupQuality: number | null;
  scoreFactors: ScoreFactorsBreakdown | null;
  snapshotId?: string;
  versionNumber?: number;
  snapshotMetadata?: SignalSnapshotMetadataSummary | null;
  historicalSnapshotFrozen?: SignalFrozenSnapshot | null;
  institutionalGate: InstitutionalGateResult | null;
  dataQuality: DataQualityReport | null;
  dealingZone: DealingZoneReport | null;
  publicationEligibility: PublicationEligibility | null;
  previewSummary: string;
  locked: boolean;
  entryZone: string | null;
  stopLoss: string | null;
  takeProfit1: string | null;
  takeProfit2: string | null;
  takeProfit3: string | null;
  estimatedDuration: string | null;
  isLongTermSetup: boolean;
  leverage: string | null;
  breakevenRule: string | null;
  capitalAllocationPct: string | null;
  executionNote: string | null;
  riskRewardRatio: string | null;
  invalidationLevel: string | null;
  marketContext: string | null;
  educationalExplanation: string | null;
  ictSmcEvidence: string[];
  chartImageUrl: string | null;
  createdByName: string;
  publishedAt?: string;
  createdAt: string;
  commentsCount: number;
  comments: PublishedSignalRecord["comments"];
}

/**
 * Strict server-side paywall sanitization.
 * Free users NEVER receive locked entry/SL/TP/R:R/evidence fields over the wire.
 */
export function sanitizeSignalForUser(
  signal: PublishedSignalRecord,
  hasPremiumAccess: boolean
): PublicSignalView {
  const locked = signal.tier === "premium" && !hasPremiumAccess;
  if (locked) {
    return {
      id: signal.id,
      symbol: signal.symbol,
      category: signal.category,
      direction: "LOCKED",
      timeframe: signal.timeframe,
      tier: signal.tier,
      status: signal.status,
      workflowState: signal.workflowState,
      outcomeStatus: signal.outcomeStatus,
      lifecycleState: signal.lifecycleState ?? null,
      entryTriggered: Boolean(signal.entryTriggered),
      entryTriggeredAt: signal.entryTriggeredAt ?? null,
      entryFillPrice: signal.entryFillPrice ?? null,
      expiresAt: signal.expiresAt ?? null,
      lifecycleReason: signal.lifecycleReason ?? null,
      lifecycleEvidence: signal.lifecycleEvidence ?? null,
      lastLifecycleCheckAt: signal.lastLifecycleCheckAt ?? null,
      publicationTrack: signal.publicationTrack ?? "approved_signal",
      analysisStatus: signal.analysisStatus,
      confidenceScore: null,
      directionalConfidence: null,
      setupQuality: null,
      scoreFactors: null,
      snapshotId: signal.snapshotId,
      versionNumber: signal.versionNumber,
      snapshotMetadata: null,
      historicalSnapshotFrozen: null,
      institutionalGate: null,
      dataQuality: null,
      dealingZone: null,
      publicationEligibility: null,
      previewSummary: signal.previewSummary,
      locked: true,
      entryZone: null,
      stopLoss: null,
      takeProfit1: null,
      takeProfit2: null,
      takeProfit3: null,
      estimatedDuration: signal.estimatedDuration ?? null,
      isLongTermSetup: Boolean(signal.isLongTermSetup),
      leverage: null,
      breakevenRule: null,
      capitalAllocationPct: null,
      executionNote: null,
      riskRewardRatio: null,
      invalidationLevel: null,
      marketContext: null,
      educationalExplanation: null,
      ictSmcEvidence: [],
      chartImageUrl: null,
      createdByName: signal.createdByName,
      publishedAt: signal.publishedAt,
      createdAt: signal.createdAt,
      commentsCount: signal.comments.length,
      comments: [],
    };
  }

  return {
    id: signal.id,
    symbol: signal.symbol,
    category: signal.category,
    direction: signal.direction,
    timeframe: signal.timeframe,
    tier: signal.tier,
    status: signal.status,
    workflowState: signal.workflowState,
    outcomeStatus: signal.outcomeStatus,
    lifecycleState: signal.lifecycleState ?? null,
    entryTriggered: Boolean(signal.entryTriggered),
    entryTriggeredAt: signal.entryTriggeredAt ?? null,
    entryFillPrice: signal.entryFillPrice ?? null,
    expiresAt: signal.expiresAt ?? null,
    lifecycleReason: signal.lifecycleReason ?? null,
    lifecycleEvidence: signal.lifecycleEvidence ?? null,
    lastLifecycleCheckAt: signal.lastLifecycleCheckAt ?? null,
    publicationTrack: signal.publicationTrack ?? "approved_signal",
    analysisStatus: signal.analysisStatus,
    confidenceScore: signal.confidenceScore,
    directionalConfidence: signal.directionalConfidence ?? signal.confidenceScore,
    setupQuality: signal.setupQuality ?? null,
    scoreFactors: signal.scoreFactors ?? null,
    snapshotId: signal.snapshotId,
    versionNumber: signal.versionNumber,
    snapshotMetadata: signal.snapshotMetadata ?? null,
    historicalSnapshotFrozen: signal.historicalSnapshotFrozen ?? null,
    institutionalGate: signal.institutionalGate ?? null,
    dataQuality: signal.dataQuality ?? null,
    dealingZone: signal.dealingZone ?? null,
    publicationEligibility: signal.publicationEligibility ?? null,
    previewSummary: signal.previewSummary,
    locked: false,
    entryZone: signal.entryZone,
    stopLoss: signal.stopLoss,
    takeProfit1: signal.takeProfit1,
    takeProfit2: signal.takeProfit2 ?? null,
    takeProfit3: signal.takeProfit3 ?? null,
    estimatedDuration: signal.estimatedDuration ?? null,
    isLongTermSetup: Boolean(signal.isLongTermSetup),
    leverage: signal.leverage ?? null,
    breakevenRule: signal.breakevenRule ?? null,
    capitalAllocationPct: signal.capitalAllocationPct ?? null,
    executionNote: signal.executionNote ?? null,
    riskRewardRatio: signal.riskRewardRatio,
    invalidationLevel: signal.invalidationLevel,
    marketContext: signal.marketContext,
    educationalExplanation: signal.educationalExplanation,
    ictSmcEvidence: [...signal.ictSmcEvidence],
    chartImageUrl: signal.chartImageUrl ?? null,
    createdByName: signal.createdByName,
    publishedAt: signal.publishedAt,
    createdAt: signal.createdAt,
    commentsCount: signal.comments.length,
    comments: signal.comments.slice(-50),
  };
}
