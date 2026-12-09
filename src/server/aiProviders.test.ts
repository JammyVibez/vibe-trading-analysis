import test from "node:test";
import assert from "node:assert/strict";
import { FunctionDeclaration, Type } from "@google/genai";
import {
  buildActiveProviderQueue,
  convertDeclarationsToAnthropicTools,
  convertDeclarationsToOpenAiTools,
  convertGeminiSchemaToJsonSchema,
  formatProviderErrorMessage,
  isFailoverWorthyError,
  isModelNotFoundError,
  isQuotaOrRateLimitError,
  normalizeProviderModel,
  ProviderHttpError,
  runWithProviderFailover,
  safeParseProviderJson,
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
  const routing = makeRouting({
    priorityOrder: ["gemini", "groq", "openai", "openrouter", "xai", "anthropic"],
  });
  const queue = buildActiveProviderQueue(
    routing,
    (id) => id === "gemini" || id === "groq" || id === "openai",
    false
  );

  const triedAuto: string[] = [];
  const res = await runWithProviderFailover(queue, true, async (candidate) => {
    triedAuto.push(candidate.id);
    if (candidate.id === "gemini") {
      throw Object.assign(new Error("429 RESOURCE_EXHAUSTED quota exceeded"), { status: 429 });
    }
    return { result: { ok: true }, actualModel: candidate.model };
  });

  assert.deepEqual(triedAuto, ["gemini", "groq"]);
  assert.equal(res.providerMeta.providerId, "groq");
  assert.equal(res.providerMeta.failoverNotes?.length, 1);
  assert.match(
    res.providerMeta.failoverNotes![0],
    /Google Gemini \(gemini-4-hydrogen\) failed \(quota\/rate limit \(429\)\) -> switched to Groq/
  );

  const triedStrict: string[] = [];
  await assert.rejects(
    () =>
      runWithProviderFailover(queue, false, async (candidate) => {
        triedStrict.push(candidate.id);
        throw Object.assign(new Error("429 RESOURCE_EXHAUSTED quota exceeded"), { status: 429 });
      }),
    /\[Google Gemini · gemini-4-hydrogen\].*RESOURCE_EXHAUSTED/
  );
  assert.deepEqual(triedStrict, ["gemini"]);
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

  // Apply an older baseline update
  const appliedBase = reconcileAiProviderRouting({
    priorityOrder: ["gemini", "openrouter", "groq", "openai", "xai", "anthropic"],
    modelOverrides: { gemini: "gemini-4-hydrogen" },
    autoFailover: true,
    updatedAt: baseTs,
  });
  // Apply newer update moving groq first and gemini to gemini-3.1-flash-lite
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

  // Reject stale timestamp and future spoofed timestamp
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

  // Verify signed cookie round-trip
  const cookieVal = encodeAiProviderRoutingCookieValue(current);
  const decoded = decodeAiProviderRoutingCookieValue(cookieVal) as AiProviderRoutingConfig | null;
  assert.ok(decoded);
  assert.equal(decoded!.priorityOrder[0], "groq");
  assert.equal(decoded!.modelOverrides.gemini, "gemini-3.1-flash-lite");
  assert.equal(decodeAiProviderRoutingCookieValue(`${cookieVal}tampered`), null);

  // Restore original config snapshot cleanly
  if (appliedBase || prev.updatedAt) {
    updateAiProviderRoutingConfig({
      priorityOrder: prev.priorityOrder,
      enabledProviders: prev.enabledProviders,
      modelOverrides: prev.modelOverrides,
      autoFailover: prev.autoFailover,
    });
  }
});
