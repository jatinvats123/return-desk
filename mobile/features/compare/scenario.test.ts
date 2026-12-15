// No mocks. Exact scenario math and every decision branch, on the kit's real comparison shape.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Quote } from '@/features/quote/quote'
import { DepositComparison, parseComparison } from './compare'
import { applyDrop, barPercent, compareDecimal, decide, describeGap, DROPS, scenarioFor } from './scenario'

const RAW = readFileSync(join(__dirname, '..', '..', '..', 'demo', 'compare-example.json'), 'utf8')
const base = parseComparison(JSON.parse(RAW), { deskId: 'desk1', assetId: 'PB-07', reference: 'SKR' })

function withTerms(short: Partial<Quote>, overnight: Partial<Quote> = {}): DepositComparison {
  return { ...base, short: { ...base.short, ...short }, overnight: { ...base.overnight, ...overnight } }
}

describe('exact scenario arithmetic', () => {
  it('scales by (100 − drop)/100 without rounding', () => {
    expect(applyDrop('42.000000', 0)).toBe('42.00000000')
    expect(applyDrop('42.000000', 10)).toBe('37.80000000')
    expect(applyDrop('40.656304', 30)).toBe('28.45941280')
    expect(applyDrop('0.000001', 30)).toBe('0.00000070')
    expect(applyDrop('18446744073709.551615', 20)).toBe('14757395258967.64129200')
  })

  it('compares unrounded values', () => {
    expect(compareDecimal('36.00000001', '36')).toBe(1)
    expect(compareDecimal('35.99999999', '36.000000')).toBe(-1)
    expect(compareDecimal('36.00000000', '36')).toBe(0)
  })

  it('is honest at and around the desk minimum', () => {
    expect(describeGap('36.00000000', '36.000000')).toMatchObject({
      kind: 'equal',
      text: 'exactly at the desk minimum',
    })
    expect(describeGap('36.00000001', '36.000000').text).toBe('less than $0.01 above the desk minimum')
    expect(describeGap('35.99600000', '36.000000').text).toBe('less than $0.01 below the desk minimum')
    expect(describeGap('35.99500000', '36.000000').text).toBe('$0.01 below the desk minimum')
    expect(describeGap('40.656304', '36.000000')).toMatchObject({
      kind: 'above',
      exact: '4.656304',
      text: '$4.66 above the desk minimum',
    })
  })

  it('bars are exact percentages, clamped', () => {
    expect(barPercent('36', '42.000000')).toBe(85.71)
    expect(barPercent('50', '42')).toBe(100)
    expect(barPercent('0', '42')).toBe(0)
  })
})

describe('price scenarios on one snapshot', () => {
  it('0% equals the factual figures and units due back never change', () => {
    const zero = scenarioFor(base, 0)
    expect(zero.mark).toBe('42.00000000')
    expect(
      zero.terms.map((t) =>
        compareDecimal(t.stressedWorst!, [base.short, base.overnight][zero.terms.indexOf(t)].worstEndUsd),
      ),
    ).toEqual([0, 0])
    for (const d of DROPS) {
      const s = scenarioFor(base, d)
      expect(s.principalRaw).toBe(base.short.principalRaw)
      expect(s.unitsBack).toBe('5,018.891619 DEMO_SKR')
    }
  })

  it('a 10% drop keeps 4 h above but not 24 h; 20% and 30% push both below', () => {
    const t10 = scenarioFor(base, 10).terms
    expect(t10.map((t) => t.stressedWorst)).toEqual(['36.59067360', '35.32152240'])
    expect(t10.map((t) => t.clears)).toEqual([true, false])
    expect(t10[0].gap!.text).toBe('$0.59 above the desk minimum')
    expect(t10[1].gap!.text).toBe('$0.68 below the desk minimum')
    const t20 = scenarioFor(base, 20).terms
    expect(t20[0]).toMatchObject({ stressedWorst: '32.52504320', clears: false })
    expect(t20[1]).toMatchObject({ stressedWorst: '31.39690880', clears: false })
    const s30 = scenarioFor(base, 30)
    expect(s30.markGap.text).toBe('$6.60 below the desk minimum')
    expect(s30.terms.every((t) => t.clears === false)).toBe(true)
  })

  it('a term that lands exactly on the floor clears (the policy refuses only below)', () => {
    const c = withTerms({ worstEndUsd: '40.000000' }, { worstEndUsd: '40.000000' })
    const t = scenarioFor(c, 10).terms[0]
    expect(t.stressedWorst).toBe('36.00000000')
    expect(t.clears).toBe(true)
    expect(t.gap!.kind).toBe('equal')
  })

  it('liquidity and data refusals are never overridden by a price scenario', () => {
    const c = withTerms(
      { eligible: false, reason: 'INSUFFICIENT_LIQUIDITY' },
      { eligible: false, reason: 'INSUFFICIENT_LIQUIDITY' },
    )
    for (const d of DROPS) {
      const s = scenarioFor(c, d)
      expect(s.terms.every((t) => t.clears === null && t.stressedWorst === null && t.blockedBy)).toBe(true)
    }
    expect(scenarioFor(withTerms({ eligible: false, reason: 'MISSING_HISTORY' }), 0).terms[0].clears).toBeNull()
  })
})

describe('plain-language decision from the service flags', () => {
  it('both pass: choose the time, same deposit, measured difference, never "cheaper"', () => {
    const d = decide(base)
    expect(d.title).toBe('Both terms qualify. Choose the time you need.')
    expect(d.body).toContain('same 5,018.891619 DEMO_SKR')
    expect(d.body).toContain('$1.41 lower ($39.25 vs $40.66)')
    expect(d.body).not.toMatch(/cheap/i)
    expect(d.eligibleTerms).toEqual([4, 24])
  })

  it('equal history says so', () => {
    expect(decide(withTerms({ worstEndUsd: '39.000000' }, { worstEndUsd: '39.000000' })).body).toContain(
      'same worst past end value',
    )
  })

  it('one passes: names the specific constraint on the other', () => {
    const d = decide(withTerms({}, { eligible: false, reason: 'DURATION_RISK', worstEndUsd: '35.990000' }))
    expect(d.title).toBe('Only 4 hours qualifies right now.')
    expect(d.body).toBe(
      '24 hours was refused because its worst past end value over 28 h, $35.99, is $0.01 below the desk minimum.',
    )
    expect(d.eligibleTerms).toEqual([4])
    const just = decide(withTerms({}, { eligible: false, reason: 'DURATION_RISK', worstEndUsd: '35.999999' }))
    expect(just.body).toContain('less than $0.01 below')
  })

  it('neither passes: no SKR option qualifies, with each reason', () => {
    const d = decide(
      withTerms(
        { eligible: false, reason: 'INSUFFICIENT_LIQUIDITY' },
        { eligible: false, reason: 'INSUFFICIENT_LIQUIDITY' },
      ),
    )
    expect(d.title).toBe('No SKR option currently qualifies.')
    expect(d.body).toMatch(
      /4 hours: the separate liquidity check failed.*24 hours: the separate liquidity check failed/,
    )
    expect(d.eligibleTerms).toEqual([])
  })
})
