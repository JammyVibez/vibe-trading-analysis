import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  isProviderConfigured,
  runProviderChatWithTools,
  type GroundedSourceLink,
} from "./aiProviders.js";
import {
  analyzeInstrumentForIntelligenceDesk,
  type IntelligenceOpportunityItem,
} from "./intelligenceScanner.js";
import {
  addMemory,
  addNotification,
  getPlatformConvexSync,
  listAllUsersSanitized,
  listJournalEntries,
  listMemories,
  runWithUserContext,
  type MemoryCategory,
  type TradingMemory,
  type UserProfile,
} from "./journalStore.js";
import {
  auditLookAheadBias,
  auditNarrativeAgainstLockedMath,
  buildLockedMathContract,
  computeBufferedStopLoss,
  computeEmpiricalSampleGate,
  CROSS_MARKET_ANCHOR_TICKERS,
  evaluateCrossMarketConfirmation,
  evaluateMarketRegimeAndSession,
  evaluateNegativeConstraints,
  evaluateSetupFillQuality,
  normalizeStructuredMistakeTag,
  STRUCTURED_MISTAKE_TAGS,
  summarizeFillQualityMetrics,
  type BufferedStopResult,
  type CrossMarketAnchorSnapshot,
  type CrossMarketConfirmationResult,
  type EmpiricalSampleGateResult,
  type FillQualityStatus,
  type FillQualitySummary,
  type LockedMathSnapshot,
  type LookAheadAuditResult,
  type MarketRegimeAndSessionResult,
  type NarrativeDecoupleAudit,
  type NegativeConstraintEvaluation,
  type TrackedFillRecord,
} from "./institutionalDiscipline.js";
import {
  normalizeTimeframe,
  type Timeframe,
} from "./marketData.js";
import {
  findMatchingMistakeWarnings,
  formatMistakeGuardrailsForPrompt,
} from "./mistakeLearning.js";
import { isExecutiveAdminRole } from "./rbac.js";
import {
  enrichTopVaultSignalsWithAiAndFlow,
  recordSniperItemsIntoVault,
} from "./signalVault.js";

export type SniperSetupCategory =
  | "sniper_entry"
  | "immediate_entry"
  | "upcoming_entry"
  | "short_profit"
  | "no_trade";

export type SniperAssetGroup =
  | "metals"
  | "forex"
  | "indices"
  | "commodities"
  | "bonds"
  | "crypto";

export interface SniperWatchlistInstrument {
  symbol: string;
  label: string;
  group: SniperAssetGroup;
  tradingViewTicker: string;
  tradingViewMarket: "global" | "forex" | "crypto" | "cfd";
  supportsBinance: boolean;
  supportsBybit: boolean;
}

export const DEFAULT_SNIPER_WATCHLIST: readonly SniperWatchlistInstrument[] = [
  // Precious Metals (requested: XAUUSD, Silver)
  {
    symbol: "XAUUSD",
    label: "Gold (XAU/USD)",
    group: "metals",
    tradingViewTicker: "OANDA:XAUUSD",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  {
    symbol: "XAGUSD",
    label: "Silver (XAG/USD)",
    group: "metals",
    tradingViewTicker: "OANDA:XAGUSD",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  // Major FX (requested: EURUSD, GBPUSD)
  {
    symbol: "EURUSD",
    label: "EUR/USD",
    group: "forex",
    tradingViewTicker: "FX:EURUSD",
    tradingViewMarket: "forex",
    supportsBinance: false,
    supportsBybit: false,
  },
  {
    symbol: "GBPUSD",
    label: "GBP/USD",
    group: "forex",
    tradingViewTicker: "FX:GBPUSD",
    tradingViewMarket: "forex",
    supportsBinance: false,
    supportsBybit: false,
  },
  // Two Core Indices (requested: two indices)
  {
    symbol: "NAS100",
    label: "Nasdaq 100 (NAS100)",
    group: "indices",
    tradingViewTicker: "NASDAQ:NDX",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  {
    symbol: "US30",
    label: "Dow Jones 30 (US30)",
    group: "indices",
    tradingViewTicker: "TVC:DJI",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  // Commodities (requested: commodities)
  {
    symbol: "USOIL",
    label: "WTI Crude Oil",
    group: "commodities",
    tradingViewTicker: "TVC:USOIL",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  {
    symbol: "UKOIL",
    label: "Brent Crude Oil",
    group: "commodities",
    tradingViewTicker: "TVC:UKOIL",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  {
    symbol: "NGAS",
    label: "Natural Gas",
    group: "commodities",
    tradingViewTicker: "OANDA:NATGASUSD",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  // Bonds (requested: bonds)
  {
    symbol: "US10Y",
    label: "US 10Y Treasury Yield",
    group: "bonds",
    tradingViewTicker: "TVC:US10Y",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  {
    symbol: "TLT",
    label: "20+ Yr Treasury ETF (TLT)",
    group: "bonds",
    tradingViewTicker: "NASDAQ:TLT",
    tradingViewMarket: "global",
    supportsBinance: false,
    supportsBybit: false,
  },
  // Crypto (Binance + Bybit + TradingView cross-venue)
  {
    symbol: "BTCUSDT",
    label: "Bitcoin (BTC/USDT)",
    group: "crypto",
    tradingViewTicker: "BINANCE:BTCUSDT",
    tradingViewMarket: "crypto",
    supportsBinance: true,
    supportsBybit: true,
  },
  {
    symbol: "ETHUSDT",
    label: "Ethereum (ETH/USDT)",
    group: "crypto",
    tradingViewTicker: "BINANCE:ETHUSDT",
    tradingViewMarket: "crypto",
    supportsBinance: true,
    supportsBybit: true,
  },
  {
    symbol: "SOLUSDT",
    label: "Solana (SOL/USDT)",
    group: "crypto",
    tradingViewTicker: "BINANCE:SOLUSDT",
    tradingViewMarket: "crypto",
    supportsBinance: true,
    supportsBybit: true,
  },
] as const;

export interface TradingViewConsensusSnapshot {
  ticker: string;
  available: boolean;
  close: number | null;
  recommendScore: number | null; // -1 to +1
  ratingLabel: "Strong Buy" | "Buy" | "Neutral" | "Sell" | "Strong Sell" | "Unavailable";
  rsi: number | null;
  adx: number | null;
  ema20: number | null;
  ema50: number | null;
  agreesWithDirection: boolean | null;
  note: string;
}

export interface VenuePriceSnapshot {
  venue: "binance" | "bybit";
  available: boolean;
  lastPrice: number | null;
  bid: number | null;
  ask: number | null;
  change24hPct: number | null;
  spreadBps: number | null;
}

export interface CrossVenueComparison {
  binance: VenuePriceSnapshot | null;
  bybit: VenuePriceSnapshot | null;
  priceDeltaBps: number | null;
  dislocationWarning: string | null;
}

export interface SniperSourceHealth {
  tradingView: { ok: boolean; latencyMs: number; tickersLoaded: number; error?: string };
  binance: { ok: boolean; latencyMs: number; tickersLoaded: number; error?: string };
  bybit: { ok: boolean; latencyMs: number; tickersLoaded: number; error?: string };
}

export interface SniperSetupClassification {
  category: SniperSetupCategory;
  label: string;
  urgency: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  reasons: string[];
  recommendedAction: string;
}

export interface SniperScannerItem {
  id: string;
  symbol: string;
  displayLabel: string;
  group: SniperAssetGroup;
  timeframe: Timeframe;
  scannedAt: string;
  category: SniperSetupCategory;
  categoryLabel: string;
  urgency: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  classificationReasons: string[];
  recommendedAction: string;
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  finalStatus: string;
  directionalConfidence: number;
  setupQuality: number;
  compositeScore: number;
  riskRewardRatio: number | null;
  lastPrice: number;
  entryZoneText: string;
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  invalidationLevel: number | null;
  distanceAtrMultiple: number | null;
  distancePips: number | null;
  selectedShortTermTargetPips: number | null;
  provider: string;
  tradingSession: string;
  ictSummary: {
    trend: string;
    latestEvent: string;
    currentZone: string;
    proposedZoneLocation: string | null;
    inOteZone: boolean;
    activeObs: number;
    activeFvgs: number;
    recentSweeps: string[];
    supportingConcepts: string[];
  };
  tradingView: TradingViewConsensusSnapshot | null;
  crossVenue: CrossVenueComparison | null;
  mistakeGuardrailWarnings: string[];
  macroCautionActive: boolean;
  macroCautionReason: string | null;
  aiReasoning: string;
  adminAlertDispatched: boolean;
  adminRecipientsCount: number;
  chartSvgDataUrl?: string;
  // Institutional discipline extensions
  rawStopLoss?: number | null;
  stopBuffer?: BufferedStopResult;
  regimeFilter?: MarketRegimeAndSessionResult;
  crossMarket?: CrossMarketConfirmationResult;
  negativeConstraints?: NegativeConstraintEvaluation;
  lockedMath?: LockedMathSnapshot;
  narrativeAudit?: NarrativeDecoupleAudit;
  lookAheadAudit?: LookAheadAuditResult;
  trackedFillId?: string | null;
  rawOpportunity: IntelligenceOpportunityItem;
}

export interface SniperScanRun {
  id: string;
  scannedAt: string;
  timeframe: Timeframe;
  symbolsScanned: number;
  durationMs: number;
  triggeredById: string;
  triggeredByName: string;
  triggerSource?: "manual" | "auto";
  adminOnlyGuaranteed: true;
  adminRecipientCount: number;
  alertsDispatchedCount: number;
  sourceHealth: SniperSourceHealth;
  crossMarketAnchors?: CrossMarketAnchorSnapshot[];
  fillUpdatesCount?: number;
  counts: Record<SniperSetupCategory, number>;
  items: SniperScannerItem[];
  errors: Array<{ symbol: string; error: string }>;
}

export interface SniperAutoScanConfig {
  enabled: boolean;
  intervalMinutes: 3 | 4 | 5;
  timeframe: Timeframe;
  symbols: string[];
  dispatchAdminAlerts: boolean;
  includeAiReasoning: boolean;
  ownerAdminId: string | null;
  lastAutoRunAt: string | null;
  nextAutoRunAt: string | null;
  lastAutoRunStatus: "idle" | "running" | "ok" | "error";
  lastAutoRunError: string | null;
  totalAutoRuns: number;
}

export interface OnlineMacroResearchResult {
  symbol: string;
  generatedAt: string;
  usedWebSearch: boolean;
  providerLabel: string;
  summary: string;
  keyDrivers: string[];
  riskEvents: string[];
  institutionalTakeaway: string;
  sources: GroundedSourceLink[];
}

interface SniperStoreState {
  version: number;
  runs: SniperScanRun[];
  latestOnlineBriefs: Record<string, OnlineMacroResearchResult>;
  latestCrossMarketAnchors: CrossMarketAnchorSnapshot[];
  fillRecords: TrackedFillRecord[];
  autoScanConfig: SniperAutoScanConfig;
}

const DEFAULT_AUTO_SCAN_CONFIG: SniperAutoScanConfig = {
  enabled: false,
  intervalMinutes: 4,
  timeframe: "15m",
  symbols: DEFAULT_SNIPER_WATCHLIST.map((w) => w.symbol),
  dispatchAdminAlerts: true,
  includeAiReasoning: false,
  ownerAdminId: null,
  lastAutoRunAt: null,
  nextAutoRunAt: null,
  lastAutoRunStatus: "idle",
  lastAutoRunError: null,
  totalAutoRuns: 0,
};

let storeState: SniperStoreState = {
  version: 2,
  runs: [],
  latestOnlineBriefs: {},
  latestCrossMarketAnchors: [],
  fillRecords: [],
  autoScanConfig: { ...DEFAULT_AUTO_SCAN_CONFIG },
};
let storeLoaded = false;
let autoScanInFlight = false;

function getStorePath(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "sniper-scanner.json");
}

function clampIntervalMinutes(raw: unknown): 3 | 4 | 5 {
  const n = Math.round(Number(raw));
  if (n <= 3) return 3;
  if (n >= 5) return 5;
  return 4;
}

function ensureStoreLoaded() {
  if (storeLoaded) return;
  storeLoaded = true;
  try {
    const file = getStorePath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<SniperStoreState>;
      if (parsed && typeof parsed === "object") {
        const cfg = (parsed.autoScanConfig || {}) as Partial<SniperAutoScanConfig>;
        storeState = {
          version: 2,
          runs: Array.isArray(parsed.runs) ? parsed.runs.slice(0, 12) : [],
          latestOnlineBriefs:
            parsed.latestOnlineBriefs && typeof parsed.latestOnlineBriefs === "object"
              ? parsed.latestOnlineBriefs
              : {},
          latestCrossMarketAnchors: Array.isArray(parsed.latestCrossMarketAnchors)
            ? parsed.latestCrossMarketAnchors
            : [],
          fillRecords: Array.isArray(parsed.fillRecords)
            ? parsed.fillRecords.slice(0, 250)
            : [],
          autoScanConfig: {
            ...DEFAULT_AUTO_SCAN_CONFIG,
            ...cfg,
            intervalMinutes: clampIntervalMinutes(cfg.intervalMinutes ?? 4),
            timeframe: normalizeTimeframe(cfg.timeframe || "15m"),
            symbols:
              Array.isArray(cfg.symbols) && cfg.symbols.length > 0
                ? cfg.symbols
                : [...DEFAULT_AUTO_SCAN_CONFIG.symbols],
            lastAutoRunStatus:
              cfg.lastAutoRunStatus === "running"
                ? "idle"
                : cfg.lastAutoRunStatus || "idle",
          },
        };
      }
    }
  } catch {
    // initialize fresh store on unreadable file
  }
}

function persistStore() {
  try {
    const file = getStorePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Strip large SVG blobs when persisting history beyond the latest run
    const slimRuns = storeState.runs.slice(0, 12).map((run, idx) =>
      idx === 0
        ? run
        : {
            ...run,
            items: run.items.map((it) => ({ ...it, chartSvgDataUrl: undefined })),
          }
    );
    fs.writeFileSync(
      file,
      JSON.stringify(
        {
          ...storeState,
          runs: slimRuns,
          fillRecords: storeState.fillRecords.slice(0, 250),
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

function formatCleanPrice(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 10) return val.toFixed(3);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

/**
 * Pure helper: strictly selects active Executive/Senior Admin recipients ONLY.
 * Regular students (free/premium), investors, instructors, and banned users never receive Sniper alerts.
 */
export function resolveAdminRecipientIds(
  users: ReadonlyArray<{ id: string; role?: string; isBanned?: boolean }>
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of users) {
    if (!u || !u.id || u.isBanned) continue;
    if (!isExecutiveAdminRole(u.role)) continue;
    if (!seen.has(u.id)) {
      seen.add(u.id);
      out.push(u.id);
    }
  }
  return out;
}

/**
 * Pure helper: computes TradingView consensus label & directional agreement vs DPX bias.
 */
export function computeTradingViewConsensusScore(params: {
  ticker: string;
  close: number | null;
  recommendScore: number | null;
  rsi: number | null;
  adx: number | null;
  ema20: number | null;
  ema50: number | null;
  dpxAction: "BUY" | "SELL" | "NO TRADE";
  dpxBias: "Bullish" | "Bearish" | "Neutral";
}): TradingViewConsensusSnapshot {
  const score =
    typeof params.recommendScore === "number" && Number.isFinite(params.recommendScore)
      ? params.recommendScore
      : null;

  let ratingLabel: TradingViewConsensusSnapshot["ratingLabel"] = "Unavailable";
  if (score !== null) {
    if (score >= 0.5) ratingLabel = "Strong Buy";
    else if (score >= 0.1) ratingLabel = "Buy";
    else if (score <= -0.5) ratingLabel = "Strong Sell";
    else if (score <= -0.1) ratingLabel = "Sell";
    else ratingLabel = "Neutral";
  } else if (
    typeof params.close === "number" &&
    typeof params.ema20 === "number" &&
    typeof params.ema50 === "number"
  ) {
    if (params.close > params.ema20 && params.ema20 > params.ema50) ratingLabel = "Buy";
    else if (params.close < params.ema20 && params.ema20 < params.ema50) ratingLabel = "Sell";
    else ratingLabel = "Neutral";
  }

  const effectiveDir =
    params.dpxAction === "BUY"
      ? "Bullish"
      : params.dpxAction === "SELL"
        ? "Bearish"
        : params.dpxBias;

  let agreesWithDirection: boolean | null = null;
  if (ratingLabel !== "Unavailable" && ratingLabel !== "Neutral" && effectiveDir !== "Neutral") {
    const tvBullish = ratingLabel === "Buy" || ratingLabel === "Strong Buy";
    agreesWithDirection = effectiveDir === "Bullish" ? tvBullish : !tvBullish;
  }

  const available =
    ratingLabel !== "Unavailable" ||
    (typeof params.close === "number" && Number.isFinite(params.close));

  const rsiNote = typeof params.rsi === "number" ? `RSI ${params.rsi.toFixed(1)}` : "";
  const adxNote = typeof params.adx === "number" ? `ADX ${params.adx.toFixed(1)}` : "";
  const extras = [rsiNote, adxNote].filter(Boolean).join(" · ");

  return {
    ticker: params.ticker,
    available,
    close: params.close,
    recommendScore: score,
    ratingLabel,
    rsi: params.rsi,
    adx: params.adx,
    ema20: params.ema20,
    ema50: params.ema50,
    agreesWithDirection,
    note: !available
      ? `TradingView rating unavailable for ${params.ticker}`
      : `TV ${ratingLabel}${extras ? ` (${extras})` : ""}${
          agreesWithDirection === true
            ? " · Confirms DPX"
            : agreesWithDirection === false
              ? " · Diverges from DPX"
              : ""
        }`,
  };
}

/**
 * Pure helper: measures Binance vs Bybit spot price dislocation in basis points.
 */
export function computeCrossVenueCryptoSpread(
  binance: VenuePriceSnapshot | null,
  bybit: VenuePriceSnapshot | null
): CrossVenueComparison | null {
  if (!binance && !bybit) return null;
  let priceDeltaBps: number | null = null;
  let dislocationWarning: string | null = null;

  if (
    binance?.available &&
    bybit?.available &&
    typeof binance.lastPrice === "number" &&
    typeof bybit.lastPrice === "number" &&
    binance.lastPrice > 0 &&
    bybit.lastPrice > 0
  ) {
    const mid = (binance.lastPrice + bybit.lastPrice) / 2;
    priceDeltaBps = Number((((binance.lastPrice - bybit.lastPrice) / mid) * 10_000).toFixed(2));
    if (Math.abs(priceDeltaBps) >= 15) {
      dislocationWarning = `Binance vs Bybit spread dislocation: ${priceDeltaBps > 0 ? "+" : ""}${priceDeltaBps} bps — verify fill venue before entry.`;
    }
  }

  return { binance, bybit, priceDeltaBps, dislocationWarning };
}

/**
 * Pure helper: classifies an analyzed opportunity into Sniper Entry, Immediate Entry,
 * Upcoming Entry, Short Profit Trade (10-70p), or No Trade.
 */
export function classifySniperSetupCategory(params: {
  finalStatus: string;
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  isTradableData: boolean;
  setupQuality: number;
  directionalConfidence: number;
  riskRewardRatio: number | null;
  distanceAtrMultiple: number | null;
  activeObs: number;
  activeFvgs: number;
  inOteZone: boolean;
  recentSweepsCount: number;
  selectedShortTermTargetPips: number | null;
  shortTermViable: boolean;
  macroCautionActive: boolean;
  mistakeWarningsCount: number;
  tvAgrees?: boolean | null;
}): SniperSetupClassification {
  const reasons: string[] = [];

  if (!params.isTradableData) {
    return {
      category: "no_trade",
      label: "No Trade",
      urgency: "NONE",
      reasons: ["Market data failed freshness/tradability check."],
      recommendedAction: "Skip until live feed recovers.",
    };
  }

  if (params.macroCautionActive) {
    reasons.push("High-impact macro event window active.");
  }

  const distAtr = params.distanceAtrMultiple;
  const rr = params.riskRewardRatio ?? 0;
  const hasIctConfluence =
    params.activeObs > 0 || params.activeFvgs > 0 || params.inOteZone || params.recentSweepsCount > 0;
  const isActionable = params.action === "BUY" || params.action === "SELL";

  // 1. Sniper Entry: tight precision zone + strong ICT confluence + qualified/strong R:R + aligned TV (or N/A)
  if (
    isActionable &&
    params.finalStatus === "QUALIFIED" &&
    !params.macroCautionActive &&
    hasIctConfluence &&
    params.setupQuality >= 74 &&
    rr >= 2.0 &&
    (distAtr === null || distAtr <= 0.45) &&
    params.tvAgrees !== false &&
    params.mistakeWarningsCount === 0
  ) {
    reasons.push(
      `Precision zone (${distAtr !== null ? `${distAtr.toFixed(2)}× ATR` : "tight POI"}) with ${rr.toFixed(1)}:1 R:R.`
    );
    if (params.inOteZone) reasons.push("Price aligned inside OTE pocket.");
    if (params.recentSweepsCount > 0) reasons.push("Recent liquidity sweep confirmed.");
    if (params.activeObs > 0) reasons.push(`${params.activeObs} active Order Block(s).`);
    if (params.activeFvgs > 0) reasons.push(`${params.activeFvgs} unmitigated FVG(s).`);
    if (params.tvAgrees === true) reasons.push("TradingView technicals confirm direction.");
    return {
      category: "sniper_entry",
      label: "Sniper Entry",
      urgency: "HIGH",
      reasons,
      recommendedAction: `Admin review for ${params.action} sniper limit/trigger with tight structural invalidation.`,
    };
  }

  // 2. Immediate Entry: active price already inside/at entry zone with qualified directional setup
  if (
    isActionable &&
    params.finalStatus === "QUALIFIED" &&
    !params.macroCautionActive &&
    distAtr !== null &&
    distAtr <= 0.25 &&
    rr >= 1.5
  ) {
    reasons.push(`Spot is right inside active zone (${distAtr.toFixed(2)}× ATR away).`);
    reasons.push(`Setup quality ${params.setupQuality}/100, R:R ${rr.toFixed(1)}:1.`);
    if (params.mistakeWarningsCount > 0) {
      reasons.push(`${params.mistakeWarningsCount} past-mistake caution flag(s) attached.`);
    }
    return {
      category: "immediate_entry",
      label: "Immediate Entry",
      urgency: "HIGH",
      reasons,
      recommendedAction: `Review live ${params.action} execution now — verify spread & candle close.`,
    };
  }

  // 3. Short Profit Trade: realistic 10–70 pip scalp/intraday setup even in neutral macro regimes
  if (
    params.shortTermViable &&
    typeof params.selectedShortTermTargetPips === "number" &&
    params.selectedShortTermTargetPips >= 10 &&
    params.selectedShortTermTargetPips <= 70 &&
    !params.macroCautionActive &&
    (isActionable || (params.bias !== "Neutral" && params.directionalConfidence >= 62)) &&
    params.setupQuality >= 60
  ) {
    reasons.push(
      `Realistic ${params.selectedShortTermTargetPips}-pip short-term profit runway fits ATR & spread.`
    );
    if (params.activeFvgs > 0 || params.activeObs > 0) {
      reasons.push("Supported by active intraday OB/FVG liquidity draw.");
    }
    return {
      category: "short_profit",
      label: "Short Profit (10–70p)",
      urgency: "MEDIUM",
      reasons,
      recommendedAction: `Quick intraday ${isActionable ? params.action : params.bias === "Bullish" ? "BUY" : "SELL"} candidate targeting ~${params.selectedShortTermTargetPips} pips.`,
    };
  }

  // 4. Upcoming Entry: HTF aligned or awaiting confirmation, price approaching unmitigated POI
  if (
    (params.finalStatus === "AWAITING_CONFIRMATION" || (isActionable && distAtr !== null && distAtr > 0.45)) &&
    (params.htfBias !== "Neutral" || params.bias !== "Neutral") &&
    hasIctConfluence &&
    params.directionalConfidence >= 58 &&
    (distAtr === null || distAtr <= 3.0)
  ) {
    reasons.push(
      `Structure/POI active ahead (${distAtr !== null ? `${distAtr.toFixed(2)}× ATR` : "watch zone"}) — waiting for trigger.`
    );
    if (params.htfBias !== "Neutral") reasons.push(`HTF bias: ${params.htfBias}.`);
    if (params.macroCautionActive) reasons.push("Hold entries until high-impact news settles.");
    return {
      category: "upcoming_entry",
      label: "Upcoming Entry",
      urgency: "MEDIUM",
      reasons,
      recommendedAction: `Set alert around POI for LTF BOS/CHOCH confirmation before ${params.htfBias === "Bearish" || params.bias === "Bearish" ? "SELL" : "BUY"}.`,
    };
  }

  if (reasons.length === 0) {
    reasons.push("Conflicting structure, insufficient R:R, or weak confluence — preserve capital.");
  }
  return {
    category: "no_trade",
    label: "No Trade",
    urgency: "NONE",
    reasons,
    recommendedAction: "Stand aside — wait for cleaner sweep + displacement.",
  };
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 5000
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

interface RawTvRow {
  s?: string;
  d?: Array<number | null>;
}

const ANCHOR_LABELS: Record<string, string> = {
  "TVC:DXY": "DXY",
  "TVC:US10Y": "US10Y",
  "NASDAQ:TLT": "TLT",
  "SP:SPX": "SPX",
  "TVC:VIX": "VIX",
  "OANDA:XAUUSD": "XAU",
  "TVC:USOIL": "WTI",
};

async function fetchTradingViewSnapshots(
  instruments: readonly SniperWatchlistInstrument[]
): Promise<{
  map: Map<string, Omit<TradingViewConsensusSnapshot, "agreesWithDirection" | "note">>;
  anchors: CrossMarketAnchorSnapshot[];
  health: SniperSourceHealth["tradingView"];
}> {
  const start = Date.now();
  const map = new Map<string, Omit<TradingViewConsensusSnapshot, "agreesWithDirection" | "note">>();
  const anchorsByTicker = new Map<string, CrossMarketAnchorSnapshot>();
  const tickers = Array.from(
    new Set([
      ...instruments.map((i) => i.tradingViewTicker),
      ...CROSS_MARKET_ANCHOR_TICKERS,
    ])
  );

  if (tickers.length === 0) {
    return {
      map,
      anchors: [],
      health: { ok: true, latencyMs: 0, tickersLoaded: 0 },
    };
  }

  try {
    const payload = (await fetchJsonWithTimeout(
      "https://scanner.tradingview.com/global/scan",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbols: { tickers, query: { types: [] } },
          columns: ["close", "Recommend.All", "RSI", "ADX", "EMA20", "EMA50", "change"],
        }),
      },
      5500
    )) as { data?: RawTvRow[] };

    const rows = Array.isArray(payload?.data) ? payload.data : [];
    for (const row of rows) {
      if (!row?.s || !Array.isArray(row.d)) continue;
      const [close, rec, rsi, adx, ema20, ema50, changePct] = row.d;
      const num = (v: unknown) =>
        typeof v === "number" && Number.isFinite(v) ? v : null;
      const recNum = num(rec);
      let ratingLabel: TradingViewConsensusSnapshot["ratingLabel"] = "Unavailable";
      if (recNum !== null) {
        if (recNum >= 0.5) ratingLabel = "Strong Buy";
        else if (recNum >= 0.1) ratingLabel = "Buy";
        else if (recNum <= -0.5) ratingLabel = "Strong Sell";
        else if (recNum <= -0.1) ratingLabel = "Sell";
        else ratingLabel = "Neutral";
      }
      map.set(row.s, {
        ticker: row.s,
        available: num(close) !== null || recNum !== null,
        close: num(close),
        recommendScore: recNum,
        ratingLabel,
        rsi: num(rsi),
        adx: num(adx),
        ema20: num(ema20),
        ema50: num(ema50),
      });
      if (row.s in ANCHOR_LABELS) {
        anchorsByTicker.set(row.s, {
          ticker: row.s,
          label: ANCHOR_LABELS[row.s],
          close: num(close),
          changePct: num(changePct),
          recommendScore: recNum,
          available: num(close) !== null || recNum !== null,
        });
      }
    }

    const anchors = CROSS_MARKET_ANCHOR_TICKERS.map(
      (tk) =>
        anchorsByTicker.get(tk) ?? {
          ticker: tk,
          label: ANCHOR_LABELS[tk] || tk,
          close: null,
          changePct: null,
          recommendScore: null,
          available: false,
        }
    );

    return {
      map,
      anchors,
      health: {
        ok: map.size > 0,
        latencyMs: Date.now() - start,
        tickersLoaded: map.size,
        error: map.size === 0 ? "No tickers returned" : undefined,
      },
    };
  } catch (err) {
    return {
      map,
      anchors: [],
      health: {
        ok: false,
        latencyMs: Date.now() - start,
        tickersLoaded: 0,
        error: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

async function fetchBinanceTickerMap(
  cryptoSymbols: string[]
): Promise<{ map: Map<string, VenuePriceSnapshot>; health: SniperSourceHealth["binance"] }> {
  const start = Date.now();
  const map = new Map<string, VenuePriceSnapshot>();
  if (cryptoSymbols.length === 0) {
    return { map, health: { ok: true, latencyMs: 0, tickersLoaded: 0 } };
  }
  try {
    const raw = (await fetchJsonWithTimeout(
      "https://data-api.binance.vision/api/v3/ticker/24hr",
      { headers: { Accept: "application/json" } },
      5000
    )) as Array<{
      symbol?: string;
      lastPrice?: string;
      bidPrice?: string;
      askPrice?: string;
      priceChangePercent?: string;
    }>;

    const wanted = new Set(cryptoSymbols.map((s) => s.toUpperCase()));
    if (Array.isArray(raw)) {
      for (const row of raw) {
        if (!row?.symbol || !wanted.has(row.symbol.toUpperCase())) continue;
        const lastPrice = Number(row.lastPrice);
        const bid = Number(row.bidPrice);
        const ask = Number(row.askPrice);
        const spreadBps =
          Number.isFinite(bid) && Number.isFinite(ask) && bid > 0
            ? Number((((ask - bid) / bid) * 10_000).toFixed(2))
            : null;
        map.set(row.symbol.toUpperCase(), {
          venue: "binance",
          available: Number.isFinite(lastPrice) && lastPrice > 0,
          lastPrice: Number.isFinite(lastPrice) ? lastPrice : null,
          bid: Number.isFinite(bid) ? bid : null,
          ask: Number.isFinite(ask) ? ask : null,
          change24hPct: Number.isFinite(Number(row.priceChangePercent))
            ? Number(row.priceChangePercent)
            : null,
          spreadBps,
        });
      }
    }
    return {
      map,
      health: {
        ok: map.size > 0,
        latencyMs: Date.now() - start,
        tickersLoaded: map.size,
      },
    };
  } catch (err) {
    return {
      map,
      health: {
        ok: false,
        latencyMs: Date.now() - start,
        tickersLoaded: 0,
        error: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

async function fetchBybitTickerMap(
  cryptoSymbols: string[]
): Promise<{ map: Map<string, VenuePriceSnapshot>; health: SniperSourceHealth["bybit"] }> {
  const start = Date.now();
  const map = new Map<string, VenuePriceSnapshot>();
  if (cryptoSymbols.length === 0) {
    return { map, health: { ok: true, latencyMs: 0, tickersLoaded: 0 } };
  }
  try {
    const raw = (await fetchJsonWithTimeout(
      "https://api.bybit.com/v5/market/tickers?category=spot",
      { headers: { Accept: "application/json" } },
      5000
    )) as {
      result?: {
        list?: Array<{
          symbol?: string;
          lastPrice?: string;
          bid1Price?: string;
          ask1Price?: string;
          price24hPcnt?: string;
        }>;
      };
    };

    const wanted = new Set(cryptoSymbols.map((s) => s.toUpperCase()));
    const list = Array.isArray(raw?.result?.list) ? raw.result.list : [];
    for (const row of list) {
      if (!row?.symbol || !wanted.has(row.symbol.toUpperCase())) continue;
      const lastPrice = Number(row.lastPrice);
      const bid = Number(row.bid1Price);
      const ask = Number(row.ask1Price);
      const spreadBps =
        Number.isFinite(bid) && Number.isFinite(ask) && bid > 0
          ? Number((((ask - bid) / bid) * 10_000).toFixed(2))
          : null;
      map.set(row.symbol.toUpperCase(), {
        venue: "bybit",
        available: Number.isFinite(lastPrice) && lastPrice > 0,
        lastPrice: Number.isFinite(lastPrice) ? lastPrice : null,
        bid: Number.isFinite(bid) ? bid : null,
        ask: Number.isFinite(ask) ? ask : null,
        change24hPct: Number.isFinite(Number(row.price24hPcnt))
          ? Number((Number(row.price24hPcnt) * 100).toFixed(2))
          : null,
        spreadBps,
      });
    }
    return {
      map,
      health: {
        ok: map.size > 0,
        latencyMs: Date.now() - start,
        tickersLoaded: map.size,
      },
    };
  } catch (err) {
    return {
      map,
      health: {
        ok: false,
        latencyMs: Date.now() - start,
        tickersLoaded: 0,
        error: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, () => worker())
  );
  return results;
}

function dispatchAdminOnlySniperAlert(params: {
  recipientIds: string[];
  item: SniperScannerItem;
  scanId: string;
}): number {
  let delivered = 0;
  const isTrade =
    params.item.category === "sniper_entry" ||
    params.item.category === "immediate_entry" ||
    params.item.category === "short_profit";

  const titlePrefix =
    params.item.category === "sniper_entry"
      ? "SNIPER ENTRY"
      : params.item.category === "immediate_entry"
        ? "IMMEDIATE ENTRY"
        : params.item.category === "short_profit"
          ? "SHORT PROFIT"
          : "UPCOMING SETUP";

  const message = [
    `[ADMIN ONLY · ${params.item.categoryLabel}] ${params.item.symbol} (${params.item.timeframe.toUpperCase()}) ${params.item.action}.`,
    `Entry: ${params.item.entryZoneText} | SL: ${formatCleanPrice(params.item.stopLoss)} | TP1: ${formatCleanPrice(params.item.takeProfit1)}.`,
    params.item.tradingView?.available ? params.item.tradingView.note : "",
    params.item.mistakeGuardrailWarnings[0] ? `Caution: ${params.item.mistakeGuardrailWarnings[0]}` : "",
    params.item.recommendedAction,
  ]
    .filter(Boolean)
    .join(" ");

  for (const adminId of params.recipientIds) {
    try {
      const created = runWithUserContext(adminId, () =>
        addNotification({
          kind: isTrade ? "trade_signal" : "market_opportunity",
          bias: params.item.bias,
          action:
            params.item.action === "BUY"
              ? "BUY"
              : params.item.action === "SELL"
                ? "SELL"
                : "WAIT",
          symbol: params.item.symbol,
          timeframe: params.item.timeframe,
          title: `[Admin Only] ${titlePrefix}: ${params.item.symbol} ${params.item.action}`,
          message,
          confidenceScore: params.item.directionalConfidence,
          entryZone: params.item.entryZoneText,
          stopLoss: formatCleanPrice(params.item.stopLoss),
          takeProfit: formatCleanPrice(params.item.takeProfit1),
          riskRewardRatio: params.item.riskRewardRatio ?? undefined,
          source: `DPX Sniper Scanner (${params.item.provider}${params.item.tradingView?.available ? " + TradingView" : ""})`,
          aiReasoning: params.item.aiReasoning,
          chartImageUrl: params.item.chartSvgDataUrl,
          targetTab: "admin",
          targetContext: { subtab: "sniper_scanner", scanId: params.scanId },
          adminOnlyRadar: true,
          sourceRefId: `sniper:${params.item.symbol}:${params.item.timeframe}:${params.item.category}`,
          dedupeMinutes: 30,
        })
      );
      if (created) delivered += 1;
    } catch {
      // continue delivering to other admins
    }
  }
  return delivered;
}

function timeframeToMinutes(tf: Timeframe): number {
  const m = tf.match(/^(\d+)([mhdw])$/i);
  if (!m) return 15;
  const val = Number(m[1]) || 15;
  const unit = m[2].toLowerCase();
  if (unit === "m") return val;
  if (unit === "h") return val * 60;
  if (unit === "d") return val * 1440;
  if (unit === "w") return val * 10080;
  return 15;
}

export async function runAdminSniperScan(params: {
  actingUser: UserProfile;
  symbols?: string[];
  timeframe?: string;
  dispatchAdminAlerts?: boolean;
  includeAiReasoning?: boolean;
  triggerSource?: "manual" | "auto";
}): Promise<SniperScanRun> {
  if (!isExecutiveAdminRole(params.actingUser.role)) {
    throw new Error("Executive/Senior Admin access required for Sniper Scanner.");
  }

  ensureStoreLoaded();
  const startedAt = Date.now();
  const tf = normalizeTimeframe(params.timeframe || "15m");
  const tfMinutes = timeframeToMinutes(tf);
  const dispatchAlerts = params.dispatchAdminAlerts !== false;

  const requestedSet = Array.isArray(params.symbols) && params.symbols.length > 0
    ? new Set(
        params.symbols
          .map((s) => String(s || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
          .filter(Boolean)
      )
    : null;

  const watchlist = requestedSet
    ? DEFAULT_SNIPER_WATCHLIST.filter((i) => requestedSet.has(i.symbol))
    : [...DEFAULT_SNIPER_WATCHLIST];

  // If admin added a custom symbol outside defaults, include it transparently
  if (requestedSet) {
    for (const customSym of requestedSet) {
      if (!customSym || watchlist.some((w) => w.symbol === customSym)) continue;
      const isCrypto = customSym.endsWith("USDT") || customSym.endsWith("USDC");
      watchlist.push({
        symbol: customSym,
        label: customSym,
        group: isCrypto ? "crypto" : "forex",
        tradingViewTicker: isCrypto ? `BINANCE:${customSym}` : `FX:${customSym}`,
        tradingViewMarket: isCrypto ? "crypto" : "forex",
        supportsBinance: isCrypto,
        supportsBybit: isCrypto,
      });
    }
  }

  const cryptoSymbols = watchlist.filter((w) => w.supportsBinance || w.supportsBybit).map((w) => w.symbol);

  // Fetch multi-source external telemetry + cross-market anchors in parallel (all strict 5s timeouts)
  const [tvRes, binanceRes, bybitRes] = await Promise.all([
    fetchTradingViewSnapshots(watchlist),
    fetchBinanceTickerMap(cryptoSymbols),
    fetchBybitTickerMap(cryptoSymbols),
  ]);

  if (tvRes.anchors.length > 0) {
    storeState.latestCrossMarketAnchors = tvRes.anchors;
  }

  const adminRecipientIds = resolveAdminRecipientIds(listAllUsersSanitized());
  const memories = (() => {
    try {
      return runWithUserContext(params.actingUser.id, () => listMemories());
    } catch {
      return [] as TradingMemory[];
    }
  })();

  const scanId = `sniper_${crypto.randomBytes(5).toString("hex")}`;
  const errors: Array<{ symbol: string; error: string }> = [];
  let fillUpdatesCount = 0;

  const rawItems = await runWithConcurrency(watchlist, 3, async (inst) => {
    try {
      const opp = await runWithUserContext(params.actingUser.id, () =>
        analyzeInstrumentForIntelligenceDesk({
          symbol: inst.symbol,
          timeframe: tf,
          exchange: "auto",
          minQualificationScore: 76,
          includeAiReasoning: params.includeAiReasoning !== false,
          includeChartSvg: true,
          includeDeepMtfStack: true,
          bypassCache: true,
        })
      );

      // Auto-grade any open pending_limit fill records for this symbol using fresh live price
      for (const rec of storeState.fillRecords) {
        if (rec.status === "pending_limit" && rec.symbol === inst.symbol) {
          const check = evaluateSetupFillQuality(rec, opp.lastPrice, opp.pipSize || 0.0001);
          rec.lastCheckedPrice = opp.lastPrice;
          rec.updatedAt = new Date().toISOString();
          if (check.changed) {
            rec.status = check.status;
            rec.slippagePips = check.slippagePips;
            rec.outcomeNote = check.note;
            fillUpdatesCount += 1;
          }
        }
      }

      const rawTv = tvRes.map.get(inst.tradingViewTicker);
      const tvSnapshot = computeTradingViewConsensusScore({
        ticker: inst.tradingViewTicker,
        close: rawTv?.close ?? null,
        recommendScore: rawTv?.recommendScore ?? null,
        rsi: rawTv?.rsi ?? null,
        adx: rawTv?.adx ?? null,
        ema20: rawTv?.ema20 ?? null,
        ema50: rawTv?.ema50 ?? null,
        dpxAction: opp.action,
        dpxBias: opp.bias,
      });

      const crossVenue =
        inst.supportsBinance || inst.supportsBybit
          ? computeCrossVenueCryptoSpread(
              binanceRes.map.get(inst.symbol) ?? null,
              bybitRes.map.get(inst.symbol) ?? null
            )
          : null;

      const overextended =
        opp.classicalSummary.rsi14 >= 72 || opp.classicalSummary.rsi14 <= 28;
      const distAtr = opp.shortTermReport?.opportunity.distanceAtrMultiple ?? null;
      const distPips = opp.shortTermReport?.opportunity.distanceInPips ?? null;
      const selectedTargetPips =
        opp.shortTermReport?.opportunity.selectedTargetCategoryPips ?? null;

      // Approx ATR from shortTermReport or spread/price proxy
      const approxAtr =
        typeof distPips === "number" &&
        typeof distAtr === "number" &&
        distAtr > 0.01 &&
        opp.pipSize > 0
          ? (Math.abs(distPips) * opp.pipSize) / distAtr
          : opp.lastPrice > 0
            ? opp.lastPrice * 0.0035
            : null;

      // 1. Live Cross-Market Macro Confirmation (DXY, US10Y, TLT, SPX, VIX)
      const crossMarket = evaluateCrossMarketConfirmation({
        symbol: inst.symbol,
        group: inst.group,
        action: opp.action,
        bias: opp.bias,
        anchors: tvRes.anchors,
      });

      // 2. Hard Market-Regime & Session Filters
      const spreadBps = crossVenue?.binance?.spreadBps ?? crossVenue?.bybit?.spreadBps ?? null;
      const spreadPips =
        spreadBps !== null && opp.lastPrice > 0 && opp.pipSize > 0
          ? ((spreadBps / 10_000) * opp.lastPrice) / opp.pipSize
          : null;
      const regimeFilter = evaluateMarketRegimeAndSession({
        group: inst.group,
        lastPrice: opp.lastPrice,
        adx: opp.classicalSummary.adx || tvSnapshot.adx,
        ema20: opp.classicalSummary.ema20 || tvSnapshot.ema20,
        ema50: opp.classicalSummary.ema50 || tvSnapshot.ema50,
        atr: approxAtr,
        spreadPips,
        targetPips: selectedTargetPips,
        sessionName: opp.tradingSession,
        hasLiquiditySweep: opp.ictSmcSummary.recentSweeps.length > 0,
      });

      // 3. ATR Sweep-Buffered Stop Loss
      const stopBuffer = computeBufferedStopLoss({
        action: opp.action,
        entryLow: opp.entryLow,
        entryHigh: opp.entryHigh,
        rawStopLoss: opp.stopLoss,
        atr: approxAtr,
        volatileRegime: regimeFilter.regime === "volatile_expansion",
      });

      // 4. Structured Negative-Constraint Mistake Learning
      const negativeConstraints = evaluateNegativeConstraints(memories, {
        symbol: inst.symbol,
        direction: opp.bias,
        htfBias: opp.htfBias,
        regime: regimeFilter.regime,
        lowLiquiditySession: regimeFilter.lowLiquiditySession,
        macroCautionActive: opp.macroContext.highImpactCautionWindow,
        costToTargetRatioPct: regimeFilter.costToTargetRatioPct,
        distanceAtrMultiple: distAtr,
        overextendedRsi: overextended,
        crossMarketStatus: crossMarket.status,
        stopTightnessWarning: stopBuffer.stopTightnessWarning,
      });

      const mistakeWarnings = [
        ...findMatchingMistakeWarnings(memories, {
          symbol: inst.symbol,
          direction: opp.bias,
          htfBias: opp.htfBias,
          overextended,
          aligned: tvSnapshot.agreesWithDirection !== false,
        }),
        ...negativeConstraints.activeConstraints,
      ];
      if (crossVenue?.dislocationWarning) {
        mistakeWarnings.push(crossVenue.dislocationWarning);
      }
      if (crossMarket.status === "conflicts") {
        mistakeWarnings.push(crossMarket.summary);
      }
      const uniqueWarnings = Array.from(new Set(mistakeWarnings)).slice(0, 6);

      // 5. Look-Ahead Bias Audit (completed candle strictly <= analysis timestamp)
      const latestCandleRaw = opp.snapshot?.latestCompletedCandleTime;
      const latestCompletedCandleMs = latestCandleRaw
        ? Date.parse(latestCandleRaw)
        : null;
      const lookAheadAudit = auditLookAheadBias({
        latestCompletedCandleMs:
          latestCompletedCandleMs !== null && Number.isFinite(latestCompletedCandleMs)
            ? latestCompletedCandleMs
            : null,
        analysisTimestampMs: Date.now(),
        timeframeMinutes: tfMinutes,
      });

      const shortTermViable = Boolean(
        opp.shortTermProfit?.meetsMinShortTermProfit ||
          (opp.shortTermReport?.opportunity.targetSelection?.selectedTargetPips !== null &&
            opp.shortTermReport?.opportunity.targetSelection?.selectedTargetPips !== undefined)
      );

      let classification = classifySniperSetupCategory({
        finalStatus: opp.finalStatus,
        action: opp.action,
        bias: opp.bias,
        htfBias: opp.htfBias,
        isTradableData: opp.dataQuality.isTradableData,
        setupQuality: Math.max(0, opp.setupQuality - negativeConstraints.penaltyPoints),
        directionalConfidence: opp.directionalConfidence,
        riskRewardRatio: opp.riskRewardRatio,
        distanceAtrMultiple: distAtr,
        activeObs: opp.ictSmcSummary.activeObs,
        activeFvgs: opp.ictSmcSummary.activeFvgs,
        inOteZone: opp.ictSmcSummary.inOteZone,
        recentSweepsCount: opp.ictSmcSummary.recentSweeps.length,
        selectedShortTermTargetPips: selectedTargetPips,
        shortTermViable,
        macroCautionActive: opp.macroContext.highImpactCautionWindow,
        mistakeWarningsCount: uniqueWarnings.length,
        tvAgrees: tvSnapshot.agreesWithDirection,
      });

      // Enforce Hard Market-Regime, Session, Cost, and Mistake Negative-Constraint Blocks
      if (classification.category !== "no_trade") {
        const hardReasons: string[] = [];
        if (regimeFilter.hardBlocked) hardReasons.push(...regimeFilter.blockReasons);
        if (negativeConstraints.hardBlock) {
          hardReasons.push("Blocked by active past-mistake negative constraint rule.");
        }
        if (hardReasons.length > 0) {
          classification = {
            category: "no_trade",
            label: "Blocked (Filter)",
            urgency: "NONE",
            reasons: hardReasons,
            recommendedAction:
              "Stand down — hard regime/session/cost or past-mistake filter blocked this setup.",
          };
        }
      }

      // 6. Decouple Math From Narrative (immutable lock hash + contradiction check)
      const effectiveStopLoss = stopBuffer.bufferedStopLoss ?? opp.stopLoss;
      const lockedMath = buildLockedMathContract({
        symbol: inst.symbol,
        timeframe: opp.timeframe,
        action: classification.category === "no_trade" ? "NO TRADE" : opp.action,
        finalStatus: classification.category === "no_trade" ? "FILTER_BLOCKED" : opp.finalStatus,
        entryLow: opp.entryLow,
        entryHigh: opp.entryHigh,
        rawStopLoss: stopBuffer.rawStopLoss,
        stopLoss: effectiveStopLoss,
        takeProfit1: opp.takeProfit1,
        takeProfit2: opp.takeProfit2,
        takeProfit3: opp.takeProfit3,
        riskRewardRatio: opp.riskRewardRatio,
        compositeScore: opp.compositeScore,
      });
      const narrativeAudit = auditNarrativeAgainstLockedMath(opp.aiReasoning, lockedMath);

      // 7. Record actionable setup for ongoing Fill-Quality Tracking (deduped 30m window)
      let trackedFillId: string | null = null;
      if (
        classification.category !== "no_trade" &&
        (opp.action === "BUY" || opp.action === "SELL")
      ) {
        const cutoff = Date.now() - 30 * 60_000;
        const dup = storeState.fillRecords.find(
          (r) =>
            r.symbol === inst.symbol &&
            r.timeframe === opp.timeframe &&
            r.action === opp.action &&
            Date.parse(r.recordedAt) >= cutoff
        );
        if (dup) {
          trackedFillId = dup.id;
        } else {
          trackedFillId = `fill_${crypto.randomBytes(4).toString("hex")}`;
          const nowIso = new Date().toISOString();
          storeState.fillRecords.unshift({
            id: trackedFillId,
            scanId,
            symbol: inst.symbol,
            timeframe: opp.timeframe,
            category: classification.category,
            action: opp.action,
            entryLow: opp.entryLow,
            entryHigh: opp.entryHigh,
            stopLoss: effectiveStopLoss,
            rawStopLoss: stopBuffer.rawStopLoss,
            takeProfit1: opp.takeProfit1,
            recordedAt: nowIso,
            updatedAt: nowIso,
            status: "pending_limit",
            lastCheckedPrice: opp.lastPrice,
            slippagePips: null,
            outcomeNote: `Awaiting fill inside ${opp.entryZoneText}.`,
          });
          storeState.fillRecords = storeState.fillRecords.slice(0, 250);
        }
      }

      const item: SniperScannerItem = {
        id: `snp_${crypto.randomBytes(4).toString("hex")}`,
        symbol: inst.symbol,
        displayLabel: inst.label,
        group: inst.group,
        timeframe: opp.timeframe,
        scannedAt: new Date().toISOString(),
        category: classification.category,
        categoryLabel: classification.label,
        urgency: classification.urgency,
        classificationReasons: classification.reasons,
        recommendedAction: classification.recommendedAction,
        action: opp.action,
        bias: opp.bias,
        htfBias: opp.htfBias,
        finalStatus: opp.finalStatus,
        directionalConfidence: opp.directionalConfidence,
        setupQuality: Math.max(0, opp.setupQuality - negativeConstraints.penaltyPoints),
        compositeScore: opp.compositeScore,
        riskRewardRatio: opp.riskRewardRatio,
        lastPrice: opp.lastPrice,
        entryZoneText: opp.entryZoneText,
        entryLow: opp.entryLow,
        entryHigh: opp.entryHigh,
        rawStopLoss: stopBuffer.rawStopLoss,
        stopLoss: effectiveStopLoss,
        takeProfit1: opp.takeProfit1,
        takeProfit2: opp.takeProfit2,
        takeProfit3: opp.takeProfit3,
        invalidationLevel: opp.invalidationLevel,
        distanceAtrMultiple: distAtr,
        distancePips: distPips,
        selectedShortTermTargetPips: selectedTargetPips,
        provider: opp.provider,
        tradingSession: regimeFilter.sessionName || opp.tradingSession,
        ictSummary: {
          trend: opp.ictSmcSummary.trend,
          latestEvent: opp.ictSmcSummary.latestEvent,
          currentZone: opp.ictSmcSummary.currentZone,
          proposedZoneLocation: opp.ictSmcSummary.proposedZoneLocation,
          inOteZone: opp.ictSmcSummary.inOteZone,
          activeObs: opp.ictSmcSummary.activeObs,
          activeFvgs: opp.ictSmcSummary.activeFvgs,
          recentSweeps: opp.ictSmcSummary.recentSweeps,
          supportingConcepts: opp.ictSmcSummary.supportingConcepts,
        },
        tradingView: tvSnapshot,
        crossVenue,
        mistakeGuardrailWarnings: uniqueWarnings,
        macroCautionActive: opp.macroContext.highImpactCautionWindow,
        macroCautionReason: opp.macroContext.cautionReason,
        aiReasoning: narrativeAudit.sanitizedNarrative,
        adminAlertDispatched: false,
        adminRecipientsCount: 0,
        chartSvgDataUrl: opp.chartSvgDataUrl,
        stopBuffer,
        regimeFilter,
        crossMarket,
        negativeConstraints,
        lockedMath,
        narrativeAudit,
        lookAheadAudit,
        trackedFillId,
        rawOpportunity: opp,
      };

      // Dispatch strictly to Executive/Senior Admin accounts ONLY (never students)
      if (dispatchAlerts && item.category !== "no_trade" && adminRecipientIds.length > 0) {
        const sentCount = dispatchAdminOnlySniperAlert({
          recipientIds: adminRecipientIds,
          item,
          scanId,
        });
        item.adminAlertDispatched = sentCount > 0;
        item.adminRecipientsCount = sentCount;
      }

      return item;
    } catch (err) {
      errors.push({
        symbol: inst.symbol,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  });

  const categoryPriority: Record<SniperSetupCategory, number> = {
    sniper_entry: 0,
    immediate_entry: 1,
    short_profit: 2,
    upcoming_entry: 3,
    no_trade: 4,
  };

  const items = rawItems
    .filter((x): x is SniperScannerItem => x !== null)
    .sort((a, b) => {
      const catDiff = categoryPriority[a.category] - categoryPriority[b.category];
      if (catDiff !== 0) return catDiff;
      return b.compositeScore - a.compositeScore;
    });

  const counts: Record<SniperSetupCategory, number> = {
    sniper_entry: 0,
    immediate_entry: 0,
    upcoming_entry: 0,
    short_profit: 0,
    no_trade: 0,
  };
  let alertsDispatchedCount = 0;
  for (const it of items) {
    counts[it.category] += 1;
    if (it.adminAlertDispatched) alertsDispatchedCount += 1;
  }

  const run: SniperScanRun = {
    id: scanId,
    scannedAt: new Date().toISOString(),
    timeframe: tf,
    symbolsScanned: watchlist.length,
    durationMs: Date.now() - startedAt,
    triggeredById: params.actingUser.id,
    triggeredByName: params.actingUser.displayName,
    triggerSource: params.triggerSource || "manual",
    adminOnlyGuaranteed: true,
    adminRecipientCount: adminRecipientIds.length,
    alertsDispatchedCount,
    sourceHealth: {
      tradingView: tvRes.health,
      binance: binanceRes.health,
      bybit: bybitRes.health,
    },
    crossMarketAnchors: tvRes.anchors,
    fillUpdatesCount,
    counts,
    items,
    errors,
  };

  storeState.runs = [run, ...storeState.runs].slice(0, 12);
  persistStore();
  try {
    recordSniperItemsIntoVault(items);
    // Run HTF anchors + external flow + news blackout + real AI Devil's Advocate on top 3 only
    await Promise.race([
      enrichTopVaultSignalsWithAiAndFlow(3),
      new Promise((resolve) => setTimeout(resolve, 12_000)),
    ]);
  } catch {
    // non-fatal vault sync
  }
  return run;
}

export function getSniperScannerOverview(actingUser: UserProfile) {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureStoreLoaded();
  const memories = (() => {
    try {
      return runWithUserContext(actingUser.id, () => listMemories());
    } catch {
      return [] as TradingMemory[];
    }
  })();

  const journalEntries = (() => {
    try {
      return runWithUserContext(actingUser.id, () => listJournalEntries());
    } catch {
      return [];
    }
  })();

  const wins = journalEntries.filter((e) => e.outcome === "WON").length;
  const losses = journalEntries.filter((e) => e.outcome === "LOST").length;
  const breakevens = journalEntries.filter((e) => e.outcome === "BREAKEVEN").length;

  const sampleGate: EmpiricalSampleGateResult = computeEmpiricalSampleGate({
    wins,
    losses,
    breakevens,
  });
  const fillQualitySummary: FillQualitySummary = summarizeFillQualityMetrics(
    storeState.fillRecords
  );

  return {
    watchlist: DEFAULT_SNIPER_WATCHLIST,
    latestRun: storeState.runs[0] ?? null,
    recentRuns: storeState.runs.map((r) => ({
      id: r.id,
      scannedAt: r.scannedAt,
      timeframe: r.timeframe,
      symbolsScanned: r.symbolsScanned,
      durationMs: r.durationMs,
      triggerSource: r.triggerSource || "manual",
      counts: r.counts,
      alertsDispatchedCount: r.alertsDispatchedCount,
      adminRecipientCount: r.adminRecipientCount,
      triggeredByName: r.triggeredByName,
      sourceHealth: r.sourceHealth,
    })),
    latestOnlineBriefs: storeState.latestOnlineBriefs,
    crossMarketAnchors: storeState.latestCrossMarketAnchors,
    fillQualitySummary,
    recentFillRecords: storeState.fillRecords.slice(0, 30),
    sampleGate,
    structuredMistakeTags: STRUCTURED_MISTAKE_TAGS,
    autoScanConfig: storeState.autoScanConfig,
    memoryCounts: {
      total: memories.length,
      mistakes: memories.filter((m) => m.category === "mistake_lesson").length,
      winners: memories.filter((m) => m.category === "winning_pattern").length,
      insights: memories.filter((m) => m.category === "market_insight").length,
    },
    adminOnlyRecipientsCount: resolveAdminRecipientIds(listAllUsersSanitized()).length,
  };
}

export function updateSniperAutoScanConfig(
  actingUser: UserProfile,
  patch: Partial<{
    enabled: boolean;
    intervalMinutes: number;
    timeframe: string;
    symbols: string[];
    dispatchAdminAlerts: boolean;
    includeAiReasoning: boolean;
  }>
): SniperAutoScanConfig {
  if (!isExecutiveAdminRole(actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureStoreLoaded();

  const nextEnabled =
    typeof patch.enabled === "boolean" ? patch.enabled : storeState.autoScanConfig.enabled;
  const nextInterval =
    patch.intervalMinutes !== undefined
      ? clampIntervalMinutes(patch.intervalMinutes)
      : storeState.autoScanConfig.intervalMinutes;
  const nextSymbols =
    Array.isArray(patch.symbols) && patch.symbols.length > 0
      ? Array.from(
          new Set(
            patch.symbols
              .map((s) => String(s || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
              .filter(Boolean)
          )
        ).slice(0, 20)
      : storeState.autoScanConfig.symbols;

  storeState.autoScanConfig = {
    ...storeState.autoScanConfig,
    enabled: nextEnabled,
    intervalMinutes: nextInterval,
    timeframe:
      typeof patch.timeframe === "string"
        ? normalizeTimeframe(patch.timeframe)
        : storeState.autoScanConfig.timeframe,
    symbols: nextSymbols,
    dispatchAdminAlerts:
      typeof patch.dispatchAdminAlerts === "boolean"
        ? patch.dispatchAdminAlerts
        : storeState.autoScanConfig.dispatchAdminAlerts,
    includeAiReasoning:
      typeof patch.includeAiReasoning === "boolean"
        ? patch.includeAiReasoning
        : storeState.autoScanConfig.includeAiReasoning,
    ownerAdminId: actingUser.id,
    nextAutoRunAt: nextEnabled
      ? new Date(Date.now() + nextInterval * 60_000).toISOString()
      : null,
    lastAutoRunError: nextEnabled ? null : storeState.autoScanConfig.lastAutoRunError,
  };
  persistStore();
  return storeState.autoScanConfig;
}

export function markFillRecordStatus(params: {
  actingUser: UserProfile;
  recordId: string;
  status: FillQualityStatus;
  slippagePips?: number | null;
  note?: string;
}): { record: TrackedFillRecord; summary: FillQualitySummary } {
  if (!isExecutiveAdminRole(params.actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureStoreLoaded();
  const allowed: FillQualityStatus[] = [
    "pending_limit",
    "filled",
    "missed_ran_away",
    "invalidated_before_fill",
    "adverse_slippage",
  ];
  if (!allowed.includes(params.status)) {
    throw new Error("Invalid fill quality status.");
  }
  const rec = storeState.fillRecords.find((r) => r.id === params.recordId);
  if (!rec) {
    throw new Error("Tracked fill record not found.");
  }
  rec.status = params.status;
  rec.updatedAt = new Date().toISOString();
  if (typeof params.slippagePips === "number" && Number.isFinite(params.slippagePips)) {
    rec.slippagePips = Number(params.slippagePips.toFixed(2));
  }
  if (typeof params.note === "string" && params.note.trim()) {
    rec.outcomeNote = params.note.trim().slice(0, 240);
  }
  persistStore();
  return {
    record: rec,
    summary: summarizeFillQualityMetrics(storeState.fillRecords),
  };
}

export async function runDueAdminSniperAutoScan(): Promise<{
  ran: boolean;
  scanId?: string;
  reason?: string;
  alertsDispatched?: number;
}> {
  ensureStoreLoaded();
  const cfg = storeState.autoScanConfig;
  if (!cfg.enabled) return { ran: false, reason: "disabled" };
  if (autoScanInFlight) return { ran: false, reason: "already_running" };

  const intervalMs = clampIntervalMinutes(cfg.intervalMinutes) * 60_000;
  const lastMs = cfg.lastAutoRunAt ? Date.parse(cfg.lastAutoRunAt) : 0;
  if (lastMs > 0 && Date.now() - lastMs < intervalMs - 5_000) {
    return { ran: false, reason: "not_due_yet" };
  }

  const allUsers = listAllUsersSanitized();
  const owner =
    allUsers.find((u) => u.id === cfg.ownerAdminId && !u.isBanned && isExecutiveAdminRole(u.role)) ||
    allUsers.find((u) => !u.isBanned && isExecutiveAdminRole(u.role));

  if (!owner) {
    return { ran: false, reason: "no_active_admin" };
  }

  autoScanInFlight = true;
  cfg.lastAutoRunStatus = "running";
  persistStore();

  try {
    const run = await runAdminSniperScan({
      actingUser: owner,
      symbols: cfg.symbols,
      timeframe: cfg.timeframe,
      dispatchAdminAlerts: cfg.dispatchAdminAlerts,
      includeAiReasoning: cfg.includeAiReasoning,
      triggerSource: "auto",
    });
    const now = Date.now();
    cfg.lastAutoRunAt = new Date(now).toISOString();
    cfg.nextAutoRunAt = new Date(now + intervalMs).toISOString();
    cfg.lastAutoRunStatus = "ok";
    cfg.lastAutoRunError = null;
    cfg.totalAutoRuns += 1;
    persistStore();
    return { ran: true, scanId: run.id, alertsDispatched: run.alertsDispatchedCount };
  } catch (err) {
    cfg.lastAutoRunAt = new Date().toISOString();
    cfg.nextAutoRunAt = new Date(Date.now() + intervalMs).toISOString();
    cfg.lastAutoRunStatus = "error";
    cfg.lastAutoRunError = err instanceof Error ? err.message : String(err);
    persistStore();
    return { ran: false, reason: cfg.lastAutoRunError };
  } finally {
    autoScanInFlight = false;
  }
}

export async function runOnlineResearchForSymbol(params: {
  actingUser: UserProfile;
  symbol: string;
  timeframe?: string;
}): Promise<OnlineMacroResearchResult> {
  if (!isExecutiveAdminRole(params.actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  ensureStoreLoaded();
  const symbol = String(params.symbol || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!symbol) throw new Error("Instrument symbol is required.");

  const memories = (() => {
    try {
      return runWithUserContext(params.actingUser.id, () => listMemories());
    } catch {
      return [] as TradingMemory[];
    }
  })();
  const guardrails = formatMistakeGuardrailsForPrompt(memories, symbol);

  const hasGemini = isProviderConfigured("gemini");
  const hasAny = (["gemini", "openrouter", "groq", "openai", "xai", "anthropic"] as const).some(
    (p) => isProviderConfigured(p)
  );

  if (!hasAny) {
    throw new Error("Configure an AI provider key to run live online macro research.");
  }

  const res = await runProviderChatWithTools({
    systemInstruction:
      "You are a 20+ year institutional macro & multi-asset trading strategist. Research live news, central bank policy, bond yields, liquidity catalysts, and positioning risks objectively. Never promise profits or invent price quotes. Return concise, structured bullet insights suitable for a senior trading desk.",
    userPrompt: `Conduct a current online macro & institutional catalyst brief for ${symbol} (${(params.timeframe || "15m").toUpperCase()} active desk review).
Cover:
1. Key bullish & bearish macro drivers right now (central banks, yields, DXY, commodities/energy, ETF/flows).
2. Upcoming high-impact risk events within the next 48 hours.
3. One practical institutional execution takeaway (e.g., wait for post-release sweep, respect yield divergence, fade/follow trend).
${guardrails ? `\nDesk past lessons & mistakes to respect:\n${guardrails}` : ""}`,
    declarations: [],
    allowGoogleSearch: hasGemini,
    executeTool: async () => ({}),
  });

  const lines = res.text
    .split("\n")
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter((l) => l.length > 18);

  const brief: OnlineMacroResearchResult = {
    symbol,
    generatedAt: new Date().toISOString(),
    usedWebSearch: hasGemini && res.sources.length > 0,
    providerLabel: res.providerMeta.providerLabel,
    summary: res.text.trim().slice(0, 1400),
    keyDrivers: lines.slice(0, 3),
    riskEvents: lines.filter((l) => /(cpi|nfp|fomc|fed|ecb|boe|yield|rate|auction|payroll|inflation|opec|eia)/i.test(l)).slice(0, 3),
    institutionalTakeaway:
      lines.find((l) => /(takeaway|execution|wait|avoid|watch|invalid|risk|sweep)/i.test(l)) ||
      lines[lines.length - 1] ||
      "Wait for post-catalyst structure confirmation before committing capital.",
    sources: res.sources.slice(0, 6),
  };

  storeState.latestOnlineBriefs[symbol] = brief;
  persistStore();
  return brief;
}

export function saveLearnedLessonForAdmin(params: {
  actingUser: UserProfile;
  symbol: string;
  timeframe?: string;
  category: MemoryCategory;
  title: string;
  lesson: string;
  mistakeTag?: string;
  importance?: number;
}): TradingMemory {
  if (!isExecutiveAdminRole(params.actingUser.role)) {
    throw new Error("Executive/Senior Admin access required.");
  }
  const rawSym = String(params.symbol || "GLOBAL").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const symbol = !rawSym || rawSym === "GLOBAL" ? "GLOBAL" : rawSym;
  const title = String(params.title || "").trim().slice(0, 120);
  const lesson = String(params.lesson || "").trim().slice(0, 600);
  if (!title || !lesson) {
    throw new Error("Both title and lesson text are required.");
  }
  const safeCategory: MemoryCategory = (
    ["mistake_lesson", "winning_pattern", "market_insight", "user_preference"] as const
  ).includes(params.category)
    ? params.category
    : "mistake_lesson";

  return runWithUserContext(params.actingUser.id, () =>
    addMemory({
      category: safeCategory,
      symbol,
      timeframe: String(params.timeframe || "15m").toLowerCase(),
      title,
      lesson,
      mistakeTag: params.mistakeTag
        ? normalizeStructuredMistakeTag(params.mistakeTag) ||
          String(params.mistakeTag).trim().toLowerCase().replace(/[^a-z0-9_]/g, "_")
        : undefined,
      sourceType: "manual",
      importance: Math.min(5, Math.max(1, Math.round(params.importance ?? 4))),
    })
  );
}
