import type {
  AnalysisDecisionStatus,
  DataQualityReport,
  DealingZoneReport,
} from "./analysisQualification.js";
import type { IctAnalysisReport } from "./ictEngine.js";
import type { Timeframe } from "./marketData.js";

export const SHORT_TERM_TARGET_CATEGORIES = [10, 20, 30, 40, 50, 60, 70] as const;
export type ShortTermTargetCategoryPips = (typeof SHORT_TERM_TARGET_CATEGORIES)[number];

export type DirectionalConclusion =
  | "BUY CANDIDATE"
  | "SELL CANDIDATE"
  | "NEUTRAL"
  | "NO VALID SETUP";

export type EntryOpportunityState =
  | "CURRENT_OPPORTUNITY"
  | "CONDITIONAL_AWAITING_CONFIRMATION"
  | "ZONE_NOT_REACHED"
  | "EXPIRED_OPPORTUNITY"
  | "INVALIDATED_SETUP";

export type SetupQualityClassification =
  | "Exceptional setup quality"
  | "Strong setup quality"
  | "Moderate setup quality"
  | "Weak setup quality";

export type ShortTermFinalVerdict =
  | "STRONG CANDIDATE"
  | "CONDITIONAL CANDIDATE"
  | "WAIT FOR BETTER ENTRY"
  | "NO VALID SETUP";

export interface TargetCategoryEvaluation {
  pips: ShortTermTargetCategoryPips;
  priceDistance: number;
  targetPrice: number | null;
  feasible: boolean;
  atrMultiple: number | null;
  costDragPct: number | null;
  impliedRr: number | null;
  withinStructureRunway: boolean;
  reason: string;
}

export interface RealisticTargetSelection {
  selectedTargetPips: ShortTermTargetCategoryPips | null;
  selectedTargetPrice: number | null;
  targetBandLabel: string;
  realisticRangePips: { min: number; max: number };
  atrPips: number;
  estimatedSpreadPips: number;
  transactionCostPips: number;
  totalRoundTurnCostPips: number;
  distanceToNextStructurePips: number | null;
  sessionVolatilityFactor: number;
  evaluations: TargetCategoryEvaluation[];
  rationale: string;
}

export interface EntryPrecisionResult {
  entryState: EntryOpportunityState;
  entryStateLabel: string;
  currentPrice: number;
  entryLow: number | null;
  entryHigh: number | null;
  triggerPrice: number | null;
  distanceFromCurrentPrice: number | null;
  distanceInPips: number | null;
  distanceAtrMultiple: number | null;
  chasingDetected: boolean;
  obsoleteZoneDetected: boolean;
  entryPrecisionScore: number;
  reason: string;
}

export interface EvidenceArgument {
  factor: string;
  detail: string;
  weight: number;
  source: "structure" | "liquidity" | "zone" | "indicator" | "mtf" | "macro";
}

export interface DualDirectionEvaluation {
  bullishEvidence: EvidenceArgument[];
  bearishEvidence: EvidenceArgument[];
  bullishStrength: number;
  bearishStrength: number;
  edgeDelta: number;
  dominantStructure: "Bullish" | "Bearish" | "Ranging / Neutral";
  contradictoryEvidence: boolean;
  conclusion: DirectionalConclusion;
  rationale: string;
}

export interface MacroEventAssessment {
  detectedCategories: string[];
  highImpactRisk: boolean;
  uncertaintyWarning: string | null;
  volatilityBias: "elevated" | "normal" | "uncertain";
  activeEvents: Array<{
    title: string;
    category: string;
    impact: string;
    timestamp: string;
    actual?: string;
    forecast?: string;
    previous?: string;
    surpriseInterpretation: string;
  }>;
  guidance: string;
}

export interface MultiTimeframeTierDetail {
  timeframe: Timeframe;
  role: "broader_structure" | "directional_context" | "setup_identification" | "entry_refinement" | "confirmation";
  bias: "Bullish" | "Bearish" | "Neutral";
  structureEvent: string;
  atrPips: number | null;
  available: boolean;
  note: string;
}

export interface MultiTimeframeStackReport {
  tiers: MultiTimeframeTierDetail[];
  alignedCount: number;
  activeTierCount: number;
  agreements: string[];
  disagreements: string[];
  ltfOverrideDetected: boolean;
  summary: string;
}

export interface SixDimensionScores {
  directionalConfidence: number;
  setupQuality: number;
  entryPrecision: number;
  marketStructureAlignment: number;
  dataReliability: number;
  riskToRewardSuitability: number;
  classification: SetupQualityClassification;
  classificationBand: "90-100" | "80-89" | "70-79" | "Below 70";
  disclaimer: string;
}

export interface ShortTermAnalysisReport {
  version: "dpx-short-term-v1";
  marketInfo: {
    instrument: string;
    assetClass: string;
    currentPrice: number;
    dataSource: string;
    lastCandleTimestamp: string;
    analysisTimeframe: Timeframe;
    marketSession: string;
    sessionOpen: boolean;
    candleGapCount: number;
    isDelayed: boolean;
    feedFreshness: string;
  };
  marketStructure: {
    overallCondition: string;
    historicalStructure: string[];
    currentStructure: string[];
    importantLiquidityLevels: string[];
    supportResistanceLevels: string[];
    ictSmcObservations: string[];
    mitigatedOrBrokenCount: number;
  };
  opportunity: {
    conclusion: DirectionalConclusion;
    action: "BUY" | "SELL" | "NO TRADE";
    proposedEntryZone: string;
    distanceFromCurrentPrice: number | null;
    distanceInPips: number | null;
    distanceAtrMultiple: number | null;
    entryState: EntryOpportunityState;
    entryStateLabel: string;
    selectedTargetCategoryPips: ShortTermTargetCategoryPips | null;
    targetSelection: RealisticTargetSelection;
    invalidationLevel: number | null;
    potentialTargets: {
      tp1: number | null;
      tp2: number | null;
      tp3: number | null;
    };
    riskRewardRatio: number | null;
    estimatedDuration: string;
    requiredConfirmation: string[];
    invalidationConditions: string[];
  };
  quality: {
    scores: SixDimensionScores;
    mainSupportingEvidence: string[];
    mainOpposingEvidence: string[];
  };
  dualDirectionCase: DualDirectionEvaluation;
  macroEventRisk: MacroEventAssessment;
  mtfStack: MultiTimeframeStackReport;
  finalVerdict: ShortTermFinalVerdict;
  finalVerdictReason: string;
  educationalNotice: string;
}

export interface ContinuousReassessmentDiff {
  originalSnapshotId: string;
  updatedSnapshotId: string;
  originalTimestamp: string;
  updatedTimestamp: string;
  originalVerdict: string;
  updatedVerdict: string;
  originalAction: "BUY" | "SELL" | "NO TRADE";
  updatedAction: "BUY" | "SELL" | "NO TRADE";
  originalEntryState: EntryOpportunityState | null;
  updatedEntryState: EntryOpportunityState;
  originalStillValid: boolean;
  validityExplanation: string;
  priceChangePips: number | null;
  atrChangePct: number | null;
  whatChanged: string[];
  whyItChanged: string[];
  scoreDeltas: {
    directionalConfidence: number;
    setupQuality: number;
    entryPrecision: number;
    marketStructureAlignment: number;
    dataReliability: number;
    riskToRewardSuitability: number;
  };
}

export const ANALYTICAL_SCORING_DISCLAIMER =
  "Scores and classifications are deterministic analytical ratings for educational and paper-trading review. They are NOT guaranteed win probabilities and do not promise profits.";

export const EDUCATIONAL_SHORT_TERM_NOTICE =
  "Educational market analysis & demo/paper-trading research only. No profits are promised and no unverified win rate is claimed.";

export function priceToPips(priceDelta: number, pipSize: number): number {
  if (!Number.isFinite(priceDelta) || !Number.isFinite(pipSize) || pipSize <= 0) return 0;
  return Number((Math.abs(priceDelta) / pipSize).toFixed(2));
}

export function pipsToPrice(pips: number, pipSize: number): number {
  if (!Number.isFinite(pips) || !Number.isFinite(pipSize) || pipSize <= 0) return 0;
  return Number((pips * pipSize).toFixed(6));
}

export function roundPriceByPip(price: number, pipSize: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const decimals =
    pipSize >= 1
      ? 2
      : pipSize >= 0.1
        ? 2
        : pipSize >= 0.01
          ? 3
          : pipSize >= 0.001
            ? 3
            : 5;
  return Number(price.toFixed(decimals));
}

export function resolveSessionVolatilityFactor(session: string): number {
  const s = String(session || "").toLowerCase();
  if (s.includes("overlap") || (s.includes("london") && s.includes("new york"))) return 1.25;
  if (s.includes("london") || s.includes("new york")) return 1.05;
  if (s.includes("24/7") || s.includes("crypto")) return 1.1;
  if (s.includes("asia") || s.includes("tokyo") || s.includes("sydney")) return 0.72;
  if (s.includes("closed") || s.includes("weekend")) return 0.4;
  return 0.9;
}

function timeframeTargetCapMultiple(timeframe: Timeframe): { minAtr: number; maxAtr: number; maxPipsCap: number } {
  switch (timeframe) {
    case "1m":
      return { minAtr: 1.0, maxAtr: 3.5, maxPipsCap: 25 };
    case "3m":
      return { minAtr: 1.0, maxAtr: 3.5, maxPipsCap: 35 };
    case "5m":
      return { minAtr: 1.0, maxAtr: 3.2, maxPipsCap: 45 };
    case "15m":
      return { minAtr: 0.9, maxAtr: 3.0, maxPipsCap: 60 };
    case "30m":
      return { minAtr: 0.85, maxAtr: 2.8, maxPipsCap: 70 };
    case "1h":
      return { minAtr: 0.75, maxAtr: 2.6, maxPipsCap: 70 };
    default:
      return { minAtr: 0.65, maxAtr: 2.5, maxPipsCap: 70 };
  }
}

export function classifySetupQualityScore(score: number): {
  classification: SetupQualityClassification;
  classificationBand: SixDimensionScores["classificationBand"];
} {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  if (s >= 90) return { classification: "Exceptional setup quality", classificationBand: "90-100" };
  if (s >= 80) return { classification: "Strong setup quality", classificationBand: "80-89" };
  if (s >= 70) return { classification: "Moderate setup quality", classificationBand: "70-79" };
  return { classification: "Weak setup quality", classificationBand: "Below 70" };
}

/**
 * Deterministically evaluates all 7 short-term target categories (10–70 pips)
 * against volatility (ATR), structure runway, spread/transaction costs, session, and timeframe.
 */
export function selectRealisticShortTermTarget(params: {
  direction: "BUY" | "SELL" | "NO TRADE";
  entryPrice: number;
  stopLoss: number | null;
  pipSize: number;
  atr: number;
  timeframe: Timeframe;
  marketSession: string;
  estimatedSpreadPips?: number;
  transactionCostPips?: number;
  distanceToNextStructurePips?: number | null;
  minAllowedRr?: number;
  minPreferredPips?: number;
  maxPreferredPips?: number;
}): RealisticTargetSelection {
  const pipSize = params.pipSize > 0 ? params.pipSize : 0.0001;
  const atrPips = params.atr > 0 ? priceToPips(params.atr, pipSize) : 0;
  const estimatedSpreadPips = Math.max(
    0.1,
    Number.isFinite(Number(params.estimatedSpreadPips)) ? Number(params.estimatedSpreadPips) : 1.2
  );
  const transactionCostPips = Math.max(
    0,
    Number.isFinite(Number(params.transactionCostPips)) ? Number(params.transactionCostPips) : 0.4
  );
  const totalCostPips = Number((estimatedSpreadPips + transactionCostPips).toFixed(2));
  const sessionFactor = resolveSessionVolatilityFactor(params.marketSession);
  const tfCaps = timeframeTargetCapMultiple(params.timeframe);
  const minRr = Number.isFinite(Number(params.minAllowedRr)) ? Number(params.minAllowedRr) : 1.5;
  const structureCapPips =
    params.distanceToNextStructurePips !== null &&
    params.distanceToNextStructurePips !== undefined &&
    Number.isFinite(params.distanceToNextStructurePips) &&
    params.distanceToNextStructurePips > 0
      ? Number(params.distanceToNextStructurePips.toFixed(1))
      : null;

  const stopDistancePips =
    params.stopLoss !== null && params.entryPrice > 0
      ? priceToPips(params.entryPrice - params.stopLoss, pipSize)
      : 0;

  const effectiveMaxPips = Math.min(
    70,
    tfCaps.maxPipsCap,
    params.maxPreferredPips && params.maxPreferredPips >= 10 ? params.maxPreferredPips : 70
  );
  const effectiveMinPips = Math.max(
    10,
    params.minPreferredPips && params.minPreferredPips <= 70 ? params.minPreferredPips : 10
  );

  // Max realistic move allowed by current ATR * session * timeframe
  const volatilityCeilingPips =
    atrPips > 0 ? Number((atrPips * tfCaps.maxAtr * sessionFactor).toFixed(1)) : 0;

  const evaluations: TargetCategoryEvaluation[] = SHORT_TERM_TARGET_CATEGORIES.map((pips) => {
    const priceDistance = pipsToPrice(pips, pipSize);
    const targetPrice =
      params.direction === "BUY" && params.entryPrice > 0
        ? roundPriceByPip(params.entryPrice + priceDistance, pipSize)
        : params.direction === "SELL" && params.entryPrice > 0
          ? roundPriceByPip(params.entryPrice - priceDistance, pipSize)
          : null;

    const atrMultiple = atrPips > 0 ? Number((pips / atrPips).toFixed(2)) : null;
    const costDragPct = pips > 0 ? Number(((totalCostPips / pips) * 100).toFixed(1)) : null;
    const impliedRr =
      stopDistancePips > 0 ? Number(((pips - totalCostPips) / (stopDistancePips + totalCostPips * 0.25)).toFixed(2)) : null;
    const withinStructureRunway = structureCapPips === null ? true : pips <= structureCapPips * 1.08;

    let feasible = true;
    const blockers: string[] = [];

    if (pips < effectiveMinPips || pips > effectiveMaxPips) {
      feasible = false;
      blockers.push(`Outside configured ${effectiveMinPips}–${effectiveMaxPips}p window`);
    }
    if (costDragPct !== null && costDragPct > 25) {
      feasible = false;
      blockers.push(`Cost drag too high (${costDragPct}% of target eaten by ${totalCostPips}p spread/fees)`);
    }
    if (atrPips <= 0) {
      feasible = false;
      blockers.push("ATR unavailable to validate volatility feasibility");
    } else if (pips > volatilityCeilingPips) {
      feasible = false;
      blockers.push(`Exceeds ${tfCaps.maxAtr}× ATR session ceiling (${volatilityCeilingPips}p)`);
    }
    if (!withinStructureRunway && structureCapPips !== null) {
      feasible = false;
      blockers.push(`Blocked by nearby structure/liquidity (${structureCapPips}p away)`);
    }
    if (stopDistancePips > 0 && impliedRr !== null && impliedRr < minRr) {
      feasible = false;
      blockers.push(`Net R:R ${impliedRr}:1 below ${minRr.toFixed(1)}:1 minimum after costs`);
    }

    return {
      pips,
      priceDistance,
      targetPrice,
      feasible,
      atrMultiple,
      costDragPct,
      impliedRr,
      withinStructureRunway,
      reason: feasible
        ? `Realistic (${atrMultiple ?? "—"}× ATR, ${costDragPct ?? 0}% cost drag${impliedRr !== null ? `, net R:R ${impliedRr}:1` : ""})`
        : blockers.join("; "),
    };
  });

  const feasibleOptions = evaluations.filter((e) => e.feasible);

  // Choose the best realistic target: sweet spot around 1.4x–2.3x ATR, favoring clean R:R without stretching
  let selected: TargetCategoryEvaluation | null = null;
  if (feasibleOptions.length > 0) {
    const sweetSpotPips = Math.max(20, Math.min(50, atrPips * 1.8 * sessionFactor));
    selected = feasibleOptions
      .slice()
      .sort((a, b) => {
        const distA = Math.abs(a.pips - sweetSpotPips);
        const distB = Math.abs(b.pips - sweetSpotPips);
        return distA - distB;
      })[0];
  }

  const minFeasible = feasibleOptions.length > 0 ? feasibleOptions[0].pips : 0;
  const maxFeasible = feasibleOptions.length > 0 ? feasibleOptions[feasibleOptions.length - 1].pips : 0;

  const targetBandLabel = selected
    ? `${selected.pips} pips target (${minFeasible === maxFeasible ? `${minFeasible}p` : `${minFeasible}–${maxFeasible}p`} realistic band)`
    : `No realistic 10–70p target (${atrPips}p ATR, ${totalCostPips}p cost)`;

  const rationale = selected
    ? `Selected ${selected.pips}p (${selected.atrMultiple}× ATR, ${selected.costDragPct}% cost drag) on ${params.timeframe.toUpperCase()} during ${params.marketSession}${structureCapPips !== null ? ` within ${structureCapPips}p structural runway` : ""}.`
    : feasibleOptions.length === 0
      ? `No short-term category (10–70p) satisfied volatility ceiling (${volatilityCeilingPips}p), cost drag (<=25%), structure runway, and minimum net R:R (${minRr.toFixed(1)}:1).`
      : "No target selected.";

  return {
    selectedTargetPips: selected?.pips ?? null,
    selectedTargetPrice: selected?.targetPrice ?? null,
    targetBandLabel,
    realisticRangePips: { min: minFeasible, max: maxFeasible },
    atrPips: Number(atrPips.toFixed(2)),
    estimatedSpreadPips,
    transactionCostPips,
    totalRoundTurnCostPips: totalCostPips,
    distanceToNextStructurePips: structureCapPips,
    sessionVolatilityFactor: sessionFactor,
    evaluations,
    rationale,
  };
}

/**
 * Evaluates entry proximity vs live market price and ATR so the engine never chases
 * moved price or advertises far-away / obsolete entry zones as immediately tradable.
 */
export function evaluateEntryPrecision(params: {
  direction: "BUY" | "SELL" | "NO TRADE";
  currentPrice: number;
  entryLow: number | null;
  entryHigh: number | null;
  triggerPrice: number | null;
  invalidationLevel: number | null;
  takeProfit1: number | null;
  pipSize: number;
  atr: number;
  hasConfirmation: boolean;
  zoneMitigated?: boolean;
}): EntryPrecisionResult {
  const pipSize = params.pipSize > 0 ? params.pipSize : 0.0001;
  const current = params.currentPrice;
  const low =
    params.entryLow !== null && params.entryLow > 0
      ? params.entryLow
      : params.triggerPrice !== null && params.triggerPrice > 0
        ? params.triggerPrice
        : null;
  const high =
    params.entryHigh !== null && params.entryHigh > 0
      ? params.entryHigh
      : params.triggerPrice !== null && params.triggerPrice > 0
        ? params.triggerPrice
        : null;
  const zoneLow = low !== null && high !== null ? Math.min(low, high) : low;
  const zoneHigh = low !== null && high !== null ? Math.max(low, high) : high;
  const trigger =
    params.triggerPrice !== null && params.triggerPrice > 0
      ? params.triggerPrice
      : zoneLow !== null && zoneHigh !== null
        ? (zoneLow + zoneHigh) / 2
        : null;

  if (params.direction === "NO TRADE" || zoneLow === null || zoneHigh === null || current <= 0) {
    return {
      entryState: "ZONE_NOT_REACHED",
      entryStateLabel: "No Active Entry Zone",
      currentPrice: current,
      entryLow: zoneLow,
      entryHigh: zoneHigh,
      triggerPrice: trigger,
      distanceFromCurrentPrice: null,
      distanceInPips: null,
      distanceAtrMultiple: null,
      chasingDetected: false,
      obsoleteZoneDetected: false,
      entryPrecisionScore: 0,
      reason: "No directional entry zone defined.",
    };
  }

  // 1. Check invalidation breach
  const breached =
    params.invalidationLevel !== null &&
    params.invalidationLevel > 0 &&
    ((params.direction === "BUY" && current <= params.invalidationLevel) ||
      (params.direction === "SELL" && current >= params.invalidationLevel));

  if (breached) {
    const rawDist = Math.abs(current - (trigger ?? zoneLow));
    return {
      entryState: "INVALIDATED_SETUP",
      entryStateLabel: "Invalidated Setup",
      currentPrice: current,
      entryLow: zoneLow,
      entryHigh: zoneHigh,
      triggerPrice: trigger,
      distanceFromCurrentPrice: roundPriceByPip(rawDist, pipSize),
      distanceInPips: priceToPips(rawDist, pipSize),
      distanceAtrMultiple: params.atr > 0 ? Number((rawDist / params.atr).toFixed(2)) : null,
      chasingDetected: false,
      obsoleteZoneDetected: true,
      entryPrecisionScore: 0,
      reason: `Current price (${current}) has already breached ${params.direction} invalidation level (${params.invalidationLevel}).`,
    };
  }

  // 2. Distance from current price to nearest edge of proposed entry zone
  const insideZone = current >= zoneLow && current <= zoneHigh;
  const distToZone = insideZone
    ? 0
    : current < zoneLow
      ? zoneLow - current
      : current - zoneHigh;
  const distPips = priceToPips(distToZone, pipSize);
  const atrMult = params.atr > 0 ? Number((distToZone / params.atr).toFixed(2)) : null;

  // 3. Check if price already moved past entry toward TP1 (missed / chasing)
  let displacedPastTowardTp = false;
  if (params.takeProfit1 !== null && trigger !== null) {
    if (params.direction === "BUY" && current > zoneHigh) {
      const progressTowardTp = (current - zoneHigh) / Math.max(pipSize, Math.abs(params.takeProfit1 - zoneHigh));
      if (progressTowardTp >= 0.55) displacedPastTowardTp = true;
    } else if (params.direction === "SELL" && current < zoneLow) {
      const progressTowardTp = (zoneLow - current) / Math.max(pipSize, Math.abs(zoneLow - params.takeProfit1));
      if (progressTowardTp >= 0.55) displacedPastTowardTp = true;
    }
  }

  if (params.zoneMitigated) {
    return {
      entryState: "EXPIRED_OPPORTUNITY",
      entryStateLabel: "Expired Opportunity (Mitigated)",
      currentPrice: current,
      entryLow: zoneLow,
      entryHigh: zoneHigh,
      triggerPrice: trigger,
      distanceFromCurrentPrice: roundPriceByPip(distToZone, pipSize),
      distanceInPips: distPips,
      distanceAtrMultiple: atrMult,
      chasingDetected: false,
      obsoleteZoneDetected: true,
      entryPrecisionScore: 15,
      reason: "Entry zone has already been mitigated; wait for a fresh structural zone.",
    };
  }

  if (displacedPastTowardTp || (atrMult !== null && atrMult > 2.5)) {
    const why = displacedPastTowardTp
      ? `Price has already moved over 55% of the way toward TP1 beyond the entry zone (${distPips}p away). Do not chase.`
      : `Entry zone is ${distPips}p (${atrMult}× ATR) from current price — too far away for a realistic short-term fill.`;
    return {
      entryState: "EXPIRED_OPPORTUNITY",
      entryStateLabel: "Expired / Too Far From Price",
      currentPrice: current,
      entryLow: zoneLow,
      entryHigh: zoneHigh,
      triggerPrice: trigger,
      distanceFromCurrentPrice: roundPriceByPip(distToZone, pipSize),
      distanceInPips: distPips,
      distanceAtrMultiple: atrMult,
      chasingDetected: displacedPastTowardTp,
      obsoleteZoneDetected: true,
      entryPrecisionScore: Math.max(10, Math.round(40 - (atrMult ?? 3) * 8)),
      reason: why,
    };
  }

  // 4. Active / actionable proximity classifications
  if (insideZone || (atrMult !== null && atrMult <= 0.45)) {
    const score = insideZone ? (params.hasConfirmation ? 96 : 86) : params.hasConfirmation ? 90 : 80;
    return {
      entryState: params.hasConfirmation ? "CURRENT_OPPORTUNITY" : "CONDITIONAL_AWAITING_CONFIRMATION",
      entryStateLabel: params.hasConfirmation
        ? "Current Market Opportunity"
        : "Conditional Entry (Awaiting Confirmation)",
      currentPrice: current,
      entryLow: zoneLow,
      entryHigh: zoneHigh,
      triggerPrice: trigger,
      distanceFromCurrentPrice: roundPriceByPip(distToZone, pipSize),
      distanceInPips: distPips,
      distanceAtrMultiple: atrMult,
      chasingDetected: false,
      obsoleteZoneDetected: false,
      entryPrecisionScore: score,
      reason: insideZone
        ? `Price is inside the proposed entry zone${params.hasConfirmation ? " with structural confirmation present." : "; awaiting entry confirmation trigger."}`
        : `Price is ${distPips}p (${atrMult}× ATR) from the proposed entry edge — tight actionable proximity.`,
    };
  }

  if (atrMult !== null && atrMult <= 1.25) {
    return {
      entryState: "ZONE_NOT_REACHED",
      entryStateLabel: "Entry Zone Not Yet Reached",
      currentPrice: current,
      entryLow: zoneLow,
      entryHigh: zoneHigh,
      triggerPrice: trigger,
      distanceFromCurrentPrice: roundPriceByPip(distToZone, pipSize),
      distanceInPips: distPips,
      distanceAtrMultiple: atrMult,
      chasingDetected: false,
      obsoleteZoneDetected: false,
      entryPrecisionScore: Math.round(78 - atrMult * 12),
      reason: `Valid unmitigated zone lies ${distPips}p (${atrMult}× ATR) away. Set alert/limit — do not enter early.`,
    };
  }

  return {
    entryState: "ZONE_NOT_REACHED",
    entryStateLabel: "Distant Entry Zone (Wait for Retrace)",
    currentPrice: current,
    entryLow: zoneLow,
    entryHigh: zoneHigh,
    triggerPrice: trigger,
    distanceFromCurrentPrice: roundPriceByPip(distToZone, pipSize),
    distanceInPips: distPips,
    distanceAtrMultiple: atrMult,
    chasingDetected: false,
    obsoleteZoneDetected: false,
    entryPrecisionScore: Math.max(35, Math.round(68 - (atrMult ?? 1.5) * 14)),
    reason: `Entry zone sits ${distPips}p (${atrMult ?? "—"}× ATR) from live price; requires significant pullback before becoming actionable.`,
  };
}

/**
 * Independently evaluates bullish and bearish arguments so the engine NEVER enters
 * with a predetermined directional bias or forces a trade when evidence conflicts.
 */
export function evaluateBalancedDirectionalCase(params: {
  structureTrend: string;
  latestEvent: string;
  htfBias: "Bullish" | "Bearish" | "Neutral";
  currentPrice: number;
  ema20: number;
  ema50: number;
  rsi14: number;
  macdMomentum: string;
  proposedZoneLocation: string | null;
  activeBullishFvgs: number;
  activeBearishFvgs: number;
  activeBullishObs: number;
  activeBearishObs: number;
  bullishSweeps: number;
  bearishSweeps: number;
  divergenceSummary?: string;
  hasContradictionOverride?: boolean;
}): DualDirectionEvaluation {
  const bullish: EvidenceArgument[] = [];
  const bearish: EvidenceArgument[] = [];

  const trendLow = params.structureTrend.toLowerCase();
  if (trendLow.includes("bull")) {
    bullish.push({
      factor: "Market Structure",
      detail: `Primary structure is bullish (${params.structureTrend}).`,
      weight: 24,
      source: "structure",
    });
  } else if (trendLow.includes("bear")) {
    bearish.push({
      factor: "Market Structure",
      detail: `Primary structure is bearish (${params.structureTrend}).`,
      weight: 24,
      source: "structure",
    });
  }

  const evLow = params.latestEvent.toLowerCase();
  if (evLow.includes("bull")) {
    bullish.push({
      factor: "Recent BOS / CHOCH / MSS",
      detail: params.latestEvent,
      weight: evLow.includes("choch") || evLow.includes("mss") ? 20 : 15,
      source: "structure",
    });
  } else if (evLow.includes("bear")) {
    bearish.push({
      factor: "Recent BOS / CHOCH / MSS",
      detail: params.latestEvent,
      weight: evLow.includes("choch") || evLow.includes("mss") ? 20 : 15,
      source: "structure",
    });
  }

  if (params.htfBias === "Bullish") {
    bullish.push({
      factor: "Higher-Timeframe Context",
      detail: "HTF bias supports upward continuation.",
      weight: 18,
      source: "mtf",
    });
  } else if (params.htfBias === "Bearish") {
    bearish.push({
      factor: "Higher-Timeframe Context",
      detail: "HTF bias supports downward continuation.",
      weight: 18,
      source: "mtf",
    });
  }

  if (params.activeBullishFvgs > 0 || params.activeBullishObs > 0) {
    bullish.push({
      factor: "Unmitigated Demand / FVG",
      detail: `${params.activeBullishFvgs} active bullish FVG(s), ${params.activeBullishObs} active bullish OB(s).`,
      weight: 12,
      source: "zone",
    });
  }
  if (params.activeBearishFvgs > 0 || params.activeBearishObs > 0) {
    bearish.push({
      factor: "Unmitigated Supply / FVG",
      detail: `${params.activeBearishFvgs} active bearish FVG(s), ${params.activeBearishObs} active bearish OB(s).`,
      weight: 12,
      source: "zone",
    });
  }

  if (params.bullishSweeps > 0) {
    bullish.push({
      factor: "Sell-Side Liquidity Sweep",
      detail: `${params.bullishSweeps} recent SSL sweep(s) reclaiming structure.`,
      weight: 14,
      source: "liquidity",
    });
  }
  if (params.bearishSweeps > 0) {
    bearish.push({
      factor: "Buy-Side Liquidity Sweep",
      detail: `${params.bearishSweeps} recent BSL sweep(s) rejecting higher prices.`,
      weight: 14,
      source: "liquidity",
    });
  }

  if (params.ema20 > 0 && params.ema50 > 0) {
    if (params.ema20 > params.ema50 && params.currentPrice >= params.ema20) {
      bullish.push({
        factor: "Trend Moving Averages",
        detail: "Price trading above bullish EMA20/EMA50 alignment.",
        weight: 10,
        source: "indicator",
      });
    } else if (params.ema20 < params.ema50 && params.currentPrice <= params.ema20) {
      bearish.push({
        factor: "Trend Moving Averages",
        detail: "Price trading below bearish EMA20/EMA50 alignment.",
        weight: 10,
        source: "indicator",
      });
    }
  }

  const macdLow = params.macdMomentum.toLowerCase();
  if (macdLow.includes("bull") || macdLow.includes("accelerating up") || macdLow.includes("expanding positive")) {
    bullish.push({
      factor: "MACD Momentum",
      detail: `Momentum favors buyers (${params.macdMomentum}).`,
      weight: 8,
      source: "indicator",
    });
  } else if (macdLow.includes("bear") || macdLow.includes("accelerating down") || macdLow.includes("expanding negative")) {
    bearish.push({
      factor: "MACD Momentum",
      detail: `Momentum favors sellers (${params.macdMomentum}).`,
      weight: 8,
      source: "indicator",
    });
  }

  if (params.rsi14 > 0 && params.rsi14 <= 34) {
    bullish.push({
      factor: "RSI Mean-Reversion Support",
      detail: `RSI (${params.rsi14.toFixed(1)}) approaching oversold exhaustion.`,
      weight: 6,
      source: "indicator",
    });
  } else if (params.rsi14 >= 66) {
    bearish.push({
      factor: "RSI Mean-Reversion Pressure",
      detail: `RSI (${params.rsi14.toFixed(1)}) approaching overbought exhaustion.`,
      weight: 6,
      source: "indicator",
    });
  }

  if (params.proposedZoneLocation === "Discount") {
    bullish.push({
      factor: "Dealing Range Location",
      detail: "Proposed entry sits in Discount pricing.",
      weight: 8,
      source: "zone",
    });
  } else if (params.proposedZoneLocation === "Premium") {
    bearish.push({
      factor: "Dealing Range Location",
      detail: "Proposed entry sits in Premium pricing.",
      weight: 8,
      source: "zone",
    });
  }

  const divLow = String(params.divergenceSummary || "").toLowerCase();
  if (divLow.includes("bullish")) {
    bullish.push({ factor: "Indicator Divergence", detail: params.divergenceSummary!, weight: 7, source: "indicator" });
  } else if (divLow.includes("bearish")) {
    bearish.push({ factor: "Indicator Divergence", detail: params.divergenceSummary!, weight: 7, source: "indicator" });
  }

  const bullishStrength = Math.min(100, bullish.reduce((s, a) => s + a.weight, 0));
  const bearishStrength = Math.min(100, bearish.reduce((s, a) => s + a.weight, 0));
  const edgeDelta = bullishStrength - bearishStrength;

  const contradictoryEvidence =
    Boolean(params.hasContradictionOverride) ||
    (bullishStrength >= 35 && bearishStrength >= 35 && Math.abs(edgeDelta) < 20);

  let dominantStructure: DualDirectionEvaluation["dominantStructure"] = "Ranging / Neutral";
  if (edgeDelta >= 15) dominantStructure = "Bullish";
  else if (edgeDelta <= -15) dominantStructure = "Bearish";

  let conclusion: DirectionalConclusion;
  let rationale: string;

  if (contradictoryEvidence) {
    conclusion = "NO VALID SETUP";
    rationale = `Conflicting bullish (${bullishStrength}/100) and bearish (${bearishStrength}/100) evidence with narrow edge (${edgeDelta > 0 ? "+" : ""}${edgeDelta}). Refuse forced bias.`;
  } else if (bullishStrength < 28 && bearishStrength < 28) {
    conclusion = "NEUTRAL";
    rationale = `Low conviction on both sides (Bull ${bullishStrength}/100 vs Bear ${bearishStrength}/100). Market lacks clear short-term displacement.`;
  } else if (edgeDelta >= 20 && bullishStrength >= 40) {
    conclusion = "BUY CANDIDATE";
    rationale = `Bullish evidence (${bullishStrength}/100) clearly outweighs bearish arguments (${bearishStrength}/100) by +${edgeDelta} pts.`;
  } else if (edgeDelta <= -20 && bearishStrength >= 40) {
    conclusion = "SELL CANDIDATE";
    rationale = `Bearish evidence (${bearishStrength}/100) clearly outweighs bullish arguments (${bullishStrength}/100) by ${Math.abs(edgeDelta)} pts.`;
  } else {
    conclusion = "NEUTRAL";
    rationale = `Modest tilt (${dominantStructure}: Bull ${bullishStrength} vs Bear ${bearishStrength}) is insufficient for directional commitment.`;
  }

  return {
    bullishEvidence: bullish,
    bearishEvidence: bearish,
    bullishStrength,
    bearishStrength,
    edgeDelta,
    dominantStructure,
    contradictoryEvidence,
    conclusion,
    rationale,
  };
}

const MACRO_KEYWORDS: Array<{ regex: RegExp; category: string }> = [
  { regex: /\bcore\s+cpi\b|\bcpi\b|inflation/i, category: "CPI / Inflation" },
  { regex: /\bnfp\b|non-?farm\s+payrolls?/i, category: "Non-Farm Payrolls" },
  { regex: /unemployment|jobless/i, category: "Unemployment Data" },
  { regex: /interest\s+rate|fomc|ecb|boe|boj|fed\s+rate|rate\s+decision/i, category: "Interest-Rate Decision" },
  { regex: /speech|powell|lagarde|bailey|central\s+bank/i, category: "Central-Bank Speech" },
  { regex: /\bgdp\b/i, category: "GDP" },
  { regex: /\bppi\b/i, category: "PPI" },
  { regex: /retail\s+sales/i, category: "Retail Sales" },
  { regex: /\bpmi\b|ism\s+/i, category: "PMI" },
  { regex: /war|sanction|tariff|geopolit|election|conflict/i, category: "Geopolitical Risk" },
];

export function evaluateEconomicEventRisk(params: {
  events: Array<{
    title: string;
    impact?: string;
    timestamp: string;
    actual?: string;
    forecast?: string;
    previous?: string;
  }>;
  headlines: Array<{ title: string; timestamp: string; source: string }>;
  highImpactCautionWindow: boolean;
  cautionReason?: string | null;
}): MacroEventAssessment {
  const categories = new Set<string>();
  const activeEvents: MacroEventAssessment["activeEvents"] = [];

  for (const ev of params.events) {
    let matched = "Macro Event";
    for (const kw of MACRO_KEYWORDS) {
      if (kw.regex.test(ev.title)) {
        matched = kw.category;
        categories.add(kw.category);
        break;
      }
    }
    const surpriseInterpretation =
      ev.actual && ev.forecast
        ? `Actual (${ev.actual}) vs Forecast (${ev.forecast})${ev.previous ? ` / Prior (${ev.previous})` : ""}: verify live price reaction & positioning before assuming direction.`
        : `Scheduled ${ev.impact || "Macro"} release — avoid assuming automatic bullish/bearish direction prior to liquidity sweep & post-release structure.`;
    activeEvents.push({
      title: ev.title,
      category: matched,
      impact: ev.impact || "Medium",
      timestamp: ev.timestamp,
      actual: ev.actual,
      forecast: ev.forecast,
      previous: ev.previous,
      surpriseInterpretation,
    });
  }

  for (const hl of params.headlines) {
    for (const kw of MACRO_KEYWORDS) {
      if (kw.regex.test(hl.title)) {
        categories.add(kw.category);
        break;
      }
    }
  }

  const highImpactRisk =
    params.highImpactCautionWindow ||
    activeEvents.some((e) => String(e.impact).toLowerCase() === "high");

  const uncertaintyWarning = highImpactRisk
    ? params.cautionReason ||
      `High-impact macro catalyst window (${Array.from(categories).slice(0, 3).join(", ") || "Economic Event"}): spread spikes and two-way whipsaws reduce short-term predictability.`
    : null;

  return {
    detectedCategories: Array.from(categories),
    highImpactRisk,
    uncertaintyWarning,
    volatilityBias: highImpactRisk ? "uncertain" : activeEvents.length > 0 ? "elevated" : "normal",
    activeEvents: activeEvents.slice(0, 6),
    guidance: highImpactRisk
      ? "Wait for post-news displacement and confirmed LTF structure shift instead of front-running headline numbers."
      : "No imminent high-impact shock detected; continue verifying price reaction around scheduled releases.",
  };
}

export function computeSixDimensionOpportunityScores(params: {
  directionalConfidence: number;
  setupQuality: number;
  entryPrecision: number;
  mtfAlignedCount: number;
  mtfTotalCount: number;
  ltfOverrideDetected: boolean;
  dataQuality: DataQualityReport;
  riskRewardRatio: number | null;
  targetSelection: RealisticTargetSelection;
  hasContradiction: boolean;
}): SixDimensionScores {
  const dir = Math.max(0, Math.min(100, Math.round(params.directionalConfidence)));
  const setup = Math.max(0, Math.min(100, Math.round(params.setupQuality)));
  const entry = Math.max(0, Math.min(100, Math.round(params.entryPrecision)));

  const mtfBase =
    params.mtfTotalCount > 0 ? (params.mtfAlignedCount / params.mtfTotalCount) * 100 : 50;
  const marketStructureAlignment = Math.max(
    0,
    Math.min(
      100,
      Math.round(params.hasContradiction ? Math.min(mtfBase, 42) : params.ltfOverrideDetected ? Math.min(mtfBase + 8, 82) : mtfBase)
    )
  );

  let dataReliability = 100;
  if (params.dataQuality.status === "DATA_ERROR" || !params.dataQuality.isTradableData) {
    dataReliability = 0;
  } else {
    if (params.dataQuality.status === "DEGRADED") dataReliability -= 25;
    if (params.dataQuality.freshness === "delayed") dataReliability -= 20;
    if (params.dataQuality.freshness === "stale") dataReliability -= 55;
    if (params.dataQuality.missingCandleGaps && params.dataQuality.missingCandleGaps > 2) {
      dataReliability -= 15;
    }
    if (params.dataQuality.warnings.length > 0) {
      dataReliability -= Math.min(20, params.dataQuality.warnings.length * 6);
    }
  }
  dataReliability = Math.max(0, Math.min(100, Math.round(dataReliability)));

  let riskToRewardSuitability = 0;
  const rr = params.riskRewardRatio;
  if (rr !== null && Number.isFinite(rr) && rr > 0) {
    if (rr >= 2.5) riskToRewardSuitability = 95;
    else if (rr >= 2.0) riskToRewardSuitability = 86;
    else if (rr >= 1.5) riskToRewardSuitability = 74;
    else if (rr >= 1.2) riskToRewardSuitability = 52;
    else riskToRewardSuitability = 25;
  }
  if (params.targetSelection.selectedTargetPips === null) {
    riskToRewardSuitability = Math.min(riskToRewardSuitability, 35);
  } else if (
    params.targetSelection.evaluations.find((e) => e.pips === params.targetSelection.selectedTargetPips)
      ?.costDragPct &&
    (params.targetSelection.evaluations.find((e) => e.pips === params.targetSelection.selectedTargetPips)
      ?.costDragPct ?? 0) > 18
  ) {
    riskToRewardSuitability = Math.max(20, riskToRewardSuitability - 15);
  }

  // Overall classification strictly anchored to setupQuality + weakest critical gate (never inflated by directionalConfidence alone)
  const compositeForClass = Math.round(
    Math.min(
      setup,
      dataReliability === 0 ? 0 : 100,
      params.hasContradiction ? 55 : 100,
      setup * 0.4 + entry * 0.2 + marketStructureAlignment * 0.15 + dataReliability * 0.1 + riskToRewardSuitability * 0.15
    )
  );
  const { classification, classificationBand } = classifySetupQualityScore(compositeForClass);

  return {
    directionalConfidence: dir,
    setupQuality: setup,
    entryPrecision: entry,
    marketStructureAlignment,
    dataReliability,
    riskToRewardSuitability,
    classification,
    classificationBand,
    disclaimer: ANALYTICAL_SCORING_DISCLAIMER,
  };
}

export function deriveShortTermFinalVerdict(params: {
  finalStatus: AnalysisDecisionStatus;
  dataQuality: DataQualityReport;
  dualDirection: DualDirectionEvaluation;
  entryPrecision: EntryPrecisionResult;
  scores: SixDimensionScores;
  targetSelection: RealisticTargetSelection;
  macroRisk: MacroEventAssessment;
}): { verdict: ShortTermFinalVerdict; reason: string } {
  if (!params.dataQuality.isTradableData || params.finalStatus === "DATA_ERROR") {
    return {
      verdict: "NO VALID SETUP",
      reason: `Data quality gate failed (${params.dataQuality.freshness}). Cannot validate short-term levels.`,
    };
  }
  if (
    params.entryPrecision.entryState === "INVALIDATED_SETUP" ||
    params.finalStatus === "INVALIDATED"
  ) {
    return {
      verdict: "NO VALID SETUP",
      reason: params.entryPrecision.reason,
    };
  }
  if (
    params.dualDirection.conclusion === "NO VALID SETUP" ||
    params.dualDirection.conclusion === "NEUTRAL"
  ) {
    return {
      verdict: "NO VALID SETUP",
      reason: params.dualDirection.rationale,
    };
  }
  if (params.targetSelection.selectedTargetPips === null) {
    return {
      verdict: "NO VALID SETUP",
      reason: params.targetSelection.rationale,
    };
  }
  if (
    params.entryPrecision.entryState === "EXPIRED_OPPORTUNITY" ||
    params.entryPrecision.entryState === "ZONE_NOT_REACHED"
  ) {
    return {
      verdict: "WAIT FOR BETTER ENTRY",
      reason: params.entryPrecision.reason,
    };
  }
  if (
    params.finalStatus === "QUALIFIED" &&
    params.scores.setupQuality >= 80 &&
    params.scores.entryPrecision >= 80 &&
    params.scores.dataReliability >= 75 &&
    !params.macroRisk.highImpactRisk &&
    params.entryPrecision.entryState === "CURRENT_OPPORTUNITY"
  ) {
    return {
      verdict: "STRONG CANDIDATE",
      reason: `${params.dualDirection.conclusion} with ${params.targetSelection.selectedTargetPips}p realistic target, tight entry proximity (${params.entryPrecision.distanceInPips ?? 0}p), and verified structure alignment.`,
    };
  }
  if (
    params.scores.setupQuality >= 68 &&
    params.scores.dataReliability >= 60 &&
    (params.finalStatus === "AWAITING_CONFIRMATION" ||
      params.macroRisk.highImpactRisk ||
      params.entryPrecision.entryState === "CONDITIONAL_AWAITING_CONFIRMATION")
  ) {
    return {
      verdict: "CONDITIONAL CANDIDATE",
      reason: params.macroRisk.highImpactRisk
        ? `Valid structure, but wait for post-news confirmation due to ${params.macroRisk.uncertaintyWarning}`
        : `Setup near valid zone; wait for confirmation trigger before executing.`,
    };
  }
  return {
    verdict: "NO VALID SETUP",
    reason: `Setup quality (${params.scores.setupQuality}/100) or entry proximity (${params.scores.entryPrecision}/100) did not clear short-term standards.`,
  };
}

export function buildShortTermAnalysisReport(params: {
  report: IctAnalysisReport;
  assetClass?: string;
  pipSize: number;
  marketSession: string;
  sessionOpen: boolean;
  estimatedSpreadPips?: number;
  transactionCostPips?: number;
  minPreferredPips?: number;
  maxPreferredPips?: number;
  macroEvents: Parameters<typeof evaluateEconomicEventRisk>[0]["events"];
  macroHeadlines: Parameters<typeof evaluateEconomicEventRisk>[0]["headlines"];
  highImpactCautionWindow: boolean;
  cautionReason?: string | null;
  extraMtfTiers?: MultiTimeframeTierDetail[];
}): ShortTermAnalysisReport {
  const { report, pipSize } = params;
  const lastBar = report.bars[report.bars.length - 1];
  const lastAtr = report.atr14 > 0 ? report.atr14 : 0;
  const dealingZone: DealingZoneReport = report.dealingZone ?? {
    relevantSwingHigh: 0,
    relevantSwingLow: 0,
    equilibrium: 0,
    rangeValid: false,
    currentPrice: report.lastPrice,
    currentPriceLocation: "Equilibrium",
    proposedEntryLow: null,
    proposedEntryHigh: null,
    proposedReferencePrice: null,
    proposedZoneLocation: null,
    oteLow: 0,
    oteHigh: 0,
    oteSweetSpot705: 0,
    inOteCurrentPrice: false,
    inOteProposedZone: false,
    zoneAlignedWithDirection: null,
    notes: ["Dealing range unavailable."],
  };

  const activeFvgs = report.imbalances.fvgs.filter((f) => !f.mitigated);
  const mitigatedFvgs = report.imbalances.fvgs.filter((f) => f.mitigated);
  const activeObs = report.institutionalZones.orderBlocks.filter((o) => !o.mitigated);
  const mitigatedObs = report.institutionalZones.orderBlocks.filter((o) => o.mitigated);

  const bullSweeps = report.liquidity.sweeps.filter((s) => s.direction === "bullish").length;
  const bearSweeps = report.liquidity.sweeps.filter((s) => s.direction === "bearish").length;

  const dualDirection = evaluateBalancedDirectionalCase({
    structureTrend: report.marketStructure.trend,
    latestEvent: report.marketStructure.latestEvent,
    htfBias: report.htfBias,
    currentPrice: report.lastPrice,
    ema20: report.quant.indicators.ema20,
    ema50: report.quant.indicators.ema50,
    rsi14: report.quant.indicators.rsi14,
    macdMomentum: report.quant.indicators.macd.momentum,
    proposedZoneLocation: dealingZone.proposedZoneLocation,
    activeBullishFvgs: activeFvgs.filter((f) => f.direction === "bullish").length,
    activeBearishFvgs: activeFvgs.filter((f) => f.direction === "bearish").length,
    activeBullishObs: activeObs.filter((o) => o.direction === "bullish").length,
    activeBearishObs: activeObs.filter((o) => o.direction === "bearish").length,
    bullishSweeps: bullSweeps,
    bearishSweeps: bearSweeps,
    divergenceSummary: report.quant.classical?.divergences.summary,
    hasContradictionOverride: (report.methodologyComparison?.disagreements?.length ?? 0) >= 2,
  });

  // Nearby opposing structural runway (next BSL for BUY, next SSL for SELL)
  let structureRunwayPips: number | null = null;
  if (report.setup.action === "BUY") {
    const above = report.liquidity.pools
      .filter((p) => !p.swept && p.price > report.lastPrice)
      .sort((a, b) => a.price - b.price)[0];
    if (above) structureRunwayPips = priceToPips(above.price - report.lastPrice, pipSize);
  } else if (report.setup.action === "SELL") {
    const below = report.liquidity.pools
      .filter((p) => !p.swept && p.price < report.lastPrice)
      .sort((a, b) => b.price - a.price)[0];
    if (below) structureRunwayPips = priceToPips(report.lastPrice - below.price, pipSize);
  }

  const entryLow = report.setup.entryZone.low > 0 ? report.setup.entryZone.low : null;
  const entryHigh = report.setup.entryZone.high > 0 ? report.setup.entryZone.high : null;
  const triggerPrice = report.setup.entryZone.triggerPrice ?? (entryLow && entryHigh ? (entryLow + entryHigh) / 2 : report.lastPrice);

  const targetSelection = selectRealisticShortTermTarget({
    direction: report.setup.action,
    entryPrice: triggerPrice,
    stopLoss: report.setup.stopLoss,
    pipSize,
    atr: lastAtr,
    timeframe: report.timeframe,
    marketSession: params.marketSession,
    estimatedSpreadPips: params.estimatedSpreadPips,
    transactionCostPips: params.transactionCostPips,
    distanceToNextStructurePips: structureRunwayPips,
    minAllowedRr: 1.5,
    minPreferredPips: params.minPreferredPips ?? 10,
    maxPreferredPips: params.maxPreferredPips ?? 70,
  });

  const hasConfirmation = Boolean(
    report.marketStructure.latestEvent &&
      !report.marketStructure.latestEvent.toLowerCase().includes("none") &&
      (report.liquidity.sweeps.length > 0 || report.imbalances.displacements.length > 0)
  );

  const entryPrecision = evaluateEntryPrecision({
    direction: report.setup.action,
    currentPrice: report.lastPrice,
    entryLow,
    entryHigh,
    triggerPrice,
    invalidationLevel: report.setup.keyInvalidationLevel,
    takeProfit1: report.setup.takeProfit1,
    pipSize,
    atr: lastAtr,
    hasConfirmation,
    zoneMitigated: false,
  });

  const macroRisk = evaluateEconomicEventRisk({
    events: params.macroEvents,
    headlines: params.macroHeadlines,
    highImpactCautionWindow: params.highImpactCautionWindow,
    cautionReason: params.cautionReason,
  });

  // Build 5-tier MTF stack (4H / 1H / 15M / 5M / 1M) combining existing 3-tier + any extra tiers
  const baseTiers: MultiTimeframeTierDetail[] = (report.multiTimeframeContext?.tiers ?? []).map((t) => ({
    timeframe: t.timeframe,
    role:
      t.timeframe === "4h" || t.timeframe === "1d"
        ? "broader_structure"
        : t.timeframe === "1h"
          ? "directional_context"
          : t.timeframe === "15m"
            ? "setup_identification"
            : t.timeframe === "5m"
              ? "entry_refinement"
              : "confirmation",
    bias: t.bias,
    structureEvent: t.trend || "Tracked",
    atrPips: null,
    available: true,
    note: `${t.timeframe.toUpperCase()} ${t.trend} · ${t.zone} (${t.bias})`,
  }));

  const mergedTierMap = new Map<string, MultiTimeframeTierDetail>();
  for (const t of [...baseTiers, ...(params.extraMtfTiers ?? [])]) {
    mergedTierMap.set(t.timeframe, t);
  }
  const tierOrder: Timeframe[] = ["4h", "1h", "15m", "5m", "1m"];
  const mtfTiers: MultiTimeframeTierDetail[] = tierOrder.map((tf) => {
    const found = mergedTierMap.get(tf);
    if (found) return found;
    return {
      timeframe: tf,
      role:
        tf === "4h"
          ? "broader_structure"
          : tf === "1h"
            ? "directional_context"
            : tf === "15m"
              ? "setup_identification"
              : tf === "5m"
                ? "entry_refinement"
                : "confirmation",
      bias: "Neutral",
      structureEvent: "Not fetched in batch scan",
      atrPips: null,
      available: false,
      note: "Run single-instrument deep analysis to load full 5-TF stack.",
    };
  });

  const activeTiers = mtfTiers.filter((t) => t.available);
  const dominantBias =
    report.setup.marketDirection !== "Neutral" ? report.setup.marketDirection : report.htfBias;
  const alignedCount = activeTiers.filter((t) => t.bias === dominantBias && t.bias !== "Neutral").length;
  const mtfDisagreements: string[] = [...(report.multiTimeframeContext?.conflicts ?? [])];
  const htfTier = mtfTiers.find((t) => t.timeframe === "4h" && t.available);
  const ltfTier = mtfTiers.find((t) => (t.timeframe === "15m" || t.timeframe === "5m") && t.available);
  const ltfOverrideDetected = Boolean(
    htfTier &&
      ltfTier &&
      htfTier.bias !== "Neutral" &&
      ltfTier.bias !== "Neutral" &&
      htfTier.bias !== ltfTier.bias
  );
  if (ltfOverrideDetected && htfTier && ltfTier) {
    mtfDisagreements.push(
      `LTF structural shift detected: ${ltfTier.timeframe.toUpperCase()} (${ltfTier.bias}) diverges from HTF ${htfTier.timeframe.toUpperCase()} (${htfTier.bias}).`
    );
  }

  const fallbackFreshness: DataQualityReport["freshness"] =
    report.feedStatus?.dataFreshness === "delayed"
      ? "delayed"
      : report.feedStatus?.dataFreshness === "stale"
        ? "stale"
        : report.feedStatus?.dataFreshness === "unavailable"
          ? "unavailable"
          : report.feedStatus?.dataFreshness === "historical_cache"
            ? "historical_fixture"
            : "live";

  const dq: DataQualityReport = report.dataQuality ?? {
    status: "OK",
    freshness: fallbackFreshness,
    barCount: report.bars.length,
    htfBarCount: 0,
    latestBarTimeIso: lastBar?.date ?? null,
    ageMinutes: null,
    corruptBarCount: 0,
    nonMonotonicCount: 0,
    incompleteAggregatedBars: 0,
    missingCandleGaps: report.feedStatus?.missingCandleGaps ?? 0,
    timeframeConsistent: true,
    detectedIntervalMinutes: null,
    expectedIntervalMinutes: 15,
    isTradableData: report.bars.length >= 30,
    warnings: [],
    errors: [],
  };

  const scores = computeSixDimensionOpportunityScores({
    directionalConfidence: report.directionalConfidence ?? report.setup.confidenceScore,
    setupQuality: report.setupQuality ?? report.setup.confidenceScore,
    entryPrecision: entryPrecision.entryPrecisionScore,
    mtfAlignedCount: alignedCount,
    mtfTotalCount: activeTiers.length,
    ltfOverrideDetected,
    dataQuality: dq,
    riskRewardRatio: report.setup.riskRewardRatio,
    targetSelection,
    hasContradiction: dualDirection.contradictoryEvidence,
  });

  const { verdict, reason: verdictReason } = deriveShortTermFinalVerdict({
    finalStatus: report.finalStatus ?? "REJECTED",
    dataQuality: dq,
    dualDirection,
    entryPrecision,
    scores,
    targetSelection,
    macroRisk,
  });

  const historicalStructure = [
    ...(report.evidenceLifecycle?.historical ?? []).slice(0, 4).map((e) => `${e.label} (${e.timestamp})`),
    ...(mitigatedFvgs.length > 0 ? [`${mitigatedFvgs.length} mitigated historical FVG(s) retired`] : []),
    ...(mitigatedObs.length > 0 ? [`${mitigatedObs.length} mitigated historical OB(s) retired`] : []),
  ];

  const currentStructure = [
    report.marketStructure.latestEvent || `Trend: ${report.marketStructure.trend}`,
    `Dealing zone: spot ${dealingZone.currentPriceLocation}, proposed entry ${dealingZone.proposedZoneLocation ?? "N/A"}`,
    `${activeFvgs.length} active unmitigated FVG(s), ${activeObs.length} active Order Block(s)`,
  ];

  const entryZoneText =
    entryLow && entryHigh
      ? entryLow === entryHigh
        ? String(roundPriceByPip(entryLow, pipSize))
        : `${roundPriceByPip(entryLow, pipSize)} – ${roundPriceByPip(entryHigh, pipSize)}`
      : String(roundPriceByPip(report.lastPrice, pipSize));

  const mainSupporting =
    report.setup.action === "SELL"
      ? dualDirection.bearishEvidence.slice(0, 4).map((e) => `${e.factor}: ${e.detail}`)
      : dualDirection.bullishEvidence.slice(0, 4).map((e) => `${e.factor}: ${e.detail}`);
  const mainOpposing =
    report.setup.action === "SELL"
      ? dualDirection.bullishEvidence.slice(0, 4).map((e) => `${e.factor}: ${e.detail}`)
      : dualDirection.bearishEvidence.slice(0, 4).map((e) => `${e.factor}: ${e.detail}`);

  return {
    version: "dpx-short-term-v1",
    marketInfo: {
      instrument: report.symbol,
      assetClass: params.assetClass ?? "forex",
      currentPrice: report.lastPrice,
      dataSource: report.source,
      lastCandleTimestamp: report.snapshot?.latestCompletedCandleTime ?? lastBar?.date ?? "",
      analysisTimeframe: report.timeframe,
      marketSession: params.marketSession,
      sessionOpen: params.sessionOpen,
      candleGapCount: report.feedStatus?.missingCandleGaps ?? dq.missingCandleGaps ?? 0,
      isDelayed: dq.freshness === "delayed" || dq.freshness === "stale" || dq.freshness === "historical_fixture",
      feedFreshness: dq.freshness,
    },
    marketStructure: {
      overallCondition: `${report.marketStructure.trend} · ${report.quant.indicators.adx14.regime}`,
      historicalStructure:
        historicalStructure.length > 0 ? historicalStructure : ["Prior swings tracked inside current snapshot."],
      currentStructure,
      importantLiquidityLevels: report.liquidity.pools
        .filter((p) => !p.swept)
        .slice(0, 4)
        .map((p) => `${p.kind} @ ${roundPriceByPip(p.price, pipSize)}`),
      supportResistanceLevels: [
        ...(dealingZone.rangeValid
          ? [
              `Swing High: ${roundPriceByPip(dealingZone.relevantSwingHigh, pipSize)}`,
              `Equilibrium (50%): ${roundPriceByPip(dealingZone.equilibrium, pipSize)}`,
              `Swing Low: ${roundPriceByPip(dealingZone.relevantSwingLow, pipSize)}`,
            ]
          : []),
      ],
      ictSmcObservations: [
        `AMD Phase: ${report.advanced.amdPhase}`,
        `Nearest Liquidity Target: ${report.liquidity.nearestTarget}`,
        ...report.setup.supportingConcepts.slice(0, 4),
      ],
      mitigatedOrBrokenCount: mitigatedFvgs.length + mitigatedObs.length,
    },
    opportunity: {
      conclusion: dualDirection.conclusion,
      action: report.setup.action,
      proposedEntryZone: entryZoneText,
      distanceFromCurrentPrice: entryPrecision.distanceFromCurrentPrice,
      distanceInPips: entryPrecision.distanceInPips,
      distanceAtrMultiple: entryPrecision.distanceAtrMultiple,
      entryState: entryPrecision.entryState,
      entryStateLabel: entryPrecision.entryStateLabel,
      selectedTargetCategoryPips: targetSelection.selectedTargetPips,
      targetSelection,
      invalidationLevel: report.setup.keyInvalidationLevel,
      potentialTargets: {
        tp1: report.setup.takeProfit1,
        tp2: report.setup.takeProfit2,
        tp3: report.setup.takeProfit3,
      },
      riskRewardRatio: report.setup.riskRewardRatio,
      estimatedDuration: report.setup.estimatedDuration,
      requiredConfirmation:
        report.setup.entryConfirmationConditions.length > 0
          ? report.setup.entryConfirmationConditions
          : ["LTF MSS / displacement candle close in trade direction", "Hold inside unmitigated POI zone"],
      invalidationConditions: [
        report.setup.keyInvalidationLevel !== null
          ? `Candle close beyond ${roundPriceByPip(report.setup.keyInvalidationLevel, pipSize)}`
          : "Break of controlling swing high/low",
        "Entry zone becomes fully mitigated without displacement",
        "High-impact macro event invalidates pre-news structure",
      ],
    },
    quality: {
      scores,
      mainSupportingEvidence: mainSupporting.length > 0 ? mainSupporting : report.setup.reasonsFor.slice(0, 3),
      mainOpposingEvidence: mainOpposing.length > 0 ? mainOpposing : report.setup.reasonsAgainst.slice(0, 3),
    },
    dualDirectionCase: dualDirection,
    macroEventRisk: macroRisk,
    mtfStack: {
      tiers: mtfTiers,
      alignedCount,
      activeTierCount: activeTiers.length,
      agreements: report.multiTimeframeContext?.agreements ?? [],
      disagreements: Array.from(new Set(mtfDisagreements)),
      ltfOverrideDetected,
      summary: `${alignedCount}/${activeTiers.length} active TFs aligned${ltfOverrideDetected ? " (LTF override warning)" : ""}`,
    },
    finalVerdict: verdict,
    finalVerdictReason: verdictReason,
    educationalNotice: EDUCATIONAL_SHORT_TERM_NOTICE,
  };
}

/**
 * Compares an original ShortTermAnalysisReport against a freshly computed update
 * without silently overwriting the original analysis.
 */
export function reassessOpportunityAgainstLatest(params: {
  originalSnapshotId: string;
  updatedSnapshotId: string;
  originalTimestamp: string;
  updatedTimestamp: string;
  pipSize: number;
  original: ShortTermAnalysisReport;
  updated: ShortTermAnalysisReport;
}): ContinuousReassessmentDiff {
  const { original, updated, pipSize } = params;
  const whatChanged: string[] = [];
  const whyItChanged: string[] = [];

  const priceChangePips =
    original.marketInfo.currentPrice > 0
      ? Number(
          (((updated.marketInfo.currentPrice - original.marketInfo.currentPrice) / pipSize)).toFixed(1)
        )
      : null;

  const origAtr = original.opportunity.targetSelection.atrPips;
  const updAtr = updated.opportunity.targetSelection.atrPips;
  const atrChangePct =
    origAtr > 0 ? Number((((updAtr - origAtr) / origAtr) * 100).toFixed(1)) : null;

  if (priceChangePips !== null && Math.abs(priceChangePips) >= 1) {
    whatChanged.push(`Price moved ${priceChangePips > 0 ? "+" : ""}${priceChangePips} pips`);
    whyItChanged.push(`Live market repriced from ${original.marketInfo.currentPrice} to ${updated.marketInfo.currentPrice}.`);
  }
  if (atrChangePct !== null && Math.abs(atrChangePct) >= 10) {
    whatChanged.push(`ATR volatility shifted ${atrChangePct > 0 ? "+" : ""}${atrChangePct}%`);
    whyItChanged.push(`Current volatility is now ${updAtr}p vs ${origAtr}p originally.`);
  }
  if (original.finalVerdict !== updated.finalVerdict) {
    whatChanged.push(`Verdict: ${original.finalVerdict} → ${updated.finalVerdict}`);
    whyItChanged.push(updated.finalVerdictReason);
  }
  if (original.opportunity.entryState !== updated.opportunity.entryState) {
    whatChanged.push(`Entry state: ${original.opportunity.entryState} → ${updated.opportunity.entryState}`);
    whyItChanged.push(`Live proximity relative to the proposed entry zone changed.`);
  }
  if (original.opportunity.action !== updated.opportunity.action) {
    whatChanged.push(`Action: ${original.opportunity.action} → ${updated.opportunity.action}`);
    whyItChanged.push(updated.dualDirectionCase.rationale);
  }
  if (
    original.opportunity.selectedTargetCategoryPips !==
    updated.opportunity.selectedTargetCategoryPips
  ) {
    whatChanged.push(
      `Target category: ${original.opportunity.selectedTargetCategoryPips ?? "None"}p → ${updated.opportunity.selectedTargetCategoryPips ?? "None"}p`
    );
    whyItChanged.push(updated.opportunity.targetSelection.rationale);
  }

  const origInv = original.opportunity.invalidationLevel;
  const invBreached =
    origInv !== null &&
    ((original.opportunity.action === "BUY" && updated.marketInfo.currentPrice <= origInv) ||
      (original.opportunity.action === "SELL" && updated.marketInfo.currentPrice >= origInv));

  const originalStillValid =
    original.finalVerdict !== "NO VALID SETUP" &&
    !invBreached &&
    updated.opportunity.entryState !== "INVALIDATED_SETUP" &&
    updated.opportunity.entryState !== "EXPIRED_OPPORTUNITY" &&
    updated.finalVerdict !== "NO VALID SETUP" &&
    updated.opportunity.action === original.opportunity.action;

  const validityExplanation = invBreached
    ? `Original ${original.opportunity.action} setup INVALIDATED: live price (${updated.marketInfo.currentPrice}) breached invalidation (${origInv}).`
    : !originalStillValid
      ? `Original thesis is no longer valid under current market structure (${updated.finalVerdict}: ${updated.finalVerdictReason}).`
      : `Original ${original.opportunity.action} setup remains structurally intact at ${updated.opportunity.proposedEntryZone} (${updated.finalVerdict}).`;

  if (whatChanged.length === 0) {
    whatChanged.push("No material change in verdict, entry state, or target category.");
    whyItChanged.push("Latest market snapshot remains closely aligned with original analysis.");
  }

  return {
    originalSnapshotId: params.originalSnapshotId,
    updatedSnapshotId: params.updatedSnapshotId,
    originalTimestamp: params.originalTimestamp,
    updatedTimestamp: params.updatedTimestamp,
    originalVerdict: original.finalVerdict,
    updatedVerdict: updated.finalVerdict,
    originalAction: original.opportunity.action,
    updatedAction: updated.opportunity.action,
    originalEntryState: original.opportunity.entryState,
    updatedEntryState: updated.opportunity.entryState,
    originalStillValid,
    validityExplanation,
    priceChangePips,
    atrChangePct,
    whatChanged,
    whyItChanged,
    scoreDeltas: {
      directionalConfidence:
        updated.quality.scores.directionalConfidence - original.quality.scores.directionalConfidence,
      setupQuality: updated.quality.scores.setupQuality - original.quality.scores.setupQuality,
      entryPrecision: updated.quality.scores.entryPrecision - original.quality.scores.entryPrecision,
      marketStructureAlignment:
        updated.quality.scores.marketStructureAlignment -
        original.quality.scores.marketStructureAlignment,
      dataReliability:
        updated.quality.scores.dataReliability - original.quality.scores.dataReliability,
      riskToRewardSuitability:
        updated.quality.scores.riskToRewardSuitability -
        original.quality.scores.riskToRewardSuitability,
    },
  };
}
