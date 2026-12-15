// Independent evidence for one receipt: the exact loan it names, and what the item points at now. Read-only. Payment
// is never inferred from a status or a balance alone: a refund is shown only with a finalized transaction that passes
// the strict proof for this exact loan.
import { ClientError, isOverdue, Loan } from '@/generated/chain-client'
import { formatUnits } from '@/utils/token-units'
import { PINNED_LOANS, PinnedLoan, testAssetFor } from './pinned'
import { receiptReturnAccounts, ReceiptTransaction, returnTransactionProof } from './receipt'
import type { ReceiptCode } from './receipt-code'

export interface EvidenceRead {
  /** The exact loan named by the receipt, or null when no such account exists. */
  loan: Loan | null
  /** What the item points at now (an OFFERED or ACTIVE loan), or null when free. */
  current: Loan | null
  /** The item pointer could not be resolved (for example it points at a loan that just closed). */
  currentError: string | null
  /** Token balance of the receipt loan's vault. Null when the account does not exist. */
  vault: bigint | null
  /** Whether the borrower's original token account (the refund destination) exists. Null without a loan. */
  destinationExists: boolean | null
  /** Distinct RPC context slots behind this read. More than one means it may straddle a change. */
  slots: number[]
}

export interface EvidenceSource {
  read(assetId: string, loanId: string): Promise<EvidenceRead>
  getTransaction(signature: string): Promise<ReceiptTransaction | null>
  /** Successful finalized signatures that touched this loan account. Candidates only: each is proven or ignored. */
  findReturnSignatures(assetId: string, loanId: string): Promise<string[]>
}

export type ReceiptState =
  'refunded' | 'returned-unconfirmed' | 'active' | 'overdue' | 'offered' | 'replaced' | 'not-found' | 'mismatch'

export type ItemState = 'free' | 'this-loan' | 'other-active' | 'other-overdue' | 'other-offered' | 'unknown'

export interface ReceiptFact {
  state: ReceiptState
  loan: Loan | null
  title: string
  amount: string | null
  detail: string
  /** The finalized return transaction that passed the strict proof. Only set for `refunded`. */
  refundSignature: string | null
  issues: string[]
}

export interface ItemFact {
  state: ItemState
  loan: Loan | null
  title: string
  amount: string | null
  detail: string
}

export type Verdict =
  | {
      kind: 'checked'
      receipt: ReceiptFact
      item: ItemFact
      pinned: PinnedLoan | null
      checkedAt: string
      slot: number
    }
  | { kind: 'transition'; detail: string; pinned: PinnedLoan | null }
  | { kind: 'refused'; detail: string; pinned: PinnedLoan | null }
  | { kind: 'unavailable'; detail: string; pinned: PinnedLoan | null }

const MAX_CANDIDATES = 10
const PINNED_FIELDS: (keyof Loan)[] = [
  'programId',
  'deskId',
  'assetId',
  'loanId',
  'worker',
  'borrower',
  'mint',
  'principalRaw',
  'termHours',
  'policyVersion',
  'termsDigest',
  'fundedAt',
  'dueAt',
]

export const units = (loan: Loan) => `${formatUnits(loan.principalRaw, loan.decimals)} ${testAssetFor(loan.mint)}`

const fingerprint = (r: EvidenceRead) =>
  JSON.stringify([
    r.loan?.status,
    r.loan?.returnedAt,
    r.current?.loanId,
    r.current?.status,
    r.vault?.toString(),
    r.currentError,
  ])

/** Pointer and loan state that cannot both be true at one moment. */
function contradictory(r: EvidenceRead) {
  if (!r.loan) return false
  if (r.loan.status === 'ACTIVE' && r.current?.loanId !== r.loan.loanId) return true
  if (r.loan.status === 'RETURNED' && r.current?.loanId === r.loan.loanId) return true
  return false
}

const settledRead = (r: EvidenceRead) => new Set(r.slots).size <= 1 && !r.currentError && !contradictory(r)

/** Chain refusals (wrong desk, wrong cluster, unexpected accounts) are verification failures, not outages. */
function isRefusal(error: unknown) {
  return error instanceof ClientError && error.code !== 'NOT_FOUND'
}

function itemFact(r: EvidenceRead, loanId: string, assetId: string, now: Date): ItemFact {
  if (r.currentError) {
    return {
      state: 'unknown',
      loan: null,
      title: `Could not confirm ${assetId}'s current loan`,
      amount: null,
      detail: r.currentError,
    }
  }
  const c = r.current
  if (!c) {
    return {
      state: 'free',
      loan: null,
      title: `No open loan on ${assetId} now`,
      amount: null,
      detail: 'The item does not point at any loan.',
    }
  }
  if (c.loanId === loanId) {
    return {
      state: 'this-loan',
      loan: c,
      title: `This is ${assetId}'s current loan`,
      amount: units(c),
      detail: 'The item points at the loan on this receipt.',
    }
  }
  if (c.status === 'OFFERED') {
    return {
      state: 'other-offered',
      loan: c,
      title: 'Different loan offered, not funded',
      amount: units(c),
      detail: 'Staff prepared terms for another borrower. No deposit is locked for it yet.',
    }
  }
  const overdue = isOverdue(c, now)
  return {
    state: overdue ? 'other-overdue' : 'other-active',
    loan: c,
    title: overdue ? 'Different loan still open, overdue' : 'Different loan still open',
    amount: units(c),
    detail: `Deposit locked ${c.fundedAt ? `since ${c.fundedAt.replace('.000Z', 'Z')}` : ''}, due ${c.dueAt?.replace('.000Z', 'Z') ?? 'unknown'}.`,
  }
}

async function receiptFact(
  r: EvidenceRead,
  receipt: ReceiptCode,
  pinned: PinnedLoan | null,
  source: EvidenceSource,
  now: Date,
  laterLoan: boolean,
): Promise<ReceiptFact> {
  const loan = r.loan
  const base = { loan, amount: loan ? units(loan) : null, refundSignature: null, issues: [] as string[] }
  if (!loan) {
    return {
      ...base,
      state: 'not-found',
      title: 'No loan with this ID',
      detail: `There is no loan account with this exact ID for ${receipt.assetId} at ${receipt.deskId}. Check the code and try again.`,
    }
  }
  if (pinned) {
    const differs = PINNED_FIELDS.filter((f) => String(loan[f]) !== String(pinned.loan[f]))
    if (pinned.loan.status === 'RETURNED' && (loan.status !== 'RETURNED' || loan.returnedAt !== pinned.loan.returnedAt))
      differs.push('status')
    if (differs.length) {
      return {
        ...base,
        state: 'mismatch',
        title: 'Does not match the pinned record',
        detail: `The loan on chain differs from this app's pinned record (${differs.join(', ')}). Nothing is shown as verified.`,
        issues: differs,
      }
    }
  }

  if (loan.status === 'RETURNED') {
    const issues: string[] = []
    if (r.vault !== null && r.vault !== 0n) issues.push(`The loan vault still holds ${r.vault} atomic units.`)
    if (r.current?.loanId === loan.loanId) issues.push('The item still points at this loan.')
    const bound = receiptReturnAccounts(loan)
    let candidates: string[] = []
    let readFailed = false
    try {
      candidates = pinned?.returnSignature
        ? [pinned.returnSignature]
        : (await source.findReturnSignatures(loan.assetId, loan.loanId)).slice(0, MAX_CANDIDATES)
    } catch {
      readFailed = true
    }
    for (const signature of issues.length || !bound ? [] : candidates) {
      let tx: ReceiptTransaction | null
      try {
        tx = await source.getTransaction(signature)
      } catch {
        readFailed = true
        continue
      }
      if (!tx) continue
      if (pinned && (bound![5] !== pinned.borrowerAta || bound![6] !== pinned.vault)) continue
      const proof = returnTransactionProof(loan, tx)
      if (proof.ok) {
        return {
          ...base,
          state: 'refunded',
          title: laterLoan ? 'Earlier loan refunded' : 'Loan refunded',
          refundSignature: signature,
          detail: `Finalized return: the original borrower account received exactly ${units(loan)} and the loan vault paid out the same amount.`,
        }
      }
    }
    return {
      ...base,
      state: 'returned-unconfirmed',
      title: 'Closed as returned · refund not confirmed',
      issues,
      detail: issues.length
        ? `The loan reads RETURNED, but the settlement does not check out. ${issues.join(' ')}`
        : readFailed
          ? 'The loan reads RETURNED, but the refund transaction could not be read right now. Check again.'
          : 'The loan reads RETURNED, but no finalized transaction proving the exact refund was found. A status alone is not proof of payment.',
    }
  }

  const isCurrent = r.current?.loanId === loan.loanId
  if (loan.status === 'OFFERED') {
    return isCurrent
      ? {
          ...base,
          state: 'offered',
          title: 'Offered, not funded yet',
          detail: 'Staff prepared these terms. No deposit is locked until the borrower funds it.',
        }
      : {
          ...base,
          state: 'replaced',
          title: 'Offer replaced · never funded',
          detail: 'This offer was replaced before any deposit was locked. It cannot be funded or returned.',
        }
  }

  // ACTIVE: status, refund destination and the vault's exact amount, read together.
  const issues: string[] = []
  if (!isCurrent) issues.push('The loan reads ACTIVE but the item points elsewhere.')
  if (r.vault !== BigInt(loan.principalRaw))
    issues.push(`The vault holds ${r.vault ?? 'no account'} atomic units, expected ${loan.principalRaw}.`)
  if (r.destinationExists === false)
    issues.push("The borrower's original token account is missing, so staff must review before any return.")
  if (!isCurrent) {
    return { ...base, state: 'mismatch', title: 'Loan and item disagree', issues, detail: issues.join(' ') }
  }
  const overdue = isOverdue(loan, now)
  return {
    ...base,
    state: overdue ? 'overdue' : 'active',
    title: overdue ? 'This loan is still open, overdue' : 'This loan is still open',
    issues,
    detail: issues.length
      ? issues.join(' ')
      : `${units(loan)} is locked in the loan vault. It goes back to the original borrower account when staff record the return.`,
  }
}

/**
 * Check one receipt against live devnet. A read whose parts come from different slots, or that is self-contradictory,
 * is treated as a possible transition and read again. Only an agreeing recheck is reported.
 */
export async function verifyReceipt(
  receipt: ReceiptCode,
  source: EvidenceSource,
  {
    now = new Date(),
    pinnedLoans = PINNED_LOANS,
  }: { now?: Date; pinnedLoans?: Readonly<Record<string, PinnedLoan>> } = {},
): Promise<Verdict> {
  const pinned = Object.hasOwn(pinnedLoans, receipt.loanId) ? pinnedLoans[receipt.loanId] : null
  if (pinned && (pinned.loan.assetId !== receipt.assetId || pinned.loan.deskId !== receipt.deskId)) {
    return { kind: 'refused', detail: 'This receipt does not match the pinned record for its loan ID.', pinned: null }
  }
  let read: EvidenceRead
  try {
    read = await source.read(receipt.assetId, receipt.loanId)
    if (!settledRead(read)) {
      const again = await source.read(receipt.assetId, receipt.loanId)
      if (!settledRead(again) && fingerprint(again) !== fingerprint(read)) {
        return {
          kind: 'transition',
          detail: 'The desk records changed while they were being read. Nothing is concluded yet. Check again.',
          pinned,
        }
      }
      read = again
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return isRefusal(error)
      ? { kind: 'refused', detail: `Chain data does not match this app's pinned desk: ${message}`, pinned }
      : { kind: 'unavailable', detail: message, pinned }
  }
  const item = itemFact(read, receipt.loanId, receipt.assetId, now)
  const laterLoan = item.state === 'other-active' || item.state === 'other-overdue' || item.state === 'other-offered'
  let fact: ReceiptFact
  try {
    fact = await receiptFact(read, receipt, pinned, source, now, laterLoan)
  } catch (error) {
    return { kind: 'unavailable', detail: error instanceof Error ? error.message : String(error), pinned }
  }
  return {
    kind: 'checked',
    receipt: fact,
    item,
    pinned,
    checkedAt: now.toISOString(),
    slot: Math.max(...read.slots, 0),
  }
}

/** Open loans can change while the screen is open (for example B is returned later), so they are re-read. */
export function isStillChanging(verdict: Verdict | undefined) {
  if (!verdict || verdict.kind === 'transition') return true
  if (verdict.kind !== 'checked') return false
  return (
    ['active', 'overdue', 'offered', 'returned-unconfirmed'].includes(verdict.receipt.state) ||
    verdict.item.state !== 'free'
  )
}
