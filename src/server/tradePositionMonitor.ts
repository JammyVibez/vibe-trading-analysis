import { getFundamentalContextForSymbol } from "./fundamentalContext.js";
import { IctAnalysisReport, runLiveIctAnalysis } from "./ictEngine.js";
import {
  addNotification,
  getUserByIdUnsafe,
  listJournalEntries,
  listWorkspaceUserIds,
  runWithUserContext,
  TradeNotification,
} from "./journalStore.js";
import { listActivePublishedSignals } from "./platformStore.js";
import { isExecutiveAdminRole, type PublishedSignalRecord } from "./rbac.js";

export type PositionHealthStatus = "ON_TRACK" | "CAUTION" | "CLOSE_POSITION";
export type PositionRecommendedAction = "HOLD" | "TIGHTEN_SL" | "CLOSE_POSITION";

export interface ActivePositionEvalInput {
  id: string;
  sourceKind: "signal" | "journal";
  symbol: string;
  timeframe: string;
  direction: "BUY" | "SELL";
  entryMid: number;
  stopLoss: number;
  takeProfit1?: number | null;
  invalidationLevel?: number | null;
  createdAt?: string;
  livePrice: number;
  quantBias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  marketStructureTrend: string;
  latestStructureEvent: string;
  ema20Slope?: "rising" | "falling" | "flat";
  macdMomentum?: "bullish" | "bearish";
  hasImminentContraNews?: boolean;
  newsHeadline?: string;
}

export interface ActivePositionAssessment {
  id: string;
  sourceKind: "signal" | "journal";
  userId?: string;
  symbol: string;
  timeframe: string;
  direction: "BUY" | "SELL";
  entryMid: number;
  stopLoss: number;
  takeProfit1: number | null;
  invalidationLevel: number | null;
  livePrice: number;
  status: PositionHealthStatus;
  severity: "low" | "warning" | "urgent";
  recommendedAction: PositionRecommendedAction;
  adverseRatioToSl: number;
  unrealizedR: number | null;
  reasons: string[];
  closeInstruction: string;
  mistakeCandidate: string;
  checkedAt: string;
}

export interface ActivePositionMonitorSummary {
  checkedAt: string;
  activeCount: number;
  closeCount: number;
  cautionCount: number;
  alertsCreated: number;
  assessments: ActivePositionAssessment[];
  notifications: TradeNotification[];
}

export function parsePrimaryNumericPrice(raw?: string | null): number | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === "n/a" || lower === "none" || lower === "—") return null;
  const sanitized = raw
    .replace(/\b(?:tp|sl|r|tf)\s*\d+\b/gi, " ")
    .replace(/\d+(?:\.\d+)?\s*%/g, " ")
    .replace(/\d+(?:\.\d+)?\s*[xr]\b/gi, " ")
    .replace(/(?<=\d),(?=\d{3}\b)/g, "");
  const matches = sanitized.match(/\d+(?:\.\d+)?/g) ?? [];
  const nums = matches.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  if (nums.length >= 2 && /[-–—]/.test(sanitized)) {
    return (nums[0] + nums[1]) / 2;
  }
  return nums[0];
}

export function parseEntryRangeMid(
  raw?: string | null
): { low: number; high: number; mid: number } | null {
  if (!raw) return null;
  const sanitized = raw
    .replace(/\b(?:tp|sl|r)\s*\d+\b/gi, " ")
    .replace(/\d+(?:\.\d+)?\s*%/g, " ")
    .replace(/(?<=\d),(?=\d{3}\b)/g, "");
  const matches = sanitized.match(/\d+(?:\.\d+)?/g) ?? [];
  const nums = matches.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  const low = nums.length >= 2 ? Math.min(nums[0], nums[1]) : nums[0];
  const high = nums.length >= 2 ? Math.max(nums[0], nums[1]) : nums[0];
  return { low, high, mid: (low + high) / 2 };
}

function formatClean(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 10) return n.toFixed(2);
  if (Math.abs(n) >= 1) return n.toFixed(4);
  return n.toFixed(5);
}

export function evaluateActivePositionDeviation(
  input: ActivePositionEvalInput
): ActivePositionAssessment {
  const {
    id,
    sourceKind,
    symbol,
    timeframe,
    direction,
    entryMid,
    stopLoss,
    takeProfit1 = null,
    invalidationLevel = null,
    livePrice,
    quantBias,
    htfBias,
    marketStructureTrend,
    latestStructureEvent,
    ema20Slope,
    macdMomentum,
    hasImminentContraNews,
    newsHeadline,
  } = input;

  const isBuy = direction === "BUY";
  const expectedBias: "Bullish" | "Bearish" = isBuy ? "Bullish" : "Bearish";
  const oppositeBias: "Bullish" | "Bearish" = isBuy ? "Bearish" : "Bullish";
  const riskDist = Math.abs(entryMid - stopLoss);
  const signedMove = isBuy ? livePrice - entryMid : entryMid - livePrice;
  const unrealizedR = riskDist > 0 ? Number((signedMove / riskDist).toFixed(2)) : null;
  const adverseRatioToSl =
    riskDist > 0 && signedMove < 0 ? Number((Math.abs(signedMove) / riskDist).toFixed(2)) : 0;

  const slBreached = isBuy ? livePrice <= stopLoss : livePrice >= stopLoss;
  const invalidationValid =
    typeof invalidationLevel === "number" &&
    Number.isFinite(invalidationLevel) &&
    invalidationLevel > 0 &&
    (isBuy ? invalidationLevel < entryMid : invalidationLevel > entryMid);
  const invalidationBreached =
    invalidationValid &&
    (isBuy ? livePrice <= (invalidationLevel as number) : livePrice >= (invalidationLevel as number));

  const trendLower = (marketStructureTrend || "").toLowerCase();
  const eventLower = (latestStructureEvent || "").toLowerCase();
  const structureFlippedAgainst = isBuy
    ? trendLower.includes("bearish") ||
      /bearish\s*(choch|bos|mss)|choch\s*↓|bos\s*↓/.test(eventLower)
    : trendLower.includes("bullish") ||
      /bullish\s*(choch|bos|mss)|choch\s*↑|bos\s*↑/.test(eventLower);

  const momentumFlippedAgainst =
    quantBias === oppositeBias &&
    ((ema20Slope === (isBuy ? "falling" : "rising") &&
      macdMomentum === (isBuy ? "bearish" : "bullish")) ||
      htfBias === oppositeBias);

  const reasons: string[] = [];

  if (slBreached) {
    reasons.push(
      `Live price (${formatClean(livePrice)}) crossed Stop Loss (${formatClean(stopLoss)}).`
    );
  } else if (invalidationBreached) {
    reasons.push(
      `Key invalidation level (${formatClean(invalidationLevel as number)}) has been breached.`
    );
  }

  if (adverseRatioToSl >= 0.35 && !slBreached) {
    reasons.push(
      `Price (${formatClean(livePrice)}) moved ${Math.min(100, Math.round(adverseRatioToSl * 100))}% toward Stop Loss (${formatClean(stopLoss)}) [${unrealizedR ?? 0}R].`
    );
  }

  if (structureFlippedAgainst) {
    reasons.push(
      `${timeframe.toUpperCase()} market structure turned against ${direction} (${marketStructureTrend}; ${latestStructureEvent}).`
    );
  }

  if (momentumFlippedAgainst) {
    reasons.push(
      `Live confluence shifted ${oppositeBias} (Quant: ${quantBias}, HTF: ${htfBias}${ema20Slope ? `, EMA20 ${ema20Slope}` : ""}).`
    );
  }

  if (hasImminentContraNews) {
    reasons.push(
      adverseRatioToSl > 0
        ? `High-impact macro catalyst active/imminent${newsHeadline ? ` (${newsHeadline})` : ""} while position is negative.`
        : `High-impact macro catalyst active/imminent${newsHeadline ? ` (${newsHeadline})` : ""} — watch volatility risk.`
    );
  }

  const shouldClose =
    slBreached ||
    invalidationBreached ||
    adverseRatioToSl >= 0.68 ||
    (adverseRatioToSl >= 0.42 && (structureFlippedAgainst || momentumFlippedAgainst)) ||
    (structureFlippedAgainst && momentumFlippedAgainst && (unrealizedR === null || unrealizedR <= -0.15)) ||
    (Boolean(hasImminentContraNews) && adverseRatioToSl >= 0.35);

  const shouldCaution =
    !shouldClose &&
    (adverseRatioToSl >= 0.35 ||
      structureFlippedAgainst ||
      momentumFlippedAgainst ||
      Boolean(hasImminentContraNews));

  const status: PositionHealthStatus = shouldClose
    ? "CLOSE_POSITION"
    : shouldCaution
      ? "CAUTION"
      : "ON_TRACK";
  const severity: ActivePositionAssessment["severity"] = shouldClose
    ? "urgent"
    : shouldCaution
      ? "warning"
      : "low";
  const recommendedAction: PositionRecommendedAction = shouldClose
    ? "CLOSE_POSITION"
    : shouldCaution
      ? "TIGHTEN_SL"
      : "HOLD";

  const closeInstruction = shouldClose
    ? `CLOSE POSITION NOW: ${symbol} ${direction} (${timeframe.toUpperCase()}) is moving against original analysis (${unrealizedR !== null ? `${unrealizedR}R` : "adverse move"} at ${formatClean(livePrice)}). Exit position immediately to prevent full Stop Loss (${formatClean(stopLoss)})${sourceKind === "signal" ? " and update students." : "."}`
    : shouldCaution
      ? `CAUTION on ${symbol} ${direction} (${timeframe.toUpperCase()}): Momentum or structure shows early deterioration around ${formatClean(livePrice)}. Tighten Stop Loss or reduce risk.`
      : `${symbol} ${direction} (${timeframe.toUpperCase()}) remains aligned (${quantBias === expectedBias ? "Bias aligned" : "Monitoring"} at ${formatClean(livePrice)}).`;

  const mistakeCandidate =
    reasons.length > 0
      ? reasons.join(" ")
      : `Price stayed within normal tolerance against ${expectedBias} thesis.`;

  return {
    id,
    sourceKind,
    symbol: symbol.toUpperCase(),
    timeframe,
    direction,
    entryMid,
    stopLoss,
    takeProfit1,
    invalidationLevel: invalidationValid ? invalidationLevel : null,
    livePrice,
    status,
    severity,
    recommendedAction,
    adverseRatioToSl,
    unrealizedR,
    reasons,
    closeInstruction,
    mistakeCandidate,
    checkedAt: new Date().toISOString(),
  };
}

let lastAssessCache: { at: number; summary: ActivePositionMonitorSummary } | null = null;
let monitorSweepRunning = false;

export function getLatestPositionMonitorSnapshot(): ActivePositionMonitorSummary | null {
  return lastAssessCache?.summary ?? null;
}

export async function assessAllActiveAdminPositions(options?: {
  forceRefresh?: boolean;
  notifyAdmins?: boolean;
}): Promise<ActivePositionMonitorSummary> {
  const now = Date.now();
  if (!options?.forceRefresh && lastAssessCache && now - lastAssessCache.at < 45_000) {
    return lastAssessCache.summary;
  }

  const activeSignals: PublishedSignalRecord[] = listActivePublishedSignals();
  const userIds = listWorkspaceUserIds();
  const adminUsers = userIds
    .map((id) => getUserByIdUnsafe(id))
    .filter((u): u is NonNullable<typeof u> => Boolean(u && !u.isBanned && isExecutiveAdminRole(u.role)));

  type CandidatePosition = {
    id: string;
    sourceKind: "signal" | "journal";
    userId?: string;
    symbol: string;
    timeframe: string;
    direction: "BUY" | "SELL";
    entryMid: number;
    stopLoss: number;
    takeProfit1: number | null;
    invalidationLevel: number | null;
    createdAt?: string;
    entryText: string;
    slText: string;
    tpText: string;
  };

  const candidates: CandidatePosition[] = [];

  for (const sig of activeSignals) {
    const entryParsed = parseEntryRangeMid(sig.entryZone);
    const slNum = parsePrimaryNumericPrice(sig.stopLoss);
    if (!entryParsed || !slNum) continue;
    const tpNum = parsePrimaryNumericPrice(sig.takeProfit1);
    const invNum = parsePrimaryNumericPrice(sig.invalidationLevel);
    candidates.push({
      id: sig.id,
      sourceKind: "signal",
      symbol: sig.symbol,
      timeframe: sig.timeframe || "1h",
      direction: sig.direction,
      entryMid: entryParsed.mid,
      stopLoss: slNum,
      takeProfit1: tpNum,
      invalidationLevel: invNum,
      createdAt: sig.publishedAt || sig.createdAt,
      entryText: sig.entryZone,
      slText: sig.stopLoss,
      tpText: sig.takeProfit1,
    });
  }

  for (const admin of adminUsers) {
    const openTrades = runWithUserContext(admin.id, () =>
      listJournalEntries().filter(
        (e) => e.outcome === "OPEN" && (e.action === "Buy" || e.action === "Sell")
      )
    );
    for (const j of openTrades) {
      const entryParsed = parseEntryRangeMid(j.entryZone);
      const slNum = parsePrimaryNumericPrice(j.stopLoss);
      if (!entryParsed || !slNum) continue;
      candidates.push({
        id: j.id,
        sourceKind: "journal",
        userId: admin.id,
        symbol: j.symbol,
        timeframe: j.timeframe || "1h",
        direction: j.action === "Sell" ? "SELL" : "BUY",
        entryMid: entryParsed.mid,
        stopLoss: slNum,
        takeProfit1: parsePrimaryNumericPrice(j.takeProfit),
        invalidationLevel: null,
        createdAt: j.createdAt,
        entryText: j.entryZone,
        slText: j.stopLoss,
        tpText: j.takeProfit,
      });
    }
  }

  const ictCache = new Map<string, IctAnalysisReport>();
  const assessments: ActivePositionAssessment[] = [];
  const createdNotifications: TradeNotification[] = [];

  for (const pos of candidates) {
    const cacheKey = `${pos.symbol.toUpperCase()}::${pos.timeframe.toLowerCase()}`;
    let report = ictCache.get(cacheKey);
    if (!report) {
      try {
        report = await runLiveIctAnalysis({
          symbol: pos.symbol,
          timeframe: pos.timeframe,
          exchange: "auto",
          accountBalance: 1000,
          riskPct: 1,
          includeSmt: false,
          analysisMode: "ict_smc",
        });
        ictCache.set(cacheKey, report);
      } catch {
        continue;
      }
    }

    const fund = await getFundamentalContextForSymbol(pos.symbol).catch(() => null);
    const imminentHigh = fund?.upcomingOrRecentEvents.find(
      (ev) =>
        ev.impact === "High" &&
        ev.minutesFromNow !== null &&
        Math.abs(ev.minutesFromNow) <= 90
    );

    const assessed = evaluateActivePositionDeviation({
      id: pos.id,
      sourceKind: pos.sourceKind,
      symbol: pos.symbol,
      timeframe: pos.timeframe,
      direction: pos.direction,
      entryMid: pos.entryMid,
      stopLoss: pos.stopLoss,
      takeProfit1: pos.takeProfit1,
      invalidationLevel: pos.invalidationLevel,
      createdAt: pos.createdAt,
      livePrice: report.lastPrice,
      quantBias: report.quant.quantBias,
      htfBias: report.htfBias,
      marketStructureTrend: report.marketStructure.trend,
      latestStructureEvent: report.marketStructure.latestEvent,
      ema20Slope: report.quant.indicators.ema20Slope,
      macdMomentum: report.quant.indicators.macd.momentum,
      hasImminentContraNews: Boolean(fund?.highImpactCautionActive || imminentHigh),
      newsHeadline: imminentHigh
        ? `${imminentHigh.currency} ${imminentHigh.title}`
        : fund?.highImpactCautionReason || undefined,
    });
    assessed.userId = pos.userId;
    assessments.push(assessed);

    if (
      (options?.notifyAdmins ?? true) &&
      assessed.status === "CLOSE_POSITION" &&
      adminUsers.length > 0
    ) {
      const targets =
        pos.sourceKind === "journal" && pos.userId
          ? adminUsers.filter((u) => u.id === pos.userId)
          : adminUsers;

      for (const admin of targets) {
        const notif = runWithUserContext(admin.id, () =>
          addNotification({
            kind: "trade_exit_alert",
            bias: assessed.direction === "BUY" ? "Bearish" : "Bullish",
            action: assessed.direction,
            symbol: assessed.symbol,
            timeframe: assessed.timeframe,
            title: `CLOSE POSITION: ${assessed.symbol} ${assessed.direction} (${assessed.timeframe.toUpperCase()})`,
            message: assessed.closeInstruction,
            confidenceScore: 92,
            entryZone: pos.entryText,
            stopLoss: pos.slText,
            takeProfit: pos.tpText,
            source: "DPX Active Position Guard",
            aiReasoning: assessed.reasons.join(" · "),
            targetTab: "admin",
            targetContext:
              pos.sourceKind === "signal"
                ? { signalId: pos.id, subtab: "signals" }
                : { journalEntryId: pos.id, subtab: "signals" },
            adminOnlyRadar: true,
            sourceRefId: `exit_${pos.sourceKind}:${pos.id}`,
            dedupeMinutes: options?.forceRefresh ? 2 : 25,
          })
        );
        if (notif) {
          createdNotifications.push(notif);
        }
      }
    }
  }

  const summary: ActivePositionMonitorSummary = {
    checkedAt: new Date().toISOString(),
    activeCount: assessments.length,
    closeCount: assessments.filter((a) => a.status === "CLOSE_POSITION").length,
    cautionCount: assessments.filter((a) => a.status === "CAUTION").length,
    alertsCreated: createdNotifications.length,
    assessments,
    notifications: createdNotifications,
  };

  lastAssessCache = { at: Date.now(), summary };
  return summary;
}

export async function runScheduledPositionMonitorSweep(): Promise<ActivePositionMonitorSummary | null> {
  if (monitorSweepRunning) return null;
  monitorSweepRunning = true;
  try {
    return await assessAllActiveAdminPositions({ forceRefresh: false, notifyAdmins: true });
  } finally {
    monitorSweepRunning = false;
  }
}
