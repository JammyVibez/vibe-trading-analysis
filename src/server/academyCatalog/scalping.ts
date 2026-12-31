import { lesson, module, type CatalogCourse } from "./types.js";

export const scalpingCourse: CatalogCourse = {
  id: "crs_scalping",
  slug: "scalping-and-intraday-execution",
  title: "Scalping and Intraday Execution",
  category: "Trading Basics",
  level: "Intermediate",
  accessTier: "premium",
  description:
    "How scalping actually works once the marketing is removed: cost per trade, session selection, entry precision, chase avoidance and the daily limits that keep a bad morning from becoming a bad month. The same rules the DPX scalp gate applies to every published signal.",
  xpReward: 260,
  modules: [
    module(
      "mod_scl_reality",
      "Scalping reality",
      "The arithmetic that decides whether a scalping approach can work at all.",
      [
        lesson(
          "lsn_scl_what_it_is",
          "What scalping really is",
          "Small targets, high frequency, and an edge that must survive costs first.",
          10,
          `
## The honest definition

Scalping: many small trades, small targets (5–30 pips), short holding times (minutes to a couple of hours), and a win rate high enough to survive the cost per trade.

## What it is not

- It is not "easy money from small moves". Small moves are where the spread lives.
- It is not a way to avoid analysis. It demands more precision, not less.
- It is not low risk. Frequency multiplies both edge and error.

## The three requirements

1. **A real session advantage.** You must be trading when liquidity is deep and volatility is directional.
2. **A cost ratio that works.** Target at least 4× the round-trip cost, otherwise the maths fails before skill matters.
3. **Flawless execution discipline.** At 10 trades a day, one impulsive trade destroys a week of good ones.

## Who this suits

People who can be at the screen during a defined window, who like repetition, and who can accept a 55% win rate with tiny edges. If you need big winners to feel validated, trade swings instead — this is the wrong game for that temperament.

> **Practice:** Compute your average target in pips and your total cost per round trip. Divide. If the ratio is under 4, nothing else in this course will help until you fix it.
`,
          { video: { id: "T3nYP3Ca0mQ", title: "Scalping Course: Beginner to Advanced", channel: "Brad Goh (The Trading Geek)" }, isFreePreview: true }
        ),
        lesson(
          "lsn_scl_costs",
          "Cost per trade is the whole game",
          "Spread, commission, slippage. Three numbers that quietly decide your result before you place a single trade.",
          11,
          `
## The full cost stack

| Cost | Typical | When it hurts |
| --- | --- | --- |
| Spread | 0.1–0.6 pips majors | Always, doubled at session edges |
| Commission | $3–7 per lot round turn | High frequency |
| Slippage | 0–3 pips | News, thin hours, stop entries |
| Swap | Small per night | Only if held overnight |

## The 4× rule

If your target is 10 pips and your all-in cost is 1 pip, you keep 90% of the move when right and lose 110% of nothing when wrong — but the cost still applies to every trade. Over 20 trades a day, 1 pip of cost is 20 pips, which may be your entire weekly edge.

**Rule:** target must be at least 4× the all-in cost. That is a 25% cost drag ceiling, and it is exactly the check DPX runs before publishing a scalp signal.

## Choosing the cheapest valid setup

Same analysis, two instruments: EURUSD at 0.2 pips and GBPNZD at 4 pips. The setup on GBPNZD must be twenty times better to be worth taking. It almost never is.

> **Practice:** For your instrument, log the spread at the open, midday and close for five days. Average them. Then check what percentage of your average target that average represents.
`,
          { video: { id: "XBcMiYK7qYY", title: "BEST Scalping Trading Strategy For Beginners", channel: "TradingLab" } }
        ),
        lesson(
          "lsn_scl_session",
          "Trade the session, not the clock",
          "Which windows pay, which windows cost, and how to build a session schedule you can actually keep.",
          10,
          `
## The windows that pay

- **London open (07:00–10:00 UTC):** sweep of the Asian range, then the day's first real trend.
- **New York open (12:30–16:00 UTC):** US data, deepest liquidity, cleanest continuation.
- **Overlap (12:00–16:00 UTC):** the best two hours in FX, without argument.

## The windows that cost

- **Asian session for non-JPY pairs:** range-bound, spread relatively wide, breakouts fail.
- **21:00–00:00 UTC:** rollover, spreads wide, liquidity thin. Your stop is not safe here.
- **Fifteen minutes either side of a red-folder release:** spread explodes and stops hunt.

## Building your schedule

Pick **one** window you can attend consistently, five days a week, for three months. A session you can keep beats a better session you cannot. Then log every trade with its UTC hour, and after 50 trades you will have your own evidence about which hours pay for you.

> **Practice:** For one week, note the hour of every trade you wanted to take and what it did. Most traders find 70% of their profit came from 20% of the hours — and that the hours are always the same.
`
        ),
        lesson(
          "lsn_scl_volatility",
          "Volatility windows and news",
          "Scalping needs movement, not chaos. The difference is measurable.",
          10,
          `
## Movement you can use

Directional volatility with normal spreads. Symptoms: consecutive candles with bodies, shallow pullbacks, contained wicks, spread at or near normal.

## Chaos you cannot

- Spreads 3–10× normal.
- Candles with 20-pip wicks on 1m.
- Price moving 30 pips in 20 seconds and reversing.

That is a news print, and every scalp strategy that relies on tight stops fails there.

## The 30-minute rule

No new positions from 30 minutes before to 15 minutes after a high-impact release for your instrument's currency. Existing positions: reduce or accept the risk explicitly, with a wider stop and smaller size.

## Volatility measurement you can do in 10 seconds

ATR on your timeframe. If today's 15m ATR is half its 20-day average, the session will not pay a scalp target — the move will not arrive. If it is double, widen stops and cut size.

> **Practice:** Compare your trade outcomes on high-ATR days with low-ATR days for one month. Most scalpers find their entire edge exists on 4–6 days a month, and the rest is cost.
`,
          { video: { id: "ybkc59lu234", title: "Best Forex Trading Hours — London & New York Overlap Explained", channel: "iX Broker" } }
        ),
      ]
    ),
    module(
      "mod_scl_execution",
      "Execution mechanics",
      "Where precision makes the difference between a 1:3 and a 1:1 scalp with identical analysis.",
      [
        lesson(
          "lsn_scl_entry_precision",
          "Entry precision: limit vs market",
          "Why a 3-pip entry difference decides the trade, and how to structure entries so you are not the liquidity.",
          12,
          `
## The maths of a few pips

Target 15 pips, stop 10 pips. Enter 3 pips late and the same trade becomes 12 pips target and 13 pips stop — the reward-to-risk flips from 1.5 to 0.9 without changing your read at all.

## Limits inside zones

Place a limit at the zone edge nearest to price. You get the better price or no trade. The disadvantage is missing runners — which is why scalpers, who do not need runners, should almost always use limits.

## Market entries, used correctly

Only two valid cases:

1. **Confirmation close:** you want the candle to close before committing, so you enter on the close. Accept the worse price for the better information.
2. **Momentum continuation:** you are joining an in-progress displacement with a stop behind the origin. Rare and requires speed.

## Never

Entering with a stop order just above a high "because it will run". That order is the liquidity someone else is collecting.

> **Practice:** For ten trades, record the price you wanted and the price you got, in pips. If the difference is consistently against you, your entries are late by design, not by accident.
`
        ),
        lesson(
          "lsn_scl_chase",
          "Chase risk and invalidation",
          "The single most expensive scalp habit, quantified — and the rule that removes it.",
          10,
          `
## What chasing is

Entering after price has already left your zone, because you fear missing the move. Symptoms: entry above the zone for a long, stop far away, no clear invalidation.

## Why it loses

- The stop must be further away (bigger risk for a smaller target).
- The move is usually the tail end of the impulse, so mean reversion hits your stop.
- It is an emotional trade, which means it correlates with all your other emotional trades — losses cluster.

## The quantified rule

If price has travelled more than **0.35 × ATR of your timeframe** beyond the zone edge, the trade is void. On a 15m chart with ATR of 10 pips, that is 3.5 pips. Anything more and you are not timing, you are joining.

## Replace it with a plan

Write this in your plan: "If I miss the entry, I wait for the retest or the next setup. Missing costs nothing." Then count how much money that sentence saved over a month.

> **Practice:** Log every trade you took while "late" for two weeks, with the distance from the zone in ATR. Then total the R lost. That number is your tuition for this lesson.
`,
          { video: { id: "QWhByQ512WY", title: "STOP Chasing Breakouts! Master the Breakout Retest Strategy", channel: "CandleCode" } }
        ),
        lesson(
          "lsn_scl_spread_slippage",
          "Spread, slippage and partial fills",
          "What actually happens between your click and your fill, and why stops are not guaranteed.",
          10,
          `
## The sequence

Click → broker → liquidity provider → fill. On a fast market, each hop costs milliseconds and possibly pips.

## Three real effects

1. **Slippage on stops.** Your stop at 1.0850 fills at 1.0843. On a normal scalp that turns −1R into −1.7R. During news, worse.
2. **Partial fills.** Your 1.0 lot limit fills 0.4 at your price and 0.6 three pips higher. Your average entry is now different from your plan.
3. **Requotes.** Rare on ECN, common on market-maker accounts.

## How to reduce all three

- Trade the deepest instruments in the deepest hours.
- Avoid stop-limit orders for protective stops.
- Size in a way that a 0.5R slippage event does not break your day.
- Keep an error log: every slippage event, with the time. Patterns appear fast.

> **Practice:** Compare your intended stop exit with the actual fill on your last ten stop-outs, in pips. Then decide whether your risk per trade is really 1% or effectively 1.3%.
`
        ),
      ]
    ),
    module(
      "mod_scl_process",
      "Process and limits",
      "The checks that make scalping survivable: a pre-trade checklist, hard daily limits, and doing less.",
      [
        lesson(
          "lsn_scl_checklist",
          "The 60-second pre-trade checklist",
          "Seven questions you answer before every single scalp. No exceptions, no 'this one's obvious'.",
          9,
          `
## The checklist

1. Is this inside my session window?
2. Is the spread at or near normal?
3. Is the HTF bias aligned, or am I fading a clear trend?
4. Am I inside a zone, not mid-range?
5. Is price within 0.35 × ATR of the zone (not chasing)?
6. Is the target at least 4× the cost and 2R?
7. Is my stop beyond structure, and have I sized from it?

Any "no" → no trade. All seven → trade without further debate.

## Why 60 seconds

Long enough to catch impulse trades, short enough that you do not talk yourself out of good ones. A checklist that takes five minutes will be abandoned in a week.

## Make it physical

Printed, next to the screen, ticked with a pen. Digital checklists get clicked through mindlessly; paper ones require your hand.

> **Practice:** Use it for 20 trades and mark which question most often says "no". That question is your personal leak.
`
        ),
        lesson(
          "lsn_scl_limits",
          "Daily loss limits and stop-trading rules",
          "The hard stop that protects your process from your worst hour.",
          10,
          `
## The numbers

- **Per trade:** 0.5–1% (scalping does not justify more risk per trade, only more trades).
- **Daily:** 2% → stop for the day. Platform closed, journal written.
- **Per week:** 5% → stop until Monday, review only.
- **Consecutive:** 3 losses in a row → 30-minute break, then re-read the checklist before any further trade.

## Why the daily limit is non-negotiable

Scalping produces many decisions with a degrading decision-maker. The limit is the only mechanism that stops a bad morning becoming a bad month. Everyone who ignores it has a story about the day it cost them 20%.

## Enforcement

- Set the platform's own loss alert at your daily limit.
- Tell someone (accountability partner in the community) your limit.
- Log the moment you hit the limit as a completed rule, not a failure.

> **Practice:** Choose your daily limit now and write it where you trade. Then, for one week, stop when you reach it even if you are convinced the next trade is perfect. Especially then.
`
        ),
        lesson(
          "lsn_scl_scaling_down",
          "From 10 trades a day to 3 better ones",
          "Overtrading is the default failure mode of scalping. Here is how to reverse it deliberately.",
          10,
          `
## The trap

More trades feels like more opportunity. In reality, trades 8, 9 and 10 of a session are usually taken with a degraded process, in a worse part of the session, sized by frustration.

## The experiment

Cap yourself at **three trades per session** for two weeks. Same analysis, same rules, just fewer tickets. Then compare: win rate, average R, and how you felt.

Almost everyone finds their per-trade quality rises, total P&L is flat or better, and stress falls sharply.

## What to do with the extra time

- Review the trade you just closed (screenshot, note).
- Watch the market without trading, which builds pattern recognition.
- Nothing. Staring at a chart is not work.

## The real skill

The skill is not finding setups. It is **discarding** the 90% that look almost good enough. Scalpers who survive are the pickiest ones in the room.

> **Practice:** Set a hard cap of three for the next ten sessions. Log what you wanted to trade after the third. Those extra trades are the ones you are being paid to skip.
`
        ),
        lesson(
          "lsn_scl_prop_firms",
          "Prop firms and evaluations",
          "How funded accounts work, the rules that end most challenges, and whether one suits you yet.",
          12,
          `
## How the model works

You pay a fee for an evaluation. Hit a profit target without breaching the drawdown rules, and you get a funded account where you keep 70–90% of profits. The firm keeps the rest and the fee.

## The rules that end most challenges

- **Daily drawdown:** often 5%, measured from balance **or** equity (higher of the two). One oversized trade ends it.
- **Maximum drawdown:** 8–10%, usually trailing, meaning it follows your highest balance upward.
- **Minimum trading days:** prevents passing with one lucky trade.
- **Consistency rules:** some firms require no single day to be more than 30–40% of total profit.

## The honest assessment

A challenge is a **high-leverage risk product sold as a job interview**. If you cannot trade a $10,000 demo without breaching 5% daily drawdown, a challenge will simply accelerate the same behaviour under more pressure.

## How to pass one, if you decide to

1. Trade the same plan and size you already proved on your own account.
2. Cut size so that the daily limit is unreachable by a single normal loss.
3. Target 0.3–0.5% per day, not 3%. Slow is the only speed that survives the rules.
4. Stop at the profit target; do not keep trading to "build a buffer".

> **Practice:** Take the rules of one firm and apply them to your own demo account for a month, including the daily drawdown. If you breach, you have your answer for free.
`,
          { video: { id: "1O4_6u5hZ_I", title: "Prop Firms EXPLAINED in 5 Minutes", channel: "Trade With Jem" } }
        ),
      ]
    ),
  ],
};
