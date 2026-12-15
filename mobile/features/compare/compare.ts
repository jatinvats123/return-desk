// Read-only 4h/24h deposit comparison (GET /v1/compare). Both children are Quote v1 objects priced from ONE
// observation set; anything that suggests two different observations is refused. Nothing here can be signed.
import { Reference } from '@/constants/desk-config'
import { parseQuote, Quote, QuoteError, QuoteMode } from '@/features/quote/quote'

export interface DepositComparison {
  version: 1
  mode: QuoteMode
  short: Quote
  overnight: Quote
}

export interface CompareRequest {
  deskId: string
  assetId: string
  reference: Reference
}

const TOP_FIELDS = new Set(['version', 'mode', 'short', 'overnight'])

/** Fields that must be identical in both children: one snapshot, one policy, one deposit amount. */
const SHARED: (keyof Quote)[] = [
  'version',
  'mode',
  'deskId',
  'assetId',
  'reference',
  'cluster',
  'testAsset',
  'decimals',
  'principalRaw',
  'feeRaw',
  'marketValueUsd',
  'replacementUsd',
  'minAcceptedEndUsd',
  'graceHours',
  'resolutionHours',
  'source',
  'marketAt',
  'expiresAt',
  'policyVersion',
  'returnPoint',
]

export function parseComparison(input: unknown, request: CompareRequest): DepositComparison {
  const bad = (field: string): never => {
    throw new QuoteError('invalid', `The comparison is incomplete or inconsistent (${field}).`)
  }
  if (request.reference !== 'SKR') bad('reference')
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('body')
  const c = input as Record<string, unknown>
  for (const key of Object.keys(c)) if (!TOP_FIELDS.has(key)) bad(key)
  if (c.version !== 1) bad('version')
  const mode = c.mode === 'replay' || c.mode === 'live_reference_devnet' ? c.mode : bad('mode')
  const short = parseQuote(c.short, { ...request, termHours: 4 })
  const overnight = parseQuote(c.overnight, { ...request, termHours: 24 })
  if (short.mode !== mode || overnight.mode !== mode) bad('mode')
  for (const field of SHARED) if (String(short[field]) !== String(overnight[field])) bad(field)
  return { version: 1, mode, short, overnight }
}

/** Exact decimal subtraction on strings (no floating point): `diffDecimal('40.656304', '36')` → `4.656304`. */
export function diffDecimal(a: string, b: string): string {
  const scale = Math.max(a.split('.')[1]?.length ?? 0, b.split('.')[1]?.length ?? 0)
  const toInt = (v: string) => {
    const [w, f = ''] = v.split('.')
    return BigInt(w + f.padEnd(scale, '0'))
  }
  const d = toInt(a) - toInt(b)
  const sign = d < 0n ? '-' : ''
  const abs = (d < 0n ? -d : d).toString().padStart(scale + 1, '0')
  return scale ? `${sign}${abs.slice(0, -scale)}.${abs.slice(-scale)}` : `${sign}${abs}`
}

/** `$4.66` style display, rounded half up to cents from the exact string. */
export function usd(value: string): string {
  const negative = value.startsWith('-')
  const [w, f = ''] = value.replace('-', '').split('.')
  const cents = BigInt(w + (f + '000').slice(0, 3))
  const rounded = (cents + 5n) / 10n
  const text = `${rounded / 100n}.${(rounded % 100n).toString().padStart(2, '0')}`
  return `${negative && rounded !== 0n ? '-' : ''}$${text}`
}

export interface TermRisk {
  quote: Quote
  /** Worst historical end value minus the desk minimum, exact. Negative means below the minimum. */
  margin: string
  above: boolean
}

export function termRisk(quote: Quote): TermRisk {
  const margin = diffDecimal(quote.worstEndUsd, quote.minAcceptedEndUsd)
  return { quote, margin, above: !margin.startsWith('-') }
}
