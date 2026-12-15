import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { comparisonSchema, quoteSchema } from '../dist/src/contract.js';
import { DEVNET_GENESIS, TOKEN_PROGRAM, references } from '../dist/src/market.js';

process.env.XDG_CONFIG_HOME = resolve('.cache/wrangler/judge-smoke');
const { Miniflare } = await import('miniflare');
const fixture = JSON.parse(readFileSync('test/chain-local-accounts.json', 'utf8'));
const config = fixture.config;
const vars = { PUBLIC_JUDGE: 'true', LIVE_QUOTES: 'true', COINGECKO_TIER: 'demo', COINGECKO_API_KEY: 'synthetic',
  JUPITER_API_KEY: 'synthetic', DEMO_SKR_MINT: config.mints.DEMO_SKR, DEMO_USDC_MINT: config.mints.DEMO_USDC,
  CHAIN_PROGRAM_ID: config.programId, CHAIN_DESK_ADDRESS: config.deskAddress,
  CHAIN_DESK_AUTHORITY: config.deskAuthority, CHAIN_WORKER: config.worker };
let state = 'ACTIVE';
let marketStatus = 200;
let chainStatus = 200;
let marketReads = 0;
let mintReads = 0;
let chainHeads = 0;
let routeReads = 0;
let declining = false;
let slowQuote = false;
let slowCompare = false;
const host = 'https://judge.test';
const ip = { 'CF-Connecting-IP': '192.0.2.10' };

async function outbound(request) {
  const url = new URL(request.url);
  const sec = Math.floor(Date.now() / 1000);
  if (url.hostname === 'api.devnet.solana.com' || url.hostname === 'api.mainnet-beta.solana.com') {
    if (chainStatus !== 200) return new Response(null, { status: chainStatus });
    const { id, method, params } = await request.json();
    if (slowCompare && method === 'getGenesisHash') await pause(900);
    if (slowCompare && method === 'getBlockTime') await pause(2_800);
    let result;
    if (method === 'getSlot') {
      if (url.hostname === 'api.devnet.solana.com') chainHeads++;
      if (slowQuote || slowCompare) await pause(2_800);
      result = 1000;
    }
    else if (method === 'getBlockTime') result = sec - 15;
    else if (method === 'getGenesisHash') result = DEVNET_GENESIS;
    else {
      assert.equal(method, 'getAccountInfo');
      assert.equal(params[1].commitment, 'finalized');
      if (params[1].encoding === 'jsonParsed') {
        mintReads++;
        if (slowQuote || slowCompare) await pause(2_800);
        assert.ok(Object.values(config.mints).includes(params[0]));
        result = { value: { owner: TOKEN_PROGRAM, executable: false, data: { program: 'spl-token', space: 82,
          parsed: { type: 'mint', info: { isInitialized: true, decimals: 6 } } } } };
      } else {
        assert.equal(params[1].minContextSlot, 1000);
        const account = fixture.snapshots[state][params[0]];
        result = { context: { slot: 1000 }, value: account ? { ...account, data: [account.data, 'base64'] } : null };
      }
    }
    return Response.json({ jsonrpc: '2.0', id, result });
  }
  if (url.hostname === 'api.coingecko.com') {
    if (slowQuote || slowCompare) await pause(2_800);
    marketReads++;
    assert.equal(request.headers.get('x-cg-demo-api-key'), 'synthetic');
    assert.match(request.headers.get('user-agent') ?? '', /^return-desk-service\//);
    if (marketStatus !== 200) return new Response('upstream-private-body', { status: marketStatus });
    const ref = url.pathname.includes(references.SKR.mint) ? references.SKR : references.USDC;
    const price = ref === references.SKR ? '0.0084' : '1.00';
    if (url.pathname.endsWith('/ohlcv/hour')) {
      const end = Number(url.searchParams.get('before_timestamp'));
      const rows = Array.from({ length: 168 }, (_, i) => {
        const factor = declining && ref === references.SKR ? Math.max(0.8, 1 - Math.max(0, 167 - i - 110) * 0.008) : 1;
        return [end - (i + 1) * 3600, ...Array(4).fill(Number(price) * factor), 100];
      });
      return Response.json({ data: { type: 'ohlcv_request_response', attributes: { ohlcv_list: rows } },
        meta: { base: { address: ref.mint, coingecko_coin_id: ref.id } } });
    }
    return Response.json({ data: { type: 'token', id: `solana_${ref.mint}`, attributes: { address: ref.mint,
      coingecko_coin_id: ref.id, price_usd: price, total_reserve_in_usd: '45000', volume_usd: { h24: '9000' },
      last_trade_timestamp: String(sec - 15) } } });
  }
  assert.equal(url.hostname, 'api.jup.ag');
  assert.equal(url.pathname, '/swap/v1/quote');
  assert.equal(request.headers.get('x-api-key'), 'synthetic');
  assert.equal(url.searchParams.get('amount'), '5000000000');
  routeReads++;
  if (slowCompare) await pause(2_800);
  return Response.json({ inputMint: references.SKR.mint, outputMint: references.USDC.mint,
    inAmount: '5000000000', outAmount: '42000000', otherAmountThreshold: '41790000', slippageBps: 50,
    swapMode: 'ExactIn', routePlan: [{ swapInfo: {} }], contextSlot: 1000 });
}

const mf = new Miniflare({ port: 0, host: '127.0.0.1', workers: [{ config: {
  name: 'return-desk-judge-bundle-test', compatibilityDate: '2026-12-14', compatibilityFlags: ['nodejs_compat'],
  env: { ...Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, { type: 'text', value }])),
    REQUEST_LIMITER: { type: 'worker', worker: 'test-rate-limiter' },
    PRICING_LIMITER: { type: 'worker', worker: 'test-rate-limiter' } },
  manifest: { mainModule: 'index.js', modules: {
    'index.js': { type: 'esm', contents: readFileSync('.cache/judge-build/index.js', 'utf8') },
  } },
}, dev: { outboundService: { type: 'fetcher', handler: outbound } } }, { config: {
  // The local native binding can fail in Miniflare. Exercise the Worker against
  // the same RPC contract with a local test double; deploy dry-run checks binding declaration.
  name: 'test-rate-limiter', compatibilityDate: '2026-12-14',
  manifest: { mainModule: 'limit.js', modules: { 'limit.js': { type: 'esm', contents: `
    import { WorkerEntrypoint } from 'cloudflare:workers';
    const counts = new Map();
    export default class extends WorkerEntrypoint {
      limit({ key }) {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return { success: count <= (key === 'pricing' ? 60 : 10) };
      }
    }` } } },
} }] });

const loan = `/v1/loan?deskId=desk1&assetId=PB-07&loanId=${fixture.loanId}`;
const quote = (term, reference) => `/v1/quote?deskId=desk1&assetId=PB-07&termHours=${term}&reference=${reference}`;
const compare = '/v1/compare?deskId=desk1&assetId=PB-07&reference=SKR';
const get = (pathname, headers = ip) => mf.dispatchFetch(host + pathname, { headers });
async function json200(response) {
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}
try {
  assert.equal((await get('/health')).status, 200);
  assert.equal((await mf.dispatchFetch('http://judge.test' + quote(4, 'SKR'), { headers: ip })).status, 400);
  slowQuote = true;
  const started = performance.now();
  const delayed = await mf.dispatchFetch(host + quote(4, 'SKR'), {
    headers: { 'CF-Connecting-IP': '192.0.2.11' },
    signal: AbortSignal.timeout(35_000),
  });
  assert.equal(quoteSchema.parse(await json200(delayed)).eligible, true);
  assert.ok(performance.now() - started > 8_000, 'Expected the quote to outlast the old mobile deadline');
  slowQuote = false;
  const reads = await Promise.all([[4, 'SKR'], [24, 'SKR'], [4, 'USDC']].map(async ([hours, reference]) => {
    const result = quoteSchema.parse(await json200(await get(quote(hours, reference))));
    assert.equal(result.mode, 'live_reference_devnet');
    assert.equal(result.termHours, hours); assert.equal(result.reference, reference);
    assert.equal(result.principalRaw, reference === 'SKR' ? '5000000000' : '42000000');
    assert.equal(result.eligible, true);
    return `${hours}h ${reference}`;
  }));
  assert.equal((await json200(await get(loan))).loan.status, 'ACTIVE');
  state = 'RETURNED';
  assert.equal((await json200(await get(loan))).loan.status, 'RETURNED');
  assert.equal((await get(loan + '&status=RETURNED')).status, 400);
  chainStatus = 429;
  assert.equal((await get(loan)).status, 503);
  chainStatus = 200;
  marketStatus = 429;
  // Let the earlier validated market snapshots expire before checking provider failure.
  await pause(15_050);
  const unavailable = await get(quote(4, 'SKR'));
  assert.equal(unavailable.status, 503); assert.ok(!(await unavailable.text()).includes('upstream-private-body'));
  assert.equal((await json200(await get(loan))).loan.status, 'RETURNED');
  assert.equal((await json200(await get(loan))).loan.status, 'RETURNED');
  const previous = marketReads;
  const limited = await get(quote(4, 'SKR'));
  assert.equal(limited.status, 429); assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal(marketReads, previous);
  const compareIp = { 'CF-Connecting-IP': '192.0.2.12' };
  const compareUnavailable = await get(compare, compareIp);
  const outage = await compareUnavailable.json();
  assert.equal(compareUnavailable.status, 503);
  assert.deepEqual(outage, { error: { code: 'SERVICE_UNAVAILABLE', message: 'Upstream provider unavailable' } });
  assert.equal((await json200(await get(loan, compareIp))).loan.status, 'RETURNED');
  marketStatus = 200;
  declining = true;
  for (const [phase, expectedMarketReads] of [['cold', 4], ['warm', 0]]) {
    const before = { chainHeads, mintReads, marketReads, routeReads };
    const start = performance.now();
    const response = await get(compare, compareIp);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = comparisonSchema.parse(await json200(response));
    assert.equal(body.mode, 'live_reference_devnet');
    assert.equal(body.short.assetId, 'PB-07');
    assert.equal(body.short.reason, 'WITHIN_POLICY');
    assert.equal(body.overnight.reason, 'DURATION_RISK');
    assert.ok(Date.parse(body.short.expiresAt) > Date.now());
    const counts = { chain: chainHeads - before.chainHeads, mint: mintReads - before.mintReads,
      market: marketReads - before.marketReads, route: routeReads - before.routeReads };
    assert.deepEqual(counts, { chain: 1, mint: 1, market: expectedMarketReads, route: 1 });
    if (process.argv.includes('--evidence')) console.log(JSON.stringify({ at: new Date().toISOString(),
      controlled: true, phase, status: response.status, milliseconds: Math.round(performance.now() - start), counts, body }));
  }
  if (process.argv.includes('--evidence')) console.log(JSON.stringify({ at: new Date().toISOString(),
    controlled: true, phase: 'quote-outage', status: compareUnavailable.status, previousReceipt: 'RETURNED', body: outage }));
  // The delayed chain and mint stages consume about ten seconds, so waiting
  // another six here also ensures this request cannot use the warm market data.
  await pause(6_000);
  slowCompare = true;
  const deadlineStart = performance.now();
  const timedOut = await mf.dispatchFetch(host + compare, { headers: compareIp, signal: AbortSignal.timeout(20_000) });
  const deadlineMs = Math.round(performance.now() - deadlineStart);
  assert.equal(timedOut.status, 503);
  const timeoutBody = await timedOut.json();
  assert.deepEqual(timeoutBody, { error: { code: 'SERVICE_UNAVAILABLE', message: 'Comparison timed out' } });
  assert.ok(deadlineMs >= 17_000 && deadlineMs < 20_000);
  slowCompare = false;
  assert.equal((await json200(await get(loan, compareIp))).loan.status, 'RETURNED');
  if (process.argv.includes('--evidence')) console.log(JSON.stringify({ at: new Date().toISOString(),
    controlled: true, phase: 'deadline', status: timedOut.status, milliseconds: deadlineMs, previousReceipt: 'RETURNED', body: timeoutBody }));
  if (!process.argv.includes('--evidence'))
    console.log(`Judge workerd bundle passed with controlled upstreams (${reads.join(', ')}, cold/warm compare, mobile deadlines, active/returned, isolation, rate limits)`);
} finally {
  await mf.dispose();
}
