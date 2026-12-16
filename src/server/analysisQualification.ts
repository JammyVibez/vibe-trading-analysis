import type { OHLCVBar } from "./marketData.js";

export type AnalysisDecisionStatus =
  | "ANALYSING"
  | "QUALIFIED"
  | "AWAITING_CONFIRMATION"
  | "REJECTED"
  | "INVALIDATED"
  | "EXPIRED"
  | "DATA_ERROR";

export type PublicationTrack =
  | "private_review"
  | "educational_breakdown"
  | "approved_signal";

export type DealingZoneClassification = "Premium" | "Equilibrium" | "Discount";

export interface ScoringMethodologyDoc {
  version: string;
  disclaimer: string;
  thresholds: {
    minDirectionalConfidence: number;
    minSetupQuality: number;
    minRiskReward: number;
    minBarsRequired: number;
    equilibriumBandPct: number;
  };
  dimensions: {
    directionalConfidence: string;
    setupQuality: string;
  };
}

export const SCORING_METHODOLOGY: ScoringMethodologyDoc = {
  version: "dpx-qual-v2",
  disclaimer:
    "Directional Confidence and Setup Quality are deterministic multi-factor heuristic scores (0–100) combining market structure, liquidity, dealing range, and indicator inputs. They are NOT statistically calibrated win-rate probabilities and do not guarantee future outcomes.",
  thresholds: {
    minDirectionalConfidence: 80,
    minSetupQuality: 75,
    minRiskReward: 2.0,
    minBarsRequired: 30,
    equilibriumBandPct: 3.0,
  },
  dimensions: {
    directionalConfidence:
      "Measures directional bias agreement across higher-timeframe structure, daily/weekly context, primary LTF BOS/MSS/CHOCH, liquidity sweeps, displacement, and quantitative trend flow.",
    setupQuality:
      "Measures execution & structural hygiene independently of directional conviction: verified data quality, dealing-zone placement of the proposed entry zone (Discount for buys / Premium for sells), unmitigated POI + FVG/liquidity evidence, strict SL/Entry/TP geometry, structural R:R >= 2.0:1, valid invalidation level, and HTF/macro clearances.",
  },
};

export const ALLOWED_STATUS_TRANSITIONS: Record<AnalysisDecisionStatus, AnalysisDecisionStatus[]> = {
  ANALYSING: ["ANALYSING", "QUALIFIED", "AWAITING_CONFIRMATION", "REJECTED", "DATA_ERROR"],
  QUALIFIED: ["QUALIFIED", "INVALIDATED", "EXPIRED", "REJECTED"],
  AWAITING_CONFIRMATION: [
    "ANALYSING",
    "QUALIFIED",
    "AWAITING_CONFIRMATION",
    "REJECTED",
    "INVALIDATED",
    "EXPIRED",
    "DATA_ERROR",
  ],
  REJECTED: ["REJECTED", "ANALYSING"],
  INVALIDATED: ["INVALIDATED", "ANALYSING"],
  EXPIRED: ["EXPIRED", "ANALYSING"],
  DATA_ERROR: ["DATA_ERROR", "ANALYSING"],
};

export interface StatusTransitionResult {
  valid: boolean;
  previousStatus: AnalysisDecisionStatus;
  nextStatus: AnalysisDecisionStatus;
  reason: string;
}

export function transitionAnalysisStatus(
  previousStatus: AnalysisDecisionStatus,
  nextStatus: AnalysisDecisionStatus,
  reason = ""
): StatusTransitionResult {
  const allowed = ALLOWED_STATUS_TRANSITIONS[previousStatus] ?? [];
  const valid = allowed.includes(nextStatus);
  return {
    valid,
    previousStatus,
    nextStatus: valid ? nextStatus : previousStatus,
    reason: valid
      ? reason || `Transitioned ${previousStatus} -> ${nextStatus}.`
      : `Illegal status transition ${previousStatus} -> ${nextStatus}: must re-enter ANALYSING before qualifying or clearing.`,
  };
}

export function assertValidStatusTransition(
  previousStatus: AnalysisDecisionStatus,
  nextStatus: AnalysisDecisionStatus,
  reason = ""
): AnalysisDecisionStatus {
  const res = transitionAnalysisStatus(previousStatus, nextStatus, reason);
  if (!res.valid) {
    throw new Error(res.reason);
  }
  return res.nextStatus;
}

export function expectedTimeframeIntervalMs(timeframe: string): number {
  const tf = String(timeframe || "").trim();
  switch (tf) {
    case "1m":
      return 60_000;
    case "3m":
      return 3 * 60_000;
    case "5m":
      return 5 * 60_000;
    case "15m":
      return 15 * 60_000;
    case "30m":
      return 30 * 60_000;
    case "1h":
      return 3_600_000;
    case "2h":
      return 2 * 3_600_000;
    case "4h":
      return 4 * 3_600_000;
    case "1d":
      return 24 * 3_600_000;
    case "1w":
      return 7 * 24 * 3_600_000;
    case "1M":
      return 30 * 24 * 3_600_000;
    default:
      return 3_600_000;
  }
}

function stalenessThresholdsMs(timeframe: string): { warnMs: number; staleMs: number } {
  const tf = String(timeframe || "").trim();
  switch (tf) {
    case "1m":
    case "3m":
    case "5m":
      return { warnMs: 20 * 60_000, staleMs: 60 * 60_000 };
    case "15m":
      return { warnMs: 45 * 60_000, staleMs: 2 * 3_600_000 };
    case "30m":
      return { warnMs: 90 * 60_000, staleMs: 4 * 3_600_000 };
    case "1h":
      return { warnMs: 3 * 3_600_000, staleMs: 8 * 3_600_000 };
    case "4h":
      return { warnMs: 10 * 3_600_000, staleMs: 24 * 3_600_000 };
    case "1d":
      return { warnMs: 96 * 3_600_000, staleMs: 7 * 24 * 3_600_000 };
    case "1w":
      return { warnMs: 10 * 24 * 3_600_000, staleMs: 21 * 24 * 3_600_000 };
    case "1M":
      return { warnMs: 45 * 24 * 3_600_000, staleMs: 90 * 24 * 3_600_000 };
    default:
      return { warnMs: 4 * 3_600_000, staleMs: 12 * 3_600_000 };
  }
}

export interface DataQualityReport {
  status: "OK" | "DEGRADED" | "DATA_ERROR";
  freshness: "live" | "delayed" | "stale" | "unavailable" | "historical_fixture";
  barCount: number;
  htfBarCount: number;
  latestBarTimeIso: string | null;
  ageMinutes: number | null;
  corruptBarCount: number;
  nonMonotonicCount: number;
  incompleteAggregatedBars: number;
  timeframeConsistent: boolean;
  detectedIntervalMinutes: number | null;
  expectedIntervalMinutes: number;
  isTradableData: boolean;
  warnings: string[];
  errors: string[];
}

export function validateMarketDataQuality(params: {
  bars: OHLCVBar[];
  timeframe: string;
  htfBars?: OHLCVBar[];
  htfTimeframe?: string;
  source?: string;
  enforceLiveFreshness?: boolean;
  referenceNowMs?: number;
  minBarsRequired?: number;
  incompleteAggregatedBars?: number;
  declaredFreshness?: string;
}): DataQualityReport {
  const {
    bars,
    timeframe,
    htfBars,
    source = "",
    enforceLiveFreshness = false,
    referenceNowMs,
    minBarsRequired = SCORING_METHODOLOGY.thresholds.minBarsRequired,
    incompleteAggregatedBars = 0,
    declaredFreshness,
  } = params;

  const warnings: string[] = [];
  const errors: string[] = [];
  const expectedMs = expectedTimeframeIntervalMs(timeframe);
  const expectedIntervalMinutes = Number((expectedMs / 60_000).toFixed(2));
  const isFixtureSource = /synthetic|fixture|historical|backtest/i.test(source);

  if (!Array.isArray(bars) || bars.length === 0) {
    return {
      status: "DATA_ERROR",
      freshness: "unavailable",
      barCount: 0,
      htfBarCount: Array.isArray(htfBars) ? htfBars.length : 0,
      latestBarTimeIso: null,
      ageMinutes: null,
      corruptBarCount: 0,
      nonMonotonicCount: 0,
      incompleteAggregatedBars,
      timeframeConsistent: false,
      detectedIntervalMinutes: null,
      expectedIntervalMinutes,
      isTradableData: false,
      warnings,
      errors: [`No OHLCV candles available for ${timeframe.toUpperCase()}.`],
    };
  }

  let corruptBarCount = 0;
  let nonMonotonicCount = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const finiteOhlc =
      Number.isFinite(b.time) &&
      Number.isFinite(b.open) &&
      Number.isFinite(b.high) &&
      Number.isFinite(b.low) &&
      Number.isFinite(b.close);
    const positiveOhlc = b.open > 0 && b.high > 0 && b.low > 0 && b.close > 0;
    const validEnvelope =
      b.high >= b.low &&
      b.high >= Math.max(b.open, b.close) - 1e-12 &&
      b.low <= Math.min(b.open, b.close) + 1e-12;
    const validVol = b.volume === undefined || (Number.isFinite(b.volume) && b.volume >= 0);

    if (!finiteOhlc || !positiveOhlc || !validEnvelope || !validVol) {
      corruptBarCount += 1;
    }
    if (i > 0 && Number.isFinite(b.time) && Number.isFinite(bars[i - 1].time) && b.time <= bars[i - 1].time) {
      nonMonotonicCount += 1;
    }
  }

  if (bars.length < minBarsRequired) {
    const msg = `Insufficient candle depth (${bars.length}/${minBarsRequired} bars required for reliable ${timeframe.toUpperCase()} analysis).`;
    if (bars.length < 20) {
      errors.push(msg);
    } else {
      warnings.push(msg);
    }
  }

  if (corruptBarCount > 0) {
    errors.push(`${corruptBarCount} candle(s) contain NaN, non-positive prices, or invalid OHLC bounds.`);
  }
  if (nonMonotonicCount > 0) {
    errors.push(`${nonMonotonicCount} duplicate or out-of-order candle timestamp(s) detected.`);
  }

  // Timeframe consistency check across recent spacing
  const deltas: number[] = [];
  const lookbackStart = Math.max(1, bars.length - 30);
  for (let i = lookbackStart; i < bars.length; i++) {
    const dt = bars[i].time - bars[i - 1].time;
    if (Number.isFinite(dt) && dt > 0) {
      deltas.push(dt);
    }
  }

  let detectedIntervalMinutes: number | null = null;
  let timeframeConsistent = true;
  if (deltas.length >= 3) {
    const sortedDeltas = deltas.slice().sort((a, b) => a - b);
    const medianDt = sortedDeltas[Math.floor(sortedDeltas.length / 2)];
    detectedIntervalMinutes = Number((medianDt / 60_000).toFixed(2));
    const ratio = medianDt / expectedMs;
    if (ratio < 0.65 || ratio > 1.45) {
      timeframeConsistent = false;
      errors.push(
        `Timeframe mismatch: requested ${timeframe.toUpperCase()} (~${expectedIntervalMinutes}m/bar) but median candle spacing is ${detectedIntervalMinutes}m.`
      );
    }
  }

  if (incompleteAggregatedBars > 0) {
    warnings.push(`${incompleteAggregatedBars} aggregated higher-timeframe candle(s) built from partial source bars.`);
  }

  const latestBar = bars[bars.length - 1];
  const latestTimeMs = Number.isFinite(latestBar?.time) ? latestBar.time : NaN;
  const latestBarTimeIso = Number.isFinite(latestTimeMs) ? new Date(latestTimeMs).toISOString() : null;

  const nowMs = referenceNowMs ?? Date.now();
  const ageMs = Number.isFinite(latestTimeMs) ? Math.max(0, nowMs - latestTimeMs) : null;
  const ageMinutes = ageMs !== null ? Number((ageMs / 60_000).toFixed(1)) : null;

  let freshness: DataQualityReport["freshness"] = isFixtureSource ? "historical_fixture" : "live";
  const { warnMs, staleMs } = stalenessThresholdsMs(timeframe);

  if (declaredFreshness === "unavailable") {
    freshness = "unavailable";
    errors.push("Market feed reported unavailable status.");
  } else if (enforceLiveFreshness || referenceNowMs !== undefined) {
    if (ageMs === null) {
      freshness = "unavailable";
      errors.push("Latest candle timestamp is missing or invalid.");
    } else if (ageMs > staleMs) {
      freshness = isFixtureSource && !enforceLiveFreshness && referenceNowMs === undefined ? "historical_fixture" : "stale";
      errors.push(
        `Market data is stale for ${timeframe.toUpperCase()}: latest candle is ${Math.round(ageMs / 60_000)}m old (threshold ${Math.round(staleMs / 60_000)}m).`
      );
    } else if (ageMs > warnMs || declaredFreshness === "delayed_fallback" || declaredFreshness === "delayed") {
      freshness = "delayed";
      warnings.push(
        `Market feed is slightly delayed (${Math.round((ageMs ?? 0) / 60_000)}m since latest ${timeframe.toUpperCase()} candle).`
      );
    }
  } else if (isFixtureSource || (ageMs !== null && ageMs > staleMs)) {
    freshness = "historical_fixture";
    if (!isFixtureSource) {
      warnings.push("Bars reflect historical/cached timestamps without live freshness enforcement.");
    }
  }

  if (htfBars !== undefined && htfBars.length > 0 && htfBars.length < 15) {
    warnings.push(`Higher-timeframe series only has ${htfBars.length} bars; HTF context confidence reduced.`);
  } else if (htfBars !== undefined && htfBars.length === 0) {
    warnings.push("Higher-timeframe candle series unavailable.");
  }

  const status: DataQualityReport["status"] =
    errors.length > 0 ? "DATA_ERROR" : warnings.length > 0 ? "DEGRADED" : "OK";

  return {
    status,
    freshness,
    barCount: bars.length,
    htfBarCount: Array.isArray(htfBars) ? htfBars.length : 0,
    latestBarTimeIso,
    ageMinutes,
    corruptBarCount,
    nonMonotonicCount,
    incompleteAggregatedBars,
    timeframeConsistent,
    detectedIntervalMinutes,
    expectedIntervalMinutes,
    isTradableData: status !== "DATA_ERROR",
    warnings,
    errors,
  };
}

export interface DealingZoneReport {
  relevantSwingHigh: number;
  relevantSwingLow: number;
  equilibrium: number;
  rangeValid: boolean;
  currentPrice: number;
  currentPriceLocation: DealingZoneClassification;
  proposedEntryLow: number | null;
  proposedEntryHigh: number | null;
  proposedReferencePrice: number | null;
  proposedZoneLocation: DealingZoneClassification | null;
  oteLow: number;
  oteHigh: number;
  oteSweetSpot705: number;
  inOteCurrentPrice: boolean;
  inOteProposedZone: boolean;
  zoneAlignedWithDirection: boolean | null;
  notes: string[];
}

export function classifyPriceInDealingRange(
  price: number,
  swingLow: number,
  swingHigh: number,
  eqTolerancePct = SCORING_METHODOLOGY.thresholds.equilibriumBandPct
): DealingZoneClassification {
  const span = swingHigh - swingLow;
  if (!Number.isFinite(price) || !Number.isFinite(span) || span <= 0) {
    return "Equilibrium";
  }
  const equilibrium = swingLow + 0.5 * span;
  const eqBuffer = span * (eqTolerancePct / 100);
  if (Math.abs(price - equilibrium) <= eqBuffer) {
    return "Equilibrium";
  }
  return price > equilibrium ? "Premium" : "Discount";
}

function roundZonePrice(n: number): number {
  if (!Number.isFinite(n)) return 0;
  if (Math.abs(n) >= 1000) return Number(n.toFixed(2));
  if (Math.abs(n) >= 10) return Number(n.toFixed(3));
  if (Math.abs(n) >= 1) return Number(n.toFixed(4));
  return Number(n.toFixed(6));
}

export function calculateDealingZone(params: {
  swingHigh: number;
  swingLow: number;
  currentPrice: number;
  directionBias?: "Bullish" | "Bearish" | "Neutral";
  proposedEntryLow?: number | null;
  proposedEntryHigh?: number | null;
  proposedTriggerPrice?: number | null;
  eqTolerancePct?: number;
}): DealingZoneReport {
  const {
    swingHigh,
    swingLow,
    currentPrice,
    directionBias = "Neutral",
    proposedEntryLow = null,
    proposedEntryHigh = null,
    proposedTriggerPrice = null,
    eqTolerancePct = SCORING_METHODOLOGY.thresholds.equilibriumBandPct,
  } = params;

  const notes: string[] = [];
  const validRange =
    Number.isFinite(swingHigh) &&
    Number.isFinite(swingLow) &&
    swingHigh > 0 &&
    swingLow > 0 &&
    swingHigh > swingLow;

  const safeHigh = validRange ? roundZonePrice(swingHigh) : roundZonePrice(Math.max(swingHigh || 0, swingLow || 0, currentPrice || 0));
  const safeLow = validRange ? roundZonePrice(swingLow) : roundZonePrice(Math.min(swingHigh || 0, swingLow || 0, currentPrice || 0));
  const span = Math.max(0, safeHigh - safeLow);
  const equilibrium = roundZonePrice(safeLow + 0.5 * span);

  if (!validRange) {
    notes.push("Dealing range invalid: swing high must be strictly greater than swing low.");
  }

  const currentPriceLocation = classifyPriceInDealingRange(currentPrice, safeLow, safeHigh, eqTolerancePct);

  const isBearishOte = directionBias === "Bearish";
  const oteLow = validRange
    ? roundZonePrice(isBearishOte ? safeLow + 0.618 * span : safeHigh - 0.786 * span)
    : safeLow;
  const oteHigh = validRange
    ? roundZonePrice(isBearishOte ? safeLow + 0.786 * span : safeHigh - 0.618 * span)
    : safeHigh;
  const oteSweetSpot705 = validRange
    ? roundZonePrice(isBearishOte ? safeLow + 0.705 * span : safeHigh - 0.705 * span)
    : equilibrium;

  const inOteCurrentPrice = validRange && currentPrice >= oteLow && currentPrice <= oteHigh;

  let cleanEntryLow =
    proposedEntryLow !== null && Number.isFinite(proposedEntryLow) && proposedEntryLow > 0
      ? roundZonePrice(proposedEntryLow)
      : null;
  let cleanEntryHigh =
    proposedEntryHigh !== null && Number.isFinite(proposedEntryHigh) && proposedEntryHigh > 0
      ? roundZonePrice(proposedEntryHigh)
      : null;
  if (cleanEntryLow !== null && cleanEntryHigh !== null && cleanEntryLow > cleanEntryHigh) {
    const tmp = cleanEntryLow;
    cleanEntryLow = cleanEntryHigh;
    cleanEntryHigh = tmp;
  }

  let proposedReferencePrice: number | null = null;
  if (proposedTriggerPrice !== null && Number.isFinite(proposedTriggerPrice) && proposedTriggerPrice > 0) {
    proposedReferencePrice = roundZonePrice(proposedTriggerPrice);
  } else if (cleanEntryLow !== null && cleanEntryHigh !== null) {
    proposedReferencePrice = roundZonePrice((cleanEntryLow + cleanEntryHigh) / 2);
  } else if (cleanEntryLow !== null) {
    proposedReferencePrice = cleanEntryLow;
  } else if (cleanEntryHigh !== null) {
    proposedReferencePrice = cleanEntryHigh;
  }

  const proposedZoneLocation =
    validRange && proposedReferencePrice !== null
      ? classifyPriceInDealingRange(proposedReferencePrice, safeLow, safeHigh, eqTolerancePct)
      : null;

  const inOteProposedZone =
    validRange && proposedReferencePrice !== null
      ? proposedReferencePrice >= oteLow && proposedReferencePrice <= oteHigh
      : false;

  if (proposedZoneLocation && proposedZoneLocation !== currentPriceLocation) {
    notes.push(
      `Current spot price is in ${currentPriceLocation} (${roundZonePrice(currentPrice)}), whereas the proposed analysis zone (${cleanEntryLow ?? proposedReferencePrice}–${cleanEntryHigh ?? proposedReferencePrice}) sits in ${proposedZoneLocation}.`
    );
  }

  let zoneAlignedWithDirection: boolean | null = null;
  if (proposedZoneLocation !== null && directionBias !== "Neutral") {
    if (directionBias === "Bullish") {
      zoneAlignedWithDirection = proposedZoneLocation === "Discount" || proposedZoneLocation === "Equilibrium";
      if (!zoneAlignedWithDirection) {
        notes.push(
          `Proposed Bullish entry zone (${proposedReferencePrice}) lies in Premium above Equilibrium (${equilibrium}), violating buy-in-discount discipline.`
        );
      }
    } else if (directionBias === "Bearish") {
      zoneAlignedWithDirection = proposedZoneLocation === "Premium" || proposedZoneLocation === "Equilibrium";
      if (!zoneAlignedWithDirection) {
        notes.push(
          `Proposed Bearish entry zone (${proposedReferencePrice}) lies in Discount below Equilibrium (${equilibrium}), violating sell-in-premium discipline.`
        );
      }
    }
  }

  return {
    relevantSwingHigh: safeHigh,
    relevantSwingLow: safeLow,
    equilibrium,
    rangeValid: validRange,
    currentPrice: roundZonePrice(currentPrice),
    currentPriceLocation,
    proposedEntryLow: cleanEntryLow,
    proposedEntryHigh: cleanEntryHigh,
    proposedReferencePrice,
    proposedZoneLocation,
    oteLow,
    oteHigh,
    oteSweetSpot705,
    inOteCurrentPrice,
    inOteProposedZone,
    zoneAlignedWithDirection,
    notes,
  };
}

export interface RiskRewardValidationResult {
  validGeometry: boolean;
  direction: "BUY" | "SELL";
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  invalidationLevel: number | null;
  riskDistance: number | null;
  reward1Distance: number | null;
  riskRewardRatio: number | null;
  meetsMinimumRr: boolean;
  errors: string[];
}

export function validateRiskRewardAndGeometry(params: {
  direction: "BUY" | "SELL";
  entryPrice: number | null | undefined;
  stopLoss: number | null | undefined;
  takeProfit1: number | null | undefined;
  takeProfit2?: number | null;
  takeProfit3?: number | null;
  invalidationLevel?: number | null;
  minRiskReward?: number;
}): RiskRewardValidationResult {
  const {
    direction,
    entryPrice,
    stopLoss,
    takeProfit1,
    takeProfit2 = null,
    takeProfit3 = null,
    invalidationLevel = null,
    minRiskReward = SCORING_METHODOLOGY.thresholds.minRiskReward,
  } = params;

  const errors: string[] = [];
  const e = entryPrice !== null && entryPrice !== undefined && Number.isFinite(entryPrice) && entryPrice > 0 ? entryPrice : null;
  const sl = stopLoss !== null && stopLoss !== undefined && Number.isFinite(stopLoss) && stopLoss > 0 ? stopLoss : null;
  const tp1 = takeProfit1 !== null && takeProfit1 !== undefined && Number.isFinite(takeProfit1) && takeProfit1 > 0 ? takeProfit1 : null;
  const tp2 = takeProfit2 !== null && takeProfit2 !== undefined && Number.isFinite(takeProfit2) && takeProfit2 > 0 ? takeProfit2 : null;
  const tp3 = takeProfit3 !== null && takeProfit3 !== undefined && Number.isFinite(takeProfit3) && takeProfit3 > 0 ? takeProfit3 : null;
  const inv = invalidationLevel !== null && invalidationLevel !== undefined && Number.isFinite(invalidationLevel) && invalidationLevel > 0 ? invalidationLevel : sl;

  if (e === null) errors.push("Valid entry reference price is missing.");
  if (sl === null) errors.push("Valid stop-loss price is missing.");
  if (tp1 === null) errors.push("Valid TP1 structural target is missing.");

  if (e === null || sl === null || tp1 === null) {
    return {
      validGeometry: false,
      direction,
      entryPrice: e,
      stopLoss: sl,
      takeProfit1: tp1,
      takeProfit2: tp2,
      takeProfit3: tp3,
      invalidationLevel: inv,
      riskDistance: null,
      reward1Distance: null,
      riskRewardRatio: null,
      meetsMinimumRr: false,
      errors,
    };
  }

  if (direction === "BUY") {
    if (sl >= e) errors.push(`BUY Stop Loss (${sl}) must be strictly below Entry (${e}).`);
    if (tp1 <= e) errors.push(`BUY TP1 (${tp1}) must be strictly above Entry (${e}).`);
    if (tp2 !== null && tp2 < tp1) errors.push(`BUY TP2 (${tp2}) cannot be below TP1 (${tp1}).`);
    if (tp3 !== null && tp2 !== null && tp3 < tp2) errors.push(`BUY TP3 (${tp3}) cannot be below TP2 (${tp2}).`);
    if (inv !== null && inv >= e) errors.push(`BUY invalidation (${inv}) must sit below Entry (${e}).`);
  } else {
    if (sl <= e) errors.push(`SELL Stop Loss (${sl}) must be strictly above Entry (${e}).`);
    if (tp1 >= e) errors.push(`SELL TP1 (${tp1}) must be strictly below Entry (${e}).`);
    if (tp2 !== null && tp2 > tp1) errors.push(`SELL TP2 (${tp2}) cannot be above TP1 (${tp1}).`);
    if (tp3 !== null && tp2 !== null && tp3 > tp2) errors.push(`SELL TP3 (${tp3}) cannot be above TP2 (${tp2}).`);
    if (inv !== null && inv <= e) errors.push(`SELL invalidation (${inv}) must sit above Entry (${e}).`);
  }

  const riskDistance = Math.abs(e - sl);
  const reward1Distance = Math.abs(tp1 - e);
  const rawRr = riskDistance > 1e-12 ? reward1Distance / riskDistance : 0;
  const riskRewardRatio = errors.length === 0 ? Number(rawRr.toFixed(2)) : null;
  const meetsMinimumRr = riskRewardRatio !== null && riskRewardRatio >= minRiskReward;

  if (errors.length === 0 && !meetsMinimumRr) {
    errors.push(`Risk-to-reward ratio ${riskRewardRatio}:1 is below the ${minRiskReward.toFixed(1)}:1 minimum.`);
  }

  return {
    validGeometry: errors.filter((m) => !m.includes("minimum")).length === 0,
    direction,
    entryPrice: e,
    stopLoss: sl,
    takeProfit1: tp1,
    takeProfit2: tp2,
    takeProfit3: tp3,
    invalidationLevel: inv,
    riskDistance: riskDistance > 0 ? riskDistance : null,
    reward1Distance: reward1Distance > 0 ? reward1Distance : null,
    riskRewardRatio,
    meetsMinimumRr,
    errors,
  };
}

export interface InstitutionalGateResult {
  passed: boolean;
  minDirectionalConfidence: number;
  minSetupQuality: number;
  minRiskReward: number;
  passedCriteria: string[];
  failedCriteria: string[];
  mandatoryFailures: string[];
  confirmationPending: string[];
  scoringNote: string;
}

export interface PublicationEligibility {
  canSavePrivateReview: boolean;
  canPublishEducationalBreakdown: boolean;
  canPublishApprovedSignal: boolean;
  allowedTracks: PublicationTrack[];
  blockedReason: string | null;
  blockedReasons: string[];
}

export interface QualificationEvaluation {
  directionalConfidence: number;
  setupQuality: number;
  institutionalGate: InstitutionalGateResult;
  dataQuality: DataQualityReport;
  dealingZone: DealingZoneReport;
  riskReward: RiskRewardValidationResult | null;
  finalStatus: AnalysisDecisionStatus;
  publicationEligibility: PublicationEligibility;
  scoringMethodology: ScoringMethodologyDoc;
}

export function evaluatePublicationEligibility(params: {
  finalStatus: AnalysisDecisionStatus;
  institutionalGate: InstitutionalGateResult;
  dataQuality: DataQualityReport;
  riskReward?: RiskRewardValidationResult | null;
}): PublicationEligibility {
  const { finalStatus, institutionalGate, dataQuality, riskReward } = params;
  const blockedReasons: string[] = [];

  if (dataQuality.status === "DATA_ERROR") {
    blockedReasons.push(...(dataQuality.errors.length > 0 ? dataQuality.errors : ["Market data validation failed (DATA_ERROR)."]));
  }
  if (finalStatus !== "QUALIFIED") {
    blockedReasons.push(`Analysis status is ${finalStatus}; only QUALIFIED analyses may publish as Approved Signals.`);
  }
  if (!institutionalGate.passed) {
    blockedReasons.push(...institutionalGate.failedCriteria);
  }
  if (riskReward && (!riskReward.validGeometry || !riskReward.meetsMinimumRr)) {
    blockedReasons.push(...riskReward.errors);
  }

  const dedupedBlocked = Array.from(new Set(blockedReasons.filter(Boolean)));
  const canPublishApprovedSignal =
    finalStatus === "QUALIFIED" &&
    institutionalGate.passed &&
    dataQuality.status !== "DATA_ERROR" &&
    dedupedBlocked.length === 0;

  const canPublishEducationalBreakdown =
    dataQuality.status !== "DATA_ERROR" &&
    ["QUALIFIED", "AWAITING_CONFIRMATION", "REJECTED", "INVALIDATED", "EXPIRED"].includes(finalStatus);

  const allowedTracks: PublicationTrack[] = ["private_review"];
  if (canPublishEducationalBreakdown) allowedTracks.push("educational_breakdown");
  if (canPublishApprovedSignal) allowedTracks.push("approved_signal");

  return {
    canSavePrivateReview: true,
    canPublishEducationalBreakdown,
    canPublishApprovedSignal,
    allowedTracks,
    blockedReason: canPublishApprovedSignal ? null : dedupedBlocked[0] || `Blocked (${finalStatus}).`,
    blockedReasons: dedupedBlocked,
  };
}

export function qualifyTradingAnalysis(params: {
  directionBias: "Bullish" | "Bearish" | "Neutral";
  proposedDirection: "BUY" | "SELL" | "NO TRADE";
  directionalConfidence: number;
  htfBias: "Bullish" | "Bearish" | "Neutral";
  timeframe: string;
  htfTimeframe?: string;
  dataQuality: DataQualityReport;
  dealingZone: DealingZoneReport;
  hasStructureEvidence: boolean;
  structureDescription?: string;
  hasFvgOrZoneEvidence: boolean;
  hasLiquidityEvidence: boolean;
  entryPrice?: number | null;
  stopLoss?: number | null;
  takeProfit1?: number | null;
  takeProfit2?: number | null;
  takeProfit3?: number | null;
  invalidationLevel?: number | null;
  confirmationPending?: string[];
  methodologyConflictBlocked?: boolean;
  macroCautionBlocked?: boolean;
  macroCautionReason?: string;
  invalidated?: boolean;
  invalidationReason?: string;
  expired?: boolean;
  expirationReason?: string;
  minDirectionalConfidence?: number;
  minSetupQuality?: number;
  minRiskReward?: number;
}): QualificationEvaluation {
  const minDir = params.minDirectionalConfidence ?? SCORING_METHODOLOGY.thresholds.minDirectionalConfidence;
  const minSetup = params.minSetupQuality ?? SCORING_METHODOLOGY.thresholds.minSetupQuality;
  const minRr = params.minRiskReward ?? SCORING_METHODOLOGY.thresholds.minRiskReward;

  const directionalConfidence = Math.max(0, Math.min(100, Math.round(params.directionalConfidence || 0)));
  const passedCriteria: string[] = [];
  const failedCriteria: string[] = [];
  const mandatoryFailures: string[] = [];
  const confirmationPending = [...(params.confirmationPending ?? [])].filter(Boolean);

  // 1. Market data quality & timeframe validation
  if (params.dataQuality.isTradableData) {
    passedCriteria.push(
      `Market data verified (${params.dataQuality.barCount} ${params.timeframe.toUpperCase()} bars · ${params.dataQuality.freshness})`
    );
  } else {
    const errText = params.dataQuality.errors.join("; ") || "Market data unavailable or corrupt.";
    failedCriteria.push(errText);
    mandatoryFailures.push(errText);
  }

  // 2. Directional clarity & HTF consistency
  const activeDir: "BUY" | "SELL" | null =
    params.proposedDirection === "BUY" || params.proposedDirection === "SELL"
      ? params.proposedDirection
      : params.directionBias === "Bullish"
        ? "BUY"
        : params.directionBias === "Bearish"
          ? "SELL"
          : null;

  if (params.directionBias === "Neutral" || activeDir === null) {
    const msg = "Directional bias is Neutral — no decisive bullish or bearish order-flow bias.";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  } else {
    passedCriteria.push(`Primary directional bias: ${params.directionBias}`);
  }

  if (params.methodologyConflictBlocked) {
    const msg = "Methodological conflict across ICT, SMC, and Quantitative engines.";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  } else if (params.directionBias !== "Neutral") {
    passedCriteria.push("Methodological alignment verified without direct conflict.");
  }

  const htfOpposes =
    activeDir !== null &&
    params.htfBias !== "Neutral" &&
    ((activeDir === "BUY" && params.htfBias === "Bearish") ||
      (activeDir === "SELL" && params.htfBias === "Bullish"));

  if (htfOpposes) {
    const msg = `Higher-timeframe bias (${(params.htfTimeframe || "HTF").toUpperCase()}: ${params.htfBias}) directly opposes ${activeDir}.`;
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  } else if (activeDir !== null && params.htfBias !== "Neutral") {
    passedCriteria.push(`HTF (${(params.htfTimeframe || "HTF").toUpperCase()}) aligned ${params.htfBias}.`);
  }

  if (directionalConfidence >= minDir) {
    passedCriteria.push(`Directional heuristic score ${directionalConfidence}/100 (>= ${minDir}).`);
  } else {
    const msg = `Directional confidence ${directionalConfidence}/100 is below ${minDir}/100 threshold.`;
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  }

  // 3. Structure evidence (BOS/MSS/CHOCH)
  if (params.hasStructureEvidence) {
    passedCriteria.push(params.structureDescription || "Verified BOS / MSS / CHOCH market structure evidence.");
  } else {
    const msg = "No verified BOS, MSS, or CHOCH market-structure shift supporting the setup.";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  }

  // 4. Dealing zone validation (STRICTLY using proposed zone location, not spot price location)
  if (!params.dealingZone.rangeValid) {
    const msg = "Dealing range is invalid (relevant swing high <= swing low).";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  } else if (params.dealingZone.zoneAlignedWithDirection === false) {
    const msg = `Proposed entry zone (${params.dealingZone.proposedZoneLocation}) opposes ${activeDir} dealing-zone discipline.`;
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  } else if (params.dealingZone.proposedZoneLocation !== null) {
    passedCriteria.push(
      `Proposed entry zone located in ${params.dealingZone.proposedZoneLocation}${params.dealingZone.inOteProposedZone ? " (OTE pocket)" : ""} (Spot currently ${params.dealingZone.currentPriceLocation}).`
    );
  }

  // 5. FVG / Zone + Liquidity evidence
  if (params.hasFvgOrZoneEvidence) {
    passedCriteria.push("Active unmitigated FVG / Order Block / Institutional POI present.");
  } else {
    const msg = "No unmitigated Fair Value Gap or Institutional Order Block POI found.";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  }

  if (params.hasLiquidityEvidence) {
    passedCriteria.push("Liquidity sweep / pool draw target identified.");
  } else {
    failedCriteria.push("No clear liquidity sweep or structural liquidity draw detected.");
  }

  // 6. Geometry, Invalidation & Risk/Reward arithmetic
  const rrResult =
    activeDir !== null
      ? validateRiskRewardAndGeometry({
          direction: activeDir,
          entryPrice: params.entryPrice,
          stopLoss: params.stopLoss,
          takeProfit1: params.takeProfit1,
          takeProfit2: params.takeProfit2,
          takeProfit3: params.takeProfit3,
          invalidationLevel: params.invalidationLevel,
          minRiskReward: minRr,
        })
      : null;

  if (!rrResult) {
    const msg = "No directional entry, stop-loss, or take-profit bracket defined.";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  } else if (!rrResult.validGeometry) {
    for (const err of rrResult.errors) {
      failedCriteria.push(err);
      mandatoryFailures.push(err);
    }
  } else if (!rrResult.meetsMinimumRr) {
    const msg = `Structural Risk/Reward ${rrResult.riskRewardRatio}:1 is below ${minRr.toFixed(1)}:1 minimum.`;
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  } else {
    passedCriteria.push(
      `Valid SL/Entry/TP geometry & structural invalidation (${rrResult.riskRewardRatio}:1 R:R >= ${minRr.toFixed(1)}:1).`
    );
  }

  // 7. Macro hazard check
  if (params.macroCautionBlocked) {
    const msg = params.macroCautionReason || "High-impact macro event window requires confirmation hold.";
    confirmationPending.push(msg);
  }

  // 8. Independent Setup Quality Heuristic Score (0–100)
  // Deliberately separated from directionalConfidence so high directional conviction + broken setup hygiene stays low.
  let setupScore = 0;
  if (params.dataQuality.status === "OK") setupScore += 20;
  else if (params.dataQuality.status === "DEGRADED") setupScore += 10;

  if (params.hasStructureEvidence) setupScore += 15;
  if (params.hasFvgOrZoneEvidence) setupScore += 15;
  if (params.hasLiquidityEvidence) setupScore += 12;

  if (params.dealingZone.rangeValid && params.dealingZone.zoneAlignedWithDirection) {
    setupScore += params.dealingZone.inOteProposedZone ? 16 : 12;
  }

  if (rrResult?.validGeometry && rrResult.riskRewardRatio !== null) {
    if (rrResult.riskRewardRatio >= 2.5) setupScore += 15;
    else if (rrResult.riskRewardRatio >= minRr) setupScore += 12;
    else if (rrResult.riskRewardRatio >= 1.5) setupScore += 5;
  }

  if (!htfOpposes && params.htfBias !== "Neutral" && activeDir !== null) {
    setupScore += 7;
  }

  if (params.methodologyConflictBlocked) setupScore = Math.min(setupScore, 35);
  if (htfOpposes) setupScore = Math.min(setupScore, 48);
  if (!rrResult?.validGeometry) setupScore = Math.min(setupScore, 40);
  if (params.dealingZone.zoneAlignedWithDirection === false) setupScore = Math.min(setupScore, 55);
  if (!params.dataQuality.isTradableData) setupScore = 0;

  const setupQuality = Math.max(0, Math.min(100, Math.round(setupScore)));

  if (setupQuality >= minSetup) {
    passedCriteria.push(`Setup quality heuristic ${setupQuality}/100 (>= ${minSetup}).`);
  } else {
    const msg = `Setup quality score ${setupQuality}/100 is below ${minSetup}/100 qualification minimum.`;
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  }

  // Check if price already breached invalidation BEFORE fill
  let breachedInvalidation = Boolean(params.invalidated);
  let breachReason = params.invalidationReason || "";
  if (
    !breachedInvalidation &&
    activeDir !== null &&
    rrResult?.invalidationLevel !== null &&
    rrResult?.invalidationLevel !== undefined &&
    Number.isFinite(params.dealingZone.currentPrice) &&
    params.dealingZone.currentPrice > 0
  ) {
    if (activeDir === "BUY" && params.dealingZone.currentPrice <= rrResult.invalidationLevel) {
      breachedInvalidation = true;
      breachReason = `Live price (${params.dealingZone.currentPrice}) already breached BUY invalidation (${rrResult.invalidationLevel}).`;
    } else if (activeDir === "SELL" && params.dealingZone.currentPrice >= rrResult.invalidationLevel) {
      breachedInvalidation = true;
      breachReason = `Live price (${params.dealingZone.currentPrice}) already breached SELL invalidation (${rrResult.invalidationLevel}).`;
    }
  }

  if (breachedInvalidation) {
    const msg = breachReason || "Setup invalidation condition breached.";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  }
  if (params.expired) {
    const msg = params.expirationReason || "Analysis setup validity window expired.";
    failedCriteria.push(msg);
    mandatoryFailures.push(msg);
  }

  const dedupedPassed = Array.from(new Set(passedCriteria));
  const dedupedFailed = Array.from(new Set(failedCriteria));
  const dedupedMandatory = Array.from(new Set(mandatoryFailures));
  const dedupedPending = Array.from(new Set(confirmationPending));

  let finalStatus: AnalysisDecisionStatus;
  if (!params.dataQuality.isTradableData) {
    finalStatus = "DATA_ERROR";
  } else if (breachedInvalidation) {
    finalStatus = "INVALIDATED";
  } else if (params.expired) {
    finalStatus = "EXPIRED";
  } else if (dedupedMandatory.length > 0) {
    finalStatus = "REJECTED";
  } else if (dedupedPending.length > 0) {
    finalStatus = "AWAITING_CONFIRMATION";
  } else {
    finalStatus = "QUALIFIED";
  }

  const institutionalGate: InstitutionalGateResult = {
    passed: finalStatus === "QUALIFIED",
    minDirectionalConfidence: minDir,
    minSetupQuality: minSetup,
    minRiskReward: minRr,
    passedCriteria: dedupedPassed,
    failedCriteria: dedupedFailed,
    mandatoryFailures: dedupedMandatory,
    confirmationPending: dedupedPending,
    scoringNote: SCORING_METHODOLOGY.disclaimer,
  };

  const publicationEligibility = evaluatePublicationEligibility({
    finalStatus,
    institutionalGate,
    dataQuality: params.dataQuality,
    riskReward: rrResult,
  });

  return {
    directionalConfidence,
    setupQuality,
    institutionalGate,
    dataQuality: params.dataQuality,
    dealingZone: params.dealingZone,
    riskReward: rrResult,
    finalStatus,
    publicationEligibility,
    scoringMethodology: SCORING_METHODOLOGY,
  };
}

export interface NormalizedAiSetupFields {
  valid: boolean;
  symbol: string;
  timeframe: string;
  direction: "BUY" | "SELL" | "NO TRADE";
  entryLow: number | null;
  entryHigh: number | null;
  triggerPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  invalidationLevel: number | null;
  confidenceScore: number;
  errors: string[];
}

function toFinitePositive(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) && val > 0 ? val : null;
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    if (!cleaned) return null;
    const n = Number(cleaned[0]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

export function validateAndNormalizeAiQualificationInput(raw: unknown): NormalizedAiSetupFields {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") {
    return {
      valid: false,
      symbol: "",
      timeframe: "",
      direction: "NO TRADE",
      entryLow: null,
      entryHigh: null,
      triggerPrice: null,
      stopLoss: null,
      takeProfit1: null,
      takeProfit2: null,
      takeProfit3: null,
      invalidationLevel: null,
      confidenceScore: 0,
      errors: ["AI output payload is missing or malformed (expected JSON object)."],
    };
  }

  const obj = raw as Record<string, unknown>;
  const symbol = typeof obj.symbol === "string" ? obj.symbol.trim().toUpperCase() : "";
  const timeframe = typeof obj.timeframe === "string" ? obj.timeframe.trim() : "";

  const rawDir = String(obj.action ?? obj.direction ?? "").trim().toUpperCase();
  const direction: "BUY" | "SELL" | "NO TRADE" =
    rawDir === "BUY" || rawDir === "LONG" || rawDir === "BULLISH"
      ? "BUY"
      : rawDir === "SELL" || rawDir === "SHORT" || rawDir === "BEARISH"
        ? "SELL"
        : "NO TRADE";

  const entryZoneObj =
    obj.entryZone && typeof obj.entryZone === "object" ? (obj.entryZone as Record<string, unknown>) : null;
  let entryLow = toFinitePositive(entryZoneObj?.low ?? obj.entryLow ?? obj.entryPrice ?? obj.entry);
  let entryHigh = toFinitePositive(entryZoneObj?.high ?? obj.entryHigh ?? obj.entryPrice ?? obj.entry);
  let triggerPrice = toFinitePositive(entryZoneObj?.triggerPrice ?? obj.triggerPrice ?? obj.entryPrice ?? obj.entry);

  if (entryLow !== null && entryHigh !== null && entryLow > entryHigh) {
    const tmp = entryLow;
    entryLow = entryHigh;
    entryHigh = tmp;
  }
  if (triggerPrice === null && entryLow !== null && entryHigh !== null) {
    triggerPrice = Number(((entryLow + entryHigh) / 2).toFixed(6));
  }

  const stopLoss = toFinitePositive(obj.stopLoss ?? obj.sl);
  const takeProfit1 = toFinitePositive(obj.takeProfit1 ?? obj.tp1 ?? obj.takeProfit);
  const takeProfit2 = toFinitePositive(obj.takeProfit2 ?? obj.tp2);
  const takeProfit3 = toFinitePositive(obj.takeProfit3 ?? obj.tp3);
  const invalidationLevel = toFinitePositive(obj.keyInvalidationLevel ?? obj.invalidationLevel ?? stopLoss);

  const rawConf = Number(obj.confidenceScore ?? obj.directionalConfidence ?? obj.confidence ?? 0);
  const confidenceScore = Number.isFinite(rawConf) ? Math.max(0, Math.min(100, Math.round(rawConf))) : 0;

  if (!symbol) errors.push("AI output is missing instrument symbol.");
  if (direction !== "NO TRADE") {
    if (triggerPrice === null) errors.push("AI directional setup is missing valid entry price.");
    if (stopLoss === null) errors.push("AI directional setup is missing valid stop-loss price.");
    if (takeProfit1 === null) errors.push("AI directional setup is missing valid TP1 target.");
    if (triggerPrice !== null && stopLoss !== null && takeProfit1 !== null) {
      const geom = validateRiskRewardAndGeometry({
        direction,
        entryPrice: triggerPrice,
        stopLoss,
        takeProfit1,
        takeProfit2,
        takeProfit3,
        invalidationLevel,
      });
      if (!geom.validGeometry) {
        errors.push(...geom.errors);
      }
    }
  }

  return {
    valid: errors.length === 0,
    symbol,
    timeframe,
    direction,
    entryLow,
    entryHigh,
    triggerPrice,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    invalidationLevel,
    confidenceScore,
    errors,
  };
}
