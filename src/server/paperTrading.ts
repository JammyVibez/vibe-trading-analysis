import fs from "node:fs";
import path from "node:path";
import type { PairsPriceLevels } from "./strategies/pairsRelativeValue.js";

const DATA_DIR = process.env.DPX_DATA_DIR
  ? path.resolve(process.env.DPX_DATA_DIR)
  : path.resolve(process.cwd(), ".vibe-data");

export interface PaperPosition {
  id: string;
  symbolA: string;
  symbolB: string;
  spreadSide: "long_spread" | "short_spread";
  directionA: "BUY" | "SELL";
  directionB: "BUY" | "SELL";
  entryZ: number;
  stopZ: number;
  targetZ: number;
  /** Dollars at risk if the stop is hit. P&L is this amount times the R result. */
  riskAmount: number;
  /** The ladder as priced when the trade opened. Absent on positions opened before levels existed. */
  levels?: PairsPriceLevels | null;
  openedAt: string;
  timeframe: string;
}

export interface PaperTrade extends PaperPosition {
  exitZ: number;
  closedAt: string;
  outcome: "WIN" | "LOSS" | "TIMEOUT";
  r: number;
  pnl: number;
  balanceAfter: number;
}

export interface PaperAccount {
  id: string;
  startingBalance: number;
  balance: number;
  riskPerTradePct: number;
  riskMultiplier: number;
  open: PaperPosition[];
  closed: PaperTrade[];
  createdAt: string;
  updatedAt: string;
}

export const PAPER_DEFAULTS = {
  id: "pairs_demo",
  startingBalance: 5,
  riskPerTradePct: 1,
  riskMultiplier: 0.25,
};

function fileFor(id: string, dir = DATA_DIR): string {
  return path.join(dir, `paper-${id}.json`);
}

export function createPaperAccount(params?: {
  id?: string;
  startingBalance?: number;
  riskPerTradePct?: number;
  riskMultiplier?: number;
  now?: string;
}): PaperAccount {
  const now = params?.now ?? new Date().toISOString();
  const startingBalance = params?.startingBalance ?? PAPER_DEFAULTS.startingBalance;
  return {
    id: params?.id ?? PAPER_DEFAULTS.id,
    startingBalance,
    balance: startingBalance,
    riskPerTradePct: params?.riskPerTradePct ?? PAPER_DEFAULTS.riskPerTradePct,
    riskMultiplier: params?.riskMultiplier ?? PAPER_DEFAULTS.riskMultiplier,
    open: [],
    closed: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function loadPaperAccount(id = PAPER_DEFAULTS.id, dir = DATA_DIR): PaperAccount {
  try {
    const raw = fs.readFileSync(fileFor(id, dir), "utf8");
    const parsed = JSON.parse(raw) as PaperAccount;
    if (!parsed || typeof parsed.balance !== "number") return createPaperAccount({ id });
    return { ...createPaperAccount({ id }), ...parsed };
  } catch {
    return createPaperAccount({ id });
  }
}

export function savePaperAccount(account: PaperAccount, dir = DATA_DIR): void {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(fileFor(account.id, dir), JSON.stringify(account, null, 2), "utf8");
  } catch {
    // A demo book that cannot be written must not take the process down; it just is not durable.
  }
}

/** Risk in dollars for the next trade: a slice of equity, scaled by the strategy's size policy. */
export function riskAmountFor(account: PaperAccount): number {
  const equity = currentEquity(account, {});
  const raw = (equity * account.riskPerTradePct) / 100;
  return Number(Math.max(0, raw * account.riskMultiplier).toFixed(6));
}

/** R multiple of an open position at a given z. Negative past the entry, -1 at the stop. */
export function positionR(position: PaperPosition, z: number): number | null {
  const risk = Math.abs(position.stopZ - position.entryZ);
  if (risk <= 0) return null;
  const moved = position.spreadSide === "short_spread" ? position.entryZ - z : z - position.entryZ;
  return moved / risk;
}

/** How far the ratio has travelled from entry toward its target, clamped to 0..100. */
export function positionProgressPct(position: PaperPosition, z: number): number | null {
  const span = Math.abs(position.targetZ - position.entryZ);
  if (span <= 0) return null;
  const r = positionR(position, z);
  if (r === null) return null;
  return Number(Math.max(0, Math.min(1, r / (span / Math.abs(position.stopZ - position.entryZ))) * 100).toFixed(1));
}

export interface PaperPositionView {
  id: string;
  symbolA: string;
  symbolB: string;
  spreadSide: "long_spread" | "short_spread";
  directionA: "BUY" | "SELL";
  directionB: "BUY" | "SELL";
  entryZ: number;
  stopZ: number;
  targetZ: number;
  timeframe: string;
  openedAt: string;
  riskAmount: number;
  currentZ: number | null;
  r: number | null;
  pnl: number | null;
  progressPct: number | null;
  levels: PairsPriceLevels | null;
}

/** Mark every open position against the current z: what it is worth now and how far it has run. */
export function markOpenPositions(
  account: PaperAccount,
  currentZ: Record<string, number>
): PaperPositionView[] {
  return account.open.map((position) => {
    const z = currentZ[`${position.symbolA}/${position.symbolB}`];
    const marked = typeof z === "number";
    const r = marked ? positionR(position, z) : null;
    return {
      id: position.id,
      symbolA: position.symbolA,
      symbolB: position.symbolB,
      spreadSide: position.spreadSide,
      directionA: position.directionA,
      directionB: position.directionB,
      entryZ: position.entryZ,
      stopZ: position.stopZ,
      targetZ: position.targetZ,
      timeframe: position.timeframe,
      openedAt: position.openedAt,
      riskAmount: position.riskAmount,
      currentZ: marked ? Number(z.toFixed(2)) : null,
      r: r === null ? null : Number(r.toFixed(3)),
      pnl: r === null ? null : Number((r * position.riskAmount).toFixed(6)),
      progressPct: marked ? positionProgressPct(position, z) : null,
      levels: position.levels ?? null,
    };
  });
}

/** Equity = realised balance plus the mark-to-market of open positions. */
export function currentEquity(account: PaperAccount, currentZ: Record<string, number>): number {
  let pnl = 0;
  for (const position of account.open) {
    const z = currentZ[`${position.symbolA}/${position.symbolB}`];
    if (typeof z !== "number") continue;
    const r = positionR(position, z);
    if (r === null) continue;
    pnl += r * position.riskAmount;
  }
  return Number((account.balance + pnl).toFixed(6));
}

export interface PaperOpenRequest {
  symbolA: string;
  symbolB: string;
  spreadSide: "long_spread" | "short_spread";
  directionA: "BUY" | "SELL";
  directionB: "BUY" | "SELL";
  entryZ: number;
  stopZ: number;
  targetZ: number;
  timeframe: string;
  levels?: PairsPriceLevels | null;
  now?: string;
}

export function openPaperPosition(account: PaperAccount, request: PaperOpenRequest): PaperAccount {
  const key = `${request.symbolA}/${request.symbolB}`;
  if (account.open.some((p) => `${p.symbolA}/${p.symbolB}` === key)) return account;
  const riskAmount = riskAmountFor(account);
  if (!(riskAmount > 0)) return account;
  const now = request.now ?? new Date().toISOString();
  return {
    ...account,
    open: [
      ...account.open,
      {
        id: `${key}|${now}`,
        symbolA: request.symbolA,
        symbolB: request.symbolB,
        spreadSide: request.spreadSide,
        directionA: request.directionA,
        directionB: request.directionB,
        entryZ: request.entryZ,
        stopZ: request.stopZ,
        targetZ: request.targetZ,
        riskAmount,
        levels: request.levels ?? null,
        openedAt: now,
        timeframe: request.timeframe,
      },
    ],
    updatedAt: now,
  };
}

/**
 * Close any position whose z has reached its target or stop. Same rule the backtest applies, so the
 * demo book measures what the measurement measured.
 */
export function settlePaperPositions(
  account: PaperAccount,
  currentZ: Record<string, number>,
  now = new Date().toISOString()
): PaperAccount {
  const stillOpen: PaperPosition[] = [];
  const justClosed: PaperTrade[] = [];
  let balance = account.balance;

  for (const position of account.open) {
    const z = currentZ[`${position.symbolA}/${position.symbolB}`];
    if (typeof z !== "number") {
      stillOpen.push(position);
      continue;
    }
    const shortSpread = position.spreadSide === "short_spread";
    const hitStop = shortSpread ? z >= position.stopZ : z <= -position.stopZ;
    const hitTarget = shortSpread ? z <= position.targetZ : z >= -position.targetZ;
    if (!hitStop && !hitTarget) {
      stillOpen.push(position);
      continue;
    }
    const risk = Math.abs(position.stopZ - position.entryZ);
    const exitZ = hitStop ? (shortSpread ? position.stopZ : -position.stopZ) : position.targetZ;
    const moved = shortSpread ? position.entryZ - exitZ : exitZ - position.entryZ;
    const r = hitStop ? -1 : moved / risk;
    const pnl = Number((r * position.riskAmount).toFixed(6));
    balance = Number((balance + pnl).toFixed(6));
    justClosed.push({
      ...position,
      exitZ: Number(exitZ.toFixed(2)),
      closedAt: now,
      outcome: hitStop ? "LOSS" : "WIN",
      r: Number(r.toFixed(3)),
      pnl,
      balanceAfter: balance,
    });
  }

  if (justClosed.length === 0) return account;
  return {
    ...account,
    balance,
    open: stillOpen,
    closed: [...account.closed, ...justClosed],
    updatedAt: now,
  };
}

export interface PaperSummary {
  balance: number;
  equity: number;
  startingBalance: number;
  growthPct: number;
  trades: number;
  wins: number;
  winRatePct: number | null;
  totalR: number;
  openPositions: number;
  riskPerTrade: number;
  riskMultiplier: number;
  lastTradeAt: string | null;
  positions: PaperPositionView[];
}

export function summarisePaperAccount(
  account: PaperAccount,
  currentZ: Record<string, number> = {}
): PaperSummary {
  const equity = currentEquity(account, currentZ);
  const wins = account.closed.filter((t) => t.pnl > 0).length;
  const totalR = account.closed.reduce((sum, t) => sum + t.r, 0);
  return {
    balance: account.balance,
    equity,
    startingBalance: account.startingBalance,
    growthPct: Number((((equity - account.startingBalance) / account.startingBalance) * 100).toFixed(2)),
    trades: account.closed.length,
    wins,
    winRatePct: account.closed.length > 0 ? Number(((wins / account.closed.length) * 100).toFixed(1)) : null,
    totalR: Number(totalR.toFixed(2)),
    openPositions: account.open.length,
    riskPerTrade: riskAmountFor(account),
    riskMultiplier: account.riskMultiplier,
    lastTradeAt: account.closed.length > 0 ? account.closed[account.closed.length - 1].closedAt : null,
    positions: markOpenPositions(account, currentZ),
  };
}
