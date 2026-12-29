import { computeHtfAnchors } from "./htfAnchors.js";
import type { OHLCVBar } from "./marketData.js";
import { inferPipSizeForSymbol } from "./signalConfirmation.js";

export type SignalOutcomeStatus =
  | "OPEN_PENDING"
  | "MISSED_EXPIRED"
  | "LOSS_SL"
  | "WIN_TP1"
  | "WIN_TP2"
  | "WIN_TP3"
  | "NO_TRADE_SKIP";

export interface SignalOutcomeGrade {
  gradedAt: string;
  status: SignalOutcomeStatus;
  resolved: boolean;
  entryFilled: boolean;
  fillPrice: number | null;
  exitPrice: number | null;
  realizedR: number | null;
  maePips: number | null; // worst adverse excursion after fill
  mfePips: number | null; // best favorable excursion after fill
  maeAtr: number | null;
  stopHuntFlag: boolean; // wicked out by <0.35 ATR then reached TP1+
  barsEvaluated: number;
  note: string;
}

export interface CalibrationBucket {
  key: string;
  label: string;
  sampleSize: number;
  wins: number;
  losses: number;
  missed: number;
  winRatePct: number;
  avgR: number;
  expectancyR: number;
  avgMaeAtr: number | null;
  stopHuntRatePct: number;
  confidence: "insufficient" | "provisional" | "reliable";
  penaltyActive: boolean;
  advisory: string | null;
}

export interface VaultCalibrationReport {
  computedAt: string;
  totalGraded: number;
  resolvedCount: number;
  overall: CalibrationBucket;
  bySymbol: CalibrationBucket[];
  bySession: CalibrationBucket[];
  byCategory: CalibrationBucket[];
  byReadiness: CalibrationBucket[];
  weakCombos: CalibrationBucket[];
  stopBufferRecommendations: string[];
}

export interface WalkForwardReplayResult {
  symbol: string;
  timeframe: string;
  barsAnalyzed: number;
  spreadBps: number;
  tradesSimulated: number;
  wins: number;
  losses: number;
  winRatePct: number;
  profitFactor: number | null;
  avgR: number;
  expectancyR: number;
  maxDrawdownR: number;
  verdict: "POSITIVE_EDGE" | "MARGINAL" | "NEGATIVE_EDGE" | "INSUFFICIENT_SAMPLES";
  summary: string;
  recentTrades: Array<{
    time: string;
    action: "BUY" | "SELL";
    entry: number;
    sl: number;
    tp: number;
    result: "WIN" | "LOSS";
    rMultiple: number;
    reason: string;
  }>;
}

function round(val: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function calcAtr(bars: OHLCVBar[], period = 14): number | null {
  if (bars.length < 2) return null;
  const slice = bars.slice(-Math.max(period + 1, 15));
  const trs: number[] = [];
  for (let i = 1; i < slice.length; i++) {
    const h = slice[i].high;
    const l = slice[i].low;
    const pc = slice[i - 1].close;
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  if (trs.length === 0) return null;
  return trs.reduce((a, b) => a + b, 0) / trs.length;
}

/**
 * Pure, look-ahead-free outcome grader using ONLY bars strictly after scannedAt.
 * Tracks exact fill, TP1/TP2/TP3 vs SL, MAE/MFE, and stop-hunt reversals.
 */
export function gradeSignalAgainstBars(params: {
  symbol: string;
  action: "BUY" | "SELL" | "NO TRADE";
  scannedAtIso: string;
  entryLow: number | null;
  entryHigh: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  atr?: number | null;
  bars: OHLCVBar[];
  expiryHours?: number;
}): SignalOutcomeGrade {
  const nowIso = new Date().toISOString();
  if (params.action === "NO TRADE") {
    return {
      gradedAt: nowIso,
      status: "NO_TRADE_SKIP",
      resolved: true,
      entryFilled: false,
      fillPrice: null,
      exitPrice: null,
      realizedR: null,
      maePips: null,
      mfePips: null,
      maeAtr: null,
      stopHuntFlag: false,
      barsEvaluated: 0,
      note: "Signal was rightly marked NO TRADE.",
    };
  }

  const scanMs = Date.parse(params.scannedAtIso);
  const postBars = [...(params.bars || [])]
    .filter((b) => Number.isFinite(b.time) && b.time > (Number.isFinite(scanMs) ? scanMs : 0))
    .sort((a, b) => a.time - b.time);

  const eLow = params.entryLow;
  const eHigh = params.entryHigh;
  const sl = params.stopLoss;
  const tp1 = params.takeProfit1;
  const tp2 = params.takeProfit2;
  const tp3 = params.takeProfit3;

  if (
    eLow === null ||
    eHigh === null ||
    sl === null ||
    tp1 === null ||
    !Number.isFinite(eLow) ||
    !Number.isFinite(eHigh) ||
    !Number.isFinite(sl) ||
    !Number.isFinite(tp1)
  ) {
    return {
      gradedAt: nowIso,
      status: "OPEN_PENDING",
      resolved: false,
      entryFilled: false,
      fillPrice: null,
      exitPrice: null,
      realizedR: null,
      maePips: null,
      mfePips: null,
      maeAtr: null,
      stopHuntFlag: false,
      barsEvaluated: postBars.length,
      note: "Incomplete entry/SL/TP levels — cannot grade objectively.",
    };
  }

  const isBuy = params.action === "BUY";
  const pip = inferPipSizeForSymbol(params.symbol, (eLow + eHigh) / 2);
  const atr = params.atr && params.atr > 0 ? params.atr : calcAtr(params.bars) || Math.abs(eHigh - sl) * 0.8;
  const expiryMs = (params.expiryHours ?? 24) * 3600_000;

  let entryFilled = false;
  let fillPrice: number | null = null;
  let fillIdx = -1;
  let slHitIdx = -1;
  let tp1HitIdx = -1;
  let tp2HitIdx = -1;
  let tp3HitIdx = -1;
  let maxAdverse = 0;
  let maxFavorable = 0;
  let worstBeyondSl = 0;

  for (let i = 0; i < postBars.length; i++) {
    const b = postBars[i];
    if (!entryFilled) {
      // Stop filling if price hits TP1 first without touching entry (missed move)
      const ranToTp1First = isBuy ? b.high >= tp1 : b.low <= tp1;
      const touchedZone = b.low <= Math.max(eLow, eHigh) && b.high >= Math.min(eLow, eHigh);
      if (ranToTp1First && !touchedZone) {
        return {
          gradedAt: nowIso,
          status: "MISSED_EXPIRED",
          resolved: true,
          entryFilled: false,
          fillPrice: null,
          exitPrice: null,
          realizedR: null,
          maePips: null,
          mfePips: null,
          maeAtr: null,
          stopHuntFlag: false,
          barsEvaluated: i + 1,
          note: "Price reached TP1 without returning to the entry zone (missed setup).",
        };
      }
      if (touchedZone) {
        entryFilled = true;
        fillPrice = (Math.min(eLow, eHigh) + Math.max(eLow, eHigh)) / 2;
        fillIdx = i;
      } else if (Number.isFinite(scanMs) && b.time - scanMs > expiryMs) {
        return {
          gradedAt: nowIso,
          status: "MISSED_EXPIRED",
          resolved: true,
          entryFilled: false,
          fillPrice: null,
          exitPrice: null,
          realizedR: null,
          maePips: null,
          mfePips: null,
          maeAtr: null,
          stopHuntFlag: false,
          barsEvaluated: i + 1,
          note: `Entry zone untouched after ${params.expiryHours ?? 24}h — expired.`,
        };
      }
      continue;
    }

    // Track MAE / MFE after entry fill
    const fp = fillPrice!;
    if (isBuy) {
      maxAdverse = Math.max(maxAdverse, fp - b.low);
      maxFavorable = Math.max(maxFavorable, b.high - fp);
      if (b.low <= sl) {
        if (slHitIdx === -1) slHitIdx = i;
        worstBeyondSl = Math.max(worstBeyondSl, sl - b.low);
      }
      if (b.high >= tp1 && tp1HitIdx === -1) tp1HitIdx = i;
      if (tp2 !== null && b.high >= tp2 && tp2HitIdx === -1) tp2HitIdx = i;
      if (tp3 !== null && b.high >= tp3 && tp3HitIdx === -1) tp3HitIdx = i;
    } else {
      maxAdverse = Math.max(maxAdverse, b.high - fp);
      maxFavorable = Math.max(maxFavorable, fp - b.low);
      if (b.high >= sl) {
        if (slHitIdx === -1) slHitIdx = i;
        worstBeyondSl = Math.max(worstBeyondSl, b.high - sl);
      }
      if (b.low <= tp1 && tp1HitIdx === -1) tp1HitIdx = i;
      if (tp2 !== null && b.low <= tp2 && tp2HitIdx === -1) tp2HitIdx = i;
      if (tp3 !== null && b.low <= tp3 && tp3HitIdx === -1) tp3HitIdx = i;
    }
  }

  if (!entryFilled || fillPrice === null) {
    return {
      gradedAt: nowIso,
      status: "OPEN_PENDING",
      resolved: false,
      entryFilled: false,
      fillPrice: null,
      exitPrice: null,
      realizedR: null,
      maePips: null,
      mfePips: null,
      maeAtr: null,
      stopHuntFlag: false,
      barsEvaluated: postBars.length,
      note: "Awaiting price to return to planned entry zone.",
    };
  }

  const riskDist = Math.abs(fillPrice - sl);
  const maePips = round(maxAdverse / pip, 1);
  const mfePips = round(maxFavorable / pip, 1);
  const maeAtr = atr > 0 ? round(maxAdverse / atr, 2) : null;

  // Conservative tie-breaking: if SL and TP1 hit on the same bar, count SL first
  const hitSlBeforeTp1 = slHitIdx !== -1 && (tp1HitIdx === -1 || slHitIdx <= tp1HitIdx);
  if (hitSlBeforeTp1) {
    const stopHuntFlag =
      tp1HitIdx > slHitIdx && atr > 0 && worstBeyondSl <= atr * 0.35;
    return {
      gradedAt: nowIso,
      status: "LOSS_SL",
      resolved: true,
      entryFilled: true,
      fillPrice: round(fillPrice, 5),
      exitPrice: round(sl, 5),
      realizedR: -1,
      maePips,
      mfePips,
      maeAtr,
      stopHuntFlag,
      barsEvaluated: postBars.length - fillIdx,
      note: stopHuntFlag
        ? `Stop-hunt flagged: wicked ${round(worstBeyondSl / pip, 1)}p past SL (<0.35 ATR) then hit TP1.`
        : `Stopped out (-1.00R). MAE ${maePips}p · MFE ${mfePips}p.`,
    };
  }

  if (tp3HitIdx !== -1 && tp3 !== null && (slHitIdx === -1 || tp3HitIdx < slHitIdx)) {
    const r = riskDist > 0 ? round(Math.abs(tp3 - fillPrice) / riskDist, 2) : 0;
    return {
      gradedAt: nowIso,
      status: "WIN_TP3",
      resolved: true,
      entryFilled: true,
      fillPrice: round(fillPrice, 5),
      exitPrice: round(tp3, 5),
      realizedR: r,
      maePips,
      mfePips,
      maeAtr,
      stopHuntFlag: false,
      barsEvaluated: postBars.length - fillIdx,
      note: `Hit TP3 (+${r}R). MAE ${maePips}p before running.`,
    };
  }

  if (tp2HitIdx !== -1 && tp2 !== null && (slHitIdx === -1 || tp2HitIdx < slHitIdx)) {
    const r = riskDist > 0 ? round(Math.abs(tp2 - fillPrice) / riskDist, 2) : 0;
    return {
      gradedAt: nowIso,
      status: "WIN_TP2",
      resolved: true,
      entryFilled: true,
      fillPrice: round(fillPrice, 5),
      exitPrice: round(tp2, 5),
      realizedR: r,
      maePips,
      mfePips,
      maeAtr,
      stopHuntFlag: false,
      barsEvaluated: postBars.length - fillIdx,
      note: `Hit TP2 (+${r}R). MAE ${maePips}p before running.`,
    };
  }

  if (tp1HitIdx !== -1) {
    const r = riskDist > 0 ? round(Math.abs(tp1 - fillPrice) / riskDist, 2) : 0;
    return {
      gradedAt: nowIso,
      status: "WIN_TP1",
      resolved: true,
      entryFilled: true,
      fillPrice: round(fillPrice, 5),
      exitPrice: round(tp1, 5),
      realizedR: r,
      maePips,
      mfePips,
      maeAtr,
      stopHuntFlag: false,
      barsEvaluated: postBars.length - fillIdx,
      note: `Hit TP1 (+${r}R). MAE ${maePips}p before running.`,
    };
  }

  return {
    gradedAt: nowIso,
    status: "OPEN_PENDING",
    resolved: false,
    entryFilled: true,
    fillPrice: round(fillPrice, 5),
    exitPrice: null,
    realizedR: null,
    maePips,
    mfePips,
    maeAtr,
    stopHuntFlag: false,
    barsEvaluated: postBars.length - fillIdx,
    note: `Trade active (filled). Current MAE ${maePips}p · MFE ${mfePips}p.`,
  };
}

function summarizeBucket(
  key: string,
  label: string,
  grades: SignalOutcomeGrade[]
): CalibrationBucket {
  const wins = grades.filter(
    (g) => g.status === "WIN_TP1" || g.status === "WIN_TP2" || g.status === "WIN_TP3"
  ).length;
  const losses = grades.filter((g) => g.status === "LOSS_SL").length;
  const missed = grades.filter((g) => g.status === "MISSED_EXPIRED").length;
  const sampleSize = wins + losses;
  const winRatePct = sampleSize > 0 ? round((wins / sampleSize) * 100, 1) : 0;

  const rValues = grades
    .filter((g) => (g.status.startsWith("WIN_") || g.status === "LOSS_SL") && g.realizedR !== null)
    .map((g) => g.realizedR!);
  const avgR = rValues.length > 0 ? round(rValues.reduce((a, b) => a + b, 0) / rValues.length, 2) : 0;
  const expectancyR = avgR;

  const maeVals = grades.map((g) => g.maeAtr).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const avgMaeAtr = maeVals.length > 0 ? round(maeVals.reduce((a, b) => a + b, 0) / maeVals.length, 2) : null;

  const stopHunts = grades.filter((g) => g.stopHuntFlag).length;
  const stopHuntRatePct = losses > 0 ? round((stopHunts / losses) * 100, 1) : 0;

  const confidence: CalibrationBucket["confidence"] =
    sampleSize >= 30 ? "reliable" : sampleSize >= 10 ? "provisional" : "insufficient";

  const penaltyActive = sampleSize >= 10 && expectancyR < -0.15;
  let advisory: string | null = null;
  if (penaltyActive) {
    advisory = `Negative expectancy (${expectancyR}R over ${sampleSize} trades) — downgrade/avoid ${label} until rules improve.`;
  } else if (losses >= 4 && stopHuntRatePct >= 30) {
    advisory = `${stopHuntRatePct}% of losses on ${label} were stop-hunts (<0.35 ATR wick-outs) — widen SL buffer.`;
  }

  return {
    key,
    label,
    sampleSize,
    wins,
    losses,
    missed,
    winRatePct,
    avgR,
    expectancyR,
    avgMaeAtr,
    stopHuntRatePct,
    confidence,
    penaltyActive,
    advisory,
  };
}

export function computeVaultCalibrationReport(
  records: Array<{
    symbol: string;
    tradingSession: string;
    categoryLabel: string;
    threeLevel: { readiness: string };
    outcomeGrade?: SignalOutcomeGrade | null;
  }>
): VaultCalibrationReport {
  const withGrades = records.filter((r) => Boolean(r.outcomeGrade)) as Array<{
    symbol: string;
    tradingSession: string;
    categoryLabel: string;
    threeLevel: { readiness: string };
    outcomeGrade: SignalOutcomeGrade;
  }>;

  const allGrades = withGrades.map((r) => r.outcomeGrade);
  const overall = summarizeBucket("overall", "All Scanned Signals", allGrades);

  const groupBy = (keyFn: (r: (typeof withGrades)[number]) => string) => {
    const map = new Map<string, SignalOutcomeGrade[]>();
    for (const r of withGrades) {
      const k = keyFn(r) || "Unknown";
      const list = map.get(k) || [];
      list.push(r.outcomeGrade);
      map.set(k, list);
    }
    return [...map.entries()]
      .map(([k, list]) => summarizeBucket(k, k, list))
      .sort((a, b) => b.sampleSize - a.sampleSize || a.expectancyR - b.expectancyR);
  };

  const bySymbol = groupBy((r) => r.symbol);
  const bySession = groupBy((r) => r.tradingSession);
  const byCategory = groupBy((r) => r.categoryLabel);
  const byReadiness = groupBy((r) => r.threeLevel.readiness);

  const weakCombos = [...bySymbol, ...bySession, ...byCategory].filter((b) => b.penaltyActive);
  const stopBufferRecommendations = [...bySymbol, ...bySession]
    .filter((b) => b.losses >= 4 && b.stopHuntRatePct >= 30 && b.advisory)
    .map((b) => b.advisory!);

  return {
    computedAt: new Date().toISOString(),
    totalGraded: withGrades.length,
    resolvedCount: allGrades.filter((g) => g.resolved).length,
    overall,
    bySymbol,
    bySession,
    byCategory,
    byReadiness,
    weakCombos,
    stopBufferRecommendations,
  };
}

/**
 * Computes a calibration feedback penalty note for a specific symbol/session
 * once at least 10 real outcomes exist. Never overfits small samples.
 */
export function getCalibrationNoteForSignal(
  report: VaultCalibrationReport | null | undefined,
  symbol: string,
  session: string
): { penaltyPoints: number; note: string | null } {
  if (!report) return { penaltyPoints: 0, note: null };
  const symBucket = report.bySymbol.find((b) => b.key.toUpperCase() === symbol.toUpperCase());
  const sessBucket = report.bySession.find((b) => b.key.toLowerCase() === session.toLowerCase());
  const notes: string[] = [];
  let penaltyPoints = 0;

  if (symBucket && symBucket.sampleSize >= 10) {
    if (symBucket.expectancyR < -0.15) {
      penaltyPoints += 12;
      notes.push(`${symbol} historical expectancy is ${symBucket.expectancyR}R (${symBucket.sampleSize} graded, ${symBucket.winRatePct}% WR)`);
    } else if (symBucket.stopHuntRatePct >= 30 && symBucket.losses >= 4) {
      notes.push(`${symbol} shows ${symBucket.stopHuntRatePct}% stop-hunt losses — add extra SL buffer`);
    }
  }
  if (sessBucket && sessBucket.sampleSize >= 10 && sessBucket.expectancyR < -0.15) {
    penaltyPoints += 8;
    notes.push(`${session} session expectancy is ${sessBucket.expectancyR}R (${sessBucket.sampleSize} graded)`);
  }

  return {
    penaltyPoints,
    note: notes.length > 0 ? notes.join(". ") : null,
  };
}

function calcEmaSeries(values: number[], period: number): number[] {
  const out: number[] = [];
  const k = 2 / (period + 1);
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[i] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

/**
 * Strictly look-ahead-free walk-forward replay of DPX's core HTF-anchor +
 * trend pullback + liquidity sweep rule on historical OHLCV bars (with spread cost).
 */
export function runWalkForwardRuleReplay(params: {
  symbol: string;
  timeframe: string;
  bars: OHLCVBar[];
  spreadBps?: number;
  rrTarget?: number;
}): WalkForwardReplayResult {
  const bars = [...(params.bars || [])]
    .filter((b) => Number.isFinite(b.time) && Number.isFinite(b.close))
    .sort((a, b) => a.time - b.time);
  const spreadBps = params.spreadBps ?? 1.2;
  const rrTarget = params.rrTarget ?? 2.0;

  if (bars.length < 80) {
    return {
      symbol: params.symbol,
      timeframe: params.timeframe,
      barsAnalyzed: bars.length,
      spreadBps,
      tradesSimulated: 0,
      wins: 0,
      losses: 0,
      winRatePct: 0,
      profitFactor: null,
      avgR: 0,
      expectancyR: 0,
      maxDrawdownR: 0,
      verdict: "INSUFFICIENT_SAMPLES",
      summary: `Need at least 80 bars for walk-forward replay (received ${bars.length}).`,
      recentTrades: [],
    };
  }

  const closes = bars.map((b) => b.close);
  const ema20 = calcEmaSeries(closes, 20);
  const ema50 = calcEmaSeries(closes, 50);

  let wins = 0;
  let losses = 0;
  let sumWinR = 0;
  let sumLossR = 0;
  let equityR = 0;
  let peakR = 0;
  let maxDrawdownR = 0;
  const trades: WalkForwardReplayResult["recentTrades"] = [];

  let i = 60;
  while (i < bars.length - 12) {
    const slice = bars.slice(0, i + 1); // STRICTLY no future bars
    const cur = bars[i];
    const atr = calcAtr(slice, 14);
    if (!atr || atr <= 0) {
      i++;
      continue;
    }

    const anchors = computeHtfAnchors({ intradayBars: slice });
    // Selective killzone filter only
    if (!anchors.isHighLiquidityWindow) {
      i++;
      continue;
    }

    const bullishTrend = ema20[i] > ema50[i];
    const bearishTrend = ema20[i] < ema50[i];
    const bullSweep = anchors.recentSweeps.find((s) => s.directionBias === "Bullish" && s.barsAgo <= 2);
    const bearSweep = anchors.recentSweeps.find((s) => s.directionBias === "Bearish" && s.barsAgo <= 2);

    const spreadCost = cur.close * (spreadBps / 10_000);
    let action: "BUY" | "SELL" | null = null;
    let entry = cur.close;
    let sl = 0;
    let tp = 0;
    let reason = "";

    if (bullishTrend && bullSweep && cur.close > cur.open) {
      action = "BUY";
      entry = cur.close + spreadCost * 0.5;
      sl = Math.min(cur.low, bullSweep.level) - atr * 0.35; // buffered stop outside sweep wick
      const risk = entry - sl;
      if (risk > atr * 0.25 && risk < atr * 2.5) {
        tp = entry + risk * rrTarget;
        reason = `EMA20>50 + ${bullSweep.anchorKey} SSL sweep (${anchors.killzoneLabel})`;
      } else {
        action = null;
      }
    } else if (bearishTrend && bearSweep && cur.close < cur.open) {
      action = "SELL";
      entry = cur.close - spreadCost * 0.5;
      sl = Math.max(cur.high, bearSweep.level) + atr * 0.35;
      const risk = sl - entry;
      if (risk > atr * 0.25 && risk < atr * 2.5) {
        tp = entry - risk * rrTarget;
        reason = `EMA20<50 + ${bearSweep.anchorKey} BSL sweep (${anchors.killzoneLabel})`;
      } else {
        action = null;
      }
    }

    if (!action) {
      i++;
      continue;
    }

    // Check opposing HTF wall veto before taking trade
    const wallCheck = computeHtfAnchors({
      intradayBars: slice,
      action,
      entryPrice: entry,
      takeProfit1: tp,
      atr,
    });
    if (wallCheck.wallCheck.blockedIntoWall) {
      i++;
      continue;
    }

    // Walk forward up to 36 bars conservatively (SL checked first on tie)
    let resolved: "WIN" | "LOSS" | null = null;
    let exitBar = i + 1;
    for (let j = i + 1; j < Math.min(bars.length, i + 37); j++) {
      const fb = bars[j];
      const hitSl = action === "BUY" ? fb.low <= sl : fb.high >= sl;
      const hitTp = action === "BUY" ? fb.high >= tp : fb.low <= tp;
      if (hitSl) {
        resolved = "LOSS";
        exitBar = j;
        break;
      }
      if (hitTp) {
        resolved = "WIN";
        exitBar = j;
        break;
      }
    }

    if (resolved) {
      const rMultiple = resolved === "WIN" ? rrTarget : -1;
      if (resolved === "WIN") {
        wins++;
        sumWinR += rrTarget;
      } else {
        losses++;
        sumLossR += 1;
      }
      equityR += rMultiple;
      peakR = Math.max(peakR, equityR);
      maxDrawdownR = Math.max(maxDrawdownR, peakR - equityR);
      trades.push({
        time: new Date(cur.time).toISOString(),
        action,
        entry: round(entry, 5),
        sl: round(sl, 5),
        tp: round(tp, 5),
        result: resolved,
        rMultiple,
        reason,
      });
      i = exitBar + 1;
    } else {
      i += 6;
    }
  }

  const total = wins + losses;
  const winRatePct = total > 0 ? round((wins / total) * 100, 1) : 0;
  const expectancyR = total > 0 ? round((sumWinR - sumLossR) / total, 2) : 0;
  const profitFactor = sumLossR > 0 ? round(sumWinR / sumLossR, 2) : wins > 0 ? 99 : null;

  let verdict: WalkForwardReplayResult["verdict"] = "INSUFFICIENT_SAMPLES";
  if (total >= 12) {
    if (expectancyR >= 0.15) verdict = "POSITIVE_EDGE";
    else if (expectancyR >= -0.05) verdict = "MARGINAL";
    else verdict = "NEGATIVE_EDGE";
  }

  const summary =
    total === 0
      ? `No setups passed the strict HTF-anchor + sweep + killzone gate across ${bars.length} bars (selective discipline).`
      : `${total} simulated trades (${wins}W/${losses}L, ${winRatePct}% WR) · Expectancy ${expectancyR >= 0 ? "+" : ""}${expectancyR}R · PF ${profitFactor ?? "—"} · Max DD ${round(maxDrawdownR, 2)}R after ${spreadBps} bps spread.`;

  return {
    symbol: params.symbol,
    timeframe: params.timeframe,
    barsAnalyzed: bars.length,
    spreadBps,
    tradesSimulated: total,
    wins,
    losses,
    winRatePct,
    profitFactor,
    avgR: expectancyR,
    expectancyR,
    maxDrawdownR: round(maxDrawdownR, 2),
    verdict,
    summary,
    recentTrades: trades.slice(-8).reverse(),
  };
}
