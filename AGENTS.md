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
