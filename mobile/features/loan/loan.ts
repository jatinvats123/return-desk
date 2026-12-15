/**
 * Loan as the mobile app sees it (pilot contract v1, logical interface). P publishes the real ABI under
 * chain/exports; the M4 wrapper maps it onto this shape. Public keys are base58, times ISO UTC, amounts atomic
 * decimal strings, and fields that do not exist yet are null.
 */
export type LoanStatus = 'OFFERED' | 'ACTIVE' | 'RETURNED'

export interface Loan {
  cluster: 'devnet'
  programId: string | null
  deskId: string
  assetId: string
  loanId: string
  status: LoanStatus
  worker: string | null
  borrower: string | null
  mint: string | null
  decimals: number
  principalRaw: string
  termHours: number
  quoteExpiresAt: string | null
  fundedAt: string | null
  dueAt: string | null
  returnedAt: string | null
  policyVersion: string
  termsDigest: string | null
}

/** Where a loan record came from. Fixture records are practice data and are labelled as such everywhere. */
export type LoanSource = 'fixture' | 'chain'

export interface LoanRecord {
  loan: Loan
  source: LoanSource
  /** Test token symbol, resolved by the reader from the configured mint allowlist, never from the loan itself. */
  testAsset: string
}

/** OVERDUE is derived for display only; it never changes what a worker may do. */
export function isOverdue(loan: Loan, now: number) {
  return loan.status === 'ACTIVE' && !!loan.dueAt && now > Date.parse(loan.dueAt)
}

export interface LoanReader {
  readonly kind: 'fixture' | 'chain'
  /** The active loan bound to this desk item, if any. */
  getActiveLoan(query: { deskId: string; assetId: string }): Promise<LoanRecord | null>
  /** The borrower's own active loan, if any. */
  getBorrowerLoan(borrower: string): Promise<LoanRecord | null>
  /** Every loan issued at this desk, settled or not, for the operator list. */
  listDeskLoans(deskId: string): Promise<LoanRecord[]>
}

/** Unresolved first (overdue, then soonest due), then settled ones. */
export function sortForOperator(records: LoanRecord[], now: number) {
  const rank = (r: LoanRecord) => (r.loan.status !== 'ACTIVE' ? 2 : isOverdue(r.loan, now) ? 0 : 1)
  const due = (r: LoanRecord) => (r.loan.dueAt ? Date.parse(r.loan.dueAt) : Number.MAX_SAFE_INTEGER)
  return [...records].sort((a, b) => rank(a) - rank(b) || due(a) - due(b))
}
