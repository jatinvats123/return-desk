import { z } from 'zod';
import { validatedJson } from './coingecko.js';
import { ServiceError } from './contract.js';
import { plainHttpsEndpoint, references } from './market.js';

export const ROUTE_AGE_MS = 30_000;
const amount = z.string().regex(/^(0|[1-9]\d{0,19})$/);
const routeSchema = z.object({ inputMint: z.literal(references.SKR.mint), outputMint: z.literal(references.USDC.mint),
  inAmount: amount, outAmount: amount, otherAmountThreshold: amount, slippageBps: z.literal(50),
  swapMode: z.literal('ExactIn'), routePlan: z.array(z.object({ swapInfo: z.object({}) })).min(1),
  contextSlot: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
const slotSchema = z.object({ jsonrpc: z.literal('2.0'), id: z.literal(1), result: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) });
export type Route = { inputRaw: string; minimumOutRaw: string; observedAt: number };
export const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const publicMainnetRpc = 'https://api.mainnet-beta.solana.com/';
let mainnetRpc = publicMainnetRpc;
let mainnetConfirmed: string | undefined = publicMainnetRpc;
const genesisSchema = z.object({ jsonrpc: z.literal('2.0'), id: z.literal(1), result: z.literal(MAINNET_GENESIS) });
// Read-only slot check for route freshness. Public mainnet RPC refuses Cloudflare egress, so a deployment may name a
// dedicated HTTPS endpoint (a secret: providers embed keys). A non-public endpoint must prove the mainnet genesis first.
export function configureMainnetRpc(raw?: string) {
  const next = raw ? plainHttpsEndpoint(raw, 'Mainnet') : publicMainnetRpc;
  if (next === mainnetRpc) return;
  mainnetRpc = next;
  mainnetConfirmed = next === publicMainnetRpc ? next : undefined;
}

export class IndicativeRoute {
  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetch = fetch, private readonly clock = Date.now) {}

  async get(inputRaw: string): Promise<Route> {
    if (!amount.safeParse(inputRaw).success || BigInt(inputRaw) <= 0n || !this.apiKey)
      throw new ServiceError('SERVICE_UNAVAILABLE', 'Indicative route is unavailable');
    const observedAt = this.clock();
    const url = new URL('https://api.jup.ag/swap/v1/quote');
    url.search = new URLSearchParams({ inputMint: references.SKR.mint, outputMint: references.USDC.mint,
      amount: inputRaw, swapMode: 'ExactIn', slippageBps: '50', restrictIntermediateTokens: 'true' }).toString();
    const quote = await validatedJson(this.fetcher, url, routeSchema, { cache: 'no-store', headers: { 'x-api-key': this.apiKey } });
    const endpoint = mainnetRpc;
    if (mainnetConfirmed !== endpoint) {
      await validatedJson(this.fetcher, new URL(endpoint), genesisSchema, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getGenesisHash', params: [] }) });
      if (mainnetRpc === endpoint) mainnetConfirmed = endpoint;
    }
    const slot = await validatedJson(this.fetcher, new URL(endpoint), slotSchema, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot', params: [{ commitment: 'processed' }] }),
    });
    const min = BigInt(quote.otherAmountThreshold);
    const out = BigInt(quote.outAmount);
    if (quote.inAmount !== inputRaw || out > 0xffffffffffffffffn || min > out || out === 0n
      || min < out * 9950n / 10_000n)
      throw new ServiceError('SERVICE_UNAVAILABLE', 'Indicative route does not match the requested terms');
    if (slot.result - quote.contextSlot > 40 || quote.contextSlot - slot.result > 8 || this.clock() - observedAt > ROUTE_AGE_MS)
      throw new ServiceError('STALE_DATA', 'Indicative route is stale');
    return { inputRaw, minimumOutRaw: min.toString(), observedAt };
  }
}
