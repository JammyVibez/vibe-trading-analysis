import crypto from "node:crypto";
import {
  type AnalysisDecisionStatus,
  calculateDealingZone,
  type DataQualityReport,
  type DealingZoneClassification,
  type DealingZoneReport,
  evaluateShortTermProfitTarget,
  expectedTimeframeIntervalMs,
  type InstitutionalGateResult,
  type PublicationEligibility,
  qualifyTradingAnalysis,
  SCORING_METHODOLOGY,
  type ScoreFactorContribution,
  type ScoreFactorsBreakdown,
  type ScoringMethodologyDoc,
  type SetupCategory,
  type ShortTermProfitTargetMetrics,
  validateMarketDataQuality,
} from "./analysisQualification.js";
import { calcATRSeries as calcATR } from "./backtester.js";
import { analyzeConfluence, calcEMA, calcRSI, ConfluenceReport } from "./confluence.js";
import {
  compareCrossProviderPrice,
  dedupeSortBars,
  fetchLiveMarketMicrostructure,
  fetchMarketOHLCV,
  LiveMicrostructureSnapshot,
  MarketFeedStatus,
  NormalizedInstrument,
  normalizeSymbol,
  normalizeTimeframe,
  OHLCVBar,
  PreferredExchange,
  threeTierTimeframesOf,
  Timeframe,
} from "./marketData.js";
import { analyzeSmcOnBars, SmcAnalysisOutput } from "./smcEngine.js";

export type { OHLCVBar };

// --- Core Unified ICT + SMC Types ---

export type IctBias = "Bullish" | "Bearish" | "Neutral";
export type IctTradeAction = "BUY" | "SELL" | "NO TRADE";
export type AnalysisMode = "ict_only" | "smc_only" | "ict_smc" | "existing" | "all_combined";
export type DrawingMethodology = "ICT" | "SMC" | "SHARED" | "EXISTING";

export type DrawingCategory =
  | "support_resistance"
  | "liquidity_pool"
  | "order_block"
  | "supply_demand"
  | "fvg"
  | "pdh_pdl"
  | "pwh_pwl"
  | "fibonacci"
  | "premium_discount"
  | "entry_zone"
  | "sl_tp"
  | "structure_events"
  | "sessions";

export interface IctSwingPoint {
  idx: number;
  time: number;
  date: string;
  type: "high" | "low";
  price: number;
  tag: "HH" | "HL" | "LH" | "LL" | "SH" | "SL";
}

export interface IctStructureEvent {
  idx: number;
  time: number;
  date: string;
  kind: "BOS" | "MSS" | "CHOCH";
  direction: "bullish" | "bearish";
  brokenPrice: number;
  closePrice: number;
  hasDisplacement: boolean;
  confidence: number;
  reason: string;
}

export interface IctLiquidityPool {
  id: string;
  kind: "BSL" | "SSL" | "EQH" | "EQL" | "PDH" | "PDL" | "PWH" | "PWL" | "ASIAN_H" | "ASIAN_L";
  scope: "external" | "internal";
  side: "buy_side" | "sell_side";
  price: number;
  time: number;
  date: string;
  swept: boolean;
  sweptDate?: string;
  confidence: number;
  reason: string;
}

export interface IctLiquiditySweep {
  idx: number;
  time: number;
  date: string;
  direction: "bullish" | "bearish";
  poolKind: string;
  sweptLevel: number;
  wickExtreme: number;
  closePrice: number;
  confidence: number;
  reason: string;
}

export interface IctFvgZone {
  id: string;
  kind: "FVG" | "IFVG" | "VOLUME_IMBALANCE";
  direction: "bullish" | "bearish";
  low: number;
  high: number;
  midpoint: number;
  startTime: number;
  startDate: string;
  endTime: number;
  mitigated: boolean;
  inverted: boolean;
  confidence: number;
  reason: string;
}

export interface IctDisplacementMove {
  idx: number;
  time: number;
  date: string;
  direction: "bullish" | "bearish";
  atrMultiple: number;
  bodyRatio: number;
  low: number;
  high: number;
  reason: string;
}

export interface IctInstitutionalBlock {
  id: string;
  kind: "Order Block" | "Breaker Block" | "Mitigation Block" | "Rejection Block";
  direction: "bullish" | "bearish";
  low: number;
  high: number;
  midpoint: number;
  time: number;
  date: string;
  mitigated: boolean;
  confidence: number;
  reason: string;
}

export interface IctSessionWindow {
  session: "Asian" | "London" | "New York" | "London Kill Zone" | "New York Kill Zone";
  startTime: number;
  endTime: number;
  high: number;
  low: number;
  active: boolean;
}

export interface IctSmtDivergence {
  checkedWith: string;
  detected: boolean;
  direction: IctBias;
  summary: string;
}

export interface IctDrawing {
  id: string;
  category: DrawingCategory;
  methodology?: DrawingMethodology;
  shape: "line" | "zone" | "marker" | "session_band";
  label: string;
  price?: number;
  priceLow?: number;
  priceHigh?: number;
  startTime?: number;
  endTime?: number;
  direction: "bullish" | "bearish" | "neutral";
  reason: string;
  plainEnglishHelp?: string;
  editable?: boolean;
  confidence: number;
  timeframe: Timeframe;
  color: string;
  lineStyle?: "solid" | "dashed" | "dotted";
}

export interface InstrumentSpecs {
  assetClass: NormalizedInstrument["assetClass"];
  contractSize: number;
  pipSize: number;
  unitLabel: string;
  estimatedSpreadBps: number;
  commissionPerRoundTurnPct: number;
}

export interface PositionSizingResult {
  accountBalance: number;
  accountCurrency: string;
  riskPct: number;
  riskUsd: number;
  entryPrice: number;
  stopLossPrice: number;
  stopDistance: number;
  stopDistancePct: number;
  stopDistancePipsOrPoints: number;
  recommendedQuantity: number;
  recommendedLotsOrUnitsText: string;
  estimatedSpreadCostUsd: number;
  estimatedCommissionUsd: number;
  totalEstimatedCostUsd: number;
  netRiskAfterCostsUsd: number;
  specs: InstrumentSpecs;
}

export type SetupHorizonCategory = "scalp_10_30m" | "intraday_1_4h" | "long_term_gt_4h" | "no_trade";

export interface IctTradeSetup {
  instrument: string;
  action: IctTradeAction;
  marketDirection: IctBias;
  higherTimeframeBias: IctBias;
  setupType: string;
  entryZone: { low: number; high: number; triggerPrice: number | null };
  entryConfirmationConditions: string[];
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskRewardRatio: number | null;
  estimatedDuration: string;
  horizonCategory: SetupHorizonCategory;
  isLongTermSetup: boolean;
  longTermExplanation?: string;
  positionSizing: PositionSizingResult | null;
  keyInvalidationLevel: number | null;
  supportingConcepts: string[];
  reasonsFor: string[];
  reasonsAgainst: string[];
  confidenceScore: number;
  directionalConfidence?: number;
  setupQuality?: number;
  setupCategory?: SetupCategory;
  shortTermProfit?: ShortTermProfitTargetMetrics | null;
  scoreFactors?: ScoreFactorsBreakdown;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  timeframe: Timeframe;
  timestamp: string;
}

export interface AnalysisSnapshotMetadata {
  snapshotId: string;
  instrument: string;
  timeframe: Timeframe;
  provider: string;
  candleStartTimestamp: string;
  candleEndTimestamp: string;
  latestCompletedCandleTime: string;
  latestBarTime: string;
  includesFormingBar: boolean;
  barsCount: number;
  analysisTimestamp: string;
  dataFreshness: string;
}

export interface EvidenceLifecycleEntry {
  id: string;
  category: "structure" | "fvg" | "order_block" | "breaker_block" | "liquidity_sweep";
  label: string;
  direction: "bullish" | "bearish";
  detail: string;
  timestamp: string;
  barsAgo: number;
  status: "newly_detected" | "currently_active" | "historical" | "mitigated";
}

export interface EvidenceLifecycleSummary {
  newlyDetected: EvidenceLifecycleEntry[];
  currentlyActive: EvidenceLifecycleEntry[];
  historical: EvidenceLifecycleEntry[];
  mitigatedOrInvalidated: EvidenceLifecycleEntry[];
}

export interface IctSequentialStep {
  step: number;
  title: string;
  status: "bullish" | "bearish" | "neutral" | "absent";
  finding: string;
}

export interface IctAnalysisReport {
  id: string;
  createdAt: string;
  symbol: string;
  timeframe: Timeframe;
  source: string;
  lastPrice: number;
  atr14: number;
  dailyBias: IctBias;
  weeklyBias: IctBias;
  htfBias: IctBias;
  htfTimeframe: Timeframe;
  marketStructure: {
    trend: "Bullish (HH/HL)" | "Bearish (LH/LL)" | "Consolidation / Transition";
    swings: IctSwingPoint[];
    events: IctStructureEvent[];
    latestEvent: string;
  };
  liquidity: {
    pools: IctLiquidityPool[];
    sweeps: IctLiquiditySweep[];
    nearestBsl: IctLiquidityPool | null;
    nearestSsl: IctLiquidityPool | null;
    pdh: number | null;
    pdl: number | null;
    pwh: number | null;
    pwl: number | null;
    nearestTarget: string;
  };
  imbalances: {
    fvgs: IctFvgZone[];
    ifvgs: IctFvgZone[];
    volumeImbalances: IctFvgZone[];
    displacements: IctDisplacementMove[];
  };
  institutionalZones: {
    orderBlocks: IctInstitutionalBlock[];
    breakerBlocks: IctInstitutionalBlock[];
    mitigationBlocks: IctInstitutionalBlock[];
    rejectionBlocks: IctInstitutionalBlock[];
  };
  premiumDiscount: {
    dealingRangeHigh: number;
    dealingRangeLow: number;
    equilibrium50: number;
    currentZone: "Premium" | "Discount" | "Equilibrium";
    currentPriceLocation?: DealingZoneClassification;
    proposedZoneLocation?: DealingZoneClassification | null;
    rangeValid?: boolean;
    inOteZone: boolean;
    oteLow: number;
    oteHigh: number;
    oteSweetSpot705: number;
    fibLevels: Array<{ ratio: string; price: number; label: string }>;
  };
  advanced: {
    amdPhase: "Accumulation" | "Manipulation" | "Distribution" | "Unclear";
    amdDetail: string;
    judasSwing: string;
    inducement: string;
    turtleSoup: string;
    smtDivergence: IctSmtDivergence | null;
  };
  sessions: {
    currentUtcHour: number;
    activeSessions: string[];
    inKillZone: boolean;
    windows: IctSessionWindow[];
    asianRange: { high: number; low: number } | null;
  };
  sequenceSteps: IctSequentialStep[];
  drawings: IctDrawing[];
  setup: IctTradeSetup;
  bars: OHLCVBar[];
  quant: ConfluenceReport;
  pineScript: string;
  analysisMode?: AnalysisMode;
  smcAnalysis?: SmcAnalysisOutput;
  feedStatus?: MarketFeedStatus;
  microstructure?: LiveMicrostructureSnapshot;
  methodologyComparison?: {
    ictBias: IctBias;
    smcBias: IctBias;
    existingBias: IctBias;
    confluenceScore: number;
    agreements: string[];
    disagreements: string[];
    ictEvidence: string[];
    smcEvidence: string[];
    existingEvidence: string[];
  };
  beginnerSummary?: {
    headline: string;
    marketStory: string;
    actionGuidance: string;
    keyZoneToWatch: string;
    riskRule: string;
  };
  directionalConfidence?: number;
  setupQuality?: number;
  setupCategory?: SetupCategory;
  shortTermProfit?: ShortTermProfitTargetMetrics | null;
  scoreFactors?: ScoreFactorsBreakdown;
  snapshot?: AnalysisSnapshotMetadata;
  evidenceLifecycle?: EvidenceLifecycleSummary;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
  multiTimeframeContext?: {
    tiers: Array<{
      tier: "HTF" | "Intermediate" | "LTF";
      timeframe: Timeframe;
      bias: IctBias;
      trend: string;
      zone: string;
    }>;
    agreements: string[];
    conflicts: string[];
    alignedCount: number;
    totalTiers: number;
    alignmentLabel: string;
  };
}

export interface MultiTimeframeRow {
  timeframe: Timeframe;
  source: string;
  lastPrice: number;
  bias: IctBias;
  structureTrend: string;
  latestEvent: string;
  zone: string;
  nearestTarget: string;
  activeFvgCount: number;
  activeObCount: number;
  recentSweep: string;
  killZoneContext: string;
  confidenceScore: number;
}

export interface MultiTimeframeAnalysisResult {
  symbol: string;
  createdAt: string;
  selectedTimeframes: Timeframe[];
  rows: MultiTimeframeRow[];
  overallBias: IctBias;
  htfToLtfAlignmentScore: number;
  alignmentSummary: string;
  executionSummary: string;
  primarySetup: IctTradeSetup | null;
  smtDivergence: IctSmtDivergence | null;
}

export function roundPrice(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const abs = Math.abs(val);
  if (abs >= 1000) return Number(val.toFixed(2));
  if (abs >= 20) return Number(val.toFixed(3));
  if (abs >= 1) return Number(val.toFixed(4));
  return Number(val.toFixed(6));
}

// --- 1. Market Structure Detector (HH/HL/LH/LL, BOS, MSS, CHOCH) ---

export function detectMarketStructure(
  bars: OHLCVBar[],
  atrArr: number[]
): {
  trend: "Bullish (HH/HL)" | "Bearish (LH/LL)" | "Consolidation / Transition";
  swings: IctSwingPoint[];
  events: IctStructureEvent[];
  latestEvent: string;
} {
  if (bars.length < 15) {
    return {
      trend: "Consolidation / Transition",
      swings: [],
      events: [],
      latestEvent: "Insufficient candles for structural swing mapping",
    };
  }

  const rawSwings: Array<{ idx: number; time: number; date: string; type: "high" | "low"; price: number }> = [];
  const startIdx = Math.max(2, bars.length - 160);

  for (let i = startIdx; i < bars.length - 2; i++) {
    const isPivotHigh =
      bars[i].high >= bars[i - 1].high &&
      bars[i].high > bars[i - 2].high &&
      bars[i].high >= bars[i + 1].high &&
      bars[i].high > bars[i + 2].high;
    const isPivotLow =
      bars[i].low <= bars[i - 1].low &&
      bars[i].low < bars[i - 2].low &&
      bars[i].low <= bars[i + 1].low &&
      bars[i].low < bars[i + 2].low;

    if (isPivotHigh) {
      rawSwings.push({ idx: i, time: bars[i].time, date: bars[i].date, type: "high", price: roundPrice(bars[i].high) });
    }
    if (isPivotLow) {
      rawSwings.push({ idx: i, time: bars[i].time, date: bars[i].date, type: "low", price: roundPrice(bars[i].low) });
    }
  }

  // Enforce alternating High <-> Low swing chain (keeping the stronger extreme on same-side pairs)
  const altSwings: typeof rawSwings = [];
  for (const s of rawSwings) {
    const prev = altSwings[altSwings.length - 1];
    if (!prev || prev.type !== s.type) {
      altSwings.push(s);
    } else if (s.type === "high" && s.price > prev.price) {
      altSwings[altSwings.length - 1] = s;
    } else if (s.type === "low" && s.price < prev.price) {
      altSwings[altSwings.length - 1] = s;
    }
  }

  const labeled: IctSwingPoint[] = [];
  let prevHigh: number | null = null;
  let prevLow: number | null = null;

  for (const s of altSwings) {
    let tag: IctSwingPoint["tag"] = s.type === "high" ? "SH" : "SL";
    if (s.type === "high") {
      if (prevHigh !== null) tag = s.price > prevHigh ? "HH" : "LH";
      prevHigh = s.price;
    } else {
      if (prevLow !== null) tag = s.price > prevLow ? "HL" : "LL";
      prevLow = s.price;
    }
    labeled.push({ ...s, tag });
  }

  // Detect BOS, MSS, CHOCH on bar closes following swing confirmation
  const events: IctStructureEvent[] = [];
  let runningBias: "bullish" | "bearish" | "neutral" = "neutral";
  const highs = labeled.filter((s) => s.type === "high");
  const lows = labeled.filter((s) => s.type === "low");

  // Track the most recent un-broken swing high and swing low strictly in causal order (no lookahead)
  let activeHigh: IctSwingPoint | null = null;
  let activeLow: IctSwingPoint | null = null;
  const brokenHighIds = new Set<number>();
  const brokenLowIds = new Set<number>();

  let swingCursor = 0;
  for (let i = startIdx; i < bars.length; i++) {
    while (swingCursor < labeled.length && labeled[swingCursor].idx + 2 <= i) {
      const sp = labeled[swingCursor];
      if (sp.type === "high") activeHigh = sp;
      else activeLow = sp;
      swingCursor++;
    }

    const bar = bars[i];
    const atr = atrArr[i] || bar.close * 0.01;
    const body = Math.abs(bar.close - bar.open);
    const range = Math.max(1e-9, bar.high - bar.low);
    const hasDisp = body >= atr * 1.1 && body / range >= 0.55;

    const bullBreak = Boolean(activeHigh && !brokenHighIds.has(activeHigh.idx) && bar.close > activeHigh.price);
    const bearBreak = Boolean(activeLow && !brokenLowIds.has(activeLow.idx) && bar.close < activeLow.price);

    const recordBullBreak = () => {
      if (!activeHigh) return;
      brokenHighIds.add(activeHigh.idx);
      const isReversal = runningBias === "bearish";
      const kind: IctStructureEvent["kind"] = isReversal ? (hasDisp ? "MSS" : "CHOCH") : "BOS";
      events.push({
        idx: i,
        time: bar.time,
        date: bar.date,
        kind,
        direction: "bullish",
        brokenPrice: activeHigh.price,
        closePrice: roundPrice(bar.close),
        hasDisplacement: hasDisp,
        confidence: hasDisp ? 84 : 68,
        reason: `Candle close (${roundPrice(bar.close)}) broke above swing high ${activeHigh.price}${hasDisp ? " with displacement" : ""}.`,
      });
      runningBias = "bullish";
    };

    const recordBearBreak = () => {
      if (!activeLow) return;
      brokenLowIds.add(activeLow.idx);
      const isReversal = runningBias === "bullish";
      const kind: IctStructureEvent["kind"] = isReversal ? (hasDisp ? "MSS" : "CHOCH") : "BOS";
      events.push({
        idx: i,
        time: bar.time,
        date: bar.date,
        kind,
        direction: "bearish",
        brokenPrice: activeLow.price,
        closePrice: roundPrice(bar.close),
        hasDisplacement: hasDisp,
        confidence: hasDisp ? 84 : 68,
        reason: `Candle close (${roundPrice(bar.close)}) broke below swing low ${activeLow.price}${hasDisp ? " with displacement" : ""}.`,
      });
      runningBias = "bearish";
    };

    if (bullBreak && bearBreak) {
      if (bar.close >= bar.open) {
        recordBearBreak();
        recordBullBreak();
      } else {
        recordBullBreak();
        recordBearBreak();
      }
    } else if (bullBreak) {
      recordBullBreak();
    } else if (bearBreak) {
      recordBearBreak();
    }
  }

  const last2Highs = highs.slice(-2);
  const last2Lows = lows.slice(-2);
  let trend: "Bullish (HH/HL)" | "Bearish (LH/LL)" | "Consolidation / Transition" =
    "Consolidation / Transition";

  const terminalBias = runningBias as "bullish" | "bearish" | "neutral";
  if (
    last2Highs.length === 2 &&
    last2Lows.length === 2 &&
    last2Highs[1].price > last2Highs[0].price &&
    last2Lows[1].price > last2Lows[0].price
  ) {
    trend = "Bullish (HH/HL)";
  } else if (
    last2Highs.length === 2 &&
    last2Lows.length === 2 &&
    last2Highs[1].price < last2Highs[0].price &&
    last2Lows[1].price < last2Lows[0].price
  ) {
    trend = "Bearish (LH/LL)";
  } else if (terminalBias === "bullish" && events.length > 0) {
    trend = "Bullish (HH/HL)";
  } else if (terminalBias === "bearish" && events.length > 0) {
    trend = "Bearish (LH/LL)";
  }

  const latest = events[events.length - 1];
  const latestEvent = latest
    ? `${latest.direction === "bullish" ? "Bullish" : "Bearish"} ${latest.kind} at ${latest.brokenPrice} (${latest.date})`
    : "No recent clean structural break inside lookback";

  return {
    trend,
    swings: labeled.slice(-16),
    events: events.slice(-8),
    latestEvent,
  };
}

// --- 2. Liquidity Detector (BSL, SSL, EQH, EQL, PDH/PDL, PWH/PWL, Sweeps, Internal/External) ---

export function detectLiquidityPools(
  bars: OHLCVBar[],
  swings: IctSwingPoint[],
  atrVal: number,
  pdh: number | null,
  pdl: number | null,
  pwh: number | null,
  pwl: number | null,
  asianRange: { high: number; low: number } | null
): {
  pools: IctLiquidityPool[];
  sweeps: IctLiquiditySweep[];
  nearestBsl: IctLiquidityPool | null;
  nearestSsl: IctLiquidityPool | null;
  nearestTarget: string;
} {
  const pools: IctLiquidityPool[] = [];
  const sweeps: IctLiquiditySweep[] = [];
  const lastPrice = bars[bars.length - 1].close;
  const recentWindow = bars.slice(-18);
  const tol = Math.max(atrVal * 0.25, lastPrice * 0.0018);

  const swingHighs = swings.filter((s) => s.type === "high");
  const swingLows = swings.filter((s) => s.type === "low");
  const extHigh = swingHighs.length ? Math.max(...swingHighs.map((s) => s.price)) : lastPrice;
  const extLow = swingLows.length ? Math.min(...swingLows.map((s) => s.price)) : lastPrice;

  const checkSweptHigh = (level: number, afterIdx: number) => {
    for (let i = Math.max(afterIdx + 1, bars.length - 20); i < bars.length; i++) {
      if (bars[i].high > level && bars[i].close <= level) {
        return { swept: true, date: bars[i].date, idx: i, extreme: bars[i].high, close: bars[i].close };
      }
      if (bars[i].close > level) {
        return { swept: false, closedBeyond: true };
      }
    }
    return { swept: false };
  };

  const checkSweptLow = (level: number, afterIdx: number) => {
    for (let i = Math.max(afterIdx + 1, bars.length - 20); i < bars.length; i++) {
      if (bars[i].low < level && bars[i].close >= level) {
        return { swept: true, date: bars[i].date, idx: i, extreme: bars[i].low, close: bars[i].close };
      }
      if (bars[i].close < level) {
        return { swept: false, closedBeyond: true };
      }
    }
    return { swept: false };
  };

  // Detect EQH clusters
  for (let i = 0; i < swingHighs.length; i++) {
    for (let j = i + 1; j < swingHighs.length; j++) {
      if (Math.abs(swingHighs[i].price - swingHighs[j].price) <= tol) {
        const avgLevel = roundPrice((swingHighs[i].price + swingHighs[j].price) / 2);
        const sw = checkSweptHigh(avgLevel, swingHighs[j].idx);
        pools.push({
          id: `eqh_${swingHighs[j].idx}`,
          kind: "EQH",
          scope: Math.abs(avgLevel - extHigh) <= tol ? "external" : "internal",
          side: "buy_side",
          price: avgLevel,
          time: swingHighs[j].time,
          date: swingHighs[j].date,
          swept: Boolean(sw.swept),
          sweptDate: sw.date,
          confidence: 82,
          reason: `Equal Highs cluster near ${avgLevel} (${swingHighs[i].date} & ${swingHighs[j].date}).`,
        });
        break;
      }
    }
  }

  // Detect EQL clusters
  for (let i = 0; i < swingLows.length; i++) {
    for (let j = i + 1; j < swingLows.length; j++) {
      if (Math.abs(swingLows[i].price - swingLows[j].price) <= tol) {
        const avgLevel = roundPrice((swingLows[i].price + swingLows[j].price) / 2);
        const sw = checkSweptLow(avgLevel, swingLows[j].idx);
        pools.push({
          id: `eql_${swingLows[j].idx}`,
          kind: "EQL",
          scope: Math.abs(avgLevel - extLow) <= tol ? "external" : "internal",
          side: "sell_side",
          price: avgLevel,
          time: swingLows[j].time,
          date: swingLows[j].date,
          swept: Boolean(sw.swept),
          sweptDate: sw.date,
          confidence: 82,
          reason: `Equal Lows cluster near ${avgLevel} (${swingLows[i].date} & ${swingLows[j].date}).`,
        });
        break;
      }
    }
  }

  // Swing BSL & SSL
  for (const sh of swingHighs.slice(-5)) {
    const sw = checkSweptHigh(sh.price, sh.idx);
    if (sw.closedBeyond) continue;
    const isExt = Math.abs(sh.price - extHigh) <= tol;
    pools.push({
      id: `bsl_${sh.idx}`,
      kind: "BSL",
      scope: isExt ? "external" : "internal",
      side: "buy_side",
      price: sh.price,
      time: sh.time,
      date: sh.date,
      swept: Boolean(sw.swept),
      sweptDate: sw.date,
      confidence: isExt ? 85 : 70,
      reason: `${isExt ? "External" : "Internal"} Buy-Side Liquidity above swing high ${sh.price}.`,
    });
    if (sw.swept && sw.idx !== undefined && sw.extreme !== undefined && sw.close !== undefined) {
      sweeps.push({
        idx: sw.idx,
        time: bars[sw.idx].time,
        date: bars[sw.idx].date,
        direction: "bearish",
        poolKind: "BSL",
        sweptLevel: sh.price,
        wickExtreme: roundPrice(sw.extreme),
        closePrice: roundPrice(sw.close),
        confidence: 80,
        reason: `Wick swept BSL (${sh.price}) up to ${roundPrice(sw.extreme)} and closed back below (${roundPrice(sw.close)}).`,
      });
    }
  }

  for (const sl of swingLows.slice(-5)) {
    const sw = checkSweptLow(sl.price, sl.idx);
    if (sw.closedBeyond) continue;
    const isExt = Math.abs(sl.price - extLow) <= tol;
    pools.push({
      id: `ssl_${sl.idx}`,
      kind: "SSL",
      scope: isExt ? "external" : "internal",
      side: "sell_side",
      price: sl.price,
      time: sl.time,
      date: sl.date,
      swept: Boolean(sw.swept),
      sweptDate: sw.date,
      confidence: isExt ? 85 : 70,
      reason: `${isExt ? "External" : "Internal"} Sell-Side Liquidity below swing low ${sl.price}.`,
    });
    if (sw.swept && sw.idx !== undefined && sw.extreme !== undefined && sw.close !== undefined) {
      sweeps.push({
        idx: sw.idx,
        time: bars[sw.idx].time,
        date: bars[sw.idx].date,
        direction: "bullish",
        poolKind: "SSL",
        sweptLevel: sl.price,
        wickExtreme: roundPrice(sw.extreme),
        closePrice: roundPrice(sw.close),
        confidence: 80,
        reason: `Wick swept SSL (${sl.price}) down to ${roundPrice(sw.extreme)} and closed back above (${roundPrice(sw.close)}).`,
      });
    }
  }

  const lastTime = bars[bars.length - 1].time;
  const lastDate = bars[bars.length - 1].date;

  const periodSpecs: Array<{ kind: IctLiquidityPool["kind"]; price: number | null; side: "buy_side" | "sell_side"; label: string }> = [
    { kind: "PDH", price: pdh, side: "buy_side", label: "Previous Day High" },
    { kind: "PDL", price: pdl, side: "sell_side", label: "Previous Day Low" },
    { kind: "PWH", price: pwh, side: "buy_side", label: "Previous Week High" },
    { kind: "PWL", price: pwl, side: "sell_side", label: "Previous Week Low" },
    { kind: "ASIAN_H", price: asianRange?.high ?? null, side: "buy_side", label: "Asian Session High" },
    { kind: "ASIAN_L", price: asianRange?.low ?? null, side: "sell_side", label: "Asian Session Low" },
  ];

  for (const ps of periodSpecs) {
    if (ps.price === null) continue;
    let swept = false;
    let sweptDate: string | undefined;
    for (let i = Math.max(0, bars.length - recentWindow.length); i < bars.length; i++) {
      const b = bars[i];
      if (ps.side === "buy_side" && b.high > ps.price && b.close <= ps.price) {
        swept = true;
        sweptDate = b.date;
        sweeps.push({
          idx: i,
          time: b.time,
          date: b.date,
          direction: "bearish",
          poolKind: ps.kind,
          sweptLevel: ps.price,
          wickExtreme: roundPrice(b.high),
          closePrice: roundPrice(b.close),
          confidence: 86,
          reason: `Liquidity sweep above ${ps.label} (${ps.price}) rejected back below (${roundPrice(b.close)}).`,
        });
      } else if (ps.side === "sell_side" && b.low < ps.price && b.close >= ps.price) {
        swept = true;
        sweptDate = b.date;
        sweeps.push({
          idx: i,
          time: b.time,
          date: b.date,
          direction: "bullish",
          poolKind: ps.kind,
          sweptLevel: ps.price,
          wickExtreme: roundPrice(b.low),
          closePrice: roundPrice(b.close),
          confidence: 86,
          reason: `Liquidity sweep below ${ps.label} (${ps.price}) reclaimed above (${roundPrice(b.close)}).`,
        });
      }
    }
    pools.push({
      id: `${ps.kind.toLowerCase()}`,
      kind: ps.kind,
      scope: "external",
      side: ps.side,
      price: roundPrice(ps.price),
      time: lastTime,
      date: lastDate,
      swept,
      sweptDate,
      confidence: 88,
      reason: `${ps.label} liquidity reference at ${roundPrice(ps.price)}.`,
    });
  }

  const abovePools = pools
    .filter((p) => !p.swept && p.price > lastPrice)
    .sort((a, b) => a.price - b.price);
  const belowPools = pools
    .filter((p) => !p.swept && p.price < lastPrice)
    .sort((a, b) => b.price - a.price);

  const nearestBsl = abovePools[0] ?? null;
  const nearestSsl = belowPools[0] ?? null;

  const nearestTarget =
    nearestBsl && nearestSsl
      ? `BSL ${nearestBsl.kind} @ ${nearestBsl.price} | SSL ${nearestSsl.kind} @ ${nearestSsl.price}`
      : nearestBsl
        ? `BSL ${nearestBsl.kind} @ ${nearestBsl.price}`
        : nearestSsl
          ? `SSL ${nearestSsl.kind} @ ${nearestSsl.price}`
          : "No unmitigated external liquidity mapped nearby";

  const sortedSweeps = sweeps.slice().sort((a, b) => a.idx - b.idx);

  return {
    pools: pools.slice(-16),
    sweeps: sortedSweeps.slice(-6),
    nearestBsl,
    nearestSsl,
    nearestTarget,
  };
}

// --- 3. Imbalances (FVG, IFVG, Volume Imbalances, Displacement) ---

export function detectImbalancesAndDisplacement(
  bars: OHLCVBar[],
  atrArr?: number[]
): {
  fvgs: IctFvgZone[];
  ifvgs: IctFvgZone[];
  volumeImbalances: IctFvgZone[];
  displacements: IctDisplacementMove[];
} {
  const resolvedAtr =
    atrArr && atrArr.length === bars.length ? atrArr : calcATR(bars, 14);
  const fvgs: IctFvgZone[] = [];
  const ifvgs: IctFvgZone[] = [];
  const volumeImbalances: IctFvgZone[] = [];
  const displacements: IctDisplacementMove[] = [];

  const start = Math.max(2, bars.length - 80);
  const lastIdx = bars.length - 1;

  for (let i = start; i < bars.length; i++) {
    const b0 = bars[i - 2];
    const b1 = bars[i - 1];
    const b2 = bars[i];
    const atr = resolvedAtr[i - 1] || b1.close * 0.01;
    const minGap = atr * 0.12;

    // Bullish FVG: b2.low > b0.high
    if (b2.low > b0.high + minGap && b1.close > b1.open) {
      const low = roundPrice(b0.high);
      const high = roundPrice(b2.low);
      let mitigated = false;
      let inverted = false;
      for (let k = i + 1; k <= lastIdx; k++) {
        if (bars[k].low <= low + (high - low) * 0.5) mitigated = true;
        if (bars[k].close < low) {
          inverted = true;
          break;
        }
      }
      const zone: IctFvgZone = {
        id: `fvg_bull_${i}`,
        kind: inverted ? "IFVG" : "FVG",
        direction: inverted ? "bearish" : "bullish",
        low,
        high,
        midpoint: roundPrice((low + high) / 2),
        startTime: b1.time,
        startDate: b1.date,
        endTime: bars[lastIdx].time,
        mitigated,
        inverted,
        confidence: inverted ? 76 : mitigated ? 62 : 84,
        reason: inverted
          ? `Bullish FVG (${low}–${high}) was disrespected with close below ${low}, inverting into a Bearish IFVG.`
          : `Bullish 3-candle FVG imbalance (${low}–${high}) created on ${b1.date}.`,
      };
      if (inverted) ifvgs.push(zone);
      else fvgs.push(zone);
    }

    // Bearish FVG: b2.high < b0.low
    if (b2.high + minGap < b0.low && b1.close < b1.open) {
      const low = roundPrice(b2.high);
      const high = roundPrice(b0.low);
      let mitigated = false;
      let inverted = false;
      for (let k = i + 1; k <= lastIdx; k++) {
        if (bars[k].high >= high - (high - low) * 0.5) mitigated = true;
        if (bars[k].close > high) {
          inverted = true;
          break;
        }
      }
      const zone: IctFvgZone = {
        id: `fvg_bear_${i}`,
        kind: inverted ? "IFVG" : "FVG",
        direction: inverted ? "bullish" : "bearish",
        low,
        high,
        midpoint: roundPrice((low + high) / 2),
        startTime: b1.time,
        startDate: b1.date,
        endTime: bars[lastIdx].time,
        mitigated,
        inverted,
        confidence: inverted ? 76 : mitigated ? 62 : 84,
        reason: inverted
          ? `Bearish FVG (${low}–${high}) was closed above (${high}), inverting into a Bullish IFVG.`
          : `Bearish 3-candle FVG imbalance (${low}–${high}) created on ${b1.date}.`,
      };
      if (inverted) ifvgs.push(zone);
      else fvgs.push(zone);
    }

    // Volume Imbalance (gap between adjacent candle bodies)
    const prevBodyTop = Math.max(b1.open, b1.close);
    const prevBodyBot = Math.min(b1.open, b1.close);
    const currBodyTop = Math.max(b2.open, b2.close);
    const currBodyBot = Math.min(b2.open, b2.close);
    if (currBodyBot > prevBodyTop + atr * 0.08) {
      volumeImbalances.push({
        id: `vi_bull_${i}`,
        kind: "VOLUME_IMBALANCE",
        direction: "bullish",
        low: roundPrice(prevBodyTop),
        high: roundPrice(currBodyBot),
        midpoint: roundPrice((prevBodyTop + currBodyBot) / 2),
        startTime: b2.time,
        startDate: b2.date,
        endTime: bars[lastIdx].time,
        mitigated: false,
        inverted: false,
        confidence: 70,
        reason: `Bullish Volume Imbalance body gap (${roundPrice(prevBodyTop)}–${roundPrice(currBodyBot)}).`,
      });
    } else if (currBodyTop + atr * 0.08 < prevBodyBot) {
      volumeImbalances.push({
        id: `vi_bear_${i}`,
        kind: "VOLUME_IMBALANCE",
        direction: "bearish",
        low: roundPrice(currBodyTop),
        high: roundPrice(prevBodyBot),
        midpoint: roundPrice((currBodyTop + prevBodyBot) / 2),
        startTime: b2.time,
        startDate: b2.date,
        endTime: bars[lastIdx].time,
        mitigated: false,
        inverted: false,
        confidence: 70,
        reason: `Bearish Volume Imbalance body gap (${roundPrice(currBodyTop)}–${roundPrice(prevBodyBot)}).`,
      });
    }

    // Displacement check
    const body = Math.abs(b2.close - b2.open);
    const range = Math.max(1e-9, b2.high - b2.low);
    const bodyRatio = body / range;
    const atrCurr = resolvedAtr[i] || atr;
    if (atrCurr > 0 && body >= atrCurr * 1.45 && bodyRatio >= 0.62) {
      const dir = b2.close > b2.open ? "bullish" : "bearish";
      displacements.push({
        idx: i,
        time: b2.time,
        date: b2.date,
        direction: dir,
        atrMultiple: Number((body / atrCurr).toFixed(2)),
        bodyRatio: Number(bodyRatio.toFixed(2)),
        low: roundPrice(b2.low),
        high: roundPrice(b2.high),
        reason: `${dir === "bullish" ? "Bullish" : "Bearish"} Displacement (${(body / atrCurr).toFixed(2)}x ATR, ${Math.round(bodyRatio * 100)}% body).`,
      });
    }
  }

  // Prioritize unmitigated recent zones
  const rankZones = (list: IctFvgZone[]) =>
    list
      .slice()
      .sort((a, b) => Number(a.mitigated) - Number(b.mitigated) || b.startTime - a.startTime)
      .slice(0, 6);

  return {
    fvgs: rankZones(fvgs),
    ifvgs: rankZones(ifvgs).slice(0, 4),
    volumeImbalances: volumeImbalances.slice(-4),
    displacements: displacements.slice(-6),
  };
}

// --- 4. Institutional Price Zones (OB, Breaker, Mitigation, Rejection Blocks) ---

export function detectInstitutionalBlocks(
  bars: OHLCVBar[],
  atrArr: number[]
): {
  orderBlocks: IctInstitutionalBlock[];
  breakerBlocks: IctInstitutionalBlock[];
  mitigationBlocks: IctInstitutionalBlock[];
  rejectionBlocks: IctInstitutionalBlock[];
} {
  const orderBlocks: IctInstitutionalBlock[] = [];
  const breakerBlocks: IctInstitutionalBlock[] = [];
  const mitigationBlocks: IctInstitutionalBlock[] = [];
  const rejectionBlocks: IctInstitutionalBlock[] = [];

  const start = Math.max(4, bars.length - 85);
  const lastIdx = bars.length - 1;

  for (let i = start; i < bars.length - 2; i++) {
    const b0 = bars[i];
    const b1 = bars[i + 1];
    const b2 = bars[i + 2];
    const atr = atrArr[i] || b0.close * 0.01;

    // Bullish OB: down-close candle followed by displacement close above b0.high + continuation
    if (b0.close < b0.open && b1.close > b0.high && b2.close > b1.close - atr * 0.15) {
      const low = roundPrice(b0.low);
      const high = roundPrice(b0.high);
      let mitigated = false;
      let broken = false;
      for (let k = i + 2; k <= lastIdx; k++) {
        if (bars[k].low <= high) mitigated = true;
        if (bars[k].close < low) {
          broken = true;
          break;
        }
      }
      if (!broken) {
        orderBlocks.push({
          id: `ob_bull_${i}`,
          kind: "Order Block",
          direction: "bullish",
          low,
          high,
          midpoint: roundPrice((low + high) / 2),
          time: b0.time,
          date: b0.date,
          mitigated,
          confidence: mitigated ? 66 : 84,
          reason: `Bullish Order Block (${low}–${high}) — last down-close candle before impulsive rally on ${b1.date}.`,
        });
      } else {
        // Check if prior low was swept before breaking -> Breaker vs Mitigation
        const sweptPrior = i >= 3 && b0.low < Math.min(bars[i - 1].low, bars[i - 2].low);
        const block: IctInstitutionalBlock = {
          id: `${sweptPrior ? "brk" : "mit"}_bear_${i}`,
          kind: sweptPrior ? "Breaker Block" : "Mitigation Block",
          direction: "bearish",
          low,
          high,
          midpoint: roundPrice((low + high) / 2),
          time: b0.time,
          date: b0.date,
          mitigated: false,
          confidence: sweptPrior ? 78 : 70,
          reason: sweptPrior
            ? `Bearish Breaker Block (${low}–${high}) — failed Bullish OB after liquidity sweep, flipped to supply.`
            : `Bearish Mitigation Block (${low}–${high}) — failed Bullish OB without prior sweep.`,
        };
        if (sweptPrior) breakerBlocks.push(block);
        else mitigationBlocks.push(block);
      }
    }

    // Bearish OB: up-close candle followed by displacement close below b0.low
    if (b0.close > b0.open && b1.close < b0.low && b2.close < b1.close + atr * 0.15) {
      const low = roundPrice(b0.low);
      const high = roundPrice(b0.high);
      let mitigated = false;
      let broken = false;
      for (let k = i + 2; k <= lastIdx; k++) {
        if (bars[k].high >= low) mitigated = true;
        if (bars[k].close > high) {
          broken = true;
          break;
        }
      }
      if (!broken) {
        orderBlocks.push({
          id: `ob_bear_${i}`,
          kind: "Order Block",
          direction: "bearish",
          low,
          high,
          midpoint: roundPrice((low + high) / 2),
          time: b0.time,
          date: b0.date,
          mitigated,
          confidence: mitigated ? 66 : 84,
          reason: `Bearish Order Block (${low}–${high}) — last up-close candle before impulsive selloff on ${b1.date}.`,
        });
      } else {
        const sweptPrior = i >= 3 && b0.high > Math.max(bars[i - 1].high, bars[i - 2].high);
        const block: IctInstitutionalBlock = {
          id: `${sweptPrior ? "brk" : "mit"}_bull_${i}`,
          kind: sweptPrior ? "Breaker Block" : "Mitigation Block",
          direction: "bullish",
          low,
          high,
          midpoint: roundPrice((low + high) / 2),
          time: b0.time,
          date: b0.date,
          mitigated: false,
          confidence: sweptPrior ? 78 : 70,
          reason: sweptPrior
            ? `Bullish Breaker Block (${low}–${high}) — failed Bearish OB after high sweep, flipped to demand.`
            : `Bullish Mitigation Block (${low}–${high}) — failed Bearish OB without high sweep.`,
        };
        if (sweptPrior) breakerBlocks.push(block);
        else mitigationBlocks.push(block);
      }
    }
  }

  // Rejection Blocks (long wicks >= 55% of bar range with range >= 1.1x ATR)
  for (let i = Math.max(0, bars.length - 35); i < bars.length; i++) {
    const b = bars[i];
    const atr = atrArr[i] || b.close * 0.01;
    const range = Math.max(1e-9, b.high - b.low);
    const upperWick = b.high - Math.max(b.open, b.close);
    const lowerWick = Math.min(b.open, b.close) - b.low;

    if (range >= atr * 1.0 && lowerWick / range >= 0.55) {
      const low = roundPrice(b.low);
      const high = roundPrice(Math.min(b.open, b.close));
      rejectionBlocks.push({
        id: `rej_bull_${i}`,
        kind: "Rejection Block",
        direction: "bullish",
        low,
        high,
        midpoint: roundPrice((low + high) / 2),
        time: b.time,
        date: b.date,
        mitigated: false,
        confidence: 74,
        reason: `Bullish Rejection Block wick (${low}–${high}) showing strong buy absorption on ${b.date}.`,
      });
    } else if (range >= atr * 1.0 && upperWick / range >= 0.55) {
      const low = roundPrice(Math.max(b.open, b.close));
      const high = roundPrice(b.high);
      rejectionBlocks.push({
        id: `rej_bear_${i}`,
        kind: "Rejection Block",
        direction: "bearish",
        low,
        high,
        midpoint: roundPrice((low + high) / 2),
        time: b.time,
        date: b.date,
        mitigated: false,
        confidence: 74,
        reason: `Bearish Rejection Block wick (${low}–${high}) showing strong supply rejection on ${b.date}.`,
      });
    }
  }

  return {
    orderBlocks: orderBlocks.slice(-6),
    breakerBlocks: breakerBlocks.slice(-4),
    mitigationBlocks: mitigationBlocks.slice(-4),
    rejectionBlocks: rejectionBlocks.slice(-4),
  };
}

// --- 5. Premium, Discount & Optimal Trade Entry (OTE) ---

export function detectPremiumDiscountAndOte(
  bars: OHLCVBar[],
  swings: IctSwingPoint[],
  trendBias: IctBias,
  proposedEntry?: { low?: number | null; high?: number | null; triggerPrice?: number | null }
) {
  const slice = bars.slice(-60);
  const swingHighs = swings.filter((s) => s.type === "high");
  const swingLows = swings.filter((s) => s.type === "low");

  const candidateHigh = roundPrice(
    swingHighs.length >= 2
      ? Math.max(...swingHighs.slice(-3).map((s) => s.price))
      : Math.max(...slice.map((b) => b.high))
  );
  const candidateLow = roundPrice(
    swingLows.length >= 2
      ? Math.min(...swingLows.slice(-3).map((s) => s.price))
      : Math.min(...slice.map((b) => b.low))
  );
  // Ensure strict swing high > swing low range validity before computing ratios
  const fallbackHigh = roundPrice(Math.max(...slice.map((b) => b.high)));
  const fallbackLow = roundPrice(Math.min(...slice.map((b) => b.low)));
  const dealingRangeHigh = candidateHigh > candidateLow ? candidateHigh : fallbackHigh;
  const dealingRangeLow = candidateHigh > candidateLow ? candidateLow : fallbackLow;
  const lastClose = bars[bars.length - 1]?.close ?? 0;

  const zoneReport = calculateDealingZone({
    swingHigh: dealingRangeHigh,
    swingLow: dealingRangeLow,
    currentPrice: lastClose,
    directionBias: trendBias,
    proposedEntryLow: proposedEntry?.low ?? null,
    proposedEntryHigh: proposedEntry?.high ?? null,
    proposedTriggerPrice: proposedEntry?.triggerPrice ?? null,
  });

  const span = Math.max(1e-9, zoneReport.relevantSwingHigh - zoneReport.relevantSwingLow);
  const equilibrium50 = zoneReport.equilibrium;
  const currentZone = zoneReport.currentPriceLocation;
  const oteLow = zoneReport.oteLow;
  const oteHigh = zoneReport.oteHigh;
  const oteSweetSpot705 = zoneReport.oteSweetSpot705;
  const inOteZone = zoneReport.inOteCurrentPrice;

  const fibLevels = [
    { ratio: "0.0%", price: zoneReport.relevantSwingHigh, label: "Range High (100%)" },
    { ratio: "23.6%", price: roundPrice(zoneReport.relevantSwingHigh - 0.236 * span), label: "Fib 0.236" },
    { ratio: "38.2%", price: roundPrice(zoneReport.relevantSwingHigh - 0.382 * span), label: "Fib 0.382" },
    { ratio: "50.0%", price: equilibrium50, label: "Equilibrium (50%)" },
    { ratio: "61.8%", price: roundPrice(zoneReport.relevantSwingHigh - 0.618 * span), label: "OTE Start (61.8%)" },
    { ratio: "70.5%", price: roundPrice(zoneReport.relevantSwingHigh - 0.705 * span), label: "OTE Sweet Spot (70.5%)" },
    { ratio: "78.6%", price: roundPrice(zoneReport.relevantSwingHigh - 0.786 * span), label: "OTE Deep (78.6%)" },
    { ratio: "100%", price: zoneReport.relevantSwingLow, label: "Range Low (0%)" },
  ];

  return {
    dealingRangeHigh: zoneReport.relevantSwingHigh,
    dealingRangeLow: zoneReport.relevantSwingLow,
    equilibrium50,
    currentZone,
    currentPriceLocation: zoneReport.currentPriceLocation,
    proposedZoneLocation: zoneReport.proposedZoneLocation,
    rangeValid: zoneReport.rangeValid,
    inOteZone,
    oteLow,
    oteHigh,
    oteSweetSpot705,
    fibLevels,
  };
}

// --- 6. Trading Sessions & Kill Zones (UTC) ---

export function detectTradingSessions(bars: OHLCVBar[]): {
  currentUtcHour: number;
  activeSessions: string[];
  inKillZone: boolean;
  windows: IctSessionWindow[];
  asianRange: { high: number; low: number } | null;
} {
  const lastTime = bars[bars.length - 1]?.time ?? Date.now();
  const lastDate = new Date(lastTime);
  const currentUtcHour = lastDate.getUTCHours();

  const activeSessions: string[] = [];
  if (currentUtcHour >= 0 && currentUtcHour < 5) activeSessions.push("Asian Session");
  if (currentUtcHour >= 7 && currentUtcHour < 16) activeSessions.push("London Session");
  if (currentUtcHour >= 7 && currentUtcHour < 10) activeSessions.push("London Kill Zone");
  if (currentUtcHour >= 12 && currentUtcHour < 21) activeSessions.push("New York Session");
  if (currentUtcHour >= 12 && currentUtcHour < 15) activeSessions.push("New York Kill Zone");

  const inKillZone =
    (currentUtcHour >= 7 && currentUtcHour < 10) ||
    (currentUtcHour >= 12 && currentUtcHour < 15);

  const windows: IctSessionWindow[] = [];
  let asianHigh: number | null = null;
  let asianLow: number | null = null;

  // Build intraday session high/low ranges over recent 48h bars
  const cutoff = lastTime - 48 * 3600_000;
  const recentBars = bars.filter((b) => b.time >= cutoff);

  const sessionDefs: Array<{
    name: IctSessionWindow["session"];
    startH: number;
    endH: number;
  }> = [
    { name: "Asian", startH: 0, endH: 5 },
    { name: "London Kill Zone", startH: 7, endH: 10 },
    { name: "New York Kill Zone", startH: 12, endH: 15 },
  ];

  // Check most recent calendar day in bars
  const latestDayStr = new Date(lastTime).toISOString().slice(0, 10);
  const dayBars = recentBars.filter((b) => new Date(b.time).toISOString().slice(0, 10) === latestDayStr);

  for (const def of sessionDefs) {
    const matching = dayBars.filter((b) => {
      const h = new Date(b.time).getUTCHours();
      return h >= def.startH && h < def.endH;
    });
    if (matching.length > 0) {
      const high = roundPrice(Math.max(...matching.map((b) => b.high)));
      const low = roundPrice(Math.min(...matching.map((b) => b.low)));
      const isAct = currentUtcHour >= def.startH && currentUtcHour < def.endH;
      windows.push({
        session: def.name,
        startTime: matching[0].time,
        endTime: matching[matching.length - 1].time,
        high,
        low,
        active: isAct,
      });
      if (def.name === "Asian") {
        asianHigh = high;
        asianLow = low;
      }
    }
  }

  return {
    currentUtcHour,
    activeSessions,
    inKillZone,
    windows,
    asianRange: asianHigh !== null && asianLow !== null ? { high: asianHigh, low: asianLow } : null,
  };
}

// --- 7. SMT Divergence & Advanced ICT (AMD, Judas, Inducement, Turtle Soup) ---

function getCorrelatedSmtSymbol(displaySymbol: string): string | null {
  const clean = displaySymbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.startsWith("BTC")) return "ETHUSDT";
  if (clean.startsWith("ETH") || clean.startsWith("SOL")) return "BTCUSDT";
  if (clean === "NAS100" || clean === "QQQ") return "US500";
  if (clean === "US500" || clean === "SPY") return "NAS100";
  if (clean === "EURUSD") return "GBPUSD";
  if (clean === "GBPUSD") return "EURUSD";
  if (clean === "XAUUSD") return "XAGUSD";
  if (clean === "XAGUSD") return "XAUUSD";
  return null;
}

export async function checkSmtDivergence(
  primarySymbol: string,
  primaryBars: OHLCVBar[],
  timeframe: Timeframe,
  exchange: PreferredExchange = "auto",
  bypassCache = false
): Promise<IctSmtDivergence | null> {
  const peer = getCorrelatedSmtSymbol(primarySymbol);
  if (!peer) return null;
  try {
    const peerData = await fetchMarketOHLCV(
      peer,
      timeframe,
      Math.min(120, primaryBars.length),
      exchange,
      bypassCache
    );
    if (peerData.bars.length < 25 || primaryBars.length < 25) return null;

    const pPrev = primaryBars.slice(-25, -8);
    const pCurr = primaryBars.slice(-8);
    const cPrev = peerData.bars.slice(-25, -8);
    const cCurr = peerData.bars.slice(-8);

    const pPrevHigh = Math.max(...pPrev.map((b) => b.high));
    const pCurrHigh = Math.max(...pCurr.map((b) => b.high));
    const cPrevHigh = Math.max(...cPrev.map((b) => b.high));
    const cCurrHigh = Math.max(...cCurr.map((b) => b.high));

    const pPrevLow = Math.min(...pPrev.map((b) => b.low));
    const pCurrLow = Math.min(...pCurr.map((b) => b.low));
    const cPrevLow = Math.min(...cPrev.map((b) => b.low));
    const cCurrLow = Math.min(...cCurr.map((b) => b.low));

    if (pCurrHigh > pPrevHigh && cCurrHigh < cPrevHigh) {
      return {
        checkedWith: peerData.instrument.display,
        detected: true,
        direction: "Bearish",
        summary: `Bearish SMT Divergence: ${primarySymbol} printed a higher high (${roundPrice(pCurrHigh)} > ${roundPrice(pPrevHigh)}), while correlated ${peerData.instrument.display} failed to confirm a new high.`,
      };
    }
    if (pCurrLow < pPrevLow && cCurrLow > cPrevLow) {
      return {
        checkedWith: peerData.instrument.display,
        detected: true,
        direction: "Bullish",
        summary: `Bullish SMT Divergence: ${primarySymbol} swept a lower low (${roundPrice(pCurrLow)} < ${roundPrice(pPrevLow)}), while correlated ${peerData.instrument.display} held a higher low.`,
      };
    }
    if (pCurrHigh < pPrevHigh && cCurrHigh > cPrevHigh) {
      return {
        checkedWith: peerData.instrument.display,
        detected: true,
        direction: "Bearish",
        summary: `Bearish SMT Divergence: ${peerData.instrument.display} made a higher high while ${primarySymbol} failed to confirm.`,
      };
    }
    if (pCurrLow > pPrevLow && cCurrLow < cPrevLow) {
      return {
        checkedWith: peerData.instrument.display,
        detected: true,
        direction: "Bullish",
        summary: `Bullish SMT Divergence: ${peerData.instrument.display} swept a lower low while ${primarySymbol} held a higher low.`,
      };
    }

    return {
      checkedWith: peerData.instrument.display,
      detected: false,
      direction: "Neutral",
      summary: `No SMT Divergence detected against ${peerData.instrument.display} (swings are currently correlated).`,
    };
  } catch {
    return null;
  }
}

export function detectAdvancedIctConcepts(
  bars: OHLCVBar[],
  atrVal: number,
  swings: IctSwingPoint[],
  sweeps: IctLiquiditySweep[],
  displacements: IctDisplacementMove[],
  asianRange: { high: number; low: number } | null,
  smt: IctSmtDivergence | null
) {
  const recent6 = bars.slice(-6);
  const recentRanges = recent6.map((b) => b.high - b.low);
  const avgRange6 = recentRanges.reduce((a, b) => a + b, 0) / Math.max(1, recentRanges.length);
  const hasRecentSweep = sweeps.length > 0 && bars.length - 1 - sweeps[sweeps.length - 1].idx <= 8;
  const hasRecentDisp =
    displacements.length > 0 && bars.length - 1 - displacements[displacements.length - 1].idx <= 6;

  let amdPhase: "Accumulation" | "Manipulation" | "Distribution" | "Unclear" = "Unclear";
  let amdDetail = "Price is mid-swing without a clear Accumulation-Manipulation-Distribution signature.";
  if (hasRecentDisp && hasRecentSweep) {
    const d = displacements[displacements.length - 1];
    amdPhase = "Distribution";
    amdDetail = `Distribution leg underway (${d.direction} ${d.atrMultiple}x ATR displacement) immediately after a Manipulation sweep.`;
  } else if (hasRecentSweep) {
    const sw = sweeps[sweeps.length - 1];
    amdPhase = "Manipulation";
    amdDetail = `Manipulation sweep detected at ${sw.poolKind} (${sw.sweptLevel}); awaiting displacement confirmation for Distribution.`;
  } else if (atrVal > 0 && avgRange6 < atrVal * 0.85) {
    amdPhase = "Accumulation";
    amdDetail = "Compressed range (<0.85x ATR average bar) indicates Accumulation prior to expansion.";
  }

  // Judas Swing: sweep of Asian High/Low
  let judasSwing = "No clear Asian-range Judas Swing detected.";
  const asianSweep = sweeps.find((s) => s.poolKind === "ASIAN_H" || s.poolKind === "ASIAN_L");
  if (asianSweep && asianRange) {
    judasSwing = `${asianSweep.direction === "bullish" ? "Bullish" : "Bearish"} Judas Swing: swept ${asianSweep.poolKind} (${asianSweep.sweptLevel}) and snapped back inside Asian range (${asianRange.low}–${asianRange.high}).`;
  }

  // Inducement: internal swing low/high swept while external extreme remains intact
  let inducement = "No isolated internal inducement sweep confirmed.";
  if (swings.length >= 4) {
    const recentInternalSweep = sweeps.find((s) => s.poolKind === "SSL" || s.poolKind === "BSL");
    if (recentInternalSweep) {
      inducement = `Internal ${recentInternalSweep.poolKind} at ${recentInternalSweep.sweptLevel} acted as Inducement (${recentInternalSweep.date}) before reversal.`;
    }
  }

  // Turtle Soup: sweep of 20-bar high/low with close back inside
  let turtleSoup = "No 20-bar Turtle Soup reversal pattern active.";
  if (bars.length >= 24) {
    const look20 = bars.slice(-23, -3);
    const hi20 = Math.max(...look20.map((b) => b.high));
    const lo20 = Math.min(...look20.map((b) => b.low));
    const last3 = bars.slice(-3);
    if (last3.some((b) => b.low < lo20 && b.close > lo20)) {
      turtleSoup = `Bullish Turtle Soup: wicked below 20-bar low (${roundPrice(lo20)}) and closed back inside the range.`;
    } else if (last3.some((b) => b.high > hi20 && b.close < hi20)) {
      turtleSoup = `Bearish Turtle Soup: wicked above 20-bar high (${roundPrice(hi20)}) and closed back inside the range.`;
    }
  }

  return {
    amdPhase,
    amdDetail,
    judasSwing,
    inducement,
    turtleSoup,
    smtDivergence: smt,
  };
}

// --- 8. Instrument Specs & Position Sizing Calculator ---

export function getInstrumentSpecs(instrument: NormalizedInstrument, entryPrice: number): InstrumentSpecs {
  if (instrument.assetClass === "forex") {
    const isJpy = instrument.display.includes("JPY");
    return {
      assetClass: "forex",
      contractSize: 100_000, // 1 standard lot = 100k units
      pipSize: isJpy ? 0.01 : 0.0001,
      unitLabel: "lots (100k base)",
      estimatedSpreadBps: 1.5,
      commissionPerRoundTurnPct: 0.007,
    };
  }
  if (instrument.assetClass === "commodity") {
    const isGold = instrument.display === "XAUUSD";
    const isOil = instrument.display === "USOIL" || instrument.display === "UKOIL";
    const isGas = instrument.display === "NGAS";
    return {
      assetClass: "commodity",
      contractSize: isGold ? 100 : isOil ? 1000 : isGas ? 10000 : 5000,
      pipSize: isGold ? 0.1 : isGas ? 0.001 : 0.01,
      unitLabel: isGold ? "lots (100 oz)" : isOil ? "lots (1k bbl)" : "lots",
      estimatedSpreadBps: 3.0,
      commissionPerRoundTurnPct: 0.01,
    };
  }
  if (instrument.assetClass === "index") {
    const isDxy = instrument.display === "DXY" || instrument.display === "VIX";
    return {
      assetClass: "index",
      contractSize: 1,
      pipSize: isDxy ? 0.01 : 1,
      unitLabel: "contracts (CFD)",
      estimatedSpreadBps: 1.8,
      commissionPerRoundTurnPct: 0.01,
    };
  }
  if (instrument.assetClass === "bond") {
    return {
      assetClass: "bond",
      contractSize: 1,
      pipSize: entryPrice >= 20 ? 0.01 : 0.001,
      unitLabel: "contracts / shares",
      estimatedSpreadBps: 2.0,
      commissionPerRoundTurnPct: 0.01,
    };
  }
  if (instrument.assetClass === "crypto") {
    const base = instrument.display.split("-")[0] || "UNITS";
    return {
      assetClass: "crypto",
      contractSize: 1,
      pipSize: entryPrice >= 1000 ? 1 : entryPrice >= 10 ? 0.01 : 0.0001,
      unitLabel: base,
      estimatedSpreadBps: 4.0,
      commissionPerRoundTurnPct: 0.1,
    };
  }
  // equity
  return {
    assetClass: "equity",
    contractSize: 1,
    pipSize: 0.01,
    unitLabel: "shares/contracts",
    estimatedSpreadBps: 2.0,
    commissionPerRoundTurnPct: 0.02,
  };
}

export function calculatePositionSize(params: {
  instrument: NormalizedInstrument;
  accountBalance: number;
  accountCurrency?: string;
  riskPct: number;
  entryPrice: number;
  stopLossPrice: number;
}): PositionSizingResult | null {
  const balance = Number(params.accountBalance);
  const riskPct = Number(params.riskPct);
  const entry = Number(params.entryPrice);
  const sl = Number(params.stopLossPrice);
  if (!Number.isFinite(balance) || balance <= 0 || !Number.isFinite(riskPct) || riskPct <= 0) {
    return null;
  }
  const stopDistance = Math.abs(entry - sl);
  if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(sl) || stopDistance <= 0) {
    return null;
  }

  const specs = getInstrumentSpecs(params.instrument, entry);
  const riskUsd = Number(((balance * riskPct) / 100).toFixed(2));
  const stopDistancePct = Number(((stopDistance / entry) * 100).toFixed(3));
  const stopDistancePipsOrPoints = Number((stopDistance / specs.pipSize).toFixed(1));

  // Total units of underlying price exposure = riskUsd / stopDistance
  const rawUnits = riskUsd / stopDistance;
  const isJpy = params.instrument.display.includes("JPY");

  // Approximate USD conversion for JPY quote pairs when accountCurrency is USD
  const quoteCorrection =
    params.instrument.assetClass === "forex" && isJpy && entry > 20 ? entry : 1;
  const correctedUnits = rawUnits * quoteCorrection;

  let recommendedQuantity: number;
  let recommendedLotsOrUnitsText: string;
  let notionalUsd: number;

  if (params.instrument.assetClass === "forex" || params.instrument.assetClass === "commodity") {
    const rawLots = correctedUnits / specs.contractSize;
    recommendedQuantity = Math.max(0.01, Math.floor(rawLots * 100 + 1e-9) / 100);
    const minLotNote =
      rawLots < 0.01
        ? ` — min 0.01 lot exceeds ${riskPct}% on $${balance.toFixed(2)} (use cent/nano account or tighten SL)`
        : "";
    recommendedLotsOrUnitsText = `${recommendedQuantity.toFixed(2)} ${specs.unitLabel} (${Math.round(recommendedQuantity * specs.contractSize).toLocaleString()} units)${minLotNote}`;
    notionalUsd = (recommendedQuantity * specs.contractSize * entry) / quoteCorrection;
  } else if (params.instrument.assetClass === "crypto") {
    recommendedQuantity =
      rawUnits >= 10
        ? Number(rawUnits.toFixed(2))
        : rawUnits >= 0.1
          ? Number(rawUnits.toFixed(4))
          : Number(rawUnits.toFixed(6));
    recommendedLotsOrUnitsText = `${recommendedQuantity} ${specs.unitLabel} (~$${(recommendedQuantity * entry).toFixed(2)} notional)`;
    notionalUsd = recommendedQuantity * entry;
  } else {
    recommendedQuantity =
      rawUnits >= 1
        ? Math.floor(rawUnits)
        : Math.max(0.01, Number(rawUnits.toFixed(3)));
    recommendedLotsOrUnitsText =
      rawUnits >= 1
        ? `${recommendedQuantity} ${specs.unitLabel}`
        : `${recommendedQuantity} fractional ${specs.unitLabel}`;
    notionalUsd = recommendedQuantity * entry;
  }

  const estimatedSpreadCostUsd = Number(((notionalUsd * specs.estimatedSpreadBps) / 10000).toFixed(2));
  const estimatedCommissionUsd = Number(
    ((notionalUsd * specs.commissionPerRoundTurnPct) / 100).toFixed(2)
  );
  const totalEstimatedCostUsd = Number((estimatedSpreadCostUsd + estimatedCommissionUsd).toFixed(2));

  return {
    accountBalance: Number(balance.toFixed(2)),
    accountCurrency: (params.accountCurrency || "USD").toUpperCase(),
    riskPct: Number(riskPct.toFixed(2)),
    riskUsd,
    entryPrice: roundPrice(entry),
    stopLossPrice: roundPrice(sl),
    stopDistance: roundPrice(stopDistance),
    stopDistancePct,
    stopDistancePipsOrPoints,
    recommendedQuantity,
    recommendedLotsOrUnitsText,
    estimatedSpreadCostUsd,
    estimatedCommissionUsd,
    totalEstimatedCostUsd,
    netRiskAfterCostsUsd: Number((riskUsd + totalEstimatedCostUsd).toFixed(2)),
    specs,
  };
}

// --- 9. Automated 12-Category Chart Drawing Generator ---

export function generateIctDrawings(params: {
  timeframe: Timeframe;
  bars: OHLCVBar[];
  quant: ConfluenceReport;
  swings: IctSwingPoint[];
  events: IctStructureEvent[];
  pools: IctLiquidityPool[];
  sweeps: IctLiquiditySweep[];
  fvgs: IctFvgZone[];
  ifvgs: IctFvgZone[];
  orderBlocks: IctInstitutionalBlock[];
  breakerBlocks: IctInstitutionalBlock[];
  displacements: IctDisplacementMove[];
  premiumDiscount: IctAnalysisReport["premiumDiscount"];
  sessions: IctAnalysisReport["sessions"];
  setup: IctTradeSetup;
  smc?: SmcAnalysisOutput;
}): IctDrawing[] {
  const drawings: IctDrawing[] = [];
  const {
    timeframe,
    bars,
    quant,
    events,
    pools,
    sweeps,
    fvgs,
    ifvgs,
    orderBlocks,
    breakerBlocks,
    displacements,
    premiumDiscount,
    sessions,
    setup,
    smc,
  } = params;
  const startTime = bars[Math.max(0, bars.length - 60)]?.time ?? bars[0].time;
  const endTime = bars[bars.length - 1].time;

  // 1. Support & Resistance (Existing Strategy / Structural Pivots)
  drawings.push({
    id: "sr_high",
    category: "support_resistance",
    methodology: "EXISTING",
    shape: "line",
    label: `Swing Resistance ${quant.structure.recentSwingHigh}`,
    price: quant.structure.recentSwingHigh,
    direction: "bearish",
    reason: "Most recent structural pivot high acting as overhead resistance.",
    plainEnglishHelp: "Recent price ceiling where sellers previously pushed price down.",
    editable: true,
    confidence: 78,
    timeframe,
    color: "#f43f5e",
    lineStyle: "dashed",
  });
  drawings.push({
    id: "sr_low",
    category: "support_resistance",
    methodology: "EXISTING",
    shape: "line",
    label: `Swing Support ${quant.structure.recentSwingLow}`,
    price: quant.structure.recentSwingLow,
    direction: "bullish",
    reason: "Most recent structural pivot low acting as structural support.",
    plainEnglishHelp: "Recent price floor where buyers previously stepped in.",
    editable: true,
    confidence: 78,
    timeframe,
    color: "#10b981",
    lineStyle: "dashed",
  });

  // 2. Liquidity Pools (BSL, SSL, EQH, EQL - Shared ICT + SMC)
  for (const p of pools.filter((x) => ["BSL", "SSL", "EQH", "EQL"].includes(x.kind)).slice(0, 4)) {
    drawings.push({
      id: `liq_${p.id}`,
      category: "liquidity_pool",
      methodology: p.kind === "EQH" || p.kind === "EQL" ? "SHARED" : "ICT",
      shape: "line",
      label: `${p.kind} (${p.scope}) ${p.price}${p.swept ? " [Swept]" : ""}`,
      price: p.price,
      direction: p.side === "buy_side" ? "bearish" : "bullish",
      reason: p.reason,
      plainEnglishHelp:
        p.side === "buy_side"
          ? "Cluster of buy stops above highs — price often spikes here before reversing or breaking out."
          : "Cluster of sell stops below lows — price often sweeps here to collect liquidity.",
      editable: true,
      confidence: p.confidence,
      timeframe,
      color: p.side === "buy_side" ? "#fb923c" : "#38bdf8",
      lineStyle: "dotted",
    });
  }

  // 3. Order Blocks & Breaker Blocks (Shared ICT + SMC)
  for (const ob of [...orderBlocks.slice(-3), ...breakerBlocks.slice(-2)]) {
    drawings.push({
      id: ob.id,
      category: "order_block",
      methodology: ob.kind === "Breaker Block" ? "ICT" : "SHARED",
      shape: "zone",
      label: `${ob.direction === "bullish" ? "Bull" : "Bear"} ${ob.kind === "Breaker Block" ? "Breaker" : "OB"}`,
      priceLow: ob.low,
      priceHigh: ob.high,
      startTime: ob.time,
      endTime,
      direction: ob.direction,
      reason: ob.reason,
      plainEnglishHelp:
        ob.direction === "bullish"
          ? "Institutional buying footprint; price frequently bounces when returning into this zone."
          : "Institutional selling footprint; price frequently faces resistance on rallies into this zone.",
      editable: true,
      confidence: ob.confidence,
      timeframe,
      color: ob.direction === "bullish" ? "#10b981" : "#f43f5e",
    });
  }

  // 3B. SMC Supply & Demand Zones + Inducement
  if (smc) {
    for (const dz of smc.demandZones.slice(-2)) {
      drawings.push({
        id: dz.id,
        category: "supply_demand",
        methodology: "SMC",
        shape: "zone",
        label: `SMC Demand (${dz.low}–${dz.high})`,
        priceLow: dz.low,
        priceHigh: dz.high,
        startTime: dz.time,
        endTime,
        direction: "bullish",
        reason: dz.reason,
        plainEnglishHelp: dz.plainEnglish,
        editable: true,
        confidence: dz.confidence,
        timeframe,
        color: "#22c55e",
      });
    }
    for (const sz of smc.supplyZones.slice(-2)) {
      drawings.push({
        id: sz.id,
        category: "supply_demand",
        methodology: "SMC",
        shape: "zone",
        label: `SMC Supply (${sz.low}–${sz.high})`,
        priceLow: sz.low,
        priceHigh: sz.high,
        startTime: sz.time,
        endTime,
        direction: "bearish",
        reason: sz.reason,
        plainEnglishHelp: sz.plainEnglish,
        editable: true,
        confidence: sz.confidence,
        timeframe,
        color: "#e11d48",
      });
    }
    if (smc.inducementLevel) {
      drawings.push({
        id: smc.inducementLevel.id,
        category: "liquidity_pool",
        methodology: "SMC",
        shape: "line",
        label: `IDM ${smc.inducementLevel.price}${smc.inducementLevel.swept ? " [Swept]" : ""}`,
        price: smc.inducementLevel.price,
        direction: smc.inducementLevel.side === "sell_side" ? "bullish" : "bearish",
        reason: smc.inducementLevel.reason,
        plainEnglishHelp:
          "Trap swing level inside the range — Smart Money often sweeps this level before hitting the real Demand/Supply zone.",
        editable: true,
        confidence: 78,
        timeframe,
        color: "#f59e0b",
        lineStyle: "dotted",
      });
    }
  }

  // 4. Fair Value Gaps & IFVG (Shared ICT + SMC)
  for (const fvg of [...fvgs.slice(0, 3), ...ifvgs.slice(0, 1)]) {
    drawings.push({
      id: fvg.id,
      category: "fvg",
      methodology: fvg.kind === "IFVG" ? "ICT" : "SHARED",
      shape: "zone",
      label: `${fvg.direction === "bullish" ? "Bull" : "Bear"} ${fvg.kind}`,
      priceLow: fvg.low,
      priceHigh: fvg.high,
      startTime: fvg.startTime,
      endTime,
      direction: fvg.direction,
      reason: fvg.reason,
      plainEnglishHelp:
        "3-candle price imbalance gap left behind by fast institutional buying/selling that often gets rebalanced.",
      editable: true,
      confidence: fvg.confidence,
      timeframe,
      color: fvg.direction === "bullish" ? "#0ea5e9" : "#a855f7",
    });
  }

  // 5. PDH & PDL
  if (quant.institutional.pdh !== null) {
    drawings.push({
      id: "pdh_line",
      category: "pdh_pdl",
      shape: "line",
      label: `PDH ${quant.institutional.pdh}`,
      price: quant.institutional.pdh,
      direction: "neutral",
      reason: "Previous Day High external buy-side liquidity magnet.",
      confidence: 90,
      timeframe,
      color: "#0284c7",
      lineStyle: "dashed",
    });
  }
  if (quant.institutional.pdl !== null) {
    drawings.push({
      id: "pdl_line",
      category: "pdh_pdl",
      shape: "line",
      label: `PDL ${quant.institutional.pdl}`,
      price: quant.institutional.pdl,
      direction: "neutral",
      reason: "Previous Day Low external sell-side liquidity magnet.",
      confidence: 90,
      timeframe,
      color: "#0284c7",
      lineStyle: "dashed",
    });
  }

  // 6. PWH & PWL
  if (quant.institutional.pwh !== null) {
    drawings.push({
      id: "pwh_line",
      category: "pwh_pwl",
      shape: "line",
      label: `PWH ${quant.institutional.pwh}`,
      price: quant.institutional.pwh,
      direction: "neutral",
      reason: "Previous Week High major HTF liquidity objective.",
      confidence: 92,
      timeframe,
      color: "#6366f1",
      lineStyle: "dashed",
    });
  }
  if (quant.institutional.pwl !== null) {
    drawings.push({
      id: "pwl_line",
      category: "pwh_pwl",
      shape: "line",
      label: `PWL ${quant.institutional.pwl}`,
      price: quant.institutional.pwl,
      direction: "neutral",
      reason: "Previous Week Low major HTF liquidity objective.",
      confidence: 92,
      timeframe,
      color: "#6366f1",
      lineStyle: "dashed",
    });
  }

  // 7. Fibonacci Retracement Levels (OTE 0.618, 0.705, 0.786)
  for (const fib of premiumDiscount.fibLevels.filter((f) =>
    ["38.2%", "61.8%", "70.5%", "78.6%"].includes(f.ratio)
  )) {
    drawings.push({
      id: `fib_${fib.ratio}`,
      category: "fibonacci",
      shape: "line",
      label: fib.label,
      price: fib.price,
      direction: "neutral",
      reason: `Dealing-range Fibonacci ${fib.ratio} level (${fib.price}).`,
      confidence: 80,
      timeframe,
      color: fib.ratio === "70.5%" ? "#eab308" : "#94a3b8",
      lineStyle: "dotted",
    });
  }

  // 8. Premium & Discount Zones + Equilibrium 50%
  drawings.push({
    id: "eq_50_line",
    category: "premium_discount",
    shape: "line",
    label: `EQ 50% (${premiumDiscount.equilibrium50})`,
    price: premiumDiscount.equilibrium50,
    direction: "neutral",
    reason: `Dealing Range Equilibrium separating Premium (> ${premiumDiscount.equilibrium50}) from Discount (< ${premiumDiscount.equilibrium50}).`,
    confidence: 88,
    timeframe,
    color: "#f59e0b",
    lineStyle: "solid",
  });
  drawings.push({
    id: "premium_zone",
    category: "premium_discount",
    shape: "zone",
    label: "Premium Zone (50%–100%)",
    priceLow: premiumDiscount.equilibrium50,
    priceHigh: premiumDiscount.dealingRangeHigh,
    startTime,
    endTime,
    direction: "bearish",
    reason: "Upper 50% of dealing range — institutional distribution / short-favored pricing.",
    confidence: 85,
    timeframe,
    color: "#f43f5e",
  });
  drawings.push({
    id: "discount_zone",
    category: "premium_discount",
    shape: "zone",
    label: "Discount Zone (0%–50%)",
    priceLow: premiumDiscount.dealingRangeLow,
    priceHigh: premiumDiscount.equilibrium50,
    startTime,
    endTime,
    direction: "bullish",
    reason: "Lower 50% of dealing range — institutional accumulation / long-favored pricing.",
    confidence: 85,
    timeframe,
    color: "#10b981",
  });

  // 9. Entry Zone
  if (setup.action !== "NO TRADE" && setup.entryZone.triggerPrice !== null) {
    drawings.push({
      id: "entry_zone_box",
      category: "entry_zone",
      shape: "zone",
      label: `${setup.action} Entry Zone`,
      priceLow: setup.entryZone.low,
      priceHigh: setup.entryZone.high,
      startTime: bars[Math.max(0, bars.length - 18)].time,
      endTime,
      direction: setup.action === "BUY" ? "bullish" : "bearish",
      reason: `Confluence entry zone (${setup.entryZone.low}–${setup.entryZone.high}) for ${setup.setupType}.`,
      confidence: setup.confidenceScore,
      timeframe,
      color: setup.action === "BUY" ? "#10b981" : "#f43f5e",
    });
  }

  // 10. Stop Loss & Take Profit Levels
  if (setup.action !== "NO TRADE") {
    if (setup.stopLoss !== null) {
      drawings.push({
        id: "sl_line",
        category: "sl_tp",
        shape: "line",
        label: `SL ${setup.stopLoss}`,
        price: setup.stopLoss,
        direction: "bearish",
        reason: `Setup invalidation Stop Loss at ${setup.stopLoss}.`,
        confidence: setup.confidenceScore,
        timeframe,
        color: "#ef4444",
        lineStyle: "solid",
      });
    }
    if (setup.takeProfit1 !== null) {
      drawings.push({
        id: "tp1_line",
        category: "sl_tp",
        shape: "line",
        label: `TP1 ${setup.takeProfit1}`,
        price: setup.takeProfit1,
        direction: "bullish",
        reason: `Primary liquidity target TP1 at ${setup.takeProfit1}.`,
        confidence: setup.confidenceScore,
        timeframe,
        color: "#22c55e",
        lineStyle: "solid",
      });
    }
    if (setup.takeProfit2 !== null) {
      drawings.push({
        id: "tp2_line",
        category: "sl_tp",
        shape: "line",
        label: `TP2 ${setup.takeProfit2}`,
        price: setup.takeProfit2,
        direction: "bullish",
        reason: `Extended liquidity objective TP2 at ${setup.takeProfit2}.`,
        confidence: Math.max(50, setup.confidenceScore - 8),
        timeframe,
        color: "#16a34a",
        lineStyle: "dashed",
      });
    }
    if (setup.takeProfit3 !== null) {
      drawings.push({
        id: "tp3_line",
        category: "sl_tp",
        shape: "line",
        label: `TP3 ${setup.takeProfit3}`,
        price: setup.takeProfit3,
        direction: "bullish",
        reason: `Full external liquidity objective TP3 at ${setup.takeProfit3}.`,
        confidence: Math.max(45, setup.confidenceScore - 14),
        timeframe,
        color: "#15803d",
        lineStyle: "dotted",
      });
    }
  }

  // 11. Structure Markers (BOS, MSS, CHOCH, Sweeps, Displacement + SMC Internal/External)
  for (const ev of events.slice(-4)) {
    drawings.push({
      id: `ev_${ev.idx}`,
      category: "structure_events",
      methodology: ev.kind === "MSS" ? "ICT" : "SHARED",
      shape: "marker",
      label: `${ev.kind} ${ev.direction === "bullish" ? "↑" : "↓"}`,
      price: ev.closePrice,
      startTime: ev.time,
      direction: ev.direction,
      reason: ev.reason,
      plainEnglishHelp:
        ev.kind === "BOS"
          ? "Break of Structure — price continued and broke past the previous trend swing."
          : "Market shift — price reversed and broke an opposite swing level.",
      editable: true,
      confidence: ev.confidence,
      timeframe,
      color: ev.direction === "bullish" ? "#10b981" : "#f43f5e",
    });
  }
  if (smc) {
    for (const br of smc.structureBreaks.slice(-3)) {
      if (!events.some((e) => e.idx === br.idx && e.kind === br.kind)) {
        drawings.push({
          id: `smc_br_${br.scope}_${br.idx}`,
          category: "structure_events",
          methodology: "SMC",
          shape: "marker",
          label: `${br.scope === "internal" ? "Int " : "Ext "}${br.kind}`,
          price: br.closePrice,
          startTime: br.time,
          direction: br.direction,
          reason: br.reason,
          plainEnglishHelp: br.plainEnglish,
          editable: true,
          confidence: 80,
          timeframe,
          color: br.direction === "bullish" ? "#22c55e" : "#fb7185",
        });
      }
    }
  }
  for (const sw of sweeps.slice(-3)) {
    drawings.push({
      id: `sw_${sw.idx}`,
      category: "structure_events",
      methodology: "ICT",
      shape: "marker",
      label: `Sweep ${sw.poolKind}`,
      price: sw.wickExtreme,
      startTime: sw.time,
      direction: sw.direction,
      reason: sw.reason,
      plainEnglishHelp: "Wick spiked past stops and snapped back — potential stop-hunt reversal.",
      editable: true,
      confidence: sw.confidence,
      timeframe,
      color: "#f59e0b",
    });
  }
  for (const d of displacements.slice(-2)) {
    drawings.push({
      id: `disp_${d.idx}`,
      category: "structure_events",
      methodology: "ICT",
      shape: "marker",
      label: `Disp ${d.atrMultiple}x`,
      price: d.direction === "bullish" ? d.high : d.low,
      startTime: d.time,
      direction: d.direction,
      reason: d.reason,
      plainEnglishHelp: "Fast energetic candle showing strong institutional order flow.",
      editable: true,
      confidence: 80,
      timeframe,
      color: "#38bdf8",
    });
  }

  // 12. Trading Session Bands
  for (const w of sessions.windows) {
    drawings.push({
      id: `sess_${w.session}_${w.startTime}`,
      category: "sessions",
      methodology: "ICT",
      shape: "session_band",
      label: `${w.session} (${w.low}–${w.high})`,
      priceLow: w.low,
      priceHigh: w.high,
      startTime: w.startTime,
      endTime: w.endTime,
      direction: "neutral",
      reason: `${w.session} window range (${w.low}–${w.high}).`,
      plainEnglishHelp: "High-activity institutional session window.",
      editable: true,
      confidence: 90,
      timeframe,
      color: w.session.includes("Kill Zone") ? "#6366f1" : "#64748b",
    });
  }

  return drawings.map((d) => ({
    methodology: d.methodology ?? (["pdh_pdl", "pwh_pwl", "fibonacci", "premium_discount"].includes(d.category) ? "ICT" : "SHARED"),
    editable: d.editable ?? true,
    ...d,
  }));
}

// --- 10. Pure Bar-Level ICT Analysis (used by both Live API & Unit Tests) ---

export function classifyEvidenceLifecycle(params: {
  bars: OHLCVBar[];
  events: IctStructureEvent[];
  sweeps: IctLiquiditySweep[];
  fvgs: IctFvgZone[];
  ifvgs: IctFvgZone[];
  orderBlocks: IctInstitutionalBlock[];
  breakerBlocks: IctInstitutionalBlock[];
}): EvidenceLifecycleSummary {
  const { bars, events, sweeps, fvgs, ifvgs, orderBlocks, breakerBlocks } = params;
  const lastBarIdx = Math.max(0, bars.length - 1);
  const timeToIdx = new Map<number, number>();
  bars.forEach((b, idx) => timeToIdx.set(b.time, idx));

  const computeBarsAgo = (eventTime: number, explicitIdx?: number) => {
    if (typeof explicitIdx === "number" && Number.isFinite(explicitIdx)) {
      return Math.max(0, lastBarIdx - explicitIdx);
    }
    const found = timeToIdx.get(eventTime);
    if (found !== undefined) return Math.max(0, lastBarIdx - found);
    return 999;
  };

  const evidenceEntries: EvidenceLifecycleEntry[] = [];
  for (const ev of events) {
    const barsAgo = computeBarsAgo(ev.time, ev.idx);
    evidenceEntries.push({
      id: `struct_${ev.idx}_${ev.kind}`,
      category: "structure",
      label: `${ev.direction === "bullish" ? "Bullish" : "Bearish"} ${ev.kind} @ ${ev.brokenPrice}`,
      direction: ev.direction,
      detail: ev.reason,
      timestamp: new Date(ev.time).toISOString(),
      barsAgo,
      status: barsAgo <= 3 ? "newly_detected" : barsAgo <= 24 ? "currently_active" : "historical",
    });
  }
  for (const sw of sweeps) {
    const barsAgo = computeBarsAgo(sw.time, sw.idx);
    evidenceEntries.push({
      id: `sweep_${sw.idx}_${sw.poolKind}`,
      category: "liquidity_sweep",
      label: `${sw.direction === "bullish" ? "Bullish" : "Bearish"} ${sw.poolKind} Sweep @ ${sw.sweptLevel}`,
      direction: sw.direction,
      detail: sw.reason,
      timestamp: new Date(sw.time).toISOString(),
      barsAgo,
      status: barsAgo <= 3 ? "newly_detected" : barsAgo <= 24 ? "currently_active" : "historical",
    });
  }
  for (const fvg of fvgs) {
    const barsAgo = computeBarsAgo(fvg.startTime);
    evidenceEntries.push({
      id: fvg.id,
      category: "fvg",
      label: `${fvg.direction === "bullish" ? "Bullish" : "Bearish"} ${fvg.kind} (${fvg.low}–${fvg.high})`,
      direction: fvg.direction,
      detail: fvg.reason,
      timestamp: new Date(fvg.startTime).toISOString(),
      barsAgo,
      status:
        fvg.mitigated || fvg.inverted
          ? "mitigated"
          : barsAgo <= 3
            ? "newly_detected"
            : barsAgo <= 28
              ? "currently_active"
              : "historical",
    });
  }
  for (const ifvg of ifvgs) {
    const barsAgo = computeBarsAgo(ifvg.startTime);
    evidenceEntries.push({
      id: ifvg.id,
      category: "fvg",
      label: `${ifvg.direction === "bullish" ? "Bullish" : "Bearish"} IFVG (${ifvg.low}–${ifvg.high})`,
      direction: ifvg.direction,
      detail: ifvg.reason,
      timestamp: new Date(ifvg.startTime).toISOString(),
      barsAgo,
      status: "mitigated",
    });
  }
  for (const ob of orderBlocks) {
    const barsAgo = computeBarsAgo(ob.time);
    evidenceEntries.push({
      id: ob.id,
      category: "order_block",
      label: `${ob.direction === "bullish" ? "Bullish" : "Bearish"} OB (${ob.low}–${ob.high})`,
      direction: ob.direction,
      detail: ob.reason,
      timestamp: new Date(ob.time).toISOString(),
      barsAgo,
      status: ob.mitigated
        ? "mitigated"
        : barsAgo <= 3
          ? "newly_detected"
          : barsAgo <= 28
            ? "currently_active"
            : "historical",
    });
  }
  for (const brk of breakerBlocks) {
    const barsAgo = computeBarsAgo(brk.time);
    evidenceEntries.push({
      id: brk.id,
      category: "breaker_block",
      label: `${brk.direction === "bullish" ? "Bullish" : "Bearish"} Breaker (${brk.low}–${brk.high})`,
      direction: brk.direction,
      detail: brk.reason,
      timestamp: new Date(brk.time).toISOString(),
      barsAgo,
      status: brk.mitigated
        ? "mitigated"
        : barsAgo <= 3
          ? "newly_detected"
          : barsAgo <= 28
            ? "currently_active"
            : "historical",
    });
  }

  return {
    newlyDetected: evidenceEntries
      .filter((e) => e.status === "newly_detected")
      .sort((a, b) => a.barsAgo - b.barsAgo),
    currentlyActive: evidenceEntries
      .filter((e) => e.status === "currently_active")
      .sort((a, b) => a.barsAgo - b.barsAgo),
    historical: evidenceEntries
      .filter((e) => e.status === "historical")
      .sort((a, b) => a.barsAgo - b.barsAgo)
      .slice(0, 12),
    mitigatedOrInvalidated: evidenceEntries
      .filter((e) => e.status === "mitigated")
      .sort((a, b) => a.barsAgo - b.barsAgo)
      .slice(0, 12),
  };
}

export function analyzeIctOnBars(params: {
  instrument: NormalizedInstrument;
  timeframe: Timeframe;
  source: string;
  bars: OHLCVBar[];
  htfBars?: OHLCVBar[];
  htfTimeframe?: Timeframe;
  intermediateBars?: OHLCVBar[];
  intermediateTimeframe?: Timeframe;
  accountBalance?: number;
  riskPct?: number;
  accountCurrency?: string;
  smtDivergence?: IctSmtDivergence | null;
  analysisMode?: AnalysisMode;
  feedStatus?: MarketFeedStatus;
  microstructure?: LiveMicrostructureSnapshot;
  enforceLiveFreshness?: boolean;
  referenceNowMs?: number;
  minDirectionalConfidence?: number;
  minSetupQuality?: number;
}): IctAnalysisReport {
  const {
    instrument,
    timeframe,
    source,
    bars: rawInputBars,
    htfBars,
    htfTimeframe = timeframe === "1M" ? "1M" : timeframe === "1w" ? "1M" : timeframe === "1d" ? "1w" : "1d",
    intermediateBars,
    intermediateTimeframe,
    accountBalance = 10000,
    riskPct = 1.0,
    accountCurrency = "USD",
    smtDivergence = null,
    analysisMode = "ict_smc",
    feedStatus,
    microstructure,
    enforceLiveFreshness = false,
    referenceNowMs,
    minDirectionalConfidence,
    minSetupQuality,
  } = params;

  const dataQuality = validateMarketDataQuality({
    bars: rawInputBars,
    timeframe,
    htfBars,
    htfTimeframe,
    source,
    enforceLiveFreshness,
    referenceNowMs,
    incompleteAggregatedBars: feedStatus?.incompleteAggregatedBars ?? 0,
    missingCandleGaps: feedStatus?.missingCandleGaps ?? 0,
    priceSpikeAnomalies: feedStatus?.priceSpikeAnomalies ?? 0,
    sessionOpen: feedStatus?.sessionOpen ?? true,
    sessionNote: feedStatus?.sessionNote,
    crossProviderDivergent: feedStatus?.crossProviderCheck?.status === "divergent",
    crossProviderWarning:
      feedStatus?.crossProviderCheck && feedStatus.crossProviderCheck.status !== "aligned" && feedStatus.crossProviderCheck.status !== "unavailable"
        ? feedStatus.crossProviderCheck.note
        : undefined,
    declaredFreshness: feedStatus?.dataFreshness,
  });

  // Dedupe corrupt bars before structural calculations so indicators cannot produce NaN
  const cleanedBars = dedupeSortBars(rawInputBars);
  const bars = cleanedBars.length > 0 ? cleanedBars : rawInputBars;

  const quant = analyzeConfluence({
    symbol: instrument.display,
    timeframe,
    source,
    bars,
  });

  const atrArr = calcATR(bars, 14);
  const atr14 = atrArr[atrArr.length - 1] || (bars[bars.length - 1]?.close ?? 1) * 0.01;
  const lastBar = bars[bars.length - 1];
  const lastPrice = roundPrice(lastBar.close);

  // HTF & Intermediate MTF Bias
  let htfBias: IctBias = quant.quantBias;
  let htfTrend: string = quant.structure.trend;
  let htfZone: string = quant.structure.priceZone;
  let intermediateBias: IctBias | null = null;
  let intermediateTrend: string | null = null;
  let intermediateZone: string | null = null;
  let dailyBias: IctBias = quant.quantBias;
  let weeklyBias: IctBias = quant.quantBias;

  if (htfBars && htfBars.length >= 20) {
    const htfQuant = analyzeConfluence({
      symbol: instrument.display,
      timeframe: htfTimeframe,
      source,
      bars: htfBars,
    });
    htfBias = htfQuant.quantBias;
    htfTrend = htfQuant.structure.trend;
    htfZone = htfQuant.structure.priceZone;
  }

  if (intermediateBars && intermediateBars.length >= 20 && intermediateTimeframe) {
    const intQuant = analyzeConfluence({
      symbol: instrument.display,
      timeframe: intermediateTimeframe,
      source,
      bars: intermediateBars,
    });
    intermediateBias = intQuant.quantBias;
    intermediateTrend = intQuant.structure.trend;
    intermediateZone = intQuant.structure.priceZone;
  }

  // Estimate Daily & Weekly directional bias from daily/weekly ranges in available bars
  if (quant.institutional.pdh !== null && quant.institutional.pdl !== null) {
    const pdMid = (quant.institutional.pdh + quant.institutional.pdl) / 2;
    dailyBias =
      lastPrice > quant.institutional.pdh
        ? "Bullish"
        : lastPrice < quant.institutional.pdl
          ? "Bearish"
          : lastPrice >= pdMid && quant.quantBias !== "Bearish"
            ? "Bullish"
            : lastPrice < pdMid && quant.quantBias !== "Bullish"
              ? "Bearish"
              : htfBias;
  }
  if (quant.institutional.pwh !== null && quant.institutional.pwl !== null) {
    const pwMid = (quant.institutional.pwh + quant.institutional.pwl) / 2;
    weeklyBias =
      lastPrice > quant.institutional.pwh
        ? "Bullish"
        : lastPrice < quant.institutional.pwl
          ? "Bearish"
          : lastPrice >= pwMid
            ? "Bullish"
            : "Bearish";
  }

  const structure = detectMarketStructure(bars, atrArr);
  const sessions = detectTradingSessions(bars);
  const liquidity = detectLiquidityPools(
    bars,
    structure.swings,
    atr14,
    quant.institutional.pdh,
    quant.institutional.pdl,
    quant.institutional.pwh,
    quant.institutional.pwl,
    sessions.asianRange
  );
  const imbalances = detectImbalancesAndDisplacement(bars, atrArr);
  const institutionalZones = detectInstitutionalBlocks(bars, atrArr);

  const ltfDirection: IctBias =
    structure.trend.startsWith("Bullish")
      ? "Bullish"
      : structure.trend.startsWith("Bearish")
        ? "Bearish"
        : quant.quantBias;

  const premiumDiscount = detectPremiumDiscountAndOte(bars, structure.swings, ltfDirection);
  const advanced = detectAdvancedIctConcepts(
    bars,
    atr14,
    structure.swings,
    liquidity.sweeps,
    imbalances.displacements,
    sessions.asianRange,
    smtDivergence
  );

  // --- 12-Step Sequential ICT Setup Evaluation ---
  const supportingConcepts: string[] = [];
  const reasonsFor: string[] = [];
  const reasonsAgainst: string[] = [];

  const bullScoreParts: number[] = [];
  const bearScoreParts: number[] = [];

  if (htfBias === "Bullish") bullScoreParts.push(25);
  else if (htfBias === "Bearish") bearScoreParts.push(25);

  if (dailyBias === "Bullish") bullScoreParts.push(15);
  else if (dailyBias === "Bearish") bearScoreParts.push(15);

  // Classify structure, FVG, OB, Breaker & Sweep evidence strictly by bar age and mitigation lifecycle
  const lastBarIdx = Math.max(0, bars.length - 1);
  const timeToIdx = new Map<number, number>();
  bars.forEach((b, idx) => timeToIdx.set(b.time, idx));
  const computeBarsAgo = (eventTime: number, explicitIdx?: number) => {
    if (typeof explicitIdx === "number" && Number.isFinite(explicitIdx)) {
      return Math.max(0, lastBarIdx - explicitIdx);
    }
    const found = timeToIdx.get(eventTime);
    if (found !== undefined) return Math.max(0, lastBarIdx - found);
    return 999;
  };

  const evidenceLifecycle = classifyEvidenceLifecycle({
    bars,
    events: structure.events,
    sweeps: liquidity.sweeps,
    fvgs: imbalances.fvgs,
    ifvgs: imbalances.ifvgs,
    orderBlocks: institutionalZones.orderBlocks,
    breakerBlocks: institutionalZones.breakerBlocks,
  });

  if (structure.trend.startsWith("Bullish") || structure.events.slice(-1)[0]?.direction === "bullish") {
    bullScoreParts.push(20);
  } else if (structure.trend.startsWith("Bearish") || structure.events.slice(-1)[0]?.direction === "bearish") {
    bearScoreParts.push(20);
  }

  const latestSweep = liquidity.sweeps[liquidity.sweeps.length - 1];
  if (latestSweep?.direction === "bullish") bullScoreParts.push(18);
  else if (latestSweep?.direction === "bearish") bearScoreParts.push(18);

  const latestDisp = imbalances.displacements[imbalances.displacements.length - 1];
  if (latestDisp?.direction === "bullish") bullScoreParts.push(12);
  else if (latestDisp?.direction === "bearish") bearScoreParts.push(12);

  if (premiumDiscount.currentZone === "Discount") bullScoreParts.push(12);
  else if (premiumDiscount.currentZone === "Premium") bearScoreParts.push(12);

  const smcAnalysis = analyzeSmcOnBars(bars, timeframe);
  const existingBias: IctBias = quant.quantBias;

  const bullTotal = bullScoreParts.reduce((a, b) => a + b, 0);
  const bearTotal = bearScoreParts.reduce((a, b) => a + b, 0);

  let ictBias: IctBias = "Neutral";
  if (bullTotal >= 45 && bullTotal - bearTotal >= 18) ictBias = "Bullish";
  else if (bearTotal >= 45 && bearTotal - bullTotal >= 18) ictBias = "Bearish";

  const smcBias: IctBias = smcAnalysis.bias;
  const agreements: string[] = [];
  const disagreements: string[] = [];

  if (ictBias !== "Neutral" && ictBias === smcBias) {
    agreements.push(`ICT & SMC both identify ${ictBias} order flow (${smcAnalysis.externalTrend} external SMC + ${htfBias} HTF).`);
  } else if (ictBias !== "Neutral" && smcBias !== "Neutral" && ictBias !== smcBias) {
    disagreements.push(`ICT leans ${ictBias} (sweeps/HTF score ${Math.max(bullTotal, bearTotal)}), while SMC leans ${smcBias} (${smcAnalysis.externalTrend} ext / ${smcAnalysis.internalTrend} int).`);
  }

  if (existingBias !== "Neutral" && ictBias !== "Neutral") {
    if (existingBias === ictBias) {
      agreements.push(`Existing Quant Strategy confirms ${existingBias} (EMA/RSI/ADX confluence).`);
    } else {
      disagreements.push(`Existing Quant Strategy reads ${existingBias}, conflicting with ICT (${ictBias}).`);
    }
  }
  if (existingBias !== "Neutral" && smcBias !== "Neutral" && existingBias !== smcBias) {
    disagreements.push(`Existing Quant Strategy reads ${existingBias}, conflicting with SMC (${smcBias}).`);
  }

  if (smcAnalysis.riskWarnings.length > 0) {
    disagreements.push(...smcAnalysis.riskWarnings);
  }

  // Choose unified direction strictly based on selected analysisMode (never force trades when conflicting)
  let marketDirection: IctBias = "Neutral";
  let confidenceScore = Math.max(bullTotal, bearTotal);
  const methodologyConflictBlocked =
    (analysisMode === "ict_smc" &&
      ictBias !== "Neutral" &&
      smcBias !== "Neutral" &&
      ictBias !== smcBias) ||
    (analysisMode === "all_combined" &&
      ((ictBias === "Bullish" && (smcBias === "Bearish" || existingBias === "Bearish")) ||
        (ictBias === "Bearish" && (smcBias === "Bullish" || existingBias === "Bullish"))));

  if (analysisMode === "ict_only") {
    marketDirection = ictBias;
    confidenceScore = Math.max(bullTotal, bearTotal);
  } else if (analysisMode === "smc_only") {
    marketDirection = smcBias;
    confidenceScore = smcAnalysis.confidence;
  } else if (analysisMode === "existing") {
    marketDirection = existingBias;
    const alignedPillars = [
      quant.pillarVotes.structure,
      quant.pillarVotes.trendStrength,
      quant.pillarVotes.momentum,
      quant.pillarVotes.volumeFlow,
    ].filter((v) => v === existingBias).length;
    const strongQuantTrend =
      quant.indicators.adx14.adx >= 18 &&
      alignedPillars >= 3 &&
      !quant.indicators.overextended;
    confidenceScore =
      existingBias === "Neutral"
        ? 42
        : htfBias === existingBias
          ? strongQuantTrend
            ? 84
            : 72
          : 58;
  } else if (analysisMode === "ict_smc") {
    if (methodologyConflictBlocked) {
      marketDirection = "Neutral";
      confidenceScore = 38;
    } else if (ictBias === smcBias && ictBias !== "Neutral") {
      marketDirection = ictBias;
      confidenceScore = Math.min(94, Math.round((Math.max(bullTotal, bearTotal) + smcAnalysis.confidence) / 2 + 8));
    } else {
      marketDirection = ictBias !== "Neutral" ? ictBias : smcBias;
      confidenceScore = Math.max(40, Math.round((Math.max(bullTotal, bearTotal) + smcAnalysis.confidence) / 2) - 8);
    }
  } else {
    // all_combined
    const votes = [ictBias, smcBias, existingBias];
    const bVotes = votes.filter((v) => v === "Bullish").length;
    const sVotes = votes.filter((v) => v === "Bearish").length;
    if (methodologyConflictBlocked && bVotes < 2 && sVotes < 2) {
      marketDirection = "Neutral";
      confidenceScore = 36;
    } else if (bVotes >= 2 && sVotes === 0) {
      marketDirection = "Bullish";
      confidenceScore = Math.min(95, Math.round((Math.max(bullTotal, smcAnalysis.confidence) + (bVotes === 3 ? 14 : 6))));
    } else if (sVotes >= 2 && bVotes === 0) {
      marketDirection = "Bearish";
      confidenceScore = Math.min(95, Math.round((Math.max(bearTotal, smcAnalysis.confidence) + (sVotes === 3 ? 14 : 6))));
    } else {
      marketDirection = "Neutral";
      confidenceScore = 44;
    }
  }

  let action: IctTradeAction = "NO TRADE";
  let setupType =
    methodologyConflictBlocked
      ? `Methodologies Disagree (${disagreements[0] || "Stand Aside"})`
      : "No High-Probability Setup (Wait for Structure / POI Alignment)";
  let entryLow = lastPrice;
  let entryHigh = lastPrice;
  let triggerPrice: number | null = null;
  let stopLoss: number | null = null;
  let tp1: number | null = null;
  let tp2: number | null = null;
  let tp3: number | null = null;
  let riskRewardRatio: number | null = null;
  let keyInvalidation: number | null = null;
  const entryConfirmations: string[] = [];

  if (methodologyConflictBlocked) {
    reasonsAgainst.push(...disagreements);
  }

  const isRecentActive = (timeVal: number) => computeBarsAgo(timeVal) <= 28;
  const recentSweepValid = Boolean(latestSweep && computeBarsAgo(latestSweep.time, latestSweep.idx) <= 24);
  const recentDispValid = Boolean(latestDisp && computeBarsAgo(latestDisp.time, latestDisp.idx) <= 20);
  const MIN_TARGET_R = 1.5;
  const minTpStep = Math.max(
    atr14 * 0.15,
    instrument.assetClass === "forex" ? (instrument.display.includes("JPY") ? 0.02 : 0.0005) : 0.0002
  );

  if (marketDirection === "Bullish") {
    const bullFvg =
      imbalances.fvgs.find((f) => f.direction === "bullish" && !f.mitigated && isRecentActive(f.startTime) && f.high <= lastPrice * 1.01) ??
      imbalances.fvgs.find((f) => f.direction === "bullish" && !f.mitigated && f.high <= lastPrice * 1.01);
    const bullOb =
      institutionalZones.orderBlocks.find(
        (o) => o.direction === "bullish" && !o.mitigated && isRecentActive(o.time) && o.high <= lastPrice * 1.01
      ) ??
      institutionalZones.orderBlocks.find(
        (o) => o.direction === "bullish" && !o.mitigated && o.high <= lastPrice * 1.01
      );
    const bullBrk =
      institutionalZones.breakerBlocks.find(
        (o) => o.direction === "bullish" && !o.mitigated && isRecentActive(o.time) && o.high <= lastPrice * 1.01
      );
    const bullDemand = smcAnalysis.demandZones.find((d) => d.fresh && d.high <= lastPrice * 1.015);

    if (analysisMode === "smc_only" && bullDemand) {
      entryLow = Math.min(bullDemand.low, bullDemand.high);
      entryHigh = Math.max(bullDemand.low, bullDemand.high);
      triggerPrice = bullDemand.high;
      supportingConcepts.push("SMC Fresh Demand Zone");
      reasonsFor.push(bullDemand.reason);
    } else if (bullFvg) {
      const fvgAge = computeBarsAgo(bullFvg.startTime);
      entryLow = Math.min(bullFvg.low, bullFvg.high);
      entryHigh = Math.max(bullFvg.low, bullFvg.high);
      triggerPrice = bullFvg.midpoint;
      supportingConcepts.push(fvgAge <= 3 ? "Newly Detected Bullish FVG" : "Active Unmitigated Bullish FVG");
      reasonsFor.push(
        `${fvgAge <= 3 ? "Newly detected" : "Currently active"} unmitigated Bullish FVG (${entryLow}–${entryHigh}, ${fvgAge} bars ago) provides institutional imbalance support.`
      );
    } else if (bullOb) {
      const obAge = computeBarsAgo(bullOb.time);
      entryLow = Math.min(bullOb.low, bullOb.high);
      entryHigh = Math.max(bullOb.low, bullOb.high);
      triggerPrice = bullOb.high;
      supportingConcepts.push(obAge <= 3 ? "Newly Detected Bullish Order Block" : "Active Bullish Order Block");
      reasonsFor.push(
        `${obAge <= 3 ? "Newly detected" : "Currently active"} unmitigated Bullish Order Block (${entryLow}–${entryHigh}, ${obAge} bars ago).`
      );
    } else if (bullBrk) {
      entryLow = Math.min(bullBrk.low, bullBrk.high);
      entryHigh = Math.max(bullBrk.low, bullBrk.high);
      triggerPrice = bullBrk.high;
      supportingConcepts.push("Bullish Breaker Block");
      reasonsFor.push(`Currently active Bullish Breaker Block zone at ${entryLow}–${entryHigh}.`);
    } else if (premiumDiscount.inOteZone) {
      entryLow = Math.min(premiumDiscount.oteLow, premiumDiscount.oteHigh);
      entryHigh = Math.max(premiumDiscount.oteLow, premiumDiscount.oteHigh);
      triggerPrice = premiumDiscount.oteSweetSpot705;
      supportingConcepts.push("OTE (61.8%–78.6% Discount)");
      reasonsFor.push(`Price is inside Discount OTE golden pocket (${entryLow}–${entryHigh}).`);
    }

    if (recentSweepValid && latestSweep?.direction === "bullish") {
      supportingConcepts.push(`${latestSweep.poolKind} Liquidity Sweep`);
      reasonsFor.push(latestSweep.reason);
    }
    if (recentDispValid && latestDisp?.direction === "bullish") {
      supportingConcepts.push(`Bullish Displacement (${latestDisp.atrMultiple}x ATR)`);
      reasonsFor.push(latestDisp.reason);
    }
    if (htfBias === "Bullish") {
      supportingConcepts.push(`HTF (${htfTimeframe.toUpperCase()}) Bullish Alignment`);
      reasonsFor.push(`Higher-timeframe (${htfTimeframe.toUpperCase()}) structure supports upside continuation.`);
    } else {
      reasonsAgainst.push(`Higher-timeframe (${htfTimeframe.toUpperCase()}) is ${htfBias}, reducing HTF tailwind.`);
    }
    if (premiumDiscount.currentZone === "Premium") {
      reasonsAgainst.push(`Price is currently in Premium (> ${premiumDiscount.equilibrium50}); chasing highs raises pullback risk.`);
    }

    if (triggerPrice !== null && triggerPrice > 0) {
      // Stop behind the nearest structure that actually invalidates the idea, clamped so risk stays
      // inside 0.6–1.5 ATR. Picking the further of the two levels produced 4–7 ATR stops that no
      // scalp-scale target can pay for.
      const zoneStop = entryLow - atr14 * 0.45;
      const swingStop = quant.structure.recentSwingLow - atr14 * 0.2;
      const tightestStop = triggerPrice - atr14 * 0.6;
      const widestStop = triggerPrice - atr14 * 1.5;
      const candidateSl = roundPrice(Math.min(Math.max(Math.max(zoneStop, swingStop), widestStop), tightestStop));
      const slDist = Math.max(atr14 * 0.6, triggerPrice - candidateSl, minTpStep);
      stopLoss = candidateSl;
      keyInvalidation = stopLoss;

      // Use genuine structural / liquidity target without artificial 2.0R overrides
      const fibExt127 = roundPrice(
        premiumDiscount.dealingRangeHigh +
          0.272 * Math.max(1e-9, premiumDiscount.dealingRangeHigh - premiumDiscount.dealingRangeLow)
      );
      const structuralTp1 =
        liquidity.nearestBsl?.price && liquidity.nearestBsl.price > entryHigh
          ? liquidity.nearestBsl.price
          : quant.institutional.pwh && quant.institutional.pwh > entryHigh
            ? quant.institutional.pwh
            : fibExt127 > entryHigh
              ? fibExt127
              : roundPrice(Math.max(triggerPrice + slDist * 2.0, entryHigh + minTpStep * 2));

      // A target closer than 1.5R is not worth the risk; extend to a measured 2R when the nearest
      // liquidity pool sits inside the trade.
      const minRewardDistance = slDist * MIN_TARGET_R;
      const payableTp1 =
        structuralTp1 - triggerPrice >= minRewardDistance
          ? structuralTp1
          : roundPrice(triggerPrice + slDist * 2.0);
      tp1 = roundPrice(Math.max(payableTp1, entryHigh + minTpStep));
      const tpStep = Math.max(slDist * 0.85, minTpStep);
      tp2 = roundPrice(Math.max(tp1 + tpStep, quant.institutional.pwh ?? tp1 + tpStep));
      tp3 = roundPrice(Math.max(tp2 + tpStep, tp2 + minTpStep));
      riskRewardRatio = Number(((tp1 - triggerPrice) / Math.max(1e-9, triggerPrice - stopLoss)).toFixed(2));
    } else {
      reasonsAgainst.push("No clean unmitigated Bullish FVG, Order Block, or OTE entry pocket detected nearby.");
    }
  } else if (marketDirection === "Bearish") {
    const bearFvg =
      imbalances.fvgs.find((f) => f.direction === "bearish" && !f.mitigated && isRecentActive(f.startTime) && f.low >= lastPrice * 0.99) ??
      imbalances.fvgs.find((f) => f.direction === "bearish" && !f.mitigated && f.low >= lastPrice * 0.99);
    const bearOb =
      institutionalZones.orderBlocks.find(
        (o) => o.direction === "bearish" && !o.mitigated && isRecentActive(o.time) && o.low >= lastPrice * 0.99
      ) ??
      institutionalZones.orderBlocks.find(
        (o) => o.direction === "bearish" && !o.mitigated && o.low >= lastPrice * 0.99
      );
    const bearBrk =
      institutionalZones.breakerBlocks.find(
        (o) => o.direction === "bearish" && !o.mitigated && isRecentActive(o.time) && o.low >= lastPrice * 0.99
      );
    const bearSupply = smcAnalysis.supplyZones.find((s) => s.fresh && s.low >= lastPrice * 0.985);

    if (analysisMode === "smc_only" && bearSupply) {
      entryLow = Math.min(bearSupply.low, bearSupply.high);
      entryHigh = Math.max(bearSupply.low, bearSupply.high);
      triggerPrice = bearSupply.low;
      supportingConcepts.push("SMC Fresh Supply Zone");
      reasonsFor.push(bearSupply.reason);
    } else if (bearFvg) {
      const fvgAge = computeBarsAgo(bearFvg.startTime);
      entryLow = Math.min(bearFvg.low, bearFvg.high);
      entryHigh = Math.max(bearFvg.low, bearFvg.high);
      triggerPrice = bearFvg.midpoint;
      supportingConcepts.push(fvgAge <= 3 ? "Newly Detected Bearish FVG" : "Active Unmitigated Bearish FVG");
      reasonsFor.push(
        `${fvgAge <= 3 ? "Newly detected" : "Currently active"} unmitigated Bearish FVG (${entryLow}–${entryHigh}, ${fvgAge} bars ago) provides institutional supply.`
      );
    } else if (bearOb) {
      const obAge = computeBarsAgo(bearOb.time);
      entryLow = Math.min(bearOb.low, bearOb.high);
      entryHigh = Math.max(bearOb.low, bearOb.high);
      triggerPrice = bearOb.low;
      supportingConcepts.push(obAge <= 3 ? "Newly Detected Bearish Order Block" : "Active Bearish Order Block");
      reasonsFor.push(
        `${obAge <= 3 ? "Newly detected" : "Currently active"} unmitigated Bearish Order Block (${entryLow}–${entryHigh}, ${obAge} bars ago).`
      );
    } else if (bearBrk) {
      entryLow = Math.min(bearBrk.low, bearBrk.high);
      entryHigh = Math.max(bearBrk.low, bearBrk.high);
      triggerPrice = bearBrk.low;
      supportingConcepts.push("Bearish Breaker Block");
      reasonsFor.push(`Currently active Bearish Breaker Block zone at ${entryLow}–${entryHigh}.`);
    } else if (premiumDiscount.inOteZone) {
      entryLow = Math.min(premiumDiscount.oteLow, premiumDiscount.oteHigh);
      entryHigh = Math.max(premiumDiscount.oteLow, premiumDiscount.oteHigh);
      triggerPrice = premiumDiscount.oteSweetSpot705;
      supportingConcepts.push("OTE (61.8%–78.6% Premium)");
      reasonsFor.push(`Price is inside Premium OTE short zone (${entryLow}–${entryHigh}).`);
    }

    if (recentSweepValid && latestSweep?.direction === "bearish") {
      supportingConcepts.push(`${latestSweep.poolKind} Liquidity Sweep`);
      reasonsFor.push(latestSweep.reason);
    }
    if (recentDispValid && latestDisp?.direction === "bearish") {
      supportingConcepts.push(`Bearish Displacement (${latestDisp.atrMultiple}x ATR)`);
      reasonsFor.push(latestDisp.reason);
    }
    if (htfBias === "Bearish") {
      supportingConcepts.push(`HTF (${htfTimeframe.toUpperCase()}) Bearish Alignment`);
      reasonsFor.push(`Higher-timeframe (${htfTimeframe.toUpperCase()}) structure supports downside continuation.`);
    } else {
      reasonsAgainst.push(`Higher-timeframe (${htfTimeframe.toUpperCase()}) is ${htfBias}, reducing HTF alignment.`);
    }
    if (premiumDiscount.currentZone === "Discount") {
      reasonsAgainst.push(`Price is currently in Discount (< ${premiumDiscount.equilibrium50}); shorting lows raises squeeze risk.`);
    }

    if (triggerPrice !== null && triggerPrice > 0) {
      // Mirrors the bullish clamp: nearest invalidating structure, risk held to 0.6–1.5 ATR.
      const zoneStop = entryHigh + atr14 * 0.45;
      const swingStop = quant.structure.recentSwingHigh + atr14 * 0.2;
      const tightestStop = triggerPrice + atr14 * 0.6;
      const widestStop = triggerPrice + atr14 * 1.5;
      const candidateSl = roundPrice(Math.max(Math.min(Math.min(zoneStop, swingStop), widestStop), tightestStop));
      const slDist = Math.max(atr14 * 0.6, candidateSl - triggerPrice, minTpStep);
      stopLoss = candidateSl;
      keyInvalidation = stopLoss;

      const fibExtNeg = roundPrice(
        Math.max(
          0.0001,
          premiumDiscount.dealingRangeLow -
            0.272 * Math.max(1e-9, premiumDiscount.dealingRangeHigh - premiumDiscount.dealingRangeLow)
        )
      );
      const structuralTp1 =
        liquidity.nearestSsl?.price && liquidity.nearestSsl.price < entryLow
          ? liquidity.nearestSsl.price
          : quant.institutional.pwl && quant.institutional.pwl < entryLow
            ? quant.institutional.pwl
            : fibExtNeg < entryLow
              ? fibExtNeg
              : roundPrice(Math.max(0.0001, Math.min(triggerPrice - slDist * 2.0, entryLow - minTpStep * 2)));

      const minRewardDistance = slDist * MIN_TARGET_R;
      const payableTp1 =
        triggerPrice - structuralTp1 >= minRewardDistance
          ? structuralTp1
          : roundPrice(triggerPrice - slDist * 2.0);
      tp1 = roundPrice(Math.max(0.0001, Math.min(payableTp1, entryLow - minTpStep)));
      const tpStep = Math.max(slDist * 0.85, minTpStep);
      const candTp2 = roundPrice(Math.max(0.0001, Math.min(tp1 - tpStep, quant.institutional.pwl ?? tp1 - tpStep)));
      tp2 = candTp2 < tp1 ? candTp2 : null;
      if (tp2 !== null) {
        const candTp3 = roundPrice(Math.max(0.0001, Math.min(tp2 - tpStep, tp2 - minTpStep)));
        tp3 = candTp3 < tp2 ? candTp3 : null;
      } else {
        tp3 = null;
      }
      riskRewardRatio = Number(((triggerPrice - tp1) / Math.max(1e-9, stopLoss - triggerPrice)).toFixed(2));
    } else {
      reasonsAgainst.push("No clean unmitigated Bearish FVG, Order Block, or OTE supply pocket detected nearby.");
    }
  } else {
    confidenceScore = Math.min(48, Math.max(bullTotal, bearTotal));
    reasonsAgainst.push(
      "Mixed or range-bound structure: higher-timeframe bias, BOS/MSS, and liquidity sweep are not decisively aligned.",
      "Patience preserves capital — wait for an external liquidity sweep followed by displacement + FVG."
    );
  }

  const specsForTargets = getInstrumentSpecs(instrument, lastPrice);
  let setupCategory: SetupCategory = "directional_trend";
  let tacticalDirectionBias: IctBias = marketDirection;
  let tacticalScoreOverride: number | null = null;

  // Evaluate dealing zone independently for BOTH current spot price AND proposed entry zone
  let dealingZone = calculateDealingZone({
    swingHigh: premiumDiscount.dealingRangeHigh,
    swingLow: premiumDiscount.dealingRangeLow,
    currentPrice: lastPrice,
    directionBias: marketDirection,
    proposedEntryLow: triggerPrice !== null ? entryLow : null,
    proposedEntryHigh: triggerPrice !== null ? entryHigh : null,
    proposedTriggerPrice: triggerPrice,
  });

  // Short-Term Trade Profit Mode (20-50 pips / asset-calibrated scalp or range mean-reversion):
  // Scans even when macro directional bias is Neutral/Range-Bound (unless ICT/SMC explicitly conflict).
  if (
    marketDirection === "Neutral" &&
    triggerPrice === null &&
    !methodologyConflictBlocked &&
    dataQuality.isTradableData &&
    dealingZone.rangeValid
  ) {
    const eqMid = dealingZone.equilibrium;
    const minPipDist =
      instrument.assetClass === "crypto"
        ? Math.max(specsForTargets.pipSize * 20, lastPrice * 0.0038)
        : specsForTargets.pipSize * 20;
    const idealMaxPipDist =
      instrument.assetClass === "crypto"
        ? Math.max(minPipDist * 2.2, lastPrice * 0.015)
        : specsForTargets.pipSize * (instrument.assetClass === "commodity" || instrument.assetClass === "index" ? 60 : 50);

    const stochK = quant.indicators.stochRsi?.k ?? 50;
    const rsiVal = quant.indicators.rsi14 ?? 50;
    const recentInternalBull =
      imbalances.fvgs.find((f) => f.direction === "bullish" && !f.mitigated && f.high <= eqMid) ??
      institutionalZones.orderBlocks.find((o) => o.direction === "bullish" && !o.mitigated && o.high <= eqMid);
    const recentInternalBear =
      imbalances.fvgs.find((f) => f.direction === "bearish" && !f.mitigated && f.low >= eqMid) ??
      institutionalZones.orderBlocks.find((o) => o.direction === "bearish" && !o.mitigated && o.low >= eqMid);

    const hasBullSweep = recentSweepValid && latestSweep?.direction === "bullish";
    const hasBearSweep = recentSweepValid && latestSweep?.direction === "bearish";
    const bullMeanRevSignals =
      (lastPrice <= eqMid ? 1 : 0) +
      (recentInternalBull ? 1 : 0) +
      (hasBullSweep ? 1 : 0) +
      (stochK <= 28 || rsiVal <= 43 || quant.quantBias === "Bullish" ? 1 : 0);
    const bearMeanRevSignals =
      (lastPrice >= eqMid ? 1 : 0) +
      (recentInternalBear ? 1 : 0) +
      (hasBearSweep ? 1 : 0) +
      (stochK >= 72 || rsiVal >= 57 || quant.quantBias === "Bearish" ? 1 : 0);

    const candidateTacticalSide: "BUY" | "SELL" | null =
      bullMeanRevSignals >= 2 && bullMeanRevSignals > bearMeanRevSignals
        ? "BUY"
        : bearMeanRevSignals >= 2 && bearMeanRevSignals > bullMeanRevSignals
          ? "SELL"
          : null;

    if (candidateTacticalSide === "BUY") {
      const eL = recentInternalBull ? Math.min(recentInternalBull.low, recentInternalBull.high) : roundPrice(lastPrice - atr14 * 0.18);
      const eH = recentInternalBull ? Math.max(recentInternalBull.low, recentInternalBull.high) : roundPrice(lastPrice + atr14 * 0.08);
      const trig = roundPrice((eL + eH) / 2);
      const slDist = Math.max(atr14 * 0.55, minPipDist * 0.55, minTpStep);
      const candSl = roundPrice(Math.min(eL - atr14 * 0.3, trig - slDist));
      const roomTarget = Math.max(
        trig + Math.max(minPipDist * 1.3, (trig - candSl) * 1.65),
        liquidity.nearestBsl?.price && liquidity.nearestBsl.price > trig
          ? Math.min(liquidity.nearestBsl.price, trig + idealMaxPipDist)
          : eqMid > trig
            ? Math.min(eqMid, trig + idealMaxPipDist)
            : trig + minPipDist * 1.35
      );
      const candTp1 = roundPrice(Math.max(roomTarget, eH + minTpStep, trig + (trig - candSl) * 1.6));
      if (candTp1 - trig >= minPipDist * 0.95 && candSl < eL) {
        setupCategory = "short_term_profit";
        tacticalDirectionBias = "Bullish";
        entryLow = eL;
        entryHigh = eH;
        triggerPrice = trig;
        stopLoss = candSl;
        keyInvalidation = candSl;
        tp1 = candTp1;
        const stepTp = Math.max(minPipDist * 0.65, atr14 * 0.6, minTpStep);
        tp2 = roundPrice(tp1 + stepTp);
        tp3 = roundPrice(tp2 + stepTp);
        riskRewardRatio = Number(((tp1 - trig) / Math.max(1e-9, trig - candSl)).toFixed(2));
        tacticalScoreOverride = Math.min(86, Math.max(74, 62 + bullMeanRevSignals * 7));
        supportingConcepts.push("Short-Term Profit (20–50p Range Long)");
        reasonsFor.push(
          `Neutral/range tactical BUY in Discount: ${recentInternalBull ? "Unmitigated Bullish POI" : "StochRSI/Range support"} targeting ${Number(((tp1 - trig) / specsForTargets.pipSize).toFixed(1))} pips/pts.`
        );
      }
    } else if (candidateTacticalSide === "SELL") {
      const eL = recentInternalBear ? Math.min(recentInternalBear.low, recentInternalBear.high) : roundPrice(lastPrice - atr14 * 0.08);
      const eH = recentInternalBear ? Math.max(recentInternalBear.low, recentInternalBear.high) : roundPrice(lastPrice + atr14 * 0.18);
      const trig = roundPrice((eL + eH) / 2);
      const slDist = Math.max(atr14 * 0.55, minPipDist * 0.55, minTpStep);
      const candSl = roundPrice(Math.max(eH + atr14 * 0.3, trig + slDist));
      const desiredDrop = Math.max(minPipDist * 1.3, (candSl - trig) * 1.65);
      const roomTarget =
        liquidity.nearestSsl?.price && liquidity.nearestSsl.price < trig
          ? Math.max(liquidity.nearestSsl.price, trig - idealMaxPipDist)
          : eqMid < trig
            ? Math.max(eqMid, trig - idealMaxPipDist)
            : trig - desiredDrop;
      const candTp1 = roundPrice(Math.max(0.0001, Math.min(roomTarget, eL - minTpStep, trig - (candSl - trig) * 1.6)));
      if (trig - candTp1 >= minPipDist * 0.95 && candSl > eH) {
        setupCategory = "short_term_profit";
        tacticalDirectionBias = "Bearish";
        entryLow = eL;
        entryHigh = eH;
        triggerPrice = trig;
        stopLoss = candSl;
        keyInvalidation = candSl;
        tp1 = candTp1;
        const stepTp = Math.max(minPipDist * 0.65, atr14 * 0.6, minTpStep);
        const cTp2 = roundPrice(Math.max(0.0001, tp1 - stepTp));
        tp2 = cTp2 < tp1 ? cTp2 : null;
        if (tp2 !== null) {
          const cTp3 = roundPrice(Math.max(0.0001, tp2 - stepTp));
          tp3 = cTp3 < tp2 ? cTp3 : null;
        }
        riskRewardRatio = Number(((trig - tp1) / Math.max(1e-9, candSl - trig)).toFixed(2));
        tacticalScoreOverride = Math.min(86, Math.max(74, 62 + bearMeanRevSignals * 7));
        supportingConcepts.push("Short-Term Profit (20–50p Range Short)");
        reasonsFor.push(
          `Neutral/range tactical SELL in Premium: ${recentInternalBear ? "Unmitigated Bearish POI" : "StochRSI/Range resistance"} targeting ${Number(((trig - tp1) / specsForTargets.pipSize).toFixed(1))} pips/pts.`
        );
      }
    }

    if (setupCategory === "short_term_profit" && triggerPrice !== null) {
      dealingZone = calculateDealingZone({
        swingHigh: premiumDiscount.dealingRangeHigh,
        swingLow: premiumDiscount.dealingRangeLow,
        currentPrice: lastPrice,
        directionBias: tacticalDirectionBias,
        proposedEntryLow: entryLow,
        proposedEntryHigh: entryHigh,
        proposedTriggerPrice: triggerPrice,
      });
    }
  }

  premiumDiscount.currentPriceLocation = dealingZone.currentPriceLocation;
  premiumDiscount.proposedZoneLocation = dealingZone.proposedZoneLocation;
  premiumDiscount.rangeValid = dealingZone.rangeValid;

  const shortTermProfit = evaluateShortTermProfitTarget({
    symbol: instrument.display,
    assetClass: instrument.assetClass,
    pipSize: specsForTargets.pipSize,
    entryPrice: triggerPrice,
    takeProfit1: tp1,
    atr14,
    timeframe,
    setupCategory,
    neutralMarketAllowed: marketDirection === "Neutral",
  });

  if (
    setupCategory === "directional_trend" &&
    shortTermProfit.withinShortTermBand &&
    (timeframe === "1m" || timeframe === "3m" || timeframe === "5m" || timeframe === "15m")
  ) {
    supportingConcepts.push(`Short-Term Target (${shortTermProfit.targetBandLabel})`);
  }

  const hasStructureEvidence =
    structure.events.some((ev) => computeBarsAgo(ev.time, ev.idx) <= 45) ||
    (smcAnalysis.structureBreaks?.length ?? 0) > 0 ||
    (setupCategory === "short_term_profit" && (recentSweepValid || structure.swings.length >= 2));
  const hasFvgOrZoneEvidence =
    supportingConcepts.some((c) => /FVG|Order Block|Breaker|Demand Zone|Supply Zone|OTE|Short-Term Profit/i.test(c));
  const hasLiquidityEvidence =
    Boolean(recentSweepValid && latestSweep) || Boolean(liquidity.nearestBsl) || Boolean(liquidity.nearestSsl);

  const proposedDir: "BUY" | "SELL" | "NO TRADE" =
    tacticalDirectionBias === "Bullish" && triggerPrice !== null
      ? "BUY"
      : tacticalDirectionBias === "Bearish" && triggerPrice !== null
        ? "SELL"
        : "NO TRADE";

  const targetDirKey = tacticalDirectionBias === "Bearish" ? "Bearish" : tacticalDirectionBias === "Bullish" ? "Bullish" : null;
  const directionalFactors: ScoreFactorContribution[] = [
    {
      id: "htf_bias",
      label: setupCategory === "short_term_profit" ? "HTF / Range Neutrality Check" : `HTF (${htfTimeframe.toUpperCase()}) Bias`,
      points:
        targetDirKey && htfBias === targetDirKey
          ? 25
          : setupCategory === "short_term_profit" && htfBias === "Neutral"
            ? 20
            : 0,
      maxPoints: 25,
      passed: Boolean(
        (targetDirKey && htfBias === targetDirKey) ||
          (setupCategory === "short_term_profit" && htfBias === "Neutral")
      ),
      detail: `${htfTimeframe.toUpperCase()}: ${htfBias}${setupCategory === "short_term_profit" ? " (Range Scalp Allowed)" : ""}`,
    },
    {
      id: "daily_bias",
      label: "Daily / Session Context",
      points: targetDirKey && dailyBias === targetDirKey ? 15 : setupCategory === "short_term_profit" ? 10 : 0,
      maxPoints: 15,
      passed: Boolean((targetDirKey && dailyBias === targetDirKey) || setupCategory === "short_term_profit"),
      detail: `Daily ${dailyBias} / Weekly ${weeklyBias}`,
    },
    {
      id: "ltf_structure",
      label: "Market Structure (BOS/MSS/CHOCH)",
      points:
        targetDirKey &&
        (structure.trend.startsWith(targetDirKey) ||
          structure.events.slice(-1)[0]?.direction === (targetDirKey === "Bullish" ? "bullish" : "bearish") ||
          setupCategory === "short_term_profit")
          ? 20
          : 0,
      maxPoints: 20,
      passed: Boolean(
        targetDirKey &&
          (structure.trend.startsWith(targetDirKey) ||
            structure.events.slice(-1)[0]?.direction === (targetDirKey === "Bullish" ? "bullish" : "bearish") ||
            setupCategory === "short_term_profit")
      ),
      detail: structure.latestEvent,
    },
    {
      id: "liquidity_sweep",
      label: "Recent Liquidity Sweep",
      points:
        targetDirKey && recentSweepValid && latestSweep?.direction === (targetDirKey === "Bullish" ? "bullish" : "bearish")
          ? 18
          : hasLiquidityEvidence && setupCategory === "short_term_profit"
            ? 14
            : 0,
      maxPoints: 18,
      passed: Boolean(
        (targetDirKey && recentSweepValid && latestSweep?.direction === (targetDirKey === "Bullish" ? "bullish" : "bearish")) ||
          (hasLiquidityEvidence && setupCategory === "short_term_profit")
      ),
      detail: latestSweep ? latestSweep.reason : liquidity.nearestTarget || "No recent liquidity sweep",
    },
    {
      id: "displacement",
      label: "Displacement / Short-Term Momentum",
      points:
        targetDirKey && recentDispValid && latestDisp?.direction === (targetDirKey === "Bullish" ? "bullish" : "bearish")
          ? 12
          : setupCategory === "short_term_profit" && shortTermProfit.meetsMinShortTermProfit
            ? 12
            : 0,
      maxPoints: 12,
      passed: Boolean(
        (targetDirKey && recentDispValid && latestDisp?.direction === (targetDirKey === "Bullish" ? "bullish" : "bearish")) ||
          (setupCategory === "short_term_profit" && shortTermProfit.meetsMinShortTermProfit)
      ),
      detail:
        setupCategory === "short_term_profit"
          ? shortTermProfit.targetBandLabel
          : latestDisp
            ? latestDisp.reason
            : "No recent >=1.45x ATR displacement candle",
    },
    {
      id: "methodology_agreement",
      label: "ICT / SMC / Quant Consensus",
      points: methodologyConflictBlocked ? 0 : Math.max(setupCategory === "short_term_profit" ? 6 : 0, agreements.length * 5),
      maxPoints: 10,
      passed: !methodologyConflictBlocked && (agreements.length > 0 || setupCategory === "short_term_profit"),
      detail: methodologyConflictBlocked
        ? disagreements[0] || "Cross-methodology conflict"
        : agreements[0] || `ICT ${ictBias} · SMC ${smcBias} · Quant ${existingBias}`,
    },
  ];

  const effectiveDirectionalScore = tacticalScoreOverride ?? confidenceScore;

  const qualification = qualifyTradingAnalysis({
    directionBias: marketDirection,
    proposedDirection: proposedDir,
    directionalConfidence: effectiveDirectionalScore,
    directionalFactors,
    htfBias,
    timeframe,
    htfTimeframe,
    dataQuality,
    dealingZone,
    hasStructureEvidence,
    structureDescription: structure.latestEvent,
    hasFvgOrZoneEvidence,
    hasLiquidityEvidence,
    entryPrice: triggerPrice,
    entryLow: triggerPrice !== null ? entryLow : null,
    entryHigh: triggerPrice !== null ? entryHigh : null,
    stopLoss,
    takeProfit1: tp1,
    takeProfit2: tp2,
    takeProfit3: tp3,
    invalidationLevel: keyInvalidation,
    methodologyConflictBlocked,
    minDirectionalConfidence,
    minSetupQuality,
    setupCategory,
    shortTermProfit,
  });

  if (qualification.finalStatus === "QUALIFIED" && (proposedDir === "BUY" || proposedDir === "SELL")) {
    action = proposedDir;
    if (setupCategory === "short_term_profit") {
      setupType = `Short-Term Profit Scalp (${shortTermProfit.tp1DistancePips}p · Neutral/Range Target)`;
    } else {
      setupType =
        proposedDir === "BUY"
          ? supportingConcepts.some((c) => c.includes("FVG"))
            ? "ICT Liquidity Sweep / Discount FVG Continuation (80%+ Verified)"
            : supportingConcepts.some((c) => c.includes("Order Block"))
              ? "ICT Bullish Order Block + Structure Reversal (80%+ Verified)"
              : "ICT OTE Discount Long (80%+ Verified)"
          : supportingConcepts.some((c) => c.includes("FVG"))
            ? "ICT Liquidity Sweep / Premium FVG Short (80%+ Verified)"
            : supportingConcepts.some((c) => c.includes("Order Block"))
              ? "ICT Bearish Order Block Breakdown (80%+ Verified)"
              : "ICT OTE Premium Short (80%+ Verified)";
    }
    if (proposedDir === "BUY") {
      entryConfirmations.push(
        `Wait for LTF tap into ${entryLow}–${entryHigh}`,
        "Confirm lower-timeframe MSS/displacement candle close before entry",
        `Avoid entry if ${stopLoss} invalidates before fill`
      );
    } else {
      entryConfirmations.push(
        `Wait for rally into ${entryLow}–${entryHigh}`,
        "Confirm LTF bearish MSS/displacement close below recent micro low",
        `Cancel setup if price closes above ${stopLoss}`
      );
    }
  } else {
    action = "NO TRADE";
    if (qualification.finalStatus === "DATA_ERROR") {
      setupType = "DATA ERROR — Unreliable Market Data";
      reasonsAgainst.push(...qualification.dataQuality.errors);
    } else if (qualification.finalStatus === "INVALIDATED") {
      setupType = "INVALIDATED — Pre-Entry Invalidation Breached";
      reasonsAgainst.push(...qualification.institutionalGate.failedCriteria);
    } else if (!methodologyConflictBlocked) {
      setupType = "REJECTED — Fails Institutional Qualification Gate";
      const failures = qualification.institutionalGate.failedCriteria;
      if (failures.length > 0) {
        reasonsAgainst.push(
          `REJECTED (${qualification.finalStatus}): Directional ${qualification.directionalConfidence}/100 · Setup Quality ${qualification.setupQuality}/100 — ${failures.join("; ")}.`
        );
      }
    }
  }

  if (reasonsAgainst.length === 0) {
    reasonsAgainst.push(
      "Always respect news/CPI/FOMC event volatility and verify spread widening during session rollovers."
    );
  }

  const positionSizing =
    action !== "NO TRADE" && triggerPrice !== null && stopLoss !== null
      ? calculatePositionSize({
          instrument,
          accountBalance,
          accountCurrency,
          riskPct,
          entryPrice: triggerPrice,
          stopLossPrice: stopLoss,
        })
      : null;

  // Determine trade horizon: prioritize short-term 10–30m (5m/15m) & 1–4h (15m/1h, 4h upper normal limit).
  // Flag setups expected to take > 4 hours explicitly as "Long-Term Setup".
  let horizonCategory: SetupHorizonCategory = "no_trade";
  let estimatedDuration = "No Active Trade — Stand Aside";
  let isLongTermSetup = false;
  let longTermExplanation: string | undefined;

  if (action !== "NO TRADE") {
    if (timeframe === "1m") {
      horizonCategory = "scalp_10_30m";
      estimatedDuration = "3–12 minutes (micro scalp)";
    } else if (timeframe === "3m") {
      horizonCategory = "scalp_10_30m";
      estimatedDuration = "5–20 minutes (short-term scalp)";
    } else if (timeframe === "5m") {
      horizonCategory = "scalp_10_30m";
      estimatedDuration = "10–30 minutes (short-term scalp)";
    } else if (timeframe === "15m") {
      horizonCategory = "scalp_10_30m";
      estimatedDuration = "15–45 minutes (up to 1.5 hours max)";
    } else if (timeframe === "30m") {
      horizonCategory = "intraday_1_4h";
      estimatedDuration = "30 minutes – 2.5 hours";
    } else if (timeframe === "1h") {
      horizonCategory = "intraday_1_4h";
      estimatedDuration = "1–4 hours max";
    } else if (timeframe === "4h") {
      const distAtr = tp1 !== null && triggerPrice !== null && atr14 > 0
        ? Math.abs(tp1 - triggerPrice) / atr14
        : 2.0;
      if (distAtr <= 2.3) {
        horizonCategory = "intraday_1_4h";
        estimatedDuration = "2–4 hours (upper limit for normal setup)";
      } else {
        horizonCategory = "long_term_gt_4h";
        isLongTermSetup = true;
        estimatedDuration = "Long-Term Setup · 6–16 hours";
        longTermExplanation =
          "4H target expansion exceeds a standard 4-hour intraday window; expect multi-session holding (6–16 hours) toward TP2/TP3 unless partial profits are booked at TP1.";
      }
    } else {
      horizonCategory = "long_term_gt_4h";
      isLongTermSetup = true;
      estimatedDuration =
        timeframe === "1d"
          ? "Long-Term Setup · 1–5 days"
          : timeframe === "1w"
            ? "Long-Term Setup · 1–3 weeks"
            : "Long-Term Setup · 2–6 weeks";
      longTermExplanation = `Analyzed on ${timeframe.toUpperCase()} swing structure, which requires more than 4 hours to reach external liquidity targets TP1–TP3.`;
    }
  }

  const setup: IctTradeSetup = {
    instrument: instrument.display,
    action,
    marketDirection,
    higherTimeframeBias: htfBias,
    setupType: isLongTermSetup && action !== "NO TRADE" ? `Long-Term Setup · ${setupType}` : setupType,
    entryZone: { low: roundPrice(entryLow), high: roundPrice(entryHigh), triggerPrice },
    entryConfirmationConditions:
      entryConfirmations.length > 0
        ? entryConfirmations
        : [
            "FIRM NO TRADE: Do NOT enter this setup (fails 80–100% institutional gate). If you choose to trade anyway, it is strictly at your own risk.",
          ],
    stopLoss,
    takeProfit1: tp1,
    takeProfit2: tp2,
    takeProfit3: tp3,
    riskRewardRatio,
    estimatedDuration,
    horizonCategory,
    isLongTermSetup,
    longTermExplanation,
    positionSizing,
    keyInvalidationLevel: keyInvalidation,
    supportingConcepts:
      supportingConcepts.length > 0 ? supportingConcepts : ["No clean ICT setup confluence"],
    reasonsFor:
      reasonsFor.length > 0
        ? reasonsFor
        : [`Quant bias: ${quant.quantBias}, Structure: ${structure.trend}, Zone: ${premiumDiscount.currentZone}.`],
    reasonsAgainst,
    confidenceScore: qualification.directionalConfidence,
    directionalConfidence: qualification.directionalConfidence,
    setupQuality: qualification.setupQuality,
    setupCategory,
    shortTermProfit,
    scoreFactors: qualification.scoreFactors,
    institutionalGate: qualification.institutionalGate,
    dataQuality: qualification.dataQuality,
    dealingZone: qualification.dealingZone,
    finalStatus: qualification.finalStatus,
    publicationEligibility: qualification.publicationEligibility,
    timeframe,
    timestamp: new Date().toISOString(),
  };

  // Build explicit 12-Step Sequence (Module 4)
  const sequenceSteps: IctSequentialStep[] = [
    {
      step: 1,
      title: "Determine Higher-Timeframe Direction",
      status: htfBias === "Bullish" ? "bullish" : htfBias === "Bearish" ? "bearish" : "neutral",
      finding: `${htfTimeframe.toUpperCase()} HTF bias is ${htfBias}.`,
    },
    {
      step: 2,
      title: "Daily & Weekly Market Bias",
      status: dailyBias === "Bullish" ? "bullish" : dailyBias === "Bearish" ? "bearish" : "neutral",
      finding: `Daily Bias: ${dailyBias} | Weekly Bias: ${weeklyBias} (PDH ${quant.institutional.pdh ?? "—"} / PDL ${quant.institutional.pdl ?? "—"}).`,
    },
    {
      step: 3,
      title: "Significant Swing Highs & Lows",
      status: structure.trend.startsWith("Bullish") ? "bullish" : structure.trend.startsWith("Bearish") ? "bearish" : "neutral",
      finding: `${structure.trend} — Swing High ${quant.structure.recentSwingHigh}, Swing Low ${quant.structure.recentSwingLow}.`,
    },
    {
      step: 4,
      title: "External & Internal Liquidity",
      status: liquidity.pools.length > 0 ? "neutral" : "absent",
      finding: `${liquidity.pools.filter((p) => p.scope === "external").length} external & ${liquidity.pools.filter((p) => p.scope === "internal").length} internal pools mapped.`,
    },
    {
      step: 5,
      title: "Potential Liquidity Targets",
      status: marketDirection === "Bullish" ? "bullish" : marketDirection === "Bearish" ? "bearish" : "neutral",
      finding: liquidity.nearestTarget,
    },
    {
      step: 6,
      title: "Check for Liquidity Sweeps",
      status: latestSweep ? latestSweep.direction : "absent",
      finding: latestSweep ? latestSweep.reason : "No recent liquidity sweep confirmed on recent bars.",
    },
    {
      step: 7,
      title: "Look for Displacement",
      status: latestDisp ? latestDisp.direction : "absent",
      finding: latestDisp ? latestDisp.reason : "No recent >=1.45x ATR displacement impulse candle.",
    },
    {
      step: 8,
      title: "Identify BOS or MSS",
      status: structure.events.length ? structure.events[structure.events.length - 1].direction : "absent",
      finding: structure.latestEvent,
    },
    {
      step: 9,
      title: "Locate Order Blocks & FVGs",
      status: imbalances.fvgs.length || institutionalZones.orderBlocks.length ? "neutral" : "absent",
      finding: `${imbalances.fvgs.length} FVGs (${imbalances.ifvgs.length} IFVGs) and ${institutionalZones.orderBlocks.length} active Order Blocks (${institutionalZones.breakerBlocks.length} Breakers).`,
    },
    {
      step: 10,
      title: "Determine Premium or Discount",
      status:
        premiumDiscount.currentZone === "Discount"
          ? "bullish"
          : premiumDiscount.currentZone === "Premium"
            ? "bearish"
            : "neutral",
      finding: `${premiumDiscount.currentZone} (EQ 50%: ${premiumDiscount.equilibrium50}, OTE: ${premiumDiscount.oteLow}–${premiumDiscount.oteHigh}${premiumDiscount.inOteZone ? " — IN OTE" : ""}).`,
    },
    {
      step: 11,
      title: "Trading Session & Kill Zone Context",
      status: sessions.inKillZone ? "bullish" : "neutral",
      finding:
        sessions.activeSessions.length > 0
          ? `Active: ${sessions.activeSessions.join(", ")} (UTC ${sessions.currentUtcHour}:00).`
          : `Outside London/NY Kill Zones (UTC ${sessions.currentUtcHour}:00).`,
    },
    {
      step: 12,
      title: "Setup Evaluation",
      status: action === "BUY" ? "bullish" : action === "SELL" ? "bearish" : "neutral",
      finding: `${action}: ${setupType} (Confidence ${confidenceScore}/100${riskRewardRatio ? `, R:R ${riskRewardRatio}:1` : ""}).`,
    },
  ];

  const drawings = generateIctDrawings({
    timeframe,
    bars,
    quant,
    swings: structure.swings,
    events: structure.events,
    pools: liquidity.pools,
    sweeps: liquidity.sweeps,
    fvgs: imbalances.fvgs,
    ifvgs: imbalances.ifvgs,
    orderBlocks: institutionalZones.orderBlocks,
    breakerBlocks: institutionalZones.breakerBlocks,
    displacements: imbalances.displacements,
    premiumDiscount,
    sessions,
    setup,
    smc: smcAnalysis,
  });

  const ictEvidence: string[] = [
    `HTF (${htfTimeframe.toUpperCase()}): ${htfBias} | Daily: ${dailyBias} | Weekly: ${weeklyBias}`,
    `Dealing Range: ${premiumDiscount.currentZone} (EQ ${premiumDiscount.equilibrium50}${premiumDiscount.inOteZone ? ", Inside OTE" : ""})`,
    latestSweep ? latestSweep.reason : "No recent external liquidity sweep detected.",
    `${imbalances.fvgs.length} active FVGs · ${institutionalZones.orderBlocks.length} Order Blocks · AMD: ${advanced.amdPhase}`,
  ];
  const existingEvidence: string[] = [
    `Quant Confluence Bias: ${quant.quantBias} (Structure ${quant.pillarVotes.structure}, Momentum ${quant.pillarVotes.momentum})`,
    `Indicators: EMA20 ${quant.indicators.ema20} vs EMA50 ${quant.indicators.ema50} · RSI14 ${quant.indicators.rsi14} · ADX ${quant.indicators.adx14.adx} (${quant.indicators.adx14.regime})`,
    `Volume Flow: OBV ${quant.indicators.obvTrend}${quant.indicators.vwap ? ` · VWAP ${quant.indicators.vwap}` : ""}`,
  ];

  const modeLabel =
    analysisMode === "ict_only"
      ? "ICT Only"
      : analysisMode === "smc_only"
        ? "SMC Only"
        : analysisMode === "existing"
          ? "Existing Quant Strategy"
          : analysisMode === "all_combined"
            ? "All Strategies Combined"
            : "ICT + SMC Unified";

  const beginnerSummary = {
    headline:
      action === "BUY"
        ? `Potential Buying Opportunity (${modeLabel})`
        : action === "SELL"
          ? `Potential Selling Opportunity (${modeLabel})`
          : methodologyConflictBlocked
            ? `Strategies Disagree — Best Action Is To Wait (${modeLabel})`
            : `Market Unclear Right Now — Stay Patient (${modeLabel})`,
    marketStory:
      marketDirection === "Bullish"
        ? `Buyers have control on ${instrument.display} (${timeframe.toUpperCase()}). ${smcAnalysis.beginnerSummary}`
        : marketDirection === "Bearish"
          ? `Sellers have control on ${instrument.display} (${timeframe.toUpperCase()}). ${smcAnalysis.beginnerSummary}`
          : `Right now ${instrument.display} does not have clean agreement across trend, price zones, and liquidity. Waiting protects your money from choppy fake-outs.`,
    actionGuidance:
      action === "NO TRADE"
        ? `FIRM NO TRADE (${confidenceScore}% conviction): Do NOT trade ${instrument.display} right now — the setup fails our strict 80–100% institutional gate. Wait for clean structure & liquidity alignment. Entering anyway is strictly at your own risk.`
        : `Look for price to reach ${entryLow}–${entryHigh} and confirm with a strong ${action === "BUY" ? "upward" : "downward"} candle before entering. Place your safety stop-loss at ${stopLoss}.`,
    keyZoneToWatch:
      action !== "NO TRADE"
        ? `Entry pocket ${entryLow}–${entryHigh} · Target ${tp1 ?? "next liquidity level"} · Safety Stop ${stopLoss ?? "N/A"}`
        : `Support floor near ${quant.structure.recentSwingLow} · Resistance ceiling near ${quant.structure.recentSwingHigh}`,
    riskRule: `Never risk more than ${riskPct}% of your account (${accountBalance > 0 ? `$${((accountBalance * riskPct) / 100).toFixed(2)}` : "1% max"}) on a single setup.`,
  };

  const mtfTiers: Array<{
    tier: "HTF" | "Intermediate" | "LTF";
    timeframe: Timeframe;
    bias: IctBias;
    trend: string;
    zone: string;
  }> = [
    {
      tier: "HTF",
      timeframe: htfTimeframe,
      bias: htfBias,
      trend: htfTrend,
      zone: htfZone,
    },
  ];
  if (intermediateTimeframe && intermediateTimeframe !== htfTimeframe && intermediateTimeframe !== timeframe && intermediateBias !== null) {
    mtfTiers.push({
      tier: "Intermediate",
      timeframe: intermediateTimeframe,
      bias: intermediateBias,
      trend: intermediateTrend || quant.structure.trend,
      zone: intermediateZone || quant.structure.priceZone,
    });
  } else {
    mtfTiers.push({
      tier: "Intermediate",
      timeframe: intermediateTimeframe || timeframe,
      bias: dailyBias,
      trend: quant.structure.trend,
      zone: quant.structure.priceZone,
    });
  }
  const ltfBiasVal: IctBias = marketDirection !== "Neutral" ? marketDirection : quant.quantBias;
  mtfTiers.push({
    tier: "LTF",
    timeframe,
    bias: ltfBiasVal,
    trend: structure.trend,
    zone: `${premiumDiscount.currentZone} (EQ ${premiumDiscount.equilibrium50})`,
  });

  const mtfAgreements: string[] = [];
  const mtfConflicts: string[] = [];
  const primaryBiasTarget = ltfBiasVal !== "Neutral" ? ltfBiasVal : htfBias;
  for (const t of mtfTiers) {
    if (primaryBiasTarget !== "Neutral" && t.bias === primaryBiasTarget) {
      mtfAgreements.push(`${t.tier} (${t.timeframe.toUpperCase()}): ${t.bias}`);
    } else if (primaryBiasTarget !== "Neutral" && t.bias !== "Neutral" && t.bias !== primaryBiasTarget) {
      mtfConflicts.push(`${t.tier} (${t.timeframe.toUpperCase()}): ${t.bias} vs ${primaryBiasTarget}`);
    }
  }
  const alignedTiersCount = mtfTiers.filter((t) => primaryBiasTarget !== "Neutral" && t.bias === primaryBiasTarget).length;

  const analysisTimestamp = new Date().toISOString();
  const tfMs = expectedTimeframeIntervalMs(timeframe);
  const firstBar = bars[0] ?? lastBar;
  const completedCandidate = bars.length >= 2 ? bars[bars.length - 2] : lastBar;
  const nowRef = referenceNowMs ?? Date.now();
  const includesFormingBar = Math.max(0, nowRef - lastBar.time) < tfMs;
  const latestCompletedBar = includesFormingBar ? completedCandidate : lastBar;
  const snapshotHash = crypto
    .createHash("sha256")
    .update(
      `${instrument.display}|${timeframe}|${source}|${firstBar.time}|${lastBar.time}|${lastBar.close}|${bars.length}`
    )
    .digest("hex")
    .slice(0, 12);
  const snapshot: AnalysisSnapshotMetadata = {
    snapshotId: `snap_${snapshotHash}`,
    instrument: instrument.display,
    timeframe,
    provider: source,
    candleStartTimestamp: new Date(firstBar.time).toISOString(),
    candleEndTimestamp: new Date(lastBar.time).toISOString(),
    latestCompletedCandleTime: new Date(latestCompletedBar.time).toISOString(),
    latestBarTime: new Date(lastBar.time).toISOString(),
    includesFormingBar,
    barsCount: bars.length,
    analysisTimestamp,
    dataFreshness: qualification.dataQuality.freshness,
  };

  return {
    id: `ict_${Date.now().toString(36)}`,
    createdAt: analysisTimestamp,
    symbol: instrument.display,
    timeframe,
    source,
    lastPrice,
    atr14: roundPrice(atr14),
    dailyBias,
    weeklyBias,
    htfBias,
    htfTimeframe,
    marketStructure: structure,
    liquidity: {
      ...liquidity,
      pdh: quant.institutional.pdh,
      pdl: quant.institutional.pdl,
      pwh: quant.institutional.pwh,
      pwl: quant.institutional.pwl,
    },
    imbalances,
    institutionalZones,
    premiumDiscount,
    advanced,
    sessions,
    sequenceSteps,
    drawings,
    setup,
    bars: bars.slice(-140),
    quant,
    pineScript: generatePineScriptIctIndicator(instrument.display),
    analysisMode,
    smcAnalysis,
    feedStatus,
    microstructure,
    methodologyComparison: {
      ictBias,
      smcBias,
      existingBias,
      confluenceScore: confidenceScore,
      agreements,
      disagreements,
      ictEvidence,
      smcEvidence: smcAnalysis.evidence,
      existingEvidence,
    },
    beginnerSummary,
    directionalConfidence: qualification.directionalConfidence,
    setupQuality: qualification.setupQuality,
    setupCategory,
    shortTermProfit,
    scoreFactors: qualification.scoreFactors,
    snapshot,
    evidenceLifecycle,
    institutionalGate: qualification.institutionalGate,
    dataQuality: qualification.dataQuality,
    dealingZone: qualification.dealingZone,
    finalStatus: qualification.finalStatus,
    publicationEligibility: qualification.publicationEligibility,
    scoringMethodology: SCORING_METHODOLOGY,
    multiTimeframeContext: {
      tiers: mtfTiers,
      agreements: mtfAgreements,
      conflicts: mtfConflicts,
      alignedCount: alignedTiersCount,
      totalTiers: mtfTiers.length,
      alignmentLabel:
        mtfConflicts.length === 0 && alignedTiersCount === mtfTiers.length && primaryBiasTarget !== "Neutral"
          ? `Full ${mtfTiers.length}-Tier ${primaryBiasTarget} Alignment`
          : mtfConflicts.length > 0
            ? `Conflict (${alignedTiersCount}/${mtfTiers.length} aligned)`
            : `Partial (${alignedTiersCount}/${mtfTiers.length} aligned)`,
    },
  };
}

// --- 11. Live Orchestrators (Single-TF ICT + Multi-TF ICT) ---

export async function runLiveIctAnalysis(params: {
  symbol: string;
  timeframe: string;
  exchange?: PreferredExchange;
  accountBalance?: number;
  riskPct?: number;
  accountCurrency?: string;
  includeSmt?: boolean;
  analysisMode?: AnalysisMode;
  minDirectionalConfidence?: number;
  minSetupQuality?: number;
  includeCrossProviderCheck?: boolean;
  bypassCache?: boolean;
}): Promise<IctAnalysisReport> {
  const tf = normalizeTimeframe(params.timeframe || "1h");
  const exchange = params.exchange ?? "auto";
  const bypass = Boolean(params.bypassCache);
  const tiers = threeTierTimeframesOf(tf);
  const [market, microstructure] = await Promise.all([
    fetchMarketOHLCV(params.symbol, tf, 260, exchange, bypass),
    fetchLiveMarketMicrostructure(params.symbol, exchange).catch(() => undefined),
  ]);

  const htfTf = tiers.htf;
  const intTf = tiers.intermediate;

  const [htfRes, intRes, crossCheck] = await Promise.all([
    htfTf !== tf
      ? fetchMarketOHLCV(params.symbol, htfTf, 180, exchange, bypass).catch(() => null)
      : Promise.resolve(null),
    intTf !== tf && intTf !== htfTf
      ? fetchMarketOHLCV(params.symbol, intTf, 180, exchange, bypass).catch(() => null)
      : Promise.resolve(null),
    params.includeCrossProviderCheck
      ? compareCrossProviderPrice(
          params.symbol,
          market.bars[market.bars.length - 1]?.close ?? 0,
          market.source
        ).catch(() => undefined)
      : Promise.resolve(undefined),
  ]);

  const htfBars = htfRes?.bars;
  const intermediateBars = intRes?.bars;

  const mergedFeedStatus: MarketFeedStatus | undefined = market.feedStatus
    ? {
        ...market.feedStatus,
        ...(crossCheck ? { crossProviderCheck: crossCheck } : {}),
      }
    : undefined;

  const smt = params.includeSmt !== false
    ? await checkSmtDivergence(market.instrument.display, market.bars, tf, exchange, bypass)
    : null;

  return analyzeIctOnBars({
    instrument: market.instrument,
    timeframe: tf,
    source: market.source,
    bars: market.bars,
    htfBars,
    htfTimeframe: htfTf,
    intermediateBars,
    intermediateTimeframe: intTf,
    accountBalance: params.accountBalance,
    riskPct: params.riskPct,
    accountCurrency: params.accountCurrency,
    smtDivergence: smt,
    analysisMode: params.analysisMode ?? "ict_smc",
    feedStatus: mergedFeedStatus,
    microstructure,
    enforceLiveFreshness: true,
    minDirectionalConfidence: params.minDirectionalConfidence,
    minSetupQuality: params.minSetupQuality,
  });
}

const TF_ORDER: Timeframe[] = ["1M", "1w", "1d", "4h", "1h", "30m", "15m", "5m", "3m", "1m"];

export async function runMultiTimeframeIctAnalysis(params: {
  symbol: string;
  timeframes?: string[];
  exchange?: PreferredExchange;
  accountBalance?: number;
  riskPct?: number;
  accountCurrency?: string;
}): Promise<MultiTimeframeAnalysisResult> {
  const requestedRaw =
    params.timeframes && params.timeframes.length > 0
      ? params.timeframes
      : ["4h", "1h", "15m", "5m"];

  const selectedTimeframes = Array.from(
    new Set(requestedRaw.map((t) => normalizeTimeframe(t)))
  ).sort((a, b) => TF_ORDER.indexOf(a) - TF_ORDER.indexOf(b));

  const exchange = params.exchange ?? "auto";
  const instrument = normalizeSymbol(params.symbol);

  const settled = await Promise.allSettled(
    selectedTimeframes.map(async (tf) => {
      const market = await fetchMarketOHLCV(params.symbol, tf, 220, exchange);
      return { tf, market };
    })
  );

  const fetched: Array<{ tf: Timeframe; bars: OHLCVBar[]; source: string }> = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && r.value.market.bars.length >= 15) {
      fetched.push({
        tf: r.value.tf,
        bars: r.value.market.bars,
        source: r.value.market.source,
      });
    }
  }

  if (fetched.length === 0) {
    throw new Error(`Could not load multi-timeframe OHLCV data for ${instrument.display}.`);
  }

  // Use highest selected timeframe as HTF reference for LTF reports
  const htfEntry = fetched[0];
  const ltfEntry = fetched[fetched.length - 1];
  const smt = await checkSmtDivergence(instrument.display, ltfEntry.bars, ltfEntry.tf, exchange);

  const rows: MultiTimeframeRow[] = [];
  let ltfReport: IctAnalysisReport | null = null;

  for (let i = 0; i < fetched.length; i++) {
    const cur = fetched[i];
    const parent = i > 0 ? fetched[i - 1] : undefined;
    const report = analyzeIctOnBars({
      instrument,
      timeframe: cur.tf,
      source: cur.source,
      bars: cur.bars,
      htfBars: parent?.bars,
      htfTimeframe: parent?.tf ?? htfEntry.tf,
      accountBalance: params.accountBalance,
      riskPct: params.riskPct,
      accountCurrency: params.accountCurrency,
      smtDivergence: cur.tf === ltfEntry.tf ? smt : null,
      enforceLiveFreshness: true,
    });
    if (cur.tf === ltfEntry.tf) ltfReport = report;

    rows.push({
      timeframe: cur.tf,
      source: cur.source,
      lastPrice: report.lastPrice,
      bias: report.setup.marketDirection !== "Neutral" ? report.setup.marketDirection : report.quant.quantBias,
      structureTrend: report.marketStructure.trend,
      latestEvent: report.marketStructure.latestEvent,
      zone: `${report.premiumDiscount.currentZone}${report.premiumDiscount.inOteZone ? " (OTE)" : ""}`,
      nearestTarget: report.liquidity.nearestTarget,
      activeFvgCount: report.imbalances.fvgs.filter((f) => !f.mitigated).length,
      activeObCount: report.institutionalZones.orderBlocks.filter((o) => !o.mitigated).length,
      recentSweep: report.liquidity.sweeps[0]?.reason ?? "None",
      killZoneContext: report.sessions.activeSessions.join(", ") || `UTC ${report.sessions.currentUtcHour}:00`,
      confidenceScore: report.setup.confidenceScore,
    });
  }

  const bullVotes = rows.filter((r) => r.bias === "Bullish").length;
  const bearVotes = rows.filter((r) => r.bias === "Bearish").length;
  const overallBias: IctBias =
    bullVotes > bearVotes ? "Bullish" : bearVotes > bullVotes ? "Bearish" : "Neutral";
  const alignedCount = Math.max(bullVotes, bearVotes);
  const htfToLtfAlignmentScore = Math.round((alignedCount / rows.length) * 100);

  const alignmentSummary =
    overallBias === "Neutral"
      ? `Mixed MTF picture (${bullVotes} Bullish vs ${bearVotes} Bearish across ${rows.length} timeframes).`
      : `${overallBias} bias across ${alignedCount}/${rows.length} selected timeframes (${htfEntry.tf.toUpperCase()} context -> ${ltfEntry.tf.toUpperCase()} trigger).`;

  const executionSummary = ltfReport
    ? `${ltfReport.setup.action} on ${ltfEntry.tf.toUpperCase()} (${ltfReport.setup.setupType})`
    : "Wait for lower-timeframe confirmation.";

  return {
    symbol: instrument.display,
    createdAt: new Date().toISOString(),
    selectedTimeframes: fetched.map((f) => f.tf),
    rows,
    overallBias,
    htfToLtfAlignmentScore,
    alignmentSummary,
    executionSummary,
    primarySetup: ltfReport?.setup ?? null,
    smtDivergence: smt,
  };
}

// --- 12. Pine Script v5 Indicator Generator (Module 7) ---

export function generatePineScriptIctIndicator(symbolLabel: string): string {
  return `//@version=5
indicator("DPX Trading Signals ICT + SMC Unified (BOS/CHOCH, Supply/Demand, FVG, OB & Kill Zones) [${symbolLabel}]", overlay=true, max_boxes_count=120, max_lines_count=100, max_labels_count=100)

// Inputs
swingLen   = input.int(3, "Swing Pivot Length", minval=2, maxval=10)
showFvg    = input.bool(true, "Show Fair Value Gaps (FVG)")
showOb     = input.bool(true, "Show Order Blocks & Supply/Demand")
showEq     = input.bool(true, "Show Dealing Range 50% Equilibrium")
showPdhPdl = input.bool(true, "Show PDH / PDL")
showKz     = input.bool(true, "Highlight London & NY Kill Zones (UTC)")

// Kill Zones (UTC)
utcHour = hour(time, "UTC")
inLondonKZ = utcHour >= 7 and utcHour < 10
inNyKZ     = utcHour >= 12 and utcHour < 15
bgcolor(showKz and inLondonKZ ? color.new(color.blue, 90) : showKz and inNyKZ ? color.new(color.purple, 90) : na)

// Previous Day High / Low
pdh = request.security(syminfo.tickerid, "D", high[1], lookahead=barmerge.lookahead_on)
pdl = request.security(syminfo.tickerid, "D", low[1], lookahead=barmerge.lookahead_on)
plot(showPdhPdl ? pdh : na, "PDH", color=color.new(color.aqua, 20), style=plot.style_linebr)
plot(showPdhPdl ? pdl : na, "PDL", color=color.new(color.aqua, 20), style=plot.style_linebr)

// External Swings & SMC Trend Tracking (BOS vs CHOCH)
ph = ta.pivothigh(high, swingLen, swingLen)
pl = ta.pivotlow(low, swingLen, swingLen)
var float lastSwingHigh = na
var float lastSwingLow  = na
var int trendDir = 0
if not na(ph)
    lastSwingHigh := ph
if not na(pl)
    lastSwingLow := pl

eq50 = (lastSwingHigh + lastSwingLow) * 0.5
plot(showEq ? eq50 : na, "Equilibrium 50%", color=color.new(color.orange, 15), linewidth=1)

// Fair Value Gaps (Bullish & Bearish)
bullFvg = low > high[2] and close[1] > open[1]
bearFvg = high < low[2] and close[1] < open[1]
if showFvg and bullFvg
    box.new(bar_index - 2, low, bar_index + 8, high[2], bgcolor=color.new(color.teal, 82), border_color=color.teal)
if showFvg and bearFvg
    box.new(bar_index - 2, low[2], bar_index + 8, high, bgcolor=color.new(color.red, 82), border_color=color.red)

// SMC BOS/CHOCH + Order Block / Demand & Supply Zones
atr = ta.atr(14)
bullBreak = ta.crossover(close, lastSwingHigh)
bearBreak = ta.crossunder(close, lastSwingLow)

if showOb and bullBreak
    isChoch = trendDir == -1
    trendDir := 1
    box.new(bar_index - 1, high[1], bar_index + 12, low[1], bgcolor=color.new(color.green, 84), border_color=color.green)
    label.new(bar_index, high, isChoch ? "CHOCH ↑" : "BOS ↑", style=label.style_label_down, color=color.green, textcolor=color.white, size=size.tiny)

if showOb and bearBreak
    isChoch = trendDir == 1
    trendDir := -1
    box.new(bar_index - 1, high[1], bar_index + 12, low[1], bgcolor=color.new(color.maroon, 84), border_color=color.maroon)
    label.new(bar_index, low, isChoch ? "CHOCH ↓" : "BOS ↓", style=label.style_label_up, color=color.maroon, textcolor=color.white, size=size.tiny)

// Fresh SMC Demand/Supply Impulse Zones
if showOb and (close - open) > atr * 1.4 and close[1] < open[1]
    box.new(bar_index - 1, high[1], bar_index + 15, low[1], bgcolor=color.new(color.lime, 88), border_color=color.lime)
if showOb and (open - close) > atr * 1.4 and close[1] > open[1]
    box.new(bar_index - 1, high[1], bar_index + 15, low[1], bgcolor=color.new(color.fuchsia, 88), border_color=color.fuchsia)`;
}

// Re-export helpers from backtester/confluence for consumers
export { calcATR, calcEMA, calcRSI };
