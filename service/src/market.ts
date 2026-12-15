import { z } from 'zod';
import { ServiceError, type Query } from './contract.js';
import { UPSTREAM_USER_AGENT, validatedJson } from './coingecko.js';

export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const references = Object.freeze({
  SKR: Object.freeze({ id: 'seeker', mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3' }),
  USDC: Object.freeze({ id: 'usd-coin', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' }),
});
export type Reference = Query['reference'];
const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function publicKey(value: string): boolean {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44) return false;
  let n = 0n;
  for (const ch of value) {
    const digit = alphabet.indexOf(ch);
    if (digit < 0) return false;
    n = n * 58n + BigInt(digit);
  }
  const nonzeroBytes = n === 0n ? 0 : Math.ceil(n.toString(16).length / 2);
  return nonzeroBytes + (value.match(/^1*/)?.[0].length ?? 0) === 32;
}
export function practiceMints(skr: string, usdc: string) {
  const all = [skr, usdc, references.SKR.mint, references.USDC.mint];
  if (!all.every(publicKey) || new Set(all).size !== all.length || [skr, usdc].some(v => /^1+$/.test(v)))
    throw new ServiceError('UNSUPPORTED_ASSET', 'Invalid or overlapping market and practice mint configuration');
  return { SKR: skr, USDC: usdc };
}
const publicDevnetRpc = 'https://api.devnet.solana.com/';
let devnetRpc = new URL(publicDevnetRpc);
let genesisConfirmed: string | undefined = publicDevnetRpc;
// Public devnet RPC refuses Cloudflare egress. A deployment may name a dedicated HTTPS devnet endpoint, kept as a secret
// because providers embed keys in the URL. Errors never echo it. A non-public endpoint must prove the devnet genesis first.
export function plainHttpsEndpoint(raw: string, label: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new ServiceError('CHAIN_INVALID', `${label} RPC endpoint is invalid`); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash)
    throw new ServiceError('CHAIN_INVALID', `${label} RPC endpoint must be a plain HTTPS URL`);
  return url.href;
}
export function configureDevnetRpc(raw?: string) {
  const next = raw ? plainHttpsEndpoint(raw, 'Devnet') : publicDevnetRpc;
  if (next === devnetRpc.href) return;
  devnetRpc = new URL(next);
  genesisConfirmed = next === publicDevnetRpc ? next : undefined;
}
export async function confirmDevnetGenesis(fetcher: typeof fetch, timeoutMs: number) {
  const endpoint = devnetRpc.href;
  if (genesisConfirmed === endpoint) return;
  await devnetRead('getGenesisHash', [], z.literal(DEVNET_GENESIS), fetcher, timeoutMs);
  if (devnetRpc.href === endpoint) genesisConfirmed = endpoint;
}
export async function devnetRead<T>(method: string, params: unknown[], schema: z.ZodType<T>, fetcher: typeof fetch, timeoutMs: number): Promise<T> {
  const reply = await validatedJson(fetcher, devnetRpc, z.object({ jsonrpc: z.literal('2.0'), id: z.literal(1), result: schema }),
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }, timeoutMs);
  if (reply.result === undefined) throw new ServiceError('SERVICE_UNAVAILABLE', 'Missing Solana RPC result');
  return reply.result;
}
const mintAccount = z.object({ value: z.object({ owner: z.literal(TOKEN_PROGRAM), executable: z.literal(false), data: z.object({
  program: z.literal('spl-token'), space: z.literal(82), parsed: z.object({ type: z.literal('mint'),
    info: z.object({ decimals: z.literal(6), isInitialized: z.literal(true) }) }),
}) }) });
export async function verifyPracticeMint(mint: string, fetcher: typeof fetch = fetch, timeoutMs = 4000) {
  if (!publicKey(mint) || Object.values(references).some(r => r.mint === mint))
    throw new ServiceError('UNSUPPORTED_ASSET', 'Practice mint is invalid');
  await devnetRead('getGenesisHash', [], z.literal(DEVNET_GENESIS), fetcher, timeoutMs);
  await devnetRead('getAccountInfo', [mint, { commitment: 'finalized', encoding: 'jsonParsed' }], mintAccount, fetcher, timeoutMs);
}

const decimal = z.string().max(120).regex(/^(0|[1-9]\d*)(\.\d+)?$/).refine(v => Number.isFinite(Number(v)));
const positivePrice = decimal.refine(v => Number(v) > 0);
const timestamp = z.string().regex(/^[1-9]\d{0,11}$/);
const tokenData = z.object({ data: z.object({ id: z.string(), type: z.literal('token'), attributes: z.object({
  address: z.string(), coingecko_coin_id: z.string(), price_usd: positivePrice,
  total_reserve_in_usd: decimal, volume_usd: z.object({ h24: decimal }), last_trade_timestamp: timestamp.optional(),
}) }) });
const trades = z.object({ data: z.array(z.unknown()).min(1) });
const latestTrade = z.object({ attributes: z.object({
  block_timestamp: z.string().datetime(), from_token_address: z.string(), to_token_address: z.string(),
  price_from_in_usd: positivePrice.nullish(), price_to_in_usd: positivePrice.nullish(),
}) });
const price = z.number().finite().positive();
const history = z.object({ data: z.object({ type: z.literal('ohlcv_request_response'), attributes: z.object({
  ohlcv_list: z.array(z.tuple([z.number().int().positive(), price, price, price, price, z.number().finite().nonnegative()])).max(1000),
}) }), meta: z.object({ base: z.object({ address: z.string(), coingecko_coin_id: z.string() }) }) });
export const MAX_MARKET_AGE_MS = 120_000;
export const MARKET_HISTORY_HOURS = 168;
export type MarketSnapshot = { reference: Reference; mint: string; priceUsd: string; reserveUsd: string; volume24hUsd: string;
  marketAt: number; fetchedAt: number; latestCloseAt: number; closes: readonly number[] };
type ProviderConfig = { apiKey?: string; tier?: 'demo' | 'pro'; hours?: number; coalesce?: boolean };

export class MarketObservations {
  private readonly cache = new Map<Reference, MarketSnapshot>();
  private readonly inFlight = new Map<Reference, Promise<MarketSnapshot>>();
  constructor(private readonly config: ProviderConfig, private readonly fetcher: typeof fetch = fetch,
    private readonly clock: () => number = Date.now, private readonly timeoutMs = 4000) {}

  async get(reference: Reference, fetcher = this.fetcher): Promise<MarketSnapshot> {
    if (!Object.hasOwn(references, reference)) throw new ServiceError('UNSUPPORTED_ASSET', 'Unknown reference');
    const now = this.clock();
    const cached = this.cache.get(reference);
    if (cached && now >= cached.fetchedAt && now - cached.fetchedAt < 15_000 && now - cached.marketAt <= MAX_MARKET_AGE_MS
      && cached.latestCloseAt === Math.floor(now / 3_600_000) * 3_600_000) return cached;
    // In workerd only share completed plain data. The initiating request owns its network I/O.
    if (this.config.coalesce === false || fetcher !== this.fetcher) {
      const snapshot = await this.read(reference, fetcher);
      this.cache.set(reference, snapshot);
      return snapshot;
    }
    const pending = this.inFlight.get(reference);
    if (pending) return pending;
    const read = this.read(reference, fetcher).then(snapshot => { this.cache.set(reference, snapshot); return snapshot; });
    this.inFlight.set(reference, read);
    try { return await read; } finally { this.inFlight.delete(reference); }
  }

  private async read(reference: Reference, fetcher: typeof fetch): Promise<MarketSnapshot> {
    const expected = references[reference];
    const hours = this.config.hours ?? MARKET_HISTORY_HOURS;
    if (!Number.isSafeInteger(hours) || hours < 2 || hours > 999) throw new ServiceError('MISSING_HISTORY', 'Invalid history policy');
    const pro = this.config.tier === 'pro';
    const root = `https://${pro ? 'pro-api' : 'api'}.coingecko.com/api/v3/onchain/networks/solana/tokens/${expected.mint}`;
    const init = { headers: { 'user-agent': UPSTREAM_USER_AGENT,
      ...(this.config.apiKey ? { [pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: this.config.apiKey } : {}) } };
    const end = Math.floor(this.clock() / 3_600_000) * 3600;
    // Token-selected USDC pools rotate. Pin the liquid SOL/USDC pool,
    // request USDC explicitly and verify its returned base mint below.
    const chart = new URL(reference === 'USDC'
      ? root.replace('/tokens/' + expected.mint, '/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE/ohlcv/hour')
      : root + '/ohlcv/hour');
    chart.search = new URLSearchParams({ aggregate: '1', limit: String(hours + 1), before_timestamp: String(end),
      currency: 'usd', include_empty_intervals: 'false' }).toString();
    if (reference === 'USDC') chart.searchParams.set('token', expected.mint);
    const [token, candles] = await Promise.all([
      validatedJson(fetcher, new URL(root), tokenData, init, this.timeoutMs),
      validatedJson(fetcher, chart, history, init, this.timeoutMs),
    ]);
    const attrs = token.data.attributes;
    if (!publicKey(attrs.address) || attrs.address !== expected.mint || token.data.id !== `solana_${expected.mint}`
      || attrs.coingecko_coin_id !== expected.id || candles.meta.base.address !== expected.mint
      || candles.meta.base.coingecko_coin_id !== expected.id)
      throw new ServiceError('UNSUPPORTED_ASSET', 'Market network or mint does not match the allowlist');
    let marketAt = Number(attrs.last_trade_timestamp) * 1000;
    // Some token metadata responses omit trade time. Verify a matching recent
    // trade independently, keeping the aggregate token price for valuation.
    if (attrs.last_trade_timestamp === undefined) {
      const feed = await validatedJson(fetcher, new URL(root + '/trades'), trades, init, this.timeoutMs);
      const first = latestTrade.safeParse(feed.data[0]);
      if (!first.success) throw new ServiceError('SERVICE_UNAVAILABLE', 'Missing timestamped trade');
      const trade = first.data.attributes;
      const from = trade.from_token_address === expected.mint;
      const to = trade.to_token_address === expected.mint;
      const observed = from ? trade.price_from_in_usd : trade.price_to_in_usd;
      if (from === to || !observed || Math.abs(Number(observed) / Number(attrs.price_usd) - 1) > 0.05)
        throw new ServiceError('STALE_DATA', 'Trade cannot corroborate the quoted token price');
      marketAt = Date.parse(trade.block_timestamp);
    }
    const fetchedAt = this.clock();
    if (!Number.isFinite(marketAt) || marketAt > fetchedAt || fetchedAt - marketAt > MAX_MARKET_AGE_MS || Math.floor(fetchedAt / 3_600_000) * 3600 !== end)
      throw new ServiceError('STALE_DATA', 'Reference observation is stale or ahead of clock');
    const bars = candles.data.attributes.ohlcv_list;
    let previous = Infinity;
    const completed: number[] = [];
    for (const [start, open, high, low, close, volume] of bars) {
      if (start >= previous || start > end || start % 3600 !== 0 || high < Math.max(open, close, low) || low > Math.min(open, close))
        throw new ServiceError('MISSING_HISTORY', 'Historical candle ordering or bounds are invalid');
      previous = start;
      if (start === end) continue;
      if (start !== end - (completed.length + 1) * 3600 || volume <= 0)
        throw new ServiceError('MISSING_HISTORY', 'Completed hourly candles are missing');
      completed.push(close);
    }
    if (completed.length < hours) throw new ServiceError('MISSING_HISTORY', 'Not enough completed hourly candles');
    const closes = Object.freeze(completed.slice(0, hours).reverse());
    return Object.freeze({ reference, mint: attrs.address, priceUsd: attrs.price_usd, reserveUsd: attrs.total_reserve_in_usd,
      volume24hUsd: attrs.volume_usd.h24, marketAt, fetchedAt, latestCloseAt: end * 1000, closes });
  }
}
