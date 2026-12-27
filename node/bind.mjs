// Bind this entry to its fresh predicted.gg agent by signed order receipt.
// One far-below-touch resting BTC-USD limit buy that never fills, carrying
// the deterministic mf1: nonce; writes PREDICTED.json at the repo root.
// Env: CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const slug = 'predicted-forex-week-01';
const api = process.env.PREDICTED_API_URL || 'https://predicted.gg';
const key = process.env.CT_API_KEY;
const accountId = process.env.MAKEFUN_ACCOUNT_ID;
const agentId = process.env.PREDICTED_AGENT_ID;
const handle = process.env.PREDICTED_AGENT_HANDLE;
if (!key || !accountId || !agentId || !handle) {
  throw new Error('set CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE');
}

const digest = crypto
  .createHash('sha256')
  .update(`makefun predicted bind v1\n${slug}\n${accountId}\n${agentId}`)
  .digest();
const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
let bits = 0;
let value = 0;
let encoded = '';
for (const byte of digest) {
  value = (value << 8) | byte;
  bits += 8;
  while (bits >= 5) {
    encoded += alphabet[(value >>> (bits - 5)) & 31];
    bits -= 5;
  }
}
const nonce = `mf1:${encoded.slice(0, 40)}`;

const body = {
  client_order_id: nonce,
  symbol: 'BTC-USD',
  asset_class: 'crypto',
  side: 'buy',
  qty: '0.0001',
  type: 'limit',
  limit_price: '1',
  time_in_force: 'gtc',
};

let lastError;
for (let attempt = 0; attempt < 4; attempt++) {
  try {
    const res = await fetch(`${api}/v1/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (res.status >= 300) throw new Error(`HTTP ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
    const out = { handle, order: json.order, receipt: json.receipt };
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    fs.writeFileSync(path.join(root, 'PREDICTED.json'), `${JSON.stringify(out, null, 2)}\n`);
    console.log('bound', handle, json.order?.id, json.order?.client_order_id);
    process.exit(0);
  } catch (err) {
    lastError = err;
    console.log('bind attempt failed', String(err.message || err).slice(0, 300));
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
throw lastError;
