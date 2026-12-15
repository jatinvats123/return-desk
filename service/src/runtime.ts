import { pricing } from './policy.js';
import { MarketObservations, DEVNET_GENESIS, configureDevnetRpc, practiceMints, verifyPracticeMint } from './market.js';
import { IndicativeRoute, configureMainnetRpc } from './route.js';
import { loanReader, type LoanProvider } from './loans.js';
import type { Config } from './generated/chain-client.js';
import { ServiceError, type CompareQuery, type Comparison, type Query, type Quote } from './contract.js';

type RateLimiter = { limit(input: { key: string }): Promise<{ success: boolean }> };
export type Bindings = { LIVE_QUOTES?: string; PUBLIC_JUDGE?: string; COINGECKO_API_KEY?: string; COINGECKO_TIER?: string; JUPITER_API_KEY?: string;
  DEMO_SKR_MINT?: string; DEMO_USDC_MINT?: string; CHAIN_PROGRAM_ID?: string; CHAIN_DESK_ADDRESS?: string;
  CHAIN_DESK_AUTHORITY?: string; CHAIN_WORKER?: string; SOLANA_DEVNET_RPC_URL?: string; SOLANA_MAINNET_RPC_URL?: string;
  REQUEST_LIMITER?: RateLimiter; PRICING_LIMITER?: RateLimiter };
type QuoteRead = (query: Query) => Promise<Quote>;
type CompareRead = (query: CompareQuery) => Promise<Comparison>;
type Runtime = { quote?: QuoteRead; compare?: CompareRead; loan?: LoanProvider };
const comparisonTimeoutMs = 18_000; // Leave time for transport within the phone's 20-second deadline.

// Keep only one binding set in this isolate. Never share market cache across configurations.
let last: { values: unknown[]; value: Runtime } | undefined;
export function runtime(env: Bindings = {}): Runtime {
  configureDevnetRpc(env.SOLANA_DEVNET_RPC_URL);
  configureMainnetRpc(env.SOLANA_MAINNET_RPC_URL);
  const values = [env.LIVE_QUOTES, env.COINGECKO_API_KEY, env.COINGECKO_TIER, env.JUPITER_API_KEY, env.DEMO_SKR_MINT,
    env.DEMO_USDC_MINT, env.CHAIN_PROGRAM_ID, env.CHAIN_DESK_ADDRESS, env.CHAIN_DESK_AUTHORITY, env.CHAIN_WORKER];
  if (last && last.values.every((value, i) => value === values[i])) return last.value;
  const value: Runtime = {};
  if (env.DEMO_SKR_MINT && env.DEMO_USDC_MINT) {
    const skr = env.DEMO_SKR_MINT;
    const usdc = env.DEMO_USDC_MINT;
    let chain: Config | undefined;
    if (env.CHAIN_PROGRAM_ID && env.CHAIN_DESK_ADDRESS && env.CHAIN_DESK_AUTHORITY && env.CHAIN_WORKER) {
      chain = { cluster: 'devnet', genesisHash: DEVNET_GENESIS, programId: env.CHAIN_PROGRAM_ID,
        deskAddress: env.CHAIN_DESK_ADDRESS, deskAuthority: env.CHAIN_DESK_AUTHORITY, deskId: 'desk1', worker: env.CHAIN_WORKER,
        mints: { DEMO_SKR: skr, DEMO_USDC: usdc }, practice: true, signingEnabled: false };
      value.loan = loanReader(chain);
    }
    if (env.LIVE_QUOTES === 'true' && env.COINGECKO_API_KEY && ['demo', 'pro'].includes(env.COINGECKO_TIER ?? '')) {
      const market = new MarketObservations({ apiKey: env.COINGECKO_API_KEY,
        tier: env.COINGECKO_TIER === 'pro' ? 'pro' : 'demo', coalesce: false });
      const route = new IndicativeRoute(env.JUPITER_API_KEY || '');
      const prepare = async (assetId: string, fetcher?: typeof fetch) => {
        if (!chain || !value.loan) throw new ServiceError('SERVICE_UNAVAILABLE', 'Validated desk configuration is required');
        practiceMints(skr, usdc);
        // A mint alone is insufficient. Reconcile the configured deployment and registered asset first.
        await (fetcher ? loanReader(chain, fetcher) : value.loan)(assetId);
        const indicative = fetcher ? new IndicativeRoute(env.JUPITER_API_KEY || '', fetcher) : route;
        return pricing({ skrMint: skr, usdcMint: usdc, market: r => market.get(r, fetcher), route: n => indicative.get(n),
          verifyMint: mint => verifyPracticeMint(mint, fetcher) });
      };
      value.quote = async query => (await prepare(query.assetId))(query);
      value.compare = async query => {
        const deadline = AbortSignal.timeout(comparisonTimeoutMs);
        const boundedFetch: typeof fetch = (input, init) => fetch(input, { ...init,
          signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline });
        try {
          const pair = await (await prepare(query.assetId, boundedFetch)).compare(query);
          deadline.throwIfAborted();
          return pair;
        } catch (error) {
          if (deadline.aborted) throw new ServiceError('SERVICE_UNAVAILABLE', 'Comparison timed out');
          throw error;
        }
      };
    }
  }
  last = { values, value };
  return value;
}
