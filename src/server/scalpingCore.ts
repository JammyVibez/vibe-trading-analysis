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
  | "Monitoring"
  | "Waiting for confirmation"
  | "Entry triggered"
  | "Analysing"
  | "Waiting for entry"
  | "Active"
  | "TP reached"
  | "SL reached"
  | "Invalidated"
  | "Expired";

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
  status: ScalpingSignalStatus;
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
    direction: "BUY" | "SELL" | "NO TRADE";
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
 * Evaluates the 9-step ICT/SMC scalping confluence model as an interacting sequence.
 * Never forces a BUY/SELL trade when any required confirmation is missing.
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
}): ScalpingAnalysisResult["setupCandidate"] {
  const { symbol, timeframe, report, detections, htfBias, overallBias, spreadBps, config } = params;
  const lastPrice = report.lastPrice;
  const atr = Math.max(report.atr14 || 0, lastPrice * 0.0005);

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
      { step: 8, label: "Spread & Risk:Reward gate", passed: false, detail: "Awaiting valid setup." },
      { step: 9, label: "Final confluence trigger", passed: false, detail: "NO TRADE — directional bias unclear." },
    ];
    return {
      ready: false,
      direction: "NO TRADE",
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

  // Step 6: Retracement entry zone (prefer chosen zone aligned with Premium/Discount, fall back to report setup zone)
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
        : `Retracement entry at ${entryPrice} (${entryLow}–${entryHigh}) in ${detections.premiumDiscount.zone} zone.`;

  // Step 7: SL & TP calculation (structure-buffered stop loss + liquidity target)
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

  const step7Pass = Boolean(geometryValid && riskDist > 0 && rr !== null);
  const step7Detail = step7Pass
    ? `SL ${stopLoss} · TP1 ${takeProfit} · TP2 ${takeProfit2} (Risk dist ${roundPrice(riskDist)}).`
    : "Unable to construct valid SL/TP geometry around current price.";

  // Step 8: Spread & Risk:Reward gate
  const spreadOk = spreadBps === null || spreadBps <= config.maxSpreadBps;
  const rrOk = rr !== null && rr >= config.minRiskReward;
  const step8Pass = spreadOk && rrOk;
  const step8Detail = [
    rr !== null ? `R:R ${rr.toFixed(2)}:1 (min ${config.minRiskReward.toFixed(1)}:1)` : "R:R unavailable",
    spreadBps !== null
      ? `Spread ${spreadBps.toFixed(2)} bps (max ${config.maxSpreadBps} bps)`
      : "Spread unavailable from feed",
  ].join(" · ");

  // Confidence scoring across all interacting elements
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
  if (step8Pass) score += 7;
  if (detections.momentum.label === (isBuy ? "Bullish" : "Bearish")) score += 5;
  score = Math.min(96, Math.max(0, score));

  const step9Pass =
    step1Pass &&
    step2Pass &&
    step3Pass &&
    step4Pass &&
    step5Pass &&
    step6Pass &&
    step7Pass &&
    step8Pass &&
    score >= config.minConfidence;

  const missingConditions: string[] = [];
  if (!step1Pass) missingConditions.push("HTF bias alignment");
  if (!step2Pass) missingConditions.push(`${isBuy ? "SSL" : "BSL"} liquidity sweep`);
  if (!step3Pass) missingConditions.push(`${wantDir} displacement`);
  if (!step4Pass) missingConditions.push(`${wantDir} CHOCH/BOS`);
  if (!step5Pass) missingConditions.push(`Unmitigated ${wantDir} FVG/IFVG/OB`);
  if (!step6Pass) missingConditions.push("Favorable retracement entry zone");
  if (!step7Pass) missingConditions.push("Valid SL/TP geometry");
  if (!step8Pass) missingConditions.push(!rrOk ? `R:R >= ${config.minRiskReward}` : `Spread <= ${config.maxSpreadBps} bps`);
  if (step9Pass === false && score < config.minConfidence && missingConditions.length === 0) {
    missingConditions.push(`Confidence >= ${config.minConfidence}%`);
  }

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
      label: "Final scalping confluence",
      passed: step9Pass,
      detail: step9Pass
        ? `ALL 9 checks satisfied (${score}% confidence). Valid ${dir} signal ready.`
        : `Blocked (${passedCount}/8 core conditions met, ${score}% score). Waiting for missing confirmation.`,
    },
  ];

  const setupName = chosenZone
    ? `${isBuy ? "Bullish" : "Bearish"} Sweep + ${structKind || "Shift"} → ${chosenZone.kind} Retrace`
    : `${isBuy ? "Bullish" : "Bearish"} ICT Scalp Watch`;

  const explanation = step9Pass
    ? `${htfBias} HTF bias aligned with a ${latestSweep?.poolKind || "liquidity"} sweep, ${latestDisp?.atrMultiple.toFixed(2)}x ATR displacement, and ${structKind} confirmation. Retracement into the unmitigated ${chosenZone?.kind} (${entryLow}–${entryHigh}) targets ${takeProfit} with stop loss at ${stopLoss} (${rr?.toFixed(2)}R).`
    : `Watching ${symbol} ${timeframe} for a ${dir} scalp (${passedCount}/8 steps confirmed). Missing: ${missingConditions.join(", ")}. Signal withheld to avoid forcing low-probability trades.`;

  const dedupeKey = step9Pass
    ? buildSignalDedupeKey({
        symbol,
        timeframe,
        direction: dir,
        entryPrice,
        structureAnchorDate: structEvent?.date ?? latestSweep?.date,
      })
    : null;

  return {
    ready: step9Pass,
    direction: step9Pass ? dir : "NO TRADE",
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
  }
): {
  updated: ScalpingSignalRecord;
  changed: boolean;
  transition?: "activated" | "tp_reached" | "sl_reached" | "invalidated" | "expired";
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
  const high = Math.max(livePrice, options?.candleHigh ?? livePrice);
  const low = Math.min(livePrice, options?.candleLow ?? livePrice);
  const isBuy = signal.direction === "BUY";
  const maxAgeMin = options?.autoExpireMinutes ?? 90;
  const riskDist = Math.max(1e-9, Math.abs(signal.entryPrice - signal.stopLoss));

  if (
    signal.status === "Monitoring" ||
    signal.status === "Waiting for confirmation" ||
    signal.status === "Waiting for entry" ||
    signal.status === "Analysing"
  ) {
    // Invalidate if price hits stop/invalidation or already ran past TP before entry triggered
    const brokeInvalidation = isBuy ? low <= signal.invalidationLevel : high >= signal.invalidationLevel;
    const missedTarget = isBuy ? high >= signal.takeProfit : low <= signal.takeProfit;
    if (brokeInvalidation) {
      return {
        changed: true,
        transition: "invalidated",
        updated: {
          ...signal,
          status: "Invalidated",
          updatedAt: nowIso,
          closedAt: nowIso,
          closePrice: roundPrice(livePrice),
          outcomeReason: `Price breached invalidation level (${signal.invalidationLevel}) before entry.`,
          durationMinutes: Math.max(0, Math.round((nowMs - createdMs) / 60_000)),
        },
      };
    }
    if (missedTarget) {
      return {
        changed: true,
        transition: "invalidated",
        updated: {
          ...signal,
          status: "Invalidated",
          updatedAt: nowIso,
          closedAt: nowIso,
          closePrice: roundPrice(livePrice),
          outcomeReason: `Target (${signal.takeProfit}) reached before entry fill — missed setup.`,
          durationMinutes: Math.max(0, Math.round((nowMs - createdMs) / 60_000)),
        },
      };
    }

    // Expire pending setup if un-triggered past configured window
    if (Number.isFinite(createdMs) && nowMs - createdMs > maxAgeMin * 60_000) {
      return {
        changed: true,
        transition: "expired",
        updated: {
          ...signal,
          status: "Expired",
          updatedAt: nowIso,
          closedAt: nowIso,
          closePrice: roundPrice(livePrice),
          outcomeReason: `Entry zone was not tapped within ${maxAgeMin} minutes.`,
          durationMinutes: Math.max(0, Math.round((nowMs - createdMs) / 60_000)),
        },
      };
    }

    // Entry triggered when price touches entry band
    const touchedEntry = low <= signal.entryHigh && high >= signal.entryLow;
    if (touchedEntry) {
      return {
        changed: true,
        transition: "activated",
        updated: {
          ...signal,
          status: "Active",
          triggeredAt: nowIso,
          updatedAt: nowIso,
          outcomeReason: `Price tapped entry zone (${signal.entryLow}–${signal.entryHigh}) at ${roundPrice(livePrice)}.`,
        },
      };
    }

    return { updated: signal, changed: false };
  }

  // Active signal: check SL conservatively first if both SL & TP appear in same candle range
  const hitSl = isBuy ? low <= signal.stopLoss : high >= signal.stopLoss;
  const hitTp = isBuy ? high >= signal.takeProfit : low <= signal.takeProfit;
  const startMs = signal.triggeredAt ? Date.parse(signal.triggeredAt) : createdMs;
  const durationMin = Math.max(1, Math.round((nowMs - startMs) / 60_000));

  if (hitSl) {
    return {
      changed: true,
      transition: "sl_reached",
      updated: {
        ...signal,
        status: "SL reached",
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
    const realizedR = Number((Math.abs(signal.takeProfit - signal.entryPrice) / riskDist).toFixed(2));
    return {
      changed: true,
      transition: "tp_reached",
      updated: {
        ...signal,
        status: "TP reached",
        updatedAt: nowIso,
        closedAt: nowIso,
        closePrice: roundPrice(signal.takeProfit),
        realizedRMultiple: realizedR,
        durationMinutes: durationMin,
        outcomeReason: `Take profit (${signal.takeProfit}) reached on live market feed (+${realizedR}R).`,
      },
    };
  }

  return { updated: signal, changed: false };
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
    activeCount: signals.filter((s) => s.status === "Active" || s.status === "Entry triggered").length,
    pendingCount: signals.filter(
      (s) =>
        s.status === "Monitoring" ||
        s.status === "Waiting for confirmation" ||
        s.status === "Waiting for entry" ||
        s.status === "Analysing"
    ).length,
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
    return { bidPrice: bid, askPrice: ask, spreadPrice: null, spreadBps: null };
  }
  const spreadPrice = roundPrice(ask - bid);
  const mid = (bid + ask) / 2;
  const spreadBps = mid > 0 ? Number((((ask - bid) / mid) * 10_000).toFixed(2)) : null;
  return { bidPrice: roundPrice(bid), askPrice: roundPrice(ask), spreadPrice, spreadBps };
}
