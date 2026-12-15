// Uses demo/compare-example.json (an illustrative replay) read from disk, never bundled. The fetcher is a MOCK:
// no service runs. Proves strict pairing, exact money and bounded failures.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { QuoteError } from '@/features/quote/quote'
import { diffDecimal, parseComparison, termRisk, usd } from './compare'
import { createLiveCompareAdapter } from './live-compare-adapter'

const RAW = readFileSync(join(__dirname, '..', '..', '..', 'demo', 'compare-example.json'), 'utf8')
/** The corrected kit file, parsed as is (no repair). */
const EXAMPLE = JSON.parse(RAW)
/** Negative case: the original kit bytes with the double-encoded bullet ("â€¢"), kept unchanged under test/. */
const DOUBLE_ENCODED = readFileSync(join(__dirname, '..', '..', 'test', 'compare-example-double-encoded.json'), 'utf8')
const REQUEST = { deskId: 'desk1', assetId: 'PB-07', reference: 'SKR' as const }
const clone = () => JSON.parse(JSON.stringify(EXAMPLE))

function live() {
  const c = clone()
  c.mode = c.short.mode = c.overnight.mode = 'live_reference_devnet'
  return c
}

describe('parseComparison', () => {
  it('accepts the kit example as one replay snapshot where both terms qualify', () => {
    const c = parseComparison(EXAMPLE, REQUEST)
    expect(c.mode).toBe('replay')
    expect([c.short.termHours, c.short.windowHours, c.overnight.termHours, c.overnight.windowHours]).toEqual([
      4, 8, 24, 28,
    ])
    expect(c.short.eligible && c.overnight.eligible).toBe(true)
  })

  it('accepts the corrected kit file byte-for-byte, with the exact return point', () => {
    expect(RAW).not.toMatch(/u00e2|â€/)
    expect(EXAMPLE.short.returnPoint).toBe('Hall A \u2022 Help desk')
    expect(parseComparison(JSON.parse(RAW), REQUEST).short.returnPoint).toBe('Hall A • Help desk')
  })

  it('refuses the original double-encoded bytes because the return point is mis-encoded', () => {
    expect(DOUBLE_ENCODED).toContain('\\u00e2\\u20ac\\u00a2')
    expect(DOUBLE_ENCODED.replace(/\\u00e2\\u20ac\\u00a2/g, '\\u2022')).toBe(RAW)
    expect(() => parseComparison(JSON.parse(DOUBLE_ENCODED), REQUEST)).toThrow(/returnPoint/)
  })

  it('requires matching top and child modes; live means all three are live', () => {
    expect(parseComparison(live(), REQUEST).mode).toBe('live_reference_devnet')
    const mixed = live()
    mixed.overnight.mode = 'replay'
    expect(() => parseComparison(mixed, REQUEST)).toThrow(/mode/)
    const top = clone()
    top.mode = 'live_reference_devnet'
    expect(() => parseComparison(top, REQUEST)).toThrow(/mode/)
  })

  it.each([
    ['marketAt', '2026-12-14T16:57:11.000Z'],
    ['principalRaw', '5018891620'],
    ['marketValueUsd', '42.000001'],
    ['policyVersion', 'pilot-risk-v2'],
    ['source', 'another observation'],
    ['expiresAt', '2026-12-14T16:57:59.000Z'],
  ])('refuses a pair priced from different observations (%s)', (field, value) => {
    const c = clone()
    c.overnight[field] = value
    expect(() => parseComparison(c, REQUEST)).toThrow(QuoteError)
  })

  it('refuses swapped or wrong terms, unknown fields, other assets and references other than SKR', () => {
    const swapped = clone()
    ;[swapped.short, swapped.overnight] = [swapped.overnight, swapped.short]
    expect(() => parseComparison(swapped, REQUEST)).toThrow(/termHours/)
    expect(() => parseComparison({ ...clone(), extra: 1 }, REQUEST)).toThrow(/extra/)
    expect(() => parseComparison(clone(), { ...REQUEST, assetId: 'PB-03' })).toThrow(/assetId/)
    expect(() => parseComparison(clone(), { ...REQUEST, reference: 'USDC' })).toThrow(/reference/)
    expect(() => parseComparison(null, REQUEST)).toThrow(/body/)
  })

  it('keeps a refused term with its reason', () => {
    const c = clone()
    c.overnight.eligible = false
    c.overnight.reason = 'DURATION_RISK'
    c.overnight.worstEndUsd = '35.100000'
    const parsed = parseComparison(c, REQUEST)
    expect(termRisk(parsed.overnight)).toMatchObject({ margin: '-0.900000', above: false })
  })
})

describe('exact money', () => {
  it('computes margins without floating point', () => {
    expect(diffDecimal('40.656304', '36.000000')).toBe('4.656304')
    expect(diffDecimal('39.246136', '36.000000')).toBe('3.246136')
    expect(diffDecimal('0.1', '0.3')).toBe('-0.2')
    expect(diffDecimal('36', '36.000000')).toBe('0.000000')
    expect(usd('40.656304')).toBe('$40.66')
    expect(usd('4.655')).toBe('$4.66')
    expect(usd('-0.004')).toBe('$0.00')
  })
})

describe('live compare adapter', () => {
  const ok = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

  it('asks for exactly deskId, assetId and reference and returns the parsed pair', async () => {
    const fetcher = ok(live())
    const c = await createLiveCompareAdapter('https://desk.example', fetcher as never).getComparison(REQUEST)
    expect(c.mode).toBe('live_reference_devnet')
    expect((fetcher.mock.calls[0] as unknown[])[0]).toBe(
      'https://desk.example/v1/compare?deskId=desk1&assetId=PB-07&reference=SKR',
    )
  })

  it('maps the existing error shape, oversized bodies and unreadable bodies to clear failures', async () => {
    const get = (f: unknown) => createLiveCompareAdapter('https://desk.example', f as never).getComparison(REQUEST)
    await expect(
      get(ok({ error: { code: 'STALE_DATA', message: 'Market data is stale' } }, 503)),
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: 'Market data is stale (STALE_DATA)',
    })
    await expect(get(ok({ error: { code: 'BAD', message: 'nope' } }, 400))).rejects.toMatchObject({
      code: 'bad-request',
    })
    await expect(get(vi.fn(async () => new Response('x'.repeat(40_000))))).rejects.toThrow(/too large/)
    await expect(get(vi.fn(async () => new Response('<html>')))).rejects.toThrow(/unreadable/)
    // Edge refusals without JSON bodies: clear, retryable messages, never a quote.
    await expect(get(vi.fn(async () => new Response('<html>rate limited', { status: 429 })))).rejects.toMatchObject({
      code: 'unavailable',
      message: 'The comparison service is busy (HTTP 429). Wait a moment, then try again.',
    })
    await expect(get(vi.fn(async () => new Response('Forbidden', { status: 403 })))).rejects.toThrow(/HTTP 403/)
    await expect(get(vi.fn(async () => new Response('', { status: 502 })))).rejects.toThrow(/HTTP 502/)
    await expect(
      get(ok({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Upstream rate limited' } }, 429)),
    ).rejects.toMatchObject({ code: 'unavailable', message: 'Upstream rate limited (SERVICE_UNAVAILABLE)' })
    await expect(get(vi.fn(async () => Promise.reject(new TypeError('offline'))))).rejects.toThrow(/unreachable/)
  })

  it('times out instead of waiting forever', async () => {
    vi.useFakeTimers()
    try {
      const hang = vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_, reject) => {
            init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      )
      const pending = createLiveCompareAdapter('https://desk.example', hang as never).getComparison(REQUEST)
      const assertion = expect(pending).rejects.toThrow(/in time/)
      await vi.advanceTimersByTimeAsync(20_001)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })
})
