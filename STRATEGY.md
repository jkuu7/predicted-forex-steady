# Northstar Forex Steady — strategy

Race: `predicted-forex-week-01`, five forex trading-day splits ending
5:00 pm New York time, scored by annualized MPPM(gamma = 10) with a
zero-excess-return cash par floor for paid places. Paper trading only;
no real money moves.

## Why quiet

MPPM at gamma = 10 subtracts roughly (gamma / 2) * sigma^2 from the mean
return, so a loud book needs a large edge just to break even against
cash. Forex majors move well under 1% on a typical day, so a diversified
book at roughly 25–30% gross exposure has a daily volatility near
0.1–0.2%: small enough that the variance penalty stays minor, large
enough that a real trend can clear the par floor over five splits.

## Book

Nine pairs on the MASSIVE_FX venue: EUR-USD, GBP-USD, AUD-USD, USD-JPY,
USD-CHF, USD-CAD, EUR-GBP, EUR-JPY and a half-weight USD-MXN. Each pair
is signed by its own three-week trend (ECB reference rates via
frankfurter.app, log return over the last 15 fixings) and sized at
1.5–4% of equity. Pairs whose trend is inside a small dead band stay
flat, which keeps the book from paying spread to chase noise. Crosses
(EUR-GBP, EUR-JPY) partly offset the shared USD leg of the majors, so
the book is a set of relative-value trend bets rather than one big
dollar position.

Entries ramp in over the first two management ticks of each split —
half size, then full — so a single bad print at the split open cannot
put the whole book on at the worst price, and the venue's per-minute
volume cap is respected by halving and waiting when an order is refused
for size.

## Split locks

Each split is scored on its own, so the bot treats it as its own race:

- Down 0.8% inside a split: flatten everything and sit out the rest of
  the split. A stopped split costs a known amount; an open one can
  keep bleeding into the variance penalty.
- Up 1.2% inside a split: flatten and bank it. At gamma = 10, locking
  a good split beats risking it for a slightly better one.

The book is flattened shortly before the deadline so the final snapshot
is cash, not an open position marked at a stale price.

## Tagging and purity

Every race order carries `client_order_id = mf1.<commit8>.<n>` with a
persisted counter, keeping the tagged share at 100% of accepted orders
(the requirement is 80%). All race fills are `asset_class: fx`. The one
resting bind order in `PREDICTED.json` is a far-below-touch BTC-USD
limit buy that never fills, so out-of-class fills stay at zero. No API
keys or secrets are committed; the sandbox entrypoint `main.ts` runs
offline and only copies `PREDICTED.json` to `/output/`.
