import { calcATRSeries as calcATR } from "./backtester.js";
import { OHLCVBar, Timeframe } from "./marketData.js";

export type SmcBias = "Bullish" | "Bearish" | "Neutral";

export interface SmcSwingNode {
  idx: number;
  time: number;
  date: string;
  scope: "external" | "internal";
  type: "high" | "low";
  price: number;
  label: "HH" | "HL" | "LH" | "LL" | "Swing H" | "Swing L";
}

export interface SmcStructureBreak {
  idx: number;
  time: number;
  date: string;
  scope: "external" | "internal";
  kind: "BOS" | "CHOCH";
  direction: "bullish" | "bearish";
  levelBroken: number;
  closePrice: number;
  reason: string;
  plainEnglish: string;
}

export interface SmcSupplyDemandZone {
  id: string;
  kind: "Supply Zone" | "Demand Zone";
  direction: "bullish" | "bearish";
  low: number;
  high: number;
  midpoint: number;
  time: number;
  date: string;
  impulseAtrMultiple: number;
  mitigated: boolean;
  fresh: boolean;
  confidence: number;
  reason: string;
  plainEnglish: string;
}

export interface SmcLiquidityLevel {
  id: string;
  kind: "EQH" | "EQL" | "Inducement" | "Liquidity Grab";
  side: "buy_side" | "sell_side";
  price: number;
  time: number;
  date: string;
  swept: boolean;
  reason: string;
}

export interface SmcAnalysisOutput {
  bias: SmcBias;
  confidence: number;
  externalTrend: "Bullish" | "Bearish" | "Range";
  internalTrend: "Bullish" | "Bearish" | "Range";
  externalRangeHigh: number;
  externalRangeLow: number;
  premiumDiscountState: "Premium" | "Discount" | "Equilibrium";
  swings: SmcSwingNode[];
  structureBreaks: SmcStructureBreak[];
  supplyZones: SmcSupplyDemandZone[];
  demandZones: SmcSupplyDemandZone[];
  liquidityLevels: SmcLiquidityLevel[];
  inducementLevel: SmcLiquidityLevel | null;
  evidence: string[];
  riskWarnings: string[];
  beginnerSummary: string;
}

function roundPx(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const abs = Math.abs(val);
  if (abs >= 1000) return Number(val.toFixed(2));
  if (abs >= 10) return Number(val.toFixed(3));
  if (abs >= 1) return Number(val.toFixed(4));
  return Number(val.toFixed(5));
}

function findPivots(
  bars: OHLCVBar[],
  lookback: number,
  scope: "external" | "internal"
): SmcSwingNode[] {
  const nodes: SmcSwingNode[] = [];
  for (let i = lookback; i < bars.length - lookback; i++) {
    let isHigh = true;
    let isLow = true;
    for (let k = 1; k <= lookback; k++) {
      if (bars[i].high < bars[i - k].high || bars[i].high <= bars[i + k].high) isHigh = false;
      if (bars[i].low > bars[i - k].low || bars[i].low >= bars[i + k].low) isLow = false;
    }
    if (isHigh) {
      nodes.push({
        idx: i,
        time: bars[i].time,
        date: bars[i].date,
        scope,
        type: "high",
        price: roundPx(bars[i].high),
        label: "Swing H",
      });
    }
    if (isLow) {
      nodes.push({
        idx: i,
        time: bars[i].time,
        date: bars[i].date,
        scope,
        type: "low",
        price: roundPx(bars[i].low),
        label: "Swing L",
      });
    }
  }

  let prevHigh: number | null = null;
  let prevLow: number | null = null;
  for (const n of nodes) {
    if (n.type === "high") {
      if (prevHigh !== null) {
        n.label = n.price > prevHigh ? "HH" : "LH";
      }
      prevHigh = n.price;
    } else {
      if (prevLow !== null) {
        n.label = n.price > prevLow ? "HL" : "LL";
      }
      prevLow = n.price;
    }
  }
  return nodes;
}

function detectBreaksForScope(
  bars: OHLCVBar[],
  swings: SmcSwingNode[],
  scope: "external" | "internal"
): { trend: "Bullish" | "Bearish" | "Range"; events: SmcStructureBreak[] } {
  const highs = swings.filter((s) => s.type === "high");
  const lows = swings.filter((s) => s.type === "low");
  const events: SmcStructureBreak[] = [];

  let activeTrend: "Bullish" | "Bearish" | "Range" = "Range";
  let lastBrokenHighIdx = -1;
  let lastBrokenLowIdx = -1;

  for (let i = 4; i < bars.length; i++) {
    const prevHigh = [...highs].reverse().find((h) => h.idx < i);
    const prevLow = [...lows].reverse().find((l) => l.idx < i);
    const close = bars[i].close;

    const bullBreak = Boolean(prevHigh && prevHigh.idx > lastBrokenHighIdx && close > prevHigh.price);
    const bearBreak = Boolean(prevLow && prevLow.idx > lastBrokenLowIdx && close < prevLow.price);

    if (bullBreak && prevHigh) {
      const kind: "BOS" | "CHOCH" = activeTrend === "Bearish" ? "CHOCH" : "BOS";
      events.push({
        idx: i,
        time: bars[i].time,
        date: bars[i].date,
        scope,
        kind,
        direction: "bullish",
        levelBroken: prevHigh.price,
        closePrice: roundPx(close),
        reason: `${scope.toUpperCase()} Bullish ${kind} above ${prevHigh.price} (${bars[i].date}).`,
        plainEnglish:
          kind === "CHOCH"
            ? `Momentum flipped bullish: buyers pushed price cleanly above the prior ${scope} ceiling at ${prevHigh.price}.`
            : `Uptrend confirmed: buyers broke a fresh ${scope} high above ${prevHigh.price}.`,
      });
      activeTrend = "Bullish";
      lastBrokenHighIdx = prevHigh.idx;
    }
    if (bearBreak && prevLow) {
      const kind: "BOS" | "CHOCH" = activeTrend === "Bullish" ? "CHOCH" : "BOS";
      events.push({
        idx: i,
        time: bars[i].time,
        date: bars[i].date,
        scope,
        kind,
        direction: "bearish",
        levelBroken: prevLow.price,
        closePrice: roundPx(close),
        reason: `${scope.toUpperCase()} Bearish ${kind} below ${prevLow.price} (${bars[i].date}).`,
        plainEnglish:
          kind === "CHOCH"
            ? `Momentum flipped bearish: sellers pushed price cleanly below the prior ${scope} floor at ${prevLow.price}.`
            : `Downtrend confirmed: sellers broke a fresh ${scope} low below ${prevLow.price}.`,
      });
      activeTrend = "Bearish";
      lastBrokenLowIdx = prevLow.idx;
    }
  }

  return { trend: activeTrend, events };
}

export function analyzeSmcOnBars(bars: OHLCVBar[], _timeframe?: Timeframe): SmcAnalysisOutput {
  if (bars.length < 15) {
    return {
      bias: "Neutral",
      confidence: 30,
      externalTrend: "Range",
      internalTrend: "Range",
      externalRangeHigh: bars[bars.length - 1]?.high ?? 0,
      externalRangeLow: bars[bars.length - 1]?.low ?? 0,
      premiumDiscountState: "Equilibrium",
      swings: [],
      structureBreaks: [],
      supplyZones: [],
      demandZones: [],
      liquidityLevels: [],
      inducementLevel: null,
      evidence: ["Not enough bars to map SMC structure."],
      riskWarnings: ["Insufficient candle history."],
      beginnerSummary: "Wait for more price history before mapping Supply/Demand zones.",
    };
  }

  const atrArr = calcATR(bars, 14);
  const atr = atrArr[atrArr.length - 1] || bars[bars.length - 1].close * 0.01;
  const lastPrice = bars[bars.length - 1].close;

  const externalSwings = findPivots(bars, 4, "external");
  const internalSwings = findPivots(bars, 2, "internal");
  const extRes = detectBreaksForScope(bars, externalSwings, "external");
  const intRes = detectBreaksForScope(bars, internalSwings, "internal");

  const extHighs = externalSwings.filter((s) => s.type === "high");
  const extLows = externalSwings.filter((s) => s.type === "low");
  const externalRangeHigh = roundPx(
    extHighs.length ? extHighs[extHighs.length - 1].price : Math.max(...bars.slice(-40).map((b) => b.high))
  );
  const externalRangeLow = roundPx(
    extLows.length ? extLows[extLows.length - 1].price : Math.min(...bars.slice(-40).map((b) => b.low))
  );
  const eq = (externalRangeHigh + externalRangeLow) / 2;
  const band = Math.max(1e-9, externalRangeHigh - externalRangeLow) * 0.08;
  const premiumDiscountState: "Premium" | "Discount" | "Equilibrium" =
    lastPrice > eq + band ? "Premium" : lastPrice < eq - band ? "Discount" : "Equilibrium";

  // Supply & Demand zones: base candle immediately before a strong impulsive 2-bar departure
  const supplyZones: SmcSupplyDemandZone[] = [];
  const demandZones: SmcSupplyDemandZone[] = [];

  for (let i = Math.max(2, bars.length - 100); i < bars.length - 2; i++) {
    const base = bars[i];
    const next1 = bars[i + 1];
    const next2 = bars[i + 2];
    const localAtr = Math.max(1e-9, atrArr[i] || atr);

    // Bullish Demand Zone (Drop-Base-Rally or small opposite/doji candle before strong up departure)
    const upImpulse = next2.close - base.high;
    if (
      upImpulse >= localAtr * 1.25 &&
      next1.close > next1.open &&
      next2.close > next1.close
    ) {
      const low = roundPx(base.low);
      const high = roundPx(Math.max(base.open, base.close, base.low + (base.high - base.low) * 0.75));
      if (high > low && lastPrice > low * 0.96) {
        let mitigated = false;
        for (let j = i + 3; j < bars.length; j++) {
          if (bars[j].low <= high && bars[j].close >= low) {
            mitigated = true;
            break;
          }
          if (bars[j].close < low) {
            mitigated = true;
            break;
          }
        }
        const invalidated = bars.slice(i + 3).some((b) => b.close < low);
        if (!invalidated) {
          const mult = Number((upImpulse / localAtr).toFixed(2));
          demandZones.push({
            id: `dem_${i}`,
            kind: "Demand Zone",
            direction: "bullish",
            low,
            high,
            midpoint: roundPx((low + high) / 2),
            time: base.time,
            date: base.date,
            impulseAtrMultiple: mult,
            mitigated,
            fresh: !mitigated,
            confidence: Math.min(92, Math.round(64 + mult * 8 + (!mitigated ? 10 : 0))),
            reason: `${!mitigated ? "Fresh" : "Tested"} SMC Demand Zone (${low}–${high}) before ${mult}x ATR rally.`,
            plainEnglish: `Buyers aggressively launched price upward (${mult}x normal move) from ${low}–${high}. Unfilled buy orders often wait here on a pullback.`,
          });
        }
      }
    }

    // Bearish Supply Zone (Rally-Base-Drop)
    const downImpulse = base.low - next2.close;
    if (
      downImpulse >= localAtr * 1.25 &&
      next1.close < next1.open &&
      next2.close < next1.close
    ) {
      const high = roundPx(base.high);
      const low = roundPx(Math.min(base.open, base.close, base.high - (base.high - base.low) * 0.75));
      if (high > low && lastPrice < high * 1.04) {
        let mitigated = false;
        for (let j = i + 3; j < bars.length; j++) {
          if (bars[j].high >= low && bars[j].close <= high) {
            mitigated = true;
            break;
          }
          if (bars[j].close > high) {
            mitigated = true;
            break;
          }
        }
        const invalidated = bars.slice(i + 3).some((b) => b.close > high);
        if (!invalidated) {
          const mult = Number((downImpulse / localAtr).toFixed(2));
          supplyZones.push({
            id: `sup_${i}`,
            kind: "Supply Zone",
            direction: "bearish",
            low,
            high,
            midpoint: roundPx((low + high) / 2),
            time: base.time,
            date: base.date,
            impulseAtrMultiple: mult,
            mitigated,
            fresh: !mitigated,
            confidence: Math.min(92, Math.round(64 + mult * 8 + (!mitigated ? 10 : 0))),
            reason: `${!mitigated ? "Fresh" : "Tested"} SMC Supply Zone (${low}–${high}) before ${mult}x ATR selloff.`,
            plainEnglish: `Sellers aggressively pushed price downward (${mult}x normal move) from ${low}–${high}. Unfilled sell orders often trigger reactions here on bounces.`,
          });
        }
      }
    }
  }

  // EQH / EQL & Inducement detection
  const liquidityLevels: SmcLiquidityLevel[] = [];
  const eqTol = Math.max(atr * 0.25, lastPrice * 0.0018);

  const recentIntHighs = internalSwings.filter((s) => s.type === "high").slice(-6);
  for (let i = 0; i < recentIntHighs.length - 1; i++) {
    const a = recentIntHighs[i];
    const b = recentIntHighs[i + 1];
    if (Math.abs(a.price - b.price) <= eqTol) {
      const lvl = roundPx(Math.max(a.price, b.price));
      const swept = bars.slice(b.idx + 1).some((x) => x.high > lvl);
      liquidityLevels.push({
        id: `smc_eqh_${b.idx}`,
        kind: "EQH",
        side: "buy_side",
        price: lvl,
        time: b.time,
        date: b.date,
        swept,
        reason: `Equal Highs around ${lvl} (resting buy-stop liquidity).`,
      });
    }
  }

  const recentIntLows = internalSwings.filter((s) => s.type === "low").slice(-6);
  for (let i = 0; i < recentIntLows.length - 1; i++) {
    const a = recentIntLows[i];
    const b = recentIntLows[i + 1];
    if (Math.abs(a.price - b.price) <= eqTol) {
      const lvl = roundPx(Math.min(a.price, b.price));
      const swept = bars.slice(b.idx + 1).some((x) => x.low < lvl);
      liquidityLevels.push({
        id: `smc_eql_${b.idx}`,
        kind: "EQL",
        side: "sell_side",
        price: lvl,
        time: b.time,
        date: b.date,
        swept,
        reason: `Equal Lows around ${lvl} (resting sell-stop liquidity).`,
      });
    }
  }

  // Inducement (IDM): internal pullback low above fresh demand (bullish) or internal high below fresh supply (bearish)
  let inducementLevel: SmcLiquidityLevel | null = null;
  const freshDemand = demandZones.filter((z) => z.fresh).slice(-1)[0];
  const freshSupply = supplyZones.filter((z) => z.fresh).slice(-1)[0];
  if (extRes.trend === "Bullish" && freshDemand) {
    const idmCandidate = [...recentIntLows]
      .reverse()
      .find((l) => l.price > freshDemand.high && l.price < lastPrice);
    if (idmCandidate) {
      inducementLevel = {
        id: `idm_low_${idmCandidate.idx}`,
        kind: "Inducement",
        side: "sell_side",
        price: idmCandidate.price,
        time: idmCandidate.time,
        date: idmCandidate.date,
        swept: bars.slice(idmCandidate.idx + 1).some((b) => b.low < idmCandidate.price),
        reason: `Internal Inducement Low (${idmCandidate.price}) sitting directly above Demand (${freshDemand.low}–${freshDemand.high}).`,
      };
      liquidityLevels.push(inducementLevel);
    }
  } else if (extRes.trend === "Bearish" && freshSupply) {
    const idmCandidate = [...recentIntHighs]
      .reverse()
      .find((h) => h.price < freshSupply.low && h.price > lastPrice);
    if (idmCandidate) {
      inducementLevel = {
        id: `idm_high_${idmCandidate.idx}`,
        kind: "Inducement",
        side: "buy_side",
        price: idmCandidate.price,
        time: idmCandidate.time,
        date: idmCandidate.date,
        swept: bars.slice(idmCandidate.idx + 1).some((b) => b.high > idmCandidate.price),
        reason: `Internal Inducement High (${idmCandidate.price}) sitting directly below Supply (${freshSupply.low}–${freshSupply.high}).`,
      };
      liquidityLevels.push(inducementLevel);
    }
  }

  // Score SMC directional bias
  let bullPts = 0;
  let bearPts = 0;
  const evidence: string[] = [];
  const riskWarnings: string[] = [];

  if (extRes.trend === "Bullish") {
    bullPts += 35;
    evidence.push(`External SMC structure is Bullish (Range ${externalRangeLow}–${externalRangeHigh}).`);
  } else if (extRes.trend === "Bearish") {
    bearPts += 35;
    evidence.push(`External SMC structure is Bearish (Range ${externalRangeLow}–${externalRangeHigh}).`);
  }

  if (intRes.trend === "Bullish") {
    bullPts += 25;
    evidence.push("Internal structure is making Bullish BOS/CHOCH.");
  } else if (intRes.trend === "Bearish") {
    bearPts += 25;
    evidence.push("Internal structure is making Bearish BOS/CHOCH.");
  }

  if (extRes.trend !== "Range" && intRes.trend !== "Range" && extRes.trend !== intRes.trend) {
    riskWarnings.push(
      `Internal structure (${intRes.trend}) is pulling back against External trend (${extRes.trend}) — treat counter-moves cautiously until alignment returns.`
    );
  }

  if (premiumDiscountState === "Discount") {
    bullPts += 15;
    evidence.push("Price sits in SMC Discount (<50% of external swing range), favoring Demand buys.");
  } else if (premiumDiscountState === "Premium") {
    bearPts += 15;
    evidence.push("Price sits in SMC Premium (>50% of external swing range), favoring Supply sells.");
  }

  if (freshDemand) {
    bullPts += 15;
    evidence.push(`Fresh Demand Zone active at ${freshDemand.low}–${freshDemand.high}.`);
  }
  if (freshSupply) {
    bearPts += 15;
    evidence.push(`Fresh Supply Zone active at ${freshSupply.low}–${freshSupply.high}.`);
  }

  const allBreaks = [...extRes.events, ...intRes.events].sort((a, b) => a.idx - b.idx);
  let bias: SmcBias = "Neutral";
  if (bullPts >= 45 && bullPts - bearPts >= 15) bias = "Bullish";
  else if (bearPts >= 45 && bearPts - bullPts >= 15) bias = "Bearish";

  const confidence = Math.min(92, Math.max(30, Math.max(bullPts, bearPts)));

  const beginnerSummary =
    bias === "Bullish"
      ? `Smart Money buyers control the trend (${extRes.trend} main trend, ${intRes.trend} short-term). Best buying interest is in lower Demand zones (${freshDemand ? `${freshDemand.low}–${freshDemand.high}` : `below ${roundPx(eq)}`}) rather than chasing highs.`
      : bias === "Bearish"
        ? `Smart Money sellers control the trend (${extRes.trend} main trend, ${intRes.trend} short-term). Best selling pressure sits in upper Supply zones (${freshSupply ? `${freshSupply.low}–${freshSupply.high}` : `above ${roundPx(eq)}`}).`
        : `External (${extRes.trend}) and internal (${intRes.trend}) structure are mixed right now, so waiting for a clean BOS or CHOCH avoids getting trapped in chop.`;

  return {
    bias,
    confidence,
    externalTrend: extRes.trend,
    internalTrend: intRes.trend,
    externalRangeHigh,
    externalRangeLow,
    premiumDiscountState,
    swings: [...externalSwings.slice(-8), ...internalSwings.slice(-8)],
    structureBreaks: allBreaks.slice(-10),
    supplyZones: supplyZones.slice(-5),
    demandZones: demandZones.slice(-5),
    liquidityLevels: liquidityLevels.slice(-6),
    inducementLevel,
    evidence,
    riskWarnings,
    beginnerSummary,
  };
}
