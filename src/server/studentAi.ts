import { ThinkingLevel } from "@google/genai";
import { runProviderChatWithTools } from "./aiProviders.js";
import type { UserProfile } from "./journalStore.js";
import { listCoursesForUser, listPublishedSignalsForUser } from "./platformStore.js";

export interface StudentAiReplyResult {
  reply: string;
  recommendedCourses: Array<{
    id: string;
    title: string;
    category: string;
    level: string;
    accessTier: "free" | "premium";
  }>;
  providerMeta: {
    providerId: string;
    providerLabel: string;
    model: string;
    failoverNotes?: string[];
  };
}

export async function runStudentAiAssistant(params: {
  user: UserProfile;
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<StudentAiReplyResult> {
  const publishedCourses = listCoursesForUser(params.user, false);
  const visibleSignals = listPublishedSignalsForUser(params.user).slice(0, 6);

  const courseContext =
    publishedCourses.length > 0
      ? publishedCourses
          .slice(0, 10)
          .map(
            (c) =>
              `- [${c.id}] "${c.title}" (${c.category}, ${c.level}, ${c.accessTier.toUpperCase()}, ${c.lessonCount} lessons)`
          )
          .join("\n")
      : "No published courses exist yet in DPX Academy.";

  const signalContext =
    visibleSignals.length > 0
      ? visibleSignals
          .map((s) =>
            s.locked
              ? `- ${s.symbol} (${s.timeframe}, Premium — Locked for Free plan): ${s.previewSummary}`
              : `- ${s.symbol} ${s.direction} (${s.timeframe}, ${s.tier.toUpperCase()}): Entry ${s.entryZone}, SL ${s.stopLoss}, TP1 ${s.takeProfit1}, R:R ${s.riskRewardRatio} — ${s.previewSummary}`
          )
          .join("\n")
      : "No published signals are currently active.";

  const systemInstruction = [
    "You are DPX AI Assistant, an educational financial markets tutor inside the DPX platform.",
    "STRICT BOUNDARIES:",
    "- Teach concepts clearly in plain language with examples: ICT (Liquidity, Order Blocks, Fair Value Gaps / FVG, Breaker Blocks, Market Structure Shift, OTE), Smart Money Concepts (BOS, CHOCH, Supply/Demand, Premium/Discount), Risk Management, Trading Psychology, and how to use DPX (Home, Community, Signals, Academy, Challenges, DPX Stream, DPX Team).",
    "- NEVER promise guaranteed returns, financial profits, or reckless leverage. Frame all market explanations as educational analysis.",
    "- NEVER reveal or speculate about unpublished admin drafts or locked premium signal entry/stop/target prices if a signal is marked Locked.",
    "- Keep responses structured, warm, encouraging, and concise (~120–220 words by default unless the student asks for a deep dive) so answers stay fast and easy to digest.",
    `STUDENT PROFILE: Name=${params.user.displayName}, Level=${params.user.experienceLevel}, Tier=${params.user.membershipTier.toUpperCase()}, Interests=${params.user.learningInterests.join(", ") || "General Markets"}, Goals=${params.user.learningGoals.join(", ") || "Learning"}.`,
    `DPX ACADEMY CATALOG:\n${courseContext}`,
    `VISIBLE PUBLISHED SIGNALS:\n${signalContext}`,
  ].join("\n\n");

  const recentHistory = params.history
    .slice(-6)
    .map((h) => `${h.role === "user" ? "Student" : "DPX AI"}: ${h.content.slice(0, 500)}`)
    .join("\n");

  const userPrompt = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nCurrent student question:\n${params.message}`
    : params.message;

  const out = await runProviderChatWithTools({
    systemInstruction,
    userPrompt,
    allowGoogleSearch: false,
    thinkingLevel: ThinkingLevel.LOW,
    declarations: [],
    executeTool: async () => ({ error: "No tools needed" }),
  });

  const recommendedIds = new Set<string>();
  if (publishedCourses.length > 0) {
    const combinedLower = `${params.message} ${out.text}`.toLowerCase();
    for (const c of publishedCourses) {
      const catHead = c.category.toLowerCase().split(" ")[0];
      const titleHit = c.title
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length > 3 && combinedLower.includes(w));
      if ((catHead && combinedLower.includes(catHead)) || titleHit) {
        recommendedIds.add(c.id);
      }
      if (recommendedIds.size >= 2) break;
    }
  }

  const recommendedCourses = publishedCourses
    .filter((c) => recommendedIds.has(c.id))
    .slice(0, 3)
    .map((c) => ({
      id: c.id,
      title: c.title,
      category: c.category,
      level: c.level,
      accessTier: c.accessTier,
    }));

  return {
    reply: out.text || "I am ready to help you learn trading concepts and navigate DPX. What topic would you like to explore?",
    recommendedCourses,
    providerMeta: {
      providerId: out.providerMeta.providerId,
      providerLabel: out.providerMeta.providerLabel,
      model: out.providerMeta.model,
      failoverNotes: out.providerMeta.failoverNotes,
    },
  };
}
