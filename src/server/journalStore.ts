import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

export type JournalOutcome = "OPEN" | "WON" | "LOST" | "BREAKEVEN" | "EXPIRED" | "SAVED_BY_WAIT";
export type MemoryCategory =
  | "mistake_lesson"
  | "winning_pattern"
  | "user_preference"
  | "market_insight";
export type MemorySourceType = "journal_review" | "chat_memory" | "manual";

export interface JournalEntry {
  id: string;
  createdAt: string;
  symbol: string;
  timeframe: string;
  action: "Buy" | "Sell" | "Wait";
  confidence: "Low" | "Medium" | "High";
  visualBias: string;
  quantBias: string;
  aligned: boolean;
  entryZone: string;
  stopLoss: string;
  takeProfit: string;
  holdingPeriod: string;
  riskUsd: number;
  outcome: JournalOutcome;
  pnlPct: number;
  notes: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  hasImage?: boolean;
  brief?: any;
  quant?: any;
  htfQuant?: any;
  scanResults?: any;
  backtest?: any;
  sources?: Array<{ title: string; uri: string }>;
  walletUpdate?: any;
  toolsUsed?: string[];
  providerMeta?: {
    providerId: string;
    providerLabel: string;
    model: string;
    failoverNotes?: string[];
  };
}

export type AiProviderId = "gemini" | "openrouter" | "groq" | "openai" | "xai" | "anthropic";

export interface AiProviderRoutingConfig {
  priorityOrder: AiProviderId[];
  enabledProviders: Record<AiProviderId, boolean>;
  modelOverrides: Partial<Record<AiProviderId, string>>;
  autoFailover: boolean;
  updatedAt: string;
}

export interface AgentSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: ChatTurn[];
}

export interface TradingMemory {
  id: string;
  createdAt: string;
  category: MemoryCategory;
  symbol: string;
  timeframe: string;
  title: string;
  lesson: string;
  mistakeTag?: string;
  sourceType: MemorySourceType;
  sourceRefId?: string;
  importance: number;
}

export type WalletTxType = "profit" | "loss" | "deposit" | "withdrawal" | "reset" | "adjustment";
export type WalletTxSource =
  | "ai_chat"
  | "journal"
  | "manual"
  | "broker_csv"
  | "broker_api"
  | "auto_tracker";

export interface PaperWalletTransaction {
  id: string;
  createdAt: string;
  type: WalletTxType;
  amountUsd: number;
  balanceBefore: number;
  balanceAfter: number;
  symbol?: string;
  timeframe?: string;
  journalEntryId?: string;
  externalRef?: string;
  note: string;
  source: WalletTxSource;
}

export interface PaperWalletState {
  walletId: string;
  startingBalance: number;
  balance: number;
  peakBalance: number;
  totalRealizedProfitUsd: number;
  totalRealizedLossUsd: number;
  netPnlUsd: number;
  netReturnPct: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  currentDrawdownPct: number;
  consecutiveLosses: number;
  tradeCount: number;
  updatedAt: string;
  transactions: PaperWalletTransaction[];
}

export interface LiveReadinessCheck {
  id: string;
  label: string;
  passed: boolean;
  actual: string;
  target: string;
}

export interface LiveReadinessReport {
  verdict: "NOT_READY" | "CAUTION" | "READY_FOR_SMALL_LIVE";
  score: number;
  headline: string;
  recommendedLiveRiskPct: number;
  checks: LiveReadinessCheck[];
  blockers: string[];
  guidance: string;
}

export interface HistoricalAnalysisReport {
  id: string;
  createdAt: string;
  kind: "ict_market" | "screenshot";
  symbol: string;
  timeframe: string;
  platform?: string;
  analysisMode?:
    | "ict"
    | "traditional"
    | "combined"
    | "ict_only"
    | "smc_only"
    | "ict_smc"
    | "existing"
    | "all_combined";
  direction: "Bullish" | "Bearish" | "Neutral";
  action: "BUY" | "SELL" | "NO TRADE";
  confidenceScore: number;
  summary: string;
  payload: any;
  imageDataUrl?: string;
}

const DATA_DIR = path.resolve(process.cwd(), ".vibe-data");
const STATE_FILE = path.join(DATA_DIR, "state.json");
const LEGACY_TMP_STATE_FILE = "/tmp/vibe_trading_hybrid_state.json";

const journalEntries: JournalEntry[] = [];
const sessions = new Map<string, AgentSession>();
const memories: TradingMemory[] = [];
const analysisReports: HistoricalAnalysisReport[] = [];
const walletState: {
  walletId: string;
  startingBalance: number;
  balance: number;
  peakBalance: number;
  totalRealizedProfitUsd: number;
  totalRealizedLossUsd: number;
  maxDrawdownPct: number;
  consecutiveLosses: number;
  updatedAt: string;
  transactions: PaperWalletTransaction[];
  importedFillRefs: string[];
} = {
  walletId: "default_paper_wallet",
  startingBalance: 10000,
  balance: 10000,
  peakBalance: 10000,
  totalRealizedProfitUsd: 0,
  totalRealizedLossUsd: 0,
  maxDrawdownPct: 0,
  consecutiveLosses: 0,
  updatedAt: new Date().toISOString(),
  transactions: [],
  importedFillRefs: [],
};

const VALID_PROVIDER_IDS: AiProviderId[] = [
  "gemini",
  "openrouter",
  "groq",
  "openai",
  "xai",
  "anthropic",
];

const aiProviderRouting: AiProviderRoutingConfig = {
  priorityOrder: [...VALID_PROVIDER_IDS],
  enabledProviders: {
    gemini: true,
    openrouter: true,
    groq: true,
    openai: true,
    xai: true,
    anthropic: true,
  },
  modelOverrides: {},
  autoFailover: true,
  updatedAt: new Date().toISOString(),
};

const CONVEX_URL = (process.env.CONVEX_URL || process.env.VITE_CONVEX_URL || "").trim();
let convexClient: ConvexHttpClient | null = CONVEX_URL ? new ConvexHttpClient(CONVEX_URL) : null;
let convexSynced = false;
let convexWalletReady = false;
let lastConvexError: string | null = null;

function applyLoadedProviderRouting(raw: any): void {
  if (!raw || typeof raw !== "object") return;
  if (Array.isArray(raw.priorityOrder)) {
    const valid = raw.priorityOrder.filter((id: unknown): id is AiProviderId =>
      VALID_PROVIDER_IDS.includes(id as AiProviderId)
    );
    const missing = VALID_PROVIDER_IDS.filter((id) => !valid.includes(id));
    aiProviderRouting.priorityOrder = [...new Set([...valid, ...missing])];
  }
  if (raw.enabledProviders && typeof raw.enabledProviders === "object") {
    for (const id of VALID_PROVIDER_IDS) {
      if (typeof raw.enabledProviders[id] === "boolean") {
        aiProviderRouting.enabledProviders[id] = raw.enabledProviders[id];
      }
    }
  }
  if (raw.modelOverrides && typeof raw.modelOverrides === "object") {
    const clean: Partial<Record<AiProviderId, string>> = {};
    for (const id of VALID_PROVIDER_IDS) {
      const val = raw.modelOverrides[id];
      if (typeof val === "string" && val.trim()) {
        clean[id] = val.trim().slice(0, 120);
      }
    }
    aiProviderRouting.modelOverrides = clean;
  }
  if (typeof raw.autoFailover === "boolean") {
    aiProviderRouting.autoFailover = raw.autoFailover;
  }
  if (typeof raw.updatedAt === "string") {
    aiProviderRouting.updatedAt = raw.updatedAt;
  }
}

function applyLoadedWalletState(rawWallet: any): void {
  if (!rawWallet || typeof rawWallet !== "object") return;
  if (Number.isFinite(Number(rawWallet.startingBalance))) {
    walletState.startingBalance = Number(rawWallet.startingBalance);
  }
  if (Number.isFinite(Number(rawWallet.balance))) {
    walletState.balance = Number(rawWallet.balance);
  }
  if (Number.isFinite(Number(rawWallet.peakBalance))) {
    walletState.peakBalance = Number(rawWallet.peakBalance);
  }
  if (Number.isFinite(Number(rawWallet.totalRealizedProfitUsd))) {
    walletState.totalRealizedProfitUsd = Number(rawWallet.totalRealizedProfitUsd);
  }
  if (Number.isFinite(Number(rawWallet.totalRealizedLossUsd))) {
    walletState.totalRealizedLossUsd = Number(rawWallet.totalRealizedLossUsd);
  }
  if (Number.isFinite(Number(rawWallet.maxDrawdownPct))) {
    walletState.maxDrawdownPct = Number(rawWallet.maxDrawdownPct);
  }
  if (Number.isFinite(Number(rawWallet.consecutiveLosses))) {
    walletState.consecutiveLosses = Number(rawWallet.consecutiveLosses);
  }
  if (typeof rawWallet.updatedAt === "string") {
    walletState.updatedAt = rawWallet.updatedAt;
  }
  if (Array.isArray(rawWallet.transactions)) {
    walletState.transactions = rawWallet.transactions;
  }
  if (Array.isArray(rawWallet.importedFillRefs)) {
    walletState.importedFillRefs = rawWallet.importedFillRefs.filter((r: unknown) => typeof r === "string");
  }
}

function loadLocalState(): void {
  try {
    const fileToLoad = fs.existsSync(STATE_FILE)
      ? STATE_FILE
      : fs.existsSync(LEGACY_TMP_STATE_FILE)
        ? LEGACY_TMP_STATE_FILE
        : null;
    if (!fileToLoad) return;
    const raw = JSON.parse(fs.readFileSync(fileToLoad, "utf-8"));
    if (Array.isArray(raw.journalEntries)) {
      journalEntries.push(...raw.journalEntries);
    }
    if (Array.isArray(raw.sessions)) {
      for (const s of raw.sessions) {
        if (s?.id) sessions.set(s.id, s);
      }
    }
    if (Array.isArray(raw.memories)) {
      memories.push(...raw.memories);
    }
    if (Array.isArray(raw.analysisReports)) {
      analysisReports.push(...raw.analysisReports.slice(0, 40));
    }
    applyLoadedWalletState(raw.walletState);
    applyLoadedProviderRouting(raw.aiProviderRouting);
    if (fileToLoad === LEGACY_TMP_STATE_FILE) {
      saveLocalState();
    }
  } catch {
    // ignore corrupt state cache
  }
}

function saveLocalState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(
      tmpFile,
      JSON.stringify(
        {
          version: 3,
          savedAt: new Date().toISOString(),
          journalEntries,
          sessions: Array.from(sessions.values()),
          memories,
          analysisReports: analysisReports.slice(0, 40),
          walletState,
          aiProviderRouting,
        },
        null,
        2
      ),
      "utf-8"
    );
    fs.renameSync(tmpFile, STATE_FILE);
  } catch {
    // non-fatal
  }
}

loadLocalState();

if (sessions.size === 0) {
  const id = "sess_hybrid_default";
  const now = new Date().toISOString();
  sessions.set(id, {
    id,
    title: "Chart Analysis Workspace",
    createdAt: now,
    updatedAt: now,
    turns: [],
  });
}

function fireConvexWrite(op: () => Promise<unknown>): void {
  if (!convexClient) return;
  void op()
    .then(() => {
      convexSynced = true;
      lastConvexError = null;
    })
    .catch((err) => {
      lastConvexError = err instanceof Error ? err.message : String(err);
      console.warn("[Convex] Background sync warning:", lastConvexError);
    });
}

export async function initMemoryStore(): Promise<void> {
  if (!convexClient) {
    const url = (process.env.CONVEX_URL || process.env.VITE_CONVEX_URL || "").trim();
    if (url) convexClient = new ConvexHttpClient(url);
  }
  if (!convexClient) return;

  try {
    const [remoteSessions, remoteJournal, remoteMemories] = await Promise.all([
      convexClient.query(anyApi.tradingMemory.listSessionsWithTurns, {}) as Promise<AgentSession[]>,
      convexClient.query(anyApi.tradingMemory.listJournalEntries, {}) as Promise<JournalEntry[]>,
      convexClient.query(anyApi.tradingMemory.listMemories, {}) as Promise<TradingMemory[]>,
    ]);

    if (Array.isArray(remoteSessions) && remoteSessions.length > 0) {
      sessions.clear();
      for (const s of remoteSessions) {
        sessions.set(s.id, s);
      }
    } else {
      // Seed existing default/local sessions into Convex on first connect
      for (const s of sessions.values()) {
        await convexClient.mutation(anyApi.tradingMemory.createSession, {
          sessionId: s.id,
          title: s.title,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        });
      }
    }

    if (Array.isArray(remoteJournal) && remoteJournal.length > 0) {
      journalEntries.splice(0, journalEntries.length, ...remoteJournal);
    }
    if (Array.isArray(remoteMemories) && remoteMemories.length > 0) {
      memories.splice(0, memories.length, ...remoteMemories);
    }

    // Optional wallet sync (fault-tolerant if Convex schema hasn't pushed paperWallets yet)
    try {
      const remoteWalletRes = (await convexClient.query(anyApi.tradingMemory.getWalletState, {
        walletId: "default_paper_wallet",
      })) as { wallet?: any; transactions?: PaperWalletTransaction[] };
      convexWalletReady = true;
      if (remoteWalletRes?.wallet) {
        walletState.startingBalance = Number(remoteWalletRes.wallet.startingBalance) || 10000;
        const remoteBal = Number(remoteWalletRes.wallet.balance);
        walletState.balance = Number.isFinite(remoteBal) ? remoteBal : 10000;
        walletState.peakBalance = Number(remoteWalletRes.wallet.peakBalance) || walletState.balance;
        walletState.totalRealizedProfitUsd = Number(remoteWalletRes.wallet.totalRealizedProfitUsd) || 0;
        walletState.totalRealizedLossUsd = Number(remoteWalletRes.wallet.totalRealizedLossUsd) || 0;
        walletState.maxDrawdownPct = Number(remoteWalletRes.wallet.maxDrawdownPct) || 0;
        walletState.consecutiveLosses = Number(remoteWalletRes.wallet.consecutiveLosses) || 0;
        walletState.updatedAt = remoteWalletRes.wallet.updatedAt || new Date().toISOString();
      }
      if (Array.isArray(remoteWalletRes?.transactions) && remoteWalletRes.transactions.length > 0) {
        walletState.transactions = remoteWalletRes.transactions;
      }
    } catch {
      convexWalletReady = false;
    }

    convexSynced = true;
    lastConvexError = null;
    saveLocalState();
    console.log(
      `[Convex] Synced ${sessions.size} sessions, ${journalEntries.length} journal entries, ${memories.length} AI memories (wallet table ready: ${convexWalletReady})`
    );
  } catch (err) {
    lastConvexError = err instanceof Error ? err.message : String(err);
    console.warn("[Convex] Falling back to durable workspace store:", lastConvexError);
  }
}

export function getStorageStatus() {
  const configured = Boolean(CONVEX_URL || process.env.CONVEX_URL || process.env.VITE_CONVEX_URL);
  return {
    backend: configured && convexSynced ? ("convex" as const) : ("local-durable-disk" as const),
    convexUrlConfigured: configured,
    convexSynced,
    convexWalletReady,
    dataFile: ".vibe-data/state.json",
    lastConvexError,
    sessionCount: sessions.size,
    journalCount: journalEntries.length,
    memoryCount: memories.length,
  };
}

export function getAiProviderRoutingConfig(): AiProviderRoutingConfig {
  return {
    priorityOrder: [...aiProviderRouting.priorityOrder],
    enabledProviders: { ...aiProviderRouting.enabledProviders },
    modelOverrides: { ...aiProviderRouting.modelOverrides },
    autoFailover: aiProviderRouting.autoFailover,
    updatedAt: aiProviderRouting.updatedAt,
  };
}

export function updateAiProviderRoutingConfig(patch: {
  priorityOrder?: AiProviderId[];
  enabledProviders?: Partial<Record<AiProviderId, boolean>>;
  modelOverrides?: Partial<Record<AiProviderId, string>>;
  autoFailover?: boolean;
}): AiProviderRoutingConfig {
  if (Array.isArray(patch.priorityOrder)) {
    const valid = patch.priorityOrder.filter((id): id is AiProviderId =>
      VALID_PROVIDER_IDS.includes(id)
    );
    const missing = VALID_PROVIDER_IDS.filter((id) => !valid.includes(id));
    aiProviderRouting.priorityOrder = [...new Set([...valid, ...missing])];
  }
  if (patch.enabledProviders && typeof patch.enabledProviders === "object") {
    for (const id of VALID_PROVIDER_IDS) {
      if (typeof patch.enabledProviders[id] === "boolean") {
        aiProviderRouting.enabledProviders[id] = patch.enabledProviders[id] as boolean;
      }
    }
  }
  if (patch.modelOverrides && typeof patch.modelOverrides === "object") {
    for (const id of VALID_PROVIDER_IDS) {
      if (id in patch.modelOverrides) {
        const val = patch.modelOverrides[id];
        if (typeof val === "string" && val.trim()) {
          aiProviderRouting.modelOverrides[id] = val.trim().slice(0, 120);
        } else {
          delete aiProviderRouting.modelOverrides[id];
        }
      }
    }
  }
  if (typeof patch.autoFailover === "boolean") {
    aiProviderRouting.autoFailover = patch.autoFailover;
  }
  aiProviderRouting.updatedAt = new Date().toISOString();
  saveLocalState();
  return getAiProviderRoutingConfig();
}

export function exportFullState() {
  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    journalEntries: journalEntries.slice(),
    sessions: Array.from(sessions.values()),
    memories: memories.slice(),
    analysisReports: analysisReports.slice(),
    walletState: {
      ...walletState,
      transactions: walletState.transactions.slice(),
      importedFillRefs: walletState.importedFillRefs.slice(),
    },
    aiProviderRouting: getAiProviderRoutingConfig(),
  };
}

export function importFullState(raw: unknown): {
  sessionsImported: number;
  journalImported: number;
  memoriesImported: number;
} {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid backup payload: expected JSON object.");
  }
  const obj = raw as Record<string, any>;
  if (!Array.isArray(obj.journalEntries) && !Array.isArray(obj.sessions) && !Array.isArray(obj.memories) && !obj.walletState) {
    throw new Error("Backup JSON does not contain sessions, journalEntries, memories, or walletState.");
  }

  if (Array.isArray(obj.journalEntries)) {
    const valid = obj.journalEntries.filter((e) => e && typeof e.id === "string" && typeof e.symbol === "string");
    journalEntries.splice(0, journalEntries.length, ...valid);
  }
  if (Array.isArray(obj.sessions)) {
    sessions.clear();
    for (const s of obj.sessions) {
      if (s && typeof s.id === "string" && Array.isArray(s.turns)) {
        sessions.set(s.id, s);
      }
    }
    if (sessions.size === 0) {
      const id = "sess_hybrid_default";
      const now = new Date().toISOString();
      sessions.set(id, { id, title: "Chart Analysis Workspace", createdAt: now, updatedAt: now, turns: [] });
    }
  }
  if (Array.isArray(obj.memories)) {
    const validMem = obj.memories.filter((m) => m && typeof m.id === "string" && typeof m.title === "string");
    memories.splice(0, memories.length, ...validMem);
  }
  if (Array.isArray(obj.analysisReports)) {
    const validRep = obj.analysisReports.filter((r) => r && typeof r.id === "string" && typeof r.symbol === "string");
    analysisReports.splice(0, analysisReports.length, ...validRep.slice(0, 40));
  }
  if (obj.walletState) {
    applyLoadedWalletState(obj.walletState);
  }
  if (obj.aiProviderRouting) {
    applyLoadedProviderRouting(obj.aiProviderRouting);
  }
  saveLocalState();
  return {
    sessionsImported: sessions.size,
    journalImported: journalEntries.length,
    memoriesImported: memories.length,
  };
}

export function listAnalysisReports(): HistoricalAnalysisReport[] {
  return analysisReports.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getAnalysisReport(id: string): HistoricalAnalysisReport | undefined {
  return analysisReports.find((r) => r.id === id);
}

export function saveAnalysisReport(
  input: Omit<HistoricalAnalysisReport, "id" | "createdAt"> & { id?: string; createdAt?: string }
): HistoricalAnalysisReport {
  const report: HistoricalAnalysisReport = {
    ...input,
    id: input.id || `rep_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: input.createdAt || new Date().toISOString(),
  };
  const existingIdx = analysisReports.findIndex((r) => r.id === report.id);
  if (existingIdx >= 0) analysisReports.splice(existingIdx, 1);
  analysisReports.unshift(report);
  if (analysisReports.length > 40) analysisReports.length = 40;
  saveLocalState();
  return report;
}

export function deleteAnalysisReport(id: string): boolean {
  const idx = analysisReports.findIndex((r) => r.id === id);
  if (idx < 0) return false;
  analysisReports.splice(idx, 1);
  saveLocalState();
  return true;
}

export function listAgentSessions() {
  return Array.from(sessions.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getAgentSession(id: string): AgentSession | undefined {
  return sessions.get(id);
}

export function createAgentSession(title?: string): AgentSession {
  const id = `sess_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const now = new Date().toISOString();
  const s: AgentSession = {
    id,
    title: title?.trim() || "New Chart Research",
    createdAt: now,
    updatedAt: now,
    turns: [],
  };
  sessions.set(id, s);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.createSession, {
      sessionId: s.id,
      title: s.title,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })
  );

  return s;
}

export function appendSessionTurn(sessionId: string, turn: ChatTurn, maybeTitle?: string): AgentSession {
  let s = sessions.get(sessionId);
  if (!s) {
    s = createAgentSession(maybeTitle);
  }
  if (
    maybeTitle &&
    s.turns.length === 0 &&
    (s.title === "Chart Analysis Workspace" || s.title === "New Chart Research" || s.title === "New Chat")
  ) {
    s.title = maybeTitle;
  }
  s.turns.push(turn);
  s.updatedAt = new Date().toISOString();
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.appendTurn, {
      sessionId: s!.id,
      maybeTitle,
      turnId: turn.id,
      role: turn.role,
      content: turn.content,
      createdAt: turn.createdAt,
      hasImage: turn.hasImage,
      briefJson: turn.brief ? JSON.stringify(turn.brief) : undefined,
      quantJson: turn.quant ? JSON.stringify(turn.quant) : undefined,
      htfQuantJson: turn.htfQuant ? JSON.stringify(turn.htfQuant) : undefined,
      scanResultsJson: turn.scanResults ? JSON.stringify(turn.scanResults) : undefined,
      backtestJson: turn.backtest ? JSON.stringify(turn.backtest) : undefined,
      sourcesJson: turn.sources ? JSON.stringify(turn.sources) : undefined,
      toolsUsed: turn.toolsUsed,
    })
  );

  return s;
}

export function listJournalEntries(): JournalEntry[] {
  return journalEntries.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addJournalEntry(input: Omit<JournalEntry, "id" | "createdAt">): JournalEntry {
  const entry: JournalEntry = {
    ...input,
    id: `jrn_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  journalEntries.unshift(entry);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.addJournalEntry, {
      entryId: entry.id,
      createdAt: entry.createdAt,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      action: entry.action,
      confidence: entry.confidence,
      visualBias: entry.visualBias,
      quantBias: entry.quantBias,
      aligned: entry.aligned,
      entryZone: entry.entryZone,
      stopLoss: entry.stopLoss,
      takeProfit: entry.takeProfit,
      holdingPeriod: entry.holdingPeriod,
      riskUsd: entry.riskUsd,
      outcome: entry.outcome,
      pnlPct: entry.pnlPct,
      notes: entry.notes,
    })
  );

  return entry;
}

export function updateJournalEntry(
  id: string,
  patch: Partial<Pick<JournalEntry, "outcome" | "pnlPct" | "notes">>
): JournalEntry | null {
  const item = journalEntries.find((e) => e.id === id);
  if (!item) return null;
  if (patch.outcome) item.outcome = patch.outcome;
  if (typeof patch.pnlPct === "number" && Number.isFinite(patch.pnlPct)) item.pnlPct = patch.pnlPct;
  if (typeof patch.notes === "string") item.notes = patch.notes;
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.updateJournalEntry, {
      entryId: id,
      outcome: patch.outcome,
      pnlPct: patch.pnlPct,
      notes: patch.notes,
    })
  );

  return item;
}

export function deleteJournalEntry(id: string): boolean {
  const idx = journalEntries.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  journalEntries.splice(idx, 1);
  saveLocalState();

  fireConvexWrite(() => convexClient!.mutation(anyApi.tradingMemory.deleteJournalEntry, { entryId: id }));
  return true;
}

export function computeJournalStats() {
  const closedTrades = journalEntries.filter(
    (e) =>
      e.action !== "Wait" &&
      (e.outcome === "WON" || e.outcome === "LOST" || e.outcome === "BREAKEVEN" || e.outcome === "EXPIRED")
  );
  const wins = closedTrades.filter((e) => e.outcome === "WON");
  const losses = closedTrades.filter((e) => e.outcome === "LOST");
  const winRate = closedTrades.length > 0 ? wins.length / closedTrades.length : 0;
  const avgWin = wins.length > 0 ? wins.reduce((s, e) => s + Math.abs(e.pnlPct), 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((s, e) => s + Math.abs(e.pnlPct), 0) / losses.length : 0;
  const expectancy = winRate * avgWin - (1 - winRate) * avgLoss;
  const alignedClosed = closedTrades.filter((e) => e.aligned);
  const alignedWinRate =
    alignedClosed.length > 0
      ? alignedClosed.filter((e) => e.outcome === "WON").length / alignedClosed.length
      : 0;
  const savedByWait = journalEntries.filter((e) => e.outcome === "SAVED_BY_WAIT").length;
  const totalWaits = journalEntries.filter((e) => e.action === "Wait").length;

  return {
    totalLogged: journalEntries.length,
    openTrades: journalEntries.filter((e) => e.outcome === "OPEN" && e.action !== "Wait").length,
    closedTrades: closedTrades.length,
    winRate: Number((winRate * 100).toFixed(1)),
    expectancyPct: Number(expectancy.toFixed(2)),
    alignedWinRate: Number((alignedWinRate * 100).toFixed(1)),
    totalWaits,
    savedByWait,
  };
}

// --- Paper Wallet Ledger & Live-Trade Readiness Engine ---

function mapSourceForConvex(source: WalletTxSource): "ai_chat" | "journal" | "manual" {
  if (source === "ai_chat") return "ai_chat";
  if (source === "journal" || source === "auto_tracker") return "journal";
  return "manual";
}

function syncWalletToConvex(tx?: PaperWalletTransaction): void {
  fireConvexWrite(async () => {
    await convexClient!.mutation(anyApi.tradingMemory.upsertWalletState, {
      walletId: walletState.walletId,
      startingBalance: walletState.startingBalance,
      balance: walletState.balance,
      peakBalance: walletState.peakBalance,
      totalRealizedProfitUsd: walletState.totalRealizedProfitUsd,
      totalRealizedLossUsd: walletState.totalRealizedLossUsd,
      maxDrawdownPct: walletState.maxDrawdownPct,
      consecutiveLosses: walletState.consecutiveLosses,
      updatedAt: walletState.updatedAt,
    });
    if (tx) {
      await convexClient!.mutation(anyApi.tradingMemory.addWalletTransaction, {
        txId: tx.id,
        createdAt: tx.createdAt,
        type: tx.type,
        amountUsd: tx.amountUsd,
        balanceBefore: tx.balanceBefore,
        balanceAfter: tx.balanceAfter,
        symbol: tx.symbol,
        timeframe: tx.timeframe,
        journalEntryId: tx.journalEntryId,
        note: tx.note,
        source: mapSourceForConvex(tx.source),
      });
    }
  });
}

export function hasImportedFill(externalRef: string): boolean {
  if (!externalRef) return false;
  if (walletState.importedFillRefs.includes(externalRef)) return true;
  return walletState.transactions.some((t) => t.externalRef === externalRef);
}

export function getWalletSummary(): PaperWalletState {
  const netPnlUsd = Number((walletState.totalRealizedProfitUsd - walletState.totalRealizedLossUsd).toFixed(2));
  const denom = walletState.startingBalance > 0 ? walletState.startingBalance : 10000;
  const netReturnPct = Number(((netPnlUsd / denom) * 100).toFixed(2));
  const profitFactor =
    walletState.totalRealizedLossUsd > 0
      ? Number((walletState.totalRealizedProfitUsd / walletState.totalRealizedLossUsd).toFixed(2))
      : walletState.totalRealizedProfitUsd > 0
        ? 99
        : null;
  const currentDrawdownPct =
    walletState.peakBalance > 0 && walletState.balance < walletState.peakBalance
      ? Number((((walletState.peakBalance - walletState.balance) / walletState.peakBalance) * 100).toFixed(2))
      : 0;
  const tradeCount = walletState.transactions.filter((t) => t.type === "profit" || t.type === "loss").length;

  return {
    walletId: walletState.walletId,
    startingBalance: Number(walletState.startingBalance.toFixed(2)),
    balance: Number(walletState.balance.toFixed(2)),
    peakBalance: Number(walletState.peakBalance.toFixed(2)),
    totalRealizedProfitUsd: Number(walletState.totalRealizedProfitUsd.toFixed(2)),
    totalRealizedLossUsd: Number(walletState.totalRealizedLossUsd.toFixed(2)),
    netPnlUsd,
    netReturnPct,
    profitFactor,
    maxDrawdownPct: Number(walletState.maxDrawdownPct.toFixed(2)),
    currentDrawdownPct,
    consecutiveLosses: walletState.consecutiveLosses,
    tradeCount,
    updatedAt: walletState.updatedAt,
    transactions: walletState.transactions.slice(0, 40),
  };
}

export function recordWalletTradePnl(params: {
  kind: "profit" | "loss";
  amountUsd: number;
  symbol?: string;
  timeframe?: string;
  journalEntryId?: string;
  externalRef?: string;
  note?: string;
  source?: WalletTxSource;
  skipJournalCreation?: boolean;
}): { transaction: PaperWalletTransaction; wallet: PaperWalletState; journalEntry?: JournalEntry } {
  const absAmount = Math.abs(Number(params.amountUsd));
  if (!Number.isFinite(absAmount) || absAmount <= 0) {
    throw new Error("amountUsd must be a positive number.");
  }
  const signedDelta = params.kind === "profit" ? absAmount : -absAmount;
  const balanceBefore = Number(walletState.balance.toFixed(2));
  const balanceAfter = Number(Math.max(0, balanceBefore + signedDelta).toFixed(2));
  const now = new Date().toISOString();

  walletState.balance = balanceAfter;
  if (balanceAfter > walletState.peakBalance) {
    walletState.peakBalance = balanceAfter;
  }
  if (params.kind === "profit") {
    walletState.totalRealizedProfitUsd = Number((walletState.totalRealizedProfitUsd + absAmount).toFixed(2));
    walletState.consecutiveLosses = 0;
  } else {
    walletState.totalRealizedLossUsd = Number((walletState.totalRealizedLossUsd + absAmount).toFixed(2));
    walletState.consecutiveLosses += 1;
  }

  if (walletState.peakBalance > 0 && balanceAfter < walletState.peakBalance) {
    const ddPct = ((walletState.peakBalance - balanceAfter) / walletState.peakBalance) * 100;
    if (ddPct > walletState.maxDrawdownPct) {
      walletState.maxDrawdownPct = Number(ddPct.toFixed(2));
    }
  }
  walletState.updatedAt = now;

  let linkedEntry: JournalEntry | undefined;
  const pnlPct =
    balanceBefore > 0 ? Number(((signedDelta / balanceBefore) * 100).toFixed(2)) : 0;
  const cleanSymbol = params.symbol?.trim().toUpperCase();

  if (params.journalEntryId) {
    const patched = updateJournalEntry(params.journalEntryId, {
      outcome: params.kind === "profit" ? "WON" : "LOST",
      pnlPct,
      notes: params.note,
    });
    if (patched) linkedEntry = patched;
  } else if (cleanSymbol && !params.skipJournalCreation) {
    const openMatch = journalEntries.find(
      (e) =>
        e.outcome === "OPEN" &&
        e.action !== "Wait" &&
        e.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") === cleanSymbol.replace(/[^A-Z0-9]/g, "")
    );
    if (openMatch) {
      const patched = updateJournalEntry(openMatch.id, {
        outcome: params.kind === "profit" ? "WON" : "LOST",
        pnlPct,
        notes: params.note ? `${openMatch.notes ? `${openMatch.notes} | ` : ""}${params.note}` : openMatch.notes,
      });
      if (patched) linkedEntry = patched;
    } else {
      linkedEntry = addJournalEntry({
        symbol: cleanSymbol,
        timeframe: (params.timeframe || "4h").trim(),
        action: "Buy",
        confidence: "Medium",
        visualBias: "Neutral",
        quantBias: "Neutral",
        aligned: true,
        entryZone:
          params.source === "broker_csv" || params.source === "broker_api"
            ? "Broker Fill Import"
            : "Logged via wallet P&L",
        stopLoss: "N/A",
        takeProfit: "N/A",
        holdingPeriod: "Closed",
        riskUsd: Number((balanceBefore * 0.01).toFixed(2)),
        outcome: params.kind === "profit" ? "WON" : "LOST",
        pnlPct,
        notes:
          params.note ||
          `${params.kind === "profit" ? "Profit" : "Loss"} of $${absAmount.toFixed(2)} recorded in paper wallet.`,
      });
    }
  }

  if (params.externalRef && !walletState.importedFillRefs.includes(params.externalRef)) {
    walletState.importedFillRefs.push(params.externalRef);
    if (walletState.importedFillRefs.length > 2000) {
      walletState.importedFillRefs.splice(0, walletState.importedFillRefs.length - 2000);
    }
  }

  const tx: PaperWalletTransaction = {
    id: `wtx_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: now,
    type: params.kind,
    amountUsd: Number(signedDelta.toFixed(2)),
    balanceBefore,
    balanceAfter,
    symbol: cleanSymbol || undefined,
    timeframe: params.timeframe?.trim() || undefined,
    journalEntryId: linkedEntry?.id || params.journalEntryId,
    externalRef: params.externalRef,
    note:
      params.note?.trim() ||
      `${params.kind === "profit" ? "Realized profit" : "Realized loss"} of $${absAmount.toFixed(2)}${cleanSymbol ? ` on ${cleanSymbol}` : ""}`,
    source: params.source ?? "manual",
  };

  walletState.transactions.unshift(tx);
  saveLocalState();
  syncWalletToConvex(tx);

  return {
    transaction: tx,
    wallet: getWalletSummary(),
    journalEntry: linkedEntry,
  };
}

export function updateWalletBalance(params: {
  action: "set_balance" | "deposit" | "withdraw" | "reset";
  amountUsd: number;
  note?: string;
  source?: WalletTxSource;
}): { transaction: PaperWalletTransaction; wallet: PaperWalletState } {
  const amt = Number(params.amountUsd);
  if (!Number.isFinite(amt) || amt < 0) {
    throw new Error("amountUsd must be a non-negative number.");
  }

  const now = new Date().toISOString();
  const balanceBefore = Number(walletState.balance.toFixed(2));
  let balanceAfter = balanceBefore;
  let txType: WalletTxType = "adjustment";
  let delta = 0;

  if (params.action === "reset") {
    const newStart = amt > 0 ? amt : 10000;
    walletState.startingBalance = Number(newStart.toFixed(2));
    walletState.balance = Number(newStart.toFixed(2));
    walletState.peakBalance = Number(newStart.toFixed(2));
    walletState.totalRealizedProfitUsd = 0;
    walletState.totalRealizedLossUsd = 0;
    walletState.maxDrawdownPct = 0;
    walletState.consecutiveLosses = 0;
    balanceAfter = walletState.balance;
    delta = Number((balanceAfter - balanceBefore).toFixed(2));
    txType = "reset";
  } else if (params.action === "set_balance") {
    balanceAfter = Number(amt.toFixed(2));
    delta = Number((balanceAfter - balanceBefore).toFixed(2));
    if (walletState.transactions.length === 0) {
      walletState.startingBalance = balanceAfter;
      walletState.peakBalance = balanceAfter;
    } else if (balanceAfter > walletState.peakBalance) {
      walletState.peakBalance = balanceAfter;
    }
    walletState.balance = balanceAfter;
    txType = "adjustment";
  } else if (params.action === "deposit") {
    if (amt <= 0) throw new Error("Deposit amount must be greater than 0.");
    balanceAfter = Number((balanceBefore + amt).toFixed(2));
    delta = Number(amt.toFixed(2));
    walletState.balance = balanceAfter;
    walletState.startingBalance = Number((walletState.startingBalance + amt).toFixed(2));
    if (balanceAfter > walletState.peakBalance) {
      walletState.peakBalance = balanceAfter;
    }
    txType = "deposit";
  } else {
    if (amt <= 0) throw new Error("Withdrawal amount must be greater than 0.");
    balanceAfter = Number(Math.max(0, balanceBefore - amt).toFixed(2));
    delta = Number((balanceAfter - balanceBefore).toFixed(2));
    walletState.balance = balanceAfter;
    txType = "withdrawal";
  }

  walletState.updatedAt = now;
  const tx: PaperWalletTransaction = {
    id: `wtx_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: now,
    type: txType,
    amountUsd: delta,
    balanceBefore,
    balanceAfter,
    note:
      params.note?.trim() ||
      (params.action === "reset"
        ? `Reset paper wallet to $${balanceAfter.toFixed(2)}`
        : params.action === "set_balance"
          ? `Set paper wallet balance to $${balanceAfter.toFixed(2)}`
          : params.action === "deposit"
            ? `Deposited $${amt.toFixed(2)} to paper wallet`
            : `Withdrew $${amt.toFixed(2)} from paper wallet`),
    source: params.source ?? "manual",
  };

  walletState.transactions.unshift(tx);
  saveLocalState();
  syncWalletToConvex(tx);

  return { transaction: tx, wallet: getWalletSummary() };
}

export function computeLiveReadiness(): LiveReadinessReport {
  const wallet = getWalletSummary();
  const journal = computeJournalStats();
  const sampleTrades = Math.max(wallet.tradeCount, journal.closedTrades);
  const pf = wallet.profitFactor ?? 0;

  const hasSampleSize = sampleTrades >= 15;
  const hasProfitFactor =
    wallet.tradeCount > 0 ? pf >= 1.25 : journal.closedTrades > 0 && journal.expectancyPct > 0;
  const hasNetProfit = wallet.netPnlUsd > 0 || (wallet.tradeCount === 0 && journal.expectancyPct > 0);
  const hasDrawdownControl = wallet.maxDrawdownPct <= 15 && wallet.currentDrawdownPct <= 10;
  const hasStreakControl = wallet.consecutiveLosses < 3;

  const checks: LiveReadinessCheck[] = [
    {
      id: "sample_size",
      label: "Proven Paper Sample Size",
      passed: hasSampleSize,
      actual: `${sampleTrades} closed trades`,
      target: ">= 15 closed trades",
    },
    {
      id: "profit_factor",
      label: "Profit Factor / Edge",
      passed: hasProfitFactor,
      actual:
        wallet.profitFactor !== null
          ? `PF ${wallet.profitFactor === 99 ? "∞" : wallet.profitFactor.toFixed(2)}`
          : `${journal.expectancyPct >= 0 ? "+" : ""}${journal.expectancyPct}% exp`,
      target: "PF >= 1.25",
    },
    {
      id: "net_pnl",
      label: "Positive Net Wallet P&L",
      passed: hasNetProfit,
      actual: `${wallet.netPnlUsd >= 0 ? "+" : ""}$${wallet.netPnlUsd.toFixed(2)} (${wallet.netReturnPct >= 0 ? "+" : ""}${wallet.netReturnPct}%)`,
      target: "> $0.00 net profit",
    },
    {
      id: "drawdown",
      label: "Drawdown Control",
      passed: hasDrawdownControl,
      actual: `Max ${wallet.maxDrawdownPct}% · Now ${wallet.currentDrawdownPct}%`,
      target: "Max <= 15%, Current <= 10%",
    },
    {
      id: "streak",
      label: "Tilt / Loss-Streak Guard",
      passed: hasStreakControl,
      actual: `${wallet.consecutiveLosses} consecutive losses`,
      target: "< 3 consecutive losses",
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const blockers = checks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.actual} (need ${c.target})`);

  // Weighted readiness score 0..100
  let score = 0;
  score += Math.min(30, Math.round((sampleTrades / 15) * 30));
  if (hasProfitFactor) score += 25;
  else if (pf >= 1.0) score += 12;
  if (hasNetProfit) score += 20;
  if (hasDrawdownControl) score += 15;
  if (hasStreakControl) score += 10;
  score = Math.max(0, Math.min(100, score));

  let verdict: LiveReadinessReport["verdict"] = "NOT_READY";
  let recommendedLiveRiskPct = 0;
  let headline = "";
  let guidance = "";

  if (passedCount === 5) {
    verdict = "READY_FOR_SMALL_LIVE";
    recommendedLiveRiskPct = wallet.maxDrawdownPct <= 8 && sampleTrades >= 25 ? 0.75 : 0.5;
    headline = `Ready for Small Live Capital (${sampleTrades} trades, PF ${wallet.profitFactor === 99 ? "∞" : pf.toFixed(2)}, ${wallet.netPnlUsd >= 0 ? "+" : ""}$${wallet.netPnlUsd.toFixed(2)})`;
    guidance = `All 5 paper-to-live gates passed. You can transition cautiously with ${recommendedLiveRiskPct}% risk per trade on live capital while keeping losses capped.`;
  } else if (sampleTrades >= 8 && hasNetProfit && hasDrawdownControl && hasStreakControl && passedCount >= 3) {
    verdict = "CAUTION";
    recommendedLiveRiskPct = 0.25;
    headline = `Approaching Live Readiness (${passedCount}/5 gates passed)`;
    guidance =
      "Early positive expectancy detected, but sample size or profit factor is not yet statistically proven. Stay on paper until 15+ trades, or limit any live test to 0.25% micro-risk.";
  } else {
    verdict = "NOT_READY";
    recommendedLiveRiskPct = 0;
    headline = `Stay on Paper Trading (${passedCount}/5 gates passed)`;
    guidance =
      wallet.consecutiveLosses >= 3
        ? "Loss-streak circuit breaker active (3+ losses in a row). Pause, review mistakes in AI Memory, and rebuild consistency on paper before risking real money."
        : "Do not deploy live capital yet. Log at least 15 paper trades with positive net profit, PF >= 1.25, and drawdown under 15% first.";
  }

  return {
    verdict,
    score,
    headline,
    recommendedLiveRiskPct,
    checks,
    blockers,
    guidance,
  };
}

// --- Persistent AI Memory & Self-Learning Store ---

export function listMemories(filter?: { symbol?: string; category?: MemoryCategory }): TradingMemory[] {
  const symNorm = filter?.symbol?.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return memories
    .filter((m) => {
      if (filter?.category && m.category !== filter.category) return false;
      if (symNorm) {
        const memSym = m.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
        return memSym === symNorm || memSym === "GLOBAL";
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addMemory(input: Omit<TradingMemory, "id" | "createdAt">): TradingMemory {
  const normalizedSymbol = (input.symbol || "GLOBAL").trim().toUpperCase() || "GLOBAL";
  // Prevent exact duplicate memory titles/lessons on the same sourceRefId
  if (input.sourceRefId) {
    const existingIdx = memories.findIndex(
      (m) => m.sourceRefId === input.sourceRefId && m.category === input.category
    );
    if (existingIdx >= 0) {
      memories.splice(existingIdx, 1);
    }
  }

  const mem: TradingMemory = {
    ...input,
    symbol: normalizedSymbol,
    timeframe: (input.timeframe || "ALL").trim().toUpperCase(),
    importance: Math.min(5, Math.max(1, Math.round(input.importance || 3))),
    id: `mem_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  memories.unshift(mem);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.addMemory, {
      memoryId: mem.id,
      createdAt: mem.createdAt,
      category: mem.category,
      symbol: mem.symbol,
      timeframe: mem.timeframe,
      title: mem.title,
      lesson: mem.lesson,
      mistakeTag: mem.mistakeTag,
      sourceType: mem.sourceType,
      sourceRefId: mem.sourceRefId,
      importance: mem.importance,
    })
  );

  return mem;
}

export function deleteMemory(id: string): boolean {
  const idx = memories.findIndex((m) => m.id === id);
  if (idx < 0) return false;
  memories.splice(idx, 1);
  saveLocalState();

  fireConvexWrite(() => convexClient!.mutation(anyApi.tradingMemory.deleteMemory, { memoryId: id }));
  return true;
}

export function buildCrossSessionLearningContext(params?: {
  focusSymbol?: string;
  excludeSessionId?: string;
}): string {
  const focusNorm = (params?.focusSymbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const wallet = getWalletSummary();
  const readiness = computeLiveReadiness();

  // 1. Prioritize relevant & high-importance memories
  const rankedMemories = memories
    .slice()
    .sort((a, b) => {
      const aMatch = focusNorm && a.symbol.replace(/[^A-Z0-9]/g, "") === focusNorm ? 2 : 0;
      const bMatch = focusNorm && b.symbol.replace(/[^A-Z0-9]/g, "") === focusNorm ? 2 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      if (a.importance !== b.importance) return b.importance - a.importance;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 10);

  // 2. Pull recent losing & closed journal trades (especially mistakes!)
  const closedTrades = journalEntries
    .filter((e) => e.outcome !== "OPEN")
    .slice(0, 8);

  // 3. Pull highlights from PREVIOUS chat sessions so AI remembers across chats
  const pastChatSnippets: string[] = [];
  const sortedSessions = listAgentSessions().filter((s) => s.id !== params?.excludeSessionId);
  for (const s of sortedSessions.slice(0, 5)) {
    const recentTurns = s.turns.slice(-4);
    if (recentTurns.length === 0) continue;
    const turnSummary = recentTurns
      .map((t) => {
        const prefix = t.role === "user" ? "User" : "AI";
        const briefTag = t.brief
          ? ` [${t.brief.symbolAndTimeframe}: ${t.brief.suggestedAction}, ${t.brief.confidence}]`
          : "";
        return `  - ${prefix}${briefTag}: ${t.content.replace(/\s+/g, " ").slice(0, 180)}`;
      })
      .join("\n");
    pastChatSnippets.push(`Session "${s.title}" (${s.updatedAt.slice(0, 10)}):\n${turnSummary}`);
  }

  const sections: string[] = [];

  sections.push(
    `PAPER WALLET & LIVE-TRADE READINESS:\n` +
      `- Current Balance: $${wallet.balance.toFixed(2)} (Start: $${wallet.startingBalance.toFixed(2)}, Peak: $${wallet.peakBalance.toFixed(2)})\n` +
      `- Realized Net P&L: ${wallet.netPnlUsd >= 0 ? "+" : ""}$${wallet.netPnlUsd.toFixed(2)} (${wallet.netReturnPct >= 0 ? "+" : ""}${wallet.netReturnPct}%) | Profit: +$${wallet.totalRealizedProfitUsd.toFixed(2)} | Loss: -$${wallet.totalRealizedLossUsd.toFixed(2)}\n` +
      `- Max Drawdown: ${wallet.maxDrawdownPct}% | Current Drawdown: ${wallet.currentDrawdownPct}% | Consecutive Losses: ${wallet.consecutiveLosses}\n` +
      `- Live Readiness Verdict: ${readiness.verdict} (Score ${readiness.score}/100) — ${readiness.headline}`
  );

  if (rankedMemories.length > 0) {
    sections.push(
      `LEARNED AI MEMORIES & MISTAKE RULES (${rankedMemories.length}):\n` +
        rankedMemories
          .map(
            (m) =>
              `- [${m.category.toUpperCase()} | ${m.symbol} ${m.timeframe} | Priority ${m.importance}/5] ${m.title}: ${m.lesson}${m.mistakeTag ? ` (Tag: ${m.mistakeTag})` : ""}`
          )
          .join("\n")
    );
  }

  if (closedTrades.length > 0) {
    sections.push(
      `RECENT PAPER JOURNAL OUTCOMES (${closedTrades.length}):\n` +
        closedTrades
          .map(
            (e) =>
              `- ${e.createdAt.slice(0, 10)} ${e.symbol} ${e.timeframe} ${e.action} -> ${e.outcome} (${e.pnlPct >= 0 ? "+" : ""}${e.pnlPct}%), Visual=${e.visualBias}, Quant=${e.quantBias}, Aligned=${e.aligned}${e.notes ? ` | Note: ${e.notes}` : ""}`
          )
          .join("\n")
    );
  }

  if (pastChatSnippets.length > 0) {
    sections.push(`RECENT CROSS-SESSION CHATS:\n${pastChatSnippets.join("\n")}`);
  }

  return sections.join("\n\n");
}
