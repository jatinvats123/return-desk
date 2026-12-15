import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pricing, pilotPolicy } from '../src/policy.js';
import { IndicativeRoute } from '../src/route.js';
import { quoteSchema, ServiceError, type Query } from '../src/contract.js';
import { references, type MarketSnapshot, type Reference } from '../src/market.js';
import { createApp } from '../src/index.js';

const now = 1_800_000_060_000;
// Public local-only fixture identities from the chain export.
const testSkr = '8SFqwqnq4whPhs8icwHA2hQg3hUoN1qrCLK1SBx3WKwe';
const testUsdc = 'AKkzLhjhyFtM9j7WAhbaqYpFe49cXeJBg2kzLRC2PnNa';
const q: Query = { deskId: 'desk1', assetId: 'PB-07', termHours: 4, reference: 'SKR' };
const errorCode = (code: string) => (e: unknown) => e instanceof ServiceError && e.code === code;
function setup(overrides: Partial<MarketSnapshot> = {}, options: { minimum?: string; routeAt?: number; inputRaw?: string;
  clock?: () => number; graceHours?: number; usdcPrice?: string } = {}) {
  const quote = pricing({ skrMint: testSkr, usdcMint: testUsdc, clock: options.clock ?? (() => now),
    policy: { ...pilotPolicy, graceHours: options.graceHours ?? pilotPolicy.graceHours },
    verifyMint: async mint => { assert.ok([testSkr, testUsdc].includes(mint)); },
    market: async (reference: Reference) => ({ reference, mint: references[reference].mint,
      marketAt: now - 1000, fetchedAt: now - 500, latestCloseAt: 1_800_000_000_000,
      priceUsd: reference === 'SKR' ? '0.0084' : (options.usdcPrice ?? '1.00'),
      reserveUsd: '125000', volume24hUsd: '8000',
      closes: Array.from({ length: 168 }, (_, i) => i < 110 ? 1 : Math.max(0.8, 1 - (i - 110) * 0.008)),
      ...(reference === 'SKR' ? overrides : {}),
    }),
    route: async inputRaw => ({ inputRaw: options.inputRaw ?? inputRaw,
      minimumOutRaw: options.minimum ?? '41000000', observedAt: options.routeAt ?? now }),
  });
  return quote;
}

test('upward atomic rounding keeps the exact reference target', async () => {
  const result = await setup({ priceUsd: '0.00841' })(q);
  assert.equal(result.principalRaw, '4994054697');
  assert.ok(BigInt(result.principalRaw) * 841n >= 4_200_000_000_000n);
  assert.ok((BigInt(result.principalRaw) - 1n) * 841n < 4_200_000_000_000n);
  assert.equal(result.mode, 'live_reference_devnet');
  assert.ok(quoteSchema.safeParse(result).success);
});
test('mint confusion, missing bars and stale or incoherent quote inputs fail closed', async () => {
  assert.throws(() => pricing({ skrMint: references.SKR.mint, usdcMint: testUsdc } as any), errorCode('UNSUPPORTED_ASSET'));
  await assert.rejects(setup({ mint: references.USDC.mint })(q), errorCode('UNSUPPORTED_ASSET'));
  await assert.rejects(setup({ closes: [1, 2] })(q), errorCode('MISSING_HISTORY'));
  await assert.rejects(setup({ latestCloseAt: 0 })(q), errorCode('MISSING_HISTORY'));
  await assert.rejects(setup({ marketAt: now - 121_000 })(q), errorCode('STALE_DATA'));
  await assert.rejects(setup({}, { inputRaw: '1' })(q), errorCode('SERVICE_UNAVAILABLE'));
  await assert.rejects(setup({}, { minimum: '44100001' })(q), errorCode('SERVICE_UNAVAILABLE'));
});
test('term, grace and resolution all change the horizon and can change eligibility', async () => {
  const quote = setup();
  const short = await quote(q); const overnight = await quote({ ...q, termHours: 24 });
  assert.equal(short.windowHours, 8); assert.equal(overnight.windowHours, 28);
  assert.equal(short.reason, 'WITHIN_POLICY'); assert.equal(overnight.reason, 'DURATION_RISK');
  assert.equal((await setup({}, { graceHours: 22 })(q)).reason, 'DURATION_RISK');
  assert.equal((await setup({ closes: Array(168).fill(1) })({ ...q, termHours: 24 })).reason, 'WITHIN_POLICY');
});
test('fresh marks change eligibility through the route output reference', async () => {
  assert.equal((await setup()(q)).reason, 'WITHIN_POLICY');
  assert.equal((await setup({}, { usdcPrice: '0.95' })(q)).reason, 'INSUFFICIENT_LIQUIDITY');
  assert.equal((await setup({}, { minimum: '39000000' })(q)).reason, 'INSUFFICIENT_LIQUIDITY');
  await assert.rejects(setup({}, { routeAt: now - 31_000 })(q), errorCode('STALE_DATA'));
  assert.equal((await setup({ reserveUsd: '1' })(q)).reason, 'INSUFFICIENT_LIQUIDITY');
});
test('direct USDC is a different eligible choice with fixed units and a real reference mark', async () => {
  const quote = await setup({}, { usdcPrice: '0.97', minimum: '0' })({ ...q, reference: 'USDC' });
  assert.equal(quote.principalRaw, '42000000'); assert.equal(quote.marketValueUsd, '40.740000');
  assert.equal(quote.testAsset, 'DEMO_USDC'); assert.equal(quote.reason, 'WITHIN_POLICY');
});
test('HTTP complete live refusal stays 200 and exchange does not select replay', async () => {
  const app = createApp(setup({}, { minimum: '1' }));
  const url = '/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR';
  const response = await app.request(url);
  assert.equal(response.status, 200);
  const quote = quoteSchema.parse(await response.json());
  assert.equal(quote.mode, 'live_reference_devnet'); assert.equal(quote.eligible, false);
  assert.equal((await app.request(url + '&mode=replay')).status, 400);
});
test('indicative route checks amount, min received and current context slot', async () => {
  for (const [slot, minimum, inAmount, code] of [[1010, '39800000', '5000000000', null],
    [1100, '39800000', '5000000000', 'STALE_DATA'], [1010, '37000000', '5000000000', 'SERVICE_UNAVAILABLE'],
    [1010, '39800000', '4', 'SERVICE_UNAVAILABLE']] as const) {
    const route = new IndicativeRoute('test-only-sentinel', async (input, init) => {
      const url = new URL(String(input));
      if (url.hostname === 'api.mainnet-beta.solana.com') {
        assert.equal(JSON.parse(String(init?.body)).method, 'getSlot');
        return Response.json({ jsonrpc: '2.0', id: 1, result: slot });
      }
      assert.equal(url.searchParams.get('amount'), '5000000000');
      assert.equal(url.searchParams.get('inputMint'), references.SKR.mint);
      assert.equal(url.pathname, '/swap/v1/quote');
      assert.equal(new Headers(init?.headers).get('x-api-key'), 'test-only-sentinel');
      assert.equal(init?.cache, 'no-store');
      return Response.json({ inputMint: references.SKR.mint, outputMint: references.USDC.mint, inAmount,
        outAmount: '40000000', otherAmountThreshold: minimum, slippageBps: 50, swapMode: 'ExactIn', contextSlot: 1000,
        routePlan: [{ swapInfo: {} }] });
    }, () => now);
    if (code) await assert.rejects(route.get('5000000000'), errorCode(code));
    else assert.deepEqual(await route.get('5000000000'), { inputRaw: inAmount, minimumOutRaw: minimum, observedAt: now });
  }
});
