import { ServiceError, type CompareQuery, type Comparison, type Query, type Quote } from './contract.js';
import { MARKET_HISTORY_HOURS, MAX_MARKET_AGE_MS, practiceMints, references, type MarketSnapshot, type Reference } from './market.js';
import { ROUTE_AGE_MS, type Route } from './route.js';

const units = 1_000_000n;
const precision = 10n ** 18n;
const maxU64 = 0xffffffffffffffffn;
const usd = (amount: bigint) => `${amount / units}.${String(amount % units).padStart(6, '0')}`;

// Convert a validated USD observation to integer 10^-18 USD, rounded down.
// OHLCV uses JSON numbers. Their shortest decimal form preserves the parsed value.
function fixed(value: string | number): bigint {
  const parts = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(value));
  if (!parts) throw new ServiceError('SERVICE_UNAVAILABLE', 'Invalid market decimal');
  const decimals = parts[2] ?? '';
  const exponent = 18 + Number(parts[3] ?? 0) - decimals.length;
  const integer = BigInt(parts[1] + decimals);
  return exponent >= 0 ? integer * 10n ** BigInt(exponent) : integer / 10n ** BigInt(-exponent);
}
const ceilDivide = (a: bigint, b: bigint) => (a + b - 1n) / b;
type Policy = { version: string; graceHours: number; resolutionHours: number; targetUsd: bigint; replacementUsd: bigint;
  floorUsd: bigint; usdcPrincipal: bigint; minReserveUsd: bigint; minVolumeUsd: bigint; minimumRouteBps: bigint;
  minWindows: number; returnPoint: string };
export const pilotPolicy: Readonly<Policy> = Object.freeze({ version: 'pilot-risk-v1', graceHours: 2, resolutionHours: 2,
  targetUsd: 42n * units, replacementUsd: 40n * units, floorUsd: 36n * units,
  usdcPrincipal: 42n * units, minReserveUsd: 10_000n * precision, minVolumeUsd: 1_000n * precision,
  minimumRouteBps: 9500n, minWindows: 48, returnPoint: 'Hall A • Help desk' });
type Market = (reference: Reference) => Promise<MarketSnapshot>;
type RouteProvider = (size: string) => Promise<Route>;
type Config = { skrMint: string; usdcMint: string; verifyMint: (mint: string) => Promise<void>;
  market: Market; route: RouteProvider; clock?: () => number; policy?: Readonly<Policy> };

function verifyObservation(value: MarketSnapshot, expected: Reference, now: number) {
  if (value.reference !== expected || value.mint !== references[expected].mint)
    throw new ServiceError('UNSUPPORTED_ASSET', 'Reference and market mint differ');
  if (!Number.isSafeInteger(value.marketAt) || !Number.isSafeInteger(value.fetchedAt) || value.marketAt > value.fetchedAt
    || value.fetchedAt > now || now - value.marketAt > MAX_MARKET_AGE_MS)
    throw new ServiceError('STALE_DATA', 'Reference observation is stale');
}
function lowerEstimate(prices: readonly bigint[], horizon: number, minimumWindows: number, value: bigint) {
  if (prices.length < horizon + minimumWindows)
    throw new ServiceError('MISSING_HISTORY', 'Too few completed closes for this horizon');
  let estimated = value;
  for (let i = horizon; i < prices.length; ++i) {
    const scenario = value * prices[i] / prices[i - horizon];
    if (scenario < estimated) estimated = scenario;
  }
  return estimated;
}

export function pricing(config: Config) {
  const mints = practiceMints(config.skrMint, config.usdcMint);
  const policy = config.policy ?? pilotPolicy;
  const clock = config.clock ?? Date.now;
  async function evaluate(query: Omit<Query, 'termHours'>, terms: readonly Query['termHours'][]): Promise<Quote[]> {
    // Keep the read results in this request. Both terms consume the same snapshots
    // and the same size-bound route, with no cross-request pending I/O.
    await config.verifyMint(mints[query.reference]);
    const [reference, usdc] = await Promise.all([config.market(query.reference),
      query.reference === 'SKR' ? config.market('USDC') : undefined]);
    const initial = clock();
    verifyObservation(reference, query.reference, initial);
    if (usdc) verifyObservation(usdc, 'USDC', initial);
    const spot = fixed(reference.priceUsd);
    if (!spot) throw new ServiceError('SERVICE_UNAVAILABLE', 'Reference price is below supported precision');
    const principal = query.reference === 'SKR' ? ceilDivide(policy.targetUsd * precision, spot) : policy.usdcPrincipal;
    if (principal <= 0n || principal > maxU64) throw new ServiceError('SERVICE_UNAVAILABLE', 'Practice principal exceeds token limits');
    const mark = principal * spot / precision;
    const completedHour = Math.floor(initial / 3_600_000) * 3_600_000;
    if (usdc && (reference.latestCloseAt !== completedHour || usdc.latestCloseAt !== completedHour
      || reference.closes.length !== MARKET_HISTORY_HOURS || usdc.closes.length !== MARKET_HISTORY_HOURS))
      throw new ServiceError('MISSING_HISTORY', 'Completed hourly history is incomplete');
    const prices = usdc && reference.closes.map(close => {
      const price = Number.isFinite(close) && close > 0 ? fixed(close) : 0n;
      if (price <= 0n) throw new ServiceError('MISSING_HISTORY', 'Invalid completed hourly close');
      return price;
    });
    const estimates = terms.map(termHours => {
      const windowHours = termHours + policy.graceHours + policy.resolutionHours;
      const worst = prices ? lowerEstimate(prices, windowHours, policy.minWindows, mark) : mark;
      return { termHours, windowHours, worst };
    });
    let marketAt = usdc ? Math.min(reference.marketAt, usdc.marketAt) : reference.marketAt;
    let deadline = marketAt + MAX_MARKET_AGE_MS;
    let enoughLiquidity = true;
    if (usdc) {
      // Thin published reserve or volume is already a complete liquidity refusal.
      enoughLiquidity = fixed(reference.reserveUsd) >= policy.minReserveUsd && fixed(reference.volume24hUsd) >= policy.minVolumeUsd;
      if (enoughLiquidity) {
        const inputRaw = principal.toString();
        const route = await config.route(inputRaw);
        if (route.inputRaw !== inputRaw || !/^(0|[1-9]\d{0,19})$/.test(route.minimumOutRaw)
          || BigInt(route.minimumOutRaw) > maxU64)
          throw new ServiceError('SERVICE_UNAVAILABLE', 'Indicative route input or minimum is invalid');
        const now = clock();
        if (!Number.isSafeInteger(route.observedAt) || route.observedAt > now || now - route.observedAt > ROUTE_AGE_MS)
          throw new ServiceError('STALE_DATA', 'Indicative route is stale');
        const minimumUsd = BigInt(route.minimumOutRaw) * fixed(usdc.priceUsd) / precision;
        if (minimumUsd * 10_000n > mark * 10_500n)
          throw new ServiceError('SERVICE_UNAVAILABLE', 'Indicative minimum conflicts with CoinGecko marks');
        enoughLiquidity = minimumUsd >= policy.floorUsd && minimumUsd * 10_000n >= mark * policy.minimumRouteBps;
        marketAt = Math.min(marketAt, route.observedAt);
        deadline = Math.min(marketAt + MAX_MARKET_AGE_MS, route.observedAt + ROUTE_AGE_MS);
      }
    }
    const now = clock();
    verifyObservation(reference, query.reference, now);
    if (usdc) verifyObservation(usdc, 'USDC', now);
    if (usdc && completedHour !== Math.floor(now / 3_600_000) * 3_600_000)
      throw new ServiceError('MISSING_HISTORY', 'Completed hour changed while preparing the quote');
    const expiry = Math.floor(Math.min(deadline, now + 60_000) / 1000) * 1000;
    if (expiry <= now) throw new ServiceError('STALE_DATA', 'Reference data expired while preparing the quote');
    return estimates.map(({ termHours, windowHours, worst }) => {
      const reason = !enoughLiquidity ? 'INSUFFICIENT_LIQUIDITY' : worst < policy.floorUsd ? 'DURATION_RISK' : 'WITHIN_POLICY';
      return { ...query, termHours, version: 1, mode: 'live_reference_devnet', cluster: 'devnet',
        testAsset: query.reference === 'SKR' ? 'DEMO_SKR' : 'DEMO_USDC', decimals: 6, principalRaw: principal.toString(), feeRaw: '0',
        marketValueUsd: usd(mark), replacementUsd: usd(policy.replacementUsd), worstEndUsd: usd(worst), minAcceptedEndUsd: usd(policy.floorUsd),
        windowHours, graceHours: policy.graceHours, resolutionHours: policy.resolutionHours,
        eligible: reason === 'WITHIN_POLICY', reason, source: query.reference === 'SKR'
          ? 'CoinGecko Solana market reference and Jupiter indicative liquidity; practice only'
          : 'CoinGecko Solana USDC market reference; fixed practice units, no fiat guarantee',
        marketAt: new Date(marketAt).toISOString(), expiresAt: new Date(expiry).toISOString(),
        policyVersion: policy.version, returnPoint: policy.returnPoint };
    });
  }
  async function quote({ termHours, ...query }: Query): Promise<Quote> {
    const [result] = await evaluate(query, [termHours]);
    return result;
  }
  async function compare(query: CompareQuery): Promise<Comparison> {
    const [short, overnight] = await evaluate(query, [4, 24]);
    return { version: 1, mode: 'live_reference_devnet', short, overnight };
  }
  return Object.assign(quote, { compare });
}
