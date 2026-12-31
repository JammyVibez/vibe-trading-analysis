import { lesson, module, type CatalogCourse } from "./types.js";

export const startHereCourse: CatalogCourse = {
  id: "crs_start_here",
  slug: "start-here-trading-foundations",
  title: "Start Here: Trading Foundations",
  category: "Trading Basics",
  level: "Beginner",
  accessTier: "free",
  description:
    "The eight things you must understand before risking money: what you are actually buying, who is on the other side, what a spread costs you, and how an order becomes a loss or a win. Finish this course and you will be able to read any chart, place any order type deliberately, and explain your own trade out loud.",
  xpReward: 150,
  modules: [
    module(
      "mod_fnd_markets",
      "How markets actually work",
      "Strip away the marketing. A market is a queue of buyers and sellers, and your job is to find out where the queue is thin.",
      [
        lesson(
          "lsn_fnd_what_is_trading",
          "What trading actually is",
          "Trading is not predicting the future. It is buying risk when it is mispriced and getting paid for being right more often than wrong.",
          8,
          `
## The one-sentence definition

Trading is the business of taking on **risk you can afford, at a price that pays you** for being right more often than you are wrong.

That is the entire game. Everything else — indicators, patterns, ICT concepts, news — is a tool for estimating that price.

## What you are NOT doing

- You are not predicting the future. Nobody can.
- You are not "making money from the screen". You are collecting a payment for accepting uncertainty that someone else wants to hand over.
- You are not competing with a single opponent. You are in a crowd where some participants are hedgers who do not care about price, and some are algorithms that care about price more than you do.

## The three questions every trade answers

1. **Where am I wrong?** A specific price where your idea is dead. Without this, you do not have a trade, you have a hope.
2. **What does it pay if I am right?** The distance to your target, measured against the distance to your stop.
3. **Why now and not an hour ago?** The condition that makes this moment different from the last one.

If you cannot answer all three in one sentence each, the setup is not ready.

> **Practice:** Pick any instrument you can see a chart for. Write the three answers on paper. Do not place the trade. Repeat tomorrow. You are training the habit of articulating a thesis, which is the skill that survives after you abandon your first three strategies.
`,
          { video: { id: "wIyZcY6kNuo", title: "Forex Trading For Beginners (FULL COURSE)", channel: "JeaFx" } }
        ),
        lesson(
          "lsn_fnd_participants",
          "Who you are trading against",
          "Banks, funds, market makers, hedgers and other retail traders. Each one behaves differently, and one of them is not trying to profit from you at all.",
          10,
          `
## Five kinds of participant

**Banks and liquidity providers.** They quote the prices you see. They earn from the spread, not from being right about direction. When you buy, a bank may be selling to you on purpose.

**Hedge funds and prop desks.** They take directional risk but on timeframes of days to months, with position sizes that move markets. When they execute, they leave footprints — displacement, volume spikes, long wicks.

**Corporates and hedgers.** An airline buying fuel, an exporter converting receipts. They are **price-insensitive**: they must trade regardless of whether the price is good. This is why real liquidity gaps appear in predictable places.

**Market makers.** They post bids and asks on both sides and manage inventory. They get hurt when price trends hard, which is why spreads widen at the open, at news, and at the weekly close.

**Retail traders.** That is you. Individually irrelevant, collectively the reason stop hunts work: retail stops cluster above highs and below lows, and large participants know exactly where.

## The practical takeaway

You are not trying to outsmart a bank. You are trying to **stand where they must transact** and take a small piece of the move they create. Every method in the academy points back to this: find where forced activity is likely, and be patient there.

> **Practice:** Open a 5-minute chart and mark every long lower wick in the last two days. Those wicks mark moments when someone with size absorbed selling. That is other people's money being spent, and you can see it.
`
        ),
        lesson(
          "lsn_fnd_quote",
          "Anatomy of a quote: bid, ask, spread",
          "Every price you see is two prices, and the gap between them is your first cost before you have made a single decision.",
          10,
          `
## Two prices, always

A quote looks like **1.08425 / 1.08427**. The first number is the **bid** — the highest price a buyer is currently offering, and the price you receive when you sell. The second is the **ask** — the lowest price a seller is asking, and the price you pay when you buy.

The **spread** is the difference: here, 0.00002, or **0.2 pips**.

## Why this matters more than you think

You buy at the ask. To break even, price must rise to the bid on the other side, which starts below your entry. So you begin every trade **down by the spread.**

On a 30-pip target, 0.2 pips is noise. On a 5-pip scalp target, it is 4% of your reward gone before the trade starts — and if the spread doubles at the London open, 8%.

## What makes spreads move

- **Session.** Tightest during the London/New York overlap, widest from 21:00 to 00:00 UTC.
- **News.** Spreads can quadruple in the seconds around a release. Your stop is not protected by it.
- **Instrument.** EURUSD is the most liquid pair on earth. Exotic crosses can carry spreads of 20+ pips, which is why beginners should not trade them.
- **Broker model.** A raw-spread account with commission is often cheaper overall than a "zero commission" account with a fat spread. Compare the two numbers, not one.

> **Practice:** Check the spread on three instruments at 09:00 UTC and again at 23:00 UTC. Write down both numbers. The difference is the price of trading at the wrong time.
`,
          { video: { id: "D1YjpXDAG-c", title: "Pips and Lots Explained In 2 Minutes", channel: "Blueberry." } }
        ),
        lesson(
          "lsn_fnd_sessions",
          "When markets move: sessions and liquidity",
          "Price does not move evenly through the day. Four sessions, three volatility windows, and one of them is worth most of your attention.",
          9,
          `
## The clock is a tool

- **Sydney / Tokyo (00:00–08:00 UTC):** thin, range-bound. Good for range plays in JPY and AUD crosses. Bad for breakouts.
- **London (07:00–16:00 UTC):** the largest FX volume of the day. Trends start here. The first hour often sets the daily high or low.
- **New York (12:00–21:00 UTC):** US data at 12:30–14:00 UTC drives the sharpest moves.
- **London/New York overlap (12:00–16:00 UTC):** the deepest liquidity and the cleanest movement. If you only trade one window, trade this one.

## The three volatility windows

1. **Session open sweeps.** London and New York open by taking out the previous session's high or low. That sweep is often the day's real high/low.
2. **Data releases.** 12:30 UTC (US CPI, NFP), 14:00 UTC (FOMC). Violent, and hostile to tight stops.
3. **Session close.** Profit-taking and rollover create reversals into the close.

## How to use this

Decide **when you trade** before deciding what you trade. A mediocre setup in the overlap will beat a beautiful setup at 23:00 UTC, because the 23:00 setup has nobody there to move it.

> **Practice:** Draw vertical lines on your chart at 07:00, 12:00, 16:00 and 21:00 UTC. Watch for one week. You will see most of your "good setups outside the session" go nowhere.
`,
          { video: { id: "ybkc59lu234", title: "Best Forex Trading Hours — London & New York Overlap Explained", channel: "iX Broker" } }
        ),
      ]
    ),
    module(
      "mod_fnd_mechanics",
      "First principles of a trade",
      "The mechanics that decide whether your brilliant idea actually reaches the market at the price you imagined.",
      [
        lesson(
          "lsn_fnd_long_short",
          "Long and short, in plain English",
          "Buying and selling are the same decision with opposite signs. Here is what actually happens to your account when you press either button.",
          8,
          `
## Long

You buy the base currency (or the asset) expecting its price to rise. Profit = (exit − entry) × size. Loss is capped by your stop if you use one. You pay the spread on entry and again on exit.

## Short

You sell something you do not own, through your broker. In practice you borrow the asset, sell it, and buy it back later.

- You profit when price falls: (entry − exit) × size.
- **In FX and CFDs there is no borrowing fee** — instead you pay or receive **swap** (rollover) daily. Shorting a high-yield currency can actually pay you.
- In spot crypto, shorting requires margin or perpetual futures. Different mechanics, same idea.

## The asymmetry nobody mentions

Longs have a floor of zero; shorts do not have a ceiling. A short squeeze can cost more than your account. This is not theoretical: it is why risk per trade exists.

## Symmetry that helps you learn

A long setup is simply an inverted short setup. If you can mark up a chart for longs but not shorts, you are pattern-matching direction instead of reading structure — the first thing this academy fixes.

> **Practice:** Take one chart and mark your bullish setups. Screenshot it. Now flip the image vertically and see if the marked zones look like valid bearish setups. If they do not, your analysis is biased.
`
        ),
        lesson(
          "lsn_fnd_orders",
          "Order types you must know before clicking buy",
          "Market, limit, stop, stop-limit, OCO. Choosing the wrong one is a silent, repeatable cost.",
          12,
          `
## The five you need

**Market order** — fills immediately at whatever price is available. Certainty of execution, no certainty of price. Use when the reason to enter is *now or never* and the spread is tight.

**Limit order** — fills at your price or better, or not at all. You get the price you wanted, or no trade. This is the default for planned entries inside a zone.

**Stop order** (stop-market) — becomes a market order when price touches your trigger. Used to enter on momentum and, more importantly, to exit a loser.

**Stop-limit** — becomes a limit order at the trigger. Protects you from slippage but can leave you unfilled in a fast market. **Never use a stop-limit for your protective stop** — you can be skipped entirely in a gap.

**OCO (one-cancels-other)** — a bracket: entry plus stop plus target, where filling one cancels the others. This is how you trade without staring at the screen.

## The two rules

1. **Always have a protective stop in the market**, or at least a hard invalidation price you will act on without negotiation.
2. **Enter with limits inside zones, exit with stops.** Entering with stops is how you buy the top of a sweep.

> **Practice:** Place a limit buy and a market buy on demo within one minute of each other. Compare fills. The gap between them is what discipline is worth in pips.
`,
          { video: { id: "yWTBndni56g", title: "Market Order, Buy Limit, Sell Limit, Buy Stop, Sell Stop", channel: "The Moving Average" } }
        ),
        lesson(
          "lsn_fnd_leverage",
          "Leverage, margin and why they kill accounts",
          "Leverage does not increase your edge. It multiplies whatever you already have, including the mistakes.",
          11,
          `
## The mechanic

With 1:100 leverage, a $1,000 account can control $100,000 of currency. That $1,000 is your **margin** — a deposit, not a cost.

The market does not know about your leverage. A 1% move on $100,000 is $1,000, which is your entire account. **Leverage did not make the trade bigger; it made your account smaller relative to the trade.**

## The number that actually matters

Your risk per trade is set by **position size and stop distance**, not by leverage. Two traders with 1:30 and 1:500 accounts can hold identical risk by sizing differently. Leverage is a ceiling on the *maximum* position, not a target.

## Where leverage kills

- **Overtrading a small account.** "I only have $200, so I need 1:500" is how $200 becomes $0.
- **Wide stops on huge size.** The stop is 150 pips away but the position is 1 lot on a $500 account, so the stop is a 30% loss.
- **Margin calls.** When equity falls below maintenance margin, the broker liquidates you at the worst possible moment — usually exactly at the wick that would have reversed.

## The professional default

Risk 0.5–1% per trade, size the position from the stop, and treat leverage as irrelevant except when checking that your margin is comfortable enough to survive a drawdown.

> **Practice:** Compute the position size that risks exactly 1% of your account with your typical stop. Then check what leverage your broker offers. You will find you need far less than you thought.
`,
          { video: { id: "GJ-Bjq1Xvks", title: "Forex Leverage for Beginners Explained (lot sizes and pips)", channel: "The Moving Average" } }
        ),
        lesson(
          "lsn_fnd_costs",
          "Spread, commission, swap: the three costs",
          "Every trade pays three tolls. Most beginners only count the first one, then wonder why the account bleeds.",
          10,
          `
## The three costs

1. **Spread** — paid once per round trip, invisible but real. 0.2 pips on EURUSD is trivial; 3 pips on an exotic is a third of a scalp target.
2. **Commission** — charged per lot on raw-spread accounts, typically $3–$7 per standard lot round turn. It is the honest version of the spread.
3. **Swap / rollover** — held positions are debited or credited daily at 21:00 UTC (or 00:00 UTC at some brokers). A long position in a low-yield currency against a high-yield one costs you every night. This is why swing traders care and scalpers usually do not.

## Total cost in the only unit that matters

Convert everything to **pips of the instrument you are trading**, then compare it to your average target:

- Target 30 pips, cost 1.5 pips → 5% drag. Workable.
- Target 6 pips, cost 1.5 pips → 25% drag. You need a 25% better win rate just to stand still.

This is exactly the check the DPX scalp gate runs before publishing a signal: rewards smaller than four times the cost are refused.

## Hidden costs beginners ignore

- **Slippage** during news and at the weekly open.
- **Financing on crypto perps** (funding), every 8 hours.
- **Withdrawal and conversion fees**, which do not show in your P&L but do show in your bank balance.

> **Practice:** Write your instrument's spread, commission equivalent and nightly swap in pips. Then divide by your average target. If the answer is above 10%, change instrument, timeframe or broker.
`
        ),
      ]
    ),
    module(
      "mod_fnd_setup",
      "Set up like a professional",
      "The boring infrastructure that decides whether your first year is educational or expensive.",
      [
        lesson(
          "lsn_fnd_broker",
          "Choosing a broker without getting burned",
          "Regulation, execution model, costs, and the three questions that disqualify a broker immediately.",
          12,
          `
## Check regulation first, always

Tier-1 regulators (FCA, ASIC, CySEC, FINMA, MAS) require segregated client funds and offer compensation schemes. Offshore-only regulation means there is nobody to call when withdrawals stop. If a broker's only licence is in a jurisdiction you cannot find on a map, that is your answer.

## Understand the execution model

- **ECN / STP (A-book):** your order goes to liquidity providers; the broker earns commission. Your loss is not their profit.
- **Market maker (B-book):** the broker takes the other side of your trade. Legal and often fine, but conflicts exist, and spreads may be marked up.
- Most brokers are hybrids: profitable clients routed to A-book, the rest B-book.

## The three disqualifying questions

1. **"Where are client funds held, and are they segregated?"** Vague answer = walk away.
2. **"Can I withdraw by the same method I deposited, and what are the fees?"** Test with a small withdrawal in week one. Before you deposit seriously.
3. **"What is your stop-out level and do you guarantee stops?"** Nothing is guaranteed except a stop-out; know the number.

## Costs, compared properly

Raw spread + $6/lot versus 1.2 pips spread + zero commission: the raw account costs 0.6 pips equivalent — half. Compare total cost per round trip, never the headline.

> **Practice:** Take two brokers you are considering and build a table: regulator, execution model, EURUSD spread at 13:00 UTC, commission, withdrawal fee, stop-out level. One of them will eliminate itself.
`,
          { video: { id: "DLEe1rsxGZA", title: "Choosing a Forex Broker Explained", channel: "The Moving Average" } }
        ),
        lesson(
          "lsn_fnd_account_types",
          "Demo vs live, and when to switch",
          "A demo account builds mechanics. It cannot build the thing that actually decides your results.",
          8,
          `
## What demo is good for

- **Platform mechanics:** placing orders, moving stops, reading P&L. This should take days, not months.
- **Testing a rule set:** does this setup produce 50 trades with a positive expectancy over 3 months of history?
- **Backtesting discipline:** replaying sessions without money at stake.

## What demo cannot teach

Demo has no fear, no tilt and no consequence. The single hardest skill in trading — **taking the loss you planned to take** — cannot be practised on a demo account, because nothing happens if you refuse.

## The switch criteria

Move to live only when all four are true:

1. 50+ demo trades logged with screenshots and a written reason.
2. Positive expectancy across those trades, computed in R (not in money).
3. You have followed your own rules for 20 consecutive trades.
4. Your live account is money you can lose entirely without changing your life.

And when you switch: **cut size to a quarter** of demo size. You are not testing the strategy any more, you are testing whether you can execute it with adrenaline in your system.

> **Practice:** Write the four criteria into your journal with today's date and the number of demo trades you have. The gap between the two is your homework.
`
        ),
        lesson(
          "lsn_fnd_chart_setup",
          "Your chart setup in 10 minutes",
          "One chart layout that answers the only three questions: where is price, where is the zone, where am I wrong.",
          10,
          `
## The layout

- **Timeframes:** a higher timeframe for bias (4h or 1d), a working timeframe (15m or 1h), and nothing smaller until you are consistently profitable.
- **Indicators:** none required. Optional and sufficient: a session/timezone indicator, and one ATR reading for sizing.
- **Drawing tools:** horizontal lines or rectangles for zones, and the measuring tool for reward-to-risk. That is the whole toolkit.
- **Colors:** one colour for the higher-timeframe levels, one for your zones, one for invalidation. Three colours maximum — if you need more, your chart has too many levels.

## Save it as a template

TradingView → save chart layout. MetaTrader → save template. Rebuild it once, never again.

## The check that keeps you honest

Before every session, ask: **can I see price, unconsumed levels, and my invalidation price on this screen without scrolling?** If yes, the layout works. If no, delete something.

> **Practice:** Build the layout, then take a screenshot with the levels you believe matter. In a week, compare that screenshot with what actually happened. You are auditing your own eye, not your indicators.
`
        ),
        lesson(
          "lsn_fnd_first_trade_plan",
          "Your first written plan",
          "A one-page plan you can defend. Not a fantasy document — a decision tree you follow tomorrow.",
          12,
          `
## The one-page template

**Instrument:** one. EURUSD, or XAUUSD, or BTCUSDT. Not six.
**Session:** one window, e.g. 12:00–16:00 UTC.
**Setup:** one pattern, described in a sentence. "15m retest of the session high after a sweep, with a 4h bullish bias."
**Entry:** limit inside the zone, or market on the close of the confirmation candle.
**Stop:** structure-based, never "20 pips because that is my usual".
**Target:** 2R minimum, or the next opposing level if closer.
**Risk:** 0.5% per trade, maximum 2 trades per session, 3% daily loss limit.
**No-trade conditions:** major news within 30 minutes, spread above twice normal, my own mood is bad.

## Why writing is not optional

A plan you cannot print is a plan you cannot break, which means you cannot measure it. Trading without measurement is gambling with extra steps — it can feel like work while teaching you nothing.

## Commit to a review date

Write the date 30 days out at the top of the plan. On that date, count: trades taken, rules broken, total R. Then change one variable. One.

> **Practice:** Fill the template today with real numbers. Print it. Tape it where you trade. Then place no trade for 24 hours and see how much you want to. That feeling is what the plan is protecting you from.
`,
          { video: { id: "gIgRZiZSYZc", title: "How to Create a Forex Trading Plan You'll Actually Follow", channel: "ChartTactix" } }
        ),
      ]
    ),
  ],
};
