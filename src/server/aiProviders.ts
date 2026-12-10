import crypto from "node:crypto";
import { FunctionDeclaration, GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  AiProviderId,
  AiProviderRoutingConfig,
  getAiProviderRoutingConfig,
} from "./journalStore.js";

export interface AiProviderMetadata {
  id: AiProviderId;
  label: string;
  envVar: string;
  docsUrl: string;
  defaultModel: string;
  visionModel?: string;
  presetModels: string[];
  capabilities: {
    vision: boolean;
    tools: boolean;
    structuredJson: boolean;
    webSearch: boolean;
  };
  notes: string;
}

export interface ProviderRateLimitSnapshot {
  limitRequests?: number;
  remainingRequests?: number;
  limitTokens?: number;
  remainingTokens?: number;
  resetAt?: string;
  resetRequestsRaw?: string;
  resetTokensRaw?: string;
  updatedAt: string;
}

export interface ProviderTokenUsageSnapshot {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  requests: number;
  lastUpdatedAt?: string;
}

export interface AiProviderPublicStatus extends AiProviderMetadata {
  configured: boolean;
  enabled: boolean;
  priority: number;
  selectedModel: string;
  keyCount: number;
  healthyKeyCount: number;
  cooldownUntil?: string | null;
  cooldownRemainingSec?: number;
  cooldownReason?: string | null;
  tokenUsage: ProviderTokenUsageSnapshot;
  rateLimits?: ProviderRateLimitSnapshot;
}

export interface ProviderExecutionMeta {
  providerId: AiProviderId;
  providerLabel: string;
  model: string;
  keyIndex?: number;
  failoverNotes?: string[];
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface GroundedSourceLink {
  title: string;
  uri: string;
}

export interface ProviderHttpError extends Error {
  status?: number;
  code?: number | string;
  providerId?: AiProviderId;
  retryAfterMs?: number;
  rateLimitKind?: RateLimitKind;
  rateLimits?: ProviderRateLimitSnapshot & { resetAtMs?: number };
}

export type RateLimitKind =
  | "daily_or_zero_quota"
  | "tpm_limit"
  | "rpm_limit"
  | "transient_429"
  | "credits_or_billing"
  | "transient_server"
  | "model_not_found"
  | "auth_error"
  | "non_retryable";

export interface RateLimitClassification {
  kind: RateLimitKind;
  isRateLimit: boolean;
  isTransientRetryable: boolean;
  isFailoverWorthy: boolean;
  cooldownMs: number;
  retryAfterMs?: number;
  summary: string;
}

const GEMINI_MODEL = "gemini-4-hydrogen";
const GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";
const GEMINI_MODEL_COOLDOWN_MS = 180_000;

const DEFAULT_SHORT_RETRY_MAX_MS = 3_000;
const DEFAULT_BACKOFF_BASE_MS = 250;
const DEFAULT_BACKOFF_MAX_MS = 1_200;
const DEFAULT_RPM_COOLDOWN_MS = 20_000;
const DEFAULT_TPM_COOLDOWN_MS = 30_000;
const DEFAULT_TRANSIENT_429_COOLDOWN_MS = 15_000;
const DEFAULT_DAILY_QUOTA_COOLDOWN_MS = 15 * 60_000;
const MAX_QUOTA_COOLDOWN_MS = 30 * 60_000;
const DEFAULT_SERVER_COOLDOWN_MS = 12_000;

export const PROVIDER_CATALOG: Record<AiProviderId, AiProviderMetadata> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    envVar: "GEMINI_API_KEY",
    docsUrl: "https://aistudio.google.com/apikey",
    defaultModel: GEMINI_MODEL,
    visionModel: GEMINI_MODEL,
    presetModels: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
    capabilities: { vision: true, tools: true, structuredJson: true, webSearch: true },
    notes: "Official @google/genai SDK with Search grounding, Vision, structured JSON, and automatic Flash-Lite fallback.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    envVar: "OPENROUTER_API_KEY",
    docsUrl: "https://openrouter.ai/settings/keys",
    defaultModel: "openrouter/auto",
    visionModel: "openai/gpt-4o",
    presetModels: [
      "openrouter/auto",
      "openrouter/free",
      "openai/gpt-4o",
      "anthropic/claude-3.7-sonnet",
      "google/gemini-2.5-flash",
    ],
    capabilities: { vision: true, tools: true, structuredJson: true, webSearch: false },
    notes: "OpenRouter v1 Chat Completions router supporting openrouter/auto & multi-provider slugs.",
  },
  groq: {
    id: "groq",
    label: "Groq",
    envVar: "GROQ_API_KEY",
    docsUrl: "https://console.groq.com/keys",
    defaultModel: "openai/gpt-oss-120b",
    visionModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    presetModels: [
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "meta-llama/llama-4-maverick-17b-128e-instruct",
    ],
    capabilities: { vision: true, tools: true, structuredJson: true, webSearch: false },
    notes: "Ultra-fast LPU inference; uses GPT-OSS 120B for text/tools and auto-routes chart screenshots to Llama 4 Vision.",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    envVar: "OPENAI_API_KEY",
    docsUrl: "https://platform.openai.com/api-keys",
    defaultModel: "gpt-4.1",
    visionModel: "gpt-4.1",
    presetModels: ["gpt-4.1", "gpt-4o", "gpt-4o-mini"],
    capabilities: { vision: true, tools: true, structuredJson: true, webSearch: false },
    notes: "OpenAI Chat Completions with strict json_schema, function tools, and vision.",
  },
  xai: {
    id: "xai",
    label: "xAI (Grok)",
    envVar: "XAI_API_KEY",
    docsUrl: "https://console.x.ai",
    defaultModel: "grok-4.7",
    visionModel: "grok-4.7",
    presetModels: ["grok-4.7", "grok-4.20", "grok-4.20-non-reasoning", "grok-3-mini"],
    capabilities: { vision: true, tools: true, structuredJson: true, webSearch: false },
    notes: "xAI REST v1/chat/completions supporting Grok 4.7/4.20 vision and tool calling.",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    envVar: "ANTHROPIC_API_KEY",
    docsUrl: "https://console.anthropic.com/settings/keys",
    defaultModel: "claude-sonnet-5-5",
    visionModel: "claude-sonnet-5-5",
    presetModels: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
    capabilities: { vision: true, tools: true, structuredJson: true, webSearch: false },
    notes: "Anthropic Messages API (anthropic-version: 2023-06-01) with native tools & base64 vision.",
  },
};

// --- Multi-Key Parsing & Per-Key / Per-Provider Runtime State ---

interface KeyRuntimeState {
  cooldownUntil: number;
  cooldownReason: string | null;
  lastUsedAt: number;
  consecutiveFailures: number;
  tokenUsage: ProviderTokenUsageSnapshot;
  rateLimits?: ProviderRateLimitSnapshot & { resetAtMs?: number };
}

interface ProviderCooldownEntry {
  cooldownUntil: number;
  cooldownReason: string;
}

const keyStateMap = new Map<string, KeyRuntimeState>();
const providerCooldownMap = new Map<AiProviderId, ProviderCooldownEntry>();
const providerUsageMap = new Map<AiProviderId, ProviderTokenUsageSnapshot>();
const providerRateLimitsMap = new Map<AiProviderId, ProviderRateLimitSnapshot & { resetAtMs?: number }>();
const providerRoundRobinCursor = new Map<AiProviderId, number>();
const geminiModelCooldownUntil = new Map<string, number>();
const geminiClientCache = new Map<string, GoogleGenAI>();

function getKeySlotId(providerId: AiProviderId, apiKey: string): string {
  const hash = crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
  return `${providerId}:${hash}`;
}

function getOrCreateKeyState(providerId: AiProviderId, apiKey: string): KeyRuntimeState {
  const slotId = getKeySlotId(providerId, apiKey);
  let state = keyStateMap.get(slotId);
  if (!state) {
    state = {
      cooldownUntil: 0,
      cooldownReason: null,
      lastUsedAt: 0,
      consecutiveFailures: 0,
      tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, requests: 0 },
    };
    keyStateMap.set(slotId, state);
  }
  return state;
}

function getOrCreateProviderUsage(providerId: AiProviderId): ProviderTokenUsageSnapshot {
  let stats = providerUsageMap.get(providerId);
  if (!stats) {
    stats = { promptTokens: 0, completionTokens: 0, totalTokens: 0, requests: 0 };
    providerUsageMap.set(providerId, stats);
  }
  return stats;
}

export function clearProviderRuntimeStateForTests(): void {
  keyStateMap.clear();
  providerCooldownMap.clear();
  providerUsageMap.clear();
  providerRateLimitsMap.clear();
  providerRoundRobinCursor.clear();
  geminiModelCooldownUntil.clear();
}

export function parseApiKeyList(raw: string | undefined): string[] {
  if (!raw || typeof raw !== "string") return [];
  return raw
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Resolves 1 or more API keys for a provider from environment variables:
 * - Primary var (e.g. GEMINI_API_KEY, supports comma/newline/whitespace-separated keys)
 * - Plural var (e.g. GEMINI_API_KEYS)
 * - Numbered vars (e.g. GEMINI_API_KEY_1 .. GEMINI_API_KEY_10)
 */
export function getProviderApiKeys(
  providerId: AiProviderId,
  env: Record<string, string | undefined> = process.env
): string[] {
  const baseEnv = PROVIDER_CATALOG[providerId].envVar;
  const seen = new Set<string>();
  const out: string[] = [];

  const pushAll = (val: string | undefined) => {
    for (const key of parseApiKeyList(val)) {
      if (!seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  };

  pushAll(env[baseEnv]);
  pushAll(env[`${baseEnv}S`]);
  for (let i = 1; i <= 10; i++) {
    pushAll(env[`${baseEnv}_${i}`]);
  }

  return out;
}

export function getProviderApiKey(providerId: AiProviderId): string {
  return getProviderApiKeys(providerId)[0] || "";
}

export function isProviderConfigured(providerId: AiProviderId): boolean {
  return getProviderApiKeys(providerId).length > 0;
}

// --- Duration & Rate-Limit Header Parsing ---

export function parseDurationToMs(
  raw: string | number | null | undefined,
  now = Date.now()
): number | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 1000) : undefined;
  }
  const clean = raw.trim();
  if (!clean) return undefined;

  // Numeric seconds (e.g. "12" or "1.5")
  if (/^\d+(?:\.\d+)?$/.test(clean)) {
    return Math.round(Number(clean) * 1000);
  }

  // Compound durations like "1m30s", "250ms", "1h2m3.5s", "42s"
  const unitRegex = /(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)(?![a-z])/gi;
  let totalMs = 0;
  let matchedUnits = false;
  let m: RegExpExecArray | null;
  while ((m = unitRegex.exec(clean)) !== null) {
    matchedUnits = true;
    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === "ms") totalMs += val;
    else if (unit === "s") totalMs += val * 1000;
    else if (unit === "m") totalMs += val * 60_000;
    else if (unit === "h") totalMs += val * 3_600_000;
    else if (unit === "d") totalMs += val * 86_400_000;
  }
  if (matchedUnits) {
    return Math.max(0, Math.round(totalMs));
  }

  // ISO-8601 or HTTP-date timestamp
  const parsedDate = Date.parse(clean);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - now);
  }

  return undefined;
}

type HeaderSource = Headers | Record<string, string | undefined>;

function readHeader(headers: HeaderSource | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) ?? undefined;
  }
  const target = name.toLowerCase();
  const rec = headers as Record<string, string | undefined>;
  for (const k of Object.keys(rec)) {
    if (k.toLowerCase() === target) {
      return rec[k];
    }
  }
  return undefined;
}

function parseFiniteNonNegInt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw.trim());
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
}

export function parseRateLimitHeaders(
  headers: HeaderSource | undefined,
  now = Date.now()
): (ProviderRateLimitSnapshot & { retryAfterMs?: number; resetAtMs?: number }) | undefined {
  if (!headers) return undefined;

  const limitRequests =
    parseFiniteNonNegInt(readHeader(headers, "x-ratelimit-limit-requests")) ??
    parseFiniteNonNegInt(readHeader(headers, "anthropic-ratelimit-requests-limit"));
  const remainingRequests =
    parseFiniteNonNegInt(readHeader(headers, "x-ratelimit-remaining-requests")) ??
    parseFiniteNonNegInt(readHeader(headers, "anthropic-ratelimit-requests-remaining"));
  const resetRequestsRaw =
    readHeader(headers, "x-ratelimit-reset-requests") ??
    readHeader(headers, "anthropic-ratelimit-requests-reset");

  const limitTokens =
    parseFiniteNonNegInt(readHeader(headers, "x-ratelimit-limit-tokens")) ??
    parseFiniteNonNegInt(readHeader(headers, "anthropic-ratelimit-tokens-limit")) ??
    parseFiniteNonNegInt(readHeader(headers, "anthropic-ratelimit-input-tokens-limit"));
  const remainingTokens =
    parseFiniteNonNegInt(readHeader(headers, "x-ratelimit-remaining-tokens")) ??
    parseFiniteNonNegInt(readHeader(headers, "anthropic-ratelimit-tokens-remaining")) ??
    parseFiniteNonNegInt(readHeader(headers, "anthropic-ratelimit-input-tokens-remaining"));
  const resetTokensRaw =
    readHeader(headers, "x-ratelimit-reset-tokens") ??
    readHeader(headers, "anthropic-ratelimit-tokens-reset") ??
    readHeader(headers, "anthropic-ratelimit-input-tokens-reset");

  const retryAfterMsHeader = readHeader(headers, "retry-after-ms");
  const retryAfterHeader = readHeader(headers, "retry-after");
  const retryAfterMs = retryAfterMsHeader
    ? parseFiniteNonNegInt(retryAfterMsHeader)
    : parseDurationToMs(retryAfterHeader, now);

  const resetReqMs = parseDurationToMs(resetRequestsRaw, now);
  const resetTokMs = parseDurationToMs(resetTokensRaw, now);
  const candidatesMs = [retryAfterMs, resetReqMs, resetTokMs].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0
  );
  const resetDeltaMs = candidatesMs.length > 0 ? Math.max(...candidatesMs) : undefined;
  const resetAtMs = resetDeltaMs !== undefined ? now + resetDeltaMs : undefined;

  if (
    limitRequests === undefined &&
    remainingRequests === undefined &&
    limitTokens === undefined &&
    remainingTokens === undefined &&
    retryAfterMs === undefined &&
    resetAtMs === undefined
  ) {
    return undefined;
  }

  return {
    limitRequests,
    remainingRequests,
    limitTokens,
    remainingTokens,
    resetRequestsRaw: resetRequestsRaw?.trim(),
    resetTokensRaw: resetTokensRaw?.trim(),
    resetAt: resetAtMs !== undefined ? new Date(resetAtMs).toISOString() : undefined,
    resetAtMs,
    retryAfterMs,
    updatedAt: new Date(now).toISOString(),
  };
}

function extractRetryDelayFromMessage(msg: string, now = Date.now()): number | undefined {
  const retryDelayMatch = msg.match(/"retryDelay"\s*:\s*"([^"]+)"/i);
  if (retryDelayMatch?.[1]) {
    const ms = parseDurationToMs(retryDelayMatch[1], now);
    if (ms !== undefined) return ms;
  }
  const tryAgainMatch = msg.match(
    /(?:please\s+try\s+again\s+in|retry\s+(?:in|after)|try\s+again\s+after)\s+([0-9]+(?:\.[0-9]+)?\s*(?:ms|s|m|h|seconds?|minutes?)?(?:[0-9]+(?:\.[0-9]+)?s)?)/i
  );
  if (tryAgainMatch?.[1]) {
    const normalized = tryAgainMatch[1]
      .replace(/seconds?/i, "s")
      .replace(/minutes?/i, "m")
      .replace(/\s+/g, "");
    const ms = parseDurationToMs(normalized, now);
    if (ms !== undefined) return ms;
  }
  return undefined;
}

// --- Intelligent 429 & Error Classification ---

export function classifyProviderError(err: unknown, now = Date.now()): RateLimitClassification {
  const e = err as ProviderHttpError | undefined;
  const status = typeof e?.status === "number" ? e.status : Number(e?.code);
  const msg = err instanceof Error ? err.message : String(err || "");

  if (status === 401 || status === 403 || /\b(401|403)\b|API_KEY_INVALID|PERMISSION_DENIED|invalid[_ ]api[_ ]key/i.test(msg)) {
    return {
      kind: "auth_error",
      isRateLimit: false,
      isTransientRetryable: false,
      isFailoverWorthy: true,
      cooldownMs: DEFAULT_DAILY_QUOTA_COOLDOWN_MS,
      summary: "auth/key rejected",
    };
  }

  if (status === 402 || /\b402\b|insufficient[_ ]credits|payment required|credit balance/i.test(msg)) {
    return {
      kind: "credits_or_billing",
      isRateLimit: false,
      isTransientRetryable: false,
      isFailoverWorthy: true,
      cooldownMs: DEFAULT_DAILY_QUOTA_COOLDOWN_MS,
      summary: "insufficient credits (402)",
    };
  }

  if (isModelNotFoundError(err)) {
    return {
      kind: "model_not_found",
      isRateLimit: false,
      isTransientRetryable: false,
      isFailoverWorthy: true,
      cooldownMs: 60_000,
      summary: "model unavailable (404)",
    };
  }

  const headerRetryMs =
    typeof e?.retryAfterMs === "number" && Number.isFinite(e.retryAfterMs)
      ? e.retryAfterMs
      : e?.rateLimits?.resetAtMs
        ? Math.max(0, e.rateLimits.resetAtMs - now)
        : undefined;
  const bodyRetryMs = extractRetryDelayFromMessage(msg, now);
  const retryAfterMs = headerRetryMs ?? bodyRetryMs;

  if (
    status === 429 ||
    /\b429\b|RESOURCE_EXHAUSTED|rate[ _-]?limit|too many requests|exceeded.*quota/i.test(msg)
  ) {
    const isHardDailyOrZero =
      /limit\s*[:=]\s*0\b|PerDay|RPD|requests per day|tokens per day|daily limit|insufficient_quota|exceeded your current quota|check your plan and billing details/i.test(
        msg
      );
    if (isHardDailyOrZero) {
      const cooldownMs = Math.min(
        MAX_QUOTA_COOLDOWN_MS,
        Math.max(DEFAULT_DAILY_QUOTA_COOLDOWN_MS, retryAfterMs ?? 0)
      );
      return {
        kind: "daily_or_zero_quota",
        isRateLimit: true,
        isTransientRetryable: false,
        isFailoverWorthy: true,
        cooldownMs,
        retryAfterMs,
        summary: "daily/zero quota exhausted (429)",
      };
    }

    const isTpm =
      /\bTPM\b|tokens? per minute|InputTokensPerModelPerMinute|token limit|rate limit.*tokens/i.test(msg) ||
      e?.rateLimits?.remainingTokens === 0;
    if (isTpm) {
      const cooldownMs = Math.max(
        3_000,
        Math.min(180_000, retryAfterMs && retryAfterMs > 0 ? retryAfterMs : DEFAULT_TPM_COOLDOWN_MS)
      );
      return {
        kind: "tpm_limit",
        isRateLimit: true,
        isTransientRetryable: retryAfterMs !== undefined && retryAfterMs <= DEFAULT_SHORT_RETRY_MAX_MS,
        isFailoverWorthy: true,
        cooldownMs,
        retryAfterMs,
        summary: "TPM token rate limit (429)",
      };
    }

    const isRpm =
      /\bRPM\b|requests? per minute|RequestsPerMinute/i.test(msg) ||
      e?.rateLimits?.remainingRequests === 0;
    if (isRpm) {
      const cooldownMs = Math.max(
        3_000,
        Math.min(180_000, retryAfterMs && retryAfterMs > 0 ? retryAfterMs : DEFAULT_RPM_COOLDOWN_MS)
      );
      return {
        kind: "rpm_limit",
        isRateLimit: true,
        isTransientRetryable: retryAfterMs !== undefined && retryAfterMs <= DEFAULT_SHORT_RETRY_MAX_MS,
        isFailoverWorthy: true,
        cooldownMs,
        retryAfterMs,
        summary: "RPM request rate limit (429)",
      };
    }

    const cooldownMs = Math.max(
      3_000,
      Math.min(120_000, retryAfterMs && retryAfterMs > 0 ? retryAfterMs : DEFAULT_TRANSIENT_429_COOLDOWN_MS)
    );
    return {
      kind: "transient_429",
      isRateLimit: true,
      isTransientRetryable: retryAfterMs === undefined || retryAfterMs <= DEFAULT_SHORT_RETRY_MAX_MS,
      isFailoverWorthy: true,
      cooldownMs,
      retryAfterMs,
      summary: "quota/rate limit (429)",
    };
  }

  if (
    [408, 409, 500, 502, 503, 504].includes(status) ||
    /\b(408|500|502|503|504)\b|UNAVAILABLE|overloaded|high demand|high_demand|timeout|aborted|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
      msg
    )
  ) {
    return {
      kind: "transient_server",
      isRateLimit: false,
      isTransientRetryable: true,
      isFailoverWorthy: true,
      cooldownMs: DEFAULT_SERVER_COOLDOWN_MS,
      retryAfterMs,
      summary: status === 503 || /high demand|UNAVAILABLE/i.test(msg) ? "high demand (503)" : "transient server/network error",
    };
  }

  return {
    kind: "non_retryable",
    isRateLimit: false,
    isTransientRetryable: false,
    isFailoverWorthy: false,
    cooldownMs: 0,
    summary: msg.slice(0, 80) || "request rejected",
  };
}

export function computeExponentialBackoffMs(
  attempt: number,
  options?: {
    baseMs?: number;
    maxMs?: number;
    retryAfterMs?: number;
    rng?: () => number;
  }
): number {
  const baseMs = options?.baseMs ?? DEFAULT_BACKOFF_BASE_MS;
  const maxMs = options?.maxMs ?? DEFAULT_BACKOFF_MAX_MS;
  const rng = options?.rng ?? Math.random;
  const safeAttempt = Math.max(0, Math.floor(attempt));

  if (typeof options?.retryAfterMs === "number" && options.retryAfterMs > 0 && options.retryAfterMs <= maxMs) {
    const smallJitter = Math.round(rng() * 180);
    return Math.min(maxMs, Math.round(options.retryAfterMs + smallJitter));
  }

  const raw = baseMs * Math.pow(2, safeAttempt);
  const capped = Math.min(maxMs, raw);
  const jitterFactor = 0.75 + rng() * 0.5;
  return Math.max(50, Math.min(maxMs, Math.round(capped * jitterFactor)));
}

// --- Runtime Tracking Helpers (Cooldowns, Token Usage, Key Distribution) ---

function recordSuccessTelemetry(params: {
  providerId: AiProviderId;
  apiKey?: string;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
  rateLimits?: (ProviderRateLimitSnapshot & { resetAtMs?: number }) | null;
  now?: number;
}): void {
  const now = params.now ?? Date.now();
  const providerUsage = getOrCreateProviderUsage(params.providerId);
  providerUsage.requests += 1;
  providerUsage.lastUpdatedAt = new Date(now).toISOString();

  if (params.usage) {
    providerUsage.promptTokens += params.usage.promptTokens;
    providerUsage.completionTokens += params.usage.completionTokens;
    providerUsage.totalTokens += params.usage.totalTokens;
  }
  if (params.rateLimits) {
    providerRateLimitsMap.set(params.providerId, params.rateLimits);
  }

  // Clear provider-level cooldown on any confirmed success
  providerCooldownMap.delete(params.providerId);

  if (params.apiKey) {
    const ks = getOrCreateKeyState(params.providerId, params.apiKey);
    ks.lastUsedAt = now;
    ks.consecutiveFailures = 0;
    ks.cooldownUntil = 0;
    ks.cooldownReason = null;
    ks.tokenUsage.requests += 1;
    ks.tokenUsage.lastUpdatedAt = new Date(now).toISOString();
    if (params.usage) {
      ks.tokenUsage.promptTokens += params.usage.promptTokens;
      ks.tokenUsage.completionTokens += params.usage.completionTokens;
      ks.tokenUsage.totalTokens += params.usage.totalTokens;
    }
    if (params.rateLimits) {
      ks.rateLimits = params.rateLimits;
      // Preemptive cooldown if provider reports 0 remaining requests/tokens with known short reset
      const reqZero = params.rateLimits.remainingRequests === 0;
      const tokZero =
        params.rateLimits.remainingTokens !== undefined && params.rateLimits.remainingTokens < 120;
      if ((reqZero || tokZero) && params.rateLimits.resetAtMs && params.rateLimits.resetAtMs > now + 500) {
        const boundedReset = Math.min(params.rateLimits.resetAtMs, now + 180_000);
        ks.cooldownUntil = boundedReset;
        ks.cooldownReason = reqZero
          ? "RPM window depleted (preemptive cooldown)"
          : "TPM token budget depleted (preemptive cooldown)";
      }
    }
  }
}

function recordFailureCooldown(params: {
  providerId: AiProviderId;
  apiKey?: string;
  classification: RateLimitClassification;
  rateLimits?: (ProviderRateLimitSnapshot & { resetAtMs?: number }) | null;
  now?: number;
}): void {
  const now = params.now ?? Date.now();
  if (params.rateLimits) {
    providerRateLimitsMap.set(params.providerId, params.rateLimits);
  }

  const cooldownMs = params.classification.cooldownMs;
  if (params.apiKey) {
    const ks = getOrCreateKeyState(params.providerId, params.apiKey);
    ks.lastUsedAt = now;
    ks.consecutiveFailures += 1;
    if (params.rateLimits) ks.rateLimits = params.rateLimits;
    if (cooldownMs > 0) {
      ks.cooldownUntil = Math.max(ks.cooldownUntil, now + cooldownMs);
      ks.cooldownReason = params.classification.summary;
    }
    // Check if ALL configured keys for this provider are now cooling down
    const allKeys = getProviderApiKeys(params.providerId);
    const anyHealthy = allKeys.some((k) => getOrCreateKeyState(params.providerId, k).cooldownUntil <= now);
    if (!anyHealthy && allKeys.length > 0 && cooldownMs > 0) {
      const earliestReset = Math.min(
        ...allKeys.map((k) => getOrCreateKeyState(params.providerId, k).cooldownUntil)
      );
      providerCooldownMap.set(params.providerId, {
        cooldownUntil: earliestReset,
        cooldownReason: params.classification.summary,
      });
    }
  } else if (cooldownMs > 0) {
    const existing = providerCooldownMap.get(params.providerId);
    const nextUntil = Math.max(existing?.cooldownUntil ?? 0, now + cooldownMs);
    providerCooldownMap.set(params.providerId, {
      cooldownUntil: nextUntil,
      cooldownReason: params.classification.summary,
    });
  }
}

export function selectOrderedKeysForProvider(
  providerId: AiProviderId,
  now = Date.now(),
  env: Record<string, string | undefined> = process.env
): Array<{ apiKey: string; keyIndex: number; state: KeyRuntimeState }> {
  const keys = getProviderApiKeys(providerId, env);
  if (keys.length === 0) return [];

  const cursor = providerRoundRobinCursor.get(providerId) ?? 0;
  const entries = keys.map((apiKey, idx) => ({
    apiKey,
    keyIndex: idx + 1,
    rotatedOrder: (idx - (cursor % keys.length) + keys.length) % keys.length,
    state: getOrCreateKeyState(providerId, apiKey),
  }));

  const healthy = entries.filter((e) => e.state.cooldownUntil <= now);
  healthy.sort((a, b) => {
    // Prefer keys with known ample remaining tokens/requests when headers exist
    const aTok = a.state.rateLimits?.remainingTokens ?? Number.MAX_SAFE_INTEGER;
    const bTok = b.state.rateLimits?.remainingTokens ?? Number.MAX_SAFE_INTEGER;
    if ((aTok < 1000) !== (bTok < 1000)) return bTok - aTok;
    // Distribute evenly via LRU + round-robin tie-breaker
    if (a.state.lastUsedAt !== b.state.lastUsedAt) {
      return a.state.lastUsedAt - b.state.lastUsedAt;
    }
    return a.rotatedOrder - b.rotatedOrder;
  });

  if (healthy.length > 0) {
    providerRoundRobinCursor.set(providerId, (cursor + 1) % keys.length);
  }
  return healthy.map(({ apiKey, keyIndex, state }) => ({ apiKey, keyIndex, state }));
}

export function getProviderAvailability(
  providerId: AiProviderId,
  now = Date.now(),
  env: Record<string, string | undefined> = process.env
): {
  configured: boolean;
  keyCount: number;
  healthyKeyCount: number;
  inCooldown: boolean;
  cooldownUntilMs: number;
  cooldownRemainingSec: number;
  cooldownReason: string | null;
} {
  const keys = getProviderApiKeys(providerId, env);
  if (keys.length === 0) {
    const mockCooldown = providerCooldownMap.get(providerId);
    if (mockCooldown && mockCooldown.cooldownUntil > now) {
      const remSec = Math.max(1, Math.ceil((mockCooldown.cooldownUntil - now) / 1000));
      return {
        configured: false,
        keyCount: 0,
        healthyKeyCount: 0,
        inCooldown: true,
        cooldownUntilMs: mockCooldown.cooldownUntil,
        cooldownRemainingSec: remSec,
        cooldownReason: mockCooldown.cooldownReason,
      };
    }
    return {
      configured: false,
      keyCount: 0,
      healthyKeyCount: 0,
      inCooldown: false,
      cooldownUntilMs: 0,
      cooldownRemainingSec: 0,
      cooldownReason: null,
    };
  }

  const provCool = providerCooldownMap.get(providerId);
  if (provCool && provCool.cooldownUntil > now) {
    const remSec = Math.max(1, Math.ceil((provCool.cooldownUntil - now) / 1000));
    return {
      configured: true,
      keyCount: keys.length,
      healthyKeyCount: 0,
      inCooldown: true,
      cooldownUntilMs: provCool.cooldownUntil,
      cooldownRemainingSec: remSec,
      cooldownReason: provCool.cooldownReason,
    };
  }

  let healthyCount = 0;
  let earliestCooldown = Number.POSITIVE_INFINITY;
  let earliestReason: string | null = null;
  for (const k of keys) {
    const st = getOrCreateKeyState(providerId, k);
    if (st.cooldownUntil <= now) {
      healthyCount += 1;
    } else if (st.cooldownUntil < earliestCooldown) {
      earliestCooldown = st.cooldownUntil;
      earliestReason = st.cooldownReason;
    }
  }

  if (healthyCount > 0) {
    return {
      configured: true,
      keyCount: keys.length,
      healthyKeyCount: healthyCount,
      inCooldown: false,
      cooldownUntilMs: 0,
      cooldownRemainingSec: 0,
      cooldownReason: null,
    };
  }

  const cooldownUntilMs = Number.isFinite(earliestCooldown) ? earliestCooldown : 0;
  const cooldownRemainingSec =
    cooldownUntilMs > now ? Math.max(1, Math.ceil((cooldownUntilMs - now) / 1000)) : 0;
  return {
    configured: true,
    keyCount: keys.length,
    healthyKeyCount: 0,
    inCooldown: cooldownRemainingSec > 0,
    cooldownUntilMs,
    cooldownRemainingSec,
    cooldownReason: earliestReason,
  };
}

// --- Model Normalization & Status Listing ---

const DEPRECATED_GROQ_MODEL_MAP: Record<string, string> = {
  "llama-3.3-70b-versatile": "openai/gpt-oss-120b",
  "llama-3.1-70b-versatile": "openai/gpt-oss-120b",
  "llama3-70b-8192": "openai/gpt-oss-120b",
  "llama-3.1-8b-instant": "openai/gpt-oss-20b",
  "llama3-8b-8192": "openai/gpt-oss-20b",
  "mixtral-8x7b-32768": "openai/gpt-oss-120b",
  "gemma2-9b-it": "openai/gpt-oss-20b",
};

const DEPRECATED_GEMINI_MODEL_MAP: Record<string, string> = {
  "gemini-3.1-flash-lite": GEMINI_FALLBACK_MODEL,
  "gemini-2.0-flash": GEMINI_MODEL,
  "gemini-1.5-flash": GEMINI_MODEL,
};

export function normalizeProviderModel(providerId: AiProviderId, model?: string): string {
  const meta = PROVIDER_CATALOG[providerId];
  const raw = (model || "").trim();
  if (!raw) return meta.defaultModel;
  if (providerId === "gemini") {
    const mapped = DEPRECATED_GEMINI_MODEL_MAP[raw.toLowerCase()];
    if (mapped) return mapped;
  }
  if (providerId === "groq") {
    const mapped = DEPRECATED_GROQ_MODEL_MAP[raw.toLowerCase()];
    if (mapped) return mapped;
  }
  return raw;
}

export function listAiProvidersStatus(
  routing: AiProviderRoutingConfig = getAiProviderRoutingConfig()
): {
  routing: AiProviderRoutingConfig;
  providers: AiProviderPublicStatus[];
  configuredCount: number;
} {
  const now = Date.now();
  const providers: AiProviderPublicStatus[] = routing.priorityOrder.map((id, idx) => {
    const meta = PROVIDER_CATALOG[id];
    const selectedModel = normalizeProviderModel(id, routing.modelOverrides[id]);
    const avail = getProviderAvailability(id, now);
    const usage = { ...getOrCreateProviderUsage(id) };
    const rl = providerRateLimitsMap.get(id);
    const rateLimits: ProviderRateLimitSnapshot | undefined = rl
      ? {
          limitRequests: rl.limitRequests,
          remainingRequests: rl.remainingRequests,
          limitTokens: rl.limitTokens,
          remainingTokens: rl.remainingTokens,
          resetAt: rl.resetAt,
          resetRequestsRaw: rl.resetRequestsRaw,
          resetTokensRaw: rl.resetTokensRaw,
          updatedAt: rl.updatedAt,
        }
      : undefined;

    return {
      ...meta,
      configured: avail.configured,
      enabled: routing.enabledProviders[id] !== false,
      priority: idx + 1,
      selectedModel,
      keyCount: avail.keyCount,
      healthyKeyCount: avail.healthyKeyCount,
      cooldownUntil: avail.inCooldown ? new Date(avail.cooldownUntilMs).toISOString() : null,
      cooldownRemainingSec: avail.inCooldown ? avail.cooldownRemainingSec : 0,
      cooldownReason: avail.inCooldown ? avail.cooldownReason : null,
      tokenUsage: usage,
      rateLimits,
    };
  });
  return {
    routing,
    providers,
    configuredCount: providers.filter((p) => p.configured).length,
  };
}

export function isFailoverWorthyError(err: unknown): boolean {
  return classifyProviderError(err).isFailoverWorthy;
}

export function isModelNotFoundError(err: unknown): boolean {
  const e = err as ProviderHttpError | undefined;
  const status = typeof e?.status === "number" ? e.status : Number(e?.code);
  const msg = err instanceof Error ? err.message : String(err);
  if (status === 404) return true;
  return /model[_ ]not[_ ]found|does not exist|decommissioned|no longer supported|not found.*model/i.test(
    msg
  );
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const e = err as ProviderHttpError | undefined;
  const status = typeof e?.status === "number" ? e.status : Number(e?.code);
  if (status === 429) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /\b429\b|RESOURCE_EXHAUSTED|quota|rate[ _-]?limit/i.test(msg);
}

export function formatProviderErrorMessage(err: unknown): string {
  const raw = (err instanceof Error ? err.message : String(err || "")).trim();
  if (!raw) return "Unexpected AI provider error.";
  const jsonStart = raw.indexOf("{");
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        code?: number;
        error?: { code?: number; message?: string; status?: string };
        message?: string;
        detail?: string;
      };
      const inner = parsed?.error?.message || parsed?.message || parsed?.detail;
      if (typeof inner === "string" && inner.trim()) {
        const cleanInner = inner.replace(/\s+/g, " ").trim();
        const code = parsed?.error?.code ?? parsed?.code;
        return code ? `HTTP ${code}: ${cleanInner}` : cleanInner;
      }
    } catch {
      // keep raw cleanup below
    }
  }
  return raw.replace(/\s+/g, " ").trim();
}

function isTransientStatusOrMsg(err: unknown): boolean {
  const cls = classifyProviderError(err);
  return cls.kind === "transient_server";
}

// --- Schema & Tool Converters ---

export function convertGeminiSchemaToJsonSchema(
  schema: any,
  strictMode = false
): Record<string, any> {
  if (!schema || typeof schema !== "object") {
    return { type: "object", properties: {}, additionalProperties: false };
  }

  const rawType = typeof schema.type === "string" ? schema.type.toLowerCase() : "object";
  const mappedType =
    rawType === "object" ||
    rawType === "array" ||
    rawType === "string" ||
    rawType === "number" ||
    rawType === "integer" ||
    rawType === "boolean"
      ? rawType
      : "string";

  const out: Record<string, any> = { type: mappedType };
  if (typeof schema.description === "string" && schema.description.trim()) {
    out.description = schema.description;
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    out.enum = [...schema.enum];
  }

  if (mappedType === "object") {
    const propsOut: Record<string, any> = {};
    const srcProps = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
    const propKeys = Object.keys(srcProps);
    for (const k of propKeys) {
      propsOut[k] = convertGeminiSchemaToJsonSchema(srcProps[k], strictMode);
    }
    out.properties = propsOut;
    if (strictMode) {
      out.required = propKeys;
      out.additionalProperties = false;
    } else if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = [...schema.required];
    }
  } else if (mappedType === "array" && schema.items) {
    out.items = convertGeminiSchemaToJsonSchema(schema.items, strictMode);
  }

  return out;
}

export function convertDeclarationsToOpenAiTools(
  declarations: FunctionDeclaration[]
): Array<{
  type: "function";
  function: { name: string; description: string; parameters: Record<string, any> };
}> {
  return declarations.map((decl) => {
    const safeName = decl.name ?? "unnamed_tool";
    return {
      type: "function",
      function: {
        name: safeName,
        description: decl.description || safeName,
        parameters: convertGeminiSchemaToJsonSchema(decl.parameters, false),
      },
    };
  });
}

export function convertDeclarationsToAnthropicTools(
  declarations: FunctionDeclaration[]
): Array<{
  name: string;
  description: string;
  input_schema: Record<string, any>;
}> {
  return declarations.map((decl) => {
    const safeName = decl.name ?? "unnamed_tool";
    return {
      name: safeName,
      description: decl.description || safeName,
      input_schema: convertGeminiSchemaToJsonSchema(decl.parameters, false),
    };
  });
}

export function safeParseProviderJson<T>(rawText: string | undefined, label: string): T {
  const trimmed = (rawText ?? "").trim();
  if (!trimmed) {
    throw new Error(`${label} returned an empty response.`);
  }
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(withoutFences) as T;
  } catch {
    const firstBrace = withoutFences.indexOf("{");
    const lastBrace = withoutFences.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = withoutFences.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(sliced) as T;
      } catch {
        // fall through
      }
    }
    throw new Error(`${label} returned non-JSON output. Please try again.`);
  }
}

export interface ProviderCandidate {
  id: AiProviderId;
  label: string;
  model: string;
  visionModel: string;
}

export function buildActiveProviderQueue(
  routing: AiProviderRoutingConfig = getAiProviderRoutingConfig(),
  hasKeyFn: (id: AiProviderId) => boolean = isProviderConfigured,
  requireVision = false
): ProviderCandidate[] {
  const candidates: ProviderCandidate[] = [];
  for (const id of routing.priorityOrder) {
    if (routing.enabledProviders[id] === false) continue;
    if (!hasKeyFn(id)) continue;
    const meta = PROVIDER_CATALOG[id];
    if (requireVision && !meta.capabilities.vision) continue;
    const override = routing.modelOverrides[id]?.trim();
    const model = normalizeProviderModel(id, override);
    let visionModel = override ? normalizeProviderModel(id, override) : meta.visionModel || meta.defaultModel;
    if (id === "groq" && !/llama-4/i.test(visionModel)) {
      visionModel = meta.visionModel || "meta-llama/llama-4-scout-17b-16e-instruct";
    }
    if (id === "openrouter" && visionModel === "openrouter/free") {
      visionModel = meta.visionModel || "openai/gpt-4o";
    }
    candidates.push({
      id,
      label: meta.label,
      model,
      visionModel,
    });
  }

  if (candidates.length === 0) {
    throw new Error(
      "No enabled AI provider has a configured API key in server secrets (Settings > Secrets). Add GEMINI_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY, OPENAI_API_KEY, XAI_API_KEY, or ANTHROPIC_API_KEY."
    );
  }

  return candidates;
}

export interface FailoverExecutionOptions {
  sleepFn?: (ms: number) => Promise<void>;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  maxTransientRetries?: number;
  respectCooldown?: boolean;
  nowFn?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function buildAllUnavailableError(
  summaries: string[],
  minRetrySec: number | null,
  hasRateLimit: boolean,
  primaryCandidate?: ProviderCandidate
): ProviderHttpError {
  const waitHint =
    minRetrySec && minRetrySec > 0
      ? `Wait ~${minRetrySec}s before retrying, `
      : "";
  const msg = `All enabled AI providers are currently unavailable: ${summaries.join(
    "; "
  )}. ${waitHint}add backup or multi-key secrets in Settings > Secrets, or update provider order in AI Routing.`;
  const err = new Error(msg) as ProviderHttpError;
  err.status = hasRateLimit ? 429 : 503;
  err.providerId = primaryCandidate?.id;
  if (minRetrySec && minRetrySec > 0) {
    err.retryAfterMs = minRetrySec * 1000;
  }
  return err;
}

export async function runWithProviderFailover<T>(
  queue: ProviderCandidate[],
  autoFailover: boolean,
  runner: (
    candidate: ProviderCandidate
  ) => Promise<{
    result: T;
    actualModel?: string;
    keyIndex?: number;
    usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
    internalFailoverNotes?: string[];
  }>,
  options?: FailoverExecutionOptions
): Promise<{ result: T; providerMeta: ProviderExecutionMeta }> {
  const maxCandidates = autoFailover ? queue.length : 1;
  const respectCooldown = options?.respectCooldown !== false;
  const sleep = options?.sleepFn ?? defaultSleep;
  const nowFn = options?.nowFn ?? (() => Date.now());
  const maxRetries = options?.maxTransientRetries ?? 1;

  const failoverNotes: string[] = [];
  const failureSummaries: string[] = [];
  let minCooldownSec: number | null = null;
  let sawRateLimit = false;
  let lastError: unknown;

  for (let i = 0; i < maxCandidates; i++) {
    const candidate = queue[i];
    const now = nowFn();

    if (respectCooldown) {
      const avail = getProviderAvailability(candidate.id, now);
      if (avail.inCooldown) {
        sawRateLimit = true;
        if (minCooldownSec === null || avail.cooldownRemainingSec < minCooldownSec) {
          minCooldownSec = avail.cooldownRemainingSec;
        }
        const skipReason = `on cooldown for ${avail.cooldownRemainingSec}s (${avail.cooldownReason || "rate limit"})`;
        failureSummaries.push(`${candidate.label} (${candidate.model}): ${skipReason}`);

        if (autoFailover && i < maxCandidates - 1) {
          const next = queue[i + 1];
          const note = `${candidate.label} (${candidate.model}) skipped (${skipReason}) -> switched to ${next.label}`;
          failoverNotes.push(note);
          console.warn(`[AI Cooldown Skip] ${note}`);
          continue;
        }

        // Strict single-provider or last provider on cooldown: avoid hammering rate-limited endpoint
        throw buildAllUnavailableError(failureSummaries, minCooldownSec, true, candidate);
      }
    }

    // Attempt candidate (with bounded exponential backoff for short transient errors when appropriate)
    let attempt = 0;
    while (true) {
      try {
        const out = await runner(candidate);
        if (Array.isArray(out.internalFailoverNotes) && out.internalFailoverNotes.length > 0) {
          failoverNotes.push(...out.internalFailoverNotes);
        }
        return {
          result: out.result,
          providerMeta: {
            providerId: candidate.id,
            providerLabel: candidate.label,
            model: out.actualModel || candidate.model,
            keyIndex: out.keyIndex,
            failoverNotes: failoverNotes.length > 0 ? failoverNotes : undefined,
            usage: out.usage,
          },
        };
      } catch (err) {
        lastError = err;
        const cls = classifyProviderError(err, nowFn());
        if (cls.isRateLimit) sawRateLimit = true;

        const hasBackupCandidate = autoFailover && i < maxCandidates - 1;
        const shouldBackoffRetry =
          attempt < maxRetries &&
          cls.isTransientRetryable &&
          // If it's a 429 and we have another healthy provider ready, prefer instant failover over sleeping unless retryAfter is tiny (<= 1.2s)
          (!cls.isRateLimit || !hasBackupCandidate || (cls.retryAfterMs !== undefined && cls.retryAfterMs <= 1200));

        if (shouldBackoffRetry) {
          const delayMs = computeExponentialBackoffMs(attempt, {
            baseMs: options?.backoffBaseMs,
            maxMs: options?.backoffMaxMs,
            retryAfterMs: cls.retryAfterMs,
          });
          console.warn(
            `[AI Backoff] ${candidate.label} (${candidate.model}) transient error (${cls.summary}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})`
          );
          await sleep(delayMs);
          attempt += 1;
          continue;
        }

        // Record provider cooldown if key-level runner did not already put the provider in cooldown
        if (cls.cooldownMs > 0 && !getProviderAvailability(candidate.id, nowFn()).inCooldown) {
          recordFailureCooldown({
            providerId: candidate.id,
            classification: cls,
            rateLimits: (err as ProviderHttpError | undefined)?.rateLimits,
            now: nowFn(),
          });
        }

        const errSec = cls.cooldownMs > 0 ? Math.ceil(cls.cooldownMs / 1000) : null;
        if (errSec !== null && (minCooldownSec === null || errSec < minCooldownSec)) {
          minCooldownSec = errSec;
        }
        failureSummaries.push(`${candidate.label} (${candidate.model}): ${cls.summary}`);

        if (hasBackupCandidate && cls.isFailoverWorthy) {
          const next = queue[i + 1];
          const note = `${candidate.label} (${candidate.model}) failed (${cls.summary}) -> switched to ${next.label}`;
          failoverNotes.push(note);
          console.warn(`[AI Failover] ${note}`);
          break;
        }

        if (failureSummaries.length > 1) {
          throw buildAllUnavailableError(failureSummaries, minCooldownSec, sawRateLimit, candidate);
        }

        const cleanLast = formatProviderErrorMessage(err);
        const tagged = new Error(
          `[${candidate.label} · ${candidate.model}] ${cleanLast}${
            failoverNotes.length > 0 ? ` (Previous attempts: ${failoverNotes.join("; ")})` : ""
          }`
        ) as ProviderHttpError;
        tagged.status = (err as ProviderHttpError | undefined)?.status ?? (cls.isRateLimit ? 429 : undefined);
        tagged.code = (err as ProviderHttpError | undefined)?.code;
        tagged.providerId = candidate.id;
        tagged.retryAfterMs = cls.retryAfterMs;
        throw tagged;
      }
    }
  }

  if (failureSummaries.length > 0) {
    throw buildAllUnavailableError(failureSummaries, minCooldownSec, sawRateLimit, queue[0]);
  }
  throw lastError;
}

/**
 * Executes an operation across all healthy configured API keys for a single provider,
 * rotating past keys that hit rate-limits/auth/quota errors before failing the provider.
 */
async function executeAcrossProviderKeys<T>(
  providerId: AiProviderId,
  operation: (
    apiKey: string,
    keyIndex: number
  ) => Promise<{
    result: T;
    actualModel?: string;
    usage?: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
    rateLimits?: (ProviderRateLimitSnapshot & { resetAtMs?: number }) | null;
  }>,
  options?: {
    sleepFn?: (ms: number) => Promise<void>;
    backoffBaseMs?: number;
    backoffMaxMs?: number;
    allowCooldownProbe?: boolean;
  }
): Promise<{
  result: T;
  actualModel?: string;
  keyIndex: number;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  internalFailoverNotes?: string[];
}> {
  const now = Date.now();
  let orderedKeys = selectOrderedKeysForProvider(providerId, now);

  if (orderedKeys.length === 0 && options?.allowCooldownProbe) {
    const rawKeys = getProviderApiKeys(providerId);
    orderedKeys = rawKeys.map((apiKey, i) => ({
      apiKey,
      keyIndex: i + 1,
      state: getOrCreateKeyState(providerId, apiKey),
    }));
  }

  if (orderedKeys.length === 0) {
    const avail = getProviderAvailability(providerId, now);
    const err = new Error(
      avail.inCooldown
        ? `${PROVIDER_CATALOG[providerId].label} is on cooldown for ${avail.cooldownRemainingSec}s (${avail.cooldownReason || "rate limit"})`
        : `${PROVIDER_CATALOG[providerId].envVar} is not configured.`
    ) as ProviderHttpError;
    err.status = avail.inCooldown ? 429 : 503;
    err.providerId = providerId;
    err.retryAfterMs = avail.inCooldown ? avail.cooldownRemainingSec * 1000 : undefined;
    throw err;
  }

  const keyNotes: string[] = [];
  let lastError: unknown;

  for (let kIdx = 0; kIdx < orderedKeys.length; kIdx++) {
    const { apiKey, keyIndex } = orderedKeys[kIdx];
    const hasMoreKeys = kIdx < orderedKeys.length - 1;

    try {
      const out = await operation(apiKey, keyIndex);
      recordSuccessTelemetry({
        providerId,
        apiKey,
        usage: out.usage,
        rateLimits: out.rateLimits,
      });
      return {
        result: out.result,
        actualModel: out.actualModel,
        keyIndex,
        usage: out.usage ?? undefined,
        internalFailoverNotes: keyNotes.length > 0 ? keyNotes : undefined,
      };
    } catch (err) {
      lastError = err;
      const errRateLimits = (err as ProviderHttpError | undefined)?.rateLimits ?? null;
      const cls = classifyProviderError(err);

      // Only apply per-key cooldown when not merely a transient 503 burst or when another key/provider should take over
      if (cls.kind !== "transient_server" || hasMoreKeys) {
        recordFailureCooldown({
          providerId,
          apiKey,
          classification: cls,
          rateLimits: errRateLimits,
        });
      }

      if (hasMoreKeys && cls.isFailoverWorthy) {
        const nextKeyIdx = orderedKeys[kIdx + 1].keyIndex;
        const note = `${PROVIDER_CATALOG[providerId].label} key #${keyIndex} (${cls.summary}) -> rotated to key #${nextKeyIdx}`;
        keyNotes.push(note);
        console.warn(`[AI Key Rotation] ${note}`);
        continue;
      }

      throw err;
    }
  }

  throw lastError;
}

// --- Usage Extraction Helpers ---

function extractGeminiUsage(resp: any): { promptTokens: number; completionTokens: number; totalTokens: number } | null {
  const um = resp?.usageMetadata;
  if (!um || typeof um !== "object") return null;
  const promptTokens = Number(um.promptTokenCount) || 0;
  const completionTokens = Number(um.candidatesTokenCount) || 0;
  const totalTokens = Number(um.totalTokenCount) || promptTokens + completionTokens;
  if (promptTokens === 0 && completionTokens === 0 && totalTokens === 0) return null;
  return { promptTokens, completionTokens, totalTokens };
}

function extractOpenAiUsage(data: any): { promptTokens: number; completionTokens: number; totalTokens: number } | null {
  const u = data?.usage;
  if (!u || typeof u !== "object") return null;
  const promptTokens = Number(u.prompt_tokens) || 0;
  const completionTokens = Number(u.completion_tokens) || 0;
  const totalTokens = Number(u.total_tokens) || promptTokens + completionTokens;
  if (promptTokens === 0 && completionTokens === 0 && totalTokens === 0) return null;
  return { promptTokens, completionTokens, totalTokens };
}

function extractAnthropicUsage(data: any): { promptTokens: number; completionTokens: number; totalTokens: number } | null {
  const u = data?.usage;
  if (!u || typeof u !== "object") return null;
  const promptTokens = Number(u.input_tokens) || 0;
  const completionTokens = Number(u.output_tokens) || 0;
  const totalTokens = promptTokens + completionTokens;
  if (totalTokens === 0) return null;
  return { promptTokens, completionTokens, totalTokens };
}

// --- Google Gemini Execution ---

function createGeminiClient(apiKey: string): GoogleGenAI {
  const existing = geminiClientCache.get(apiKey);
  if (existing) return existing;
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  geminiClientCache.set(apiKey, client);
  return client;
}

function resolveGeminiThinkingConfig(
  model: string,
  desiredLevel?: ThinkingLevel
): { thinkingLevel: ThinkingLevel } | undefined {
  if (!/^gemini-(?:3|4)/i.test(model)) return undefined;
  // gemini-3.5-flash-lite defaults to MINIMAL (lowest latency); gemini-4-* does not support MINIMAL
  if (/flash-lite/i.test(model)) {
    if (!desiredLevel || desiredLevel === ThinkingLevel.LOW || desiredLevel === ThinkingLevel.MINIMAL) {
      return { thinkingLevel: ThinkingLevel.MINIMAL };
    }
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  const safeLevel =
    !desiredLevel || desiredLevel === ThinkingLevel.MINIMAL
      ? ThinkingLevel.LOW
      : desiredLevel;
  return { thinkingLevel: safeLevel };
}

function applyGeminiThinkingToRequest(
  request: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  desiredLevel?: ThinkingLevel
): Parameters<GoogleGenAI["models"]["generateContent"]>[0] {
  const thinkingConfig = resolveGeminiThinkingConfig(request.model, desiredLevel);
  if (!thinkingConfig) return request;
  return {
    ...request,
    config: {
      ...(request.config ?? {}),
      thinkingConfig,
    },
  };
}

async function geminiGenerateWithTransientRetry(
  ai: GoogleGenAI,
  request: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  allowModelFallback: boolean,
  desiredThinkingLevel: ThinkingLevel = ThinkingLevel.LOW
): Promise<{
  resp: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;
  actualModel: string;
}> {
  const now = Date.now();
  const primaryCooldownUntil = geminiModelCooldownUntil.get(request.model) ?? 0;
  const skipPrimaryToFallback =
    allowModelFallback &&
    request.model !== GEMINI_FALLBACK_MODEL &&
    (request.model === GEMINI_MODEL || request.model === "gemini-3.1-flash-lite") &&
    primaryCooldownUntil > now;

  const startModel = skipPrimaryToFallback ? GEMINI_FALLBACK_MODEL : request.model;

  try {
    const reqWithThinking = applyGeminiThinkingToRequest(
      { ...request, model: startModel },
      desiredThinkingLevel
    );
    const resp = await ai.models.generateContent(reqWithThinking);
    return { resp, actualModel: startModel };
  } catch (err) {
    const canFallbackToFlashLite =
      allowModelFallback &&
      startModel !== GEMINI_FALLBACK_MODEL &&
      (startModel === GEMINI_MODEL || startModel === "gemini-3.1-flash-lite") &&
      (isTransientStatusOrMsg(err) || isQuotaOrRateLimitError(err) || isModelNotFoundError(err));

    if (!canFallbackToFlashLite) {
      throw err;
    }

    // Briefly cool down overloaded primary model so consecutive messages don't waste 2-4s hitting 503
    if (isTransientStatusOrMsg(err) || isQuotaOrRateLimitError(err)) {
      geminiModelCooldownUntil.set(startModel, Date.now() + GEMINI_MODEL_COOLDOWN_MS);
    }

    try {
      console.warn(`[Gemini] ${startModel} unavailable/rate-limited; switching to ${GEMINI_FALLBACK_MODEL}`);
      const fbReq = applyGeminiThinkingToRequest(
        { ...request, model: GEMINI_FALLBACK_MODEL },
        desiredThinkingLevel
      );
      const resp = await ai.models.generateContent(fbReq);
      return { resp, actualModel: GEMINI_FALLBACK_MODEL };
    } catch (fbErr) {
      let finalFbErr: unknown = fbErr;
      // One fast retry if Flash-Lite itself had a brief 503 spike
      if (isTransientStatusOrMsg(fbErr)) {
        await defaultSleep(250);
        try {
          const fbReq = applyGeminiThinkingToRequest(
            { ...request, model: GEMINI_FALLBACK_MODEL },
            desiredThinkingLevel
          );
          const resp = await ai.models.generateContent(fbReq);
          return { resp, actualModel: GEMINI_FALLBACK_MODEL };
        } catch (retryFbErr) {
          finalFbErr = retryFbErr;
        }
      }
      const msg = finalFbErr instanceof Error ? finalFbErr.message : String(finalFbErr);
      if (/\b400\b|INVALID_ARGUMENT|not supported/i.test(msg)) {
        throw err;
      }
      if (isQuotaOrRateLimitError(finalFbErr)) {
        const qErr = new Error(
          `Both ${startModel} and ${GEMINI_FALLBACK_MODEL} hit HTTP 429 quota/rate limits: ${formatProviderErrorMessage(finalFbErr)}`
        ) as ProviderHttpError;
        qErr.status = 429;
        qErr.providerId = "gemini";
        throw qErr;
      }
      throw finalFbErr;
    }
  }
}

function extractGeminiSources(resp: any): GroundedSourceLink[] {
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const out: GroundedSourceLink[] = [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    const title = ch?.web?.title;
    if (typeof uri === "string" && uri.startsWith("http") && !seen.has(uri)) {
      seen.add(uri);
      out.push({ title: typeof title === "string" && title.trim() ? title : uri, uri });
    }
  }
  return out.slice(0, 8);
}

// --- OpenAI-Compatible REST Caller (OpenRouter, Groq, OpenAI, xAI Grok) ---

function getOpenAiCompatibleEndpoint(providerId: AiProviderId): string {
  if (providerId === "openrouter") return "https://openrouter.ai/api/v1/chat/completions";
  if (providerId === "groq") return "https://api.groq.com/openai/v1/chat/completions";
  if (providerId === "openai") return "https://api.openai.com/v1/chat/completions";
  if (providerId === "xai") return "https://api.x.ai/v1/chat/completions";
  throw new Error(`Provider ${providerId} is not OpenAI-compatible.`);
}

function buildOpenAiCompatHeaders(providerId: AiProviderId, apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (providerId === "openrouter") {
    headers["HTTP-Referer"] = (process.env.APP_URL || "http://localhost:3000").trim();
    headers["X-Title"] = "DPX Trading Signals";
  }
  return headers;
}

function makeHttpError(
  providerId: AiProviderId,
  status: number,
  rawBody: string,
  rateLimits?: ProviderRateLimitSnapshot & { retryAfterMs?: number; resetAtMs?: number }
): ProviderHttpError {
  let detail = rawBody;
  try {
    const parsed = JSON.parse(rawBody);
    detail =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.detail ||
      rawBody;
  } catch {
    // keep raw text
  }
  const err = new Error(
    `${PROVIDER_CATALOG[providerId].label} HTTP ${status}: ${String(detail).slice(0, 260)}`
  ) as ProviderHttpError;
  err.status = status;
  err.providerId = providerId;
  if (rateLimits) {
    err.rateLimits = rateLimits;
    if (rateLimits.retryAfterMs !== undefined) {
      err.retryAfterMs = rateLimits.retryAfterMs;
    }
  }
  return err;
}

function extractOpenAiMessageText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === "object" && typeof (part as any).text === "string" ? (part as any).text : ""))
      .join("")
      .trim();
  }
  return "";
}

function payloadHasImageUrl(payload: Record<string, any>): boolean {
  if (!Array.isArray(payload.messages)) return false;
  return payload.messages.some(
    (m: any) =>
      Array.isArray(m?.content) &&
      m.content.some((part: any) => part && typeof part === "object" && part.type === "image_url")
  );
}

async function discoverActiveGroqModels(apiKey: string, requireVision: boolean): Promise<string[]> {
  try {
    const resp = await fetch("https://api.groq.com/openai/v1/models", {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { data?: Array<{ id?: string; active?: boolean }> };
    const rows = Array.isArray(json?.data) ? json.data : [];
    const usable = rows
      .filter((r) => r?.active !== false && typeof r?.id === "string" && r.id.trim().length > 0)
      .map((r) => r.id!.trim())
      .filter((id) => !/whisper|tts|playai|guard|safeguard|embed/i.test(id));
    if (requireVision) {
      return usable.filter((id) => /llama-4|vision/i.test(id));
    }
    const preferredOrder = [
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
      "qwen/qwen3-32b",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "meta-llama/llama-4-maverick-17b-128e-instruct",
    ];
    const ranked: string[] = [];
    for (const p of preferredOrder) {
      if (usable.includes(p)) ranked.push(p);
    }
    for (const id of usable) {
      if (!ranked.includes(id)) ranked.push(id);
    }
    return ranked;
  } catch {
    return [];
  }
}

async function singleOpenAiCompatChatCompletions(
  providerId: AiProviderId,
  apiKey: string,
  payload: Record<string, any>
): Promise<{
  data: any;
  rateLimits?: ProviderRateLimitSnapshot & { retryAfterMs?: number; resetAtMs?: number };
}> {
  const url = getOpenAiCompatibleEndpoint(providerId);
  const resp = await fetch(url, {
    method: "POST",
    headers: buildOpenAiCompatHeaders(providerId, apiKey),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  });
  const rateLimits = parseRateLimitHeaders(resp.headers);
  const text = await resp.text();
  if (!resp.ok) {
    throw makeHttpError(providerId, resp.status, text, rateLimits);
  }
  return { data: JSON.parse(text), rateLimits };
}

async function callOpenAiCompatChatCompletions(
  providerId: AiProviderId,
  apiKey: string,
  payload: Record<string, any>
): Promise<{
  data: any;
  rateLimits?: ProviderRateLimitSnapshot & { retryAfterMs?: number; resetAtMs?: number };
}> {
  try {
    return await singleOpenAiCompatChatCompletions(providerId, apiKey, payload);
  } catch (err) {
    if (providerId !== "groq" || !isModelNotFoundError(err)) {
      throw err;
    }

    const failedModel = String(payload.model || "");
    const hasVision = payloadHasImageUrl(payload);
    const staticFallbacks = hasVision
      ? [
          "meta-llama/llama-4-scout-17b-16e-instruct",
          "meta-llama/llama-4-maverick-17b-128e-instruct",
        ]
      : [
          "openai/gpt-oss-120b",
          "openai/gpt-oss-20b",
          "qwen/qwen3-32b",
          "meta-llama/llama-4-scout-17b-16e-instruct",
        ];

    const tried = new Set<string>([failedModel]);
    let lastErr: unknown = err;

    for (const candidateModel of staticFallbacks) {
      if (tried.has(candidateModel)) continue;
      tried.add(candidateModel);
      try {
        console.warn(`[Groq] Model "${failedModel}" unavailable (404); retrying with "${candidateModel}"`);
        return await singleOpenAiCompatChatCompletions(providerId, apiKey, {
          ...payload,
          model: candidateModel,
        });
      } catch (retryErr) {
        lastErr = retryErr;
        if (!isModelNotFoundError(retryErr)) throw retryErr;
      }
    }

    const discovered = await discoverActiveGroqModels(apiKey, hasVision);
    for (const discoveredModel of discovered) {
      if (tried.has(discoveredModel)) continue;
      tried.add(discoveredModel);
      try {
        console.warn(`[Groq] Retrying with discovered active model "${discoveredModel}"`);
        return await singleOpenAiCompatChatCompletions(providerId, apiKey, {
          ...payload,
          model: discoveredModel,
        });
      } catch (retryErr) {
        lastErr = retryErr;
        if (!isModelNotFoundError(retryErr)) throw retryErr;
      }
    }

    throw lastErr;
  }
}

// --- Anthropic Messages API Caller (https://api.anthropic.com/v1/messages) ---

async function callAnthropicMessages(
  apiKey: string,
  payload: Record<string, any>
): Promise<{
  data: any;
  rateLimits?: ProviderRateLimitSnapshot & { retryAfterMs?: number; resetAtMs?: number };
}> {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  });
  const rateLimits = parseRateLimitHeaders(resp.headers);
  const text = await resp.text();
  if (!resp.ok) {
    throw makeHttpError("anthropic", resp.status, text, rateLimits);
  }
  return { data: JSON.parse(text), rateLimits };
}

// --- High-Level Unified Operations ---

export async function runProviderStructuredJson<T>(params: {
  label: string;
  systemInstruction: string;
  userPrompt: string;
  geminiSchema: any;
  imageBase64?: string;
  imageMimeType?: string;
  thinkingLevel?: ThinkingLevel;
}): Promise<{ data: T; providerMeta: ProviderExecutionMeta }> {
  const routing = getAiProviderRoutingConfig();
  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);
  const queue = buildActiveProviderQueue(routing, isProviderConfigured, hasImage);

  const { result, providerMeta } = await runWithProviderFailover(
    queue,
    routing.autoFailover,
    async (candidate) => {
      const activeModel = hasImage ? candidate.visionModel : candidate.model;

      return await executeAcrossProviderKeys(candidate.id, async (apiKey) => {
        if (candidate.id === "gemini") {
          const ai = createGeminiClient(apiKey);
          const parts: any[] = [];
          if (hasImage) {
            parts.push({
              inlineData: {
                mimeType: params.imageMimeType,
                data: params.imageBase64,
              },
            });
          }
          parts.push({ text: params.userPrompt });

          const { resp, actualModel } = await geminiGenerateWithTransientRetry(
            ai,
            {
              model: activeModel,
              contents: { parts },
              config: {
                systemInstruction: params.systemInstruction,
                responseMimeType: "application/json",
                responseSchema: params.geminiSchema,
              },
            },
            true,
            params.thinkingLevel ?? ThinkingLevel.LOW
          );

          return {
            result: safeParseProviderJson<T>(resp.text, `${candidate.label} (${params.label})`),
            actualModel,
            usage: extractGeminiUsage(resp),
          };
        }

        if (candidate.id === "anthropic") {
          const inputSchema = convertGeminiSchemaToJsonSchema(params.geminiSchema, false);
          const userContent: any[] = [];
          if (hasImage) {
            userContent.push({
              type: "image",
              source: {
                type: "base64",
                media_type: params.imageMimeType,
                data: params.imageBase64,
              },
            });
          }
          userContent.push({
            type: "text",
            text: `${params.userPrompt}\n\nReturn your complete structured JSON answer by calling emit_structured_output.`,
          });

          const { data, rateLimits } = await callAnthropicMessages(apiKey, {
            model: activeModel,
            max_tokens: 4096,
            system: params.systemInstruction,
            tools: [
              {
                name: "emit_structured_output",
                description: `Emit the structured JSON output for ${params.label}.`,
                input_schema: inputSchema,
              },
            ],
            tool_choice: { type: "tool", name: "emit_structured_output" },
            messages: [{ role: "user", content: userContent }],
          });

          const usage = extractAnthropicUsage(data);
          const blocks = Array.isArray(data?.content) ? data.content : [];
          const toolBlock = blocks.find((b: any) => b?.type === "tool_use" && b?.input);
          if (toolBlock?.input && typeof toolBlock.input === "object") {
            return {
              result: toolBlock.input as T,
              actualModel: data?.model || activeModel,
              usage,
              rateLimits,
            };
          }
          const fallbackText = blocks
            .filter((b: any) => b?.type === "text" && typeof b?.text === "string")
            .map((b: any) => b.text)
            .join("\n");
          return {
            result: safeParseProviderJson<T>(fallbackText, `${candidate.label} (${params.label})`),
            actualModel: data?.model || activeModel,
            usage,
            rateLimits,
          };
        }

        // OpenAI-compatible providers: OpenAI, xAI Grok, OpenRouter, Groq
        const strictSchema = convertGeminiSchemaToJsonSchema(params.geminiSchema, true);
        const userContent: any = hasImage
          ? [
              { type: "text", text: params.userPrompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:${params.imageMimeType};base64,${params.imageBase64}`,
                },
              },
            ]
          : params.userPrompt;

        const schemaPromptSuffix = `\n\nRespond ONLY with valid JSON matching this schema:\n${JSON.stringify(strictSchema)}`;
        const baseMessages = [
          { role: "system", content: `${params.systemInstruction}${schemaPromptSuffix}` },
          { role: "user", content: userContent },
        ];

        const useStrictJsonSchema =
          candidate.id === "openai" ||
          candidate.id === "xai" ||
          (candidate.id === "openrouter" && activeModel.startsWith("openai/"));

        const primaryFormat = useStrictJsonSchema
          ? {
              type: "json_schema",
              json_schema: {
                name: params.label.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 48) || "structured_output",
                strict: true,
                schema: strictSchema,
              },
            }
          : { type: "json_object" };

        let callRes: {
          data: any;
          rateLimits?: ProviderRateLimitSnapshot & { retryAfterMs?: number; resetAtMs?: number };
        };
        try {
          callRes = await callOpenAiCompatChatCompletions(candidate.id, apiKey, {
            model: activeModel,
            messages: baseMessages,
            response_format: primaryFormat,
          });
        } catch (err) {
          const status = (err as ProviderHttpError)?.status;
          if (status === 400 && (candidate.id === "openrouter" || candidate.id === "groq")) {
            callRes = await callOpenAiCompatChatCompletions(candidate.id, apiKey, {
              model: activeModel,
              messages: baseMessages,
            });
          } else {
            throw err;
          }
        }

        const rawText = extractOpenAiMessageText(callRes.data?.choices?.[0]?.message?.content);
        return {
          result: safeParseProviderJson<T>(rawText, `${candidate.label} (${params.label})`),
          actualModel: callRes.data?.model || activeModel,
          usage: extractOpenAiUsage(callRes.data),
          rateLimits: callRes.rateLimits,
        };
      });
    },
    { backoffBaseMs: 250, backoffMaxMs: 650, maxTransientRetries: 1 }
  );

  return { data: result, providerMeta };
}

export async function runProviderChatWithTools(params: {
  systemInstruction: string;
  userPrompt: string;
  declarations: FunctionDeclaration[];
  allowGoogleSearch?: boolean;
  thinkingLevel?: ThinkingLevel;
  executeTool: (name: string, args: Record<string, any>) => Promise<Record<string, any>>;
}): Promise<{
  text: string;
  sources: GroundedSourceLink[];
  providerMeta: ProviderExecutionMeta;
}> {
  const routing = getAiProviderRoutingConfig();
  const queue = buildActiveProviderQueue(routing, isProviderConfigured, false);

  const { result, providerMeta } = await runWithProviderFailover(
    queue,
    routing.autoFailover,
    async (candidate) => {
      const model = candidate.model;

      return await executeAcrossProviderKeys(candidate.id, async (apiKey) => {
        let totalPrompt = 0;
        let totalCompletion = 0;
        let totalAll = 0;
        const addUsage = (u: { promptTokens: number; completionTokens: number; totalTokens: number } | null) => {
          if (!u) return;
          totalPrompt += u.promptTokens;
          totalCompletion += u.completionTokens;
          totalAll += u.totalTokens;
        };

        if (candidate.id === "gemini") {
          const ai = createGeminiClient(apiKey);
          const tools: any[] = [];
          if (params.allowGoogleSearch) {
            tools.push({ googleSearch: {} });
          }
          if (params.declarations.length > 0) {
            tools.push({ functionDeclarations: params.declarations });
          }
          const toolConfig = params.allowGoogleSearch
            ? ({ includeServerSideToolInvocations: true } as any)
            : undefined;

          const contents: any[] = [{ role: "user", parts: [{ text: params.userPrompt }] }];
          const allSources: GroundedSourceLink[] = [];
          const seenUris = new Set<string>();
          let finalText = "";
          let currentGeminiModel = model;

          for (let step = 0; step < 4; step++) {
            const gen = await geminiGenerateWithTransientRetry(
              ai,
              {
                model: currentGeminiModel,
                contents,
                config: {
                  systemInstruction: params.systemInstruction,
                  tools: tools.length > 0 ? tools : undefined,
                  toolConfig,
                },
              },
              true,
              params.thinkingLevel ?? ThinkingLevel.LOW
            );
            currentGeminiModel = gen.actualModel;
            const resp = gen.resp;
            addUsage(extractGeminiUsage(resp));

            for (const s of extractGeminiSources(resp)) {
              if (!seenUris.has(s.uri)) {
                seenUris.add(s.uri);
                allSources.push(s);
              }
            }

            const prevContent = resp.candidates?.[0]?.content;
            const calls = resp.functionCalls;
            if (!calls || calls.length === 0 || !prevContent) {
              finalText = (resp.text ?? "").trim();
              break;
            }

            contents.push(prevContent);
            const responseParts = await Promise.all(
              calls.map(async (call) => {
                const safeCallName = call.name || "";
                let toolPayload: Record<string, any>;
                try {
                  toolPayload = await params.executeTool(safeCallName, (call.args ?? {}) as Record<string, any>);
                } catch (err) {
                  toolPayload = { error: err instanceof Error ? err.message : String(err) };
                }
                return {
                  functionResponse: {
                    id: call.id,
                    name: safeCallName,
                    response: toolPayload,
                  },
                };
              })
            );
            contents.push({ role: "user", parts: responseParts });
          }

          return {
            result: { text: finalText, sources: allSources },
            actualModel: currentGeminiModel,
            usage: totalAll > 0 ? { promptTokens: totalPrompt, completionTokens: totalCompletion, totalTokens: totalAll } : null,
          };
        }

        if (candidate.id === "anthropic") {
          const anthropicTools = convertDeclarationsToAnthropicTools(params.declarations);
          const messages: any[] = [{ role: "user", content: params.userPrompt }];
          let finalText = "";
          let actualModel = model;
          let latestRateLimits: (ProviderRateLimitSnapshot & { resetAtMs?: number }) | undefined;

          for (let step = 0; step < 4; step++) {
            const { data, rateLimits } = await callAnthropicMessages(apiKey, {
              model,
              max_tokens: 4096,
              system: params.systemInstruction,
              tools: anthropicTools.length > 0 ? anthropicTools : undefined,
              messages,
            });
            latestRateLimits = rateLimits ?? latestRateLimits;
            addUsage(extractAnthropicUsage(data));
            if (data?.model) actualModel = data.model;

            const blocks = Array.isArray(data?.content) ? data.content : [];
            const toolUseBlocks = blocks.filter((b: any) => b?.type === "tool_use");
            if (toolUseBlocks.length === 0 || data?.stop_reason !== "tool_use") {
              finalText = blocks
                .filter((b: any) => b?.type === "text" && typeof b?.text === "string")
                .map((b: any) => b.text)
                .join("\n")
                .trim();
              break;
            }

            messages.push({ role: "assistant", content: blocks });
            const resultBlocks: any[] = [];
            for (const tb of toolUseBlocks) {
              let toolPayload: Record<string, any>;
              try {
                toolPayload = await params.executeTool(tb.name, (tb.input ?? {}) as Record<string, any>);
              } catch (err) {
                toolPayload = { error: err instanceof Error ? err.message : String(err) };
              }
              resultBlocks.push({
                type: "tool_result",
                tool_use_id: tb.id,
                content: JSON.stringify(toolPayload),
              });
            }
            messages.push({ role: "user", content: resultBlocks });
          }

          return {
            result: { text: finalText, sources: [] as GroundedSourceLink[] },
            actualModel,
            usage: totalAll > 0 ? { promptTokens: totalPrompt, completionTokens: totalCompletion, totalTokens: totalAll } : null,
            rateLimits: latestRateLimits,
          };
        }

        // OpenAI-compatible multi-turn tool loop (OpenRouter, Groq, OpenAI, xAI)
        const openAiTools = convertDeclarationsToOpenAiTools(params.declarations);
        const messages: any[] = [
          { role: "system", content: params.systemInstruction },
          { role: "user", content: params.userPrompt },
        ];
        let finalText = "";
        let actualModel = model;
        let latestRateLimits: (ProviderRateLimitSnapshot & { resetAtMs?: number }) | undefined;

        for (let step = 0; step < 4; step++) {
          const { data, rateLimits } = await callOpenAiCompatChatCompletions(candidate.id, apiKey, {
            model,
            messages,
            tools: openAiTools.length > 0 ? openAiTools : undefined,
            tool_choice: openAiTools.length > 0 ? "auto" : undefined,
          });
          latestRateLimits = rateLimits ?? latestRateLimits;
          addUsage(extractOpenAiUsage(data));
          if (data?.model) actualModel = data.model;

          const msg = data?.choices?.[0]?.message;
          const calls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
          if (!msg || calls.length === 0) {
            finalText = extractOpenAiMessageText(msg?.content);
            break;
          }

          messages.push({
            role: "assistant",
            content: msg.content ?? null,
            tool_calls: calls,
          });

          for (const tc of calls) {
            const fnName = tc?.function?.name;
            let parsedArgs: Record<string, any> = {};
            try {
              parsedArgs = tc?.function?.arguments ? JSON.parse(tc.function.arguments) : {};
            } catch {
              parsedArgs = {};
            }
            let toolPayload: Record<string, any>;
            try {
              toolPayload = await params.executeTool(String(fnName || ""), parsedArgs);
            } catch (err) {
              toolPayload = { error: err instanceof Error ? err.message : String(err) };
            }
            messages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify(toolPayload),
            });
          }
        }

        return {
          result: { text: finalText, sources: [] as GroundedSourceLink[] },
          actualModel,
          usage: totalAll > 0 ? { promptTokens: totalPrompt, completionTokens: totalCompletion, totalTokens: totalAll } : null,
          rateLimits: latestRateLimits,
        };
      });
    },
    { backoffBaseMs: 250, backoffMaxMs: 650, maxTransientRetries: 1 }
  );

  return {
    text: result.text,
    sources: result.sources,
    providerMeta,
  };
}

export async function pingAiProvider(
  providerId: AiProviderId,
  modelOverride?: string
): Promise<{
  ok: boolean;
  providerId: AiProviderId;
  label: string;
  model: string;
  latencyMs: number;
  detail: string;
  keyCount: number;
}> {
  const meta = PROVIDER_CATALOG[providerId];
  const routing = getAiProviderRoutingConfig();
  const model = normalizeProviderModel(
    providerId,
    typeof modelOverride === "string" && modelOverride.trim()
      ? modelOverride.trim()
      : routing.modelOverrides[providerId]
  );
  const keys = getProviderApiKeys(providerId);
  const start = Date.now();

  if (keys.length === 0) {
    return {
      ok: false,
      providerId,
      label: meta.label,
      model,
      latencyMs: 0,
      detail: `${meta.envVar} is not set in Settings > Secrets.`,
      keyCount: 0,
    };
  }

  try {
    const out = await executeAcrossProviderKeys(
      providerId,
      async (apiKey) => {
        if (providerId === "gemini") {
          const ai = createGeminiClient(apiKey);
          const { resp, actualModel } = await geminiGenerateWithTransientRetry(
            ai,
            {
              model,
              contents: "Reply with OK.",
            },
            true
          );
          return {
            result: (resp.text || "OK").trim().slice(0, 40),
            actualModel,
            usage: extractGeminiUsage(resp),
          };
        }

        if (providerId === "anthropic") {
          const { data, rateLimits } = await callAnthropicMessages(apiKey, {
            model,
            max_tokens: 16,
            messages: [{ role: "user", content: "Reply with OK." }],
          });
          return {
            result: "OK",
            actualModel: data?.model || model,
            usage: extractAnthropicUsage(data),
            rateLimits,
          };
        }

        const { data, rateLimits } = await callOpenAiCompatChatCompletions(providerId, apiKey, {
          model,
          max_tokens: 16,
          messages: [{ role: "user", content: "Reply with OK." }],
        });
        return {
          result: "OK",
          actualModel: data?.model || model,
          usage: extractOpenAiUsage(data),
          rateLimits,
        };
      },
      { allowCooldownProbe: true }
    );

    const keyTag = keys.length > 1 ? ` · key #${out.keyIndex}/${keys.length}` : "";
    return {
      ok: true,
      providerId,
      label: meta.label,
      model: out.actualModel || model,
      latencyMs: Date.now() - start,
      detail: `Connected via ${out.actualModel || model} (${out.result}${keyTag})`,
      keyCount: keys.length,
    };
  } catch (err) {
    const clean = formatProviderErrorMessage(err);
    const detail = isQuotaOrRateLimitError(err)
      ? `${meta.label} (${model}) rate/quota limit: ${clean}${
          providerId === "gemini"
            ? " (Your GEMINI_API_KEY free-tier quota for this model may be exhausted or set to 0 in Google AI Studio — enable billing, add multi-keys via GEMINI_API_KEYS, or switch priority to GROQ_API_KEY / OPENROUTER_API_KEY.)"
            : ""
        }`
      : `${meta.label} (${model}) failed: ${clean}`;
    return {
      ok: false,
      providerId,
      label: meta.label,
      model,
      latencyMs: Date.now() - start,
      detail,
      keyCount: keys.length,
    };
  }
}
