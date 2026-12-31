import { lesson, module, type CatalogCourse } from "./types.js";

export const toolkitCourse: CatalogCourse = {
  id: "crs_toolkit",
  slug: "the-beginner-toolbox",
  title: "The Beginner Toolbox",
  category: "Trading Basics",
  level: "Beginner",
  accessTier: "free",
  description:
    "Everything a beginner actually needs to run a trading operation: a charting platform, a broker terminal, alerts that respect your time, position and pip calculators, an economic calendar, a journal, a backtester and a go-live checklist. Every tool named here is free or has a usable free tier.",
  xpReward: 170,
  modules: [
    module(
      "mod_tls_stack",
      "Your charting stack",
      "Two platforms, alerts, and a mobile setup that stops you staring at charts all day.",
      [
        lesson(
          "lsn_tls_tradingview",
          "TradingView: setup and free-plan limits",
          "The one platform most traders should start with — and exactly what the free tier will not do.",
          12,
          `
## Why start here

[tradingview.com](https://www.tradingview.com) runs in a browser, works on any OS, has clean charts, and its free tier is enough for a beginner. It also has the best replay and alert tooling at the entry level.

## The 10-minute setup

1. Create a free account.
2. Chart EURUSD, timeframe 15m, then 4h. Add nothing else.
3. Save a layout called "working" with your three colours.
4. Add an **alert** at a level instead of watching: right-click the price → Add alert.
5. Learn the **measure tool** (shift-click-drag) — it shows bars, pips and percentage, which is how you check reward-to-risk.

## Free-tier limits worth knowing

- **Indicators:** 2 per chart on the free plan (3 with a trial). Enough.
- **Alerts:** 1 active alert on free, more with paid tiers. This is the real constraint — the Basic plan (paid) gives 20.
- **Bar replay:** available on free, which makes it the cheapest backtesting tool you have.
- **Multiple charts per layout:** limited on free.

## The DPX workflow

Use TradingView for analysis and alerting, and DPX for signals, journaling and review. You do not need a third platform.
`,
          { video: { id: "-sYfMUaE58c", title: "How To Use TradingView For Beginners", channel: "Craig Percoco" } }
        ),
        lesson(
          "lsn_tls_mt5",
          "MetaTrader 5: setup and templates",
          "The terminal your broker probably requires. Set it up once, correctly.",
          12,
          `
## What MT5 is for

Execution. Placing, modifying and closing orders on a broker account, with proper position sizing in lots. Almost every FX/CFD broker supports it, and it is free.

## Setup checklist

1. Download from your **broker's** site, not a random mirror.
2. Log in with the server name your broker gave you (this is the #1 confusion).
3. Right-click the Market Watch → Show All, then hide what you do not trade.
4. Set the chart template: one colour scheme, no indicators, bid/ask line visible.
5. Enable **one-click trading** only if you have a confirmation step; otherwise leave it off.
6. Set the default lot size to your calculated size — never the platform default of 1.00.
7. Save the profile, so a restart does not undo everything.

## The two features beginners ignore

- **Strategy Tester:** built-in backtesting on historical data, free.
- **Journal and history tabs:** your fills with slippage, exportable to CSV. That is your cost audit.

## Mobile

MT5 mobile is for **managing** positions, not for finding them. If you find yourself opening it to look for a setup, that is a discipline problem, not a platform problem.
`,
          { video: { id: "0qoGdWKEWaM", title: "How to Use MetaTrader 5: A Step-by-Step Guide for Beginners", channel: "RockStarrFX" } }
        ),
        lesson(
          "lsn_tls_alerts",
          "Alerts that respect your time",
          "Price alerts instead of screen-watching. The single biggest quality-of-life upgrade in trading.",
          9,
          `
## The principle

You do not need to watch the market. You need to be **told** when price reaches the level you already decided matters. Watching produces trades; alerts produce setups.

## Setting them up

- **TradingView:** right-click a price level → Add alert → choose "crossing" not "crossing up/down" unless you care about direction.
- **MT5:** Tools → Alerts → create a price alert, plus push notifications to the mobile app.
- **DPX:** the signal and market-intelligence notifications already fire on published setups, so you do not need to poll the app.

## The 3-alert rule

Per instrument, keep at most three active alerts: the zone you would buy, the zone you would sell, and the invalidation of your current position. More than three means you have not decided anything.

## Notification hygiene

- One channel only (app push, or email). Two channels means you will mute both.
- Sound off during your non-trading hours.
- Never let an alert become an entry without the checklist.

> **Practice:** Set exactly three alerts on your instrument now, then close the platform. When one fires, run the checklist before touching the order ticket.
`,
          { video: { id: "FCQCfIDPE84", title: "TradingView Tutorial for Beginners (Complete Walkthrough)", channel: "TC Trading" } }
        ),
        lesson(
          "lsn_tls_mobile",
          "Mobile setup for managing, not hunting",
          "What belongs on your phone and what deliberately does not.",
          8,
          `
## On the phone

- Broker app or MT5 mobile for **closing** and **modifying** positions.
- Push notifications for alerts and risk limits.
- The economic calendar, for a quick check before you act.

## Deliberately not on the phone

- Your full analysis workspace. Small screens hide structure and invite overtrading.
- Social feeds with other people's P&L. This is the fastest route to a revenge trade.
- Push notifications from signal groups during your non-trading hours.

## The emergency protocol

Write it down: if you get a margin alert while away from your desk, what is the one action? For most people it is "close the position at market, no analysis". Deciding this in advance prevents the freeze that turns a small loss into a large one.

> **Practice:** Remove every trading app from your phone except the broker terminal and the calendar. Notice within a week how much less you want to trade — that is the actual benefit.
`
        ),
      ]
    ),
    module(
      "mod_tls_calcs",
      "Calculators and data",
      "The four tools that turn a trade idea into numbers you can defend.",
      [
        lesson(
          "lsn_tls_position_calc",
          "The position size calculator",
          "One formula, one free tool, and the settings to get right.",
          10,
          `
## What it does

Takes account balance, risk %, entry, stop and instrument → returns lot size. Removes the arithmetic where most beginner accounts die.

## Free options

- [myfxbook.com/forex-calculators/position-size](https://www.myfxbook.com/forex-calculators/position-size)
- Broker-supplied calculators (MT5 has one built in via the order dialog)
- TradingView's built-in **Long/Short Position** tool, which draws the trade and shows risk/reward and position size directly on the chart

## The four inputs to get right

1. **Account currency** — not the instrument's quote currency.
2. **Risk in %** — of current equity, not of your deposit.
3. **Stop in price**, from structure, not in "pips I like".
4. **Contract size** — the default is 100,000 for FX; gold and indices differ.

## The habit that matters

Calculate the size **before** opening the ticket, then type it in. Sizing after entry is not sizing, it is negotiating with a position you already have.

> **Practice:** Run the calculator for three trades, then verify each with your broker's own tool. When all three agree, you can trust your workflow.
`,
          { video: { id: "IIiUE4pMfYI", title: "How I Calculate Position Size when Day Trading", channel: "Zac Hartley" } }
        ),
        lesson(
          "lsn_tls_pip_calc",
          "Pip value and margin calculators",
          "The two numbers people get wrong on USD-base pairs and gold.",
          9,
          `
## Pip value calculator

Needed for anything that is not "USD quoted". For USDJPY, USDCHF, USDCAD, and all crosses, pip value moves with the rate. Look it up rather than assuming $10.

## Margin calculator

Shows how much of your equity is locked by a position at a given leverage. Why it matters: margin used is not money at risk, but it *does* determine how much room you have before a margin call.

## The three checks before any leveraged position

1. **Free margin** after opening is at least 5× your risk per trade.
2. **Margin level** stays above 300% in a normal adverse move (brokers call margin at 50–100%).
3. **Liquidation price** is far beyond your stop. If it is not, size is wrong.

## Gold and indices

Contract sizes differ by broker (100 oz per lot for XAUUSD is standard, but check). One wrong assumption here turns a 1% risk into a 10% risk.

> **Practice:** Compute margin used, free margin and margin level for a 1% risk trade on EURUSD and on XAUUSD. Write both down before you place either.
`
        ),
        lesson(
          "lsn_tls_calendar",
          "The economic calendar",
          "The free tool that prevents most beginner losses, and how to read it in 30 seconds.",
          11,
          `
## The tool

[forexfactory.com/calendar](https://www.forexfactory.com/calendar) — free, colour-coded by impact, in your timezone. Alternatives: investing.com's calendar, myfxbook, or the DPX economic calendar inside the app.

## Reading it in 30 seconds

1. Set your timezone once.
2. Filter to **high impact** only.
3. Look for red events involving the currencies you trade, in your session window.
4. Note the times. Nothing else matters at this stage.

## The events that actually move price

- **US CPI and NFP** (12:30 UTC typically) — the biggest FX movers.
- **FOMC** (18:00/19:00 UTC) — the statement and the press conference are two separate events.
- **Central bank rate decisions** for the currency you trade.
- **GDP, PMI, unemployment** — secondary, still capable of 40-pip spikes.

## The rules

- No new positions 30 minutes before or 15 minutes after a red event.
- Existing positions: reduce size or accept the risk explicitly, with a wider stop.
- The **spread** doubles or triples at the release. Your stop is not protected by it.

> **Practice:** Check the calendar every morning for one week and mark which events moved your instrument. You will find 3–5 events per week explain most of the "random" spikes that stopped you out.
`,
          { video: { id: "yhCy4Rk3H2g", title: "How to use The Forex Factory Economic Calendar", channel: "ForexBoat" } }
        ),
        lesson(
          "lsn_tls_news_sentiment",
          "News, sentiment and positioning data",
          "The three free sources professionals check, and the one you should ignore.",
          10,
          `
## Use

- **[ForexLive](https://www.forexlive.com)** — fast, headline-level FX news with context. The best free source for "why did that just happen".
- **[CFTC Commitments of Traders](https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm)** — weekly positioning data. Useful for spotting crowded trades at extremes, useless for entries.
- **[CoinGecko](https://www.coingecko.com)** for crypto market structure, funding and volume; **TradingView's** economic and earnings calendars for cross-asset context.

## Ignore

Price predictions, "top 5 coins to buy", and any account showing a profit screenshot without a drawdown chart. None of it is information; all of it is marketing.

## How to use news without trading it

Read the headline feed **after** your session, not during. News explains moves; it does not generate entries. The one exception is a scheduled event you planned around in advance.

> **Practice:** For one week, read ForexLive once in the evening and note how many of that day's moves had a clear news cause. Most days, the answer is none — which is why technical structure works.
`
        ),
      ]
    ),
    module(
      "mod_tls_process",
      "Journal, backtest, go live",
      "The tools that turn screen time into skill: a journal, a backtester, a demo, and a checklist.",
      [
        lesson(
          "lsn_tls_journal",
          "Your journal template",
          "Six columns in a spreadsheet, or the built-in journal. Do not build a system; start logging.",
          11,
          `
## Minimum viable journal

A spreadsheet with: date, instrument, session, setup name, entry, stop, target, size, outcome in R, rule deviation (yes/no), screenshot link, one-line lesson.

That is it. Anything more elaborate will be abandoned by week three.

## Options

- **Google Sheets / Excel** — free, fast, fully yours.
- **Notion** — nicer screenshots and filtering, slower to enter.
- **DPX paper journal** — trades, notes and stats inside this platform, so your practice and your signals live in one place.
- **Myfxbook / broker statements** — for verifying actual fills and costs, not for reflection.

## The two metrics to review weekly

1. **Rule adherence %** — the leading indicator.
2. **Average R** — the lagging indicator.

## The screenshot habit

Take one **before** entry, every time. Three months from now it is the only honest record of what you saw. Memory will have rewritten it.

> **Practice:** Create the sheet now with those columns and log your next five trades — including demo trades. Five is enough to build the habit; zero is how journals die.
`,
          { video: { id: "joO-mER-DIs", title: "12 Trading Apps I Can't Trade Without", channel: "TheOneLanceB" } }
        ),
        lesson(
          "lsn_tls_backtest",
          "Backtesting tool walkthrough",
          "Bar replay, 50 trades, and the number that tells you whether the idea is real.",
          12,
          `
## The free backtester you already have

TradingView **Bar Replay** (free tier) lets you step through history candle by candle, hiding the future. That is a genuine backtest, if you are honest about it.

Steps: open your instrument → Bar Replay → pick a random historical date → hide the chart to the right → step forward, marking setups and recording the result in your journal.

## The rules of an honest backtest

1. **Random start dates**, at least five different periods. Otherwise you tested one market regime.
2. **50 trades minimum.** Fewer and you are reading noise.
3. **Record the same fields as your live journal**, including the ones you would have skipped.
4. **No peeking.** If you scroll right, you have contaminated the test.
5. **Include costs.** Spread and commission change a marginal edge into a losing one.

## The number you are looking for

Average R per trade and maximum losing streak. A strategy with +0.15R and a 9-loss streak is tradeable only at 0.5% risk. One with +0.4R and a 4-loss streak has room.

## MT5 Strategy Tester

For mechanical rules, MT5's tester is free and much faster. Same honesty requirements: realistic spread, real tick data where possible.

> **Practice:** Backtest 50 trades this week with bar replay. It is the single highest-return activity available to a beginner — it compresses a year of screen time into a few evenings.
`,
          { video: { id: "OwvElpGjLKI", title: "How to Backtest a Trading Strategy on TradingView", channel: "TradingLab" } }
        ),
        lesson(
          "lsn_tls_demo",
          "Demo account and paper trading",
          "Where to practise, what to practise, and the trap that makes demo useless.",
          10,
          `
## Two kinds of practice

- **Paper trading** (TradingView's paper account): fake money, real prices, zero execution realism.
- **Demo account** (broker): fake money, your broker's real spreads and execution. Closer to the truth.

Use demo for execution practice and paper for idea testing. Never confuse either with live.

## The trap

Trading demo with 5 lots because it "does not matter". It matters enormously: you are rehearsing the behaviour, not the outcome. Size demo exactly as you would size live, or you are practising a different sport.

## The practice plan

- 20 trades to learn the platform mechanics.
- 50 trades to test one setup, logged with screenshots.
- 20 trades following your plan exactly, no deviations.
- Then, and only then, a small live account at a quarter of the size.

## What demo cannot teach

Consequence. That is why the switch to live should be small enough that a loss stings but does not change your life.

> **Practice:** Open a demo today and place one trade at your intended live size, with the stop set before entry. Then close the platform. The size is the point, not the trade.
`,
          { video: { id: "_o-e4SqaieQ", title: "TradingView Paper Trading Tutorial For Beginners", channel: "Ryan Scribner" } }
        ),
        lesson(
          "lsn_tls_first_live",
          "The go-live checklist",
          "Twelve items. All must be true before real money is at risk.",
          12,
          `
## The twelve

1. 50+ logged demo trades with screenshots.
2. Positive expectancy over those trades, measured in R.
3. A written plan with entry, stop, target, session and no-trade conditions.
4. Position size calculated by formula, not by feel.
5. Daily and weekly loss limits written down and enforced.
6. 20 consecutive rule-following trades.
7. Live capital you can lose entirely without changing your life.
8. A verified withdrawal completed from the live account.
9. A journal ready for live trades, with the same fields.
10. Spread and cost checked on your live account (they often differ from demo).
11. A person who knows your rules and will ask you about them.
12. The first month's size fixed at a quarter of your demo size.

## The first 30 days

Trade small, trade rarely, log everything. You are not trying to make money in month one; you are trying to prove you can execute under pressure. The money is a by-product of a process that survives contact with adrenaline.

> **Practice:** Score yourself honestly against the twelve. Most beginners score 4–6. That number is not a judgement, it is a schedule — each missing item is a week of work, and the list is the roadmap.
`,
          { video: { id: "iEygfkfKhtg", title: "Ultimate Demo Account Guide: Learn Trading Strategy Risk-Free", channel: "The Moving Average" } }
        ),
      ]
    ),
  ],
};
