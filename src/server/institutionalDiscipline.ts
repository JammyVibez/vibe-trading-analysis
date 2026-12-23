import crypto from "node:crypto";
import type { TradingMemory } from "./journalStore.js";

// ============================================================================
// 1. STRUCTURED MISTAKE-LEARNING TAGS (CLOSED-LOOP NEGATIVE CONSTRAINTS)
// ============================================================================

export type StructuredMistakeTag =
  | "regime_mismatch"
  | "chased_entry"
  | "counter_htf"
  | "news_spike"
  | "spread_cost"
  | "stop_hunt_tight_sl"
  | "low_liquidity_session"
  | "missed_limit_fill"
  | "overextended_rsi"
  | "cross_market_divergence";

export interface MistakeTagDefinition {
  tag: StructuredMistakeTag;
  label: string;
  description: string;
  defaultConstraint: string;
  severity: "hard" | "caution";
}

export const STRUCTURED_MISTAKE_TAGS: readonly MistakeTagDefinition[] = [
  {
    tag: "regime_mismatch",
    label: "Regime Mismatch",
    description: "Entered a trend/breakout playbook during ranging chop or dead volatility.",
    defaultConstraint: "Do NOT force trend breakout entries when ADX < 18 or regime is ranging chop.",
    severity: "hard",
  },
  {
    tag: "chased_entry",
    label: "Chased Entry",
    description: "Entered after price already displaced far from the origin POI / entry zone.",
    defaultConstraint: "Do NOT chase entries farther than 0.8× ATR from the structural zone.",
    severity: "hard",
  },
  {
    tag: "counter_htf",
    label: "Counter HTF Bias",
    description: "Traded against the dominant higher-timeframe directional bias.",
    defaultConstraint: "Avoid counter-HTF setups unless a confirmed HTF liquidity sweep + CHOCH closes.",
    severity: "caution",
  },
  {
    tag: "news_spike",
    label: "News / Catalyst Spike",
    description: "Opened exposure inside a high-impact macro release window.",
    defaultConstraint: "Stand down during CPI/NFP/FOMC/central-bank windows until spreads normalize.",
    severity: "hard",
  },
  {
    tag: "spread_cost",
    label: "Spread / Cost Drag",
    description: "Spread and fees consumed too much of the planned target distance.",
    defaultConstraint: "Reject short-term targets where spread + commissions exceed 25% of target pips.",
    severity: "hard",
  },
  {
    tag: "stop_hunt_tight_sl",
    label: "Tight SL / Stop Hunt",
    description: "Stop loss sat right at the swing wick without an ATR volatility buffer.",
    defaultConstraint: "Always pad structural stops with an ATR sweep buffer (0.35×–0.50× ATR).",
    severity: "caution",
  },
  {
    tag: "low_liquidity_session",
    label: "Low Liquidity Session",
    description: "Executed during thin off-hours, rollover, or weekend session drift.",
    defaultConstraint: "Avoid FX/metals/indices entries outside active London/NY liquidity windows.",
    severity: "hard",
  },
  {
    tag: "missed_limit_fill",
    label: "Missed Limit Fill",
    description: "Limit entry never filled while price ran straight to target (adverse selection).",
    defaultConstraint: "Track fill ratio; avoid placing unrealistically deep limits in strong momentum.",
    severity: "caution",
  },
  {
    tag: "overextended_rsi",
    label: "Overextended Momentum",
    description: "Entered directly into extreme RSI exhaustion (RSI >= 72 long or <= 28 short).",
    defaultConstraint: "Do NOT buy RSI >= 72 or sell RSI <= 28 without a pullback to equilibrium.",
    severity: "caution",
  },
  {
    tag: "cross_market_divergence",
    label: "Cross-Market Divergence",
    description: "Ignored conflicting DXY, US10Y yield, VIX, or SPX macro flow.",
    defaultConstraint: "Reduce conviction or skip when DXY/US10Y/VIX actively contradict the trade bias.",
    severity: "caution",
  },
] as const;

const TAG_DEF_MAP = new Map<string, MistakeTagDefinition>(
  STRUCTURED_MISTAKE_TAGS.map((d) => [d.tag, d])
);

const LEGACY_TAG_ALIASES: Record<string, StructuredMistakeTag> = {
  news_volatility_trap: "news_spike",
  against_htf_bias: "counter_htf",
  chasing_overextended: "chased_entry",
  poor_stop_placement: "stop_hunt_tight_sl",
  weak_liquidity_sweep: "stop_hunt_tight_sl",
};

export function normalizeStructuredMistakeTag(raw?: string): StructuredMistakeTag | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
  if (TAG_DEF_MAP.has(clean)) return clean as StructuredMistakeTag;
  if (clean in LEGACY_TAG_ALIASES) return LEGACY_TAG_ALIASES[clean];
  return null;
}

export interface NegativeConstraintEvaluation {
  matchedTags: StructuredMistakeTag[];
  activeConstraints: string[];
  penaltyPoints: number;
  hardBlock: boolean;
}

export function evaluateNegativeConstraints(
  memories: ReadonlyArray<TradingMemory>,
  ctx: {
    symbol: string;
    direction: "Bullish" | "Bearish" | "Neutral";
    htfBias?: string;
    regime?: MarketRegimeType;
    lowLiquiditySession?: boolean;
    macroCautionActive?: boolean;
    costToTargetRatioPct?: number | null;
    distanceAtrMultiple?: number | null;
    overextendedRsi?: boolean;
    crossMarketStatus?: "supports" | "conflicts" | "neutral";
    stopTightnessWarning?: boolean;
  }
): NegativeConstraintEvaluation {
  if (!memories.length || ctx.direction === "Neutral") {
    return { matchedTags: [], activeConstraints: [], penaltyPoints: 0, hardBlock: false };
  }

  const symNorm = ctx.symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const relevantMistakes = memories.filter((m) => {
    if (m.category !== "mistake_lesson") return false;
    const mSym = m.symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    return mSym === symNorm || mSym === "GLOBAL";
  });
  if (relevantMistakes.length === 0) {
    return { matchedTags: [], activeConstraints: [], penaltyPoints: 0, hardBlock: false };
  }

  const activeTags = new Set<StructuredMistakeTag>();
  for (const m of relevantMistakes) {
    const normalized = normalizeStructuredMistakeTag(m.mistakeTag);
    if (normalized) activeTags.add(normalized);
  }

  const matched = new Set<StructuredMistakeTag>();
  const messages: string[] = [];

  const trigger = (tag: StructuredMistakeTag, reason: string) => {
    if (!activeTags.has(tag)) return;
    matched.add(tag);
    const def = TAG_DEF_MAP.get(tag);
    messages.push(`[#${tag}] ${def ? def.label : tag}: ${reason}`);
  };

  if (ctx.regime === "ranging_chop" || ctx.regime === "low_liquidity") {
    trigger("regime_mismatch", "Current market regime is choppy/low-liquidity — matches past loss.");
  }
  if (typeof ctx.distanceAtrMultiple === "number" && ctx.distanceAtrMultiple > 0.8) {
    trigger("chased_entry", `Entry is ${ctx.distanceAtrMultiple.toFixed(2)}× ATR from zone — do not chase.`);
  }
  if (ctx.htfBias && ctx.htfBias !== "Neutral" && ctx.htfBias !== ctx.direction) {
    trigger("counter_htf", `${ctx.direction} trade runs against ${ctx.htfBias} HTF bias.`);
  }
  if (ctx.macroCautionActive) {
    trigger("news_spike", "High-impact macro window active — matches past volatility loss.");
  }
  if (typeof ctx.costToTargetRatioPct === "number" && ctx.costToTargetRatioPct > 25) {
    trigger("spread_cost", `Spread/cost eats ${ctx.costToTargetRatioPct.toFixed(1)}% of target.`);
  }
  if (ctx.lowLiquiditySession) {
    trigger("low_liquidity_session", "Current session has thin liquidity — matches past loss.");
  }
  if (ctx.overextendedRsi) {
    trigger("overextended_rsi", "RSI is in extreme overextended zone — avoid chasing momentum.");
  }
  if (ctx.crossMarketStatus === "conflicts") {
    trigger("cross_market_divergence", "Live macro anchors (DXY/US10Y/VIX/SPX) contradict bias.");
  }
  if (ctx.stopTightnessWarning) {
    trigger("stop_hunt_tight_sl", "Structural stop is tight — ensure ATR sweep buffer is applied.");
  }

  const matchedTags = Array.from(matched);
  let hardBlock = false;
  let penaltyPoints = 0;
  for (const tag of matchedTags) {
    const def = TAG_DEF_MAP.get(tag);
    if (def?.severity === "hard") {
      penaltyPoints += 12;
      if (tag === "news_spike" || tag === "spread_cost" || tag === "low_liquidity_session") {
        hardBlock = true;
      }
    } else {
      penaltyPoints += 6;
    }
  }

  return {
    matchedTags,
    activeConstraints: messages.slice(0, 4),
    penaltyPoints: Math.min(35, penaltyPoints),
    hardBlock,
  };
}

// ============================================================================
// 2. DECOUPLE MATH FROM NARRATIVE (IMMUTABLE LOCK CONTRACT & AUDIT)
// ============================================================================

export interface LockedMathSnapshot {
  symbol: string;
  timeframe: string;
  action: "BUY" | "SELL" | "NO TRADE";
  finalStatus: string;
  entryLow: number | null;
  entryHigh: number | null;
  rawStopLoss: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskRewardRatio: number | null;
  compositeScore: number;
  lockHash: string;
}

export interface NarrativeDecoupleAudit {
  decoupled: true;
  lockHash: string;
  passed: boolean;
  violations: string[];
  sanitizedNarrative: string;
}

export function buildLockedMathContract(params: {
  symbol: string;
  timeframe: string;
  action: "BUY" | "SELL" | "NO TRADE";
  finalStatus: string;
  entryLow: number | null;
  entryHigh: number | null;
  rawStopLoss: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskRewardRatio: number | null;
  compositeScore: number;
}): LockedMathSnapshot {
  const canonical = JSON.stringify({
    s: params.symbol,
    t: params.timeframe,
    a: params.action,
    st: params.finalStatus,
    el: params.entryLow,
    eh: params.entryHigh,
    rsl: params.rawStopLoss,
    sl: params.stopLoss,
    tp1: params.takeProfit1,
    tp2: params.takeProfit2,
    tp3: params.takeProfit3,
    rr: params.riskRewardRatio,
    sc: params.compositeScore,
  });
  const lockHash = crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 12);
  return { ...params, lockHash };
}

export function auditNarrativeAgainstLockedMath(
  narrative: string,
  locked: LockedMathSnapshot
): NarrativeDecoupleAudit {
  const text = String(narrative || "").trim();
  const violations: string[] = [];
  let sanitized = text;

  // 1. Block profit guarantees / unverified win-rate promises
  const hypePattern = /\b(guaranteed\s+profit|100%\s+win|risk[- ]?free\s+trade|cannot\s+lose|sure\s+shot|easy\s+money)\b/i;
  if (hypePattern.test(sanitized)) {
    violations.push("Narrative contained prohibited profit-guarantee phrasing.");
    sanitized = sanitized.replace(hypePattern, "probability-based setup");
  }

  // 2. Check directional contradiction vs locked deterministic action
  const saysBuy = /\b(recommend(?:ed)?\s+buy|execute\s+(?:a\s+)?buy|go\s+long\s+now|take\s+(?:a\s+)?long)\b/i.test(text);
  const saysSell = /\b(recommend(?:ed)?\s+sell|execute\s+(?:a\s+)?sell|go\s+short\s+now|take\s+(?:a\s+)?short)\b/i.test(text);

  if (locked.action === "NO TRADE" && (saysBuy || saysSell)) {
    violations.push(`Narrative suggested ${saysBuy ? "BUY" : "SELL"} while locked engine verdict is NO TRADE.`);
    sanitized = `[Math Override · Locked Action: NO TRADE] ${sanitized}`;
  } else if (locked.action === "BUY" && saysSell) {
    violations.push("Narrative suggested SELL while locked engine action is BUY.");
    sanitized = `[Math Override · Locked Action: BUY] ${sanitized}`;
  } else if (locked.action === "SELL" && saysBuy) {
    violations.push("Narrative suggested BUY while locked engine action is SELL.");
    sanitized = `[Math Override · Locked Action: SELL] ${sanitized}`;
  }

  // 3. Verify explicit SL/TP numeric drift if mentioned (e.g. "SL 1.2345" > 2% off locked SL)
  const checkNumericDrift = (label: string, regex: RegExp, expected: number | null) => {
    if (expected === null || !Number.isFinite(expected) || expected <= 0) return;
    const match = text.match(regex);
    if (!match || !match[1]) return;
    const mentioned = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(mentioned) || mentioned <= 0) return;
    const pctDiff = Math.abs(mentioned - expected) / expected;
    if (pctDiff > 0.02) {
      violations.push(
        `Narrative quoted ${label} ${mentioned} which differs ${(pctDiff * 100).toFixed(1)}% from locked ${expected}.`
      );
    }
  };
  checkNumericDrift("SL", /\bSL[:\s]+([0-9][0-9,]*\.?[0-9]*)/i, locked.stopLoss);
  checkNumericDrift("TP1", /\bTP1[:\s]+([0-9][0-9,]*\.?[0-9]*)/i, locked.takeProfit1);

  return {
    decoupled: true,
    lockHash: locked.lockHash,
    passed: violations.length === 0,
    violations,
    sanitizedNarrative: sanitized,
  };
}

// ============================================================================
// 3. HARD MARKET-REGIME & SESSION FILTERS
// ============================================================================

export type MarketRegimeType =
  | "trending_bull"
  | "trending_bear"
  | "ranging_chop"
  | "volatile_expansion"
  | "low_liquidity";

export interface MarketRegimeAndSessionResult {
  regime: MarketRegimeType;
  regimeLabel: string;
  sessionName: string;
  sessionQuality: "HIGH" | "MEDIUM" | "LOW" | "CLOSED";
  lowLiquiditySession: boolean;
  costToTargetRatioPct: number | null;
  adx: number | null;
  emaSlopePct: number | null;
  atrPct: number | null;
  allowedPlaybook: "trend_continuation" | "liquidity_sweep_only" | "stand_down";
  hardBlocked: boolean;
  blockReasons: string[];
  warnings: string[];
}

export function evaluateMarketRegimeAndSession(params: {
  group: "metals" | "forex" | "indices" | "commodities" | "bonds" | "crypto";
  lastPrice: number;
  adx: number | null;
  ema20: number | null;
  ema50: number | null;
  atr: number | null;
  spreadPips: number | null;
  targetPips: number | null;
  sessionName: string;
  nowUtc?: Date;
  hasLiquiditySweep?: boolean;
}): MarketRegimeAndSessionResult {
  const now = params.nowUtc ?? new Date();
  const utcDay = now.getUTCDay(); // 0=Sun, 6=Sat
  const utcHour = now.getUTCHours();
  const isCrypto = params.group === "crypto";
  const isWeekend = utcDay === 6 || (utcDay === 0 && utcHour < 22) || (utcDay === 5 && utcHour >= 22);

  // Determine session quality
  let sessionQuality: MarketRegimeAndSessionResult["sessionQuality"] = "MEDIUM";
  let effectiveSession = params.sessionName || "Unknown";

  if (!isCrypto && isWeekend) {
    sessionQuality = "CLOSED";
    effectiveSession = "Weekend Market Closed";
  } else if (utcHour >= 12 && utcHour < 16) {
    sessionQuality = "HIGH";
    effectiveSession = effectiveSession || "London / NY Overlap";
  } else if (utcHour >= 7 && utcHour < 20) {
    sessionQuality = "HIGH";
  } else if (utcHour >= 21 && utcHour <= 23) {
    // FX rollover / thin spread widening window
    sessionQuality = isCrypto ? "MEDIUM" : "LOW";
    effectiveSession = isCrypto ? effectiveSession || "Asia Open" : "Rollover / Thin Off-Hours";
  } else {
    // Asia window (00–07 UTC)
    sessionQuality = isCrypto ? "MEDIUM" : params.group === "indices" || params.group === "bonds" ? "LOW" : "MEDIUM";
  }

  const atrPct =
    params.atr !== null && Number.isFinite(params.atr) && params.lastPrice > 0
      ? Number(((params.atr / params.lastPrice) * 100).toFixed(3))
      : null;

  const emaSlopePct =
    params.ema20 !== null && params.ema50 !== null && params.ema50 > 0
      ? Number((((params.ema20 - params.ema50) / params.ema50) * 100).toFixed(3))
      : null;

  const adx = typeof params.adx === "number" && Number.isFinite(params.adx) ? Number(params.adx.toFixed(1)) : null;

  // Classify regime deterministically
  let regime: MarketRegimeType = "ranging_chop";
  let regimeLabel = "Ranging / Chop";

  if (!isCrypto && isWeekend) {
    regime = "low_liquidity";
    regimeLabel = "Off-Hours / Low Liquidity";
  } else if (atrPct !== null && atrPct >= 1.6 && (adx === null || adx >= 24)) {
    regime = "volatile_expansion";
    regimeLabel = "Volatile Expansion";
  } else if (atrPct !== null && atrPct < 0.04 && !isCrypto) {
    regime = "low_liquidity";
    regimeLabel = "Dead Volatility";
  } else if (adx !== null && adx >= 22 && emaSlopePct !== null && emaSlopePct > 0.03) {
    regime = "trending_bull";
    regimeLabel = "Trending Bullish";
  } else if (adx !== null && adx >= 22 && emaSlopePct !== null && emaSlopePct < -0.03) {
    regime = "trending_bear";
    regimeLabel = "Trending Bearish";
  } else if (adx === null && emaSlopePct !== null && Math.abs(emaSlopePct) >= 0.12) {
    regime = emaSlopePct > 0 ? "trending_bull" : "trending_bear";
    regimeLabel = emaSlopePct > 0 ? "Trending Bullish" : "Trending Bearish";
  } else {
    regime = "ranging_chop";
    regimeLabel = "Ranging / Chop";
  }

  const costToTargetRatioPct =
    params.spreadPips !== null &&
    params.targetPips !== null &&
    Number.isFinite(params.spreadPips) &&
    Number.isFinite(params.targetPips) &&
    params.targetPips > 0
      ? Number(((params.spreadPips / params.targetPips) * 100).toFixed(1))
      : null;

  const blockReasons: string[] = [];
  const warnings: string[] = [];

  if (sessionQuality === "CLOSED") {
    blockReasons.push(`Traditional market closed (${effectiveSession}) — live setups blocked.`);
  }
  if (regime === "low_liquidity") {
    blockReasons.push(`Low-liquidity regime (${regimeLabel}) — spreads and whipsaws elevated.`);
  }
  if (costToTargetRatioPct !== null && costToTargetRatioPct > 25) {
    blockReasons.push(
      `Spread/cost drag is ${costToTargetRatioPct}% of target (>25% institutional cap).`
    );
  }
  if (regime === "ranging_chop" && !params.hasLiquiditySweep) {
    blockReasons.push(
      `Choppy regime (${adx !== null ? `ADX ${adx}` : "flat EMA"}) with no confirmed liquidity sweep.`
    );
  } else if (regime === "ranging_chop" && params.hasLiquiditySweep) {
    warnings.push("Ranging regime — only sweep-reversion playbooks allowed with reduced size.");
  }
  if (sessionQuality === "LOW") {
    warnings.push(`Thin session liquidity (${effectiveSession}) — widen stop buffer or wait for London/NY.`);
  }
  if (regime === "volatile_expansion") {
    warnings.push(`Elevated volatility (ATR ${atrPct ?? "high"}%) — apply 0.50× ATR stop buffer.`);
  }

  const hardBlocked = blockReasons.length > 0;
  const allowedPlaybook: MarketRegimeAndSessionResult["allowedPlaybook"] = hardBlocked
    ? "stand_down"
    : regime === "ranging_chop" || regime === "volatile_expansion"
      ? "liquidity_sweep_only"
      : "trend_continuation";

  return {
    regime,
    regimeLabel,
    sessionName: effectiveSession,
    sessionQuality,
    lowLiquiditySession: sessionQuality === "LOW" || sessionQuality === "CLOSED",
    costToTargetRatioPct,
    adx,
    emaSlopePct,
    atrPct,
    allowedPlaybook,
    hardBlocked,
    blockReasons,
    warnings,
  };
}

// ============================================================================
// 4. ATR STOP BUFFERING & FILL QUALITY TRACKING
// ============================================================================

export interface BufferedStopResult {
  rawStopLoss: number | null;
  bufferedStopLoss: number | null;
  bufferDistance: number | null;
  bufferAtrMultiple: number;
  stopTightnessWarning: boolean;
  note: string;
}

export function computeBufferedStopLoss(params: {
  action: "BUY" | "SELL" | "NO TRADE";
  entryLow: number | null;
  entryHigh: number | null;
  rawStopLoss: number | null;
  atr: number | null;
  volatileRegime?: boolean;
}): BufferedStopResult {
  const bufferAtrMultiple = params.volatileRegime ? 0.5 : 0.35;
  if (
    params.action === "NO TRADE" ||
    params.rawStopLoss === null ||
    !Number.isFinite(params.rawStopLoss) ||
    params.atr === null ||
    !Number.isFinite(params.atr) ||
    params.atr <= 0
  ) {
    return {
      rawStopLoss: params.rawStopLoss,
      bufferedStopLoss: params.rawStopLoss,
      bufferDistance: null,
      bufferAtrMultiple,
      stopTightnessWarning: false,
      note: "No active stop buffer needed.",
    };
  }

  const decimals = Math.abs(params.rawStopLoss) >= 1000 ? 2 : Math.abs(params.rawStopLoss) >= 10 ? 3 : 5;
  const round = (v: number) => Number(v.toFixed(decimals));

  const bufferDistance = params.atr * bufferAtrMultiple;
  const entryAnchor =
    params.action === "BUY"
      ? params.entryLow ?? params.entryHigh
      : params.entryHigh ?? params.entryLow;

  const rawRiskDist =
    entryAnchor !== null && Number.isFinite(entryAnchor)
      ? Math.abs(entryAnchor - params.rawStopLoss)
      : null;

  const stopTightnessWarning = rawRiskDist !== null && rawRiskDist < params.atr * 0.6;

  // Pad beyond the structural stop in the protective direction
  let buffered =
    params.action === "BUY"
      ? params.rawStopLoss - bufferDistance
      : params.rawStopLoss + bufferDistance;

  // Guarantee valid direction relative to entry anchor
  if (params.action === "BUY" && entryAnchor !== null && buffered >= entryAnchor) {
    buffered = entryAnchor - Math.max(bufferDistance, params.atr * 0.75);
  }
  if (params.action === "SELL" && entryAnchor !== null && buffered <= entryAnchor) {
    buffered = entryAnchor + Math.max(bufferDistance, params.atr * 0.75);
  }

  buffered = round(Math.max(0.00001, buffered));
  return {
    rawStopLoss: round(params.rawStopLoss),
    bufferedStopLoss: buffered,
    bufferDistance: round(Math.abs(buffered - params.rawStopLoss)),
    bufferAtrMultiple,
    stopTightnessWarning,
    note: `Buffered ${bufferAtrMultiple.toFixed(2)}× ATR beyond structural invalidation (${round(params.rawStopLoss)} → ${buffered})${
      stopTightnessWarning ? " · Raw stop was tight (<0.6× ATR)." : "."
    }`,
  };
}

export type FillQualityStatus =
  | "pending_limit"
  | "filled"
  | "missed_ran_away"
  | "invalidated_before_fill"
  | "adverse_slippage";

export interface TrackedFillRecord {
  id: string;
  scanId: string;
  symbol: string;
  timeframe: string;
  category: string;
  action: "BUY" | "SELL";
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  rawStopLoss: number | null;
  takeProfit1: number | null;
  recordedAt: string;
  updatedAt: string;
  status: FillQualityStatus;
  lastCheckedPrice: number | null;
  slippagePips: number | null;
  outcomeNote: string;
}

export function evaluateSetupFillQuality(
  record: TrackedFillRecord,
  livePrice: number,
  pipSize = 0.0001
): { status: FillQualityStatus; slippagePips: number | null; changed: boolean; note: string } {
  if (record.status !== "pending_limit" || !Number.isFinite(livePrice) || livePrice <= 0) {
    return {
      status: record.status,
      slippagePips: record.slippagePips,
      changed: false,
      note: record.outcomeNote,
    };
  }

  const lo = record.entryLow ?? record.entryHigh;
  const hi = record.entryHigh ?? record.entryLow;
  const tp1 = record.takeProfit1;
  const sl = record.stopLoss;
  if (lo === null || hi === null) {
    return { status: record.status, slippagePips: null, changed: false, note: record.outcomeNote };
  }

  const zoneLow = Math.min(lo, hi);
  const zoneHigh = Math.max(lo, hi);
  const zoneMid = (zoneLow + zoneHigh) / 2;

  if (livePrice >= zoneLow && livePrice <= zoneHigh) {
    const rawSlip =
      record.action === "BUY" ? livePrice - zoneMid : zoneMid - livePrice;
    const slippagePips = pipSize > 0 ? Number((rawSlip / pipSize).toFixed(1)) : 0;
    const isAdverse = slippagePips > 2;
    return {
      status: isAdverse ? "adverse_slippage" : "filled",
      slippagePips,
      changed: true,
      note: isAdverse
        ? `Filled with +${slippagePips}p adverse slippage inside zone.`
        : `Clean limit fill inside entry zone (${livePrice}).`,
    };
  }

  if (record.action === "BUY") {
    if (tp1 !== null && livePrice >= tp1) {
      return {
        status: "missed_ran_away",
        slippagePips: null,
        changed: true,
        note: `Price hit TP1 (${tp1}) without pulling back to entry zone (${zoneLow}–${zoneHigh}).`,
      };
    }
    if (sl !== null && livePrice <= sl) {
      return {
        status: "invalidated_before_fill",
        slippagePips: null,
        changed: true,
        note: `Price breached buffered SL (${sl}) before valid limit confirmation.`,
      };
    }
  } else {
    if (tp1 !== null && livePrice <= tp1) {
      return {
        status: "missed_ran_away",
        slippagePips: null,
        changed: true,
        note: `Price hit TP1 (${tp1}) without rallying back to entry zone (${zoneLow}–${zoneHigh}).`,
      };
    }
    if (sl !== null && livePrice >= sl) {
      return {
        status: "invalidated_before_fill",
        slippagePips: null,
        changed: true,
        note: `Price breached buffered SL (${sl}) before valid limit confirmation.`,
      };
    }
  }

  return {
    status: "pending_limit",
    slippagePips: null,
    changed: false,
    note: record.outcomeNote,
  };
}

export interface FillQualitySummary {
  totalTracked: number;
  pending: number;
  filled: number;
  missedRanAway: number;
  invalidatedBeforeFill: number;
  adverseSlippage: number;
  resolvedCount: number;
  fillRatePct: number | null;
  missRatePct: number | null;
  avgSlippagePips: number | null;
  warning: string | null;
}

export function summarizeFillQualityMetrics(
  records: ReadonlyArray<TrackedFillRecord>
): FillQualitySummary {
  let pending = 0;
  let filled = 0;
  let missedRanAway = 0;
  let invalidatedBeforeFill = 0;
  let adverseSlippage = 0;
  const slippages: number[] = [];

  for (const r of records) {
    if (r.status === "pending_limit") pending += 1;
    else if (r.status === "filled") filled += 1;
    else if (r.status === "missed_ran_away") missedRanAway += 1;
    else if (r.status === "invalidated_before_fill") invalidatedBeforeFill += 1;
    else if (r.status === "adverse_slippage") adverseSlippage += 1;

    if (typeof r.slippagePips === "number" && Number.isFinite(r.slippagePips)) {
      slippages.push(r.slippagePips);
    }
  }

  const totalFilled = filled + adverseSlippage;
  const resolvedCount = totalFilled + missedRanAway + invalidatedBeforeFill;
  const fillRatePct = resolvedCount > 0 ? Number(((totalFilled / resolvedCount) * 100).toFixed(1)) : null;
  const missRatePct = resolvedCount > 0 ? Number(((missedRanAway / resolvedCount) * 100).toFixed(1)) : null;
  const avgSlippagePips =
    slippages.length > 0
      ? Number((slippages.reduce((a, b) => a + b, 0) / slippages.length).toFixed(2))
      : null;

  let warning: string | null = null;
  if (resolvedCount >= 5 && missRatePct !== null && missRatePct >= 45) {
    warning = `High missed-fill rate (${missRatePct}%) — entry zones may be set too deep during momentum.`;
  } else if (resolvedCount >= 5 && adverseSlippage >= Math.ceil(totalFilled * 0.4)) {
    warning = "Elevated adverse slippage — consider confirming liquidity sweeps before market fills.";
  }

  return {
    totalTracked: records.length,
    pending,
    filled,
    missedRanAway,
    invalidatedBeforeFill,
    adverseSlippage,
    resolvedCount,
    fillRatePct,
    missRatePct,
    avgSlippagePips,
    warning,
  };
}

// ============================================================================
// 5. LIVE CROSS-MARKET MACRO CONFIRMATION (DXY, US10Y, TLT, SPX, VIX, OIL)
// ============================================================================

export const CROSS_MARKET_ANCHOR_TICKERS = [
  "TVC:DXY",
  "TVC:US10Y",
  "NASDAQ:TLT",
  "SP:SPX",
  "TVC:VIX",
  "OANDA:XAUUSD",
  "TVC:USOIL",
] as const;

export interface CrossMarketAnchorSnapshot {
  ticker: string;
  label: string;
  close: number | null;
  changePct: number | null;
  recommendScore: number | null;
  available: boolean;
}

export interface CrossMarketConfirmationResult {
  status: "supports" | "conflicts" | "neutral";
  score: number; // -100 (strong conflict) to +100 (strong support)
  summary: string;
  drivers: string[];
  anchorsAvailable: number;
}

export function evaluateCrossMarketConfirmation(params: {
  symbol: string;
  group: "metals" | "forex" | "indices" | "commodities" | "bonds" | "crypto";
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  anchors: ReadonlyArray<CrossMarketAnchorSnapshot>;
}): CrossMarketConfirmationResult {
  const byTicker = new Map(params.anchors.map((a) => [a.ticker, a]));
  const avail = params.anchors.filter((a) => a.available).length;
  const dir =
    params.action === "BUY" ? 1 : params.action === "SELL" ? -1 : params.bias === "Bullish" ? 1 : params.bias === "Bearish" ? -1 : 0;

  if (avail === 0 || dir === 0) {
    return {
      status: "neutral",
      score: 0,
      summary: avail === 0 ? "Cross-market anchors unavailable." : "Neutral bias — no directional cross-check.",
      drivers: [],
      anchorsAvailable: avail,
    };
  }

  const dxy = byTicker.get("TVC:DXY");
  const us10y = byTicker.get("TVC:US10Y");
  const tlt = byTicker.get("NASDAQ:TLT");
  const spx = byTicker.get("SP:SPX");
  const vix = byTicker.get("TVC:VIX");

  const signOf = (snap?: CrossMarketAnchorSnapshot): number => {
    if (!snap || !snap.available) return 0;
    if (typeof snap.changePct === "number" && Math.abs(snap.changePct) >= 0.08) {
      return snap.changePct > 0 ? 1 : -1;
    }
    if (typeof snap.recommendScore === "number" && Math.abs(snap.recommendScore) >= 0.12) {
      return snap.recommendScore > 0 ? 1 : -1;
    }
    return 0;
  };

  let score = 0;
  const drivers: string[] = [];

  const dxySign = signOf(dxy);
  const y10Sign = signOf(us10y);
  const tltSign = signOf(tlt);
  const spxSign = signOf(spx);
  const vixVal = vix?.close ?? null;
  const vixSign = signOf(vix);

  if (params.group === "metals") {
    // Gold/Silver normally inverse to DXY & US10Y; supported by risk-off VIX
    if (dxySign !== 0) {
      const impact = -dxySign * dir * 35;
      score += impact;
      drivers.push(`DXY ${dxySign > 0 ? "up" : "down"} (${impact > 0 ? "supports" : "pressures"} ${params.symbol})`);
    }
    if (y10Sign !== 0) {
      const impact = -y10Sign * dir * 30;
      score += impact;
      drivers.push(`US10Y ${y10Sign > 0 ? "rising" : "falling"} (${impact > 0 ? "supports" : "pressures"} ${params.symbol})`);
    }
    if (vixVal !== null && vixVal >= 22) {
      const impact = dir * 20;
      score += impact;
      drivers.push(`VIX elevated (${vixVal.toFixed(1)}) — safe-haven bid ${impact > 0 ? "supports" : "opposes"}`);
    }
  } else if (params.group === "forex") {
    // EURUSD/GBPUSD directly inverse to DXY
    if (dxySign !== 0) {
      const impact = -dxySign * dir * 45;
      score += impact;
      drivers.push(`DXY ${dxySign > 0 ? "firm" : "soft"} (${impact > 0 ? "confirms" : "conflicts with"} ${params.symbol})`);
    }
    if (y10Sign !== 0) {
      const impact = -y10Sign * dir * 25;
      score += impact;
      drivers.push(`US10Y ${y10Sign > 0 ? "up" : "down"} (${impact > 0 ? "confirms" : "conflicts"})`);
    }
  } else if (params.group === "indices" || params.group === "crypto") {
    // Risk-on assets track SPX positively and VIX/US10Y inversely
    if (spxSign !== 0 && params.group === "crypto") {
      const impact = spxSign * dir * 30;
      score += impact;
      drivers.push(`SPX ${spxSign > 0 ? "risk-on" : "risk-off"} (${impact > 0 ? "confirms" : "conflicts"})`);
    }
    if (vixVal !== null && vixVal >= 24) {
      const impact = -dir * 35;
      score += impact;
      drivers.push(`VIX elevated (${vixVal.toFixed(1)}) — risk-off headwind`);
    } else if (vixSign !== 0) {
      const impact = -vixSign * dir * 20;
      score += impact;
      drivers.push(`VIX ${vixSign > 0 ? "rising" : "easing"} (${impact > 0 ? "supports" : "pressures"})`);
    }
    if (y10Sign !== 0) {
      const impact = -y10Sign * dir * 25;
      score += impact;
      drivers.push(`US10Y ${y10Sign > 0 ? "rising" : "falling"} (${impact > 0 ? "supports" : "pressures"})`);
    }
    if (dxySign !== 0) {
      const impact = -dxySign * dir * 15;
      score += impact;
      drivers.push(`DXY ${dxySign > 0 ? "firm" : "soft"}`);
    }
  } else if (params.group === "commodities") {
    if (dxySign !== 0) {
      const impact = -dxySign * dir * 30;
      score += impact;
      drivers.push(`DXY ${dxySign > 0 ? "firm" : "soft"} (${impact > 0 ? "supports" : "pressures"})`);
    }
    if (spxSign !== 0) {
      const impact = spxSign * dir * 25;
      score += impact;
      drivers.push(`SPX ${spxSign > 0 ? "up" : "down"} (demand proxy)`);
    }
  } else if (params.group === "bonds") {
    const isYield = params.symbol.toUpperCase() === "US10Y";
    if (isYield && tltSign !== 0) {
      const impact = -tltSign * dir * 50;
      score += impact;
      drivers.push(`TLT ${tltSign > 0 ? "up" : "down"} (inverse confirms yield ${impact > 0 ? "yes" : "no"})`);
    } else if (!isYield && y10Sign !== 0) {
      const impact = -y10Sign * dir * 50;
      score += impact;
      drivers.push(`US10Y ${y10Sign > 0 ? "up" : "down"} (inverse confirms TLT ${impact > 0 ? "yes" : "no"})`);
    }
  }

  score = Math.max(-100, Math.min(100, Math.round(score)));
  const status: CrossMarketConfirmationResult["status"] =
    score >= 25 ? "supports" : score <= -25 ? "conflicts" : "neutral";

  const summary =
    status === "supports"
      ? `Intermarket flow supports ${params.symbol} (${score > 0 ? "+" : ""}${score}).`
      : status === "conflicts"
        ? `Intermarket divergence conflicts with ${params.symbol} (${score}).`
        : `Intermarket anchors mixed/neutral (${score}).`;

  return { status, score, summary, drivers: drivers.slice(0, 4), anchorsAvailable: avail };
}

// ============================================================================
// 6. LOOK-AHEAD BIAS GUARD & EMPIRICAL SAMPLE GATE (WILSON CI)
// ============================================================================

export interface LookAheadAuditResult {
  passed: boolean;
  completedCandleOnly: boolean;
  noFutureBars: boolean;
  latestCompletedCandleIso: string | null;
  analysisTimestampIso: string;
  issues: string[];
}

export function auditLookAheadBias(params: {
  latestCompletedCandleMs: number | null;
  analysisTimestampMs: number;
  timeframeMinutes: number;
}): LookAheadAuditResult {
  const issues: string[] = [];
  const tfMs = Math.max(1, params.timeframeMinutes) * 60_000;
  let noFutureBars = true;
  let completedCandleOnly = true;

  if (params.latestCompletedCandleMs !== null && Number.isFinite(params.latestCompletedCandleMs)) {
    if (params.latestCompletedCandleMs > params.analysisTimestampMs + 5_000) {
      noFutureBars = false;
      issues.push("Latest candle timestamp is in the future relative to snapshot timestamp.");
    }
    const barCloseMs = params.latestCompletedCandleMs + tfMs;
    if (barCloseMs > params.analysisTimestampMs + 60_000) {
      // If a candle is still open inside live scanning, flag it honestly
      completedCandleOnly = false;
      issues.push("Latest bar is still forming — confirmation requires completed candle close.");
    }
  } else {
    completedCandleOnly = false;
    issues.push("Missing completed-candle timestamp verification.");
  }

  return {
    passed: noFutureBars && issues.length === 0,
    completedCandleOnly,
    noFutureBars,
    latestCompletedCandleIso:
      params.latestCompletedCandleMs && Number.isFinite(params.latestCompletedCandleMs)
        ? new Date(params.latestCompletedCandleMs).toISOString()
        : null,
    analysisTimestampIso: new Date(params.analysisTimestampMs).toISOString(),
    issues,
  };
}

export interface EmpiricalSampleGateResult {
  closedTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  tier: "INSUFFICIENT_SAMPLE" | "DEVELOPING" | "STATISTICALLY_MEANINGFUL";
  minRequiredForClaim: 30;
  progressPct: number;
  rawWinRatePct: number | null;
  wilsonLowPct: number | null;
  wilsonHighPct: number | null;
  suppressWinRateClaim: boolean;
  label: string;
  guidance: string;
}

export function computeEmpiricalSampleGate(params: {
  wins: number;
  losses: number;
  breakevens?: number;
}): EmpiricalSampleGateResult {
  const wins = Math.max(0, Math.round(params.wins));
  const losses = Math.max(0, Math.round(params.losses));
  const breakevens = Math.max(0, Math.round(params.breakevens ?? 0));
  const closedTrades = wins + losses + breakevens;
  const decided = wins + losses;
  const progressPct = Math.min(100, Math.round((closedTrades / 30) * 100));

  let rawWinRatePct: number | null = null;
  let wilsonLowPct: number | null = null;
  let wilsonHighPct: number | null = null;

  if (decided > 0) {
    const p = wins / decided;
    const z = 1.96; // 95% confidence interval
    const denom = 1 + (z * z) / decided;
    const center = (p + (z * z) / (2 * decided)) / denom;
    const margin =
      (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * decided)) / decided)) / denom;
    rawWinRatePct = Number((p * 100).toFixed(1));
    wilsonLowPct = Number((Math.max(0, center - margin) * 100).toFixed(1));
    wilsonHighPct = Number((Math.min(1, center + margin) * 100).toFixed(1));
  }

  if (closedTrades < 30) {
    return {
      closedTrades,
      wins,
      losses,
      breakevens,
      tier: "INSUFFICIENT_SAMPLE",
      minRequiredForClaim: 30,
      progressPct,
      rawWinRatePct,
      wilsonLowPct,
      wilsonHighPct,
      suppressWinRateClaim: true,
      label: `Preliminary (${closedTrades}/30)`,
      guidance:
        closedTrades === 0
          ? "Zero closed trades recorded yet. Log outcomes before evaluating edge."
          : `Only ${closedTrades} closed trade(s) — minimum 30 required before trusting win rate or scaling risk.`,
    };
  }

  if (closedTrades < 100) {
    return {
      closedTrades,
      wins,
      losses,
      breakevens,
      tier: "DEVELOPING",
      minRequiredForClaim: 30,
      progressPct: 100,
      rawWinRatePct,
      wilsonLowPct,
      wilsonHighPct,
      suppressWinRateClaim: false,
      label: `Developing Sample (${closedTrades} trades)`,
      guidance: "Keep sizing conservative; evaluate using the 95% Wilson lower bound rather than raw win rate.",
    };
  }

  return {
    closedTrades,
    wins,
    losses,
    breakevens,
    tier: "STATISTICALLY_MEANINGFUL",
    minRequiredForClaim: 30,
    progressPct: 100,
    rawWinRatePct,
    wilsonLowPct,
    wilsonHighPct,
    suppressWinRateClaim: false,
    label: `Robust Sample (${closedTrades} trades)`,
    guidance: "Monitor live vs. paper slippage and regime drift continuously.",
  };
}
