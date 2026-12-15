// Real ed25519 keys generated in the test (test/test-wallet.ts); no wallet app, chain or network. Proves the request
// grammar, the exact signed text, and every refusal the worker phone can give.
import { getBase58Decoder } from '@solana/kit'
import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import { createCheckIn } from '@/features/checkin/checkin'
import { parseDeskCode } from '@/features/intake/desk-code'
import { qrPath } from '@/features/pass/pass-qr'
import { parseReceiptCode } from '@/features/receipt/receipt-code'
import { liveQuote } from '@/test/quotes'
import { testWallet } from '@/test/test-wallet'
import {
  borrowRequestText,
  BorrowRequestFields,
  createBorrowRequest,
  encodeBorrowRequest,
  finishBorrowRequest,
  parseBorrowRequest,
  REQUEST_MAX_LENGTH,
  REQUEST_TTL_MS,
  verifyBorrowRequest,
} from './borrow-request'
import { requestQrMatrix } from './request-qr'

const NOW = Date.parse('2026-12-15T10:00:00Z')
const AT = { now: NOW + 5_000, deskId: 'desk1', assetId: 'PB-07' }

function signed(overrides: Partial<{ termHours: 4 | 24; assetId: string; deskId: string; now: number }> = {}) {
  const key = testWallet()
  const challenge = createBorrowRequest({
    wallet: key.address,
    deskId: overrides.deskId ?? 'desk1',
    assetId: overrides.assetId ?? 'PB-07',
    termHours: overrides.termHours ?? 4,
    now: overrides.now ?? NOW,
  })
  const signature = key.sign(challenge.bytes)
  return { key, challenge, signature, code: encodeBorrowRequest(challenge, signature) }
}

/** Re-encodes a request with one field changed but the original signature kept. */
function tamper(code: string, field: number, value: string) {
  const parts = code.split(':')
  parts[field] = value
  return parts.join(':')
}

describe('borrowing request text', () => {
  it('binds app, purpose, devnet, wallet, desk, item, term, nonce and times in readable ASCII', () => {
    const { key, challenge } = signed()
    const text = challenge.text
    expect(text).toMatch(/^[\x20-\x7e\n]+$/)
    expect(text).toContain('Return Desk - borrowing request')
    expect(text).toContain('App: Return Desk (com.jatinvats.returndesk)')
    expect(text).toContain('Purpose: borrowing request v1')
    expect(text).toContain('Network: Solana devnet')
    expect(text).toContain(`Wallet: ${key.address}`)
    expect(text).toContain('Desk: desk1 (Hall A - Help desk)')
    expect(text).toContain('Item: PB-07')
    expect(text).toContain('Requested term: 4 hours')
    expect(text).toContain(`Nonce: ${challenge.nonce}`)
    expect(text).toContain('Issued at: 2026-12-15T10:00:00.000Z')
    expect(text).toContain('Expires at: 2026-12-15T10:05:00.000Z')
    expect(text).toContain('reserves no equipment, approves no deposit, moves no tokens')
    expect(text).not.toMatch(/deposit \d|DEMO_|principal/i)
    expect(new TextDecoder().decode(challenge.bytes)).toBe(text)
  })

  it('has a fresh nonce each time and a fixed short lifetime that ignores any quote', () => {
    const a = signed().challenge
    const b = signed().challenge
    expect(a.nonce).toMatch(/^[0-9a-f]{32}$/)
    expect(a.nonce).not.toBe(b.nonce)
    expect((a.expiresAt - a.issuedAt) * 1000).toBe(REQUEST_TTL_MS)
  })
})

describe('verifyBorrowRequest', () => {
  it('accepts a valid request and returns exactly the signed fields', () => {
    const { key, code, signature, challenge } = signed({ termHours: 24 })
    expect(code.length).toBeLessThanOrEqual(REQUEST_MAX_LENGTH)
    const result = verifyBorrowRequest(code, AT)
    expect(result).toEqual({
      ok: true,
      request: {
        network: 'devnet',
        wallet: key.address,
        deskId: 'desk1',
        assetId: 'PB-07',
        termHours: 24,
        nonce: challenge.nonce,
        issuedAt: challenge.issuedAt,
        expiresAt: challenge.expiresAt,
        code,
        signature: getBase58Decoder().decode(signature),
      },
    })
  })

  it('rejects every tampered field as an invalid signature', () => {
    const { code } = signed()
    const other = testWallet().address
    // rd:req:v1:<network 3>:<desk 4>:<asset 5>:<term 6>:<wallet 7>:<nonce 8>:<issued 9>:<expires 10>:<sig 11>
    for (const [field, value] of [
      [5, 'PB-03'],
      [6, '24'],
      [7, other],
      [8, 'f'.repeat(32)],
      [9, String(Number(code.split(':')[9]) + 1)],
      [10, String(Number(code.split(':')[10]) - 1)],
    ] as const) {
      expect(
        verifyBorrowRequest(tamper(code, field, value), { ...AT, assetId: field === 5 ? 'PB-03' : 'PB-07' }),
      ).toMatchObject({
        ok: false,
        error: 'invalid-signature',
        title: 'Invalid signature',
      })
    }
    // A valid signature by another key over the same text is still refused: the wallet field must have signed.
    const forged = testWallet().sign(new TextEncoder().encode(borrowRequestText(parseFields(code))))
    expect(verifyBorrowRequest(tamper(code, 11, getBase58Decoder().decode(forged)), AT)).toMatchObject({
      error: 'invalid-signature',
    })
  })

  it('distinguishes expired, wrong item, wrong desk, wrong network and the worker wallet', () => {
    const { code, challenge } = signed()
    expect(verifyBorrowRequest(code, { ...AT, now: challenge.expiresAt * 1000 })).toMatchObject({
      error: 'expired',
      title: 'Request expired',
    })
    expect(verifyBorrowRequest(code, { ...AT, assetId: 'PB-03' })).toMatchObject({
      error: 'wrong-item',
      title: 'Request for another item',
      message: expect.stringContaining('asked for PB-07, but you selected PB-03'),
    })
    expect(verifyBorrowRequest(code, { ...AT, deskId: 'desk2' })).toMatchObject({ error: 'wrong-desk' })
    expect(verifyBorrowRequest(tamper(code, 3, 'mainnet'), AT)).toMatchObject({ error: 'wrong-network' })
    expect(verifyBorrowRequest(code, { ...AT, worker: challenge.wallet })).toMatchObject({ error: 'worker-wallet' })
    expect(verifyBorrowRequest(code, { ...AT, now: NOW - 2 * 60_000 })).toMatchObject({ error: 'not-yet-valid' })
  })

  it('refuses item tags, return passes, links and other text as not a request', () => {
    for (const text of [
      'rd:v1:desk1:PB-07',
      `rd:receipt:v1:desk1:PB-07:${'0'.repeat(63)}1`,
      'https://example.com/rd:req:v1',
      'solana:abc',
      'hello',
      '',
    ]) {
      expect(verifyBorrowRequest(text, AT)).toMatchObject({ ok: false, error: 'not-request' })
    }
  })

  it('enforces strict grammar, sizes and lifetime', () => {
    const { code } = signed()
    expect(parseBorrowRequest(code + 'x'.repeat(REQUEST_MAX_LENGTH))).toMatchObject({ error: 'malformed' })
    expect(parseBorrowRequest(code + ':extra')).toMatchObject({ error: 'malformed' })
    expect(parseBorrowRequest(code.replace('rd:req:v1:', 'rd:req:v2:'))).toMatchObject({ error: 'malformed' })
    expect(parseBorrowRequest(tamper(code, 6, '12'))).toMatchObject({ error: 'malformed' })
    expect(parseBorrowRequest(tamper(code, 7, '0OIl'.repeat(10)))).toMatchObject({ error: 'malformed' })
    expect(parseBorrowRequest(tamper(code, 11, '2'.repeat(64)))).toMatchObject({ error: 'malformed' })
    const issued = Number(code.split(':')[9])
    expect(parseBorrowRequest(tamper(code, 10, String(issued + 3600)))).toMatchObject({ error: 'malformed' })
    expect(parseBorrowRequest(tamper(code, 10, String(issued)))).toMatchObject({ error: 'malformed' })
    expect(parseBorrowRequest(code.toUpperCase())).toMatchObject({ ok: false })
  })

  it('never accepts a practice check-in signature as a borrowing request', () => {
    const key = testWallet()
    const checkIn = createCheckIn({ wallet: key.address, quote: liveQuote({}, NOW), now: NOW })
    const { challenge } = signed()
    const fields: BorrowRequestFields = { ...challenge, wallet: key.address, nonce: checkIn.nonce }
    const code = encodeBorrowRequest(fields, key.sign(checkIn.bytes))
    expect(verifyBorrowRequest(code, AT)).toMatchObject({ error: 'invalid-signature' })
  })
})

describe('finishBorrowRequest (borrower phone)', () => {
  it('builds the QR text from a bare signature or a signed payload', () => {
    const { challenge, signature, code } = signed()
    expect(finishBorrowRequest(challenge, signature, { now: AT.now, wallet: challenge.wallet })).toMatchObject({
      ok: true,
      request: { code },
    })
    const payload = new Uint8Array([...challenge.bytes, ...signature])
    expect(finishBorrowRequest(challenge, payload, { now: AT.now, wallet: challenge.wallet })).toMatchObject({
      ok: true,
    })
  })

  it('refuses a switched wallet, a signature by another key and altered fields', () => {
    const { challenge, signature } = signed()
    expect(finishBorrowRequest(challenge, signature, { now: AT.now, wallet: testWallet().address })).toMatchObject({
      error: 'wallet-changed',
    })
    expect(
      finishBorrowRequest(challenge, testWallet().sign(challenge.bytes), { now: AT.now, wallet: challenge.wallet }),
    ).toMatchObject({ error: 'invalid-signature' })
    expect(
      finishBorrowRequest({ ...challenge, termHours: 24 }, signature, { now: AT.now, wallet: challenge.wallet }),
    ).toMatchObject({ error: 'malformed' })
  })
})

describe('request QR', () => {
  it('round-trips through an independent decoder and only encodes a valid request', () => {
    const { code } = signed()
    const matrix = requestQrMatrix(code)
    const scale = 4
    const w = matrix.length * scale
    const data = new Uint8ClampedArray(w * w * 4).fill(255)
    for (const m of qrPath(matrix).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      const [x0, y0, run] = [Number(m[1]), Number(m[2]), Number(m[3])]
      for (let y = y0 * scale; y < (y0 + 1) * scale; y++)
        for (let x = x0 * scale; x < (x0 + run) * scale; x++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3)
    }
    expect(jsQR(data, w, w)?.data).toBe(code)
    expect(() => requestQrMatrix('rd:v1:desk1:PB-07')).toThrow()
    expect(() => requestQrMatrix('https://example.com')).toThrow()
  })

  it('is never read as an item tag or a return pass', () => {
    const { code } = signed()
    expect(parseDeskCode(code)).toMatchObject({ ok: false, error: 'request' })
    expect(parseReceiptCode(code)).toMatchObject({ ok: false })
  })
})

function parseFields(code: string): BorrowRequestFields {
  const parsed = parseBorrowRequest(code)
  if (!parsed.ok) throw new Error(parsed.message)
  return parsed.fields
}
