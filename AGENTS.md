# Repository notes

## Commands

- `npm run dev` — Express + Vite dev server (`server.ts`, port 3000 by default).
- `npm test` — node test runner over `src/server/*.test.ts` and `src/shared/*.test.ts`.
- `npm run lint` — eslint over `src` and `server.ts`.
- `npm run build` — `tsc --noEmit` then `vite build`.
- `npm run seed:academy` — push the Academy catalogue into Supabase.

## Data layer

Supabase (Postgres) via `psycopg` replaces the old Convex backend. Platform data is cached in
memory per process, so a running server keeps serving the old copy until it restarts or cold-starts.

## Market data and spread

- Crypto microstructure comes from exchange depth (Binance/Bybit/OKX…), so bid/ask and spread are
  always available there.
- Forex, metals and energy come from the TradingView scanner (`scanner.tradingview.com/global/scan`),
  which publishes `bid`/`ask` for FX, OANDA metals, `TVC:USOIL`/`TVC:UKOIL` and `OANDA:NATGASUSD`.
- Cash index feeds (`TVC:DJI`, `NASDAQ:NDX`, `XETR:DAX`, `TVC:UKX`, `TVC:NI225`, `HSI:HSI`) publish a
  single price. `SPREAD_PROXY_TICKERS` in `src/server/marketData.ts` maps those symbols to a broker CFD
  ticker that does quote two-sided; only the spread travels, never the foreign price levels.
- Delayed feeds (`delayed_streaming_*`) are rejected for spread because their bid/ask is stale.
- OANDA, Finnhub and TwelveData keys are read from `.env`; when they are empty the app runs on the
  free TradingView/Binance paths above.

## Signal quality work (2026-12)

Backtests must replay the engine that publishes signals, not a parallel model. `runEngineBacktest`
(`src/server/scalpingEngineBacktest.ts`) walks `evaluateScalpingEntrySetup` bar by bar and is the
default behind `runScalpingBacktestForUser`; the old `runCausalScalpingBacktest` stays available via
`engine: "causal"` but its statistics do not describe live signals.

Facts established by measurement (6 instruments, 400 x 5m bars, walk-forward):

- Stops must be clamped. Taking the further of zone and swing produced 2-7 ATR stops against 1-2 ATR
  targets (R:R 0.5-1.2). Both engines now clamp: scalp 0.6-1.8 ATR, ICT 0.6-1.5 ATR with targets
  extended to 2R when the nearest pool pays under 1.5R.
- Candle extremes are only valid for price action after the setup or entry existed. Passing a
  partially-elapsed bar's high/low invalidates and stops out fresh setups; `candleExtremesSince`
  guards this and every lifecycle call site passes `candleStartMs`.
- The retracement entry misses roughly half of the setups the engine identifies (they run to target
  or through the zone first). Market-on-confirmation tested better in-sample and worse out-of-sample,
  so it was not adopted.
- Mirrored trades win 56% in-sample / 76% out-of-sample where the engine's own direction wins
  13% / 6%. That is a direction/entry-timing problem, not a parameter problem. Do not tune around it;
  run a 30-day multi-instrument study before touching direction logic.
