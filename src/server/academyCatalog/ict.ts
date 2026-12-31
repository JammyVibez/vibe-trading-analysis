import { lesson, module, type CatalogCourse } from "./types.js";

export const ictCourse: CatalogCourse = {
  id: "crs_ict",
  slug: "ict-smart-money-concepts",
  title: "ICT / Smart Money Concepts",
  category: "ICT Concepts",
  level: "Intermediate",
  accessTier: "premium",
  description:
    "The Inner Circle Trader framework, taught in the order it has to be learned: liquidity first, then structure shift, then the three entry arrays, then the clock. Includes the 2022 model as a repeatable checklist and an honest section on where ICT traders actually lose money.",
  xpReward: 320,
  modules: [
    module(
      "mod_ict_liquidity",
      "Liquidity and market structure",
      "ICT is a liquidity model, not an indicator model. Everything begins with where orders are resting.",
      [
        lesson(
          "lsn_ict_liquidity",
          "Liquidity: where orders sit",
          "Buy-side and sell-side liquidity, equal highs and lows, and why price is drawn to them.",
          12,
          `
## The core idea

Price is not moved by opinion, it is moved by **the need to fill orders**. Large orders need counterparties. Counterparties are concentrated where stops and pending orders sit:

- **Buy-side liquidity (BSL):** above swing highs, above equal highs, above the previous day's high. Contains buy stops from shorts and breakout buy orders.
- **Sell-side liquidity (SSL):** below swing lows, below equal lows, below the previous day's low.

Price is *drawn* to these pools because filling a large short requires buyers — and the buyers are already parked above the highs.

## Equal highs and lows are the strongest magnet

Two highs at almost the same price means two clusters of stops in one place. Traders see it as "strong resistance"; the market sees it as a queue. Resistance tends to break precisely because the queue is worth collecting.

## Draw on liquidity

Before you look for an entry, ask: **which liquidity pool is price most likely to reach next?** That is your target, and it defines whether the trade is long or short. No draw, no trade.

> **Practice:** On the daily chart, mark every equal-highs and equal-lows formation of the last three months. Note how often price trades through them within a week. That percentage is the argument for trading with the pool, not against it.
`,
          { video: { id: "AMlev-gYyHo", title: "Liquidity Sweeps Explained", channel: "TJR" }, isFreePreview: true }
        ),
        lesson(
          "lsn_ict_sweep",
          "Sweeps and stop runs",
          "The difference between a sweep and a breakout, and the candle evidence that separates them.",
          12,
          `
## Definition

A **sweep** (stop run, liquidity grab) is a move that trades beyond an obvious level and rejects, closing back inside the previous range. It is engineered: the move exists to fill size, not to establish a new price.

## The proof is in the close

- **Sweep:** wick beyond, close back inside, usually within 1–3 candles.
- **Breakout:** body closes beyond the level and holds; a retest from the other side follows.

Same first candle, opposite conclusions. This is why ICT entries are so often *opposite* to what the candle looks like.

## Where sweeps are most reliable

- Session opens (London and New York), which sweep the previous session's extreme.
- Asian range highs and lows.
- Previous day's high or low, especially on Mondays and after a trending day.
- Any level that "everyone knows": round numbers, the weekly open.

## What invalidates the idea

A sweep followed by acceptance beyond the level — two closes outside, or a retest that holds from the other side — means it was a breakout. Exit, do not average.

> **Practice:** On a 5m chart, mark every session-open sweep of the Asian range for two weeks. Record whether price then delivered the opposite side of the range. That is the engine of the 2022 model you will learn in module 3.
`,
          { video: { id: "Skn0eSmryO8", title: "Liquidity Sweep Trading Strategy Explained", channel: "Trader Tips" } }
        ),
        lesson(
          "lsn_ict_bos_mss",
          "BOS and market structure shift",
          "Break of structure continues the trend. A market structure shift is the first evidence it might be over.",
          13,
          `
## Definitions

**BOS (break of structure):** price closes beyond the most recent swing high (in an uptrend) or swing low (in a downtrend) **in the direction of the existing trend**. Continuation.

**MSS / CHoCH (market structure shift / change of character):** price closes beyond the swing that defined the trend, **against** it. In an uptrend, that is a close below the last higher low. Reversal evidence, not yet a reversal.

## The sequence you are looking for

1. Price sweeps liquidity at a key level (the manipulation).
2. Price displaces back through structure, creating an MSS (the shift).
3. Price returns to the origin of that displacement (the entry array).
4. Price delivers to the opposite liquidity pool (the target).

You will see this shape hundreds of times. Learn the shape, then learn the tools that help you time it.

## The trap

Calling every 5m wiggle an MSS. An MSS on the entry timeframe only matters if it breaks the swing that produced the sweep, and only if the HTF agrees. Otherwise you are labelling noise and stacking losses.

> **Practice:** Mark five sweeps and, for each, the price that would confirm an MSS. Write both prices down before the fact. Then check how many confirmed. This is how the concept becomes mechanical instead of interpretive.
`,
          { video: { id: "dI9BwR3mwp4", title: "ICT 2022 Model Simplified | Step by Step", channel: "Ali Khan" } }
        ),
        lesson(
          "lsn_ict_pd_arrays",
          "Premium and discount",
          "The dealing range, equilibrium, and why buying in premium is statistically the wrong half of the chart.",
          13,
          `
## The dealing range

Take the most recent significant swing low and swing high that price is currently working between. The 50% level is **equilibrium**.

- Above 50% = **premium.** Expensive. Good for selling, bad for buying.
- Below 50% = **discount.** Cheap. Good for buying, bad for selling.

## Why it works without magic

In an uptrend consolidating inside a range, long entries taken below equilibrium have stops closer to structure and targets further away. The premium/discount filter is really a **reward-to-risk filter** dressed in ICT language.

## Applied correctly

1. Define the range from the swing that matters (usually the last HTF impulse leg).
2. Only buy in discount, only sell in premium.
3. If price is at equilibrium, wait. Equilibriums produce the most indecision and the worst fills.

## The 62–79% OTE zone

ICT's optimal trade entry sits between the 62% and 79% retracement of the impulse, inside the discount half. It is a subset of premium/discount, not a separate tool.

> **Practice:** Mark the dealing range on your last ten trades. For each, note whether you entered in premium or discount relative to the direction. The losing column usually explains itself.
`,
          { video: { id: "MlMsG7li9zY", title: "Discount & Premium — ICT Concepts", channel: "TTrades" } }
        ),
      ]
    ),
    module(
      "mod_ict_arrays",
      "The three entry arrays",
      "Order blocks, fair value gaps and breakers. What each one is, when it is valid, and how they combine.",
      [
        lesson(
          "lsn_ict_order_block",
          "Order blocks",
          "The last down-closed candle before an up-move (and its inverse) — plus the validation rules that stop you marking every candle.",
          14,
          `
## Definition

A **bullish order block** is the last down-closing candle (or the last small consolidation) immediately before a displacement leg that breaks structure. The idea: institutional buying happened there, so the same area may be defended on a return.

**Bearish order block:** the last up-closing candle before the down displacement.

## The validation rules

An order block is only worth marking if:

1. It is followed by **displacement** that breaks structure. Without the break, there is no proof of institutional intent.
2. It is **unmitigated** — price has not returned into it yet.
3. It sits in **discount** (for bullish) or **premium** (for bearish) of the dealing range.
4. It contains or borders a **fair value gap**.

## Entry and invalidation

- Entry: the proximal edge (closest to current price), or the 50% of the block for a deeper fill.
- Stop: beyond the distal edge of the block, plus a small buffer.
- Target: the opposite liquidity pool.

## The honest caveat

Order blocks fail regularly. They are a location, not a guarantee. The edge comes from taking only those with displacement, in the right half of the range, aligned with the draw on liquidity.

> **Practice:** Mark ten order blocks and label each with displacement yes/no, mitigated yes/no, premium/discount. Trade only the four-way matches on demo. You will have far fewer trades and a much clearer result.
`,
          { video: { id: "MxygA1AFspI", title: "Order Blocks Explained: Trade Like the Banks", channel: "Brad Goh (The Trading Geek)" } }
        ),
        lesson(
          "lsn_ict_fvg",
          "Fair value gaps",
          "The three-candle imbalance, why it fills, and the difference between an FVG you trade and one you ignore.",
          14,
          `
## Definition

A **fair value gap** (FVG, imbalance) appears when a candle's range leaves a gap between the wick of candle 1 and the wick of candle 3. Price moved so fast in the middle candle that one side of the book was not traded.

Bullish FVG: \`low[3] > high[1]\`. The untraded zone lies between those two prices.

## Why price returns

The gap represents inefficient pricing. Markets tend to rebalance — price trades back into the gap, fills resting orders there, and then continues in the direction of the original displacement.

## Which FVGs to trade

- **Created by displacement that broke structure.** The only ones that carry information.
- **Unfilled** and inside your premium/discount half.
- **Confluent** with an order block or a breaker.
- **Not** the third or fourth gap in the same direction — late gaps in an extended leg are where reversals start.

## Entry mechanics

- Conservative: limit at the 50% of the gap (the "consequent encroachment").
- Aggressive: limit at the proximal edge, stop beyond the distal edge.
- Stop must go beyond the gap plus buffer; a gap that fills completely and keeps going was never an entry.

> **Practice:** Mark every FVG on a 15m chart for one week, noting whether it fills and whether price continues after the fill. The fill rate is high; the continuation rate is what you are trading.
`,
          { video: { id: "ZVUDpCyvxfQ", title: "Understanding Fair Value Gaps (FVG) — ICT Concepts", channel: "TTrades" } }
        ),
        lesson(
          "lsn_ict_breaker",
          "Breakers, mitigation and rejection blocks",
          "The arrays that form when an order block fails — and why a failed level is often the strongest one.",
          12,
          `
## Breaker block

An order block that failed. Price swept through it and closed beyond, then returned to it from the other side. The trapped traders inside it become fuel, so the level often holds in the *new* direction.

Practical read: a bullish breaker is an old bearish order block that price broke upward through, now retested as support.

## Mitigation block

A returning move that lets an institution exit or reduce at break-even after a losing position, which produces a visible rejection before continuation.

## Rejection block

A wick beyond a swing that sweeps liquidity and rejects, leaving the wick itself as the zone. Combines the sweep and the entry array into one candle.

## How to use them together

They all describe the same real event: **a level where someone was trapped**. Your job is to find the trapped side and stand with the liquidity that freed them.

> **Practice:** Find three failed order blocks on a chart (price closed through, then came back). Mark them as breakers and note the reaction. Failed levels tend to produce the cleanest retests of the whole toolkit.
`
        ),
        lesson(
          "lsn_ict_ote",
          "Optimal trade entry and confluence",
          "The 62–79% retracement zone, how to stack it with FVGs and order blocks, and when confluence becomes an excuse.",
          12,
          `
## OTE in one paragraph

After a displacement leg, price often retraces into the 62–79% band of that leg. Stack that band with a fair value gap or order block, and you have a mechanical entry location with a small stop and a large target.

## The confluence checklist

1. HTF bias agrees with the trade direction.
2. Draw on liquidity is clear (opposing pool untapped).
3. Sweep of a meaningful level has occurred.
4. MSS on the entry timeframe confirms.
5. Entry inside a valid PD array (OB, FVG, breaker).
6. Entry inside discount (bullish) or premium (bearish).
7. OTE band overlap.
8. Session timing within a killzone.

## The warning

Confluence stacking is how beginners justify trades. Seven boxes ticked on a 1m chart during the Asian session is still a bad trade. If boxes 1, 2 and 4 are missing, the rest do not matter.

> **Practice:** Build this checklist as a text template and paste it into your journal for the next ten trades. Count which boxes your losers actually had ticked — usually most of them, which tells you what is real.
`
        ),
      ]
    ),
    module(
      "mod_ict_model",
      "The model and the clock",
      "Put the pieces in order and add the ingredient nobody wants to hear about: time of day.",
      [
        lesson(
          "lsn_ict_2022_model",
          "The 2022 model, step by step",
          "The full checklist from HTF bias to target, written as the sequence you execute.",
          16,
          `
## The sequence

1. **HTF bias (daily/4h):** which direction is liquidity likely to be taken next?
2. **Mark the pools:** previous day high/low, week high/low, equal highs/lows, Asian range.
3. **Wait for the run:** price sweeps a pool during a killzone.
4. **Confirm the shift:** on the 5m/15m, an MSS with displacement — a close beyond the swing that produced the sweep.
5. **Mark the array:** the FVG or order block created by that displacement.
6. **Enter:** limit in the array, inside discount/premium, stop beyond the array or the sweep extreme.
7. **Target:** the opposing pool. Minimum 2R, otherwise skip.
8. **Manage:** partials only at pre-marked levels; no discretionary widening of the stop.

## What makes it work

Not the terminology — the **order**. Bias, then liquidity, then shift, then array, then target. Skip a step and you are trading a pattern with no context, which is what most people do after watching one YouTube video.

## What makes it fail

Forcing a setup when no sweep occurred, entering against the draw on liquidity, or trading outside killzones. All three are timing errors, not analysis errors.

> **Practice:** Write the eight steps on a card. Execute them on demo for ten sessions, recording which step you skipped when a trade lost. The skipped step is your personal failure mode.
`,
          { video: { id: "5e7OPIviji8", title: "Learn ICT 2022 Mentorship in 4 Minutes", channel: "Joseph Laliwar" } }
        ),
        lesson(
          "lsn_ict_killzones",
          "Killzones and session timing",
          "ICT's time windows in New York time, why the first hour matters, and how to test the claim yourself.",
          12,
          `
## The windows (New York time)

- **Asian session:** 20:00–00:00 — range building, usually low volatility.
- **London killzone:** 02:00–05:00 — the sweep of the Asian range typically happens here.
- **New York AM killzone:** 07:00–10:00 — the highest-probability window, especially 08:30–10:00.
- **New York PM killzone:** 13:30–16:00 — continuation or reversal of the morning move.

Convert to your own timezone once, write it down, stop recalculating.

## Why sessions matter mechanistically

Liquidity concentrates when two major centres are open. Sweeps need volume to fill against. A perfect array at 03:00 UTC on a Saturday is a perfect array with nobody to trade it.

## The test you should run yourself

Mark every sweep of the prior day's low and record the UTC hour. Plot the histogram. If the distribution is peaked inside the killzones for your instrument, the rule is verified — for your instrument, on your data. That is worth more than any guru's claim.

> **Practice:** Run the histogram test above on 100 sweeps. Keep the chart. It will stop you trading at 02:00 local time out of boredom.
`,
          { video: { id: "WYRQAAgMtBE", title: "Why the New York Session is the Best Trading Session", channel: "Mack Gray" } }
        ),
        lesson(
          "lsn_ict_power_of_three",
          "Power of three: accumulation, manipulation, distribution",
          "The daily candle as a three-act story, and how to use it to avoid buying the manipulation.",
          12,
          `
## The three acts

1. **Accumulation:** a range, usually the Asian session. Positions are built quietly.
2. **Manipulation:** a false move — usually a sweep of the range extreme — designed to trigger stops and trap breakout traders.
3. **Distribution:** the real move, in the opposite direction, delivering to the next liquidity pool.

## The practical use

On a London-open day, if price sweeps above the Asian high and then shifts structure down, the distribution leg is often the whole London session. Your entry is inside the manipulation's array, and your target is the Asian low and beyond.

## The discipline it demands

You must be willing to **buy after a down move** and **sell after an up move**, because the manipulation is designed to look like the start of a trend. Everyone who buys the sweep high is your counterparty.

## Confirmation, not prediction

You are not predicting which way the manipulation goes. You are waiting for the sweep plus the shift, then trading the third act. The first act is free information; the second act is the trap; the third is the trade.

> **Practice:** Take five daily candles and label the three acts on the intraday chart. You will find that most trending days have the same anatomy, and most losing retail trades are buys at the top of act two.
`
        ),
        lesson(
          "lsn_ict_common_mistakes",
          "Where ICT traders go wrong",
          "Six failure modes that produce the same result: beautiful vocabulary, negative account.",
          12,
          `
## The six

1. **Indicator-free but idea-free.** Marking every FVG on a 1m chart is not ICT; it is a chart full of rectangles and no thesis.
2. **Ignoring the draw on liquidity.** The single most skipped step. Without it, direction is a guess.
3. **Trading outside killzones.** The model is time-dependent. Trading it at 23:00 UTC is a different, unprofitable model.
4. **Revenge entries after a sweep against them.** The sweep that stopped you out is often the setup you should now take — in the other direction — but only after the shift, not immediately.
5. **Oversizing because "high probability".** A 65% setup with 5% risk still ends the account in a normal losing streak.
6. **Never measuring.** No R-multiple ledger, no expectancy, no session breakdown. Then arguing about the method instead of the data.

## The cure

One instrument, one model, one session, 50 logged trades, then review. The people who succeed with ICT are the ones who treated it as a checklist and measured it, not the ones who collected the most vocabulary.

> **Practice:** Score yourself 1–6 against the list above. Fix one per month. That is a year of improvement with a measurable endpoint.
`,
          { video: { id: "1FIXx81ggXU", title: "ICT's 26 Hour 2022 Mentorship in 21 Minutes", channel: "Kimmel Trading" } }
        ),
      ]
    ),
  ],
};
