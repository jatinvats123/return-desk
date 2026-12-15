import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { comparisonSchema, quoteSchema } from '../../service/dist/src/contract.js';

const [origin, option, extra] = process.argv.slice(2);
const base = new URL(origin ?? 'about:blank');
assert.ok(!extra && (!option || option === '--loopback') && base.pathname === '/' && !base.username && !base.password
  && !base.search && !base.hash && (option ? base.origin === 'http://127.0.0.1:8789' : base.protocol === 'https:'),
'Usage: node probe.mjs HTTPS_ORIGIN, or node probe.mjs http://127.0.0.1:8789 --loopback');

const load = file => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const older = load('verified-return.json').loan;
const { config, loan: later } = load('prepared-loan.json');
assert.notEqual(older.loanId, later.loanId);
assert.equal(older.borrower, later.borrower);
assert.equal(older.assetId, later.assetId);
const item = { deskId: config.deskId, assetId: older.assetId };
const path = (name, params) => `/v1/${name}?${new URLSearchParams({ ...item, ...params })}`;
const knownErrors = new Set(['INVALID_INPUT', 'RATE_LIMITED', 'SERVICE_UNAVAILABLE', 'UNSUPPORTED_ASSET',
  'STALE_DATA', 'MISSING_HISTORY', 'STALE_RPC', 'CHAIN_INVALID']);

function time(value) {
  assert.equal(typeof value, 'string');
  const timestamp = Date.parse(value);
  assert.ok(Number.isFinite(timestamp));
  assert.equal(new Date(timestamp).toISOString(), value);
  return timestamp;
}

function quote(body, termHours, reference) {
  const q = quoteSchema.parse(body);
  assert.equal(q.mode, 'live_reference_devnet');
  assert.equal(q.deskId, item.deskId);
  assert.equal(q.assetId, item.assetId);
  assert.equal(q.reference, reference);
  assert.equal(q.termHours, termHours);
  assert.equal(q.graceHours, 2);
  assert.equal(q.resolutionHours, 2);
  assert.equal(q.policyVersion, 'pilot-risk-v1');
  assert.equal(q.minAcceptedEndUsd, '36.000000');
  assert.equal(q.replacementUsd, '40.000000');
  assert.match(q.source, /CoinGecko/);
  if (reference === 'SKR') assert.match(q.source, /Jupiter/);
  else assert.equal(q.principalRaw, '42000000');
  const observed = time(q.marketAt), expires = time(q.expiresAt), now = Date.now();
  assert.ok(now - 120_000 <= observed && observed <= now);
  assert.ok(now < expires && expires <= Math.min(observed + 120_000, now + 60_000));
  return q;
}

function compare(body) {
  const pair = comparisonSchema.parse(body);
  quote(pair.short, 4, 'SKR');
  quote(pair.overnight, 24, 'SKR');
  return pair;
}

function receipt(body, expected) {
  assert.deepEqual(Object.keys(body).sort(), ['commitment', 'loan', 'observedAt', 'slot']);
  assert.equal(body.commitment, 'finalized');
  assert.ok(Number.isSafeInteger(body.slot) && body.slot > 0);
  const observed = time(body.observedAt), now = Date.now();
  assert.ok(now - 90_000 <= observed && observed <= now);
  assert.ok(body.loan);
  assert.equal(body.loan.programId, config.programId);
  assert.equal(body.loan.worker, config.worker);
  assert.ok(Object.values(config.mints).includes(body.loan.mint));
  assert.ok(time(body.loan.fundedAt) < time(body.loan.quoteExpiresAt));
  assert.equal(time(body.loan.dueAt) - time(body.loan.fundedAt), body.loan.termHours * 3_600_000);
  assert.ok(time(body.loan.fundedAt) <= observed);
  if (expected === older) assert.deepEqual(body.loan, expected);
  else {
    assert.ok(['ACTIVE', 'RETURNED'].includes(body.loan.status));
    assert.deepEqual({ ...body.loan, status: expected.status, returnedAt: expected.returnedAt }, expected);
  }
  if (body.loan.status === 'ACTIVE') assert.equal(body.loan.returnedAt, null);
  else assert.ok(time(body.loan.returnedAt) >= time(body.loan.fundedAt) && time(body.loan.returnedAt) <= observed + 5_000);
  return { status: body.loan.status, commitment: body.commitment, slot: body.slot, observedAt: body.observedAt,
    dueAt: body.loan.dueAt, principalRaw: body.loan.principalRaw };
}

async function readJson(response) {
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(Buffer.concat(chunks).toString('utf8'));
      bytes += value.length;
      assert.ok(bytes <= 16_384);
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
}

async function check(name, pathname, budget, validate) {
  const start = performance.now();
  let response, body;
  const report = result => console.log(JSON.stringify({ at: new Date().toISOString(), transport: option ? 'loopback' : 'https',
    check: name, status: response?.status ?? null, milliseconds: Math.round(performance.now() - start), ...result }));
  try {
    response = await fetch(new URL(pathname, base), { signal: AbortSignal.timeout(budget), redirect: 'manual',
      headers: { accept: 'application/json' }, cache: 'no-store' });
    body = await readJson(response);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    report({ response: validate(body) });
  } catch (error) {
    report({ failure: knownErrors.has(body?.error?.code) ? body.error.code : error.name });
    process.exitCode = 1;
  }
}

await check('health', '/health', 5_000, body => {
  assert.deepEqual(body, { ok: true, service: 'return-desk-service', mode: 'live_reference_devnet', signingEnabled: false });
  return body;
});
const comparePath = path('compare', { reference: 'SKR' });
await check('compare-first', comparePath, 20_000, compare);
await check('compare-repeat', comparePath, 20_000, compare);
// Keep the immediate repeat for a warm comparison. Space independent checks to
// avoid the public devnet RPC burst limit seen in the unpaced loopback run.
const rpcSpacingMs = 11_000;
for (const [hours, reference] of [[4, 'SKR'], [24, 'SKR'], [4, 'USDC']]) {
  await pause(rpcSpacingMs);
  await check(`quote-${reference}-${hours}h`, path('quote', { termHours: hours, reference }), 35_000,
    body => quote(body, hours, reference));
}
for (const [label, expected] of [['receipt-A', older], ['receipt-B', later]]) {
  await pause(rpcSpacingMs);
  await check(label, path('loan', { loanId: expected.loanId }), 10_000, body => receipt(body, expected));
}
