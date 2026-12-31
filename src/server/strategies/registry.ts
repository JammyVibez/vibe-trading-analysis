import { openingRangeBreakout } from "./openingRangeBreakout.js";
import { sessionBreakout } from "./sessionBreakout.js";
import { trendPullback } from "./trendPullback.js";
import { FOREX_MAJORS, type StrategyDefinition, type StrategyId } from "./types.js";
import type { NormalizedInstrument } from "../marketData.js";

export const STRATEGIES: StrategyDefinition[] = [
  openingRangeBreakout,
  sessionBreakout,
  trendPullback,
];

/** Strategies that trade one instrument. Pairs is registered separately because it needs two feeds. */
export function getStrategy(id: StrategyId): StrategyDefinition | undefined {
  return STRATEGIES.find((s) => s.id === id);
}

export function strategiesForInstrument(symbol: string, assetClass: NormalizedInstrument["assetClass"]): StrategyDefinition[] {
  const supported = STRATEGIES.filter((s) => s.assetClasses.includes(assetClass));
  const isMajor = (FOREX_MAJORS as readonly string[]).includes(symbol.toUpperCase());
  if (assetClass === "forex" && !isMajor) {
    // Exotic crosses have spreads and gaps that these session rules were not designed for.
    return supported.filter((s) => s.id !== "session_breakout");
  }
  return supported;
}

export interface StrategyCatalogueEntry {
  id: StrategyId;
  name: string;
  premise: string;
  assetClasses: string[];
  timeframes: string[];
  requiresPair: boolean;
}

export function strategyCatalogue(): StrategyCatalogueEntry[] {
  return [
    ...STRATEGIES.map((s) => ({
      id: s.id,
      name: s.name,
      premise: s.premise,
      assetClasses: s.assetClasses,
      timeframes: s.timeframes,
      requiresPair: false,
    })),
    {
      id: "pairs_relative_value" as StrategyId,
      name: "Pairs / relative value",
      premise:
        "Two linked instruments share a slow-moving ratio. Stretch the log ratio against its own distribution and trade the reversion, not the direction.",
      assetClasses: ["forex", "commodity", "crypto", "index", "equity"],
      timeframes: ["15m", "1h", "4h"],
      requiresPair: true,
    },
  ];
}
