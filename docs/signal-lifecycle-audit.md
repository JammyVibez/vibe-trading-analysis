# Signal Lifecycle Audit — Stuck Confirmations and Missing Fills

Date: 2026-12-31
Scope: DPX Scalping Engine, signal lifecycle (`src/server/signalLifecycle.ts`), lifecycle monitor
(`src/server/platformStore.ts`), AI radar (`src/server/marketIntelligence.ts`), market data validation
(`src/server/marketDataValidation.ts`).

Two symptoms were reported:

- (a) signals stay in "awaiting confirmation" for long periods,
- (b) generated signals never reach entry, and their reported outcomes do not match reality.

Four independent defects were found. None of them required a new engine; all were fixed inside the
existing ICT/SMC pipeline.

---

## (a) Why signals stay in "awaiting confirmation"

### Root cause: one-sided proximity test

`evaluateSignalLifecycle` decided that price was "approaching" the entry zone with:

```ts
const approaching = price - nearEdge <= proximity;
```

`nearEdge` is the zone edge closest to price. For a BUY setup this only asked whether price was
*below* the near edge, so a price far **below** the zone satisfied the condition, and a price just
*above* it did not. The same expression inverted the logic for SELL setups. A signal whose price had
drifted far away from its zone therefore stayed `WAITING_FOR_CONFIRMATION` instead of being
recognised as out of range, and the state machine had no reason to advance it.

Fixed with a symmetric distance test:

```ts
const approaching = Math.abs(price - nearEdge) <= proximity;
```

Proximity is expressed in bps of the zone edge (`proximityBandBps` in `DEFAULT_LIFECYCLE_POLICY`),
so the check is instrument-agnostic.

### Second cause: the monitor never looked at pending signals

`monitorPublishedSignalLifecycles` selected only signals with

```
status === "published" && outcomeStatus === "ACTIVE" && !terminal
```

Signals that were still pending (`UPCOMING`, `WAITING_FOR_CONFIRMATION`) were skipped entirely, so
nothing ever evaluated them. They could only change state through a manual admin edit or a later
sweep that happened to match. The selection now includes every non-terminal published signal, and a
per-run backlog cap (`LifecycleMonitorResult { evaluated, advanced, skipped }`) keeps the sweep
bounded when the backlog is large.

---

## (b) Why signals never fill, and why outcomes were misattributed

### Root cause 1: a spaced hyphen was parsed as a minus sign

Entry zones are stored as display strings such as `1.0950 - 1.0960`. `parsePriceValue` extracted the
first numeric token and treated the separating hyphen as a negative sign, producing a single price
(`1.0950`, then `-1.0960`). The zone collapsed to one point, which broke two things:

- fill detection: price had to touch a single exact price instead of a band,
- outcome attribution: with a collapsed zone, stop and target hits were recorded against levels the
  signal never actually traded.

`parsePriceValue` now strips dashes, en-dashes and em-dashes that sit between two digits before
numeric extraction, so `1.0950 - 1.0960` yields both bounds. `parseEntryZone` normalises the pair
regardless of the order the model wrote them in.

### Root cause 2: levels were never anchored to live price

The AI radar took the model's own `entryZone`, `stopLoss` and `takeProfit1` strings and published
them whenever they were non-empty. Nothing compared them with the instrument's live price.

Measured on the live feed at audit time:

| Signal | Published entry | Live spot | Distance |
| --- | --- | --- | --- |
| EURUSD 15m BUY | 1.0818 – 1.0824 | 1.05777 | 227 bps |
| ETHUSDT 15m BUY | 3,100 – 3,120 | 1,649.93 | 8,849 bps |

The EURUSD zone required a 2.3% rally to fill; the ETHUSDT zone sat 88% above the traded price. On a
15m validity window neither can fill, so both were reported as `INVALIDATED` (price breached the
invalidation level before any fill) rather than as trades. That is the "signals never fill" symptom,
and it also explains the misleading 0% win rate: nothing ever filled, yet the feed looked like a
stream of losing trades.

The same engine already contained the correct machinery: `runLiveIctAnalysis` produces
live-derived levels and the V2 scalping engine rejects zones further than 2.4× ATR from spot. The
radar simply bypassed it.

### Root cause 3: test fixtures were published into the live store

`DATA_DIR` was hardcoded to `<cwd>/.vibe-data` with no override, and two test files call
`createOrDraftAdminSignal` directly. Running the test suite therefore wrote fixture signals into the
same store the running server reads. The repeated `EURUSD 1.0818 – 1.0824` and
`ETHUSDT 3,100 – 3,120` rows in the live feed — six near-identical copies, all `INVALIDATED` — were
exactly those fixtures.

`DATA_DIR` now honours `DPX_DATA_DIR`, and `npm test` runs with `DPX_DATA_DIR=/tmp/dpx-test-data`.
Verified: a full test run leaves the live store's signal count unchanged (9 → 9) and writes its
fixtures to the temporary directory instead.

---

## Changes

| File | Change |
| --- | --- |
| `src/server/signalLifecycle.ts` | Symmetric proximity test; dash-aware `parsePriceValue`; explicit lifecycle policy fields (`entryToleranceBps`, `maxChaseBps`, `proximityBandBps`, `defaultValidityMinutes`). |
| `src/server/signalGeometryValidation.ts` | New pure gate: rejects zones detached from spot (timeframe-scaled bps budget), price-scale mismatches, stop/target on the wrong side, stale targets, and already-invalidated setups. Returns `valid` / `unverified` / `invalid` plus distance and R:R metrics. |
| `src/server/marketIntelligence.ts` | Applies the gate to every AI proposal. Detached levels are replaced by the engine's live-derived ICT levels; if those are unavailable the proposal is dropped to `NO TRADE`. The reason is appended to the proposal's technical evidence. |
| `src/server/platformStore.ts` | Monitor sweeps all non-terminal published signals; `legacyLifecycleState` maps legacy outcomes (`TP_HIT`, `SL_HIT`, …) to lifecycle states instead of collapsing them to `INVALIDATED`. |
| `src/server/marketDataValidation.ts` | Warns when bid/ask are unavailable, since spread-based entry tolerance cannot then be verified. |
| `src/server/journalStore.ts` | `DPX_DATA_DIR` overrides the data directory. |
| `package.json` | `npm test` runs against an isolated temporary data directory. |
| `src/client/components/SignalsCentreView.tsx` | Lifecycle state labels, outcome colours, tier badge, creator name. |
| `src/client/components/AdminView.tsx` | Lifecycle badge with reason and last-check evidence per signal, `NO FILL` marker, and a performance strip (opportunities, entry fill rate, missed entries, filled-only win rate). |

## Evidence

- `npm test`: 185 passing, 0 failing, including 11 geometry-gate cases built from the detached live
  setups above and 23 lifecycle cases covering fill-before-outcome ordering.
- Live monitor after the fix: `[SignalLifecycle] Advanced 1 signal(s)`, with the reason recorded as
  `Price 1.05781 breached invalidation 1.08 before any fill — recorded as invalidation, not a
  stop-out.`
- Performance report on the current data: `opportunitiesIdentified: 4, entriesReached: 0,
  signalsInvalidated: 4, winRatePct: null`. The win rate is `null` rather than `0%` because nothing
  filled — fabricated outcomes are gone.

## Remaining gaps

- Manual admin publishing still accepts arbitrary levels; only the radar path is gated. The gate is
  reusable, but the admin route would need a live-price fetch before it can enforce it.
- Existing rows written by the old path (six fixture duplicates, all `INVALIDATED`) are still in the
  store and will keep the fill-rate statistics near zero until they are archived or deleted.
- TradingView quotes return no bid/ask, so spread-aware entry tolerance is reported as unverifiable
  for EURUSD and XAUUSD rather than silently assumed.
