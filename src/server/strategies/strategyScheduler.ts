import {
  loadPaperAccount,
  openPaperPosition,
  savePaperAccount,
  settlePaperPositions,
  summarisePaperAccount,
  type PaperAccount,
  type PaperSummary,
} from "../paperTrading.js";
import { currentPairsSignals, PAIRS_VALIDATION_TRADES } from "./pairsSignals.js";
import { measureStrategyReadiness, type StrategyReadiness } from "./strategyReadiness.js";

export const REVIEW_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface Milestone {
  strategyId: string;
  symbol: string;
  timeframe: string;
  trades: number;
  expectancyR: number;
  /** True once the sample is large enough to act on: lift size, or retire the strategy. */
  reviewDue: boolean;
  message: string;
}

export interface StrategyReview {
  checkedAt: string;
  readiness: StrategyReadiness[];
  milestones: Milestone[];
  paper: { summary: PaperSummary; syncError: string | null } | null;
  publishable: number;
  errors: string[];
}

/** A strategy reaches the review milestone when it has enough trades to be judged on. */
export function milestonesFromReadiness(readiness: StrategyReadiness[]): Milestone[] {
  return readiness.map((entry) => {
    const trades = entry.assessment.trades;
    const reviewDue = trades >= PAIRS_VALIDATION_TRADES;
    return {
      strategyId: entry.strategyId,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      trades,
      expectancyR: entry.assessment.expectancyR,
      reviewDue,
      message: reviewDue
        ? `${entry.strategyId} on ${entry.symbol} has ${trades} trades at ${entry.assessment.expectancyR.toFixed(2)}R — review size or retire it.`
        : `${entry.strategyId} on ${entry.symbol}: ${trades}/${PAIRS_VALIDATION_TRADES} trades, ${entry.tradesToValidation} to go.`,
    };
  });
}

let lastReview: StrategyReview | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

export function lastStrategyReview(): StrategyReview | null {
  return lastReview;
}

/**
 * One review pass: re-measure every strategy, check samples against the review threshold, and keep
 * the demo book in step with the live pairs signals.
 */
export async function runStrategyReview(params?: {
  timeframe?: string;
  account?: PaperAccount;
  now?: string;
}): Promise<StrategyReview> {
  const now = params?.now ?? new Date().toISOString();
  const errors: string[] = [];
  let readiness: StrategyReadiness[] = [];
  try {
    readiness = await measureStrategyReadiness({ force: true, now: Date.parse(now) });
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "readiness failed");
  }

  let paper: StrategyReview["paper"] = null;
  try {
    let account = params?.account ?? loadPaperAccount();
    const reports = await currentPairsSignals({ timeframe: params?.timeframe ?? "1h" });
    const currentZ: Record<string, number> = {};
    for (const report of reports) {
      currentZ[`${report.symbol}/${report.pairSymbol}`] = report.zScore;
      if (report.plan?.publishable) {
        account = openPaperPosition(account, {
          symbolA: report.symbol,
          symbolB: report.pairSymbol,
          spreadSide: report.plan.signal.spreadSide,
          directionA: report.plan.signal.directionA,
          directionB: report.plan.signal.directionB,
          entryZ: report.zScore,
          stopZ: report.plan.signal.stopZ,
          targetZ: report.plan.signal.targetZ,
          timeframe: report.timeframe,
          levels: report.plan.levels,
          now,
        });
      }
    }
    account = settlePaperPositions(account, currentZ, now);
    savePaperAccount(account);
    paper = { summary: summarisePaperAccount(account, currentZ), syncError: null };
  } catch (err) {
    paper = {
      summary: summarisePaperAccount(params?.account ?? loadPaperAccount()),
      syncError: err instanceof Error ? err.message : "paper sync failed",
    };
  }

  lastReview = {
    checkedAt: now,
    readiness,
    milestones: milestonesFromReadiness(readiness),
    paper,
    publishable: readiness.filter((r) => r.assessment.validated).length,
    errors,
  };
  return lastReview;
}

export function startStrategyScheduler(intervalMs = REVIEW_INTERVAL_MS): void {
  if (timer) return;
  const tick = () => {
    void runStrategyReview().catch(() => undefined);
  };
  timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === "function") timer.unref();
  tick();
}

export function stopStrategyScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
