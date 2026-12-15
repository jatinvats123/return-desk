import { z } from 'zod';

export const reasons = ['WITHIN_POLICY', 'DURATION_RISK', 'INSUFFICIENT_LIQUIDITY', 'UNSUPPORTED_ASSET',
  'STALE_DATA', 'MISSING_HISTORY', 'SERVICE_UNAVAILABLE'] as const;
const decimal = z.string().max(80).regex(/^(0|[1-9]\d*)(\.\d+)?$/);
const atomic = z.string().regex(/^(0|[1-9]\d{0,19})$/)
  .pipe(z.string().refine(v => BigInt(v) > 0n && BigInt(v) <= 0xffffffffffffffffn));
export const utc = z.string().datetime({ offset: false });
const item = { deskId: z.literal('desk1'), assetId: z.string().regex(/^PB-(0[1-9]|10)$/) };
export const querySchema = z.object({
  ...item,
  termHours: z.enum(['4', '24']).transform(v => Number(v) as 4 | 24), reference: z.enum(['SKR', 'USDC']),
}).strict();
export type Query = z.infer<typeof querySchema>;
const compareQuerySchema = z.object({ ...item, reference: z.literal('SKR') }).strict();
export type CompareQuery = z.infer<typeof compareQuerySchema>;
export const quoteSchema = z.object({
  version: z.literal(1), mode: z.enum(['replay', 'live_reference_devnet']),
  deskId: z.literal('desk1'), assetId: z.string().regex(/^PB-(0[1-9]|10)$/),
  termHours: z.union([z.literal(4), z.literal(24)]), graceHours: z.number().int().min(0).max(168),
  resolutionHours: z.number().int().min(0).max(168), reference: z.enum(['SKR', 'USDC']), cluster: z.literal('devnet'),
  testAsset: z.enum(['DEMO_SKR', 'DEMO_USDC']), decimals: z.literal(6), principalRaw: atomic,
  feeRaw: z.literal('0'), marketValueUsd: decimal, replacementUsd: decimal, windowHours: z.number().int().positive(),
  worstEndUsd: decimal, minAcceptedEndUsd: decimal, eligible: z.boolean(), reason: z.enum(reasons),
  source: z.string().min(1).max(300), marketAt: utc, expiresAt: utc,
  policyVersion: z.string().regex(/^[A-Za-z0-9_.-]{1,32}$/), returnPoint: z.string().min(1).max(120),
}).strict().superRefine((q, ctx) => {
  if (q.windowHours !== q.termHours + q.graceHours + q.resolutionHours
    || q.testAsset !== (q.reference === 'SKR' ? 'DEMO_SKR' : 'DEMO_USDC')
    || q.eligible !== (q.reason === 'WITHIN_POLICY') || Date.parse(q.expiresAt) <= Date.parse(q.marketAt))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Inconsistent quote snapshot' });
});
export type Quote = z.infer<typeof quoteSchema>;
const termFields = new Set<keyof Quote>(['termHours', 'windowHours', 'worstEndUsd', 'eligible', 'reason']);
export const comparisonSchema = z.object({
  version: z.literal(1), mode: z.enum(['replay', 'live_reference_devnet']), short: quoteSchema, overnight: quoteSchema,
}).strict().superRefine(({ mode, short, overnight }, ctx) => {
  if (short.mode !== mode || short.termHours !== 4 || overnight.termHours !== 24 || short.reference !== 'SKR'
    || short.graceHours !== 2 || short.resolutionHours !== 2
    || (Object.keys(short) as (keyof Quote)[]).some(key => !termFields.has(key) && short[key] !== overnight[key]))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Inconsistent comparison snapshot' });
});
export type Comparison = z.infer<typeof comparisonSchema>;
export class ServiceError extends Error {
  constructor(readonly code: string, message: string, readonly status: 400 | 503 = 503) { super(message); }
}
function queryValues(url: URL) {
  const values: Record<string, string> = Object.create(null);
  for (const [k, v] of url.searchParams) {
    if (Object.hasOwn(values, k)) throw new ServiceError('INVALID_INPUT', 'Duplicate query parameter', 400);
    values[k] = v;
  }
  return values;
}
export function parseQuery(url: URL): Query {
  const result = querySchema.safeParse(queryValues(url));
  if (!result.success) throw new ServiceError('INVALID_INPUT', 'Expected desk1, PB-01..PB-10, termHours 4/24 and reference SKR/USDC', 400);
  return result.data;
}
export function parseCompareQuery(url: URL): CompareQuery {
  const result = compareQuerySchema.safeParse(queryValues(url));
  if (!result.success) throw new ServiceError('INVALID_INPUT', 'Expected desk1, PB-01..PB-10 and reference SKR', 400);
  return result.data;
}
