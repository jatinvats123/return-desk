import { DEFAULT_DESK_ID, DESKS } from '@/constants/desk-config'

/** A validated tag. The desk and asset are confirmed against trusted configuration, nothing else is read from it. */
export interface DeskCode {
  code: string
  deskId: string
  assetId: string
}

export type DeskCodeError = 'empty' | 'link' | 'receipt' | 'request' | 'version' | 'format' | 'unknown-desk' | 'unknown-asset'

export type DeskCodeResult = { ok: true; value: DeskCode } | { ok: false; error: DeskCodeError; message: string }

const MAX_LENGTH = 64
/** The only accepted grammar: `rd:v1:<desk>:<asset>`, e.g. `rd:v1:desk1:PB-07`. Case-sensitive, no extra parts. */
const CODE = /^rd:v1:([a-z0-9]{1,16}):(PB-\d{2})$/
const LINK = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)|^(?:https?|intent|javascript|data|file|solana):/i

const MESSAGES: Record<DeskCodeError, string> = {
  empty: 'Enter or scan a tag code.',
  link: 'That is a link, not a Return Desk tag. Links are never opened.',
  receipt: 'That is a loan receipt, not an item tag. Scan the tag on the item first.',
  request:
    'That is a borrowing request, not an item tag. Scan the item tag first, then use Scan borrower request in Prepare an offer.',
  version: 'This tag version is not supported. Ask desk staff.',
  format: 'Not a Return Desk tag. Codes look like rd:v1:desk1:PB-07.',
  'unknown-desk': 'This tag belongs to a desk that is not set up in this app.',
  'unknown-asset': 'This item is not in the desk inventory.',
}

function fail(error: DeskCodeError): DeskCodeResult {
  return { ok: false, error, message: MESSAGES[error] }
}

/** Validates scanned QR text. Never follows, opens or partially trusts anything else. */
export function parseDeskCode(raw: string): DeskCodeResult {
  const text = raw.trim()
  if (!text) return fail('empty')
  if (text.startsWith('rd:receipt:')) return fail('receipt')
  if (text.startsWith('rd:req:')) return fail('request')
  if (text.length > MAX_LENGTH) return fail('format')
  if (LINK.test(text)) return fail('link')
  if (text.startsWith('rd:') && !text.startsWith('rd:v1:')) return fail('version')
  const match = CODE.exec(text)
  if (!match) return fail('format')
  const [, deskId, assetId] = match
  const desk = Object.hasOwn(DESKS, deskId) ? DESKS[deskId] : undefined
  if (!desk) return fail('unknown-desk')
  if (!desk.assets.includes(assetId)) return fail('unknown-asset')
  return { ok: true, value: { code: text, deskId, assetId } }
}

/**
 * Manual entry: the full tag, or just the asset code printed under it (`PB-07`, `pb07`, `PB 7`) for this desk.
 * The result goes through the same validation as a scan.
 */
export function parseManualCode(raw: string, deskId = DEFAULT_DESK_ID): DeskCodeResult {
  const text = raw.trim()
  const short = /^pb[\s-]?(\d{1,2})$/i.exec(text)
  if (short) return parseDeskCode(`rd:v1:${deskId}:PB-${short[1].padStart(2, '0')}`)
  return parseDeskCode(text)
}
