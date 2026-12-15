// Practice check-in: a voluntary, human-readable wallet message signature. It is NOT a transaction, payment, deposit
// or refund, moves no tokens and grants no staff rights. It proves only that the connected wallet saw these exact
// terms for this item, on this app and devnet, before a short expiry, with a fresh nonce. Verified on the phone with
// ed25519 over the exact signed bytes.
import { ed25519 } from '@noble/curves/ed25519.js'
import { address, getAddressEncoder, getBase58Decoder } from '@solana/kit'
import { DESKS } from '@/constants/desk-config'
import type { Quote } from '@/features/quote/quote'
import { formatUnits } from '@/utils/token-units'

export const CHECKIN_TTL_MS = 5 * 60_000
export const CHECKIN_APP = 'Return Desk (com.jatinvats.returndesk)'

export interface CheckInFields {
  wallet: string
  deskId: string
  assetId: string
  termHours: number
  principalRaw: string
  decimals: number
  testAsset: string
  policyVersion: string
  quoteExpiresAt: string
  nonce: string
  issuedAt: string
  expiresAt: string
}

export interface CheckInChallenge extends CheckInFields {
  text: string
  bytes: Uint8Array
}

export type CheckInResult =
  | { ok: true; signature: string }
  | { ok: false; reason: 'wallet-changed' | 'expired' | 'malformed' | 'invalid-signature'; message: string }

/** Plain ASCII, one fact per line, so the wallet shows exactly what is being signed. */
export function checkInText(f: CheckInFields): string {
  const returnPoint = DESKS[f.deskId]?.returnPoint.replace(/[^\x20-\x7e]/g, '-') ?? f.deskId
  return [
    'Return Desk - practice check-in',
    '',
    'I am checking in for a practice loan on Solana devnet.',
    'This signature is not a transaction, payment, deposit or refund.',
    'It moves no tokens and grants no desk staff rights.',
    '',
    `App: ${CHECKIN_APP}`,
    'Network: Solana devnet',
    `Wallet: ${f.wallet}`,
    `Desk: ${f.deskId} (${returnPoint})`,
    `Item: ${f.assetId}`,
    `Terms: ${f.termHours} hours, deposit ${formatUnits(f.principalRaw, f.decimals)} ${f.testAsset} (valueless practice tokens)`,
    `Policy: ${f.policyVersion}, live quote valid until ${f.quoteExpiresAt}`,
    `Nonce: ${f.nonce}`,
    `Issued at: ${f.issuedAt}`,
    `Expires at: ${f.expiresAt}`,
  ].join('\n')
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** A fresh challenge for the live quote on screen. Expires after five minutes or with the quote, whichever is first. */
export function createCheckIn(
  { wallet, quote, now }: { wallet: string; quote: Quote; now: number },
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => crypto.getRandomValues(b),
): CheckInChallenge {
  const expires = Math.min(now + CHECKIN_TTL_MS, Date.parse(quote.expiresAt))
  const fields: CheckInFields = {
    wallet,
    deskId: quote.deskId,
    assetId: quote.assetId,
    termHours: quote.termHours,
    principalRaw: quote.principalRaw,
    decimals: quote.decimals,
    testAsset: quote.testAsset,
    policyVersion: quote.policyVersion,
    quoteExpiresAt: quote.expiresAt,
    nonce: hex(random(new Uint8Array(16))),
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(expires).toISOString(),
  }
  const text = checkInText(fields)
  return { ...fields, text, bytes: new TextEncoder().encode(text) }
}

/**
 * Wallets return either the 64-byte signature or the signed payload (message followed or preceded by it). Only a
 * payload that contains the exact message bytes is accepted.
 */
export function extractSignature(signed: Uint8Array, message: Uint8Array): Uint8Array | null {
  if (signed.length === 64) return signed
  if (signed.length !== message.length + 64) return null
  const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i])
  if (same(signed.subarray(0, message.length), message)) return signed.subarray(message.length)
  if (same(signed.subarray(64), message)) return signed.subarray(0, 64)
  return null
}

export function verifyCheckIn(
  challenge: CheckInChallenge,
  signed: Uint8Array,
  { now, wallet }: { now: number; wallet: string | undefined },
): CheckInResult {
  if (wallet !== challenge.wallet) {
    return {
      ok: false,
      reason: 'wallet-changed',
      message: 'The wallet changed. This check-in was bound to another wallet.',
    }
  }
  if (now >= Date.parse(challenge.expiresAt)) {
    return { ok: false, reason: 'expired', message: 'This check-in expired before it was signed. Start a new one.' }
  }
  // The bytes must be exactly what the fields describe: nothing else can have been shown or signed.
  const expected = new TextEncoder().encode(checkInText(challenge))
  if (expected.length !== challenge.bytes.length || expected.some((v, i) => v !== challenge.bytes[i])) {
    return { ok: false, reason: 'malformed', message: 'The check-in text does not match its terms.' }
  }
  const signature = extractSignature(signed, challenge.bytes)
  if (!signature)
    return { ok: false, reason: 'malformed', message: 'The wallet returned an unexpected signature format.' }
  let valid = false
  try {
    const key = getAddressEncoder().encode(address(challenge.wallet)) as Uint8Array
    valid = ed25519.verify(signature, challenge.bytes, key)
  } catch {
    valid = false
  }
  if (!valid) {
    return {
      ok: false,
      reason: 'invalid-signature',
      message: 'The signature does not verify for this wallet and text.',
    }
  }
  return { ok: true, signature: getBase58Decoder().decode(signature) }
}
