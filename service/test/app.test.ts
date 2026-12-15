import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/index.js';
import { quoteSchema, ServiceError } from '../src/contract.js';
import { CoinGeckoClient } from '../src/coingecko.js';

const fixtures = quoteSchema.array().parse(JSON.parse(readFileSync('test/fixtures.json', 'utf8')));
const url = '/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR';
const replay = createApp(async query => {
  const q = fixtures.find(q => q.termHours === query.termHours && q.assetId === query.assetId && q.reference === query.reference);
  if (!q) throw new ServiceError('SERVICE_UNAVAILABLE', 'No test replay for request');
  return q;
});
test('test-only fixture handler mirrors both supplied examples exactly', async () => {
  for (const q of fixtures) {
    const response = await replay.request(url.replace('termHours=4', `termHours=${q.termHours}`));
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), q);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
test('production has health and disabled live quotes, with no fixture bypass', async () => {
  const app = createApp();
  assert.equal((await app.request('/health')).status, 200);
  const unavailable = await app.request(url);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json() as any).error.code, 'SERVICE_UNAVAILABLE');
  assert.equal((await app.request(url + '&mode=replay')).status, 400);
});
test('invalid identifiers, duration, references and ambiguous parameters fail', async () => {
  for (const bad of [url.replace('PB-07', 'PB-99'), url.replace('desk1', 'desk2'), url.replace('Hours=4', 'Hours=12'),
    url.replace('Hours=4', 'Hours=04'), url.replace('SKR', 'skr'), url.replace('&reference=SKR', ''),
    url + '&assetId=PB-08', url + '&__proto__=x', url + '&extra=x']) {
    const r = await replay.request(bad); assert.equal(r.status, 400, bad);
    assert.equal((await r.json() as any).error.code, 'INVALID_INPUT');
  }
});
test('invalid response types, inconsistent snapshots and provider errors are sanitized', async () => {
  for (const changed of [{ principalRaw: 5_000_000_000 }, { windowHours: 24 }, { eligible: false },
    { testAsset: 'DEMO_USDC' }, { expiresAt: fixtures[0].marketAt }, { assetId: 'PB-08' }]) {
    const r = await createApp(async () => ({ ...fixtures[0], ...changed }) as any).request(url);
    assert.equal(r.status, 503);
  }
  const r = await createApp(async () => { throw new Error('private-key-do-not-expose'); }).request(url);
  assert.equal(r.status, 503); assert.ok(!(await r.text()).includes('private-key'));
});
test('CoinGecko access uses allowlisted IDs and header secrets, never query secrets', async () => {
  let requested: URL | undefined;
  const fetcher = (async (url: URL, init: RequestInit) => {
    requested = url; assert.equal(new Headers(init.headers).get('x-cg-demo-api-key'), 'test-only-sentinel');
    assert.match(new Headers(init.headers).get('user-agent') ?? '', /^return-desk-service\//);
    return Response.json({ 'approved-id': { usd: 1.25, last_updated_at: 1_800_000_000 } });
  }) as typeof fetch;
  const client = new CoinGeckoClient('test-only-sentinel', ['approved-id'], fetcher);
  assert.equal((await client.price('approved-id')).usd, 1.25);
  assert.ok(!requested!.toString().includes('sentinel'));
  await assert.rejects(client.price('attacker'), /allowlisted/);
});
test('CoinGecko HTTP, malformed schema, absent reference and invalid JSON fail closed', async () => {
  for (const r of [new Response('upstream private failure', { status: 429 }), Response.json({}),
    Response.json({ id: { usd: -1, last_updated_at: 1 } }), new Response('{')]) {
    const client = new CoinGeckoClient(undefined, ['id'], (async () => r) as typeof fetch);
    await assert.rejects(client.price('id'), error => error instanceof ServiceError && error.code === 'SERVICE_UNAVAILABLE'
      && !error.message.includes('private'));
  }
});
test('CoinGecko bounds the entire fetch and response-body deadline', async () => {
  for (const fetcher of [(async () => new Promise<Response>(() => {})) as typeof fetch,
    (async () => new Response(new ReadableStream({ start() {} }))) as typeof fetch]) {
    const client = new CoinGeckoClient(undefined, ['id'], fetcher, 20);
    await assert.rejects(client.price('id'), /timed out/);
  }
});

test('upstream redirect is rejected before credentials can reach another origin', async () => {
  let calls = 0;
  const client = new CoinGeckoClient('test-only-sentinel', ['approved-id'], async (input, init) => {
    calls++;
    assert.equal(new URL(String(input)).hostname, 'api.coingecko.com');
    assert.equal(init?.redirect, 'manual');
    return new Response(null, { status: 307, headers: { location: 'https://redirect.invalid/private' } });
  });
  await assert.rejects(client.price('approved-id'), error => error instanceof ServiceError && error.code === 'SERVICE_UNAVAILABLE'
    && !error.message.includes('redirect.invalid'));
  assert.equal(calls, 1);
});

test('public judge routes fail closed without HTTPS or a functioning rate binding', async () => {
  let calls = 0;
  const app = createApp(undefined, async () => {
    calls++;
    return { loan: null, commitment: 'finalized', slot: 1, observedAt: new Date().toISOString() };
  });
  const path = `/v1/loan?deskId=desk1&assetId=PB-07&loanId=${'01'.padEnd(64, '0')}`;
  const publicEnv = { PUBLIC_JUDGE: 'true' };
  assert.equal((await app.request('http://example.com' + path, undefined, publicEnv)).status, 400);
  assert.equal((await app.request('https://example.com' + path, undefined, publicEnv)).status, 503);
  const r = await app.request('https://example.com' + path, { headers: { 'CF-Connecting-IP': '192.0.2.1' } }, {
    ...publicEnv, REQUEST_LIMITER: { limit: async () => { throw new Error('binding detail'); } },
  });
  assert.equal(r.status, 503);
  assert.ok(!(await r.text()).includes('binding detail'));
  assert.equal(calls, 0);
});
