import { DESKS } from '@/constants/desk-config'
import type { DeskCode } from '@/features/intake/desk-code'

/**
 * A loan receipt slip: `rd:receipt:v1:<desk>:<asset>:<64 lowercase hex loan ID, not all zero>`. It is only a lookup
 * hint for one exact loan account. It never grants anything, never carries trust values and is never a URL.
 */
export interface ReceiptCode {
  code: string
  deskId: string
  assetId: string
  loanId: string
}

export type ReceiptCodeError =
  'empty' | 'link' | 'item-tag' | 'version' | 'format' | 'loan-id' | 'unknown-desk' | 'unknown-asset' | 'other-item'

export type ReceiptCodeResult =
  { ok: true; value: ReceiptCode } | { ok: false; error: ReceiptCodeError; message: string }

const MAX_LENGTH = 128
const RECEIPT = /^rd:receipt:v1:([a-z0-9]{1,16}):(PB-\d{2}):([^:]*)$/
const LOAN_ID = /^(?!0{64}$)[0-9a-f]{64}$/
const LINK = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)|^(?:https?|intent|javascript|data|file|solana):/i

const MESSAGES: Record<Exclude<ReceiptCodeError, 'other-item'>, string> = {
  empty: 'Scan the receipt QR, or paste its code or loan ID.',
  link: 'That is a link, not a Return Desk receipt. Links are never opened.',
  'item-tag': 'That is the item tag, not a receipt. Receipt codes start with rd:receipt:v1.',
  version: 'This receipt version is not supported.',
  format: 'Not a Return Desk receipt. Codes look like rd:receipt:v1:desk1:PB-07:<loan ID>.',
  'loan-id': 'The loan ID must be exactly 64 lowercase characters 0-9 and a-f, and not all zeros.',
  'unknown-desk': 'This receipt belongs to a desk that is not set up in this app.',
  'unknown-asset': 'This receipt names an item that is not in the desk inventory.',
}

function fail(error: Exclude<ReceiptCodeError, 'other-item'>): ReceiptCodeResult {
  return { ok: false, error, message: MESSAGES[error] }
}

/**
 * Strict parser for scanned receipt text. When `item` is given (the unit already identified), the receipt must name
 * that exact desk and asset: a slip for another unit is refused rather than silently switching items.
 */
export function parseReceiptCode(raw: string, item?: Pick<DeskCode, 'deskId' | 'assetId'>): ReceiptCodeResult {
  const text = raw.trim()
  if (!text) return fail('empty')
  if (text.length > MAX_LENGTH) return fail('format')
  if (LINK.test(text)) return fail('link')
  if (text.startsWith('rd:v1:')) return fail('item-tag')
  if (text.startsWith('rd:receipt:') && !text.startsWith('rd:receipt:v1:')) return fail('version')
  const match = RECEIPT.exec(text)
  if (!match) return fail('format')
  const [, deskId, assetId, loanId] = match
  if (!LOAN_ID.test(loanId)) return fail('loan-id')
  const desk = Object.hasOwn(DESKS, deskId) ? DESKS[deskId] : undefined
  if (!desk) return fail('unknown-desk')
  if (!desk.assets.includes(assetId)) return fail('unknown-asset')
  if (item && (item.deskId !== deskId || item.assetId !== assetId)) {
    return {
      ok: false,
      error: 'other-item',
      message: `This receipt is for ${assetId} at ${deskId}, not ${item.assetId}. Scan the receipt that came with ${item.assetId}, or change the item.`,
    }
  }
  return { ok: true, value: { code: text, deskId, assetId, loanId } }
}

/** Manual entry: the full receipt code, or the bare 64-character loan ID for the item already identified. */
export function parseManualReceipt(raw: string, item: Pick<DeskCode, 'deskId' | 'assetId'>): ReceiptCodeResult {
  const text = raw.trim()
  if (/^[0-9a-fA-F]{60,70}$/.test(text)) {
    if (!LOAN_ID.test(text)) return fail('loan-id')
    return parseReceiptCode(`rd:receipt:v1:${item.deskId}:${item.assetId}:${text}`, item)
  }
  return parseReceiptCode(text, item)
}

/** For display only: the first and last characters of an ID. Comparisons always use the full value. */
export const idPrefix = (id: string, size = 4) =>
  id.length > size * 2 + 1 ? `${id.slice(0, size)}…${id.slice(-size)}` : id
