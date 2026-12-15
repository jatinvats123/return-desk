import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loanReader } from '../src/loans.js';
import { createApp } from '../src/index.js';
import { DEVNET_GENESIS } from '../src/market.js';
import { quoteSchema, ServiceError } from '../src/contract.js';

// Captures are real local SBF account bytes. The transport is a mocked devnet
// response envelope, so these tests do not constitute devnet evidence.
const fixture = JSON.parse(readFileSync('test/chain-local-accounts.json', 'utf8'));
const now = 1_800_000_060_000;
const url = `/v1/loan?deskId=desk1&assetId=${fixture.assetId}&loanId=${fixture.loanId}`;
const statusCode = (code: string) => (e: unknown) => e instanceof ServiceError && e.code === code;
function reader(state: 'ACTIVE' | 'RETURNED' | 'OFFERED', options: { genesis?: string; contextSlot?: number;
  seconds?: number; status?: number; wrongOwner?: boolean; offline?: boolean } = {}) {
  const calls: string[] = [];
  const accounts = structuredClone(fixture.snapshots[state]);
  const loan = accounts[fixture.accounts.loan];
  if (options.wrongOwner) loan.owner = fixture.config.worker;
  if (options.status !== undefined) {
    const data = Buffer.from(loan.data, 'base64');
    data[8] = options.status;
    loan.data = data.toString('base64');
  }
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(String(url), 'https://api.devnet.solana.com/');
    if (options.offline) throw new Error('private transport info');
    const { method, params, id } = JSON.parse(String(init?.body));
    calls.push(method);
    let result: unknown;
    if (method === 'getSlot') { assert.equal(params[0].commitment, 'finalized'); result = 1000; }
    else if (method === 'getBlockTime') { assert.equal(params[0], 1000); result = options.seconds ?? now / 1000 - 15; }
    else if (method === 'getGenesisHash') result = options.genesis ?? DEVNET_GENESIS;
    else {
      assert.equal(method, 'getAccountInfo');
      assert.equal(params[1].commitment, 'finalized'); assert.equal(params[1].minContextSlot, 1000);
      const account = accounts[params[0]];
      result = { context: { slot: options.contextSlot ?? 1001 }, value: account ? { ...account, data: [account.data, 'base64'] } : null };
    }
    return Response.json({ jsonrpc: '2.0', id, result });
  };
  const provider = loanReader({ ...fixture.config, cluster: 'devnet', genesisHash: DEVNET_GENESIS }, fetcher, () => now);
  return { provider, calls };
}

test('fresh finalized active and closed receipts come from the exported chain client', async () => {
  for (const [state, expected] of [['ACTIVE', 'ACTIVE'], ['RETURNED', 'RETURNED']] as const) {
    const { provider, calls } = reader(state);
    const reply = await createApp(undefined, provider).request(url);
    assert.equal(reply.status, 200);
    const result = await reply.json() as any;
    assert.equal(result.loan.status, expected);
    assert.equal(result.loan.cluster, 'devnet');
    assert.equal(result.loan.principalRaw, '5000000000');
    assert.equal(!!result.loan.returnedAt, state === 'RETURNED');
    assert.equal(result.commitment, 'finalized'); assert.equal(result.slot, 1000);
    assert.ok(calls.includes('getGenesisHash'));
  }
});
test('RPC wrong cluster/program, unknown status, stalled head and old account context fail closed', async () => {
  for (const [options, code] of [[{ genesis: 'wrong' }, 'CHAIN_INVALID'], [{ wrongOwner: true }, 'CHAIN_INVALID'],
    [{ status: 4 }, 'CHAIN_INVALID'], [{ status: 3 }, 'CHAIN_INVALID'], [{ seconds: now / 1000 - 91 }, 'STALE_RPC'],
    [{ contextSlot: 999 }, 'STALE_RPC']] as const) {
    const { provider } = reader('ACTIVE', options);
    await assert.rejects(provider(fixture.assetId, fixture.loanId), statusCode(code));
  }
});
test('a missing receipt is unknown, forged input cannot close it, and transport errors are sanitized', async () => {
  const { provider } = reader('ACTIVE');
  const app = createApp(undefined, provider);
  const missing = await app.request(url.replace(fixture.loanId, '02'.padEnd(64, '0')));
  assert.equal((await missing.json() as any).loan, null);
  assert.equal((await app.request(url + '&status=RETURNED')).status, 400);
  assert.equal((await app.request(url, { method: 'POST', body: '{"status":"RETURNED"}' })).status, 404);
  const disconnected = await createApp(undefined, reader('ACTIVE', { offline: true }).provider).request(url);
  assert.equal(disconnected.status, 503);
  assert.ok(!(await disconnected.text()).includes('private transport info'));
  const after = await app.request(url);
  assert.equal((await after.json() as any).loan.status, 'ACTIVE');
});
test('market outage leaves the funded loan readable; the production API rate-limits before upstream requests', async () => {
  const { provider } = reader('ACTIVE');
  const quote = '/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR';
  const app = createApp(async () => { throw new ServiceError('STALE_DATA', 'Reference is stale'); }, provider);
  assert.equal((await app.request(quote)).status, 503);
  assert.equal((await app.request(url)).status, 200);
  let limitCalls = 0;
  const refused = await app.request(url, { headers: { 'CF-Connecting-IP': '192.0.2.1' } }, {
    REQUEST_LIMITER: { async limit() { limitCalls++; return { success: false }; } },
  });
  assert.equal(limitCalls, 1);
  assert.equal(refused.status, 429); assert.equal(refused.headers.get('retry-after'), '60');
});
test('exact shared mobile v1 fields are preserved in a live-shaped HTTP quote and replay cannot escape runtime', async () => {
  const [replay] = JSON.parse(readFileSync('test/fixtures.json', 'utf8'));
  const quote = { ...replay, mode: 'live_reference_devnet', source: 'CoinGecko Solana market reference; synthetic contract test' };
  const url = '/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR';
  const response = await createApp(async () => quote).request(url);
  assert.equal(response.status, 200);
  const wire = quoteSchema.parse(await response.json());
  assert.deepEqual(Object.keys(wire).sort(), Object.keys(replay).sort());
  assert.equal(wire.mode, 'live_reference_devnet');
  assert.equal((await createApp(async () => replay, undefined, true).request(url)).status, 503);
});
