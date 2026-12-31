import { lesson, module, type CatalogCourse } from "./types.js";

export const instrumentsCourse: CatalogCourse = {
  id: "crs_instruments",
  slug: "crypto-and-forex-essentials",
  title: "Crypto and Forex Essentials",
  category: "Crypto & Forex",
  level: "Beginner",
  accessTier: "free",
  description:
    "The mechanics that differ between the two markets you are most likely to trade: how FX pairs and lots work, why swap exists, how crypto exchanges and custody actually work, and why perpetual funding quietly changes your risk.",
  xpReward: 160,
  modules: [
    module(
      "mod_ins_forex",
      "Forex mechanics",
      "Pairs, lots, swap and broker models — the parts of FX that are not obvious.",
      [
        lesson(
          "lsn_ins_fx_pairs",
          "Majors, minors, crosses, exotics",
          "What the pair notation means, and why beginners should stay in three of them.",
          10,
          `
## Reading a pair

**EUR/USD = 1.0850** means 1 euro buys 1.0850 US dollars. The first currency is the **base** (what you are buying or selling), the second is the **quote** (what you pay or receive in).

- Buy EURUSD = long euro, short dollar.
- The dollar is on the other side of about 88% of all FX trades, which is why the DXY index moves so many charts at once.

## The four groups

- **Majors:** EURUSD, GBPUSD, USDJPY, USDCHF, AUDUSD, USDCAD, NZDUSD. Tightest spreads, deepest liquidity.
- **Minors / crosses:** EURGBP, GBPJPY, EURJPY. No USD. Spreads wider, trends cleaner.
- **Exotics:** USDTRY, USDZAR, USDMXN. Large spreads, gap risk, political risk. Not for learning.
- **Metals:** XAUUSD (gold) behaves like a currency with a much higher ATR.

## Correlations that will bite you

Long EURUSD + long GBPUSD = one short-dollar bet. Long XAUUSD + long AUDUSD is close to the same thing (both risk-on). Count correlated positions as one risk unit.

> **Practice:** Write the six majors from memory, then check which ones share the dollar on the same side. Those are the pairs you cannot hold at the same time without doubling your risk.
`
        ),
        lesson(
          "lsn_ins_fx_lots",
          "Lots, micro lots and pip value",
          "The unit system, and the two instruments where it stops being intuitive.",
          11,
          `
## The unit system

1 standard lot = 100,000 units of base currency. Mini = 10,000. Micro = 1,000. Most brokers allow 0.01 lot steps.

## Pip value, quickly

- **Quote currency USD** (EURUSD, GBPUSD, AUDUSD): $10 per pip per standard lot, always.
- **Base currency USD** (USDJPY, USDCHF, USDCAD): pip value moves with the pair. USDJPY at 150 → about $6.67 per pip.
- **Crosses** (GBPJPY, EURGBP): pip value depends on the quote currency's USD rate.
- **Gold (XAUUSD):** 1 lot = 100 oz; a 0.01 move = $1 per lot.

## Why this matters practically

Two traders risking 1% with 20-pip stops will use different lot sizes on EURUSD and GBPJPY. One who assumes $10/pip everywhere will be risking 50% more than they think on USDJPY.

> **Practice:** Build your own pip-value table for EURUSD, GBPUSD, USDJPY, XAUUSD and one cross. Then size one practice trade on each and confirm with the broker's calculator.
`,
          { video: { id: "hTRF3Ff2YB0", title: "Guide to Mastering Forex Leverage, Pips and Lot Size", channel: "Blue Edge Financial" } }
        ),
        lesson(
          "lsn_ins_fx_swap",
          "Swap, rollover and carry",
          "The overnight interest that pays or charges you for holding a position, and the Wednesday triple.",
          9,
          `
## What swap is

FX positions are financed. Holding a long in a low-yield currency against a high-yield currency means you are effectively borrowing the low-yielder and holding the high-yielder — so you **receive** interest. The reverse costs you.

## The three details

1. **Triple swap on Wednesday.** The weekend's settlement rolls into Wednesday's value date, so most brokers charge/receive three days of swap then.
2. **Brokers add a markup.** The swap you receive is usually a bit less than the interbank rate, and the swap you pay a bit more.
3. **Swap is not small for carry trades.** On exotics, negative swap can exceed your expected profit within days.

## Who should care

- **Scalpers:** almost never — positions close within hours.
- **Swing traders:** it is part of the cost, monthly.
- **Carry traders:** it is the whole strategy, and it is a macro bet, not a technical one.

## Check it before you hold

Your broker publishes swap rates per instrument, in points or in account currency per lot. Look them up once for the instruments you swing trade, then treat them as a real cost line, like commission.

> **Practice:** Find the swap for a long EURUSD and a long USDTRY at your broker. Compute the monthly cost of each on 0.5 lots. One answer will surprise you.
`
        ),
        lesson(
          "lsn_ins_fx_broker_model",
          "ECN vs market maker, A-book vs B-book",
          "How your broker makes money, and what that means for your fills and your stops.",
          11,
          `
## The two models

**Market maker (dealing desk):** the broker quotes its own prices and takes the other side. Its revenue is your spread and your losses. Legal, regulated, common.

**ECN / STP:** your order is passed to liquidity providers. Revenue is commission. The broker does not care whether you win.

## The hybrid reality

Most brokers run both books. Profitable traders (identified by statistics) get routed to A-book; the rest stay on B-book. This is why some traders report "my broker is hunting my stops" and others never see it.

## What actually changes for you

- **Spread and commission structure.** Compare total cost per round trip, not the headline.
- **Slippage profile.** B-book fills can be better in calm conditions and catastrophic in fast ones.
- **Stop-hunting perception.** A B-book broker has an incentive to trade against clustered stops; an ECN broker collects the flow instead.

## How to choose

Regulation first, then total cost, then execution quality measured on your own fills (log slippage for a month). Never choose on the basis of a bonus offer.

> **Practice:** Record the slippage on your last 20 market orders, positive and negative. If the average is against you by more than 0.5 pips, you have a measurable problem to take to your broker — or a reason to leave.
`
        ),
      ]
    ),
    module(
      "mod_ins_crypto",
      "Crypto mechanics",
      "Custody, exchanges, perpetuals and the volatility that makes crypto sizing different.",
      [
        lesson(
          "lsn_ins_cx_basics",
          "What crypto actually is",
          "A settlement layer, an asset, and a market that never closes. What matters for trading, not for ideology.",
          10,
          `
## The trading-relevant version

- **Bitcoin** is a scarce digital asset settled on a public ledger. **Ethereum** adds programmability. Everything else is a variation on those two ideas with different trade-offs.
- **No central bank, no session close, no circuit breakers.** Prices move 24/7, including weekends, which changes both opportunity and risk.
- **Volatility is 3–10× major FX.** A 5% day is ordinary. Your FX sizing will destroy a crypto account.

## What that means practically

1. **Size down**, not up. ATR-relative sizing is not optional.
2. **Weekend gaps do not exist**, but liquidity thins and wicks can be violent.
3. **Exchange risk is real.** Your position is only as safe as the venue holding it.

## The beginner mistake

Treating a small-cap token like a currency. Liquidity is thin, spreads are enormous, and the order book can be pulled in seconds. Restrict yourself to BTC and ETH until you are consistently profitable on them.

> **Practice:** Compare the 15m ATR of BTCUSDT with EURUSD as a percentage of price. Then compute the position size that gives the same dollar risk on both. The crypto size will be a fraction of the FX size — that is the lesson.
`,
          { video: { id: "Zoz9gvhLgpM", title: "What is Cryptocurrency and How Does it Work?", channel: "Explains 101" } }
        ),
        lesson(
          "lsn_ins_cx_exchange",
          "Exchanges, custody and withdrawal risk",
          "Where your coins actually are, and the four checks that prevent a total loss.",
          12,
          `
## Three kinds of custody

1. **Centralised exchange (CEX)** — Binance, Coinbase, Kraken. Convenient, fast, and you do not control the keys. Counterparty risk is real (see: FTX).
2. **Self-custody wallet** — hardware or software. You control the keys. You also control the risk of losing them.
3. **Regulated broker / CFD** — you never own the coin; you trade the price. Different tax treatment in most jurisdictions.

## The four checks before depositing

1. **Regulation and jurisdiction** of the entity you are onboarding with.
2. **Withdrawal test:** deposit a small amount, withdraw it in week one. Before the real money arrives.
3. **Two-factor authentication** with an app, not SMS.
4. **Withdrawal allowlists** enabled, with a delay for new addresses.

## The rule professionals follow

Keep trading capital on the exchange, and savings elsewhere. Never treat an exchange balance as a bank account, and never as savings.

> **Practice:** If you already hold crypto on an exchange, do the withdrawal test this week with a small amount. The discomfort you feel is the risk you have been carrying.
`
        ),
        lesson(
          "lsn_ins_cx_perps",
          "Spot vs perpetual futures, and funding",
          "Leverage without expiry, paid for every eight hours. The mechanics that surprise FX traders.",
          11,
          `
## Spot vs perpetual

- **Spot:** you buy the asset. No leverage (or limited), no funding, no liquidation price.
- **Perpetual future ("perp"):** a leveraged derivative with no expiry, kept anchored to spot by **funding payments** between longs and shorts.

## Funding, precisely

Every 8 hours (varies by venue), longs pay shorts or vice versa, based on how far the perp price is from spot.

- Positive funding (perp above spot, crowded longs) → longs pay. Holding a long costs you while you wait.
- Funding can be 0.01% or 0.3% per interval — at 0.3%, that is ~2.7% per day.

## Why this matters for a plan

A swing long with a 3-day horizon on a crowded pair can bleed 5% in funding alone before the trade resolves. That changes the expected value, so it belongs in your plan, not in a footnote.

## Liquidation is not the same as your stop

Liquidation is the exchange closing you because margin ran out. Your stop should always be hit **before** liquidation — if not, your sizing is wrong. Check the liquidation price on every leveraged position.

> **Practice:** Open a perp position on a demo account, then calculate funding on it for 24 hours at the current rate. Compare that cost to your intended target. If funding exceeds 10% of the target, the trade is not worth holding.
`
        ),
        lesson(
          "lsn_ins_cx_volatility",
          "Crypto volatility and sizing down",
          "ATR-based sizing, and why a 1% risk rule on FX becomes 5% on BTC if you keep the same lot habit.",
          10,
          `
## The arithmetic

EURUSD daily ATR: about 0.6% of price. BTC daily ATR: about 2.5–4%. Same dollar risk therefore requires a position roughly 5× smaller, relative to account size, than the FX equivalent.

## The method

1. Measure ATR on your entry timeframe.
2. Set the stop at structure plus 0.3 × ATR buffer.
3. Size so that stop distance × size = 1% of account.
4. Sanity check the liquidation price is far beyond the stop.

## The three crypto-specific risks to size for

- **Wick risk.** Thin books can sweep 3% in seconds. Stops inside obvious clusters get taken.
- **Funding cost** on held positions.
- **Weekend liquidity.** The same 1% move takes half the volume to happen at 03:00 UTC Sunday.

## Win rate reality

Higher volatility means wider stops and larger targets. If you keep FX-sized targets on crypto, you are trading a coin flip with extra spread.

> **Practice:** Size the same 1% risk trade on EURUSD and BTCUSDT using ATR-based stops. Record both lot sizes. Then decide if you still want to scalp both with the same rules.
`
        ),
      ]
    ),
  ],
};
