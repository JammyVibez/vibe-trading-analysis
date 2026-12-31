# Scalp Trade Quality Gate and Publication Safety

Follow-up to `signal-lifecycle-audit.md`. That audit fixed signals that could never fill.
This change adds the second half: refusing setups that would fill and still lose, and
stopping bad levels from entering the system through the manual publishing route.

## 1. Scalp quality gate (`src/server/scalpTradeQuality.ts`)

The deterministic scalping engine already priced in cost drag, an ATR target band, session
factors and a no-chase rule. The AI radar did not: it validated geometry, then published
whatever target the model proposed. The new gate applies the same discipline to AI-proposed
setups, with thresholds taken from `shortTermEngine` so the two paths cannot disagree.

| Check | Rule | Why it matters for scalps |
| --- | --- | --- |
| Spread cost | TP1 must be ≥ 4× the spread | 4× is a 25% round-turn cost drag, the engine's own ceiling. Below that the edge is fees. |
| Target size | TP1 between 1.0× and 3.5× ATR | Below 1× ATR the target sits inside noise. Above 3.5× it is a swing target, not a scalp. |
| Entry timing | Price must not have run more than 0.35× ATR past the zone | Joining a zone the market already left is chasing, and it turns a good read into a loss. |
| Risk/reward | ≥ 1.2:1 | A scalp that risks more than it makes needs an unrealistic hit rate. |
| Session | FX and metals trade at full size only in London/New York; Asia ×0.6, off-hours ×0.45 | Scalp edge depends on flow. Crypto is always open but discounted 0.75 in the 00:00–06:00 UTC window. |
| Conflict | No new signal against a live one on the same instrument | Hedged exposure on one symbol is a position error, not two opportunities. |

The gate returns a grade (`A`/`B`/`C`/`reject`), a confidence multiplier, and the reasons.
A rejection sets the proposal to `NO TRADE`; a pass scales the published confidence and
writes a one-line summary into the signal's technical evidence, so traders see
`Scalp grade A (confidence ×1), session london_newyork_overlap, TP1 4.2× spread, TP1 2.4× ATR`.

Missing market inputs never block a signal on their own: no spread means the cost check is
skipped, no ATR means the size and chase checks are skipped. The gate only rejects on
evidence it actually has.

## 2. Manual publishing is now gated (`src/server/adminSignalGate.ts`)

`POST /api/admin/signals` and the `→ PUBLISHED` transition previously accepted any levels an
admin typed. They now fetch live price and run `validateSignalGeometry` before publishing:

- **Rejected (422)** when the entry is detached from spot, on the wrong side, already passed,
  or the price scale is wrong. The response carries the measured distance and the timeframe
  limit.
- **Rejected (422)** when live price is unavailable, because unverified is not the same as
  fine. Re-sending with `allowUnverifiedLevels: true` publishes anyway, and that override is
  the admin's explicit decision.
- **Allowed** otherwise.

Drafts and reviews are untouched; only the publish step is gated, so authors can keep saving
work while the feed is down.

## 3. Admin access by email (`DPX_ADMIN_EMAILS`)

`verifiedhalal0@gmail.com` is now a `super_admin`. Two layers keep that true:

- the `users` row carries `role = super_admin`;
- `DPX_ADMIN_EMAILS` in the environment is re-checked on registration and on every sign-in,
  so the role survives a database reset, a re-created row, or a fresh deployment.

The account was created Google-ready (`auth_provider = google`, no password), so signing in
with Google on that address lands in the admin console. Anyone else registering is
unaffected: the allowlist is server-side and matched on the exact address.

## 4. Test data can no longer reach production

The earlier fix isolated the local store (`DPX_DATA_DIR`). The test suite was still
connecting to the live Supabase project, which is where the twenty `@dpx.local` /
`@dpx.test` accounts and fifteen fixture signals in `public.signals` came from.

- `DPX_DISABLE_REMOTE=1` makes `getSupabaseConfig()` and `getSupabaseAdminClient()` report
  "not configured", so a test run cannot touch the shared database.
- `npm test` sets both `DPX_DATA_DIR` and `DPX_DISABLE_REMOTE`.
- The existing test rows were removed: 20 users, their sessions, notifications and
  preferences, and 15 fixture signals. `public.users` now holds one row (the admin) and
  `public.signals` is empty.

Verified after a full run: `users: 1`, `signals: 0`.

## Evidence

- `npm test`: 204 passing, 0 failing (19 new cases across `scalpTradeQuality.test.ts` and
  `adminAllowlist.test.ts`).
- `tsc --noEmit` clean, `eslint src server.ts` clean, `vite build` succeeds.
- Server boots with `[Supabase] Synced 1 users` and serves `200` on the root route.

## Still open

- The scalp gate covers the AI radar path. The deterministic scanner already had its own
  cost, ATR and chase checks, and the two sets of thresholds are kept in sync by hand —
  worth extracting to one shared constants module if a third caller appears.
- Confidence is down-weighted by session and warnings but not yet calibrated against
  realised outcomes; `learnFromClosedSignalOutcome` records those outcomes and is the right
  input for a calibration step.
- The admin account has no password, by design. If password sign-in is preferred, set one
  through the reset flow rather than re-creating the row.
