import {
  addMemory,
  addNotification,
  getWalletSummary,
  JournalEntry,
  JournalOutcome,
  listJournalEntries,
  listWorkspaceUserIds,
  recordWalletTradePnl,
  runWithUserContext,
  updateJournalEntry,
} from "./journalStore.js";
import { fetchMarketOHLCV, OHLCVBar } from "./marketData.js";
import { marketStreamManager } from "./marketStream.js";
import { classifyMistakeTag } from "./mistakeLearning.js";

export interface ParsedSetupLevels {
  entryMin: number;
  entryMax: number;
  entryMid: number;
  stopLoss: number | null;
  takeProfit: number | null;
}

export interface EvaluatedOutcome {
  outcome: JournalOutcome;
  pnlPct: number;
  pnlUsd: number;
  hitPrice: number;
  hitDate: string;
  reason: string;
}

export interface AutoTrackResultItem {
  entryId: string;
  symbol: string;
  action: JournalEntry["action"];
  previousOutcome: JournalOutcome;
  newOutcome: JournalOutcome;
  pnlUsd: number;
  pnlPct: number;
  hitPrice: number;
  hitDate: string;
  reason: string;
}

export interface AutoTrackSummary {
  checkedAt: string;
  openFound: number;
  checkedCount: number;
  updatedCount: number;
  skippedCount: number;
  updates: AutoTrackResultItem[];
  skipped: Array<{ entryId: string; symbol: string; reason: string }>;
}

function extractPriceNumbers(raw: string): number[] {
  if (!raw) return [];
  const lower = raw.trim().toLowerCase();
  if (
    !lower ||
    lower === "n/a" ||
    lower === "none" ||
    lower.includes("do not place") ||
    lower.includes("upload a")
  ) {
    return [];
  }

  // Strip labels like TP1, TP2, SL1, 1x, 2R, percentages (1.5%), and dollar signs/commas inside numbers
  const sanitized = raw
    .replace(/\b(?:tp|sl|r)\s*\d+\b/gi, " ")
    .replace(/\d+(?:\.\d+)?\s*%/g, " ")
    .replace(/\d+(?:\.\d+)?\s*[xr]\b/gi, " ")
    .replace(/(?<=\d),(?=\d{3}\b)/g, "");

  const matches = sanitized.match(/\d+(?:\.\d+)?/g) ?? [];
  return matches
    .map((m) => Number(m))
    .filter((n) => Number.isFinite(n) && n > 0);
}

export function parseNumericLevels(entry: Pick<JournalEntry, "action" | "entryZone" | "stopLoss" | "takeProfit">): ParsedSetupLevels | null {
  const entryNums = extractPriceNumbers(entry.entryZone);
  const slNums = extractPriceNumbers(entry.stopLoss);
  const tpNums = extractPriceNumbers(entry.takeProfit);

  if (entry.action === "Wait") {
    const sl = slNums[0] ?? null;
    if (!sl) return null;
    const mid = entryNums[0] ?? sl;
    return {
      entryMin: mid,
      entryMax: mid,
      entryMid: mid,
      stopLoss: sl,
      takeProfit: tpNums[0] ?? null,
    };
  }

  if (entryNums.length === 0 || slNums.length === 0 || tpNums.length === 0) {
    return null;
  }

  const entryMin = entryNums.length >= 2 ? Math.min(entryNums[0], entryNums[1]) : entryNums[0];
  const entryMax = entryNums.length >= 2 ? Math.max(entryNums[0], entryNums[1]) : entryNums[0];
  const entryMid = (entryMin + entryMax) / 2;
  const stopLoss = slNums[0];
  const takeProfit = tpNums[0];

  // Validate directional consistency so ambiguous notes don't misgrade
  if (entry.action === "Buy") {
    if (!(stopLoss < entryMid && takeProfit > entryMid)) return null;
  } else if (entry.action === "Sell") {
    if (!(stopLoss > entryMid && takeProfit < entryMid)) return null;
  }

  return {
    entryMin,
    entryMax,
    entryMid,
    stopLoss,
    takeProfit,
  };
}

export function evaluateSetupAgainstBars(
  entry: JournalEntry,
  bars: OHLCVBar[],
  walletBalance = 10000
): EvaluatedOutcome | null {
  const levels = parseNumericLevels(entry);
  if (!levels || bars.length === 0) return null;

  const createdMs = Date.parse(entry.createdAt);
  const relevantBars = Number.isFinite(createdMs)
    ? bars.filter((b) => b.time >= createdMs)
    : bars;

  if (relevantBars.length === 0) return null;

  if (entry.action === "Wait") {
    if (levels.stopLoss === null) return null;
    const isBullishLean = entry.visualBias === "Bullish" || entry.quantBias === "Bullish";
    for (const bar of relevantBars) {
      const invalidated = isBullishLean
        ? bar.low <= levels.stopLoss
        : bar.high >= levels.stopLoss;
      if (invalidated) {
        return {
          outcome: "SAVED_BY_WAIT",
          pnlPct: 0,
          pnlUsd: 0,
          hitPrice: levels.stopLoss,
          hitDate: bar.date,
          reason: `Auto-tracked: price reached Wait invalidation level (${levels.stopLoss}) on ${bar.date}.`,
        };
      }
    }
    return null;
  }

  const sl = levels.stopLoss;
  const tp = levels.takeProfit;
  if (sl === null || tp === null) return null;

  const firstBar = relevantBars[0];
  const nearFirstOpen =
    Math.abs(firstBar.open - levels.entryMid) / levels.entryMid <= 0.006;
  let entered = nearFirstOpen;

  const riskDist = Math.abs(levels.entryMid - sl);
  const rewardDist = Math.abs(tp - levels.entryMid);
  const rrMultiple = riskDist > 0 ? Math.min(10, rewardDist / riskDist) : 1.5;
  const riskUsd = entry.riskUsd > 0 ? entry.riskUsd : Math.max(10, walletBalance * 0.01);

  for (const bar of relevantBars) {
    if (!entered) {
      const touchedZone = bar.low <= levels.entryMax && bar.high >= levels.entryMin;
      if (!touchedZone) continue;
      entered = true;
    }

    if (entry.action === "Buy") {
      // Conservative ordering: Stop Loss evaluated before Take Profit on the same candle
      if (bar.low <= sl) {
        const lossUsd = Number(riskUsd.toFixed(2));
        const pnlPct = walletBalance > 0 ? Number(((-lossUsd / walletBalance) * 100).toFixed(2)) : -1;
        return {
          outcome: "LOST",
          pnlPct,
          pnlUsd: -lossUsd,
          hitPrice: sl,
          hitDate: bar.date,
          reason: `Auto-tracked: Stop-Loss (${sl}) hit on ${bar.date}.`,
        };
      }
      if (bar.high >= tp) {
        const winUsd = Number((riskUsd * rrMultiple).toFixed(2));
        const pnlPct = walletBalance > 0 ? Number(((winUsd / walletBalance) * 100).toFixed(2)) : Number(rrMultiple.toFixed(2));
        return {
          outcome: "WON",
          pnlPct,
          pnlUsd: winUsd,
          hitPrice: tp,
          hitDate: bar.date,
          reason: `Auto-tracked: Take-Profit (${tp}) hit on ${bar.date} (~${rrMultiple.toFixed(2)}R).`,
        };
      }
    } else {
      // Sell / Short
      if (bar.high >= sl) {
        const lossUsd = Number(riskUsd.toFixed(2));
        const pnlPct = walletBalance > 0 ? Number(((-lossUsd / walletBalance) * 100).toFixed(2)) : -1;
        return {
          outcome: "LOST",
          pnlPct,
          pnlUsd: -lossUsd,
          hitPrice: sl,
          hitDate: bar.date,
          reason: `Auto-tracked: Short Stop-Loss (${sl}) hit on ${bar.date}.`,
        };
      }
      if (bar.low <= tp) {
        const winUsd = Number((riskUsd * rrMultiple).toFixed(2));
        const pnlPct = walletBalance > 0 ? Number(((winUsd / walletBalance) * 100).toFixed(2)) : Number(rrMultiple.toFixed(2));
        return {
          outcome: "WON",
          pnlPct,
          pnlUsd: winUsd,
          hitPrice: tp,
          hitDate: bar.date,
          reason: `Auto-tracked: Short Take-Profit (${tp}) hit on ${bar.date} (~${rrMultiple.toFixed(2)}R).`,
        };
      }
    }
  }

  return null;
}

export async function checkAllOpenJournalSetups(): Promise<AutoTrackSummary> {
  const openEntries = listJournalEntries().filter((e) => e.outcome === "OPEN");
  const updates: AutoTrackResultItem[] = [];
  const skipped: Array<{ entryId: string; symbol: string; reason: string }> = [];
  const barCache = new Map<string, OHLCVBar[]>();

  let checkedCount = 0;

  for (const entry of openEntries) {
    const levels = parseNumericLevels(entry);
    if (!levels) {
      skipped.push({
        entryId: entry.id,
        symbol: entry.symbol,
        reason: "Missing explicit numeric Entry / Stop-Loss / Take-Profit levels.",
      });
      continue;
    }

    const ageHours = Math.max(0, (Date.now() - Date.parse(entry.createdAt)) / 3_600_000);
    // Use 5m granular bars for setups opened within 48h, 15m up to 7d, otherwise 1h/entry timeframe
    const checkTf = ageHours <= 48 ? "5m" : ageHours <= 24 * 7 ? "15m" : entry.timeframe || "1h";
    const cacheKey = `${entry.symbol.toUpperCase()}::${checkTf}`;

    let bars = barCache.get(cacheKey);
    if (!bars) {
      try {
        const market = await fetchMarketOHLCV(entry.symbol, checkTf, 500, "auto", true);
        bars = market.bars.slice();
        const liveTick = marketStreamManager.getLatestPrice(entry.symbol);
        if (liveTick && Number.isFinite(liveTick) && liveTick > 0) {
          const nowMs = Date.now();
          bars.push({
            time: nowMs,
            date: new Date(nowMs).toISOString().slice(0, 16).replace("T", " "),
            open: liveTick,
            high: liveTick,
            low: liveTick,
            close: liveTick,
            volume: 0,
          });
        }
        barCache.set(cacheKey, bars);
      } catch (err) {
        skipped.push({
          entryId: entry.id,
          symbol: entry.symbol,
          reason: err instanceof Error ? err.message : "Market data unavailable",
        });
        continue;
      }
    }

    checkedCount++;
    const walletBalance = getWalletSummary().balance || 100;
    const evaluation = evaluateSetupAgainstBars(entry, bars, walletBalance);
    if (!evaluation) continue;

    const mergedNotes = entry.notes
      ? `${entry.notes} | ${evaluation.reason}`
      : evaluation.reason;

    if (evaluation.outcome === "WON" || evaluation.outcome === "LOST") {
      recordWalletTradePnl({
        kind: evaluation.outcome === "WON" ? "profit" : "loss",
        amountUsd: Math.abs(evaluation.pnlUsd),
        symbol: entry.symbol,
        timeframe: entry.timeframe,
        journalEntryId: entry.id,
        externalRef: `autocheck_${entry.id}`,
        note: evaluation.reason,
        source: "auto_tracker",
        skipJournalCreation: true,
      });
      // Ensure pnlPct matches evaluated pct cleanly
      updateJournalEntry(entry.id, {
        outcome: evaluation.outcome,
        pnlPct: evaluation.pnlPct,
        notes: mergedNotes,
      });
    } else {
      updateJournalEntry(entry.id, {
        outcome: evaluation.outcome,
        pnlPct: 0,
        notes: mergedNotes,
      });
    }

    addMemory({
      category:
        evaluation.outcome === "LOST"
          ? "mistake_lesson"
          : evaluation.outcome === "WON"
            ? "winning_pattern"
            : "winning_pattern",
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: `Auto-Tracked ${entry.symbol} ${entry.timeframe}: ${evaluation.outcome}`,
      lesson: `${entry.action} setup (${entry.entryZone}, SL ${entry.stopLoss}, TP ${entry.takeProfit}) resolved as ${evaluation.outcome} at ${evaluation.hitPrice} (${evaluation.hitDate}). ${entry.notes || ""}`.trim(),
      mistakeTag:
        evaluation.outcome === "LOST"
          ? classifyMistakeTag({
              aligned: entry.aligned,
              note: `${evaluation.reason} ${entry.notes || ""}`,
              outcome: evaluation.outcome,
            })
          : undefined,
      sourceType: "journal_review",
      sourceRefId: entry.id,
      importance: evaluation.outcome === "LOST" ? 5 : 4,
    });

    addNotification({
      kind: "outcome_update",
      bias:
        evaluation.outcome === "WON"
          ? entry.action === "Sell"
            ? "Bearish"
            : "Bullish"
          : "Neutral",
      action: entry.action === "Buy" ? "BUY" : entry.action === "Sell" ? "SELL" : "WAIT",
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: `${entry.symbol} ${entry.timeframe.toUpperCase()} Trade ${evaluation.outcome}`,
      message: `${evaluation.reason}${evaluation.pnlUsd !== 0 ? ` (${evaluation.pnlUsd >= 0 ? "+" : ""}$${evaluation.pnlUsd.toFixed(2)})` : ""}`,
      confidenceScore: 95,
      entryZone: entry.entryZone,
      stopLoss: entry.stopLoss,
      takeProfit: entry.takeProfit,
      source: "Outcome Auto-Tracker",
      dedupeMinutes: 180,
    });

    updates.push({
      entryId: entry.id,
      symbol: entry.symbol,
      action: entry.action,
      previousOutcome: "OPEN",
      newOutcome: evaluation.outcome,
      pnlUsd: evaluation.pnlUsd,
      pnlPct: evaluation.pnlPct,
      hitPrice: evaluation.hitPrice,
      hitDate: evaluation.hitDate,
      reason: evaluation.reason,
    });
  }

  return {
    checkedAt: new Date().toISOString(),
    openFound: openEntries.length,
    checkedCount,
    updatedCount: updates.length,
    skippedCount: skipped.length,
    updates,
    skipped,
  };
}

export async function checkAllUsersOpenJournalSetups(): Promise<{
  checkedAt: string;
  usersChecked: number;
  updatedCount: number;
}> {
  const userIds = listWorkspaceUserIds();
  let usersChecked = 0;
  let updatedCount = 0;

  for (const uid of userIds) {
    const hasOpen = runWithUserContext(uid, () =>
      listJournalEntries().some((e) => e.outcome === "OPEN")
    );
    if (!hasOpen) continue;
    usersChecked++;
    const summary = await runWithUserContext(uid, () => checkAllOpenJournalSetups());
    updatedCount += summary.updatedCount;
  }

  return {
    checkedAt: new Date().toISOString(),
    usersChecked,
    updatedCount,
  };
}
