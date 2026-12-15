// TEST FIXTURE ONLY: an in-memory program for isolated return-flow tests. It lives under test/ so app code can never
// import it (enforced by test/mock-isolation.test.ts). Each behaviour is scripted per call; nothing touches a chain.
import { vi } from 'vitest'
import { Loan, LoanRecord } from '@/features/loan/loan'
import { ReturnError, ReturnProgram } from '@/features/return/return-program'

type Submit = ReturnProgram['submitReturn']

export function createFixtureReturnProgram({ loans, workers }: { loans: Loan[]; workers: string[] }) {
  const state = new Map(loans.map((loan) => [loan.loanId, { ...loan }]))
  let seq = 0
  const settle = (loanId: string) => {
    const loan = state.get(loanId)
    if (!loan || loan.status !== 'ACTIVE') throw new ReturnError('rejected', 'Loan is not active.')
    state.set(loanId, { ...loan, status: 'RETURNED', returnedAt: new Date().toISOString() })
    seq += 1
    return { signature: `FixtureSig${seq}`.padEnd(64, '1') }
  }
  const record = (loan: Loan | undefined): LoanRecord | null =>
    loan ? { loan: { ...loan }, source: 'fixture', testAsset: 'DEMO_SKR' } : null
  const submitReturn = vi.fn<Submit>(async ({ loanId }) => settle(loanId))
  const canRetryAttempt = vi.fn<NonNullable<ReturnProgram['canRetryAttempt']>>(async () => false)
  const program: ReturnProgram = {
    kind: 'fixture',
    isDeskWorker: vi.fn(async (_deskId: string, worker: string) => workers.includes(worker)),
    submitReturn: (request) => submitReturn(request),
    getLoan: vi.fn(async ({ loanId }: { assetId: string; loanId: string }) => record(state.get(loanId))),
    canRetryAttempt,
  }
  return {
    program,
    submitReturn,
    canRetryAttempt,
    state,
    /** Settle on chain without telling the caller: models a transaction that landed after a timeout. */
    settleSilently: (loanId: string) => void settle(loanId),
    /** As if another worker returned it first. */
    returnedElsewhere: (loanId: string) => void settle(loanId),
  }
}
