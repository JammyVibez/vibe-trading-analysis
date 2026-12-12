#!/usr/bin/env node
/**
 * DPX Trading Signals — Universal Chart & Screenshot Analyzer CLI (JavaScript / Node.js)
 *
 * Works with chart screenshots from ANY trading platform:
 *   TradingView, MetaTrader 4/5 (MT4/MT5), Exness, Binance, Bybit, cTrader,
 *   NinjaTrader, Thinkorswim, Coinbase, Robinhood, Mobile apps, etc.
 *
 * Modes:
 *   1. DPX Server Mode (default): Calls your DPX Trading Signals backend
 *      (/api/screenshot/analyze or /api/hybrid/analyze) for full live OHLCV cross-verification,
 *      wallet-exact position sizing, and saved report history.
 *   2. Standalone Gemini Mode (--standalone): Uses GEMINI_API_KEY directly with the
 *      strict 80-100% institutional gate so you can run chart analysis anywhere without a server.
 *
 * Zero third-party npm dependencies (Node.js 18+ built-in fetch, fs, path).
 */

import fs from "node:fs";
import path from "node:path";

const DEFAULT_SERVER = process.env.DPX_SERVER_URL || "https://dpx-trading-signals.vercel.app";

const PLATFORM_MAP = {
  tradingview: "TradingView",
  tv: "TradingView",
  exness: "Exness",
  metatrader: "MetaTrader",
  mt4: "MetaTrader",
  mt5: "MetaTrader",
  mobile: "Mobile",
  auto: "Auto",
  bybit: "Auto",
  binance: "Auto",
  ctrader: "Auto",
  ninjatrader: "Auto",
  thinkorswim: "Auto",
  tos: "Auto",
};

const VALID_MODES = new Set([
  "ict_smc",
  "ict_only",
  "smc_only",
  "traditional",
  "all_combined",
  "ict",
  "combined",
]);

function printHelp() {
  console.log(`
DPX Chart & Screenshot Analyzer (JavaScript CLI)
================================================
Usage:
  node scripts/dpx_chart_analyzer.mjs <image_path> [options]

Options:
  --symbol <ticker>       Optional ticker override (e.g. BTCUSDT, XAUUSD, EURUSD, NVDA)
  --timeframe <tf>        Optional timeframe override (e.g. 5m, 15m, 1h, 4h, 1d)
  --tool <name>           Chart tool: TradingView, MT4, MT5, Exness, Binance, Bybit,
                          cTrader, NinjaTrader, Thinkorswim, Mobile, Auto (default: Auto)
  --mode <strategy>       ict_smc | ict_only | smc_only | traditional | all_combined (default: ict_smc)
  --endpoint <type>       screenshot | hybrid (default: screenshot)
  --balance <usd>         Account balance in USD for sizing (default: 100)
  --risk <pct>            Risk % per trade (default: 1.0)
  --currency <code>       Account currency (default: USD)
  --note <text>           Extra context note for the AI analyzer
  --server <url>          DPX backend URL (default: ${DEFAULT_SERVER})
  --token <jwt>           DPX session bearer token (or set DPX_AUTH_TOKEN)
  --email <email>         Optional DPX email for login before analysis
  --password <pass>       Optional DPX password for login before analysis
  --standalone            Call Gemini Vision API directly using GEMINI_API_KEY
  --gemini-key <key>      Override GEMINI_API_KEY in standalone mode
  --model <name>          Gemini model in standalone mode (default: gemini-4-hydrogen)
  --json                  Output raw JSON only
  --out <file>            Save full JSON report to file
  -h, --help              Show this help message

Examples:
  node scripts/dpx_chart_analyzer.mjs ./chart.png --tool TradingView --symbol XAUUSD --timeframe 15m --balance 500
  node scripts/dpx_chart_analyzer.mjs ./mt5_eurusd.jpg --tool MT5 --mode all_combined --server http://localhost:3000
  GEMINI_API_KEY=xxx node scripts/dpx_chart_analyzer.mjs ./bybit_btc.png --standalone --tool Bybit
`);
}

function parseArgs(argv) {
  const opts = {
    imagePath: "",
    symbol: "",
    timeframe: "",
    tool: "Auto",
    mode: "ict_smc",
    endpoint: "screenshot",
    balance: 100,
    risk: 1.0,
    currency: "USD",
    note: "",
    server: DEFAULT_SERVER,
    token: process.env.DPX_AUTH_TOKEN || "",
    email: process.env.DPX_EMAIL || "",
    password: process.env.DPX_PASSWORD || "",
    standalone: false,
    geminiKey: process.env.GEMINI_API_KEY || "",
    model: "gemini-4-hydrogen",
    jsonOnly: false,
    outFile: "",
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      return opts;
    }
    if (arg === "--standalone") {
      opts.standalone = true;
      continue;
    }
    if (arg === "--json") {
      opts.jsonOnly = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const next = argv[i + 1];
      if (next === undefined) {
        throw new Error(`Missing value for ${arg}`);
      }
      i++;
      switch (arg) {
        case "--symbol":
          opts.symbol = next.trim();
          break;
        case "--timeframe":
          opts.timeframe = next.trim();
          break;
        case "--tool":
        case "--platform":
          opts.tool = next.trim();
          break;
        case "--mode":
          opts.mode = next.trim();
          break;
        case "--endpoint":
          opts.endpoint = next.trim().toLowerCase();
          break;
        case "--balance":
          opts.balance = Number(next);
          break;
        case "--risk":
          opts.risk = Number(next);
          break;
        case "--currency":
          opts.currency = next.trim().toUpperCase();
          break;
        case "--note":
          opts.note = next.trim();
          break;
        case "--server":
          opts.server = next.trim().replace(/\/+$/, "");
          break;
        case "--token":
          opts.token = next.trim();
          break;
        case "--email":
          opts.email = next.trim();
          break;
        case "--password":
          opts.password = next;
          break;
        case "--gemini-key":
          opts.geminiKey = next.trim();
          break;
        case "--model":
          opts.model = next.trim();
          break;
        case "--out":
          opts.outFile = next.trim();
          break;
        default:
          throw new Error(`Unknown option: ${arg}`);
      }
    } else if (!opts.imagePath) {
      opts.imagePath = arg;
    } else {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
  }
  return opts;
}

function detectMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function buildStandalonePrompt(opts) {
  return `You are an institutional quantitative and ICT/SMC chart analyst operating under a STRICT 80-100% ACCURACY EXECUTION GATE.
The user uploaded a screenshot from trading platform/tool: "${opts.tool}".
Requested analysis mode: "${opts.mode}".
Symbol hint: "${opts.symbol || "Detect visually from chart"}".
Timeframe hint: "${opts.timeframe || "Detect visually from chart"}".
Account balance: $${opts.balance} ${opts.currency}, Max risk per trade: ${opts.risk}%.
Extra trader note: "${opts.note || "None"}".

NON-NEGOTIABLE RULES:
1. NEVER fabricate or hallucinate price numbers that are unreadable in the screenshot. If candles/axes are blurry or truncated, mark screenshotClear = false and action = "NO TRADE".
2. Evaluate ALL applicable pillars on the chart: Market Structure (BOS/CHoCH/HH/HL/LH/LL), Liquidity Sweeps & Equal Highs/Lows, Order Blocks & Supply/Demand, Fair Value Gaps (FVG), Indicators visible (EMA/RSI/MACD/VWAP/Volume), and Risk-to-Reward.
3. PRIORITIZE SHORT-TERM OPPORTUNITIES (10-30 min or 1-4 hours max on 15m/1h; 4h normal upper limit; label >4h clearly as Long-Term Setup).
4. STRICT 80-100% ACCURACY GATE:
   - Only emit action = "BUY" or "SELL" if confidenceScore >= 80 AND riskRewardRatio >= 2.0 AND structure + momentum + key POI clearly align without major counter-trend warnings.
   - In ALL other cases (choppy range, conflicting signals, extended move, R:R < 2.0, confidenceScore < 80, unclear chart), you MUST set action = "NO TRADE" and be completely firm: tell the user NOT to take this trade, and state clearly that if they choose to enter anyway it is strictly at their own risk.

Return strictly valid JSON matching this schema:
{
  "instrument": "string",
  "timeframe": "string",
  "platformDetected": "string",
  "screenshotClear": true,
  "visiblePriceScale": "string",
  "overallDirection": "Bullish | Bearish | Neutral",
  "action": "BUY | SELL | NO TRADE",
  "confidenceScore": 0,
  "riskRewardRatio": 0,
  "entryZone": { "low": null, "high": null },
  "stopLoss": null,
  "takeProfit1": null,
  "takeProfit2": null,
  "takeProfit3": null,
  "estimatedDuration": "string",
  "isLongTermSetup": false,
  "recommendedRiskUsd": 0,
  "firmDecisionMessage": "string",
  "ownRiskWarning": "string",
  "observations": ["string"],
  "keyZones": ["string"],
  "reasonsFor": ["string"],
  "reasonsAgainstOrInvalidation": ["string"]
}`;
}

async function runStandaloneGemini(imageBase64, mimeType, opts) {
  if (!opts.geminiKey) {
    throw new Error("Standalone mode requires --gemini-key or GEMINI_API_KEY env var.");
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    opts.model
  )}:generateContent?key=${encodeURIComponent(opts.geminiKey)}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: buildStandalonePrompt(opts) },
          { inlineData: { mimeType, data: imageBase64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`Gemini returned non-JSON payload: ${rawText.slice(0, 300)}`);
  }

  // Enforce strict 80-100% gate locally regardless of model output
  const score = Number(parsed.confidenceScore ?? 0);
  const rr = Number(parsed.riskRewardRatio ?? 0);
  if (!parsed.screenshotClear || score < 80 || (parsed.action !== "NO TRADE" && rr < 2.0)) {
    parsed.action = "NO TRADE";
    if (!parsed.firmDecisionMessage) {
      parsed.firmDecisionMessage =
        "FIRM NO TRADE — Setup failed the strict 80-100% accuracy and >= 2.0:1 R:R gate. Do NOT trade this chart.";
    }
    parsed.ownRiskWarning =
      "Do NOT enter this trade. If you decide to ignore this warning and trade anyway, you do so strictly at your own risk.";
  } else if (!parsed.ownRiskWarning) {
    parsed.ownRiskWarning =
      "High-conviction setup (>=80% & >=2.0R). Always use the stated Stop-Loss; all live trades are executed at your own risk.";
  }

  return { mode: "standalone_gemini", model: opts.model, report: parsed };
}

async function loginIfNeeded(opts) {
  if (opts.token) return opts.token;
  if (!opts.email || !opts.password) return "";

  const res = await fetch(`${opts.server}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: opts.email, password: opts.password }),
  });
  const data = await res.json();
  if (!res.ok || !data.token) {
    throw new Error(`DPX login failed: ${data.detail || res.statusText}`);
  }
  return data.token;
}

async function runDpxServer(imageBase64, mimeType, opts) {
  const token = await loginIfNeeded(opts);
  const normalizedTool = PLATFORM_MAP[opts.tool.toLowerCase()] || "Auto";
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const toolNote = `Chart tool/platform: ${opts.tool}. ${opts.note || ""}`.trim();

  if (opts.endpoint === "hybrid") {
    const res = await fetch(`${opts.server}/api/hybrid/analyze`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        imageBase64,
        imageMimeType: mimeType,
        symbol: opts.symbol || undefined,
        timeframe: opts.timeframe || undefined,
        message: toolNote,
        accountBalance: opts.balance,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(`DPX hybrid API error (${res.status}): ${data.detail || JSON.stringify(data)}`);
    }
    return { mode: "dpx_hybrid", server: opts.server, report: data };
  }

  const analysisMode = VALID_MODES.has(opts.mode) ? opts.mode : "ict_smc";
  const res = await fetch(`${opts.server}/api/screenshot/analyze`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      imageBase64,
      imageMimeType: mimeType,
      platform: normalizedTool,
      analysisMode,
      symbol: opts.symbol || undefined,
      timeframe: opts.timeframe || undefined,
      contextNote: toolNote,
      accountBalance: opts.balance,
      riskPct: opts.risk,
      accountCurrency: opts.currency,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`DPX screenshot API error (${res.status}): ${data.detail || JSON.stringify(data)}`);
  }
  return { mode: "dpx_screenshot", server: opts.server, report: data };
}

function formatTerminalSummary(result) {
  const lines = [];
  lines.push("================================================================");
  lines.push(" DPX TRADING SIGNALS — CHART & SCREENSHOT ANALYSIS REPORT");
  lines.push("================================================================");

  if (result.mode === "standalone_gemini") {
    const r = result.report;
    lines.push(`Engine:      Standalone Gemini (${result.model})`);
    lines.push(`Instrument:  ${r.instrument || "Unknown"} (${r.timeframe || "?"}) · Tool: ${r.platformDetected || "?"}`);
    lines.push(`Direction:   ${r.overallDirection} | Action: ${r.action} | Confidence: ${r.confidenceScore}%`);
    lines.push(`R:R Ratio:   ${r.riskRewardRatio ? `${r.riskRewardRatio}:1` : "N/A"}`);
    if (r.action === "NO TRADE") {
      lines.push("");
      lines.push("[!] FIRM NO-TRADE DECISION — DO NOT TRADE");
      lines.push(`    ${r.firmDecisionMessage}`);
      lines.push(`    OWN-RISK WARNING: ${r.ownRiskWarning}`);
    } else {
      lines.push(`Entry Zone:  ${r.entryZone?.low ?? "?"} - ${r.entryZone?.high ?? "?"}`);
      lines.push(`Stop-Loss:   ${r.stopLoss ?? "N/A"}`);
      lines.push(`Targets:     TP1 ${r.takeProfit1 ?? "N/A"} | TP2 ${r.takeProfit2 ?? "N/A"} | TP3 ${r.takeProfit3 ?? "N/A"}`);
      lines.push(`Duration:    ${r.estimatedDuration || "1–4 hours"}${r.isLongTermSetup ? " [Long-Term Setup]" : ""}`);
      lines.push(`Risk Budget: $${r.recommendedRiskUsd ?? "?"}`);
    }
    if (Array.isArray(r.reasonsFor) && r.reasonsFor.length) {
      lines.push("");
      lines.push("Supporting Confluence:");
      r.reasonsFor.forEach((x) => lines.push(`  + ${x}`));
    }
    if (Array.isArray(r.reasonsAgainstOrInvalidation) && r.reasonsAgainstOrInvalidation.length) {
      lines.push("");
      lines.push("Risk / Invalidation:");
      r.reasonsAgainstOrInvalidation.forEach((x) => lines.push(`  - ${x}`));
    }
  } else if (result.mode === "dpx_hybrid") {
    const b = result.report?.brief || {};
    lines.push(`Engine:      DPX Hybrid Live Server (${result.server})`);
    lines.push(`Market:      ${b.symbolAndTimeframe || "Unknown"}`);
    lines.push(`Bias:        ${b.combinedBias || "?"} | Action: ${b.suggestedAction || "Wait"} | Confidence: ${b.confidence || "?"}`);
    lines.push(`R:R Check:   ${b.riskRewardCheck?.ratio || "N/A"}`);
    if (b.suggestedAction === "Wait") {
      lines.push("");
      lines.push("[!] FIRM NO-TRADE DECISION — DO NOT TRADE");
    }
    lines.push(`Entry Zone:  ${b.howToPlaceTrade?.entryZone || "Stand aside"}`);
    lines.push(`Stop-Loss:   ${b.howToPlaceTrade?.stopLossOrder || "N/A"}`);
    lines.push(`Take-Profit: ${b.howToPlaceTrade?.takeProfitOrder || "N/A"}`);
    lines.push(`Summary:     ${b.summary || ""}`);
    lines.push(`Risk Notes:  ${b.riskNotes || ""}`);
  } else {
    const r = result.report || {};
    const s = r.setup || {};
    lines.push(`Engine:      DPX Unified Screenshot Engine (${r.providerMeta?.providerLabel || result.server})`);
    lines.push(`Instrument:  ${r.instrument} · ${String(r.timeframe || "").toUpperCase()} (${r.platform})`);
    lines.push(`Mode:        ${String(r.analysisMode || "").toUpperCase()} | Verification: ${r.priceVerificationMode}`);
    lines.push(`Direction:   ${r.overallDirection} | Action: ${s.action} | Confidence: ${s.confidenceScore}%`);
    if (s.action === "NO TRADE") {
      lines.push("");
      lines.push("[!] FIRM NO-TRADE DECISION — BELOW 80-100% ACCURACY GATE");
      lines.push("    Do NOT trade this setup. Entering anyway is strictly at your own risk.");
    }
    lines.push(`Entry Zone:  ${s.entryZone?.low ?? "N/A"} - ${s.entryZone?.high ?? "N/A"}`);
    lines.push(`Stop-Loss:   ${s.stopLoss ?? "N/A"} | TP1: ${s.takeProfit1 ?? "N/A"} | TP2: ${s.takeProfit2 ?? "N/A"} | TP3: ${s.takeProfit3 ?? "N/A"}`);
    lines.push(`Duration:    ${s.estimatedDuration || "1–4 hours"}${s.isLongTermSetup ? " [Long-Term Setup]" : ""}`);
    if (s.positionSizing?.recommendedLotsOrUnitsText) {
      lines.push(`Sizing:      ${s.positionSizing.recommendedLotsOrUnitsText}`);
    }
    if (r.beginnerSummary?.whatToDo) {
      lines.push("");
      lines.push(`Action Plan: ${r.beginnerSummary.whatToDo}`);
    }
  }
  lines.push("================================================================");
  return lines.join("\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.imagePath) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  const resolvedPath = path.resolve(opts.imagePath);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`Error: Screenshot file not found: ${resolvedPath}`);
    process.exit(1);
  }

  const imageBytes = fs.readFileSync(resolvedPath);
  const imageBase64 = imageBytes.toString("base64");
  const mimeType = detectMimeType(resolvedPath);

  const result = opts.standalone
    ? await runStandaloneGemini(imageBase64, mimeType, opts)
    : await runDpxServer(imageBase64, mimeType, opts);

  if (opts.outFile) {
    fs.writeFileSync(path.resolve(opts.outFile), JSON.stringify(result.report, null, 2), "utf8");
  }

  if (opts.jsonOnly) {
    console.log(JSON.stringify(result.report, null, 2));
  } else {
    console.log(formatTerminalSummary(result));
  }
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
