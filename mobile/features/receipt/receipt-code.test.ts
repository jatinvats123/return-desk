// Pure parser tests: the strict receipt grammar, the pinned example slips and records. No RPC, no mocks.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import examples from '@/config/receipt-examples.json'
import openLoan from '@/config/open-loan.json'
import { parseDeskCode } from '@/features/intake/desk-code'
import { PINNED_LOANS, RECEIPT_EXAMPLES, parsePinnedLoan } from './pinned'
import { idPrefix, parseManualReceipt, parseReceiptCode } from './receipt-code'

const ROOT = join(__dirname, '..', '..', '..')
const PB07 = { deskId: 'desk1', assetId: 'PB-07' }
const PRIOR_ID = '2ff3cefd644739a00bcff11d7ce048d25e1b1c5acbfe3cf0ac98ad0facef1e20'
const SECOND_ID = '1d5f862a22a7c61c9d752f15bede709a7a68e13ddc9b64b76977fcaeeb7e6aef'

describe('pinned examples', () => {
  it('uses demo/codes.json and the public integration records unchanged', () => {
    expect(examples).toEqual(JSON.parse(readFileSync(join(ROOT, 'demo', 'codes.json'), 'utf8')))
    const prepared = JSON.parse(readFileSync(join(ROOT, 'integration', 'prepared-loan.json'), 'utf8'))
    expect(openLoan).toEqual({
      loan: prepared.loan,
      fundSignature: prepared.fundSignature,
      vault: prepared.vault,
      borrowerAta: prepared.borrowerAta,
    })
  })

  it('exposes both slips with their pinned loans, and the item tag stays exactly rd:v1:desk1:PB-07', () => {
    expect(examples.item).toBe('rd:v1:desk1:PB-07')
    expect(parseDeskCode(examples.item)).toMatchObject({ ok: true, value: PB07 })
    expect(RECEIPT_EXAMPLES.map((e) => [e.key, e.receipt.loanId, e.pinned.loan.status])).toEqual([
      ['prior', PRIOR_ID, 'RETURNED'],
      ['second', SECOND_ID, 'ACTIVE'],
    ])
    expect(PINNED_LOANS[PRIOR_ID].returnSignature).toMatch(/^66eB/)
    expect(PINNED_LOANS[SECOND_ID].returnSignature).toBeNull()
  })

  it('refuses a record whose worker, desk, program or mint differs from the pinned configuration', () => {
    const bad = (loan: object) => parsePinnedLoan({ ...openLoan, loan: { ...openLoan.loan, ...loan } })
    expect(bad({})).not.toBeNull()
    expect(bad({ worker: openLoan.loan.borrower })).toBeNull()
    expect(bad({ deskId: 'desk2' })).toBeNull()
    expect(bad({ programId: openLoan.loan.worker })).toBeNull()
    expect(bad({ mint: openLoan.loan.worker })).toBeNull()
    expect(bad({ loanId: '0'.repeat(64) })).toBeNull()
  })
})

describe('receipt grammar', () => {
  it('accepts exactly rd:receipt:v1:desk1:PB-07:<64 lowercase hex> for the identified item', () => {
    expect(parseReceiptCode(examples.prior, PB07)).toEqual({
      ok: true,
      value: { code: examples.prior, deskId: 'desk1', assetId: 'PB-07', loanId: PRIOR_ID },
    })
    expect(parseReceiptCode(`  ${examples.second}\n`, PB07)).toMatchObject({ ok: true, value: { loanId: SECOND_ID } })
  })

  it('refuses the copied item tag in the receipt scanner, and a receipt in the item scanner', () => {
    expect(parseReceiptCode('rd:v1:desk1:PB-07', PB07)).toMatchObject({ ok: false, error: 'item-tag' })
    expect(parseDeskCode(examples.prior)).toMatchObject({ ok: false, error: 'receipt' })
  })

  it('refuses a slip for another item instead of switching items (wrong old slip)', () => {
    const other = `rd:receipt:v1:desk1:PB-03:${PRIOR_ID}`
    const result = parseReceiptCode(other, PB07)
    expect(result).toMatchObject({ ok: false, error: 'other-item' })
    expect(!result.ok && result.message).toMatch(/for PB-03 .* not PB-07/)
  })

  it('refuses a wrong desk, unknown asset, other versions and links', () => {
    expect(parseReceiptCode(`rd:receipt:v1:desk2:PB-07:${PRIOR_ID}`)).toMatchObject({ error: 'unknown-desk' })
    expect(parseReceiptCode(`rd:receipt:v1:desk1:PB-99:${PRIOR_ID}`)).toMatchObject({ error: 'unknown-asset' })
    expect(parseReceiptCode(`rd:receipt:v2:desk1:PB-07:${PRIOR_ID}`)).toMatchObject({ error: 'version' })
    expect(parseReceiptCode(`https://example.com/?r=${PRIOR_ID}`)).toMatchObject({ error: 'link' })
    expect(parseReceiptCode(`solana:${PRIOR_ID}`)).toMatchObject({ error: 'link' })
    expect(parseReceiptCode('')).toMatchObject({ error: 'empty' })
  })

  it.each([
    ['63 characters', PRIOR_ID.slice(1)],
    ['65 characters', `${PRIOR_ID}0`],
    ['uppercase', PRIOR_ID.toUpperCase()],
    ['all zero', '0'.repeat(64)],
    ['non-hex', `${PRIOR_ID.slice(0, 63)}g`],
    ['inner space', `${PRIOR_ID.slice(0, 32)} ${PRIOR_ID.slice(32)}`],
    ['prefix only', PRIOR_ID.slice(0, 8)],
  ])('refuses a malformed loan ID: %s', (_, id) => {
    expect(parseReceiptCode(`rd:receipt:v1:desk1:PB-07:${id}`, PB07).ok).toBe(false)
  })

  it('refuses extra parts, case changes and lookalikes', () => {
    expect(parseReceiptCode(`${examples.prior}:extra`).ok).toBe(false)
    expect(parseReceiptCode(examples.prior.replace('PB-07', 'pb-07')).ok).toBe(false)
    expect(parseReceiptCode(examples.prior.replace('rd:', 'RD:')).ok).toBe(false)
    expect(parseReceiptCode(`${examples.prior}${'0'.repeat(80)}`).ok).toBe(false)
  })

  it('manual entry takes the full code or the bare full ID for this item, never a prefix', () => {
    expect(parseManualReceipt(SECOND_ID, PB07)).toMatchObject({
      ok: true,
      value: { assetId: 'PB-07', loanId: SECOND_ID },
    })
    expect(parseManualReceipt(examples.prior, PB07)).toMatchObject({ ok: true, value: { loanId: PRIOR_ID } })
    expect(parseManualReceipt(SECOND_ID.toUpperCase(), PB07)).toMatchObject({ ok: false, error: 'loan-id' })
    expect(parseManualReceipt(SECOND_ID.slice(0, 12), PB07).ok).toBe(false)
    expect(parseManualReceipt(SECOND_ID, { deskId: 'desk1', assetId: 'PB-02' })).toMatchObject({
      ok: true,
      value: { assetId: 'PB-02' },
    })
  })

  it('shortens IDs for display only', () => {
    expect(idPrefix(PRIOR_ID)).toBe('2ff3…1e20')
  })
})
