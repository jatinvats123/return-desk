// The pass timeline: what the chain proves about one loan, step by step, and nothing more. Times come only from the
// loan account; a refund is "verified" only when the strict finalized-transaction proof passed. Missing history is
// shown as missing, never filled in.
import { isOverdue } from '@/generated/chain-client'
import type { Verdict } from '@/features/receipt/loan-evidence'
import { units } from '@/features/receipt/loan-evidence'
import { idPrefix } from '@/features/receipt/receipt-code'

export type StepLevel = 'verified' | 'recorded' | 'pending' | 'missing'

export interface TimelineStep {
  id: 'issued' | 'funded' | 'due' | 'returned' | 'credit'
  title: string
  /** ISO time from the loan account, when the chain records one. */
  at: string | null
  detail: string
  level: StepLevel
  /** Public devnet transaction that backs this step, when known. */
  signature: string | null
}

export const LEVEL_TEXT: Record<StepLevel, string> = {
  verified: 'Verified transaction',
  recorded: 'Loan account record',
  pending: 'Not yet',
  missing: 'Proof unavailable',
}

type Checked = Extract<Verdict, { kind: 'checked' }>

export function passTimeline(v: Checked, now: Date): TimelineStep[] {
  const loan = v.receipt.loan
  if (!loan || v.receipt.state === 'not-found' || v.receipt.state === 'mismatch') return []
  const amount = units(loan)
  const steps: TimelineStep[] = [
    {
      id: 'issued',
      title: 'Terms issued by the desk',
      at: null,
      detail: `${loan.termHours} h loan, terms digest ${idPrefix(loan.termsDigest, 4)}. The loan account does not record when the offer was made.`,
      level: 'recorded',
      signature: null,
    },
  ]
  if (!loan.fundedAt) {
    steps.push({
      id: 'funded',
      title: v.receipt.state === 'replaced' ? 'Never funded · offer replaced' : 'Not funded yet',
      at: null,
      detail: 'No deposit is locked for this loan.',
      level: 'pending',
      signature: null,
    })
    return steps
  }
  steps.push({
    id: 'funded',
    title: `Deposit locked · ${amount}`,
    at: loan.fundedAt,
    detail: `Exactly ${loan.principalRaw} atomic units (${loan.decimals} decimals) on Solana devnet.`,
    level: 'recorded',
    signature: v.pinned?.loan.loanId === loan.loanId ? v.pinned.fundSignature : null,
  })
  if (loan.dueAt) {
    const late = isOverdue(loan, now)
    steps.push({
      id: 'due',
      title: late ? 'Due · now overdue' : loan.status === 'ACTIVE' ? 'Due back' : 'Was due',
      at: loan.dueAt,
      detail: late
        ? 'Past due. In this test desk the deposit stays refundable through a valid worker return; staff review it.'
        : 'Return the item to the desk by this time.',
      level: 'recorded',
      signature: null,
    })
  }
  if (loan.status !== 'RETURNED') {
    steps.push({
      id: 'returned',
      title: 'Not returned yet',
      at: null,
      detail: 'The deposit is still locked in the loan vault.',
      level: 'pending',
      signature: null,
    })
    return steps
  }
  steps.push({
    id: 'returned',
    title: 'Loan closed as returned',
    at: loan.returnedAt,
    detail: 'The loan account reads RETURNED. A status alone does not prove payment; see the credit below.',
    level: 'recorded',
    signature: null,
  })
  const proven = v.receipt.state === 'refunded' && !!v.receipt.refundSignature
  steps.push({
    id: 'credit',
    title: proven ? `Borrower credited · ${amount}` : 'Borrower credit not proven',
    at: null,
    detail: proven
      ? 'Finalized return transaction: exact credit to the original borrower account and the same debit from the loan vault. The worker signed it; the borrower did not.'
      : 'No finalized transaction proving the exact refund was found (only the latest 20 signatures of the loan are searched). Nothing is claimed.',
    level: proven ? 'verified' : 'missing',
    signature: proven ? v.receipt.refundSignature : null,
  })
  return steps
}

/** "This refund belongs to an earlier loan": the receipt's loan was refunded while the item now holds another loan. */
export function earlierLoanNotice(v: Checked) {
  const current = v.item.loan
  if (v.receipt.state !== 'refunded' || !v.receipt.loan || !current) return null
  if (current.loanId === v.receipt.loan.loanId) return null
  return {
    receiptLoan: idPrefix(v.receipt.loan.loanId, 4),
    currentLoan: idPrefix(current.loanId, 4),
    currentState: v.item.title,
  }
}
