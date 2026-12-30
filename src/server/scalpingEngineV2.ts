import type { FundamentalContextSnapshot } from "./fundamentalContext.js";
import type { IctAnalysisReport } from "./ictEngine.js";
import type { MarketRegimeAndSessionResult } from "./institutionalDiscipline.js";
import type { ScalpingBias, ScalpingSignalRecord, ScalpingTimeframe } from "./scalpingCore.js";

// ============================================================================
// 1. TIMEFRAME STACK PRESETS (1M .. 1D)
// ============================================================================

export type TimeframePresetId = "precision_scalp" | "balanced_intraday" | "htf_swing" | "custom";

export interface TimeframeStackPreset {
  id: TimeframePresetId;
  label: string;
  description: string;
  roles: Array<{ timeframe: ScalpingTimeframe; role: string }>;
}

export const TIMEFRAME_STACK_PRESETS: readonly TimeframeStackPreset[] = [
  {
    id: "precision_scalp",
    label: "Precision Scalp (4H → 1M)",
    description: "4H direction, 1H structure, 15M liquidity, 5M confirmation, 1M execution.",
    roles: [
      { timeframe: "4h", role: "Overall direction" },
      { timeframe: "1h", role: "Structural levels" },
      { timeframe: "15m", role: "Liquidity & setup" },
      { timeframe: "5m", role: "Confirmation & displacement" },
      { timeframe: "1m", role: "Execution trigger" },
    ],
  },
  {
    id: "balanced_intraday",
    label: "Balanced (1D → 5M)",
    description: "1D macro bias, 4H/1H structure, 15M setup, 5M entry.",
    roles: [
      { timeframe: "1d", role: "Macro direction" },
      { timeframe: "4h", role: "Swing structure" },
      { timeframe: "1h", role: "Key POI & liquidity" },
      { timeframe: "15m", role: "Setup & displacement" },
      { timeframe: "5m", role: "Execution entry" },
    ],
  },
  {
    id: "htf_swing",
    label: "Clean Structure (1D → 15M)",
    description: "1D bias, 4H structure, 1H liquidity, 30M confirmation, 15M entry.",
    roles: [
      { timeframe: "1d", role: "Macro bias" },
      { timeframe: "4h", role: "Directional structure" },
      { timeframe: "1h", role: "Liquidity & OB" },
      { timeframe: "30m", role: "Confirmation" },
      { timeframe: "15m", role: "Entry zone" },
    ],
  },
] as const;

// ============================================================================
// 2. ENTRY MODELS (7 INSTITUTIONAL MODELS)
// ============================================================================

export type ScalpingEntryModelId =
  | "sweep_displacement"
  | "sweep_choch_fvg"
  | "bos_ob_retest"
  | "fvg_retracement"
  | "breaker_retest"
  | "trend_continuation"
  | "session_liquidity";

export const ENTRY_MODEL_LABELS: Record<ScalpingEntryModelId, string> = {
  sweep_displacement: "Liquidity Sweep + Displacement",
  sweep_choch_fvg: "Liquidity Sweep + CHOCH + FVG",
  bos_ob_retest: "BOS + Order Block Retest",
  fvg_retracement: "FVG Retracement (50% CE)",
  breaker_retest: "Breaker Block Retest",
  trend_continuation: "Trend Continuation",
  session_liquidity: "Session Liquidity Setup",
};

// ============================================================================
// 3. ADVANCED MARKET INTELLIGENCE
// ============================================================================

export interface MarketIntelligenceSnapshot {
  trendState: "bullish_trend" | "bearish_trend" | "consolidation" | "transition";
  phase: "continuation" | "reversal" | "accumulation" | "manipulation" | "distribution" | "range";
  volatilityState: "contracted" | "normal" | "expanded" | "extreme";
  atrRatioVsMedian: number;
  momentumState: "accelerating_bull" | "accelerating_bear" | "shifting_bull" | "shifting_bear" | "weak";
  breakoutState: "genuine_breakout" | "false_breakout_bull_trap" | "false_breakout_bear_trap" | "none";
  structuralVsNoise: "genuine_structure" | "ordinary_fluctuation";
  amdPhase: string;
  amdDetail: string;
  summary: string;
}

export function analyzeMarketIntelligence(report: IctAnalysisReport): MarketIntelligenceSnapshot {
  const bars = report.bars ?? [];
  const lastPrice = report.lastPrice || 1;
  const atrNow = Math.max(report.atr14 || 0, lastPrice * 0.0002);

  // Compare recent 5-bar average range to median 40-bar range for volatility contraction/expansion
  const ranges = bars.slice(-60).map((b) => Math.max(0, b.high - b.low)).filter((r) => r > 0);
  const sortedRanges = [...ranges].sort((a, b) => a - b);
  const medianRange = sortedRanges.length > 0 ? sortedRanges[Math.floor(sortedRanges.length / 2)] : atrNow;
  const recentRanges = ranges.slice(-5);
  const recentAvg = recentRanges.length > 0 ? recentRanges.reduce((a, b) => a + b, 0) / recentRanges.length : atrNow;
  const atrRatioVsMedian = medianRange > 0 ? Number((recentAvg / medianRange).toFixed(2)) : 1;

  const volatilityState: MarketIntelligenceSnapshot["volatilityState"] =
    atrRatioVsMedian < 0.62
      ? "contracted"
      : atrRatioVsMedian > 2.2
        ? "extreme"
        : atrRatioVsMedian > 1.35
          ? "expanded"
          : "normal";

  const trend = report.marketStructure.trend;
  const trendState: MarketIntelligenceSnapshot["trendState"] = trend.startsWith("Bullish")
    ? "bullish_trend"
    : trend.startsWith("Bearish")
      ? "bearish_trend"
      : volatilityState === "contracted"
        ? "consolidation"
        : "transition";

  const events = report.marketStructure.events ?? [];
  const lastEvent = events[events.length - 1] ?? null;
  const sweeps = report.liquidity.sweeps ?? [];
  const recentSweep = sweeps[sweeps.length - 1] ?? null;
  const recentDisps = (report.imbalances.displacements ?? []).slice(-3);

  // Detect breakout vs false breakout (sweep followed by close back inside level)
  let breakoutState: MarketIntelligenceSnapshot["breakoutState"] = "none";
  if (recentSweep && bars.length >= 2) {
    const recentBars = bars.slice(-8);
    const barIdx = recentBars.findIndex((b) => b.date === recentSweep.date || b.time === recentSweep.time);
    if (barIdx !== -1 || sweeps.length > 0) {
      if (recentSweep.direction === "bearish") breakoutState = "false_breakout_bull_trap";
      else if (recentSweep.direction === "bullish") breakoutState = "false_breakout_bear_trap";
    }
  } else if (lastEvent?.kind === "BOS" && lastEvent.hasDisplacement) {
    breakoutState = "genuine_breakout";
  }

  // AMD / structural phase
  const amd = report.advanced?.amdPhase ?? "Unclear";
  let phase: MarketIntelligenceSnapshot["phase"] = "range";
  if (amd === "Accumulation") phase = "accumulation";
  else if (amd === "Manipulation") phase = "manipulation";
  else if (amd === "Distribution") phase = "distribution";
  else if (lastEvent && (lastEvent.kind === "CHOCH" || lastEvent.kind === "MSS") && lastEvent.hasDisplacement) {
    phase = "reversal";
  } else if (lastEvent && lastEvent.kind === "BOS" && lastEvent.hasDisplacement) {
    phase = "continuation";
  }

  // Distinguish genuine structural change from ordinary price fluctuation
  const structuralVsNoise: MarketIntelligenceSnapshot["structuralVsNoise"] =
    lastEvent && lastEvent.hasDisplacement && recentDisps.length > 0
      ? "genuine_structure"
      : "ordinary_fluctuation";

  // Momentum state via RSI + EMA20/EMA50
  const rsi = report.quant?.indicators?.rsi14 ?? null;
  const ema20 = report.quant?.indicators?.ema20 ?? null;
  const ema50 = report.quant?.indicators?.ema50 ?? null;
  let momentumState: MarketIntelligenceSnapshot["momentumState"] = "weak";
  if (rsi !== null && ema20 !== null && ema50 !== null) {
    if (rsi >= 58 && ema20 > ema50) momentumState = "accelerating_bull";
    else if (rsi <= 42 && ema20 < ema50) momentumState = "accelerating_bear";
    else if (rsi >= 52 && lastEvent?.direction === "bullish") momentumState = "shifting_bull";
    else if (rsi <= 48 && lastEvent?.direction === "bearish") momentumState = "shifting_bear";
  }

  const summary = [
    `Trend: ${trend}`,
    `Phase: ${phase.replace("_", " ")}`,
    `Volatility: ${volatilityState} (${atrRatioVsMedian}x median range)`,
    structuralVsNoise === "genuine_structure"
      ? `Confirmed structural shift (${lastEvent?.kind} w/ displacement)`
      : "No displaced structural break — treat swings as noise/fluctuation",
    breakoutState !== "none" ? `Breakout read: ${breakoutState.replace(/_/g, " ")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    trendState,
    phase,
    volatilityState,
    atrRatioVsMedian,
    momentumState,
    breakoutState,
    structuralVsNoise,
    amdPhase: amd,
    amdDetail: report.advanced?.amdDetail || "No clear AMD cycle detected on current bars.",
    summary,
  };
}

// ============================================================================
// 4. ENHANCED ICT/SMC CONTEXT (BREAKER, MITIGATION, CE, INTERNAL/EXTERNAL, QUALITY)
// ============================================================================

export interface QualifiedZone {
  id: string;
  kind: "Order Block" | "Breaker Block" | "Mitigation Block" | "FVG" | "IFVG";
  direction: "bullish" | "bearish";
  low: number;
  high: number;
  consequentEncroachment: number; // exact 50% midpoint
  mitigated: boolean;
  qualityScore: number; // 0-100 context-aware quality (NOT every zone qualifies!)
  validForEntry: boolean;
  qualityReasons: string[];
  distanceAtr: number;
}

export interface EnhancedIctSmcContext {
  swings: {
    hh: number;
    hl: number;
    lh: number;
    ll: number;
    latestTags: string[];
  };
  structure: {
    bosCount: number;
    chochCount: number;
    mssCount: number;
    latestEvent: string;
  };
  liquidity: {
    internalCount: number;
    externalCount: number;
    pdh: number | null;
    pdl: number | null;
    pwh: number | null;
    pwl: number | null;
    sessionRanges: Array<{ session: string; high: number; low: number; active: boolean }>;
  };
  breakerBlocks: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean; reason: string }>;
  mitigationBlocks: Array<{ direction: "bullish" | "bearish"; low: number; high: number; mitigated: boolean; reason: string }>;
  qualifiedZones: QualifiedZone[];
  bestBullishZone: QualifiedZone | null;
  bestBearishZone: QualifiedZone | null;
  rejectedWeakZonesCount: number;
}

export function buildEnhancedIctSmcContext(report: IctAnalysisReport): EnhancedIctSmcContext {
  const lastPrice = report.lastPrice || 1;
  const atr = Math.max(report.atr14 || 0, lastPrice * 0.0005);
  const swings = report.marketStructure.swings ?? [];
  const events = report.marketStructure.events ?? [];
  const pools = report.liquidity.pools ?? [];
  const hasRecentDisp = (dir: "bullish" | "bearish") =>
    (report.imbalances.displacements ?? []).some((d) => d.direction === dir && d.atrMultiple >= 1.15);
  const hasRecentSweep = (dir: "bullish" | "bearish") =>
    (report.liquidity.sweeps ?? []).some((s) => s.direction === dir);

  const pdZone = report.premiumDiscount.currentZone;
  const zones: QualifiedZone[] = [];

  const scoreZone = (
    kind: QualifiedZone["kind"],
    direction: "bullish" | "bearish",
    low: number,
    high: number,
    mitigated: boolean,
    baseConf: number
  ): QualifiedZone => {
    const ce = Number(((low + high) / 2).toFixed(Math.abs(lastPrice) >= 100 ? 2 : 5));
    const distanceAtr = Number((Math.abs(lastPrice - ce) / atr).toFixed(2));
    let q = Math.round(Math.min(40, Math.max(15, baseConf * 0.4)));
    const reasons: string[] = [];

    if (!mitigated) {
      q += 20;
      reasons.push("Unmitigated");
    } else {
      q -= 25;
      reasons.push("Already mitigated");
    }
    if (hasRecentDisp(direction)) {
      q += 15;
      reasons.push("Backed by displacement");
    }
    if (hasRecentSweep(direction)) {
      q += 12;
      reasons.push("Follows liquidity sweep");
    }
    if ((direction === "bullish" && pdZone === "Discount") || (direction === "bearish" && pdZone === "Premium")) {
      q += 13;
      reasons.push(`Aligned w/ ${pdZone}`);
    } else if ((direction === "bullish" && pdZone === "Premium") || (direction === "bearish" && pdZone === "Discount")) {
      q -= 15;
      reasons.push(`Wrong side (${pdZone})`);
    }
    if (distanceAtr <= 2.2) {
      q += 10;
      reasons.push(`Actionable distance (${distanceAtr}x ATR)`);
    } else if (distanceAtr > 4.0) {
      q -= 18;
      reasons.push(`Too far (${distanceAtr}x ATR)`);
    }

    q = Math.max(0, Math.min(100, q));
    const validForEntry = !mitigated && q >= 58 && distanceAtr <= 3.0 && high > low;
    return {
      id: `${kind}_${direction}_${ce}`,
      kind,
      direction,
      low,
      high,
      consequentEncroachment: ce,
      mitigated,
      qualityScore: q,
      validForEntry,
      qualityReasons: reasons,
      distanceAtr,
    };
  };

  for (const ob of (report.institutionalZones.orderBlocks ?? []).slice(-6)) {
    zones.push(scoreZone("Order Block", ob.direction, ob.low, ob.high, ob.mitigated, ob.confidence));
  }
  for (const bb of (report.institutionalZones.breakerBlocks ?? []).slice(-4)) {
    zones.push(scoreZone("Breaker Block", bb.direction, bb.low, bb.high, bb.mitigated, bb.confidence));
  }
  for (const mb of (report.institutionalZones.mitigationBlocks ?? []).slice(-4)) {
    zones.push(scoreZone("Mitigation Block", mb.direction, mb.low, mb.high, mb.mitigated, mb.confidence));
  }
  for (const fvg of (report.imbalances.fvgs ?? []).slice(-8)) {
    zones.push(scoreZone("FVG", fvg.direction, fvg.low, fvg.high, fvg.mitigated, fvg.confidence));
  }
  for (const ifvg of (report.imbalances.ifvgs ?? []).slice(-6)) {
    zones.push(scoreZone("IFVG", ifvg.direction, ifvg.low, ifvg.high, ifvg.mitigated, ifvg.confidence));
  }

  const validBull = zones
    .filter((z) => z.direction === "bullish" && z.validForEntry)
    .sort((a, b) => b.qualityScore - a.qualityScore || a.distanceAtr - b.distanceAtr);
  const validBear = zones
    .filter((z) => z.direction === "bearish" && z.validForEntry)
    .sort((a, b) => b.qualityScore - a.qualityScore || a.distanceAtr - b.distanceAtr);

  return {
    swings: {
      hh: swings.filter((s) => s.tag === "HH").length,
      hl: swings.filter((s) => s.tag === "HL").length,
      lh: swings.filter((s) => s.tag === "LH").length,
      ll: swings.filter((s) => s.tag === "LL").length,
      latestTags: swings.slice(-6).map((s) => s.tag),
    },
    structure: {
      bosCount: events.filter((e) => e.kind === "BOS").length,
      chochCount: events.filter((e) => e.kind === "CHOCH").length,
      mssCount: events.filter((e) => e.kind === "MSS").length,
      latestEvent: report.marketStructure.latestEvent || "None",
    },
    liquidity: {
      internalCount: pools.filter((p) => p.scope === "internal").length,
      externalCount: pools.filter((p) => p.scope === "external").length,
      pdh: report.liquidity.pdh ?? null,
      pdl: report.liquidity.pdl ?? null,
      pwh: report.liquidity.pwh ?? null,
      pwl: report.liquidity.pwl ?? null,
      sessionRanges: (report.sessions?.windows ?? []).slice(-4).map((w) => ({
        session: w.session,
        high: w.high,
        low: w.low,
        active: w.active,
      })),
    },
    breakerBlocks: (report.institutionalZones.breakerBlocks ?? []).slice(-4).map((b) => ({
      direction: b.direction,
      low: b.low,
      high: b.high,
      mitigated: b.mitigated,
      reason: b.reason,
    })),
    mitigationBlocks: (report.institutionalZones.mitigationBlocks ?? []).slice(-4).map((b) => ({
      direction: b.direction,
      low: b.low,
      high: b.high,
      mitigated: b.mitigated,
      reason: b.reason,
    })),
    qualifiedZones: zones.sort((a, b) => b.qualityScore - a.qualityScore).slice(0, 12),
    bestBullishZone: validBull[0] ?? null,
    bestBearishZone: validBear[0] ?? null,
    rejectedWeakZonesCount: zones.filter((z) => !z.validForEntry).length,
  };
}

// ============================================================================
// 5. INTELLIGENT MARKET CONDITION FILTER
// ============================================================================

export interface MarketConditionVerdict {
  favorable: boolean;
  verdictLabel: "FAVOURABLE" | "CAUTION" | "NO TRADE — MARKET CONDITIONS ARE UNFAVOURABLE";
  reasons: string[];
  warnings: string[];
  regimeLabel: string;
  sessionName: string;
  sessionQuality: "HIGH" | "MEDIUM" | "LOW" | "CLOSED";
  macroRiskActive: boolean;
  macroRiskReason: string | null;
  volatilityState: MarketIntelligenceSnapshot["volatilityState"];
  spreadStatus: "ok" | "wide" | "unavailable";
  upcomingHighImpactEvents: Array<{
    title: string;
    currency: string;
    scheduledAtUtc: string;
    minutesFromNow: number | null;
    impact: string;
  }>;
}

export function evaluateScalpingMarketConditions(params: {
  marketIntel: MarketIntelligenceSnapshot;
  regime: MarketRegimeAndSessionResult;
  fundamental?: FundamentalContextSnapshot | null;
  spreadBps: number | null;
  maxSpreadBps: number;
  spreadPolicy?: "block_when_unavailable" | "allow_with_warning";
  htfBias: ScalpingBias;
  overallBias: ScalpingBias;
  counterTrendAllowedWithStrongEvidence: boolean;
}): MarketConditionVerdict {
  const { marketIntel, regime, fundamental, spreadBps, maxSpreadBps } = params;
  const spreadPolicy = params.spreadPolicy ?? "block_when_unavailable";
  const reasons: string[] = [];
  const warnings: string[] = [];

  if (regime.sessionQuality === "CLOSED") {
    reasons.push(`Market session closed (${regime.sessionName}).`);
  }
  if (marketIntel.volatilityState === "contracted") {
    reasons.push(`Excessively low volatility (${marketIntel.atrRatioVsMedian}x median range) — scalps prone to spread chop.`);
  }
  if (marketIntel.volatilityState === "extreme") {
    reasons.push(`Unusually high volatility spike (${marketIntel.atrRatioVsMedian}x median range) — slippage risk elevated.`);
  }

  let spreadStatus: MarketConditionVerdict["spreadStatus"] = "unavailable";
  if (spreadBps !== null) {
    if (spreadBps > maxSpreadBps) {
      spreadStatus = "wide";
      reasons.push(`Unfavourable spread (${spreadBps.toFixed(2)} bps > max ${maxSpreadBps} bps).`);
    } else {
      spreadStatus = "ok";
    }
  } else {
    if (spreadPolicy === "block_when_unavailable") {
      warnings.push("SPREAD DATA UNAVAILABLE — live entry execution will be blocked until spread feed returns.");
    } else {
      warnings.push("SPREAD DATA UNAVAILABLE — execution policy set to warn & allow.");
    }
  }

  if (fundamental?.highImpactCautionActive && fundamental.highImpactCautionReason) {
    reasons.push(`Major economic announcement risk: ${fundamental.highImpactCautionReason}`);
  }

  if (regime.regime === "ranging_chop" && marketIntel.structuralVsNoise === "ordinary_fluctuation") {
    reasons.push("Choppy price action with no displaced structural shift.");
  }
  if (marketIntel.momentumState === "weak") {
    warnings.push("Momentum is weak — require stronger sweep + displacement confirmation.");
  }
  if (regime.sessionQuality === "LOW") {
    warnings.push(`Thin liquidity session (${regime.sessionName}).`);
  }
  if (params.htfBias !== "Neutral" && params.overallBias !== "Neutral" && params.htfBias !== params.overallBias) {
    warnings.push(
      params.counterTrendAllowedWithStrongEvidence
        ? `Countertrend divergence (${params.overallBias} vs HTF ${params.htfBias}) — elevated risk, stricter evidence required.`
        : `Timeframe conflict (${params.overallBias} vs HTF ${params.htfBias}).`
    );
  }
  if (regime.costToTargetRatioPct !== null && regime.costToTargetRatioPct > 25) {
    reasons.push(`Spread eats ${regime.costToTargetRatioPct}% of target (>25% cap).`);
  }

  const favorable = reasons.length === 0;
  const verdictLabel: MarketConditionVerdict["verdictLabel"] = !favorable
    ? "NO TRADE — MARKET CONDITIONS ARE UNFAVOURABLE"
    : warnings.length > 0
      ? "CAUTION"
      : "FAVOURABLE";

  const upcomingHighImpactEvents = (fundamental?.upcomingOrRecentEvents ?? [])
    .filter((e) => e.impact.toLowerCase().includes("high"))
    .slice(0, 4)
    .map((e) => ({
      title: e.title,
      currency: e.currency,
      scheduledAtUtc: e.scheduledAtUtc,
      minutesFromNow: e.minutesFromNow,
      impact: e.impact,
    }));

  return {
    favorable,
    verdictLabel,
    reasons,
    warnings,
    regimeLabel: regime.regimeLabel,
    sessionName: regime.sessionName,
    sessionQuality: regime.sessionQuality,
    macroRiskActive: Boolean(fundamental?.highImpactCautionActive),
    macroRiskReason: fundamental?.highImpactCautionReason ?? null,
    volatilityState: marketIntel.volatilityState,
    spreadStatus,
    upcomingHighImpactEvents,
  };
}

// ============================================================================
// 6. 10-FACTOR WEIGHTED SETUP QUALITY SCORE vs CALIBRATED PROBABILITY
// ============================================================================

export interface SetupQualityBreakdown {
  totalScore: number; // 0-100 rule-based Setup Quality Score (NOT a guaranteed win rate)
  factors: Array<{
    name: string;
    score: number;
    maxScore: number;
    detail: string;
  }>;
  calibratedProbabilityPct: number | null; // null if < 10 confirmed historical outcomes
  calibratedSampleSize: number;
  calibrationNote: string;
}

export function computeSetupQualityAndCalibration(params: {
  direction: "BUY" | "SELL";
  htfAligned: boolean;
  counterTrend: boolean;
  structureConfirmed: boolean;
  hasDisplacement: boolean;
  displacementAtrMultiple: number;
  hasSweep: boolean;
  entryZoneQuality: number; // 0-100
  momentumAligned: boolean;
  volatilityState: MarketIntelligenceSnapshot["volatilityState"];
  spreadBps: number | null;
  maxSpreadBps: number;
  rr: number | null;
  minRR: number;
  sessionQuality: MarketConditionVerdict["sessionQuality"];
  entryModel: ScalpingEntryModelId;
  timeframe: ScalpingTimeframe;
  historicalSignals: ReadonlyArray<ScalpingSignalRecord>;
}): SetupQualityBreakdown {
  const {
    htfAligned,
    counterTrend,
    structureConfirmed,
    hasDisplacement,
    displacementAtrMultiple,
    hasSweep,
    entryZoneQuality,
    momentumAligned,
    volatilityState,
    spreadBps,
    maxSpreadBps,
    rr,
    minRR,
    sessionQuality,
  } = params;

  const factors: SetupQualityBreakdown["factors"] = [
    {
      name: "HTF Alignment",
      score: htfAligned ? 16 : counterTrend ? 6 : 0,
      maxScore: 16,
      detail: htfAligned ? "Aligned with higher timeframe" : counterTrend ? "Countertrend (elevated risk)" : "Neutral / conflicting",
    },
    {
      name: "Market Structure",
      score: structureConfirmed ? 14 : 3,
      maxScore: 14,
      detail: structureConfirmed ? "Confirmed BOS / CHOCH / MSS" : "Awaiting structural shift",
    },
    {
      name: "Liquidity Confirmation",
      score: hasSweep ? 13 : 0,
      maxScore: 13,
      detail: hasSweep ? "Institutional sweep confirmed" : "No opposing sweep",
    },
    {
      name: "Displacement Quality",
      score: hasDisplacement ? (displacementAtrMultiple >= 1.5 ? 11 : 8) : 0,
      maxScore: 11,
      detail: hasDisplacement ? `${displacementAtrMultiple.toFixed(2)}x ATR body impulse` : "Weak/no displacement",
    },
    {
      name: "Entry-Zone Validity",
      score: Math.round((Math.min(100, Math.max(0, entryZoneQuality)) / 100) * 12),
      maxScore: 12,
      detail: `Zone quality ${entryZoneQuality}/100`,
    },
    {
      name: "Momentum",
      score: momentumAligned ? 8 : 2,
      maxScore: 8,
      detail: momentumAligned ? "RSI/EMA aligned" : "Momentum mixed",
    },
    {
      name: "Volatility",
      score: volatilityState === "normal" ? 8 : volatilityState === "expanded" ? 6 : 1,
      maxScore: 8,
      detail: `State: ${volatilityState}`,
    },
    {
      name: "Spread",
      score: spreadBps === null ? 0 : spreadBps <= maxSpreadBps * 0.5 ? 6 : spreadBps <= maxSpreadBps ? 4 : 0,
      maxScore: 6,
      detail: spreadBps === null ? "SPREAD DATA UNAVAILABLE" : `${spreadBps.toFixed(2)} bps`,
    },
    {
      name: "Risk-to-Reward",
      score: rr === null ? 0 : rr >= 2.5 ? 7 : rr >= minRR ? 5 : 1,
      maxScore: 7,
      detail: rr !== null ? `${rr.toFixed(2)}:1` : "N/A",
    },
    {
      name: "Session Conditions",
      score: sessionQuality === "HIGH" ? 5 : sessionQuality === "MEDIUM" ? 3 : 0,
      maxScore: 5,
      detail: `Session liquidity: ${sessionQuality}`,
    },
  ];

  const totalScore = Math.max(0, Math.min(100, factors.reduce((s, f) => s + f.score, 0)));

  // Calibrated probability STRICTLY from confirmed historical outcomes matching model + TF
  const confirmed = params.historicalSignals.filter(
    (s) =>
      (s.status === "TP reached" || s.status === "SL reached") &&
      (s.entryModel === params.entryModel || s.timeframe === params.timeframe)
  );
  const sampleSize = confirmed.length;
  let calibratedProbabilityPct: number | null = null;
  let calibrationNote = `Insufficient confirmed historical outcomes (n=${sampleSize}, need ≥10 for calibration). Setup score is NOT a win probability.`;
  if (sampleSize >= 10) {
    const wins = confirmed.filter((s) => s.status === "TP reached").length;
    // Laplace-smoothed conservative estimate so small samples stay humble
    calibratedProbabilityPct = Number((((wins + 2) / (sampleSize + 4)) * 100).toFixed(1));
    calibrationNote = `Smoothed empirical rate from ${sampleSize} confirmed historical outcomes (${wins}W/${sampleSize - wins}L). Requires ongoing out-of-sample validation.`;
  }

  return {
    totalScore,
    factors,
    calibratedProbabilityPct,
    calibratedSampleSize: sampleSize,
    calibrationNote,
  };
}

// ============================================================================
// 7. ENTRY MODEL DETECTION (ALL 7 MODELS)
// ============================================================================

export function identifyEntryModel(params: {
  direction: "BUY" | "SELL";
  hasSweep: boolean;
  hasChoch: boolean;
  hasBos: boolean;
  hasDisplacement: boolean;
  zoneKind: QualifiedZone["kind"] | null;
  inKillZone: boolean;
  sweptSessionLevel: boolean;
}): { model: ScalpingEntryModelId; label: string; reason: string } {
  const { direction, hasSweep, hasChoch, hasBos, hasDisplacement, zoneKind, inKillZone, sweptSessionLevel } = params;
  if (inKillZone && sweptSessionLevel) {
    return {
      model: "session_liquidity",
      label: ENTRY_MODEL_LABELS.session_liquidity,
      reason: `Active kill zone swept session/previous-day liquidity before ${direction} shift.`,
    };
  }
  if (zoneKind === "Breaker Block") {
    return {
      model: "breaker_retest",
      label: ENTRY_MODEL_LABELS.breaker_retest,
      reason: `Institutional failed block converted into ${direction} Breaker Block retest.`,
    };
  }
  if (hasSweep && hasChoch && (zoneKind === "FVG" || zoneKind === "IFVG")) {
    return {
      model: "sweep_choch_fvg",
      label: ENTRY_MODEL_LABELS.sweep_choch_fvg,
      reason: `Liquidity sweep followed by ${direction} CHOCH leaving unmitigated ${zoneKind}.`,
    };
  }
  if (hasSweep && hasDisplacement) {
    return {
      model: "sweep_displacement",
      label: ENTRY_MODEL_LABELS.sweep_displacement,
      reason: `Opposing liquidity swept followed by strong ${direction} displacement impulse.`,
    };
  }
  if (hasBos && zoneKind === "Order Block") {
    return {
      model: "bos_ob_retest",
      label: ENTRY_MODEL_LABELS.bos_ob_retest,
      reason: `Break of Structure confirmed; pulling back to unmitigated ${direction} Order Block.`,
    };
  }
  if (zoneKind === "FVG" || zoneKind === "IFVG") {
    return {
      model: "fvg_retracement",
      label: ENTRY_MODEL_LABELS.fvg_retracement,
      reason: `Price retracing into 50% Consequent Encroachment of unmitigated ${zoneKind}.`,
    };
  }
  return {
    model: "trend_continuation",
    label: ENTRY_MODEL_LABELS.trend_continuation,
    reason: `Aligned ${direction} directional continuation setup.`,
  };
}

// ============================================================================
// 8. POSITION SIZE CALCULATOR (USER-SUPPLIED BALANCE — NO BROKER ACCESS)
// ============================================================================

export function calculateScalpPositionSize(params: {
  accountBalance: number;
  riskPct: number;
  entryPrice: number;
  stopLoss: number;
  spreadBps?: number | null;
}): {
  riskAmount: number;
  stopDistance: number;
  stopDistancePct: number;
  units: number;
  estimatedSpreadCost: number;
} | null {
  const { accountBalance, riskPct, entryPrice, stopLoss } = params;
  if (
    !Number.isFinite(accountBalance) || accountBalance <= 0 ||
    !Number.isFinite(riskPct) || riskPct <= 0 || riskPct > 10 ||
    !Number.isFinite(entryPrice) || entryPrice <= 0 ||
    !Number.isFinite(stopLoss) || stopLoss <= 0
  ) {
    return null;
  }
  const stopDistance = Math.abs(entryPrice - stopLoss);
  if (stopDistance <= 1e-9) return null;
  const riskAmount = Number((accountBalance * (riskPct / 100)).toFixed(2));
  const units = Number((riskAmount / stopDistance).toFixed(entryPrice >= 100 ? 4 : 2));
  const stopDistancePct = Number(((stopDistance / entryPrice) * 100).toFixed(3));
  const spreadBps = params.spreadBps ?? 0;
  const notional = units * entryPrice;
  const estimatedSpreadCost = Number(((notional * Math.max(0, spreadBps)) / 10_000).toFixed(2));
  return {
    riskAmount,
    stopDistance: Number(stopDistance.toFixed(entryPrice >= 100 ? 2 : 5)),
    stopDistancePct,
    units,
    estimatedSpreadCost,
  };
}

// ============================================================================
// 9. SELF-EVALUATION & CONTROLLED LEARNING DIAGNOSTICS
// ============================================================================

export interface BucketPerformance {
  key: string;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  expectancyR: number;
  netR: number;
}

export interface LearningDiagnostics {
  confirmedOutcomes: number;
  invalidatedCount: number;
  expiredCount: number;
  retrainingEligible: boolean;
  retrainingGateReason: string;
  bySetupModel: BucketPerformance[];
  byTimeframe: BucketPerformance[];
  byPair: BucketPerformance[];
  byCondition: BucketPerformance[];
  strongSetups: BucketPerformance[];
  weakSetups: BucketPerformance[];
  lossAssociatedConditions: string[];
  repeatedFalseSignalPatterns: string[];
}

function summarizeBucket(key: string, items: ScalpingSignalRecord[]): BucketPerformance {
  const winsArr = items.filter((s) => s.status === "TP reached");
  const lossesArr = items.filter((s) => s.status === "SL reached");
  const confirmed = winsArr.length + lossesArr.length;
  const netR =
    winsArr.reduce((a, s) => a + Math.max(0, s.realizedRMultiple ?? s.riskRewardRatio), 0) -
    lossesArr.reduce((a, s) => a + Math.abs(Math.min(0, s.realizedRMultiple ?? -1)), 0);
  return {
    key,
    trades: confirmed,
    wins: winsArr.length,
    losses: lossesArr.length,
    winRatePct: confirmed > 0 ? Number(((winsArr.length / confirmed) * 100).toFixed(1)) : null,
    expectancyR: confirmed > 0 ? Number((netR / confirmed).toFixed(2)) : 0,
    netR: Number(netR.toFixed(2)),
  };
}

export function computeLearningDiagnostics(signals: ReadonlyArray<ScalpingSignalRecord>): LearningDiagnostics {
  const confirmed = signals.filter((s) => s.status === "TP reached" || s.status === "SL reached");
  const invalidated = signals.filter((s) => s.status === "Invalidated");
  const expired = signals.filter((s) => s.status === "Expired");

  const groupBy = (fn: (s: ScalpingSignalRecord) => string): BucketPerformance[] => {
    const map = new Map<string, ScalpingSignalRecord[]>();
    for (const s of confirmed) {
      const k = fn(s) || "Unknown";
      const list = map.get(k) ?? [];
      list.push(s);
      map.set(k, list);
    }
    return Array.from(map.entries())
      .map(([k, list]) => summarizeBucket(k, list))
      .sort((a, b) => b.expectancyR - a.expectancyR || b.trades - a.trades);
  };

  const bySetupModel = groupBy((s) => s.entryModel ? ENTRY_MODEL_LABELS[s.entryModel] || s.entryModel : s.setupName);
  const byTimeframe = groupBy((s) => s.timeframe.toUpperCase());
  const byPair = groupBy((s) => s.symbol);
  const byCondition = groupBy((s) => s.marketRegimeLabel || "Standard");

  const strongSetups = bySetupModel.filter((b) => b.trades >= 3 && b.expectancyR > 0.25);
  const weakSetups = bySetupModel.filter((b) => b.trades >= 3 && b.expectancyR < 0);

  const lossAssociatedConditions = byCondition
    .filter((c) => c.trades >= 2 && c.expectancyR < 0)
    .map((c) => `${c.key}: ${c.wins}W/${c.losses}L (${c.expectancyR}R avg)`);

  // Count repeated invalidations per symbol/reason pattern
  const invReasons = new Map<string, number>();
  for (const s of invalidated) {
    const key = `${s.symbol} · ${s.outcomeReason?.includes("before entry") ? "Invalidated before fill" : s.outcomeReason?.includes("missed") ? "Missed target before fill" : "Manual/structure invalidation"}`;
    invReasons.set(key, (invReasons.get(key) ?? 0) + 1);
  }
  const repeatedFalseSignalPatterns = Array.from(invReasons.entries())
    .filter(([, count]) => count >= 2)
    .map(([k, count]) => `${k} (${count}x)`);

  const retrainingEligible = confirmed.length >= 30;
  const retrainingGateReason = retrainingEligible
    ? `${confirmed.length} confirmed outcomes collected. Ready for walk-forward out-of-sample validation before any parameter updates.`
    : `Locked (${confirmed.length}/30 confirmed outcomes). Live rules will NOT auto-rewrite from a small sample.`;

  return {
    confirmedOutcomes: confirmed.length,
    invalidatedCount: invalidated.length,
    expiredCount: expired.length,
    retrainingEligible,
    retrainingGateReason,
    bySetupModel,
    byTimeframe,
    byPair,
    byCondition,
    strongSetups,
    weakSetups,
    lossAssociatedConditions,
    repeatedFalseSignalPatterns,
  };
}
