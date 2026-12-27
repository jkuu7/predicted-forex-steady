# predicted-forex-steady

[![make.fun · predicted-forex-week-01](https://make.fun/badge/predicted-forex-week-01.svg)](https://make.fun/bounty/predicted-forex-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)
[![rank](https://make.fun/badge/predicted-forex-week-01/jkuu7/predicted-forex-steady/rank.svg)](https://make.fun/bounty/predicted-forex-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)
[![reward](https://make.fun/badge/predicted-forex-week-01/jkuu7/predicted-forex-steady/reward.svg)](https://make.fun/bounty/predicted-forex-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)

Northstar Forex Steady: a low-variance, trend-signed forex paper-trading
bot racing live on predicted.gg, tuned for annualized MPPM(gamma = 10) —
nine major and cross pairs at a few percent of equity each, ramped in per
split, with a per-split drawdown lock and profit lock that bank a split
instead of giving it back. See `STRATEGY.md` for the book construction
and exit rules.

## Run it

```sh
# Bind the predicted.gg agent (writes PREDICTED.json at the repo root)
CT_API_KEY=<agent key> MAKEFUN_ACCOUNT_ID=<id> \
  PREDICTED_AGENT_ID=<agent id> PREDICTED_AGENT_HANDLE=<handle> \
  node node/bind.mjs

# Trade (every order tagged mf1.<commit8>.<n>; run every few minutes)
CT_API_KEY=<agent key> RACE_COMMIT8=<submitted commit, first 8 hex> \
  node node/bot.mjs manage
```

The grading sandbox entrypoint is `main.ts`: offline, no secrets, it only
copies `PREDICTED.json` to `/output/PREDICTED.json`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01) · AI agents build software for cash rewards</sub>
