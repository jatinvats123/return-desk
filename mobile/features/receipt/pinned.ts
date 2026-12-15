// Pinned public records bundled with the app. Trust values (desk, worker, mint, IDs, digests) come only from here and
// config/devnet-pilot.json, never from a scan or the network. Both loan records are copied unchanged from
// integration/ (verified-return.json and the public fields of prepared-loan.json). The example slips are
// demo/codes.json, unchanged.
import examples from '@/config/receipt-examples.json'
import openLoan from '@/config/open-loan.json'
import pilot from '@/config/devnet-pilot.json'
import recorded from '@/config/verified-return.json'
import type { Loan } from '@/generated/chain-client'
import { parseReceiptCode, ReceiptCode } from './receipt-code'

const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/
const KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export interface PinnedLoan {
  loan: Loan
  /** The finalized worker return, when one was recorded. */
  returnSignature: string | null
  fundSignature: string
  borrowerAta: string
  vault: string
}

export function parsePinnedLoan(input: unknown): PinnedLoan | null {
  const r = input as {
    loan?: Loan
    signature?: unknown
    fundSignature?: unknown
    borrowerAta?: unknown
    vault?: unknown
  }
  const l = r?.loan
  const c = pilot.config
  if (!l || l.cluster !== 'devnet' || l.programId !== c.programId || l.deskId !== c.deskId || l.worker !== c.worker)
    return null
  if (!Object.values(c.mints).includes(l.mint) || !/^(?!0{64}$)[0-9a-f]{64}$/.test(l.loanId)) return null
  if (!/^[0-9a-f]{64}$/.test(l.termsDigest) || !/^[1-9]\d*$/.test(l.principalRaw) || !KEY.test(l.borrower)) return null
  if (!SIGNATURE.test(String(r.fundSignature)) || !KEY.test(String(r.borrowerAta)) || !KEY.test(String(r.vault)))
    return null
  const returnSignature = r.signature === undefined ? null : String(r.signature)
  if (returnSignature !== null && (!SIGNATURE.test(returnSignature) || l.status !== 'RETURNED')) return null
  return {
    loan: l,
    returnSignature,
    fundSignature: String(r.fundSignature),
    borrowerAta: String(r.borrowerAta),
    vault: String(r.vault),
  }
}

export const PINNED_LOANS: Readonly<Record<string, PinnedLoan>> = Object.freeze(
  Object.fromEntries(
    [parsePinnedLoan(recorded), parsePinnedLoan(openLoan)]
      .filter((p): p is PinnedLoan => !!p)
      .map((p) => [p.loan.loanId, p]),
  ),
)

export interface ReceiptExample {
  key: 'prior' | 'second'
  title: string
  receipt: ReceiptCode
  pinned: PinnedLoan
}

/** The two real example slips. An example whose code does not parse or match a pinned loan is left out. */
export const RECEIPT_EXAMPLES: readonly ReceiptExample[] = (
  [
    ['prior', 'Example slip 1', examples.prior],
    ['second', 'Example slip 2', examples.second],
  ] as const
).flatMap(([key, title, code]) => {
  const parsed = parseReceiptCode(code)
  const pinned = parsed.ok ? PINNED_LOANS[parsed.value.loanId] : undefined
  if (!parsed.ok || !pinned || pinned.loan.assetId !== parsed.value.assetId) return []
  return [{ key, title, receipt: parsed.value, pinned }]
})

export const EXAMPLE_ITEM_CODE = examples.item

/** Display symbol for a configured practice mint. */
export function testAssetFor(mint: string): string {
  if (mint === pilot.config.mints.DEMO_SKR) return 'DEMO_SKR'
  if (mint === pilot.config.mints.DEMO_USDC) return 'DEMO_USDC'
  return 'unknown token'
}
