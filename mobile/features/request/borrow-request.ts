// Borrowing request: a borrower's signed, short-lived QR that tells the desk worker which wallet wants which item for
// which term. It is a readable wallet message signature, NOT a transaction. It reserves no equipment, approves no
// deposit, moves no tokens and grants no staff rights. It carries no amount, mint, program, worker or refund address,
// so a copied QR can only ever lead to an offer for the wallet that signed it, which that wallet must still fund
// with its own separate transaction signature.
//
// QR grammar (dedicated and versioned, distinct from item tags `rd:v1:` and return passes `rd:receipt:v1:`):
//   rd:req:v1:<network>:<desk>:<asset>:<termHours>:<wallet>:<nonce, 32 hex>:<issued, unix s>:<expires, unix s>:<sig>
// The signed text is rebuilt from these fields on the worker phone and verified with ed25519 over the exact bytes.
import { ed25519 } from '@noble/curves/ed25519.js'
import { address, getAddressEncoder, getBase58Decoder, getBase58Encoder, isAddress } from '@solana/kit'
import { DESKS, TERM_HOURS, TermHours } from '@/constants/desk-config'
import { CHECKIN_APP, extractSignature } from '@/features/checkin/checkin'

/** Independent of any market quote: the request only has to live long enough for the worker to scan and approve. */
export const REQUEST_TTL_MS = 5 * 60_000
/** Clock difference tolerated between the two phones for the issue time. */
export const REQUEST_CLOCK_SKEW_MS = 60_000
export const REQUEST_PREFIX = 'rd:req:v1:'
export const REQUEST_NETWORK = 'devnet'
export const REQUEST_MAX_LENGTH = 256

export interface BorrowRequestFields {
  network: typeof REQUEST_NETWORK
  wallet: string
  deskId: string
  assetId: string
  termHours: TermHours
  nonce: string
  /** Whole unix seconds, so the QR and the signed text agree exactly. */
  issuedAt: number
  expiresAt: number
}

export interface BorrowRequestChallenge extends BorrowRequestFields {
  text: string
  bytes: Uint8Array
}

export interface VerifiedBorrowRequest extends BorrowRequestFields {
  /** The exact QR text that was verified. */
  code: string
  signature: string
}

export type BorrowRequestError =
  | 'not-request'
  | 'malformed'
  | 'wrong-network'
  | 'invalid-signature'
  | 'expired'
  | 'not-yet-valid'
  | 'wrong-desk'
  | 'wrong-item'
  | 'worker-wallet'
  | 'wallet-changed'

export type BorrowRequestFailure = { ok: false; error: BorrowRequestError; title: string; message: string }
export type BorrowRequestResult = { ok: true; request: VerifiedBorrowRequest } | BorrowRequestFailure

const TITLES: Record<BorrowRequestError, string> = {
  'not-request': 'Not a borrowing request',
  malformed: 'Unreadable request',
  'wrong-network': 'Wrong network',
  'invalid-signature': 'Invalid signature',
  expired: 'Request expired',
  'not-yet-valid': 'Request clock is off',
  'wrong-desk': 'Request for another desk',
  'wrong-item': 'Request for another item',
  'worker-wallet': 'Desk worker wallet',
  'wallet-changed': 'Wallet changed',
}

function fail(error: BorrowRequestError, message: string): BorrowRequestFailure {
  return { ok: false, error, title: TITLES[error], message }
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString()
const ascii = (s: string) => s.replace(/[^\x20-\x7e]/g, '-')

/** Plain ASCII, one fact per line, so the wallet shows exactly what is being signed. */
export function borrowRequestText(f: BorrowRequestFields): string {
  const returnPoint = ascii(DESKS[f.deskId]?.returnPoint ?? f.deskId)
  return [
    'Return Desk - borrowing request',
    '',
    'I ask desk staff to prepare a practice loan offer for this wallet on Solana devnet.',
    'This signature is not a transaction, payment or deposit.',
    'It reserves no equipment, approves no deposit, moves no tokens',
    'and grants no desk staff rights.',
    '',
    `App: ${CHECKIN_APP}`,
    'Purpose: borrowing request v1',
    'Network: Solana devnet',
    `Wallet: ${f.wallet}`,
    `Desk: ${f.deskId} (${returnPoint})`,
    `Item: ${f.assetId}`,
    `Requested term: ${f.termHours} hours`,
    `Nonce: ${f.nonce}`,
    `Issued at: ${iso(f.issuedAt)}`,
    `Expires at: ${iso(f.expiresAt)}`,
  ].join('\n')
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** A fresh request for the selected item and term. Its lifetime does not depend on any quote. */
export function createBorrowRequest(
  {
    wallet,
    deskId,
    assetId,
    termHours,
    now,
  }: { wallet: string; deskId: string; assetId: string; termHours: TermHours; now: number },
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => crypto.getRandomValues(b),
): BorrowRequestChallenge {
  const issuedAt = Math.floor(now / 1000)
  const fields: BorrowRequestFields = {
    network: REQUEST_NETWORK,
    wallet,
    deskId,
    assetId,
    termHours,
    nonce: hex(random(new Uint8Array(16))),
    issuedAt,
    expiresAt: issuedAt + REQUEST_TTL_MS / 1000,
  }
  const text = borrowRequestText(fields)
  return { ...fields, text, bytes: new TextEncoder().encode(text) }
}

export function encodeBorrowRequest(f: BorrowRequestFields, signature: Uint8Array): string {
  if (signature.length !== 64) throw new Error('A borrowing request needs a 64-byte signature.')
  return [
    'rd:req:v1',
    f.network,
    f.deskId,
    f.assetId,
    f.termHours,
    f.wallet,
    f.nonce,
    f.issuedAt,
    f.expiresAt,
    getBase58Decoder().decode(signature),
  ].join(':')
}

const B58 = '[1-9A-HJ-NP-Za-km-z]'
const GRAMMAR = new RegExp(
  `^rd:req:v1:([a-z0-9-]{1,16}):([a-z0-9]{1,16}):(PB-\\d{2}):(\\d{1,3}):(${B58}{32,44}):([0-9a-f]{32}):(\\d{10}):(\\d{10}):(${B58}{64,88})$`,
)
const LINK = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)|^(?:https?|intent|javascript|data|file|solana):/i

/** Structure only: strict grammar, sizes and types. Nothing here is trusted until `verifyBorrowRequest` passes. */
export function parseBorrowRequest(
  raw: string,
): { ok: true; fields: BorrowRequestFields & { network: string }; signature: Uint8Array } | BorrowRequestFailure {
  if (typeof raw !== 'string' || !raw.trim())
    return fail('not-request', 'Nothing was read. Scan the QR on the borrower screen.')
  if (raw.length > REQUEST_MAX_LENGTH) return fail('malformed', 'The code is too long to be a borrowing request.')
  const text = raw.trim()
  if (text.startsWith('rd:v1:'))
    return fail('not-request', 'That is an item tag. Ask the borrower to show the borrowing request on their screen.')
  if (text.startsWith('rd:receipt:')) return fail('not-request', 'That is a return pass, not a borrowing request.')
  if (LINK.test(text)) return fail('not-request', 'That is a link, not a borrowing request. Links are never opened.')
  if (!text.startsWith('rd:req:')) return fail('not-request', 'Not a Return Desk borrowing request.')
  if (!text.startsWith(REQUEST_PREFIX))
    return fail('malformed', 'This request version is not supported. Ask the borrower to update the app.')
  const m = GRAMMAR.exec(text)
  if (!m) return fail('malformed', 'The request is incomplete or has unexpected fields.')
  const [, network, deskId, assetId, term, wallet, nonce, issued, expires, sig] = m
  const termHours = Number(term)
  if (!TERM_HOURS.includes(termHours as TermHours))
    return fail('malformed', 'The request asks for an unsupported term.')
  if (!isAddress(wallet)) return fail('malformed', 'The request does not contain a valid wallet address.')
  let signature: Uint8Array
  try {
    signature = getBase58Encoder().encode(sig) as Uint8Array
  } catch {
    return fail('malformed', 'The request signature is unreadable.')
  }
  if (signature.length !== 64) return fail('malformed', 'The request signature has the wrong length.')
  const issuedAt = Number(issued)
  const expiresAt = Number(expires)
  if (expiresAt <= issuedAt || (expiresAt - issuedAt) * 1000 > REQUEST_TTL_MS)
    return fail('malformed', 'The request lifetime is not valid.')
  return {
    ok: true,
    fields: {
      network: network as typeof REQUEST_NETWORK,
      wallet,
      deskId,
      assetId,
      termHours: termHours as TermHours,
      nonce,
      issuedAt,
      expiresAt,
    },
    signature,
  }
}

function signatureValid(fields: BorrowRequestFields, signature: Uint8Array) {
  try {
    const key = getAddressEncoder().encode(address(fields.wallet)) as Uint8Array
    return ed25519.verify(signature, new TextEncoder().encode(borrowRequestText(fields)), key)
  } catch {
    return false
  }
}

/**
 * Worker side. Verifies the signature over the canonical text rebuilt from the QR fields, then the network, expiry
 * and binding to the desk and item the worker selected. Only a fully verified request is returned.
 */
export function verifyBorrowRequest(
  raw: string,
  { now, deskId, assetId, worker }: { now: number; deskId: string; assetId: string; worker?: string },
): BorrowRequestResult {
  const parsed = parseBorrowRequest(raw)
  if (!parsed.ok) return parsed
  const { fields, signature } = parsed
  if (fields.network !== REQUEST_NETWORK)
    return fail(
      'wrong-network',
      `This request is for ${fields.network}. Return Desk practice runs only on Solana devnet.`,
    )
  if (!signatureValid(fields, signature))
    return fail(
      'invalid-signature',
      'The signature does not match this wallet and request. It may have been altered. Nothing was filled in.',
    )
  if (now >= fields.expiresAt * 1000)
    return fail('expired', `This request expired at ${iso(fields.expiresAt)}. Ask the borrower to show a new one.`)
  if (fields.issuedAt * 1000 > now + REQUEST_CLOCK_SKEW_MS)
    return fail(
      'not-yet-valid',
      'This request is dated in the future. Check the clock on both phones, then show a new request.',
    )
  if (fields.deskId !== deskId) return fail('wrong-desk', `This request is for desk ${fields.deskId}, not ${deskId}.`)
  if (fields.assetId !== assetId)
    return fail(
      'wrong-item',
      `The borrower asked for ${fields.assetId}, but you selected ${assetId}. Scan the right unit or ask for a new request.`,
    )
  if (worker && fields.wallet === worker)
    return fail(
      'worker-wallet',
      'This request was signed by the desk worker wallet. A desk worker cannot lend to itself.',
    )
  return {
    ok: true,
    request: { ...fields, code: raw.trim(), signature: getBase58Decoder().decode(signature) },
  }
}

/** Borrower side: checks the wallet's answer to the exact challenge and builds the QR text from it. */
export function finishBorrowRequest(
  challenge: BorrowRequestChallenge,
  signed: Uint8Array,
  { now, wallet }: { now: number; wallet: string | undefined },
): BorrowRequestResult {
  if (wallet !== challenge.wallet)
    return fail('wallet-changed', 'The wallet changed. This request was bound to another wallet.')
  const expected = new TextEncoder().encode(borrowRequestText(challenge))
  if (expected.length !== challenge.bytes.length || expected.some((v, i) => v !== challenge.bytes[i]))
    return fail('malformed', 'The request text does not match its fields.')
  const signature = extractSignature(signed, challenge.bytes)
  if (!signature) return fail('malformed', 'The wallet returned an unexpected signature format.')
  const code = encodeBorrowRequest(challenge, signature)
  return verifyBorrowRequest(code, { now, deskId: challenge.deskId, assetId: challenge.assetId })
}
