import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { getFundamentalContextForSymbol } from "./fundamentalContext.js";
import { analyzeIctOnBars } from "./ictEngine.js";
import { evaluateMarketRegimeAndSession } from "./institutionalDiscipline.js";
import { getPlatformConvexSync, getUserByIdUnsafe, pushUserNotification } from "./journalStore.js";
import {
  fetchLiveMarketMicrostructure,
  fetchMarketOHLCV,
  normalizeSymbol,
  type LiveMicrostructureSnapshot,
  type PreferredExchange,
} from "./marketData.js";
import { marketStreamManager, type LiveTickEvent, type StreamConnectionState } from "./marketStream.js";
import { isStaffRole } from "./rbac.js";
import {
  runCausalScalpingBacktest,
  type BacktestSessionFilter,
  type ScalpingBacktestResult,
} from "./scalpingBacktest.js";
import { runEngineBacktest } from "./scalpingEngineBacktest.js";
import { assessScalpEdge, type EdgeAssessment } from "./scalpingEdgeGate.js";
import {
  computeLiveSpread,
  formatSpreadBps,
  computeMultiTimeframeBias,
  computeScalpingPerformance,
  DEFAULT_SCALPING_CONFIG,
  evaluateScalpingEntrySetup,
  evaluateSignalLifecycleTick,
  extractScalpingDetections,
  normalizeScalpingTimeframe,
  SCALPING_TIMEFRAMES,
  synchronizeSetupConfidence,
  timeframeRoleOf,
  validateDirectionalEntry,
  type EntryValidationState,
  type ScalpingAnalysisResult,
  type ScalpingBias,
  type ScalpingConfig,
  type ScalpingPerformanceStats,
  type ScalpingSignalRecord,
  type ScalpingSpreadStatus,
  type ScalpingTimeframe,
  type ScalpingTimeframeSnapshot,
  type SpreadExecutionPolicy,
} from "./scalpingCore.js";
import {
  analyzeMarketIntelligence,
  buildEnhancedIctSmcContext,
  computeLearningDiagnostics,
  computeSetupQualityAndCalibration,
  evaluateScalpingMarketConditions,
  identifyEntryModel,
  TIMEFRAME_STACK_PRESETS,
  type LearningDiagnostics,
  type ScalpingEntryModelId,
  type TimeframePresetId,
  type TimeframeStackPreset,
} from "./scalpingEngineV2.js";

export interface ScalpingFeedStatus {
  symbol: string;
  provider: string;
  connectionState: StreamConnectionState;
  lastPrice: number | null;
  bidPrice: number | null;
  askPrice: number | null;
  spreadPrice: number | null;
  spreadBps: number | null;
  lastUpdatedAt: string | null;
  error?: string;
}

export interface ScalpingOpportunitySummary {
  symbol: string;
  timeframe: ScalpingTimeframe;
  marketBias: ScalpingBias;
  htfBias: ScalpingBias;
  biasScore: number;
  dataAvailable: boolean;
  provider: string;
  currentPrice: number | null;
  spreadBps: number | null;
  spreadStatus?: ScalpingSpreadStatus;
  spreadLabel?: string;
  setupDirection: "BUY" | "SELL" | "NO TRADE";
  entryValidationState?: EntryValidationState;
  entryStatusLabel?: string;
  orderType?: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | "NONE";
  entryLow?: number | null;
  entryHigh?: number | null;
  distanceToZonePct?: number | null;
  setupName: string;
  confidenceScore: number;
  passedSteps: number;
  missingConditions: string[];
  updatedAt: string;
  error?: string;
}

interface UserScalpingStore {
  config: ScalpingConfig;
  signals: ScalpingSignalRecord[];
  opportunities: Record<string, ScalpingOpportunitySummary>;
  lastScanAt: string | null;
}

interface PersistedScalpingFile {
  version: 1;
  users: Record<string, UserScalpingStore>;
}

const MAX_SIGNALS_PER_USER = 120;
const SCAN_INTERVAL_MS = 45_000;

const scalpingEvents = new EventEmitter();
scalpingEvents.setMaxListeners(100);

let storeLoaded = false;
let storeData: PersistedScalpingFile = { version: 1, users: {} };
let persistTimer: NodeJS.Timeout | null = null;

// Live feed state per symbol shared across users
const feedStateBySymbol = new Map<string, ScalpingFeedStatus>();
const activeChannelUnsubs = new Map<string, () => void>();
const userScanInFlight = new Set<string>();

function getStorePath(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "scalping-mode.json");
}

function ensureStoreLoaded() {
  if (storeLoaded) return;
  storeLoaded = true;
  try {
    const file = getStorePath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<PersistedScalpingFile>;
      if (parsed && typeof parsed === "object" && parsed.users && typeof parsed.users === "object") {
        storeData = { version: 1, users: parsed.users };
      }
    }
  } catch {
    storeData = { version: 1, users: {} };
  }
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const file = getStorePath();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(storeData, null, 2), "utf8");
    } catch {
      // ignore write failure
    }
    const { convexClient, fireConvexWrite } = getPlatformConvexSync();
    if (convexClient) {
      fireConvexWrite(
        () =>
          convexClient.mutation("tradingMemory.upsertPlatformSnapshot", {
            snapshotKey: "scalping_state",
            payloadJson: JSON.stringify(storeData),
            updatedAt: new Date().toISOString(),
          }),
        { optionalSchema: true, label: "upsertScalpingSnapshot" }
      );
    }
  }, 500);
}

function getUserStore(userId: string): UserScalpingStore {
  ensureStoreLoaded();
  let rec = storeData.users[userId];
  if (!rec) {
    rec = {
      config: {
        ...DEFAULT_SCALPING_CONFIG,
        instruments: [...DEFAULT_SCALPING_CONFIG.instruments],
      },
      signals: [],
      opportunities: {},
      lastScanAt: null,
    };
    storeData.users[userId] = rec;
  } else {
    rec.config = {
      ...DEFAULT_SCALPING_CONFIG,
      ...rec.config,
      instruments: Array.isArray(rec.config?.instruments) && rec.config.instruments.length > 0
        ? rec.config.instruments
        : [...DEFAULT_SCALPING_CONFIG.instruments],
    };
    if (!Array.isArray(rec.signals)) rec.signals = [];
    if (!rec.opportunities || typeof rec.opportunities !== "object") rec.opportunities = {};
  }
  return rec;
}

function emitUserEvent(userId: string, payload: Record<string, unknown>) {
  scalpingEvents.emit(`user:${userId}`, payload);
}

export function subscribeScalpingEvents(
  userId: string,
  cb: (payload: Record<string, unknown>) => void
): () => void {
  const channel = `user:${userId}`;
  scalpingEvents.on(channel, cb);
  return () => {
    scalpingEvents.off(channel, cb);
  };
}

function notifyScalpingUser(
  userId: string,
  config: ScalpingConfig,
  input: Parameters<typeof pushUserNotification>[2]
) {
  if (!config.notificationsEnabled) return;
  try {
    pushUserNotification(userId, "signals", {
      ...input,
      targetTab: "scalping",
      targetContext: { symbol: input.symbol, timeframe: input.timeframe },
    });
  } catch {
    // ignore notification failure
  }
}

function evaluateAllUsersForTick(symbol: string, evt: LiveTickEvent) {
  ensureStoreLoaded();
  const prev = feedStateBySymbol.get(symbol);
  const nextBid =
    typeof evt.bidPrice === "number" && Number.isFinite(evt.bidPrice)
      ? evt.bidPrice
      : prev?.bidPrice ?? null;
  const nextAsk =
    typeof evt.askPrice === "number" && Number.isFinite(evt.askPrice)
      ? evt.askPrice
      : prev?.askPrice ?? null;
  const spreadPrice =
    nextBid !== null && nextAsk !== null && nextAsk >= nextBid
      ? Number((nextAsk - nextBid).toFixed(nextBid >= 100 ? 2 : 5))
      : prev?.spreadPrice ?? null;
  const mid = nextBid !== null && nextAsk !== null ? (nextBid + nextAsk) / 2 : null;
  const spreadBps =
    mid && mid > 0 && spreadPrice !== null
      ? Number(((spreadPrice / mid) * 10_000).toFixed(2))
      : evt.microstructure?.spreadBps ?? prev?.spreadBps ?? null;

  const updatedFeed: ScalpingFeedStatus = {
    symbol,
    provider: evt.provider || prev?.provider || "Market Feed",
    connectionState: evt.connectionState,
    lastPrice: evt.lastPrice ?? prev?.lastPrice ?? null,
    bidPrice: nextBid,
    askPrice: nextAsk,
    spreadPrice,
    spreadBps,
    lastUpdatedAt: evt.timestamp || new Date().toISOString(),
    error: evt.connectionState === "unavailable" ? evt.message || "DATA UNAVAILABLE" : undefined,
  };
  feedStateBySymbol.set(symbol, updatedFeed);

  const feedJustDisconnected =
    prev && prev.connectionState !== "unavailable" && evt.connectionState === "unavailable";

  for (const [userId, userStore] of Object.entries(storeData.users)) {
    if (!userStore.config.enabled) continue;
    const watchesSymbol = userStore.config.instruments.some(
      (s) => normalizeSymbol(s).display === symbol
    );
    if (!watchesSymbol) continue;

    // Emit live feed update to open Scalping dashboard clients
    emitUserEvent(userId, { type: "feed", feed: updatedFeed });

    if (feedJustDisconnected) {
      notifyScalpingUser(userId, userStore.config, {
        kind: "system",
        bias: "Neutral",
        action: "WAIT",
        symbol,
        timeframe: userStore.config.defaultTimeframe,
        title: `Market Feed Disconnected: ${symbol}`,
        message: `${updatedFeed.provider} feed unavailable for ${symbol}. Displaying DATA UNAVAILABLE until reconnected.`,
        confidenceScore: 0,
        source: updatedFeed.provider,
        dedupeMinutes: 15,
      });
    }

    if (typeof evt.lastPrice === "number" && Number.isFinite(evt.lastPrice) && evt.lastPrice > 0) {
      let dirty = false;
      for (let i = 0; i < userStore.signals.length; i++) {
        const sig = userStore.signals[i];
        if (normalizeSymbol(sig.symbol).display !== symbol) continue;
        const step = evaluateSignalLifecycleTick(sig, evt.lastPrice, {
          candleHigh: evt.candle?.high,
          candleLow: evt.candle?.low,
          candleStartMs: evt.candle?.time,
          nowIso: evt.timestamp || new Date().toISOString(),
          autoExpireMinutes: userStore.config.autoExpireMinutes,
          spreadBps: updatedFeed.spreadBps,
          maxSpreadBps: userStore.config.maxSpreadBps,
          spreadPolicy: userStore.config.spreadPolicy ?? "block_when_unavailable",
        });
        if (step.changed) {
          userStore.signals[i] = step.updated;
          dirty = true;
          emitUserEvent(userId, { type: "signal_update", signal: step.updated });
          notifyTransition(userId, userStore.config, step.updated, step.transition);
        } else if (
          step.updated.currentLivePrice !== sig.currentLivePrice ||
          step.updated.lastCheckedAt !== sig.lastCheckedAt
        ) {
          userStore.signals[i] = step.updated;
        }
      }
      if (dirty) schedulePersist();
    }
  }
}

function notifyTransition(
  userId: string,
  config: ScalpingConfig,
  sig: ScalpingSignalRecord,
  transition?:
    | "waiting_for_retracement"
    | "zone_reached"
    | "activated"
    | "tp_reached"
    | "sl_reached"
    | "invalidated"
    | "expired"
) {
  if (!transition) return;
  const actionWord = sig.direction === "BUY" ? "BUY" : "SELL";
  if (transition === "zone_reached") {
    notifyScalpingUser(userId, config, {
      kind: "system",
      bias: sig.direction === "BUY" ? "Bullish" : "Bearish",
      action: "WAIT",
      symbol: sig.symbol,
      timeframe: sig.timeframe,
      title: `${sig.entryStatusLabel || `Entry Zone Reached: ${sig.symbol}`}`,
      message: sig.outcomeReason || `Live price reached ${sig.entryLow}–${sig.entryHigh}, awaiting execution conditions.`,
      confidenceScore: sig.confidenceScore,
      entryZone: `${sig.entryLow}–${sig.entryHigh}`,
      source: sig.provider,
      dedupeMinutes: 10,
    });
  } else if (transition === "activated") {
    notifyScalpingUser(userId, config, {
      kind: "trade_signal",
      bias: sig.direction === "BUY" ? "Bullish" : "Bearish",
      action: actionWord,
      symbol: sig.symbol,
      timeframe: sig.timeframe,
      title: `Entry Triggered: ${sig.symbol} ${actionWord} @ ${sig.triggeredPrice ?? sig.entryPrice} (${sig.timeframe})`,
      message: `Live price triggered entry inside ${sig.entryLow}–${sig.entryHigh} at ${sig.triggeredAt || sig.updatedAt}. SL ${sig.stopLoss} · TP ${sig.takeProfit}.`,
      confidenceScore: sig.confidenceScore,
      entryZone: `${sig.entryLow}–${sig.entryHigh}`,
      stopLoss: String(sig.stopLoss),
      takeProfit: String(sig.takeProfit),
      riskRewardRatio: sig.riskRewardRatio,
      source: sig.provider,
      dedupeMinutes: 10,
    });
  } else if (transition === "tp_reached") {
    notifyScalpingUser(userId, config, {
      kind: "outcome_update",
      bias: sig.direction === "BUY" ? "Bullish" : "Bearish",
      action: actionWord,
      symbol: sig.symbol,
      timeframe: sig.timeframe,
      title: `TP Reached: ${sig.symbol} ${actionWord} (+${sig.realizedRMultiple ?? sig.riskRewardRatio}R)`,
      message: sig.outcomeReason || `Take profit ${sig.takeProfit} hit on live feed.`,
      confidenceScore: sig.confidenceScore,
      takeProfit: String(sig.takeProfit),
      riskRewardRatio: sig.realizedRMultiple ?? sig.riskRewardRatio,
      source: sig.provider,
      dedupeMinutes: 10,
    });
  } else if (transition === "sl_reached") {
    notifyScalpingUser(userId, config, {
      kind: "trade_exit_alert",
      bias: "Neutral",
      action: actionWord,
      symbol: sig.symbol,
      timeframe: sig.timeframe,
      title: `SL Reached: ${sig.symbol} ${actionWord} (-1R)`,
      message: sig.outcomeReason || `Stop loss ${sig.stopLoss} hit on live feed.`,
      confidenceScore: sig.confidenceScore,
      stopLoss: String(sig.stopLoss),
      source: sig.provider,
      dedupeMinutes: 10,
    });
  } else if (transition === "invalidated") {
    notifyScalpingUser(userId, config, {
      kind: "trade_exit_alert",
      bias: "Neutral",
      action: "WAIT",
      symbol: sig.symbol,
      timeframe: sig.timeframe,
      title: `${sig.missedEntry ? "Missed Entry" : "Setup Invalidated"}: ${sig.symbol} ${sig.timeframe}`,
      message: sig.outcomeReason || "Pending scalping setup invalidated before entry.",
      confidenceScore: sig.confidenceScore,
      source: sig.provider,
      dedupeMinutes: 10,
    });
  }
}

function syncStreamSubscriptions() {
  ensureStoreLoaded();
  const desired = new Set<string>();
  for (const userStore of Object.values(storeData.users)) {
    if (!userStore.config.enabled) continue;
    for (const rawSym of userStore.config.instruments) {
      desired.add(normalizeSymbol(rawSym).display);
    }
  }

  // Unsubscribe removed symbols
  for (const [sym, unsub] of activeChannelUnsubs.entries()) {
    if (!desired.has(sym)) {
      unsub();
      activeChannelUnsubs.delete(sym);
    }
  }

  // Subscribe newly enabled symbols
  for (const sym of desired) {
    if (activeChannelUnsubs.has(sym)) continue;
    const unsub = marketStreamManager.subscribe(sym, "1m", "auto", (evt) => {
      evaluateAllUsersForTick(sym, evt);
    });
    activeChannelUnsubs.set(sym, unsub);
  }
}

export function getScalpingStateForUser(userId: string): {
  config: ScalpingConfig;
  signals: ScalpingSignalRecord[];
  performance: ScalpingPerformanceStats;
  learning: LearningDiagnostics;
  presets: readonly TimeframeStackPreset[];
  opportunities: ScalpingOpportunitySummary[];
  feeds: ScalpingFeedStatus[];
  lastScanAt: string | null;
} {
  const userStore = getUserStore(userId);
  const feeds: ScalpingFeedStatus[] = userStore.config.instruments.map((raw) => {
    const sym = normalizeSymbol(raw).display;
    return (
      feedStateBySymbol.get(sym) ?? {
        symbol: sym,
        provider: "Pending stream",
        connectionState: userStore.config.enabled ? "reconnecting" : "unavailable",
        lastPrice: marketStreamManager.getLatestPrice(sym),
        bidPrice: null,
        askPrice: null,
        spreadPrice: null,
        spreadBps: null,
        lastUpdatedAt: null,
      }
    );
  });

  const opportunities = Object.values(userStore.opportunities).sort((a, b) => {
    if (a.setupDirection !== "NO TRADE" && b.setupDirection === "NO TRADE") return -1;
    if (a.setupDirection === "NO TRADE" && b.setupDirection !== "NO TRADE") return 1;
    return b.confidenceScore - a.confidenceScore;
  });

  return {
    config: userStore.config,
    signals: userStore.signals,
    performance: computeScalpingPerformance(userStore.signals),
    learning: computeLearningDiagnostics(userStore.signals),
    presets: TIMEFRAME_STACK_PRESETS,
    opportunities,
    feeds,
    lastScanAt: userStore.lastScanAt,
  };
}

export function updateScalpingConfigForUser(
  userId: string,
  patch: Partial<ScalpingConfig>
): ReturnType<typeof getScalpingStateForUser> {
  const userStore = getUserStore(userId);
  const next = { ...userStore.config };

  if (typeof patch.enabled === "boolean") next.enabled = patch.enabled;
  if (Array.isArray(patch.instruments)) {
    const cleaned = Array.from(
      new Set(
        patch.instruments
          .map((s) => String(s || "").trim())
          .filter(Boolean)
          .map((s) => normalizeSymbol(s).display)
      )
    ).slice(0, 14);
    if (cleaned.length > 0) next.instruments = cleaned;
  }
  if (typeof patch.defaultTimeframe === "string") {
    next.defaultTimeframe = normalizeScalpingTimeframe(patch.defaultTimeframe);
  }
  if (
    patch.timeframePreset === "precision_scalp" ||
    patch.timeframePreset === "balanced_intraday" ||
    patch.timeframePreset === "htf_swing" ||
    patch.timeframePreset === "custom"
  ) {
    next.timeframePreset = patch.timeframePreset as TimeframePresetId;
  }
  if (typeof patch.minRiskReward === "number" && Number.isFinite(patch.minRiskReward)) {
    next.minRiskReward = Math.max(1.0, Math.min(6.0, Number(patch.minRiskReward.toFixed(1))));
  }
  if (typeof patch.minConfidence === "number" && Number.isFinite(patch.minConfidence)) {
    next.minConfidence = Math.max(40, Math.min(95, Math.round(patch.minConfidence)));
  }
  if (typeof patch.maxSpreadBps === "number" && Number.isFinite(patch.maxSpreadBps)) {
    next.maxSpreadBps = Math.max(2, Math.min(100, Math.round(patch.maxSpreadBps)));
  }
  if (
    patch.spreadPolicy === "block_when_unavailable" ||
    patch.spreadPolicy === "allow_with_warning"
  ) {
    next.spreadPolicy = patch.spreadPolicy as SpreadExecutionPolicy;
  }
  if (typeof patch.autoExpireMinutes === "number" && Number.isFinite(patch.autoExpireMinutes)) {
    next.autoExpireMinutes = Math.max(15, Math.min(720, Math.round(patch.autoExpireMinutes)));
  }
  if (typeof patch.notificationsEnabled === "boolean") {
    next.notificationsEnabled = patch.notificationsEnabled;
  }
  if (typeof patch.autoPublishToPremium === "boolean") {
    next.autoPublishToPremium = patch.autoPublishToPremium;
  }

  userStore.config = next;
  schedulePersist();
  syncStreamSubscriptions();

  if (next.enabled) {
    // Trigger an immediate background scan when turned ON
    void scanScalpingWatchlistForUser(userId).catch(() => undefined);
  }

  return getScalpingStateForUser(userId);
}

/**
 * Runs genuine multi-timeframe (1m..4h) ICT/SMC scalping analysis on a single instrument.
 * Zero mock data: explicitly returns dataAvailable: false when live candles cannot be fetched.
 */
export async function analyzeSymbolForScalping(params: {
  userId: string;
  symbol: string;
  timeframe?: string;
  exchange?: PreferredExchange;
  persistSignal?: boolean;
}): Promise<{ analysis: ScalpingAnalysisResult; createdSignal: ScalpingSignalRecord | null }> {
  const userStore = getUserStore(params.userId);
  const inst = normalizeSymbol(params.symbol);
  const tf = normalizeScalpingTimeframe(params.timeframe || userStore.config.defaultTimeframe);
  const exchange = params.exchange || "auto";
  const nowIso = new Date().toISOString();

  // Fetch microstructure (bid/ask/spread) + multi-TF bars (batched for TradingView to prevent WS throttling)
  const microPromise = fetchLiveMarketMicrostructure(inst.display, exchange).catch(() => null);
  const tfResults: Array<PromiseSettledResult<Awaited<ReturnType<typeof fetchMarketOHLCV>>>> = [];

  if (inst.assetClass === "crypto") {
    const all = await Promise.allSettled(
      SCALPING_TIMEFRAMES.map((t) =>
        fetchMarketOHLCV(inst.display, t, t === tf ? 220 : 120, exchange, false)
      )
    );
    tfResults.push(...all);
  } else {
    // Fast-fail probe: fetch the primary timeframe first so invalid symbols return DATA UNAVAILABLE in ~1-2s
    const primaryIdx = SCALPING_TIMEFRAMES.indexOf(tf);
    let primarySettled: PromiseSettledResult<Awaited<ReturnType<typeof fetchMarketOHLCV>>>;
    try {
      const mkt = await fetchMarketOHLCV(inst.display, tf, 220, exchange, false);
      primarySettled = { status: "fulfilled", value: mkt };
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      const isInvalidSymbol = /invalid|symbol_error|not found|unknown symbol|unsupported|no data|empty/i.test(msg);
      if (isInvalidSymbol) {
        primarySettled = { status: "rejected", reason: firstErr };
      } else {
        await new Promise((r) => setTimeout(r, 160));
        try {
          const mkt = await fetchMarketOHLCV(inst.display, tf, 220, exchange, false);
          primarySettled = { status: "fulfilled", value: mkt };
        } catch (retryErr) {
          primarySettled = { status: "rejected", reason: retryErr };
        }
      }
    }

    if (primarySettled.status === "rejected" || primarySettled.value.bars.length < 25) {
      const failReason =
        primarySettled.status === "rejected"
          ? primarySettled.reason
          : new Error("Insufficient candles");
      for (let i = 0; i < SCALPING_TIMEFRAMES.length; i++) {
        tfResults.push(
          i === primaryIdx ? primarySettled : { status: "rejected", reason: failReason }
        );
      }
    } else {
      const resultMap = new Map<ScalpingTimeframe, PromiseSettledResult<Awaited<ReturnType<typeof fetchMarketOHLCV>>>>();
      resultMap.set(tf, primarySettled);
      const remaining = SCALPING_TIMEFRAMES.filter((t) => t !== tf);
      for (let i = 0; i < remaining.length; i += 2) {
        const batch = remaining.slice(i, i + 2);
        const settled = await Promise.allSettled(
          batch.map(async (t) => {
            try {
              return await fetchMarketOHLCV(inst.display, t, 120, exchange, false);
            } catch {
              await new Promise((r) => setTimeout(r, 160));
              return fetchMarketOHLCV(inst.display, t, 120, exchange, false);
            }
          })
        );
        batch.forEach((t, idx) => resultMap.set(t, settled[idx]));
        if (i + 2 < remaining.length) {
          await new Promise((r) => setTimeout(r, 120));
        }
      }
      for (const t of SCALPING_TIMEFRAMES) {
        tfResults.push(
          resultMap.get(t) ?? { status: "rejected", reason: new Error("Skipped") }
        );
      }
    }
  }

  const micro: LiveMicrostructureSnapshot | null = await microPromise;
  const spreadInfo = computeLiveSpread(micro);

  const byTf = new Map<ScalpingTimeframe, Awaited<ReturnType<typeof fetchMarketOHLCV>>>();
  const timeframeStack: ScalpingTimeframeSnapshot[] = [];

  for (let i = 0; i < SCALPING_TIMEFRAMES.length; i++) {
    const t = SCALPING_TIMEFRAMES[i];
    const settled = tfResults[i];
    if (settled.status === "fulfilled" && settled.value.bars.length >= 25) {
      const mkt = settled.value;
      byTf.set(t, mkt);
      const report = analyzeIctOnBars({
        instrument: mkt.instrument,
        timeframe: t,
        source: mkt.source,
        bars: mkt.bars,
        analysisMode: "ict_smc",
        feedStatus: mkt.feedStatus,
      });
      const rsi = report.quant?.indicators?.rsi14 ?? null;
      const momLabel = report.quant?.quantBias ?? "Neutral";
      const bias: ScalpingBias =
        report.marketStructure.trend.startsWith("Bullish")
          ? "Bullish"
          : report.marketStructure.trend.startsWith("Bearish")
            ? "Bearish"
            : momLabel;
      const lastBar = mkt.bars[mkt.bars.length - 1];
      timeframeStack.push({
        timeframe: t,
        role: timeframeRoleOf(t),
        available: true,
        bias,
        trend: report.marketStructure.trend,
        latestEvent: report.marketStructure.latestEvent || "No major break",
        rsi14: rsi,
        momentumLabel: momLabel,
        lastClose: lastBar?.close ?? null,
        lastBarTime: lastBar?.date ?? null,
        provider: mkt.source,
      });
    } else {
      const reason =
        settled.status === "rejected"
          ? settled.reason instanceof Error
            ? settled.reason.message
            : "Feed error"
          : "Insufficient candles";
      timeframeStack.push({
        timeframe: t,
        role: timeframeRoleOf(t),
        available: false,
        bias: "Neutral",
        trend: "Unavailable",
        latestEvent: "DATA UNAVAILABLE",
        rsi14: null,
        momentumLabel: "Neutral",
        lastClose: null,
        lastBarTime: null,
        provider: null,
        error: reason,
      });
    }
  }

  const primaryMarket = byTf.get(tf);
  if (!primaryMarket || primaryMarket.bars.length < 25) {
    const failStatus = timeframeStack.find((t) => t.timeframe === tf);
    const unavailableResult: ScalpingAnalysisResult = {
      symbol: inst.display,
      timeframe: tf,
      dataAvailable: false,
      dataUnavailableReason:
        failStatus?.error || `DATA UNAVAILABLE — live candles could not be retrieved for ${inst.display} (${tf}).`,
      provider: "Unavailable",
      connectionState: "unavailable",
      lastUpdatedAt: nowIso,
      currentPrice: null,
      bidPrice: spreadInfo.bidPrice,
      askPrice: spreadInfo.askPrice,
      spreadPrice: spreadInfo.spreadPrice,
      spreadBps: spreadInfo.spreadBps,
      marketBias: "Neutral",
      htfBias: "Neutral",
      biasScore: 0,
      biasSummary: `DATA UNAVAILABLE for ${inst.display}. Verify symbol or provider connectivity.`,
      timeframeStack,
      detections: null,
      setupCandidate: {
        ready: false,
        setupConfirmed: false,
        entryTriggered: false,
        direction: "NO TRADE",
        candidateDirection: null,
        entryValidationState: "not_confirmed",
        entryStatusLabel: "DATA UNAVAILABLE",
        orderType: "NONE",
        distanceToZonePrice: null,
        distanceToZonePct: null,
        spreadStatus: spreadInfo.spreadBps === null ? "unavailable" : "ok",
        spreadLabel:
          spreadInfo.spreadBps === null
            ? "SPREAD DATA UNAVAILABLE"
            : `${formatSpreadBps(spreadInfo.spreadBps)} bps`,
        missedEntry: false,
        currentPriceAtEval: null,
        triggeredPrice: null,
        triggeredAt: null,
        setupName: "Data Unavailable",
        confidenceScore: 0,
        entryPrice: null,
        entryLow: null,
        entryHigh: null,
        stopLoss: null,
        takeProfit: null,
        takeProfit2: null,
        invalidationLevel: null,
        riskRewardRatio: null,
        explanation: "Cannot run ICT/SMC scalping analysis without real market candlesticks.",
        missingConditions: ["Live OHLCV data"],
        checklist: [],
        dedupeKey: null,
      },
      bars: [],
      drawings: [],
    };
    return { analysis: unavailableResult, createdSignal: null };
  }

  const htfMarket = byTf.get("1h") ?? byTf.get("4h") ?? byTf.get("30m") ?? undefined;
  const intermediateMarket = byTf.get("15m") ?? undefined;
  const primaryReport = analyzeIctOnBars({
    instrument: primaryMarket.instrument,
    timeframe: tf,
    source: primaryMarket.source,
    bars: primaryMarket.bars,
    htfBars: htfMarket?.bars,
    htfTimeframe: htfMarket?.timeframe,
    intermediateBars: intermediateMarket?.bars,
    intermediateTimeframe: intermediateMarket?.timeframe,
    analysisMode: "ict_smc",
    feedStatus: primaryMarket.feedStatus,
    microstructure: micro ?? undefined,
  });

  const mtfBias = computeMultiTimeframeBias(timeframeStack);
  const detections = extractScalpingDetections(primaryReport);
  const marketIntel = analyzeMarketIntelligence(primaryReport);
  const enhancedSmc = buildEnhancedIctSmcContext(primaryReport);

  // Fetch economic calendar / macro event risk (non-blocking 1.5s cap)
  const fundamental = await Promise.race([
    getFundamentalContextForSymbol(inst.display).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
  ]);

  const assetGroup: "metals" | "forex" | "indices" | "commodities" | "bonds" | "crypto" =
    inst.assetClass === "crypto"
      ? "crypto"
      : inst.assetClass === "forex"
        ? "forex"
        : inst.assetClass === "index"
          ? "indices"
          : inst.assetClass === "bond"
            ? "bonds"
            : /^XAU|^XAG|GOLD|SILVER/i.test(inst.display)
              ? "metals"
              : "commodities";

  const activeSessionName =
    (primaryReport.sessions?.activeSessions ?? []).join(" / ") || "Off-Hours";
  const regime = evaluateMarketRegimeAndSession({
    group: assetGroup,
    lastPrice: primaryReport.lastPrice,
    adx: null,
    ema20: primaryReport.quant?.indicators?.ema20 ?? null,
    ema50: primaryReport.quant?.indicators?.ema50 ?? null,
    atr: primaryReport.atr14 || null,
    spreadPips: null,
    targetPips: null,
    sessionName: activeSessionName,
    hasLiquiditySweep: detections.liquiditySweeps.length > 0,
  });

  const spreadPolicy: SpreadExecutionPolicy = userStore.config.spreadPolicy ?? "block_when_unavailable";

  const marketConditions = evaluateScalpingMarketConditions({
    marketIntel,
    regime,
    fundamental,
    spreadBps: spreadInfo.spreadBps,
    maxSpreadBps: userStore.config.maxSpreadBps,
    spreadPolicy,
    htfBias: mtfBias.htfBias,
    overallBias: mtfBias.overallBias,
    counterTrendAllowedWithStrongEvidence: true,
  });

  const setupCandidate = evaluateScalpingEntrySetup({
    symbol: inst.display,
    timeframe: tf,
    report: primaryReport,
    detections,
    htfBias: mtfBias.htfBias,
    overallBias: mtfBias.overallBias,
    spreadBps: spreadInfo.spreadBps,
    config: userStore.config,
    nowIso,
  });

  // Identify institutional entry model + countertrend risk + spread-adjusted R:R + quality vs calibration
  const wantDir = setupCandidate.direction === "SELL" ? "SELL" : setupCandidate.direction === "BUY" ? "BUY" : mtfBias.overallBias === "Bearish" ? "SELL" : "BUY";
  const wantLower = wantDir === "BUY" ? "bullish" : "bearish";
  const bestZone = wantDir === "BUY" ? enhancedSmc.bestBullishZone : enhancedSmc.bestBearishZone;
  const hasSweepDir = detections.liquiditySweeps.some((s) => s.direction === wantLower);
  const hasChochDir = detections.chochEvents.some((e) => e.direction === wantLower);
  const hasBosDir = detections.bosEvents.some((e) => e.direction === wantLower);
  const latestDispDir = detections.displacements.filter((d) => d.direction === wantLower).slice(-1)[0] ?? null;
  const sweptSessionLevel = detections.liquiditySweeps.some((s) => /PDH|PDL|ASIAN|LONDON|NY|SESSION/i.test(s.poolKind));

  const entryModelInfo = identifyEntryModel({
    direction: wantDir,
    hasSweep: hasSweepDir,
    hasChoch: hasChochDir,
    hasBos: hasBosDir,
    hasDisplacement: Boolean(latestDispDir),
    zoneKind: bestZone?.kind ?? null,
    inKillZone: Boolean(primaryReport.sessions?.inKillZone),
    sweptSessionLevel,
  });

  const htfAligned =
    (wantDir === "BUY" && mtfBias.htfBias === "Bullish") ||
    (wantDir === "SELL" && mtfBias.htfBias === "Bearish");
  const counterTrend =
    (wantDir === "BUY" && mtfBias.htfBias === "Bearish") ||
    (wantDir === "SELL" && mtfBias.htfBias === "Bullish");
  const riskLevel: "Standard" | "Elevated" = counterTrend || !marketConditions.favorable ? "Elevated" : "Standard";

  const spreadAdjustedRR =
    setupCandidate.riskRewardRatio !== null &&
    setupCandidate.entryPrice !== null &&
    setupCandidate.stopLoss !== null &&
    setupCandidate.takeProfit !== null &&
    spreadInfo.spreadPrice !== null
      ? (() => {
          const risk = Math.abs(setupCandidate.entryPrice - setupCandidate.stopLoss) + spreadInfo.spreadPrice;
          const reward = Math.max(0, Math.abs(setupCandidate.takeProfit - setupCandidate.entryPrice) - spreadInfo.spreadPrice);
          return risk > 0 ? Number((reward / risk).toFixed(2)) : null;
        })()
      : setupCandidate.riskRewardRatio;

  const qualityBreakdown = computeSetupQualityAndCalibration({
    direction: wantDir,
    htfAligned,
    counterTrend,
    structureConfirmed: hasChochDir || hasBosDir,
    hasDisplacement: Boolean(latestDispDir && latestDispDir.atrMultiple >= 1.15),
    displacementAtrMultiple: latestDispDir?.atrMultiple ?? 0,
    hasSweep: hasSweepDir,
    entryZoneQuality: bestZone?.qualityScore ?? 30,
    momentumAligned: detections.momentum.label === (wantDir === "BUY" ? "Bullish" : "Bearish"),
    volatilityState: marketIntel.volatilityState,
    spreadBps: spreadInfo.spreadBps,
    maxSpreadBps: userStore.config.maxSpreadBps,
    rr: setupCandidate.riskRewardRatio,
    minRR: userStore.config.minRiskReward,
    sessionQuality: marketConditions.sessionQuality,
    entryModel: entryModelInfo.model,
    timeframe: tf,
    historicalSignals: userStore.signals,
  });

  const expectedDurationLabel =
    tf === "1m" || tf === "3m"
      ? "5–25 min"
      : tf === "5m"
        ? "15–60 min"
        : tf === "15m"
          ? "30–120 min"
          : tf === "30m" || tf === "1h"
            ? "1–6 hours"
            : "Intraday / Swing";

  const invalidationText =
    setupCandidate.invalidationLevel !== null
      ? `Close beyond ${setupCandidate.invalidationLevel} invalidates the ${wantDir} thesis (${entryModelInfo.label}).`
      : "No active trade thesis; awaiting valid liquidity + structure alignment.";

  // Enforce Intelligent Market Condition Filter (and stricter countertrend evidence!)
  const blockedByMarketConditions = !marketConditions.favorable;
  const blockedByCounterTrend =
    counterTrend && !(hasSweepDir && hasChochDir && (latestDispDir?.atrMultiple ?? 0) >= 1.35 && qualityBreakdown.totalScore >= 78);

  const lastBar = primaryMarket.bars[primaryMarket.bars.length - 1];
  const dataTrace = {
    provider: primaryMarket.source,
    candleCount: primaryMarket.bars.length,
    latestBarTime: lastBar?.date ?? null,
    snapshotAt: nowIso,
  };

  const feedStatusCache = feedStateBySymbol.get(inst.display);
  const connectionState: ScalpingAnalysisResult["connectionState"] =
    feedStatusCache?.connectionState ??
    (primaryMarket.feedStatus?.dataFreshness === "live_ws"
      ? "connected_ws"
      : primaryMarket.feedStatus?.dataFreshness === "delayed"
        ? "delayed"
        : "polling_rest");

  const currentPrice =
    feedStatusCache?.lastPrice ??
    micro?.lastPrice ??
    primaryReport.lastPrice ??
    lastBar?.close ??
    null;

  // Synchronize confidence score across Setup Candidate, Step 9 Checklist, Opportunity & History!
  const blockedReason = blockedByMarketConditions
    ? `${marketConditions.verdictLabel}. ${marketConditions.reasons.join(" ")}`
    : blockedByCounterTrend
      ? `Countertrend ${wantDir} vs HTF ${mtfBias.htfBias} blocked — elevated risk requires sweep + CHOCH + ≥1.35× ATR displacement + ≥78 quality score.`
      : null;

  const baseEnriched = synchronizeSetupConfidence(
    setupCandidate,
    qualityBreakdown.totalScore,
    {
      minConfidence: userStore.config.minConfidence,
      blockedReason,
    }
  );

  // Re-validate entry state using the freshest live price and synchronized setupConfirmed flag
  const finalEntryValidation = validateDirectionalEntry({
    direction: baseEnriched.setupConfirmed
      ? (baseEnriched.candidateDirection ?? (wantDir as "BUY" | "SELL"))
      : (baseEnriched.candidateDirection ?? null),
    setupConfirmed: baseEnriched.setupConfirmed,
    entryLow: baseEnriched.entryLow,
    entryHigh: baseEnriched.entryHigh,
    stopLoss: baseEnriched.stopLoss,
    takeProfit: baseEnriched.takeProfit,
    invalidationLevel: baseEnriched.invalidationLevel,
    currentPrice,
    candleHigh: lastBar?.high,
    candleLow: lastBar?.low,
    candleStartMs: lastBar?.time,
    referenceMs: Date.parse(nowIso),
    spreadBps: spreadInfo.spreadBps,
    maxSpreadBps: userStore.config.maxSpreadBps,
    spreadPolicy,
  });

  const finalSetupConfirmed =
    baseEnriched.setupConfirmed &&
    finalEntryValidation.state !== "missed_entry" &&
    finalEntryValidation.state !== "invalidated";
  const finalEntryTriggered =
    finalSetupConfirmed && finalEntryValidation.state === "entry_triggered";

  const enrichedCandidate: ScalpingAnalysisResult["setupCandidate"] = {
    ...baseEnriched,
    ready: finalEntryTriggered,
    setupConfirmed: finalSetupConfirmed,
    entryTriggered: finalEntryTriggered,
    direction: finalSetupConfirmed
      ? (baseEnriched.candidateDirection ?? wantDir)
      : "NO TRADE",
    entryValidationState: finalEntryValidation.state,
    entryStatusLabel: blockedByMarketConditions
      ? marketConditions.verdictLabel
      : blockedByCounterTrend
        ? "NO TRADE — COUNTERTREND BLOCKED"
        : finalEntryValidation.label,
    orderType: finalSetupConfirmed ? finalEntryValidation.orderType : "NONE",
    distanceToZonePrice: finalEntryValidation.distanceToZonePrice,
    distanceToZonePct: finalEntryValidation.distanceToZonePct,
    spreadStatus: finalEntryValidation.spreadStatus,
    spreadLabel: finalEntryValidation.spreadLabel,
    missedEntry: finalEntryValidation.missedEntry,
    currentPriceAtEval: currentPrice,
    triggeredPrice: finalEntryTriggered ? currentPrice : null,
    triggeredAt: finalEntryTriggered ? nowIso : null,
    entryModel: entryModelInfo.model,
    entryModelLabel: entryModelInfo.label,
    counterTrend,
    riskLevel,
    spreadAdjustedRR,
    expectedDurationLabel,
    invalidationText,
    confidenceScore: qualityBreakdown.totalScore,
    calibratedProbabilityPct: qualityBreakdown.calibratedProbabilityPct,
    calibratedSampleSize: qualityBreakdown.calibratedSampleSize,
    explanation: blockedByMarketConditions
      ? `${marketConditions.verdictLabel}. ${marketConditions.reasons.join(" ")}`
      : blockedByCounterTrend
        ? blockedReason || ""
        : finalSetupConfirmed
          ? `${entryModelInfo.label} · ${finalEntryValidation.label}. ${finalEntryValidation.detail}`
          : `${entryModelInfo.label}: ${baseEnriched.explanation}`,
    missingConditions: [
      ...baseEnriched.missingConditions,
      ...(blockedByMarketConditions ? ["Favourable market conditions"] : []),
      ...(blockedByCounterTrend ? ["Stronger countertrend evidence"] : []),
    ],
    checklist: baseEnriched.checklist.map((step) =>
      step.step === 9
        ? {
            ...step,
            passed: finalEntryTriggered,
            detail: finalEntryTriggered
              ? `ENTRY TRIGGERED (${qualityBreakdown.totalScore}% quality). Live price ${currentPrice} reached entry zone (${baseEnriched.entryLow}–${baseEnriched.entryHigh}).`
              : finalSetupConfirmed
                ? `${finalEntryValidation.label} (${qualityBreakdown.totalScore}% quality). ${finalEntryValidation.detail}`
                : blockedReason
                  ? `Blocked (${qualityBreakdown.totalScore}% quality). ${blockedReason}`
                  : step.detail,
          }
        : step
    ),
  };

  // Withhold signals from an engine that has measured itself losing on this instrument.
  let edgeAssessment: EdgeAssessment | null = null;
  if (userStore.config.requirePositiveEdge !== false) {
    const entryFeed = byTf.get(tf);
    edgeAssessment = await assessScalpEdge({
      symbol: inst.display,
      timeframe: tf,
      instrument: inst,
      source: entryFeed?.source ?? primaryMarket.source,
      bars: entryFeed?.bars ?? [],
      fetchMore: async () => (await fetchMarketOHLCV(inst.display, tf, 600, exchange, false)).bars,
      config: {
        minTrades: 8,
        minExpectancyR: 0,
        cacheMinutes: 45,
      },
    });
    enrichedCandidate.edgeAssessment = edgeAssessment;
    if (!edgeAssessment.validated) {
      enrichedCandidate.setupConfirmed = false;
      enrichedCandidate.entryTriggered = false;
      enrichedCandidate.ready = false;
      enrichedCandidate.direction = "NO TRADE";
      enrichedCandidate.orderType = "NONE";
      enrichedCandidate.missingConditions = [...enrichedCandidate.missingConditions, edgeAssessment.reason];
      enrichedCandidate.explanation = `${edgeAssessment.reason} ${enrichedCandidate.explanation}`;
      enrichedCandidate.checklist = enrichedCandidate.checklist.map((step) =>
        step.step === 9 ? { ...step, passed: false, detail: `Withheld — ${edgeAssessment?.reason ?? ""}` } : step
      );
    }
  }

  // Update cached feed snapshot with real microstructure & bar price
  feedStateBySymbol.set(inst.display, {
    symbol: inst.display,
    provider: primaryMarket.source,
    connectionState,
    lastPrice: currentPrice,
    bidPrice: spreadInfo.bidPrice ?? feedStatusCache?.bidPrice ?? null,
    askPrice: spreadInfo.askPrice ?? feedStatusCache?.askPrice ?? null,
    spreadPrice: spreadInfo.spreadPrice ?? feedStatusCache?.spreadPrice ?? null,
    spreadBps: spreadInfo.spreadBps ?? feedStatusCache?.spreadBps ?? null,
    lastUpdatedAt: primaryMarket.feedStatus?.lastUpdatedAt || nowIso,
  });

  // Persist opportunity snapshot (synchronized confidenceScore + entry status!)
  userStore.opportunities[inst.display] = {
    symbol: inst.display,
    timeframe: tf,
    marketBias: mtfBias.overallBias,
    htfBias: mtfBias.htfBias,
    biasScore: mtfBias.score,
    dataAvailable: true,
    provider: primaryMarket.source,
    currentPrice,
    spreadBps: spreadInfo.spreadBps,
    spreadStatus: enrichedCandidate.spreadStatus,
    spreadLabel: enrichedCandidate.spreadLabel,
    setupDirection: enrichedCandidate.direction,
    entryValidationState: enrichedCandidate.entryValidationState,
    entryStatusLabel: enrichedCandidate.entryStatusLabel,
    orderType: enrichedCandidate.orderType,
    entryLow: enrichedCandidate.entryLow,
    entryHigh: enrichedCandidate.entryHigh,
    distanceToZonePct: enrichedCandidate.distanceToZonePct,
    setupName: enrichedCandidate.entryModelLabel || enrichedCandidate.setupName,
    confidenceScore: enrichedCandidate.confidenceScore,
    passedSteps: enrichedCandidate.checklist.filter((c) => c.step <= 8 && c.passed).length,
    missingConditions: enrichedCandidate.missingConditions,
    updatedAt: nowIso,
  };

  let createdSignal: ScalpingSignalRecord | null = null;
  if (
    params.persistSignal !== false &&
    enrichedCandidate.setupConfirmed &&
    (enrichedCandidate.direction === "BUY" || enrichedCandidate.direction === "SELL") &&
    enrichedCandidate.dedupeKey &&
    enrichedCandidate.entryPrice !== null &&
    enrichedCandidate.entryLow !== null &&
    enrichedCandidate.entryHigh !== null &&
    enrichedCandidate.stopLoss !== null &&
    enrichedCandidate.takeProfit !== null &&
    enrichedCandidate.invalidationLevel !== null &&
    enrichedCandidate.riskRewardRatio !== null
  ) {
    const duplicateExists = userStore.signals.some((s) => s.dedupeKey === enrichedCandidate.dedupeKey);
    if (!duplicateExists) {
      // Honest initial status: NEVER mark as "Active" just because technical setup passed!
      const initialStatus: ScalpingSignalRecord["status"] = finalEntryTriggered
        ? "Entry triggered"
        : finalEntryValidation.state === "entry_zone_reached"
          ? "Entry zone reached"
          : "Waiting for retracement";

      const sig: ScalpingSignalRecord = {
        id: `scalp_${crypto.randomUUID().slice(0, 10)}`,
        dedupeKey: enrichedCandidate.dedupeKey,
        symbol: inst.display,
        direction: enrichedCandidate.direction,
        timeframe: tf,
        entryPrice: enrichedCandidate.entryPrice,
        entryLow: enrichedCandidate.entryLow,
        entryHigh: enrichedCandidate.entryHigh,
        stopLoss: enrichedCandidate.stopLoss,
        takeProfit: enrichedCandidate.takeProfit,
        takeProfit2: enrichedCandidate.takeProfit2,
        invalidationLevel: enrichedCandidate.invalidationLevel,
        riskRewardRatio: enrichedCandidate.riskRewardRatio,
        spreadAdjustedRR,
        expectedDurationLabel,
        invalidationText,
        setupName: enrichedCandidate.setupName,
        entryModel: entryModelInfo.model,
        entryModelLabel: entryModelInfo.label,
        marketBias: mtfBias.overallBias,
        htfBias: mtfBias.htfBias,
        counterTrend,
        riskLevel,
        marketRegimeLabel: marketConditions.regimeLabel,
        marketConditionVerdict: marketConditions.verdictLabel,
        technicalExplanation: enrichedCandidate.explanation,
        confidenceScore: enrichedCandidate.confidenceScore,
        calibratedProbabilityPct: qualityBreakdown.calibratedProbabilityPct,
        calibratedSampleSize: qualityBreakdown.calibratedSampleSize,
        spreadBps: spreadInfo.spreadBps,
        spreadStatus: enrichedCandidate.spreadStatus,
        spreadLabel: enrichedCandidate.spreadLabel,
        status: initialStatus,
        entryValidationState: enrichedCandidate.entryValidationState,
        entryStatusLabel: enrichedCandidate.entryStatusLabel,
        orderType: enrichedCandidate.orderType === "NONE" ? null : enrichedCandidate.orderType,
        currentLivePrice: currentPrice,
        distanceToZonePrice: enrichedCandidate.distanceToZonePrice,
        distanceToZonePct: enrichedCandidate.distanceToZonePct,
        missedEntry: false,
        triggeredPrice: finalEntryTriggered ? currentPrice : null,
        setupConfirmedAt: nowIso,
        entryZoneReachedAt:
          finalEntryTriggered || finalEntryValidation.state === "entry_zone_reached"
            ? nowIso
            : null,
        lastCheckedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
        triggeredAt: finalEntryTriggered ? nowIso : null,
        closedAt: null,
        closePrice: null,
        outcomeReason: finalEntryTriggered
          ? `Entry triggered at ${currentPrice} inside ${enrichedCandidate.entryLow}–${enrichedCandidate.entryHigh} (${enrichedCandidate.spreadLabel}).`
          : finalEntryValidation.detail,
        realizedRMultiple: null,
        durationMinutes: null,
        provider: primaryMarket.source,
        publishedToPremium: userStore.config.autoPublishToPremium !== false,
        dataTrace,
        checklist: enrichedCandidate.checklist,
      };
      userStore.signals = [sig, ...userStore.signals].slice(0, MAX_SIGNALS_PER_USER);
      createdSignal = sig;
      emitUserEvent(params.userId, { type: "signal_created", signal: sig });
      notifyScalpingUser(params.userId, userStore.config, {
        kind: "trade_signal",
        bias: sig.direction === "BUY" ? "Bullish" : "Bearish",
        action: finalEntryTriggered ? sig.direction : "WAIT",
        symbol: sig.symbol,
        timeframe: sig.timeframe,
        title: finalEntryTriggered
          ? `Entry Triggered: ${sig.symbol} ${sig.direction} @ ${sig.triggeredPrice} (${sig.timeframe})`
          : `${sig.entryStatusLabel || `UPCOMING ${sig.direction} — WAITING FOR RETRACEMENT`}: ${sig.symbol}`,
        message: `${sig.entryModelLabel || sig.setupName} · Entry ${sig.entryLow}–${sig.entryHigh} (Live ${currentPrice}) · SL ${sig.stopLoss} · TP ${sig.takeProfit} (${sig.riskRewardRatio}R)`,
        confidenceScore: sig.confidenceScore,
        entryZone: `${sig.entryLow}–${sig.entryHigh}`,
        stopLoss: String(sig.stopLoss),
        takeProfit: String(sig.takeProfit),
        riskRewardRatio: sig.riskRewardRatio,
        source: sig.provider,
        aiReasoning: sig.technicalExplanation,
        dedupeMinutes: 20,
      });
    }
  }

  // Also check any open signals for this symbol against latest live candle high/low, spread & structural flip
  if (lastBar && currentPrice !== null) {
    for (let i = 0; i < userStore.signals.length; i++) {
      const s = userStore.signals[i];
      if (s.symbol !== inst.display) continue;
      if (createdSignal && s.id === createdSignal.id) continue;
      const oppositeHtfFlip =
        (s.direction === "BUY" && mtfBias.htfBias === "Bearish") ||
        (s.direction === "SELL" && mtfBias.htfBias === "Bullish");
      const step = evaluateSignalLifecycleTick(s, currentPrice, {
        candleHigh: lastBar.high,
        candleLow: lastBar.low,
        candleStartMs: lastBar.time,
        nowIso,
        autoExpireMinutes: userStore.config.autoExpireMinutes,
        spreadBps: spreadInfo.spreadBps,
        maxSpreadBps: userStore.config.maxSpreadBps,
        spreadPolicy,
        structureInvalidated: oppositeHtfFlip,
        structureInvalidationReason: oppositeHtfFlip
          ? `Higher-timeframe bias flipped to ${mtfBias.htfBias} against pending ${s.direction} setup.`
          : null,
      });
      if (step.changed) {
        userStore.signals[i] = step.updated;
        emitUserEvent(params.userId, { type: "signal_update", signal: step.updated });
        notifyTransition(params.userId, userStore.config, step.updated, step.transition);
      } else {
        userStore.signals[i] = step.updated;
      }
    }
  }

  schedulePersist();

  // Merge exact scalping entry/SL/TP levels onto chart drawings when candidate has valid levels
  const chartDrawings = [...primaryReport.drawings];
  if (
    enrichedCandidate.entryLow !== null &&
    enrichedCandidate.entryHigh !== null &&
    enrichedCandidate.stopLoss !== null &&
    enrichedCandidate.takeProfit !== null
  ) {
    const startTime = primaryMarket.bars[Math.max(0, primaryMarket.bars.length - 40)]?.time;
    const endTime = primaryMarket.bars[primaryMarket.bars.length - 1]?.time;
    chartDrawings.push({
      id: "scalp_entry_zone",
      category: "entry_zone",
      methodology: "ICT",
      shape: "zone",
      label: `Scalp Entry (${enrichedCandidate.direction})`,
      priceLow: enrichedCandidate.entryLow,
      priceHigh: enrichedCandidate.entryHigh,
      startTime,
      endTime,
      direction: enrichedCandidate.direction === "SELL" ? "bearish" : "bullish",
      reason: enrichedCandidate.explanation,
      confidence: enrichedCandidate.confidenceScore,
      timeframe: tf,
      color: enrichedCandidate.direction === "SELL" ? "#f43f5e" : "#10b981",
    });
  }

  return {
    createdSignal,
    analysis: {
      symbol: inst.display,
      timeframe: tf,
      dataAvailable: true,
      dataUnavailableReason: null,
      provider: primaryMarket.source,
      connectionState,
      lastUpdatedAt: nowIso,
      currentPrice,
      bidPrice: spreadInfo.bidPrice,
      askPrice: spreadInfo.askPrice,
      spreadPrice: spreadInfo.spreadPrice,
      spreadBps: spreadInfo.spreadBps,
      marketBias: mtfBias.overallBias,
      htfBias: mtfBias.htfBias,
      biasScore: mtfBias.score,
      biasSummary: mtfBias.summary,
      timeframeStack,
      detections,
      marketIntel,
      enhancedSmc,
      marketConditions,
      qualityBreakdown,
      dataTrace,
      setupCandidate: enrichedCandidate,
      bars: primaryMarket.bars,
      drawings: chartDrawings,
    },
  };
}

export async function scanScalpingWatchlistForUser(userId: string): Promise<{
  scanned: number;
  createdSignals: ScalpingSignalRecord[];
  state: ReturnType<typeof getScalpingStateForUser>;
}> {
  if (userScanInFlight.has(userId)) {
    return { scanned: 0, createdSignals: [], state: getScalpingStateForUser(userId) };
  }
  userScanInFlight.add(userId);
  const userStore = getUserStore(userId);
  const createdSignals: ScalpingSignalRecord[] = [];
  let scanned = 0;

  try {
    const targets = userStore.config.instruments.slice(0, 8);
    for (const rawSym of targets) {
      try {
        const res = await analyzeSymbolForScalping({
          userId,
          symbol: rawSym,
          timeframe: userStore.config.defaultTimeframe,
          persistSignal: true,
        });
        scanned += 1;
        if (res.createdSignal) createdSignals.push(res.createdSignal);
      } catch (err) {
        const sym = normalizeSymbol(rawSym).display;
        userStore.opportunities[sym] = {
          symbol: sym,
          timeframe: userStore.config.defaultTimeframe,
          marketBias: "Neutral",
          htfBias: "Neutral",
          biasScore: 0,
          dataAvailable: false,
          provider: "Unavailable",
          currentPrice: null,
          spreadBps: null,
          setupDirection: "NO TRADE",
          setupName: "Data Unavailable",
          confidenceScore: 0,
          passedSteps: 0,
          missingConditions: ["Live market data"],
          updatedAt: new Date().toISOString(),
          error: err instanceof Error ? err.message : "DATA UNAVAILABLE",
        };
      }
    }
    userStore.lastScanAt = new Date().toISOString();
    schedulePersist();
    const state = getScalpingStateForUser(userId);
    emitUserEvent(userId, { type: "scan_complete", lastScanAt: userStore.lastScanAt, state });
    return { scanned, createdSignals, state };
  } finally {
    userScanInFlight.delete(userId);
  }
}

export function deleteScalpingSignalForUser(userId: string, signalId: string): boolean {
  const userStore = getUserStore(userId);
  const before = userStore.signals.length;
  userStore.signals = userStore.signals.filter((s) => s.id !== signalId);
  if (userStore.signals.length !== before) {
    schedulePersist();
    return true;
  }
  return false;
}

export function dismissScalpingSignalForUser(userId: string, signalId: string): ScalpingSignalRecord | null {
  const userStore = getUserStore(userId);
  const idx = userStore.signals.findIndex((s) => s.id === signalId);
  if (idx === -1) return null;
  const sig = userStore.signals[idx];
  if (sig.status === "TP reached" || sig.status === "SL reached") return sig;
  const nowIso = new Date().toISOString();
  const updated: ScalpingSignalRecord = {
    ...sig,
    status: "Invalidated",
    updatedAt: nowIso,
    closedAt: nowIso,
    outcomeReason: "Manually invalidated by trader.",
  };
  userStore.signals[idx] = updated;
  schedulePersist();
  emitUserEvent(userId, { type: "signal_update", signal: updated });
  return updated;
}

export function setScalpingSignalPublishedForUser(
  userId: string,
  signalId: string,
  published: boolean
): ScalpingSignalRecord | null {
  const userStore = getUserStore(userId);
  const idx = userStore.signals.findIndex((s) => s.id === signalId);
  if (idx === -1) return null;
  const updated: ScalpingSignalRecord = {
    ...userStore.signals[idx],
    publishedToPremium: published,
    updatedAt: new Date().toISOString(),
  };
  userStore.signals[idx] = updated;
  schedulePersist();
  emitUserEvent(userId, { type: "signal_update", signal: updated });
  return updated;
}

export interface PremiumScalpSignalView {
  id: string;
  symbol: string;
  direction: "BUY" | "SELL";
  timeframe: ScalpingTimeframe;
  entryPrice: number;
  entryLow: number;
  entryHigh: number;
  currentLivePrice: number | null;
  distanceToZonePrice: number | null;
  distanceToZonePct: number | null;
  orderType: "BUY LIMIT" | "SELL LIMIT" | "MARKET_IN_ZONE" | null;
  stopLoss: number;
  takeProfit: number;
  takeProfit2: number | null;
  riskRewardRatio: number;
  spreadAdjustedRR: number | null;
  spreadBps: number | null;
  spreadStatus: ScalpingSpreadStatus;
  spreadLabel: string;
  expectedDurationLabel: string | null;
  setupType: string;
  marketBias: ScalpingBias;
  riskLevel: "Standard" | "Elevated";
  counterTrend: boolean;
  confidenceScore: number;
  calibratedProbabilityPct: number | null;
  calibratedSampleSize: number;
  marketConditions: string;
  analysis: string;
  invalidation: string;
  status: ScalpingSignalRecord["status"];
  entryValidationState: EntryValidationState | null;
  entryStatusLabel: string;
  missedEntry: boolean;
  triggeredPrice: number | null;
  triggeredAt: string | null;
  lastCheckedAt: string | null;
  provider: string;
  createdAt: string;
  updatedAt: string;
  realizedRMultiple: number | null;
  outcomeReason: string | null;
}

/**
 * Strictly sanitized read-only feed for Premium members.
 * Exposes ONLY published signals from staff/admin scalping desks — zero admin config, watchlists, or raw diagnostics.
 */
export function getPremiumScalpingSignalsFeed(): {
  signals: PremiumScalpSignalView[];
  supportedPairs: string[];
  performance: ScalpingPerformanceStats;
  lastUpdatedAt: string;
} {
  ensureStoreLoaded();
  const collected: ScalpingSignalRecord[] = [];
  const pairs = new Set<string>();

  for (const [uid, rec] of Object.entries(storeData.users)) {
    const profile = getUserByIdUnsafe(uid);
    if (!profile || !isStaffRole(profile.role)) continue;
    for (const sym of rec.config.instruments || []) {
      pairs.add(normalizeSymbol(sym).display);
    }
    for (const sig of rec.signals || []) {
      if (sig.publishedToPremium !== false) {
        collected.push(sig);
      }
    }
  }

  // Deduplicate by dedupeKey keeping newest update
  const byKey = new Map<string, ScalpingSignalRecord>();
  for (const sig of collected) {
    const existing = byKey.get(sig.dedupeKey);
    if (!existing || Date.parse(sig.updatedAt) > Date.parse(existing.updatedAt)) {
      byKey.set(sig.dedupeKey, sig);
    }
  }

  const deduped = Array.from(byKey.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  const views: PremiumScalpSignalView[] = deduped.slice(0, 80).map((s) => {
    const liveFeedPx = feedStateBySymbol.get(normalizeSymbol(s.symbol).display)?.lastPrice ?? null;
    const currentLive = liveFeedPx ?? s.currentLivePrice ?? null;
    const spreadSt: ScalpingSpreadStatus =
      s.spreadStatus ?? (s.spreadBps === null ? "unavailable" : "ok");
    return {
      id: s.id,
      symbol: s.symbol,
      direction: s.direction,
      timeframe: s.timeframe,
      entryPrice: s.entryPrice,
      entryLow: s.entryLow,
      entryHigh: s.entryHigh,
      currentLivePrice: currentLive,
      distanceToZonePrice: s.distanceToZonePrice ?? null,
      distanceToZonePct: s.distanceToZonePct ?? null,
      orderType: s.orderType ?? null,
      stopLoss: s.stopLoss,
      takeProfit: s.takeProfit,
      takeProfit2: s.takeProfit2,
      riskRewardRatio: s.riskRewardRatio,
      spreadAdjustedRR: s.spreadAdjustedRR ?? null,
      spreadBps: s.spreadBps,
      spreadStatus: spreadSt,
      spreadLabel:
        s.spreadLabel ??
        (spreadSt === "unavailable"
          ? "SPREAD DATA UNAVAILABLE"
          : `${formatSpreadBps(s.spreadBps ?? 0)} bps`),
      expectedDurationLabel: s.expectedDurationLabel ?? null,
      setupType: s.entryModelLabel || s.setupName,
      marketBias: s.marketBias,
      riskLevel: s.riskLevel ?? (s.counterTrend ? "Elevated" : "Standard"),
      counterTrend: Boolean(s.counterTrend),
      confidenceScore: s.confidenceScore,
      calibratedProbabilityPct: s.calibratedProbabilityPct ?? null,
      calibratedSampleSize: s.calibratedSampleSize ?? 0,
      marketConditions: s.marketRegimeLabel || s.marketConditionVerdict || "Standard market conditions",
      analysis: s.technicalExplanation,
      invalidation: s.invalidationText || `Break beyond ${s.invalidationLevel} invalidates the setup.`,
      status: s.status,
      entryValidationState: s.entryValidationState ?? null,
      entryStatusLabel: s.entryStatusLabel || s.status,
      missedEntry: Boolean(s.missedEntry),
      triggeredPrice: s.triggeredPrice ?? null,
      triggeredAt: s.triggeredAt ?? null,
      lastCheckedAt: s.lastCheckedAt ?? null,
      provider: s.provider,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      realizedRMultiple: s.realizedRMultiple,
      outcomeReason: s.outcomeReason,
    };
  });

  return {
    signals: views,
    supportedPairs: Array.from(pairs),
    performance: computeScalpingPerformance(deduped),
    lastUpdatedAt: new Date().toISOString(),
  };
}

export async function runScalpingBacktestForUser(params: {
  symbol: string;
  timeframe?: string;
  barsCount?: number;
  /** "live" replays the engine that publishes signals; "causal" keeps the legacy simplified model. */
  engine?: "live" | "causal";
  entryModel?: ScalpingEntryModelId | "all";
  sessionFilter?: BacktestSessionFilter;
  slAtrBuffer?: number;
  targetRR?: number;
  spreadBps?: number;
  commissionBps?: number;
  slippageBps?: number;
}): Promise<ScalpingBacktestResult> {
  const inst = normalizeSymbol(params.symbol);
  const tf = normalizeScalpingTimeframe(params.timeframe || "5m");
  const limit = Math.max(120, Math.min(500, Math.round(params.barsCount ?? 360)));
  const mkt = await fetchMarketOHLCV(inst.display, tf, limit, "auto", false);
  if (!mkt.bars || mkt.bars.length < 60) {
    throw new Error(`DATA UNAVAILABLE — insufficient historical candles (${mkt.bars?.length ?? 0}) for ${inst.display} (${tf}).`);
  }
  if ((params.engine ?? "live") === "live") {
    return runEngineBacktest({
      symbol: inst.display,
      instrument: mkt.instrument,
      source: mkt.source,
      timeframe: tf,
      bars: mkt.bars,
      spreadBps: params.spreadBps,
      commissionBps: params.commissionBps,
      slippageBps: params.slippageBps,
      sessionFilter: params.sessionFilter,
    });
  }
  return runCausalScalpingBacktest({
    symbol: inst.display,
    timeframe: tf,
    bars: mkt.bars,
    provider: mkt.source,
    entryModel: params.entryModel,
    sessionFilter: params.sessionFilter,
    slAtrBuffer: params.slAtrBuffer,
    targetRR: params.targetRR,
    spreadBps: params.spreadBps,
    commissionBps: params.commissionBps,
    slippageBps: params.slippageBps,
  });
}

let schedulerStarted = false;

async function hydrateScalpingFromRemote(): Promise<void> {
  const { convexClient } = getPlatformConvexSync();
  if (!convexClient) return;
  try {
    const snap = (await convexClient.query("tradingMemory.getPlatformSnapshot", {
      snapshotKey: "scalping_state",
    })) as { payloadJson?: string } | null;
    if (snap?.payloadJson) {
      const parsed = JSON.parse(snap.payloadJson) as Partial<PersistedScalpingFile>;
      if (parsed && typeof parsed === "object" && parsed.users && typeof parsed.users === "object") {
        if (Object.keys(storeData.users).length === 0) {
          storeData = { version: 1, users: parsed.users };
        }
      }
    }
  } catch {
    // ignore when SQL migration is pending
  }
}

export function startScalpingMonitorScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  ensureStoreLoaded();
  void hydrateScalpingFromRemote();
  syncStreamSubscriptions();

  setInterval(() => {
    ensureStoreLoaded();
    syncStreamSubscriptions();
    for (const [userId, userStore] of Object.entries(storeData.users)) {
      if (!userStore.config.enabled) continue;
      const profile = getUserByIdUnsafe(userId);
      if (!profile || !isStaffRole(profile.role)) continue;
      void scanScalpingWatchlistForUser(userId).catch(() => undefined);
    }
  }, SCAN_INTERVAL_MS);
}
