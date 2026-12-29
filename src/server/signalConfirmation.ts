import type { ConfluenceReport } from "./confluence.js";
import type { EventBlackoutStatus, ExternalFlowReport } from "./externalFlow.js";
import type { HtfAnchorsReport } from "./htfAnchors.js";
import type { IctAnalysisReport } from "./ictEngine.js";
import type { OHLCVBar } from "./marketData.js";
import type { DevilsAdvocateReview } from "./signalDevilsAdvocate.js";
import type { SmcAnalysisOutput } from "./smcEngine.js";

export type SignalBias = "Bullish" | "Bearish" | "Neutral";
export type LevelVoteStatus = "CONFIRMS" | "NEUTRAL" | "CONFLICTS";
export type ThreeLevelReadiness =
  | "READY_TO_PLACE"
  | "WAIT_CONFIRMATION"
  | "SKIP_CONFLICT"
  | "STAND_DOWN";

export interface ConfirmationLevelResult {
  id: "L1_TECHNICAL" | "L2_STRUCTURE_FLOW" | "L3_ICT_SMC";
  levelNumber: 1 | 2 | 3;
  label: string;
  discipline: string;
  toolsUsed: string[];
  bias: SignalBias;
  score: number; // 0-100 strength supporting the proposed trade direction
  status: LevelVoteStatus;
  summary: string;
  evidence: string[];
}

export interface ThreeLevelConfirmationReport {
  computedAt: string;
  targetAction: "BUY" | "SELL" | "NO TRADE";
  levels: [ConfirmationLevelResult, ConfirmationLevelResult, ConfirmationLevelResult];
  confirmingCount: number;
  neutralCount: number;
  conflictingCount: number;
  combinedScore: number; // 0-100 weighted blend (30% L1 / 30% L2 / 40% L3)
  readiness: ThreeLevelReadiness;
  agreementLabel: string;
  readyToPlace: boolean;
  conflictDetails: string[];
  decisionSummary: string;
}

export type LiveCheckInVerdict =
  | "AT_ENTRY"
  | "WAIT_PULLBACK"
  | "ACTIVE_IN_PROFIT"
  | "ACTIVE_DRAWDOWN"
  | "MISSED_ENTRY"
  | "LIQUIDITY_SWEPT"
  | "SL_BREACHED"
  | "TP1_HIT"
  | "TP2_HIT"
  | "TP3_HIT"
  | "INVALIDATED"
  | "STALE_DATA"
  | "NO_SETUP";

export interface LiveMarketCheckInResult {
  checkedAt: string;
  verdict: LiveCheckInVerdict;
  verdictLabel: string;
  safeToPlace: boolean;
  headline: string;
  detail: string;
  livePrice: number | null;
  priceAtScan: number | null;
  distanceToEntryPips: number | null;
  distanceToEntryAtr: number | null;
  priceDriftSinceScanPips: number | null;
  liquidityAlert: string | null;
  missedReason: string | null;
  provider: string;
  dataFreshness: "live" | "delayed" | "stale";
  spreadBps: number | null;
  atr: number | null;
}

export interface HumanTraderRead {
  openingRead: string;
  threeLevelTake: string;
  patienceAndTrigger: string;
  invalidationAndPlan: string;
  mindsetNote: string;
  fullNote: string;
  toneLabel: "Confident & Patient" | "Selective — Wait" | "Cautious — Stand Aside" | "Missed — Do Not Chase";
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function fmtPrice(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 10) return val.toFixed(3);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

export function inferPipSizeForSymbol(symbol: string, referencePrice?: number | null): number {
  const s = String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.includes("JPY")) return 0.01;
  if (s.includes("XAU") || s.includes("GOLD")) return 0.1;
  if (s.includes("XAG") || s.includes("SILVER")) return 0.01;
  if (s.includes("US30") || s.includes("DJI") || s.includes("NAS") || s.includes("NDX") || s.includes("SPX")) {
    return 1;
  }
  if (s.includes("OIL") || s.includes("WTI") || s.includes("BRENT") || s.includes("NGAS")) return 0.01;
  if (s.includes("US10Y") || s.includes("US30Y") || s.includes("US02Y") || s.includes("US05Y")) return 0.01;
  if (s.includes("BTC")) return 10;
  if (s.includes("ETH")) return 1;
  if (s.includes("SOL")) return 0.1;
  if (/^[A-Z]{6}$/.test(s)) return 0.0001;
  if (typeof referencePrice === "number" && Number.isFinite(referencePrice)) {
    if (referencePrice >= 5000) return 10;
    if (referencePrice >= 500) return 1;
    if (referencePrice >= 20) return 0.01;
    if (referencePrice >= 1) return 0.0001;
    return 0.00001;
  }
  return 0.0001;
}

function directionToBias(action: "BUY" | "SELL" | "NO TRADE"): SignalBias {
  if (action === "BUY") return "Bullish";
  if (action === "SELL") return "Bearish";
  return "Neutral";
}

function voteFromBiasAndScore(
  targetBias: SignalBias,
  levelBias: SignalBias,
  levelScore: number
): LevelVoteStatus {
  if (targetBias === "Neutral") return "NEUTRAL";
  if (levelBias === targetBias && levelScore >= 56) return "CONFIRMS";
  if (levelBias !== "Neutral" && levelBias !== targetBias && levelScore >= 40) return "CONFLICTS";
  if (levelBias !== "Neutral" && levelBias !== targetBias) return "CONFLICTS";
  return "NEUTRAL";
}

/**
 * Pure 3-Level Independent Confirmation Engine.
 * Evaluates Classical/Quant Technicals (L1), Price Action / Structure & Flow (L2),
 * and ICT / Smart Money Concepts (L3) separately, then compares all three.
 */
export function buildThreeLevelConfirmation(params: {
  action: "BUY" | "SELL" | "NO TRADE";
  confluence?: ConfluenceReport | null;
  smc?: SmcAnalysisOutput | null;
  ict?: IctAnalysisReport | null;
  bars?: OHLCVBar[];
  tradingViewRecommendScore?: number | null;
  tradingViewRatingLabel?: string | null;
  tradingViewRsi?: number | null;
  tradingViewAdx?: number | null;
  crossMarketStatus?: "supports" | "conflicts" | "neutral" | null;
  crossMarketSummary?: string | null;
  spreadBps?: number | null;
  inOteZone?: boolean;
  activeObs?: number;
  activeFvgs?: number;
  recentSweeps?: string[];
  currentZone?: string | null;
  latestEvent?: string | null;
  trend?: string | null;
  htfBias?: SignalBias;
  riskRewardRatio?: number | null;
  hardBlocked?: boolean;
  hardBlockReason?: string | null;
  htfAnchors?: HtfAnchorsReport | null;
  externalFlow?: ExternalFlowReport | null;
  eventBlackout?: EventBlackoutStatus | null;
  calibrationPenaltyPoints?: number;
  calibrationNote?: string | null;
  devilsAdvocate?: DevilsAdvocateReview | null;
  nowIso?: string;
}): ThreeLevelConfirmationReport {
  const {
    action,
    confluence,
    smc,
    ict,
    bars = [],
    tradingViewRecommendScore,
    tradingViewRatingLabel,
    tradingViewRsi,
    tradingViewAdx,
    crossMarketStatus,
    crossMarketSummary,
    spreadBps,
    riskRewardRatio,
    hardBlocked = false,
    hardBlockReason = null,
    htfAnchors = null,
    externalFlow = null,
    eventBlackout = null,
    calibrationPenaltyPoints = 0,
    calibrationNote = null,
    devilsAdvocate = null,
    nowIso = new Date().toISOString(),
  } = params;

  const targetBias = directionToBias(action);

  // =========================================================================
  // LEVEL 1: Classical & Quantitative Technical Tools
  // (EMA stack, RSI, Stoch RSI, MACD, ADX, Divergences, TradingView Oscillators)
  // =========================================================================
  const l1Evidence: string[] = [];
  let l1Bull = 0;
  let l1Bear = 0;
  const l1Tools: string[] = ["EMA 20/50/200", "RSI(14)", "ATR(14)"];

  if (confluence) {
    const ind = confluence.indicators;
    const price = confluence.lastPrice;
    if (typeof ind.ema20 === "number" && typeof ind.ema50 === "number") {
      if (price > ind.ema20 && ind.ema20 > ind.ema50) {
        l1Bull += 26;
        l1Evidence.push(`Price holds above aligned EMA20 (${fmtPrice(ind.ema20)}) > EMA50 (${fmtPrice(ind.ema50)})`);
      } else if (price < ind.ema20 && ind.ema20 < ind.ema50) {
        l1Bear += 26;
        l1Evidence.push(`Price holds below aligned EMA20 (${fmtPrice(ind.ema20)}) < EMA50 (${fmtPrice(ind.ema50)})`);
      } else {
        l1Evidence.push(`EMA20/EMA50 are tangled (${fmtPrice(ind.ema20)} / ${fmtPrice(ind.ema50)}) — choppy tape`);
      }
    }
    if (typeof ind.sma200 === "number") {
      if (price > ind.sma200) {
        l1Bull += 14;
        l1Evidence.push(`Above SMA200 baseline (${fmtPrice(ind.sma200)})`);
      } else {
        l1Bear += 14;
        l1Evidence.push(`Below SMA200 baseline (${fmtPrice(ind.sma200)})`);
      }
    }
    if (typeof ind.rsi14 === "number") {
      if (ind.rsi14 >= 54 && ind.rsi14 <= 72) {
        l1Bull += 16;
        l1Evidence.push(`RSI(14) at ${ind.rsi14.toFixed(1)} shows healthy upside momentum`);
      } else if (ind.rsi14 <= 46 && ind.rsi14 >= 28) {
        l1Bear += 16;
        l1Evidence.push(`RSI(14) at ${ind.rsi14.toFixed(1)} shows healthy downside momentum`);
      } else if (ind.rsi14 > 75) {
        l1Bear += 10;
        l1Evidence.push(`RSI(14) overbought at ${ind.rsi14.toFixed(1)} — stretched for fresh longs`);
      } else if (ind.rsi14 < 25) {
        l1Bull += 10;
        l1Evidence.push(`RSI(14) oversold at ${ind.rsi14.toFixed(1)} — stretched for fresh shorts`);
      } else {
        l1Evidence.push(`RSI(14) neutral at ${ind.rsi14.toFixed(1)}`);
      }
    }
    if (typeof ind.macd?.histogram === "number") {
      l1Tools.push("MACD");
      if (ind.macd.histogram > 0) {
        l1Bull += 14;
        l1Evidence.push(`MACD histogram positive (${ind.macd.histogram.toFixed(4)})`);
      } else if (ind.macd.histogram < 0) {
        l1Bear += 14;
        l1Evidence.push(`MACD histogram negative (${ind.macd.histogram.toFixed(4)})`);
      }
    }
    if (ind.stochRsi) {
      l1Tools.push("Stoch RSI");
      const sr = ind.stochRsi;
      if (sr.signal === "oversold" || sr.signal === "bullish_cross" || (sr.k < 25 && sr.k > sr.d)) {
        l1Bull += 10;
        l1Evidence.push(`Stoch RSI curling up from oversold (K=${sr.k.toFixed(0)})`);
      } else if (sr.signal === "overbought" || sr.signal === "bearish_cross" || (sr.k > 75 && sr.k < sr.d)) {
        l1Bear += 10;
        l1Evidence.push(`Stoch RSI rolling over from overbought (K=${sr.k.toFixed(0)})`);
      }
    }
    if (confluence.classical?.divergences) {
      const divs = confluence.classical.divergences;
      if (divs.rsiDivergence === "bullish" || divs.macdDivergence === "bullish" || divs.obvDivergence === "bullish") {
        l1Tools.push("Divergence");
        l1Bull += 12;
        l1Evidence.push(`Bullish divergence detected (${divs.summary})`);
      } else if (divs.rsiDivergence === "bearish" || divs.macdDivergence === "bearish" || divs.obvDivergence === "bearish") {
        l1Tools.push("Divergence");
        l1Bear += 12;
        l1Evidence.push(`Bearish divergence detected (${divs.summary})`);
      }
    }
  } else {
    // Fallback when only summary stats exist (e.g., upgrading persisted legacy records)
    if (typeof tradingViewRsi === "number") {
      if (tradingViewRsi >= 54 && tradingViewRsi <= 72) {
        l1Bull += 28;
        l1Evidence.push(`TradingView RSI(14) at ${tradingViewRsi.toFixed(1)} favors buyers`);
      } else if (tradingViewRsi <= 46 && tradingViewRsi >= 28) {
        l1Bear += 28;
        l1Evidence.push(`TradingView RSI(14) at ${tradingViewRsi.toFixed(1)} favors sellers`);
      } else {
        l1Evidence.push(`TradingView RSI(14) sits at ${tradingViewRsi.toFixed(1)}`);
      }
    }
  }

  if (typeof tradingViewRecommendScore === "number" && Number.isFinite(tradingViewRecommendScore)) {
    l1Tools.push("TV Technicals");
    if (tradingViewRecommendScore >= 0.15) {
      l1Bull += 22;
      l1Evidence.push(`TradingView consensus: ${tradingViewRatingLabel || "Buy"} (${tradingViewRecommendScore.toFixed(2)})`);
    } else if (tradingViewRecommendScore <= -0.15) {
      l1Bear += 22;
      l1Evidence.push(`TradingView consensus: ${tradingViewRatingLabel || "Sell"} (${tradingViewRecommendScore.toFixed(2)})`);
    } else {
      l1Evidence.push(`TradingView consensus is flat (${tradingViewRatingLabel || "Neutral"})`);
    }
  }
  if (typeof tradingViewAdx === "number" && Number.isFinite(tradingViewAdx)) {
    l1Tools.push("ADX(14)");
    if (tradingViewAdx >= 24) {
      l1Evidence.push(`ADX at ${tradingViewAdx.toFixed(1)} confirms an active directional trend`);
      if (l1Bull > l1Bear) l1Bull += 8;
      if (l1Bear > l1Bull) l1Bear += 8;
    } else if (tradingViewAdx < 18) {
      l1Evidence.push(`ADX weak at ${tradingViewAdx.toFixed(1)} — low momentum environment`);
    }
  }

  const l1Bias: SignalBias =
    l1Bull >= l1Bear + 12 ? "Bullish" : l1Bear >= l1Bull + 12 ? "Bearish" : "Neutral";
  const l1RawScore =
    targetBias === "Bullish"
      ? 50 + (l1Bull - l1Bear) * 0.72
      : targetBias === "Bearish"
        ? 50 + (l1Bear - l1Bull) * 0.72
        : Math.max(l1Bull, l1Bear);
  const l1Score = clamp(l1RawScore, 15, 97);
  const l1Status = voteFromBiasAndScore(targetBias, l1Bias, l1Score);
  const level1: ConfirmationLevelResult = {
    id: "L1_TECHNICAL",
    levelNumber: 1,
    label: "Level 1 · Classical & Quant Technicals",
    discipline: "Indicators & Momentum",
    toolsUsed: Array.from(new Set(l1Tools)),
    bias: l1Bias,
    score: l1Score,
    status: l1Status,
    summary:
      l1Status === "CONFIRMS"
        ? `Indicators align ${l1Bias.toLowerCase()} with ${action} momentum.`
        : l1Status === "CONFLICTS"
          ? `Technical indicators lean ${l1Bias.toLowerCase()}, pushing against ${action}.`
          : `Indicators are mixed or flat — no clear momentum push yet.`,
    evidence:
      l1Evidence.length > 0
        ? l1Evidence.slice(0, 4)
        : ["Classical indicator stack awaiting full OHLCV bar refresh."],
  };

  // =========================================================================
  // LEVEL 2: Price Action, Market Structure & Orderflow / Cross-Market
  // (Candlestick displacement, trendlines/channels, S/R flips, volume, macro flow)
  // =========================================================================
  const l2Evidence: string[] = [];
  let l2Bull = 0;
  let l2Bear = 0;
  const l2Tools: string[] = ["Price Action", "Market Structure"];

  if (bars.length >= 6) {
    l2Tools.push("Candle Impulse", "Volume Flow");
    const recent = bars.slice(-6);
    const last = recent[recent.length - 1];
    const body = last.close - last.open;
    const range = Math.max(1e-9, last.high - last.low);
    const upperWick = last.high - Math.max(last.open, last.close);
    const lowerWick = Math.min(last.open, last.close) - last.low;
    const bodyPct = Math.abs(body) / range;

    if (lowerWick / range >= 0.45 && last.close >= last.open) {
      l2Bull += 18;
      l2Evidence.push(`Latest candle shows strong lower-wick rejection (${Math.round((lowerWick / range) * 100)}% wick)`);
    } else if (upperWick / range >= 0.45 && last.close <= last.open) {
      l2Bear += 18;
      l2Evidence.push(`Latest candle shows strong upper-wick rejection (${Math.round((upperWick / range) * 100)}% wick)`);
    } else if (bodyPct >= 0.62) {
      if (body > 0) {
        l2Bull += 14;
        l2Evidence.push(`Clean bullish displacement candle (${Math.round(bodyPct * 100)}% solid body)`);
      } else {
        l2Bear += 14;
        l2Evidence.push(`Clean bearish displacement candle (${Math.round(bodyPct * 100)}% solid body)`);
      }
    }

    const avgVol =
      bars.slice(-24, -4).reduce((acc, b) => acc + (Number(b.volume) || 0), 0) /
      Math.max(1, bars.slice(-24, -4).length);
    if (avgVol > 0 && last.volume > avgVol * 1.25) {
      if (body >= 0) {
        l2Bull += 10;
        l2Evidence.push(`Expansion volume (${(last.volume / avgVol).toFixed(1)}× avg) backed buyers`);
      } else {
        l2Bear += 10;
        l2Evidence.push(`Expansion volume (${(last.volume / avgVol).toFixed(1)}× avg) backed sellers`);
      }
    }
  }

  if (confluence) {
    if (confluence.structure.trend === "Uptrend (HH/HL)") {
      l2Bull += 22;
      l2Evidence.push(`Swing structure is bullish (${confluence.structure.lastEvent || "HH/HL sequence"})`);
    } else if (confluence.structure.trend === "Downtrend (LH/LL)") {
      l2Bear += 22;
      l2Evidence.push(`Swing structure is bearish (${confluence.structure.lastEvent || "LH/LL sequence"})`);
    }
    if (confluence.classical?.candlestickPattern && confluence.classical.candlestickPattern !== "None") {
      l2Tools.push("Candle Patterns");
      if (confluence.classical.patternBias === "Bullish") {
        l2Bull += 12;
        l2Evidence.push(`Pattern: ${confluence.classical.candlestickPattern}`);
      } else if (confluence.classical.patternBias === "Bearish") {
        l2Bear += 12;
        l2Evidence.push(`Pattern: ${confluence.classical.candlestickPattern}`);
      }
    }
    if (confluence.classical?.trendlines?.channelState) {
      l2Tools.push("Trendlines");
      const ch = confluence.classical.trendlines.channelState;
      if (/ascend/i.test(ch)) {
        l2Bull += 10;
        l2Evidence.push(`Price tracking inside ascending channel`);
      } else if (/descend/i.test(ch)) {
        l2Bear += 10;
        l2Evidence.push(`Price tracking inside descending channel`);
      }
    }
  }

  if (smc) {
    l2Tools.push("Supply/Demand");
    if (smc.externalTrend === "Bullish") {
      l2Bull += 16;
      l2Evidence.push(`External swing range leans bullish`);
    } else if (smc.externalTrend === "Bearish") {
      l2Bear += 16;
      l2Evidence.push(`External swing range leans bearish`);
    }
  } else if (params.htfBias) {
    if (params.htfBias === "Bullish") {
      l2Bull += 20;
      l2Evidence.push(`Higher-timeframe market flow is bullish`);
    } else if (params.htfBias === "Bearish") {
      l2Bear += 20;
      l2Evidence.push(`Higher-timeframe market flow is bearish`);
    }
  }

  if (crossMarketStatus) {
    l2Tools.push("Cross-Market Flow");
    if (crossMarketStatus === "supports") {
      if (targetBias === "Bullish") l2Bull += 16;
      if (targetBias === "Bearish") l2Bear += 16;
      l2Evidence.push(crossMarketSummary || "Cross-market macro anchors support this direction");
    } else if (crossMarketStatus === "conflicts") {
      if (targetBias === "Bullish") l2Bear += 16;
      if (targetBias === "Bearish") l2Bull += 16;
      l2Evidence.push(crossMarketSummary || "Cross-market macro anchors conflict with this direction");
    }
  }

  // Independent non-price flow: DXY/US10Y/XAGUSD (FX/Metals/Indices) & OI/Funding/L-S (Crypto)
  if (externalFlow) {
    l2Tools.push(
      externalFlow.assetClass === "crypto"
        ? "Binance/Bybit OI & Funding"
        : "DXY / US10Y / Macro Flow"
    );
    if (externalFlow.alignment === "CONFIRMS") {
      if (targetBias === "Bullish") l2Bull += 20;
      if (targetBias === "Bearish") l2Bear += 20;
      l2Evidence.push(externalFlow.confirmations[0] || externalFlow.summary);
    } else if (externalFlow.alignment === "HEADWIND") {
      if (targetBias === "Bullish") l2Bear += 14;
      if (targetBias === "Bearish") l2Bull += 14;
      l2Evidence.push(externalFlow.headwinds[0] || externalFlow.summary);
    } else if (externalFlow.alignment === "VETO") {
      if (targetBias === "Bullish") l2Bear += 28;
      if (targetBias === "Bearish") l2Bull += 28;
      l2Evidence.push(externalFlow.vetoReason || externalFlow.summary);
    }
  }

  if (typeof spreadBps === "number" && Number.isFinite(spreadBps) && spreadBps > 18) {
    l2Evidence.push(`Elevated spread (${spreadBps.toFixed(1)} bps) — execution drag risk`);
  }

  const l2Bias: SignalBias =
    l2Bull >= l2Bear + 12 ? "Bullish" : l2Bear >= l2Bull + 12 ? "Bearish" : "Neutral";
  const l2RawScore =
    targetBias === "Bullish"
      ? 50 + (l2Bull - l2Bear) * 0.72
      : targetBias === "Bearish"
        ? 50 + (l2Bear - l2Bull) * 0.72
        : Math.max(l2Bull, l2Bear);
  const l2Score = clamp(l2RawScore, 15, 97);
  const l2Status = voteFromBiasAndScore(targetBias, l2Bias, l2Score);
  const level2: ConfirmationLevelResult = {
    id: "L2_STRUCTURE_FLOW",
    levelNumber: 2,
    label: "Level 2 · Price Action, Structure & Flow",
    discipline: "Structure, Candles & Macro Flow",
    toolsUsed: Array.from(new Set(l2Tools)),
    bias: l2Bias,
    score: l2Score,
    status: l2Status,
    summary:
      l2Status === "CONFIRMS"
        ? `Tape structure and flow back the ${action} read.`
        : l2Status === "CONFLICTS"
          ? `Price structure or macro flow leans ${l2Bias.toLowerCase()}, fighting ${action}.`
          : `Structure and flow are balanced — wait for a clean break or rejection.`,
    evidence:
      l2Evidence.length > 0
        ? l2Evidence.slice(0, 4)
        : ["Price action & flow awaiting fresh candle confirmation."],
  };

  // =========================================================================
  // LEVEL 3: ICT & Smart Money Concepts (SMC)
  // (BOS/CHOCH, Order Blocks, FVG, Liquidity Sweeps, OTE, Premium/Discount)
  // =========================================================================
  const l3Evidence: string[] = [];
  let l3Bull = 0;
  let l3Bear = 0;
  const l3Tools: string[] = ["ICT BOS/CHOCH", "Order Blocks", "FVG", "Liquidity"];

  const trendStr = String(ict?.marketStructure.trend || params.trend || "Neutral");
  const latestEventStr = String(ict?.marketStructure.latestEvent || params.latestEvent || "None");
  const zoneStr = String(ict?.premiumDiscount.currentZone || params.currentZone || "Equilibrium");
  const inOte = Boolean(ict?.premiumDiscount.inOteZone ?? params.inOteZone);
  const activeObs = Number(
    ict
      ? ict.institutionalZones.orderBlocks.filter((o) => !o.mitigated).length
      : params.activeObs ?? 0
  );
  const activeFvgs = Number(
    ict ? ict.imbalances.fvgs.filter((f) => !f.mitigated).length : params.activeFvgs ?? 0
  );
  const sweeps = ict
    ? ict.liquidity.sweeps.slice(0, 3).map((s) => `${s.direction} sweep (${s.poolKind})`)
    : Array.isArray(params.recentSweeps)
      ? params.recentSweeps
      : [];

  if (/bull/i.test(trendStr)) {
    l3Bull += 22;
    l3Evidence.push(`ICT structure bias is bullish (${latestEventStr})`);
  } else if (/bear/i.test(trendStr)) {
    l3Bear += 22;
    l3Evidence.push(`ICT structure bias is bearish (${latestEventStr})`);
  }

  if (/bull/i.test(latestEventStr) && /(BOS|CHOCH)/i.test(latestEventStr)) {
    l3Bull += 18;
    l3Evidence.push(`Recent smart-money shift: ${latestEventStr}`);
  } else if (/bear/i.test(latestEventStr) && /(BOS|CHOCH)/i.test(latestEventStr)) {
    l3Bear += 18;
    l3Evidence.push(`Recent smart-money shift: ${latestEventStr}`);
  }

  if (/discount/i.test(zoneStr)) {
    l3Bull += 16;
    l3Evidence.push(`Trading in Discount zone — favorable institutional area for buys`);
  } else if (/premium/i.test(zoneStr)) {
    l3Bear += 16;
    l3Evidence.push(`Trading in Premium zone — favorable institutional area for sells`);
  } else {
    l3Evidence.push(`Price near Equilibrium — weaker asymmetric edge`);
  }

  if (inOte) {
    l3Tools.push("OTE 0.618–0.786");
    if (targetBias === "Bullish") l3Bull += 14;
    else if (targetBias === "Bearish") l3Bear += 14;
    l3Evidence.push(`Sitting inside Optimal Trade Entry (0.618–0.786 retracement)`);
  }

  if (sweeps.length > 0) {
    for (const sw of sweeps.slice(0, 2)) {
      if (/(sell-side|ssl|low|bull)/i.test(sw)) {
        l3Bull += 16;
        l3Evidence.push(`Liquidity sweep: ${sw}`);
      } else if (/(buy-side|bsl|high|bear)/i.test(sw)) {
        l3Bear += 16;
        l3Evidence.push(`Liquidity sweep: ${sw}`);
      } else {
        l3Evidence.push(`Sweep noted: ${sw}`);
      }
    }
  }

  if (activeObs > 0 || activeFvgs > 0) {
    l3Evidence.push(`${activeObs} active OB${activeObs === 1 ? "" : "s"} · ${activeFvgs} open FVG${activeFvgs === 1 ? "" : "s"}`);
    if (targetBias === "Bullish" && (activeObs > 0 || activeFvgs > 0)) l3Bull += 8;
    if (targetBias === "Bearish" && (activeObs > 0 || activeFvgs > 0)) l3Bear += 8;
  }

  // Real HTF liquidity anchors (PDH/PDL, PWH/PWL, Asian Range High/Low)
  if (htfAnchors) {
    l3Tools.push("PDH/PDL · PWH/PWL · Asian");
    for (const sw of htfAnchors.recentSweeps.slice(0, 2)) {
      if (sw.directionBias === "Bullish") {
        l3Bull += 16;
        l3Evidence.push(`HTF anchor sweep: ${sw.note}`);
      } else {
        l3Bear += 16;
        l3Evidence.push(`HTF anchor sweep: ${sw.note}`);
      }
    }
    if (htfAnchors.wallCheck.blockedIntoWall && htfAnchors.wallCheck.warning) {
      if (targetBias === "Bullish") l3Bear += 26;
      if (targetBias === "Bearish") l3Bull += 26;
      l3Evidence.push(htfAnchors.wallCheck.warning);
    } else if (htfAnchors.drawOnLiquidity) {
      l3Evidence.push(
        `Draw on liquidity: ${htfAnchors.drawOnLiquidity.label} (${htfAnchors.drawOnLiquidity.distancePct}% away)`
      );
    }
  }

  const l3Bias: SignalBias =
    l3Bull >= l3Bear + 12 ? "Bullish" : l3Bear >= l3Bull + 12 ? "Bearish" : "Neutral";
  const l3RawScore =
    targetBias === "Bullish"
      ? 50 + (l3Bull - l3Bear) * 0.72
      : targetBias === "Bearish"
        ? 50 + (l3Bear - l3Bull) * 0.72
        : Math.max(l3Bull, l3Bear);
  const l3Score = clamp(l3RawScore, 15, 97);
  const l3Status = voteFromBiasAndScore(targetBias, l3Bias, l3Score);
  const level3: ConfirmationLevelResult = {
    id: "L3_ICT_SMC",
    levelNumber: 3,
    label: "Level 3 · ICT & Smart Money (SMC)",
    discipline: "Order Blocks, FVG & Liquidity",
    toolsUsed: l3Tools,
    bias: l3Bias,
    score: l3Score,
    status: l3Status,
    summary:
      l3Status === "CONFIRMS"
        ? `Smart-money footprints (${zoneStr.toLowerCase()}, OB/FVG/sweep) support ${action}.`
        : l3Status === "CONFLICTS"
          ? `ICT/SMC leans ${l3Bias.toLowerCase()} — institutional positioning disagrees with ${action}.`
          : `No clean OB/FVG/sweep confirmation lining up right now.`,
    evidence:
      l3Evidence.length > 0
        ? l3Evidence.slice(0, 4)
        : ["ICT/SMC structure awaiting sweep or displacement."],
  };

  // =========================================================================
  // COMPARE ALL 3 LEVELS
  // =========================================================================
  const levels: [ConfirmationLevelResult, ConfirmationLevelResult, ConfirmationLevelResult] = [
    level1,
    level2,
    level3,
  ];
  const confirmingCount = levels.filter((l) => l.status === "CONFIRMS").length;
  const neutralCount = levels.filter((l) => l.status === "NEUTRAL").length;
  const conflictingCount = levels.filter((l) => l.status === "CONFLICTS").length;
  const rawCombinedScore = level1.score * 0.3 + level2.score * 0.3 + level3.score * 0.4;
  const combinedScore = clamp(rawCombinedScore - Math.max(0, calibrationPenaltyPoints), 0, 100);

  const conflictDetails: string[] = [];
  if (hardBlocked && hardBlockReason) {
    conflictDetails.push(`Hard risk/regime filter active: ${hardBlockReason}`);
  }
  if (eventBlackout?.blackoutActive) {
    conflictDetails.push(eventBlackout.reason);
  }
  if (htfAnchors?.wallCheck.blockedIntoWall && htfAnchors.wallCheck.warning) {
    conflictDetails.push(htfAnchors.wallCheck.warning);
  }
  if (externalFlow?.vetoActive && externalFlow.vetoReason) {
    conflictDetails.push(externalFlow.vetoReason);
  }
  if (devilsAdvocate?.source === "ai_model" && devilsAdvocate.verdict === "SKIP_TRAP") {
    conflictDetails.push(`AI Devil's Advocate flagged SKIP_TRAP: ${devilsAdvocate.bearCaseAgainstSetup[0] || "Trap risk too high."}`);
  }
  if (calibrationPenaltyPoints > 0 && calibrationNote) {
    conflictDetails.push(`Historical calibration penalty (-${calibrationPenaltyPoints} pts): ${calibrationNote}`);
  }
  for (const lvl of levels) {
    if (lvl.status === "CONFLICTS") {
      conflictDetails.push(`${lvl.label} disagrees (${lvl.bias} vs ${action}).`);
    }
  }
  if (typeof riskRewardRatio === "number" && Number.isFinite(riskRewardRatio) && riskRewardRatio < 1.5 && action !== "NO TRADE") {
    conflictDetails.push(`Risk/Reward (${riskRewardRatio.toFixed(2)}R) is below strict selective threshold (1.50R).`);
  }

  const hardVetoActive =
    hardBlocked ||
    Boolean(eventBlackout?.blackoutActive) ||
    Boolean(htfAnchors?.wallCheck.blockedIntoWall) ||
    Boolean(externalFlow?.vetoActive) ||
    (devilsAdvocate?.source === "ai_model" && devilsAdvocate.verdict === "SKIP_TRAP");

  const offSessionNoSweep =
    Boolean(htfAnchors) &&
    !htfAnchors!.isHighLiquidityWindow &&
    htfAnchors!.recentSweeps.length === 0;

  let readiness: ThreeLevelReadiness = "STAND_DOWN";
  let agreementLabel = "Stand Down";
  let readyToPlace = false;
  let decisionSummary = "";

  if (action === "NO TRADE") {
    readiness = "STAND_DOWN";
    agreementLabel = "No Trade Setup";
    decisionSummary = "There is no clean directional edge across all three lenses — staying flat protects capital.";
  } else if (hardVetoActive) {
    readiness = "SKIP_CONFLICT";
    agreementLabel = `${confirmingCount}/3 Vetoed — Stand Aside`;
    decisionSummary = conflictDetails[0] || `Blocked by hard institutional veto (${hardBlockReason || "unfavorable backdrop"}).`;
  } else if (
    confirmingCount === 3 &&
    combinedScore >= 72 &&
    !offSessionNoSweep &&
    (riskRewardRatio === null || riskRewardRatio === undefined || riskRewardRatio >= 1.5) &&
    !(devilsAdvocate?.source === "ai_model" && devilsAdvocate.verdict === "WAIT_BETTER_ENTRY")
  ) {
    readiness = "READY_TO_PLACE";
    agreementLabel = "3/3 Selective — Ready";
    readyToPlace = true;
    decisionSummary = `All three independent lenses agree on ${action} (${combinedScore}/100) with clear HTF room, aligned external flow, and active liquidity.`;
  } else if (conflictingCount >= 2 || confirmingCount === 0) {
    readiness = "SKIP_CONFLICT";
    agreementLabel = `${confirmingCount}/3 Conflict — Skip`;
    decisionSummary = `Too much disagreement between levels (${conflictingCount} conflicting). Skip this setup — do not force a trade when the chart argues with itself.`;
  } else {
    readiness = "WAIT_CONFIRMATION";
    agreementLabel = offSessionNoSweep
      ? `${confirmingCount}/3 Off-Session — Wait`
      : `${confirmingCount}/3 Selective — Wait`;
    decisionSummary = offSessionNoSweep
      ? `${htfAnchors!.killzoneLabel} without a liquidity sweep — wait for London/NY killzone expansion.`
      : `${confirmingCount} of 3 levels support ${action} (${combinedScore}/100)${
          conflictingCount > 0 ? `, while ${conflictingCount} pushes back` : ""
        }. Stay patient until all gates clear (NO TRADE is the default).`;
  }

  return {
    computedAt: nowIso,
    targetAction: action,
    levels,
    confirmingCount,
    neutralCount,
    conflictingCount,
    combinedScore,
    readiness,
    agreementLabel,
    readyToPlace,
    conflictDetails,
    decisionSummary,
  };
}

/**
 * Pure Live Market Check-In evaluator.
 * Checks whether a scanned or saved signal is still safe to place, already missed,
 * invalidated by a stop breach, hit TP, or swept liquidity against it.
 */
export function evaluateSignalLiveCheckIn(params: {
  symbol: string;
  action: "BUY" | "SELL" | "NO TRADE";
  priceAtScan: number | null;
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2?: number | null;
  takeProfit3?: number | null;
  invalidationLevel?: number | null;
  livePrice: number | null;
  recentHigh?: number | null;
  recentLow?: number | null;
  atr?: number | null;
  spreadBps?: number | null;
  recentSweeps?: string[];
  dataAgeMinutes?: number | null;
  provider?: string;
  checkedAt?: string;
}): LiveMarketCheckInResult {
  const {
    symbol,
    action,
    priceAtScan,
    entryLow,
    entryHigh,
    stopLoss,
    takeProfit1,
    takeProfit2 = null,
    takeProfit3 = null,
    invalidationLevel = null,
    livePrice,
    recentHigh = null,
    recentLow = null,
    atr = null,
    spreadBps = null,
    recentSweeps = [],
    dataAgeMinutes = 0,
    provider = "Live Feed",
    checkedAt = new Date().toISOString(),
  } = params;

  const pipSize = inferPipSizeForSymbol(symbol, livePrice ?? priceAtScan);
  const toPips = (diff: number) => Number((diff / Math.max(1e-9, pipSize)).toFixed(1));
  const dataFreshness: "live" | "delayed" | "stale" =
    typeof dataAgeMinutes === "number" && dataAgeMinutes > 30
      ? "stale"
      : typeof dataAgeMinutes === "number" && dataAgeMinutes > 8
        ? "delayed"
        : "live";

  if (action === "NO TRADE") {
    return {
      checkedAt,
      verdict: "NO_SETUP",
      verdictLabel: "No Setup",
      safeToPlace: false,
      headline: "Stand-down observation — no entry to execute",
      detail: "This instrument was scanned with no valid directional setup. Watching only for a future shift.",
      livePrice,
      priceAtScan,
      distanceToEntryPips: null,
      distanceToEntryAtr: null,
      priceDriftSinceScanPips:
        livePrice !== null && priceAtScan !== null ? toPips(livePrice - priceAtScan) : null,
      liquidityAlert: null,
      missedReason: null,
      provider,
      dataFreshness,
      spreadBps,
      atr,
    };
  }

  if (livePrice === null || !Number.isFinite(livePrice) || livePrice <= 0 || dataFreshness === "stale") {
    return {
      checkedAt,
      verdict: "STALE_DATA",
      verdictLabel: "Stale / No Feed",
      safeToPlace: false,
      headline: "Live quote stale or unavailable — do not place blind",
      detail: `Market feed for ${symbol} could not confirm a fresh live price. Re-check once live candles reconnect.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips: null,
      distanceToEntryAtr: null,
      priceDriftSinceScanPips: null,
      liquidityAlert: null,
      missedReason: "Cannot verify current price vs entry zone.",
      provider,
      dataFreshness: "stale",
      spreadBps,
      atr,
    };
  }

  const low = entryLow !== null && entryHigh !== null ? Math.min(entryLow, entryHigh) : entryLow ?? entryHigh ?? priceAtScan ?? livePrice;
  const high = entryLow !== null && entryHigh !== null ? Math.max(entryLow, entryHigh) : entryHigh ?? entryLow ?? priceAtScan ?? livePrice;
  const entryMid = (low + high) / 2;
  const refAtr = typeof atr === "number" && atr > 0 ? atr : Math.max(pipSize * 15, Math.abs(entryMid - (stopLoss ?? entryMid - pipSize * 20)) * 0.65);

  const distRaw = livePrice >= low && livePrice <= high ? 0 : livePrice < low ? low - livePrice : livePrice - high;
  const distanceToEntryPips = toPips(distRaw);
  const distanceToEntryAtr = Number((distRaw / Math.max(1e-9, refAtr)).toFixed(2));
  const priceDriftSinceScanPips =
    priceAtScan !== null ? toPips(livePrice - priceAtScan) : null;

  const effInv = invalidationLevel ?? stopLoss;
  const obsHigh = recentHigh !== null ? Math.max(livePrice, recentHigh) : livePrice;
  const obsLow = recentLow !== null ? Math.min(livePrice, recentLow) : livePrice;

  const checkLiquidityWarning = (): string | null => {
    const adversePattern =
      action === "BUY" ? /(buy-side|bsl|eqh|sweep high|bear)/i : /(sell-side|ssl|eql|sweep low|bull)/i;
    const hit = recentSweeps.find((sw) => adversePattern.test(sw));
    if (hit) return `Opposing liquidity alert: ${hit}`;
    return null;
  };
  const liquidityAlert = checkLiquidityWarning();

  if (action === "BUY") {
    // 1. SL / Invalidation breached
    if (effInv !== null && obsLow <= effInv) {
      return {
        checkedAt,
        verdict: "SL_BREACHED",
        verdictLabel: "Do Not Place · Invalid",
        safeToPlace: false,
        headline: "Stop loss / invalidation breached — do not place",
        detail: `Price traded down to ${fmtPrice(obsLow)}, taking out the invalidation at ${fmtPrice(effInv)}. This buy thesis is broken; step aside and re-scan.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips,
        distanceToEntryAtr,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: "Invalidation level breached before clean continuation.",
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }

    // 2. TP milestones hit
    if (takeProfit3 !== null && obsHigh >= takeProfit3) {
      return {
        checkedAt,
        verdict: "TP3_HIT",
        verdictLabel: "TP3 Hit · Done",
        safeToPlace: false,
        headline: "Missed / completed — price already reached TP3",
        detail: `Live high ${fmtPrice(obsHigh)} already cleared TP3 (${fmtPrice(takeProfit3)}). The move is finished; chasing here kills your R:R.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips,
        distanceToEntryAtr,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: "Price completed full target run to TP3.",
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }
    if (takeProfit2 !== null && obsHigh >= takeProfit2) {
      return {
        checkedAt,
        verdict: "TP2_HIT",
        verdictLabel: "TP2 Hit · Missed",
        safeToPlace: false,
        headline: "Do not chase — price already cleared TP2",
        detail: `Live high ${fmtPrice(obsHigh)} already reached TP2 (${fmtPrice(takeProfit2)}). Wait for a fresh pullback setup instead of buying late.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips,
        distanceToEntryAtr,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: "Already ran to TP2 without you.",
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }
    if (takeProfit1 !== null && obsHigh >= takeProfit1) {
      return {
        checkedAt,
        verdict: "TP1_HIT",
        verdictLabel: "TP1 Hit · Late",
        safeToPlace: false,
        headline: "Missed entry — price already tapped TP1",
        detail: `High reached ${fmtPrice(obsHigh)} past TP1 (${fmtPrice(takeProfit1)}). If already in, manage partials; if not filled yet, skip it.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips,
        distanceToEntryAtr,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: "TP1 already touched before entry.",
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }

    // 3. Ran away above entry (> 0.85 ATR or >= 55% of way to TP1)
    if (livePrice > high) {
      const progressToTp1 =
        takeProfit1 !== null && takeProfit1 > high
          ? (livePrice - high) / Math.max(1e-9, takeProfit1 - high)
          : 0;
      if (distanceToEntryAtr >= 0.9 || progressToTp1 >= 0.55) {
        return {
          checkedAt,
          verdict: "MISSED_ENTRY",
          verdictLabel: "Missed Entry",
          safeToPlace: false,
          headline: `Missed entry — price ran ${distanceToEntryPips} pips (${distanceToEntryAtr} ATR) away`,
          detail: `Spot (${fmtPrice(livePrice)}) has already pushed ${Math.round(Math.max(progressToTp1 * 100, 0))}% toward TP1 without you. Don't chase green candles — wait for a return to ${fmtPrice(low)}–${fmtPrice(high)}.`,
          livePrice,
          priceAtScan,
          distanceToEntryPips,
          distanceToEntryAtr,
          priceDriftSinceScanPips,
          liquidityAlert,
          missedReason: `Ran ${distanceToEntryPips} pips above entry zone.`,
          provider,
          dataFreshness,
          spreadBps,
          atr: refAtr,
        };
      }
      if (liquidityAlert) {
        return {
          checkedAt,
          verdict: "LIQUIDITY_SWEPT",
          verdictLabel: "Liquidity Alert",
          safeToPlace: false,
          headline: "Opposing liquidity swept — re-check before placing",
          detail: `${liquidityAlert}. Spot is ${distanceToEntryPips} pips above entry; wait to confirm buyers reclaim structure cleanly.`,
          livePrice,
          priceAtScan,
          distanceToEntryPips,
          distanceToEntryAtr,
          priceDriftSinceScanPips,
          liquidityAlert,
          missedReason: null,
          provider,
          dataFreshness,
          spreadBps,
          atr: refAtr,
        };
      }
      return {
        checkedAt,
        verdict: "WAIT_PULLBACK",
        verdictLabel: "Wait · Pullback",
        safeToPlace: true,
        headline: `Wait for pullback (${distanceToEntryPips} pips above zone)`,
        detail: `Live price ${fmtPrice(livePrice)} sits slightly above your buy zone (${fmtPrice(low)}–${fmtPrice(high)}). Let price come to you rather than market-buying high.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips,
        distanceToEntryAtr,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: null,
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }

    // 4. Inside entry zone
    if (livePrice >= low && livePrice <= high) {
      if (liquidityAlert) {
        return {
          checkedAt,
          verdict: "LIQUIDITY_SWEPT",
          verdictLabel: "At Zone · Liquidity Check",
          safeToPlace: false,
          headline: "Price in zone, but opposing liquidity just swept — confirm first",
          detail: `Spot (${fmtPrice(livePrice)}) is in the buy zone, yet ${liquidityAlert}. Demand a lower-timeframe rejection candle before clicking buy.`,
          livePrice,
          priceAtScan,
          distanceToEntryPips: 0,
          distanceToEntryAtr: 0,
          priceDriftSinceScanPips,
          liquidityAlert,
          missedReason: null,
          provider,
          dataFreshness,
          spreadBps,
          atr: refAtr,
        };
      }
      return {
        checkedAt,
        verdict: "AT_ENTRY",
        verdictLabel: "At Entry Zone",
        safeToPlace: true,
        headline: "Price is right inside the buy entry zone",
        detail: `Spot (${fmtPrice(livePrice)}) sits inside ${fmtPrice(low)}–${fmtPrice(high)}. Verify your 3-level confirmation and lower-timeframe rejection before placing.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips: 0,
        distanceToEntryAtr: 0,
        priceDriftSinceScanPips,
        liquidityAlert: null,
        missedReason: null,
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }

    // 5. Below entry zone (still above SL) — drawdown / deeper discount
    return {
      checkedAt,
      verdict: "ACTIVE_DRAWDOWN",
      verdictLabel: "Deep Retest",
      safeToPlace: false,
      headline: `Price dipped ${distanceToEntryPips} pips below zone — watch SL closely`,
      detail: `Spot (${fmtPrice(livePrice)}) slipped under the entry band toward SL (${fmtPrice(stopLoss)}). Wait for a reclaim above ${fmtPrice(low)} before adding any risk.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips,
      distanceToEntryAtr,
      priceDriftSinceScanPips,
      liquidityAlert,
      missedReason: null,
      provider,
      dataFreshness,
      spreadBps,
      atr: refAtr,
    };
  }

  // SELL branch
  if (effInv !== null && obsHigh >= effInv) {
    return {
      checkedAt,
      verdict: "SL_BREACHED",
      verdictLabel: "Do Not Place · Invalid",
      safeToPlace: false,
      headline: "Stop loss / invalidation breached — do not place",
      detail: `Price spiked up to ${fmtPrice(obsHigh)}, breaking invalidation at ${fmtPrice(effInv)}. The sell idea is invalid — step aside and re-scan.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips,
      distanceToEntryAtr,
      priceDriftSinceScanPips,
      liquidityAlert,
      missedReason: "Invalidation level breached before clean continuation.",
      provider,
      dataFreshness,
      spreadBps,
      atr: refAtr,
    };
  }
  if (takeProfit3 !== null && obsLow <= takeProfit3) {
    return {
      checkedAt,
      verdict: "TP3_HIT",
      verdictLabel: "TP3 Hit · Done",
      safeToPlace: false,
      headline: "Missed / completed — price already reached TP3",
      detail: `Live low ${fmtPrice(obsLow)} already cleared TP3 (${fmtPrice(takeProfit3)}). The sell move played out — do not short the floor.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips,
      distanceToEntryAtr,
      priceDriftSinceScanPips,
      liquidityAlert,
      missedReason: "Price completed full target run to TP3.",
      provider,
      dataFreshness,
      spreadBps,
      atr: refAtr,
    };
  }
  if (takeProfit2 !== null && obsLow <= takeProfit2) {
    return {
      checkedAt,
      verdict: "TP2_HIT",
      verdictLabel: "TP2 Hit · Missed",
      safeToPlace: false,
      headline: "Do not chase — price already cleared TP2",
      detail: `Live low ${fmtPrice(obsLow)} already reached TP2 (${fmtPrice(takeProfit2)}). Wait for a fresh retracement setup.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips,
      distanceToEntryAtr,
      priceDriftSinceScanPips,
      liquidityAlert,
      missedReason: "Already ran to TP2 without you.",
      provider,
      dataFreshness,
      spreadBps,
      atr: refAtr,
    };
  }
  if (takeProfit1 !== null && obsLow <= takeProfit1) {
    return {
      checkedAt,
      verdict: "TP1_HIT",
      verdictLabel: "TP1 Hit · Late",
      safeToPlace: false,
      headline: "Missed entry — price already tapped TP1",
      detail: `Low reached ${fmtPrice(obsLow)} past TP1 (${fmtPrice(takeProfit1)}). Manage partials if already filled; skip if waiting for entry.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips,
      distanceToEntryAtr,
      priceDriftSinceScanPips,
      liquidityAlert,
      missedReason: "TP1 already touched before entry.",
      provider,
      dataFreshness,
      spreadBps,
      atr: refAtr,
    };
  }
  if (livePrice < low) {
    const progressToTp1 =
      takeProfit1 !== null && takeProfit1 < low
        ? (low - livePrice) / Math.max(1e-9, low - takeProfit1)
        : 0;
    if (distanceToEntryAtr >= 0.9 || progressToTp1 >= 0.55) {
      return {
        checkedAt,
        verdict: "MISSED_ENTRY",
        verdictLabel: "Missed Entry",
        safeToPlace: false,
        headline: `Missed entry — price dropped ${distanceToEntryPips} pips (${distanceToEntryAtr} ATR) away`,
        detail: `Spot (${fmtPrice(livePrice)}) already moved ${Math.round(Math.max(progressToTp1 * 100, 0))}% toward TP1. Do not chase red candles — wait for a retrace to ${fmtPrice(low)}–${fmtPrice(high)}.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips,
        distanceToEntryAtr,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: `Ran ${distanceToEntryPips} pips below entry zone.`,
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }
    if (liquidityAlert) {
      return {
        checkedAt,
        verdict: "LIQUIDITY_SWEPT",
        verdictLabel: "Liquidity Alert",
        safeToPlace: false,
        headline: "Opposing liquidity swept — re-check before placing",
        detail: `${liquidityAlert}. Spot is ${distanceToEntryPips} pips below entry; confirm sellers still control structure before entering.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips,
        distanceToEntryAtr,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: null,
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }
    return {
      checkedAt,
      verdict: "WAIT_PULLBACK",
      verdictLabel: "Wait · Pullback",
      safeToPlace: true,
      headline: `Wait for retrace up (${distanceToEntryPips} pips below zone)`,
      detail: `Live price ${fmtPrice(livePrice)} sits slightly below your sell zone (${fmtPrice(low)}–${fmtPrice(high)}). Let price pull back into supply before executing.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips,
      distanceToEntryAtr,
      priceDriftSinceScanPips,
      liquidityAlert,
      missedReason: null,
      provider,
      dataFreshness,
      spreadBps,
      atr: refAtr,
    };
  }
  if (livePrice >= low && livePrice <= high) {
    if (liquidityAlert) {
      return {
        checkedAt,
        verdict: "LIQUIDITY_SWEPT",
        verdictLabel: "At Zone · Liquidity Check",
        safeToPlace: false,
        headline: "Price in zone, but opposing liquidity swept — confirm first",
        detail: `Spot (${fmtPrice(livePrice)}) is inside the sell zone, yet ${liquidityAlert}. Wait for an upper-wick rejection before shorting.`,
        livePrice,
        priceAtScan,
        distanceToEntryPips: 0,
        distanceToEntryAtr: 0,
        priceDriftSinceScanPips,
        liquidityAlert,
        missedReason: null,
        provider,
        dataFreshness,
        spreadBps,
        atr: refAtr,
      };
    }
    return {
      checkedAt,
      verdict: "AT_ENTRY",
      verdictLabel: "At Entry Zone",
      safeToPlace: true,
      headline: "Price is right inside the sell entry zone",
      detail: `Spot (${fmtPrice(livePrice)}) sits inside ${fmtPrice(low)}–${fmtPrice(high)}. Confirm all 3 levels and look for rejection before placing.`,
      livePrice,
      priceAtScan,
      distanceToEntryPips: 0,
      distanceToEntryAtr: 0,
      priceDriftSinceScanPips,
      liquidityAlert: null,
      missedReason: null,
      provider,
      dataFreshness,
      spreadBps,
      atr: refAtr,
    };
  }
  return {
    checkedAt,
    verdict: "ACTIVE_DRAWDOWN",
    verdictLabel: "Deep Retest",
    safeToPlace: false,
    headline: `Price pushed ${distanceToEntryPips} pips above sell zone — watch SL closely`,
    detail: `Spot (${fmtPrice(livePrice)}) pushed above the sell band toward SL (${fmtPrice(stopLoss)}). Wait for sellers to close back below ${fmtPrice(high)}.`,
    livePrice,
    priceAtScan,
    distanceToEntryPips,
    distanceToEntryAtr,
    priceDriftSinceScanPips,
    liquidityAlert,
    missedReason: null,
    provider,
    dataFreshness,
    spreadBps,
    atr: refAtr,
  };
}

/**
 * Generates an authentic, calm human-trader desk read grounded strictly in verified metrics.
 * No robotic telemetry, no hype, no profit guarantees.
 */
export function buildHumanTraderNarrative(params: {
  symbol: string;
  timeframe: string;
  action: "BUY" | "SELL" | "NO TRADE";
  entryZoneText: string;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  riskRewardRatio: number | null;
  tradingSession: string;
  currentZone?: string | null;
  latestEvent?: string | null;
  macroCautionReason?: string | null;
  mistakeWarnings?: string[];
  threeLevel: ThreeLevelConfirmationReport;
  liveCheckIn?: LiveMarketCheckInResult | null;
}): HumanTraderRead {
  const {
    symbol,
    timeframe,
    action,
    entryZoneText,
    stopLoss,
    takeProfit1,
    takeProfit2,
    riskRewardRatio,
    tradingSession,
    currentZone,
    latestEvent,
    macroCautionReason,
    mistakeWarnings = [],
    threeLevel,
    liveCheckIn,
  } = params;

  const [l1, l2, l3] = threeLevel.levels;
  const rrText =
    typeof riskRewardRatio === "number" && Number.isFinite(riskRewardRatio)
      ? `${riskRewardRatio.toFixed(2)}R`
      : "unconfirmed R:R";

  const missedOrDead =
    liveCheckIn &&
    (liveCheckIn.verdict === "MISSED_ENTRY" ||
      liveCheckIn.verdict === "SL_BREACHED" ||
      liveCheckIn.verdict === "TP1_HIT" ||
      liveCheckIn.verdict === "TP2_HIT" ||
      liveCheckIn.verdict === "TP3_HIT");

  const toneLabel: HumanTraderRead["toneLabel"] = missedOrDead
    ? "Missed — Do Not Chase"
    : threeLevel.readyToPlace
      ? "Confident & Patient"
      : threeLevel.readiness === "WAIT_CONFIRMATION"
        ? "Selective — Wait"
        : "Cautious — Stand Aside";

  const openingRead =
    action === "NO TRADE"
      ? `Looking at ${symbol} on the ${timeframe} during ${tradingSession}, there's honestly nothing clean enough here to put real money behind. Price is ${currentZone ? `hovering in ${currentZone.toLowerCase()}` : "chopping without commitment"}, and my instinct after years on the desk is simple: no setup means no trade.`
      : `Looking at ${symbol} on the ${timeframe} (${tradingSession}), the chart is leaning ${action === "BUY" ? "higher" : "lower"} right now — ${latestEvent && latestEvent !== "None" ? `the latest footprint I'm paying attention to is ${latestEvent}` : "price is trying to build directional control"}${currentZone ? `, sitting in ${currentZone.toLowerCase()} territory` : ""}.`;

  const threeLevelTake = (() => {
    if (action === "NO TRADE") {
      return `When I line up all three lenses side by side — indicators (${l1.bias}), price action/flow (${l2.bias}), and ICT/SMC (${l3.bias}) — they aren't telling one coherent story. Passing here saves both capital and mental energy for the A+ move.`;
    }
    if (threeLevel.confirmingCount === 3) {
      return `Here's why I like this one: all three checks are actually singing the same tune. Classical indicators lean ${l1.bias.toLowerCase()}, tape structure & flow back it (${l2.bias.toLowerCase()}), and smart-money footprints (${l3.bias.toLowerCase()}) agree. You don't get 3-for-3 alignment every scan.`;
    }
    if (threeLevel.confirmingCount === 2) {
      const outlier = threeLevel.levels.find((l) => l.status !== "CONFIRMS");
      return `Two of my three lenses back the ${action.toLowerCase()}, which puts this on my radar — not my market-order button. ${outlier ? `The hold-up is ${outlier.label.replace(/^Level \d+ · /, "")} (${outlier.bias.toLowerCase()}).` : ""} When one lens is still dragging its feet, I size down or wait for it to flip.`;
    }
    return `If I'm being brutally honest with myself, I wouldn't take this blindly. Indicators say ${l1.bias.toLowerCase()}, structure says ${l2.bias.toLowerCase()}, and ICT/SMC says ${l3.bias.toLowerCase()}. That kind of disagreement usually chops traders up in the middle of the range.`;
  })();

  const patienceAndTrigger = (() => {
    if (missedOrDead && liveCheckIn) {
      return `Right now, leave it alone. ${liveCheckIn.headline}. One of the fastest ways profitable traders give back a week of gains is chasing a setup after it already left the station or trying to catch a broken stop.`;
    }
    if (action === "NO TRADE") {
      return `I'd wait for a clean liquidity sweep followed by a real displacement candle and BOS before revisiting ${symbol}.`;
    }
    if (liveCheckIn?.verdict === "AT_ENTRY") {
      return `Price is actually sitting in the zone (${entryZoneText}) as we speak. Still, I don't click purely because price touched a line — I want a clean lower-timeframe rejection candle confirming ${action === "BUY" ? "buyers are defending" : "sellers are capping"} the area.`;
    }
    if (liveCheckIn?.verdict === "WAIT_PULLBACK") {
      return `Don't chase it here. My entry zone is ${entryZoneText} (${liveCheckIn.distanceToEntryPips ?? "a few"} pips away). Let the market come back to our price, or let it go without us.`;
    }
    return `My working area is ${entryZoneText}. I'd only pull the trigger on a calm retest with visible rejection — if price blasts straight through without pausing, I'll let the trade go.`;
  })();

  const invalidationAndPlan =
    action === "NO TRADE"
      ? `No active risk parameters — keep alerts on the outer range highs/lows and wait for cleaner session flow.`
      : `If I took this ${action}, I'm objectively wrong at ${fmtPrice(stopLoss)} — no moving the stop out of hope. First realistic check-point is TP1 (${fmtPrice(takeProfit1)}) where I like banking partials and removing stress, leaving a runner toward TP2 (${fmtPrice(takeProfit2)}) at roughly ${rrText}.${macroCautionReason ? ` Watch the calendar: ${macroCautionReason}.` : ""}`;

  const mindsetNote =
    mistakeWarnings.length > 0
      ? `Desk reminder from past mistakes: ${mistakeWarnings[0]}`
      : threeLevel.readyToPlace
        ? `Even on a 3/3 setup, risk strictly 1% max and accept that any single trade can still stop out. Our edge is discipline across 30+ setups, not being right on this one.`
        : `Protecting your drawdown during low-clarity tape is what actually keeps you in the game when the clean institutional setups show up.`;

  return {
    openingRead,
    threeLevelTake,
    patienceAndTrigger,
    invalidationAndPlan,
    mindsetNote,
    toneLabel,
    fullNote: [openingRead, threeLevelTake, patienceAndTrigger, invalidationAndPlan, mindsetNote].join("\n\n"),
  };
}
