import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { loanReader } from '../src/loans.js';
import { configureDevnetRpc, confirmDevnetGenesis, devnetRead, DEVNET_GENESIS } from '../src/market.js';
import { runtime } from '../src/runtime.js';
import { ServiceError } from '../src/contract.js';

// A dedicated endpoint is needed because public devnet RPC refuses Cloudflare egress. Keys live in its URL.
const secretUrl = 'https://devnet.example-rpc.test/?api-key=SECRET-KEY-VALUE';
const fixture = JSON.parse(readFileSync('test/chain-local-accounts.json', 'utf8'));
const invalid = (e: unknown) => e instanceof ServiceError && e.code === 'CHAIN_INVALID' && !e.message.includes('SECRET');
function rpc(genesis: string) {
  const calls: { host: string; method: string }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const { method } = JSON.parse(String(init?.body));
    calls.push({ host: new URL(String(input)).hostname, method });
    if (method === 'getGenesisHash') return Response.json({ jsonrpc: '2.0', id: 1, result: genesis });
    return new Response('stop', { status: 503 });
  };
  return { calls, fetcher };
}

test('devnet RPC override accepts only plain HTTPS and never echoes the endpoint', () => {
  for (const raw of ['http://devnet.example-rpc.test/?api-key=SECRET', 'https://user:SECRET@devnet.example-rpc.test/',
    'https://devnet.example-rpc.test/#SECRET', 'not a url SECRET', 'ftp://devnet.example-rpc.test/SECRET'])
    assert.throws(() => configureDevnetRpc(raw), invalid);
  assert.throws(() => runtime({ SOLANA_DEVNET_RPC_URL: 'http://x.test/SECRET' }), invalid);
  configureDevnetRpc();
});

test('a dedicated endpoint must prove the devnet genesis once before any read', async () => {
  configureDevnetRpc(secretUrl);
  const wrong = rpc('mainnet-genesis');
  await assert.rejects(confirmDevnetGenesis(wrong.fetcher, 1000), (e: unknown) => e instanceof ServiceError && !e.message.includes('SECRET'));
  await assert.rejects(confirmDevnetGenesis(wrong.fetcher, 1000));
  assert.deepEqual(wrong.calls.map(c => c.method), ['getGenesisHash', 'getGenesisHash']);
  assert.ok(wrong.calls.every(c => c.host === 'devnet.example-rpc.test'));
  const right = rpc(DEVNET_GENESIS);
  await confirmDevnetGenesis(right.fetcher, 1000);
  await confirmDevnetGenesis(right.fetcher, 1000);
  assert.equal(right.calls.length, 1);
  configureDevnetRpc(secretUrl);
  await confirmDevnetGenesis(right.fetcher, 1000);
  assert.equal(right.calls.length, 1, 'same endpoint keeps its proof');
  configureDevnetRpc();
  const reset = rpc(DEVNET_GENESIS);
  await assert.rejects(devnetRead('getSlot', [], z.number(), reset.fetcher, 1000));
  assert.deepEqual(reset.calls, [{ host: 'api.devnet.solana.com', method: 'getSlot' }]);
  await confirmDevnetGenesis(reset.fetcher, 1000);
  assert.equal(reset.calls.length, 1, 'public endpoint keeps its pinned identity');
});

test('the loan reader refuses a dedicated endpoint on another cluster before reading the chain head', async () => {
  configureDevnetRpc(secretUrl);
  const wrong = rpc('mainnet-genesis');
  const config = { ...fixture.config, cluster: 'devnet', genesisHash: DEVNET_GENESIS };
  await assert.rejects(loanReader(config, wrong.fetcher)(fixture.assetId, fixture.loanId));
  assert.deepEqual(wrong.calls, [{ host: 'devnet.example-rpc.test', method: 'getGenesisHash' }]);
  configureDevnetRpc();
});

test('route freshness may use a dedicated mainnet read endpoint only after it proves the mainnet genesis', async () => {
  const { IndicativeRoute, configureMainnetRpc, MAINNET_GENESIS } = await import('../src/route.js');
  const { references } = await import('../src/market.js');
  assert.throws(() => configureMainnetRpc('http://mainnet.example-rpc.test/?api-key=SECRET'), invalid);
  assert.throws(() => runtime({ SOLANA_MAINNET_RPC_URL: 'https://u:SECRET@x.test/' }), invalid);
  const quote = { inputMint: references.SKR.mint, outputMint: references.USDC.mint, inAmount: '1000', outAmount: '1000',
    otherAmountThreshold: '995', slippageBps: 50, swapMode: 'ExactIn', routePlan: [{ swapInfo: {} }], contextSlot: 100 };
  const run = async (genesis: string) => {
    const calls: { host: string; method: string }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const host = new URL(String(input)).hostname;
      if (host === 'api.jup.ag') { calls.push({ host, method: 'quote' }); return Response.json(quote); }
      const { method } = JSON.parse(String(init?.body));
      calls.push({ host, method });
      return Response.json({ jsonrpc: '2.0', id: 1, result: method === 'getGenesisHash' ? genesis : 100 });
    };
    const route = new IndicativeRoute('test-only-sentinel', fetcher);
    return { calls, result: route.get('1000') };
  };
  configureMainnetRpc('https://mainnet.example-rpc.test/?api-key=SECRET-KEY-VALUE');
  const wrong = await run('EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG');
  await assert.rejects(wrong.result);
  assert.deepEqual(wrong.calls.map(c => c.method), ['quote', 'getGenesisHash']);
  const right = await run(MAINNET_GENESIS);
  assert.equal((await right.result).minimumOutRaw, '995');
  assert.deepEqual(right.calls, [{ host: 'api.jup.ag', method: 'quote' }, { host: 'mainnet.example-rpc.test', method: 'getGenesisHash' },
    { host: 'mainnet.example-rpc.test', method: 'getSlot' }]);
  const again = await run(MAINNET_GENESIS);
  await again.result;
  assert.deepEqual(again.calls.map(c => c.method), ['quote', 'getSlot'], 'proof is kept for the same endpoint');
  configureMainnetRpc();
  const reset = await run(MAINNET_GENESIS);
  await reset.result;
  assert.deepEqual(reset.calls.slice(1), [{ host: 'api.mainnet-beta.solana.com', method: 'getSlot' }]);
});
