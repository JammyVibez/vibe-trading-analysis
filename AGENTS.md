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
- An earlier mirror test looked like proof of inverted direction. It was not: the harness fed the 5m
  trend in as the higher-timeframe bias and mirrored the geometry asymmetrically (risking 2R to make
  1R). With production multi-timeframe bias and a fair mirror both sides lose (limit entry -0.83R,
  mirror -0.30R), so there is no direction flip to make.
- Requiring a rejection close before entry (confirmation instead of resting limit) improves win rate
  from 12% to 17% but stays negative (-0.67R). Not enough to ship.
- The engine's real problem is expectancy, not direction or geometry: 12-17% wins against a 33%
  breakeven. `scalpingEdgeGate` therefore withholds publishing unless the engine's own backtest on
  that instrument shows positive expectancy over at least 8 trades (cached 45 min, config flag
  `requirePositiveEdge`). Never re-enable publishing on the strength of a backtest alone.

## Strategy library (`src/server/strategies/`)

Four strategies, each a pure `evaluate(ctx)` function of closed bars only, so look-ahead is
impossible by construction and the same code runs in the live path and the backtester:

| id | timeframe | instruments | measured (1h or 15m) |
|---|---|---|---|
| `pairs_relative_value` | 15m/1h/4h | 15 pairs across metals, crypto, FX, indices, energy, equities | **+1.13R over 446 gated trades** |
| `opening_range_breakout` | 15m | indices, gold | ~breakeven on US30/NAS100, negative on FX |
| `session_breakout` | 15m | FX majors, gold | negative, samples 2-8 trades |
| `trend_pullback` | 15m | all | negative on FX/indices, ~breakeven XAU/BTC |

Rules that came out of measurement and must not be undone:

- Volatility for a session-range filter is measured **before** the range window. Measuring it
  across the range bars normalises the test against itself and every range looks acceptable.
- Session opens are **detected from the data** (`detectSessionOpen`, first gap in the series), not
  from a hardcoded UTC hour. NYSE opens at 14:30 UTC in winter and 13:30 in summer; hardcoding
  either one silently kills the strategy for half the year.
- `targetClearsCost` refuses any setup whose target is under 3x the round-trip cost. On 15m FX the
  opening range is ~6 pips against ~8 pips of spread, so ORB is uneconomic there by construction.
- Pairs risk is measured from the z actually filled, not the nominal 1.5 sigma; a fill already past
  the stop is skipped, not booked as a free loss.
- `measureStrategyReadiness` (cached 6h) is the publish gate: unmeasured is reported as unproven,
  never as passing.

### Pairs is live, the other three are not

State as of 2026-12-31, chosen deliberately rather than by accident:

- `pairs_relative_value` publishes at **0.25x intended size** (`PAIRS_RISK_MULTIPLIER`) until a pair
  has 100 forward trades (`PAIRS_VALIDATION_TRADES`). Positive in all 24 measured parameter cells,
  but 11-24 trades per pair, so small size while the forward sample builds. The gate is per
  timeframe: EUR/GBP measures +0.80R at 1h and -1.03R at 15m, and only the 1h one may publish.
- `opening_range_breakout`, `session_breakout` and `trend_pullback` are built, tested, measurable and
  withheld. They must stay withheld until their own measurement clears the gate. Do not "enable them
  for variety"; a losing strategy does not diversify a winning one.
- `npm test` globs `src/server/**/*.test.ts`. Before that fix the strategy suites silently never ran.

### Demo book and the review loop (2026-12-31)

- `src/server/paperTrading.ts` — persistent demo book, starts at **$5**, 1% risk per trade times the
  strategy's 0.25 multiplier = **$0.0125 risked per trade**. P&L is booked in R times the risked
  dollars, so no lot sizes or notional are needed. Saved to `paper-pairs_demo.json` under
  `DPX_DATA_DIR`.
- `src/server/strategies/strategyScheduler.ts` — runs every 6h from `server.ts`: re-measures every
  strategy, emits a milestone per strategy/instrument (`reviewDue` at 100 trades), and syncs the demo
  book with live pairs signals. `GET /api/scalping/strategies/review` for the last pass,
  `POST .../review/run` to force one.
- $5 is a measurement account, not a trading account. No retail broker takes a $5 deposit, and one
  minimum 0.01 lot on a 30 pip stop already risks more than the whole balance. Its job is to prove
  the edge forward with zero capital at risk, then real money starts at a size that matters.

#### Strategy Desk (2026-12-31)

- `src/client/components/StrategyDeskView.tsx`, tab `strategies` (premium), sidebar "Strategy Desk"
  under Practice & Analysis. Reads `/api/scalping/strategies/pairs-signals`, `/paper/account`,
  `/strategies/readiness` (staff) and `/strategies/review` (staff); degrades to a notice when the
  readiness call returns 403.
- `pairsPriceLevels()` in `pairsRelativeValue.ts` turns z levels into prices for both legs. The ratio
  is what reverts, so each leg is solved against the other held at entry:
  `legA = legB * exp(mean + z*sd)`, `legB = legA / exp(mean + z*sd)`. Ladder is TP1 at half the
  entry stretch, TP2 at a quarter, TP3 at the mean; the stop is the fixed `stopZ`. R multiples come
  from the fill z, so they track the signal that actually fired.
- The measured backtest exits at TP3 (z=0). TP1/TP2 are optional scale-outs and are not what the
  +1.13R / +0.80R expectancy was measured on — do not present them as measured.

#### Open positions carry their ladder (2026-12-31)

- `PaperPosition.levels` stores the `PairsPriceLevels` priced at open, so a position shows the levels
  it was actually taken on, not today's levels. Positions opened before this field existed have
  `levels: null` and render as z-targets only.
- `markOpenPositions()` returns `PaperPositionView[]` (currentZ, r, pnl, progressPct, levels), now in
  `PaperSummary.positions`. `positionR()` is shared by the view and `currentEquity()`, so the equity
  number and the per-position R can never disagree.
- An unquoted pair marks as `null`, never 0 — a zero would render as a fake break-even.
- `currentPairsZ()` gives z without running the backtest (60s cache) for the account route; the page
  polls every 60s and must not trigger four backtests each time.
- Entry quality was measured, not guessed (see "Pairs: what was measured" below). `entryZ` is now
  2.5, so a fill leaves at least 1.0σ of room to the 3.5σ stop.

### Pairs: what was measured (2026-12-31)

Every threshold in the desk came from bucketing 771 historical setups across 16 pairs on 15m, 1h and
4h. The measurement is reproducible with the sweep in this file's history; the numbers that matter:

| gate | setups | TP1 hit | full-target win | expectancy |
|---|---|---|---|---|
| `z >= 2.0` (previous default) | 771 | 89% | 82% | 0.97R |
| `z >= 2.5` | 292 | 89% | 80% | **1.38R** |
| `z >= 2.75` | 195 | 90% | 81% | 1.56R |
| `z >= 2.5` + corr >= 0.35 + calm bar | 231 | **90%** | 82% | 1.38R |

Shipped configuration measured end to end (15 pairs x 15m/1h/4h, gate on): **446 trades, TP1 hit 88%,
full-target win 80%, expectancy 1.13R**. Per timeframe: 15m 90%/82%/0.87R, 1h 89%/82%/1.35R, 4h
86%/76%/1.17R.

Two checks that look obviously right were measured and rejected as hard gates. Do not re-add them
without new evidence:

- **Half-life.** Setups with a slow half-life (>40 bars or unmeasurable) hit the mean 86% of the time
  at 1.43R; fast ones 81% at 0.89R. Blocking slow half-lives removes the best trades.
- **Room to stop.** Under 0.9σ of room returned 1.45R against 0.76R for roomier entries. A close stop
  makes each R cheaper to earn. It is displayed, not enforced.

What *is* hard-gated: depth (z >= 2.5), linkage (return correlation >= 0.35), calm entry bar
(range <= 2.4x the window average), and cost (the move to the mean must clear the round trip 2.5x).
A setup failing any of these is withheld with the failing check named in `plan.reason`.

`ScalpingBacktestResult.tp1` carries `{ hits, trades, hitRatePct }` for pairs. That hit rate — not the
full-target win rate — is the number to quote as "accuracy", and it must always be quoted with its
sample size: per-pair samples are 6-17 trades and are not a track record.

## The desk on a phone (2026-12-31)

- `LegRow` is the price ladder for both legs. It was a fixed `grid-cols-6`; on a 390px screen that
  put six columns in 326px and the labels overlapped the prices. It is now three cells per row on
  phones with the symbol on its own line, and seven columns from `sm` up.
- Chips, badges and tags carry `whitespace-nowrap`. A chip that breaks its own text across two lines
  looks like a rendering bug even when the layout is technically fine.
- List rows (watched pairs, withheld strategies) group their metrics into one flex child. A
  `justify-between` row with four loose children scatters them across lines on narrow screens.
- Verified by rendering the desk against mock payloads at 320/390/768/1280px and asserting
  `scrollWidth - clientWidth === 0` plus no element crossing the right edge. Logging in to see it
  for real writes to the production database, so do not do that to check a layout.

## Delivery speed (2026-12-31)

The build produces two artefacts and the deploy serves both. `npm run build` writes `dist/` and
precompresses it; `npm run build:server` bundles the server to `dist-server/server.mjs`; `npm start`
runs that bundle. `npm run build:all` does both.

- **Precompressed assets.** `scripts/precompress.mjs` writes `.br` (quality 11) and `.gz` siblings
  next to every text asset. `src/server/staticAssets.ts` streams the best variant the client accepts
  and sets `Vary: Accept-Encoding`. Never reintroduce runtime gzip for static files — the
  `compression()` middleware stays for API responses only.
- **Early hints.** The server reads the hashed asset names out of `dist/index.html` at boot and sends
  `103 Early Hints` plus a `Link` header, so CSS and JS start downloading before the HTML finishes.
- **Images are WebP.** Source photography is re-encoded by `npm run optimize:images` (sharp, a dev
  dependency) into `<name>-full.webp` and `<name>-640.webp`. Components import the WebP directly and
  use `srcSet` for the 640w variant. The original JPEGs stay in the repo as the fallback source for
  that script only. The welcome slides went from 1,606 KB to 88 KB on mobile.
- **Cold start** is 0.26 s from the bundle versus 0.93 s under `tsx`. If a platform runs
  `tsx server.ts`, that is the wrong entry point in production.
- `DPX_DIST_DIR` tells the bundled server where the shell lives, because `__dirname` of
  `dist-server/server.mjs` is not the repo root.
- **The dev service worker is disabled** (`vite.config.ts`). It precached the shell against dev asset
  URLs, so after a rebuild the cached shell pointed at files that no longer existed and the app sat
  on the boot screen. That is also what a stale production SW looks like to a user — if a page shows
  only the boot icon, suspect the service worker before the bundle.

### Dashboards

- Shared surfaces live in `src/client/components/ui/DashboardKit.tsx` (`Panel`, `StatTile`,
  `SectionHeading`, `Skeleton`, `EmptyState`, `Badge`, `ProgressBar`, `Sparkline`). New panels should
  use them instead of hand-rolling borders and shadows, which is how the pages drifted apart.
- The Home dashboard opens with a four-tile snapshot (open signals, market pulse, streak, next class)
  derived from data the page already fetched — no extra request, and it cannot disagree with the
  sections below it.
- `src/client/viewPrefetch.ts` warms a view's chunk on pointer/focus intent, and respects
  `saveData`/`slow-2g` connections. Wire new nav items through `prefetchHandlers`.
- `.dpx-defer` (`content-visibility: auto`) is for tall sections below the fold; `.dpx-panel`,
  `.dpx-panel-hover` and `.dpx-skeleton` are in `src/index.css`.

### Deploying

`Dockerfile` is a three-stage build (prod deps, build, runner). `.dockerignore` keeps the context
small, which is most of a container build's wall time. `render.yaml` describes the Render service.
`package-lock.json` is committed and required by `npm ci` in the image.
