// Real ed25519 keys generated in the test; no wallet app or network. Proves the message binding and verification.
import { getBase58Decoder } from '@solana/kit'
import { describe, expect, it } from 'vitest'
import { liveQuote } from '@/test/quotes'
import { testWallet } from '@/test/test-wallet'
import { CHECKIN_TTL_MS, createCheckIn, extractSignature, verifyCheckIn } from './checkin'

const NOW = Date.parse('2026-12-14T12:00:00Z')
const quote = liveQuote({ expiresAt: '2026-12-14T12:30:00Z', policyVersion: 'pilot-v1' }, NOW)

describe('practice check-in message', () => {
  it('is readable ASCII that binds app, devnet, wallet, item, terms, nonce and expiry', () => {
    const w = testWallet()
    const c = createCheckIn({ wallet: w.address, quote, now: NOW })
    expect(c.text).toMatch(/^[\x20-\x7e\n]+$/)
    expect(c.text).toContain('not a transaction, payment, deposit or refund')
    expect(c.text).toContain('grants no desk staff rights')
    expect(c.text).toContain('App: Return Desk (com.jatinvats.returndesk)')
    expect(c.text).toContain('Network: Solana devnet')
    expect(c.text).toContain(`Wallet: ${w.address}`)
    expect(c.text).toContain('Item: PB-07')
    expect(c.text).toMatch(/Terms: 4 hours, deposit 5,?000(\.0+)? DEMO_SKR/)
    expect(c.text).toContain(`Nonce: ${c.nonce}`)
    expect(c.nonce).toMatch(/^[0-9a-f]{32}$/)
    expect(c.expiresAt).toBe(new Date(NOW + CHECKIN_TTL_MS).toISOString())
    expect(new TextDecoder().decode(c.bytes)).toBe(c.text)
  })

  it('uses a fresh nonce every time and never outlives the quote', () => {
    const w = testWallet()
    const a = createCheckIn({ wallet: w.address, quote, now: NOW })
    const b = createCheckIn({ wallet: w.address, quote, now: NOW })
    expect(a.nonce).not.toBe(b.nonce)
    const short = createCheckIn({ wallet: w.address, quote: { ...quote, expiresAt: '2026-12-14T12:01:00Z' }, now: NOW })
    expect(short.expiresAt).toBe('2026-12-14T12:01:00.000Z')
  })
})

describe('verifyCheckIn', () => {
  const at = { now: NOW + 1000 }

  it('verifies a signature over the exact bytes, bare or as a signed payload', () => {
    const w = testWallet()
    const c = createCheckIn({ wallet: w.address, quote, now: NOW })
    const sig = w.sign(c.bytes)
    const ok = verifyCheckIn(c, sig, { ...at, wallet: w.address })
    expect(ok).toEqual({ ok: true, signature: getBase58Decoder().decode(sig) })
    const payload = new Uint8Array([...c.bytes, ...sig])
    expect(verifyCheckIn(c, payload, { ...at, wallet: w.address })).toMatchObject({ ok: true })
    expect(extractSignature(new Uint8Array([...sig, ...c.bytes]), c.bytes)).toEqual(sig)
  })

  it('rejects a signature from another wallet (changed wallet signed)', () => {
    const bound = testWallet()
    const other = testWallet()
    const c = createCheckIn({ wallet: bound.address, quote, now: NOW })
    expect(verifyCheckIn(c, other.sign(c.bytes), { ...at, wallet: bound.address })).toMatchObject({
      ok: false,
      reason: 'invalid-signature',
    })
  })

  it('rejects when the connected wallet changed after the challenge was made', () => {
    const w = testWallet()
    const c = createCheckIn({ wallet: w.address, quote, now: NOW })
    expect(verifyCheckIn(c, w.sign(c.bytes), { ...at, wallet: testWallet().address })).toMatchObject({
      reason: 'wallet-changed',
    })
  })

  it('rejects an expired challenge, altered text and a signature over other bytes', () => {
    const w = testWallet()
    const c = createCheckIn({ wallet: w.address, quote, now: NOW })
    const sig = w.sign(c.bytes)
    expect(verifyCheckIn(c, sig, { now: Date.parse(c.expiresAt), wallet: w.address })).toMatchObject({
      reason: 'expired',
    })
    expect(verifyCheckIn({ ...c, assetId: 'PB-01' }, sig, { ...at, wallet: w.address })).toMatchObject({
      reason: 'malformed',
    })
    const other = createCheckIn({ wallet: w.address, quote, now: NOW })
    expect(verifyCheckIn(c, w.sign(other.bytes), { ...at, wallet: w.address })).toMatchObject({
      reason: 'invalid-signature',
    })
    expect(verifyCheckIn(c, sig.subarray(0, 63), { ...at, wallet: w.address })).toMatchObject({ reason: 'malformed' })
  })
})
