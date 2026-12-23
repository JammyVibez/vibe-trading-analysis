import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SNIPER_WATCHLIST,
  classifySniperSetupCategory,
  computeCrossVenueCryptoSpread,
  computeTradingViewConsensusScore,
  resolveAdminRecipientIds,
} from "./sniperScanner.js";

test("DEFAULT_SNIPER_WATCHLIST covers Gold, EURUSD, GBPUSD, Silver, two indices, commodities, bonds, and crypto", () => {
  const symbols = new Set(DEFAULT_SNIPER_WATCHLIST.map((i) => i.symbol));
  // Requested core pairs
  assert.equal(symbols.has("XAUUSD"), true);
  assert.equal(symbols.has("EURUSD"), true);
  assert.equal(symbols.has("GBPUSD"), true);
  assert.equal(symbols.has("XAGUSD"), true);
  // Two indices
  const indices = DEFAULT_SNIPER_WATCHLIST.filter((i) => i.group === "indices");
  assert.ok(indices.length >= 2);
  // Commodities
  const commodities = DEFAULT_SNIPER_WATCHLIST.filter((i) => i.group === "commodities");
  assert.ok(commodities.length >= 2);
  // Bonds
  const bonds = DEFAULT_SNIPER_WATCHLIST.filter((i) => i.group === "bonds");
  assert.ok(bonds.length >= 2);
  // Binance & Bybit crypto
  const crypto = DEFAULT_SNIPER_WATCHLIST.filter((i) => i.supportsBinance && i.supportsBybit);
  assert.ok(crypto.length >= 2);
});

test("resolveAdminRecipientIds strictly restricts alerts to active executive/senior admins", () => {
  const users = [
    { id: "u_super", role: "super_admin", isBanned: false },
    { id: "u_ceo", role: "ceo", isBanned: false },
    { id: "u_admin", role: "admin", isBanned: false },
    { id: "u_banned_admin", role: "admin", isBanned: true },
    { id: "u_instructor", role: "instructor", isBanned: false },
    { id: "u_investor", role: "investor", isBanned: false },
    { id: "u_vip", role: "premium_student", isBanned: false },
    { id: "u_free", role: "free_student", isBanned: false },
  ];
  const ids = resolveAdminRecipientIds(users);
  assert.deepEqual(ids, ["u_super", "u_ceo", "u_admin"]);
});

test("computeTradingViewConsensusScore maps ratings and checks agreement accurately", () => {
  const confirming = computeTradingViewConsensusScore({
    ticker: "OANDA:XAUUSD",
    close: 2650,
    recommendScore: 0.62,
    rsi: 58.2,
    adx: 26.4,
    ema20: 2642,
    ema50: 2628,
    dpxAction: "BUY",
    dpxBias: "Bullish",
  });
  assert.equal(confirming.ratingLabel, "Strong Buy");
  assert.equal(confirming.agreesWithDirection, true);

  const diverging = computeTradingViewConsensusScore({
    ticker: "FX:EURUSD",
    close: 1.07,
    recommendScore: -0.45,
    rsi: 33.1,
    adx: 30,
    ema20: 1.08,
    ema50: 1.09,
    dpxAction: "BUY",
    dpxBias: "Bullish",
  });
  assert.equal(diverging.ratingLabel, "Sell");
  assert.equal(diverging.agreesWithDirection, false);
});

test("computeCrossVenueCryptoSpread detects Binance vs Bybit dislocation", () => {
  const wide = computeCrossVenueCryptoSpread(
    { venue: "binance", available: true, lastPrice: 50120, bid: 50119, ask: 50121, change24hPct: 2, spreadBps: 0.4 },
    { venue: "bybit", available: true, lastPrice: 50000, bid: 49999, ask: 50001, change24hPct: 1.9, spreadBps: 0.4 }
  );
  assert.ok(wide?.priceDeltaBps && wide.priceDeltaBps > 20);
  assert.ok(wide?.dislocationWarning);

  const tight = computeCrossVenueCryptoSpread(
    { venue: "binance", available: true, lastPrice: 50002, bid: 50001, ask: 50003, change24hPct: 2, spreadBps: 0.4 },
    { venue: "bybit", available: true, lastPrice: 50000, bid: 49999, ask: 50001, change24hPct: 2, spreadBps: 0.4 }
  );
  assert.equal(tight?.dislocationWarning, null);
});

test("classifySniperSetupCategory distinguishes sniper, immediate, short profit, upcoming, and no_trade", () => {
  const sniper = classifySniperSetupCategory({
    finalStatus: "QUALIFIED",
    action: "BUY",
    bias: "Bullish",
    htfBias: "Bullish",
    isTradableData: true,
    setupQuality: 84,
    directionalConfidence: 82,
    riskRewardRatio: 2.8,
    distanceAtrMultiple: 0.28,
    activeObs: 2,
    activeFvgs: 1,
    inOteZone: true,
    recentSweepsCount: 1,
    selectedShortTermTargetPips: 30,
    shortTermViable: true,
    macroCautionActive: false,
    mistakeWarningsCount: 0,
    tvAgrees: true,
  });
  assert.equal(sniper.category, "sniper_entry");

  const immediate = classifySniperSetupCategory({
    finalStatus: "QUALIFIED",
    action: "SELL",
    bias: "Bearish",
    htfBias: "Bearish",
    isTradableData: true,
    setupQuality: 72,
    directionalConfidence: 76,
    riskRewardRatio: 1.9,
    distanceAtrMultiple: 0.12,
    activeObs: 1,
    activeFvgs: 0,
    inOteZone: false,
    recentSweepsCount: 0,
    selectedShortTermTargetPips: 25,
    shortTermViable: true,
    macroCautionActive: false,
    mistakeWarningsCount: 0,
    tvAgrees: true,
  });
  assert.equal(immediate.category, "immediate_entry");

  const shortProfit = classifySniperSetupCategory({
    finalStatus: "AWAITING_CONFIRMATION",
    action: "NO TRADE",
    bias: "Bullish",
    htfBias: "Neutral",
    isTradableData: true,
    setupQuality: 68,
    directionalConfidence: 66,
    riskRewardRatio: 1.6,
    distanceAtrMultiple: 0.35,
    activeObs: 1,
    activeFvgs: 1,
    inOteZone: false,
    recentSweepsCount: 0,
    selectedShortTermTargetPips: 40,
    shortTermViable: true,
    macroCautionActive: false,
    mistakeWarningsCount: 0,
    tvAgrees: null,
  });
  assert.equal(shortProfit.category, "short_profit");

  const upcoming = classifySniperSetupCategory({
    finalStatus: "AWAITING_CONFIRMATION",
    action: "NO TRADE",
    bias: "Bullish",
    htfBias: "Bullish",
    isTradableData: true,
    setupQuality: 65,
    directionalConfidence: 64,
    riskRewardRatio: 2.2,
    distanceAtrMultiple: 1.4,
    activeObs: 1,
    activeFvgs: 1,
    inOteZone: false,
    recentSweepsCount: 0,
    selectedShortTermTargetPips: null,
    shortTermViable: false,
    macroCautionActive: false,
    mistakeWarningsCount: 0,
    tvAgrees: null,
  });
  assert.equal(upcoming.category, "upcoming_entry");

  const staleBlocked = classifySniperSetupCategory({
    finalStatus: "QUALIFIED",
    action: "BUY",
    bias: "Bullish",
    htfBias: "Bullish",
    isTradableData: false,
    setupQuality: 90,
    directionalConfidence: 90,
    riskRewardRatio: 3.0,
    distanceAtrMultiple: 0.1,
    activeObs: 2,
    activeFvgs: 2,
    inOteZone: true,
    recentSweepsCount: 2,
    selectedShortTermTargetPips: 30,
    shortTermViable: true,
    macroCautionActive: false,
    mistakeWarningsCount: 0,
    tvAgrees: true,
  });
  assert.equal(staleBlocked.category, "no_trade");
});
