import test from "node:test";
import assert from "node:assert/strict";
import { FunctionDeclaration, Type } from "@google/genai";
import {
  buildActiveProviderQueue,
  classifyProviderError,
  clearProviderRuntimeStateForTests,
  computeExponentialBackoffMs,
  convertDeclarationsToAnthropicTools,
  convertDeclarationsToOpenAiTools,
  convertGeminiSchemaToJsonSchema,
  formatProviderErrorMessage,
  getProviderApiKeys,
  isFailoverWorthyError,
  isModelNotFoundError,
  isQuotaOrRateLimitError,
  listAiProvidersStatus,
  normalizeProviderModel,
  parseDurationToMs,
  parseRateLimitHeaders,
  ProviderHttpError,
  runWithProviderFailover,
  safeParseProviderJson,
  selectOrderedKeysForProvider,
} from "./aiProviders.js";
import {
  decodeAiProviderRoutingCookieValue,
  encodeAiProviderRoutingCookieValue,
  getAiProviderRoutingConfig,
  reconcileAiProviderRouting,
  updateAiProviderRoutingConfig,
} from "./journalStore.js";
import type { AiProviderId, AiProviderRoutingConfig } from "./journalStore.js";

function makeRouting(
  overrides: Partial<AiProviderRoutingConfig> = {}
): AiProviderRoutingConfig {
  return {
    priorityOrder: ["gemini", "openrouter", "groq", "openai", "xai", "anthropic"],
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
    ...overrides,
  };
}

test("convertGeminiSchemaToJsonSchema converts strict OpenAI schema with additionalProperties: false and all keys required", () => {
  const geminiSchema = {
    type: Type.OBJECT,
    properties: {
      symbol: { type: Type.STRING, description: "Ticker symbol" },
      levels: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            price: { type: Type.NUMBER },
            label: { type: Type.STRING },
          },
          required: ["price"],
        },
      },
      timeframe: { type: Type.STRING },
    },
    required: ["symbol"],
  };

  const strict = convertGeminiSchemaToJsonSchema(geminiSchema, true);
  assert.equal(strict.type, "object");
  assert.equal(strict.additionalProperties, false);
  assert.deepEqual(strict.required, ["symbol", "levels", "timeframe"]);
  assert.equal(strict.properties.levels.type, "array");
  assert.equal(strict.properties.levels.items.additionalProperties, false);
  assert.deepEqual(strict.properties.levels.items.required, ["price", "label"]);

  const nonStrict = convertGeminiSchemaToJsonSchema(geminiSchema, false);
  assert.equal(nonStrict.additionalProperties, undefined);
  assert.deepEqual(nonStrict.required, ["symbol"]);
  assert.deepEqual(nonStrict.properties.levels.items.required, ["price"]);
});

test("convertDeclarationsToOpenAiTools and convertDeclarationsToAnthropicTools match official tool specs", () => {
  const decls: FunctionDeclaration[] = [
    {
      name: "record_wallet_trade",
      description: "Update wallet PnL from reported result",
      parameters: {
        type: Type.OBJECT,
        properties: {
          symbol: { type: Type.STRING },
          pnlUsd: { type: Type.NUMBER },
        },
        required: ["symbol", "pnlUsd"],
      },
    },
  ];

  const openAiTools = convertDeclarationsToOpenAiTools(decls);
  assert.equal(openAiTools.length, 1);
  assert.equal(openAiTools[0].type, "function");
  assert.equal(openAiTools[0].function.name, "record_wallet_trade");
  assert.equal(openAiTools[0].function.parameters.type, "object");
  assert.deepEqual(openAiTools[0].function.parameters.required, ["symbol", "pnlUsd"]);

  const anthropicTools = convertDeclarationsToAnthropicTools(decls);
  assert.equal(anthropicTools.length, 1);
  assert.equal(anthropicTools[0].name, "record_wallet_trade");
  assert.equal(anthropicTools[0].input_schema.type, "object");
  assert.deepEqual(anthropicTools[0].input_schema.required, ["symbol", "pnlUsd"]);
});

test("isFailoverWorthyError detects quota, credits, auth, and transient server errors, while skipping client input errors", () => {
  const err429: ProviderHttpError = Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 });
  const err402: ProviderHttpError = Object.assign(new Error("Insufficient credits"), { status: 402 });
  const err503: ProviderHttpError = Object.assign(new Error("Model experiencing high demand"), { status: 503 });
  const err401: ProviderHttpError = Object.assign(new Error("Invalid API key"), { status: 401 });
  const errTimeout = new Error("Request aborted due to ETIMEDOUT");
  const errValidation = new Error("Invalid chart symbol provided by user.");

  assert.equal(isFailoverWorthyError(err429), true);
  assert.equal(isFailoverWorthyError(err402), true);
  assert.equal(isFailoverWorthyError(err503), true);
  assert.equal(isFailoverWorthyError(err401), true);
  assert.equal(isFailoverWorthyError(errTimeout), true);
  assert.equal(isFailoverWorthyError(errValidation), false);
});

test("buildActiveProviderQueue respects priority order, enabled toggles, and Groq/OpenRouter vision routing", () => {
  const routing = makeRouting({
    priorityOrder: ["groq", "openrouter", "gemini", "openai", "xai", "anthropic"],
    enabledProviders: {
      gemini: false,
      openrouter: true,
      groq: true,
      openai: true,
      xai: false,
      anthropic: true,
    },
    modelOverrides: {
      openrouter: "openrouter/free",
    },
  });

  const configured = new Set<AiProviderId>(["gemini", "groq", "openrouter", "openai"]);
  const textQueue = buildActiveProviderQueue(routing, (id) => configured.has(id), false);
  assert.deepEqual(
    textQueue.map((c) => c.id),
    ["groq", "openrouter", "openai"]
  );
  assert.equal(textQueue[0].model, "openai/gpt-oss-120b");
  assert.equal(textQueue[0].visionModel, "meta-llama/llama-4-scout-17b-16e-instruct");
  assert.equal(textQueue[1].model, "openrouter/free");
  assert.equal(textQueue[1].visionModel, "openai/gpt-4o");

  assert.throws(
    () => buildActiveProviderQueue(routing, () => false, false),
    /No enabled AI provider has a configured API key/
  );
});

test("runWithProviderFailover switches from exhausted #1 provider to #2 when autoFailover is enabled, and stops when disabled", async () => {
  clearProviderRuntimeStateForTests();
  const routing = makeRouting({
    priorityOrder: ["gemini", "groq", "openai", "openrouter", "xai", "anthropic"],
  });
  const queue = buildActiveProviderQueue(
    routing,
    (id) => id === "gemini" || id === "groq" || id === "openai",
    false
  );

  const triedAuto: string[] = [];
  const res = await runWithProviderFailover(
    queue,
    true,
    async (candidate) => {
      triedAuto.push(candidate.id);
      if (candidate.id === "gemini") {
        throw Object.assign(new Error("429 RESOURCE_EXHAUSTED quota exceeded"), { status: 429 });
      }
      return { result: { ok: true }, actualModel: candidate.model };
    },
    { sleepFn: async () => {} }
  );

  assert.deepEqual(triedAuto, ["gemini", "groq"]);
  assert.equal(res.providerMeta.providerId, "groq");
  assert.equal(res.providerMeta.failoverNotes?.length, 1);
  assert.match(
    res.providerMeta.failoverNotes![0],
    /Google Gemini \(gemini-4-hydrogen\) failed \(.*429.*\) -> switched to Groq/
  );

  // Clear cooldown so strict single-provider test actually exercises strict rejection on primary
  clearProviderRuntimeStateForTests();
  const triedStrict: string[] = [];
  await assert.rejects(
    () =>
      runWithProviderFailover(
        queue,
        false,
        async (candidate) => {
          triedStrict.push(candidate.id);
          throw Object.assign(new Error("429 RESOURCE_EXHAUSTED quota exceeded"), { status: 429 });
        },
        { sleepFn: async () => {}, maxTransientRetries: 0 }
      ),
    /\[Google Gemini · gemini-4-hydrogen\].*RESOURCE_EXHAUSTED/
  );
  assert.deepEqual(triedStrict, ["gemini"]);
  clearProviderRuntimeStateForTests();
});

test("safeParseProviderJson strips markdown fences and parses embedded JSON cleanly", () => {
  const fenced = "```json\n{\"bias\":\"bullish\",\"score\":82}\n```";
  const parsed1 = safeParseProviderJson<{ bias: string; score: number }>(fenced, "OpenRouter");
  assert.deepEqual(parsed1, { bias: "bullish", score: 82 });

  const noisy = "Here is the analysis:\n{\"bias\":\"neutral\"}\nLet me know if you need more.";
  const parsed2 = safeParseProviderJson<{ bias: string }>(noisy, "Groq");
  assert.deepEqual(parsed2, { bias: "neutral" });
});

test("normalizeProviderModel migrates deprecated Groq model overrides and detects 404 model-not-found errors", () => {
  assert.equal(normalizeProviderModel("groq", "llama-3.3-70b-versatile"), "openai/gpt-oss-120b");
  assert.equal(normalizeProviderModel("groq", "llama-3.1-8b-instant"), "openai/gpt-oss-20b");
  assert.equal(normalizeProviderModel("groq", ""), "openai/gpt-oss-120b");

  const err404: ProviderHttpError = Object.assign(
    new Error("Groq HTTP 404: The model `llama-3.3-70b-versatile` does not exist or you do not have access to it."),
    { status: 404, providerId: "groq" as const }
  );
  assert.equal(isModelNotFoundError(err404), true);
  assert.equal(isFailoverWorthyError(err404), true);

  const raw429 = new Error(
    'error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","status":"RESOURCE_EXHAUSTED"}'
  );
  assert.equal(isQuotaOrRateLimitError(raw429), true);
  assert.match(formatProviderErrorMessage(raw429), /^HTTP 429: You exceeded your current quota/);
});

test("reconcileAiProviderRouting and signed routing cookies persist priority and model overrides by timestamp", () => {
  const prev = getAiProviderRoutingConfig();
  const baseTs = new Date(Date.now() - 10_000).toISOString();
  const newerTs = new Date(Date.now() - 2_000).toISOString();
  const futureTs = new Date(Date.now() + 3_600_000).toISOString();

  const appliedBase = reconcileAiProviderRouting({
    priorityOrder: ["gemini", "openrouter", "groq", "openai", "xai", "anthropic"],
    modelOverrides: { gemini: "gemini-4-hydrogen" },
    autoFailover: true,
    updatedAt: baseTs,
  });
  const appliedNewer = reconcileAiProviderRouting({
    priorityOrder: ["groq", "gemini", "openrouter", "openai", "xai", "anthropic"],
    modelOverrides: { gemini: "gemini-3.1-flash-lite", groq: "openai/gpt-oss-120b" },
    autoFailover: true,
    updatedAt: newerTs,
  });
  assert.equal(appliedNewer, true);
  const current = getAiProviderRoutingConfig();
  assert.equal(current.priorityOrder[0], "groq");
  assert.equal(current.modelOverrides.gemini, "gemini-3.1-flash-lite");

  assert.equal(
    reconcileAiProviderRouting({
      priorityOrder: ["openai"],
      updatedAt: baseTs,
    }),
    false
  );
  assert.equal(
    reconcileAiProviderRouting({
      priorityOrder: ["openai"],
      updatedAt: futureTs,
    }),
    false
  );

  const cookieVal = encodeAiProviderRoutingCookieValue(current);
  const decoded = decodeAiProviderRoutingCookieValue(cookieVal) as AiProviderRoutingConfig | null;
  assert.ok(decoded);
  assert.equal(decoded!.priorityOrder[0], "groq");
  assert.equal(decoded!.modelOverrides.gemini, "gemini-3.1-flash-lite");
  assert.equal(decodeAiProviderRoutingCookieValue(`${cookieVal}tampered`), null);

  if (appliedBase || prev.updatedAt) {
    updateAiProviderRoutingConfig({
      priorityOrder: prev.priorityOrder,
      enabledProviders: prev.enabledProviders,
      modelOverrides: {
        gemini: prev.modelOverrides.gemini ?? "",
        openrouter: prev.modelOverrides.openrouter ?? "",
        groq: prev.modelOverrides.groq ?? "",
        openai: prev.modelOverrides.openai ?? "",
        xai: prev.modelOverrides.xai ?? "",
        anthropic: prev.modelOverrides.anthropic ?? "",
      },
      autoFailover: prev.autoFailover,
    });
  }
});

test("parseDurationToMs and parseRateLimitHeaders parse Groq, OpenAI, and Anthropic rate-limit headers accurately", () => {
  const now = 1_700_000_000_000;
  assert.equal(parseDurationToMs("1m30s", now), 90_000);
  assert.equal(parseDurationToMs("250ms", now), 250);
  assert.equal(parseDurationToMs("12.5", now), 12_500);

  const groqParsed = parseRateLimitHeaders(
    {
      "x-ratelimit-limit-requests": "30",
      "x-ratelimit-remaining-requests": "28",
      "x-ratelimit-reset-requests": "4s",
      "x-ratelimit-limit-tokens": "8000",
      "x-ratelimit-remaining-tokens": "500",
      "x-ratelimit-reset-tokens": "1m15s",
      "retry-after": "15",
    },
    now
  );
  assert.ok(groqParsed);
  assert.equal(groqParsed!.limitRequests, 30);
  assert.equal(groqParsed!.remainingRequests, 28);
  assert.equal(groqParsed!.limitTokens, 8000);
  assert.equal(groqParsed!.remainingTokens, 500);
  assert.equal(groqParsed!.retryAfterMs, 15_000);
  assert.equal(groqParsed!.resetAtMs, now + 75_000);

  const anthropicParsed = parseRateLimitHeaders(
    {
      "anthropic-ratelimit-requests-limit": "50",
      "anthropic-ratelimit-requests-remaining": "0",
      "anthropic-ratelimit-tokens-limit": "40000",
      "anthropic-ratelimit-tokens-remaining": "12000",
    },
    now
  );
  assert.ok(anthropicParsed);
  assert.equal(anthropicParsed!.limitRequests, 50);
  assert.equal(anthropicParsed!.remainingRequests, 0);
  assert.equal(anthropicParsed!.remainingTokens, 12000);
});

test("classifyProviderError distinguishes TPM, RPM, daily/zero quota, transient 503, and computes bounded exponential backoff", () => {
  const tpmErr = Object.assign(
    new Error("Rate limit reached for model on tokens per minute (TPM): Limit 8000, Used 7900. Please try again in 14.5s."),
    { status: 429 }
  );
  const tpmCls = classifyProviderError(tpmErr);
  assert.equal(tpmCls.kind, "tpm_limit");
  assert.equal(tpmCls.isRateLimit, true);
  assert.equal(tpmCls.retryAfterMs, 14_500);

  const dailyErr = Object.assign(
    new Error('{"code":429,"message":"You exceeded your current quota, limit: 0, please check your plan and billing details."}'),
    { status: 429 }
  );
  const dailyCls = classifyProviderError(dailyErr);
  assert.equal(dailyCls.kind, "daily_or_zero_quota");
  assert.equal(dailyCls.isTransientRetryable, false);

  const server503 = Object.assign(new Error("HTTP 503 UNAVAILABLE overloaded"), { status: 503 });
  const srvCls = classifyProviderError(server503);
  assert.equal(srvCls.kind, "transient_server");
  assert.equal(srvCls.isTransientRetryable, true);

  const b0 = computeExponentialBackoffMs(0, { baseMs: 400, maxMs: 3000, rng: () => 0.5 });
  const b1 = computeExponentialBackoffMs(1, { baseMs: 400, maxMs: 3000, rng: () => 0.5 });
  const b2 = computeExponentialBackoffMs(2, { baseMs: 400, maxMs: 3000, rng: () => 0.5 });
  assert.equal(b0, 400);
  assert.equal(b1, 800);
  assert.equal(b2, 1600);
});

test("getProviderApiKeys and selectOrderedKeysForProvider parse multi-keys and distribute round-robin", () => {
  clearProviderRuntimeStateForTests();
  const fakeEnv = {
    GEMINI_API_KEY: "gem_k1, gem_k2",
    GEMINI_API_KEYS: "gem_k2\ngem_k3",
    GEMINI_API_KEY_4: "gem_k4",
  };
  const keys = getProviderApiKeys("gemini", fakeEnv);
  assert.deepEqual(keys, ["gem_k1", "gem_k2", "gem_k3", "gem_k4"]);

  const firstOrder = selectOrderedKeysForProvider("gemini", 1_000_000, fakeEnv);
  const secondOrder = selectOrderedKeysForProvider("gemini", 1_000_001, fakeEnv);
  assert.equal(firstOrder.length, 4);
  assert.equal(firstOrder[0].apiKey, "gem_k1");
  assert.equal(secondOrder[0].apiKey, "gem_k2");
  clearProviderRuntimeStateForTests();
});

test("runWithProviderFailover retries transient 503 with exponential backoff, skips cooled-down providers, and reports clear all-unavailable error", async () => {
  clearProviderRuntimeStateForTests();
  const routing = makeRouting({
    priorityOrder: ["gemini", "groq", "openrouter", "openai", "xai", "anthropic"],
  });
  const queue = buildActiveProviderQueue(
    routing,
    (id) => id === "gemini" || id === "groq",
    false
  );

  // 1. Transient 503 on Gemini retries with exponential backoff and succeeds without failing over
  const delays: number[] = [];
  let geminiAttempts = 0;
  const retryRes = await runWithProviderFailover(
    queue,
    true,
    async (candidate) => {
      assert.equal(candidate.id, "gemini");
      geminiAttempts += 1;
      if (geminiAttempts === 1) {
        throw Object.assign(new Error("HTTP 503 overloaded"), { status: 503 });
      }
      return { result: { ok: true }, actualModel: candidate.model };
    },
    {
      sleepFn: async (ms) => {
        delays.push(ms);
      },
      backoffBaseMs: 200,
      backoffMaxMs: 1000,
      maxTransientRetries: 2,
    }
  );
  assert.equal(geminiAttempts, 2);
  assert.equal(delays.length, 1);
  assert.equal(retryRes.providerMeta.providerId, "gemini");

  // 2. When Gemini hits TPM 429, it switches to Groq AND subsequent calls skip Gemini while on cooldown
  const callLog1: string[] = [];
  await runWithProviderFailover(
    queue,
    true,
    async (candidate) => {
      callLog1.push(candidate.id);
      if (candidate.id === "gemini") {
        throw Object.assign(new Error("429 tokens per minute (TPM) exceeded. Retry in 25s"), { status: 429 });
      }
      return { result: { ok: true }, actualModel: candidate.model };
    },
    { sleepFn: async () => {} }
  );
  assert.deepEqual(callLog1, ["gemini", "groq"]);

  // Second request avoids repeatedly hitting rate-limited Gemini
  const callLog2: string[] = [];
  const res2 = await runWithProviderFailover(
    queue,
    true,
    async (candidate) => {
      callLog2.push(candidate.id);
      return { result: { ok: true }, actualModel: candidate.model };
    },
    { sleepFn: async () => {} }
  );
  assert.deepEqual(callLog2, ["groq"]);
  assert.match(res2.providerMeta.failoverNotes?.[0] || "", /Google Gemini.*skipped \(on cooldown/);

  // 3. When Groq also hits 429, all providers are in cooldown -> clear aggregated error returned without hammering endpoints
  await assert.rejects(
    () =>
      runWithProviderFailover(
        queue,
        true,
        async () => {
          throw Object.assign(new Error("429 RPM limit reached. Retry in 15s"), { status: 429 });
        },
        { sleepFn: async () => {} }
      ),
    /All enabled AI providers are currently unavailable: Google Gemini.*on cooldown.*; Groq.*RPM request rate limit/
  );

  // Verify status snapshot reflects cooldown metadata safely
  const status = listAiProvidersStatus(routing);
  const gemStatus = status.providers.find((p) => p.id === "gemini");
  assert.ok(gemStatus);
  assert.equal(typeof gemStatus!.keyCount, "number");
  assert.ok(gemStatus!.tokenUsage);
  clearProviderRuntimeStateForTests();
});

