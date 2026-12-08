import crypto from "node:crypto";
import { hasImportedFill, recordWalletTradePnl, WalletTxSource } from "./journalStore.js";

export type BrokerType = "auto" | "mt5" | "exness" | "bybit" | "binance" | "generic";

export interface ParsedBrokerFill {
  fingerprint: string;
  broker: Exclude<BrokerType, "auto">;
  externalId?: string;
  symbol: string;
  side: "Buy" | "Sell";
  qty: number | null;
  entryPrice: number | null;
  exitPrice: number | null;
  grossPnlUsd: number;
  feeUsd: number;
  netPnlUsd: number;
  closedAt: string;
}

export interface BrokerImportResult {
  broker: string;
  totalParsed: number;
  importedCount: number;
  skippedDuplicateCount: number;
  skippedZeroPnlCount: number;
  totalNetPnlUsd: number;
  totalFeesUsd: number;
  fills: ParsedBrokerFill[];
}

export interface ExchangeSyncStatus {
  bybit: {
    configured: boolean;
    mode: "read-only-v5";
    envVars: string[];
  };
  binance: {
    configured: boolean;
    mode: "read-only-futures";
    envVars: string[];
  };
}

function cleanCell(raw: string): string {
  return raw.replace(/^\uFEFF/, "").trim();
}

function detectDelimiter(headerLine: string): string {
  const counts = {
    "\t": (headerLine.match(/\t/g) ?? []).length,
    ";": (headerLine.match(/;/g) ?? []).length,
    ",": (headerLine.match(/,/g) ?? []).length,
  };
  if (counts["\t"] >= counts[";"] && counts["\t"] >= counts[","] && counts["\t"] > 0) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cleanCell(current));
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(cleanCell(current));
  return cells;
}

function parseFlexibleNumber(val: string | undefined): number | null {
  if (!val) return null;
  // Strip currency signs, spaces, USDT/USD suffixes, handle parentheses for negatives e.g. (45.20)
  let s = val.trim();
  const isParenNeg = /^\(.*\)$/.test(s);
  s = s.replace(/[()$€£,\s]/g, "").replace(/(USDT|USDC|USD|BUSD)$/i, "");
  if (!s || s === "-" || s.toLowerCase() === "n/a") return null;
  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  return isParenNeg ? -Math.abs(num) : num;
}

function normalizeHeaderKey(h: string): string {
  return h
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function normalizeDateIso(raw: string | undefined): string {
  if (!raw || !raw.trim()) return new Date().toISOString();
  const cleaned = raw.trim().replace(/\./g, "-").replace(" ", "T");
  const d = new Date(cleaned.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(cleaned) ? cleaned : `${cleaned}Z`);
  if (Number.isFinite(d.getTime())) return d.toISOString();
  const d2 = new Date(raw.trim());
  if (Number.isFinite(d2.getTime())) return d2.toISOString();
  return new Date().toISOString();
}

function normalizeSide(raw: string | undefined): "Buy" | "Sell" | null {
  const s = (raw || "").trim().toLowerCase();
  if (!s) return "Buy";
  if (s.includes("balance") || s.includes("credit") || s.includes("deposit") || s.includes("withdraw")) {
    return null;
  }
  if (s.includes("sell") || s.includes("short") || s.includes("ask")) return "Sell";
  return "Buy";
}

export function buildFillFingerprint(input: {
  broker: string;
  externalId?: string;
  symbol: string;
  side: string;
  closedAt: string;
  netPnlUsd: number;
  qty: number | null;
  entryPrice: number | null;
  exitPrice: number | null;
}): string {
  const payload = [
    input.broker.toLowerCase(),
    input.externalId || "",
    input.symbol.toUpperCase(),
    input.side,
    input.closedAt.slice(0, 19),
    input.netPnlUsd.toFixed(4),
    input.qty?.toFixed(6) ?? "",
    input.entryPrice?.toFixed(6) ?? "",
    input.exitPrice?.toFixed(6) ?? "",
  ].join("|");
  return `fill_${crypto.createHash("sha256").update(payload).digest("hex").slice(0, 20)}`;
}

function pickField(row: Record<string, string>, keys: string[]): string | undefined {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== "") return row[k];
  }
  // partial key match fallback
  const rowKeys = Object.keys(row);
  for (const k of keys) {
    const found = rowKeys.find((rk) => rk === k || rk.includes(k));
    if (found && row[found] !== "") return row[found];
  }
  return undefined;
}

function detectBrokerFromHeaders(
  headers: string[],
  hint: BrokerType
): Exclude<BrokerType, "auto"> {
  if (hint !== "auto") return hint;
  const joined = headers.join(" ");
  if (joined.includes("swap") || joined.includes("ticket") || joined.includes("s_l") || joined.includes("position_id")) {
    return joined.includes("exness") ? "exness" : "mt5";
  }
  if (joined.includes("closed_p_l") || joined.includes("exec_fee") || joined.includes("contracts")) {
    return "bybit";
  }
  if (joined.includes("realized_profit") || joined.includes("quote_asset") || joined.includes("commission_asset")) {
    return "binance";
  }
  return "generic";
}

export function parseBrokerTradesCsv(
  csvText: string,
  brokerHint: BrokerType = "auto"
): { broker: Exclude<BrokerType, "auto">; fills: ParsedBrokerFill[] } {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one closed trade row.");
  }

  // Locate actual table header if broker export has metadata preamble lines (common in MT5/Exness)
  let headerIdx = 0;
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const lower = lines[i].toLowerCase();
    if (
      (lower.includes("symbol") || lower.includes("contracts") || lower.includes("instrument")) &&
      (lower.includes("profit") || lower.includes("pnl") || lower.includes("p&l") || lower.includes("p_l"))
    ) {
      headerIdx = i;
      break;
    }
  }

  const delimiter = detectDelimiter(lines[headerIdx]);
  const rawHeaders = splitDelimitedLine(lines[headerIdx], delimiter);
  const headers = rawHeaders.map(normalizeHeaderKey);
  const broker = detectBrokerFromHeaders(headers, brokerHint);

  const fills: ParsedBrokerFill[] = [];

  for (let r = headerIdx + 1; r < lines.length; r++) {
    const cols = splitDelimitedLine(lines[r], delimiter);
    if (cols.length < 2) continue;

    const row: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) {
        row[headers[c]] = cols[c] ?? "";
      }
    }

    const rawSymbol = pickField(row, ["symbol", "contracts", "contract", "instrument", "pair", "ticker", "market"]);
    if (!rawSymbol) continue;
    const cleanedSymbol = rawSymbol.toUpperCase().replace(/[^A-Z0-9._-]/g, "");
    if (!cleanedSymbol || /^(TOTAL|SUMMARY|BALANCE)$/i.test(cleanedSymbol)) continue;

    const sideRaw = pickField(row, ["side", "type", "direction", "action", "order_side"]);
    const side = normalizeSide(sideRaw);
    if (side === null) continue; // balance / credit / transfer row

    const grossPnl = parseFlexibleNumber(
      pickField(row, [
        "profit",
        "closed_p_l",
        "closed_pnl",
        "realized_profit",
        "realized_pnl",
        "realised_p_l",
        "pnl",
        "net_pnl",
        "p_l",
        "net_profit",
      ])
    );
    if (grossPnl === null) continue;

    const commission = parseFlexibleNumber(pickField(row, ["commission", "fee", "exec_fee", "trading_fee"])) ?? 0;
    const swap = parseFlexibleNumber(pickField(row, ["swap", "funding_fee"])) ?? 0;

    // MT5 / Exness often report commission and swap as negative numbers (e.g. -3.50); Bybit/Binance sometimes report positive fee
    const signedAdjustment =
      commission < 0 || swap < 0
        ? commission + swap
        : -(Math.abs(commission) + Math.abs(swap));
    const feeUsd = Number((Math.abs(commission) + Math.abs(swap)).toFixed(4));

    // Avoid double-counting fees if column explicitly said "net_pnl" or "net_profit"
    const hasNetColumn = Boolean(row.net_pnl || row.net_profit);
    const netPnlUsd = Number((hasNetColumn ? grossPnl : grossPnl + signedAdjustment).toFixed(2));

    const qty = parseFlexibleNumber(
      pickField(row, ["volume", "qty", "quantity", "executed", "size", "lots", "amount"])
    );
    const entryPrice = parseFlexibleNumber(
      pickField(row, ["open_price", "entry_price", "avg_entry_price", "price"])
    );
    const exitPrice = parseFlexibleNumber(
      pickField(row, ["close_price", "exit_price", "avg_exit_price"])
    );
    const closedAt = normalizeDateIso(
      pickField(row, ["close_time", "closed_at", "trade_time", "update_time", "date", "time", "open_time"])
    );
    const externalId = pickField(row, ["ticket", "position_id", "position", "order_id", "trade_id", "id"]);

    const fingerprint = buildFillFingerprint({
      broker,
      externalId,
      symbol: cleanedSymbol,
      side,
      closedAt,
      netPnlUsd,
      qty,
      entryPrice,
      exitPrice,
    });

    fills.push({
      fingerprint,
      broker,
      externalId,
      symbol: cleanedSymbol,
      side,
      qty,
      entryPrice,
      exitPrice,
      grossPnlUsd: Number(grossPnl.toFixed(2)),
      feeUsd,
      netPnlUsd,
      closedAt,
    });
  }

  if (fills.length === 0) {
    throw new Error(
      "No valid closed trade rows could be parsed. Ensure your CSV includes Symbol and Profit / Closed P&L columns."
    );
  }

  return { broker, fills };
}

export function applyBrokerFillsToWallet(
  fills: ParsedBrokerFill[],
  source: Extract<WalletTxSource, "broker_csv" | "broker_api">,
  brokerLabel: string
): BrokerImportResult {
  let importedCount = 0;
  let skippedDuplicateCount = 0;
  let skippedZeroPnlCount = 0;
  let totalNetPnlUsd = 0;
  let totalFeesUsd = 0;

  // Apply oldest-first so wallet balance & drawdown progression reflect real chronological sequence
  const chronological = fills.slice().sort((a, b) => a.closedAt.localeCompare(b.closedAt));

  for (const fill of chronological) {
    if (hasImportedFill(fill.fingerprint)) {
      skippedDuplicateCount++;
      continue;
    }
    if (Math.abs(fill.netPnlUsd) < 0.01) {
      skippedZeroPnlCount++;
      continue;
    }

    const kind = fill.netPnlUsd >= 0 ? "profit" : "loss";
    const feeNote = fill.feeUsd > 0 ? ` (after $${fill.feeUsd.toFixed(2)} fees)` : "";
    const qtyNote = fill.qty !== null ? ` · qty ${fill.qty}` : "";
    const pxNote =
      fill.entryPrice !== null && fill.exitPrice !== null
        ? ` · ${fill.entryPrice}→${fill.exitPrice}`
        : "";

    recordWalletTradePnl({
      kind,
      amountUsd: Math.abs(fill.netPnlUsd),
      symbol: fill.symbol,
      externalRef: fill.fingerprint,
      note: `[${fill.broker.toUpperCase()} Sync] ${fill.side}${qtyNote}${pxNote}${feeNote} · ${fill.closedAt.slice(0, 10)}`,
      source,
    });

    importedCount++;
    totalNetPnlUsd = Number((totalNetPnlUsd + fill.netPnlUsd).toFixed(2));
    totalFeesUsd = Number((totalFeesUsd + fill.feeUsd).toFixed(2));
  }

  return {
    broker: brokerLabel,
    totalParsed: fills.length,
    importedCount,
    skippedDuplicateCount,
    skippedZeroPnlCount,
    totalNetPnlUsd,
    totalFeesUsd,
    fills: chronological.reverse(),
  };
}

export function getExchangeSyncStatus(): ExchangeSyncStatus {
  const bybitConfigured = Boolean(
    process.env.BYBIT_API_KEY?.trim() && process.env.BYBIT_API_SECRET?.trim()
  );
  const binanceConfigured = Boolean(
    process.env.BINANCE_API_KEY?.trim() && process.env.BINANCE_API_SECRET?.trim()
  );
  return {
    bybit: {
      configured: bybitConfigured,
      mode: "read-only-v5",
      envVars: ["BYBIT_API_KEY", "BYBIT_API_SECRET"],
    },
    binance: {
      configured: binanceConfigured,
      mode: "read-only-futures",
      envVars: ["BINANCE_API_KEY", "BINANCE_API_SECRET"],
    },
  };
}

async function fetchBybitClosedPnlFills(): Promise<ParsedBrokerFill[]> {
  const apiKey = (process.env.BYBIT_API_KEY || "").trim();
  const apiSecret = (process.env.BYBIT_API_SECRET || "").trim();
  if (!apiKey || !apiSecret) {
    throw new Error(
      "BYBIT_API_KEY and BYBIT_API_SECRET are not configured in Settings > Secrets. Use read-only API credentials or import your Bybit CSV export."
    );
  }

  const timestamp = String(Date.now());
  const recvWindow = "5000";
  const query = "category=linear&limit=50";
  const signPayload = `${timestamp}${apiKey}${recvWindow}${query}`;
  const signature = crypto.createHmac("sha256", apiSecret).update(signPayload).digest("hex");

  const baseUrl =
    process.env.BYBIT_TESTNET === "true" ? "https://api-testnet.bybit.com" : "https://api.bybit.com";

  const resp = await fetch(`${baseUrl}/v5/position/closed-pnl?${query}`, {
    headers: {
      "X-BAPI-API-KEY": apiKey,
      "X-BAPI-SIGN": signature,
      "X-BAPI-TIMESTAMP": timestamp,
      "X-BAPI-RECV-WINDOW": recvWindow,
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!resp.ok) {
    throw new Error(`Bybit API HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as {
    retCode?: number;
    retMsg?: string;
    result?: { list?: Array<Record<string, string>> };
  };
  if (json.retCode !== 0) {
    throw new Error(`Bybit API error (${json.retCode}): ${json.retMsg || "Unknown error"}`);
  }

  const rows = json.result?.list ?? [];
  return rows.map((r) => {
    const symbol = (r.symbol || "UNKNOWN").toUpperCase();
    const side: "Buy" | "Sell" = String(r.side || "").toLowerCase() === "sell" ? "Sell" : "Buy";
    const qty = Number.isFinite(Number(r.qty)) ? Number(r.qty) : null;
    const entryPrice = Number.isFinite(Number(r.avgEntryPrice)) ? Number(r.avgEntryPrice) : null;
    const exitPrice = Number.isFinite(Number(r.avgExitPrice)) ? Number(r.avgExitPrice) : null;
    const netPnlUsd = Number((Number(r.closedPnl) || 0).toFixed(2));
    const openFee = Math.abs(Number(r.openFee) || 0);
    const closeFee = Math.abs(Number(r.closeFee) || 0);
    const feeUsd = Number((openFee + closeFee).toFixed(4));
    const closedMs = Number(r.updatedTime || r.createdTime) || Date.now();
    const closedAt = new Date(closedMs).toISOString();
    const externalId = r.orderId || undefined;

    return {
      fingerprint: buildFillFingerprint({
        broker: "bybit",
        externalId,
        symbol,
        side,
        closedAt,
        netPnlUsd,
        qty,
        entryPrice,
        exitPrice,
      }),
      broker: "bybit",
      externalId,
      symbol,
      side,
      qty,
      entryPrice,
      exitPrice,
      grossPnlUsd: Number((netPnlUsd + feeUsd).toFixed(2)),
      feeUsd,
      netPnlUsd,
      closedAt,
    };
  });
}

async function fetchBinanceFuturesFills(): Promise<ParsedBrokerFill[]> {
  const apiKey = (process.env.BINANCE_API_KEY || "").trim();
  const apiSecret = (process.env.BINANCE_API_SECRET || "").trim();
  if (!apiKey || !apiSecret) {
    throw new Error(
      "BINANCE_API_KEY and BINANCE_API_SECRET are not configured in Settings > Secrets. Use read-only API credentials or import your Binance CSV export."
    );
  }

  const timestamp = Date.now();
  const query = `limit=100&timestamp=${timestamp}`;
  const signature = crypto.createHmac("sha256", apiSecret).update(query).digest("hex");

  const resp = await fetch(`https://fapi.binance.com/fapi/v1/userTrades?${query}&signature=${signature}`, {
    headers: { "X-MBX-APIKEY": apiKey },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Binance Futures API HTTP ${resp.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`);
  }
  const trades = (await resp.json()) as Array<Record<string, any>>;
  if (!Array.isArray(trades)) return [];

  return trades
    .filter((t) => Math.abs(Number(t.realizedPnl) || 0) > 0)
    .map((t) => {
      const symbol = String(t.symbol || "UNKNOWN").toUpperCase();
      const side: "Buy" | "Sell" = String(t.side || "").toUpperCase() === "SELL" ? "Sell" : "Buy";
      const qty = Number.isFinite(Number(t.qty)) ? Number(t.qty) : null;
      const exitPrice = Number.isFinite(Number(t.price)) ? Number(t.price) : null;
      const grossPnlUsd = Number((Number(t.realizedPnl) || 0).toFixed(2));
      const feeUsd = Number(Math.abs(Number(t.commission) || 0).toFixed(4));
      const netPnlUsd = Number((grossPnlUsd - feeUsd).toFixed(2));
      const closedAt = new Date(Number(t.time) || Date.now()).toISOString();
      const externalId = t.id ? String(t.id) : undefined;

      return {
        fingerprint: buildFillFingerprint({
          broker: "binance",
          externalId,
          symbol,
          side,
          closedAt,
          netPnlUsd,
          qty,
          entryPrice: null,
          exitPrice,
        }),
        broker: "binance",
        externalId,
        symbol,
        side,
        qty,
        entryPrice: null,
        exitPrice,
        grossPnlUsd,
        feeUsd,
        netPnlUsd,
        closedAt,
      };
    });
}

export async function syncReadOnlyExchange(
  exchange: "auto" | "bybit" | "binance" = "auto"
): Promise<BrokerImportResult> {
  const status = getExchangeSyncStatus();
  let target: "bybit" | "binance";

  if (exchange === "auto") {
    if (status.bybit.configured) target = "bybit";
    else if (status.binance.configured) target = "binance";
    else {
      throw new Error(
        "No read-only exchange API keys are set in Settings > Secrets (BYBIT_API_KEY/BYBIT_API_SECRET or BINANCE_API_KEY/BINANCE_API_SECRET). You can immediately import your MT5, Exness, Bybit, or Binance CSV trade history instead."
      );
    }
  } else {
    target = exchange;
  }

  const fills = target === "bybit" ? await fetchBybitClosedPnlFills() : await fetchBinanceFuturesFills();
  return applyBrokerFillsToWallet(fills, "broker_api", `${target.toUpperCase()} Read-Only API`);
}
