import { LoanRecord } from '@/features/loan/loan'

/** Balances read right before sending a return, so the final credit can be compared exactly afterwards. */
export interface ReturnEvidence {
  destination: string
  destinationBefore: string | null
  vault: string
  vaultBefore: string | null
}

export interface ReturnAttempt {
  signature: string | null
  /** Finalized block height beyond which the wallet payload cannot land. */
  lastValidBlockHeight?: string
}

/**
 * Program side of a physical return (pilot contract: returnLoan, getLoan). The chain implementation arrives with
 * chain/exports (M4); tests use the clearly marked fixture. A submission result is only a signature: it proves
 * nothing until `getLoan` reads the final state.
 */
export interface ReturnProgram {
  readonly kind: 'fixture' | 'chain'
  /** Whether this wallet is an authorised worker for the desk, from validated configuration or chain. */
  isDeskWorker(deskId: string, worker: string): Promise<boolean>
  /**
   * Builds, signs (worker wallet) and sends returnLoan for exactly this loan. `onPrepared` receives the pre-send
   * evidence before the wallet opens, so it can be persisted even if the send never answers.
   */
  submitReturn(request: {
    loanId: string
    deskId: string
    assetId: string
    worker: string
    onPrepared?: (evidence: ReturnEvidence) => Promise<void>
    onLifetime?: (lastValidBlockHeight: string) => Promise<void>
  }): Promise<{ signature: string }>
  /** Reads the loan by item and ID, for reconciliation after a submission or a restart. */
  getLoan(request: { assetId: string; loanId: string }): Promise<LoanRecord | null>
  /** Only a finalized failure or an expired transaction can unlock a retry. */
  canRetryAttempt?(attempt: ReturnAttempt): Promise<boolean>
  /** Optional settlement check after RETURNED: cleared pointer, empty vault, exact credit to the original account. */
  verifyReturn?(
    request: { assetId: string; loanId: string },
    evidence: ReturnEvidence | null,
  ): Promise<{ ok: boolean; detail: string }>
}

export type ReturnErrorCode =
  /** The worker declined in the wallet. Nothing was signed. */
  | 'declined'
  /** The wallet or network did not answer in time. The outcome is unknown. */
  | 'timeout'
  /** The connection dropped after the request left. The outcome is unknown. */
  | 'network'
  /** The program or cluster refused the transaction. Nothing changed. */
  | 'rejected'

export class ReturnError extends Error {
  constructor(
    readonly code: ReturnErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'ReturnError'
  }
}

export function returnErrorCode(error: unknown): ReturnErrorCode | undefined {
  if (error instanceof ReturnError) return error.code
  const code = error && typeof error === 'object' && 'code' in error ? (error as { code: unknown }).code : undefined
  // Seeker Connect reports a wallet-side refusal with these codes.
  if (code === 'cancelled' || code === 'request-declined' || code === 'authorization-declined') return 'declined'
  return undefined
}

/** After these, the transaction may or may not have landed: never resend before re-reading the loan. */
export function isUnknownOutcome(error: unknown) {
  const code = returnErrorCode(error)
  return code === 'timeout' || code === 'network' || code === undefined
}
