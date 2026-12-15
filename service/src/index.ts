import { Hono } from 'hono';
import { comparisonSchema, parseCompareQuery, parseQuery, quoteSchema, ServiceError,
  type CompareQuery, type Comparison, type Query, type Quote } from './contract.js';
import { runtime, type Bindings } from './runtime.js';
import type { LoanProvider } from './loans.js';

export type QuoteProvider = (query: Query) => Promise<Quote>;
type CompareProvider = (query: CompareQuery) => Promise<Comparison>;
export function createApp(provider?: QuoteProvider, loanProvider?: LoanProvider, useRuntime = false, compareProvider?: CompareProvider) {
  const app = new Hono<{ Bindings: Bindings }>();
  let concurrent = 0;
  app.use('*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff'); });
  app.use('/v1/*', async (c, next) => {
    if (c.req.url.length > 2048) throw new ServiceError('INVALID_INPUT', 'Query too long', 400);
    if (concurrent >= 8) return c.json({ error: { code: 'RATE_LIMITED', message: 'Try again shortly' } }, 429, { 'Retry-After': '10' });
    concurrent++;
    try {
      const ip = c.req.header('CF-Connecting-IP');
      const limiter = c.env?.REQUEST_LIMITER;
      if (c.env?.PUBLIC_JUDGE === 'true') {
        if (new URL(c.req.url).protocol !== 'https:') throw new ServiceError('INVALID_INPUT', 'HTTPS is required', 400);
        if (!limiter) throw new ServiceError('SERVICE_UNAVAILABLE', 'Public rate limiting is unavailable');
      }
      if (limiter && (!ip || !(await limiter.limit({ key: ip })).success))
        return c.json({ error: { code: 'RATE_LIMITED', message: 'Try again shortly' } }, 429, { 'Retry-After': '60' });
      if (c.env?.PUBLIC_JUDGE === 'true' && ['GET', 'HEAD'].includes(c.req.method) && ['/v1/quote', '/v1/compare'].includes(c.req.path)) {
        const pricingLimiter = c.env.PRICING_LIMITER;
        if (!pricingLimiter) throw new ServiceError('SERVICE_UNAVAILABLE', 'Pricing rate limiting is unavailable');
        if (!(await pricingLimiter.limit({ key: 'pricing' })).success)
          return c.json({ error: { code: 'RATE_LIMITED', message: 'Try again shortly' } }, 429, { 'Retry-After': '60' });
      }
      await next();
    } finally { concurrent--; }
  });
  app.get('/health', c => c.json({ ok: true, service: 'return-desk-service', mode: 'live_reference_devnet', signingEnabled: false }));
  app.get('/v1/quote', async c => {
    const query = parseQuery(new URL(c.req.url));
    const quote = provider ?? (useRuntime ? runtime(c.env).quote : undefined);
    if (!quote) throw new ServiceError('SERVICE_UNAVAILABLE', 'Live pricing is not configured');
    const result = quoteSchema.safeParse(await quote(query));
    if (!result.success) throw new ServiceError('SERVICE_UNAVAILABLE', 'Invalid quote snapshot');
    const q = result.data;
    if (q.deskId !== query.deskId || q.assetId !== query.assetId || q.termHours !== query.termHours || q.reference !== query.reference
      || (useRuntime && q.mode !== 'live_reference_devnet'))
      throw new ServiceError('SERVICE_UNAVAILABLE', 'Quote binding mismatch');
    return c.json(q);
  });
  app.get('/v1/compare', async c => {
    const query = parseCompareQuery(new URL(c.req.url));
    const compare = compareProvider ?? (useRuntime ? runtime(c.env).compare : undefined);
    if (!compare) throw new ServiceError('SERVICE_UNAVAILABLE', 'Live pricing is not configured');
    const result = comparisonSchema.safeParse(await compare(query));
    if (!result.success || result.data.short.deskId !== query.deskId || result.data.short.assetId !== query.assetId
      || (useRuntime && result.data.mode !== 'live_reference_devnet'))
      throw new ServiceError('SERVICE_UNAVAILABLE', 'Invalid comparison snapshot');
    if (useRuntime && Date.parse(result.data.short.expiresAt) <= Date.now())
      throw new ServiceError('STALE_DATA', 'Comparison expired while preparing the response');
    return c.json(result.data);
  });
  app.get('/v1/loan', async c => {
    const params = new URL(c.req.url).searchParams;
    const deskId = params.get('deskId');
    const assetId = params.get('assetId') ?? '';
    const loanId = params.get('loanId') ?? '';
    if ([...params].length !== 3 || deskId !== 'desk1' || !/^PB-(0[1-9]|10)$/.test(assetId)
      || !/^[0-9a-f]{64}$/.test(loanId) || /^0+$/.test(loanId))
      throw new ServiceError('INVALID_INPUT', 'Expected desk1, PB-01..PB-10 and a nonzero loanId', 400);
    const read = loanProvider ?? (useRuntime ? runtime(c.env).loan : undefined);
    if (!read) throw new ServiceError('SERVICE_UNAVAILABLE', 'Chain reconciliation is not configured');
    return c.json(await read(assetId, loanId));
  });
  app.notFound(c => c.json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } }, 404));
  app.onError((error, c) => {
    const safe = error instanceof ServiceError ? error : new ServiceError('SERVICE_UNAVAILABLE', 'Quote service unavailable');
    return c.json({ error: { code: safe.code, message: safe.message } }, safe.status);
  });
  return app;
}
export default createApp(undefined, undefined, true);
