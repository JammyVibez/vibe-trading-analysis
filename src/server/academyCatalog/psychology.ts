import { lesson, module, type CatalogCourse } from "./types.js";

export const psychologyCourse: CatalogCourse = {
  id: "crs_psychology",
  slug: "trading-psychology-and-discipline",
  title: "Trading Psychology and Discipline",
  category: "Psychology",
  level: "Beginner",
  accessTier: "free",
  description:
    "Not motivation — mechanics. Why you break your own rules, what tilt actually is, how to design a routine that survives a bad week, and how journaling turns a vague feeling of 'I need to be more disciplined' into a measurable process.",
  xpReward: 140,
  modules: [
    module(
      "mod_psy_mind",
      "The trader's mind",
      "The three emotional states that cost money, and the systems that prevent them.",
      [
        lesson(
          "lsn_psy_why_we_lose",
          "Why traders lose",
          "Not because they are wrong about direction, but because of how they handle being wrong.",
          11,
          `
## The uncomfortable finding

Most losing traders have a positive **analysis** record and a negative **account**. They were right about direction often enough. They lost because:

- They cut winners at 0.5R out of fear of giving back.
- They held losers to −3R out of refusal to be wrong.
- They added to losers to "average in".
- They took trades with no stop at all, once.

## The asymmetry that causes it

A loss feels about twice as bad as an equal gain feels good. That is not weakness, it is how brains are wired. So the instinct is to remove the pain immediately (close the loser) or to avoid realising it (hold and hope). Both opposite actions come from the same place.

## The two behavioural rules that fix most of it

1. **The exit is decided before the entry.** Stop and target set on the platform, not in your head. Once you are in, you are no longer qualified to make decisions.
2. **Log the deviation, not just the result.** A rule-breaking winner is worse than a rule-following loser, because it teaches the wrong lesson.

> **Practice:** Write down the last three times you moved a stop. Next to each, the reason you gave yourself. You will find the reason is always fear, and never new information.
`,
          { video: { id: "88tyzO9CxGA", title: "9 Years of Trading Psychology in 37 Minutes", channel: "TJR" } }
        ),
        lesson(
          "lsn_psy_fear_greed",
          "Fear, greed and FOMO mechanics",
          "What each emotion is trying to protect you from, and the specific rule that neutralises it.",
          11,
          `
## FOMO

The fear of being left out. Triggered by price running without you. It produces entries with no invalidation, at the worst price, in the direction that has already paid.

**Rule:** if price has moved more than 0.35 × ATR beyond your zone, the trade is gone. Write it in your plan. Missing a move costs $0.

## Revenge

After a loss, the brain wants the loss reversed immediately. It produces bigger size, a wider stop, and a trade taken with no setup.

**Rule:** after two consecutive losses, stop for the session. Not because you will lose, but because your decision quality has degraded and you can no longer tell.

## Greed at the target

Price hits 2R, you hold for 4R because it "feels strong", it reverses, you exit at 0.5R. Then you are angry, and anger produces revenge.

**Rule:** targets are placed as limit orders, or partials are pre-defined. No target moving in the direction of hope.

## The common thread

Each emotion is trying to protect you from a feeling, not from a market. Name the feeling, apply the rule, move on.

> **Practice:** Next time you feel an urge to enter outside your plan, write the feeling in one word before doing anything. Naming it reduces its grip measurably. You will also start to see the pattern: it is almost always one of these three.
`,
          { video: { id: "0t7WIf-yzoc", title: "How To Unf*ck Your Mindset (So Trading Becomes Easy)", channel: "TJR" } }
        ),
        lesson(
          "lsn_psy_discipline",
          "Discipline as a system, not willpower",
          "Stop trying to be stronger. Make the wrong action physically harder than the right one.",
          10,
          `
## Willpower is a bad tool

It depletes, it fluctuates with sleep and blood sugar, and it is weakest exactly when you need it — right after a loss. Systems do not deplete.

## Design the environment

- **Remove one-click trading.** Use a confirmation step so an impulse needs three actions instead of one.
- **Default to limits, not markets.** An impulse that must be priced is an impulse that gets a second thought.
- **Pre-set the number of trades per day** and make the platform alert you at the limit.
- **Close the platform after your session.** Screen time after a loss is the single biggest source of damage.
- **Physically separate: plan at one desk, review at another.** Cheap geography that works.

## The three rules that matter

1. Never trade without a written stop.
2. Never exceed the daily loss limit.
3. Never trade a setup that is not on your list.

Everything else is refinement. These three decide whether you have a hobby or a business.

> **Practice:** Add one friction step to your platform today — even 'type the setup name before opening the ticket'. Measure next week whether you took fewer impulsive trades. Friction beats resolution.
`,
          { video: { id: "RKu5SernXY8", title: "How To Become A Disciplined Trader", channel: "TJR" } }
        ),
      ]
    ),
    module(
      "mod_psy_process",
      "Routine and review",
      "A repeatable day and a weekly loop that turn experience into skill instead of just time.",
      [
        lesson(
          "lsn_psy_routine",
          "Your daily routine",
          "Fifteen minutes before the session, two minutes after. That is the whole ritual.",
          10,
          `
## Before the session (15 minutes)

1. **Check the calendar** for high-impact releases in your session window.
2. **Mark the levels** on the HTF: previous day high/low, weekly open, untouched zones.
3. **Write one sentence of bias** per instrument. If you cannot, you do not trade it.
4. **Set alerts** at your zones instead of watching the chart.
5. **State your maximum trades and loss limit** out loud or in the journal.

## During

Only act on alerts. No chart tourism — scrolling timeframes looking for something to do is how the plan dies.

## After (2 minutes)

- Log the trades (or explicitly log "no trades, here is why").
- Note one thing you did well and one deviation.
- Close the platform.

## The weekly loop

Once a week: count trades, compute average R, count rule deviations, review screenshots. Then change **one** variable. One.

> **Practice:** Time yourself doing the pre-session routine. If it takes more than 15 minutes, your analysis is too complicated for the timeframe you are trading.
`
        ),
        lesson(
          "lsn_psy_journal",
          "Journaling that changes behaviour",
          "Six fields per trade. More than that and you will stop doing it.",
          12,
          `
## The six fields

1. **Setup name** (from your plan).
2. **Entry, stop, target** and the reason for each.
3. **Screenshot before entry.**
4. **Outcome in R.**
5. **Deviation:** did you follow the rules? Yes/no, plus what you did differently.
6. **One sentence:** what would make this trade better next time.

## Why screenshots matter more than words

Memory rewrites itself to protect your self-image. A screenshot taken before entry cannot be rewritten. Three months later you will look at your own mark-up and see a trader you no longer are, which is the entire point.

## The metric that tells you if you are improving

Not P&L. **Rule-following percentage.** Track it weekly. A trader at 95% rule adherence with a small loss is far closer to profitability than one at 60% with a small win.

## What to ignore

Correlations, indicator optimisation, and how many pips other people made. None of it is about you.

> **Practice:** Create the journal today — a spreadsheet or the DPX paper journal — with exactly those six columns. Log five trades. If the format takes more than 60 seconds per trade, simplify it.
`,
          { video: { id: "mHCbbLP8-xo", title: "Why Keep a Trading Journal? | How to Keep One the Right Way", channel: "Stick Trader" } }
        ),
        lesson(
          "lsn_psy_review_loop",
          "The weekly review loop",
          "Twenty minutes a week that compound faster than any new strategy.",
          10,
          `
## The five questions

1. Did I take only plan-approved setups? Count the exceptions.
2. What was my average R? Compare with the 4-week average, not with last week.
3. Which session or instrument produced the losses?
4. Which single rule, if followed perfectly, would have saved the most money?
5. What is the one change for next week?

## The anti-pattern

Changing three things at once, then not knowing which one helped. The review loop exists to make experiments single-variable.

## The 30-day checkpoint

Every 30 days, compare: rule adherence, average R, max drawdown, and number of trades. If adherence is improving but R is not, the strategy needs work. If R is improving but adherence is not, you got lucky and you should not increase size.

> **Practice:** Schedule the review as a recurring calendar event with a location away from your trading desk. The change of context is what stops you from rationalising last week.
`,
          { video: { id: "0v7L4J5b-n0", title: "How I Journal My Trades", channel: "Brad Goh (The Trading Geek)" } }
        ),
      ]
    ),
  ],
};
