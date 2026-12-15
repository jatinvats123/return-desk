import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import bundled from '@/fixtures/quotes.json'
import { liveQuote, REPLAY_4H, REPLAY_24H } from '@/test/quotes'
import { createFixtureQuoteAdapter } from './fixture-quote-adapter'
import { isExpired, parseQuote, QuoteError, QuoteRequest, signGate } from './quote'

const REQ: QuoteRequest = { deskId: 'desk1', assetId: 'PB-07', termHours: 4, reference: 'SKR' }

describe('bundled fixture', () => {
  it('is a verbatim copy of demo/fixtures.json', () => {
    const source = readFileSync(fileURLToPath(new URL('../../../demo/fixtures.json', import.meta.url)), 'utf8')
    expect(bundled).toEqual(JSON.parse(source))
  })
})

describe('parseQuote', () => {
  it('accepts both contract fixtures for their own requests', () => {
    expect(parseQuote(REPLAY_4H, REQ)).toEqual(REPLAY_4H)
    expect(parseQuote(REPLAY_24H, { ...REQ, termHours: 24 })).toEqual(REPLAY_24H)
  })

  it.each([
    ['answers another term', REPLAY_24H, REQ],
    ['answers another item', { ...REPLAY_4H, assetId: 'PB-08' }, REQ],
    ['answers another reference', REPLAY_4H, { ...REQ, reference: 'USDC' as const }],
    ['is for mainnet', { ...REPLAY_4H, cluster: 'mainnet-beta' }, REQ],
    ['claims the real token', { ...REPLAY_4H, testAsset: 'SKR' }, REQ],
    ['uses a float amount', { ...REPLAY_4H, principalRaw: 5000.5 }, REQ],
    ['uses a negative amount', { ...REPLAY_4H, principalRaw: '-1' }, REQ],
    ['has zero principal', { ...REPLAY_4H, principalRaw: '0' }, REQ],
    ['has a numeric price', { ...REPLAY_4H, marketValueUsd: 42 }, REQ],
    ['has a non-UTC time', { ...REPLAY_4H, marketAt: '2026-12-14T08:00:00+01:00' }, REQ],
    ['expires before its market time', { ...REPLAY_4H, expiresAt: '2026-12-14T07:59:00Z' }, REQ],
    ['has an unknown reason', { ...REPLAY_4H, reason: 'LOOKS_FINE' }, REQ],
    ['is eligible with a refusal reason', { ...REPLAY_4H, reason: 'STALE_DATA' }, REQ],
    ['moves the return point', { ...REPLAY_4H, returnPoint: 'Car park' }, REQ],
    ['omits the grace from its horizon', { ...REPLAY_4H, graceHours: 2 }, REQ],
    ['has an unknown mode', { ...REPLAY_4H, mode: 'approved' }, REQ],
    ['is missing a field', { ...REPLAY_4H, policyVersion: undefined }, REQ],
    ['is not an object', [REPLAY_4H], REQ],
    ['carries an unknown field', { ...REPLAY_4H, approved: true }, REQ],
    ['pads its horizon', { ...REPLAY_4H, windowHours: 6 }, REQ],
  ])('refuses a quote that %s', (_, input, request) => {
    expect(() => parseQuote(input, request)).toThrow(QuoteError)
  })
})

describe('signGate', () => {
  const now = Date.parse('2026-12-14T08:01:00Z')

  it('never lets a replay quote reach a wallet, even when eligible and unexpired', () => {
    expect(REPLAY_4H.eligible).toBe(true)
    expect(signGate(REPLAY_4H, now)).toEqual({ ok: false, reason: expect.stringMatching(/replay/i) })
  })

  it('needs an eligible, unexpired live quote', () => {
    const t = Date.now()
    expect(signGate(liveQuote({}, t), t)).toEqual({ ok: true })
    expect(signGate(liveQuote({ eligible: false, reason: 'DURATION_RISK' }, t), t).ok).toBe(false)
    expect(signGate(liveQuote({}, t), t + 121_000)).toEqual({ ok: false, reason: expect.stringMatching(/expired/i) })
    expect(signGate(undefined, t).ok).toBe(false)
  })

  it('treats the expiry instant as expired', () => {
    expect(isExpired(REPLAY_4H, Date.parse(REPLAY_4H.expiresAt))).toBe(true)
    expect(isExpired(REPLAY_4H, Date.parse(REPLAY_4H.expiresAt) - 1)).toBe(false)
  })
})

describe('fixture adapter', () => {
  it('replays the matching fixture and returns nothing for other items', async () => {
    const adapter = createFixtureQuoteAdapter({ delayMs: 0 })
    expect(adapter.kind).toBe('fixture')
    expect(await adapter.getQuote(REQ)).toMatchObject({ mode: 'replay', eligible: true })
    expect(await adapter.getQuote({ ...REQ, termHours: 24 })).toMatchObject({ mode: 'replay', reason: 'DURATION_RISK' })
    expect(await adapter.getQuote({ ...REQ, assetId: 'PB-01' })).toBeNull()
  })

  it('refuses a fixture that is not replay mode', async () => {
    const adapter = createFixtureQuoteAdapter({ delayMs: 0, data: [liveQuote()] })
    await expect(adapter.getQuote(REQ)).rejects.toThrow(/replay/)
  })
})
