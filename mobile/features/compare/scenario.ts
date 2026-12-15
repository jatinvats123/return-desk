// "What if SKR drops?" Illustrative only. Every number is exact decimal arithmetic on the strings of ONE validated
// comparison; nothing is fetched per tap, nothing is extrapolated across durations and nothing here can be signed.
//
// Method (matches service/src/policy.ts): the service estimates each term's worst end value as
// mark × min(close[i] / close[i − window]) over completed hourly history, and refuses a term only when that value is
// strictly below the desk floor (minAcceptedEndUsd); equal passes. A hypothetical drop d% scales today's mark, and
// therefore the same worst historical move from it, by (100 − d) / 100. Liquidity and data refusals are not price
// effects, so a scenario never overrides them. Values are compared unrounded; display rounds half up to the cent.
import { formatUnits } from '@/utils/token-units'
import { REASON_TEXT } from '@/features/quote/quote'
import type { Quote } from '@/features/quote/quote'
import { DepositComparison, diffDecimal, usd } from './compare'

export const DROPS = [0, 10, 20, 30] as const
export type Drop = (typeof DROPS)[number]

const DECIMAL = /^-?(0|[1-9]\d*)(\.\d+)?$/

function toInt(value: string, scale: number): bigint {
  if (!DECIMAL.test(value)) throw new Error(`Not a decimal: ${value}`)
  const negative = value.startsWith('-')
  const [w, f = ''] = value.replace('-', '').split('.')
  if (f.length > scale) throw new Error('Scale too small')
  const n = BigInt(w + f.padEnd(scale, '0'))
  return negative ? -n : n
}

const scaleOf = (v: string) => v.split('.')[1]?.length ?? 0

/** Exact `value × (100 − drop) / 100` as a decimal string (two more decimal places, never rounded). */
export function applyDrop(value: string, drop: Drop): string {
  const s = scaleOf(value)
  const n = toInt(value, s) * BigInt(100 - drop)
  const scale = s + 2
  const negative = n < 0n
  const abs = (negative ? -n : n).toString().padStart(scale + 1, '0')
  return `${negative ? '-' : ''}${abs.slice(0, -scale)}.${abs.slice(-scale)}`
}

/** Sign of a − b, exact. */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const scale = Math.max(scaleOf(a), scaleOf(b))
  const d = toInt(a, scale) - toInt(b, scale)
  return d < 0n ? -1 : d > 0n ? 1 : 0
}

export interface Gap {
  kind: 'above' | 'below' | 'equal'
  /** Exact signed difference value − floor. */
  exact: string
  /** Plain text, honest about sub-cent differences that would round to $0.00. */
  text: string
}

/** Describes value − floor. Zero is "exactly at"; a non-zero gap under half a cent is never shown as $0.00. */
export function describeGap(value: string, floor: string): Gap {
  const exact = diffDecimal(value, floor)
  const sign = compareDecimal(value, floor)
  if (sign === 0) return { kind: 'equal', exact, text: 'exactly at the desk minimum' }
  const kind = sign > 0 ? 'above' : 'below'
  const abs = exact.replace('-', '')
  const tiny = compareDecimal(abs, '0.005') < 0
  return {
    kind,
    exact,
    text: tiny ? `less than $0.01 ${kind} the desk minimum` : `${usd(abs)} ${kind} the desk minimum`,
  }
}

export interface ScenarioTerm {
  termHours: number
  windowHours: number
  /** Worst historical end value after the hypothetical drop. Null when a non-price refusal blocks the term. */
  stressedWorst: string | null
  gap: Gap | null
  /** stressedWorst ≥ floor. Null when the term is blocked by liquidity or data, which no price scenario changes. */
  clears: boolean | null
  blockedBy: string | null
}

export interface Scenario {
  drop: Drop
  /** Illustrative USD mark of the proposed deposit after the drop. */
  mark: string
  markGap: Gap
  floor: string
  /** The unchanged token quantity the program returns on a valid settlement, for these proposed terms. */
  principalRaw: string
  unitsBack: string
  terms: ScenarioTerm[]
}

function term(q: Quote, drop: Drop): ScenarioTerm {
  const priced = q.reason === 'WITHIN_POLICY' || q.reason === 'DURATION_RISK'
  if (!priced) {
    return {
      termHours: q.termHours,
      windowHours: q.windowHours,
      stressedWorst: null,
      gap: null,
      clears: null,
      blockedBy: REASON_TEXT[q.reason],
    }
  }
  const stressedWorst = applyDrop(q.worstEndUsd, drop)
  return {
    termHours: q.termHours,
    windowHours: q.windowHours,
    stressedWorst,
    gap: describeGap(stressedWorst, q.minAcceptedEndUsd),
    clears: compareDecimal(stressedWorst, q.minAcceptedEndUsd) >= 0,
    blockedBy: null,
  }
}

export function scenarioFor(c: DepositComparison, drop: Drop): Scenario {
  const { short, overnight } = c
  const mark = applyDrop(short.marketValueUsd, drop)
  return {
    drop,
    mark,
    markGap: describeGap(mark, short.minAcceptedEndUsd),
    floor: short.minAcceptedEndUsd,
    principalRaw: short.principalRaw,
    unitsBack: `${formatUnits(short.principalRaw, short.decimals)} ${short.testAsset}`,
    terms: [term(short, drop), term(overnight, drop)],
  }
}

export interface Decision {
  tone: 'success' | 'warn' | 'error'
  title: string
  body: string
  /** Terms the service actually found eligible: the only ones offered as a fresh quote in Borrow. */
  eligibleTerms: (4 | 24)[]
}

function refusal(q: Quote): string {
  if (q.reason === 'DURATION_RISK') {
    const gap = describeGap(q.worstEndUsd, q.minAcceptedEndUsd)
    return `its worst past end value over ${q.windowHours} h, ${usd(q.worstEndUsd)}, is ${gap.text}`
  }
  return BECAUSE[q.reason]
}

const BECAUSE: Record<Quote['reason'], string> = {
  WITHIN_POLICY: 'it is within policy',
  DURATION_RISK: 'its worst past end value is below the desk minimum',
  INSUFFICIENT_LIQUIDITY:
    "the separate liquidity check failed: Jupiter's indicative route for this deposit size was too thin",
  UNSUPPORTED_ASSET: 'this item or token is not supported',
  STALE_DATA: 'the market data was out of date',
  MISSING_HISTORY: 'there was not enough completed price history for its window',
  SERVICE_UNAVAILABLE: 'the price service was unavailable',
}

/** Plain-language decision from the service's own eligible flags and reasons. Never "cheaper": the deposit is equal. */
export function decide(c: DepositComparison): Decision {
  const { short: s, overnight: o } = c
  const units = `${formatUnits(s.principalRaw, s.decimals)} ${s.testAsset}`
  const eligibleTerms = ([s, o] as Quote[]).filter((q) => q.eligible).map((q) => q.termHours as 4 | 24)
  if (s.eligible && o.eligible) {
    const cmp = compareDecimal(o.worstEndUsd, s.worstEndUsd)
    const diff = usd(diffDecimal(s.worstEndUsd, o.worstEndUsd).replace('-', ''))
    const history =
      cmp === 0
        ? 'Both had the same worst past end value.'
        : `Over its longer ${o.windowHours} h window, 24 hours' worst past end value was ${diff} ${cmp < 0 ? 'lower' : 'higher'} (${usd(o.worstEndUsd)} vs ${usd(s.worstEndUsd)}).`
    return {
      tone: 'success',
      title: 'Both terms qualify. Choose the time you need.',
      body: `The deposit is the same ${units} either way. ${history}`,
      eligibleTerms,
    }
  }
  if (s.eligible || o.eligible) {
    const [ok, no] = s.eligible ? [s, o] : [o, s]
    return {
      tone: 'warn',
      title: `Only ${ok.termHours} hours qualifies right now.`,
      body: `${no.termHours} hours was refused because ${refusal(no)}.`,
      eligibleTerms,
    }
  }
  return {
    tone: 'error',
    title: 'No SKR option currently qualifies.',
    body: `4 hours: ${refusal(s)}. 24 hours: ${refusal(o)}.`,
    eligibleTerms,
  }
}

/** Bar length in percent of `max`, exact integer math, clamped to 0–100. */
export function barPercent(value: string, max: string): number {
  const scale = Math.max(scaleOf(value), scaleOf(max))
  const v = toInt(value, scale)
  const m = toInt(max, scale)
  if (m <= 0n || v <= 0n) return 0
  const p = Number((v * 10_000n) / m) / 100
  return Math.min(100, p)
}
