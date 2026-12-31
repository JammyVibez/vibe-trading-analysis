import crypto from "node:crypto";
import type { IctAnalysisReport, IctDrawing } from "./ictEngine.js";
import type { LiveMicrostructureSnapshot, OHLCVBar } from "./marketData.js";
import type {
  EnhancedIctSmcContext,
  MarketConditionVerdict,
  MarketIntelligenceSnapshot,
  ScalpingEntryModelId,
  SetupQualityBreakdown,
  TimeframePresetId,
} from "./scalpingEngineV2.js";

export const SCALPING_TIMEFRAMES = [
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "1h",
  "4h",
  "1d",
] as const;

export type ScalpingTimeframe = (typeof SCALPING_TIMEFRAMES)[number];

export type ScalpingSignalStatus =
  | "Setup identified"
  | "Setup confirmed"
  | "Waiting for retracement"
  | "Entry zone reached"
  | "Entry triggered"
  | "Active"
  | "TP reached"
  | "SL reached"
  | "Invalidated"
  | "Expired"
  // Legacy persisted statuses retained for backward compatibility
  | "Monitoring"
  | "Waiting for confirmation"
  | "Waiting for entry"
  | "Analysing";

export type SpreadExecutionPolicy = "block_when_unavailable" | "allow_with_warning";

export type EntryValidationState =
  | "not_confirmed"
  | "setup_identified"
  | "setup_confirmed"
  | "waiting_for_retracement"
  | "entry_zone_reached"
  | "entry_triggered"
  | "missed_entry"
  | "invalidated"
  | "expired";

export type ScalpingSpreadStatus = "ok" | "wide" | "unavailable";

export interface EntryValidationResult {
  state: EntryValidationState;
  label: string;
  orderType: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | "NONE";
  distanceToZonePrice: number | null;
  distanceToZonePct: number | null;
  spreadStatus: ScalpingSpreadStatus;
  spreadLabel: string;
  spreadAllowsExecution: boolean;
  executable: boolean;
  missedEntry: boolean;
  detail: string;
}

export const PENDING_SIGNAL_STATUSES: ReadonlySet<ScalpingSignalStatus> = new Set([
  "Setup identified",
  "Setup confirmed",
  "Waiting for retracement",
  "Entry zone reached",
  "Monitoring",
  "Waiting for confirmation",
  "Waiting for entry",
  "Analysing",
]);

export function isPendingSignalStatus(status: ScalpingSignalStatus): boolean {
  return PENDING_SIGNAL_STATUSES.has(status);
}

export function isTriggeredOrActiveStatus(status: ScalpingSignalStatus): boolean {
  return status === "Entry triggered" || status === "Active";
}

export type ScalpingBias = "Bullish" | "Bearish" | "Neutral";

export interface ScalpingTimeframeSnapshot {
  timeframe: ScalpingTimeframe;
  role: "bias" | "structure" | "entry";
  available: boolean;
  bias: ScalpingBias;
  trend: string;
  latestEvent: string;
  rsi14: number | null;
  momentumLabel: "Bullish" | "Bearish" | "Neutral";
  lastClose: number | null;
  lastBarTime: string | null;
  provider: string | null;
  error?: string;
}

export interface ScalpingStepCheck {
  step: number;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ScalpingIctDetections {
  liquiditySweeps: Array<{ direction: "bullish" | "bearish"; poolKind: string; level: number; date: string; reason: string }>;
  buySideLiquidity: Array<{ kind: string; price: number; swept: boolean }>;
  sellSideLiquidity: Array<{ kind: string; price: number; swept: boolean }>;
  equalHighs: Array<{ price: number; swept: boolean }>;
  equalLows: Array<{ price: number; swept: boolean }>;
  bosEvents: Array<{ direction: "bullish" | "bearish"; level: number; date: string; hasDisplacement: boolean }>;
  chochEvents: Array<{ direction: "bullish" | "bearish"; level: number; date: string; hasDisplacement: boolean }>;
  orderBlocks: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean; reason: string }>;
  fvgs: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean }>;
  ifvgs: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean }>;
  displacements: Array<{ direction: "bullish" | "bearish"; atrMultiple: number; bodyRatio: number; date: string }>;
  premiumDiscount: {
    zone: "Premium" | "Discount" | "Equilibrium";
    rangeHigh: number;
    rangeLow: number;
    equilibrium: number;
    inOteZone: boolean;
  };
  supportLevels: number[];
  resistanceLevels: number[];
  momentum: {
    rsi14: number | null;
    label: "Bullish" | "Bearish" | "Neutral";
    emaFastVsSlow: string;
    atr14: number;
  };
}

export interface ScalpingSignalRecord {
  id: string;
  dedupeKey: string;
  symbol: string;
  direction: "BUY" | "SELL";
  timeframe: ScalpingTimeframe;
  entryPrice: number;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  takeProfit: number;
  takeProfit2: number | null;
  invalidationLevel: number;
  riskRewardRatio: number;
  spreadAdjustedRR?: number | null;
  expectedDurationLabel?: string;
  invalidationText?: string;
  setupName: string;
  entryModel?: ScalpingEntryModelId;
  entryModelLabel?: string;
  marketBias: ScalpingBias;
  htfBias: ScalpingBias;
  counterTrend?: boolean;
  riskLevel?: "Standard" | "Elevated";
  marketRegimeLabel?: string;
  marketConditionVerdict?: string;
  technicalExplanation: string;
  confidenceScore: number;
  calibratedProbabilityPct?: number | null;
  calibratedSampleSize?: number;
  spreadBps: number | null;
  spreadStatus?: ScalpingSpreadStatus;
  spreadLabel?: string;
  status: ScalpingSignalStatus;
  entryValidationState?: EntryValidationState;
  entryStatusLabel?: string;
  orderType?: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | null;
  currentLivePrice?: number | null;
  distanceToZonePrice?: number | null;
  distanceToZonePct?: number | null;
  missedEntry?: boolean;
  triggeredPrice?: number | null;
  setupConfirmedAt?: string | null;
  entryZoneReachedAt?: string | null;
  lastCheckedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  triggeredAt: string | null;
  closedAt: string | null;
  closePrice: number | null;
  outcomeReason: string | null;
  realizedRMultiple: number | null;
  durationMinutes: number | null;
  provider: string;
  publishedToPremium?: boolean;
  dataTrace?: {
    provider: string;
    candleCount: number;
    latestBarTime: string | null;
    snapshotAt: string;
  };
  checklist: ScalpingStepCheck[];
}

export interface ScalpingConfig {
  enabled: boolean;
  instruments: string[];
  defaultTimeframe: ScalpingTimeframe;
  timeframePreset?: TimeframePresetId;
  minRiskReward: number;
  minConfidence: number;
  maxSpreadBps: number;
  /** Reject setups whose stop is further than this many ATR — those are swing trades, not scalps. */
  maxRiskAtr?: number;
  /** Publish signals only when the engine's own backtest on this instrument shows positive expectancy. */
  requirePositiveEdge?: boolean;
  spreadPolicy?: SpreadExecutionPolicy;
  autoExpireMinutes: number;
  notificationsEnabled: boolean;
  autoPublishToPremium?: boolean;
}

export interface ScalpingPerformanceStats {
  totalSignals: number;
  confirmedOutcomes: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  averageRiskReward: number | null;
  profitFactor: number | null;
  expectancyR?: number;
  maxDrawdownR?: number;
  averageDurationMinutes: number | null;
  activeCount: number;
  pendingCount: number;
  invalidatedCount: number;
  expiredCount: number;
  netRMultiple: number;
}

export interface ScalpingAnalysisResult {
  symbol: string;
  timeframe: ScalpingTimeframe;
  dataAvailable: boolean;
  dataUnavailableReason: string | null;
  provider: string;
  connectionState: "connected_ws" | "polling_rest" | "reconnecting" | "delayed" | "unavailable";
  lastUpdatedAt: string;
  currentPrice: number | null;
  bidPrice: number | null;
  askPrice: number | null;
  spreadPrice: number | null;
  spreadBps: number | null;
  marketBias: ScalpingBias;
  htfBias: ScalpingBias;
  biasScore: number;
  biasSummary: string;
  timeframeStack: ScalpingTimeframeSnapshot[];
  detections: ScalpingIctDetections | null;
  marketIntel?: MarketIntelligenceSnapshot | null;
  enhancedSmc?: EnhancedIctSmcContext | null;
  marketConditions?: MarketConditionVerdict | null;
  qualityBreakdown?: SetupQualityBreakdown | null;
  dataTrace?: {
    provider: string;
    candleCount: number;
    latestBarTime: string | null;
    snapshotAt: string;
  } | null;
  setupCandidate: {
    ready: boolean;
    setupConfirmed: boolean;
    entryTriggered: boolean;
    direction: "BUY" | "SELL" | "NO TRADE";
    candidateDirection?: "BUY" | "SELL" | null;
    entryValidationState: EntryValidationState;
    entryStatusLabel: string;
    orderType: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | "NONE";
    distanceToZonePrice: number | null;
    distanceToZonePct: number | null;
    spreadStatus: ScalpingSpreadStatus;
    spreadLabel: string;
    missedEntry: boolean;
    currentPriceAtEval: number | null;
    triggeredPrice: number | null;
    triggeredAt: string | null;
    setupName: string;
    entryModel?: ScalpingEntryModelId;
    entryModelLabel?: string;
    counterTrend?: boolean;
    riskLevel?: "Standard" | "Elevated";
    spreadAdjustedRR?: number | null;
    expectedDurationLabel?: string;
    invalidationText?: string;
    confidenceScore: number;
    calibratedProbabilityPct?: number | null;
    calibratedSampleSize?: number;
    /** Self-measured performance of this engine on this instrument; signals are withheld when negative. */
    edgeAssessment?: {
      validated: boolean;
      trades: number;
      expectancyR: number;
      winRatePct: number | null;
      reason: string;
      evaluatedAt: string;
    } | null;
    entryPrice: number | null;
    entryLow: number | null;
    entryHigh: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    takeProfit2: number | null;
    invalidationLevel: number | null;
    riskRewardRatio: number | null;
    explanation: string;
    missingConditions: string[];
    checklist: ScalpingStepCheck[];
    dedupeKey: string | null;
  };
  bars: OHLCVBar[];
  drawings: IctDrawing[];
}

export const DEFAULT_SCALPING_CONFIG: ScalpingConfig = {
  enabled: false,
  instruments: ["BTC-USDT", "ETH-USDT", "SOL-USDT", "XAUUSD", "EURUSD", "GBPUSD", "USDJPY"],
  defaultTimeframe: "5m",
  timeframePreset: "precision_scalp",
  minRiskReward: 2.0,
  minConfidence: 70,
  maxSpreadBps: 18,
  maxRiskAtr: 1.8,
  requirePositiveEdge: true,
  spreadPolicy: "block_when_unavailable",
  autoExpireMinutes: 90,
  notificationsEnabled: true,
  autoPublishToPremium: true,
};

function roundPrice(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const abs = Math.abs(val);
  if (abs >= 1000) return Number(val.toFixed(2));
  if (abs >= 10) return Number(val.toFixed(3));
  if (abs >= 1) return Number(val.toFixed(4));
  return Number(val.toFixed(5));
}

export function isScalpingTimeframe(tf: string): tf is ScalpingTimeframe {
  return (SCALPING_TIMEFRAMES as readonly string[]).includes(tf.toLowerCase());
}

export function normalizeScalpingTimeframe(raw?: string | null): ScalpingTimeframe {
  const s = (raw || "5m").trim().toLowerCase();
  if (s === "1m" || s === "m1" || s === "1min") return "1m";
  if (s === "3m" || s === "m3" || s === "3min") return "3m";
  if (s === "5m" || s === "m5" || s === "5min") return "5m";
  if (s === "15m" || s === "m15" || s === "15min") return "15m";
  if (s === "30m" || s === "m30" || s === "30min") return "30m";
  if (s === "1h" || s === "h1" || s === "60m") return "1h";
  if (s === "4h" || s === "h4" || s === "240m") return "4h";
  if (s === "1d" || s === "d1" || s === "daily" || s === "1day") return "1d";
  return "5m";
}

export function timeframeRoleOf(tf: ScalpingTimeframe): "bias" | "structure" | "entry" {
  if (tf === "1d" || tf === "4h" || tf === "1h") return "bias";
  if (tf === "30m" || tf === "15m") return "structure";
  return "entry";
}

/**
 * Candle extremes only describe price action that happened *after* the bar opened. Judging a setup
 * against a bar that opened before the setup existed stops it out on a low that printed before the
 * entry zone was ever drawn, so extremes from pre-existing bars are discarded in favour of live price.
 */
export function candleExtremesSince(params: {
  price: number;
  candleHigh?: number | null;
  candleLow?: number | null;
  candleStartMs?: number | null;
  referenceMs?: number | null;
}): { high: number; low: number } {
  const { price } = params;
  const hasHigh = typeof params.candleHigh === "number" && Number.isFinite(params.candleHigh);
  const hasLow = typeof params.candleLow === "number" && Number.isFinite(params.candleLow);
  const hasTimes =
    typeof params.candleStartMs === "number" &&
    Number.isFinite(params.candleStartMs) &&
    typeof params.referenceMs === "number" &&
    Number.isFinite(params.referenceMs);
  if (hasTimes && (params.candleStartMs as number) < (params.referenceMs as number)) {
    return { high: price, low: price };
  }
  return {
    high: Math.max(price, hasHigh ? (params.candleHigh as number) : price),
    low: Math.min(price, hasLow ? (params.candleLow as number) : price),
  };
}

/**
 * Higher-timeframe weighted directional bias for scalping across 1m..1d.
 * 1d, 4h and 1h carry the highest weight; 30m and 15m confirm structural alignment.
 */
export function computeMultiTimeframeBias(snapshots: ScalpingTimeframeSnapshot[]): {
  htfBias: ScalpingBias;
  overallBias: ScalpingBias;
  score: number;
  summary: string;
} {
  const weights: Record<ScalpingTimeframe, number> = {
    "1d": 28,
    "4h": 26,
    "1h": 20,
    "30m": 12,
    "15m": 8,
    "5m": 3,
    "3m": 2,
    "1m": 1,
  };

  let weightedSum = 0;
  let totalWeight = 0;
  let htfSum = 0;
  let htfWeight = 0;
  const availableCount = snapshots.filter((s) => s.available).length;

  for (const s of snapshots) {
    if (!s.available) continue;
    const w = weights[s.timeframe] ?? 1;
    const val = s.bias === "Bullish" ? 1 : s.bias === "Bearish" ? -1 : 0;
    weightedSum += val * w;
    totalWeight += w;
    if (s.timeframe === "1d" || s.timeframe === "4h" || s.timeframe === "1h" || s.timeframe === "30m") {
      htfSum += val * w;
      htfWeight += w;
    }
  }

  if (totalWeight === 0) {
    return {
      htfBias: "Neutral",
      overallBias: "Neutral",
      score: 0,
      summary: "Insufficient timeframe data to establish a directional bias.",
    };
  }

  const normalized = weightedSum / totalWeight;
  const htfNorm = htfWeight > 0 ? htfSum / htfWeight : normalized;
  const score = Math.round(normalized * 100);

  const hasTrueHtf = snapshots.some(
    (s) => s.available && (s.timeframe === "1d" || s.timeframe === "4h" || s.timeframe === "1h")
  );
  const htfBias: ScalpingBias =
    hasTrueHtf && htfNorm >= 0.25
      ? "Bullish"
      : hasTrueHtf && htfNorm <= -0.25
        ? "Bearish"
        : !hasTrueHtf && htfNorm >= 0.5
          ? "Bullish"
          : !hasTrueHtf && htfNorm <= -0.5
            ? "Bearish"
            : "Neutral";
  const overallBias: ScalpingBias =
    normalized >= 0.22 ? "Bullish" : normalized <= -0.22 ? "Bearish" : "Neutral";

  const bullList = snapshots.filter((s) => s.available && s.bias === "Bullish").map((s) => s.timeframe);
  const bearList = snapshots.filter((s) => s.available && s.bias === "Bearish").map((s) => s.timeframe);
  const htfCaveat = !hasTrueHtf ? " (1H/4H unavailable — provisional bias)" : "";

  const summary =
    overallBias === "Bullish"
      ? `HTF bias Bullish (${score > 0 ? `+${score}` : score})${htfCaveat}. ${bullList.length}/${availableCount} timeframes bullish (${bullList.join(", ") || "none"}). Look for SSL sweeps + bullish displacement on lower timeframes.`
      : overallBias === "Bearish"
        ? `HTF bias Bearish (${score})${htfCaveat}. ${bearList.length}/${availableCount} timeframes bearish (${bearList.join(", ") || "none"}). Look for BSL sweeps + bearish displacement on lower timeframes.`
        : `Mixed timeframe structure (${bullList.length} bullish, ${bearList.length} bearish of ${availableCount} available)${htfCaveat}. Wait for HTF clarity before forcing a scalp.`;

  return { htfBias, overallBias, score, summary };
}

export function extractScalpingDetections(report: IctAnalysisReport): ScalpingIctDetections {
  const bslPools = report.liquidity.pools.filter((p) => p.side === "buy_side");
  const sslPools = report.liquidity.pools.filter((p) => p.side === "sell_side");
  const eqh = report.liquidity.pools.filter((p) => p.kind === "EQH");
  const eql = report.liquidity.pools.filter((p) => p.kind === "EQL");

  const smcEqh = (report.smcAnalysis?.liquidityLevels ?? []).filter((l) => l.kind === "EQH");
  const smcEql = (report.smcAnalysis?.liquidityLevels ?? []).filter((l) => l.kind === "EQL");

  const equalHighs = [
    ...eqh.map((e) => ({ price: e.price, swept: e.swept })),
    ...smcEqh.map((e) => ({ price: e.price, swept: e.swept })),
  ].slice(-6);

  const equalLows = [
    ...eql.map((e) => ({ price: e.price, swept: e.swept })),
    ...smcEql.map((e) => ({ price: e.price, swept: e.swept })),
  ].slice(-6);

  const bosEvents = report.marketStructure.events
    .filter((e) => e.kind === "BOS")
    .slice(-6)
    .map((e) => ({
      direction: e.direction,
      level: e.brokenPrice,
      date: e.date,
      hasDisplacement: e.hasDisplacement,
    }));

  const chochEvents = report.marketStructure.events
    .filter((e) => e.kind === "CHOCH" || e.kind === "MSS")
    .slice(-6)
    .map((e) => ({
      direction: e.direction,
      level: e.brokenPrice,
      date: e.date,
      hasDisplacement: e.hasDisplacement,
    }));

  const supportLevels: number[] = [];
  const resistanceLevels: number[] = [];
  for (const d of report.drawings) {
    if (d.category === "support_resistance" && typeof d.price === "number" && Number.isFinite(d.price)) {
      if (d.price <= report.lastPrice) supportLevels.push(roundPrice(d.price));
      else resistanceLevels.push(roundPrice(d.price));
    }
  }
  if (report.liquidity.pdl) supportLevels.push(roundPrice(report.liquidity.pdl));
  if (report.liquidity.pdh) resistanceLevels.push(roundPrice(report.liquidity.pdh));

  const rsi = report.quant?.indicators?.rsi14 ?? null;
  const ema20 = report.quant?.indicators?.ema20 ?? null;
  const ema50 = report.quant?.indicators?.ema50 ?? null;
  const momLabel: "Bullish" | "Bearish" | "Neutral" =
    rsi !== null && ema20 !== null && ema50 !== null
      ? rsi >= 54 && ema20 >= ema50
        ? "Bullish"
        : rsi <= 46 && ema20 <= ema50
          ? "Bearish"
          : "Neutral"
      : report.quant?.quantBias ?? "Neutral";

  return {
    liquiditySweeps: report.liquidity.sweeps.slice(-6).map((s) => ({
      direction: s.direction,
      poolKind: s.poolKind,
      level: s.sweptLevel,
      date: s.date,
      reason: s.reason,
    })),
    buySideLiquidity: bslPools.slice(-6).map((p) => ({ kind: p.kind, price: p.price, swept: p.swept })),
    sellSideLiquidity: sslPools.slice(-6).map((p) => ({ kind: p.kind, price: p.price, swept: p.swept })),
    equalHighs,
    equalLows,
    bosEvents,
    chochEvents,
    orderBlocks: report.institutionalZones.orderBlocks.slice(-6).map((ob) => ({
      direction: ob.direction,
      low: ob.low,
      high: ob.high,
      mitigated: ob.mitigated,
      reason: ob.reason,
    })),
    fvgs: report.imbalances.fvgs.slice(-8).map((f) => ({
      direction: f.direction,
      low: f.low,
      high: f.high,
      mitigated: f.mitigated,
    })),
    ifvgs: report.imbalances.ifvgs.slice(-6).map((f) => ({
      direction: f.direction,
      low: f.low,
      high: f.high,
      mitigated: f.mitigated,
    })),
    displacements: report.imbalances.displacements.slice(-6).map((d) => ({
      direction: d.direction,
      atrMultiple: d.atrMultiple,
      bodyRatio: d.bodyRatio,
      date: d.date,
    })),
    premiumDiscount: {
      zone: report.premiumDiscount.currentZone,
      rangeHigh: report.premiumDiscount.dealingRangeHigh,
      rangeLow: report.premiumDiscount.dealingRangeLow,
      equilibrium: report.premiumDiscount.equilibrium50,
      inOteZone: report.premiumDiscount.inOteZone,
    },
    supportLevels: Array.from(new Set(supportLevels)).sort((a, b) => b - a).slice(0, 5),
    resistanceLevels: Array.from(new Set(resistanceLevels)).sort((a, b) => a - b).slice(0, 5),
    momentum: {
      rsi14: rsi,
      label: momLabel,
      emaFastVsSlow:
        ema20 !== null && ema50 !== null
          ? ema20 > ema50
            ? `EMA20 (${roundPrice(ema20)}) > EMA50 (${roundPrice(ema50)})`
            : ema20 < ema50
              ? `EMA20 (${roundPrice(ema20)}) < EMA50 (${roundPrice(ema50)})`
              : "EMAs flat"
          : "N/A",
      atr14: roundPrice(report.atr14),
    },
  };
}

export function buildSignalDedupeKey(params: {
  symbol: string;
  timeframe: ScalpingTimeframe;
  direction: "BUY" | "SELL";
  entryPrice: number;
  structureAnchorDate?: string;
}): string {
  // Bucket entry price to 0.25% precision so slight tick drift doesn't spawn duplicate signals
  const bucketSize = Math.max(1e-8, params.entryPrice * 0.0025);
  const priceBucket = Math.round(params.entryPrice / bucketSize);
  const anchor = (params.structureAnchorDate || "na").slice(0, 13);
  const raw = `${params.symbol.toUpperCase()}|${params.timeframe}|${params.direction}|${priceBucket}|${anchor}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 18);
}

/**
 * Evaluates live spread against configured execution policy.
 * Never silently marks missing spread data as passed.
 */
/** Tight crypto books sit in fractions of a basis point; two decimals would read as zero. */
export function formatSpreadBps(bps: number): string {
  return bps < 0.1 ? bps.toFixed(3) : bps.toFixed(2);
}

export function evaluateSpreadPolicy(params: {
  spreadBps: number | null;
  maxSpreadBps: number;
  spreadPolicy?: SpreadExecutionPolicy;
}): {
  spreadStatus: ScalpingSpreadStatus;
  spreadLabel: string;
  allowsExecution: boolean;
} {
  const { spreadBps, maxSpreadBps } = params;
  const policy: SpreadExecutionPolicy = params.spreadPolicy ?? "block_when_unavailable";

  if (spreadBps === null || !Number.isFinite(spreadBps)) {
    return {
      spreadStatus: "unavailable",
      spreadLabel:
        policy === "block_when_unavailable"
          ? "SPREAD DATA UNAVAILABLE — Execution blocked by policy"
          : "SPREAD DATA UNAVAILABLE — Allowed with warning by policy",
      allowsExecution: policy === "allow_with_warning",
    };
  }
  if (spreadBps > maxSpreadBps) {
    return {
      spreadStatus: "wide",
      spreadLabel: `Spread too wide (${formatSpreadBps(spreadBps)} bps > max ${maxSpreadBps} bps)`,
      allowsExecution: false,
    };
  }
  return {
    spreadStatus: "ok",
    spreadLabel: `Spread ${formatSpreadBps(spreadBps)} bps (max ${maxSpreadBps} bps)`,
    allowsExecution: true,
  };
}

/**
 * Pure directional entry validator separating setup confirmation from live entry execution.
 * Enforces BUY LIMIT (price > zone), SELL LIMIT (price < zone), zone touch, missed-entry detection,
 * structural invalidation, and spread execution policy.
 */
export function validateDirectionalEntry(params: {
  direction: "BUY" | "SELL" | null;
  setupConfirmed: boolean;
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  invalidationLevel: number | null;
  currentPrice: number | null;
  candleHigh?: number | null;
  candleLow?: number | null;
  spreadBps: number | null;
  maxSpreadBps: number;
  spreadPolicy?: SpreadExecutionPolicy;
  alreadyTriggered?: boolean;
  structureInvalidated?: boolean;
  structureInvalidationReason?: string | null;
  /** Open time (ms) of the bar supplying candleHigh/candleLow. */
  candleStartMs?: number | null;
  /** Moment (ms) the setup/trigger came into existence; earlier bars cannot judge it. */
  referenceMs?: number | null;
}): EntryValidationResult {
  const spreadCheck = evaluateSpreadPolicy({
    spreadBps: params.spreadBps,
    maxSpreadBps: params.maxSpreadBps,
    spreadPolicy: params.spreadPolicy,
  });

  if (
    !params.direction ||
    params.entryLow === null ||
    params.entryHigh === null ||
    !Number.isFinite(params.entryLow) ||
    !Number.isFinite(params.entryHigh)
  ) {
    return {
      state: "not_confirmed",
      label: "NO TRADE",
      orderType: "NONE",
      distanceToZonePrice: null,
      distanceToZonePct: null,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: spreadCheck.allowsExecution,
      executable: false,
      missedEntry: false,
      detail: "No valid directional entry zone established.",
    };
  }

  const isBuy = params.direction === "BUY";
  const zoneLow = Math.min(params.entryLow, params.entryHigh);
  const zoneHigh = Math.max(params.entryLow, params.entryHigh);
  const zoneMid = (zoneLow + zoneHigh) / 2;
  const price = params.currentPrice;

  const hasPrice = typeof price === "number" && Number.isFinite(price) && price > 0;
  const distPrice = hasPrice
    ? price > zoneHigh
      ? roundPrice(price - zoneHigh)
      : price < zoneLow
        ? roundPrice(zoneLow - price)
        : 0
    : null;
  const distPct =
    hasPrice && zoneMid > 0 && distPrice !== null
      ? Number(((distPrice / zoneMid) * 100).toFixed(3))
      : null;

  if (!params.setupConfirmed) {
    const waitingOrderType =
      hasPrice && isBuy && price > zoneHigh
        ? "BUY LIMIT"
        : hasPrice && !isBuy && price < zoneLow
          ? "SELL LIMIT"
          : "NONE";
    return {
      state: "setup_identified",
      label: `SETUP IDENTIFIED — AWAITING ${params.direction} CONFIRMATION`,
      orderType: waitingOrderType,
      distanceToZonePrice: distPrice,
      distanceToZonePct: distPct,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: spreadCheck.allowsExecution,
      executable: false,
      missedEntry: false,
      detail: "Core technical confirmations are incomplete. Monitoring setup without authorizing entry.",
    };
  }

  if (params.structureInvalidated) {
    return {
      state: "invalidated",
      label: "SETUP INVALIDATED",
      orderType: "NONE",
      distanceToZonePrice: distPrice,
      distanceToZonePct: distPct,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: spreadCheck.allowsExecution,
      executable: false,
      missedEntry: false,
      detail: params.structureInvalidationReason || "Structural conditions failed.",
    };
  }

  if (!hasPrice) {
    return {
      state: "waiting_for_retracement",
      label: `UPCOMING ${params.direction} — WAITING FOR LIVE PRICE`,
      orderType: isBuy ? "BUY LIMIT" : "SELL LIMIT",
      distanceToZonePrice: null,
      distanceToZonePct: null,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: spreadCheck.allowsExecution,
      executable: false,
      missedEntry: false,
      detail: "Live price unavailable; cannot confirm entry zone reach.",
    };
  }

  const { high, low } = candleExtremesSince({
    price,
    candleHigh: params.candleHigh,
    candleLow: params.candleLow,
    candleStartMs: params.candleStartMs,
    referenceMs: params.referenceMs,
  });

  const invLevel = params.invalidationLevel ?? params.stopLoss;
  if (invLevel !== null && Number.isFinite(invLevel)) {
    const brokeInv = isBuy ? low <= invLevel : high >= invLevel;
    if (brokeInv) {
      return {
        state: "invalidated",
        label: "SETUP INVALIDATED — BREACHED STOP/INVALIDATION",
        orderType: "NONE",
        distanceToZonePrice: distPrice,
        distanceToZonePct: distPct,
        spreadStatus: spreadCheck.spreadStatus,
        spreadLabel: spreadCheck.spreadLabel,
        spreadAllowsExecution: spreadCheck.allowsExecution,
        executable: false,
        missedEntry: false,
        detail: `Live price breached invalidation level (${roundPrice(invLevel)}) before confirmed entry.`,
      };
    }
  }

  if (params.takeProfit !== null && Number.isFinite(params.takeProfit) && !params.alreadyTriggered) {
    const hitTpFirst = isBuy ? high >= params.takeProfit : low <= params.takeProfit;
    if (hitTpFirst) {
      return {
        state: "missed_entry",
        label: "MISSED ENTRY — TARGET REACHED BEFORE FILL",
        orderType: "NONE",
        distanceToZonePrice: distPrice,
        distanceToZonePct: distPct,
        spreadStatus: spreadCheck.spreadStatus,
        spreadLabel: spreadCheck.spreadLabel,
        spreadAllowsExecution: spreadCheck.allowsExecution,
        executable: false,
        missedEntry: true,
        detail: `Price hit target (${roundPrice(params.takeProfit)}) before entering the zone. Do not chase late entry.`,
      };
    }
  }

  const liveInsideZone = price >= zoneLow && price <= zoneHigh;
  const candlePassedPastZone =
    !params.alreadyTriggered &&
    ((isBuy && price < zoneLow) || (!isBuy && price > zoneHigh));

  // Missed entry: price already crossed through/beyond the far side of the entry zone without triggering
  if (candlePassedPastZone) {
    return {
      state: "missed_entry",
      label: "MISSED ENTRY — PASSED THROUGH ZONE",
      orderType: "NONE",
      distanceToZonePrice: distPrice,
      distanceToZonePct: distPct,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: spreadCheck.allowsExecution,
      executable: false,
      missedEntry: true,
      detail: isBuy
        ? `Live price (${roundPrice(price)}) moved below BUY entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}) without confirmed trigger — missed entry.`
        : `Live price (${roundPrice(price)}) moved above SELL entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}) without confirmed trigger — missed entry.`,
    };
  }

  // BUY LIMIT: price is still above entry zone -> WAITING FOR RETRACEMENT
  if (isBuy && price > zoneHigh) {
    const sweptThroughOnCandle = low <= zoneHigh && high >= zoneLow;
    if (!params.alreadyTriggered && sweptThroughOnCandle && low < zoneLow) {
      return {
        state: "missed_entry",
        label: "MISSED ENTRY — PASSED THROUGH ZONE",
        orderType: "NONE",
        distanceToZonePrice: distPrice,
        distanceToZonePct: distPct,
        spreadStatus: spreadCheck.spreadStatus,
        spreadLabel: spreadCheck.spreadLabel,
        spreadAllowsExecution: spreadCheck.allowsExecution,
        executable: false,
        missedEntry: true,
        detail: `Candle swept completely through BUY entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}) without confirmed trigger.`,
      };
    }
    return {
      state: "waiting_for_retracement",
      label: "UPCOMING BUY — WAITING FOR RETRACEMENT",
      orderType: "BUY LIMIT",
      distanceToZonePrice: distPrice,
      distanceToZonePct: distPct,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: spreadCheck.allowsExecution,
      executable: false,
      missedEntry: false,
      detail: `Live price (${roundPrice(price)}) is ${distPrice} (${distPct}%) above BUY entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}). Waiting for retracement.`,
    };
  }

  // SELL LIMIT: price is still below entry zone -> WAITING FOR RETRACEMENT
  if (!isBuy && price < zoneLow) {
    const sweptThroughOnCandle = high >= zoneLow && low <= zoneHigh;
    if (!params.alreadyTriggered && sweptThroughOnCandle && high > zoneHigh) {
      return {
        state: "missed_entry",
        label: "MISSED ENTRY — PASSED THROUGH ZONE",
        orderType: "NONE",
        distanceToZonePrice: distPrice,
        distanceToZonePct: distPct,
        spreadStatus: spreadCheck.spreadStatus,
        spreadLabel: spreadCheck.spreadLabel,
        spreadAllowsExecution: spreadCheck.allowsExecution,
        executable: false,
        missedEntry: true,
        detail: `Candle swept completely through SELL entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}) without confirmed trigger.`,
      };
    }
    return {
      state: "waiting_for_retracement",
      label: "UPCOMING SELL — WAITING FOR RETRACEMENT",
      orderType: "SELL LIMIT",
      distanceToZonePrice: distPrice,
      distanceToZonePct: distPct,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: spreadCheck.allowsExecution,
      executable: false,
      missedEntry: false,
      detail: `Live price (${roundPrice(price)}) is ${distPrice} (${distPct}%) below SELL entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}). Waiting for retracement.`,
    };
  }

  // Price is inside the entry zone
  if (liveInsideZone) {
    if (!spreadCheck.allowsExecution) {
      return {
        state: "entry_zone_reached",
        label:
          spreadCheck.spreadStatus === "unavailable"
            ? "ENTRY ZONE REACHED — SPREAD DATA UNAVAILABLE"
            : "ENTRY ZONE REACHED — SPREAD TOO WIDE",
        orderType: "MARKET_IN_ZONE",
        distanceToZonePrice: 0,
        distanceToZonePct: 0,
        spreadStatus: spreadCheck.spreadStatus,
        spreadLabel: spreadCheck.spreadLabel,
        spreadAllowsExecution: false,
        executable: false,
        missedEntry: false,
        detail: `Live price (${roundPrice(price)}) reached entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}), but execution is blocked: ${spreadCheck.spreadLabel}.`,
      };
    }

    return {
      state: "entry_triggered",
      label: "ENTRY TRIGGERED",
      orderType: "MARKET_IN_ZONE",
      distanceToZonePrice: 0,
      distanceToZonePct: 0,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      spreadAllowsExecution: true,
      executable: true,
      missedEntry: false,
      detail: `Live price (${roundPrice(price)}) reached ${params.direction} entry zone (${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}) with valid entry conditions (${spreadCheck.spreadLabel}).`,
    };
  }

  return {
    state: "waiting_for_retracement",
    label: `UPCOMING ${params.direction} — WAITING FOR RETRACEMENT`,
    orderType: isBuy ? "BUY LIMIT" : "SELL LIMIT",
    distanceToZonePrice: distPrice,
    distanceToZonePct: distPct,
    spreadStatus: spreadCheck.spreadStatus,
    spreadLabel: spreadCheck.spreadLabel,
    spreadAllowsExecution: spreadCheck.allowsExecution,
    executable: false,
    missedEntry: false,
    detail: `Monitoring ${params.direction} setup awaiting retracement into ${roundPrice(zoneLow)}–${roundPrice(zoneHigh)}.`,
  };
}

/**
 * Synchronizes confidenceScore across the setupCandidate badge, Step 9 checklist detail,
 * opportunity summary, and persisted signal record so every surface shows the exact same score.
 */
export function synchronizeSetupConfidence(
  candidate: ScalpingAnalysisResult["setupCandidate"],
  synchronizedScore: number,
  options?: {
    minConfidence?: number;
    blockedReason?: string | null;
  }
): ScalpingAnalysisResult["setupCandidate"] {
  const score = Math.max(0, Math.min(100, Math.round(synchronizedScore)));
  const minConf = options?.minConfidence ?? 0;
  const failsMinConfidence = minConf > 0 && score < minConf;
  const nextSetupConfirmed =
    candidate.setupConfirmed && !failsMinConfidence && !options?.blockedReason;
  const nextTriggered = nextSetupConfirmed && candidate.entryTriggered;

  const missingConditions = [...candidate.missingConditions];
  if (failsMinConfidence && !missingConditions.some((m) => m.toLowerCase().includes("confidence"))) {
    missingConditions.push(`Confidence >= ${minConf}% (currently ${score}%)`);
  }

  const passedCoreCount = candidate.checklist.filter((c) => c.step <= 8 && c.passed).length;
  const nextChecklist = candidate.checklist.map((step) => {
    if (step.step !== 9) return step;
    if (nextTriggered) {
      return {
        ...step,
        passed: true,
        detail: `ENTRY TRIGGERED (${score}% quality). All setup checks confirmed and live price reached entry zone (${candidate.entryLow}–${candidate.entryHigh}).`,
      };
    }
    if (nextSetupConfirmed) {
      return {
        ...step,
        passed: true,
        detail: `${candidate.entryStatusLabel} (${score}% quality). Setup confirmed — entry NOT yet executed.`,
      };
    }
    const reason = options?.blockedReason
      ? options.blockedReason
      : failsMinConfidence
        ? `Confidence ${score}% below minimum ${minConf}%.`
        : `${passedCoreCount}/8 core conditions met.`;
    return {
      ...step,
      passed: false,
      detail: `Blocked (${score}% quality). ${reason}`,
    };
  });

  return {
    ...candidate,
    confidenceScore: score,
    setupConfirmed: nextSetupConfirmed,
    entryTriggered: nextTriggered,
    ready: nextTriggered,
    direction: nextSetupConfirmed ? (candidate.candidateDirection ?? candidate.direction) : "NO TRADE",
    missingConditions,
    checklist: nextChecklist,
  };
}

/**
 * Evaluates the 9-step ICT/SMC scalping confluence model as an interacting sequence.
 * Strictly separates SETUP CONFIRMATION from live ENTRY EXECUTION.
 * Never marks a signal as READY/ACTIVE when price has not reached the entry zone.
 */
export function evaluateScalpingEntrySetup(params: {
  symbol: string;
  timeframe: ScalpingTimeframe;
  report: IctAnalysisReport;
  detections: ScalpingIctDetections;
  htfBias: ScalpingBias;
  overallBias: ScalpingBias;
  spreadBps: number | null;
  config: ScalpingConfig;
  nowIso?: string;
}): ScalpingAnalysisResult["setupCandidate"] {
  const { symbol, timeframe, report, detections, htfBias, overallBias, spreadBps, config } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const lastPrice = report.lastPrice;
  const atr = Math.max(report.atr14 || 0, lastPrice * 0.0005);
  const spreadPolicy: SpreadExecutionPolicy = config.spreadPolicy ?? "block_when_unavailable";
  const maxRiskAtr = config.maxRiskAtr ?? DEFAULT_SCALPING_CONFIG.maxRiskAtr ?? 1.8;
  const spreadCheck = evaluateSpreadPolicy({
    spreadBps,
    maxSpreadBps: config.maxSpreadBps,
    spreadPolicy,
  });

  // Determine candidate direction from HTF bias or aligned structure (never force Neutral)
  const dir: "BUY" | "SELL" | null =
    htfBias === "Bullish"
      ? "BUY"
      : htfBias === "Bearish"
        ? "SELL"
        : overallBias === "Bullish"
          ? "BUY"
          : overallBias === "Bearish"
            ? "SELL"
            : null;

  if (!dir) {
    const emptyChecks: ScalpingStepCheck[] = [
      {
        step: 1,
        label: "Higher-timeframe directional bias",
        passed: false,
        detail: "Higher timeframes are Neutral / conflicting. Waiting for clear Bullish or Bearish bias.",
      },
      { step: 2, label: "Liquidity sweep (SSL / BSL)", passed: false, detail: "Skipped until HTF bias aligns." },
      { step: 3, label: "Displacement move", passed: false, detail: "Skipped until liquidity sweep confirms." },
      { step: 4, label: "CHOCH / BOS confirmation", passed: false, detail: "Skipped until displacement prints." },
      { step: 5, label: "Valid FVG / IFVG or Order Block", passed: false, detail: "No directional zone selected." },
      { step: 6, label: "Retracement entry zone", passed: false, detail: "No entry zone active." },
      { step: 7, label: "SL & TP calculation", passed: false, detail: "No trade geometry generated." },
      {
        step: 8,
        label: "Spread & Risk:Reward gate",
        passed: false,
        detail: `Awaiting valid setup · ${spreadCheck.spreadLabel}.`,
      },
      { step: 9, label: "Final confluence & entry validation", passed: false, detail: "NO TRADE (0% quality) — directional bias unclear." },
    ];
    return {
      ready: false,
      setupConfirmed: false,
      entryTriggered: false,
      direction: "NO TRADE",
      candidateDirection: null,
      entryValidationState: "not_confirmed",
      entryStatusLabel: "NO TRADE",
      orderType: "NONE",
      distanceToZonePrice: null,
      distanceToZonePct: null,
      spreadStatus: spreadCheck.spreadStatus,
      spreadLabel: spreadCheck.spreadLabel,
      missedEntry: false,
      currentPriceAtEval: Number.isFinite(lastPrice) ? roundPrice(lastPrice) : null,
      triggeredPrice: null,
      triggeredAt: null,
      setupName: "No Clear HTF Bias",
      confidenceScore: 0,
      entryPrice: null,
      entryLow: null,
      entryHigh: null,
      stopLoss: null,
      takeProfit: null,
      takeProfit2: null,
      invalidationLevel: null,
      riskRewardRatio: null,
      explanation: "Higher timeframes are mixed/neutral. AI Scalping Mode will not force a setup without clear directional bias.",
      missingConditions: ["Higher-timeframe Bullish or Bearish bias"],
      checklist: emptyChecks,
      dedupeKey: null,
    };
  }

  const isBuy = dir === "BUY";
  const wantDir: "bullish" | "bearish" = isBuy ? "bullish" : "bearish";

  // Step 1: HTF bias alignment
  const step1Pass = isBuy ? htfBias === "Bullish" : htfBias === "Bearish";
  const step1Detail = step1Pass
    ? `${htfBias} higher-timeframe bias confirmed.`
    : `HTF bias is ${htfBias}; intraday leaning ${overallBias}. Require explicit HTF alignment.`;

  // Step 2: Relevant liquidity sweep (SSL sweep for BUY, BSL sweep for SELL)
  const matchingSweeps = detections.liquiditySweeps.filter((s) => s.direction === wantDir);
  const latestSweep = matchingSweeps[matchingSweeps.length - 1] ?? null;
  const step2Pass = Boolean(latestSweep);
  const step2Detail = latestSweep
    ? `${isBuy ? "Sell-side" : "Buy-side"} liquidity sweep (${latestSweep.poolKind}) at ${latestSweep.level} (${latestSweep.date}).`
    : `No recent ${isBuy ? "sell-side (SSL)" : "buy-side (BSL)"} liquidity sweep detected.`;

  // Step 3: Displacement in setup direction
  const matchingDisp = detections.displacements.filter((d) => d.direction === wantDir);
  const latestDisp = matchingDisp[matchingDisp.length - 1] ?? null;
  const step3Pass = Boolean(latestDisp && latestDisp.atrMultiple >= 1.15);
  const step3Detail = latestDisp
    ? `${isBuy ? "Bullish" : "Bearish"} displacement (${latestDisp.atrMultiple.toFixed(2)}x ATR, body ${Math.round(latestDisp.bodyRatio * 100)}%).`
    : `Waiting for strong ${wantDir} displacement candle (>= 1.15x ATR).`;

  // Step 4: CHOCH or BOS confirmation in setup direction
  const matchingChoch = detections.chochEvents.filter((e) => e.direction === wantDir);
  const matchingBos = detections.bosEvents.filter((e) => e.direction === wantDir);
  const structEvent =
    matchingChoch[matchingChoch.length - 1] ?? matchingBos[matchingBos.length - 1] ?? null;
  const structKind = matchingChoch.length > 0 ? "CHOCH" : matchingBos.length > 0 ? "BOS" : null;
  const step4Pass = Boolean(structEvent);
  const step4Detail = structEvent
    ? `${isBuy ? "Bullish" : "Bearish"} ${structKind} at ${structEvent.level} (${structEvent.date}).`
    : `No confirmed ${wantDir} CHOCH or BOS yet.`;

  // Step 5: Valid unmitigated FVG, IFVG, or Order Block in setup direction — pick NEAREST to current price
  const zoneCandidates: Array<{ kind: string; low: number; high: number; dist: number }> = [
    ...detections.fvgs
      .filter((f) => f.direction === wantDir && !f.mitigated && f.high > f.low)
      .map((f) => ({ kind: "FVG", low: f.low, high: f.high, dist: Math.abs(lastPrice - (f.low + f.high) / 2) })),
    ...detections.ifvgs
      .filter((f) => f.direction === wantDir && !f.mitigated && f.high > f.low)
      .map((f) => ({ kind: "IFVG", low: f.low, high: f.high, dist: Math.abs(lastPrice - (f.low + f.high) / 2) })),
    ...detections.orderBlocks
      .filter((o) => o.direction === wantDir && !o.mitigated && o.high > o.low)
      .map((o) => ({ kind: "Order Block", low: o.low, high: o.high, dist: Math.abs(lastPrice - (o.low + o.high) / 2) })),
  ].sort((a, b) => a.dist - b.dist);

  const chosenZone = zoneCandidates[0] ?? null;

  const step5Pass = Boolean(chosenZone && chosenZone.high > chosenZone.low);
  const step5Detail = chosenZone
    ? `Valid unmitigated ${wantDir} ${chosenZone.kind} at ${roundPrice(chosenZone.low)} – ${roundPrice(chosenZone.high)}.`
    : `No unmitigated ${wantDir} FVG, IFVG, or Order Block available.`;

  // Step 6: Retracement entry zone
  const zoneLow = chosenZone
    ? roundPrice(chosenZone.low)
    : report.setup.entryZone.low > 0
      ? roundPrice(report.setup.entryZone.low)
      : roundPrice(lastPrice - (isBuy ? atr * 0.3 : 0));
  const zoneHigh = chosenZone
    ? roundPrice(chosenZone.high)
    : report.setup.entryZone.high > 0
      ? roundPrice(report.setup.entryZone.high)
      : roundPrice(lastPrice + (isBuy ? 0 : atr * 0.3));
  const entryLow = Math.min(zoneLow, zoneHigh);
  const entryHigh = Math.max(zoneLow, zoneHigh);
  const entryPrice = roundPrice((entryLow + entryHigh) / 2);

  const distToEntry = Math.abs(lastPrice - entryPrice);
  const maxChaseDist = atr * 2.4;
  const pdAligned =
    (isBuy && detections.premiumDiscount.zone !== "Premium") ||
    (!isBuy && detections.premiumDiscount.zone !== "Discount");
  const step6Pass = Boolean(chosenZone && distToEntry <= maxChaseDist && pdAligned);
  const step6Detail = !chosenZone
    ? "No retracement zone found."
    : !pdAligned
      ? `Price sits in ${detections.premiumDiscount.zone} — unfavorable for a ${dir} entry.`
      : distToEntry > maxChaseDist
        ? `Entry ${entryPrice} is ${(distToEntry / atr).toFixed(1)}x ATR away (too extended to chase).`
        : `Retracement entry at ${entryPrice} (${entryLow}–${entryHigh}) vs live ${roundPrice(lastPrice)} in ${detections.premiumDiscount.zone} zone.`;

  // Step 7: SL & TP calculation
  const rawBuffer = Math.max(atr * 0.35, entryPrice * 0.0006);
  const stopLoss = isBuy
    ? roundPrice(Math.min(entryLow - rawBuffer, latestSweep ? latestSweep.level - atr * 0.15 : entryLow - rawBuffer))
    : roundPrice(Math.max(entryHigh + rawBuffer, latestSweep ? latestSweep.level + atr * 0.15 : entryHigh + rawBuffer));

  const riskDist = Math.abs(entryPrice - stopLoss);
  const targetPool = isBuy
    ? detections.buySideLiquidity.find((p) => !p.swept && p.price > entryPrice + riskDist * 1.4)?.price
    : detections.sellSideLiquidity.find((p) => !p.swept && p.price < entryPrice - riskDist * 1.4)?.price;

  const fallbackTp1 = isBuy
    ? roundPrice(entryPrice + riskDist * Math.max(config.minRiskReward, 2.0))
    : roundPrice(entryPrice - riskDist * Math.max(config.minRiskReward, 2.0));
  const takeProfit =
    targetPool && Number.isFinite(targetPool) ? roundPrice(targetPool) : fallbackTp1;
  const takeProfit2 = isBuy
    ? roundPrice(entryPrice + riskDist * 3.0)
    : roundPrice(entryPrice - riskDist * 3.0);
  const invalidationLevel = stopLoss;
  const geometryValid = isBuy
    ? stopLoss < entryPrice && takeProfit > entryPrice
    : stopLoss > entryPrice && takeProfit < entryPrice;
  const rr =
    riskDist > 0 && geometryValid
      ? Number((Math.abs(takeProfit - entryPrice) / riskDist).toFixed(2))
      : null;

  const riskAtrMultiple = riskDist > 0 ? Number((riskDist / atr).toFixed(2)) : null;
  const riskWithinScalpTolerance = riskAtrMultiple !== null && riskAtrMultiple <= maxRiskAtr;
  const step7Pass = Boolean(geometryValid && riskDist > 0 && rr !== null && riskWithinScalpTolerance);
  const step7Detail = !geometryValid
    ? "Unable to construct valid SL/TP geometry around current price."
    : !riskWithinScalpTolerance
      ? `Stop sits ${riskAtrMultiple?.toFixed(2)}x ATR from entry — beyond the ${maxRiskAtr}x ATR scalp tolerance, so this structure is a swing trade rather than a scalp.`
      : `SL ${stopLoss} · TP1 ${takeProfit} · TP2 ${takeProfit2} (Risk ${roundPrice(riskDist)} = ${riskAtrMultiple?.toFixed(2)}x ATR).`;

  // Step 8: Spread & Risk:Reward gate — NEVER silently pass missing spread!
  const rrOk = rr !== null && rr >= config.minRiskReward;
  const spreadStepPassed = spreadCheck.spreadStatus === "ok" || (spreadCheck.spreadStatus === "unavailable" && spreadPolicy === "allow_with_warning");
  const step8Pass = rrOk && spreadStepPassed;
  const step8Detail = [
    rr !== null ? `R:R ${rr.toFixed(2)}:1 (min ${config.minRiskReward.toFixed(1)}:1)` : "R:R unavailable",
    spreadCheck.spreadLabel,
  ].join(" · ");

  // Technical setup score (will be synchronized with Setup Quality score in scalpingService)
  const baseSteps = [step1Pass, step2Pass, step3Pass, step4Pass, step5Pass, step6Pass, step7Pass, step8Pass];
  const passedCount = baseSteps.filter(Boolean).length;
  let score = 0;
  if (step1Pass) score += 16;
  if (step2Pass) score += 15;
  if (step3Pass) score += 13;
  if (step4Pass) score += 14;
  if (step5Pass) score += 13;
  if (step6Pass) score += 10;
  if (step7Pass) score += 7;
  if (step8Pass) score += spreadCheck.spreadStatus === "ok" ? 7 : 0;
  if (detections.momentum.label === (isBuy ? "Bullish" : "Bearish")) score += 5;
  score = Math.min(96, Math.max(0, score));

  // Setup confirmation checks ALL technical requirements (independent of whether live price is in zone)
  const setupConfirmedBase =
    step1Pass &&
    step2Pass &&
    step3Pass &&
    step4Pass &&
    step5Pass &&
    step6Pass &&
    step7Pass &&
    rrOk &&
    (spreadCheck.spreadStatus !== "wide") &&
    score >= config.minConfidence;

  // Validate live price position relative to the entry zone & spread execution policy
  const entryValidation = validateDirectionalEntry({
    direction: dir,
    setupConfirmed: setupConfirmedBase,
    entryLow: step7Pass ? entryLow : null,
    entryHigh: step7Pass ? entryHigh : null,
    stopLoss: step7Pass ? stopLoss : null,
    takeProfit: step7Pass ? takeProfit : null,
    invalidationLevel: step7Pass ? invalidationLevel : null,
    currentPrice: lastPrice,
    spreadBps,
    maxSpreadBps: config.maxSpreadBps,
    spreadPolicy,
  });

  // If price already missed/invalidated the zone, setup is no longer valid
  const setupConfirmed =
    setupConfirmedBase &&
    entryValidation.state !== "missed_entry" &&
    entryValidation.state !== "invalidated";
  const entryTriggered = setupConfirmed && entryValidation.state === "entry_triggered";
  const triggeredPrice = entryTriggered ? roundPrice(lastPrice) : null;
  const triggeredAt = entryTriggered ? nowIso : null;

  const missingConditions: string[] = [];
  if (!step1Pass) missingConditions.push("HTF bias alignment");
  if (!step2Pass) missingConditions.push(`${isBuy ? "SSL" : "BSL"} liquidity sweep`);
  if (!step3Pass) missingConditions.push(`${wantDir} displacement`);
  if (!step4Pass) missingConditions.push(`${wantDir} CHOCH/BOS`);
  if (!step5Pass) missingConditions.push(`Unmitigated ${wantDir} FVG/IFVG/OB`);
  if (!step6Pass) missingConditions.push("Favorable retracement entry zone");
  if (!step7Pass) missingConditions.push("Valid SL/TP geometry");
  if (!rrOk) missingConditions.push(`R:R >= ${config.minRiskReward}`);
  if (spreadCheck.spreadStatus === "wide") {
    missingConditions.push(`Spread <= ${config.maxSpreadBps} bps`);
  } else if (spreadCheck.spreadStatus === "unavailable" && spreadPolicy === "block_when_unavailable") {
    missingConditions.push("SPREAD DATA UNAVAILABLE");
  }
  if (setupConfirmedBase && entryValidation.state === "waiting_for_retracement") {
    missingConditions.push(`Price retracement to ${entryLow}–${entryHigh}`);
  }
  if (entryValidation.state === "missed_entry") {
    missingConditions.push("Missed entry (price passed through zone)");
  } else if (entryValidation.state === "invalidated") {
    missingConditions.push("Setup invalidated before entry");
  }
  if (!setupConfirmedBase && score < config.minConfidence && missingConditions.length === 0) {
    missingConditions.push(`Confidence >= ${config.minConfidence}%`);
  }

  const step9Detail = entryTriggered
    ? `ENTRY TRIGGERED (${score}% quality). Live price ${roundPrice(lastPrice)} reached ${dir} zone (${entryLow}–${entryHigh}) with valid conditions.`
    : setupConfirmed
      ? `${entryValidation.label} (${score}% quality). ${entryValidation.detail}`
      : entryValidation.state === "missed_entry" || entryValidation.state === "invalidated"
        ? `${entryValidation.label} (${score}% quality). ${entryValidation.detail}`
        : `Blocked (${passedCount}/8 core conditions met, ${score}% quality). Waiting for missing confirmation.`;

  const checklist: ScalpingStepCheck[] = [
    { step: 1, label: "Higher-timeframe directional bias", passed: step1Pass, detail: step1Detail },
    { step: 2, label: `Liquidity sweep (${isBuy ? "SSL" : "BSL"})`, passed: step2Pass, detail: step2Detail },
    { step: 3, label: `${isBuy ? "Bullish" : "Bearish"} displacement`, passed: step3Pass, detail: step3Detail },
    { step: 4, label: `${isBuy ? "Bullish" : "Bearish"} CHOCH / BOS`, passed: step4Pass, detail: step4Detail },
    { step: 5, label: "Valid FVG / IFVG or Order Block", passed: step5Pass, detail: step5Detail },
    { step: 6, label: "Retracement entry zone", passed: step6Pass, detail: step6Detail },
    { step: 7, label: "SL & TP calculation", passed: step7Pass, detail: step7Detail },
    { step: 8, label: "Spread & Risk:Reward gate", passed: step8Pass, detail: step8Detail },
    {
      step: 9,
      label: "Final confluence & entry validation",
      passed: entryTriggered,
      detail: step9Detail,
    },
  ];

  const setupName = chosenZone
    ? `${isBuy ? "Bullish" : "Bearish"} Sweep + ${structKind || "Shift"} → ${chosenZone.kind} Retrace`
    : `${isBuy ? "Bullish" : "Bearish"} ICT Scalp Watch`;

  const explanation = entryTriggered
    ? `${entryValidation.label}: ${htfBias} HTF bias aligned with ${latestSweep?.poolKind || "liquidity"} sweep, ${latestDisp?.atrMultiple.toFixed(2)}x ATR displacement, and ${structKind}. Live price ${roundPrice(lastPrice)} triggered entry inside ${entryLow}–${entryHigh}; SL ${stopLoss}, TP ${takeProfit} (${rr?.toFixed(2)}R).`
    : setupConfirmed
      ? `${entryValidation.label}: Setup confirmed (${htfBias} HTF, ${latestSweep?.poolKind || "liquidity"} sweep, ${structKind}), NOT yet triggered. ${entryValidation.detail}`
      : entryValidation.state === "missed_entry" || entryValidation.state === "invalidated"
        ? `${entryValidation.label}: ${entryValidation.detail}`
        : `Watching ${symbol} ${timeframe} for a ${dir} scalp (${passedCount}/8 steps confirmed). Missing: ${missingConditions.join(", ")}. Signal withheld to avoid forcing low-probability trades.`;

  const dedupeKey = setupConfirmed
    ? buildSignalDedupeKey({
        symbol,
        timeframe,
        direction: dir,
        entryPrice,
        structureAnchorDate: structEvent?.date ?? latestSweep?.date,
      })
    : null;

  return {
    ready: entryTriggered,
    setupConfirmed,
    entryTriggered,
    direction: setupConfirmed ? dir : "NO TRADE",
    candidateDirection: dir,
    entryValidationState: entryValidation.state,
    entryStatusLabel: entryValidation.label,
    orderType: entryValidation.orderType,
    distanceToZonePrice: entryValidation.distanceToZonePrice,
    distanceToZonePct: entryValidation.distanceToZonePct,
    spreadStatus: entryValidation.spreadStatus,
    spreadLabel: entryValidation.spreadLabel,
    missedEntry: entryValidation.missedEntry,
    currentPriceAtEval: Number.isFinite(lastPrice) ? roundPrice(lastPrice) : null,
    triggeredPrice,
    triggeredAt,
    setupName,
    confidenceScore: score,
    entryPrice: step7Pass ? entryPrice : null,
    entryLow: step7Pass ? entryLow : null,
    entryHigh: step7Pass ? entryHigh : null,
    stopLoss: step7Pass ? stopLoss : null,
    takeProfit: step7Pass ? takeProfit : null,
    takeProfit2: step7Pass ? takeProfit2 : null,
    invalidationLevel: step7Pass ? invalidationLevel : null,
    riskRewardRatio: rr,
    explanation,
    missingConditions,
    checklist,
    dedupeKey,
  };
}

/**
 * Pure state machine advancing a scalping signal using genuine live market price/high/low.
 * Never fabricates outcomes or marks unconfirmed trades as wins.
 */
export function evaluateSignalLifecycleTick(
  signal: ScalpingSignalRecord,
  livePrice: number,
  options?: {
    candleHigh?: number;
    candleLow?: number;
    nowIso?: string;
    autoExpireMinutes?: number;
    spreadBps?: number | null;
    maxSpreadBps?: number;
    spreadPolicy?: SpreadExecutionPolicy;
    structureInvalidated?: boolean;
    structureInvalidationReason?: string | null;
    /** Open time (ms) of the bar supplying candleHigh/candleLow. */
    candleStartMs?: number | null;
  }
): {
  updated: ScalpingSignalRecord;
  changed: boolean;
  transition?:
    | "waiting_for_retracement"
    | "zone_reached"
    | "activated"
    | "tp_reached"
    | "sl_reached"
    | "invalidated"
    | "expired";
} {
  if (
    signal.status === "TP reached" ||
    signal.status === "SL reached" ||
    signal.status === "Invalidated" ||
    signal.status === "Expired"
  ) {
    return { updated: signal, changed: false };
  }

  if (!Number.isFinite(livePrice) || livePrice <= 0) {
    return { updated: signal, changed: false };
  }

  const nowIso = options?.nowIso ?? new Date().toISOString();
  const nowMs = Date.parse(nowIso);
  const createdMs = Date.parse(signal.createdAt);
  const roundedLive = roundPrice(livePrice);
  const isBuy = signal.direction === "BUY";
  const maxAgeMin = options?.autoExpireMinutes ?? 90;
  const riskDist = Math.max(1e-9, Math.abs((signal.triggeredPrice ?? signal.entryPrice) - signal.stopLoss));
  const effectiveSpreadBps = options?.spreadBps !== undefined ? options.spreadBps : signal.spreadBps;
  const maxSpreadBps = options?.maxSpreadBps ?? DEFAULT_SCALPING_CONFIG.maxSpreadBps;
  const spreadPolicy: SpreadExecutionPolicy = options?.spreadPolicy ?? "block_when_unavailable";

  // Pending / un-triggered setup monitoring
  if (isPendingSignalStatus(signal.status)) {
    const spreadCheck = evaluateSpreadPolicy({
      spreadBps: effectiveSpreadBps,
      maxSpreadBps,
      spreadPolicy,
    });

    // Expire pending setup if un-triggered past configured window
    if (Number.isFinite(createdMs) && nowMs - createdMs > maxAgeMin * 60_000) {
      return {
        changed: true,
        transition: "expired",
        updated: {
          ...signal,
          status: "Expired",
          entryValidationState: "expired",
          entryStatusLabel: "SETUP EXPIRED",
          currentLivePrice: roundedLive,
          lastCheckedAt: nowIso,
          spreadBps: effectiveSpreadBps,
          spreadStatus: spreadCheck.spreadStatus,
          spreadLabel: spreadCheck.spreadLabel,
          updatedAt: nowIso,
          closedAt: nowIso,
          closePrice: roundedLive,
          outcomeReason: `Entry zone (${signal.entryLow}–${signal.entryHigh}) was not triggered within ${maxAgeMin} minutes.`,
          durationMinutes: Math.max(0, Math.round((nowMs - createdMs) / 60_000)),
        },
      };
    }

    const validation = validateDirectionalEntry({
      direction: signal.direction,
      setupConfirmed: true,
      entryLow: signal.entryLow,
      entryHigh: signal.entryHigh,
      stopLoss: signal.stopLoss,
      takeProfit: signal.takeProfit,
      invalidationLevel: signal.invalidationLevel,
      currentPrice: livePrice,
      candleHigh: options?.candleHigh,
      candleLow: options?.candleLow,
      spreadBps: effectiveSpreadBps,
      maxSpreadBps,
      spreadPolicy,
      alreadyTriggered: false,
      structureInvalidated: options?.structureInvalidated,
      structureInvalidationReason: options?.structureInvalidationReason,
      candleStartMs: options?.candleStartMs,
      referenceMs: createdMs,
    });

    if (validation.state === "invalidated" || validation.state === "missed_entry") {
      return {
        changed: true,
        transition: "invalidated",
        updated: {
          ...signal,
          status: "Invalidated",
          entryValidationState: validation.state,
          entryStatusLabel: validation.label,
          orderType: null,
          currentLivePrice: roundedLive,
          distanceToZonePrice: validation.distanceToZonePrice,
          distanceToZonePct: validation.distanceToZonePct,
          missedEntry: validation.missedEntry,
          lastCheckedAt: nowIso,
          spreadBps: effectiveSpreadBps,
          spreadStatus: validation.spreadStatus,
          spreadLabel: validation.spreadLabel,
          updatedAt: nowIso,
          closedAt: nowIso,
          closePrice: roundedLive,
          outcomeReason: validation.detail,
          durationMinutes: Math.max(0, Math.round((nowMs - createdMs) / 60_000)),
        },
      };
    }

    if (validation.state === "entry_triggered") {
      return {
        changed: true,
        transition: "activated",
        updated: {
          ...signal,
          status: "Entry triggered",
          entryValidationState: "entry_triggered",
          entryStatusLabel: "ENTRY TRIGGERED",
          orderType: "MARKET_IN_ZONE",
          currentLivePrice: roundedLive,
          distanceToZonePrice: 0,
          distanceToZonePct: 0,
          missedEntry: false,
          triggeredPrice: roundedLive,
          triggeredAt: nowIso,
          entryZoneReachedAt: signal.entryZoneReachedAt ?? nowIso,
          lastCheckedAt: nowIso,
          spreadBps: effectiveSpreadBps,
          spreadStatus: validation.spreadStatus,
          spreadLabel: validation.spreadLabel,
          updatedAt: nowIso,
          outcomeReason: `Entry triggered at ${roundedLive} inside ${signal.entryLow}–${signal.entryHigh} (${validation.spreadLabel}).`,
        },
      };
    }

    if (validation.state === "entry_zone_reached") {
      const changedState =
        signal.status !== "Entry zone reached" ||
        signal.entryStatusLabel !== validation.label ||
        signal.spreadStatus !== validation.spreadStatus;
      return {
        changed: changedState,
        transition: changedState ? "zone_reached" : undefined,
        updated: {
          ...signal,
          status: "Entry zone reached",
          entryValidationState: "entry_zone_reached",
          entryStatusLabel: validation.label,
          orderType: "MARKET_IN_ZONE",
          currentLivePrice: roundedLive,
          distanceToZonePrice: 0,
          distanceToZonePct: 0,
          entryZoneReachedAt: signal.entryZoneReachedAt ?? nowIso,
          lastCheckedAt: nowIso,
          spreadBps: effectiveSpreadBps,
          spreadStatus: validation.spreadStatus,
          spreadLabel: validation.spreadLabel,
          updatedAt: changedState ? nowIso : signal.updatedAt,
          outcomeReason: validation.detail,
        },
      };
    }

    // Waiting for retracement: keep pending while conditions remain valid, updating live price & label
    const movedStatus =
      signal.status !== "Waiting for retracement" ||
      signal.entryStatusLabel !== validation.label;
    return {
      changed: movedStatus,
      transition: movedStatus ? "waiting_for_retracement" : undefined,
      updated: {
        ...signal,
        status: "Waiting for retracement",
        entryValidationState: "waiting_for_retracement",
        entryStatusLabel: validation.label,
        orderType: validation.orderType === "NONE" ? (isBuy ? "BUY LIMIT" : "SELL LIMIT") : validation.orderType,
        currentLivePrice: roundedLive,
        distanceToZonePrice: validation.distanceToZonePrice,
        distanceToZonePct: validation.distanceToZonePct,
        lastCheckedAt: nowIso,
        spreadBps: effectiveSpreadBps,
        spreadStatus: validation.spreadStatus,
        spreadLabel: validation.spreadLabel,
        updatedAt: movedStatus ? nowIso : signal.updatedAt,
      },
    };
  }

  // Triggered / Active signal: check SL conservatively first if both SL & TP appear in same candle range
  const startMs = signal.triggeredAt ? Date.parse(signal.triggeredAt) : createdMs;
  const tradeExtremes = candleExtremesSince({
    price: livePrice,
    candleHigh: options?.candleHigh,
    candleLow: options?.candleLow,
    candleStartMs: options?.candleStartMs,
    referenceMs: startMs,
  });
  const hitSl = isBuy ? tradeExtremes.low <= signal.stopLoss : tradeExtremes.high >= signal.stopLoss;
  const hitTp = isBuy ? tradeExtremes.high >= signal.takeProfit : tradeExtremes.low <= signal.takeProfit;
  const durationMin = Math.max(1, Math.round((nowMs - startMs) / 60_000));

  if (hitSl) {
    return {
      changed: true,
      transition: "sl_reached",
      updated: {
        ...signal,
        status: "SL reached",
        currentLivePrice: roundedLive,
        lastCheckedAt: nowIso,
        updatedAt: nowIso,
        closedAt: nowIso,
        closePrice: roundPrice(signal.stopLoss),
        realizedRMultiple: -1,
        durationMinutes: durationMin,
        outcomeReason: `Stop loss (${signal.stopLoss}) reached on live market feed.`,
      },
    };
  }

  if (hitTp) {
    const entryRef = signal.triggeredPrice ?? signal.entryPrice;
    const realizedR = Number((Math.abs(signal.takeProfit - entryRef) / riskDist).toFixed(2));
    return {
      changed: true,
      transition: "tp_reached",
      updated: {
        ...signal,
        status: "TP reached",
        currentLivePrice: roundedLive,
        lastCheckedAt: nowIso,
        updatedAt: nowIso,
        closedAt: nowIso,
        closePrice: roundPrice(signal.takeProfit),
        realizedRMultiple: realizedR,
        durationMinutes: durationMin,
        outcomeReason: `Take profit (${signal.takeProfit}) reached on live market feed (+${realizedR}R).`,
      },
    };
  }

  return {
    updated: {
      ...signal,
      currentLivePrice: roundedLive,
      lastCheckedAt: nowIso,
    },
    changed: false,
  };
}

/**
 * Strictly calculates performance metrics from confirmed outcomes only.
 * Never counts pending, active, invalidated, or expired signals as wins or losses.
 */
export function computeScalpingPerformance(signals: ScalpingSignalRecord[]): ScalpingPerformanceStats {
  const winsArr = signals.filter((s) => s.status === "TP reached");
  const lossesArr = signals.filter((s) => s.status === "SL reached");
  const confirmed = winsArr.length + lossesArr.length;

  const winRatePct = confirmed > 0 ? Number(((winsArr.length / confirmed) * 100).toFixed(1)) : null;

  const rrValues = signals
    .map((s) => s.riskRewardRatio)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  const averageRiskReward =
    rrValues.length > 0
      ? Number((rrValues.reduce((acc, v) => acc + v, 0) / rrValues.length).toFixed(2))
      : null;

  const grossProfitR = winsArr.reduce((acc, s) => acc + Math.max(0, s.realizedRMultiple ?? s.riskRewardRatio), 0);
  const grossLossR = lossesArr.reduce((acc, s) => acc + Math.abs(Math.min(0, s.realizedRMultiple ?? -1)), 0);
  const profitFactor =
    grossLossR > 0
      ? Number((grossProfitR / grossLossR).toFixed(2))
      : winsArr.length > 0
        ? null // undefined infinite ratio when 0 losses — display honestly instead of fake number
        : null;

  const closedWithDuration = [...winsArr, ...lossesArr].filter(
    (s) => typeof s.durationMinutes === "number" && Number.isFinite(s.durationMinutes)
  );
  const averageDurationMinutes =
    closedWithDuration.length > 0
      ? Math.round(
          closedWithDuration.reduce((acc, s) => acc + (s.durationMinutes || 0), 0) /
            closedWithDuration.length
        )
      : null;

  const netRMultiple = Number((grossProfitR - grossLossR).toFixed(2));
  const expectancyR = confirmed > 0 ? Number((netRMultiple / confirmed).toFixed(2)) : 0;

  // Compute max drawdown across confirmed outcomes in chronological order
  const chronological = [...winsArr, ...lossesArr].sort(
    (a, b) => Date.parse(a.closedAt || a.updatedAt) - Date.parse(b.closedAt || b.updatedAt)
  );
  let eq = 0;
  let peak = 0;
  let maxDd = 0;
  for (const s of chronological) {
    eq += s.status === "TP reached" ? Math.max(0, s.realizedRMultiple ?? s.riskRewardRatio) : -Math.abs(Math.min(0, s.realizedRMultiple ?? -1));
    if (eq > peak) peak = eq;
    if (peak - eq > maxDd) maxDd = peak - eq;
  }

  return {
    totalSignals: signals.length,
    confirmedOutcomes: confirmed,
    wins: winsArr.length,
    losses: lossesArr.length,
    winRatePct,
    averageRiskReward,
    profitFactor,
    expectancyR,
    maxDrawdownR: Number(maxDd.toFixed(2)),
    averageDurationMinutes,
    activeCount: signals.filter((s) => isTriggeredOrActiveStatus(s.status)).length,
    pendingCount: signals.filter((s) => isPendingSignalStatus(s.status)).length,
    invalidatedCount: signals.filter((s) => s.status === "Invalidated").length,
    expiredCount: signals.filter((s) => s.status === "Expired").length,
    netRMultiple,
  };
}

export function computeLiveSpread(micro?: LiveMicrostructureSnapshot | null): {
  bidPrice: number | null;
  askPrice: number | null;
  spreadPrice: number | null;
  spreadBps: number | null;
} {
  const bid =
    micro && typeof micro.bestBid === "number" && Number.isFinite(micro.bestBid) && micro.bestBid > 0
      ? micro.bestBid
      : null;
  const ask =
    micro && typeof micro.bestAsk === "number" && Number.isFinite(micro.bestAsk) && micro.bestAsk > 0
      ? micro.bestAsk
      : null;
  if (bid === null || ask === null || ask < bid) {
    const fallback = typeof micro?.spreadBps === "number" && Number.isFinite(micro.spreadBps)
      ? micro.spreadBps
      : null;
    return { bidPrice: bid, askPrice: ask, spreadPrice: null, spreadBps: fallback };
  }
  const spreadPrice = roundPrice(ask - bid);
  const mid = (bid + ask) / 2;
  // Four decimals keeps tight crypto books (fractions of a basis point) from reading as 0.
  const spreadBps = mid > 0 ? Number((((ask - bid) / mid) * 10_000).toFixed(4)) : null;
  return { bidPrice: roundPrice(bid), askPrice: roundPrice(ask), spreadPrice, spreadBps };
}
