import type { OHLCVBar, NormalizedInstrument } from "./marketData.js";
import { analyzeIctOnBars } from "./ictEngine.js";
import {
  DEFAULT_SCALPING_CONFIG,
  evaluateScalpingEntrySetup,
  extractScalpingDetections,
  normalizeScalpingTimeframe,
  type ScalpingBias,
  type ScalpingConfig,
} from "./scalpingCore.js";
import {
  summarizeTrades,
  type BacktestSessionFilter,
  type BacktestTradeRecord,
  type ScalpingBacktestResult,
} from "./scalpingBacktest.js";

export interface EngineBacktestParams {
  symbol: string;
  instrument: NormalizedInstrument;
  source: string;
  timeframe: string;
  bars: OHLCVBar[];
  config?: ScalpingConfig;
  spreadBps?: number;
  commissionBps?: number;
  slippageBps?: number;
  sessionFilter?: BacktestSessionFilter;
  maxHoldBars?: number;
  fillWindowMinutes?: number;
  warmupBars?: number;
}

const DEFAULT_MAX_HOLD = 36;
const DEFAULT_FILL_WINDOW_MIN = 90;
const DEFAULT_WARMUP = 90;

function timeframeMinutes(tf: string): number {
  const map: Record<string, number> = { "1m": 1, "3m": 3, "5m": 5, "15m": 15, "30m": 30, "1h": 60, "4h": 240, "1d": 1440 };
  return map[tf] ?? 5;
}

function sessionOf(ms: number): "asian" | "london" | "new_york" {
  const hr = new Date(ms).getUTCHours();
  if (hr >= 12 && hr < 21) return "new_york";
  if (hr >= 7 && hr < 12) return "london";
  return "asian";
}

function sessionAllowed(ms: number, filter: BacktestSessionFilter): boolean {
  if (filter === "all") return true;
  if (filter === "kill_zones") {
    const hr = new Date(ms).getUTCHours();
    return (hr >= 7 && hr < 10) || (hr >= 12 && hr < 16);
  }
  return sessionOf(ms) === filter;
}

function biasOf(trend: string): ScalpingBias {
  if (trend.startsWith("Bullish")) return "Bullish";
  if (trend.startsWith("Bearish")) return "Bearish";
  return "Neutral";
}

/**
 * Replays the engine that actually publishes signals, bar by bar, so the numbers a user reads in the
 * backtester describe the strategy they trade. The legacy causal model used different entry rules,
 * which made its statistics inapplicable to live signals.
 */
export function runEngineBacktest(params: EngineBacktestParams): ScalpingBacktestResult {
  const bars = params.bars;
  const timeframe = normalizeScalpingTimeframe(params.timeframe);
  const config = params.config ?? DEFAULT_SCALPING_CONFIG;
  const spreadBps = Math.max(0, params.spreadBps ?? 2);
  const commissionBps = Math.max(0, params.commissionBps ?? 4);
  const slippageBps = Math.max(0, params.slippageBps ?? 1);
  const roundTripCostPct = (spreadBps + commissionBps + slippageBps * 2) / 10_000;
  const sessionFilter = params.sessionFilter ?? "all";
  const maxHoldBars = Math.max(5, params.maxHoldBars ?? DEFAULT_MAX_HOLD);
  const warmup = Math.max(30, params.warmupBars ?? DEFAULT_WARMUP);
  const barMinutes = timeframeMinutes(timeframe);
  const fillWindowBars = Math.max(1, Math.round((params.fillWindowMinutes ?? DEFAULT_FILL_WINDOW_MIN) / barMinutes));
  const splitIdx = Math.floor(bars.length * 0.7);

  const trades: BacktestTradeRecord[] = [];
  const reverseResults: number[] = [];
  const seenKeys = new Set<string>();
  let setupsIdentified = 0;
  let setupsFilled = 0;

  for (let i = warmup; i < bars.length - 2; i++) {
    if (!sessionAllowed(bars[i].time, sessionFilter)) continue;

    const report = analyzeIctOnBars({
      instrument: params.instrument,
      timeframe: timeframe as never,
      source: params.source,
      bars: bars.slice(0, i + 1),
      analysisMode: "ict_smc",
    });
    const detections = extractScalpingDetections(report);
    const bias = biasOf(report.marketStructure.trend);
    // The bar is mid-flight when the engine runs live, so anchor the setup inside the bar.
    const nowIso = new Date(bars[i].time + (barMinutes * 60_000) / 2).toISOString();
    const candidate = evaluateScalpingEntrySetup({
      symbol: params.symbol,
      timeframe,
      report,
      detections,
      htfBias: bias,
      overallBias: bias,
      spreadBps,
      config,
      nowIso,
    });

    if (!candidate.setupConfirmed || candidate.direction === "NO TRADE") continue;
    if (!candidate.dedupeKey || seenKeys.has(candidate.dedupeKey)) continue;
    if (
      candidate.stopLoss === null ||
      candidate.takeProfit === null ||
      candidate.entryLow === null ||
      candidate.entryHigh === null ||
      candidate.riskRewardRatio === null
    ) {
      continue;
    }
    seenKeys.add(candidate.dedupeKey);
    setupsIdentified += 1;

    const isBuy = candidate.direction === "BUY";
    const stopLoss = candidate.stopLoss;
    const takeProfit = candidate.takeProfit;
    // Limit order rests at the near edge of the entry zone for the duration of the setup window.
    const limitPrice = isBuy ? candidate.entryHigh : candidate.entryLow;

    let fillIdx = -1;
    for (let k = i + 1; k < Math.min(bars.length, i + 1 + fillWindowBars); k++) {
      const b = bars[k];
      if (isBuy ? b.low <= limitPrice : b.high >= limitPrice) {
        fillIdx = k;
        break;
      }
    }
    if (fillIdx < 0) continue;
    setupsFilled += 1;

    const riskDist = Math.abs(limitPrice - stopLoss);
    if (riskDist <= 0) continue;
    const costR = (limitPrice * roundTripCostPct) / riskDist;

    let exitIdx = Math.min(bars.length - 1, fillIdx + maxHoldBars);
    let outcome: BacktestTradeRecord["outcome"] = "TIMEOUT";
    let exitPrice = bars[exitIdx].close;
    let rawR = isBuy ? (exitPrice - limitPrice) / riskDist : (limitPrice - exitPrice) / riskDist;
    let reverseR: number | null = null;

    for (let k = fillIdx; k <= exitIdx; k++) {
      const b = bars[k];
      const hitSl = isBuy ? b.low <= stopLoss : b.high >= stopLoss;
      const hitTp = isBuy ? b.high >= takeProfit : b.low <= takeProfit;
      if (hitSl) {
        exitIdx = k;
        outcome = "LOSS";
        exitPrice = stopLoss;
        rawR = -1;
        break;
      }
      if (hitTp) {
        exitIdx = k;
        outcome = "WIN";
        exitPrice = takeProfit;
        rawR = Math.abs(takeProfit - limitPrice) / riskDist;
        break;
      }
    }

    // Diagnostic: what the mirrored trade would have returned. A persistently positive number here
    // means the engine's direction is systematically against the tape, not merely unlucky.
    {
      const mirroredR = isBuy ? (limitPrice - exitPrice) / riskDist : (exitPrice - limitPrice) / riskDist;
      reverseR = Number((mirroredR * -1).toFixed(3));
      reverseResults.push(reverseR);
    }

    trades.push({
      entryIdx: fillIdx,
      exitIdx,
      entryTime: bars[fillIdx].date,
      exitTime: bars[exitIdx].date,
      direction: candidate.direction as "BUY" | "SELL",
      setupModel: candidate.entryModel ?? "sweep_displacement",
      session: sessionOf(bars[fillIdx].time),
      entryPrice: Number(limitPrice.toFixed(limitPrice >= 100 ? 2 : 5)),
      stopLoss: Number(stopLoss.toFixed(stopLoss >= 100 ? 2 : 5)),
      takeProfit: Number(takeProfit.toFixed(takeProfit >= 100 ? 2 : 5)),
      exitPrice: Number(exitPrice.toFixed(exitPrice >= 100 ? 2 : 5)),
      outcome,
      rawR: Number(rawR.toFixed(2)),
      netR: Number((rawR - costR).toFixed(3)),
      holdBars: Math.max(1, exitIdx - fillIdx + 1),
      inSample: i < splitIdx,
    });
  }

  const overall = summarizeTrades(trades);
  const inSample = summarizeTrades(trades.filter((t) => t.inSample));
  const outOfSample = summarizeTrades(trades.filter((t) => !t.inSample));
  const reverseExpectancyR =
    reverseResults.length > 0
      ? Number((reverseResults.reduce((a, v) => a + v, 0) / reverseResults.length).toFixed(2))
      : null;

  const warnings: string[] = [];
  if (trades.length < 10) {
    warnings.push(`Only ${trades.length} closed trades in this window — treat every metric as exploratory.`);
  }
  if (inSample.trades >= 5 && outOfSample.trades >= 3 && inSample.expectancyR > 0.2 && outOfSample.expectancyR < 0) {
    warnings.push(`Out-of-sample expectancy (${outOfSample.expectancyR}R) turned negative vs in-sample (${inSample.expectancyR}R) — likely overfit or regime-sensitive.`);
  }
  if (outOfSample.trades > 0 && outOfSample.trades < 5) {
    warnings.push(`Small out-of-sample window (${outOfSample.trades} trades).`);
  }
  if (overall.expectancyR < 0 && reverseExpectancyR !== null && reverseExpectancyR > 0.15) {
    warnings.push(
      `Engine expectancy is negative (${overall.expectancyR}R) while the mirrored trade measures ${reverseExpectancyR}R — the entry direction is fighting the tape, so do not size up on these signals.`
    );
  }
  if (setupsIdentified > 0 && setupsFilled / setupsIdentified < 0.5) {
    warnings.push(
      `${setupsIdentified - setupsFilled} of ${setupsIdentified} setups never filled within the ${params.fillWindowMinutes ?? DEFAULT_FILL_WINDOW_MIN} minute window — the retracement entry misses most of what the engine identifies.`
    );
  }

  const bySession = (["asian", "london", "new_york"] as const).map((s) => ({
    key: s,
    ...summarizeTrades(trades.filter((t) => t.session === s)),
  }));
  const models = Array.from(new Set(trades.map((t) => t.setupModel)));
  const byModel = models.map((m) => ({
    key: m,
    ...summarizeTrades(trades.filter((t) => t.setupModel === m)),
  }));

  return {
    engine: "live",
    symbol: params.symbol,
    timeframe,
    provider: params.source,
    barsTested: bars.length,
    dataStart: bars[0]?.date ?? null,
    dataEnd: bars[bars.length - 1]?.date ?? null,
    assumptions: {
      slAtrBuffer: 0,
      targetRR: 0,
      spreadBps,
      commissionBps,
      slippageBps,
      sessionFilter,
      entryModel: "all",
      lookAheadProtected: true,
    },
    overall,
    inSample,
    outOfSample,
    overfittingWarning: warnings.length > 0 ? warnings.join(" ") : null,
    bySession,
    byModel,
    recentTrades: trades.slice(-30).reverse(),
  };
}
