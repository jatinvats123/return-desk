import { DESKS, Reference, TEST_ASSETS, TERM_HOURS, TermHours } from '@/constants/desk-config'
import { isRawAmount } from '@/utils/token-units'

export const QUOTE_REASONS = [
  'WITHIN_POLICY',
  'DURATION_RISK',
  'INSUFFICIENT_LIQUIDITY',
  'UNSUPPORTED_ASSET',
  'STALE_DATA',
  'MISSING_HISTORY',
  'SERVICE_UNAVAILABLE',
] as const
export type QuoteReason = (typeof QUOTE_REASONS)[number]

/** `replay` is the labelled fixture mode and can never authorize a signature. */
export type QuoteMode = 'replay' | 'live_reference_devnet'

/** The price service response shape (demo/fixtures.json, pilot contract v1). */
export interface Quote {
  version: 1
  mode: QuoteMode
  deskId: string
  assetId: string
  termHours: TermHours
  graceHours: number
  resolutionHours: number
  reference: Reference
  cluster: 'devnet'
  testAsset: string
  decimals: number
  principalRaw: string
  feeRaw: string
  marketValueUsd: string
  replacementUsd: string
  windowHours: number
  worstEndUsd: string
  minAcceptedEndUsd: string
  eligible: boolean
  reason: QuoteReason
  source: string
  marketAt: string
  expiresAt: string
  policyVersion: string
  returnPoint: string
}

export interface QuoteRequest {
  deskId: string
  assetId: string
  termHours: TermHours
  reference: Reference
}

export type QuoteErrorCode = 'invalid' | 'unavailable' | 'bad-request'

export class QuoteError extends Error {
  constructor(
    readonly code: QuoteErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'QuoteError'
  }
}

const QUOTE_FIELDS = new Set([
  'version',
  'mode',
  'deskId',
  'assetId',
  'termHours',
  'graceHours',
  'resolutionHours',
  'reference',
  'cluster',
  'testAsset',
  'decimals',
  'principalRaw',
  'feeRaw',
  'marketValueUsd',
  'replacementUsd',
  'windowHours',
  'worstEndUsd',
  'minAcceptedEndUsd',
  'eligible',
  'reason',
  'source',
  'marketAt',
  'expiresAt',
  'policyVersion',
  'returnPoint',
])
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
const DECIMAL = /^(0|[1-9]\d*)(\.\d+)?$/

/**
 * Strictly validates an untrusted quote for the request it answers. Anything unknown, incomplete or inconsistent is
 * refused, never patched up.
 */
export function parseQuote(input: unknown, request: QuoteRequest): Quote {
  const bad = (field: string): never => {
    throw new QuoteError('invalid', `The quote is incomplete or inconsistent (${field}).`)
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('body')
  const q = input as Record<string, unknown>
  // Unknown fields are refused, like the service's strict schema: nothing unexpected is silently carried along.
  for (const key of Object.keys(q)) if (!QUOTE_FIELDS.has(key)) bad(key)
  const str = (k: string) => (typeof q[k] === 'string' && (q[k] as string).length > 0 ? (q[k] as string) : bad(k))
  const int = (k: string) => (Number.isInteger(q[k]) && (q[k] as number) >= 0 ? (q[k] as number) : bad(k))
  const raw = (k: string) => (isRawAmount(q[k]) ? (q[k] as string) : bad(k))
  const dec = (k: string) => (typeof q[k] === 'string' && DECIMAL.test(q[k] as string) ? (q[k] as string) : bad(k))
  const time = (k: string) => {
    const v = str(k)
    return ISO_UTC.test(v) && !Number.isNaN(Date.parse(v)) ? v : bad(k)
  }

  if (q.version !== 1) bad('version')
  const mode = q.mode === 'replay' || q.mode === 'live_reference_devnet' ? q.mode : bad('mode')
  const termHours = TERM_HOURS.includes(q.termHours as TermHours) ? (q.termHours as TermHours) : bad('termHours')
  const reference = q.reference === 'SKR' || q.reference === 'USDC' ? q.reference : bad('reference')
  const reason = QUOTE_REASONS.includes(q.reason as QuoteReason) ? (q.reason as QuoteReason) : bad('reason')
  if (typeof q.eligible !== 'boolean') bad('eligible')
  if (q.cluster !== 'devnet') bad('cluster')

  const quote: Quote = {
    version: 1,
    mode,
    deskId: str('deskId'),
    assetId: str('assetId'),
    termHours,
    graceHours: int('graceHours'),
    resolutionHours: int('resolutionHours'),
    reference,
    cluster: 'devnet',
    testAsset: str('testAsset'),
    decimals: int('decimals'),
    principalRaw: raw('principalRaw'),
    feeRaw: raw('feeRaw'),
    marketValueUsd: dec('marketValueUsd'),
    replacementUsd: dec('replacementUsd'),
    windowHours: int('windowHours'),
    worstEndUsd: dec('worstEndUsd'),
    minAcceptedEndUsd: dec('minAcceptedEndUsd'),
    eligible: q.eligible as boolean,
    reason,
    source: str('source'),
    marketAt: time('marketAt'),
    expiresAt: time('expiresAt'),
    policyVersion: str('policyVersion'),
    returnPoint: str('returnPoint'),
  }

  // It must answer exactly what was asked, for a configured desk, with the configured test mint.
  if (quote.deskId !== request.deskId) bad('deskId')
  if (quote.assetId !== request.assetId) bad('assetId')
  if (quote.termHours !== request.termHours) bad('termHours')
  if (quote.reference !== request.reference) bad('reference')
  const desk = Object.hasOwn(DESKS, quote.deskId) ? DESKS[quote.deskId] : bad('deskId')
  if (quote.returnPoint !== desk.returnPoint) bad('returnPoint')
  const asset = TEST_ASSETS[quote.reference]
  if (quote.testAsset !== asset.symbol) bad('testAsset')
  if (quote.decimals !== asset.decimals) bad('decimals')
  if (Date.parse(quote.expiresAt) <= Date.parse(quote.marketAt)) bad('expiresAt')
  if (quote.eligible !== (quote.reason === 'WITHIN_POLICY')) bad('eligible')
  // The horizon is exactly the term plus grace and resolution delays (service contract).
  if (quote.windowHours !== quote.termHours + quote.graceHours + quote.resolutionHours) bad('windowHours')
  if (BigInt(quote.principalRaw) === 0n) bad('principalRaw')
  return quote
}

export function isExpired(quote: Quote, now: number) {
  return now >= Date.parse(quote.expiresAt)
}

export type SignGate = { ok: true } | { ok: false; reason: string }

/**
 * Whether these terms may be put in front of a wallet. Replay never can. A live quote must be eligible and
 * unexpired; even then, it stays advisory until a worker commits the terms onchain.
 */
export function signGate(quote: Quote | undefined, now: number): SignGate {
  if (!quote) return { ok: false, reason: 'No quote yet.' }
  if (quote.mode !== 'live_reference_devnet') return { ok: false, reason: 'Practice replay: signing is disabled.' }
  if (!quote.eligible) return { ok: false, reason: 'This term was refused.' }
  if (isExpired(quote, now)) return { ok: false, reason: 'This quote has expired. Refresh it.' }
  return { ok: true }
}

export const REASON_TEXT: Record<QuoteReason, string> = {
  WITHIN_POLICY: 'Within policy',
  DURATION_RISK: 'Too long for current market risk. Try a shorter term.',
  INSUFFICIENT_LIQUIDITY: 'Not enough market liquidity for this deposit size.',
  UNSUPPORTED_ASSET: 'This item or token is not supported.',
  STALE_DATA: 'Market data is out of date.',
  MISSING_HISTORY: 'Not enough price history.',
  SERVICE_UNAVAILABLE: 'The price service is unavailable.',
}
