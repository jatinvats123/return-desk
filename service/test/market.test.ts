import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MarketObservations, references, publicKey, practiceMints, verifyPracticeMint, DEVNET_GENESIS, TOKEN_PROGRAM } from '../src/market.js';
import { ServiceError } from '../src/contract.js';

const end = 1_800_000_000;
const now = (end + 60) * 1000;
const reason = (code: string) => (error: unknown) => error instanceof ServiceError && error.code === code;
type Bar = [number, number, number, number, number, number];
function setup(options: { feed?: unknown[]; trade?: number; reserve?: unknown; bars?: Bar[]; badIdentity?: boolean; delay?: boolean } = {}) {
  let calls = 0;
  let time = now;
  const provider = new MarketObservations({ hours: 3 }, async input => {
    calls++;
    if (options.delay) return new Promise<Response>(() => {});
    const path = new URL(String(input)).pathname;
    const ref = String(input).includes(references.USDC.mint) ? references.USDC : references.SKR;
    if (path.endsWith('/trades')) return Response.json({ data: options.feed });
    if (path.endsWith('/hour')) return Response.json({ data: { type: 'ohlcv_request_response', attributes: {
      ohlcv_list: options.bars ?? [1, 2, 3].map(i => [end - i * 3600, 1, 2, 1, 1 + i / 10, 10]),
    } }, meta: { base: { address: ref.mint, coingecko_coin_id: ref.id } } });
    return Response.json({ data: { id: `${options.badIdentity ? 'eth' : 'solana'}_${ref.mint}`, type: 'token', attributes: {
      address: ref.mint, coingecko_coin_id: ref.id, price_usd: '1.50', volume_usd: { h24: '3000' },
      total_reserve_in_usd: options.reserve === undefined ? '1250.16' : options.reserve,
      last_trade_timestamp: options.feed ? undefined : String(options.trade ?? end + 50),
    } } });
  }, () => time, 25);
  return { provider, calls: () => calls, advance: (ms: number) => { time += ms; } };
}

test('fresh address-bound observations for SKR and USDC use exact market strings and completed closes', async () => {
  const { provider } = setup();
  for (const reference of ['SKR', 'USDC'] as const) {
    const obs = await provider.get(reference);
    assert.equal(obs.mint, references[reference].mint);
    assert.equal(obs.priceUsd, '1.50'); assert.equal(obs.reserveUsd, '1250.16');
    assert.equal(obs.marketAt, (end + 50) * 1000); assert.equal(obs.fetchedAt, now);
    assert.equal(obs.latestCloseAt, end * 1000); assert.deepEqual(obs.closes, [1.3, 1.2, 1.1]);
  }
});
test('cached data retains source time, coalesces reads and expires', async () => {
  const f = setup();
  const [a, b] = await Promise.all([f.provider.get('SKR'), f.provider.get('SKR')]);
  assert.strictEqual(a, b); assert.equal(f.calls(), 2);
  f.advance(14_999); assert.strictEqual(await f.provider.get('SKR'), a);
  f.advance(1); assert.notStrictEqual(await f.provider.get('SKR'), a);
  f.advance(130_000); await assert.rejects(f.provider.get('SKR'), reason('STALE_DATA'));
});
test('stale/future observation and wrong network are rejected', async () => {
  for (const trade of [end - 100, end + 61]) await assert.rejects(setup({ trade }).provider.get('SKR'), reason('STALE_DATA'));
  await assert.rejects(setup({ badIdentity: true }).provider.get('SKR'), reason('UNSUPPORTED_ASSET'));
});
test('missing/invalid liquidity fails closed and real thin liquidity stays explicit', async () => {
  for (const reserve of [null, 'NaN', 'Infinity', -1]) await assert.rejects(setup({ reserve }).provider.get('SKR'), reason('SERVICE_UNAVAILABLE'));
  assert.equal((await setup({ reserve: '0' }).provider.get('SKR')).reserveUsd, '0');
});
test('missing, duplicate, out-of-order, and zero-volume bars are rejected', async () => {
  const bar = (i: number, volume = 5): Bar => [end - i * 3600, 1, 2, 1, 1.5, volume];
  for (const bars of [[bar(1), bar(2)], [bar(2), bar(1), bar(3)], [bar(1), bar(1), bar(3)],
    [bar(1), bar(3), bar(4)], [bar(1), bar(2, 0), bar(3)]])
    await assert.rejects(setup({ bars }).provider.get('SKR'), reason('MISSING_HISTORY'));
  assert.equal((await setup({ bars: [bar(0), bar(1), bar(2), bar(3)] }).provider.get('SKR')).closes.length, 3);
});
test('market reads time out without returning previous data', async () => {
  await assert.rejects(setup({ delay: true }).provider.get('SKR'), /timed out/);
});
test('practice keys decode to 32 bytes and require devnet classic initialized six-decimal mint', async () => {
  const practice = 'So11111111111111111111111111111111111111112';
  assert.ok(publicKey(practice)); assert.ok(!publicKey('z'.repeat(44))); assert.ok(!publicKey('0'.repeat(32)));
  assert.throws(() => practiceMints(practice, references.SKR.mint), reason('UNSUPPORTED_ASSET'));
  assert.throws(() => practiceMints(practice, practice), reason('UNSUPPORTED_ASSET'));
  for (const [genesis, decimals] of [[DEVNET_GENESIS, 6], ['wrong', 6], [DEVNET_GENESIS, 9]] as const) {
    const workerFetch: typeof fetch = async (input, init) => {
      assert.equal(new URL(String(input)).hostname, 'api.devnet.solana.com');
      const request = JSON.parse(String(init?.body));
      if (request.method === 'getAccountInfo') assert.equal(request.params[0], practice);
      return Response.json({ jsonrpc: '2.0', id: 1, result: request.method === 'getGenesisHash' ? genesis : {
        value: { owner: TOKEN_PROGRAM, executable: false, data: { program: 'spl-token', space: 82, parsed: {
          type: 'mint', info: { decimals, isInitialized: true },
        } } },
      } });
    };
    if (genesis === DEVNET_GENESIS && decimals === 6) await verifyPracticeMint(practice, workerFetch);
    else await assert.rejects(verifyPracticeMint(practice, workerFetch), reason('SERVICE_UNAVAILABLE'));
  }
});

test('missing metadata time requires a recent matching trade at a consistent price', async () => {
  const trade = { block_timestamp: new Date(now - 10000).toISOString(), from_token_address: references.SKR.mint,
    to_token_address: references.USDC.mint, price_from_in_usd: '1.49' };
  const via = (attrs: object) => setup({ feed: [{ attributes: attrs }] }).provider.get('SKR');
  assert.equal((await via(trade)).marketAt, now - 10000);
  await assert.rejects(via({ ...trade, from_token_address: 'wrong' }), reason('STALE_DATA'));
  await assert.rejects(via({ ...trade, price_from_in_usd: '3' }), reason('STALE_DATA'));
  await assert.rejects(via({ ...trade, block_timestamp: new Date(now - 130000).toISOString() }), reason('STALE_DATA'));
  await assert.rejects(setup({ feed: [] }).provider.get('SKR'));
});
