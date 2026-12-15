import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { Loan, LoanRecord } from '@/features/loan/loan'
import { useLoanReader } from '@/features/loan/use-loan'
import { formatError } from '@/utils/format-error'
import { loadPendingReturns, PendingReturn, removePendingReturn, savePendingReturn } from './pending-returns'
import { isUnknownOutcome, returnErrorCode, ReturnProgram } from './return-program'

export type ReturnStep =
  /** The worker has to check the physical unit and its serial. */
  | { kind: 'inspect'; record: LoanRecord }
  /** Refund units and destination are on screen; nothing signed yet. */
  | { kind: 'confirm'; record: LoanRecord; notice?: string; retryAttempt?: PendingReturn }
  | { kind: 'submitting'; record: LoanRecord }
  /**
   * Sent, or possibly sent, but the final state has not been read. `unknown` means the submission may not have landed;
   * `retryAttempt` requires a resolved transaction attempt and a fresh ACTIVE read.
   */
  | {
      kind: 'pending'
      record: LoanRecord
      signature: string | null
      unknown: boolean
      retryAttempt?: PendingReturn
      notice?: string
    }
  | { kind: 'checking'; record: LoanRecord; signature: string | null; unknown: boolean }
  /** A fresh read shows RETURNED for the original borrower. Never set from a signature alone. */
  | { kind: 'refunded'; record: LoanRecord; returnedAt: string; detail?: string }
  /** Someone already returned this loan; this phone's submission changed nothing. */
  | { kind: 'already-returned'; record: LoanRecord; returnedAt: string | null }
  | { kind: 'error'; record: LoanRecord; message: string }

/** The loan read back is the same loan, for the same borrower, item and amount. */
export function sameLoan(a: Loan, b: Loan) {
  return (
    a.loanId === b.loanId &&
    a.deskId === b.deskId &&
    a.assetId === b.assetId &&
    a.borrower === b.borrower &&
    a.principalRaw === b.principalRaw &&
    a.decimals === b.decimals &&
    a.mint === b.mint &&
    a.programId === b.programId && a.worker === b.worker && a.termsDigest === b.termsDigest
  )
}

/**
 * Worker return flow for one active loan: Inspect → Confirm → Pending → Refunded (or Already returned).
 * Refunded is reached only when a fresh read of the loan shows RETURNED for the same loan and borrower. A dropped
 * connection or timeout leaves a persisted pending entry and never resends automatically.
 */
export function useReturnFlow(initial: LoanRecord, program: ReturnProgram | null, worker: string | null) {
  const reader = useLoanReader()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<ReturnStep>({ kind: 'inspect', record: initial })
  const busy = useRef(false)
  const record = initial

  const guard = useCallback(async (action: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    try {
      await action()
    } finally {
      busy.current = false
    }
  }, [])

  const reconcile = useCallback(
    async (signature: string | null, unknown: boolean) => {
      if (!program) return
      setStep({ kind: 'checking', record, signature, unknown })
      let read: LoanRecord | null
      try {
        read = await program.getLoan({ assetId: record.loan.assetId, loanId: record.loan.loanId })
      } catch (error) {
        setStep({
          kind: 'pending',
          record,
          signature,
          unknown,
          notice: `Could not read the loan: ${formatError(error)} Check again when connected.`,
        })
        return
      }
      if (!read || !sameLoan(read.loan, record.loan)) {
        setStep({
          kind: 'error',
          record,
          message: 'The loan read back does not match the one shown. Do not hand anything over; ask an operator.',
        })
        return
      }
      if (read.loan.status === 'RETURNED' && read.loan.returnedAt) {
        let detail: string | undefined
        if (program.verifyReturn) {
          const evidence = (await loadPendingReturns()).find((p) => p.loanId === record.loan.loanId)?.evidence ?? null
          const check = await program
            .verifyReturn({ assetId: record.loan.assetId, loanId: record.loan.loanId }, evidence)
            .catch((error: unknown) => ({
              ok: false,
              detail: `the settlement could not be checked: ${formatError(error)}`,
            }))
          if (!check.ok) {
            // Keep the pending entry: this needs a person, not another send.
            setStep({
              kind: 'error',
              record: read,
              message: `Recorded RETURNED onchain, but ${check.detail} Record it and ask an operator. Do not resend.`,
            })
            return
          }
          detail = check.detail
        }
        await removePendingReturn(record.loan.loanId)
        await queryClient.invalidateQueries({ queryKey: ['loan'] })
        setStep({ kind: 'refunded', record: read, returnedAt: read.loan.returnedAt, detail })
        return
      }
      const attempt = (await loadPendingReturns()).find((p) => p.loanId === record.loan.loanId)
      const resolved = attempt && (await program.canRetryAttempt?.(attempt).catch(() => false))
      const rechecked = resolved ? await program.getLoan({ assetId: record.loan.assetId, loanId: record.loan.loanId }).catch(() => null) : null
      const canRetry = !!rechecked && rechecked.loan.status === 'ACTIVE' && sameLoan(rechecked.loan, record.loan)
      setStep({
        kind: 'pending',
        record,
        signature,
        unknown,
        retryAttempt: canRetry ? attempt : undefined,
        notice: canRetry
          ? 'The earlier attempt expired or failed, and the loan is still active. You can review and retry.'
          : signature ? 'Sent, but not confirmed onchain yet. Check again before attempting another return.'
            : 'The outcome is still unconfirmed. Check again before attempting another return.',
      })
    },
    [program, queryClient, record],
  )

  const inspected = useCallback(() => setStep({ kind: 'confirm', record }), [record])

  const confirm = useCallback(
    () =>
      guard(async () => {
        if (!program || !worker || step.kind !== 'confirm') return
        setStep({ kind: 'submitting', record })
        // A return already sent from this phone must be settled or confirmed absent before another is sent.
        const earlier = (await loadPendingReturns()).find((p) => p.loanId === record.loan.loanId)
        const retryAttempt = step.retryAttempt
        const reviewingSameAttempt = retryAttempt && earlier?.submittedAt === retryAttempt.submittedAt &&
          earlier.signature === retryAttempt.signature && earlier.lastValidBlockHeight === retryAttempt.lastValidBlockHeight
        if (earlier && !reviewingSameAttempt) {
          setStep({
            kind: 'pending',
            record,
            signature: earlier.signature,
            unknown: earlier.signature === null,
            notice: 'A return for this loan was already sent from this phone. Check its status before trying again.',
          })
          return
        }
        // The item's current loan must still be exactly the loan on screen.
        let current: LoanRecord | null
        try {
          current = await reader.getActiveLoan({ deskId: record.loan.deskId, assetId: record.loan.assetId })
        } catch (error) {
          setStep({
            kind: 'confirm',
            record,
            retryAttempt,
            notice: `Could not re-check the loan: ${formatError(error)} Nothing was signed.`,
          })
          return
        }
        if (!current || !sameLoan(current.loan, record.loan) || current.loan.status !== 'ACTIVE') {
          setStep({
            kind: 'error',
            record,
            message: `The current loan for ${record.loan.assetId} is not the one shown. Nothing was signed. Scan the unit again.`,
          })
          return
        }
        const pending: PendingReturn = {
          loanId: record.loan.loanId,
          deskId: record.loan.deskId,
          assetId: record.loan.assetId,
          signature: null,
          submittedAt: new Date().toISOString(),
        }
        // Persist before the wallet opens, so a crash mid-request still leaves a trace to reconcile.
        await savePendingReturn(pending)
        try {
          let prepared: PendingReturn = pending
          const { signature } = await program.submitReturn({
            loanId: record.loan.loanId,
            deskId: record.loan.deskId,
            assetId: record.loan.assetId,
            worker,
            onPrepared: async (evidence) => {
              prepared = { ...prepared, evidence }
              await savePendingReturn(prepared)
            },
            onLifetime: async (lastValidBlockHeight) => {
              prepared = { ...prepared, lastValidBlockHeight }
              await savePendingReturn(prepared)
            },
          })
          await savePendingReturn({ ...prepared, signature })
          await reconcile(signature, false)
        } catch (error) {
          const code = returnErrorCode(error)
          if (code === 'declined') {
            await removePendingReturn(pending.loanId)
            setStep({ kind: 'confirm', record, notice: 'You declined in the wallet. Nothing was signed.' })
          } else if (code === 'rejected') {
            await removePendingReturn(pending.loanId)
            // A rejection can mean someone else already returned it: read the state before saying anything else.
            const read = await program
              .getLoan({ assetId: record.loan.assetId, loanId: record.loan.loanId })
              .catch(() => null)
            if (read && sameLoan(read.loan, record.loan) && read.loan.status === 'RETURNED') {
              setStep({ kind: 'already-returned', record: read, returnedAt: read.loan.returnedAt })
            } else {
              setStep({
                kind: 'confirm',
                record,
                notice: `The return was refused: ${formatError(error)} Nothing changed.`,
              })
            }
          } else if (isUnknownOutcome(error)) {
            setStep({
              kind: 'pending',
              record,
              signature: null,
              unknown: true,
              notice:
                'The connection dropped before the result came back. It may or may not have gone through. Check the status; do not hand anything over yet.',
            })
          }
        }
      }),
    [guard, program, reader, reconcile, record, step, worker],
  )

  const check = useCallback(
    () =>
      guard(async () => {
        if (step.kind !== 'pending') return
        await reconcile(step.signature, step.unknown)
      }),
    [guard, reconcile, step],
  )

  const retry = useCallback(
    () =>
      guard(async () => {
        if (step.kind !== 'pending' || !step.retryAttempt) return
        setStep({ kind: 'confirm', record, retryAttempt: step.retryAttempt })
      }),
    [guard, record, step],
  )

  return { step, inspected, confirm, check, retry }
}
