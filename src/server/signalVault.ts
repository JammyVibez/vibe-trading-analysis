import fs from "node:fs";
import path from "node:path";
import {
  analyzeExternalFlow,
  getLiveEconomicEventBlackout,
  type EventBlackoutStatus,
  type ExternalFlowReport,
} from "./externalFlow.js";
import { computeHtfAnchors, type HtfAnchorsReport } from "./htfAnchors.js";
import type { IntelligenceOpportunityItem } from "./intelligenceScanner.js";
import { getPlatformConvexSync, type UserProfile } from "./journalStore.js";
import {
  fetchLiveMarketMicrostructure,
  fetchMarketOHLCV,
  normalizeTimeframe,
  type OHLCVBar,
} from "./marketData.js";
import { isExecutiveAdminRole } from "./rbac.js";
import {
  buildHumanTraderNarrative,
  buildThreeLevelConfirmation,
  evaluateSignalLiveCheckIn,
  type HumanTraderRead,
  type LiveMarketCheckInResult,
  type ThreeLevelConfirmationReport,
} from "./signalConfirmation.js";
import {
  runDevilsAdvocateReview,
  type DevilsAdvocateReview,
} from "./signalDevilsAdvocate.js";
import {
  computeVaultCalibrationReport,
  getCalibrationNoteForSignal,
  gradeSignalAgainstBars,
  runWalkForwardRuleReplay,
  type SignalOutcomeGrade,
  type VaultCalibrationReport,
  type WalkForwardReplayResult,
} from "./signalOutcomeGrader.js";
import type { SniperScannerItem } from "./sniperScanner.js";

export type VaultSignalSource = "sniper_scanner" | "intelligence_desk" | "manual_single";
export type VaultFollowUpStatus = "watching" | "ready" | "placed" | "skipped" | "closed";

export interface VaultSignalRecord {
  id: string;
  symbol: string;
  displayLabel: string;
  timeframe: string;
  source: VaultSignalSource;
  scannedAt: string;
  updatedAt: string;
  category: string;
  categoryLabel: string;
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  setupQuality: number;
  directionalConfidence: number;
  compositeScore: number;
  riskRewardRatio: number | null;
  priceAtScan: number | null;
  entryZoneText: string;
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  invalidationLevel: number | null;
  selectedShortTermTargetPips: number | null;
  provider: string;
  tradingSession: string;
  currentZone: string | null;
  latestEvent: string | null;
  trend: string | null;
  inOteZone: boolean;
  activeObs: number;
  activeFvgs: number;
  recentSweeps: string[];
  macroCautionReason: string | null;
  mistakeWarnings: string[];
  hardBlocked: boolean;
  hardBlockReason: string | null;
  threeLevel: ThreeLevelConfirmationReport;
  liveCheckIn: LiveMarketCheckInResult;
  humanTraderRead: HumanTraderRead;
  htfAnchors?: HtfAnchorsReport | null;
  externalFlow?: ExternalFlowReport | null;
  eventBlackout?: EventBlackoutStatus | null;
  devilsAdvocate?: DevilsAdvocateReview | null;
  outcomeGrade?: SignalOutcomeGrade | null;
  calibrationNote?: string | null;
  saved: boolean;
  savedAt: string | null;
  followUpStatus: VaultFollowUpStatus;
  adminNotes: string;
  chartSvgDataUrl?: string;
}

export interface SignalVaultStoreState {
  version: number;
  signals: VaultSignalRecord[];
  deletedIds: string[];
  lastCheckedInAt: string | null;
}

const MAX_VAULT_SIGNALS = 160;
const MAX_DELETED_TOMBSTONES = 500;

let vaultState: SignalVaultStoreState = {
  version: 1,
  signals: [],
  deletedIds: [],
  lastCheckedInAt: null,
};
let vaultLoaded = false;

function getVaultPath(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "signal-vault.json");
}

function ensureVaultLoaded() {
  if (vaultLoaded) return;
  vaultLoaded = true;
  try {
    const file = getVaultPath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<SignalVaultStoreState>;
      if (parsed && typeof parsed === "object") {
        vaultState = {
          version: 1,
          signals: Array.isArray(parsed.signals) ? parsed.signals.slice(0, MAX_VAULT_SIGNALS) : [],
          deletedIds: Array.isArray(parsed.deletedIds)
            ? parsed.deletedIds.slice(-MAX_DELETED_TOMBSTONES)
            : [],
          lastCheckedInAt:
            typeof parsed.lastCheckedInAt === "string" ? parsed.lastCheckedInAt : null,
        };
      }
    }
  } catch {
    // start clean if unreadable
  }
}

function persistVault() {
  try {
    const file = getVaultPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Keep chart SVGs on saved signals + latest 18 scanned signals so JSON stays lean
    const slimSignals = vaultState.signals.slice(0, MAX_VAULT_SIGNALS).map((sig, idx) =>
      sig.saved || idx < 18 ? sig : { ...sig, chartSvgDataUrl: undefined }
    );
    fs.writeFileSync(
      file,
      JSON.stringify(
        {
          version: 1,
          signals: slimSignals,
          deletedIds: vaultState.deletedIds.slice(-MAX_DELETED_TOMBSTONES),
          lastCheckedInAt: vaultState.lastCheckedInAt,
        },
        null,
        2
      ),
      "utf8"
    );
  } catch {
    // best-effort local persistence
  }
}

function parseEntryZoneRange(
  rawText: string | null | undefined,
  fallbackPrice: number | null
): { low: number | null; high: number | null } {
  const txt = String(rawText || "").replace(/,/g, "");
  const matches = txt.match(/\d+(?:\.\d+)?/g);
  if (matches && matches.length >= 2) {
    const a = Number(matches[0]);
    const b = Number(matches[1]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return { low: Math.min(a, b), high: Math.max(a, b) };
    }
  }
  if (matches && matches.length === 1) {
    const n = Number(matches[0]);
    if (Number.isFinite(n)) return { low: n, high: n };
  }
  if (typeof fallbackPrice === "number" && Number.isFinite(fallbackPrice)) {
    return { low: fallbackPrice, high: fallbackPrice };
  }
  return { low: null, high: null };
}

/**
 * Pure merge helper: upserts fresh scanned signals into the vault while preserving
 * user-saved bookmarks, admin notes, follow-up statuses, and honoring deleted IDs.
 */
export function mergeVaultSignals(
  existing: VaultSignalRecord[],
  incoming: VaultSignalRecord[],
  deletedIds: string[]
): VaultSignalRecord[] {
  const deletedSet = new Set(deletedIds);
  const byId = new Map<string, VaultSignalRecord>();
  for (const sig of existing) {
    if (!deletedSet.has(sig.id)) {
      byId.set(sig.id, sig);
    }
  }

  for (const next of incoming) {
    if (deletedSet.has(next.id)) continue;
    const prev = byId.get(next.id);
    if (prev) {
      byId.set(next.id, {
        ...next,
        saved: prev.saved,
        savedAt: prev.savedAt,
        followUpStatus: prev.followUpStatus,
        adminNotes: prev.adminNotes,
        htfAnchors: next.htfAnchors ?? prev.htfAnchors ?? null,
        externalFlow: next.externalFlow ?? prev.externalFlow ?? null,
        eventBlackout: next.eventBlackout ?? prev.eventBlackout ?? null,
        devilsAdvocate: next.devilsAdvocate ?? prev.devilsAdvocate ?? null,
        outcomeGrade: next.outcomeGrade ?? prev.outcomeGrade ?? null,
        calibrationNote: next.calibrationNote ?? prev.calibrationNote ?? null,
      });
    } else {
      byId.set(next.id, next);
    }
  }

  const merged = Array.from(byId.values());
  merged.sort((a, b) => {
    // Keep saved signals at the top within recent scans only by letting UI filter/sort;
    // store order is newest updated/scanned first
    return new Date(b.scannedAt).getTime() - new Date(a.scannedAt).getTime();
  });

  // Always retain saved signals even beyond MAX_VAULT_SIGNALS
  const saved = merged.filter((s) => s.saved);
  const unsaved = merged.filter((s) => !s.saved).slice(0, Math.max(0, MAX_VAULT_SIGNALS - saved.length));
  return [...saved, ...unsaved].sort(
    (a, b) => new Date(b.scannedAt).getTime() - new Date(a.scannedAt).getTime()
  );
}

/**
 * Pure conversion from SniperScannerItem to VaultSignalRecord with 3-Level Confirmation,
 * initial Live Check-In, and Human Trader Read attached.
 */
export function vaultRecordFromSniperItem(item: SniperScannerItem): VaultSignalRecord {
  const hardBlocked = Boolean(item.regimeFilter?.hardBlocked || item.negativeConstraints?.hardBlock);
  const hardBlockReason =
    item.regimeFilter?.blockReasons?.[0] ||
    (item.negativeConstraints?.hardBlock
      ? `Blocked by past-mistake guardrail (${item.negativeConstraints.matchedTags.join(", ")})`
      : null);

  const threeLevel = buildThreeLevelConfirmation({
    action: item.action,
    tradingViewRecommendScore: item.tradingView?.recommendScore ?? null,
    tradingViewRatingLabel: item.tradingView?.ratingLabel ?? null,
    tradingViewRsi: item.tradingView?.rsi ?? null,
    tradingViewAdx: item.tradingView?.adx ?? null,
    crossMarketStatus: item.crossMarket?.status ?? null,
    crossMarketSummary: item.crossMarket?.summary ?? null,
    spreadBps: item.crossVenue?.binance?.spreadBps ?? item.crossVenue?.bybit?.spreadBps ?? null,
    inOteZone: item.ictSummary.inOteZone,
    activeObs: item.ictSummary.activeObs,
    activeFvgs: item.ictSummary.activeFvgs,
    recentSweeps: item.ictSummary.recentSweeps,
    currentZone: item.ictSummary.currentZone,
    latestEvent: item.ictSummary.latestEvent,
    trend: item.ictSummary.trend,
    htfBias: item.htfBias,
    riskRewardRatio: item.riskRewardRatio,
    hardBlocked,
    hardBlockReason,
    nowIso: item.scannedAt,
  });

  const liveCheckIn = evaluateSignalLiveCheckIn({
    symbol: item.symbol,
    action: item.action,
    priceAtScan: item.lastPrice,
    entryLow: item.entryLow,
    entryHigh: item.entryHigh,
    stopLoss: item.stopLoss,
    takeProfit1: item.takeProfit1,
    takeProfit2: item.takeProfit2,
    takeProfit3: item.takeProfit3,
    invalidationLevel: item.invalidationLevel,
    livePrice: item.lastPrice,
    recentSweeps: item.ictSummary.recentSweeps,
    spreadBps: item.crossVenue?.binance?.spreadBps ?? item.crossVenue?.bybit?.spreadBps ?? null,
    dataAgeMinutes: 0,
    provider: item.provider,
    checkedAt: item.scannedAt,
  });

  const humanTraderRead = buildHumanTraderNarrative({
    symbol: item.symbol,
    timeframe: item.timeframe,
    action: item.action,
    entryZoneText: item.entryZoneText,
    stopLoss: item.stopLoss,
    takeProfit1: item.takeProfit1,
    takeProfit2: item.takeProfit2,
    riskRewardRatio: item.riskRewardRatio,
    tradingSession: item.tradingSession,
    currentZone: item.ictSummary.currentZone,
    latestEvent: item.ictSummary.latestEvent,
    macroCautionReason: item.macroCautionReason,
    mistakeWarnings: item.mistakeGuardrailWarnings,
    threeLevel,
    liveCheckIn,
  });

  return {
    id: `sniper::${item.symbol}::${item.timeframe}::${item.scannedAt}`,
    symbol: item.symbol,
    displayLabel: item.displayLabel || item.symbol,
    timeframe: item.timeframe,
    source: "sniper_scanner",
    scannedAt: item.scannedAt,
    updatedAt: item.scannedAt,
    category: item.category,
    categoryLabel: item.categoryLabel,
    action: item.action,
    bias: item.bias,
    htfBias: item.htfBias,
    setupQuality: item.setupQuality,
    directionalConfidence: item.directionalConfidence,
    compositeScore: item.compositeScore,
    riskRewardRatio: item.riskRewardRatio,
    priceAtScan: item.lastPrice,
    entryZoneText: item.entryZoneText,
    entryLow: item.entryLow,
    entryHigh: item.entryHigh,
    stopLoss: item.stopLoss,
    takeProfit1: item.takeProfit1,
    takeProfit2: item.takeProfit2,
    takeProfit3: item.takeProfit3,
    invalidationLevel: item.invalidationLevel,
    selectedShortTermTargetPips: item.selectedShortTermTargetPips,
    provider: item.provider,
    tradingSession: item.tradingSession,
    currentZone: item.ictSummary.currentZone,
    latestEvent: item.ictSummary.latestEvent,
    trend: item.ictSummary.trend,
    inOteZone: item.ictSummary.inOteZone,
    activeObs: item.ictSummary.activeObs,
    activeFvgs: item.ictSummary.activeFvgs,
    recentSweeps: item.ictSummary.recentSweeps,
    macroCautionReason: item.macroCautionReason,
    mistakeWarnings: item.mistakeGuardrailWarnings,
    hardBlocked,
    hardBlockReason,
    threeLevel,
    liveCheckIn,
    humanTraderRead,
    saved: false,
    savedAt: null,
    followUpStatus: item.action === "NO TRADE" ? "skipped" : threeLevel.readyToPlace ? "ready" : "watching",
    adminNotes: "",
    chartSvgDataUrl: item.chartSvgDataUrl,
  };
}

/**
 * Pure conversion from IntelligenceOpportunityItem to VaultSignalRecord.
 */
export function vaultRecordFromIntelligenceItem(
  item: IntelligenceOpportunityItem,
  source: VaultSignalSource = "intelligence_desk"
): VaultSignalRecord {
  const action: "BUY" | "SELL" | "NO TRADE" =
    item.action === "BUY" || item.action === "SELL" ? item.action : "NO TRADE";
  const range =
    item.entryLow !== null && item.entryHigh !== null
      ? { low: Math.min(item.entryLow, item.entryHigh), high: Math.max(item.entryLow, item.entryHigh) }
      : parseEntryZoneRange(item.entryZoneText, item.lastPrice);
  const stTarget = item.shortTermProfit?.tp1DistancePips ?? null;
  const tp1 = item.takeProfit1 ?? null;
  const analyzedAt = item.snapshot?.analysisTimestamp || new Date().toISOString();
  const hardBlocked = item.institutionalGate?.passed === false && item.action !== "NO TRADE";
  const hardBlockReason =
    item.institutionalGate?.mandatoryFailures?.[0] ||
    item.institutionalGate?.failedCriteria?.[0] ||
    null;

  const threeLevel = buildThreeLevelConfirmation({
    action,
    inOteZone: Boolean(item.ictSmcSummary?.inOteZone),
    activeObs: item.ictSmcSummary?.activeObs ?? 0,
    activeFvgs: item.ictSmcSummary?.activeFvgs ?? 0,
    recentSweeps: item.ictSmcSummary?.recentSweeps ?? [],
    currentZone: item.dealingZone?.currentPriceLocation ?? item.ictSmcSummary?.currentZone ?? null,
    latestEvent: item.ictSmcSummary?.latestEvent ?? null,
    trend: item.ictSmcSummary?.trend ?? null,
    htfBias: item.htfBias,
    riskRewardRatio: item.riskRewardRatio,
    hardBlocked,
    hardBlockReason,
    nowIso: analyzedAt,
  });

  const liveCheckIn = evaluateSignalLiveCheckIn({
    symbol: item.symbol,
    action,
    priceAtScan: item.lastPrice,
    entryLow: range.low,
    entryHigh: range.high,
    stopLoss: item.stopLoss,
    takeProfit1: tp1,
    takeProfit2: item.takeProfit2 ?? null,
    takeProfit3: item.takeProfit3 ?? null,
    invalidationLevel: item.invalidationLevel ?? item.stopLoss,
    livePrice: item.lastPrice,
    recentSweeps: item.ictSmcSummary?.recentSweeps ?? [],
    dataAgeMinutes: 0,
    provider: item.snapshot?.provider || "Live Feed",
    checkedAt: analyzedAt,
  });

  const humanTraderRead = buildHumanTraderNarrative({
    symbol: item.symbol,
    timeframe: item.timeframe,
    action,
    entryZoneText: item.entryZoneText || "—",
    stopLoss: item.stopLoss,
    takeProfit1: tp1,
    takeProfit2: item.takeProfit2 ?? null,
    riskRewardRatio: item.riskRewardRatio,
    tradingSession: item.tradingSession || "Active Session",
    currentZone: item.dealingZone?.currentPriceLocation ?? item.ictSmcSummary?.currentZone ?? null,
    latestEvent: item.ictSmcSummary?.latestEvent ?? null,
    macroCautionReason: item.macroContext?.cautionReason ?? null,
    mistakeWarnings: [],
    threeLevel,
    liveCheckIn,
  });

  return {
    id: `${source}::${item.symbol}::${item.timeframe}::${analyzedAt}`,
    symbol: item.symbol,
    displayLabel: item.symbol,
    timeframe: item.timeframe,
    source,
    scannedAt: analyzedAt,
    updatedAt: analyzedAt,
    category: item.setupCategory || item.rankCategory || "scanned",
    categoryLabel: item.rankCategory || item.setupCategory || "Intelligence Scan",
    action,
    bias: item.bias,
    htfBias: item.htfBias,
    setupQuality: item.setupQuality,
    directionalConfidence: item.directionalConfidence,
    compositeScore: item.compositeScore ?? item.setupQuality,
    riskRewardRatio: item.riskRewardRatio,
    priceAtScan: item.lastPrice,
    entryZoneText: item.entryZoneText || "—",
    entryLow: range.low,
    entryHigh: range.high,
    stopLoss: item.stopLoss,
    takeProfit1: tp1,
    takeProfit2: item.takeProfit2 ?? null,
    takeProfit3: item.takeProfit3 ?? null,
    invalidationLevel: item.invalidationLevel ?? item.stopLoss,
    selectedShortTermTargetPips: stTarget,
    provider: item.snapshot?.provider || "TradingView / Binance / Bybit",
    tradingSession: item.tradingSession || "Active Session",
    currentZone: item.dealingZone?.currentPriceLocation ?? item.ictSmcSummary?.currentZone ?? null,
    latestEvent: item.ictSmcSummary?.latestEvent ?? null,
    trend: item.ictSmcSummary?.trend ?? null,
    inOteZone: Boolean(item.ictSmcSummary?.inOteZone),
    activeObs: item.ictSmcSummary?.activeObs ?? 0,
    activeFvgs: item.ictSmcSummary?.activeFvgs ?? 0,
    recentSweeps: item.ictSmcSummary?.recentSweeps ?? [],
    macroCautionReason: item.macroContext?.cautionReason ?? null,
    mistakeWarnings: [],
    hardBlocked,
    hardBlockReason,
    threeLevel,
    liveCheckIn,
    humanTraderRead,
    saved: false,
    savedAt: null,
    followUpStatus: action === "NO TRADE" ? "skipped" : threeLevel.readyToPlace ? "ready" : "watching",
    adminNotes: "",
    chartSvgDataUrl: item.chartSvgDataUrl,
  };
}

export function recordSniperItemsIntoVault(items: SniperScannerItem[]) {
  if (!Array.isArray(items) || items.length === 0) return;
  ensureVaultLoaded();
  const converted = items.map(vaultRecordFromSniperItem);
  vaultState.signals = mergeVaultSignals(vaultState.signals, converted, vaultState.deletedIds);
  persistVault();
}

export function recordIntelligenceItemsIntoVault(
  items: IntelligenceOpportunityItem[],
  source: VaultSignalSource = "intelligence_desk"
) {
  if (!Array.isArray(items) || items.length === 0) return;
  ensureVaultLoaded();
  const converted = items.map((item) => vaultRecordFromIntelligenceItem(item, source));
  vaultState.signals = mergeVaultSignals(vaultState.signals, converted, vaultState.deletedIds);
  persistVault();
}

export function summarizeVault(signals: VaultSignalRecord[]) {
  return {
    total: signals.length,
    saved: signals.filter((s) => s.saved).length,
    readyToPlace: signals.filter((s) => s.threeLevel.readyToPlace && s.liveCheckIn.safeToPlace).length,
    threeOfThree: signals.filter((s) => s.threeLevel.confirmingCount === 3 && s.action !== "NO TRADE").length,
    atEntry: signals.filter((s) => s.liveCheckIn.verdict === "AT_ENTRY").length,
    missedOrDone: signals.filter((s) =>
      ["MISSED_ENTRY", "TP1_HIT", "TP2_HIT", "TP3_HIT"].includes(s.liveCheckIn.verdict)
    ).length,
    invalidated: signals.filter((s) =>
      ["SL_BREACHED", "INVALIDATED"].includes(s.liveCheckIn.verdict)
    ).length,
    liquidityAlerts: signals.filter((s) => s.liveCheckIn.verdict === "LIQUIDITY_SWEPT").length,
  };
}

export function getSignalVaultOverview(actingUser: UserProfile) {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureVaultLoaded();
  return {
    signals: vaultState.signals,
    summary: summarizeVault(vaultState.signals),
    calibration: computeVaultCalibrationReport(vaultState.signals),
    lastCheckedInAt: vaultState.lastCheckedInAt,
  };
}

export function updateVaultSignalFollowUp(
  actingUser: UserProfile,
  id: string,
  patch: {
    saved?: boolean;
    followUpStatus?: VaultFollowUpStatus;
    adminNotes?: string;
  }
): VaultSignalRecord {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureVaultLoaded();
  const idx = vaultState.signals.findIndex((s) => s.id === id);
  if (idx === -1) {
    throw new Error("Scanned signal not found in vault.");
  }
  const current = vaultState.signals[idx];
  const nextSaved = typeof patch.saved === "boolean" ? patch.saved : current.saved;
  const updated: VaultSignalRecord = {
    ...current,
    saved: nextSaved,
    savedAt: nextSaved ? current.savedAt || new Date().toISOString() : null,
    followUpStatus: patch.followUpStatus ?? current.followUpStatus,
    adminNotes:
      typeof patch.adminNotes === "string"
        ? patch.adminNotes.slice(0, 1200)
        : current.adminNotes,
    updatedAt: new Date().toISOString(),
  };
  vaultState.signals[idx] = updated;
  persistVault();
  return updated;
}

export function deleteVaultSignal(actingUser: UserProfile, id: string): { deleted: boolean; remaining: number } {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureVaultLoaded();
  const before = vaultState.signals.length;
  vaultState.signals = vaultState.signals.filter((s) => s.id !== id);
  if (!vaultState.deletedIds.includes(id)) {
    vaultState.deletedIds = [...vaultState.deletedIds, id].slice(-MAX_DELETED_TOMBSTONES);
  }
  persistVault();
  return { deleted: vaultState.signals.length < before, remaining: vaultState.signals.length };
}

export function clearUnsavedVaultSignals(actingUser: UserProfile): { clearedCount: number; keptSavedCount: number } {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureVaultLoaded();
  const unsavedIds = vaultState.signals.filter((s) => !s.saved).map((s) => s.id);
  const kept = vaultState.signals.filter((s) => s.saved);
  vaultState.signals = kept;
  vaultState.deletedIds = Array.from(new Set([...vaultState.deletedIds, ...unsavedIds])).slice(
    -MAX_DELETED_TOMBSTONES
  );
  persistVault();
  return { clearedCount: unsavedIds.length, keptSavedCount: kept.length };
}

/**
 * Live market check-in across vault signals (TradingView / Binance / Bybit).
 * Groups requests by symbol so checking 20 signals only hits each live market once.
 */
export async function checkInVaultSignalsLive(params: {
  actingUser: UserProfile;
  signalIds?: string[];
  savedOnly?: boolean;
}): Promise<{
  checkedCount: number;
  lastCheckedInAt: string;
  signals: VaultSignalRecord[];
  summary: ReturnType<typeof summarizeVault>;
  calibration: VaultCalibrationReport;
}> {
  if (!isExecutiveAdminRole(params.actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureVaultLoaded();

  const targets = vaultState.signals.filter((s) => {
    if (params.signalIds && params.signalIds.length > 0) return params.signalIds.includes(s.id);
    if (params.savedOnly) return s.saved;
    return s.action !== "NO TRADE" || s.saved;
  });

  // Cap live check-in per cycle to newest 28 active/saved signals for speed
  const batch = targets.slice(0, 28);
  const uniqueSymbols = Array.from(new Set(batch.map((s) => s.symbol)));

  const liveSnapshots = new Map<
    string,
    {
      livePrice: number | null;
      recentHigh: number | null;
      recentLow: number | null;
      atr: number | null;
      spreadBps: number | null;
      provider: string;
      dataAgeMinutes: number | null;
      bars: OHLCVBar[];
      dailyBars: OHLCVBar[];
      eventBlackout: EventBlackoutStatus;
      externalFlow: ExternalFlowReport;
    }
  >();

  // Fetch in bounded concurrency batches of 4
  const chunkSize = 4;
  for (let i = 0; i < uniqueSymbols.length; i += chunkSize) {
    const chunk = uniqueSymbols.slice(i, i + chunkSize);
    await Promise.allSettled(
      chunk.map(async (sym) => {
        const sample = batch.find((s) => s.symbol === sym);
        const tf = normalizeTimeframe(sample?.timeframe || "15m");
        const [ohlcvRes, dailyRes, microRes, blackoutRes, flowRes] = await Promise.allSettled([
          fetchMarketOHLCV(sym, tf, 96, "auto", true),
          fetchMarketOHLCV(sym, "1d", 16, "auto", false),
          fetchLiveMarketMicrostructure(sym, "auto"),
          getLiveEconomicEventBlackout(sym),
          analyzeExternalFlow({ symbol: sym, action: sample?.action || "NO TRADE" }),
        ]);

        const bars = ohlcvRes.status === "fulfilled" ? ohlcvRes.value.bars : [];
        const dailyBars = dailyRes.status === "fulfilled" ? dailyRes.value.bars : [];
        const latestBar = bars.length > 0 ? bars[bars.length - 1] : null;
        const microPrice =
          microRes.status === "fulfilled" && typeof microRes.value.lastPrice === "number"
            ? microRes.value.lastPrice
            : null;
        const livePrice = microPrice ?? latestBar?.close ?? null;
        const recentHigh = bars.length > 0 ? Math.max(...bars.slice(-12).map((b) => b.high)) : livePrice;
        const recentLow = bars.length > 0 ? Math.min(...bars.slice(-12).map((b) => b.low)) : livePrice;

        // Simple ATR(14) from live bars
        let atr: number | null = null;
        if (bars.length >= 15) {
          let trSum = 0;
          const start = bars.length - 14;
          for (let j = start; j < bars.length; j++) {
            const tr = Math.max(
              bars[j].high - bars[j].low,
              Math.abs(bars[j].high - bars[j - 1].close),
              Math.abs(bars[j].low - bars[j - 1].close)
            );
            trSum += tr;
          }
          atr = trSum / 14;
        }

        const provider =
          (microRes.status === "fulfilled" && microRes.value.provider) ||
          (ohlcvRes.status === "fulfilled" && ohlcvRes.value.source) ||
          "TradingView / Exchange Live";
        const spreadBps =
          microRes.status === "fulfilled" ? microRes.value.spreadBps ?? null : null;
        const barAgeMin =
          latestBar && latestBar.time > 0
            ? Math.max(0, (Date.now() - (latestBar.time > 1e12 ? latestBar.time : latestBar.time * 1000)) / 60000)
            : null;

        const eventBlackout: EventBlackoutStatus =
          blackoutRes.status === "fulfilled"
            ? blackoutRes.value
            : {
                blackoutActive: false,
                cautionActive: false,
                severity: "NONE",
                eventTitle: null,
                currency: null,
                minutesUntil: null,
                scheduledAtUtc: null,
                calendarFreshness: "empty",
                reason: "Economic calendar unavailable during this check-in.",
              };

        const externalFlow: ExternalFlowReport =
          flowRes.status === "fulfilled"
            ? flowRes.value
            : {
                checkedAt: new Date().toISOString(),
                assetClass: "forex",
                cryptoDerivatives: null,
                macroBenchmarks: [],
                alignment: "NEUTRAL",
                vetoActive: false,
                vetoReason: null,
                confirmations: [],
                headwinds: [],
                summary: "External flow check skipped.",
              };

        liveSnapshots.set(sym, {
          livePrice,
          recentHigh,
          recentLow,
          atr,
          spreadBps,
          provider,
          dataAgeMinutes: barAgeMin,
          bars,
          dailyBars,
          eventBlackout,
          externalFlow,
        });
      })
    );
  }

  const nowIso = new Date().toISOString();
  const calibrationReport = computeVaultCalibrationReport(vaultState.signals);
  let checkedCount = 0;

  for (const target of batch) {
    const snap = liveSnapshots.get(target.symbol);
    if (!snap) continue;
    const scanTsMs = new Date(target.scannedAt).getTime();
    // Only inspect highs/lows from candles at or after scan time to avoid false pre-scan SL/TP hits
    const postScanBars = snap.bars.filter((b) => {
      const bMs = b.time > 1e12 ? b.time : b.time * 1000;
      return !Number.isFinite(scanTsMs) || bMs >= scanTsMs - 60_000;
    });
    const postHigh =
      postScanBars.length > 0
        ? Math.max(...postScanBars.map((b) => b.high), snap.livePrice ?? -Infinity)
        : snap.livePrice;
    const postLow =
      postScanBars.length > 0
        ? Math.min(...postScanBars.map((b) => b.low), snap.livePrice ?? Infinity)
        : snap.livePrice;

    const liveCheckIn = evaluateSignalLiveCheckIn({
      symbol: target.symbol,
      action: target.action,
      priceAtScan: target.priceAtScan,
      entryLow: target.entryLow,
      entryHigh: target.entryHigh,
      stopLoss: target.stopLoss,
      takeProfit1: target.takeProfit1,
      takeProfit2: target.takeProfit2,
      takeProfit3: target.takeProfit3,
      invalidationLevel: target.invalidationLevel,
      livePrice: snap.livePrice,
      recentHigh: Number.isFinite(postHigh as number) ? postHigh : snap.livePrice,
      recentLow: Number.isFinite(postLow as number) ? postLow : snap.livePrice,
      atr: snap.atr,
      spreadBps: snap.spreadBps,
      recentSweeps: target.recentSweeps,
      dataAgeMinutes: snap.dataAgeMinutes,
      provider: snap.provider,
      checkedAt: nowIso,
    });

    const htfAnchors = computeHtfAnchors({
      intradayBars: snap.bars,
      dailyBars: snap.dailyBars,
      action: target.action,
      entryPrice:
        target.entryLow !== null && target.entryHigh !== null
          ? (target.entryLow + target.entryHigh) / 2
          : target.priceAtScan,
      takeProfit1: target.takeProfit1,
      atr: snap.atr,
    });

    const outcomeGrade = gradeSignalAgainstBars({
      symbol: target.symbol,
      action: target.action,
      scannedAtIso: target.scannedAt,
      entryLow: target.entryLow,
      entryHigh: target.entryHigh,
      stopLoss: target.stopLoss,
      takeProfit1: target.takeProfit1,
      takeProfit2: target.takeProfit2,
      takeProfit3: target.takeProfit3,
      atr: snap.atr,
      bars: snap.bars,
    });

    const cal = getCalibrationNoteForSignal(
      calibrationReport,
      target.symbol,
      target.tradingSession
    );

    const updatedThreeLevel = buildThreeLevelConfirmation({
      action: target.action,
      bars: snap.bars,
      spreadBps: snap.spreadBps,
      inOteZone: target.inOteZone,
      activeObs: target.activeObs,
      activeFvgs: target.activeFvgs,
      recentSweeps: target.recentSweeps,
      currentZone: target.currentZone,
      latestEvent: target.latestEvent,
      trend: target.trend,
      htfBias: target.htfBias,
      riskRewardRatio: target.riskRewardRatio,
      hardBlocked: target.hardBlocked,
      hardBlockReason: target.hardBlockReason,
      htfAnchors,
      externalFlow: snap.externalFlow,
      eventBlackout: snap.eventBlackout,
      calibrationPenaltyPoints: cal.penaltyPoints,
      calibrationNote: cal.note,
      devilsAdvocate: target.devilsAdvocate ?? null,
      nowIso,
    });

    const baseHumanRead = buildHumanTraderNarrative({
      symbol: target.symbol,
      timeframe: target.timeframe,
      action: target.action,
      entryZoneText: target.entryZoneText,
      stopLoss: target.stopLoss,
      takeProfit1: target.takeProfit1,
      takeProfit2: target.takeProfit2,
      riskRewardRatio: target.riskRewardRatio,
      tradingSession: target.tradingSession,
      currentZone: target.currentZone,
      latestEvent: target.latestEvent,
      macroCautionReason: snap.eventBlackout.cautionActive
        ? snap.eventBlackout.reason
        : target.macroCautionReason,
      mistakeWarnings: target.mistakeWarnings,
      threeLevel: updatedThreeLevel,
      liveCheckIn,
    });

    // Replace template narrative when a real AI Devil's Advocate review exists
    const humanTraderRead =
      target.devilsAdvocate?.source === "ai_model"
        ? {
            ...baseHumanRead,
            fullNote: target.devilsAdvocate.humanTraderNote,
          }
        : baseHumanRead;

    const idx = vaultState.signals.findIndex((s) => s.id === target.id);
    if (idx !== -1) {
      vaultState.signals[idx] = {
        ...vaultState.signals[idx],
        threeLevel: updatedThreeLevel,
        liveCheckIn,
        humanTraderRead,
        htfAnchors,
        externalFlow: snap.externalFlow,
        eventBlackout: snap.eventBlackout,
        outcomeGrade,
        calibrationNote: cal.note,
        updatedAt: nowIso,
      };
      checkedCount++;
    }
  }

  vaultState.lastCheckedInAt = nowIso;
  persistVault();

  return {
    checkedCount,
    lastCheckedInAt: nowIso,
    signals: vaultState.signals,
    summary: summarizeVault(vaultState.signals),
    calibration: computeVaultCalibrationReport(vaultState.signals),
  };
}

/**
 * Runs an on-demand REAL AI Devil's Advocate critique against live market context
 * (HTF anchors, external flow, economic blackout, and last 16 raw candles).
 */
export async function reviewVaultSignalWithAi(
  actingUser: UserProfile,
  id: string
): Promise<VaultSignalRecord> {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureVaultLoaded();
  const idx = vaultState.signals.findIndex((s) => s.id === id);
  if (idx === -1) {
    throw new Error("Scanned signal not found in vault.");
  }
  const target = vaultState.signals[idx];
  const tf = normalizeTimeframe(target.timeframe || "15m");

  const [ohlcvRes, dailyRes, blackoutRes, flowRes] = await Promise.allSettled([
    fetchMarketOHLCV(target.symbol, tf, 96, "auto", true),
    fetchMarketOHLCV(target.symbol, "1d", 16, "auto", false),
    getLiveEconomicEventBlackout(target.symbol),
    analyzeExternalFlow({ symbol: target.symbol, action: target.action }),
  ]);

  const bars = ohlcvRes.status === "fulfilled" ? ohlcvRes.value.bars : [];
  const dailyBars = dailyRes.status === "fulfilled" ? dailyRes.value.bars : [];
  const htfAnchors =
    bars.length > 0
      ? computeHtfAnchors({
          intradayBars: bars,
          dailyBars,
          action: target.action,
          entryPrice:
            target.entryLow !== null && target.entryHigh !== null
              ? (target.entryLow + target.entryHigh) / 2
              : target.priceAtScan,
          takeProfit1: target.takeProfit1,
          atr: target.liveCheckIn.atr,
        })
      : target.htfAnchors ?? null;
  const eventBlackout =
    blackoutRes.status === "fulfilled" ? blackoutRes.value : target.eventBlackout ?? null;
  const externalFlow =
    flowRes.status === "fulfilled" ? flowRes.value : target.externalFlow ?? null;

  const calReport = computeVaultCalibrationReport(vaultState.signals);
  const cal = getCalibrationNoteForSignal(calReport, target.symbol, target.tradingSession);

  const review = await runDevilsAdvocateReview({
    symbol: target.symbol,
    timeframe: target.timeframe,
    action: target.action,
    entryZoneText: target.entryZoneText,
    stopLoss: target.stopLoss,
    takeProfit1: target.takeProfit1,
    takeProfit2: target.takeProfit2,
    riskRewardRatio: target.riskRewardRatio,
    threeLevel: target.threeLevel,
    htfAnchors,
    externalFlow,
    eventBlackout,
    calibrationNote: cal.note,
    recentBars: bars,
    mistakeWarnings: target.mistakeWarnings,
  });

  const updatedThreeLevel = buildThreeLevelConfirmation({
    action: target.action,
    bars,
    spreadBps: target.liveCheckIn.spreadBps,
    inOteZone: target.inOteZone,
    activeObs: target.activeObs,
    activeFvgs: target.activeFvgs,
    recentSweeps: target.recentSweeps,
    currentZone: target.currentZone,
    latestEvent: target.latestEvent,
    trend: target.trend,
    htfBias: target.htfBias,
    riskRewardRatio: target.riskRewardRatio,
    hardBlocked: target.hardBlocked,
    hardBlockReason: target.hardBlockReason,
    htfAnchors,
    externalFlow,
    eventBlackout,
    calibrationPenaltyPoints: cal.penaltyPoints,
    calibrationNote: cal.note,
    devilsAdvocate: review,
  });

  const updated: VaultSignalRecord = {
    ...target,
    htfAnchors,
    externalFlow,
    eventBlackout,
    devilsAdvocate: review,
    calibrationNote: cal.note,
    threeLevel: updatedThreeLevel,
    humanTraderRead: {
      ...target.humanTraderRead,
      fullNote: review.humanTraderNote,
    },
    updatedAt: new Date().toISOString(),
  };

  vaultState.signals[idx] = updated;
  persistVault();
  return updated;
}

export function getVaultCalibrationOverview(actingUser: UserProfile): VaultCalibrationReport {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureVaultLoaded();
  return computeVaultCalibrationReport(vaultState.signals);
}

export async function runVaultWalkForward(params: {
  actingUser: UserProfile;
  symbol: string;
  timeframe?: string;
  spreadBps?: number;
  rrTarget?: number;
}): Promise<WalkForwardReplayResult> {
  if (!isExecutiveAdminRole(params.actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  const tf = normalizeTimeframe(params.timeframe || "15m");
  const market = await fetchMarketOHLCV(params.symbol, tf, 320, "auto", false);
  return runWalkForwardRuleReplay({
    symbol: params.symbol.toUpperCase(),
    timeframe: tf,
    bars: market.bars,
    spreadBps: params.spreadBps,
    rrTarget: params.rrTarget,
  });
}

/**
 * Utility used by Sniper Scanner to attach real HTF Anchors, External Flow,
 * Event Blackout, and Devil's Advocate AI review to the top candidate records.
 */
export async function enrichTopVaultSignalsWithAiAndFlow(limit = 3): Promise<number> {
  ensureVaultLoaded();
  const candidates = vaultState.signals
    .filter((s) => s.action !== "NO TRADE" && (!s.devilsAdvocate || s.devilsAdvocate.source !== "ai_model"))
    .sort((a, b) => b.threeLevel.combinedScore - a.threeLevel.combinedScore)
    .slice(0, limit);

  let enriched = 0;
  for (const cand of candidates) {
    try {
      await reviewVaultSignalWithAi(
        { id: "system-scanner", role: "super_admin" } as UserProfile,
        cand.id
      );
      enriched++;
    } catch {
      // non-fatal during automated background scans
    }
  }
  return enriched;
}
