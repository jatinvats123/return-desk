// FIXTURE READER: an in-memory practice loan so desk intake and the active-loan view can be built before the program
// exists (P4). Nothing here reads or proves chain state. Every record carries source "fixture" and the UI labels it.
import { Loan, LoanReader, LoanRecord } from './loan'

/** Clearly fake, valid-looking base58 placeholders. Not real accounts. */
export const FIXTURE_BORROWER = 'PracticeBorrower1111111111111111111111111111'
export const FIXTURE_WORKER = 'PracticeWorker11111111111111111111111111111'

export function fixtureLoan(now: number, overrides: Partial<Loan> = {}): Loan {
  const fundedAt = new Date(now - 60 * 60 * 1000)
  return {
    cluster: 'devnet',
    programId: null,
    deskId: 'desk1',
    assetId: 'PB-07',
    loanId: 'practice-0001',
    status: 'ACTIVE',
    worker: FIXTURE_WORKER,
    borrower: FIXTURE_BORROWER,
    mint: null,
    decimals: 6,
    principalRaw: '5000000000',
    termHours: 4,
    quoteExpiresAt: null,
    fundedAt: fundedAt.toISOString(),
    dueAt: new Date(fundedAt.getTime() + 4 * 60 * 60 * 1000).toISOString(),
    returnedAt: null,
    policyVersion: 'demo-v1',
    termsDigest: null,
    ...overrides,
  }
}

export function createFixtureLoanReader({
  loans,
  delayMs = 300,
  now = Date.now,
}: { loans?: Loan[]; delayMs?: number; now?: () => number } = {}): LoanReader {
  const wait = () => (delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve())
  const all = () => loans ?? [fixtureLoan(now())]
  const record = (loan: Loan | undefined): LoanRecord | null =>
    loan ? { loan, source: 'fixture', testAsset: 'DEMO_SKR' } : null
  return {
    kind: 'fixture',
    async getActiveLoan({ deskId, assetId }) {
      await wait()
      return record(all().find((l) => l.status === 'ACTIVE' && l.deskId === deskId && l.assetId === assetId))
    },
    async getBorrowerLoan(borrower) {
      await wait()
      return record(all().find((l) => l.status === 'ACTIVE' && l.borrower === borrower))
    },
    async listDeskLoans(deskId) {
      await wait()
      return all()
        .filter((l) => l.deskId === deskId)
        .map((l) => record(l)!)
    },
  }
}
