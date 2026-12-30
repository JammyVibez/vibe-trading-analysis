export type NewsEventCategory =
  | "CPI"
  | "Core CPI"
  | "NFP"
  | "Unemployment"
  | "FOMC"
  | "Interest Rate"
  | "Central Bank"
  | "GDP"
  | "PPI"
  | "PCE"
  | "Retail Sales"
  | "PMI"
  | "Macro";

export type ExecutionTimingVerdict =
  | "Enter immediately"
  | "Wait for price confirmation"
  | "Wait for volatility to settle"
  | "Avoid trading";

export type NewsSignalLifecycleStatus =
  | "monitoring"
  | "waiting_confirmation"
  | "active"
  | "tp_hit"
  | "sl_hit"
  | "invalidated"
  | "expired";

export type MacroSurpriseDirection = "beat" | "miss" | "inline" | "pending" | "insufficient_data";

export type PolicyImplication = "hawkish" | "dovish" | "neutral" | "mixed" | "pending";

export interface MacroSurpriseAssessment {
  category: NewsEventCategory;
  currency: string;
  actualValue?: string;
  forecastValue?: string;
  previousValue?: string;
  revisedPreviousValue?: string;
  actualNum: number | null;
  forecastNum: number | null;
  previousNum: number | null;
  revisedPreviousNum: number | null;
  actualVsForecastDelta: number | null;
  actualVsForecastPct: number | null;
  previousRevisionDelta: number | null;
  revisionConflict: boolean;
  isInvertedIndicator: boolean;
  surprise: MacroSurpriseDirection;
  surpriseStrength: "strong" | "moderate" | "mild" | "none";
  policyImplication: PolicyImplication;
  currencyBias: "Bullish" | "Bearish" | "Neutral";
  hasSufficientData: boolean;
  insufficientDataReason?: string;
  summary: string;
  marketExpectationNote: string;
}

export interface AffectedInstrumentAssessment {
  symbol: string;
  assetClass: "Forex" | "Commodities" | "Indices" | "Crypto" | "Bonds";
  expectedDirection: "Bullish" | "Bearish" | "Neutral";
  sensitivity: "high" | "medium";
  rationale: string;
}

export interface LiveTechnicalInput {
  symbol: string;
  timeframe: string;
  currentPrice: number | null;
  direction: "BUY" | "SELL" | "WAIT" | "NO TRADE";
  htfBias?: "Bullish" | "Bearish" | "Neutral" | string;
  entryZone?: string;
  stopLoss?: string;
  takeProfit1?: string;
  takeProfit2?: string;
  takeProfit3?: string;
  riskRewardRatio?: string | number;
  confidenceScore?: number;
  structureNote?: string;
  liquiditySwept?: boolean;
  spreadBps?: number | null;
  volatilityRatio?: number | null; // current ATR / baseline ATR
  dataAvailable: boolean;
}

export interface ExecutionTimingDecision {
  verdict: ExecutionTimingVerdict;
  actionDirection: "BUY" | "SELL" | "NO TRADE";
  confidenceScore: number;
  validityMinutes: number;
  expiresAtUtc: string;
  expectedMarketReaction: string;
  fundamentalReasoning: string;
  technicalReasoning: string;
  spreadVolatilityNote: string;
  timingReason: string;
  insufficientDataReason?: string;
  lifecycleStatus: NewsSignalLifecycleStatus;
}

export interface NewsSignalLifecycleCheck {
  nextStatus: NewsSignalLifecycleStatus;
  changed: boolean;
  reason: string;
  priceChangePct: number | null;
  shouldNotify: boolean;
}

/**
 * Pure numeric parser for macro release strings such as "3.2%", "256K", "-0.4%", "$1.2B".
 */
export function parseMacroNumber(raw?: string): number | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw
    .trim()
    .replace(/[,%\s$€£¥]/g, "")
    .replace(/[KMBT]$/i, (m) => {
      const upper = m.toUpperCase();
      if (upper === "K") return "e3";
      if (upper === "M") return "e6";
      if (upper === "B") return "e9";
      if (upper === "T") return "e12";
      return "";
    });
  const match = cleaned.match(/^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

/**
 * Parses price values or entry zones like "1.0840 - 1.0855" into a numeric midpoint/bounds.
 */
export function parsePriceBounds(raw?: string): { low: number; high: number; mid: number } | null {
  if (!raw || typeof raw !== "string") return null;
  const matches = raw.replace(/,/g, "").match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  if (nums.length === 1) {
    return { low: nums[0], high: nums[0], mid: nums[0] };
  }
  const low = Math.min(nums[0], nums[1]);
  const high = Math.max(nums[0], nums[1]);
  return { low, high, mid: (low + high) / 2 };
}

/**
 * Parses risk-to-reward string like "1:2.5" or "2.5R" into a numeric reward multiple.
 */
export function parseRiskRewardValue(rr?: string | number): number | null {
  if (typeof rr === "number") return Number.isFinite(rr) && rr > 0 ? rr : null;
  if (!rr || typeof rr !== "string") return null;
  const colonMatch = rr.match(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
  if (colonMatch) {
    const risk = Number(colonMatch[1]);
    const reward = Number(colonMatch[2]);
    if (risk > 0 && reward > 0) return reward / risk;
  }
  const rMatch = rr.match(/(\d+(?:\.\d+)?)\s*R\b/i);
  if (rMatch) {
    const val = Number(rMatch[1]);
    return val > 0 ? val : null;
  }
  const plain = Number(rr.replace(/[^0-9.]/g, ""));
  return Number.isFinite(plain) && plain > 0 ? plain : null;
}

/**
 * Classifies economic calendar titles into the full set of monitored high-impact categories
 * (including PCE, Core CPI, CPI, PPI, NFP, Unemployment Claims, FOMC, Interest Rate,
 * Central Bank Speeches, GDP, Retail Sales, and PMI).
 */
export function classifyEconomicEvent(title: string): NewsEventCategory {
  const t = title.toLowerCase();
  if (/\bpce\b|personal consumption expenditures/.test(t)) return "PCE";
  if (/core cpi/.test(t)) return "Core CPI";
  if (/\bcpi\b|consumer price index|inflation rate/.test(t)) return "CPI";
  if (/non-farm|nonfarm|\bnfp\b|payrolls/.test(t)) return "NFP";
  if (/unemployment rate|jobless claims|unemployment claims|initial claims|continuing claims/.test(t)) {
    return "Unemployment";
  }
  if (/fomc|federal funds rate/.test(t)) return "FOMC";
  if (/rate decision|interest rate|official bank rate|main refinancing|cash rate|policy rate/.test(t)) {
    return "Interest Rate";
  }
  if (/powell|lagarde|bailey|ueda|macklem|bullock|fed chair|ecb|boe|boj|central bank|monetary policy|speech|testifies|press conference/.test(t)) {
    return "Central Bank";
  }
  if (/\bgdp\b|gross domestic/.test(t)) return "GDP";
  if (/\bppi\b|producer price/.test(t)) return "PPI";
  if (/retail sales/.test(t)) return "Retail Sales";
  if (/\bpmi\b|purchasing managers|ism manufacturing|ism services/.test(t)) return "PMI";
  return "Macro";
}

export function isMajorMonitoredEvent(category: NewsEventCategory): boolean {
  return category !== "Macro";
}

/**
 * Indicators where a higher print than forecast typically signals labor weakness / dovish repricing.
 */
function isInvertedMacroIndicator(title: string, category: NewsEventCategory): boolean {
  if (category === "Unemployment") return true;
  const t = title.toLowerCase();
  return /unemployment|jobless claims|initial claims|continuing claims/.test(t);
}

/**
 * Analyzes actual vs forecast vs previous (and optional revised previous) to infer
 * central bank policy implications and nuanced surprise direction without simplistic assumptions.
 */
export function analyzeMacroReleaseSurprise(params: {
  title: string;
  currency: string;
  category?: NewsEventCategory;
  actualValue?: string;
  forecastValue?: string;
  previousValue?: string;
  revisedPreviousValue?: string;
}): MacroSurpriseAssessment {
  const currency = (params.currency || "USD").toUpperCase();
  const category = params.category || classifyEconomicEvent(params.title || "");
  const isInvertedIndicator = isInvertedMacroIndicator(params.title || "", category);

  const actualTrim = params.actualValue?.trim() || undefined;
  const forecastTrim = params.forecastValue?.trim() || undefined;
  const previousTrim = params.previousValue?.trim() || undefined;
  const revisedTrim = params.revisedPreviousValue?.trim() || undefined;

  const actualNum = parseMacroNumber(actualTrim);
  const forecastNum = parseMacroNumber(forecastTrim);
  const previousNum = parseMacroNumber(previousTrim);
  const revisedPreviousNum = parseMacroNumber(revisedTrim);

  const previousRevisionDelta =
    previousNum !== null && revisedPreviousNum !== null
      ? Number((revisedPreviousNum - previousNum).toFixed(4))
      : null;

  if (!actualTrim) {
    return {
      category,
      currency,
      forecastValue: forecastTrim,
      previousValue: previousTrim,
      revisedPreviousValue: revisedTrim,
      actualNum: null,
      forecastNum,
      previousNum,
      revisedPreviousNum,
      actualVsForecastDelta: null,
      actualVsForecastPct: null,
      previousRevisionDelta,
      revisionConflict: false,
      isInvertedIndicator,
      surprise: "pending",
      surpriseStrength: "none",
      policyImplication: "pending",
      currencyBias: "Neutral",
      hasSufficientData: false,
      insufficientDataReason: "Actual economic figure has not been released yet.",
      summary: `Pending release for ${params.title}. Consensus forecast: ${forecastTrim || "N/A"}, Previous: ${previousTrim || "N/A"}${revisedTrim ? ` (Revised: ${revisedTrim})` : ""}.`,
      marketExpectationNote:
        "Do not enter directional news trades before the official figure prints and initial liquidity settles.",
    };
  }

  // Non-numeric qualitative releases (e.g. speeches / statements)
  if (actualNum === null) {
    return {
      category,
      currency,
      actualValue: actualTrim,
      forecastValue: forecastTrim,
      previousValue: previousTrim,
      revisedPreviousValue: revisedTrim,
      actualNum: null,
      forecastNum,
      previousNum,
      revisedPreviousNum,
      actualVsForecastDelta: null,
      actualVsForecastPct: null,
      previousRevisionDelta,
      revisionConflict: false,
      isInvertedIndicator,
      surprise: "insufficient_data",
      surpriseStrength: "none",
      policyImplication: "neutral",
      currencyBias: "Neutral",
      hasSufficientData: false,
      insufficientDataReason:
        "Qualitative or non-numeric release — requires live price structure confirmation rather than automated surprise scoring.",
      summary: `Released: "${actualTrim}". Unable to score quantitative surprise automatically; rely on live market reaction and central bank tone.`,
      marketExpectationNote:
        "Central bank speeches and policy statements frequently cause two-sided whipsaws as traders parse forward guidance.",
    };
  }

  if (forecastNum === null) {
    return {
      category,
      currency,
      actualValue: actualTrim,
      forecastValue: forecastTrim,
      previousValue: previousTrim,
      revisedPreviousValue: revisedTrim,
      actualNum,
      forecastNum: null,
      previousNum,
      revisedPreviousNum,
      actualVsForecastDelta: null,
      actualVsForecastPct: null,
      previousRevisionDelta,
      revisionConflict: false,
      isInvertedIndicator,
      surprise: "insufficient_data",
      surpriseStrength: "none",
      policyImplication: "neutral",
      currencyBias: "Neutral",
      hasSufficientData: false,
      insufficientDataReason:
        "Missing verified consensus forecast — cannot measure surprise versus market expectations.",
      summary: `Actual printed ${actualTrim} (Previous: ${previousTrim || "N/A"}), but consensus forecast is unavailable so surprise cannot be verified.`,
      marketExpectationNote:
        "Markets price surprises relative to expectations, not the raw print alone. Await technical confirmation.",
    };
  }

  const delta = Number((actualNum - forecastNum).toFixed(4));
  const absDelta = Math.abs(delta);
  const pct =
    forecastNum !== 0 ? Number(((delta / Math.abs(forecastNum)) * 100).toFixed(2)) : null;

  // Determine inline threshold (0.05% for small percentages/rates, or 3% relative magnitude)
  const isTinyScale = Math.abs(forecastNum) <= 10;
  const inlineThreshold = isTinyScale ? 0.04 : Math.max(1, Math.abs(forecastNum) * 0.03);

  let surprise: MacroSurpriseDirection;
  if (absDelta <= inlineThreshold) {
    surprise = "inline";
  } else {
    surprise = delta > 0 ? "beat" : "miss";
  }

  // Relative strength
  let surpriseStrength: MacroSurpriseAssessment["surpriseStrength"] = "none";
  if (surprise !== "inline") {
    const relMag = forecastNum !== 0 ? Math.abs(delta / forecastNum) : absDelta;
    if (isTinyScale) {
      if (absDelta >= 0.3) surpriseStrength = "strong";
      else if (absDelta >= 0.1) surpriseStrength = "moderate";
      else surpriseStrength = "mild";
    } else if (relMag >= 0.2) {
      surpriseStrength = "strong";
    } else if (relMag >= 0.08) {
      surpriseStrength = "moderate";
    } else {
      surpriseStrength = "mild";
    }
  }

  // Detect revision conflict (headline surprise contradicted by sizable revision of prior release)
  const revisionConflict = Boolean(
    surprise !== "inline" &&
      previousRevisionDelta !== null &&
      Math.sign(previousRevisionDelta) !== Math.sign(delta) &&
      Math.abs(previousRevisionDelta) >= absDelta * 0.6
  );

  // Hawkish / dovish interpretation (accounting for inverted indicators and revision conflicts)
  const effectiveDirection = isInvertedIndicator ? -delta : delta;
  let policyImplication: PolicyImplication = "neutral";
  let currencyBias: MacroSurpriseAssessment["currencyBias"] = "Neutral";

  if (surprise === "inline") {
    policyImplication = "neutral";
    currencyBias = "Neutral";
  } else if (revisionConflict) {
    policyImplication = "mixed";
    currencyBias = "Neutral";
  } else if (effectiveDirection > 0) {
    policyImplication = "hawkish";
    currencyBias = "Bullish";
  } else {
    policyImplication = "dovish";
    currencyBias = "Bearish";
  }

  const cmpWord = surprise === "inline" ? "inline with" : surprise === "beat" ? "above" : "below";
  const revNote =
    previousRevisionDelta !== null && previousRevisionDelta !== 0
      ? ` Prior revised from ${previousTrim} to ${revisedTrim} (${previousRevisionDelta > 0 ? "+" : ""}${previousRevisionDelta}).`
      : "";

  const conflictNote = revisionConflict
    ? " Headline surprise conflicts with a significant prior-period revision, raising fade/whipsaw risk."
    : "";

  const inflationCategory =
    category === "CPI" || category === "Core CPI" || category === "PPI" || category === "PCE";

  let marketExpectationNote = "";
  if (surprise === "inline") {
    marketExpectationNote =
      "Inline prints typically fade initial spikes and defer direction to pre-existing liquidity and higher-timeframe structure.";
  } else if (revisionConflict) {
    marketExpectationNote =
      "Mixed headline vs revision creates two-way institutional repricing; wait for post-news displacement and market structure confirmation.";
  } else if (inflationCategory && policyImplication === "hawkish") {
    marketExpectationNote =
      `Hotter ${category} reinforces higher-for-longer ${currency} rate pricing — watch bond yields and risk-asset pressure (and monitor stagflation risk if growth weakens).`;
  } else if (inflationCategory && policyImplication === "dovish") {
    marketExpectationNote =
      `Cooler ${category} supports rate-cut expectations — generally softens ${currency} yields while aiding risk assets and gold if growth holds steady.`;
  } else if (policyImplication === "hawkish") {
    marketExpectationNote =
      `Stronger-than-expected ${category} leans hawkish for ${currency}, typically lifting front-end yields unless positioning is already crowded.`;
  } else {
    marketExpectationNote =
      `Softer-than-expected ${category} leans dovish for ${currency}, increasing odds of policy easing and yield compression.`;
  }

  const summary =
    `${params.title} printed ${actualTrim}, ${cmpWord} forecast ${forecastTrim}` +
    `${pct !== null ? ` (${delta > 0 ? "+" : ""}${pct}%)` : ""}` +
    ` vs prior ${previousTrim || "N/A"}.${revNote}${conflictNote}`;

  return {
    category,
    currency,
    actualValue: actualTrim,
    forecastValue: forecastTrim,
    previousValue: previousTrim,
    revisedPreviousValue: revisedTrim,
    actualNum,
    forecastNum,
    previousNum,
    revisedPreviousNum,
    actualVsForecastDelta: delta,
    actualVsForecastPct: pct,
    previousRevisionDelta,
    revisionConflict,
    isInvertedIndicator,
    surprise,
    surpriseStrength,
    policyImplication,
    currencyBias,
    hasSufficientData: true,
    summary,
    marketExpectationNote,
  };
}

/**
 * Ranks the most affected Forex, Commodities, Indices, and Crypto instruments for a macro event.
 */
export function mapEventToAffectedInstruments(
  assessment: MacroSurpriseAssessment
): AffectedInstrumentAssessment[] {
  const ccy = assessment.currency.toUpperCase();
  const baseBias = assessment.currencyBias;
  const invBias =
    baseBias === "Bullish" ? "Bearish" : baseBias === "Bearish" ? "Bullish" : "Neutral";
  const reasonPrefix =
    baseBias === "Neutral"
      ? `${ccy} ${assessment.category} surprise is ${assessment.policyImplication}`
      : `${assessment.policyImplication.toUpperCase()} ${ccy} ${assessment.category} bias`;

  if (ccy === "EUR") {
    return [
      {
        symbol: "EURUSD",
        assetClass: "Forex",
        expectedDirection: baseBias,
        sensitivity: "high",
        rationale: `${reasonPrefix} directly reprices EUR/USD rate differentials.`,
      },
      {
        symbol: "EURGBP",
        assetClass: "Forex",
        expectedDirection: baseBias,
        sensitivity: "high",
        rationale: `Cross-rate transmission from ECB vs BoE expectations.`,
      },
      {
        symbol: "GER40",
        assetClass: "Indices",
        expectedDirection: assessment.policyImplication === "hawkish" ? "Bearish" : assessment.policyImplication === "dovish" ? "Bullish" : "Neutral",
        sensitivity: "medium",
        rationale: `European equities react inversely to unexpected tightening.`,
      },
      {
        symbol: "XAUUSD",
        assetClass: "Commodities",
        expectedDirection: baseBias === "Neutral" ? "Neutral" : invBias,
        sensitivity: "medium",
        rationale: `Gold responds to global sovereign yield shifts and DXY spillovers.`,
      },
    ];
  }

  if (ccy === "GBP") {
    return [
      {
        symbol: "GBPUSD",
        assetClass: "Forex",
        expectedDirection: baseBias,
        sensitivity: "high",
        rationale: `${reasonPrefix} directly drives BoE rate-path pricing in Cable.`,
      },
      {
        symbol: "EURGBP",
        assetClass: "Forex",
        expectedDirection: invBias,
        sensitivity: "high",
        rationale: `Inverse sterling sensitivity against the euro.`,
      },
      {
        symbol: "UK100",
        assetClass: "Indices",
        expectedDirection: invBias,
        sensitivity: "medium",
        rationale: `FTSE exporters often move opposite sharp GBP swings.`,
      },
      {
        symbol: "XAUUSD",
        assetClass: "Commodities",
        expectedDirection: baseBias === "Neutral" ? "Neutral" : invBias,
        sensitivity: "medium",
        rationale: `Secondary sensitivity via global gilt/Treasury yield repricing.`,
      },
    ];
  }

  if (ccy === "JPY") {
    return [
      {
        symbol: "USDJPY",
        assetClass: "Forex",
        expectedDirection: invBias,
        sensitivity: "high",
        rationale: `${reasonPrefix} shifts US-Japan yield spreads and carry-trade flows.`,
      },
      {
        symbol: "EURJPY",
        assetClass: "Forex",
        expectedDirection: invBias,
        sensitivity: "high",
        rationale: `High-beta JPY carry cross sensitive to BoJ repricing.`,
      },
      {
        symbol: "JP225",
        assetClass: "Indices",
        expectedDirection: invBias,
        sensitivity: "medium",
        rationale: `Stronger yen tightens financial conditions for Nikkei exporters.`,
      },
      {
        symbol: "XAUUSD",
        assetClass: "Commodities",
        expectedDirection: baseBias,
        sensitivity: "medium",
        rationale: `Safe-haven co-movement during risk-off yen surges.`,
      },
    ];
  }

  // Default USD / global macro impact map
  return [
    {
      symbol: "EURUSD",
      assetClass: "Forex",
      expectedDirection: invBias,
      sensitivity: "high",
      rationale: `${reasonPrefix} typically drives inverse USD response in EUR/USD.`,
    },
    {
      symbol: "USDJPY",
      assetClass: "Forex",
      expectedDirection: baseBias,
      sensitivity: "high",
      rationale: `Directly tracks US 2Y/10Y Treasury yield repricing.`,
    },
    {
      symbol: "XAUUSD",
      assetClass: "Commodities",
      expectedDirection: invBias,
      sensitivity: "high",
      rationale: `Gold moves inversely with real US yields and DXY spikes.`,
    },
    {
      symbol: "NAS100",
      assetClass: "Indices",
      expectedDirection: invBias,
      sensitivity: "high",
      rationale: `Long-duration growth equities are highly sensitive to Fed discount-rate shifts.`,
    },
    {
      symbol: "BTCUSDT",
      assetClass: "Crypto",
      expectedDirection: invBias,
      sensitivity: "medium",
      rationale: `Global USD liquidity barometer responding to rate-cut expectations.`,
    },
  ];
}

/**
 * Decides the exact execution timing verdict and whether a BUY/SELL opportunity is valid,
 * combining fundamental surprise, timing around release, spread/volatility regime, and live ICT/SMC structure.
 */
export function decideNewsExecutionTiming(params: {
  assessment: MacroSurpriseAssessment;
  affected: AffectedInstrumentAssessment[];
  technical: LiveTechnicalInput;
  scheduledAtUtc: string;
  nowMs?: number;
}): ExecutionTimingDecision {
  const nowMs = params.nowMs ?? Date.now();
  const schedMs = Date.parse(params.scheduledAtUtc);
  const minutesFromRelease = Number.isFinite(schedMs) ? (nowMs - schedMs) / 60_000 : 0;

  const { assessment, technical } = params;
  const matchedAsset = params.affected.find(
    (a) => a.symbol.toUpperCase() === technical.symbol.toUpperCase()
  );
  const expectedAssetBias = matchedAsset?.expectedDirection || "Neutral";
  const expectedDir: "BUY" | "SELL" | "NO TRADE" =
    expectedAssetBias === "Bullish"
      ? "BUY"
      : expectedAssetBias === "Bearish"
        ? "SELL"
        : "NO TRADE";

  const validityMinutes =
    assessment.category === "FOMC" || assessment.category === "Interest Rate"
      ? 240
      : assessment.category === "NFP" ||
          assessment.category === "CPI" ||
          assessment.category === "Core CPI" ||
          assessment.category === "PCE"
        ? 180
        : 120;
  const expiresAtUtc = new Date(nowMs + validityMinutes * 60_000).toISOString();

  const spreadNum = typeof technical.spreadBps === "number" ? technical.spreadBps : null;
  const volRatio = typeof technical.volatilityRatio === "number" ? technical.volatilityRatio : null;
  const highVolatility = (volRatio !== null && volRatio >= 2.2) || (spreadNum !== null && spreadNum >= 18);
  const spreadVolatilityNote =
    spreadNum !== null || volRatio !== null
      ? `Spread: ${spreadNum !== null ? `${spreadNum.toFixed(1)} bps` : "N/A"} · Volatility vs baseline: ${volRatio !== null ? `${volRatio.toFixed(2)}×` : "N/A"}${highVolatility ? " (ELEVATED — slippage risk)" : ""}.`
      : "Live broker spread telemetry unavailable; account for widened news spreads and slippage before executing.";

  const fundamentalReasoning = `${assessment.summary} ${assessment.marketExpectationNote}`;
  const technicalReasoning = technical.dataAvailable
    ? `${technical.symbol} (${technical.timeframe}) live feed shows ${technical.direction}${technical.htfBias ? ` (HTF: ${technical.htfBias})` : ""}${technical.structureNote ? ` — ${technical.structureNote}` : ""}${technical.liquiditySwept ? " with recent liquidity sweep detected" : ""}.`
    : `Live OHLCV/ICT technical data unavailable for ${technical.symbol} — refusing to generate an unconfirmed signal.`;

  const expectedMarketReaction =
    expectedDir === "NO TRADE"
      ? `Two-sided or muted reaction expected on ${technical.symbol} unless follow-through breaks range structure.`
      : `${expectedAssetBias} fundamental impulse expected on ${technical.symbol} (${assessment.policyImplication} ${assessment.currency} repricing).`;

  // Gate 1: Missing/insufficient fundamental data or live technical feed
  if (!technical.dataAvailable) {
    return {
      verdict: "Avoid trading",
      actionDirection: "NO TRADE",
      confidenceScore: 20,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: "Live technical market data is unavailable — never trade news blind.",
      insufficientDataReason: `Live market data unavailable for ${technical.symbol}.`,
      lifecycleStatus: "invalidated",
    };
  }

  // Gate 2: Upcoming pre-release window (not yet published)
  if (assessment.surprise === "pending") {
    const preReleaseWindow = minutesFromRelease >= -60 && minutesFromRelease < 0;
    return {
      verdict: preReleaseWindow ? "Wait for volatility to settle" : "Wait for price confirmation",
      actionDirection: "NO TRADE",
      confidenceScore: 30,
      validityMinutes: Math.max(30, Math.round(Math.abs(Math.min(0, minutesFromRelease))) + 45),
      expiresAtUtc: new Date(
        nowMs + Math.max(30, Math.round(Math.abs(Math.min(0, minutesFromRelease))) + 45) * 60_000
      ).toISOString(),
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: preReleaseWindow
        ? "Release is imminent (<60m). Anticipating widened spreads and stop-hunting whipsaws — stay flat until published."
        : "Event has not been released yet. Await verified actual figures and post-release ICT/SMC confirmation.",
      insufficientDataReason: assessment.insufficientDataReason,
      lifecycleStatus: "monitoring",
    };
  }

  // Gate 3: Insufficient quantitative data or inline/no-surprise release
  if (!assessment.hasSufficientData || assessment.surprise === "inline") {
    return {
      verdict: "Avoid trading",
      actionDirection: "NO TRADE",
      confidenceScore: 35,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: !assessment.hasSufficientData
        ? assessment.insufficientDataReason || "Insufficient verified macro data to establish directional edge."
        : "Actual figure landed inline with forecast — no clean fundamental catalyst.",
      insufficientDataReason: assessment.insufficientDataReason,
      lifecycleStatus: "invalidated",
    };
  }

  // Gate 4: Revision conflict creates high fade/whipsaw risk
  if (assessment.revisionConflict) {
    return {
      verdict: "Wait for price confirmation",
      actionDirection: "NO TRADE",
      confidenceScore: 42,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason:
        "Headline surprise contradicts prior-period revision. Wait for a clean 15m/1h market structure break before considering entry.",
      lifecycleStatus: "waiting_confirmation",
    };
  }

  // Gate 5: Immediate post-release volatility spike (first 12 minutes) or elevated spread/ATR
  const inInitialSpikeWindow = minutesFromRelease >= 0 && minutesFromRelease < 12;
  if (inInitialSpikeWindow || highVolatility) {
    return {
      verdict: "Wait for volatility to settle",
      actionDirection: technical.direction === expectedDir ? expectedDir : "NO TRADE",
      confidenceScore: technical.direction === expectedDir ? 58 : 40,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: inInitialSpikeWindow
        ? `Release occurred ${Math.max(0, Math.round(minutesFromRelease))}m ago — wait 12–15 minutes for initial spread widening and liquidity sweep to settle.`
        : "Current volatility or spread is elevated beyond safe execution limits — wait for spreads to normalize.",
      lifecycleStatus: "waiting_confirmation",
    };
  }

  // Gate 6: Check technical ICT/SMC confirmation & conflict blocking
  const techDir = technical.direction;
  const rrNum = parseRiskRewardValue(technical.riskRewardRatio);

  if (techDir === "WAIT" || techDir === "NO TRADE") {
    return {
      verdict: "Wait for price confirmation",
      actionDirection: "NO TRADE",
      confidenceScore: 48,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: `Fundamental bias leans ${expectedAssetBias} on ${technical.symbol}, but live ICT/SMC structure is not yet offering a confirmed entry.`,
      lifecycleStatus: "waiting_confirmation",
    };
  }

  if (techDir !== expectedDir) {
    return {
      verdict: "Avoid trading",
      actionDirection: "NO TRADE",
      confidenceScore: 30,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: `Conflict detected: fundamental bias favors ${expectedDir} while live technical structure signals ${techDir}. Do not force a counter-trend or conflicted news trade.`,
      lifecycleStatus: "invalidated",
    };
  }

  if (rrNum === null || rrNum < 1.8) {
    return {
      verdict: "Avoid trading",
      actionDirection: "NO TRADE",
      confidenceScore: 45,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: `Risk-to-reward (${rrNum !== null ? `1:${rrNum.toFixed(2)}` : "N/A"}) is below the minimum 1:1.8 threshold required for news execution.`,
      lifecycleStatus: "invalidated",
    };
  }

  // All fundamental, timing, volatility, and technical gates aligned
  const techConf = typeof technical.confidenceScore === "number" ? technical.confidenceScore : 65;
  const surpriseBonus =
    assessment.surpriseStrength === "strong" ? 12 : assessment.surpriseStrength === "moderate" ? 7 : 3;
  const sweepBonus = technical.liquiditySwept ? 5 : 0;
  const combinedConf = Math.max(55, Math.min(92, Math.round(techConf * 0.72 + surpriseBonus + sweepBonus + 12)));

  if (combinedConf >= 65) {
    return {
      verdict: "Enter immediately",
      actionDirection: expectedDir,
      confidenceScore: combinedConf,
      validityMinutes,
      expiresAtUtc,
      expectedMarketReaction,
      fundamentalReasoning,
      technicalReasoning,
      spreadVolatilityNote,
      timingReason: `Fundamental ${assessment.surprise} aligns with live ${technical.timeframe} ICT/SMC ${expectedDir} confirmation at 1:${rrNum.toFixed(2)} R:R after volatility normalized.`,
      lifecycleStatus: "active",
    };
  }

  return {
    verdict: "Wait for price confirmation",
    actionDirection: expectedDir,
    confidenceScore: combinedConf,
    validityMinutes,
    expiresAtUtc,
    expectedMarketReaction,
    fundamentalReasoning,
    technicalReasoning,
    spreadVolatilityNote,
    timingReason: `Direction aligns (${expectedDir}), but combined confidence (${combinedConf}%) favors waiting for a cleaner retracement into the entry zone.`,
    lifecycleStatus: "waiting_confirmation",
  };
}

/**
 * Evaluates live price against an active or pending news-driven signal to detect
 * entry confirmation, TP/SL hit, invalidation, or expiration.
 */
export function evaluateNewsSignalLifecycle(params: {
  currentStatus: NewsSignalLifecycleStatus;
  direction: "BUY" | "SELL" | "NO TRADE";
  entryZone?: string;
  stopLoss?: string;
  takeProfit1?: string;
  expiresAtUtc?: string;
  livePrice: number | null;
  liveTechnicalDirection?: "BUY" | "SELL" | "WAIT" | "NO TRADE";
  nowMs?: number;
}): NewsSignalLifecycleCheck {
  const nowMs = params.nowMs ?? Date.now();
  const prev = params.currentStatus;

  if (prev === "tp_hit" || prev === "sl_hit" || prev === "invalidated" || prev === "expired") {
    return {
      nextStatus: prev,
      changed: false,
      reason: `Signal already finalized (${prev}).`,
      priceChangePct: null,
      shouldNotify: false,
    };
  }

  if (params.direction === "NO TRADE") {
    return {
      nextStatus: prev,
      changed: false,
      reason: "No directional trade active.",
      priceChangePct: null,
      shouldNotify: false,
    };
  }

  if (params.expiresAtUtc) {
    const expMs = Date.parse(params.expiresAtUtc);
    if (Number.isFinite(expMs) && nowMs > expMs && prev !== "active") {
      return {
        nextStatus: "expired",
        changed: true,
        reason: "Signal validity window expired before entry confirmation occurred.",
        priceChangePct: null,
        shouldNotify: true,
      };
    }
  }

  const entry = parsePriceBounds(params.entryZone);
  const sl = parsePriceBounds(params.stopLoss)?.mid ?? null;
  const tp1 = parsePriceBounds(params.takeProfit1)?.mid ?? null;
  const price = params.livePrice;

  const priceChangePct =
    price !== null && entry !== null && entry.mid > 0
      ? Number((((price - entry.mid) / entry.mid) * 100).toFixed(3))
      : null;

  // Invalidate if live technical structure flipped hard against waiting signal
  if (
    (prev === "monitoring" || prev === "waiting_confirmation") &&
    params.liveTechnicalDirection &&
    (params.liveTechnicalDirection === "BUY" || params.liveTechnicalDirection === "SELL") &&
    params.liveTechnicalDirection !== params.direction
  ) {
    return {
      nextStatus: "invalidated",
      changed: true,
      reason: `Live market structure reversed to ${params.liveTechnicalDirection}, invalidating the pending ${params.direction} news setup.`,
      priceChangePct,
      shouldNotify: true,
    };
  }

  if (price === null || !Number.isFinite(price)) {
    return {
      nextStatus: prev,
      changed: false,
      reason: "Live price unavailable during monitoring tick.",
      priceChangePct: null,
      shouldNotify: false,
    };
  }

  const isBuy = params.direction === "BUY";

  if (sl !== null && ((isBuy && price <= sl) || (!isBuy && price >= sl))) {
    return {
      nextStatus: "sl_hit",
      changed: true,
      reason: `Live price (${price}) breached stop loss (${sl}).`,
      priceChangePct,
      shouldNotify: true,
    };
  }

  if (tp1 !== null && ((isBuy && price >= tp1) || (!isBuy && price <= tp1))) {
    return {
      nextStatus: "tp_hit",
      changed: true,
      reason: `Live price (${price}) reached TP1 (${tp1}).`,
      priceChangePct,
      shouldNotify: true,
    };
  }

  if (
    (prev === "monitoring" || prev === "waiting_confirmation") &&
    entry !== null &&
    price >= entry.low * 0.999 &&
    price <= entry.high * 1.001
  ) {
    return {
      nextStatus: "active",
      changed: true,
      reason: `Live price (${price}) entered confirmed zone (${params.entryZone}).`,
      priceChangePct,
      shouldNotify: true,
    };
  }

  return {
    nextStatus: prev,
    changed: false,
    reason: "Conditions unchanged; continuing post-release monitoring.",
    priceChangePct,
    shouldNotify: false,
  };
}
