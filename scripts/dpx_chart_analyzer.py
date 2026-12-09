#!/usr/bin/env python3
"""
DPX Trading Signals — Universal Chart & Screenshot Analyzer CLI (Python)

Works with chart screenshots from ANY trading platform/tool:
  TradingView, MetaTrader 4/5 (MT4/MT5), Exness, Binance, Bybit, cTrader,
  NinjaTrader, Thinkorswim, Coinbase, Robinhood, Mobile apps, etc.

Modes:
  1. DPX Server Mode (default): Calls your DPX Trading Signals backend
     (/api/screenshot/analyze or /api/hybrid/analyze) for live OHLCV verification,
     wallet-exact sizing, and persisted report history.
  2. Standalone Gemini Mode (--standalone): Calls Google Gemini Vision REST API directly
     using GEMINI_API_KEY and enforces the strict 80-100% accuracy gate locally.

Zero third-party pip packages required (Python 3.9+ stdlib only).
"""

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional

DEFAULT_SERVER = os.environ.get("DPX_SERVER_URL", "https://dpx-trading-signals.vercel.app").rstrip("/")

PLATFORM_MAP = {
    "tradingview": "TradingView",
    "tv": "TradingView",
    "exness": "Exness",
    "metatrader": "MetaTrader",
    "mt4": "MetaTrader",
    "mt5": "MetaTrader",
    "mobile": "Mobile",
    "auto": "Auto",
    "bybit": "Auto",
    "binance": "Auto",
    "ctrader": "Auto",
    "ninjatrader": "Auto",
    "thinkorswim": "Auto",
    "tos": "Auto",
}

VALID_MODES = {
    "ict_smc",
    "ict_only",
    "smc_only",
    "traditional",
    "all_combined",
    "ict",
    "combined",
}


def detect_mime_type(file_path: Path) -> str:
    ext = file_path.suffix.lower()
    if ext in (".jpg", ".jpeg"):
        return "image/jpeg"
    if ext == ".webp":
        return "image/webp"
    return "image/png"


def http_post_json(url: str, payload: Dict[str, Any], headers: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    req_headers = {"Content-Type": "application/json"}
    if headers:
        req_headers.update(headers)
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=req_headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw)
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} from {url}: {err_body}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Network error calling {url}: {exc.reason}") from exc


def build_standalone_prompt(args: argparse.Namespace) -> str:
    return f"""You are an institutional quantitative and ICT/SMC chart analyst operating under a STRICT 80-100% ACCURACY EXECUTION GATE.
The user uploaded a screenshot from trading platform/tool: "{args.tool}".
Requested analysis mode: "{args.mode}".
Symbol hint: "{args.symbol or 'Detect visually from chart'}".
Timeframe hint: "{args.timeframe or 'Detect visually from chart'}".
Account balance: ${args.balance} {args.currency}, Max risk per trade: {args.risk}%.
Extra trader note: "{args.note or 'None'}".

NON-NEGOTIABLE RULES:
1. NEVER fabricate or hallucinate price numbers that are unreadable in the screenshot. If candles/axes are blurry or truncated, mark screenshotClear = false and action = "NO TRADE".
2. Evaluate ALL applicable pillars on the chart: Market Structure (BOS/CHoCH/HH/HL/LH/LL), Liquidity Sweeps & Equal Highs/Lows, Order Blocks & Supply/Demand, Fair Value Gaps (FVG), visible indicators (EMA/RSI/MACD/VWAP/Volume), and Risk-to-Reward.
3. STRICT 80-100% ACCURACY GATE:
   - Only emit action = "BUY" or "SELL" if confidenceScore >= 80 AND riskRewardRatio >= 2.0 AND structure + momentum + key POI clearly align without major counter-trend warnings.
   - In ALL other cases (choppy range, conflicting signals, extended move, R:R < 2.0, confidenceScore < 80, unclear chart), you MUST set action = "NO TRADE" and be completely firm: tell the user NOT to take this trade, and warn clearly that entering anyway is strictly at their own risk.

Return strictly valid JSON matching this schema:
{{
  "instrument": "string",
  "timeframe": "string",
  "platformDetected": "string",
  "screenshotClear": true,
  "visiblePriceScale": "string",
  "overallDirection": "Bullish | Bearish | Neutral",
  "action": "BUY | SELL | NO TRADE",
  "confidenceScore": 0,
  "riskRewardRatio": 0,
  "entryZone": {{ "low": null, "high": null }},
  "stopLoss": null,
  "takeProfit1": null,
  "takeProfit2": null,
  "recommendedRiskUsd": 0,
  "firmDecisionMessage": "string",
  "ownRiskWarning": "string",
  "observations": ["string"],
  "keyZones": ["string"],
  "reasonsFor": ["string"],
  "reasonsAgainstOrInvalidation": ["string"]
}}"""


def run_standalone_gemini(image_b64: str, mime_type: str, args: argparse.Namespace) -> Dict[str, Any]:
    api_key = args.gemini_key or os.environ.get("GEMINI_API_KEY", "")
    if not api_key:
        raise RuntimeError("Standalone mode requires --gemini-key or GEMINI_API_KEY env var.")

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(args.model)}:generateContent?key={urllib.parse.quote(api_key)}"
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": build_standalone_prompt(args)},
                    {"inlineData": {"mimeType": mime_type, "data": image_b64}},
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }
    data = http_post_json(url, payload)
    try:
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(raw_text)
    except (KeyError, IndexError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Unexpected Gemini response format: {exc}") from exc

    score = float(parsed.get("confidenceScore") or 0)
    rr = float(parsed.get("riskRewardRatio") or 0)
    if not parsed.get("screenshotClear") or score < 80 or (parsed.get("action") != "NO TRADE" and rr < 2.0):
        parsed["action"] = "NO TRADE"
        if not parsed.get("firmDecisionMessage"):
            parsed["firmDecisionMessage"] = (
                "FIRM NO TRADE — Setup failed the strict 80-100% accuracy and >= 2.0:1 R:R gate. Do NOT trade this chart."
            )
        parsed["ownRiskWarning"] = (
            "Do NOT enter this trade. If you choose to ignore this warning and trade anyway, you do so strictly at your own risk."
        )
    elif not parsed.get("ownRiskWarning"):
        parsed["ownRiskWarning"] = (
            "High-conviction setup (>=80% & >=2.0R). Always use the stated Stop-Loss; live execution is at your own risk."
        )

    return {"mode": "standalone_gemini", "model": args.model, "report": parsed}


def login_if_needed(args: argparse.Namespace) -> str:
    if args.token:
        return args.token
    if not args.email or not args.password:
        return ""
    data = http_post_json(
        f"{args.server}/api/auth/login",
        {"email": args.email, "password": args.password},
    )
    token = data.get("token", "")
    if not token:
        raise RuntimeError(f"DPX login failed: {data.get('detail', 'no token returned')}")
    return str(token)


def run_dpx_server(image_b64: str, mime_type: str, args: argparse.Namespace) -> Dict[str, Any]:
    token = login_if_needed(args)
    headers: Dict[str, str] = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    normalized_tool = PLATFORM_MAP.get(args.tool.lower(), "Auto")
    tool_note = f"Chart tool/platform: {args.tool}. {args.note}".strip()

    if args.endpoint == "hybrid":
        payload = {
            "imageBase64": image_b64,
            "imageMimeType": mime_type,
            "symbol": args.symbol or None,
            "timeframe": args.timeframe or None,
            "message": tool_note,
            "accountBalance": args.balance,
        }
        report = http_post_json(f"{args.server}/api/hybrid/analyze", payload, headers)
        return {"mode": "dpx_hybrid", "server": args.server, "report": report}

    analysis_mode = args.mode if args.mode in VALID_MODES else "ict_smc"
    payload = {
        "imageBase64": image_b64,
        "imageMimeType": mime_type,
        "platform": normalized_tool,
        "analysisMode": analysis_mode,
        "symbol": args.symbol or None,
        "timeframe": args.timeframe or None,
        "contextNote": tool_note,
        "accountBalance": args.balance,
        "riskPct": args.risk,
        "accountCurrency": args.currency.upper(),
    }
    report = http_post_json(f"{args.server}/api/screenshot/analyze", payload, headers)
    return {"mode": "dpx_screenshot", "server": args.server, "report": report}


def format_terminal_summary(result: Dict[str, Any]) -> str:
    lines = [
        "================================================================",
        " DPX TRADING SIGNALS — CHART & SCREENSHOT ANALYSIS REPORT",
        "================================================================",
    ]
    mode = result["mode"]
    r = result["report"]

    if mode == "standalone_gemini":
        lines.append(f"Engine:      Standalone Gemini ({result['model']})")
        lines.append(
            f"Instrument:  {r.get('instrument', 'Unknown')} ({r.get('timeframe', '?')}) · Tool: {r.get('platformDetected', '?')}"
        )
        lines.append(
            f"Direction:   {r.get('overallDirection')} | Action: {r.get('action')} | Confidence: {r.get('confidenceScore')}%"
        )
        rr = r.get("riskRewardRatio")
        lines.append(f"R:R Ratio:   {f'{rr}:1' if rr else 'N/A'}")
        if r.get("action") == "NO TRADE":
            lines.append("")
            lines.append("[!] FIRM NO-TRADE DECISION — DO NOT TRADE")
            lines.append(f"    {r.get('firmDecisionMessage', '')}")
            lines.append(f"    OWN-RISK WARNING: {r.get('ownRiskWarning', '')}")
        else:
            ez = r.get("entryZone") or {}
            lines.append(f"Entry Zone:  {ez.get('low', '?')} - {ez.get('high', '?')}")
            lines.append(f"Stop-Loss:   {r.get('stopLoss', 'N/A')}")
            lines.append(f"Targets:     TP1 {r.get('takeProfit1', 'N/A')} | TP2 {r.get('takeProfit2', 'N/A')}")
            lines.append(f"Risk Budget: ${r.get('recommendedRiskUsd', '?')}")
        for item in r.get("reasonsFor") or []:
            lines.append(f"  + {item}")
        for item in r.get("reasonsAgainstOrInvalidation") or []:
            lines.append(f"  - {item}")
    elif mode == "dpx_hybrid":
        b = r.get("brief") or {}
        trade = b.get("howToPlaceTrade") or {}
        rr_check = b.get("riskRewardCheck") or {}
        lines.append(f"Engine:      DPX Hybrid Live Server ({result['server']})")
        lines.append(f"Market:      {b.get('symbolAndTimeframe', 'Unknown')}")
        lines.append(
            f"Bias:        {b.get('combinedBias', '?')} | Action: {b.get('suggestedAction', 'Wait')} | Confidence: {b.get('confidence', '?')}"
        )
        lines.append(f"R:R Check:   {rr_check.get('ratio', 'N/A')}")
        if b.get("suggestedAction") == "Wait":
            lines.append("")
            lines.append("[!] FIRM NO-TRADE DECISION — DO NOT TRADE")
        lines.append(f"Entry Zone:  {trade.get('entryZone', 'Stand aside')}")
        lines.append(f"Stop-Loss:   {trade.get('stopLossOrder', 'N/A')}")
        lines.append(f"Take-Profit: {trade.get('takeProfitOrder', 'N/A')}")
        lines.append(f"Summary:     {b.get('summary', '')}")
        lines.append(f"Risk Notes:  {b.get('riskNotes', '')}")
    else:
        s = r.get("setup") or {}
        ez = s.get("entryZone") or {}
        provider_label = (r.get("providerMeta") or {}).get("providerLabel", result["server"])
        lines.append(f"Engine:      DPX Unified Screenshot Engine ({provider_label})")
        lines.append(
            f"Instrument:  {r.get('instrument')} · {str(r.get('timeframe', '')).upper()} ({r.get('platform')})"
        )
        lines.append(
            f"Mode:        {str(r.get('analysisMode', '')).upper()} | Verification: {r.get('priceVerificationMode')}"
        )
        lines.append(
            f"Direction:   {r.get('overallDirection')} | Action: {s.get('action')} | Confidence: {s.get('confidenceScore')}%"
        )
        if s.get("action") == "NO TRADE":
            lines.append("")
            lines.append("[!] FIRM NO-TRADE DECISION — BELOW 80-100% ACCURACY GATE")
            lines.append("    Do NOT trade this setup. Entering anyway is strictly at your own risk.")
        lines.append(f"Entry Zone:  {ez.get('low', 'N/A')} - {ez.get('high', 'N/A')}")
        lines.append(
            f"Stop-Loss:   {s.get('stopLoss', 'N/A')} | TP1: {s.get('takeProfit1', 'N/A')} | TP2: {s.get('takeProfit2', 'N/A')}"
        )
        sizing = (s.get("positionSizing") or {}).get("recommendedLotsOrUnitsText")
        if sizing:
            lines.append(f"Sizing:      {sizing}")
        what_to_do = (r.get("beginnerSummary") or {}).get("whatToDo")
        if what_to_do:
            lines.append("")
            lines.append(f"Action Plan: {what_to_do}")

    lines.append("================================================================")
    return "\n".join(lines)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="DPX Trading Signals — Analyze chart screenshots from TradingView, MT4/MT5, Exness, Binance, Bybit, cTrader, NinjaTrader, or Mobile."
    )
    parser.add_argument("image_path", help="Path to chart screenshot (.png, .jpg, .webp)")
    parser.add_argument("--symbol", default="", help="Optional ticker override (e.g. XAUUSD, BTCUSDT, EURUSD)")
    parser.add_argument("--timeframe", default="", help="Optional timeframe override (e.g. 5m, 15m, 1h, 4h, 1d)")
    parser.add_argument(
        "--tool",
        "--platform",
        dest="tool",
        default="Auto",
        help="Trading tool: TradingView, MT4, MT5, Exness, Binance, Bybit, cTrader, NinjaTrader, Thinkorswim, Mobile, Auto",
    )
    parser.add_argument(
        "--mode",
        default="ict_smc",
        help="Analysis strategy: ict_smc | ict_only | smc_only | traditional | all_combined",
    )
    parser.add_argument(
        "--endpoint",
        choices=["screenshot", "hybrid"],
        default="screenshot",
        help="DPX endpoint to use when calling the server (default: screenshot)",
    )
    parser.add_argument("--balance", type=float, default=100.0, help="Account balance in USD (default: 100)")
    parser.add_argument("--risk", type=float, default=1.0, help="Risk percentage per trade (default: 1.0)")
    parser.add_argument("--currency", default="USD", help="Account currency code (default: USD)")
    parser.add_argument("--note", default="", help="Optional context note for the analyzer")
    parser.add_argument("--server", default=DEFAULT_SERVER, help=f"DPX server URL (default: {DEFAULT_SERVER})")
    parser.add_argument("--token", default=os.environ.get("DPX_AUTH_TOKEN", ""), help="DPX bearer token")
    parser.add_argument("--email", default=os.environ.get("DPX_EMAIL", ""), help="Optional DPX account email")
    parser.add_argument("--password", default=os.environ.get("DPX_PASSWORD", ""), help="Optional DPX password")
    parser.add_argument("--standalone", action="store_true", help="Call Gemini Vision API directly via GEMINI_API_KEY")
    parser.add_argument("--gemini-key", default="", help="Override GEMINI_API_KEY for --standalone mode")
    parser.add_argument("--model", default="gemini-2.5-flash", help="Gemini model for --standalone mode")
    parser.add_argument("--json", action="store_true", help="Print raw JSON output only")
    parser.add_argument("--out", default="", help="Save full JSON report to this file")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    args.server = args.server.rstrip("/")

    img_path = Path(args.image_path).expanduser().resolve()
    if not img_path.is_file():
        print(f"Error: Screenshot file not found: {img_path}", file=sys.stderr)
        return 1

    image_b64 = base64.b64encode(img_path.read_bytes()).decode("ascii")
    mime_type = detect_mime_type(img_path)

    try:
        if args.standalone:
            result = run_standalone_gemini(image_b64, mime_type, args)
        else:
            result = run_dpx_server(image_b64, mime_type, args)
    except Exception as exc:  # noqa: BLE001
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if args.out:
        Path(args.out).expanduser().resolve().write_text(
            json.dumps(result["report"], indent=2), encoding="utf-8"
        )

    if args.json:
        print(json.dumps(result["report"], indent=2))
    else:
        print(format_terminal_summary(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
