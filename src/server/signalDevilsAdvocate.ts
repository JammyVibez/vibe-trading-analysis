import { ThinkingLevel, Type } from "@google/genai";
import { isProviderConfigured, runProviderStructuredJson } from "./aiProviders.js";
import type { EventBlackoutStatus, ExternalFlowReport } from "./externalFlow.js";
import type { HtfAnchorsReport } from "./htfAnchors.js";
import type { OHLCVBar } from "./marketData.js";
import type { ThreeLevelConfirmationReport } from "./signalConfirmation.js";

export type DevilsAdvocateVerdict = "APPROVE_SELECTIVE" | "WAIT_BETTER_ENTRY" | "SKIP_TRAP";

export interface DevilsAdvocateReview {
  reviewedAt: string;
  source: "ai_model" | "unavailable_fallback";
  providerLabel: string | null;
  verdict: DevilsAdvocateVerdict;
  convictionAfterCritique: number; // 0-100
  bearCaseAgainstSetup: string[]; // 3 concrete reasons it fails
  nearestTrapOrInducement: string;
  whatMustHappenFirst: string;
  stopHuntRisk: "LOW" | "MEDIUM" | "HIGH";
  stopBufferAdvice: string;
  humanTraderNote: string; // authentic 20-year desk trader read
}

const DEVILS_ADVOCATE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    verdict: {
      type: Type.STRING,
      description:
        "Must be one of: APPROVE_SELECTIVE (only if trap risk is low and R:R/flow/HTF align), WAIT_BETTER_ENTRY (good idea but premature or stretched), SKIP_TRAP (weak, crowded, opposing HTF wall, or likely liquidity trap).",
    },
    convictionAfterCritique: {
      type: Type.NUMBER,
      description: "Realistic conviction score from 0 to 100 AFTER trying to break the setup.",
    },
    bearCaseAgainstSetup: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Exactly 3 sharp, specific reasons this trade could lose or trap the trader right now.",
    },
    nearestTrapOrInducement: {
      type: Type.STRING,
      description: "Specific price level or liquidity pool that could sweep or trap early entries.",
    },
    whatMustHappenFirst: {
      type: Type.STRING,
      description: "The exact confirmation trigger to wait for before risking capital.",
    },
    stopHuntRisk: {
      type: Type.STRING,
      description: "Must be one of: LOW, MEDIUM, or HIGH.",
    },
    stopBufferAdvice: {
      type: Type.STRING,
      description: "One crisp sentence about whether the stop sits inside normal wick/sweep noise.",
    },
    humanTraderNote: {
      type: Type.STRING,
      description:
        "2-4 sentences written like a calm, profitable 20-year institutional desk trader speaking directly to another trader. Zero hype, zero generic filler, zero profit promises.",
    },
  },
  required: [
    "verdict",
    "convictionAfterCritique",
    "bearCaseAgainstSetup",
    "nearestTrapOrInducement",
    "whatMustHappenFirst",
    "stopHuntRisk",
    "stopBufferAdvice",
    "humanTraderNote",
  ],
};

function hasAnyAiProvider(): boolean {
  return (["gemini", "openrouter", "groq", "openai", "xai", "anthropic"] as const).some((id) =>
    isProviderConfigured(id)
  );
}

function summarizeRecentBars(bars?: OHLCVBar[]): string {
  if (!bars || bars.length === 0) return "No raw candle slice provided.";
  const slice = bars.slice(-16);
  return slice
    .map((b) => {
      const range = Math.max(0.000001, b.high - b.low);
      const body = Math.abs(b.close - b.open);
      const dir = b.close >= b.open ? "BULL" : "BEAR";
      const upperWickPct = Math.round(((b.high - Math.max(b.open, b.close)) / range) * 100);
      const lowerWickPct = Math.round(((Math.min(b.open, b.close) - b.low) / range) * 100);
      const bodyPct = Math.round((body / range) * 100);
      const dt = new Date(b.time).toISOString().slice(11, 16);
      return `${dt} ${dir} O:${b.open} H:${b.high} L:${b.low} C:${b.close} [body:${bodyPct}% uW:${upperWickPct}% lW:${lowerWickPct}%]`;
    })
    .join("\n");
}

function buildFallbackReview(params: {
  action: "BUY" | "SELL" | "NO TRADE";
  htfAnchors?: HtfAnchorsReport | null;
  externalFlow?: ExternalFlowReport | null;
  eventBlackout?: EventBlackoutStatus | null;
  reason: string;
}): DevilsAdvocateReview {
  const risks: string[] = [];
  if (params.eventBlackout?.blackoutActive) {
    risks.push(params.eventBlackout.reason);
  }
  if (params.htfAnchors?.wallCheck.blockedIntoWall && params.htfAnchors.wallCheck.warning) {
    risks.push(params.htfAnchors.wallCheck.warning);
  }
  if (params.externalFlow?.vetoActive && params.externalFlow.vetoReason) {
    risks.push(params.externalFlow.vetoReason);
  }
  if (risks.length === 0) {
    risks.push("AI provider unavailable — independent skeptical review has not run yet.");
    risks.push("Verify higher-timeframe market structure and spread manually before entering.");
    risks.push("Check whether liquidity was actually swept or if price is still building inducement.");
  }

  const hardFail =
    Boolean(params.eventBlackout?.blackoutActive) ||
    Boolean(params.htfAnchors?.wallCheck.blockedIntoWall) ||
    Boolean(params.externalFlow?.vetoActive);

  return {
    reviewedAt: new Date().toISOString(),
    source: "unavailable_fallback",
    providerLabel: null,
    verdict: hardFail ? "SKIP_TRAP" : "WAIT_BETTER_ENTRY",
    convictionAfterCritique: hardFail ? 22 : 48,
    bearCaseAgainstSetup: risks.slice(0, 3),
    nearestTrapOrInducement: params.htfAnchors?.wallCheck.blockingLevelLabel
      ? `${params.htfAnchors.wallCheck.blockingLevelLabel} (${params.htfAnchors.wallCheck.blockingLevelPrice})`
      : "Nearest un-swept intraday swing / Asian range boundary",
    whatMustHappenFirst: params.eventBlackout?.blackoutActive
      ? "Wait for the high-impact news release to settle and spread to normalize."
      : "Confirm clean displacement away from swept liquidity or click Run AI Critique once a provider is configured.",
    stopHuntRisk: hardFail ? "HIGH" : "MEDIUM",
    stopBufferAdvice: "Keep the stop outside the swept wick plus buffer for normal session spread.",
    humanTraderNote: `No AI critique ran yet (${params.reason}). Hard rule checks show ${
      hardFail ? "a clear blocking risk—stand aside." : "no auto-veto, but verify the raw chart manually before placing."
    }`,
  };
}

function normalizeVerdict(raw: unknown): DevilsAdvocateVerdict {
  const s = String(raw || "").toUpperCase();
  if (s.includes("APPROVE")) return "APPROVE_SELECTIVE";
  if (s.includes("SKIP") || s.includes("TRAP") || s.includes("REJECT")) return "SKIP_TRAP";
  return "WAIT_BETTER_ENTRY";
}

function normalizeRisk(raw: unknown): "LOW" | "MEDIUM" | "HIGH" {
  const s = String(raw || "").toUpperCase();
  if (s === "LOW") return "LOW";
  if (s === "HIGH") return "HIGH";
  return "MEDIUM";
}

/**
 * Runs a real skeptical AI "Devil's Advocate" review ONLY on top-scoring setups
 * (or on-demand when an admin inspects a Signal Vault item).
 */
export async function runDevilsAdvocateReview(params: {
  symbol: string;
  timeframe: string;
  action: "BUY" | "SELL" | "NO TRADE";
  entryZoneText: string;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  riskRewardRatio: number | null;
  threeLevel: ThreeLevelConfirmationReport;
  htfAnchors?: HtfAnchorsReport | null;
  externalFlow?: ExternalFlowReport | null;
  eventBlackout?: EventBlackoutStatus | null;
  calibrationNote?: string | null;
  recentBars?: OHLCVBar[];
  mistakeWarnings?: string[];
}): Promise<DevilsAdvocateReview> {
  if (params.action === "NO TRADE") {
    return buildFallbackReview({
      action: params.action,
      htfAnchors: params.htfAnchors,
      externalFlow: params.externalFlow,
      eventBlackout: params.eventBlackout,
      reason: "Already marked NO TRADE by quantitative gates",
    });
  }

  if (!hasAnyAiProvider()) {
    return buildFallbackReview({
      action: params.action,
      htfAnchors: params.htfAnchors,
      externalFlow: params.externalFlow,
      eventBlackout: params.eventBlackout,
      reason: "No AI provider API key configured",
    });
  }

  const levelsText = params.threeLevel.levels
    .map((l) => `- L${l.levelNumber} (${l.discipline}): ${l.status} · ${l.bias} · ${l.score}/100 — ${l.summary}`)
    .join("\n");

  const userPrompt = `Perform a ruthless, skeptical Devil's Advocate critique of this proposed ${params.action} setup on ${params.symbol} (${params.timeframe}).

PROPOSED TRADE PLAN:
- Direction: ${params.action}
- Entry Zone: ${params.entryZoneText}
- Stop Loss: ${params.stopLoss ?? "—"}
- TP1: ${params.takeProfit1 ?? "—"} | TP2: ${params.takeProfit2 ?? "—"}
- R:R: ${params.riskRewardRatio !== null ? `${params.riskRewardRatio.toFixed(2)}R` : "—"}

3-LEVEL INDEPENDENT CONFIRMATION:
${levelsText}
Combined: ${params.threeLevel.combinedScore}/100 (${params.threeLevel.confirmingCount}/3 confirming, ${params.threeLevel.conflictingCount} conflicting)

HIGHER-TIMEFRAME LIQUIDITY ANCHORS & KILLZONE:
${params.htfAnchors ? params.htfAnchors.summary : "Not supplied"}
Draw on Liquidity: ${params.htfAnchors?.drawOnLiquidity ? `${params.htfAnchors.drawOnLiquidity.label} @ ${params.htfAnchors.drawOnLiquidity.price} (${params.htfAnchors.drawOnLiquidity.distancePct}% away)` : "None clear"}
Wall Check: ${params.htfAnchors?.wallCheck.warning || "Clear path to TP1"}

INDEPENDENT EXTERNAL FLOW (Non-Price Data):
${params.externalFlow ? `${params.externalFlow.alignment}: ${params.externalFlow.summary}` : "Not supplied"}
${params.externalFlow?.cryptoDerivatives ? params.externalFlow.cryptoDerivatives.summary : ""}
${params.externalFlow?.macroBenchmarks?.map((b) => b.momentumNote).join(" | ") || ""}

ECONOMIC CALENDAR BLACKOUT:
${params.eventBlackout ? `${params.eventBlackout.severity}: ${params.eventBlackout.reason}` : "Unknown"}

HISTORICAL OUTCOME CALIBRATION & LESSONS:
${params.calibrationNote || "No statistical penalty active yet."}
${params.mistakeWarnings?.length ? `Past mistake warnings:\n- ${params.mistakeWarnings.join("\n- ")}` : ""}

LAST 16 CANDLES (UTC HH:MM):
${summarizeRecentBars(params.recentBars)}

INSTRUCTIONS:
Try HARD to break this setup first. Be honest—do NOT rubber-stamp it just because indicators aligned. Never invent prices not present in the context above. Remember: skipping mediocre trades is how profitable traders survive.`;

  try {
    const res = await runProviderStructuredJson<{
      verdict: string;
      convictionAfterCritique: number;
      bearCaseAgainstSetup: string[];
      nearestTrapOrInducement: string;
      whatMustHappenFirst: string;
      stopHuntRisk: string;
      stopBufferAdvice: string;
      humanTraderNote: string;
    }>({
      label: `devil-advocate:${params.symbol}`,
      systemInstruction:
        "You are a 20+ year institutional prop desk risk manager and trader acting as a Devil's Advocate. Your job is to protect capital by finding traps, inducements, crowded positioning, opposing HTF walls, and bad timing BEFORE approving any trade. Return strict JSON only. Speak plainly like a real trader—no hype, no buzzword salad, no profit promises.",
      userPrompt,
      geminiSchema: DEVILS_ADVOCATE_SCHEMA,
      thinkingLevel: ThinkingLevel.LOW,
    });

    const data = res.data;
    const verdict = normalizeVerdict(data?.verdict);
    const conviction = Math.max(
      0,
      Math.min(100, Math.round(Number(data?.convictionAfterCritique ?? 50)))
    );
    const bearCases = Array.isArray(data?.bearCaseAgainstSetup)
      ? data.bearCaseAgainstSetup.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 3)
      : [];

    // Hard safety override: never let AI approve past an active news blackout or HTF wall veto
    const forcedSkip =
      Boolean(params.eventBlackout?.blackoutActive) ||
      Boolean(params.htfAnchors?.wallCheck.blockedIntoWall) ||
      Boolean(params.externalFlow?.vetoActive);

    return {
      reviewedAt: new Date().toISOString(),
      source: "ai_model",
      providerLabel: `${res.providerMeta.providerLabel} · ${res.providerMeta.model}`,
      verdict: forcedSkip ? "SKIP_TRAP" : verdict,
      convictionAfterCritique: forcedSkip ? Math.min(conviction, 30) : conviction,
      bearCaseAgainstSetup:
        bearCases.length > 0
          ? bearCases
          : ["Verify fresh liquidity sweep and post-entry follow-through manually."],
      nearestTrapOrInducement: String(
        data?.nearestTrapOrInducement || "Watch opposing session high/low for stop-hunt sweeps."
      ).trim(),
      whatMustHappenFirst: String(
        data?.whatMustHappenFirst || "Wait for clean displacement back in trade direction."
      ).trim(),
      stopHuntRisk: forcedSkip ? "HIGH" : normalizeRisk(data?.stopHuntRisk),
      stopBufferAdvice: String(
        data?.stopBufferAdvice || "Avoid placing stops tightly on obvious equal highs/lows."
      ).trim(),
      humanTraderNote: String(
        data?.humanTraderNote || "Be selective here and wait for confirmation."
      ).trim(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return buildFallbackReview({
      action: params.action,
      htfAnchors: params.htfAnchors,
      externalFlow: params.externalFlow,
      eventBlackout: params.eventBlackout,
      reason: msg.slice(0, 140),
    });
  }
}
