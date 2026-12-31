/**
 * Publication gate for manually authored signals.
 *
 * The AI radar validates its levels against live price before proposing them.
 * Admin-authored signals had no such check, so a hand-typed zone far from spot
 * could be published and then never fill. This module fetches live price and
 * applies the same geometry rules at publish time.
 */
import { fetchLiveMarketMicrostructure } from "./marketData.js";
import {
  maxEntryDistanceBpsFor,
  validateSignalGeometry,
  type SignalGeometryResult,
} from "./signalGeometryValidation.js";

export interface AdminSignalGateInput {
  symbol: string;
  direction: "BUY" | "SELL" | "NO TRADE";
  entryZone?: string | null;
  stopLoss?: string | number | null;
  takeProfit1?: string | number | null;
  timeframe?: string | null;
  /** Admin explicitly accepts publishing levels that live price cannot verify. */
  allowUnverifiedLevels?: boolean;
}

export interface AdminSignalGateResult {
  allowed: boolean;
  livePrice: number | null;
  provider: string | null;
  reason: string | null;
  geometry: SignalGeometryResult | null;
}

function formatBps(value: number | null | undefined): string {
  return Number.isFinite(value as number) ? `${Math.round(Number(value))}bps` : "unknown distance";
}

export async function gateAdminSignalPublication(
  input: AdminSignalGateInput
): Promise<AdminSignalGateResult> {
  let livePrice: number | null = null;
  let provider: string | null = null;
  try {
    const snapshot = await fetchLiveMarketMicrostructure(input.symbol);
    livePrice = Number.isFinite(snapshot.lastPrice as number) ? (snapshot.lastPrice as number) : null;
    provider = snapshot.provider ?? null;
  } catch {
    livePrice = null;
  }

  const geometry = validateSignalGeometry({
    direction: input.direction,
    entryZone: input.entryZone ?? null,
    stopLoss: input.stopLoss ?? null,
    takeProfit1: input.takeProfit1 ?? null,
    livePrice,
    timeframe: input.timeframe ?? null,
  });

  if (geometry.status === "invalid") {
    return {
      allowed: false,
      livePrice,
      provider,
      reason: `Signal geometry rejected: ${geometry.errors.join(" ")} Live ${input.symbol} is ${livePrice ?? "unavailable"} and the entry sits ${formatBps(
        geometry.metrics.entryDistanceBps
      )} away (limit ${formatBps(maxEntryDistanceBpsFor(input.timeframe))} for ${input.timeframe ?? "this timeframe"}).`,
      geometry,
    };
  }

  if (geometry.status === "unverified" && !input.allowUnverifiedLevels) {
    return {
      allowed: false,
      livePrice,
      provider,
      reason: `Cannot verify ${input.symbol} against a live price, so the entry zone is unchecked. Retry when the feed recovers, or resend with allowUnverifiedLevels: true to publish anyway.`,
      geometry,
    };
  }

  return { allowed: true, livePrice, provider, reason: null, geometry };
}
