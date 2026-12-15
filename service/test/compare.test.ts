import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comparisonSchema, ServiceError, type CompareQuery } from '../src/contract.js';
import { createApp } from '../src/index.js';
import { references, type MarketSnapshot, type Reference } from '../src/market.js';
import { pilotPolicy, pricing } from '../src/policy.js';

const hour = 1_800_000_000_000;
const now = hour + 60_000;
const query: CompareQuery = { deskId: 'desk1', assetId: 'PB-07', reference: 'SKR' };
const path = `/v1/compare?${new URLSearchParams(query)}`;
const fixture = JSON.parse(readFileSync('test/chain-local-accounts.json', 'utf8'));
const declining = Array.from({ length: 168 }, (_, i) => i < 110 ? 1 : Math.max(0.8, 1 - (i - 110) * 0.008));

function setup(skr: Partial<MarketSnapshot> = {}, options: {
  clock?: () => number; onRoute?: () => void; fail?: 'mint' | 'route'; minimumOutRaw?: string; usdc?: Partial<MarketSnapshot>;
} = {}) {
  const mintReads: string[] = [], marketReads: Reference[] = [], routeReads: string[] = [];
  const provider = pricing({ skrMint: fixture.config.mints.DEMO_SKR, usdcMint: fixture.config.mints.DEMO_USDC,
    clock: options.clock ?? (() => now), verifyMint: async mint => {
      mintReads.push(mint);
      if (options.fail === 'mint') throw new Error('private RPC text');
    }, market: async reference => {
      marketReads.push(reference);
      return Object.freeze({ reference, mint: references[reference].mint, marketAt: now - 1_000,
        fetchedAt: now - 500, latestCloseAt: hour, priceUsd: reference === 'SKR' ? '0.0084' : '1',
        reserveUsd: '125000', volume24hUsd: '8000', closes: Object.freeze(declining),
        ...(reference === 'SKR' ? skr : options.usdc) });
    }, route: async inputRaw => {
      routeReads.push(inputRaw);
      const observedAt = options.clock?.() ?? now;
      options.onRoute?.();
      if (options.fail === 'route') throw new Error('private route text');
      return { inputRaw, minimumOutRaw: options.minimumOutRaw ?? '41000000', observedAt };
    },
  });
  return { provider, mintReads, marketReads, routeReads };
}

test('the frozen comparison example parses and one read set produces the 4h pass and 24h refusal', async () => {
  const example = comparisonSchema.parse(JSON.parse(readFileSync('../demo/compare-example.json', 'utf8')));
  assert.equal(example.mode, 'replay');
  // The kit example must carry the policy's exact return point, not a double-encoded bullet.
  assert.equal(example.short.returnPoint, pilotPolicy.returnPoint);
  assert.equal(example.overnight.returnPoint, pilotPolicy.returnPoint);
  const { provider, mintReads, marketReads, routeReads } = setup();
  const r = await createApp(undefined, undefined, false, provider.compare).request(path);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const pair = comparisonSchema.parse(await r.json());
  assert.equal(pair.mode, 'live_reference_devnet');
  assert.deepEqual([pair.short.windowHours, pair.overnight.windowHours], [8, 28]);
  assert.deepEqual([pair.short.worstEndUsd, pair.overnight.worstEndUsd], ['38.888888', '33.600000']);
  assert.deepEqual([pair.short.reason, pair.overnight.reason], ['WITHIN_POLICY', 'DURATION_RISK']);
  assert.deepEqual(mintReads, [fixture.config.mints.DEMO_SKR]);
  assert.deepEqual(marketReads, ['SKR', 'USDC']);
  assert.deepEqual(routeReads, ['5000000000']);
  assert.equal(pair.short.expiresAt, new Date(now + 30_000).toISOString());
});

test('comparison supports both passing and both refusing under the existing policy', async () => {
  for (const [closes, reasons] of [
    [Array(168).fill(1), ['WITHIN_POLICY', 'WITHIN_POLICY']],
    [[...Array(160).fill(1), ...Array(8).fill(0.8)], ['DURATION_RISK', 'DURATION_RISK']],
  ] as const) {
    const pair = await setup({ closes }).provider.compare(query);
    assert.deepEqual([pair.short.reason, pair.overnight.reason], reasons);
  }
  for (const thin of [{ reserveUsd: '1' }, { volume24hUsd: '1' }]) {
    const { provider, routeReads } = setup(thin);
    const pair = await provider.compare(query);
    assert.deepEqual([pair.short.reason, pair.overnight.reason], Array(2).fill('INSUFFICIENT_LIQUIDITY'));
    assert.deepEqual(routeReads, []);
  }
  const pair = await setup({}, { minimumOutRaw: '39000000' }).provider.compare(query);
  assert.deepEqual([pair.short.reason, pair.overnight.reason], Array(2).fill('INSUFFICIENT_LIQUIDITY'));
});

test('comparison rejects stale or incomplete snapshots and clock changes after route I/O', async () => {
  const rejects = (promise: Promise<unknown>, code: string) => assert.rejects(promise,
    e => e instanceof ServiceError && e.code === code);
  await rejects(setup({ marketAt: now - 121_000 }).provider.compare(query), 'STALE_DATA');
  await rejects(setup({ closes: declining.slice(1) }).provider.compare(query), 'MISSING_HISTORY');
  await rejects(setup({}, { usdc: { latestCloseAt: hour - 3_600_000 } }).provider.compare(query), 'MISSING_HISTORY');
  let current = hour + 3_599_000;
  const clock = () => current;
  const fresh = { marketAt: current - 500, fetchedAt: current };
  await rejects(setup(fresh, { clock, onRoute: () => { current += 1_000; }, usdc: fresh,
  }).provider.compare(query), 'MISSING_HISTORY');
  current = now;
  await rejects(setup({}, { clock, onRoute: () => { current += 30_000; } }).provider.compare(query), 'STALE_DATA');
  current = now;
  await rejects(setup({ marketAt: now - 119_500 }, { clock, onRoute: () => { current += 600; } }).provider.compare(query), 'STALE_DATA');
});

test('concurrent comparisons keep per-request reads and exact asset bindings', async () => {
  const { provider, mintReads, routeReads, marketReads } = setup();
  const app = createApp(undefined, undefined, false, provider.compare);
  const results = await Promise.all(['PB-07', 'PB-08'].map(async asset => {
    const r = await app.request(path.replace('PB-07', asset));
    assert.equal(r.status, 200);
    return comparisonSchema.parse(await r.json());
  }));
  assert.deepEqual(results.map(pair => [pair.short.assetId, pair.overnight.assetId]), [['PB-07', 'PB-07'], ['PB-08', 'PB-08']]);
  assert.equal(mintReads.length, 2);
  assert.deepEqual(marketReads, ['SKR', 'USDC', 'SKR', 'USDC']);
  assert.deepEqual(routeReads, ['5000000000', '5000000000']);
});

test('invalid parameters, mixed snapshots and quiet dependency failures never return a partial pair', async () => {
  const { provider, marketReads } = setup();
  const app = createApp(undefined, undefined, false, provider.compare);
  for (const bad of [path + '&termHours=4', path + '&reference=SKR', path + '&mode=replay', path + '&url=https://example.test',
    path.replace('SKR', 'USDC'), path.replace('PB-07', 'PB-99'), path.replace('desk1', 'desk2'), path.replace('&reference=SKR', '')]) {
    const r = await app.request(bad);
    assert.equal(r.status, 400);
    assert.equal((await r.json() as { error: { code: string } }).error.code, 'INVALID_INPUT');
  }
  assert.deepEqual(marketReads, []);
  assert.equal((await app.request(path, { method: 'POST' })).status, 404);
  const pair = await provider.compare(query);
  for (const overnight of [{ ...pair.overnight, marketAt: new Date(now - 500).toISOString() },
    { ...pair.overnight, policyVersion: 'wrong' }, { ...pair.overnight, mode: 'replay' as const }]) {
    const invalid = createApp(undefined, undefined, false, async () => ({ ...pair, overnight }));
    assert.equal((await invalid.request(path)).status, 503);
  }
  for (const fail of ['mint', 'route'] as const) {
    const r = await createApp(undefined, undefined, false, setup({}, { fail }).provider.compare).request(path);
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { error: { code: 'SERVICE_UNAVAILABLE', message: 'Quote service unavailable' } });
  }
});

test('comparison uses shared pricing and concurrency limits while pricing throttling leaves receipts readable', async () => {
  let calls = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const provider = setup().provider.compare;
  const app = createApp(undefined, async () => ({ loan: null, commitment: 'finalized', slot: 1, observedAt: new Date(now).toISOString() }),
    false, async q => { calls++; await pending; return provider(q); });
  const env = { PUBLIC_JUDGE: 'true', REQUEST_LIMITER: { limit: async () => ({ success: true }) },
    PRICING_LIMITER: { limit: async ({ key }: { key: string }) => { assert.equal(key, 'pricing'); return { success: false }; } } };
  const headers = { 'CF-Connecting-IP': '192.0.2.1' };
  const r = await app.request('https://judge.test' + path, { headers }, env);
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '60');
  assert.equal((await app.request('https://judge.test' + path, { headers, method: 'HEAD' }, env)).status, 429);
  assert.equal(calls, 0);
  const loan = `/v1/loan?deskId=desk1&assetId=PB-07&loanId=${'01'.padEnd(64, '0')}`;
  assert.equal((await app.request('https://judge.test' + loan, { headers }, env)).status, 200);
  const inFlight = Array.from({ length: 8 }, () => app.request(path));
  try {
    const full = await app.request(path);
    assert.equal(full.status, 429);
    assert.equal(full.headers.get('retry-after'), '10');
  } finally { release(); }
  assert.deepEqual((await Promise.all(inFlight)).map(response => response.status), Array(8).fill(200));
});
