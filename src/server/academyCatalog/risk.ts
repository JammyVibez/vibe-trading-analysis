import { lesson, module, type CatalogCourse } from "./types.js";

export const riskCourse: CatalogCourse = {
  id: "crs_risk",
  slug: "risk-management-and-position-sizing",
  title: "Risk Management and Position Sizing",
  category: "Risk Management",
  level: "Beginner",
  accessTier: "free",
  description:
    "The only part of trading you fully control. Position sizing that survives a losing streak, stops placed by structure instead of hope, targets measured in R, and the drawdown arithmetic that decides whether you are still here in a year.",
  xpReward: 200,
  modules: [
    module(
      "mod_rsk_sizing",
      "Risk per trade and position size",
      "From account balance and stop distance to a lot size you can defend, with no guessing.",
      [
        lesson(
          "lsn_rsk_one_percent",
          "The 1% rule and why it works",
          "Why a smaller number makes you more money, and how to know when you have earned a bigger one.",
          10,
          `
## The rule

Risk **1% of your account** on any single trade. $5,000 account → $50 maximum loss.

Stop distance and position size are then determined by each other: if the stop is 20 pips, your size is whatever loses $50 over 20 pips.

## Why it works

It converts an unknowable (will this trade win?) into a survivable (can I take ten losses?). Ten consecutive losses at 1% leaves 90.4% of the account. Ten consecutive losses at 10% leaves 34.9% — you now need a 187% return to recover.

Streaks are not hypothetical: with a 45% win rate, a run of 8 losses happens in a few hundred trades.

## Earned size increases

Bump to 1.5% only after 100 logged trades with positive expectancy **and** a maximum drawdown under 10%. Bump again, rarely. Cutting size back is not shameful — professionals de-risk after drawdown, amateurs double up.

> **Practice:** Compute your account's ten-loss surviving balance at 1%, 2% and 5%. Look at the last number until it stops feeling abstract.
`,
          { video: { id: "wjHWc_i4QkU", title: "The 1% Rule Explained: Position Sizing for Beginners", channel: "MtM - Mastering the Markets" } }
        ),
        lesson(
          "lsn_rsk_position_size",
          "Position size formula, step by step",
          "One formula, three inputs, and the two conventions that trip people up.",
          12,
          `
## The formula

\`\`\`
position size = (account balance × risk %) / stop distance in money per unit
\`\`\`

**Example:** $10,000 account, 1% risk = $100. EURUSD short, stop 25 pips above entry. One standard lot (100,000 units) is worth $10 per pip, so 25 pips = $250.

size = $100 / $250 = 0.4 lots.

## The two conventions

1. **Pip value depends on the quote currency and the account currency.** GBPJPY on a USD account, with USDJPY moving — a calculator handles it, mental maths does not. Use one.
2. **Stop distance is in price, not "pips I feel comfortable with".** Place the stop at the invalidation, then size. Sizing first and moving the stop to fit is the most common way traders destroy accounts.

## Worked inverse

If your size comes out at 3.2 lots on a $1,000 account, the answer is not "use 1:500 leverage". The answer is the trade is too big — take less size or skip it.

> **Practice:** Size three trades by hand, then check them against a position calculator. When the two agree three times in a row, you understand it.
`,
          { video: { id: "omPNkM7PdQ4", title: "How to Calculate the RIGHT Lot Size for Forex Trading", channel: "TraderNick" } }
        ),
        lesson(
          "lsn_rsk_pip_value",
          "Pip value and lot size maths",
          "Standard, mini, micro, and the arithmetic that turns a price move into money.",
          11,
          `
## Lot sizes

- **Standard lot** = 100,000 units. EURUSD ≈ $10 per pip.
- **Mini lot** = 10,000 units ≈ $1 per pip.
- **Micro lot** = 1,000 units ≈ $0.10 per pip.

Most modern brokers allow arbitrary sizes (0.07 lots). If yours only allows 0.1 increments, your smallest tradeable risk may be larger than 1% on a small account — a real constraint worth knowing.

## Pip value for non-USD quotes

Pip value in the quote currency is fixed: 0.0001 × units. Converting to your account currency requires the relevant FX rate.

**GBPJPY, 1 standard lot, account in USD:** pip = 0.01 × 100,000 = 1,000 JPY. At USDJPY 150, that is $6.67 per pip — not $10.

## Gold and indices

XAUUSD: pip is usually 0.01, 1 lot = 100 oz, so $1 per pip per lot. Indices differ by contract; read the broker's spec sheet, do not assume.

> **Practice:** Write your own pip value table for the four instruments you trade, in your account currency. Tape it up. The table ends a whole class of sizing errors.
`,
          { video: { id: "7f2bpEwiJCY", title: "ULTIMATE Risk Management & Position Sizing in Forex Trading Guide", channel: "Brad Goh (The Trading Geek)" } }
        ),
        lesson(
          "lsn_rsk_risk_tiers",
          "Risk tiers by experience",
          "A calibrated ladder: 0.25% while learning, 1% when consistent, and why the pros use less than you think.",
          8,
          `
## The ladder

| Stage | Risk per trade | Rationale |
| --- | --- | --- |
| First 100 trades | 0.25–0.5% | You are paying tuition; keep the invoice small |
| Consistent 3 months, + expectancy | 1% | Standard professional risk |
| Consistent 12 months, low drawdown | 1–2% | Only with a proven edge and a stop-trading rule |
| Any drawdown beyond 10% | back to 0.5% | Preserve capital, rebuild confidence |

## Why professionals often risk less

A fund targeting 20% a year with 10 positions at 1% risk does not need huge bets. Retail traders risk 5% per trade because they want 20% a month — that is a return target problem, not a risk problem.

If your plan needs 5% risk to reach your income goal, the plan is wrong. Grow the account or lower the goal.

> **Practice:** Set your tier now, in writing, with the exact conditions for moving up or down. Ambiguity here is always resolved in the direction of more risk.
`,
          { video: { id: "FRssyu4pHAE", title: "How Much Should You Risk Per Trade? (Why 1% Risk is WRONG)", channel: "Strix Systems" } }
        ),
      ]
    ),
    module(
      "mod_rsk_stops",
      "Stops, targets and R",
      "Put the stop where the idea dies, then measure everything in R so performance becomes comparable.",
      [
        lesson(
          "lsn_rsk_stop_placement",
          "Stop placement with structure",
          "Where the trade is wrong, plus the buffer that keeps you out of the noise.",
          12,
          `
## The principle

The stop goes where your **reason to be in the trade stops existing** — beyond the swing that created your entry, beyond the zone, beyond the sweep wick. Not at a round number of pips.

## The buffer

Add 0.15–0.3 × ATR beyond the structural point. Levels are not respected to the pip; stops sitting exactly at the swing are the ones that get hit before the move.

## Bad stops, in order of damage

1. **"20 pips because that is what I always use."** Ignores volatility; on a quiet day too wide, on a news day too tight.
2. **Stop at the exact round number.** Everyone's stop is there.
3. **No stop at all.** One trade ends the account.
4. **Widening the stop mid-trade.** This is the single behaviour that separates a bad month from a blown account.

## Wide stops, smaller size

If structure demands a 40-pip stop, take a smaller position. A 40-pip stop with 0.2 lots is the same risk as a 20-pip stop with 0.4 lots, and it survives noise far better.

> **Practice:** Take the last five trades you stopped out of. Was the stop beyond structure or inside it? Most beginners discover their stops were inside the noise the whole time.
`,
          { video: { id: "749DyLprirs", title: "How To Set A Correct Stop Loss And Avoid Stop Hunting", channel: "Rayner Teo" } }
        ),
        lesson(
          "lsn_rsk_r_multiple",
          "Thinking in R",
          "The unit that makes trades comparable: one R is the amount you risked.",
          10,
          `
## The definition

If you risk $50 and make $150, you made **+3R**. If you lose $50, you lost **−1R**. Every trade becomes a number between −1 and +n, independent of account size, instrument or timeframe.

## Why R changes everything

- **You can compare a BTC scalp to a EURUSD swing.** Pips and dollars cannot be compared; R can.
- **You stop caring about the money during the trade.** The question becomes "am I at 2R?" rather than "am I up $300?"
- **Expectancy becomes a single number.** Average R per trade × number of trades = your growth rate.

## The professional ledger

Professionals think in: "this month I took 40 trades at +0.35R average, so +14R." On a 1% risk model that is +14% — and you know exactly how it happened.

> **Practice:** Rewrite your last 20 trades in R only. Delete the dollar column. Look at the distribution: if it is many small wins and a few huge losses, the problem is stops. If it is many −1R and few +0.5R, the problem is targets.
`
        ),
        lesson(
          "lsn_rsk_rr_math",
          "Risk-reward maths and break-even win rate",
          "The arithmetic that tells you what win rate you need for any reward ratio.",
          11,
          `
## Break-even win rate

\`\`\`
break-even win rate = 1 / (1 + reward-to-risk)
\`\`\`

- 1:1 → need 50%
- 1:2 → need 33.3%
- 1:3 → need 25%
- 1:0.5 → need 66.7%

## The honest copy

A 1:3 target does not guarantee anything. Its win rate is typically 25–35%, which means long losing streaks and constant doubt. Most traders cannot sit through eight losses to catch three wins — so they cut the winners early and keep the losses full, producing a 1:0.4 realised ratio on a 1:3 plan.

**Your realised average R matters, not your target R.** Track both.

## Practical band

Aim for planned 1:2 minimum, expect realised 1:1.3 to 1:1.8. If your realised average is below 1:1 with a sub-50% win rate, the strategy has no edge — no amount of discipline fixes arithmetic.

> **Practice:** Compute your realised average R from your last 30 trades, not the planned one. That number, times trade frequency, is your actual business model.
`,
          { video: { id: "oypkaebzvUs", title: "Risk to Reward Ratio: The #1 Trading Secret Beginners Must Know", channel: "Chart Champions" } }
        ),
        lesson(
          "lsn_rsk_partials",
          "Partial exits and break-even moves",
          "What partials really cost you, and the only two situations where they are the right answer.",
          10,
          `
## The trade-off

Taking half off at 1R and moving the stop to break-even **feels** professional and **reduces** your expectancy in most trend-following systems, because you cut exactly the trades that were going to pay for the losers.

## When partials help

1. **Ahead of a scheduled news event.** Reducing exposure before a binary event is risk management, not profit-taking.
2. **When your target is a major HTF level and you cannot watch the screen.** Partial at the level, runner with a trailing stop.

## When they hurt

- Routinely, mechanically, on every trade. Your backtest did not have partials; adding them changes the distribution.
- Moving to break-even "to feel safe" within 5 minutes of entry. You have simply built a stop that gets hit by noise and cost yourself the good trades.

## The middle path

Keep the original stop until the trade reaches 1R **and** structure confirms, then trail behind the new swing. That preserves the full winner while removing the loss.

> **Practice:** Backtest 20 trades twice: once with full exits at target, once with 50% at 1R. Compare expectancy. Do not argue with your own data.
`,
          { video: { id: "JRiiQWeooMc", title: "Where to Place Your Stop Loss & Take Profit", channel: "Brad Goh (The Trading Geek)" } }
        ),
      ]
    ),
    module(
      "mod_rsk_survival",
      "Survival maths",
      "Drawdown, expectancy and cost drag: the three numbers that predict whether you will still be trading next year.",
      [
        lesson(
          "lsn_rsk_drawdown",
          "Drawdown arithmetic",
          "Why a 50% loss needs a 100% gain, and how to set a daily loss limit that actually protects you.",
          10,
          `
## The asymmetry

| Drawdown | Gain required to recover |
| --- | --- |
| 10% | 11% |
| 25% | 33% |
| 50% | 100% |
| 75% | 300% |

Losses compound against you. This single table is the argument for small risk per trade.

## Daily and weekly limits

- **Daily loss limit:** 2–3% of account → stop trading for the day. Not "trade smaller", stop.
- **Weekly:** 6% → stop for 48 hours, review the journal, do not open a new position.
- **Monthly:** 10% → cut risk to 0.25% until you have 10 consecutive rule-following trades.

## The psychology of the limit

The limit is not there to protect the money — 3% is small. It is there to protect the **decision process**, because the losing trade that hurts most is the one that makes you take the next one badly.

> **Practice:** Write your three limits on the same page as your plan and set phone alarms. The rule only exists if it is enforceable when you are angry.
`
        ),
        lesson(
          "lsn_rsk_expectancy",
          "Expectancy per trade",
          "The number that tells you whether your strategy is a business or a hobby.",
          11,
          `
## The formula

\`\`\`
expectancy = (win rate × average win) − (loss rate × average loss)
\`\`\`

In R: with 40% wins at +2R and 60% losses at −1R → (0.4 × 2) − (0.6 × 1) = **+0.2R per trade**.

At 20 trades a month, that is +4R a month ≈ +4% on 1% risk. Realistic, repeatable, boring. Exactly right.

## The frequency trap

A +0.2R edge needs volume to matter, but overtrading destroys the edge. The honest question is not "how many trades" but "how many **qualified** trades did my rules produce?"

## When expectancy goes negative

- Below 30 trades, the sample is too small — do not change anything.
- Between 30 and 100, look for systematic errors: stops inside noise, targets before structure, entries outside your session.
- Above 100 with no edge, the strategy is wrong, not you.

> **Practice:** Log 50 trades before judging anything. Set the review date now; it prevents the daily emotional referendum that kills accounts.
`
        ),
        lesson(
          "lsn_rsk_costs_erode",
          "How costs change your edge",
          "A 0.3R-per-trade edge and a 0.35R-per-trade cost is not a strategy. It is a donation.",
          9,
          `
## The maths that kills scalping plans

Target 8 pips, spread + commission = 1.2 pips round trip. Cost drag = 15% of your reward. Your +0.2R edge is now +0.05R. Slippage on two entries a day takes the rest.

## Three ways to keep costs proportionate

1. **Bigger targets.** 30 pips with 1 pip cost is 3% drag. Same skill, different arithmetic.
2. **Fewer, higher-quality trades.** Cost is per trade; edge is per trade; the ratio does not care about your impatience.
3. **Better execution.** Buy-side liquidity, raw-spread account, avoid the first 60 seconds after a news release.

## Instrument choice is a risk decision

An exotic pair with a 15-pip spread cannot support a 40-pip target. It can support a 300-pip swing. Match your timeframe to the instrument's cost, not the other way round.

> **Practice:** For your three favourite instruments, compute cost drag on your typical target. Then decide whether you are trading the instrument or the cost.
`
        ),
        lesson(
          "lsn_rsk_risk_plan",
          "Writing your risk rules",
          "The five numbers every trader should be able to recite, and where to write them down.",
          10,
          `
## The five numbers

1. **Risk per trade:** ___%
2. **Maximum simultaneous positions:** ___
3. **Daily loss limit:** ___%
4. **Weekly loss limit:** ___%
5. **Maximum correlated exposure:** ___ (e.g. one USD-direction bet at a time)

## Correlated exposure is the hidden one

Long EURUSD, long GBPUSD and short USDCHF are one trade: short USD. Three positions at 1% is a 3% bet on a single idea. Cap it.

## Where to write them

Not in your head. In the plan document, at the top, with today's date, and enforced by the platform's own risk settings where possible (MT5 and TradingView both allow position-size and loss alerts).

> **Practice:** Recite the five numbers from memory at the start of every session for a week. You will get them wrong at least once. That moment is why this lesson exists.
`
        ),
      ]
    ),
  ],
};
