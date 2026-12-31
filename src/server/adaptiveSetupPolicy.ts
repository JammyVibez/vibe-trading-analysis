/**
 * Adaptive setup policy.
 *
 * Splits ICT/SMC evidence into two tiers:
 *   - ESSENTIAL: conditions without which a setup is not a setup at all
 *     (trustworthy data, a directional bias, valid SL/TP geometry, a real
 *     invalidation level). These are never relaxed.
 *   - QUALITY: conditions that describe how *good* a setup is. Every one is
 *     still evaluated and reported, but only the subset that the active entry
 *     model depends on is required.
 *
 * This removes the legacy "every optional confluence must line up" behaviour
 * that left otherwise-valid setups stuck, without lowering any score threshold
 * and without deleting any analysis.
 */

export type EntryModel =
  | "market_execution"
  | "limit_retracement"
  | "ote_deep_retracement"
  | "breakout_retest";

export type SetupCriterionId =
  | "data_quality"
  | "directional_bias"
  | "risk_geometry"
  | "invalidation"
  | "structure_shift"
  | "poi_fvg"
  | "liquidity_draw"
  | "htf_alignment"
  | "dealing_zone"
  | "macro_clearance";

export type CriterionTier = "essential" | "quality";

export const ESSENTIAL_CRITERIA: readonly SetupCriterionId[] = [
  "data_quality",
  "directional_bias",
  "risk_geometry",
  "invalidation",
];

export const QUALITY_CRITERIA: readonly SetupCriterionId[] = [
  "structure_shift",
  "poi_fvg",
  "liquidity_draw",
  "htf_alignment",
  "dealing_zone",
  "macro_clearance",
];

export const criterionTier = (id: SetupCriterionId): CriterionTier =>
  ESSENTIAL_CRITERIA.includes(id) ? "essential" : "quality";

export interface EntryModelDefinition {
  model: EntryModel;
  label: string;
  description: string;
  /** Quality criteria promoted to required for this model. */
  requires: SetupCriterionId[];
  /** Quality criteria that meaningfully raise ranking for this model. */
  bonus: SetupCriterionId[];
}

/**
 * Each model encodes a different, individually-valid way to enter. A setup only
 * has to satisfy the requirements of the model it actually belongs to.
 */
export const ENTRY_MODELS: Record<EntryModel, EntryModelDefinition> = {
  market_execution: {
    model: "market_execution",
    label: "Market Execution",
    description: "Enter at market off a confirmed structural shift; no deep retracement is required.",
    requires: ["structure_shift"],
    bonus: ["liquidity_draw", "htf_alignment"],
  },
  limit_retracement: {
    model: "limit_retracement",
    label: "Limit Retracement",
    description: "Wait for price to retrace into an unmitigated POI / FVG before entering.",
    requires: ["poi_fvg"],
    bonus: ["dealing_zone", "structure_shift"],
  },
  ote_deep_retracement: {
    model: "ote_deep_retracement",
    label: "OTE Deep Retracement",
    description: "Enter inside the optimal trade entry pocket of a valid dealing range.",
    requires: ["dealing_zone", "poi_fvg"],
    bonus: ["liquidity_draw"],
  },
  breakout_retest: {
    model: "breakout_retest",
    label: "Breakout / Retest",
    description: "Enter on the retest of a broken structure or range edge.",
    requires: ["structure_shift", "poi_fvg"],
    bonus: ["htf_alignment"],
  },
};

export interface AdaptiveMarketConditions {
  /** Structural bias derived from the existing ICT/SMC engines. */
  directionalBias: "Bullish" | "Bearish" | "Neutral";
  /** True when price is already inside / at the proposed entry zone. */
  priceAtEntryZone: boolean;
  /** Distance from spot to the proposed zone midpoint, in basis points. */
  distanceToZoneBps: number | null;
  /** Whether a valid dealing range with premium/discount was established. */
  dealingRangeValid: boolean;
  /** Whether price sits inside the optimal trade entry pocket. */
  inOtePocket: boolean;
  /** Whether a fresh BOS/MSS/CHOCH was just confirmed. */
  freshStructureShift: boolean;
  /** Whether an unmitigated FVG / order block is present. */
  hasPoi: boolean;
  /** Whether price is retesting a broken level. */
  retestingBrokenLevel: boolean;
  /** High-impact macro event window open. */
  macroWindowOpen: boolean;
}

export interface AdaptivePolicyConfig {
  /** Distance (bps) below which spot counts as "at" the entry zone. */
  atZoneThresholdBps: number;
  /** Distance (bps) beyond which a retracement entry model is preferred. */
  farFromZoneBps: number;
  /** Ranking floor for the quality score. Does not replace the setup-quality gate. */
  minQualityScore: number;
}

export const DEFAULT_ADAPTIVE_POLICY: AdaptivePolicyConfig = {
  atZoneThresholdBps: 15,
  farFromZoneBps: 45,
  minQualityScore: 60,
};

/**
 * Chooses the entry model that fits current conditions. Order matters: the most
 * specific, evidence-backed model wins.
 */
export function selectEntryModel(
  conditions: AdaptiveMarketConditions,
  config: AdaptivePolicyConfig = DEFAULT_ADAPTIVE_POLICY
): EntryModel {
  const atZone =
    conditions.priceAtEntryZone ||
    (conditions.distanceToZoneBps !== null && conditions.distanceToZoneBps <= config.atZoneThresholdBps);
  const far =
    conditions.distanceToZoneBps !== null && conditions.distanceToZoneBps >= config.farFromZoneBps;

  if (conditions.retestingBrokenLevel && conditions.hasPoi) return "breakout_retest";
  if (conditions.inOtePocket && conditions.dealingRangeValid && conditions.hasPoi) return "ote_deep_retracement";
  if (atZone && conditions.freshStructureShift) return "market_execution";
  if (far && conditions.hasPoi) return "limit_retracement";
  if (conditions.hasPoi) return "limit_retracement";
  if (conditions.freshStructureShift) return "market_execution";
  // No POI and no fresh shift: keep the model that demands the least additional
  // confluence. Essential gates still decide whether anything is published.
  return "market_execution";
}

export interface AdaptiveSetupInput {
  conditions: AdaptiveMarketConditions;
  /** Result of each criterion's existing evaluation. */
  criteria: Partial<Record<SetupCriterionId, boolean>>;
  /** Existing 0–100 scores, reused as ranking inputs. */
  directionalConfidence: number;
  setupQuality: number;
  config?: AdaptivePolicyConfig;
}

export interface AdaptiveSetupResult {
  entryModel: EntryModel;
  entryModelLabel: string;
  eligible: boolean;
  essentialFailures: string[];
  qualityMissing: SetupCriterionId[];
  qualityScore: number;
  qualityTier: "exceptional" | "strong" | "moderate" | "weak";
  rankingScore: number;
  requiredCriteria: SetupCriterionId[];
  notes: string[];
}

const CRITERION_LABELS: Record<SetupCriterionId, string> = {
  data_quality: "Market data verified",
  directional_bias: "Directional bias established",
  risk_geometry: "Valid SL/entry/TP geometry",
  invalidation: "Invalidation level defined",
  structure_shift: "BOS / MSS / CHOCH structure shift",
  poi_fvg: "Unmitigated FVG / order block POI",
  liquidity_draw: "Liquidity sweep / draw target",
  htf_alignment: "Higher-timeframe alignment",
  dealing_zone: "Dealing-zone (premium/discount) placement",
  macro_clearance: "Macro event clearance",
};

export function criterionLabel(id: SetupCriterionId): string {
  return CRITERION_LABELS[id];
}

const QUALITY_WEIGHT: Record<string, number> = {
  structure_shift: 22,
  poi_fvg: 22,
  dealing_zone: 16,
  liquidity_draw: 16,
  htf_alignment: 14,
  macro_clearance: 10,
};

function qualityTierOf(score: number): AdaptiveSetupResult["qualityTier"] {
  if (score >= 85) return "exceptional";
  if (score >= 70) return "strong";
  if (score >= 55) return "moderate";
  return "weak";
}

/**
 * Evaluates a setup under the adaptive policy.
 *
 * Essential failures reject. Missing model-specific criteria reject. Missing
 * *other* quality criteria only reduce the ranking score — they are reported so
 * the analysis stays complete.
 */
export function evaluateAdaptiveSetup(input: AdaptiveSetupInput): AdaptiveSetupResult {
  const config = input.config ?? DEFAULT_ADAPTIVE_POLICY;
  const entryModel = selectEntryModel(input.conditions, config);
  const def = ENTRY_MODELS[entryModel];
  const notes: string[] = [];

  const essentialFailures: string[] = [];
  for (const id of ESSENTIAL_CRITERIA) {
    if (input.criteria[id] !== true) {
      essentialFailures.push(`ESSENTIAL: ${CRITERION_LABELS[id]} not satisfied.`);
    }
  }

  const requiredCriteria: SetupCriterionId[] = [...def.requires];
  const modelFailures: string[] = [];
  for (const id of requiredCriteria) {
    if (input.criteria[id] !== true) {
      modelFailures.push(`MODEL (${def.label}): ${CRITERION_LABELS[id]} required for this entry model.`);
    }
  }

  if (input.conditions.macroWindowOpen && input.criteria.macro_clearance !== true) {
    notes.push("High-impact macro window open — entry confirmation is held until the window clears.");
  }

  // Quality score is computed over all quality criteria so the analysis stays
  // complete even when a criterion is not required by the active model.
  let weighted = 0;
  let totalWeight = 0;
  const qualityMissing: SetupCriterionId[] = [];
  for (const id of QUALITY_CRITERIA) {
    const weight = QUALITY_WEIGHT[id] ?? 10;
    totalWeight += weight;
    if (input.criteria[id] === true) weighted += weight;
    else qualityMissing.push(id);
  }
  const qualityScore = totalWeight > 0 ? Math.round((weighted / totalWeight) * 100) : 0;

  // Ranking blends structural quality with the existing, unchanged score pair.
  const rankingScore = Math.round(
    0.4 * qualityScore + 0.35 * input.setupQuality + 0.25 * input.directionalConfidence
  );

  const eligible =
    essentialFailures.length === 0 &&
    modelFailures.length === 0 &&
    qualityScore >= config.minQualityScore &&
    !(input.conditions.macroWindowOpen && input.criteria.macro_clearance !== true);

  if (qualityScore < config.minQualityScore) {
    notes.push(
      `Quality score ${qualityScore}/100 is below the ${config.minQualityScore}/100 ranking floor.`
    );
  }

  return {
    entryModel,
    entryModelLabel: def.label,
    eligible,
    essentialFailures: [...essentialFailures, ...modelFailures],
    qualityMissing,
    qualityScore,
    qualityTier: qualityTierOf(qualityScore),
    rankingScore,
    requiredCriteria,
    notes,
  };
}

/**
 * Maps the adaptive result onto the legacy `confirmationPending` channel so the
 * existing publication gate can consume it without behavioural surprises.
 */
export function adaptiveConfirmationPending(result: AdaptiveSetupResult): string[] {
  if (result.eligible) return [];
  return result.essentialFailures;
}
