import { FunctionDeclaration, Type } from "@google/genai";
import {
  isProviderConfigured,
  ProviderExecutionMeta,
  runProviderChatWithTools,
  runProviderStructuredJson,
} from "./aiProviders.js";
import { BacktestDirection, BacktestOutput, runLiveBacktest, StrategyId } from "./backtester.js";
import { getExchangeSyncStatus } from "./brokerSync.js";
import { analyzeConfluence, ConfluenceReport } from "./confluence.js";
import { runLiveIctAnalysis } from "./ictEngine.js";
import {
  addMemory,
  buildCrossSessionLearningContext,
  computeJournalStats,
  computeLiveReadiness,
  getCurrentUserProfile,
  getWalletSummary,
  JournalEntry,
  listAgentSessions,
  listJournalEntries,
  listMemories,
  LiveReadinessReport,
  MemoryCategory,
  PaperWalletState,
  PaperWalletTransaction,
  recordWalletTradePnl,
  TradingMemory,
  updateWalletBalance,
} from "./journalStore.js";
import { fetchMarketOHLCV, higherTimeframeOf, normalizeTimeframe, PreferredExchange } from "./marketData.js";
import { AssetWatchlistCategory, scanMarketWatchlist, WatchlistScanItem } from "./marketScanner.js";
import { checkAllOpenJournalSetups } from "./outcomeTracker.js";

export interface VisionExtraction {
  isClear: boolean;
  clarityIssues: string;
  detectedSymbol: string;
  detectedTimeframe: string;
  visualBias: "Bullish" | "Bearish" | "Neutral";
  visualReason: string;
  visualStructure: string;
  visibleTools: string;
  visibleLevels: string;
}

export interface HybridBrief {
  symbolAndTimeframe: string;
  higherTimeframeContext: string;
  visualBias: { bias: "Bullish" | "Bearish" | "Neutral"; reason: string };
  quantitativeBias: { bias: "Bullish" | "Bearish" | "Neutral"; reason: string };
  combinedBias: "Bullish" | "Bearish" | "Neutral";
  confidence: "Low" | "Medium" | "High";
  suggestedAction: "Buy" | "Sell" | "Wait";
  structureAndInstitutionalMap: {
    marketStructure: string;
    liquidityAndZones: string;
    volumeAndTrendStrength: string;
  };
  toolsSkillChecklist: {
    marketStructure: string;
    institutionalSmc: string;
    technicalIndicators: string;
    volumeProfileAndFlow: string;
    fibAndMeasurement: string;
    higherTimeframeAndRisk: string;
  };
  howAnalysisWasDone: string[];
  whyPriceMayMoveThisWay: string;
  riskRewardCheck: {
    estimatedRisk: string;
    estimatedReward: string;
    ratio: string;
    acceptable: boolean;
  };
  howToPlaceTrade: {
    orderType: string;
    entryZone: string;
    stopLossOrder: string;
    takeProfitOrder: string;
    positionSizingRule: string;
    recommendedUnits: string;
  };
  platformExecutionGuides: {
    metaTrader5: {
      symbolFormat: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    bybit: {
      marketAndMode: string;
      orderType: string;
      quantityAndTpSl: string;
      steps: string[];
    };
    exness: {
      instrumentAndAccount: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    otherApps: {
      universalTicket: string;
      steps: string[];
    };
  };
  holdingPeriod: {
    type: "Scalp" | "Intraday" | "Swing" | "Position" | "None";
    approximateDuration: string;
    reasoningAndExample: string;
  };
  keyLevels: {
    support: string;
    resistance: string;
    invalidation: string;
  };
  exitLogic: {
    takeProfitIdea: string;
    stopInvalidationIdea: string;
    timeBasedExit: string;
  };
  riskNotes: string;
  teachingNote: string;
  summary: string;
}

export interface GroundedSource {
  title: string;
  uri: string;
}

const HYBRID_BRIEF_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    symbolAndTimeframe: { type: Type.STRING },
    higherTimeframeContext: { type: Type.STRING },
    visualBias: {
      type: Type.OBJECT,
      properties: {
        bias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        reason: { type: Type.STRING },
      },
      required: ["bias", "reason"],
    },
    quantitativeBias: {
      type: Type.OBJECT,
      properties: {
        bias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        reason: { type: Type.STRING },
      },
      required: ["bias", "reason"],
    },
    combinedBias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
    confidence: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
    suggestedAction: { type: Type.STRING, enum: ["Buy", "Sell", "Wait"] },
    structureAndInstitutionalMap: {
      type: Type.OBJECT,
      properties: {
        marketStructure: { type: Type.STRING },
        liquidityAndZones: { type: Type.STRING },
        volumeAndTrendStrength: { type: Type.STRING },
      },
      required: ["marketStructure", "liquidityAndZones", "volumeAndTrendStrength"],
    },
    toolsSkillChecklist: {
      type: Type.OBJECT,
      properties: {
        marketStructure: { type: Type.STRING },
        institutionalSmc: { type: Type.STRING },
        technicalIndicators: { type: Type.STRING },
        volumeProfileAndFlow: { type: Type.STRING },
        fibAndMeasurement: { type: Type.STRING },
        higherTimeframeAndRisk: { type: Type.STRING },
      },
      required: [
        "marketStructure",
        "institutionalSmc",
        "technicalIndicators",
        "volumeProfileAndFlow",
        "fibAndMeasurement",
        "higherTimeframeAndRisk",
      ],
    },
    howAnalysisWasDone: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    whyPriceMayMoveThisWay: { type: Type.STRING },
    riskRewardCheck: {
      type: Type.OBJECT,
      properties: {
        estimatedRisk: { type: Type.STRING },
        estimatedReward: { type: Type.STRING },
        ratio: { type: Type.STRING },
        acceptable: { type: Type.BOOLEAN },
      },
      required: ["estimatedRisk", "estimatedReward", "ratio", "acceptable"],
    },
    howToPlaceTrade: {
      type: Type.OBJECT,
      properties: {
        orderType: { type: Type.STRING },
        entryZone: { type: Type.STRING },
        stopLossOrder: { type: Type.STRING },
        takeProfitOrder: { type: Type.STRING },
        positionSizingRule: { type: Type.STRING },
        recommendedUnits: { type: Type.STRING },
      },
      required: [
        "orderType",
        "entryZone",
        "stopLossOrder",
        "takeProfitOrder",
        "positionSizingRule",
        "recommendedUnits",
      ],
    },
    platformExecutionGuides: {
      type: Type.OBJECT,
      properties: {
        metaTrader5: {
          type: Type.OBJECT,
          properties: {
            symbolFormat: { type: Type.STRING },
            orderType: { type: Type.STRING },
            lotSizeTip: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["symbolFormat", "orderType", "lotSizeTip", "steps"],
        },
        bybit: {
          type: Type.OBJECT,
          properties: {
            marketAndMode: { type: Type.STRING },
            orderType: { type: Type.STRING },
            quantityAndTpSl: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["marketAndMode", "orderType", "quantityAndTpSl", "steps"],
        },
        exness: {
          type: Type.OBJECT,
          properties: {
            instrumentAndAccount: { type: Type.STRING },
            orderType: { type: Type.STRING },
            lotSizeTip: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["instrumentAndAccount", "orderType", "lotSizeTip", "steps"],
        },
        otherApps: {
          type: Type.OBJECT,
          properties: {
            universalTicket: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["universalTicket", "steps"],
        },
      },
      required: ["metaTrader5", "bybit", "exness", "otherApps"],
    },
    holdingPeriod: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: ["Scalp", "Intraday", "Swing", "Position", "None"] },
        approximateDuration: { type: Type.STRING },
        reasoningAndExample: { type: Type.STRING },
      },
      required: ["type", "approximateDuration", "reasoningAndExample"],
    },
    keyLevels: {
      type: Type.OBJECT,
      properties: {
        support: { type: Type.STRING },
        resistance: { type: Type.STRING },
        invalidation: { type: Type.STRING },
      },
      required: ["support", "resistance", "invalidation"],
    },
    exitLogic: {
      type: Type.OBJECT,
      properties: {
        takeProfitIdea: { type: Type.STRING },
        stopInvalidationIdea: { type: Type.STRING },
        timeBasedExit: { type: Type.STRING },
      },
      required: ["takeProfitIdea", "stopInvalidationIdea", "timeBasedExit"],
    },
    riskNotes: { type: Type.STRING },
    teachingNote: { type: Type.STRING },
    summary: { type: Type.STRING },
  },
  required: [
    "symbolAndTimeframe",
    "higherTimeframeContext",
    "visualBias",
    "quantitativeBias",
    "combinedBias",
    "confidence",
    "suggestedAction",
    "structureAndInstitutionalMap",
    "toolsSkillChecklist",
    "howAnalysisWasDone",
    "whyPriceMayMoveThisWay",
    "riskRewardCheck",
    "howToPlaceTrade",
    "platformExecutionGuides",
    "holdingPeriod",
    "keyLevels",
    "exitLogic",
    "riskNotes",
    "teachingNote",
    "summary",
  ],
};

async function extractVisionFromChart(
  imageBase64: string,
  mimeType: string,
  userHint: string
): Promise<{ vision: VisionExtraction; providerMeta: ProviderExecutionMeta }> {
  const { data, providerMeta } = await runProviderStructuredJson<VisionExtraction>({
    label: "Chart Vision Reader",
    systemInstruction:
      "You are a disciplined institutional chart reader. Extract ONLY what is visually present in the screenshot. If Volume Profile, Fixed/Session Volume Profile, Volume Footprint, or TPO are plotted on the chart, note them in visibleTools; otherwise state none.",
    userPrompt: `Inspect this trading chart screenshot carefully. User message: "${userHint || "None"}".
Check clarity first: are candlesticks sharp, is a price axis visible, and can you read the symbol & timeframe (or did the user provide them)?
If blurry, heavily cropped without price axis, or unreadable, set isClear=false and list what is missing in clarityIssues. Never invent numbers.`,
    imageBase64,
    imageMimeType: mimeType,
    geminiSchema: {
      type: Type.OBJECT,
      properties: {
        isClear: { type: Type.BOOLEAN },
        clarityIssues: { type: Type.STRING },
        detectedSymbol: { type: Type.STRING },
        detectedTimeframe: { type: Type.STRING },
        visualBias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        visualReason: { type: Type.STRING },
        visualStructure: { type: Type.STRING },
        visibleTools: { type: Type.STRING },
        visibleLevels: { type: Type.STRING },
      },
      required: [
        "isClear",
        "clarityIssues",
        "detectedSymbol",
        "detectedTimeframe",
        "visualBias",
        "visualReason",
        "visualStructure",
        "visibleTools",
        "visibleLevels",
      ],
    },
  });

  return { vision: data, providerMeta };
}

function summarizeQuantForPrompt(quant: ConfluenceReport, htfQuant: ConfluenceReport | null) {
  return {
    chartTimeframe: {
      symbol: quant.symbol,
      timeframe: quant.timeframe,
      source: quant.source,
      lastPrice: quant.lastPrice,
      changePct: quant.changePct,
      quantBias: quant.quantBias,
      pillarVotes: quant.pillarVotes,
      indicators: quant.indicators,
      structure: quant.structure,
      institutional: quant.institutional,
    },
    higherTimeframe: htfQuant
      ? {
          timeframe: htfQuant.timeframe,
          quantBias: htfQuant.quantBias,
          trend: htfQuant.structure.trend,
          lastEvent: htfQuant.structure.lastEvent,
          ema20: htfQuant.indicators.ema20,
          ema50: htfQuant.indicators.ema50,
          rsi14: htfQuant.indicators.rsi14,
          adx14: htfQuant.indicators.adx14,
          pdh: htfQuant.institutional.pdh,
          pdl: htfQuant.institutional.pdl,
          pwh: htfQuant.institutional.pwh,
          pwl: htfQuant.institutional.pwl,
          priceZone: htfQuant.structure.priceZone,
        }
      : null,
  };
}

export async function synthesizeBriefFromQuant(params: {
  resolvedSymbol: string;
  resolvedTf: string;
  quant: ConfluenceReport | null;
  htfQuant: ConfluenceReport | null;
  dataError?: string;
  vision?: VisionExtraction | null;
  imageBase64?: string;
  imageMimeType?: string;
  userMessage?: string;
  accountBalance?: number;
  sessionId?: string;
}): Promise<{ brief: HybridBrief; providerMeta: ProviderExecutionMeta }> {
  const userProfile = getCurrentUserProfile();
  const riskPct = userProfile?.defaultRiskPct ?? 1.0;
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 100;
  const maxRiskUsd = Number(((accountBalance * riskPct) / 100).toFixed(2));

  const quantContextText = params.quant
    ? JSON.stringify(summarizeQuantForPrompt(params.quant, params.htfQuant), null, 2)
    : `LIVE MARKET DATA UNAVAILABLE: ${params.dataError || "Unknown error"}. Do NOT fabricate numbers; set Confidence=Low and SuggestedAction=Wait.`;

  const memoryContextText = buildCrossSessionLearningContext({
    focusSymbol: params.resolvedSymbol,
    excludeSessionId: params.sessionId,
  });

  const attachRawImage = Boolean(!params.vision && params.imageBase64 && params.imageMimeType);

  const userPrompt = `Analyze this setup for a trader on DPX Trading Signals (${userProfile?.tradingStyle ?? "Intraday"} style, ${userProfile?.preferredPlatform ?? "TradingView"} platform).

User Request: ${params.userMessage || `${params.resolvedSymbol} ${params.resolvedTf}`}
Trader Wallet Equity: $${accountBalance.toFixed(2)} (${riskPct}% max risk per trade = $${maxRiskUsd.toFixed(2)})

Vision Pre-Read:
${
  params.vision
    ? JSON.stringify(params.vision, null, 2)
    : attachRawImage
      ? "Chart screenshot attached directly: inspect candlestick sharpness, visible price axis, market structure (HH/HL/LH/LL, BOS/CHOCH), S/R, and any plotted indicators/Volume Profile first. If the image is too blurry or cropped without a price scale, set Confidence=Low, SuggestedAction=Wait, and note the clarity issue in visualBias.reason."
      : "No screenshot uploaded — quantitative + institutional analysis only (set Visual Bias to Neutral and state no screenshot was attached)."
}

Real Live Quantitative & Higher-Timeframe Data:
${quantContextText}

Persistent Convex Memory, Past Mistakes & Cross-Session Chats:
${memoryContextText}`;

  const systemInstruction = `You are DPX Trading Signals' Hybrid Chart & Institutional Analyst.
Evaluate ALL 6 skill categories transparently and teach the user step-by-step:
1. Never invent prices, indicators, or Volume Footprint/TPO data. If Footprint/TPO is not visible on a screenshot, explicitly note "Footprint/TPO not plotted — using OHLCV volume, OBV, VWAP, and Volume-by-Price POC."
2. Anti-Clutter Pillar Discipline: synthesize Market Structure (S/R, HH/HL/LH/LL, BOS, CHOCH), Institutional SMC (Order Blocks, FVG, Liquidity Sweeps, PDH/PDL, PWH/PWL, Premium vs Discount), Technical Indicators (EMA 20/50/SMA200, RSI 14, MACD, ADX 14, ATR 14, Bollinger Bands, VWAP, OBV), Volume Analysis (Volume-by-Price POC & HVN), Fibonacci & Measurement (0.382/0.5/0.618/0.786/1.272/1.618, R:R >= 1.5:1), and Multi-Timeframe (HTF) Context.
3. Self-Learning Memory & Past Mistake Guardrail:
   - Carefully inspect the "Persistent Convex Memory, Past Mistakes & Cross-Session Chats" section.
   - If the current setup repeats or resembles a previously logged mistake (e.g., entering while Visual and Quant conflict, fighting HTF trend, chasing stretched price, or a prior loss pattern on this symbol), explicitly call it out in riskNotes and teachingNote, and lean toward Wait unless all gates cleanly pass.
   - Apply any stored user preferences or lessons from previous chats naturally.
4. Strict 80–100% High-Conviction Verdict (Buy / Sell / Wait):
   - NEVER force, guess, or soften a weak setup into a tentative Buy or Sell. If a trade is unlikely to work out cleanly, be firm and direct: command SuggestedAction = "Wait" and tell the user clearly NOT to trade it right now.
   - Set SuggestedAction = "Buy" or "Sell" ONLY when ALL institutional pillars cleanly align (Confidence = "High", equivalent to >= 80% structural + quant + HTF alignment, R:R >= 2.0:1, not overextended, ADX >= 16, and no conflict between Visual and Quantitative biases).
   - Otherwise, firmly set SuggestedAction = "Wait" (NO TRADE), mark riskRewardCheck.acceptable = false when sub-2.0R or conflicted, and specify the exact price/structure trigger required before reconsidering.
5. Wallet-Aware Position Sizing ($${accountBalance.toFixed(2)} Wallet · ${riskPct}% = $${maxRiskUsd.toFixed(2)} Max Risk):
   - In howToPlaceTrade: if Buy/Sell, give exact Order Type, Entry Zone, Stop-Loss price, Take-Profit 1 & 2, and unit sizing for $${maxRiskUsd.toFixed(2)} / |Entry - Stop|. For small accounts ($15-$100), calculate exact fractional crypto units or warn transparently if a standard broker 0.01 lot exceeds $${maxRiskUsd.toFixed(2)} risk (suggest cent/nano account or crypto fractional spot/isolated margin). If Wait, state "NO TRADE — Do NOT place any order right now" plus the exact price alert/candle-close trigger to watch.
   - In platformExecutionGuides: ALWAYS populate concrete, beginner-friendly step-by-step order ticket instructions tailored to $${accountBalance.toFixed(2)} equity ($${maxRiskUsd.toFixed(2)} risk) for:
     * metaTrader5: symbol format (e.g. BTCUSD / XAUUSD / EURUSD), MT5 order type, estimated lot size for ${riskPct}% risk ($${maxRiskUsd.toFixed(2)}), and exact 3-4 steps inside MT5 Mobile/Desktop.
     * bybit: market type (Spot or USDT Perpetual Isolated 1x-3x), Order Type (Limit/Conditional/Market), Entry/TP/SL Mark Price trigger, and exact unit/USDT notional sizing for $${accountBalance.toFixed(2)}.
     * exness: instrument name, Exness Trade App/Web Terminal order type (note Standard Cent if account <= $50), lot sizing for $${maxRiskUsd.toFixed(2)} risk, and 3-4 steps.
     * otherApps: universal steps for OKX, Binance, TradingView, or stock broker apps. (If SuggestedAction=Wait, tell the user explicitly NOT to enter and what price alert to set first.)
6. howAnalysisWasDone: provide 4-6 concise bullet steps explaining step-by-step how you inspected the chart/data with these tools.
7. whyPriceMayMoveThisWay: explain the causal market-mechanics reason (liquidity sweep, absorption, FVG/OB reaction, trend momentum, or HTF ceiling) why price is likely to behave this way.
8. Holding Period matched to timeframe ${params.resolvedTf}:
   - 5m-15m: Scalp (30m - 3h)
   - 30m-1h: Intraday (few hours - 1 day)
   - 4h: Intraday / Short Swing (1 - 3 days)
   - 1d: Swing (4 days - 2 weeks)
   - 1w: Position (3 - 10 weeks)
   - If Wait: type="None", approximateDuration="None while waiting", and explain expected duration once triggered.`;

  const { data, providerMeta } = await runProviderStructuredJson<HybridBrief>({
    label: "Hybrid brief synthesizer",
    systemInstruction,
    userPrompt,
    geminiSchema: HYBRID_BRIEF_SCHEMA,
    imageBase64: attachRawImage ? params.imageBase64 : undefined,
    imageMimeType: attachRawImage ? params.imageMimeType : undefined,
  });

  const guarded = enforceStrictHybridBriefGate(data, params.quant, params.htfQuant);
  return { brief: guarded, providerMeta };
}

function enforceStrictHybridBriefGate(
  brief: HybridBrief,
  quant: ConfluenceReport | null,
  htfQuant: ConfluenceReport | null
): HybridBrief {
  const reasonsToBlock: string[] = [];

  if (!quant) {
    reasonsToBlock.push("Live quantitative market data was unavailable to verify chart pricing.");
  } else {
    if (quant.quantBias === "Neutral") {
      reasonsToBlock.push("Quantitative multi-pillar bias is Neutral (no decisive directional edge).");
    }
    if (quant.indicators.overextended) {
      reasonsToBlock.push(
        `Price is overextended (${quant.indicators.stretchFromEma20Atr.toFixed(2)}x ATR from EMA20).`
      );
    }
    if (quant.indicators.adx14.adx < 16) {
      reasonsToBlock.push(
        `ADX(14) is ${quant.indicators.adx14.adx} (< 16), confirming low-momentum choppy conditions.`
      );
    }
    if (
      brief.visualBias.bias !== "Neutral" &&
      quant.quantBias !== "Neutral" &&
      brief.visualBias.bias !== quant.quantBias
    ) {
      reasonsToBlock.push(
        `Visual bias (${brief.visualBias.bias}) directly conflicts with Quantitative bias (${quant.quantBias}).`
      );
    }
    if (
      htfQuant &&
      htfQuant.quantBias !== "Neutral" &&
      ((brief.suggestedAction === "Buy" && htfQuant.quantBias === "Bearish") ||
        (brief.suggestedAction === "Sell" && htfQuant.quantBias === "Bullish"))
    ) {
      reasonsToBlock.push(
        `Higher timeframe (${htfQuant.timeframe.toUpperCase()}) is ${htfQuant.quantBias}, opposing the trade direction.`
      );
    }
  }

  if (brief.combinedBias === "Neutral") {
    reasonsToBlock.push("Combined visual and quantitative bias is Neutral.");
  }
  if (brief.confidence !== "High") {
    reasonsToBlock.push(
      `Conviction is ${brief.confidence} (below our strict High 80–100% institutional execution standard).`
    );
  }
  const parsedRrMatch = String(brief.riskRewardCheck?.ratio || "").match(/(\d+(?:\.\d+)?)\s*:/);
  const parsedRr = parsedRrMatch ? Number(parsedRrMatch[1]) : null;
  if (!brief.riskRewardCheck.acceptable || (parsedRr !== null && parsedRr < 2.0)) {
    reasonsToBlock.push(
      `Risk-to-Reward profile (${brief.riskRewardCheck?.ratio || "unconfirmed"}) is below the strict 2.0:1 institutional minimum.`
    );
  }

  if (reasonsToBlock.length === 0 && brief.suggestedAction !== "Wait") {
    return brief;
  }

  const firmBlockReason =
    reasonsToBlock.length > 0
      ? `FIRM NO TRADE — DO NOT ENTER: ${reasonsToBlock.join(" ")} Do NOT take this trade. If you choose to enter anyway, you do so strictly at your own risk — DPX will never fake or force a setup.`
      : `FIRM NO TRADE — DO NOT ENTER: Conditions are not clean enough for an 80–100% conviction execution. Stand aside; entering anyway is strictly at your own risk.`;

  return {
    ...brief,
    suggestedAction: "Wait",
    riskRewardCheck: {
      ...brief.riskRewardCheck,
      acceptable: false,
      ratio: brief.riskRewardCheck.ratio.includes("Blocked")
        ? brief.riskRewardCheck.ratio
        : `${brief.riskRewardCheck.ratio} (Blocked — <80% Gate)`,
    },
    howToPlaceTrade: {
      ...brief.howToPlaceTrade,
      orderType: "NO TRADE — Do NOT Enter (Fails 80–100% Accuracy Gate)",
      recommendedUnits: "0 units (Stand aside — own risk if entered)",
    },
    holdingPeriod: {
      type: "None",
      approximateDuration: "None while waiting",
      reasoningAndExample:
        "Setup rejected under DPX strict 80–100% institutional conviction gate. Entering anyway is strictly at your own risk.",
    },
    riskNotes: `${firmBlockReason} ${brief.riskNotes}`.trim(),
    summary: `${firmBlockReason}\n\n${brief.summary}`.trim(),
  };
}

function inferSymbolFromMessage(message?: string): string {
  if (!message) return "";
  const stopWords = new Set([
    "BUY", "SELL", "WAIT", "LONG", "SHORT", "CHART", "TRADE", "SETUP", "ANALYZE",
    "CHECK", "PLEASE", "WITH", "LIVE", "DATA", "THIS", "THAT", "WHAT", "WHEN",
    "SHOULD", "FROM", "INTO", "PAST", "ENTRY", "STOP", "LOSS", "TAKE", "PROFIT",
    "BYBIT", "EXNESS", "MT5", "BINANCE", "OKX", "HIGH", "LOW", "RSI", "MACD",
    "EMA", "SMA", "VWAP", "ATR", "ADX", "OBV", "SMC", "FVG", "BOS", "CHOCH",
    "DAILY", "WEEKLY", "HOURLY", "SCALP", "SWING", "PAPER", "RISK", "NEWS",
    "BULLISH", "BEARISH", "NEUTRAL", "GOLD", "CRYPTO", "STOCK", "FOREX",
  ]);
  const tokens = message.toUpperCase().match(/\b[A-Z]{2,12}(?:USDT|USDC|USD|PERP)?\b/g) ?? [];
  for (const tok of tokens) {
    if (stopWords.has(tok)) continue;
    if (
      tok.endsWith("USDT") ||
      tok.endsWith("USDC") ||
      tok.endsWith("USD") ||
      /^(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|PEPE|WIF|BONK|SHIB|SUI|TON|TRX|XAUUSD|XAGUSD|USOIL|US30|NAS100|SPX500|EURUSD|GBPUSD|USDJPY|AUDUSD|USDCAD|NVDA|AAPL|MSFT|TSLA|AMD|META|AMZN|GOOGL|SPY|QQQ)$/.test(tok)
    ) {
      return tok;
    }
  }
  return "";
}

function inferTimeframeFromMessage(message?: string): string {
  if (!message) return "";
  const m = message.match(/\b(5m|15m|30m|1h|4h|1d|1w|daily|weekly|hourly)\b/i);
  if (!m) return "";
  const raw = m[1].toLowerCase();
  if (raw === "daily") return "1d";
  if (raw === "weekly") return "1w";
  if (raw === "hourly") return "1h";
  return raw;
}

export async function runHybridChartAnalysis(params: {
  imageBase64?: string;
  imageMimeType?: string;
  symbolInput?: string;
  timeframeInput?: string;
  userMessage?: string;
  accountBalance?: number;
  sessionId?: string;
}): Promise<{
  brief: HybridBrief;
  vision: VisionExtraction | null;
  quant: ConfluenceReport | null;
  htfQuant: ConfluenceReport | null;
  toolsUsed: string[];
  providerMeta?: ProviderExecutionMeta;
  dataError?: string;
}> {
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 10000;
  const maxRiskUsd = Number((accountBalance * 0.01).toFixed(2));
  const toolsUsed = ["Market Structure (BOS/CHOCH)", "SMC Liquidity & FVG/OB", "10-Indicator Quant Suite", "Volume Profile POC", "Fibonacci & R:R"];
  if (listMemories().length > 0 || listJournalEntries().some((e) => e.outcome !== "OPEN")) {
    toolsUsed.push("Convex Memory & Past-Mistake Check");
  }

  const cleanBase64 = params.imageBase64
    ? params.imageBase64.replace(/^data:[^;]+;base64,/i, "").trim()
    : undefined;
  const safeMime =
    params.imageMimeType && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(params.imageMimeType)
      ? params.imageMimeType === "image/jpg"
        ? "image/jpeg"
        : params.imageMimeType
      : "image/jpeg";

  const knownSymbol = (params.symbolInput || inferSymbolFromMessage(params.userMessage)).trim();
  const inferredTf = inferTimeframeFromMessage(params.userMessage);
  let resolvedTf = normalizeTimeframe(inferredTf || params.timeframeInput || "4h");
  let vision: VisionExtraction | null = null;
  let lastProviderMeta: ProviderExecutionMeta | undefined;

  // Fast single-pass mode when symbol is already known from input or prompt;
  // only do a pre-read Vision call when no symbol was provided and we need the AI to read it off the image.
  if (cleanBase64) {
    toolsUsed.unshift("AI Vision Chart Reader");
    if (!knownSymbol) {
      const visionOut = await extractVisionFromChart(
        cleanBase64,
        safeMime,
        `${params.symbolInput || ""} ${params.timeframeInput || ""} ${params.userMessage || ""}`.trim()
      );
      vision = visionOut.vision;
      lastProviderMeta = visionOut.providerMeta;
      resolvedTf = normalizeTimeframe(
        params.timeframeInput || inferredTf || vision.detectedTimeframe || "4h"
      );
    }
  }

  // Unclear screenshot gate (when pre-read ran)
  if (vision && !vision.isClear) {
    return {
      vision,
      quant: null,
      htfQuant: null,
      toolsUsed: ["AI Vision Chart Reader", "Clarity & Risk Gate"],
      providerMeta: lastProviderMeta,
      brief: {
        symbolAndTimeframe: `${params.symbolInput || vision.detectedSymbol || "Unknown"} — ${params.timeframeInput || vision.detectedTimeframe || "Unknown"}`,
        higherTimeframeContext: "Skipped — screenshot unclear",
        visualBias: { bias: "Neutral", reason: `Screenshot unclear: ${vision.clarityIssues}` },
        quantitativeBias: { bias: "Neutral", reason: "Waiting for a clear symbol/timeframe screenshot before committing." },
        combinedBias: "Neutral",
        confidence: "Low",
        suggestedAction: "Wait",
        structureAndInstitutionalMap: {
          marketStructure: "Unreadable from current screenshot",
          liquidityAndZones: "Not evaluated",
          volumeAndTrendStrength: "Not evaluated",
        },
        toolsSkillChecklist: {
          marketStructure: "Blocked by unclear screenshot",
          institutionalSmc: "Not evaluated",
          technicalIndicators: "Not evaluated",
          volumeProfileAndFlow: "Not evaluated",
          fibAndMeasurement: "Not evaluated",
          higherTimeframeAndRisk: "Clarity gate triggered — Wait",
        },
        howAnalysisWasDone: [
          "1. Ran Gemini Vision clarity inspection on the uploaded chart image.",
          `2. Detected clarity issue: ${vision.clarityIssues}.`,
          "3. Halted trade execution under the Unclear Screenshot Gate to avoid guessing levels.",
        ],
        whyPriceMayMoveThisWay:
          "Insufficient visual structure to project directional probability reliably until candlesticks, price scale, and symbol/timeframe are readable.",
        riskRewardCheck: {
          estimatedRisk: "N/A",
          estimatedReward: "N/A",
          ratio: "N/A — setup skipped",
          acceptable: false,
        },
        howToPlaceTrade: {
          orderType: "None — Do not place an order yet",
          entryZone: "Upload a sharper TradingView chart showing candlesticks, right price axis, and symbol/timeframe.",
          stopLossOrder: "None",
          takeProfitOrder: "None",
          positionSizingRule: `Risk max 1% ($${maxRiskUsd} on $${accountBalance} paper equity) once a clear setup qualifies.`,
          recommendedUnits: "0",
        },
        platformExecutionGuides: {
          metaTrader5: {
            symbolFormat: "Confirm symbol on clean chart first",
            orderType: "Wait — do not open an order",
            lotSizeTip: `Max 1% risk ($${maxRiskUsd}) once setup clears`,
            steps: ["Upload a clear screenshot first so MT5 entry, SL, and lot size can be verified."],
          },
          bybit: {
            marketAndMode: "Demo / Paper Spot or Isolated 1x",
            orderType: "Wait — no order",
            quantityAndTpSl: "0 units while waiting",
            steps: ["Re-upload a sharp chart before placing any Bybit Limit or Market order."],
          },
          exness: {
            instrumentAndAccount: "Demo account",
            orderType: "Wait — no order",
            lotSizeTip: "0.00 lots while waiting",
            steps: ["Upload a readable chart with price scale first."],
          },
          otherApps: {
            universalTicket: "Wait — upload clear chart first",
            steps: ["Never enter an order when levels cannot be read clearly."],
          },
        },
        holdingPeriod: {
          type: "None",
          approximateDuration: "None while waiting",
          reasoningAndExample: "Never trade off an unreadable or cropped chart.",
        },
        keyLevels: {
          support: "Unconfirmed",
          resistance: "Unconfirmed",
          invalidation: "Unconfirmed",
        },
        exitLogic: {
          takeProfitIdea: "None — upload a clean chart first.",
          stopInvalidationIdea: "None",
          timeBasedExit: "None",
        },
        riskNotes: `Unclear screenshot detected: ${vision.clarityIssues}. Re-upload a clean chart with max 2-3 indicators, visible candles, and right-side price scale.`,
        teachingNote:
          "Rule #1 of risk management: if you cannot clearly see structure and price levels, you have no edge. Waiting for clarity saves unnecessary paper and real losses.",
        summary: `The uploaded screenshot could not be read reliably (${vision.clarityIssues}). Please upload a cleaner TradingView chart with visible candles, price axis, and timeframe so I can pair it with live quantitative data.`,
      },
    };
  }

  const resolvedSymbol = (knownSymbol || vision?.detectedSymbol || "").trim();

  if (!resolvedSymbol) {
    throw new Error("Please specify a symbol (e.g., BTCUSDT, AAPL, EURUSD) or include it clearly on the chart.");
  }

  let quant: ConfluenceReport | null = null;
  let htfQuant: ConfluenceReport | null = null;
  let dataError: string | undefined;

  try {
    const [baseData, htfData] = await Promise.all([
      fetchMarketOHLCV(resolvedSymbol, resolvedTf, 240),
      fetchMarketOHLCV(resolvedSymbol, higherTimeframeOf(resolvedTf), 200),
    ]);
    quant = analyzeConfluence({
      symbol: baseData.instrument.display,
      timeframe: baseData.timeframe,
      source: baseData.source,
      bars: baseData.bars,
    });
    htfQuant = analyzeConfluence({
      symbol: htfData.instrument.display,
      timeframe: htfData.timeframe,
      source: htfData.source,
      bars: htfData.bars,
    });
    toolsUsed.push(`Live ${quant.timeframe.toUpperCase()} + ${htfQuant.timeframe.toUpperCase()} HTF Data (${quant.source})`);
  } catch (err) {
    dataError = err instanceof Error ? err.message : String(err);
  }

  const { brief, providerMeta } = await synthesizeBriefFromQuant({
    resolvedSymbol,
    resolvedTf,
    quant,
    htfQuant,
    dataError,
    vision,
    imageBase64: cleanBase64,
    imageMimeType: safeMime,
    userMessage: params.userMessage,
    accountBalance,
    sessionId: params.sessionId,
  });

  return { brief, vision, quant, htfQuant, toolsUsed, providerMeta, dataError };
}

const analyzeMarketSymbolDeclaration: FunctionDeclaration = {
  name: "analyze_market_symbol",
  description:
    "Pulls real live OHLCV market data for a stock, ETF, crypto, or forex symbol and its Higher Timeframe, computing Market Structure (HH/HL/LH/LL, BOS, CHOCH), SMC Liquidity (PDH/PDL, PWH/PWL, Order Blocks, FVG, Liquidity Sweeps, Premium/Discount), Technical Indicators (EMA 20/50/SMA200, RSI 14, MACD, ADX 14, ATR 14, Bollinger Bands, VWAP, OBV), Volume Profile POC, and Fibonacci levels.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Ticker symbol such as BTCUSDT, ETHUSDT, SOLUSDT, AAPL, NVDA, SPY, EURUSD, XAUUSD.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Chart timeframe: 5m, 15m, 30m, 1h, 4h, 1d, or 1w.",
      },
      exchange: {
        type: Type.STRING,
        enum: ["auto", "binance", "okx", "bybit", "gate", "oanda", "finnhub", "twelvedata", "yahoo"],
        description: "Optional preferred live market data exchange.",
      },
    },
    required: ["symbol", "timeframe"],
  },
};

const scanMarketWatchlistDeclaration: FunctionDeclaration = {
  name: "scan_market_watchlist",
  description:
    "Scans live prices, trend structure, RSI, ADX, and institutional confluence across a basket of top crypto pairs, US stocks/ETFs, or forex/gold pairs to rank which assets look most bullish or bearish right now.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        enum: ["crypto", "stocks", "forex", "all"],
        description: "Asset category to scan.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe to scan: 1h, 4h, or 1d (use 1d or 4h for stocks).",
      },
    },
    required: ["category", "timeframe"],
  },
};

const analyzeIctMarketDeclaration: FunctionDeclaration = {
  name: "analyze_ict_market",
  description:
    "Runs the dedicated 12-step Inner Circle Trader (ICT) institutional analysis on live OHLCV data: Market Structure (HH/HL/LH/LL, BOS, MSS, CHOCH), Liquidity (BSL/SSL, EQH/EQL, PDH/PDL, PWH/PWL, Sweeps), Imbalances (FVG, IFVG, Volume Imbalance, Displacement), Institutional Blocks (Order Blocks, Breakers, Mitigation, Rejection), Premium/Discount & OTE (61.8%-78.6%), AMD/Judas/Inducement/Turtle Soup/SMT Divergence, Kill Zone sessions, and instrument-aware lot/unit position sizing.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Ticker symbol e.g. BTCUSDT, XAUUSD, EURUSD, NAS100, AAPL.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe: 5m, 15m, 30m, 1h, 4h, 1d, 1w, or 1M.",
      },
      riskPct: {
        type: Type.NUMBER,
        description: "Risk percentage of account equity (default 1.0).",
      },
      accountCurrency: {
        type: Type.STRING,
        description: "Account currency e.g. USD, EUR, GBP.",
      },
    },
    required: ["symbol", "timeframe"],
  },
};

const runQuickBacktestDeclaration: FunctionDeclaration = {
  name: "run_quick_backtest",
  description:
    "Runs a realistic historical OHLCV strategy backtest with next-bar execution, Long+Short directions, ATR stop-loss & R:R take-profit brackets, slippage, fees, and multi-year history (up to 1500 bars). Supports both Traditional and ICT strategies.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: { type: Type.STRING, description: "Ticker symbol e.g. BTCUSDT, AAPL, NVDA, EURUSD." },
      timeframe: { type: Type.STRING, description: "15m, 1h, 4h, 1d, or 1w." },
      strategy: {
        type: Type.STRING,
        enum: [
          "ema_crossover",
          "rsi_pullback",
          "atr_breakout",
          "trend_discount",
          "ict_fvg_sweep",
          "ict_ob_ote",
          "ict_combined",
        ],
        description: "Strategy to test (Traditional or ICT).",
      },
      direction: {
        type: Type.STRING,
        enum: ["both", "long", "short"],
        description: "Trade direction: both (long+short), long only, or short only.",
      },
      bars: {
        type: Type.NUMBER,
        description: "Number of historical candles to test (300 to 1500, default 750).",
      },
      stopLossAtrMult: {
        type: Type.NUMBER,
        description: "ATR(14) multiplier for stop-loss bracket (e.g. 1.5, or 0 to disable).",
      },
      takeProfitRR: {
        type: Type.NUMBER,
        description: "Reward-to-risk multiple for take-profit target (e.g. 2.0).",
      },
    },
    required: ["symbol", "timeframe", "strategy"],
  },
};

const getPaperJournalSummaryDeclaration: FunctionDeclaration = {
  name: "get_paper_journal_summary",
  description: "Reads the user's logged Paper Trade Journal performance stats and recent entries.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const saveTradingMemoryDeclaration: FunctionDeclaration = {
  name: "save_trading_memory",
  description:
    "Saves a persistent lesson, mistake post-mortem, user trading rule/preference, or recurring pattern into the Convex AI memory database so the AI remembers and applies it across future chats and chart reviews.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
        description: "Type of memory to store.",
      },
      symbol: {
        type: Type.STRING,
        description: "Symbol like BTCUSDT, AAPL, XAUUSD, or GLOBAL if it applies to all markets.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe like 4h, 1d, or ALL.",
      },
      title: {
        type: Type.STRING,
        description: "Short memorable rule or lesson title.",
      },
      lesson: {
        type: Type.STRING,
        description: "Detailed actionable takeaway or mistake warning for future trades.",
      },
      mistakeTag: {
        type: Type.STRING,
        description: "Optional tag like counter_htf, overextended_entry, visual_quant_conflict, poor_rr, revenge_trade.",
      },
      importance: {
        type: Type.NUMBER,
        description: "Priority from 1 (minor note) to 5 (critical risk rule).",
      },
    },
    required: ["category", "symbol", "title", "lesson"],
  },
};

const recallTradingMemoriesDeclaration: FunctionDeclaration = {
  name: "recall_trading_memories",
  description:
    "Queries the Convex AI memory store for past mistakes, stored user rules/preferences, closed paper trade outcomes, and highlights from previous chat sessions.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Optional symbol filter (e.g. BTCUSDT, AAPL) or empty for all.",
      },
      category: {
        type: Type.STRING,
        enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
        description: "Optional category filter.",
      },
    },
  },
};

const recordWalletTradePnlDeclaration: FunctionDeclaration = {
  name: "record_wallet_trade_pnl",
  description:
    "Records a realized trade profit or loss in the user's Paper Wallet, updates the wallet balance, drawdown, and loss streak, logs the trade outcome in the Paper Journal, and recalculates Live-Trade Readiness. Use this whenever the user tells you how much money they made or lost on a trade.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      kind: {
        type: Type.STRING,
        enum: ["profit", "loss"],
        description: "Whether the trade ended in a profit or a loss.",
      },
      amountUsd: {
        type: Type.NUMBER,
        description: "Positive dollar amount of the profit or loss (e.g. 250 for $250).",
      },
      symbol: {
        type: Type.STRING,
        description: "Optional traded symbol e.g. BTCUSDT, XAUUSD, AAPL.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Optional chart timeframe e.g. 15m, 1h, 4h, 1d.",
      },
      notes: {
        type: Type.STRING,
        description: "Optional notes on what went right or wrong on the trade.",
      },
      lesson: {
        type: Type.STRING,
        description: "Optional concise trading lesson to save into AI Memory if the user explained a mistake or winning habit.",
      },
    },
    required: ["kind", "amountUsd"],
  },
};

const updateWalletBalanceDeclaration: FunctionDeclaration = {
  name: "update_wallet_balance",
  description:
    "Edits the Paper Wallet balance directly when the user asks to set, deposit, withdraw, or reset their paper account equity.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        enum: ["set_balance", "deposit", "withdraw", "reset"],
        description: "How to modify the wallet balance.",
      },
      amountUsd: {
        type: Type.NUMBER,
        description: "Dollar amount for the operation.",
      },
      note: {
        type: Type.STRING,
        description: "Optional explanation for the wallet ledger.",
      },
    },
    required: ["action", "amountUsd"],
  },
};

const getWalletAndLiveReadinessDeclaration: FunctionDeclaration = {
  name: "get_wallet_and_live_readiness",
  description:
    "Returns the full Paper Wallet balance, net P&L, profit factor, max drawdown, consecutive losses, recent ledger transactions, and the 5-gate Live-Trade Readiness scorecard to decide whether the user should stay on paper trading or deploy small live capital.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const checkOpenSetupsOutcomesDeclaration: FunctionDeclaration = {
  name: "check_open_setups_outcomes",
  description:
    "Checks live OHLCV price candles against all OPEN Paper Journal setups' Entry, Stop-Loss, and Take-Profit levels, automatically grading any hit setups as WON, LOST, or SAVED_BY_WAIT and updating the Paper Wallet and AI Memory.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const getBrokerSyncStatusDeclaration: FunctionDeclaration = {
  name: "get_broker_sync_status",
  description:
    "Checks whether read-only exchange API credentials (Bybit / Binance) are configured on the server and summarizes broker CSV import capabilities (MT5, Exness, Bybit, Binance).",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

export interface WalletUpdateSummary {
  transaction: PaperWalletTransaction;
  wallet: PaperWalletState;
  liveReadiness: LiveReadinessReport;
}

function buildEarlierSessionDigest(
  olderTurns: Array<{ role: "user" | "assistant"; content: string }>
): string {
  if (olderTurns.length === 0) return "";
  const lines: string[] = [];
  for (let i = 0; i < olderTurns.length; i++) {
    const t = olderTurns[i];
    const compact = t.content.replace(/\s+/g, " ").trim();
    if (!compact) continue;
    const isRuleOrPnl =
      /\b(always|never|rule|prefer|risk|bybit|mt5|exness|made|lost|profit|loss|balance|wallet)\b/i.test(compact);
    const limit = isRuleOrPnl ? 240 : 140;
    lines.push(`- Turn ${i + 1} (${t.role === "user" ? "User" : "AI"}): ${compact.slice(0, limit)}`);
  }
  // Keep up to 24 condensed points covering early rules & milestones
  if (lines.length > 24) {
    return [
      ...lines.slice(0, 10),
      `- ... (${lines.length - 20} intermediate turns omitted) ...`,
      ...lines.slice(-10),
    ].join("\n");
  }
  return lines.join("\n");
}

export async function runResearchChatTurn(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  latestContext?: { brief?: HybridBrief; quant?: ConfluenceReport; htfQuant?: ConfluenceReport };
  accountBalance?: number;
  sessionId?: string;
}): Promise<{
  reply: string;
  brief?: HybridBrief;
  quant?: ConfluenceReport;
  htfQuant?: ConfluenceReport;
  scanResults?: WatchlistScanItem[];
  backtest?: BacktestOutput;
  sources?: GroundedSource[];
  walletUpdate?: WalletUpdateSummary;
  wallet: PaperWalletState;
  liveReadiness: LiveReadinessReport;
  toolsUsed: string[];
  providerMeta?: ProviderExecutionMeta;
}> {
  const liveWallet = getWalletSummary();
  const userProfile = getCurrentUserProfile();
  const userRiskPct = userProfile?.defaultRiskPct ?? 1.0;
  const accountBalance = liveWallet.balance > 0 ? liveWallet.balance : Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 100;
  const maxRiskUsd = Number(((accountBalance * userRiskPct) / 100).toFixed(2));

  const declarations: FunctionDeclaration[] = [
    analyzeMarketSymbolDeclaration,
    analyzeIctMarketDeclaration,
    scanMarketWatchlistDeclaration,
    runQuickBacktestDeclaration,
    getPaperJournalSummaryDeclaration,
    saveTradingMemoryDeclaration,
    recallTradingMemoriesDeclaration,
    recordWalletTradePnlDeclaration,
    updateWalletBalanceDeclaration,
    getWalletAndLiveReadinessDeclaration,
    checkOpenSetupsOutcomesDeclaration,
    getBrokerSyncStatusDeclaration,
  ];

  const contextSnippets: string[] = [];
  if (params.latestContext?.brief) {
    contextSnippets.push(
      `Active Brief Context (${params.latestContext.brief.symbolAndTimeframe}): Action=${params.latestContext.brief.suggestedAction}, Combined=${params.latestContext.brief.combinedBias}, Confidence=${params.latestContext.brief.confidence}.`
    );
  }
  if (params.latestContext?.quant) {
    const q = params.latestContext.quant;
    contextSnippets.push(
      `Active Quant Snapshot (${q.symbol} ${q.timeframe}): Price=${q.lastPrice}, QuantBias=${q.quantBias}, RSI14=${q.indicators.rsi14}, ADX14=${q.indicators.adx14.adx}, Structure=${q.structure.trend}, PDH=${q.institutional.pdh}, PDL=${q.institutional.pdl}.`
    );
  }

  const persistentMemoryContext = buildCrossSessionLearningContext({
    focusSymbol: params.latestContext?.quant?.symbol,
    excludeSessionId: params.sessionId,
  });

  const olderTurns = params.history.length > 12 ? params.history.slice(0, -12) : [];
  const earlierDigest = buildEarlierSessionDigest(olderTurns);
  const recentHistory = params.history
    .slice(-12)
    .map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.content}`)
    .join("\n\n");

  const fullUserPrompt = `${contextSnippets.length ? `Current Workspace Context:\n${contextSnippets.join("\n")}\n\n` : ""}Persistent Convex Memory, Past Mistakes & Previous Chats:\n${persistentMemoryContext}\n\n${
    earlierDigest ? `Earlier Turns Digest (Turns 1–${olderTurns.length} of this session):\n${earlierDigest}\n\n` : ""
  }${recentHistory ? `Recent Conversation (Last ${Math.min(12, params.history.length)} Turns):\n${recentHistory}\n\n` : ""}Current Date: ${new Date().toISOString().slice(0, 10)}
Trader Wallet Equity: $${accountBalance.toFixed(2)} (${userRiskPct}% target risk per trade = $${maxRiskUsd.toFixed(2)})

User Message: ${params.message}`;

  const systemInstruction = `You are DPX Trading Signals, an elite institutional trading research AI assistant and patient mentor with persistent long-term memory.
You have live tools:
- googleSearch: use this whenever the user asks for market news, earnings, macro catalysts, stock/crypto headlines, or investment/market recommendations.
- analyze_market_symbol: use this whenever a specific stock, crypto, or forex symbol is mentioned for trade analysis, Buy/Sell/Wait guidance, or technical levels.
- analyze_ict_market: use this whenever the user asks for ICT (Inner Circle Trader) analysis, Order Blocks, Fair Value Gaps (FVG), Liquidity Sweeps, OTE, Judas Swing, Power of Three (AMD), Kill Zones, or exact instrument lot/position sizing.
- scan_market_watchlist: use this whenever the user asks which crypto or stocks are bullish/bearish, what to trade/invest in, or wants market ideas ranked by live technical confluence.
- run_quick_backtest: use this when the user asks to test a strategy historically (supports Long+Short, ATR stop-loss & R:R take-profit brackets, ICT FVG/OB/Combined & Traditional strategies, and up to 1500 bars).
- get_paper_journal_summary: use this when the user asks about their paper trading performance.
- check_open_setups_outcomes: use this when the user asks to check/grade their open setups against live market prices.
- get_broker_sync_status: use this when the user asks about syncing live fills from MetaTrader 5, Exness, Bybit, or Binance.
- record_wallet_trade_pnl: ALWAYS call this immediately whenever the user reports making a profit or taking a loss (in $ or %) on a trade (e.g. "I made $180 on BTC", "lost $95 on gold", "closed at +$400"). If they give a %, convert it using the current Paper Wallet balance. Confirm the old -> new wallet balance, updated net P&L, and whether they are closer to or blocked from Live Trading!
- update_wallet_balance: call this when the user asks to set, deposit, withdraw, or reset their Paper Wallet balance (starting from $15 or any custom amount).
- get_wallet_and_live_readiness: call this whenever the user asks whether they are ready to trade live/real money, asks about their wallet balance, drawdown, profit factor, or wants a paper-to-live readiness audit.
- save_trading_memory: use this whenever the user states a personal trading rule/preference (e.g. "remember I use Bybit", "I always risk 1%"), shares a mistake they made, or reaches a key lesson worth remembering in future chats!
- recall_trading_memories: use this when the user asks about past mistakes, previous chats, learned lessons, or patterns across sessions.

Rules:
1. NEVER invent prices, indicator values, wallet numbers, broker fills, or news headlines. Always call the real tools and cite the real numbers returned.
2. Check Persistent Memory, Trader Wallet Drawdown ($${accountBalance.toFixed(2)} balance, ${userRiskPct}% = $${maxRiskUsd.toFixed(2)} risk), and Past Mistakes before giving any trade setup:
   - ALWAYS size signals, fractional crypto units, or micro/cent lot advice for the user's exact $${accountBalance.toFixed(2)} wallet balance (even for small $15–$100 accounts). If minimum 0.01 forex lots exceed ${userRiskPct}% risk, warn clearly and recommend cent/nano accounts or fractional crypto.
   - If the wallet has 3+ consecutive losses or drawdown > 10%, proactively warn the user about tilt/drawdown and recommend smaller paper risk or pausing.
   - If a setup resembles a past mistake from the Paper Journal or stored memories, explicitly warn the user so they avoid repeating it.
3. When the user asks whether to go live / use real money, be strictly objective using the 5-gate Live-Trade Readiness scorecard (15+ closed trades, Profit Factor >= 1.25, positive net profit, Max Drawdown <= 15%, < 3 consecutive losses). Never encourage live trading when gates fail.
4. When analyzing a trade or recommending a stock/crypto idea, ALWAYS teach the user:
   - What tools/indicators you ran and what they showed (Market Structure BOS/CHOCH, SMC Liquidity PDH/PDL/FVG/OB/Premium-Discount, EMA 20/50/200, RSI, MACD, ADX, ATR, OBV, VWAP, Volume Profile POC, Fibonacci, Higher-Timeframe alignment).
   - WHY price is likely to move that way (market mechanics, liquidity sweep, momentum, or catalyst).
   - A clear Buy / Sell / Wait stance with Entry Zone, Stop-Loss invalidation, Target, Risk-to-Reward, and step-by-step how to enter on **MetaTrader 5 (MT5)**, **Bybit**, **Exness**, and general trading apps sized specifically to their $${accountBalance.toFixed(2)} wallet (${userRiskPct}% = $${maxRiskUsd.toFixed(2)} risk).
5. FIRM 80–100% INSTITUTIONAL DISCIPLINE: Never force weak trades, never fabricate certainty, and never guarantee outcomes. Only advocate Buy/Sell when High-Conviction (80%+) ICT/SMC + Quant + HTF + >= 2.0:1 R:R cleanly align. If the setup is weak, choppy, counter-HTF, overextended, or unlikely to work out cleanly, firmly tell the user **"DO NOT TRADE THIS SETUP (Stand Aside)"** and explain why waiting protects their capital. Always note gently that all signals are analytical research, not guaranteed financial advice.`;

  let latestQuant: ConfluenceReport | undefined;
  let latestHtfQuant: ConfluenceReport | undefined;
  let latestScanResults: WatchlistScanItem[] | undefined;
  let latestBacktest: BacktestOutput | undefined;
  let latestWalletUpdate: WalletUpdateSummary | undefined;
  const toolsUsed = new Set<string>();

  const chatRes = await runProviderChatWithTools({
    systemInstruction,
    userPrompt: fullUserPrompt,
    declarations,
    allowGoogleSearch: true,
    executeTool: async (name, args) => {
      if (name === "analyze_market_symbol") {
        const sym = String(args.symbol || "BTCUSDT").trim();
        const tf = normalizeTimeframe(String(args.timeframe || "4h"));
        const ex = (["auto", "binance", "okx", "bybit", "gate", "oanda", "finnhub", "twelvedata", "yahoo"].includes(String(args.exchange))
          ? String(args.exchange)
          : "auto") as PreferredExchange;
        const [baseData, htfData] = await Promise.all([
          fetchMarketOHLCV(sym, tf, 240, ex),
          fetchMarketOHLCV(sym, higherTimeframeOf(tf), 200, ex),
        ]);
        latestQuant = analyzeConfluence({
          symbol: baseData.instrument.display,
          timeframe: baseData.timeframe,
          source: baseData.source,
          bars: baseData.bars,
        });
        latestHtfQuant = analyzeConfluence({
          symbol: htfData.instrument.display,
          timeframe: htfData.timeframe,
          source: htfData.source,
          bars: htfData.bars,
        });
        toolsUsed.add(`Analyze ${latestQuant.symbol} ${latestQuant.timeframe.toUpperCase()} + ${latestHtfQuant.timeframe.toUpperCase()} HTF`);
        return summarizeQuantForPrompt(latestQuant, latestHtfQuant);
      }
      if (name === "analyze_ict_market") {
        const sym = String(args.symbol || "BTCUSDT").trim();
        const tf = String(args.timeframe || "4h").trim();
        const riskPct = Number(args.riskPct) > 0 ? Number(args.riskPct) : userRiskPct;
        const accountCurrency = typeof args.accountCurrency === "string" ? args.accountCurrency : (userProfile?.accountCurrency || "USD");
        const modeRaw = String(args.analysisMode || userProfile?.preferredAnalysisMode || "ict_smc").toLowerCase();
        const analysisMode = (["ict_only", "smc_only", "ict_smc", "existing", "all_combined"].includes(modeRaw)
          ? modeRaw
          : "ict_smc") as "ict_only" | "smc_only" | "ict_smc" | "existing" | "all_combined";
        const ictReport = await runLiveIctAnalysis({
          symbol: sym,
          timeframe: tf,
          accountBalance,
          riskPct,
          accountCurrency,
          analysisMode,
        });
        latestQuant = ictReport.quant;
        toolsUsed.add(`Unified ICT+SMC (${ictReport.symbol} ${ictReport.timeframe.toUpperCase()})`);
        return {
          symbol: ictReport.symbol,
          timeframe: ictReport.timeframe,
          analysisMode,
          lastPrice: ictReport.lastPrice,
          htfBias: ictReport.htfBias,
          dailyBias: ictReport.dailyBias,
          weeklyBias: ictReport.weeklyBias,
          marketStructure: ictReport.marketStructure,
          smcAnalysis: ictReport.smcAnalysis,
          methodologyComparison: ictReport.methodologyComparison,
          liquidity: {
            pdh: ictReport.liquidity.pdh,
            pdl: ictReport.liquidity.pdl,
            pwh: ictReport.liquidity.pwh,
            pwl: ictReport.liquidity.pwl,
            nearestTarget: ictReport.liquidity.nearestTarget,
            sweeps: ictReport.liquidity.sweeps.slice(0, 3),
          },
          activeFvgs: ictReport.imbalances.fvgs.filter((f) => !f.mitigated).slice(-4),
          activeOrderBlocks: ictReport.institutionalZones.orderBlocks.filter((o) => !o.mitigated).slice(-4),
          premiumDiscount: ictReport.premiumDiscount,
          sessions: ictReport.sessions,
          advanced: ictReport.advanced,
          setup: ictReport.setup,
        };
      }
      if (name === "scan_market_watchlist") {
        const cat = (["crypto", "stocks", "forex", "all"].includes(String(args.category))
          ? String(args.category)
          : "crypto") as AssetWatchlistCategory;
        const tf = String(args.timeframe || (cat === "stocks" ? "1d" : "4h"));
        const scan = await scanMarketWatchlist(cat, tf);
        latestScanResults = scan.items;
        toolsUsed.add(`Live Watchlist Scanner (${cat.toUpperCase()} ${scan.timeframe.toUpperCase()})`);
        return scan;
      }
      if (name === "run_quick_backtest") {
        const sym = String(args.symbol || "BTCUSDT");
        const tf = String(args.timeframe || "1d");
        const strat = ([
          "ema_crossover",
          "rsi_pullback",
          "atr_breakout",
          "trend_discount",
          "ict_fvg_sweep",
          "ict_ob_ote",
          "ict_combined",
        ].includes(String(args.strategy))
          ? String(args.strategy)
          : "trend_discount") as StrategyId;
        const direction = (["both", "long", "short"].includes(String(args.direction))
          ? String(args.direction)
          : "both") as BacktestDirection;
        latestBacktest = await runLiveBacktest({
          symbol: sym,
          timeframe: tf,
          strategy: strat,
          initialCapital: accountBalance,
          direction,
          bars: Number(args.bars) > 0 ? Number(args.bars) : 750,
          stopLossAtrMult: Number.isFinite(Number(args.stopLossAtrMult)) ? Number(args.stopLossAtrMult) : undefined,
          takeProfitRR: Number.isFinite(Number(args.takeProfitRR)) ? Number(args.takeProfitRR) : undefined,
        });
        toolsUsed.add(`Historical Backtest (${latestBacktest.symbol} · ${strat} · ${direction})`);
        return {
          symbol: latestBacktest.symbol,
          timeframe: latestBacktest.timeframe,
          strategy: latestBacktest.strategy,
          direction: latestBacktest.direction,
          bars_tested: latestBacktest.bars_tested,
          config: latestBacktest.config,
          metrics: latestBacktest.metrics,
        };
      }
      if (name === "get_paper_journal_summary") {
        toolsUsed.add("Paper Trade Journal Audit");
        return {
          stats: computeJournalStats(),
          recentEntries: listJournalEntries().slice(0, 6),
        };
      }
      if (name === "save_trading_memory") {
        const category = (
          ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
            String(args.category)
          )
            ? String(args.category)
            : "market_insight"
        ) as MemoryCategory;
        const saved = addMemory({
          category,
          symbol: String(args.symbol || "GLOBAL"),
          timeframe: String(args.timeframe || "ALL"),
          title: String(args.title || "Saved Trading Lesson").slice(0, 120),
          lesson: String(args.lesson || "").slice(0, 600),
          mistakeTag: typeof args.mistakeTag === "string" ? args.mistakeTag : undefined,
          sourceType: "chat_memory",
          sourceRefId: params.sessionId,
          importance: Number(args.importance) || 4,
        });
        toolsUsed.add(`Saved Convex Memory (${saved.symbol})`);
        return { saved };
      }
      if (name === "recall_trading_memories") {
        const sym = typeof args.symbol === "string" ? args.symbol : undefined;
        const cat = ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
          String(args.category)
        )
          ? (String(args.category) as MemoryCategory)
          : undefined;
        toolsUsed.add("Recalled Convex Memories & Past Chats");
        return {
          memories: listMemories({ symbol: sym, category: cat }).slice(0, 15),
          crossSessionSummary: buildCrossSessionLearningContext({
            focusSymbol: sym,
            excludeSessionId: params.sessionId,
          }),
        };
      }
      if (name === "record_wallet_trade_pnl") {
        const kind = args.kind === "loss" ? "loss" : "profit";
        const amountUsd = Number(args.amountUsd);
        const sym = typeof args.symbol === "string" ? args.symbol.trim() : undefined;
        const tf = typeof args.timeframe === "string" ? args.timeframe.trim() : undefined;
        const notes = typeof args.notes === "string" ? args.notes.trim() : undefined;
        const res = recordWalletTradePnl({
          kind,
          amountUsd,
          symbol: sym,
          timeframe: tf,
          note: notes,
          source: "ai_chat",
        });
        if (typeof args.lesson === "string" && args.lesson.trim()) {
          addMemory({
            category: kind === "loss" ? "mistake_lesson" : "winning_pattern",
            symbol: sym ? sym.toUpperCase() : "GLOBAL",
            timeframe: tf || "ALL",
            title: `${sym ? `${sym.toUpperCase()} ` : ""}${kind === "loss" ? "Loss" : "Profit"} Lesson ($${Math.abs(amountUsd).toFixed(2)})`,
            lesson: args.lesson.trim().slice(0, 600),
            mistakeTag: kind === "loss" ? "wallet_loss_review" : undefined,
            sourceType: "chat_memory",
            sourceRefId: res.transaction.id,
            importance: kind === "loss" ? 5 : 4,
          });
        }
        const liveReadiness = computeLiveReadiness();
        latestWalletUpdate = {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
        };
        toolsUsed.add(
          `Paper Wallet (${kind === "profit" ? "+" : "-"}$${Math.abs(amountUsd).toFixed(2)} -> $${res.wallet.balance.toFixed(2)})`
        );
        return {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
          linkedJournalEntry: res.journalEntry ?? null,
        };
      }
      if (name === "update_wallet_balance") {
        const action = ["set_balance", "deposit", "withdraw", "reset"].includes(String(args.action))
          ? (String(args.action) as "set_balance" | "deposit" | "withdraw" | "reset")
          : "set_balance";
        const amountUsd = Number(args.amountUsd);
        const note = typeof args.note === "string" ? args.note.trim() : undefined;
        const res = updateWalletBalance({
          action,
          amountUsd,
          note,
          source: "ai_chat",
        });
        const liveReadiness = computeLiveReadiness();
        latestWalletUpdate = {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
        };
        toolsUsed.add(`Paper Wallet (${action} -> $${res.wallet.balance.toFixed(2)})`);
        return {
          transaction: res.transaction,
          wallet: res.wallet,
          liveReadiness,
        };
      }
      if (name === "get_wallet_and_live_readiness") {
        const wallet = getWalletSummary();
        const liveReadiness = computeLiveReadiness();
        toolsUsed.add(`Live-Trade Readiness Audit (${liveReadiness.score}/100)`);
        return {
          wallet,
          journalStats: computeJournalStats(),
          liveReadiness,
        };
      }
      if (name === "check_open_setups_outcomes") {
        const summary = await checkAllOpenJournalSetups();
        toolsUsed.add(`Auto Outcome Tracker (${summary.updatedCount} graded)`);
        return {
          ...summary,
          wallet: getWalletSummary(),
          liveReadiness: computeLiveReadiness(),
        };
      }
      if (name === "get_broker_sync_status") {
        toolsUsed.add("Broker & Exchange Sync Status");
        return {
          readOnlyApi: getExchangeSyncStatus(),
          csvSupportedBrokers: ["MetaTrader 5", "Exness", "Bybit", "Binance", "Generic CSV"],
          note: "Users can upload CSV trade exports directly in the Paper Journal tab, or configure read-only BYBIT_API_KEY / BINANCE_API_KEY in Settings > Secrets.",
        };
      }
      return { error: `Unknown tool: ${name}` };
    },
  });

  if (chatRes.sources.length > 0) {
    toolsUsed.add("Google Search (Live News & Web)");
  }

  let structuredBrief: HybridBrief | undefined;
  const wantsTradeDecision = /\b(buy|sell|long|short|trade|setup|analy[sz]e|entry|signal|should i)\b/i.test(
    params.message
  );
  if (latestQuant && wantsTradeDecision && !latestScanResults) {
    try {
      const currentWalletBalance = getWalletSummary().balance || accountBalance;
      const synthOut = await synthesizeBriefFromQuant({
        resolvedSymbol: latestQuant.symbol,
        resolvedTf: latestQuant.timeframe,
        quant: latestQuant,
        htfQuant: latestHtfQuant ?? null,
        userMessage: params.message,
        accountBalance: currentWalletBalance,
        sessionId: params.sessionId,
      });
      structuredBrief = synthOut.brief;
    } catch {
      // Non-fatal: conversational reply already contains the full analysis
    }
  }

  return {
    reply: chatRes.text || "Analysis complete.",
    brief: structuredBrief,
    quant: latestQuant,
    htfQuant: latestHtfQuant,
    scanResults: latestScanResults,
    backtest: latestBacktest,
    sources: chatRes.sources.length > 0 ? chatRes.sources : undefined,
    walletUpdate: latestWalletUpdate,
    wallet: getWalletSummary(),
    liveReadiness: computeLiveReadiness(),
    toolsUsed: Array.from(toolsUsed),
    providerMeta: chatRes.providerMeta,
  };
}

export async function recordTradeOutcomeMemory(entry: JournalEntry): Promise<TradingMemory | null> {
  if (entry.outcome === "OPEN") return null;

  const isLoss = entry.outcome === "LOST";
  const isWinOrWait = entry.outcome === "WON" || entry.outcome === "SAVED_BY_WAIT";
  const defaultCategory: MemoryCategory = isLoss
    ? "mistake_lesson"
    : isWinOrWait
      ? "winning_pattern"
      : "market_insight";

  const deterministicTitle = isLoss
    ? `${entry.symbol} ${entry.timeframe} Loss Post-Mortem (${entry.pnlPct}%)`
    : entry.outcome === "SAVED_BY_WAIT"
      ? `${entry.symbol} ${entry.timeframe} Saved By Wait`
      : `${entry.symbol} ${entry.timeframe} ${entry.outcome} (${entry.pnlPct >= 0 ? "+" : ""}${entry.pnlPct}%)`;

  const deterministicLesson = isLoss
    ? `${entry.action} setup on ${entry.symbol} (${entry.timeframe}) ended LOST (${entry.pnlPct}%). Visual=${entry.visualBias}, Quant=${entry.quantBias}, Aligned=${entry.aligned}. ${
        !entry.aligned
          ? "Avoid taking trades when Visual and Quantitative biases conflict. "
          : ""
      }${entry.notes ? `Trader notes: ${entry.notes}` : "Re-check HTF ceiling/floor and invalidation before next entry."}`
    : `${entry.action} setup on ${entry.symbol} (${entry.timeframe}) finished ${entry.outcome} (${entry.pnlPct >= 0 ? "+" : ""}${entry.pnlPct}%). Visual=${entry.visualBias}, Quant=${entry.quantBias}, Aligned=${entry.aligned}. ${entry.notes || ""}`.trim();

  const hasAnyProvider = (
    ["gemini", "openrouter", "groq", "openai", "xai", "anthropic"] as const
  ).some((id) => isProviderConfigured(id));

  if (!hasAnyProvider) {
    return addMemory({
      category: defaultCategory,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: deterministicTitle,
      lesson: deterministicLesson,
      mistakeTag: isLoss && !entry.aligned ? "visual_quant_conflict" : isLoss ? "loss_review" : undefined,
      sourceType: "journal_review",
      sourceRefId: entry.id,
      importance: isLoss ? 5 : 4,
    });
  }

  try {
    const { data: parsed } = await runProviderStructuredJson<{
      title: string;
      lesson: string;
      mistakeTag?: string;
      importance: number;
    }>({
      label: "Post-mortem memory generator",
      systemInstruction: "Summarize closed paper trade outcomes into crisp, actionable trading memory rules.",
      userPrompt: `Create a concise, practical trading memory lesson from this closed Paper Journal trade:
${JSON.stringify(entry, null, 2)}

If outcome is LOST, identify the sharpest root mistake or risk guardrail to remember next time.
If outcome is WON or SAVED_BY_WAIT, summarize the repeatable winning habit.`,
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

    return addMemory({
      category: defaultCategory,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: parsed.title || deterministicTitle,
      lesson: parsed.lesson || deterministicLesson,
      mistakeTag: parsed.mistakeTag || (isLoss ? "loss_review" : undefined),
      sourceType: "journal_review",
      sourceRefId: entry.id,
      importance: parsed.importance || (isLoss ? 5 : 4),
    });
  } catch {
    return addMemory({
      category: defaultCategory,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: deterministicTitle,
      lesson: deterministicLesson,
      mistakeTag: isLoss && !entry.aligned ? "visual_quant_conflict" : isLoss ? "loss_review" : undefined,
      sourceType: "journal_review",
      sourceRefId: entry.id,
      importance: isLoss ? 5 : 4,
    });
  }
}

export async function distillMemoriesFromChatsAndJournal(): Promise<TradingMemory[]> {
  const sessions = listAgentSessions().slice(0, 8);
  const journal = listJournalEntries().slice(0, 15);
  const existing = listMemories().slice(0, 15);

  const chatDigest = sessions
    .map((s) => {
      const lines = s.turns
        .slice(-6)
        .map((t) => `${t.role.toUpperCase()}: ${t.content.replace(/\s+/g, " ").slice(0, 220)}`)
        .join("\n");
      return lines ? `Session "${s.title}" (${s.id}):\n${lines}` : "";
    })
    .filter(Boolean)
    .join("\n\n");

  if (!chatDigest && journal.length === 0) {
    return [];
  }

  const { data: parsed } = await runProviderStructuredJson<{
    extracted: Array<{
      category: MemoryCategory;
      symbol: string;
      timeframe: string;
      title: string;
      lesson: string;
      mistakeTag?: string;
      importance: number;
    }>;
  }>({
    label: "Memory distiller",
    systemInstruction: "Extract concise, non-duplicate trading lessons and preferences from user history.",
    userPrompt: `Review the user's recent chats and paper journal trades below, and extract 1 to 4 NEW, specific, non-duplicate memories the AI should remember going forward (mistakes to avoid, user preferences/platforms like MT5/Bybit/Exness, winning patterns, or symbol-specific insights).

Existing Memories (do not duplicate these):
${JSON.stringify(existing.map((m) => ({ symbol: m.symbol, title: m.title })), null, 2)}

Paper Journal:
${JSON.stringify(journal, null, 2)}

Previous Chats:
${chatDigest}`,
    geminiSchema: {
      type: Type.OBJECT,
      properties: {
        extracted: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
              },
              symbol: { type: Type.STRING },
              timeframe: { type: Type.STRING },
              title: { type: Type.STRING },
              lesson: { type: Type.STRING },
              mistakeTag: { type: Type.STRING },
              importance: { type: Type.NUMBER },
            },
            required: ["category", "symbol", "timeframe", "title", "lesson", "importance"],
          },
        },
      },
      required: ["extracted"],
    },
  });

  const added: TradingMemory[] = [];
  for (const item of parsed.extracted ?? []) {
    added.push(
      addMemory({
        category: item.category,
        symbol: item.symbol || "GLOBAL",
        timeframe: item.timeframe || "ALL",
        title: item.title,
        lesson: item.lesson,
        mistakeTag: item.mistakeTag,
        sourceType: "chat_memory",
        importance: item.importance || 4,
      })
    );
  }
  return added;
}
