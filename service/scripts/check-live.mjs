import assert from 'node:assert/strict';
import { quoteSchema } from '../dist/src/contract.js';

const [base, termHours = '4', reference = 'SKR'] = process.argv.slice(2);
if (!base || !['4', '24'].includes(termHours) || !['SKR', 'USDC'].includes(reference))
  throw new Error('Usage: node scripts/check-live.mjs BASE_URL [4|24] [SKR|USDC]');
const url = new URL('/v1/quote', base);
if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')))
  throw new Error('Supply a trusted HTTPS or loopback HTTP Worker URL');
url.search = new URLSearchParams({ deskId: 'desk1', assetId: 'PB-07', termHours, reference }).toString();
const response = await fetch(url, { signal: AbortSignal.timeout(35_000), redirect: 'error' });
if (response.status !== 200) throw new Error(`Live quote verification unavailable (HTTP ${response.status})`);
const quote = quoteSchema.parse(await response.json());
const now = Date.now();
assert.equal(quote.mode, 'live_reference_devnet');
assert.equal(quote.deskId, 'desk1');
assert.equal(quote.assetId, 'PB-07');
assert.equal(String(quote.termHours), termHours);
assert.equal(quote.reference, reference);
assert.match(quote.source, /CoinGecko/);
assert.ok(Date.parse(quote.marketAt) <= now && now - Date.parse(quote.marketAt) <= 120_000);
assert.ok(Date.parse(quote.expiresAt) > now);
console.log(JSON.stringify({ checkedAt: new Date(now).toISOString(), reference, termHours, result: quote.reason,
  eligible: quote.eligible, mode: quote.mode, marketAt: quote.marketAt, expiresAt: quote.expiresAt, policyVersion: quote.policyVersion }));
