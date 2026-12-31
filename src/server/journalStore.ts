import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import {
  createSupabaseBackendClient,
  getSupabaseConfig,
  isMissingSupabaseTableError,
  type SupabaseBackendClient,
} from "./supabaseClient.js";
import {
  ALL_USER_ROLES,
  canAccessPremiumContent,
  canAssignUserRoles,
  isDirectMessageExec,
  isExecutiveAdminRole,
  isSeniorAdminRole,
  isStaffRole,
  normalizeUserRole,
  resolveRoleForEmail,
  type UserRole,
} from "./rbac.js";
import type { SignalCategory } from "../shared/cryptoSignalFormat.js";
import type {
  AnalysisDecisionStatus,
  DataQualityReport,
  DealingZoneReport,
  InstitutionalGateResult,
  PublicationEligibility,
  ScoringMethodologyDoc,
} from "./analysisQualification.js";

export type { UserRole };

export type JournalOutcome = "OPEN" | "WON" | "LOST" | "BREAKEVEN" | "EXPIRED" | "SAVED_BY_WAIT";
export type MemoryCategory =
  | "mistake_lesson"
  | "winning_pattern"
  | "user_preference"
  | "market_insight";
export type MemorySourceType = "journal_review" | "chat_memory" | "manual";

export interface JournalEntry {
  id: string;
  userId?: string;
  createdAt: string;
  symbol: string;
  timeframe: string;
  action: "Buy" | "Sell" | "Wait";
  confidence: "Low" | "Medium" | "High";
  visualBias: string;
  quantBias: string;
  aligned: boolean;
  entryZone: string;
  stopLoss: string;
  takeProfit: string;
  holdingPeriod: string;
  riskUsd: number;
  outcome: JournalOutcome;
  pnlPct: number;
  notes: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  hasImage?: boolean;
  brief?: any;
  quant?: any;
  htfQuant?: any;
  scanResults?: any;
  backtest?: any;
  sources?: Array<{ title: string; uri: string }>;
  walletUpdate?: any;
  screenshotReport?: any;
  annotatedChart?: any;
  ictReport?: any;
  imageDataUrl?: string;
  toolsUsed?: string[];
  providerMeta?: {
    providerId: string;
    providerLabel: string;
    model: string;
    failoverNotes?: string[];
  };
}

export type AiProviderId = "gemini" | "openrouter" | "groq" | "openai" | "xai" | "anthropic";

export interface AiProviderRoutingConfig {
  priorityOrder: AiProviderId[];
  enabledProviders: Record<AiProviderId, boolean>;
  modelOverrides: Partial<Record<AiProviderId, string>>;
  autoFailover: boolean;
  updatedAt: string;
}

export interface AgentSession {
  id: string;
  userId?: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: ChatTurn[];
}

export interface TradingMemory {
  id: string;
  userId?: string;
  createdAt: string;
  category: MemoryCategory;
  symbol: string;
  timeframe: string;
  title: string;
  lesson: string;
  mistakeTag?: string;
  sourceType: MemorySourceType;
  sourceRefId?: string;
  importance: number;
}

export type WalletTxType = "profit" | "loss" | "deposit" | "withdrawal" | "reset" | "adjustment";
export type WalletTxSource =
  | "ai_chat"
  | "journal"
  | "manual"
  | "broker_csv"
  | "broker_api"
  | "auto_tracker";

export interface PaperWalletTransaction {
  id: string;
  createdAt: string;
  type: WalletTxType;
  amountUsd: number;
  balanceBefore: number;
  balanceAfter: number;
  symbol?: string;
  timeframe?: string;
  journalEntryId?: string;
  externalRef?: string;
  note: string;
  source: WalletTxSource;
}

export interface PaperWalletState {
  walletId: string;
  startingBalance: number;
  balance: number;
  peakBalance: number;
  totalRealizedProfitUsd: number;
  totalRealizedLossUsd: number;
  netPnlUsd: number;
  netReturnPct: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  currentDrawdownPct: number;
  consecutiveLosses: number;
  tradeCount: number;
  updatedAt: string;
  transactions: PaperWalletTransaction[];
}

export interface LiveReadinessCheck {
  id: string;
  label: string;
  passed: boolean;
  actual: string;
  target: string;
}

export interface LiveReadinessReport {
  verdict: "NOT_READY" | "CAUTION" | "READY_FOR_SMALL_LIVE";
  score: number;
  headline: string;
  recommendedLiveRiskPct: number;
  checks: LiveReadinessCheck[];
  blockers: string[];
  guidance: string;
}

export interface HistoricalAnalysisReport {
  id: string;
  userId?: string;
  createdAt: string;
  kind: "ict_market" | "screenshot";
  symbol: string;
  timeframe: string;
  platform?: string;
  analysisMode?:
    | "ict"
    | "traditional"
    | "combined"
    | "ict_only"
    | "smc_only"
    | "ict_smc"
    | "existing"
    | "all_combined";
  direction: "Bullish" | "Bearish" | "Neutral";
  action: "BUY" | "SELL" | "NO TRADE";
  confidenceScore: number;
  summary: string;
  payload: any;
  imageDataUrl?: string;
}

export interface UserNotificationSettings {
  signals: boolean;
  community: boolean;
  academy: boolean;
  directMessages: boolean;
  announcements: boolean;
  economicAlerts?: boolean;
  breakingNews?: boolean;
  emailAlerts: boolean;
}

export interface UserPrivacySettings {
  showProfilePublicly: boolean;
  allowDirectMessages: boolean;
  showProgressOnLeaderboard: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarColor: string;
  role: UserRole;
  emailVerified: boolean;
  onboardingStep: number;
  learningInterests: string[];
  learningGoals: string[];
  riskDisclosureAcceptedAt?: string;
  teamTitle?: string;
  teamAvailability?: "Online" | "Away" | "Offline";
  teamBio?: string;
  membershipTier: "free" | "premium";
  premiumStartedAt?: string;
  premiumExpiresAt?: string;
  paystackCustomerCode?: string;
  xpPoints: number;
  streakDays: number;
  followedUserIds: string[];
  remindedClassIds: string[];
  notificationSettings: UserNotificationSettings;
  privacySettings: UserPrivacySettings;
  experienceLevel: "Beginner" | "Intermediate" | "Systematic";
  tradingStyle: "Scalp" | "Intraday" | "Swing" | "Position";
  preferredMarkets: string[];
  preferredPlatform: "TradingView" | "MetaTrader" | "Exness" | "Bybit" | "Binance";
  preferredAnalysisMode: "ict_smc" | "ict_only" | "smc_only" | "traditional" | "all_combined";
  defaultRiskPct: number;
  startingCapitalUsd: number;
  accountCurrency: string;
  onboardingCompleted: boolean;
  authProvider?: "password" | "google" | "both";
  hasPassword?: boolean;
  avatarUrl?: string;
  isBanned?: boolean;
  bannedAt?: string;
  banReason?: string;
  isMuted?: boolean;
  mutedUntil?: string;
  muteReason?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredUserRecord extends UserProfile {
  passwordHash: string;
  googleSub?: string;
  emailVerificationCodeHash?: string;
  emailVerificationExpiresAt?: string;
  bannedBy?: string;
  mutedBy?: string;
}

interface AuthSessionRecord {
  tokenId: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

interface PasswordResetRecord {
  resetId: string;
  userId: string;
  email: string;
  tokenHash: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
}

interface InternalWalletState {
  walletId: string;
  startingBalance: number;
  balance: number;
  peakBalance: number;
  totalRealizedProfitUsd: number;
  totalRealizedLossUsd: number;
  maxDrawdownPct: number;
  consecutiveLosses: number;
  updatedAt: string;
  transactions: PaperWalletTransaction[];
  importedFillRefs: string[];
}

export type NotificationKind =
  | "trade_signal"
  | "market_opportunity"
  | "outcome_update"
  | "system"
  | "signal_drop"
  | "announcement"
  | "community"
  | "direct_message"
  | "academy"
  | "economic_alert"
  | "breaking_news"
  | "trade_exit_alert";

export interface RadarScannedAnalysisSnapshot {
  symbol: string;
  timeframe: string;
  category: SignalCategory;
  source: string;
  lastPrice: number;
  scannedAt: string;
  bias: "Bullish" | "Bearish" | "Neutral";
  action: "BUY" | "SELL" | "WAIT";
  setupType: string;
  confidenceScore: number;
  htfBias: "Bullish" | "Bearish" | "Neutral";
  htfTimeframe: string;
  dailyBias: "Bullish" | "Bearish" | "Neutral";
  weeklyBias: "Bullish" | "Bearish" | "Neutral";
  marketStructureTrend: string;
  latestStructureEvent: string;
  currentZone: string;
  inOteZone: boolean;
  equilibrium50: number;
  amdPhase: string;
  entryZone: string;
  entryLow: number | null;
  entryHigh: number | null;
  triggerPrice: number | null;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2?: string;
  takeProfit3?: string;
  riskRewardRatio?: number;
  invalidationLevel?: string;
  estimatedDuration?: string;
  horizonCategory?: "scalp_10_30m" | "intraday_1_4h" | "long_term_gt_4h" | "no_trade";
  isLongTermSetup?: boolean;
  longTermExplanation?: string;
  reasonsFor: string[];
  reasonsAgainst: string[];
  supportingConcepts: string[];
  entryConfirmations: string[];
  nearestTarget: string;
  pdh?: number | null;
  pdl?: number | null;
  recommendedLotsOrUnitsText?: string;
  aiHeadline?: string;
  aiReasoning?: string;
  aiProviderLabel?: string;
  publishedSignalId?: string;
  publishedTier?: "free" | "premium";
  publishedAt?: string;
  leverage?: string;
  breakevenRule?: string;
  capitalAllocationPct?: string;
  executionNote?: string;
  chartImageUrl?: string;
  directionalConfidence?: number;
  setupQuality?: number;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
}

export interface TradeNotification {
  id: string;
  userId?: string;
  createdAt: string;
  kind: NotificationKind;
  bias: "Bullish" | "Bearish" | "Neutral";
  action: "BUY" | "SELL" | "WAIT";
  symbol: string;
  timeframe: string;
  title: string;
  message: string;
  confidenceScore: number;
  entryZone?: string;
  stopLoss?: string;
  takeProfit?: string;
  riskRewardRatio?: number;
  leverage?: string;
  breakevenRule?: string;
  capitalAllocationPct?: string;
  executionNote?: string;
  chartImageUrl?: string;
  source?: string;
  aiReasoning?: string;
  targetTab?: string;
  targetContext?: Record<string, string>;
  adminOnlyRadar?: boolean;
  sourceRefId?: string;
  radarAnalysisSnapshot?: RadarScannedAnalysisSnapshot;
  isRead: boolean;
}

export interface AutoAlertPreferences {
  userId: string;
  enabled: boolean;
  intervalMinutes: number;
  minConfidence: number;
  markets: string[];
  timeframes: string[];
  browserPushEnabled: boolean;
  emailAlertsEnabled: boolean;
  lastScanAt?: string;
  updatedAt: string;
}

interface UserWorkspaceData {
  journalEntries: JournalEntry[];
  sessions: Map<string, AgentSession>;
  memories: TradingMemory[];
  analysisReports: HistoricalAnalysisReport[];
  walletState: InternalWalletState;
  notifications: TradeNotification[];
  alertPreferences: AutoAlertPreferences;
}

const notificationBus = new EventEmitter();
notificationBus.setMaxListeners(200);

const DEFAULT_USER_ID = "default_trader";
const IS_VERCEL_RUNTIME = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const DATA_DIR = process.env.DPX_DATA_DIR
  ? path.resolve(process.env.DPX_DATA_DIR)
  : IS_VERCEL_RUNTIME
    ? path.join("/tmp", ".dpx-data")
    : path.resolve(process.cwd(), ".vibe-data");
const STATE_FILE = path.join(DATA_DIR, "state.json");
const LEGACY_TMP_STATE_FILE = "/tmp/vibe_trading_hybrid_state.json";

const userContextStorage = new AsyncLocalStorage<string>();

const usersById = new Map<string, StoredUserRecord>();
const userIdByEmail = new Map<string, string>();
const authSessions = new Map<string, AuthSessionRecord>();
const revokedTokenIds = new Set<string>();
const deletedUserIds = new Set<string>();
const passwordResetsByHash = new Map<string, PasswordResetRecord>();
const workspacesByUser = new Map<string, UserWorkspaceData>();

function getSigningSeedFromEnv(): string {
  return (
    process.env.AUTH_TOKEN_SECRET ||
    process.env.VIBE_TRADING_API_KEY ||
    process.env.GOOGLE_CLIENT_SECRET ||
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.CONVEX_URL ||
    process.env.VITE_CONVEX_URL ||
    ""
  ).trim();
}

function resolveDefaultSigningSecret(): string {
  const seed = getSigningSeedFromEnv();
  if (seed) {
    return crypto.createHash("sha256").update(`dpx_signing_v1:${seed}`).digest("hex");
  }
  if (IS_VERCEL_RUNTIME) {
    const vercelSeed = (
      process.env.VERCEL_PROJECT_ID ||
      process.env.VERCEL_URL ||
      "dpx_vercel_fallback"
    ).trim();
    return crypto.createHash("sha256").update(`dpx_vercel_v1:${vercelSeed}`).digest("hex");
  }
  return crypto.randomBytes(32).toString("hex");
}

let tokenSigningSecret = resolveDefaultSigningSecret();

const VALID_PROVIDER_IDS: AiProviderId[] = [
  "gemini",
  "openrouter",
  "groq",
  "openai",
  "xai",
  "anthropic",
];

const aiProviderRouting: AiProviderRoutingConfig = {
  priorityOrder: [...VALID_PROVIDER_IDS],
  enabledProviders: {
    gemini: true,
    openrouter: true,
    groq: true,
    openai: true,
    xai: true,
    anthropic: true,
  },
  modelOverrides: {},
  autoFailover: true,
  updatedAt: "",
};

let convexClient: SupabaseBackendClient | null = createSupabaseBackendClient();
let convexSynced = false;
let convexWalletReady = false;
let convexSchemaPendingDeploy = false;
let lastConvexError: string | null = null;

function ensureConvexClient(): SupabaseBackendClient | null {
  if (convexClient) return convexClient;
  convexClient = createSupabaseBackendClient();
  return convexClient;
}

function defaultAlertPreferences(userId: string, markets?: string[]): AutoAlertPreferences {
  return {
    userId,
    enabled: true,
    intervalMinutes: 12,
    minConfidence: 80,
    markets: markets && markets.length > 0 ? markets : ["Crypto", "Forex", "Stocks"],
    timeframes: ["15m", "1h", "4h"],
    browserPushEnabled: true,
    emailAlertsEnabled: false,
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyWorkspace(userId: string, startingBalance = 100): UserWorkspaceData {
  const now = new Date().toISOString();
  const sessId = `sess_${userId.slice(0, 8)}_main`;
  const sessionsMap = new Map<string, AgentSession>();
  sessionsMap.set(sessId, {
    id: sessId,
    userId,
    title: "DPX Signal Studio",
    createdAt: now,
    updatedAt: now,
    turns: [],
  });
  return {
    journalEntries: [],
    sessions: sessionsMap,
    memories: [],
    analysisReports: [],
    walletState: {
      walletId: userId === DEFAULT_USER_ID ? "default_paper_wallet" : `wallet_${userId}`,
      startingBalance,
      balance: startingBalance,
      peakBalance: startingBalance,
      totalRealizedProfitUsd: 0,
      totalRealizedLossUsd: 0,
      maxDrawdownPct: 0,
      consecutiveLosses: 0,
      updatedAt: now,
      transactions: [],
      importedFillRefs: [],
    },
    notifications: [],
    alertPreferences: defaultAlertPreferences(userId, usersById.get(userId)?.preferredMarkets),
  };
}

function getWorkspace(userId?: string): UserWorkspaceData {
  const uid = userId || getCurrentUserId();
  let ws = workspacesByUser.get(uid);
  if (!ws) {
    const user = usersById.get(uid);
    ws = createEmptyWorkspace(uid, user?.startingCapitalUsd ?? 100);
    workspacesByUser.set(uid, ws);
  }
  if (ws.sessions.size === 0) {
    const now = new Date().toISOString();
    const id = `sess_${uid.slice(0, 8)}_main`;
    ws.sessions.set(id, {
      id,
      userId: uid,
      title: "DPX Signal Studio",
      createdAt: now,
      updatedAt: now,
      turns: [],
    });
  }
  return ws;
}

export function getCurrentUserId(): string {
  return userContextStorage.getStore() || DEFAULT_USER_ID;
}

export function runWithUserContext<T>(userId: string, fn: () => T): T {
  return userContextStorage.run(userId, fn);
}

export function getCurrentUserProfile(): UserProfile | null {
  const uid = getCurrentUserId();
  const rec = usersById.get(uid);
  if (!rec) return null;
  return sanitizeUser(rec);
}

function defaultNotificationSettings(): UserNotificationSettings {
  return {
    signals: true,
    community: true,
    academy: true,
    directMessages: true,
    announcements: true,
    economicAlerts: true,
    breakingNews: true,
    emailAlerts: true,
  };
}

function defaultPrivacySettings(): UserPrivacySettings {
  return {
    showProfilePublicly: true,
    allowDirectMessages: true,
    showProgressOnLeaderboard: true,
  };
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

function syncUserPremiumState(rec: StoredUserRecord): boolean {
  let changed = false;
  const normalizedRole = normalizeUserRole(rec.role, {
    hasActivePremium: rec.membershipTier === "premium",
  });
  if (rec.role !== normalizedRole) {
    rec.role = normalizedRole;
    changed = true;
  }

  if (isStaffRole(rec.role) || rec.role === "investor") {
    if (rec.membershipTier !== "premium") {
      rec.membershipTier = "premium";
      changed = true;
    }
    return changed;
  }

  const hasValidPremium = canAccessPremiumContent({
    role: rec.role,
    membershipTier: rec.membershipTier,
    premiumExpiresAt: rec.premiumExpiresAt,
  });

  if (hasValidPremium) {
    if (rec.role !== "premium_student") {
      rec.role = "premium_student";
      changed = true;
    }
    if (rec.membershipTier !== "premium") {
      rec.membershipTier = "premium";
      changed = true;
    }
  } else {
    if (rec.role === "premium_student") {
      rec.role = "free_student";
      changed = true;
    }
    if (rec.membershipTier !== "free") {
      rec.membershipTier = "free";
      changed = true;
    }
  }
  return changed;
}

function normalizeStoredUser(raw: any, opts?: { isFirstUser?: boolean }): StoredUserRecord {
  const createdAt = typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : new Date().toISOString();
  const updatedAt = typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : createdAt;
  const passwordHash = typeof raw.passwordHash === "string" ? raw.passwordHash : "";
  const authProvider = raw.authProvider ?? (raw.googleSub && passwordHash ? "both" : raw.googleSub ? "google" : "password");
  const role = normalizeUserRole(raw.role, {
    isFirstUser: opts?.isFirstUser,
    hasActivePremium: raw.membershipTier === "premium",
  });

  const rec: StoredUserRecord = {
    id: String(raw.id || raw.userId),
    email: String(raw.email || "").toLowerCase(),
    passwordHash,
    googleSub: typeof raw.googleSub === "string" ? raw.googleSub : undefined,
    displayName: String(raw.displayName || "DPX Learner"),
    handle: String(raw.handle || "dpxlearner"),
    bio: typeof raw.bio === "string" ? raw.bio : "Learning financial markets on DPX.",
    avatarColor: typeof raw.avatarColor === "string" && raw.avatarColor ? raw.avatarColor : "#D6A63D",
    role,
    emailVerified:
      typeof raw.emailVerified === "boolean"
        ? raw.emailVerified
        : authProvider === "google" || authProvider === "both" || isStaffRole(role)
          ? true
          : false,
    emailVerificationCodeHash:
      typeof raw.emailVerificationCodeHash === "string" ? raw.emailVerificationCodeHash : undefined,
    emailVerificationExpiresAt:
      typeof raw.emailVerificationExpiresAt === "string" ? raw.emailVerificationExpiresAt : undefined,
    onboardingStep:
      typeof raw.onboardingStep === "number" && Number.isFinite(raw.onboardingStep)
        ? Math.max(1, Math.min(11, Math.round(raw.onboardingStep)))
        : raw.onboardingCompleted
          ? 11
          : 1,
    learningInterests: Array.isArray(raw.learningInterests)
      ? raw.learningInterests.map((s: unknown) => String(s)).filter(Boolean)
      : Array.isArray(raw.preferredMarkets)
        ? raw.preferredMarkets.map((s: unknown) => String(s)).filter(Boolean)
        : ["Crypto", "Forex"],
    learningGoals: Array.isArray(raw.learningGoals)
      ? raw.learningGoals.map((s: unknown) => String(s)).filter(Boolean)
      : ["Learn trading fundamentals"],
    riskDisclosureAcceptedAt:
      typeof raw.riskDisclosureAcceptedAt === "string" ? raw.riskDisclosureAcceptedAt : undefined,
    teamTitle: typeof raw.teamTitle === "string" ? raw.teamTitle : undefined,
    teamAvailability:
      raw.teamAvailability === "Online" || raw.teamAvailability === "Away" || raw.teamAvailability === "Offline"
        ? raw.teamAvailability
        : isStaffRole(role)
          ? "Online"
          : undefined,
    teamBio: typeof raw.teamBio === "string" ? raw.teamBio : undefined,
    membershipTier: raw.membershipTier === "premium" || isStaffRole(role) || role === "premium_student" ? "premium" : "free",
    premiumStartedAt: typeof raw.premiumStartedAt === "string" ? raw.premiumStartedAt : undefined,
    premiumExpiresAt: typeof raw.premiumExpiresAt === "string" ? raw.premiumExpiresAt : undefined,
    paystackCustomerCode: typeof raw.paystackCustomerCode === "string" ? raw.paystackCustomerCode : undefined,
    xpPoints: typeof raw.xpPoints === "number" && Number.isFinite(raw.xpPoints) ? Math.max(0, raw.xpPoints) : 0,
    streakDays:
      typeof raw.streakDays === "number" && Number.isFinite(raw.streakDays) ? Math.max(1, raw.streakDays) : 1,
    followedUserIds: Array.isArray(raw.followedUserIds)
      ? raw.followedUserIds.map((s: unknown) => String(s)).filter(Boolean)
      : [],
    remindedClassIds: Array.isArray(raw.remindedClassIds)
      ? raw.remindedClassIds.map((s: unknown) => String(s)).filter(Boolean)
      : [],
    notificationSettings:
      raw.notificationSettings && typeof raw.notificationSettings === "object"
        ? { ...defaultNotificationSettings(), ...raw.notificationSettings }
        : parseJsonSafe(raw.notificationSettingsJson, defaultNotificationSettings()),
    privacySettings:
      raw.privacySettings && typeof raw.privacySettings === "object"
        ? { ...defaultPrivacySettings(), ...raw.privacySettings }
        : parseJsonSafe(raw.privacySettingsJson, defaultPrivacySettings()),
    experienceLevel:
      raw.experienceLevel === "Beginner" ||
      raw.experienceLevel === "Intermediate" ||
      raw.experienceLevel === "Systematic"
        ? raw.experienceLevel
        : "Beginner",
    tradingStyle:
      raw.tradingStyle === "Scalp" ||
      raw.tradingStyle === "Intraday" ||
      raw.tradingStyle === "Swing" ||
      raw.tradingStyle === "Position"
        ? raw.tradingStyle
        : "Intraday",
    preferredMarkets: Array.isArray(raw.preferredMarkets) && raw.preferredMarkets.length > 0
      ? raw.preferredMarkets.map((s: unknown) => String(s))
      : ["Crypto", "Forex"],
    preferredPlatform:
      raw.preferredPlatform === "TradingView" ||
      raw.preferredPlatform === "MetaTrader" ||
      raw.preferredPlatform === "Exness" ||
      raw.preferredPlatform === "Bybit" ||
      raw.preferredPlatform === "Binance"
        ? raw.preferredPlatform
        : "TradingView",
    preferredAnalysisMode:
      raw.preferredAnalysisMode === "ict_smc" ||
      raw.preferredAnalysisMode === "ict_only" ||
      raw.preferredAnalysisMode === "smc_only" ||
      raw.preferredAnalysisMode === "traditional" ||
      raw.preferredAnalysisMode === "all_combined"
        ? raw.preferredAnalysisMode
        : "ict_smc",
    defaultRiskPct:
      typeof raw.defaultRiskPct === "number" && Number.isFinite(raw.defaultRiskPct) ? raw.defaultRiskPct : 1.0,
    startingCapitalUsd:
      typeof raw.startingCapitalUsd === "number" && Number.isFinite(raw.startingCapitalUsd)
        ? raw.startingCapitalUsd
        : 100,
    accountCurrency: typeof raw.accountCurrency === "string" && raw.accountCurrency ? raw.accountCurrency : "USD",
    onboardingCompleted: Boolean(raw.onboardingCompleted),
    authProvider,
    hasPassword: raw.hasPassword ?? Boolean(passwordHash),
    avatarUrl: typeof raw.avatarUrl === "string" ? raw.avatarUrl : undefined,
    isBanned: Boolean(raw.isBanned),
    bannedAt: typeof raw.bannedAt === "string" ? raw.bannedAt : undefined,
    banReason: typeof raw.banReason === "string" ? raw.banReason : undefined,
    bannedBy: typeof raw.bannedBy === "string" ? raw.bannedBy : undefined,
    isMuted: Boolean(raw.isMuted),
    mutedUntil: typeof raw.mutedUntil === "string" ? raw.mutedUntil : undefined,
    muteReason: typeof raw.muteReason === "string" ? raw.muteReason : undefined,
    mutedBy: typeof raw.mutedBy === "string" ? raw.mutedBy : undefined,
    createdAt,
    updatedAt,
  };
  syncUserPremiumState(rec);
  return rec;
}

export function isUserCurrentlyMuted(user: Pick<UserProfile, "isMuted" | "mutedUntil">): boolean {
  if (!user.isMuted) return false;
  if (!user.mutedUntil) return true;
  const untilMs = Date.parse(user.mutedUntil);
  return Number.isFinite(untilMs) ? untilMs > Date.now() : true;
}

function clearExpiredMuteIfNeeded(rec: StoredUserRecord): boolean {
  if (rec.isMuted && rec.mutedUntil) {
    const untilMs = Date.parse(rec.mutedUntil);
    if (Number.isFinite(untilMs) && untilMs <= Date.now()) {
      rec.isMuted = false;
      rec.mutedUntil = undefined;
      rec.muteReason = undefined;
      rec.mutedBy = undefined;
      return true;
    }
  }
  return false;
}

function sanitizeUser(rec: StoredUserRecord): UserProfile {
  const downgraded = syncUserPremiumState(rec);
  const muteExpired = clearExpiredMuteIfNeeded(rec);
  if (downgraded || muteExpired) {
    rec.updatedAt = new Date().toISOString();
    saveLocalState();
    syncUserToConvex(rec);
  }
  return {
    id: rec.id,
    email: rec.email,
    displayName: rec.displayName,
    handle: rec.handle,
    bio: rec.bio,
    avatarColor: rec.avatarColor,
    role: rec.role,
    emailVerified: rec.emailVerified,
    onboardingStep: rec.onboardingStep,
    learningInterests: [...rec.learningInterests],
    learningGoals: [...rec.learningGoals],
    riskDisclosureAcceptedAt: rec.riskDisclosureAcceptedAt,
    teamTitle: rec.teamTitle,
    teamAvailability: rec.teamAvailability,
    teamBio: rec.teamBio,
    membershipTier: rec.membershipTier,
    premiumStartedAt: rec.premiumStartedAt,
    premiumExpiresAt: rec.premiumExpiresAt,
    paystackCustomerCode: rec.paystackCustomerCode,
    xpPoints: rec.xpPoints,
    streakDays: rec.streakDays,
    followedUserIds: [...rec.followedUserIds],
    remindedClassIds: [...rec.remindedClassIds],
    notificationSettings: { ...rec.notificationSettings },
    privacySettings: { ...rec.privacySettings },
    experienceLevel: rec.experienceLevel,
    tradingStyle: rec.tradingStyle,
    preferredMarkets: [...rec.preferredMarkets],
    preferredPlatform: rec.preferredPlatform,
    preferredAnalysisMode: rec.preferredAnalysisMode,
    defaultRiskPct: rec.defaultRiskPct,
    startingCapitalUsd: rec.startingCapitalUsd,
    accountCurrency: rec.accountCurrency,
    onboardingCompleted: rec.onboardingCompleted,
    authProvider: rec.authProvider ?? (rec.passwordHash ? "password" : "google"),
    hasPassword: rec.hasPassword ?? Boolean(rec.passwordHash),
    avatarUrl: rec.avatarUrl,
    isBanned: Boolean(rec.isBanned),
    bannedAt: rec.bannedAt,
    banReason: rec.banReason,
    isMuted: isUserCurrentlyMuted(rec),
    mutedUntil: rec.mutedUntil,
    muteReason: rec.muteReason,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

function hashPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function buildSessionTokenId(user: StoredUserRecord): string {
  const rawId = crypto.randomUUID().replace(/-/g, "");
  const claims = Buffer.from(
    JSON.stringify({
      u: user.id,
      e: user.email,
      n: user.displayName,
      h: user.handle,
      r: normalizeUserRole(user.role, { hasActivePremium: user.membershipTier === "premium" }),
      v: user.emailVerified ? 1 : 0,
      m: user.membershipTier === "premium" ? "premium" : "free",
      pe: user.premiumExpiresAt || "",
      o: user.onboardingCompleted ? 1 : 0,
      c: user.startingCapitalUsd,
      x: Date.now() + 30 * 24 * 60 * 60 * 1000,
    }),
    "utf-8"
  ).toString("base64url");
  return `tok_${rawId}_${claims}`;
}

function parseSessionTokenClaims(tokenId: string): {
  userId: string;
  email: string;
  displayName: string;
  handle: string;
  role: UserRole;
  emailVerified: boolean;
  membershipTier: "free" | "premium";
  premiumExpiresAt?: string;
  onboardingCompleted: boolean;
  startingCapitalUsd: number;
  expiresMs: number;
} | null {
  if (!tokenId.startsWith("tok_")) return null;
  const firstSep = tokenId.indexOf("_", 4);
  if (firstSep <= 4) return null;
  const encoded = tokenId.slice(firstSep + 1);
  if (!encoded) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8")) as {
      u?: string;
      e?: string;
      n?: string;
      h?: string;
      r?: string;
      v?: number;
      m?: string;
      pe?: string;
      o?: number;
      c?: number;
      x?: number;
    };
    if (!parsed.u || !parsed.e || !parsed.x || !Number.isFinite(parsed.x)) return null;
    const role = normalizeUserRole(parsed.r, { hasActivePremium: parsed.m === "premium" });
    return {
      userId: String(parsed.u),
      email: String(parsed.e).toLowerCase(),
      displayName: String(parsed.n || parsed.e.split("@")[0] || "DPX Learner"),
      handle: String(parsed.h || "learner"),
      role,
      emailVerified: parsed.v === 1 || isStaffRole(role),
      membershipTier: parsed.m === "premium" || isStaffRole(role) ? "premium" : "free",
      premiumExpiresAt: parsed.pe ? String(parsed.pe) : undefined,
      onboardingCompleted: Boolean(parsed.o),
      startingCapitalUsd:
        Number.isFinite(Number(parsed.c)) && Number(parsed.c) >= 15 ? Number(parsed.c) : 100,
      expiresMs: Number(parsed.x),
    };
  } catch {
    return null;
  }
}

function signToken(tokenId: string): string {
  const sig = crypto
    .createHmac("sha256", tokenSigningSecret)
    .update(tokenId)
    .digest("hex")
    .slice(0, 32);
  return `${tokenId}.${sig}`;
}

function verifyTokenSignature(rawToken: string): string | null {
  const dotIdx = rawToken.indexOf(".");
  if (dotIdx <= 0) return null;
  const tokenId = rawToken.slice(0, dotIdx);
  const sig = rawToken.slice(dotIdx + 1);
  const expected = crypto
    .createHmac("sha256", tokenSigningSecret)
    .update(tokenId)
    .digest("hex")
    .slice(0, 32);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return tokenId;
}

const AVATAR_PALETTE = ["#D6A63D", "#17C6B8", "#20B879", "#E6AD43", "#70A5FF", "#E05C65"];

const SAFE_MODEL_SLUG_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;

function sanitizeModelOverride(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim().slice(0, 120);
  if (!trimmed || !SAFE_MODEL_SLUG_RE.test(trimmed)) return null;
  return trimmed;
}

function applyLoadedProviderRouting(raw: any): void {
  if (!raw || typeof raw !== "object") return;
  if (Array.isArray(raw.priorityOrder)) {
    const valid = raw.priorityOrder.filter((id: unknown): id is AiProviderId =>
      VALID_PROVIDER_IDS.includes(id as AiProviderId)
    );
    const missing = VALID_PROVIDER_IDS.filter((id) => !valid.includes(id));
    aiProviderRouting.priorityOrder = [...new Set([...valid, ...missing])];
  }
  if (raw.enabledProviders && typeof raw.enabledProviders === "object") {
    for (const id of VALID_PROVIDER_IDS) {
      if (typeof raw.enabledProviders[id] === "boolean") {
        aiProviderRouting.enabledProviders[id] = raw.enabledProviders[id];
      }
    }
  }
  if (raw.modelOverrides && typeof raw.modelOverrides === "object") {
    const clean: Partial<Record<AiProviderId, string>> = {};
    for (const id of VALID_PROVIDER_IDS) {
      const safeModel = sanitizeModelOverride(raw.modelOverrides[id]);
      if (safeModel) {
        clean[id] = safeModel;
      }
    }
    aiProviderRouting.modelOverrides = clean;
  }
  if (typeof raw.autoFailover === "boolean") {
    aiProviderRouting.autoFailover = raw.autoFailover;
  }
  if (typeof raw.updatedAt === "string") {
    aiProviderRouting.updatedAt = raw.updatedAt;
  }
}

export function reconcileAiProviderRouting(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as Record<string, any>;
  const incomingTs =
    typeof candidate.updatedAt === "string" && candidate.updatedAt.trim()
      ? Date.parse(candidate.updatedAt)
      : NaN;
  if (!Number.isFinite(incomingTs) || incomingTs > Date.now() + 60_000) {
    return false;
  }
  const currentTs = aiProviderRouting.updatedAt ? Date.parse(aiProviderRouting.updatedAt) : NaN;
  if (Number.isFinite(currentTs) && incomingTs <= currentTs) {
    return false;
  }
  applyLoadedProviderRouting(candidate);
  return true;
}

export function parseAiProviderRoutingHeader(rawHeader: string | undefined): unknown | null {
  if (!rawHeader || rawHeader.length > 4096) return null;
  try {
    return JSON.parse(rawHeader);
  } catch {
    return null;
  }
}

export function encodeAiProviderRoutingCookieValue(
  config: AiProviderRoutingConfig = getAiProviderRoutingConfig()
): string {
  const payload = Buffer.from(JSON.stringify(config), "utf-8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", tokenSigningSecret)
    .update(payload)
    .digest("hex")
    .slice(0, 24);
  return `${payload}.${sig}`;
}

export function decodeAiProviderRoutingCookieValue(rawCookie: string | undefined): unknown | null {
  if (!rawCookie || rawCookie.length > 4096) return null;
  const dotIdx = rawCookie.indexOf(".");
  if (dotIdx <= 0) return null;
  const payload = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  const expected = crypto
    .createHmac("sha256", tokenSigningSecret)
    .update(payload)
    .digest("hex")
    .slice(0, 24);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));
  } catch {
    return null;
  }
}

function syncAiProviderRoutingToConvex(config: AiProviderRoutingConfig): void {
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.upsertAiRoutingConfig", {
      priorityOrder: [...config.priorityOrder],
      enabledProvidersJson: JSON.stringify(config.enabledProviders),
      modelOverridesJson: JSON.stringify(config.modelOverrides),
      autoFailover: config.autoFailover,
      updatedAt: config.updatedAt,
    })
  );
}

function applyLoadedWalletState(target: InternalWalletState, rawWallet: any): void {
  if (!rawWallet || typeof rawWallet !== "object") return;
  if (Number.isFinite(Number(rawWallet.startingBalance))) {
    target.startingBalance = Number(rawWallet.startingBalance);
  }
  if (Number.isFinite(Number(rawWallet.balance))) {
    target.balance = Number(rawWallet.balance);
  }
  if (Number.isFinite(Number(rawWallet.peakBalance))) {
    target.peakBalance = Number(rawWallet.peakBalance);
  }
  if (Number.isFinite(Number(rawWallet.totalRealizedProfitUsd))) {
    target.totalRealizedProfitUsd = Number(rawWallet.totalRealizedProfitUsd);
  }
  if (Number.isFinite(Number(rawWallet.totalRealizedLossUsd))) {
    target.totalRealizedLossUsd = Number(rawWallet.totalRealizedLossUsd);
  }
  if (Number.isFinite(Number(rawWallet.maxDrawdownPct))) {
    target.maxDrawdownPct = Number(rawWallet.maxDrawdownPct);
  }
  if (Number.isFinite(Number(rawWallet.consecutiveLosses))) {
    target.consecutiveLosses = Number(rawWallet.consecutiveLosses);
  }
  if (typeof rawWallet.updatedAt === "string") {
    target.updatedAt = rawWallet.updatedAt;
  }
  if (Array.isArray(rawWallet.transactions)) {
    target.transactions = rawWallet.transactions;
  }
  if (Array.isArray(rawWallet.importedFillRefs)) {
    target.importedFillRefs = rawWallet.importedFillRefs.filter((r: unknown) => typeof r === "string");
  }
}

function loadLocalState(): void {
  try {
    const fileToLoad = fs.existsSync(STATE_FILE)
      ? STATE_FILE
      : fs.existsSync(LEGACY_TMP_STATE_FILE)
        ? LEGACY_TMP_STATE_FILE
        : null;
    if (!fileToLoad) return;
    const raw = JSON.parse(fs.readFileSync(fileToLoad, "utf-8"));

    if (
      !IS_VERCEL_RUNTIME &&
      !getSigningSeedFromEnv() &&
      typeof raw.tokenSigningSecret === "string" &&
      raw.tokenSigningSecret.length >= 16
    ) {
      tokenSigningSecret = raw.tokenSigningSecret;
    }

    if (Array.isArray(raw.deletedUserIds)) {
      for (const uid of raw.deletedUserIds) {
        if (typeof uid === "string" && uid.trim()) {
          deletedUserIds.add(uid.trim());
        }
      }
    }

    if (Array.isArray(raw.revokedTokenIds)) {
      for (const tid of raw.revokedTokenIds) {
        if (typeof tid === "string" && tid.trim()) {
          revokedTokenIds.add(tid.trim());
        }
      }
    }

    if (Array.isArray(raw.users)) {
      for (const u of raw.users) {
        if (u?.id && u?.email && !deletedUserIds.has(String(u.id))) {
          const normalized = normalizeStoredUser(u);
          usersById.set(normalized.id, normalized);
          userIdByEmail.set(normalized.email, normalized.id);
        }
      }
    }

    if (Array.isArray(raw.authSessions)) {
      for (const s of raw.authSessions) {
        if (
          s?.tokenId &&
          s?.userId &&
          !deletedUserIds.has(String(s.userId)) &&
          !revokedTokenIds.has(String(s.tokenId))
        ) {
          authSessions.set(s.tokenId, s);
        }
      }
    }

    if (Array.isArray(raw.passwordResets)) {
      for (const r of raw.passwordResets) {
        if (r?.tokenHash && r?.userId && !deletedUserIds.has(String(r.userId))) {
          passwordResetsByHash.set(r.tokenHash, r);
        }
      }
    }

    if (raw.workspaces && typeof raw.workspaces === "object") {
      for (const [uid, rawWs] of Object.entries(raw.workspaces as Record<string, any>)) {
        if (deletedUserIds.has(uid)) continue;
        const ws = createEmptyWorkspace(uid, 100);
        ws.sessions.clear();
        if (Array.isArray(rawWs.journalEntries)) {
          ws.journalEntries.push(...rawWs.journalEntries);
        }
        if (Array.isArray(rawWs.sessions)) {
          for (const s of rawWs.sessions) {
            if (s?.id) ws.sessions.set(s.id, s);
          }
        }
        if (Array.isArray(rawWs.memories)) {
          ws.memories.push(...rawWs.memories);
        }
        if (Array.isArray(rawWs.analysisReports)) {
          ws.analysisReports.push(...rawWs.analysisReports.slice(0, 40));
        }
        if (Array.isArray(rawWs.notifications)) {
          ws.notifications.push(...rawWs.notifications.slice(0, 120));
        }
        if (rawWs.alertPreferences && typeof rawWs.alertPreferences === "object") {
          const loadedMinConf = Number(rawWs.alertPreferences.minConfidence);
          ws.alertPreferences = {
            ...ws.alertPreferences,
            ...rawWs.alertPreferences,
            minConfidence: Number.isFinite(loadedMinConf)
              ? Math.max(80, Math.min(95, Math.round(loadedMinConf)))
              : 80,
            userId: uid,
          };
        }
        applyLoadedWalletState(ws.walletState, rawWs.walletState);
        workspacesByUser.set(uid, ws);
      }
    } else {
      // Legacy v3 single-tenant state migration -> DEFAULT_USER_ID
      const ws = createEmptyWorkspace(DEFAULT_USER_ID, 10000);
      ws.sessions.clear();
      if (Array.isArray(raw.journalEntries)) {
        ws.journalEntries.push(...raw.journalEntries);
      }
      if (Array.isArray(raw.sessions)) {
        for (const s of raw.sessions) {
          if (s?.id) ws.sessions.set(s.id, s);
        }
      }
      if (Array.isArray(raw.memories)) {
        ws.memories.push(...raw.memories);
      }
      if (Array.isArray(raw.analysisReports)) {
        ws.analysisReports.push(...raw.analysisReports.slice(0, 40));
      }
      applyLoadedWalletState(ws.walletState, raw.walletState);
      workspacesByUser.set(DEFAULT_USER_ID, ws);
    }

    applyLoadedProviderRouting(raw.aiProviderRouting);
    ensureInitialAdminAssigned(false);
    if (fileToLoad === LEGACY_TMP_STATE_FILE) {
      saveLocalState();
    }
  } catch {
    // ignore corrupt state cache
  }
}

function saveLocalState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${STATE_FILE}.tmp`;
    const serializedWorkspaces: Record<string, any> = {};
    for (const [uid, ws] of workspacesByUser.entries()) {
      serializedWorkspaces[uid] = {
        journalEntries: ws.journalEntries,
        sessions: Array.from(ws.sessions.values()),
        memories: ws.memories,
        analysisReports: ws.analysisReports.slice(0, 40),
        walletState: ws.walletState,
        notifications: ws.notifications.slice(0, 120),
        alertPreferences: ws.alertPreferences,
      };
    }

    fs.writeFileSync(
      tmpFile,
      JSON.stringify(
        {
          version: 6,
          savedAt: new Date().toISOString(),
          tokenSigningSecret,
          deletedUserIds: Array.from(deletedUserIds).slice(-1000),
          revokedTokenIds: Array.from(revokedTokenIds).slice(-1000),
          users: Array.from(usersById.values()),
          authSessions: Array.from(authSessions.values()),
          passwordResets: Array.from(passwordResetsByHash.values()).slice(-200),
          workspaces: serializedWorkspaces,
          aiProviderRouting,
        },
        null,
        2
      ),
      "utf-8"
    );
    fs.renameSync(tmpFile, STATE_FILE);
  } catch {
    // non-fatal
  }
}

function syncDeletedUsersTombstonesToConvex(): void {
  fireConvexWrite(
    () =>
      convexClient!.mutation("tradingMemory.upsertPlatformSnapshot", {
        snapshotKey: "deleted_users",
        payloadJson: JSON.stringify({
          ids: Array.from(deletedUserIds).slice(-1000),
        }),
        updatedAt: new Date().toISOString(),
      }),
    { optionalSchema: true, label: "upsertDeletedUsersSnapshot" }
  );
}

loadLocalState();

export interface ConvexWriteOptions {
  optionalSchema?: boolean;
  label?: string;
}

interface TrackedConvexWrite {
  promise: Promise<void>;
  error: Error | null;
  optionalSchema: boolean;
  label?: string;
}

const pendingConvexWrites = new Set<TrackedConvexWrite>();
const convexWriteBatchStorage = new AsyncLocalStorage<Set<TrackedConvexWrite>>();

export function runWithConvexWriteBatch<T>(fn: () => T): T {
  const existing = convexWriteBatchStorage.getStore();
  if (existing) return fn();
  return convexWriteBatchStorage.run(new Set<TrackedConvexWrite>(), fn);
}

export function isMissingConvexFunctionError(err: unknown): boolean {
  if (isMissingSupabaseTableError(err)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    /could not find public function|function .* does not exist/i.test(msg) ||
    /ArgumentValidationError|extra field|Object contains extra field|does not match validator/i.test(msg) ||
    /\[Request ID:\s*[a-zA-Z0-9_-]+\]\s*Server Error/i.test(msg)
  );
}

function fireConvexWrite(op: () => Promise<unknown>, opts?: ConvexWriteOptions): void {
  const client = ensureConvexClient();
  if (!client) return;
  const entry: TrackedConvexWrite = {
    promise: Promise.resolve(),
    error: null,
    optionalSchema: Boolean(opts?.optionalSchema),
    label: opts?.label,
  };
  const batch = convexWriteBatchStorage.getStore();
  pendingConvexWrites.add(entry);
  if (batch) batch.add(entry);

  entry.promise = op()
    .then(() => {
      convexSynced = true;
      lastConvexError = null;
    })
    .catch((err) => {
      const errObj = err instanceof Error ? err : new Error(String(err));
      const msg = errObj.message;
      if (isMissingSupabaseTableError(errObj) || (entry.optionalSchema && isMissingConvexFunctionError(errObj))) {
        if (!convexSchemaPendingDeploy) {
          console.warn(
            `[Supabase] Tables pending SQL migration — run supabase/migrations/20261230_init_dpx_schema.sql in Supabase SQL Editor (${entry.label || "migration pending"}).`
          );
        }
        convexSchemaPendingDeploy = true;
        return;
      }
      entry.error = errObj;
      lastConvexError = msg;
      console.error(`[Supabase] Write error${entry.label ? ` (${entry.label})` : ""}:`, msg);
    })
    .finally(() => {
      pendingConvexWrites.delete(entry);
    });
}

export async function flushConvexWrites(timeoutMs = 4000): Promise<void> {
  const batch = convexWriteBatchStorage.getStore();
  const targets = batch && batch.size > 0 ? Array.from(batch) : Array.from(pendingConvexWrites);
  if (targets.length === 0) return;

  await Promise.race([
    Promise.allSettled(targets.map((t) => t.promise)),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);

  if (batch) batch.clear();
  const failed = targets.find((t) => t.error !== null);
  if (failed?.error) {
    throw new Error(`Convex persistence failed: ${failed.error.message}`);
  }
}

function syncUserToConvex(user: StoredUserRecord): void {
  fireConvexWrite(
    () =>
      convexClient!.mutation("tradingMemory.upsertUser", {
        userId: user.id,
        email: user.email,
        passwordHash: user.passwordHash,
        displayName: user.displayName,
        handle: user.handle,
        bio: user.bio,
        avatarColor: user.avatarColor,
        role: user.role,
        emailVerified: user.emailVerified,
        emailVerificationCodeHash: user.emailVerificationCodeHash,
        emailVerificationExpiresAt: user.emailVerificationExpiresAt,
        onboardingStep: user.onboardingStep,
        learningInterests: user.learningInterests,
        learningGoals: user.learningGoals,
        riskDisclosureAcceptedAt: user.riskDisclosureAcceptedAt,
        teamTitle: user.teamTitle,
        teamAvailability: user.teamAvailability,
        teamBio: user.teamBio,
        membershipTier: user.membershipTier,
        premiumStartedAt: user.premiumStartedAt,
        premiumExpiresAt: user.premiumExpiresAt,
        paystackCustomerCode: user.paystackCustomerCode,
        xpPoints: user.xpPoints,
        streakDays: user.streakDays,
        followedUserIds: user.followedUserIds,
        remindedClassIds: user.remindedClassIds,
        notificationSettingsJson: JSON.stringify(user.notificationSettings),
        privacySettingsJson: JSON.stringify(user.privacySettings),
        isBanned: user.isBanned,
        bannedAt: user.bannedAt,
        banReason: user.banReason,
        bannedBy: user.bannedBy,
        isMuted: user.isMuted,
        mutedUntil: user.mutedUntil,
        muteReason: user.muteReason,
        mutedBy: user.mutedBy,
        experienceLevel: user.experienceLevel,
        tradingStyle: user.tradingStyle,
        preferredMarkets: user.preferredMarkets,
        preferredPlatform: user.preferredPlatform,
        preferredAnalysisMode: user.preferredAnalysisMode,
        defaultRiskPct: user.defaultRiskPct,
        startingCapitalUsd: user.startingCapitalUsd,
        accountCurrency: user.accountCurrency,
        onboardingCompleted: user.onboardingCompleted,
        authProvider: user.authProvider ?? (user.passwordHash ? "password" : "google"),
        hasPassword: user.hasPassword ?? Boolean(user.passwordHash),
        googleSub: user.googleSub,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      }),
    { optionalSchema: true, label: "upsertUser" }
  );
}

export async function initMemoryStore(): Promise<void> {
  if (!convexClient) {
    convexClient = createSupabaseBackendClient();
  }
  if (!convexClient) return;

  try {
    const [
      deletedUsersSnapshot,
      remoteUsers,
      remoteAuthSessions,
      remoteSessions,
      remoteJournal,
      remoteMemories,
    ] = await Promise.all([
      convexClient
        .query("tradingMemory.getPlatformSnapshot", { snapshotKey: "deleted_users" })
        .catch(() => null) as Promise<{ payloadJson?: string } | null>,
      convexClient.query("tradingMemory.listUsers", {}).catch(() => []) as Promise<
        StoredUserRecord[]
      >,
      convexClient.query("tradingMemory.listAuthSessions", {}).catch(() => []) as Promise<
        AuthSessionRecord[]
      >,
      convexClient.query("tradingMemory.listSessionsWithTurns", {}) as Promise<
        AgentSession[]
      >,
      convexClient.query("tradingMemory.listJournalEntries", {}) as Promise<JournalEntry[]>,
      convexClient.query("tradingMemory.listMemories", {}) as Promise<TradingMemory[]>,
    ]);

    if (deletedUsersSnapshot?.payloadJson) {
      try {
        const parsed = JSON.parse(deletedUsersSnapshot.payloadJson) as { ids?: unknown[] };
        if (Array.isArray(parsed?.ids)) {
          for (const id of parsed.ids) {
            if (typeof id === "string" && id.trim()) {
              deletedUserIds.add(id.trim());
            }
          }
        }
      } catch {
        // ignore malformed tombstone snapshot
      }
    }

    for (const delId of deletedUserIds) {
      const existingLocal = usersById.get(delId);
      if (existingLocal) {
        if (userIdByEmail.get(existingLocal.email) === delId) {
          userIdByEmail.delete(existingLocal.email);
        }
        usersById.delete(delId);
      }
      workspacesByUser.delete(delId);
      for (const [tid, s] of authSessions.entries()) {
        if (s.userId === delId) {
          revokedTokenIds.add(tid);
          authSessions.delete(tid);
        }
      }
      for (const [th, r] of passwordResetsByHash.entries()) {
        if (r.userId === delId) {
          passwordResetsByHash.delete(th);
        }
      }
    }

    if (Array.isArray(remoteUsers)) {
      for (const u of remoteUsers) {
        if (u?.id && u?.email) {
          if (deletedUserIds.has(u.id)) {
            fireConvexWrite(
              () =>
                convexClient!.mutation("tradingMemory.deleteUserAccount", {
                  userId: u.id,
                }),
              { optionalSchema: true, label: "cleanupDeletedRemoteUser" }
            );
            continue;
          }
          const normalized = normalizeStoredUser(u);
          usersById.set(normalized.id, normalized);
          userIdByEmail.set(normalized.email, normalized.id);
        }
      }
      ensureInitialAdminAssigned(true);
    }
    const remoteFollows = (await convexClient
      .query("platformTables.listFollows", {})
      .catch(() => [])) as Array<{ followerId?: string; followingId?: string }>;
    if (Array.isArray(remoteFollows)) {
      for (const rel of remoteFollows) {
        if (
          rel?.followerId &&
          rel?.followingId &&
          !deletedUserIds.has(rel.followerId) &&
          !deletedUserIds.has(rel.followingId)
        ) {
          const follower = usersById.get(rel.followerId);
          if (follower && !follower.followedUserIds.includes(rel.followingId)) {
            follower.followedUserIds.push(rel.followingId);
          }
        }
      }
    }
    if (Array.isArray(remoteAuthSessions)) {
      for (const s of remoteAuthSessions) {
        if (
          s?.tokenId &&
          s?.userId &&
          !deletedUserIds.has(s.userId) &&
          !revokedTokenIds.has(s.tokenId)
        ) {
          authSessions.set(s.tokenId, s);
        }
      }
    }

    if (Array.isArray(remoteSessions) && remoteSessions.length > 0) {
      const grouped = new Map<string, AgentSession[]>();
      for (const s of remoteSessions) {
        const uid = s.userId || DEFAULT_USER_ID;
        if (deletedUserIds.has(uid)) continue;
        const arr = grouped.get(uid) ?? [];
        arr.push(s);
        grouped.set(uid, arr);
      }
      for (const [uid, list] of grouped.entries()) {
        const ws = getWorkspace(uid);
        ws.sessions.clear();
        for (const s of list) ws.sessions.set(s.id, s);
      }
    }

    if (Array.isArray(remoteJournal) && remoteJournal.length > 0) {
      const grouped = new Map<string, JournalEntry[]>();
      for (const j of remoteJournal) {
        const uid = j.userId || DEFAULT_USER_ID;
        if (deletedUserIds.has(uid)) continue;
        const arr = grouped.get(uid) ?? [];
        arr.push(j);
        grouped.set(uid, arr);
      }
      for (const [uid, list] of grouped.entries()) {
        const ws = getWorkspace(uid);
        ws.journalEntries.splice(0, ws.journalEntries.length, ...list);
      }
    }

    if (Array.isArray(remoteMemories) && remoteMemories.length > 0) {
      const grouped = new Map<string, TradingMemory[]>();
      for (const m of remoteMemories) {
        const uid = m.userId || DEFAULT_USER_ID;
        if (deletedUserIds.has(uid)) continue;
        const arr = grouped.get(uid) ?? [];
        arr.push(m);
        grouped.set(uid, arr);
      }
      for (const [uid, list] of grouped.entries()) {
        const ws = getWorkspace(uid);
        ws.memories.splice(0, ws.memories.length, ...list);
      }
    }

    try {
      const walletBundle = (await convexClient.query(
        "tradingMemory.listAllWalletsAndTransactions",
        {}
      )) as { wallets?: any[]; transactions?: any[] };
      convexWalletReady = true;
      if (Array.isArray(walletBundle?.wallets)) {
        for (const w of walletBundle.wallets) {
          const uid =
            w.userId ||
            (typeof w.walletId === "string" && w.walletId.startsWith("wallet_")
              ? w.walletId.slice(7)
              : DEFAULT_USER_ID);
          if (deletedUserIds.has(uid)) continue;
          const ws = getWorkspace(uid);
          applyLoadedWalletState(ws.walletState, {
            ...w,
            transactions: ws.walletState.transactions,
          });
        }
      }
      if (Array.isArray(walletBundle?.transactions)) {
        const txByUser = new Map<string, PaperWalletTransaction[]>();
        for (const t of walletBundle.transactions) {
          const uid = t.userId || DEFAULT_USER_ID;
          if (deletedUserIds.has(uid)) continue;
          const arr = txByUser.get(uid) ?? [];
          arr.push({
            id: t.txId,
            createdAt: t.createdAt,
            type: t.type,
            amountUsd: t.amountUsd,
            balanceBefore: t.balanceBefore,
            balanceAfter: t.balanceAfter,
            symbol: t.symbol,
            timeframe: t.timeframe,
            journalEntryId: t.journalEntryId,
            note: t.note,
            source: t.source,
          });
          txByUser.set(uid, arr);
        }
        for (const [uid, txs] of txByUser.entries()) {
          const ws = getWorkspace(uid);
          if (txs.length > 0) ws.walletState.transactions = txs;
        }
      }
    } catch {
      convexWalletReady = false;
    }

    try {
      const [remoteReports, remoteResets, remoteNotifications, remoteAlertPrefs] = await Promise.all([
        convexClient
          .query("tradingMemory.listAnalysisReports", {})
          .catch(() => []) as Promise<HistoricalAnalysisReport[]>,
        convexClient
          .query("tradingMemory.listPasswordResets", {})
          .catch(() => []) as Promise<PasswordResetRecord[]>,
        convexClient
          .query("tradingMemory.listNotifications", {})
          .catch(() => []) as Promise<TradeNotification[]>,
        convexClient
          .query("tradingMemory.listAlertPreferences", {})
          .catch(() => []) as Promise<AutoAlertPreferences[]>,
      ]);
      if (Array.isArray(remoteReports) && remoteReports.length > 0) {
        const grouped = new Map<string, HistoricalAnalysisReport[]>();
        for (const r of remoteReports) {
          const uid = r.userId || DEFAULT_USER_ID;
          if (deletedUserIds.has(uid)) continue;
          const arr = grouped.get(uid) ?? [];
          arr.push(r);
          grouped.set(uid, arr);
        }
        for (const [uid, list] of grouped.entries()) {
          const ws = getWorkspace(uid);
          ws.analysisReports.splice(0, ws.analysisReports.length, ...list.slice(0, 40));
        }
      }
      if (Array.isArray(remoteResets)) {
        for (const r of remoteResets) {
          if (r?.tokenHash && r?.userId && !deletedUserIds.has(r.userId)) {
            passwordResetsByHash.set(r.tokenHash, r);
          }
        }
      }
      if (Array.isArray(remoteNotifications) && remoteNotifications.length > 0) {
        const grouped = new Map<string, TradeNotification[]>();
        for (const rawNotif of remoteNotifications as any[]) {
          const uid = rawNotif.userId || DEFAULT_USER_ID;
          if (deletedUserIds.has(uid)) continue;
          let targetContext: Record<string, string> | undefined = rawNotif.targetContext;
          if (!targetContext && typeof rawNotif.targetContextJson === "string") {
            try {
              targetContext = JSON.parse(rawNotif.targetContextJson) as Record<string, string>;
            } catch {
              targetContext = undefined;
            }
          }
          const arr = grouped.get(uid) ?? [];
          arr.push({
            ...rawNotif,
            targetContext,
          });
          grouped.set(uid, arr);
        }
        for (const [uid, list] of grouped.entries()) {
          const ws = getWorkspace(uid);
          ws.notifications.splice(0, ws.notifications.length, ...list.slice(0, 120));
        }
      }
      if (Array.isArray(remoteAlertPrefs)) {
        for (const p of remoteAlertPrefs) {
          if (p?.userId && !deletedUserIds.has(p.userId)) {
            const ws = getWorkspace(p.userId);
            const remoteMin = Number(p.minConfidence);
            ws.alertPreferences = {
              ...ws.alertPreferences,
              ...p,
              minConfidence: Number.isFinite(remoteMin)
                ? Math.max(80, Math.min(95, Math.round(remoteMin)))
                : 80,
            };
          }
        }
      }
    } catch {
      // older schema deployments gracefully ignored
    }

    try {
      const remoteRouting = (await convexClient
        .query("tradingMemory.getAiRoutingConfig", {})
        .catch(() => null)) as {
        priorityOrder?: string[];
        enabledProvidersJson?: string;
        modelOverridesJson?: string;
        autoFailover?: boolean;
        updatedAt?: string;
      } | null;
      if (remoteRouting && remoteRouting.updatedAt) {
        const parsedEnabled = remoteRouting.enabledProvidersJson
          ? JSON.parse(remoteRouting.enabledProvidersJson)
          : undefined;
        const parsedOverrides = remoteRouting.modelOverridesJson
          ? JSON.parse(remoteRouting.modelOverridesJson)
          : undefined;
        reconcileAiProviderRouting({
          priorityOrder: remoteRouting.priorityOrder,
          enabledProviders: parsedEnabled,
          modelOverrides: parsedOverrides,
          autoFailover: remoteRouting.autoFailover,
          updatedAt: remoteRouting.updatedAt,
        });
      }
    } catch {
      // older schema deployments gracefully ignored
    }

    convexSynced = true;
    convexSchemaPendingDeploy = false;
    lastConvexError = null;
    saveLocalState();
    console.log(
      `[Supabase] Synced ${usersById.size} users, ${workspacesByUser.size} workspaces (wallet ready: ${convexWalletReady})`
    );
  } catch (err) {
    if (isMissingSupabaseTableError(err)) {
      convexSchemaPendingDeploy = true;
      lastConvexError = "Tables not created yet — run supabase/migrations/20261230_init_dpx_schema.sql in Supabase SQL Editor.";
      console.warn(`[Supabase] ${lastConvexError}`);
      return;
    }
    lastConvexError = err instanceof Error ? err.message : String(err);
    console.warn("[Supabase] Falling back to durable workspace store:", lastConvexError);
  }
}

export function listWorkspaceUserIds(): string[] {
  const ids = new Set<string>();
  for (const uid of usersById.keys()) ids.add(uid);
  for (const uid of workspacesByUser.keys()) ids.add(uid);
  return Array.from(ids);
}

// --- User Accounts, Auth & Onboarding ---

export async function issueEmailVerificationCode(userId: string): Promise<{
  emailSent: boolean;
  requiresEmailProviderOrAdminVerify: boolean;
  expiresAt: string;
  detail: string;
}> {
  const rec = usersById.get(userId);
  if (!rec) throw new Error("User account not found.");

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = crypto.createHash("sha256").update(`${rec.id}:${code}`).digest("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  rec.emailVerificationCodeHash = codeHash;
  rec.emailVerificationExpiresAt = expiresAt;
  rec.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(rec);

  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (!resendKey) {
    return {
      emailSent: false,
      requiresEmailProviderOrAdminVerify: true,
      expiresAt,
      detail:
        "Email delivery requires RESEND_API_KEY in Secrets, or an Admin can verify your account in Admin Console.",
    };
  }

  const fromAddr = (process.env.EMAIL_FROM || "DPX Trading Signals <onboarding@resend.dev>").trim();
  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#08090B;color:#F5F5F5;border-radius:14px;border:1px solid #292D34">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;color:#D6A63D;text-transform:uppercase">DPX · Learn. Analyse. Grow.</div>
      <h2 style="margin:10px 0 12px;color:#F5F5F5;font-size:20px">Verify your DPX account</h2>
      <p style="font-size:14px;line-height:1.6;color:#9299A3">Hi ${rec.displayName}, enter this 6-digit verification code in DPX to verify your email address (expires in 15 minutes):</p>
      <div style="margin:20px 0;padding:16px;background:#111317;border:1px solid #D6A63D;border-radius:10px;text-align:center;font-family:monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#D6A63D">${code}</div>
      <p style="font-size:12px;color:#9299A3">If you didn't request this code, you can ignore this email.</p>
    </div>
  `;

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [rec.email],
        subject: `${code} is your DPX verification code`,
        html,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      return {
        emailSent: false,
        requiresEmailProviderOrAdminVerify: true,
        expiresAt,
        detail: `Resend returned ${resp.status}. You can retry sending or ask an Admin to verify your email.`,
      };
    }
    return {
      emailSent: true,
      requiresEmailProviderOrAdminVerify: false,
      expiresAt,
      detail: `6-digit verification code sent to ${rec.email}.`,
    };
  } catch {
    return {
      emailSent: false,
      requiresEmailProviderOrAdminVerify: true,
      expiresAt,
      detail: "Unable to dispatch verification email right now. Try resending or contact an Admin.",
    };
  }
}

export function verifyEmailCode(userId: string, code: string): UserProfile {
  const rec = usersById.get(userId);
  if (!rec) throw new Error("User account not found.");
  if (rec.emailVerified) return sanitizeUser(rec);

  const clean = code.replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(clean)) {
    throw new Error("Enter the 6-digit numeric verification code.");
  }
  if (!rec.emailVerificationCodeHash || !rec.emailVerificationExpiresAt) {
    throw new Error("No active verification code found. Request a new code.");
  }
  if (Date.parse(rec.emailVerificationExpiresAt) < Date.now()) {
    throw new Error("Verification code has expired. Please request a new 6-digit code.");
  }
  const expectedHash = crypto.createHash("sha256").update(`${rec.id}:${clean}`).digest("hex");
  const a = Buffer.from(expectedHash);
  const b = Buffer.from(rec.emailVerificationCodeHash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error("Incorrect verification code.");
  }

  rec.emailVerified = true;
  rec.emailVerificationCodeHash = undefined;
  rec.emailVerificationExpiresAt = undefined;
  rec.onboardingStep = Math.max(rec.onboardingStep, 10);
  rec.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(rec);
  return sanitizeUser(rec);
}

export function adminVerifyUserEmail(actingAdminId: string, targetUserId: string): UserProfile {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isExecutiveAdminRole(actor.role)) {
    throw new Error("Executive admin privileges required.");
  }
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) {
    throw new Error("Target user account not found.");
  }
  target.emailVerified = true;
  target.emailVerificationCodeHash = undefined;
  target.emailVerificationExpiresAt = undefined;
  target.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(target);
  return sanitizeUser(target);
}

export function registerUser(params: {
  email: string;
  password: string;
  displayName: string;
  experienceLevel?: UserProfile["experienceLevel"];
  learningInterests?: string[];
  learningGoals?: string[];
  riskDisclosureAccepted?: boolean;
}): { user: UserProfile; token: string } {
  const email = params.email.trim().toLowerCase();
  const password = params.password;
  const displayName = params.displayName.trim() || email.split("@")[0] || "DPX Learner";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }
  if (!password || password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
  if (userIdByEmail.has(email)) {
    throw new Error("An account with this email already exists. Please sign in instead.");
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const rawHandle = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 16);
  const handle = `${rawHandle || "learner"}${Math.floor(100 + Math.random() * 899)}`;
  const avatarColor = AVATAR_PALETTE[usersById.size % AVATAR_PALETTE.length];
  const isFirstUser = getRealUsers().length === 0;
  const assignedRole: UserRole = resolveRoleForEmail(
    email,
    isFirstUser ? "super_admin" : "free_student"
  );

  const userRec: StoredUserRecord = {
    id: userId,
    email,
    passwordHash: hashPassword(password),
    displayName,
    handle,
    bio: isFirstUser ? "DPX Founder & Platform Administrator." : "Learning structured market analysis on DPX.",
    avatarColor,
    role: assignedRole,
    emailVerified: isFirstUser,
    onboardingStep: isFirstUser ? 10 : 9,
    learningInterests:
      Array.isArray(params.learningInterests) && params.learningInterests.length > 0
        ? params.learningInterests.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
        : ["Crypto", "Forex"],
    learningGoals:
      Array.isArray(params.learningGoals) && params.learningGoals.length > 0
        ? params.learningGoals.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
        : ["Learn trading fundamentals"],
    riskDisclosureAcceptedAt: params.riskDisclosureAccepted ? now : undefined,
    teamTitle: isFirstUser ? "Platform Owner" : undefined,
    teamAvailability: isFirstUser ? "Online" : undefined,
    membershipTier: isFirstUser ? "premium" : "free",
    xpPoints: 50,
    streakDays: 1,
    followedUserIds: [],
    remindedClassIds: [],
    notificationSettings: defaultNotificationSettings(),
    privacySettings: defaultPrivacySettings(),
    experienceLevel: params.experienceLevel ?? "Beginner",
    tradingStyle: "Intraday",
    preferredMarkets: ["Crypto", "Forex"],
    preferredPlatform: "TradingView",
    preferredAnalysisMode: "ict_smc",
    defaultRiskPct: 1.0,
    startingCapitalUsd: 100,
    accountCurrency: "USD",
    onboardingCompleted: false,
    authProvider: "password",
    hasPassword: true,
    createdAt: now,
    updatedAt: now,
  };

  usersById.set(userId, userRec);
  userIdByEmail.set(email, userId);

  const ws = createEmptyWorkspace(userId, 100);
  workspacesByUser.set(userId, ws);

  const tokenId = buildSessionTokenId(userRec);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  authSessions.set(tokenId, { tokenId, userId, createdAt: now, expiresAt });

  saveLocalState();
  syncUserToConvex(userRec);
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.createAuthSession", {
      tokenId,
      userId,
      createdAt: now,
      expiresAt,
    })
  );
  for (const s of ws.sessions.values()) {
    fireConvexWrite(() =>
      convexClient!.mutation("tradingMemory.createSession", {
        sessionId: s.id,
        userId,
        title: s.title,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })
    );
  }

  return { user: sanitizeUser(userRec), token: signToken(tokenId) };
}

export function loginUser(params: {
  email: string;
  password: string;
}): { user: UserProfile; token: string } {
  const email = params.email.trim().toLowerCase();
  const password = params.password;
  if (!email || !password) {
    throw new Error("Email and password are required.");
  }
  const userId = userIdByEmail.get(email);
  const rec = userId ? usersById.get(userId) : undefined;
  if (!rec) {
    throw new Error("Invalid email or password.");
  }
  if (!rec.passwordHash) {
    throw new Error("This account was created with Google. Click Continue with Google to sign in.");
  }
  if (!verifyPassword(password, rec.passwordHash)) {
    throw new Error("Invalid email or password.");
  }
  if (rec.isBanned) {
    throw new Error(
      rec.banReason
        ? `Your DPX account has been suspended: ${rec.banReason}`
        : "Your DPX account has been suspended by an administrator."
    );
  }

  const now = new Date().toISOString();
  const reconciledRole = resolveRoleForEmail(rec.email, rec.role);
  if (reconciledRole !== rec.role) {
    rec.role = reconciledRole;
    rec.updatedAt = now;
    syncUserToConvex(rec);
  }
  const tokenId = buildSessionTokenId(rec);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  authSessions.set(tokenId, { tokenId, userId: rec.id, createdAt: now, expiresAt });
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.createAuthSession", {
      tokenId,
      userId: rec.id,
      createdAt: now,
      expiresAt,
    })
  );

  return { user: sanitizeUser(rec), token: signToken(tokenId) };
}

export function signOAuthState(payload: Record<string, unknown>): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: Date.now(), nonce: crypto.randomUUID().slice(0, 8) }),
    "utf-8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", tokenSigningSecret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyOAuthState<T extends Record<string, unknown>>(state: string): T | null {
  const dot = state.indexOf(".");
  if (dot <= 0) return null;
  const body = state.slice(0, dot);
  const sig = state.slice(dot + 1);
  const expected = crypto.createHmac("sha256", tokenSigningSecret).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf-8")) as T & { iat?: number };
    if (!parsed.iat || Date.now() - parsed.iat > 15 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function loginOrRegisterGoogleUser(params: {
  email: string;
  displayName: string;
  googleSub: string;
  avatarUrl?: string;
}): { user: UserProfile; token: string; isNewUser: boolean } {
  const email = params.email.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Google account did not return a valid email address.");
  }

  const now = new Date().toISOString();
  let rec: StoredUserRecord | undefined;
  let isNewUser = false;

  // Match by Google sub first, then fall back to verified email
  for (const candidate of usersById.values()) {
    if (candidate.googleSub && candidate.googleSub === params.googleSub) {
      rec = candidate;
      break;
    }
  }
  if (!rec) {
    const existingId = userIdByEmail.get(email);
    if (existingId) rec = usersById.get(existingId);
  }

  if (rec) {
    if (rec.isBanned) {
      throw new Error(
        rec.banReason
          ? `Your DPX account has been suspended: ${rec.banReason}`
          : "Your DPX account has been suspended by an administrator."
      );
    }
    rec.googleSub = params.googleSub;
    rec.emailVerified = true;
    if (params.avatarUrl) rec.avatarUrl = params.avatarUrl;
    if (!rec.displayName && params.displayName) rec.displayName = params.displayName;
    rec.authProvider = rec.passwordHash ? "both" : "google";
    rec.hasPassword = Boolean(rec.passwordHash);
    rec.role = resolveRoleForEmail(rec.email, rec.role);
    rec.updatedAt = now;
    syncUserToConvex(rec);
  } else {
    isNewUser = true;
    const userId = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const cleanName = params.displayName.trim() || email.split("@")[0] || "DPX Learner";
    const rawHandle = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 16);
    const handle = `${rawHandle || "learner"}${Math.floor(100 + Math.random() * 899)}`;
    const avatarColor = AVATAR_PALETTE[usersById.size % AVATAR_PALETTE.length];
    const isFirstUser = getRealUsers().length === 0;
    const assignedRole: UserRole = resolveRoleForEmail(
      email,
      isFirstUser ? "super_admin" : "free_student"
    );

    rec = {
      id: userId,
      email,
      passwordHash: "",
      googleSub: params.googleSub,
      avatarUrl: params.avatarUrl,
      authProvider: "google",
      hasPassword: false,
      displayName: cleanName.slice(0, 60),
      handle,
      bio: isFirstUser ? "DPX Founder & Platform Administrator." : "Learning structured market analysis on DPX.",
      avatarColor,
      role: assignedRole,
      emailVerified: true,
      onboardingStep: 10,
      learningInterests: ["Crypto", "Forex"],
      learningGoals: ["Learn trading fundamentals"],
      teamTitle: isFirstUser ? "Platform Owner" : undefined,
      teamAvailability: isFirstUser ? "Online" : undefined,
      membershipTier: isFirstUser ? "premium" : "free",
      xpPoints: 50,
      streakDays: 1,
      followedUserIds: [],
      remindedClassIds: [],
      notificationSettings: defaultNotificationSettings(),
      privacySettings: defaultPrivacySettings(),
      experienceLevel: "Beginner",
      tradingStyle: "Intraday",
      preferredMarkets: ["Crypto", "Forex"],
      preferredPlatform: "TradingView",
      preferredAnalysisMode: "ict_smc",
      defaultRiskPct: 1.0,
      startingCapitalUsd: 100,
      accountCurrency: "USD",
      onboardingCompleted: false,
      createdAt: now,
      updatedAt: now,
    };

    usersById.set(userId, rec);
    userIdByEmail.set(email, userId);

    const ws = createEmptyWorkspace(userId, 100);
    workspacesByUser.set(userId, ws);

    syncUserToConvex(rec);
    for (const s of ws.sessions.values()) {
      fireConvexWrite(() =>
        convexClient!.mutation("tradingMemory.createSession", {
          sessionId: s.id,
          userId,
          title: s.title,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        })
      );
    }
  }

  const tokenId = buildSessionTokenId(rec);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  authSessions.set(tokenId, { tokenId, userId: rec.id, createdAt: now, expiresAt });
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.createAuthSession", {
      tokenId,
      userId: rec.id,
      createdAt: now,
      expiresAt,
    })
  );

  return { user: sanitizeUser(rec), token: signToken(tokenId), isNewUser };
}

export function verifyAuthToken(rawToken: string): UserProfile | null {
  if (!rawToken) return null;
  const tokenId = verifyTokenSignature(rawToken.trim());
  if (!tokenId || revokedTokenIds.has(tokenId)) return null;

  const sess = authSessions.get(tokenId);
  if (sess) {
    if (deletedUserIds.has(sess.userId)) {
      revokedTokenIds.add(tokenId);
      authSessions.delete(tokenId);
      saveLocalState();
      return null;
    }
    if (Date.parse(sess.expiresAt) < Date.now()) {
      authSessions.delete(tokenId);
      saveLocalState();
      return null;
    }
    const existing = usersById.get(sess.userId);
    if (existing) {
      if (existing.isBanned) {
        revokedTokenIds.add(tokenId);
        authSessions.delete(tokenId);
        saveLocalState();
        return null;
      }
      return sanitizeUser(existing);
    }
  }

  // Stateless HMAC-verified token hydration across cold-started serverless instances
  const claims = parseSessionTokenClaims(tokenId);
  if (!claims || claims.expiresMs < Date.now()) return null;
  if (deletedUserIds.has(claims.userId)) {
    revokedTokenIds.add(tokenId);
    return null;
  }

  let user = usersById.get(claims.userId) ?? (() => {
    const mappedId = userIdByEmail.get(claims.email);
    return mappedId ? usersById.get(mappedId) : undefined;
  })();

  if (user?.isBanned) {
    revokedTokenIds.add(tokenId);
    return null;
  }

  if (!user) {
    const now = new Date().toISOString();
    const isFirstUser = getRealUsers().length === 0;
    const resolvedRole = isFirstUser ? "super_admin" : claims.role;
    user = normalizeStoredUser({
      id: claims.userId,
      email: claims.email,
      passwordHash: "",
      displayName: claims.displayName,
      handle: claims.handle,
      bio: "Learning structured market analysis on DPX.",
      avatarColor: AVATAR_PALETTE[usersById.size % AVATAR_PALETTE.length],
      role: resolvedRole,
      emailVerified: claims.emailVerified,
      membershipTier: claims.membershipTier,
      premiumExpiresAt: claims.premiumExpiresAt,
      experienceLevel: "Beginner",
      tradingStyle: "Intraday",
      preferredMarkets: ["Crypto", "Forex"],
      preferredPlatform: "TradingView",
      preferredAnalysisMode: "ict_smc",
      defaultRiskPct: 1.0,
      startingCapitalUsd: claims.startingCapitalUsd,
      accountCurrency: "USD",
      onboardingCompleted: claims.onboardingCompleted,
      authProvider: "google",
      hasPassword: false,
      createdAt: now,
      updatedAt: now,
    });
    usersById.set(user.id, user);
    userIdByEmail.set(user.email, user.id);
    if (!workspacesByUser.has(user.id)) {
      workspacesByUser.set(user.id, createEmptyWorkspace(user.id, user.startingCapitalUsd));
    }
  }

  authSessions.set(tokenId, {
    tokenId,
    userId: user.id,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(claims.expiresMs).toISOString(),
  });
  return sanitizeUser(user);
}

export function logoutAuthToken(rawToken: string): void {
  const tokenId = verifyTokenSignature(rawToken.trim());
  if (!tokenId) return;
  revokedTokenIds.add(tokenId);
  authSessions.delete(tokenId);
  saveLocalState();
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.deleteAuthSession", { tokenId })
  );
}

export function updateUserProfile(
  userId: string,
  patch: Partial<
    Pick<
      UserProfile,
      | "displayName"
      | "handle"
      | "bio"
      | "avatarColor"
      | "avatarUrl"
      | "onboardingStep"
      | "learningInterests"
      | "learningGoals"
      | "riskDisclosureAcceptedAt"
      | "teamTitle"
      | "teamAvailability"
      | "teamBio"
      | "notificationSettings"
      | "privacySettings"
      | "experienceLevel"
      | "tradingStyle"
      | "preferredMarkets"
      | "preferredPlatform"
      | "preferredAnalysisMode"
      | "defaultRiskPct"
      | "startingCapitalUsd"
      | "accountCurrency"
      | "onboardingCompleted"
    >
  >
): UserProfile {
  const rec = usersById.get(userId);
  if (!rec) throw new Error("User profile not found.");

  if (typeof patch.displayName === "string" && patch.displayName.trim()) {
    rec.displayName = patch.displayName.trim().slice(0, 60);
  }
  if (typeof patch.handle === "string" && patch.handle.trim()) {
    rec.handle = patch.handle
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 24);
  }
  if (typeof patch.bio === "string") {
    rec.bio = patch.bio.trim().slice(0, 240);
  }
  if (typeof patch.avatarColor === "string" && patch.avatarColor.trim()) {
    rec.avatarColor = patch.avatarColor.trim();
  }
  if (typeof patch.avatarUrl === "string") {
    const cleanUrl = patch.avatarUrl.trim();
    if (!cleanUrl) {
      rec.avatarUrl = undefined;
    } else if (/^(https:\/\/|http:\/\/|\/api\/media\/|data:image\/)/i.test(cleanUrl)) {
      rec.avatarUrl = cleanUrl.slice(0, 280_000);
    }
  }
  if (typeof patch.onboardingStep === "number" && Number.isFinite(patch.onboardingStep)) {
    rec.onboardingStep = Math.max(1, Math.min(11, Math.round(patch.onboardingStep)));
  }
  if (Array.isArray(patch.learningInterests)) {
    rec.learningInterests = patch.learningInterests
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 10);
  }
  if (Array.isArray(patch.learningGoals)) {
    rec.learningGoals = patch.learningGoals
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 8);
  }
  if (typeof patch.riskDisclosureAcceptedAt === "string" && patch.riskDisclosureAcceptedAt.trim()) {
    rec.riskDisclosureAcceptedAt = patch.riskDisclosureAcceptedAt.trim();
  }
  if (isStaffRole(rec.role)) {
    if (typeof patch.teamTitle === "string") rec.teamTitle = patch.teamTitle.trim().slice(0, 60) || undefined;
    if (
      patch.teamAvailability === "Online" ||
      patch.teamAvailability === "Away" ||
      patch.teamAvailability === "Offline"
    ) {
      rec.teamAvailability = patch.teamAvailability;
    }
    if (typeof patch.teamBio === "string") rec.teamBio = patch.teamBio.trim().slice(0, 240) || undefined;
  }
  if (patch.notificationSettings && typeof patch.notificationSettings === "object") {
    rec.notificationSettings = {
      ...rec.notificationSettings,
      ...patch.notificationSettings,
    };
  }
  if (patch.privacySettings && typeof patch.privacySettings === "object") {
    rec.privacySettings = {
      ...rec.privacySettings,
      ...patch.privacySettings,
    };
  }
  if (
    patch.experienceLevel === "Beginner" ||
    patch.experienceLevel === "Intermediate" ||
    patch.experienceLevel === "Systematic"
  ) {
    rec.experienceLevel = patch.experienceLevel;
  }
  if (
    patch.tradingStyle === "Scalp" ||
    patch.tradingStyle === "Intraday" ||
    patch.tradingStyle === "Swing" ||
    patch.tradingStyle === "Position"
  ) {
    rec.tradingStyle = patch.tradingStyle;
  }
  if (Array.isArray(patch.preferredMarkets) && patch.preferredMarkets.length > 0) {
    rec.preferredMarkets = patch.preferredMarkets
      .map((m) => String(m).trim())
      .filter(Boolean)
      .slice(0, 6);
  }
  if (
    patch.preferredPlatform === "TradingView" ||
    patch.preferredPlatform === "MetaTrader" ||
    patch.preferredPlatform === "Exness" ||
    patch.preferredPlatform === "Bybit" ||
    patch.preferredPlatform === "Binance"
  ) {
    rec.preferredPlatform = patch.preferredPlatform;
  }
  if (
    patch.preferredAnalysisMode === "ict_smc" ||
    patch.preferredAnalysisMode === "ict_only" ||
    patch.preferredAnalysisMode === "smc_only" ||
    patch.preferredAnalysisMode === "traditional" ||
    patch.preferredAnalysisMode === "all_combined"
  ) {
    rec.preferredAnalysisMode = patch.preferredAnalysisMode;
  }
  if (
    typeof patch.defaultRiskPct === "number" &&
    Number.isFinite(patch.defaultRiskPct) &&
    patch.defaultRiskPct >= 0.1 &&
    patch.defaultRiskPct <= 10
  ) {
    rec.defaultRiskPct = Number(patch.defaultRiskPct.toFixed(2));
  }
  if (
    typeof patch.startingCapitalUsd === "number" &&
    Number.isFinite(patch.startingCapitalUsd) &&
    patch.startingCapitalUsd >= 15
  ) {
    rec.startingCapitalUsd = Number(patch.startingCapitalUsd.toFixed(2));
  }
  if (typeof patch.accountCurrency === "string" && patch.accountCurrency.trim()) {
    rec.accountCurrency = patch.accountCurrency.trim().toUpperCase().slice(0, 6);
  }
  if (typeof patch.onboardingCompleted === "boolean") {
    rec.onboardingCompleted = patch.onboardingCompleted;
    if (patch.onboardingCompleted) rec.onboardingStep = 11;
  }
  rec.updatedAt = new Date().toISOString();

  saveLocalState();
  syncUserToConvex(rec);
  return sanitizeUser(rec);
}

export function completeUserOnboarding(
  userId: string,
  input: {
    displayName?: string;
    handle?: string;
    bio?: string;
    avatarColor?: string;
    avatarUrl?: string;
    experienceLevel?: UserProfile["experienceLevel"];
    tradingStyle?: UserProfile["tradingStyle"];
    preferredMarkets?: string[];
    learningInterests?: string[];
    learningGoals?: string[];
    riskDisclosureAccepted?: boolean;
    preferredPlatform?: UserProfile["preferredPlatform"];
    preferredAnalysisMode?: UserProfile["preferredAnalysisMode"];
    defaultRiskPct?: number;
    startingCapitalUsd?: number;
    accountCurrency?: string;
  }
): { user: UserProfile; wallet: PaperWalletState; token?: string } {
  const rawCapital = Number(input.startingCapitalUsd);
  const capital = Number.isFinite(rawCapital) && rawCapital >= 15 ? rawCapital : 100;

  const user = updateUserProfile(userId, {
    displayName: input.displayName,
    handle: input.handle,
    bio: input.bio,
    avatarColor: input.avatarColor,
    avatarUrl: input.avatarUrl,
    experienceLevel: input.experienceLevel,
    tradingStyle: input.tradingStyle,
    preferredMarkets: input.preferredMarkets,
    learningInterests: input.learningInterests,
    learningGoals: input.learningGoals,
    riskDisclosureAcceptedAt: input.riskDisclosureAccepted ? new Date().toISOString() : undefined,
    preferredPlatform: input.preferredPlatform,
    preferredAnalysisMode: input.preferredAnalysisMode,
    defaultRiskPct: input.defaultRiskPct ?? 1.0,
    startingCapitalUsd: capital,
    accountCurrency: input.accountCurrency || "USD",
    onboardingCompleted: true,
    onboardingStep: 11,
  });

  const walletOut = runWithUserContext(userId, () =>
    updateWalletBalance({
      action: "reset",
      amountUsd: capital,
      note: `Funded DPX Paper Wallet with $${capital.toFixed(2)} starting capital`,
      source: "manual",
    })
  );

  const rec = usersById.get(userId);
  let token: string | undefined;
  if (rec) {
    const tokenId = buildSessionTokenId(rec);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    authSessions.set(tokenId, { tokenId, userId: rec.id, createdAt: now, expiresAt });
    saveLocalState();
    fireConvexWrite(() =>
      convexClient!.mutation("tradingMemory.createAuthSession", {
        tokenId,
        userId: rec.id,
        createdAt: now,
        expiresAt,
      })
    );
    token = signToken(tokenId);
  }

  return { user, wallet: walletOut.wallet, token };
}

export function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): UserProfile {
  const rec = usersById.get(userId);
  if (!rec) throw new Error("User not found.");
  if (rec.passwordHash && !verifyPassword(currentPassword, rec.passwordHash)) {
    throw new Error("Current password is incorrect.");
  }
  if (!newPassword || newPassword.length < 6) {
    throw new Error("New password must be at least 6 characters.");
  }
  rec.passwordHash = hashPassword(newPassword);
  rec.hasPassword = true;
  rec.authProvider = rec.googleSub ? "both" : "password";
  rec.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(rec);
  return sanitizeUser(rec);
}

export async function requestPasswordReset(params: {
  email: string;
  origin?: string;
}): Promise<{
  accepted: boolean;
  emailSent: boolean;
  requiresEmailProvider?: boolean;
  detail: string;
}> {
  const email = params.email.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }

  const userId = userIdByEmail.get(email);
  const rec = userId ? usersById.get(userId) : undefined;
  if (!rec) {
    return {
      accepted: true,
      emailSent: false,
      detail: "If an account exists for that email address, reset instructions will be dispatched.",
    };
  }

  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (!resendKey) {
    return {
      accepted: true,
      emailSent: false,
      requiresEmailProvider: true,
      detail:
        "Email delivery requires RESEND_API_KEY (and optional EMAIL_FROM) in AI Studio Settings > Secrets. If this account uses your Google email, click Continue with Google to sign in immediately.",
    };
  }

  const rawToken = `rst_${crypto.randomBytes(24).toString("base64url")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  const resetId = `prst_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

  const record: PasswordResetRecord = {
    resetId,
    userId: rec.id,
    email,
    tokenHash,
    createdAt,
    expiresAt,
  };
  passwordResetsByHash.set(tokenHash, record);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.createPasswordReset", {
      resetId,
      userId: rec.id,
      email,
      tokenHash,
      createdAt,
      expiresAt,
    })
  );

  const cleanOrigin = (params.origin || process.env.APP_URL || "").trim().replace(/\/+$/, "");
  const resetLink = cleanOrigin ? `${cleanOrigin}/?reset_token=${encodeURIComponent(rawToken)}` : "";
  const fromAddr = (process.env.EMAIL_FROM || "DPX Trading Signals <onboarding@resend.dev>").trim();

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0a0a0a;color:#f5f5f5;border-radius:12px;border:1px solid #262626">
      <h2 style="margin:0 0 12px;color:#10b981;font-size:18px">DPX Trading Signals · Password Reset</h2>
      <p style="font-size:14px;line-height:1.6;color:#d4d4d4">
        Hi ${rec.displayName}, we received a request to reset your DPX Trading Signals workspace password.
      </p>
      ${
        resetLink
          ? `<p style="margin:20px 0"><a href="${resetLink}" style="display:inline-block;background:#10b981;color:#000;font-weight:700;padding:12px 20px;border-radius:8px;text-decoration:none;font-size:14px">Reset Password</a></p>`
          : ""
      }
      <p style="font-size:12px;color:#a3a3a3;line-height:1.5">
        Reset token (expires in 30 minutes):<br/>
        <code style="display:inline-block;margin-top:6px;padding:6px 10px;background:#000;border:1px solid #333;border-radius:6px;color:#34d399">${rawToken}</code>
      </p>
      <p style="font-size:11px;color:#737373;margin-top:20px">If you did not request this, you can safely ignore this email.</p>
    </div>
  `;

  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddr,
      to: [email],
      subject: "Reset your DPX Trading Signals password",
      html,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Email service returned ${resp.status}: ${errText.slice(0, 140)}`);
  }

  return {
    accepted: true,
    emailSent: true,
    detail: `Password reset email dispatched to ${email}. Check your inbox (expires in 30 minutes).`,
  };
}

export function resetPasswordWithToken(params: {
  token: string;
  newPassword: string;
}): { updated: boolean; email: string } {
  const rawToken = params.token.trim();
  const newPassword = params.newPassword;
  if (!rawToken) throw new Error("Reset token is required.");
  if (!newPassword || newPassword.length < 6) {
    throw new Error("New password must be at least 6 characters.");
  }

  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const record = passwordResetsByHash.get(tokenHash);
  if (!record || record.usedAt) {
    throw new Error("Invalid or already-used password reset token.");
  }
  if (Date.parse(record.expiresAt) < Date.now()) {
    throw new Error("This password reset token has expired. Please request a new one.");
  }

  const user = usersById.get(record.userId);
  if (!user) throw new Error("User account no longer exists.");

  const now = new Date().toISOString();
  record.usedAt = now;
  user.passwordHash = hashPassword(newPassword);
  user.hasPassword = true;
  user.authProvider = user.googleSub ? "both" : "password";
  user.updatedAt = now;

  // Revoke active sessions for security after password reset
  for (const [tid, sess] of authSessions.entries()) {
    if (sess.userId === user.id) {
      authSessions.delete(tid);
      fireConvexWrite(() =>
        convexClient!.mutation("tradingMemory.deleteAuthSession", { tokenId: tid })
      );
    }
  }

  saveLocalState();
  syncUserToConvex(user);
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.markPasswordResetUsed", {
      tokenHash,
      usedAt: now,
    })
  );

  return { updated: true, email: user.email };
}

export function getStorageStatus() {
  const sb = getSupabaseConfig();
  const ws = getWorkspace();
  return {
    backend: sb.configured && convexSynced ? ("supabase" as const) : ("local-durable-disk" as const),
    supabaseUrlConfigured: sb.configured,
    supabaseSynced: convexSynced,
    supabaseWalletReady: convexWalletReady,
    supabaseKeySource: sb.keySource,
    convexUrlConfigured: sb.configured,
    convexSynced,
    convexWalletReady,
    schemaPendingDeploy: convexSchemaPendingDeploy,
    dataFile: ".vibe-data/state.json",
    lastSupabaseError: lastConvexError,
    lastConvexError,
    sessionCount: ws.sessions.size,
    journalCount: ws.journalEntries.length,
    memoryCount: ws.memories.length,
    reportCount: ws.analysisReports.length,
    integrations: {
      supabase: sb.configured,
      oanda: Boolean((process.env.OANDA_API_KEY || "").trim()),
      finnhub: Boolean((process.env.FINNHUB_API_KEY || "").trim()),
      twelvedata: Boolean((process.env.TWELVEDATA_API_KEY || "").trim()),
      googleOAuth: Boolean((process.env.GOOGLE_CLIENT_ID || "").trim() && (process.env.GOOGLE_CLIENT_SECRET || "").trim()),
      resendEmail: Boolean((process.env.RESEND_API_KEY || "").trim()),
      paystack: Boolean((process.env.PAYSTACK_SECRET_KEY || "").trim()),
    },
  };
}

export function getAiProviderRoutingConfig(): AiProviderRoutingConfig {
  return {
    priorityOrder: [...aiProviderRouting.priorityOrder],
    enabledProviders: { ...aiProviderRouting.enabledProviders },
    modelOverrides: { ...aiProviderRouting.modelOverrides },
    autoFailover: aiProviderRouting.autoFailover,
    updatedAt: aiProviderRouting.updatedAt,
  };
}

export function updateAiProviderRoutingConfig(patch: {
  priorityOrder?: AiProviderId[];
  enabledProviders?: Partial<Record<AiProviderId, boolean>>;
  modelOverrides?: Partial<Record<AiProviderId, string>>;
  autoFailover?: boolean;
}): AiProviderRoutingConfig {
  if (Array.isArray(patch.priorityOrder)) {
    const valid = patch.priorityOrder.filter((id): id is AiProviderId =>
      VALID_PROVIDER_IDS.includes(id)
    );
    const missing = VALID_PROVIDER_IDS.filter((id) => !valid.includes(id));
    aiProviderRouting.priorityOrder = [...new Set([...valid, ...missing])];
  }
  if (patch.enabledProviders && typeof patch.enabledProviders === "object") {
    for (const id of VALID_PROVIDER_IDS) {
      if (typeof patch.enabledProviders[id] === "boolean") {
        aiProviderRouting.enabledProviders[id] = patch.enabledProviders[id] as boolean;
      }
    }
  }
  if (patch.modelOverrides && typeof patch.modelOverrides === "object") {
    for (const id of VALID_PROVIDER_IDS) {
      if (id in patch.modelOverrides) {
        const safeModel = sanitizeModelOverride(patch.modelOverrides[id]);
        if (safeModel) {
          aiProviderRouting.modelOverrides[id] = safeModel;
        } else {
          delete aiProviderRouting.modelOverrides[id];
        }
      }
    }
  }
  if (typeof patch.autoFailover === "boolean") {
    aiProviderRouting.autoFailover = patch.autoFailover;
  }
  aiProviderRouting.updatedAt = new Date().toISOString();
  saveLocalState();
  const snapshot = getAiProviderRoutingConfig();
  syncAiProviderRoutingToConvex(snapshot);
  return snapshot;
}

export function exportFullState() {
  const ws = getWorkspace();
  return {
    version: 4,
    exportedAt: new Date().toISOString(),
    userId: getCurrentUserId(),
    journalEntries: ws.journalEntries.slice(),
    sessions: Array.from(ws.sessions.values()),
    memories: ws.memories.slice(),
    analysisReports: ws.analysisReports.slice(),
    walletState: {
      ...ws.walletState,
      transactions: ws.walletState.transactions.slice(),
      importedFillRefs: ws.walletState.importedFillRefs.slice(),
    },
    aiProviderRouting: getAiProviderRoutingConfig(),
  };
}

export function importFullState(raw: unknown): {
  sessionsImported: number;
  journalImported: number;
  memoriesImported: number;
} {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid backup payload: expected JSON object.");
  }
  const obj = raw as Record<string, any>;
  if (
    !Array.isArray(obj.journalEntries) &&
    !Array.isArray(obj.sessions) &&
    !Array.isArray(obj.memories) &&
    !obj.walletState
  ) {
    throw new Error("Backup JSON does not contain sessions, journalEntries, memories, or walletState.");
  }

  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);

  if (Array.isArray(obj.journalEntries)) {
    const valid = obj.journalEntries
      .filter((e) => e && typeof e.id === "string" && typeof e.symbol === "string")
      .map((e) => ({ ...e, userId: uid }));
    ws.journalEntries.splice(0, ws.journalEntries.length, ...valid);
  }
  if (Array.isArray(obj.sessions)) {
    ws.sessions.clear();
    for (const s of obj.sessions) {
      if (s && typeof s.id === "string" && Array.isArray(s.turns)) {
        ws.sessions.set(s.id, { ...s, userId: uid });
      }
    }
    if (ws.sessions.size === 0) {
      const id = `sess_${uid.slice(0, 8)}_main`;
      const now = new Date().toISOString();
      ws.sessions.set(id, {
        id,
        userId: uid,
        title: "DPX Signal Studio",
        createdAt: now,
        updatedAt: now,
        turns: [],
      });
    }
  }
  if (Array.isArray(obj.memories)) {
    const validMem = obj.memories
      .filter((m) => m && typeof m.id === "string" && typeof m.title === "string")
      .map((m) => ({ ...m, userId: uid }));
    ws.memories.splice(0, ws.memories.length, ...validMem);
  }
  if (Array.isArray(obj.analysisReports)) {
    const validRep = obj.analysisReports
      .filter((r) => r && typeof r.id === "string" && typeof r.symbol === "string")
      .map((r) => ({ ...r, userId: uid }));
    ws.analysisReports.splice(0, ws.analysisReports.length, ...validRep.slice(0, 40));
  }
  if (obj.walletState) {
    applyLoadedWalletState(ws.walletState, obj.walletState);
  }
  if (obj.aiProviderRouting) {
    applyLoadedProviderRouting(obj.aiProviderRouting);
  }
  saveLocalState();
  return {
    sessionsImported: ws.sessions.size,
    journalImported: ws.journalEntries.length,
    memoriesImported: ws.memories.length,
  };
}

export function listAnalysisReports(): HistoricalAnalysisReport[] {
  const ws = getWorkspace();
  return ws.analysisReports.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getAnalysisReport(id: string): HistoricalAnalysisReport | undefined {
  return getWorkspace().analysisReports.find((r) => r.id === id);
}

export function saveAnalysisReport(
  input: Omit<HistoricalAnalysisReport, "id" | "createdAt"> & { id?: string; createdAt?: string }
): HistoricalAnalysisReport {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const report: HistoricalAnalysisReport = {
    ...input,
    userId: uid,
    id: input.id || `rep_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: input.createdAt || new Date().toISOString(),
  };
  const existingIdx = ws.analysisReports.findIndex((r) => r.id === report.id);
  if (existingIdx >= 0) ws.analysisReports.splice(existingIdx, 1);
  ws.analysisReports.unshift(report);
  if (ws.analysisReports.length > 40) ws.analysisReports.length = 40;
  saveLocalState();

  const compactImage =
    report.imageDataUrl && report.imageDataUrl.length <= 120_000 ? report.imageDataUrl : undefined;
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.saveAnalysisReport", {
      reportId: report.id,
      userId: uid,
      createdAt: report.createdAt,
      kind: report.kind,
      symbol: report.symbol,
      timeframe: report.timeframe,
      platform: report.platform,
      analysisMode: report.analysisMode,
      direction: report.direction,
      action: report.action,
      confidenceScore: report.confidenceScore,
      summary: report.summary,
      payloadJson: JSON.stringify(report.payload ?? {}),
      imageDataUrl: compactImage,
    })
  );

  return report;
}

export function deleteAnalysisReport(id: string): boolean {
  const ws = getWorkspace();
  const idx = ws.analysisReports.findIndex((r) => r.id === id);
  if (idx < 0) return false;
  ws.analysisReports.splice(idx, 1);
  saveLocalState();
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.deleteAnalysisReport", { reportId: id })
  );
  return true;
}

export function listAgentSessions() {
  const ws = getWorkspace();
  return Array.from(ws.sessions.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getAgentSession(id: string): AgentSession | undefined {
  return getWorkspace().sessions.get(id);
}

export function createAgentSession(title?: string): AgentSession {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const id = `sess_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const now = new Date().toISOString();
  const s: AgentSession = {
    id,
    userId: uid,
    title: title?.trim() || "New Signal Research",
    createdAt: now,
    updatedAt: now,
    turns: [],
  };
  ws.sessions.set(id, s);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.createSession", {
      sessionId: s.id,
      userId: uid,
      title: s.title,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })
  );

  return s;
}

export function appendSessionTurn(sessionId: string, turn: ChatTurn, maybeTitle?: string): AgentSession {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  let s = ws.sessions.get(sessionId);
  if (!s) {
    s = createAgentSession(maybeTitle);
  }
  if (
    maybeTitle &&
    s.turns.length === 0 &&
    (s.title === "DPX Signal Studio" ||
      s.title === "Chart Analysis Workspace" ||
      s.title === "New Signal Research" ||
      s.title === "New Chart Research" ||
      s.title === "New Chat")
  ) {
    s.title = maybeTitle;
  }
  s.turns.push(turn);
  s.updatedAt = new Date().toISOString();
  saveLocalState();

  const compactScreenshotReport = turn.screenshotReport
    ? {
        ...turn.screenshotReport,
        verifiedLiveIct: turn.screenshotReport.verifiedLiveIct
          ? {
              ...turn.screenshotReport.verifiedLiveIct,
              bars: Array.isArray(turn.screenshotReport.verifiedLiveIct.bars)
                ? turn.screenshotReport.verifiedLiveIct.bars.slice(-40)
                : [],
            }
          : null,
      }
    : undefined;

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.appendTurn", {
      sessionId: s!.id,
      userId: uid,
      maybeTitle,
      turnId: turn.id,
      role: turn.role,
      content: turn.content,
      createdAt: turn.createdAt,
      hasImage: turn.hasImage,
      briefJson: turn.brief ? JSON.stringify(turn.brief) : undefined,
      quantJson: turn.quant ? JSON.stringify(turn.quant) : undefined,
      htfQuantJson: turn.htfQuant ? JSON.stringify(turn.htfQuant) : undefined,
      scanResultsJson: turn.scanResults ? JSON.stringify(turn.scanResults) : undefined,
      backtestJson: turn.backtest ? JSON.stringify(turn.backtest) : undefined,
      sourcesJson: turn.sources ? JSON.stringify(turn.sources) : undefined,
      screenshotReportJson: compactScreenshotReport ? JSON.stringify(compactScreenshotReport) : undefined,
      toolsUsed: turn.toolsUsed,
    })
  );

  return s;
}

export function renameAgentSession(sessionId: string, title: string): AgentSession | null {
  const ws = getWorkspace();
  const s = ws.sessions.get(sessionId);
  if (!s) return null;
  const clean = title.trim().slice(0, 80);
  if (!clean) return s;
  s.title = clean;
  s.updatedAt = new Date().toISOString();
  saveLocalState();
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.renameSession", {
      sessionId,
      title: clean,
    })
  );
  return s;
}

export function deleteAgentSession(sessionId: string): boolean {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  if (!ws.sessions.has(sessionId)) return false;
  ws.sessions.delete(sessionId);
  if (ws.sessions.size === 0) {
    const now = new Date().toISOString();
    const id = `sess_${uid.slice(0, 8)}_main`;
    ws.sessions.set(id, {
      id,
      userId: uid,
      title: "DPX Signal Studio",
      createdAt: now,
      updatedAt: now,
      turns: [],
    });
  }
  saveLocalState();
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.deleteSession", {
      sessionId,
    })
  );
  return true;
}

export function listJournalEntries(): JournalEntry[] {
  return getWorkspace().journalEntries.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addJournalEntry(input: Omit<JournalEntry, "id" | "createdAt">): JournalEntry {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const entry: JournalEntry = {
    ...input,
    userId: uid,
    id: `jrn_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  ws.journalEntries.unshift(entry);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.addJournalEntry", {
      entryId: entry.id,
      userId: uid,
      createdAt: entry.createdAt,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      action: entry.action,
      confidence: entry.confidence,
      visualBias: entry.visualBias,
      quantBias: entry.quantBias,
      aligned: entry.aligned,
      entryZone: entry.entryZone,
      stopLoss: entry.stopLoss,
      takeProfit: entry.takeProfit,
      holdingPeriod: entry.holdingPeriod,
      riskUsd: entry.riskUsd,
      outcome: entry.outcome,
      pnlPct: entry.pnlPct,
      notes: entry.notes,
    })
  );

  return entry;
}

export function updateJournalEntry(
  id: string,
  patch: Partial<Pick<JournalEntry, "outcome" | "pnlPct" | "notes">>
): JournalEntry | null {
  const ws = getWorkspace();
  const item = ws.journalEntries.find((e) => e.id === id);
  if (!item) return null;
  if (patch.outcome) item.outcome = patch.outcome;
  if (typeof patch.pnlPct === "number" && Number.isFinite(patch.pnlPct)) item.pnlPct = patch.pnlPct;
  if (typeof patch.notes === "string") item.notes = patch.notes;
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.updateJournalEntry", {
      entryId: id,
      outcome: patch.outcome,
      pnlPct: patch.pnlPct,
      notes: patch.notes,
    })
  );

  return item;
}

export function deleteJournalEntry(id: string): boolean {
  const ws = getWorkspace();
  const idx = ws.journalEntries.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  ws.journalEntries.splice(idx, 1);
  saveLocalState();

  fireConvexWrite(() => convexClient!.mutation("tradingMemory.deleteJournalEntry", { entryId: id }));
  return true;
}

export function computeJournalStats() {
  const entries = getWorkspace().journalEntries;
  const closedTrades = entries.filter(
    (e) =>
      e.action !== "Wait" &&
      (e.outcome === "WON" || e.outcome === "LOST" || e.outcome === "BREAKEVEN" || e.outcome === "EXPIRED")
  );
  const wins = closedTrades.filter((e) => e.outcome === "WON");
  const losses = closedTrades.filter((e) => e.outcome === "LOST");
  const winRate = closedTrades.length > 0 ? wins.length / closedTrades.length : 0;
  const avgWin = wins.length > 0 ? wins.reduce((s, e) => s + Math.abs(e.pnlPct), 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((s, e) => s + Math.abs(e.pnlPct), 0) / losses.length : 0;
  const expectancy = winRate * avgWin - (1 - winRate) * avgLoss;
  const alignedClosed = closedTrades.filter((e) => e.aligned);
  const alignedWinRate =
    alignedClosed.length > 0
      ? alignedClosed.filter((e) => e.outcome === "WON").length / alignedClosed.length
      : 0;
  const savedByWait = entries.filter((e) => e.outcome === "SAVED_BY_WAIT").length;
  const totalWaits = entries.filter((e) => e.action === "Wait").length;

  return {
    totalLogged: entries.length,
    openTrades: entries.filter((e) => e.outcome === "OPEN" && e.action !== "Wait").length,
    closedTrades: closedTrades.length,
    winRate: Number((winRate * 100).toFixed(1)),
    expectancyPct: Number(expectancy.toFixed(2)),
    alignedWinRate: Number((alignedWinRate * 100).toFixed(1)),
    totalWaits,
    savedByWait,
  };
}

// --- Paper Wallet Ledger & Live-Trade Readiness Engine ---

function mapSourceForConvex(
  source: WalletTxSource
): "ai_chat" | "journal" | "manual" | "broker_csv" | "broker_api" | "auto_tracker" {
  return source;
}

function syncWalletToConvex(userId: string, walletState: InternalWalletState, tx?: PaperWalletTransaction): void {
  fireConvexWrite(async () => {
    await convexClient!.mutation("tradingMemory.upsertWalletState", {
      walletId: walletState.walletId,
      userId,
      startingBalance: walletState.startingBalance,
      balance: walletState.balance,
      peakBalance: walletState.peakBalance,
      totalRealizedProfitUsd: walletState.totalRealizedProfitUsd,
      totalRealizedLossUsd: walletState.totalRealizedLossUsd,
      maxDrawdownPct: walletState.maxDrawdownPct,
      consecutiveLosses: walletState.consecutiveLosses,
      updatedAt: walletState.updatedAt,
    });
    if (tx) {
      await convexClient!.mutation("tradingMemory.addWalletTransaction", {
        txId: tx.id,
        userId,
        createdAt: tx.createdAt,
        type: tx.type,
        amountUsd: tx.amountUsd,
        balanceBefore: tx.balanceBefore,
        balanceAfter: tx.balanceAfter,
        symbol: tx.symbol,
        timeframe: tx.timeframe,
        journalEntryId: tx.journalEntryId,
        externalRef: tx.externalRef,
        note: tx.note,
        source: mapSourceForConvex(tx.source),
      });
    }
  });
}

export function hasImportedFill(externalRef: string): boolean {
  if (!externalRef) return false;
  const walletState = getWorkspace().walletState;
  if (walletState.importedFillRefs.includes(externalRef)) return true;
  return walletState.transactions.some((t) => t.externalRef === externalRef);
}

export function getWalletSummary(): PaperWalletState {
  const walletState = getWorkspace().walletState;
  const netPnlUsd = Number((walletState.totalRealizedProfitUsd - walletState.totalRealizedLossUsd).toFixed(2));
  const denom = walletState.startingBalance > 0 ? walletState.startingBalance : 15;
  const netReturnPct = Number(((netPnlUsd / denom) * 100).toFixed(2));
  const profitFactor =
    walletState.totalRealizedLossUsd > 0
      ? Number((walletState.totalRealizedProfitUsd / walletState.totalRealizedLossUsd).toFixed(2))
      : walletState.totalRealizedProfitUsd > 0
        ? 99
        : null;
  const currentDrawdownPct =
    walletState.peakBalance > 0 && walletState.balance < walletState.peakBalance
      ? Number((((walletState.peakBalance - walletState.balance) / walletState.peakBalance) * 100).toFixed(2))
      : 0;
  const tradeCount = walletState.transactions.filter((t) => t.type === "profit" || t.type === "loss").length;

  return {
    walletId: walletState.walletId,
    startingBalance: Number(walletState.startingBalance.toFixed(2)),
    balance: Number(walletState.balance.toFixed(2)),
    peakBalance: Number(walletState.peakBalance.toFixed(2)),
    totalRealizedProfitUsd: Number(walletState.totalRealizedProfitUsd.toFixed(2)),
    totalRealizedLossUsd: Number(walletState.totalRealizedLossUsd.toFixed(2)),
    netPnlUsd,
    netReturnPct,
    profitFactor,
    maxDrawdownPct: Number(walletState.maxDrawdownPct.toFixed(2)),
    currentDrawdownPct,
    consecutiveLosses: walletState.consecutiveLosses,
    tradeCount,
    updatedAt: walletState.updatedAt,
    transactions: walletState.transactions.slice(0, 40),
  };
}

export function recordWalletTradePnl(params: {
  kind: "profit" | "loss";
  amountUsd: number;
  symbol?: string;
  timeframe?: string;
  journalEntryId?: string;
  externalRef?: string;
  note?: string;
  source?: WalletTxSource;
  skipJournalCreation?: boolean;
}): { transaction: PaperWalletTransaction; wallet: PaperWalletState; journalEntry?: JournalEntry } {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const walletState = ws.walletState;

  const absAmount = Math.abs(Number(params.amountUsd));
  if (!Number.isFinite(absAmount) || absAmount <= 0) {
    throw new Error("amountUsd must be a positive number.");
  }
  const signedDelta = params.kind === "profit" ? absAmount : -absAmount;
  const balanceBefore = Number(walletState.balance.toFixed(2));
  const balanceAfter = Number(Math.max(0, balanceBefore + signedDelta).toFixed(2));
  const now = new Date().toISOString();

  walletState.balance = balanceAfter;
  if (balanceAfter > walletState.peakBalance) {
    walletState.peakBalance = balanceAfter;
  }
  if (params.kind === "profit") {
    walletState.totalRealizedProfitUsd = Number((walletState.totalRealizedProfitUsd + absAmount).toFixed(2));
    walletState.consecutiveLosses = 0;
  } else {
    walletState.totalRealizedLossUsd = Number((walletState.totalRealizedLossUsd + absAmount).toFixed(2));
    walletState.consecutiveLosses += 1;
  }

  if (walletState.peakBalance > 0 && balanceAfter < walletState.peakBalance) {
    const ddPct = ((walletState.peakBalance - balanceAfter) / walletState.peakBalance) * 100;
    if (ddPct > walletState.maxDrawdownPct) {
      walletState.maxDrawdownPct = Number(ddPct.toFixed(2));
    }
  }
  walletState.updatedAt = now;

  let linkedEntry: JournalEntry | undefined;
  const pnlPct =
    balanceBefore > 0 ? Number(((signedDelta / balanceBefore) * 100).toFixed(2)) : 0;
  const cleanSymbol = params.symbol?.trim().toUpperCase();

  if (params.journalEntryId) {
    const patched = updateJournalEntry(params.journalEntryId, {
      outcome: params.kind === "profit" ? "WON" : "LOST",
      pnlPct,
      notes: params.note,
    });
    if (patched) linkedEntry = patched;
  } else if (cleanSymbol && !params.skipJournalCreation) {
    const openMatch = ws.journalEntries.find(
      (e) =>
        e.outcome === "OPEN" &&
        e.action !== "Wait" &&
        e.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") === cleanSymbol.replace(/[^A-Z0-9]/g, "")
    );
    if (openMatch) {
      const patched = updateJournalEntry(openMatch.id, {
        outcome: params.kind === "profit" ? "WON" : "LOST",
        pnlPct,
        notes: params.note ? `${openMatch.notes ? `${openMatch.notes} | ` : ""}${params.note}` : openMatch.notes,
      });
      if (patched) linkedEntry = patched;
    } else {
      const userRiskPct = usersById.get(uid)?.defaultRiskPct ?? 1.0;
      linkedEntry = addJournalEntry({
        symbol: cleanSymbol,
        timeframe: (params.timeframe || "4h").trim(),
        action: "Buy",
        confidence: "Medium",
        visualBias: "Neutral",
        quantBias: "Neutral",
        aligned: true,
        entryZone:
          params.source === "broker_csv" || params.source === "broker_api"
            ? "Broker Fill Import"
            : "Logged via wallet P&L",
        stopLoss: "N/A",
        takeProfit: "N/A",
        holdingPeriod: "Closed",
        riskUsd: Number(((balanceBefore * userRiskPct) / 100).toFixed(2)),
        outcome: params.kind === "profit" ? "WON" : "LOST",
        pnlPct,
        notes:
          params.note ||
          `${params.kind === "profit" ? "Profit" : "Loss"} of $${absAmount.toFixed(2)} recorded in wallet.`,
      });
    }
  }

  if (params.externalRef && !walletState.importedFillRefs.includes(params.externalRef)) {
    walletState.importedFillRefs.push(params.externalRef);
    if (walletState.importedFillRefs.length > 2000) {
      walletState.importedFillRefs.splice(0, walletState.importedFillRefs.length - 2000);
    }
  }

  const tx: PaperWalletTransaction = {
    id: `wtx_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: now,
    type: params.kind,
    amountUsd: Number(signedDelta.toFixed(2)),
    balanceBefore,
    balanceAfter,
    symbol: cleanSymbol || undefined,
    timeframe: params.timeframe?.trim() || undefined,
    journalEntryId: linkedEntry?.id || params.journalEntryId,
    externalRef: params.externalRef,
    note:
      params.note?.trim() ||
      `${params.kind === "profit" ? "Realized profit" : "Realized loss"} of $${absAmount.toFixed(2)}${cleanSymbol ? ` on ${cleanSymbol}` : ""}`,
    source: params.source ?? "manual",
  };

  walletState.transactions.unshift(tx);
  saveLocalState();
  syncWalletToConvex(uid, walletState, tx);

  return {
    transaction: tx,
    wallet: getWalletSummary(),
    journalEntry: linkedEntry,
  };
}

export function updateWalletBalance(params: {
  action: "set_balance" | "deposit" | "withdraw" | "reset";
  amountUsd: number;
  note?: string;
  source?: WalletTxSource;
}): { transaction: PaperWalletTransaction; wallet: PaperWalletState } {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const walletState = ws.walletState;

  const amt = Number(params.amountUsd);
  if (!Number.isFinite(amt) || amt < 0) {
    throw new Error("amountUsd must be a non-negative number.");
  }

  const now = new Date().toISOString();
  const balanceBefore = Number(walletState.balance.toFixed(2));
  let balanceAfter = balanceBefore;
  let txType: WalletTxType = "adjustment";
  let delta = 0;

  if (params.action === "reset") {
    const newStart = amt >= 15 ? amt : amt > 0 ? amt : 100;
    walletState.startingBalance = Number(newStart.toFixed(2));
    walletState.balance = Number(newStart.toFixed(2));
    walletState.peakBalance = Number(newStart.toFixed(2));
    walletState.totalRealizedProfitUsd = 0;
    walletState.totalRealizedLossUsd = 0;
    walletState.maxDrawdownPct = 0;
    walletState.consecutiveLosses = 0;
    balanceAfter = walletState.balance;
    delta = Number((balanceAfter - balanceBefore).toFixed(2));
    txType = "reset";

    const userRec = usersById.get(uid);
    if (userRec && newStart >= 15) {
      userRec.startingCapitalUsd = walletState.startingBalance;
      userRec.updatedAt = now;
      syncUserToConvex(userRec);
    }
  } else if (params.action === "set_balance") {
    balanceAfter = Number(amt.toFixed(2));
    delta = Number((balanceAfter - balanceBefore).toFixed(2));
    if (walletState.transactions.length === 0) {
      walletState.startingBalance = balanceAfter;
      walletState.peakBalance = balanceAfter;
    } else if (balanceAfter > walletState.peakBalance) {
      walletState.peakBalance = balanceAfter;
    }
    walletState.balance = balanceAfter;
    txType = "adjustment";
  } else if (params.action === "deposit") {
    if (amt <= 0) throw new Error("Deposit amount must be greater than 0.");
    balanceAfter = Number((balanceBefore + amt).toFixed(2));
    delta = Number(amt.toFixed(2));
    walletState.balance = balanceAfter;
    walletState.startingBalance = Number((walletState.startingBalance + amt).toFixed(2));
    if (balanceAfter > walletState.peakBalance) {
      walletState.peakBalance = balanceAfter;
    }
    txType = "deposit";
  } else {
    if (amt <= 0) throw new Error("Withdrawal amount must be greater than 0.");
    balanceAfter = Number(Math.max(0, balanceBefore - amt).toFixed(2));
    delta = Number((balanceAfter - balanceBefore).toFixed(2));
    walletState.balance = balanceAfter;
    txType = "withdrawal";
  }

  walletState.updatedAt = now;
  const tx: PaperWalletTransaction = {
    id: `wtx_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: now,
    type: txType,
    amountUsd: delta,
    balanceBefore,
    balanceAfter,
    note:
      params.note?.trim() ||
      (params.action === "reset"
        ? `Set starting wallet capital to $${balanceAfter.toFixed(2)}`
        : params.action === "set_balance"
          ? `Set wallet balance to $${balanceAfter.toFixed(2)}`
          : params.action === "deposit"
            ? `Deposited $${amt.toFixed(2)} to wallet`
            : `Withdrew $${amt.toFixed(2)} from wallet`),
    source: params.source ?? "manual",
  };

  walletState.transactions.unshift(tx);
  saveLocalState();
  syncWalletToConvex(uid, walletState, tx);

  return { transaction: tx, wallet: getWalletSummary() };
}

export function computeLiveReadiness(): LiveReadinessReport {
  const wallet = getWalletSummary();
  const journal = computeJournalStats();
  const sampleTrades = Math.max(wallet.tradeCount, journal.closedTrades);
  const pf = wallet.profitFactor ?? 0;

  const hasSampleSize = sampleTrades >= 15;
  const hasProfitFactor =
    wallet.tradeCount > 0 ? pf >= 1.25 : journal.closedTrades > 0 && journal.expectancyPct > 0;
  const hasNetProfit = wallet.netPnlUsd > 0 || (wallet.tradeCount === 0 && journal.expectancyPct > 0);
  const hasDrawdownControl = wallet.maxDrawdownPct <= 15 && wallet.currentDrawdownPct <= 10;
  const hasStreakControl = wallet.consecutiveLosses < 3;

  const checks: LiveReadinessCheck[] = [
    {
      id: "sample_size",
      label: "Proven Paper Sample Size",
      passed: hasSampleSize,
      actual: `${sampleTrades} closed trades`,
      target: ">= 15 closed trades",
    },
    {
      id: "profit_factor",
      label: "Profit Factor / Edge",
      passed: hasProfitFactor,
      actual:
        wallet.profitFactor !== null
          ? `PF ${wallet.profitFactor === 99 ? "∞" : wallet.profitFactor.toFixed(2)}`
          : `${journal.expectancyPct >= 0 ? "+" : ""}${journal.expectancyPct}% exp`,
      target: "PF >= 1.25",
    },
    {
      id: "net_pnl",
      label: "Positive Net Wallet P&L",
      passed: hasNetProfit,
      actual: `${wallet.netPnlUsd >= 0 ? "+" : ""}$${wallet.netPnlUsd.toFixed(2)} (${wallet.netReturnPct >= 0 ? "+" : ""}${wallet.netReturnPct}%)`,
      target: "> $0.00 net profit",
    },
    {
      id: "drawdown",
      label: "Drawdown Control",
      passed: hasDrawdownControl,
      actual: `Max ${wallet.maxDrawdownPct}% · Now ${wallet.currentDrawdownPct}%`,
      target: "Max <= 15%, Current <= 10%",
    },
    {
      id: "streak",
      label: "Tilt / Loss-Streak Guard",
      passed: hasStreakControl,
      actual: `${wallet.consecutiveLosses} consecutive losses`,
      target: "< 3 consecutive losses",
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const blockers = checks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.actual} (need ${c.target})`);

  let score = 0;
  score += Math.min(30, Math.round((sampleTrades / 15) * 30));
  if (hasProfitFactor) score += 25;
  else if (pf >= 1.0) score += 12;
  if (hasNetProfit) score += 20;
  if (hasDrawdownControl) score += 15;
  if (hasStreakControl) score += 10;
  score = Math.max(0, Math.min(100, score));

  let verdict: LiveReadinessReport["verdict"] = "NOT_READY";
  let recommendedLiveRiskPct = 0;
  let headline = "";
  let guidance = "";

  if (passedCount === 5) {
    verdict = "READY_FOR_SMALL_LIVE";
    recommendedLiveRiskPct = wallet.maxDrawdownPct <= 8 && sampleTrades >= 25 ? 0.75 : 0.5;
    headline = `Ready for Small Live Capital (${sampleTrades} trades, PF ${wallet.profitFactor === 99 ? "∞" : pf.toFixed(2)}, ${wallet.netPnlUsd >= 0 ? "+" : ""}$${wallet.netPnlUsd.toFixed(2)})`;
    guidance = `All 5 readiness gates passed. Maintain strict ${recommendedLiveRiskPct}% risk per trade on your $${wallet.balance.toFixed(2)} capital.`;
  } else if (sampleTrades >= 8 && hasNetProfit && hasDrawdownControl && hasStreakControl && passedCount >= 3) {
    verdict = "CAUTION";
    recommendedLiveRiskPct = 0.25;
    headline = `Approaching Live Readiness (${passedCount}/5 gates passed)`;
    guidance =
      "Early positive expectancy detected, but sample size or profit factor is not yet proven. Stay disciplined until 15+ trades.";
  } else {
    verdict = "NOT_READY";
    recommendedLiveRiskPct = 0;
    headline = `Paper Calibration Active (${passedCount}/5 gates passed)`;
    guidance =
      wallet.consecutiveLosses >= 3
        ? "Loss-streak circuit breaker active (3+ losses in a row). Pause, review AI Memory lessons, and protect your capital."
        : "Log at least 15 simulated trades with positive net return, PF >= 1.25, and max drawdown under 15% to unlock high-conviction live readiness.";
  }

  return {
    verdict,
    score,
    headline,
    recommendedLiveRiskPct,
    checks,
    blockers,
    guidance,
  };
}

// --- Persistent AI Memory & Self-Learning Store ---

export function listMemories(filter?: { symbol?: string; category?: MemoryCategory }): TradingMemory[] {
  const symNorm = filter?.symbol?.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return getWorkspace().memories
    .filter((m) => {
      if (filter?.category && m.category !== filter.category) return false;
      if (symNorm) {
        const memSym = m.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
        return memSym === symNorm || memSym === "GLOBAL";
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addMemory(input: Omit<TradingMemory, "id" | "createdAt">): TradingMemory {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const normalizedSymbol = (input.symbol || "GLOBAL").trim().toUpperCase() || "GLOBAL";
  if (input.sourceRefId) {
    const existingIdx = ws.memories.findIndex(
      (m) => m.sourceRefId === input.sourceRefId && m.category === input.category
    );
    if (existingIdx >= 0) {
      ws.memories.splice(existingIdx, 1);
    }
  }

  const mem: TradingMemory = {
    ...input,
    userId: uid,
    symbol: normalizedSymbol,
    timeframe: (input.timeframe || "ALL").trim().toUpperCase(),
    importance: Math.min(5, Math.max(1, Math.round(input.importance || 3))),
    id: `mem_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  ws.memories.unshift(mem);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.addMemory", {
      memoryId: mem.id,
      userId: uid,
      createdAt: mem.createdAt,
      category: mem.category,
      symbol: mem.symbol,
      timeframe: mem.timeframe,
      title: mem.title,
      lesson: mem.lesson,
      mistakeTag: mem.mistakeTag,
      sourceType: mem.sourceType,
      sourceRefId: mem.sourceRefId,
      importance: mem.importance,
    })
  );

  return mem;
}

export function deleteMemory(id: string): boolean {
  const ws = getWorkspace();
  const idx = ws.memories.findIndex((m) => m.id === id);
  if (idx < 0) return false;
  ws.memories.splice(idx, 1);
  saveLocalState();

  fireConvexWrite(() => convexClient!.mutation("tradingMemory.deleteMemory", { memoryId: id }));
  return true;
}

export function buildCrossSessionLearningContext(params?: {
  focusSymbol?: string;
  excludeSessionId?: string;
}): string {
  const ws = getWorkspace();
  const profile = getCurrentUserProfile();
  const focusNorm = (params?.focusSymbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const wallet = getWalletSummary();
  const readiness = computeLiveReadiness();

  const rankedMemories = ws.memories
    .slice()
    .sort((a, b) => {
      const aMatch = focusNorm && a.symbol.replace(/[^A-Z0-9]/g, "") === focusNorm ? 2 : 0;
      const bMatch = focusNorm && b.symbol.replace(/[^A-Z0-9]/g, "") === focusNorm ? 2 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      if (a.importance !== b.importance) return b.importance - a.importance;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 8);

  const closedTrades = ws.journalEntries.filter((e) => e.outcome !== "OPEN").slice(0, 6);

  const pastChatSnippets: string[] = [];
  const sortedSessions = listAgentSessions().filter((s) => s.id !== params?.excludeSessionId);
  for (const s of sortedSessions.slice(0, 3)) {
    const recentTurns = s.turns.slice(-3);
    if (recentTurns.length === 0) continue;
    const turnSummary = recentTurns
      .map((t) => {
        const prefix = t.role === "user" ? "User" : "AI";
        const briefTag = t.brief
          ? ` [${t.brief.symbolAndTimeframe}: ${t.brief.suggestedAction}, ${t.brief.confidence}]`
          : "";
        return `  - ${prefix}${briefTag}: ${t.content.replace(/\s+/g, " ").slice(0, 140)}`;
      })
      .join("\n");
    pastChatSnippets.push(`Session "${s.title}" (${s.updatedAt.slice(0, 10)}):\n${turnSummary}`);
  }

  const sections: string[] = [];

  if (profile) {
    sections.push(
      `TRADER: ${profile.displayName} (@${profile.handle}) | ${profile.experienceLevel} | ${profile.tradingStyle} | Markets: ${profile.preferredMarkets.join(", ")} | Platform: ${profile.preferredPlatform} | Default Risk: ${profile.defaultRiskPct}%`
    );
  }

  const riskPct = profile?.defaultRiskPct ?? 1.0;
  const maxRiskUsd = Number(((wallet.balance * riskPct) / 100).toFixed(2));

  sections.push(
    `WALLET & READINESS: Balance $${wallet.balance.toFixed(2)} (Start $${wallet.startingBalance.toFixed(2)}, Peak $${wallet.peakBalance.toFixed(2)}) | Target ${riskPct}% Risk = $${maxRiskUsd.toFixed(2)} (ALWAYS calibrate sizing to $${wallet.balance.toFixed(2)}) | Net P&L: ${wallet.netPnlUsd >= 0 ? "+" : ""}$${wallet.netPnlUsd.toFixed(2)} (${wallet.netReturnPct >= 0 ? "+" : ""}${wallet.netReturnPct}%) | MaxDD ${wallet.maxDrawdownPct}% | Streak ${wallet.consecutiveLosses}L | Readiness: ${readiness.verdict} (${readiness.score}/100) — ${readiness.headline}`
  );

  const mistakeMemories = rankedMemories.filter((m) => m.category === "mistake_lesson");
  const otherMemories = rankedMemories.filter((m) => m.category !== "mistake_lesson");

  if (mistakeMemories.length > 0) {
    sections.push(
      `PAST MISTAKES TO AVOID (DO NOT REPEAT THESE ERRORS — ${mistakeMemories.length}):\n` +
        mistakeMemories
          .map(
            (m) =>
              `- [${m.symbol} ${m.timeframe} | P${m.importance}${m.mistakeTag ? ` | #${m.mistakeTag}` : ""}] ${m.title}: ${m.lesson.slice(0, 260)}`
          )
          .join("\n")
    );
  }

  if (otherMemories.length > 0) {
    sections.push(
      `LEARNED RULES & WINNING PATTERNS (${otherMemories.length}):\n` +
        otherMemories
          .map(
            (m) =>
              `- [${m.category.toUpperCase()} | ${m.symbol} ${m.timeframe} | P${m.importance}] ${m.title}: ${m.lesson.slice(0, 220)}`
          )
          .join("\n")
    );
  }

  if (closedTrades.length > 0) {
    sections.push(
      `CLOSED JOURNAL (${closedTrades.length}):\n` +
        closedTrades
          .map(
            (e) =>
              `- ${e.createdAt.slice(0, 10)} ${e.symbol} ${e.timeframe} ${e.action}->${e.outcome} (${e.pnlPct >= 0 ? "+" : ""}${e.pnlPct}%), Vis=${e.visualBias}/Q=${e.quantBias}${e.notes ? ` | ${e.notes.slice(0, 100)}` : ""}`
          )
          .join("\n")
    );
  }

  if (pastChatSnippets.length > 0) {
    sections.push(`RECENT SESSIONS:\n${pastChatSnippets.join("\n")}`);
  }

  return sections.join("\n\n").slice(0, 4500);
}

// --- Notifications & Autonomous AI Radar Preferences ---

export function subscribeUserNotifications(
  userId: string,
  listener: (notif: TradeNotification) => void
): () => void {
  const channel = `notif:${userId}`;
  notificationBus.on(channel, listener);
  return () => {
    notificationBus.off(channel, listener);
  };
}

export function listNotifications(limit = 80): TradeNotification[] {
  const ws = getWorkspace();
  return ws.notifications
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export function getUnreadNotificationCount(): number {
  return getWorkspace().notifications.filter((n) => !n.isRead).length;
}

async function maybeSendEmailAlert(userId: string, notif: TradeNotification): Promise<void> {
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (!resendKey) return;
  const ws = getWorkspace(userId);
  const user = usersById.get(userId);
  if (!user?.email || user.isBanned) return;
  const wantsEmail = ws.alertPreferences.emailAlertsEnabled || user.notificationSettings?.emailAlerts;
  if (!wantsEmail) return;
  if ((notif.adminOnlyRadar || notif.kind === "trade_exit_alert") && !isExecutiveAdminRole(user.role)) return;

  const fromAddr = (process.env.EMAIL_FROM || "DPX Trading Signals <onboarding@resend.dev>").trim();
  const appUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  const badgeColor =
    notif.kind === "trade_exit_alert"
      ? "#f43f5e"
      : notif.bias === "Bullish"
        ? "#10b981"
        : notif.bias === "Bearish"
          ? "#f43f5e"
          : "#17C6B8";

  const headerTag =
    notif.kind === "trade_exit_alert"
      ? `DPX Close Position Alert · ${notif.symbol} ${notif.timeframe}`
      : notif.adminOnlyRadar
        ? `DPX AI Market Radar · ${notif.bias} ${notif.action}`
        : notif.kind === "economic_alert"
          ? `DPX Economic Event Alert · ${notif.symbol} ${notif.timeframe}`
          : notif.kind === "breaking_news"
            ? `DPX Breaking Market News · ${notif.symbol}`
            : notif.kind === "signal_drop" || notif.kind === "outcome_update" || notif.kind === "trade_signal"
              ? `DPX Signal Alert · ${notif.symbol} ${notif.timeframe}`
              : `DPX Platform Notification`;

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#0a0a0a;color:#f5f5f5;border-radius:12px;border:1px solid #262626">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;color:${badgeColor};text-transform:uppercase">
        ${headerTag}
      </div>
      <h2 style="margin:8px 0 12px;font-size:18px;color:#fff">${notif.title}</h2>
      <p style="font-size:14px;line-height:1.55;color:#d4d4d4;white-space:pre-line">${notif.message}</p>
      ${
        notif.entryZone || notif.stopLoss || notif.takeProfit
          ? `<div style="margin:16px 0;padding:12px;background:#000;border:1px solid #262626;border-radius:8px;font-size:12px;color:#e5e5e5">
              <div><strong>${notif.leverage ? "Entry Zone:" : "Entry Point:"}</strong> ${notif.entryZone || "—"}</div>
              ${notif.leverage ? `<div><strong>Leverage:</strong> ${notif.leverage}</div>` : ""}
              <div><strong>Stop Loss:</strong> ${notif.stopLoss || "—"}</div>
              <div><strong>Take Profit:</strong> ${notif.takeProfit || "—"}</div>
              ${notif.breakevenRule ? `<div><strong>BE Logic:</strong> ${notif.breakevenRule}</div>` : ""}
              ${
                notif.capitalAllocationPct
                  ? `<div><strong>${notif.leverage ? "Capital:" : "Risk:"}</strong> ${
                      notif.leverage ? `Use ${notif.capitalAllocationPct} of capital` : `Risk ${notif.capitalAllocationPct} per trade`
                    }</div>`
                  : ""
              }
              <div><strong>Confidence:</strong> ${notif.confidenceScore}%${notif.riskRewardRatio ? ` · R:R ${notif.riskRewardRatio}:1` : ""}</div>
            </div>`
          : ""
      }
      ${
        notif.aiReasoning
          ? `<p style="font-size:12px;color:#a3a3a3;line-height:1.5">${notif.aiReasoning}</p>`
          : ""
      }
      ${
        appUrl
          ? `<p style="margin-top:20px"><a href="${appUrl}" style="display:inline-block;background:#10b981;color:#000;font-weight:700;padding:10px 18px;border-radius:8px;text-decoration:none;font-size:13px">Open DPX Trading Signals</a></p>`
          : ""
      }
    </div>
  `;

  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [user.email],
        subject: `[DPX] ${notif.title}`,
        html,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // non-fatal alert dispatch failure
  }
}

export function addNotification(
  input: Omit<TradeNotification, "id" | "createdAt" | "isRead" | "userId"> & {
    dedupeMinutes?: number;
  }
): TradeNotification | null {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const isSocialOrSystemKind =
    input.kind === "announcement" ||
    input.kind === "community" ||
    input.kind === "direct_message" ||
    input.kind === "academy" ||
    input.kind === "signal_drop" ||
    input.kind === "economic_alert" ||
    input.kind === "breaking_news";
  const defaultDedupeMin = isSocialOrSystemKind ? 1 : 45;
  const dedupeWindowMs = (input.dedupeMinutes ?? defaultDedupeMin) * 60_000;

  if (dedupeWindowMs > 0) {
    const cutoff = Date.now() - dedupeWindowMs;
    const dup = ws.notifications.find((n) => {
      if (Date.parse(n.createdAt) < cutoff || n.kind !== input.kind) return false;
      if (input.sourceRefId && n.sourceRefId) {
        return n.sourceRefId === input.sourceRefId;
      }
      if (isSocialOrSystemKind) {
        return n.title === input.title && n.message === input.message;
      }
      return (
        n.symbol.toUpperCase() === input.symbol.toUpperCase() &&
        n.timeframe.toLowerCase() === input.timeframe.toLowerCase() &&
        n.action === input.action
      );
    });
    if (dup) {
      return null;
    }
  }

  const notif: TradeNotification = {
    id: `ntf_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    userId: uid,
    createdAt: new Date().toISOString(),
    kind: input.kind,
    bias: input.bias,
    action: input.action,
    symbol: (input.symbol || "DPX").toUpperCase(),
    timeframe: input.timeframe || "LIVE",
    title: input.title,
    message: input.message,
    confidenceScore: Math.max(0, Math.min(100, Math.round(input.confidenceScore))),
    entryZone: input.entryZone,
    stopLoss: input.stopLoss,
    takeProfit: input.takeProfit,
    riskRewardRatio: input.riskRewardRatio,
    leverage: input.leverage,
    breakevenRule: input.breakevenRule,
    capitalAllocationPct: input.capitalAllocationPct,
    executionNote: input.executionNote,
    chartImageUrl: input.chartImageUrl,
    source: input.source,
    aiReasoning: input.aiReasoning,
    targetTab: input.targetTab,
    targetContext: input.targetContext,
    adminOnlyRadar: input.adminOnlyRadar,
    sourceRefId: input.sourceRefId,
    radarAnalysisSnapshot: input.radarAnalysisSnapshot,
    isRead: false,
  };

  ws.notifications.unshift(notif);
  if (ws.notifications.length > 120) {
    ws.notifications.splice(120);
  }
  saveLocalState();

  const convexKind = notif.kind;
  const legacyKind: "trade_signal" | "market_opportunity" | "outcome_update" | "system" =
    convexKind === "trade_signal" ||
    convexKind === "market_opportunity" ||
    convexKind === "outcome_update" ||
    convexKind === "system"
      ? convexKind
      : convexKind === "signal_drop"
        ? "trade_signal"
        : "system";
  const safeConvexChart =
    notif.chartImageUrl && notif.chartImageUrl.length <= 160_000
      ? notif.chartImageUrl
      : undefined;
  fireConvexWrite(
    async () => {
      const baseArgs = {
        notificationId: notif.id,
        userId: uid,
        createdAt: notif.createdAt,
        bias: notif.bias,
        action: notif.action,
        symbol: notif.symbol,
        timeframe: notif.timeframe,
        title: notif.title,
        message: notif.message,
        confidenceScore: notif.confidenceScore,
        entryZone: notif.entryZone,
        stopLoss: notif.stopLoss,
        takeProfit: notif.takeProfit,
        riskRewardRatio: notif.riskRewardRatio,
        source: notif.source,
        aiReasoning: notif.aiReasoning,
        targetTab: notif.targetTab,
        targetContextJson: notif.targetContext ? JSON.stringify(notif.targetContext) : undefined,
        isRead: notif.isRead,
      };
      try {
        await convexClient!.mutation("tradingMemory.createNotification", {
          ...baseArgs,
          kind: convexKind,
          adminOnlyRadar: notif.adminOnlyRadar,
          leverage: notif.leverage,
          breakevenRule: notif.breakevenRule,
          capitalAllocationPct: notif.capitalAllocationPct,
          executionNote: notif.executionNote,
          chartImageUrl: safeConvexChart,
        });
      } catch (err) {
        if (!isMissingConvexFunctionError(err)) throw err;
        try {
          await convexClient!.mutation("tradingMemory.createNotification", {
            ...baseArgs,
            kind: convexKind,
            adminOnlyRadar: notif.adminOnlyRadar,
          });
        } catch (err2) {
          if (!isMissingConvexFunctionError(err2)) throw err2;
          await convexClient!.mutation("tradingMemory.createNotification", {
            ...baseArgs,
            kind: legacyKind,
          });
        }
      }
    },
    { optionalSchema: true, label: "createNotification" }
  );

  notificationBus.emit(`notif:${uid}`, notif);
  if (notif.kind !== "system") {
    void maybeSendEmailAlert(uid, notif);
  }

  return notif;
}

export type AppNotificationInput = Omit<
  TradeNotification,
  "id" | "createdAt" | "isRead" | "userId"
> & {
  dedupeMinutes?: number;
};

export function pushUserNotification(
  targetUserId: string,
  settingKey: keyof Omit<UserNotificationSettings, "emailAlerts">,
  input: AppNotificationInput
): TradeNotification | null {
  const rec = usersById.get(targetUserId);
  if (!rec || rec.id === DEFAULT_USER_ID || rec.isBanned) return null;
  const safe = sanitizeUser(rec);
  if (safe.notificationSettings && safe.notificationSettings[settingKey] === false) {
    return null;
  }
  return runWithUserContext(targetUserId, () => addNotification(input));
}

export function broadcastAppNotification(params: {
  settingKey: keyof Omit<UserNotificationSettings, "emailAlerts">;
  excludeUserId?: string;
  includeAdminsOnly?: boolean;
  buildForUser: (user: UserProfile) => AppNotificationInput | null;
}): number {
  let delivered = 0;
  for (const rec of getRealUsers()) {
    if (rec.isBanned) continue;
    if (params.excludeUserId && rec.id === params.excludeUserId) continue;
    if (params.includeAdminsOnly && !isExecutiveAdminRole(rec.role)) continue;
    const safe = sanitizeUser(rec);
    if (safe.notificationSettings && safe.notificationSettings[params.settingKey] === false) {
      continue;
    }
    const payload = params.buildForUser(safe);
    if (!payload) continue;
    const created = runWithUserContext(rec.id, () => addNotification(payload));
    if (created) delivered += 1;
  }
  return delivered;
}

export function getNotificationById(id: string): TradeNotification | null {
  const ws = getWorkspace();
  return ws.notifications.find((n) => n.id === id) ?? null;
}

export function updateNotificationById(
  id: string,
  updater: (notif: TradeNotification) => TradeNotification
): TradeNotification | null {
  const ws = getWorkspace();
  const idx = ws.notifications.findIndex((n) => n.id === id);
  if (idx < 0) return null;
  const updated = updater(ws.notifications[idx]);
  ws.notifications[idx] = updated;
  saveLocalState();
  return updated;
}

export function markNotificationRead(id: string, isRead = true): boolean {
  const ws = getWorkspace();
  const item = ws.notifications.find((n) => n.id === id);
  if (!item) return false;
  item.isRead = isRead;
  saveLocalState();
  fireConvexWrite(
    () =>
      convexClient!.mutation("tradingMemory.markNotificationRead", {
        notificationId: id,
        isRead,
      }),
    { optionalSchema: true, label: "markNotificationRead" }
  );
  return true;
}

export function markAllNotificationsRead(): void {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  for (const n of ws.notifications) {
    n.isRead = true;
  }
  saveLocalState();
  fireConvexWrite(
    () => convexClient!.mutation("tradingMemory.markAllNotificationsRead", { userId: uid }),
    { optionalSchema: true, label: "markAllNotificationsRead" }
  );
}

export function deleteNotification(id: string): boolean {
  const ws = getWorkspace();
  const idx = ws.notifications.findIndex((n) => n.id === id);
  if (idx < 0) return false;
  ws.notifications.splice(idx, 1);
  saveLocalState();
  fireConvexWrite(
    () => convexClient!.mutation("tradingMemory.deleteNotification", { notificationId: id }),
    { optionalSchema: true, label: "deleteNotification" }
  );
  return true;
}

export function clearNotifications(): void {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  ws.notifications.splice(0, ws.notifications.length);
  saveLocalState();
  fireConvexWrite(
    () => convexClient!.mutation("tradingMemory.clearUserNotifications", { userId: uid }),
    { optionalSchema: true, label: "clearUserNotifications" }
  );
}

export function getAlertPreferences(): AutoAlertPreferences {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  return { ...ws.alertPreferences, userId: uid };
}

export function updateAlertPreferences(
  patch: Partial<
    Pick<
      AutoAlertPreferences,
      | "enabled"
      | "intervalMinutes"
      | "minConfidence"
      | "markets"
      | "timeframes"
      | "browserPushEnabled"
      | "emailAlertsEnabled"
      | "lastScanAt"
    >
  >
): AutoAlertPreferences {
  const uid = getCurrentUserId();
  const ws = getWorkspace(uid);
  const prefs = ws.alertPreferences;

  if (typeof patch.enabled === "boolean") prefs.enabled = patch.enabled;
  if (typeof patch.intervalMinutes === "number" && Number.isFinite(patch.intervalMinutes)) {
    prefs.intervalMinutes = Math.max(5, Math.min(60, Math.round(patch.intervalMinutes)));
  }
  if (typeof patch.minConfidence === "number" && Number.isFinite(patch.minConfidence)) {
    prefs.minConfidence = Math.max(80, Math.min(95, Math.round(patch.minConfidence)));
  }
  if (Array.isArray(patch.markets) && patch.markets.length > 0) {
    prefs.markets = patch.markets.map((m) => String(m).trim()).filter(Boolean).slice(0, 6);
  }
  if (Array.isArray(patch.timeframes) && patch.timeframes.length > 0) {
    prefs.timeframes = patch.timeframes.map((t) => String(t).trim()).filter(Boolean).slice(0, 5);
  }
  if (typeof patch.browserPushEnabled === "boolean") {
    prefs.browserPushEnabled = patch.browserPushEnabled;
  }
  if (typeof patch.emailAlertsEnabled === "boolean") {
    prefs.emailAlertsEnabled = patch.emailAlertsEnabled;
  }
  if (typeof patch.lastScanAt === "string") {
    prefs.lastScanAt = patch.lastScanAt;
  }
  prefs.updatedAt = new Date().toISOString();
  prefs.userId = uid;

  saveLocalState();
  fireConvexWrite(() =>
    convexClient!.mutation("tradingMemory.upsertAlertPreferences", {
      userId: uid,
      enabled: prefs.enabled,
      intervalMinutes: prefs.intervalMinutes,
      minConfidence: prefs.minConfidence,
      markets: prefs.markets,
      timeframes: prefs.timeframes,
      browserPushEnabled: prefs.browserPushEnabled,
      emailAlertsEnabled: prefs.emailAlertsEnabled,
      lastScanAt: prefs.lastScanAt,
      updatedAt: prefs.updatedAt,
    })
  );

  return { ...prefs };
}

// --- Admin Role Governance, Membership, Team & Directory Overview ---

function getRealUsers(): StoredUserRecord[] {
  return Array.from(usersById.values()).filter((u) => u.id !== DEFAULT_USER_ID);
}

export function getPlatformConvexSync(): {
  dataDir: string;
  convexClient: SupabaseBackendClient | null;
  fireConvexWrite: (op: () => Promise<unknown>, opts?: ConvexWriteOptions) => void;
} {
  return {
    dataDir: DATA_DIR,
    convexClient: ensureConvexClient(),
    fireConvexWrite,
  };
}

export function getUserByIdUnsafe(userId: string): UserProfile | null {
  const rec = usersById.get(userId);
  return rec && rec.id !== DEFAULT_USER_ID ? sanitizeUser(rec) : null;
}

export function listAllUsersSanitized(): UserProfile[] {
  return getRealUsers().map((u) => sanitizeUser(u));
}

export function ensureInitialAdminAssigned(syncChanged = true): StoredUserRecord | null {
  const realUsers = getRealUsers();
  if (realUsers.length === 0) return null;

  for (const u of realUsers) {
    u.role = normalizeUserRole(u.role, { hasActivePremium: u.membershipTier === "premium" });
    syncUserPremiumState(u);
  }

  const existingSuperOrExec = realUsers.find((u) => u.role === "super_admin")
    ?? realUsers.find((u) => isExecutiveAdminRole(u.role));

  if (existingSuperOrExec) {
    if (existingSuperOrExec.role === "admin") {
      existingSuperOrExec.role = "super_admin";
      existingSuperOrExec.emailVerified = true;
      existingSuperOrExec.membershipTier = "premium";
      existingSuperOrExec.updatedAt = new Date().toISOString();
      if (syncChanged) {
        saveLocalState();
        syncUserToConvex(existingSuperOrExec);
      }
    }
    return existingSuperOrExec;
  }

  const sorted = [...realUsers].sort(
    (a, b) => Date.parse(a.createdAt || "9999") - Date.parse(b.createdAt || "9999")
  );
  const firstUser = sorted[0];
  if (firstUser) {
    firstUser.role = "super_admin";
    firstUser.emailVerified = true;
    firstUser.membershipTier = "premium";
    firstUser.teamTitle = firstUser.teamTitle || "Platform Owner";
    firstUser.teamAvailability = firstUser.teamAvailability || "Online";
    firstUser.updatedAt = new Date().toISOString();
    if (syncChanged) {
      saveLocalState();
      syncUserToConvex(firstUser);
    }
  }
  return firstUser ?? null;
}

export function awardUserXp(userId: string, delta: number): UserProfile | null {
  const rec = usersById.get(userId);
  if (!rec || rec.id === DEFAULT_USER_ID) return null;
  rec.xpPoints = Math.max(0, Math.round((rec.xpPoints || 0) + delta));
  rec.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(rec);
  return sanitizeUser(rec);
}

export function toggleFollowUser(
  userId: string,
  targetUserId: string
): { followedUserIds: string[]; following: boolean; followersCount: number } {
  const rec = usersById.get(userId);
  if (!rec) throw new Error("User not found.");
  if (userId === targetUserId) throw new Error("You cannot follow yourself.");
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) throw new Error("Target member not found.");

  const exists = rec.followedUserIds.includes(targetUserId);
  if (exists) {
    rec.followedUserIds = rec.followedUserIds.filter((id) => id !== targetUserId);
  } else {
    rec.followedUserIds = [...rec.followedUserIds, targetUserId];
  }
  const now = new Date().toISOString();
  rec.updatedAt = now;
  saveLocalState();
  syncUserToConvex(rec);
  if (convexClient) {
    fireConvexWrite(() =>
      convexClient!.mutation("platformTables.setUserFollow", {
        followerId: userId,
        followingId: targetUserId,
        following: !exists,
        createdAt: now,
      })
    );
  }
  const followersCount = getRealUsers().filter((u) => u.followedUserIds.includes(targetUserId)).length;
  return { followedUserIds: [...rec.followedUserIds], following: !exists, followersCount };
}

export function toggleClassReminder(userId: string, classId: string): { remindedClassIds: string[]; reminded: boolean } {
  const rec = usersById.get(userId);
  if (!rec) throw new Error("User not found.");
  const exists = rec.remindedClassIds.includes(classId);
  if (exists) {
    rec.remindedClassIds = rec.remindedClassIds.filter((id) => id !== classId);
  } else {
    rec.remindedClassIds = [...rec.remindedClassIds, classId];
  }
  rec.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(rec);
  return { remindedClassIds: [...rec.remindedClassIds], reminded: !exists };
}

export function activatePremiumForUser(
  userId: string,
  months = 1,
  paystackCustomerCode?: string
): UserProfile {
  const rec = usersById.get(userId);
  if (!rec || rec.id === DEFAULT_USER_ID) throw new Error("User account not found.");

  const now = new Date();
  const baseStartMs =
    rec.premiumExpiresAt && Number.isFinite(Date.parse(rec.premiumExpiresAt)) && Date.parse(rec.premiumExpiresAt) > now.getTime()
      ? Date.parse(rec.premiumExpiresAt)
      : now.getTime();
  const expires = new Date(baseStartMs + Math.max(1, months) * 30 * 24 * 60 * 60 * 1000);

  if (!isStaffRole(rec.role) && rec.role !== "investor") {
    rec.role = "premium_student";
  }
  rec.membershipTier = "premium";
  if (!rec.premiumStartedAt) rec.premiumStartedAt = now.toISOString();
  rec.premiumExpiresAt = expires.toISOString();
  if (paystackCustomerCode) rec.paystackCustomerCode = paystackCustomerCode;
  rec.updatedAt = now.toISOString();
  saveLocalState();
  syncUserToConvex(rec);
  return sanitizeUser(rec);
}

export function revokePremiumForUser(actingAdminId: string, targetUserId: string): UserProfile {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isExecutiveAdminRole(actor.role)) {
    throw new Error("Executive admin privileges required.");
  }
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) {
    throw new Error("Target user not found.");
  }
  if (!isStaffRole(target.role) && target.role !== "investor") {
    target.role = "free_student";
    target.membershipTier = "free";
  }
  target.premiumExpiresAt = undefined;
  target.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(target);
  return sanitizeUser(target);
}

export interface TeamContactMember {
  id: string;
  displayName: string;
  handle: string;
  role: UserRole;
  teamCategory: "CEO" | "Admin" | "Instructor" | "Support";
  teamTitle: string;
  availability: "Online" | "Away" | "Offline";
  bio: string;
  avatarColor: string;
  avatarUrl?: string;
}

export function listTeamMembersPublic(): TeamContactMember[] {
  const realUsers = getRealUsers();
  const staff = realUsers.filter((u) => isStaffRole(u.role));
  return staff
    .map((u) => {
      const cat: TeamContactMember["teamCategory"] =
        u.role === "ceo"
          ? "CEO"
          : u.role === "instructor"
            ? "Instructor"
            : u.teamTitle?.toLowerCase().includes("support")
              ? "Support"
              : "Admin";
      return {
        id: u.id,
        displayName: u.displayName,
        handle: u.handle,
        role: u.role,
        teamCategory: cat,
        teamTitle:
          u.teamTitle ||
          (u.role === "ceo"
            ? "CEO & Head Strategist"
            : u.role === "super_admin"
              ? "Super Admin"
              : u.role === "instructor"
                ? "Academy Mentor"
                : "DPX Admin Team"),
        availability: u.teamAvailability || "Online",
        bio: u.teamBio || u.bio,
        avatarColor: u.avatarColor,
        avatarUrl: u.avatarUrl,
      };
    })
    .sort((a, b) => {
      const order = { CEO: 0, Admin: 1, Instructor: 2, Support: 3 };
      return order[a.teamCategory] - order[b.teamCategory];
    });
}

function mapCompactMemberNode(u: StoredUserRecord) {
  return {
    id: u.id,
    displayName: u.displayName,
    handle: u.handle,
    role: u.role,
    membershipTier: u.membershipTier,
    teamTitle: u.teamTitle,
    avatarColor: u.avatarColor,
    avatarUrl: u.avatarUrl,
  };
}

export function listPublicMemberDirectory(viewerId?: string, queryText?: string) {
  const viewer = viewerId ? usersById.get(viewerId) : undefined;
  const q = (queryText || "").trim().toLowerCase();
  const realUsers = getRealUsers();

  return realUsers
    .filter((u) => {
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q) ||
        (u.teamTitle || "").toLowerCase().includes(q) ||
        u.bio.toLowerCase().includes(q)
      );
    })
    .map((u) => {
      const safe = sanitizeUser(u);
      const isSelf = viewerId === safe.id;
      const isViewerStaff = viewer ? isStaffRole(viewer.role) : false;
      const isPrivate = !safe.privacySettings.showProfilePublicly && !isSelf && !isViewerStaff;
      const followersCount = realUsers.filter((other) => other.followedUserIds.includes(safe.id)).length;
      const followingCount = safe.followedUserIds.filter((fid) => usersById.has(fid)).length;

      return {
        id: safe.id,
        displayName: safe.displayName,
        handle: safe.handle,
        role: safe.role,
        membershipTier: safe.membershipTier,
        teamTitle: safe.teamTitle,
        teamAvailability: safe.teamAvailability,
        avatarColor: safe.avatarColor,
        avatarUrl: safe.avatarUrl,
        bio: isPrivate ? "Private DPX member profile" : safe.bio,
        experienceLevel: safe.experienceLevel,
        xpPoints: isPrivate ? 0 : safe.xpPoints,
        streakDays: isPrivate ? 0 : safe.streakDays,
        isPrivate,
        allowDirectMessages:
          isDirectMessageExec(safe.role) || (viewer ? isDirectMessageExec(viewer.role) : false),
        isFollowing: Boolean(viewer?.followedUserIds.includes(safe.id)),
        followsMe: Boolean(viewerId && safe.followedUserIds.includes(viewerId)),
        followersCount,
        followingCount,
      };
    })
    .sort((a, b) => {
      const aStaff = isStaffRole(a.role) ? 1 : 0;
      const bStaff = isStaffRole(b.role) ? 1 : 0;
      if (aStaff !== bStaff) return bStaff - aStaff;
      return b.xpPoints - a.xpPoints || b.followersCount - a.followersCount;
    })
    .slice(0, 80);
}

export function getPublicMemberProfile(targetUserId: string, viewerId?: string) {
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) return null;
  const safe = sanitizeUser(target);
  const viewer = viewerId ? usersById.get(viewerId) : undefined;
  const isSelf = viewerId === safe.id;
  const isViewerStaff = viewer ? isStaffRole(viewer.role) : false;
  const realUsers = getRealUsers();
  const followers = realUsers.filter((u) => u.followedUserIds.includes(safe.id));
  const following = safe.followedUserIds
    .map((fid) => usersById.get(fid))
    .filter((u): u is StoredUserRecord => Boolean(u && u.id !== DEFAULT_USER_ID));
  const canDm = isDirectMessageExec(safe.role) || (viewer ? isDirectMessageExec(viewer.role) : false);

  if (!safe.privacySettings.showProfilePublicly && !isSelf && !isViewerStaff) {
    return {
      id: safe.id,
      displayName: safe.displayName,
      handle: safe.handle,
      role: safe.role,
      membershipTier: safe.membershipTier,
      teamTitle: safe.teamTitle,
      teamAvailability: safe.teamAvailability,
      avatarColor: safe.avatarColor,
      avatarUrl: safe.avatarUrl,
      isPrivate: true,
      allowDirectMessages: canDm,
      xpPoints: 0,
      streakDays: 0,
      learningInterests: [],
      bio: "This student has set their profile to private.",
      isFollowing: Boolean(viewer?.followedUserIds.includes(safe.id)),
      followsMe: Boolean(viewerId && safe.followedUserIds.includes(viewerId)),
      followersCount: followers.length,
      followingCount: 0,
      followersList: [],
      followingList: [],
    };
  }

  return {
    id: safe.id,
    displayName: safe.displayName,
    handle: safe.handle,
    role: safe.role,
    membershipTier: safe.membershipTier,
    teamTitle: safe.teamTitle,
    teamAvailability: safe.teamAvailability,
    avatarColor: safe.avatarColor,
    avatarUrl: safe.avatarUrl,
    bio: safe.bio,
    experienceLevel: safe.experienceLevel,
    learningInterests: safe.learningInterests,
    xpPoints: safe.xpPoints,
    streakDays: safe.streakDays,
    isPrivate: false,
    allowDirectMessages: canDm,
    isFollowing: Boolean(viewer?.followedUserIds.includes(safe.id)),
    followsMe: Boolean(viewerId && safe.followedUserIds.includes(viewerId)),
    followersCount: followers.length,
    followingCount: following.length,
    followersList: followers.slice(0, 30).map(mapCompactMemberNode),
    followingList: following.slice(0, 30).map(mapCompactMemberNode),
    createdAt: safe.createdAt,
  };
}

export interface AdminUserSummary {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  role: UserRole;
  emailVerified: boolean;
  membershipTier: "free" | "premium";
  premiumExpiresAt?: string;
  teamTitle?: string;
  teamAvailability?: "Online" | "Away" | "Offline";
  xpPoints: number;
  authProvider: "password" | "google" | "both";
  avatarColor: string;
  avatarUrl?: string;
  isBanned?: boolean;
  bannedAt?: string;
  banReason?: string;
  isMuted?: boolean;
  mutedUntil?: string;
  muteReason?: string;
  onboardingCompleted: boolean;
  experienceLevel: UserProfile["experienceLevel"];
  tradingStyle: UserProfile["tradingStyle"];
  preferredPlatform: UserProfile["preferredPlatform"];
  walletBalanceUsd: number;
  startingCapitalUsd: number;
  netPnlUsd: number;
  journalCount: number;
  sessionCount: number;
  notificationCount: number;
  radarEnabled: boolean;
  lastScanAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    staffCount: number;
    adminCount: number;
    ceoCount: number;
    instructorCount: number;
    investorCount: number;
    premiumStudentCount: number;
    freeStudentCount: number;
    verifiedCount: number;
    onboardedCount: number;
    bannedCount: number;
    mutedCount: number;
    totalCapitalManagedUsd: number;
    totalJournalTrades: number;
    totalChatSessions: number;
    activeRadars: number;
  };
  users: AdminUserSummary[];
}

export function getAdminOverviewForAdmin(actingAdminId: string): AdminOverviewData {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isStaffRole(actor.role)) {
    throw new Error("Staff or admin privileges required.");
  }
  ensureInitialAdminAssigned(false);
  const realUsers = getRealUsers().sort(
    (a, b) => Date.parse(a.createdAt || "0") - Date.parse(b.createdAt || "0")
  );

  let totalCapitalManagedUsd = 0;
  let totalJournalTrades = 0;
  let totalChatSessions = 0;
  let activeRadars = 0;

  const users: AdminUserSummary[] = realUsers.map((u) => {
    const safe = sanitizeUser(u);
    const ws = getWorkspace(u.id);
    const walletBalanceUsd = Number((ws.walletState.balance || 0).toFixed(2));
    const startingCapitalUsd = Number(
      (ws.walletState.startingBalance || safe.startingCapitalUsd || 0).toFixed(2)
    );
    const netPnlUsd = Number(
      (ws.walletState.totalRealizedProfitUsd - ws.walletState.totalRealizedLossUsd).toFixed(2)
    );
    const journalCount = ws.journalEntries.length;
    const sessionCount = ws.sessions.size;
    const notificationCount = ws.notifications.length;
    const radarEnabled = isExecutiveAdminRole(safe.role) && Boolean(ws.alertPreferences?.enabled);

    totalCapitalManagedUsd += walletBalanceUsd;
    totalJournalTrades += journalCount;
    totalChatSessions += sessionCount;
    if (radarEnabled) activeRadars++;

    return {
      id: safe.id,
      email: safe.email,
      displayName: safe.displayName,
      handle: safe.handle,
      role: safe.role,
      emailVerified: safe.emailVerified,
      membershipTier: safe.membershipTier,
      premiumExpiresAt: safe.premiumExpiresAt,
      teamTitle: safe.teamTitle,
      teamAvailability: safe.teamAvailability,
      xpPoints: safe.xpPoints,
      authProvider: safe.authProvider ?? (u.passwordHash ? "password" : "google"),
      avatarColor: safe.avatarColor,
      avatarUrl: safe.avatarUrl,
      isBanned: safe.isBanned,
      bannedAt: safe.bannedAt,
      banReason: safe.banReason,
      isMuted: safe.isMuted,
      mutedUntil: safe.mutedUntil,
      muteReason: safe.muteReason,
      onboardingCompleted: safe.onboardingCompleted,
      experienceLevel: safe.experienceLevel,
      tradingStyle: safe.tradingStyle,
      preferredPlatform: safe.preferredPlatform,
      walletBalanceUsd,
      startingCapitalUsd,
      netPnlUsd,
      journalCount,
      sessionCount,
      notificationCount,
      radarEnabled,
      lastScanAt: ws.alertPreferences?.lastScanAt,
      createdAt: safe.createdAt,
      updatedAt: safe.updatedAt,
    };
  });

  const adminCount = users.filter((u) => u.role === "super_admin" || u.role === "admin").length;
  const ceoCount = users.filter((u) => u.role === "ceo").length;
  const instructorCount = users.filter((u) => u.role === "instructor").length;
  const investorCount = users.filter((u) => u.role === "investor").length;
  const staffCount = users.filter((u) => isStaffRole(u.role)).length;
  const premiumStudentCount = users.filter((u) => u.role === "premium_student").length;
  const freeStudentCount = users.filter((u) => u.role === "free_student").length;

  return {
    stats: {
      totalUsers: users.length,
      staffCount,
      adminCount,
      ceoCount,
      instructorCount,
      investorCount,
      premiumStudentCount,
      freeStudentCount,
      verifiedCount: users.filter((u) => u.emailVerified).length,
      onboardedCount: users.filter((u) => u.onboardingCompleted).length,
      bannedCount: users.filter((u) => u.isBanned).length,
      mutedCount: users.filter((u) => u.isMuted).length,
      totalCapitalManagedUsd: Number(totalCapitalManagedUsd.toFixed(2)),
      totalJournalTrades,
      totalChatSessions,
      activeRadars,
    },
    users,
  };
}

export function setUserRoleByAdmin(
  actingAdminId: string,
  targetUserId: string,
  nextRole: UserRole,
  teamMeta?: { teamTitle?: string; teamAvailability?: "Online" | "Away" | "Offline"; teamBio?: string }
): { user: UserProfile; overview: AdminOverviewData } {
  const actor = usersById.get(actingAdminId);
  if (!actor || !canAssignUserRoles(actor.role)) {
    throw new Error("Senior Admin (Super Admin / CEO) privileges required to assign or modify user roles.");
  }
  if (!ALL_USER_ROLES.includes(nextRole)) {
    throw new Error(`Invalid role '${nextRole}'.`);
  }
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) {
    throw new Error("Target user account was not found.");
  }
  if (target.id === actor.id && !isSeniorAdminRole(nextRole)) {
    throw new Error("You cannot demote your own Senior Admin role while signed in.");
  }
  if (isSeniorAdminRole(target.role) && !isSeniorAdminRole(nextRole)) {
    const seniorCount = getRealUsers().filter((u) => isSeniorAdminRole(u.role)).length;
    if (seniorCount <= 1) {
      throw new Error("At least one Senior Admin (Super Admin or CEO) must remain on DPX.");
    }
  }

  target.role = nextRole;
  if (nextRole === "premium_student") {
    target.membershipTier = "premium";
    if (!target.premiumStartedAt) target.premiumStartedAt = new Date().toISOString();
    if (!target.premiumExpiresAt) {
      target.premiumExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    }
  } else if (nextRole === "free_student") {
    target.membershipTier = "free";
    target.premiumExpiresAt = undefined;
  } else if (nextRole === "investor") {
    target.membershipTier = "premium";
    target.premiumExpiresAt = undefined;
  } else {
    target.membershipTier = "premium";
    if (!target.teamAvailability) target.teamAvailability = "Online";
  }

  if (teamMeta) {
    if (typeof teamMeta.teamTitle === "string") target.teamTitle = teamMeta.teamTitle.trim() || undefined;
    if (teamMeta.teamAvailability) target.teamAvailability = teamMeta.teamAvailability;
    if (typeof teamMeta.teamBio === "string") target.teamBio = teamMeta.teamBio.trim() || undefined;
  }

  target.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(target);

  return {
    user: sanitizeUser(target),
    overview: getAdminOverviewForAdmin(actingAdminId),
  };
}

function revokeAllSessionsForUser(userId: string): void {
  for (const [tokenId, sess] of authSessions.entries()) {
    if (sess.userId === userId) {
      revokedTokenIds.add(tokenId);
      authSessions.delete(tokenId);
      fireConvexWrite(() =>
        convexClient!.mutation("tradingMemory.deleteAuthSession", { tokenId })
      );
    }
  }
}

export function assertUserNotMuted(user: UserProfile): void {
  const live = usersById.get(user.id);
  const current = live ? sanitizeUser(live) : user;
  if (!isUserCurrentlyMuted(current)) return;
  const untilLabel = current.mutedUntil
    ? ` until ${new Date(current.mutedUntil).toLocaleString()}`
    : "";
  const reasonLabel = current.muteReason ? ` (${current.muteReason})` : "";
  throw new Error(`Your account is muted${untilLabel}${reasonLabel}.`);
}

export function banUserByAdmin(
  actingAdminId: string,
  targetUserId: string,
  banned: boolean,
  reason?: string
): { user: UserProfile; overview: AdminOverviewData } {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isExecutiveAdminRole(actor.role)) {
    throw new Error("Executive admin privileges required to ban or unban users.");
  }
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) {
    throw new Error("Target user account was not found.");
  }
  if (target.id === actor.id) {
    throw new Error("You cannot ban your own account.");
  }
  if (
    !isSeniorAdminRole(actor.role) &&
    (target.role === "super_admin" || target.role === "admin" || target.role === "ceo")
  ) {
    throw new Error("Only Senior Admin (Super Admin or CEO) can ban executive staff accounts.");
  }
  if (banned && isSeniorAdminRole(target.role)) {
    const activeSeniorAdmins = getRealUsers().filter(
      (u) => isSeniorAdminRole(u.role) && !u.isBanned && u.id !== target.id
    );
    if (activeSeniorAdmins.length === 0) {
      throw new Error("At least one active Senior Admin (Super Admin or CEO) must remain on DPX.");
    }
  }

  const now = new Date().toISOString();
  target.isBanned = banned;
  if (banned) {
    target.bannedAt = now;
    target.banReason = reason?.trim().slice(0, 240) || "Violated DPX community guidelines";
    target.bannedBy = actor.id;
    revokeAllSessionsForUser(target.id);
  } else {
    target.bannedAt = undefined;
    target.banReason = undefined;
    target.bannedBy = undefined;
  }
  target.updatedAt = now;
  saveLocalState();
  syncUserToConvex(target);

  return {
    user: sanitizeUser(target),
    overview: getAdminOverviewForAdmin(actingAdminId),
  };
}

export function muteUserByAdmin(
  actingAdminId: string,
  targetUserId: string,
  muted: boolean,
  opts?: { durationHours?: number | null; reason?: string }
): { user: UserProfile; overview: AdminOverviewData } {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isStaffRole(actor.role)) {
    throw new Error("Staff privileges required to mute or unmute users.");
  }
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) {
    throw new Error("Target user account was not found.");
  }
  if (target.id === actor.id) {
    throw new Error("You cannot mute your own account.");
  }
  if (
    !isSeniorAdminRole(actor.role) &&
    (target.role === "super_admin" || target.role === "ceo" || (!isExecutiveAdminRole(actor.role) && target.role === "admin"))
  ) {
    throw new Error("Insufficient privileges to mute this staff member.");
  }

  const now = new Date().toISOString();
  target.isMuted = muted;
  if (muted) {
    const hours =
      typeof opts?.durationHours === "number" && Number.isFinite(opts.durationHours) && opts.durationHours > 0
        ? Math.min(24 * 365, opts.durationHours)
        : null;
    target.mutedUntil = hours
      ? new Date(Date.now() + hours * 3600_000).toISOString()
      : undefined;
    target.muteReason = opts?.reason?.trim().slice(0, 240) || "Temporary posting restriction";
    target.mutedBy = actor.id;
  } else {
    target.mutedUntil = undefined;
    target.muteReason = undefined;
    target.mutedBy = undefined;
  }
  target.updatedAt = now;
  saveLocalState();
  syncUserToConvex(target);

  return {
    user: sanitizeUser(target),
    overview: getAdminOverviewForAdmin(actingAdminId),
  };
}

export function adjustUserXpByAdmin(
  actingAdminId: string,
  targetUserId: string,
  delta: number
): { user: UserProfile; overview: AdminOverviewData } {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isStaffRole(actor.role)) {
    throw new Error("Staff privileges required.");
  }
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) {
    throw new Error("Target user account was not found.");
  }
  const safeDelta = Number.isFinite(delta) ? Math.max(-10000, Math.min(10000, Math.round(delta))) : 0;
  target.xpPoints = Math.max(0, (target.xpPoints || 0) + safeDelta);
  target.updatedAt = new Date().toISOString();
  saveLocalState();
  syncUserToConvex(target);

  return {
    user: sanitizeUser(target),
    overview: getAdminOverviewForAdmin(actingAdminId),
  };
}

function purgeLocalAndRemoteUserRecord(target: StoredUserRecord): void {
  revokeAllSessionsForUser(target.id);
  deletedUserIds.add(target.id);
  usersById.delete(target.id);
  for (const [emailKey, uid] of userIdByEmail.entries()) {
    if (uid === target.id || emailKey === target.email) {
      userIdByEmail.delete(emailKey);
    }
  }
  workspacesByUser.delete(target.id);

  for (const [tokenHash, resetRec] of passwordResetsByHash.entries()) {
    if (resetRec.userId === target.id || resetRec.email === target.email) {
      passwordResetsByHash.delete(tokenHash);
    }
  }

  for (const other of usersById.values()) {
    if (other.followedUserIds.includes(target.id)) {
      other.followedUserIds = other.followedUserIds.filter((fid) => fid !== target.id);
    }
  }

  fireConvexWrite(
    () => convexClient!.mutation("tradingMemory.deleteUserAccount", { userId: target.id }),
    { optionalSchema: true, label: "deleteUserAccount" }
  );
  fireConvexWrite(
    () => convexClient!.mutation("platformTables.purgeUserPlatformData", { userId: target.id }),
    { optionalSchema: true, label: "purgeUserPlatformData" }
  );
}

export function deleteUserByAdmin(
  actingAdminId: string,
  targetUserId: string
): { deletedUserId: string; overview: AdminOverviewData } {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isExecutiveAdminRole(actor.role)) {
    throw new Error("Executive admin privileges required to delete users.");
  }
  const target = usersById.get(targetUserId);
  if (!target || target.id === DEFAULT_USER_ID) {
    throw new Error("Target user account was not found.");
  }
  if (target.id === actor.id) {
    throw new Error("You cannot delete your own signed-in account.");
  }
  if (
    !isSeniorAdminRole(actor.role) &&
    (target.role === "super_admin" || target.role === "admin" || target.role === "ceo")
  ) {
    throw new Error("Only Senior Admin (Super Admin or CEO) can delete executive staff accounts.");
  }
  if (isSeniorAdminRole(target.role)) {
    const otherSeniors = getRealUsers().filter(
      (u) => isSeniorAdminRole(u.role) && u.id !== target.id
    );
    if (otherSeniors.length === 0) {
      throw new Error("At least one Senior Admin (Super Admin or CEO) must remain on DPX.");
    }
  }

  purgeLocalAndRemoteUserRecord(target);
  saveLocalState();
  syncDeletedUsersTombstonesToConvex();

  return {
    deletedUserId: target.id,
    overview: getAdminOverviewForAdmin(actingAdminId),
  };
}

export function deleteUsersByAdmin(
  actingAdminId: string,
  targetUserIds: string[]
): {
  deletedUserIds: string[];
  failed: Array<{ userId: string; reason: string }>;
  overview: AdminOverviewData;
} {
  const actor = usersById.get(actingAdminId);
  if (!actor || !isExecutiveAdminRole(actor.role)) {
    throw new Error("Executive admin privileges required to delete users.");
  }

  const uniqueIds = Array.from(
    new Set(
      (Array.isArray(targetUserIds) ? targetUserIds : [])
        .map((id) => String(id || "").trim())
        .filter((id) => Boolean(id) && id !== DEFAULT_USER_ID)
    )
  );
  if (uniqueIds.length === 0) {
    throw new Error("Select at least one valid user to delete.");
  }

  let remainingSeniorAdmins = getRealUsers().filter((u) => isSeniorAdminRole(u.role)).length;
  const deletedUserIdsResult: string[] = [];
  const failed: Array<{ userId: string; reason: string }> = [];

  for (const uid of uniqueIds) {
    const target = usersById.get(uid);
    if (!target || target.id === DEFAULT_USER_ID) {
      failed.push({ userId: uid, reason: "Account not found." });
      continue;
    }
    if (target.id === actor.id) {
      failed.push({ userId: uid, reason: "Cannot delete your own signed-in account." });
      continue;
    }
    if (
      !isSeniorAdminRole(actor.role) &&
      (target.role === "super_admin" || target.role === "admin" || target.role === "ceo")
    ) {
      failed.push({ userId: uid, reason: "Only Senior Admin (Super Admin or CEO) can delete executive staff." });
      continue;
    }
    if (isSeniorAdminRole(target.role)) {
      if (remainingSeniorAdmins <= 1) {
        failed.push({ userId: uid, reason: "At least one Senior Admin (Super Admin or CEO) must remain on DPX." });
        continue;
      }
      remainingSeniorAdmins -= 1;
    }

    purgeLocalAndRemoteUserRecord(target);
    deletedUserIdsResult.push(target.id);
  }

  if (deletedUserIdsResult.length === 0 && failed.length > 0) {
    throw new Error(failed[0].reason || "No selected users could be deleted.");
  }

  saveLocalState();
  syncDeletedUsersTombstonesToConvex();

  return {
    deletedUserIds: deletedUserIdsResult,
    failed,
    overview: getAdminOverviewForAdmin(actingAdminId),
  };
}





