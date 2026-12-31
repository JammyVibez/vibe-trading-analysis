import { lesson, module, type CatalogCourse } from "./types.js";

export const marketStructureCourse: CatalogCourse = {
  id: "crs_market_structure",
  slug: "market-structure-and-price-action",
  title: "Market Structure and Price Action",
  category: "Market Structure",
  level: "Beginner",
  accessTier: "free",
  description:
    "Read a chart the way a structural trader does: candles in context, timeframes aligned, levels treated as zones, and breakouts that are tested instead of chased. This is the foundation every ICT and scalping method sits on.",
  xpReward: 180,
  modules: [
    module(
      "mod_str_candles",
      "Candles and timeframes",
      "What a candle really records, the four patterns that matter, and how the same candle means different things on different timeframes.",
      [
        lesson(
          "lsn_str_candle_anatomy",
          "Candle anatomy",
          "Open, high, low, close — and the two things a candle cannot tell you.",
          9,
          `
## What a candle records

Body = open to close. Wicks = the extremes reached and rejected. Colour = direction of the body, not of the move.

For a bullish candle: open at the bottom of the body, close at the top. The upper wick is **where buyers failed**, the lower wick is **where sellers failed**. Those failures are the useful part.

## What a candle cannot tell you

1. **The path.** A candle with a small body and a long lower wick might have collapsed and recovered, or drifted down and bounced. Order matters, and the candle hides it.
2. **Where volume was.** Two identical candles can be one institutional print or 10,000 retail clicks. Use a lower timeframe when it matters.

## Reading the wick as information

A long wick through a level means price was **rejected** there. That is either a failed breakout or a liquidity sweep, and the difference is decided by what follows: continuation of the rejection is a sweep; a close back through the level is acceptance.

> **Practice:** On a 1h chart, find three candles with a wick longer than the body. Note the exact price of the wick tip and what happened in the next three candles. Store the screenshots — you will reuse them all course long.
`,
          { video: { id: "F_NgSqUGY-4", title: "How To Read Candlestick Charts (Trading For Beginners)", channel: "Jason Graystone" } }
        ),
        lesson(
          "lsn_str_candle_patterns",
          "The four candle patterns worth knowing",
          "Pin bar, engulfing, inside bar, close-through. Everything else is decoration.",
          11,
          `
## The four

**Pin bar / rejection candle** — small body, one long wick. Signals rejection of a price, not a reversal. Meaningful **only at a level**.

**Engulfing** — body fully covers the previous body, opposite direction. Signals a shift in control within two candles.

**Inside bar** — range contained inside the previous candle. Compression. Signals a decision is coming, not which way.

**Close-through** — a candle that closes beyond a level, not just touches it. This is the single most reliable of the four, because *touching* proves nothing; **closing** shows acceptance.

## The context rule

Every pattern is a coin flip in the middle of a range and a signal at a level. A pin bar in the middle of nowhere is noise with a fancy name. A pin bar rejecting the previous day's high after a sweep is a thesis.

## What kills pattern traders

Trading the pattern **after** the move it predicts has already happened. By the time a textbook engulfing prints, price may be 30 pips from the level that gave it meaning.

> **Practice:** Mark ten engulfing candles. Count how many had a level within 10 bars. Then count how many of those followed through. The difference between those two numbers is the value of context.
`,
          { video: { id: "AOz1YPOKvEs", title: "How To Read Candlestick Charts FAST (Beginner's Guide)", channel: "Wysetrade" } }
        ),
        lesson(
          "lsn_str_timeframes",
          "Timeframes and the fractal market",
          "The same structure repeats on every timeframe. Choosing which two timeframes to watch is a risk decision.",
          10,
          `
## The market is fractal

A "higher high" on the 1-minute chart is also a higher high on the daily — it is the same price travelling. Structure is scale-invariant, so you can analyse from a 1-month chart or a 1-minute chart and both are valid, **as long as you are consistent about which one you are trading.**

## Two timeframes is enough

- **Bias timeframe (HTF):** 4h or 1d. Answers "which direction is the path of least resistance?"
- **Entry timeframe (LTF):** 15m or 1h, one step down. Answers "where exactly, and where am I wrong?"

The common beginner error is a ratio of 1:60 — a 1d bias with a 1m entry. Noise on the LTF then contradicts the HTF ten times a day and you flip-flop. Keep the ratio in the 1:4 to 1:16 range.

## Rule of thumb

Your stop distance, your holding time and your win rate all scale with the timeframe. A 5m chart will give you an 80% win rate and a 1:0.4 reward — which loses money. It is not a better entry; it is a different bet.

> **Practice:** Mark the same swing on 15m, 1h and 4h. Notice that the 15m version contains three "reversals" that are invisible on the 4h. Now decide which of those reversals you would have traded — and whether your account could survive them.
`,
          { video: { id: "k6I04ciE1KE", title: "How to Use Multi-Timeframe Analysis & Find the Best Trading Setups", channel: "TheOneLanceB" } }
        ),
        lesson(
          "lsn_str_htf_ltf",
          "Aligning HTF bias with LTF entries",
          "The workflow: map the HTF, mark the zone, then wait for the LTF to prove it.",
          11,
          `
## The five-step workflow

1. **HTF bias:** on the 4h, is price making higher highs and higher lows (bullish), lower highs and lower lows (bearish), or neither (range)?
2. **HTF zones:** mark the last unconsumed supply and demand areas, the day's high/low, the weekly open.
3. **Restrict to the zone:** you may only trade at a zone, not "near" it.
4. **LTF confirmation:** on the 15m, wait for a sweep of a local low plus a close back above it (bullish case).
5. **Define invalidation** and size from it. If the invalidation is 40 pips away and your target is 30, skip.

## The contradiction rule

If HTF bias and LTF structure disagree, the trade does not exist. You do not need a tiebreaker — flat is a position.

## Execution detail that saves money

Place your limit order **at the zone edge nearest to price**, not at the far edge. You will get fewer fills and better ones. Fills at the far edge usually mean the zone is being broken.

> **Practice:** Do the five steps out loud for three instruments each morning, before any position. Speak the bias, the zone, and the invalidation. If you stumble, the analysis is not finished.
`,
          { video: { id: "80wEn5Z_aUc", title: "Best Multi-Time Frame Trading Strategy — Smart Money Concepts", channel: "Smart Risk" } }
        ),
      ]
    ),
    module(
      "mod_str_levels",
      "Structure, levels and trend",
      "Turn a messy chart into three or four levels that actually matter, and learn when trend quality means standing aside.",
      [
        lesson(
          "lsn_str_structure",
          "Higher highs and higher lows",
          "The definition of trend, the definition of shift, and why most 'structure breaks' are not structure breaks.",
          11,
          `
## The definitions

**Uptrend:** each swing high is higher than the last **and** each swing low is higher than the last. Both conditions. Not one.

**Downtrend:** lower highs and lower lows, both.

**Range:** highs roughly equal, lows roughly equal. Most of the time, this is what you are looking at.

## A break that matters

Structure is broken when price **closes** beyond the most recent swing point that defined the trend. Intrabar penetration is not a break — it is a sweep, and it is the single most common fakeout in FX.

- In an uptrend, a close **below the last higher low** is a bearish change of character.
- A close **above the last lower high** in a downtrend is a bullish change of character.

## The practical consequence

If you cannot name the two swing points that define your trend, you do not have a trend — you have a feeling. And feelings make you buy the top of a range.

> **Practice:** On a 1h chart, mark every confirmed swing high and low for the last 200 candles. Label the trend in each third of the chart. You will usually find 2–3 genuine regime changes, not the 20 your eye first saw.
`,
          { video: { id: "LclxDYccla8", title: "The ONLY Market Structure Lesson You'll EVER Need", channel: "JeaFx" } }
        ),
        lesson(
          "lsn_str_sr_zones",
          "Support and resistance as zones, not lines",
          "Why a price level that worked to the pip is a coincidence, and how to draw a zone you can actually trade.",
          12,
          `
## Levels are areas

A "level" is really a **band** where resting orders sat. Draw it from the wick cluster, body closes, or the origin of a displacement — whichever shows where participants actually transacted.

A zone should be as tight as the data allows: 3–10 pips on EURUSD for a 1h zone. If your zone is 40 pips tall, it is not a zone, it is a region, and everything inside it will "respect" it.

## Fresh vs tested

- **Fresh zone:** never revisited since it formed. Highest probability.
- **Second test:** usually works, with a smaller reaction.
- **Third test:** usually breaks. Liquidity has been absorbed; there is nothing left to defend it.

## Draw fewer levels

If your chart has more than 5 zones, you are describing history, not trading. Keep: the previous day's high/low, the current week's open, and one or two supply/demand zones. Delete the rest.

> **Practice:** Delete every line on your chart. Redraw only the previous day's high and low plus the nearest untouched zone. Trade only those for a week. Most traders discover their results improve when their chart gets emptier.
`,
          { video: { id: "8-x2S8owxYQ", title: "How to Master Support & Resistance Levels (All You Need to Know)", channel: "Brad Goh (The Trading Geek)" } }
        ),
        lesson(
          "lsn_str_trend_quality",
          "Trend quality and when to stand aside",
          "A trend that is grinding and overlapping is not a trend you can trade. Three measures of quality.",
          10,
          `
## Three quality measures

1. **Displacement.** Do the impulse legs move fast with large bodies, or crawl with overlapping candles? Overlapping = no urgency = no edge.
2. **Pullback depth.** Healthy trends pull back 30–60% of the last leg and continue. Pullbacks beyond 78% usually mean the trend is done.
3. **Time spent.** If the consolidation is longer than the impulse, you are in a range with a bias, not a trend.

## The stand-aside conditions

- Price is in the middle of a range, more than 1 ATR from both edges.
- The last three sessions have produced no new high or low.
- You are within 30 minutes of a high-impact release.

Sitting out is not inactivity. It is refusing to pay the spread for a coin flip.

> **Practice:** Score five recent trends 0–3 on each measure. Then look at whether the highest-scoring trend was the easiest to trade. This is how you build an intuition that "good" and "tradeable" are different words.
`,
          { video: { id: "uTkqtI4GGxs", title: "The ONLY Market Structure Trading Video You'll Ever Need", channel: "Tom Crown" } }
        ),
        lesson(
          "lsn_str_drawing_rules",
          "Drawing rules that stop clutter",
          "Six rules that make your chart readable by someone else — which is the real test.",
          9,
          `
## The six rules

1. **One colour per purpose.** HTF levels, working zones, invalidation. Three colours.
2. **Zones from origin, not from reaction.** Draw where the move started, not where it ended.
3. **Delete consumed zones.** Once price has traded through a zone decisively, it is history. Keep it only as a record of what you expected.
4. **No diagonal lines until you can trade horizontal ones profitably.** Trendlines are the most abused tool in retail trading.
5. **Label with price, not opinion.** "4h supply, 1.0920–1.0942, fresh" beats "resistance!!".
6. **Screenshot before the session, not after.** Analysis after the fact is storytelling.

> **Practice:** Show your chart to someone who does not trade. Ask them to point at where you would buy and where you would be wrong. If they cannot, an experienced trader cannot either.
`
        ),
      ]
    ),
    module(
      "mod_str_breaks",
      "Breakouts, retests and false breaks",
      "Most breakouts fail. The ones that do not fail give you a retest, and the retest is where the risk is small.",
      [
        lesson(
          "lsn_str_breakout",
          "Breakouts: what separates real from fake",
          "Three filters that remove most false breakouts before you pay for them.",
          11,
          `
## Why most breakouts fail

A breakout is a liquidity event. Above a well-known high sit two things: stop losses of shorts, and breakout buy orders of longs. Market makers and large participants can push price into that pool, fill their own size against it, and let it collapse.

## The three filters

1. **Energy before the break.** Compression into the level (inside bars, narrowing range) precedes expansion. A breakout from a wide, sloppy range has no fuel.
2. **Displacement through the level.** The candle that breaks should close well beyond it, not print a wick through it.
3. **Follow-through on the next candle.** No immediate close back inside the range. One candle of doubt is acceptable; a close back inside is a failed break.

## Where the trade actually is

Not the breakout bar — that entry has a stop below the whole range and a terrible reward. The trade is the **retest**: price returns to the level from the other side, holds, and continues.

> **Practice:** Find five recent breakouts of the Asian session high on EURUSD. Count how many retested within 20 candles and how many continued immediately. The retest group will be the larger, more tradeable one.
`
        ),
        lesson(
          "lsn_str_retest",
          "The retest entry",
          "The mechanical recipe: break, return, rejection, entry — and how to size a stop that respects it.",
          12,
          `
## The recipe

1. **Break:** a level closes through with displacement.
2. **Return:** price comes back to the level (or the order block that caused the break). Not always — sometimes it runs. You accept missing those.
3. **Rejection:** a candle or sequence that shows the level now acting in the opposite role (old resistance becomes support).
4. **Entry:** limit at the level, or market on the close of the rejection candle.
5. **Stop:** beyond the swing that created the rejection, plus a buffer of ~0.2 × ATR.
6. **Target:** the next opposing HTF level, minimum 2R.

## Why this beats chasing

The stop is 5–10 pips instead of 30, so the same risk buys you 3× the position for the same loss. The reward-to-risk flips from 1:0.5 to 1:3 without changing your read of the market.

## When the retest never comes

Price runs 60 pips without you. That is not a loss, it is a non-event. Chasing it is how good analysis becomes a bad trade.

> **Practice:** Log every retest you take for two weeks with: distance from break to retest (in ATR), and outcome in R. You will find your best trades cluster in a specific distance band — that band is your zone.
`,
          { video: { id: "WX0nV7mHxis", title: "The ULTIMATE Break & Retest Strategy", channel: "Pro Trading School" } }
        ),
        lesson(
          "lsn_str_false_break",
          "Failed breakouts and stop hunts",
          "When a break fails, the failure is information — and often a better trade than the break itself.",
          10,
          `
## The shape of a stop hunt

Price pushes through a level, triggers stops, prints a wick, and closes back inside the range within one or two candles. Everyone who bought the breakout is now trapped with a stop below; their exit becomes the fuel for the reversal.

## How to trade it

- **Entry:** on the close back inside the range, or on the retest of the level from the inside.
- **Stop:** beyond the wick tip you just swept.
- **Target:** the opposite side of the range, or the origin of the sweep leg.
- **Confirmation that matters:** the sweep should take out an *obvious* level — previous day's high/low, session high, equal highs. Sweeps of random levels are noise.

## The discipline problem

The failed-breakout trade requires entering **opposite to the direction of the break you just watched**. That feels wrong, which is exactly why it works and why few retail traders take it.

> **Practice:** Mark every equal-highs and equal-lows formation this week. Watch how many get swept and immediately reversed. This exercise alone will change how you see the market.
`,
          { video: { id: "aoc2Vg6J-kY", title: "The 5-Minute Break and Retest Strategy That Actually Works", channel: "Pro Trading School" } }
        ),
        lesson(
          "lsn_str_structure_checklist",
          "Structure checklist before any entry",
          "Eight yes/no questions. Two or more 'no' answers and the trade does not exist.",
          8,
          `
## The checklist

1. HTF bias is clear and I can name the two swings that define it.
2. Price is at a zone, not in the middle of nowhere.
3. The zone is fresh or on its second test.
4. There is a clear invalidation price within a sensible distance (< 1.5 × ATR).
5. The next opposing level gives me at least 2R.
6. Timeframe alignment: HTF and working timeframe agree.
7. No high-impact news within 30 minutes.
8. Spread is normal, and it is inside my trading session.

## How to use it

Print it. Keep it next to the monitor. Tick the boxes **before** you open the order ticket, never after. A trade that fails the checklist is not a trade — it is a suggestion from your impulses.

> **Practice:** Use the checklist for ten sessions and record which line most often saves you. That line becomes your personal rule, and personal rules survive drawdowns better than borrowed ones.
`
        ),
      ]
    ),
  ],
};
