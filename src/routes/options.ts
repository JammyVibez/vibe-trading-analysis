import { Router, Request, Response } from "express";
import { blackScholes, computeOptionsPayoff, OptionLegInput } from "../quant.js";
import { fetchMarketOHLCV } from "../server/marketData.js";

export const optionsRouter = Router();

function validateLegs(rawLegs: any): OptionLegInput[] | null {
  if (!Array.isArray(rawLegs) || rawLegs.length === 0 || rawLegs.length > 20) {
    return null;
  }
  const parsed: OptionLegInput[] = [];
  for (const leg of rawLegs) {
    if (!leg || (leg.option_type !== "call" && leg.option_type !== "put")) return null;
    const strike = Number(leg.strike);
    const qty = Number(leg.qty);
    if (!Number.isFinite(strike) || strike <= 0) return null;
    if (!Number.isInteger(qty) || qty === 0) return null;
    const premium = leg.premium !== undefined && leg.premium !== null ? Number(leg.premium) : null;
    parsed.push({ option_type: leg.option_type, strike, qty, premium });
  }
  return parsed;
}

function estimateAnnualizedVol(closes: number[]): number {
  if (closes.length < 15) return 0.35;
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) {
      rets.push(Math.log(closes[i] / closes[i - 1]));
    }
  }
  if (rets.length < 10) return 0.35;
  const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (rets.length - 1);
  return Math.max(0.08, Math.min(2.5, Math.sqrt(variance * 252)));
}

optionsRouter.post("/options/payoff", (req: Request, res: Response) => {
  const body = req.body || {};
  const legs = validateLegs(body.legs);
  const entrySpot = Number(body.entry_spot);
  const expiryDays = Number(body.expiry_days);

  if (!legs || !Number.isFinite(entrySpot) || entrySpot <= 0 || !Number.isFinite(expiryDays) || expiryDays < 0) {
    res.status(422).json({ detail: "Invalid legs, entry_spot, or expiry_days" });
    return;
  }

  const base = computeOptionsPayoff({
    legs,
    label: body.label || "base",
    entry_spot: entrySpot,
    expiry_days: expiryDays,
    risk_free_rate: body.risk_free_rate !== undefined ? Number(body.risk_free_rate) : 0.05,
    volatility: body.volatility !== undefined ? Number(body.volatility) : 0.3,
    multiplier: body.multiplier !== undefined ? Number(body.multiplier) : 1.0,
    underlying_qty: body.underlying_qty !== undefined ? Number(body.underlying_qty) : 0.0,
    commission_rate: body.commission_rate !== undefined ? Number(body.commission_rate) : 0.001,
    spot_min: body.spot_min ?? null,
    spot_max: body.spot_max ?? null,
    spot_points: body.spot_points !== undefined ? Math.min(501, Math.max(21, Number(body.spot_points))) : 121,
  });

  res.json(base);
});

optionsRouter.post("/options/strategy-compare", (req: Request, res: Response) => {
  const body = req.body || {};
  const strategies = body.strategies;
  const entrySpot = Number(body.entry_spot);
  const expiryDays = Number(body.expiry_days);

  if (
    !Array.isArray(strategies) ||
    strategies.length < 2 ||
    strategies.length > 4 ||
    !Number.isFinite(entrySpot) ||
    entrySpot <= 0 ||
    !Number.isFinite(expiryDays) ||
    expiryDays < 0
  ) {
    res.status(422).json({ detail: "Provide 2 to 4 strategies with valid entry_spot and expiry_days" });
    return;
  }

  const results = [];
  for (const strat of strategies) {
    const legs = validateLegs(strat?.legs);
    if (!legs || !strat?.name) {
      res.status(422).json({ detail: "Each strategy requires a name and valid legs" });
      return;
    }
    results.push(
      computeOptionsPayoff({
        legs,
        label: String(strat.name),
        entry_spot: entrySpot,
        expiry_days: expiryDays,
        risk_free_rate: body.risk_free_rate !== undefined ? Number(body.risk_free_rate) : 0.05,
        volatility: body.volatility !== undefined ? Number(body.volatility) : 0.3,
        multiplier: body.multiplier !== undefined ? Number(body.multiplier) : 1.0,
        underlying_qty: body.underlying_qty !== undefined ? Number(body.underlying_qty) : 0.0,
        commission_rate: body.commission_rate !== undefined ? Number(body.commission_rate) : 0.001,
        spot_points: body.spot_points !== undefined ? Math.min(201, Math.max(21, Number(body.spot_points))) : 121,
      })
    );
  }

  res.json({ status: "ok", comparisons: results });
});

optionsRouter.post("/options/volatility-surface", async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const symbol = String(body.symbol || "BTCUSDT").trim();
    const rate = body.risk_free_rate !== undefined ? Number(body.risk_free_rate) : 0.045;
    const market = await fetchMarketOHLCV(symbol, "1d", 120);
    const closes = market.bars.map((b) => b.close);
    const spot = closes[closes.length - 1];
    const baseVol =
      body.volatility !== undefined && Number(body.volatility) > 0
        ? Number(body.volatility)
        : estimateAnnualizedVol(closes);

    const tenors = [7, 14, 30, 60, 90];
    const moneynessGrid = [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15];
    const surface = tenors.map((days) => {
      const tYears = days / 365;
      const points = moneynessGrid.map((m) => {
        const strike = Number((spot * m).toFixed(spot > 50 ? 2 : 4));
        // Volatility smile skewed around realized vol (OTM puts carry slight negative-skew premium)
        const skew = (1 - m) * 0.28 + Math.pow(Math.abs(1 - m), 2) * 0.35;
        const iv = Number(Math.max(0.05, baseVol + skew).toFixed(4));
        const call = blackScholes(spot, strike, tYears, rate, iv, "call");
        const put = blackScholes(spot, strike, tYears, rate, iv, "put");
        return {
          moneyness: m,
          strike,
          implied_vol: iv,
          call_price: Number(call.price.toFixed(4)),
          put_price: Number(put.price.toFixed(4)),
          call_delta: Number(call.greeks.delta.toFixed(4)),
          gamma: Number(call.greeks.gamma.toFixed(6)),
          vega: Number(call.greeks.vega.toFixed(4)),
        };
      });
      return { expiry_days: days, points };
    });

    res.json({
      status: "ok",
      symbol: market.instrument.display,
      source: market.source,
      spot,
      realized_vol: Number(baseVol.toFixed(4)),
      surface,
    });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

optionsRouter.get("/options/chain", async (req: Request, res: Response) => {
  try {
    const rawSymbol = String(req.query.symbol || "BTCUSDT").trim().toUpperCase();
    const expiryDays = Math.max(1, Math.min(365, Number(req.query.expiry_days) || 30));

    // Try live Deribit public option book summary for BTC / ETH
    const deribitCurrency = rawSymbol.startsWith("BTC") ? "BTC" : rawSymbol.startsWith("ETH") ? "ETH" : null;
    if (deribitCurrency) {
      try {
        const resp = await fetch(
          `https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=${deribitCurrency}&kind=option`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (resp.ok) {
          const json = (await resp.json()) as { result?: any[] };
          const rows = (json.result || []).slice(0, 48).map((item) => ({
            instrument_name: item.instrument_name,
            underlying_price: item.underlying_price,
            mark_price: item.mark_price,
            mark_iv: item.mark_iv,
            bid_price: item.bid_price,
            ask_price: item.ask_price,
            open_interest: item.open_interest,
            volume: item.volume,
          }));
          if (rows.length > 0) {
            res.json({
              status: "ok",
              symbol: deribitCurrency,
              source: "Deribit Live Option Book",
              underlying_price: rows[0]?.underlying_price ?? null,
              contracts: rows,
            });
            return;
          }
        }
      } catch {
        // fallback cleanly to Black-Scholes chain anchored on live spot
      }
    }

    const market = await fetchMarketOHLCV(rawSymbol, "1d", 90);
    const closes = market.bars.map((b) => b.close);
    const spot = closes[closes.length - 1];
    const sigma = estimateAnnualizedVol(closes);
    const tYears = expiryDays / 365;
    const strikes = [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15].map((m) =>
      Number((spot * m).toFixed(spot > 50 ? 2 : 4))
    );

    const contracts = strikes.flatMap((strike) => {
      const call = blackScholes(spot, strike, tYears, 0.045, sigma, "call");
      const put = blackScholes(spot, strike, tYears, 0.045, sigma, "put");
      return [
        {
          instrument_name: `${market.instrument.display}-${expiryDays}D-${strike}-C`,
          type: "call",
          strike,
          expiry_days: expiryDays,
          theoretical_price: Number(call.price.toFixed(4)),
          implied_vol: Number((sigma * 100).toFixed(2)),
          greeks: call.greeks,
        },
        {
          instrument_name: `${market.instrument.display}-${expiryDays}D-${strike}-P`,
          type: "put",
          strike,
          expiry_days: expiryDays,
          theoretical_price: Number(put.price.toFixed(4)),
          implied_vol: Number((sigma * 100).toFixed(2)),
          greeks: put.greeks,
        },
      ];
    });

    res.json({
      status: "ok",
      symbol: market.instrument.display,
      source: `${market.source} + Black-Scholes`,
      underlying_price: spot,
      realized_vol_pct: Number((sigma * 100).toFixed(2)),
      contracts,
    });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});
