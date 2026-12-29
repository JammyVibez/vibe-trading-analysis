import type { OHLCVBar } from "./marketData.js";

export type KillzoneName =
  | "ASIAN_RANGE"
  | "LONDON_OPEN"
  | "NY_AM_KILLZONE"
  | "LONDON_NY_OVERLAP"
  | "NY_PM"
  | "OFF_SESSION";

export interface HtfAnchorLevel {
  key: "PDH" | "PDL" | "PWH" | "PWL" | "ASIAN_HIGH" | "ASIAN_LOW" | "DAILY_OPEN" | "WEEKLY_OPEN";
  label: string;
  price: number;
  kind: "buy_side_liquidity" | "sell_side_liquidity" | "equilibrium_open";
}

export interface AnchorSweepEvent {
  anchorKey: HtfAnchorLevel["key"];
  label: string;
  level: number;
  sweepSide: "BUY_SIDE_SWEPT" | "SELL_SIDE_SWEPT";
  directionBias: "Bullish" | "Bearish";
  barsAgo: number;
  note: string;
}

export interface HtfAnchorsReport {
  computedAt: string;
  referenceTime: number;
  referencePrice: number;
  killzone: KillzoneName;
  killzoneLabel: string;
  isHighLiquidityWindow: boolean;
  pdh: number | null;
  pdl: number | null;
  pwh: number | null;
  pwl: number | null;
  asianHigh: number | null;
  asianLow: number | null;
  dailyOpen: number | null;
  weeklyOpen: number | null;
  levels: HtfAnchorLevel[];
  recentSweeps: AnchorSweepEvent[];
  drawOnLiquidity: {
    side: "BUY_SIDE" | "SELL_SIDE";
    label: string;
    price: number;
    distancePct: number;
  } | null;
  wallCheck: {
    action: "BUY" | "SELL" | "NO TRADE";
    blockedIntoWall: boolean;
    blockingLevelLabel: string | null;
    blockingLevelPrice: number | null;
    roomToWallPct: number | null;
    roomFractionToTp1: number | null;
    warning: string | null;
  };
  summary: string;
}

function toUtcDayKey(tsMs: number): string {
  const d = new Date(tsMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** ISO-like Monday-anchored UTC week key (e.g., 2026-W52-start) */
function toUtcWeekKey(tsMs: number): string {
  const d = new Date(tsMs);
  const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + offsetToMonday));
  return toUtcDayKey(mon.getTime());
}

export function classifyUtcKillzone(tsMs: number): {
  killzone: KillzoneName;
  killzoneLabel: string;
  isHighLiquidityWindow: boolean;
} {
  const d = new Date(tsMs);
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  // London/NY Overlap: 12:00 - 16:00 UTC (highest intraday institutional flow)
  if (mins >= 12 * 60 && mins < 16 * 60) {
    return {
      killzone: "LONDON_NY_OVERLAP",
      killzoneLabel: "London / NY Overlap",
      isHighLiquidityWindow: true,
    };
  }
  // London Open Killzone: 07:00 - 11:00 UTC
  if (mins >= 7 * 60 && mins < 11 * 60) {
    return {
      killzone: "LONDON_OPEN",
      killzoneLabel: "London Open Killzone",
      isHighLiquidityWindow: true,
    };
  }
  // NY AM / Overlap tail: 11:00 - 12:00 or 16:00 - 17:00 UTC
  if (mins >= 11 * 60 && mins < 12 * 60) {
    return {
      killzone: "NY_AM_KILLZONE",
      killzoneLabel: "Pre-NY / London Session",
      isHighLiquidityWindow: true,
    };
  }
  if (mins >= 16 * 60 && mins < 18 * 60) {
    return {
      killzone: "NY_PM",
      killzoneLabel: "NY PM Session",
      isHighLiquidityWindow: true,
    };
  }
  // Asian Range: 00:00 - 07:00 UTC
  if (mins >= 0 && mins < 7 * 60) {
    return {
      killzone: "ASIAN_RANGE",
      killzoneLabel: "Asian Accumulation Range",
      isHighLiquidityWindow: false,
    };
  }
  return {
    killzone: "OFF_SESSION",
    killzoneLabel: "Late NY / Rollover",
    isHighLiquidityWindow: false,
  };
}

function fmtAnchorPrice(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 10) return val.toFixed(3);
  if (abs >= 1) return val.toFixed(4);
  return val.toFixed(5);
}

/**
 * Pure, look-ahead-free computation of PDH/PDL, PWH/PWL, Asian High/Low,
 * Daily Open, Weekly Open, recent sweeps, next Draw on Liquidity, and
 * Room-to-TP1 wall veto.
 */
export function computeHtfAnchors(params: {
  intradayBars: OHLCVBar[];
  dailyBars?: OHLCVBar[];
  action?: "BUY" | "SELL" | "NO TRADE";
  entryPrice?: number | null;
  takeProfit1?: number | null;
  atr?: number | null;
}): HtfAnchorsReport {
  const bars = [...(params.intradayBars || [])]
    .filter((b) => Number.isFinite(b.time) && Number.isFinite(b.high) && Number.isFinite(b.low) && Number.isFinite(b.close))
    .sort((a, b) => a.time - b.time);

  const daily = [...(params.dailyBars || [])]
    .filter((b) => Number.isFinite(b.time) && Number.isFinite(b.high) && Number.isFinite(b.low) && Number.isFinite(b.close))
    .sort((a, b) => a.time - b.time);

  const lastBar = bars[bars.length - 1] || daily[daily.length - 1];
  const refTime = lastBar ? lastBar.time : Date.now();
  const refPrice = lastBar ? lastBar.close : 0;
  const action = params.action || "NO TRADE";
  const kz = classifyUtcKillzone(refTime);

  const currentDayKey = toUtcDayKey(refTime);
  const currentWeekKey = toUtcWeekKey(refTime);

  // Filter strictly non-future bars to guarantee zero look-ahead bias
  const pastDaily = daily.filter((b) => b.time <= refTime);
  const pastIntraday = bars.filter((b) => b.time <= refTime);

  // --- PDH / PDL / Daily Open ---
  let pdh: number | null = null;
  let pdl: number | null = null;
  let dailyOpen: number | null = null;

  // Prefer completed daily bar strictly prior to current UTC day
  const completedDailyBars = pastDaily.filter((b) => toUtcDayKey(b.time) < currentDayKey);
  if (completedDailyBars.length > 0) {
    const prevDayBar = completedDailyBars[completedDailyBars.length - 1];
    pdh = prevDayBar.high;
    pdl = prevDayBar.low;
  }
  const todayDailyBar = pastDaily.find((b) => toUtcDayKey(b.time) === currentDayKey);
  if (todayDailyBar) {
    dailyOpen = todayDailyBar.open;
  }

  // Fallback / enrichment from intraday bars grouped by UTC day
  const dayBuckets = new Map<string, { high: number; low: number; open: number; bars: OHLCVBar[] }>();
  for (const b of pastIntraday) {
    const key = toUtcDayKey(b.time);
    const existing = dayBuckets.get(key);
    if (!existing) {
      dayBuckets.set(key, { high: b.high, low: b.low, open: b.open, bars: [b] });
    } else {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
      existing.bars.push(b);
    }
  }
  const sortedPastDayKeys = [...dayBuckets.keys()].filter((k) => k < currentDayKey).sort();
  if ((pdh === null || pdl === null) && sortedPastDayKeys.length > 0) {
    const prevBucket = dayBuckets.get(sortedPastDayKeys[sortedPastDayKeys.length - 1])!;
    pdh = prevBucket.high;
    pdl = prevBucket.low;
  }
  if (dailyOpen === null) {
    const todayBucket = dayBuckets.get(currentDayKey);
    if (todayBucket) dailyOpen = todayBucket.open;
  }

  // --- PWH / PWL / Weekly Open ---
  let pwh: number | null = null;
  let pwl: number | null = null;
  let weeklyOpen: number | null = null;

  const hasPriorDailyWeek = pastDaily.some((b) => toUtcWeekKey(b.time) < currentWeekKey);
  const weekSource = hasPriorDailyWeek || pastDaily.length >= 10 ? pastDaily : pastIntraday;
  const weekBuckets = new Map<string, { high: number; low: number; open: number }>();
  for (const b of weekSource) {
    const wk = toUtcWeekKey(b.time);
    const existing = weekBuckets.get(wk);
    if (!existing) {
      weekBuckets.set(wk, { high: b.high, low: b.low, open: b.open });
    } else {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
    }
  }
  const sortedPastWeekKeys = [...weekBuckets.keys()].filter((k) => k < currentWeekKey).sort();
  if (sortedPastWeekKeys.length > 0) {
    const prevWk = weekBuckets.get(sortedPastWeekKeys[sortedPastWeekKeys.length - 1])!;
    pwh = prevWk.high;
    pwl = prevWk.low;
  }
  const curWk = weekBuckets.get(currentWeekKey);
  if (curWk) weeklyOpen = curWk.open;

  // --- Asian Session Range High/Low (00:00 - 07:00 UTC) ---
  let asianHigh: number | null = null;
  let asianLow: number | null = null;
  const todayIntraday = dayBuckets.get(currentDayKey)?.bars || [];
  const asianBars = todayIntraday.filter((b) => {
    const h = new Date(b.time).getUTCHours();
    return h >= 0 && h < 7;
  });
  // Only treat Asian range as complete/usable once we have at least 2 bars (or we're past 07:00 UTC)
  if (asianBars.length >= 2) {
    asianHigh = Math.max(...asianBars.map((b) => b.high));
    asianLow = Math.min(...asianBars.map((b) => b.low));
  }

  // Assemble clean anchor list
  const levels: HtfAnchorLevel[] = [];
  if (pdh !== null) levels.push({ key: "PDH", label: "Previous Day High", price: pdh, kind: "buy_side_liquidity" });
  if (pdl !== null) levels.push({ key: "PDL", label: "Previous Day Low", price: pdl, kind: "sell_side_liquidity" });
  if (pwh !== null) levels.push({ key: "PWH", label: "Previous Week High", price: pwh, kind: "buy_side_liquidity" });
  if (pwl !== null) levels.push({ key: "PWL", label: "Previous Week Low", price: pwl, kind: "sell_side_liquidity" });
  if (asianHigh !== null && new Date(refTime).getUTCHours() >= 7) {
    levels.push({ key: "ASIAN_HIGH", label: "Asian Range High", price: asianHigh, kind: "buy_side_liquidity" });
  }
  if (asianLow !== null && new Date(refTime).getUTCHours() >= 7) {
    levels.push({ key: "ASIAN_LOW", label: "Asian Range Low", price: asianLow, kind: "sell_side_liquidity" });
  }
  if (dailyOpen !== null) levels.push({ key: "DAILY_OPEN", label: "Daily Open", price: dailyOpen, kind: "equilibrium_open" });
  if (weeklyOpen !== null) levels.push({ key: "WEEKLY_OPEN", label: "Weekly Open", price: weeklyOpen, kind: "equilibrium_open" });

  // --- Recent Anchor Sweeps (last 16 intraday bars) ---
  const recentSweeps: AnchorSweepEvent[] = [];
  const lookbackSlice = pastIntraday.slice(-16);
  for (const lvl of levels) {
    if (lvl.kind === "equilibrium_open") continue;
    for (let i = lookbackSlice.length - 1; i >= 0; i--) {
      const b = lookbackSlice[i];
      const barsAgo = lookbackSlice.length - 1 - i;
      // Buy-side sweep: wick traded above level, body closed back below
      if (lvl.kind === "buy_side_liquidity" && b.high > lvl.price && b.close < lvl.price) {
        recentSweeps.push({
          anchorKey: lvl.key,
          label: lvl.label,
          level: lvl.price,
          sweepSide: "BUY_SIDE_SWEPT",
          directionBias: "Bearish",
          barsAgo,
          note: `${lvl.key} (${fmtAnchorPrice(lvl.price)}) swept ${barsAgo} bar(s) ago with close back below.`,
        });
        break;
      }
      // Sell-side sweep: wick traded below level, body closed back above
      if (lvl.kind === "sell_side_liquidity" && b.low < lvl.price && b.close > lvl.price) {
        recentSweeps.push({
          anchorKey: lvl.key,
          label: lvl.label,
          level: lvl.price,
          sweepSide: "SELL_SIDE_SWEPT",
          directionBias: "Bullish",
          barsAgo,
          note: `${lvl.key} (${fmtAnchorPrice(lvl.price)}) swept ${barsAgo} bar(s) ago with close back above.`,
        });
        break;
      }
    }
  }

  // --- Next Draw on Liquidity (DOL) ---
  let drawOnLiquidity: HtfAnchorsReport["drawOnLiquidity"] = null;
  if (refPrice > 0) {
    const candidates = levels
      .filter((l) => l.kind !== "equilibrium_open")
      .filter((l) => {
        if (action === "BUY") return l.kind === "buy_side_liquidity" && l.price > refPrice;
        if (action === "SELL") return l.kind === "sell_side_liquidity" && l.price < refPrice;
        return Math.abs(l.price - refPrice) / refPrice >= 0.0005;
      })
      .map((l) => ({
        side: l.kind === "buy_side_liquidity" ? ("BUY_SIDE" as const) : ("SELL_SIDE" as const),
        label: l.key,
        price: l.price,
        distancePct: Number(((Math.abs(l.price - refPrice) / refPrice) * 100).toFixed(2)),
      }))
      .sort((a, b) => a.distancePct - b.distancePct);

    if (candidates.length > 0) {
      drawOnLiquidity = candidates[0];
    }
  }

  // --- Room-to-TP1 Opposing HTF Wall Veto ---
  const entry =
    typeof params.entryPrice === "number" && Number.isFinite(params.entryPrice) && params.entryPrice > 0
      ? params.entryPrice
      : refPrice;
  const tp1 =
    typeof params.takeProfit1 === "number" && Number.isFinite(params.takeProfit1) && params.takeProfit1 > 0
      ? params.takeProfit1
      : null;

  let blockedIntoWall = false;
  let blockingLevelLabel: string | null = null;
  let blockingLevelPrice: number | null = null;
  let roomToWallPct: number | null = null;
  let roomFractionToTp1: number | null = null;
  let warning: string | null = null;

  // Major opposing walls are PDH/PWH for BUY, PDL/PWL for SELL (plus Asian High/Low when fresh)
  if ((action === "BUY" || action === "SELL") && entry > 0 && tp1 !== null) {
    const tpDistance = Math.abs(tp1 - entry);
    const atr = typeof params.atr === "number" && params.atr > 0 ? params.atr : null;
    if (tpDistance > 0) {
      const opposingLevels = levels.filter((l) => {
        if (action === "BUY") {
          return (
            (l.key === "PDH" || l.key === "PWH" || l.key === "ASIAN_HIGH") &&
            l.price > entry &&
            l.price <= tp1
          );
        }
        return (
          (l.key === "PDL" || l.key === "PWL" || l.key === "ASIAN_LOW") &&
          l.price < entry &&
          l.price >= tp1
        );
      });

      if (opposingLevels.length > 0) {
        const nearest = opposingLevels.sort(
          (a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry)
        )[0];
        const room = Math.abs(nearest.price - entry);
        const fraction = room / tpDistance;
        roomToWallPct = Number(((room / entry) * 100).toFixed(3));
        roomFractionToTp1 = Number(fraction.toFixed(2));
        // If wall sits in the first 65% of the move to TP1 (and not already swept), veto!
        const alreadySweptSameWay = recentSweeps.some(
          (s) => s.anchorKey === nearest.key && s.barsAgo <= 6
        );
        const tooCloseAbsolute = atr !== null && room < atr * 0.45;
        if ((fraction <= 0.65 || tooCloseAbsolute) && !alreadySweptSameWay) {
          blockedIntoWall = true;
          blockingLevelLabel = nearest.label;
          blockingLevelPrice = nearest.price;
          warning = `Blocked into ${nearest.key} (${fmtAnchorPrice(nearest.price)}): only ${Math.round(fraction * 100)}% of room to TP1 before hitting opposing HTF liquidity.`;
        } else if (fraction < 0.9) {
          blockingLevelLabel = nearest.label;
          blockingLevelPrice = nearest.price;
          warning = `${nearest.key} (${fmtAnchorPrice(nearest.price)}) sits just ahead of TP1 — watch for reaction or take partials there.`;
        }
      }
    }
  }

  const parts: string[] = [];
  parts.push(`${kz.killzoneLabel}.`);
  if (pdh !== null && pdl !== null) {
    parts.push(`PDH ${fmtAnchorPrice(pdh)} / PDL ${fmtAnchorPrice(pdl)}.`);
  }
  if (pwh !== null && pwl !== null) {
    parts.push(`PWH ${fmtAnchorPrice(pwh)} / PWL ${fmtAnchorPrice(pwl)}.`);
  }
  if (asianHigh !== null && asianLow !== null) {
    parts.push(`Asian ${fmtAnchorPrice(asianLow)}–${fmtAnchorPrice(asianHigh)}.`);
  }
  if (recentSweeps.length > 0) {
    parts.push(recentSweeps[0].note);
  }
  if (warning) {
    parts.push(warning);
  }

  return {
    computedAt: new Date().toISOString(),
    referenceTime: refTime,
    referencePrice: refPrice,
    killzone: kz.killzone,
    killzoneLabel: kz.killzoneLabel,
    isHighLiquidityWindow: kz.isHighLiquidityWindow,
    pdh,
    pdl,
    pwh,
    pwl,
    asianHigh,
    asianLow,
    dailyOpen,
    weeklyOpen,
    levels,
    recentSweeps,
    drawOnLiquidity,
    wallCheck: {
      action,
      blockedIntoWall,
      blockingLevelLabel,
      blockingLevelPrice,
      roomToWallPct,
      roomFractionToTp1,
      warning,
    },
    summary: parts.join(" "),
  };
}
