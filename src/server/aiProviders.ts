import { FunctionDeclaration, GoogleGenAI } from "@google/genai";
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

export interface AiProviderPublicStatus extends AiProviderMetadata {
  configured: boolean;
  enabled: boolean;
  priority: number;
  selectedModel: string;
}

export interface ProviderExecutionMeta {
  providerId: AiProviderId;
  providerLabel: string;
  model: string;
  failoverNotes?: string[];
}

export interface GroundedSourceLink {
  title: string;
  uri: string;
}

export interface ProviderHttpError extends Error {
  status?: number;
  code?: number | string;
  providerId?: AiProviderId;
}

const GEMINI_MODEL = "gemini-4-hydrogen";
const GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";

export const PROVIDER_CATALOG: Record<AiProviderId, AiProviderMetadata> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    envVar: "GEMINI_API_KEY",
    docsUrl: "https://aistudio.google.com/apikey",
    defaultModel: GEMINI_MODEL,
    visionModel: GEMINI_MODEL,
    presetModels: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"],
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

export function getProviderApiKey(providerId: AiProviderId): string {
  const envName = PROVIDER_CATALOG[providerId].envVar;
  return (process.env[envName] || "").trim();
}

export function isProviderConfigured(providerId: AiProviderId): boolean {
  return getProviderApiKey(providerId).length > 0;
}

const DEPRECATED_GROQ_MODEL_MAP: Record<string, string> = {
  "llama-3.3-70b-versatile": "openai/gpt-oss-120b",
  "llama-3.1-70b-versatile": "openai/gpt-oss-120b",
  "llama3-70b-8192": "openai/gpt-oss-120b",
  "llama-3.1-8b-instant": "openai/gpt-oss-20b",
  "llama3-8b-8192": "openai/gpt-oss-20b",
  "mixtral-8x7b-32768": "openai/gpt-oss-120b",
  "gemma2-9b-it": "openai/gpt-oss-20b",
};

export function normalizeProviderModel(providerId: AiProviderId, model?: string): string {
  const meta = PROVIDER_CATALOG[providerId];
  const raw = (model || "").trim();
  if (!raw) return meta.defaultModel;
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
  const providers: AiProviderPublicStatus[] = routing.priorityOrder.map((id, idx) => {
    const meta = PROVIDER_CATALOG[id];
    const selectedModel = normalizeProviderModel(id, routing.modelOverrides[id]);
    return {
      ...meta,
      configured: isProviderConfigured(id),
      enabled: routing.enabledProviders[id] !== false,
      priority: idx + 1,
      selectedModel,
    };
  });
  return {
    routing,
    providers,
    configuredCount: providers.filter((p) => p.configured).length,
  };
}

export function isFailoverWorthyError(err: unknown): boolean {
  const e = err as ProviderHttpError | undefined;
  const status = typeof e?.status === "number" ? e.status : Number(e?.code);
  if ([401, 402, 403, 404, 408, 409, 429, 500, 502, 503, 504].includes(status)) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (
    /\b(401|402|403|404|408|429|500|502|503|504)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|quota|rate[ _-]?limit|insufficient|credit|billing|exceeded|overloaded|high demand|high_demand|timeout|aborted|ECONNRESET|ETIMEDOUT|fetch failed|not configured|API_KEY_INVALID|PERMISSION_DENIED/i.test(
      msg
    )
  ) {
    return true;
  }
  return false;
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
  const e = err as ProviderHttpError | undefined;
  const status = typeof e?.status === "number" ? e.status : Number(e?.code);
  if ([408, 500, 502, 503, 504].includes(status)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(500|502|503|504)\b|UNAVAILABLE|high demand|overloaded|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    msg
  );
}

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
      // OpenAI strict json_schema requires additionalProperties: false and ALL properties listed in required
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
    // Groq text models (gpt-oss / legacy llama) don't accept images; auto-route chart screenshots to Llama 4 Vision
    if (id === "groq" && !/llama-4/i.test(visionModel)) {
      visionModel = meta.visionModel || "meta-llama/llama-4-scout-17b-16e-instruct";
    }
    // OpenRouter free/text slugs may not support vision; ensure multimodal fallback model if needed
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

export async function runWithProviderFailover<T>(
  queue: ProviderCandidate[],
  autoFailover: boolean,
  runner: (candidate: ProviderCandidate) => Promise<{ result: T; actualModel?: string }>
): Promise<{ result: T; providerMeta: ProviderExecutionMeta }> {
  const maxAttempts = autoFailover ? queue.length : 1;
  const failoverNotes: string[] = [];
  let lastError: unknown;

  for (let i = 0; i < maxAttempts; i++) {
    const candidate = queue[i];
    try {
      const out = await runner(candidate);
      return {
        result: out.result,
        providerMeta: {
          providerId: candidate.id,
          providerLabel: candidate.label,
          model: out.actualModel || candidate.model,
          failoverNotes: failoverNotes.length > 0 ? failoverNotes : undefined,
        },
      };
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const canContinue = autoFailover && i < maxAttempts - 1 && isFailoverWorthyError(err);
      if (canContinue) {
        const next = queue[i + 1];
        const shortReason = /\b429\b|quota|RESOURCE_EXHAUSTED|rate/i.test(errMsg)
          ? "quota/rate limit (429)"
          : /\b402\b|credit|billing/i.test(errMsg)
            ? "insufficient credits (402)"
            : /\b404\b|does not exist|decommissioned|model[_ ]not[_ ]found/i.test(errMsg)
              ? "model unavailable (404)"
              : /\b503\b|UNAVAILABLE|high demand/i.test(errMsg)
                ? "high demand (503)"
                : /\b(401|403)\b|invalid|permission/i.test(errMsg)
                  ? "auth/key rejected"
                  : errMsg.slice(0, 70);
        const note = `${candidate.label} (${candidate.model}) failed (${shortReason}) -> switched to ${next.label}`;
        failoverNotes.push(note);
        console.warn(`[AI Failover] ${note}`);
        continue;
      }
      const cleanLast = formatProviderErrorMessage(err);
      const tagged = new Error(
        `[${candidate.label} · ${candidate.model}] ${cleanLast}${
          failoverNotes.length > 0 ? ` (Previous attempts: ${failoverNotes.join("; ")})` : ""
        }`
      ) as ProviderHttpError;
      tagged.status = (err as ProviderHttpError | undefined)?.status;
      tagged.code = (err as ProviderHttpError | undefined)?.code;
      tagged.providerId = candidate.id;
      throw tagged;
    }
  }

  throw lastError;
}

// --- Google Gemini Execution ---

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function geminiGenerateWithTransientRetry(
  ai: GoogleGenAI,
  request: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  allowModelFallback: boolean
): Promise<{ resp: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>; actualModel: string }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await ai.models.generateContent(request);
      return { resp, actualModel: request.model };
    } catch (err) {
      lastError = err;
      if (!isTransientStatusOrMsg(err) || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 750));
    }
  }
  if (
    allowModelFallback &&
    request.model === GEMINI_MODEL &&
    (isTransientStatusOrMsg(lastError) || isQuotaOrRateLimitError(lastError))
  ) {
    try {
      console.warn(`[Gemini] ${GEMINI_MODEL} unavailable/rate-limited; trying ${GEMINI_FALLBACK_MODEL}`);
      const resp = await ai.models.generateContent({
        ...request,
        model: GEMINI_FALLBACK_MODEL,
      });
      return { resp, actualModel: GEMINI_FALLBACK_MODEL };
    } catch (fbErr) {
      const msg = fbErr instanceof Error ? fbErr.message : String(fbErr);
      if (/\b400\b|INVALID_ARGUMENT|not supported/i.test(msg)) {
        throw lastError;
      }
      if (isQuotaOrRateLimitError(fbErr)) {
        const err = new Error(
          `Both ${GEMINI_MODEL} and ${GEMINI_FALLBACK_MODEL} hit HTTP 429 quota/rate limits: ${formatProviderErrorMessage(fbErr)}`
        ) as ProviderHttpError;
        err.status = 429;
        err.providerId = "gemini";
        throw err;
      }
      throw fbErr;
    }
  }
  throw lastError;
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

function makeHttpError(providerId: AiProviderId, status: number, rawBody: string): ProviderHttpError {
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
  const err = new Error(`${PROVIDER_CATALOG[providerId].label} HTTP ${status}: ${String(detail).slice(0, 260)}`) as ProviderHttpError;
  err.status = status;
  err.providerId = providerId;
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
): Promise<any> {
  const url = getOpenAiCompatibleEndpoint(providerId);
  const resp = await fetch(url, {
    method: "POST",
    headers: buildOpenAiCompatHeaders(providerId, apiKey),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw makeHttpError(providerId, resp.status, text);
  }
  return JSON.parse(text);
}

async function callOpenAiCompatChatCompletions(
  providerId: AiProviderId,
  apiKey: string,
  payload: Record<string, any>
): Promise<any> {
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
): Promise<any> {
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
  const text = await resp.text();
  if (!resp.ok) {
    throw makeHttpError("anthropic", resp.status, text);
  }
  return JSON.parse(text);
}

// --- High-Level Unified Operations ---

export async function runProviderStructuredJson<T>(params: {
  label: string;
  systemInstruction: string;
  userPrompt: string;
  geminiSchema: any;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ data: T; providerMeta: ProviderExecutionMeta }> {
  const routing = getAiProviderRoutingConfig();
  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);
  const queue = buildActiveProviderQueue(routing, isProviderConfigured, hasImage);

  const { result, providerMeta } = await runWithProviderFailover(
    queue,
    routing.autoFailover,
    async (candidate) => {
      const apiKey = getProviderApiKey(candidate.id);
      const activeModel = hasImage ? candidate.visionModel : candidate.model;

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
          true
        );

        return {
          result: safeParseProviderJson<T>(resp.text, `${candidate.label} (${params.label})`),
          actualModel,
        };
      }

      if (candidate.id === "anthropic") {
        // Per Anthropic Messages API docs: force a structured tool call for 100% schema-validated JSON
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
          text: `${params.userPrompt}\n\nReturn your complete structured JSON answer by calling the emit_structured_output tool.`,
        });

        const data = await callAnthropicMessages(apiKey, {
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

        const blocks = Array.isArray(data?.content) ? data.content : [];
        const toolBlock = blocks.find((b: any) => b?.type === "tool_use" && b?.input);
        if (toolBlock?.input && typeof toolBlock.input === "object") {
          return { result: toolBlock.input as T, actualModel: data?.model || activeModel };
        }
        const fallbackText = blocks
          .filter((b: any) => b?.type === "text" && typeof b?.text === "string")
          .map((b: any) => b.text)
          .join("\n");
        return {
          result: safeParseProviderJson<T>(fallbackText, `${candidate.label} (${params.label})`),
          actualModel: data?.model || activeModel,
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

      const schemaPromptSuffix = `\n\nRespond ONLY with valid JSON matching this JSON Schema:\n${JSON.stringify(strictSchema)}`;
      const baseMessages = [
        { role: "system", content: `${params.systemInstruction}${schemaPromptSuffix}` },
        { role: "user", content: userContent },
      ];

      // OpenAI and xAI support strict json_schema; Groq & OpenRouter reliably support json_object (or json_schema on OpenAI routes)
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

      let data: any;
      try {
        data = await callOpenAiCompatChatCompletions(candidate.id, apiKey, {
          model: activeModel,
          messages: baseMessages,
          response_format: primaryFormat,
        });
      } catch (err) {
        const status = (err as ProviderHttpError)?.status;
        // Some OpenRouter models reject response_format with 400 -> retry once with plain JSON instruction
        if (status === 400 && (candidate.id === "openrouter" || candidate.id === "groq")) {
          data = await callOpenAiCompatChatCompletions(candidate.id, apiKey, {
            model: activeModel,
            messages: baseMessages,
          });
        } else {
          throw err;
        }
      }

      const rawText = extractOpenAiMessageText(data?.choices?.[0]?.message?.content);
      return {
        result: safeParseProviderJson<T>(rawText, `${candidate.label} (${params.label})`),
        actualModel: data?.model || activeModel,
      };
    }
  );

  return { data: result, providerMeta };
}

export async function runProviderChatWithTools(params: {
  systemInstruction: string;
  userPrompt: string;
  declarations: FunctionDeclaration[];
  allowGoogleSearch?: boolean;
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
      const apiKey = getProviderApiKey(candidate.id);
      const model = candidate.model;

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
            true
          );
          currentGeminiModel = gen.actualModel;
          const resp = gen.resp;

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
          const responseParts: any[] = [];
          for (const call of calls) {
            const safeCallName = call.name || "";
            let toolPayload: Record<string, any>;
            try {
              toolPayload = await params.executeTool(safeCallName, (call.args ?? {}) as Record<string, any>);
            } catch (err) {
              toolPayload = { error: err instanceof Error ? err.message : String(err) };
            }
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: safeCallName,
                response: toolPayload,
              },
            });
          }
          contents.push({ role: "user", parts: responseParts });
        }

        return {
          result: { text: finalText, sources: allSources },
          actualModel: currentGeminiModel,
        };
      }

      if (candidate.id === "anthropic") {
        const anthropicTools = convertDeclarationsToAnthropicTools(params.declarations);
        const messages: any[] = [{ role: "user", content: params.userPrompt }];
        let finalText = "";
        let actualModel = model;

        for (let step = 0; step < 4; step++) {
          const data = await callAnthropicMessages(apiKey, {
            model,
            max_tokens: 4096,
            system: params.systemInstruction,
            tools: anthropicTools.length > 0 ? anthropicTools : undefined,
            messages,
          });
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

      for (let step = 0; step < 4; step++) {
        const data = await callOpenAiCompatChatCompletions(candidate.id, apiKey, {
          model,
          messages,
          tools: openAiTools.length > 0 ? openAiTools : undefined,
          tool_choice: openAiTools.length > 0 ? "auto" : undefined,
        });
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
      };
    }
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
}> {
  const meta = PROVIDER_CATALOG[providerId];
  const routing = getAiProviderRoutingConfig();
  const model = normalizeProviderModel(
    providerId,
    typeof modelOverride === "string" && modelOverride.trim()
      ? modelOverride.trim()
      : routing.modelOverrides[providerId]
  );
  const apiKey = getProviderApiKey(providerId);
  const start = Date.now();

  if (!apiKey) {
    return {
      ok: false,
      providerId,
      label: meta.label,
      model,
      latencyMs: 0,
      detail: `${meta.envVar} is not set in Settings > Secrets.`,
    };
  }

  try {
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
        ok: true,
        providerId,
        label: meta.label,
        model: actualModel,
        latencyMs: Date.now() - start,
        detail: `Connected via ${actualModel} (${(resp.text || "OK").trim().slice(0, 40)})`,
      };
    }

    if (providerId === "anthropic") {
      const data = await callAnthropicMessages(apiKey, {
        model,
        max_tokens: 16,
        messages: [{ role: "user", content: "Reply with OK." }],
      });
      return {
        ok: true,
        providerId,
        label: meta.label,
        model: data?.model || model,
        latencyMs: Date.now() - start,
        detail: `Connected (${data?.model || model})`,
      };
    }

    const data = await callOpenAiCompatChatCompletions(providerId, apiKey, {
      model,
      max_tokens: 16,
      messages: [{ role: "user", content: "Reply with OK." }],
    });
    return {
      ok: true,
      providerId,
      label: meta.label,
      model: data?.model || model,
      latencyMs: Date.now() - start,
      detail: `Connected (${data?.model || model})`,
    };
  } catch (err) {
    const clean = formatProviderErrorMessage(err);
    const detail = isQuotaOrRateLimitError(err)
      ? `${meta.label} (${model}) rate/quota limit: ${clean}${
          providerId === "gemini"
            ? " (Your GEMINI_API_KEY free-tier quota for this model may be exhausted or set to 0 in Google AI Studio — enable billing, try another provider key like GROQ_API_KEY / OPENROUTER_API_KEY, or test gemini-3.1-flash-lite.)"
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
    };
  }
}
