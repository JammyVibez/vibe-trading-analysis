import { Type } from "@google/genai";
import { isProviderConfigured, runProviderStructuredJson } from "./aiProviders.js";
import {
  addMemory,
  JournalEntry,
  MemoryCategory,
  runWithUserContext,
  TradingMemory,
} from "./journalStore.js";
import type { PublishedSignalRecord } from "./rbac.js";

export function classifyMistakeTag(ctx: {
  aligned?: boolean;
  reasons?: string[];
  note?: string;
  outcome?: string;
}): string {
  const combined = `${(ctx.reasons || []).join(" ")} ${ctx.note || ""}`.toLowerCase();
  if (/(news|cpi|nfp|fomc|powell|rate decision|catalyst|high-impact)/.test(combined)) {
    return "news_volatility_trap";
  }
  if (/(htf|higher timeframe|against.*trend|counter-trend|daily bias|weekly bias)/.test(combined)) {
    return "against_htf_bias";
  }
  if (/(overextend|stretch|chasing|late entry|rsi >|rsi <)/.test(combined)) {
    return "chasing_overextended";
  }
  if (/(choch|bos|mss|structure flip|invalidat|broke.*low|broke.*high)/.test(combined)) {
    return "invalidated_structure_flip";
  }
  if (/(sweep|inducement|liquidity|stop hunt|wicked)/.test(combined)) {
    return "weak_liquidity_sweep";
  }
  if (/(stop loss|tight sl|sl too tight|spread)/.test(combined)) {
    return "poor_stop_placement";
  }
  if (ctx.aligned === false || /(visual.*quant|conflict|disagree)/.test(combined)) {
    return "visual_quant_conflict";
  }
  if (ctx.outcome === "CLOSED" || /(early close|close position|deviat)/.test(combined)) {
    return "early_exit_deviation";
  }
  return "auto_sl_hit";
}

export function formatMistakeGuardrailsForPrompt(
  memories: TradingMemory[],
  symbol?: string
): string {
  if (!memories || memories.length === 0) return "";
  const symNorm = (symbol || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

  const mistakes = memories
    .filter((m) => m.category === "mistake_lesson")
    .filter((m) => {
      if (!symNorm) return true;
      const mSym = m.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
      return mSym === symNorm || mSym === "GLOBAL";
    })
    .sort((a, b) => {
      const aExact = symNorm && a.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") === symNorm ? 1 : 0;
      const bExact = symNorm && b.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") === symNorm ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      if (a.importance !== b.importance) return b.importance - a.importance;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 6);

  const winnersAndRules = memories
    .filter((m) => m.category === "winning_pattern" || m.category === "user_preference")
    .filter((m) => {
      if (!symNorm) return true;
      const mSym = m.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
      return mSym === symNorm || mSym === "GLOBAL";
    })
    .sort((a, b) => b.importance - a.importance || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);

  const lines: string[] = [];
  if (mistakes.length > 0) {
    lines.push(
      `MANDATORY PAST MISTAKE GUARDRAILS (${mistakes.length} — NEVER REPEAT THESE ERRORS):`
    );
    for (const m of mistakes) {
      lines.push(
        `- [${m.symbol} ${m.timeframe}${m.mistakeTag ? ` | #${m.mistakeTag}` : ""}] ${m.title}: ${m.lesson}`
      );
    }
  }
  if (winnersAndRules.length > 0) {
    lines.push(`PROVEN RULES & WINNING PATTERNS (${winnersAndRules.length}):`);
    for (const r of winnersAndRules) {
      lines.push(`- [${r.symbol} ${r.timeframe}] ${r.title}: ${r.lesson}`);
    }
  }

  return lines.join("\n");
}

export function findMatchingMistakeWarnings(
  memories: TradingMemory[],
  context: {
    symbol: string;
    direction: "Bullish" | "Bearish" | "Neutral";
    htfBias?: string;
    overextended?: boolean;
    aligned?: boolean;
  }
): string[] {
  if (!memories || memories.length === 0 || context.direction === "Neutral") return [];
  const symNorm = context.symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const mistakes = memories.filter((m) => m.category === "mistake_lesson");
  if (mistakes.length === 0) return [];

  const warnings: string[] = [];
  const hasTag = (tag: string) =>
    mistakes.some(
      (m) =>
        m.mistakeTag === tag &&
        (m.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") === symNorm ||
          m.symbol.toUpperCase() === "GLOBAL")
    );

  if (
    context.htfBias &&
    context.htfBias !== "Neutral" &&
    context.htfBias !== context.direction &&
    hasTag("against_htf_bias")
  ) {
    warnings.push(
      `Past Mistake Guardrail (#against_htf_bias): Previously failed when trading ${context.direction} against ${context.htfBias} HTF bias.`
    );
  }
  if (context.aligned === false && hasTag("visual_quant_conflict")) {
    warnings.push(
      "Past Mistake Guardrail (#visual_quant_conflict): Previously lost when visual chart bias conflicted with live quantitative confluence."
    );
  }
  if (context.overextended && hasTag("chasing_overextended")) {
    warnings.push(
      "Past Mistake Guardrail (#chasing_overextended): Previously lost by chasing stretched price away from EMA/equilibrium."
    );
  }

  // Also attach most recent critical symbol-specific lesson if not covered above
  const latestSymbolMistake = mistakes.find(
    (m) => m.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") === symNorm && m.importance >= 4
  );
  if (latestSymbolMistake && warnings.length < 2) {
    warnings.push(
      `Learned ${latestSymbolMistake.symbol} Guardrail: ${latestSymbolMistake.lesson.slice(0, 180)}`
    );
  }

  return warnings.slice(0, 3);
}

export async function learnFromClosedSignalOutcome(params: {
  signal: PublishedSignalRecord;
  outcomeStatus: PublishedSignalRecord["outcomeStatus"];
  adminUserId: string;
  closeReason?: string;
  livePrice?: number | null;
}): Promise<TradingMemory | null> {
  const { signal, outcomeStatus, adminUserId, closeReason, livePrice } = params;
  if (outcomeStatus === "ACTIVE") return null;

  const isWin = outcomeStatus === "TP_HIT";
  const isMistake =
    outcomeStatus === "SL_HIT" ||
    outcomeStatus === "INVALIDATED" ||
    (outcomeStatus === "CLOSED" && Boolean(closeReason && !/tp|profit|target|win/i.test(closeReason)));

  if (!isWin && !isMistake) {
    return null;
  }

  const category: MemoryCategory = isMistake ? "mistake_lesson" : "winning_pattern";
  const tag = isMistake
    ? classifyMistakeTag({
        reasons: signal.ictSmcEvidence,
        note: `${closeReason || ""} ${signal.marketContext} ${signal.invalidationLevel}`,
        outcome: outcomeStatus,
      })
    : undefined;

  const priceSuffix =
    typeof livePrice === "number" && Number.isFinite(livePrice) ? ` @ ${livePrice}` : "";
  const deterministicTitle = isMistake
    ? `${signal.symbol} ${signal.timeframe.toUpperCase()} ${signal.direction} ${outcomeStatus.replace(/_/g, " ")} Guardrail`
    : `${signal.symbol} ${signal.timeframe.toUpperCase()} ${signal.direction} TP Hit Pattern`;

  const deterministicLesson = isMistake
    ? `${signal.direction} signal on ${signal.symbol} (${signal.timeframe.toUpperCase()}, Entry ${signal.entryZone}, SL ${signal.stopLoss}, Invalidation ${signal.invalidationLevel}) ended as ${outcomeStatus}${priceSuffix}. ${
        closeReason
          ? `Deviation/Exit Reason: ${closeReason}. `
          : "Price invalidated the thesis before target. "
      }Rule for future setups: Wait for confirmed HTF + BOS/CHOCH alignment and respect invalidation (${signal.invalidationLevel}) before entering.`
    : `${signal.direction} signal on ${signal.symbol} (${signal.timeframe.toUpperCase()}, Entry ${signal.entryZone}, TP1 ${signal.takeProfit1}) hit target${priceSuffix}. Evidence: ${
        signal.ictSmcEvidence.slice(0, 3).join(", ") || signal.previewSummary
      }.`;

  const hasAnyProvider = (
    ["gemini", "openrouter", "groq", "openai", "xai", "anthropic"] as const
  ).some((id) => isProviderConfigured(id));

  let title = deterministicTitle;
  let lesson = deterministicLesson;
  let mistakeTag = tag;
  let importance = isMistake ? 5 : 4;

  if (hasAnyProvider) {
    try {
      const { data: parsed } = await runProviderStructuredJson<{
        title: string;
        lesson: string;
        mistakeTag?: string;
        importance: number;
      }>({
        label: "Signal Post-Mortem Mistake Learner",
        systemInstruction:
          "You convert closed live trading signals into sharp, concrete trading rules so the AI never repeats losing mistakes and reinforces winning setups.",
        userPrompt: `Analyze this closed DPX signal and output 1 actionable learning rule:\n${JSON.stringify({
          symbol: signal.symbol,
          timeframe: signal.timeframe,
          direction: signal.direction,
          entryZone: signal.entryZone,
          stopLoss: signal.stopLoss,
          takeProfit1: signal.takeProfit1,
          invalidationLevel: signal.invalidationLevel,
          outcomeStatus,
          livePrice: livePrice ?? null,
          closeReason: closeReason || null,
          marketContext: signal.marketContext,
          ictSmcEvidence: signal.ictSmcEvidence,
        })}\nIf it failed/invalidated/stopped out, explain WHY it deviated and state an explicit 'Do NOT enter when...' guardrail. Keep lesson under 320 chars.`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            lesson: { type: Type.STRING },
            mistakeTag: { type: Type.STRING },
            importance: { type: Type.NUMBER },
          },
          required: ["title", "lesson", "importance"],
        },
      });
      if (parsed?.title?.trim()) title = parsed.title.trim().slice(0, 120);
      if (parsed?.lesson?.trim()) lesson = parsed.lesson.trim().slice(0, 500);
      if (isMistake && parsed?.mistakeTag?.trim()) {
        mistakeTag = parsed.mistakeTag.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
      }
      if (Number.isFinite(Number(parsed?.importance))) {
        importance = Math.min(5, Math.max(1, Math.round(Number(parsed.importance))));
      }
    } catch {
      // fallback to deterministic lesson cleanly
    }
  }

  return runWithUserContext(adminUserId, () =>
    addMemory({
      category,
      symbol: signal.symbol,
      timeframe: signal.timeframe,
      title,
      lesson,
      mistakeTag,
      sourceType: "journal_review",
      sourceRefId: `sig_learn:${signal.id}:${outcomeStatus}`,
      importance,
    })
  );
}

export async function learnFromClosedJournalTrade(params: {
  entry: JournalEntry;
  closeReason?: string;
  livePrice?: number | null;
}): Promise<TradingMemory | null> {
  const { entry, closeReason, livePrice } = params;
  if (entry.outcome === "OPEN") return null;

  const isLoss =
    entry.outcome === "LOST" ||
    (entry.outcome === "BREAKEVEN" && Boolean(closeReason)) ||
    (entry.outcome === "EXPIRED" && Boolean(closeReason));
  const isWin = entry.outcome === "WON" || entry.outcome === "SAVED_BY_WAIT";
  const category: MemoryCategory = isLoss
    ? "mistake_lesson"
    : isWin
      ? "winning_pattern"
      : "market_insight";

  const tag = isLoss
    ? classifyMistakeTag({
        aligned: entry.aligned,
        note: `${closeReason || ""} ${entry.notes || ""}`,
        outcome: entry.outcome,
      })
    : undefined;

  const priceSuffix =
    typeof livePrice === "number" && Number.isFinite(livePrice) ? ` @ ${livePrice}` : "";

  const deterministicTitle = isLoss
    ? `${entry.symbol} ${entry.timeframe.toUpperCase()} Loss Post-Mortem (${entry.pnlPct}%)`
    : entry.outcome === "SAVED_BY_WAIT"
      ? `${entry.symbol} ${entry.timeframe.toUpperCase()} Saved By Wait`
      : `${entry.symbol} ${entry.timeframe.toUpperCase()} ${entry.outcome} (${entry.pnlPct >= 0 ? "+" : ""}${entry.pnlPct}%)`;

  const deterministicLesson = isLoss
    ? `${entry.action} setup on ${entry.symbol} (${entry.timeframe}, Entry ${entry.entryZone}, SL ${entry.stopLoss}) closed as ${entry.outcome}${priceSuffix} (${entry.pnlPct}%). Visual=${entry.visualBias}, Quant=${entry.quantBias}, Aligned=${entry.aligned}. ${
        closeReason ? `Deviation: ${closeReason}. ` : ""
      }${!entry.aligned ? "Guardrail: Never enter when visual bias conflicts with quantitative structure. " : ""}${
        entry.notes ? `Notes: ${entry.notes}` : "Wait for stronger BOS/CHOCH + HTF confirmation."
      }`.trim()
    : `${entry.action} setup on ${entry.symbol} (${entry.timeframe}) finished ${entry.outcome} (${entry.pnlPct >= 0 ? "+" : ""}${entry.pnlPct}%). Visual=${entry.visualBias}, Quant=${entry.quantBias}, Aligned=${entry.aligned}. ${entry.notes || ""}`.trim();

  const hasAnyProvider = (
    ["gemini", "openrouter", "groq", "openai", "xai", "anthropic"] as const
  ).some((id) => isProviderConfigured(id));

  let title = deterministicTitle;
  let lesson = deterministicLesson;
  let mistakeTag = tag;
  let importance = isLoss ? 5 : 4;

  if (hasAnyProvider) {
    try {
      const { data: parsed } = await runProviderStructuredJson<{
        title: string;
        lesson: string;
        mistakeTag?: string;
        importance: number;
      }>({
        label: "Journal Post-Mortem Mistake Learner",
        systemInstruction:
          "Summarize closed paper/live trades into crisp, memorable trading mistake guardrails or winning habits.",
        userPrompt: `Create 1 concise trading memory rule from this closed trade:\n${JSON.stringify({
          symbol: entry.symbol,
          timeframe: entry.timeframe,
          action: entry.action,
          outcome: entry.outcome,
          pnlPct: entry.pnlPct,
          visualBias: entry.visualBias,
          quantBias: entry.quantBias,
          aligned: entry.aligned,
          entryZone: entry.entryZone,
          stopLoss: entry.stopLoss,
          takeProfit: entry.takeProfit,
          livePrice: livePrice ?? null,
          closeReason: closeReason || null,
          notes: entry.notes,
        })}`,
        geminiSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            lesson: { type: Type.STRING },
            mistakeTag: { type: Type.STRING },
            importance: { type: Type.NUMBER },
          },
          required: ["title", "lesson", "importance"],
        },
      });
      if (parsed?.title?.trim()) title = parsed.title.trim().slice(0, 120);
      if (parsed?.lesson?.trim()) lesson = parsed.lesson.trim().slice(0, 500);
      if (isLoss && parsed?.mistakeTag?.trim()) {
        mistakeTag = parsed.mistakeTag.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
      }
      if (Number.isFinite(Number(parsed?.importance))) {
        importance = Math.min(5, Math.max(1, Math.round(Number(parsed.importance))));
      }
    } catch {
      // use deterministic lesson
    }
  }

  return addMemory({
    category,
    symbol: entry.symbol,
    timeframe: entry.timeframe,
    title,
    lesson,
    mistakeTag,
    sourceType: "journal_review",
    sourceRefId: entry.id,
    importance,
  });
}
