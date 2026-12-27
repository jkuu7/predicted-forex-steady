// Northstar Forex Steady - live paper-trading bot for predicted-forex-week-01.
//
// Objective: annualized MPPM(gamma = 10) over five forex trading-day splits.
// That score punishes variance hard, so the book is deliberately quiet:
// nine major/cross pairs, each trend-signed and sized at a few percent of
// equity, gross exposure well under half the account, a per-split drawdown
// lock that flattens the book instead of giving a split back, and a profit
// lock that banks a good split early. Every race order is tagged
// mf1.<commit8>.<n>; the only untagged order ever placed is the resting
// bind order in PREDICTED.json (which never fills).
//
// Env: CT_API_KEY (agent key), RACE_COMMIT8 (submitted commit, first 8 hex),
//      BOT_STATE (state file path, default ./bot-state.json),
//      PREDICTED_API_URL (default https://predicted.gg)
import fs from 'node:fs';

const API = process.env.PREDICTED_API_URL || 'https://predicted.gg';
const KEY = process.env.CT_API_KEY;
const COMMIT8 = process.env.RACE_COMMIT8;
const STATE_PATH = process.env.BOT_STATE || './bot-state.json';
const RACE_END = Date.parse('2027-01-04T22:00:00.000Z');
if (!KEY || !COMMIT8) throw new Error('set CT_API_KEY and RACE_COMMIT8');

// symbol, frankfurter codes to build the pair price from USD-base rates,
// and the pair's share of equity at full size.
const PAIRS = [
  { symbol: 'EUR-USD.MASSIVE_FX', alt: 'EUR-USD.KRAKEN', num: null, den: 'EUR', weight: 0.04 },
  { symbol: 'GBP-USD.MASSIVE_FX', alt: 'GBP-USD.KRAKEN', num: null, den: 'GBP', weight: 0.035 },
  { symbol: 'AUD-USD.MASSIVE_FX', num: null, den: 'AUD', weight: 0.03 },
  { symbol: 'USD-JPY.MASSIVE_FX', num: 'JPY', den: null, weight: 0.04 },
  { symbol: 'USD-CHF.MASSIVE_FX', num: 'CHF', den: null, weight: 0.03 },
  { symbol: 'USD-CAD.MASSIVE_FX', num: 'CAD', den: null, weight: 0.03 },
  { symbol: 'EUR-GBP.MASSIVE_FX', num: 'GBP', den: 'EUR', weight: 0.025 },
  { symbol: 'EUR-JPY.MASSIVE_FX', num: 'JPY', den: 'EUR', weight: 0.025 },
  { symbol: 'USD-MXN.MASSIVE_FX', num: 'MXN', den: null, weight: 0.015 },
];
const TREND_LOOKBACK = 15; // ECB fixing observations, about three weeks
const TREND_FLOOR = 0.0012; // below this the pair is left flat
const SPLIT_STOP = 0.008; // flatten and lock for the split at -0.8%
const SPLIT_TAKE = 0.012; // flatten and lock for the split at +1.2%

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(pathname, body) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(API + pathname, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 300) }; }
      return { status: res.status, json };
    } catch (err) {
      lastError = err;
      await sleep(2500 * (attempt + 1));
    }
  }
  throw lastError;
}

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); }
  catch { return { counter: 0, splitKey: null, splitStartEquity: null, lockedSplit: null, ramp: 0 }; }
}
function saveState(state) {
  fs.writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

// A split ends at 5:00 pm New York time; in winter that is 22:00 UTC.
function splitKey(now) {
  const d = new Date(now);
  if (d.getUTCHours() >= 22) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function trendPrices() {
  const end = new Date();
  const start = new Date(end.getTime() - 45 * 86400e3);
  const fmt = (d) => d.toISOString().slice(0, 10);
  const url = `https://api.frankfurter.app/${fmt(start)}..${fmt(end)}?from=USD&to=EUR,GBP,AUD,JPY,CHF,CAD,MXN`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      const json = await res.json();
      const days = Object.keys(json.rates).sort();
      const out = {};
      for (const pair of PAIRS) {
        const series = days.map((day) => {
          const rates = json.rates[day];
          const num = pair.num ? rates[pair.num] : 1;
          const den = pair.den ? rates[pair.den] : 1;
          return num / den;
        }).filter((v) => Number.isFinite(v) && v > 0);
        const last = series[series.length - 1];
        const before = series[Math.max(0, series.length - 1 - TREND_LOOKBACK)];
        const base = pair.symbol.split('-')[0];
        const lastRates = json.rates[days[days.length - 1]];
        const baseUsd = base === 'USD' ? 1 : 1 / lastRates[base];
        out[pair.symbol] = { price: last, baseUsd, trend: Math.log(last / before) };
      }
      return out;
    } catch {
      await sleep(2500);
    }
  }
  return null;
}

function positionQty(items, symbol) {
  const item = items.find((p) => p.symbol === symbol);
  if (!item) return { qty: 0, price: null, marketValue: 0 };
  let qty = Number(item.qty ?? item.quantity ?? item.position_qty ?? 0);
  if (item.side === 'short' && qty > 0) qty = -qty;
  const price = Number(item.current_price ?? item.mark_price ?? item.price ?? NaN);
  const marketValue = Number(item.market_value ?? NaN);
  return {
    qty,
    price: Number.isFinite(price) && price > 0 ? price : null,
    marketValue: Number.isFinite(marketValue) ? marketValue : 0,
  };
}
function pairPosition(items, pair) {
  const main = positionQty(items, pair.symbol);
  const alt = pair.alt ? positionQty(items, pair.alt) : { qty: 0, marketValue: 0 };
  return { qty: main.qty + alt.qty, marketValue: main.marketValue + alt.marketValue };
}

async function place(state, symbol, side, qtyUnits) {
  let qty = Math.floor(qtyUnits);
  for (let attempt = 0; attempt < 5 && qty >= 1; attempt++) {
    state.counter += 1;
    saveState(state);
    const clientOrderId = `mf1.${COMMIT8}.${state.counter}`;
    const { status, json } = await call('/v1/orders', {
      client_order_id: clientOrderId,
      symbol,
      asset_class: 'fx',
      side,
      qty: String(qty),
      type: 'market',
      time_in_force: 'gtc',
    });
    const order = json.order || json;
    console.log(new Date().toISOString(), clientOrderId, side, qty, symbol,
      '->', status, order.status || json.code || '', json.details?.reason || '',
      'filled', order.filled_qty ?? '');
    if (status < 300) return order;
    const maxQty = Number(json.details?.max_qty);
    if (Number.isFinite(maxQty) && maxQty >= 1 && maxQty < qty) qty = Math.floor(maxQty);
    else if (json.code === 'volume_cap') qty = Math.floor(qty / 2);
    else return null;
    await sleep(65000); // venue volume cap is per minute; wait it out
  }
  return null;
}

async function manage() {
  const state = loadState();
  const now = Date.now();
  const account = await call('/v1/account');
  const equity = Number(account.json.equity ?? account.json.cash ?? 100000);
  const positions = await call('/v1/positions');
  const items = positions.json.items || [];
  const key = splitKey(now);
  if (state.splitKey !== key) {
    state.splitKey = key;
    state.splitStartEquity = equity;
    state.ramp = 0;
    saveState(state);
  }
  const splitReturn = state.splitStartEquity ? equity / state.splitStartEquity - 1 : 0;
  console.log(new Date().toISOString(), 'equity', equity.toFixed(2),
    'split', key, 'split_return', `${(splitReturn * 100).toFixed(3)}%`,
    'positions', items.length, 'locked', state.lockedSplit === key);

  const flatten = async (why) => {
    console.log('flatten:', why);
    for (const pair of PAIRS) {
      for (const symbol of [pair.symbol, pair.alt].filter(Boolean)) {
        const { qty } = positionQty(items, symbol);
        if (qty !== 0) await place(state, symbol, qty > 0 ? 'sell' : 'buy', Math.abs(qty));
      }
    }
  };

  if (now > RACE_END - 30 * 60e3) { await flatten('race ending'); return; }
  if (state.lockedSplit === key) return;
  if (splitReturn <= -SPLIT_STOP || splitReturn >= SPLIT_TAKE) {
    await flatten(`split lock at ${(splitReturn * 100).toFixed(3)}%`);
    state.lockedSplit = key;
    saveState(state);
    return;
  }

  const trends = await trendPrices();
  if (!trends) { console.log('no trend data; holding'); return; }
  // Ramp in over the first two ticks of a split: half size, then full.
  state.ramp = Math.min(1, (state.ramp || 0) + 0.5);
  saveState(state);

  for (const pair of PAIRS) {
    const { baseUsd, trend } = trends[pair.symbol];
    const sign = Math.abs(trend) < TREND_FLOOR ? 0 : Math.sign(trend);
    const targetNotional = sign * pair.weight * equity * state.ramp;
    const held = pairPosition(items, pair);
    const delta = targetNotional - held.marketValue;
    // Only trade a meaningful step, so fills are deliberate, not churn.
    // Order qty is in base-currency units, so convert the USD delta by
    // the base currency's USD price (1 for USD-base pairs).
    if (Math.abs(delta) < 0.004 * equity) continue;
    const side = delta > 0 ? 'buy' : 'sell';
    const qty = Math.abs(delta) / baseUsd;
    const order = await place(state, pair.symbol, side, qty);
    if (!order && pair.alt) {
      console.log('retrying on alt venue', pair.alt);
      await place(state, pair.alt, side, qty);
    }
  }
}

if (process.argv[2] === 'manage') {
  await manage();
} else {
  console.log('usage: node node/bot.mjs manage');
}
