// MOCK: the evidence source (chain reads), built from the pinned public records. No RPC. Proves the verdict logic:
// a refund needs strict transaction proof for THIS loan, status/balance alone never count, mixed-slot reads are
// rechecked, and outages or refusals are never shown as verified.
import { describe, expect, it, vi } from 'vitest'
import { ClientError, Loan } from '@/generated/chain-client'
import { EvidenceRead, EvidenceSource, isStillChanging, verifyReceipt } from './loan-evidence'
import { PINNED_LOANS, RECEIPT_EXAMPLES } from './pinned'
import { receiptReturnAccounts, ReceiptTransaction } from './receipt'
import { ReceiptCode } from './receipt-code'

const A = RECEIPT_EXAMPLES.find((e) => e.key === 'prior')!
const B = RECEIPT_EXAMPLES.find((e) => e.key === 'second')!
const loanA = A.pinned.loan
const loanB = B.pinned.loan
const BEFORE_DUE = new Date('2026-12-14T18:00:00Z')
const AFTER_DUE = new Date('2026-12-15T09:00:00Z')
const B_RETURNED: Loan = { ...loanB, status: 'RETURNED', returnedAt: '2026-12-15T08:00:00.000Z' }
const B_RETURN_SIG = '4'.repeat(88)

/** A finalized returnLoan transaction for `loan`, shaped like the RPC's, with an adjustable credit. */
function returnTx(
  loan: Loan,
  credit = BigInt(loan.principalRaw),
  over: Partial<ReceiptTransaction> = {},
): ReceiptTransaction {
  const accounts = receiptReturnAccounts(loan)!
  const [worker, , , , , ata, vault] = accounts
  const keys = [worker, ata, vault, loan.programId, ...accounts.filter((k) => ![worker, ata, vault].includes(k))]
  const bal = (i: number, amount: bigint) => ({
    accountIndex: i,
    mint: loan.mint,
    uiTokenAmount: { amount: amount.toString() },
  })
  const p = BigInt(loan.principalRaw)
  return {
    err: null,
    accountKeys: keys,
    signers: [loan.worker],
    instructions: [{ program: loan.programId, accounts, data: Uint8Array.of(5) }],
    pre: [bal(1, 5_000_000_000n), bal(2, p)],
    post: [bal(1, 5_000_000_000n + credit), bal(2, 0n)],
    ...over,
  }
}

function read(over: Partial<EvidenceRead> = {}): EvidenceRead {
  return {
    loan: loanA,
    current: loanB,
    currentError: null,
    vault: null,
    destinationExists: true,
    slots: [100],
    ...over,
  }
}

function source(
  reads: (EvidenceRead | Error)[],
  txs: Record<string, ReceiptTransaction | null> = {},
  candidates: string[] = [],
) {
  const queue = [...reads]
  const s: EvidenceSource = {
    read: vi.fn(async () => {
      const next = queue.length > 1 ? queue.shift()! : queue[0]
      if (next instanceof Error) throw next
      return next
    }),
    getTransaction: vi.fn(async (sig: string) => txs[sig] ?? null),
    findReturnSignatures: vi.fn(async () => candidates),
  }
  return s
}

const txA = { [A.pinned.returnSignature!]: returnTx(loanA) }

async function check(receipt: ReceiptCode, s: EvidenceSource, now = BEFORE_DUE) {
  return verifyReceipt(receipt, s, { now })
}

describe('old receipt next to a newer loan on the same item', () => {
  it('shows both facts together: earlier loan refunded, different loan still open', async () => {
    const v = await check(A.receipt, source([read()], txA))
    expect(v.kind).toBe('checked')
    if (v.kind !== 'checked') return
    expect(`${v.receipt.title} · ${v.receipt.amount}`).toBe('Earlier loan refunded · 5,000 DEMO_SKR')
    expect(`${v.item.title} · ${v.item.amount}`).toBe('Different loan still open · 5,018.691306 DEMO_SKR')
    expect(v.receipt.refundSignature).toBe(A.pinned.returnSignature)
    expect(v.item.loan?.loanId).toBe(loanB.loanId)
  })

  it('never reads the refund from status or balance alone: missing history stays unconfirmed', async () => {
    const v = await check(A.receipt, source([read()], {}))
    expect(v.kind === 'checked' && v.receipt.state).toBe('returned-unconfirmed')
    expect(v.kind === 'checked' && v.receipt.detail).toMatch(/not proof of payment/)
  })

  it('refuses a refund with the wrong credit, a borrower signer or a failed transaction', async () => {
    const sig = A.pinned.returnSignature!
    for (const tx of [
      returnTx(loanA, 4_999_000_000n),
      returnTx(loanA, undefined, { signers: [loanA.worker, loanA.borrower] }),
      returnTx(loanA, undefined, { err: { InstructionError: [0, { Custom: 6003 }] } }),
      returnTx(loanA, undefined, {
        instructions: [{ program: loanA.programId, accounts: [], data: Uint8Array.of(5) }],
      }),
    ]) {
      const v = await check(A.receipt, source([read()], { [sig]: tx }))
      expect(v.kind === 'checked' && v.receipt.state).toBe('returned-unconfirmed')
    }
  })

  it('a settled-looking loan whose vault still holds tokens is not called refunded', async () => {
    const v = await check(A.receipt, source([read({ vault: 1n })], txA))
    expect(v.kind === 'checked' && v.receipt.state).toBe('returned-unconfirmed')
    expect(v.kind === 'checked' && v.receipt.issues.join(' ')).toMatch(/vault still holds 1/)
  })
})

describe('the open loan (receipt B)', () => {
  const bRead = (over: Partial<EvidenceRead> = {}) =>
    read({ loan: loanB, current: loanB, vault: BigInt(loanB.principalRaw), ...over })

  it('is ACTIVE with the exact amount in its vault and a refund destination', async () => {
    const v = await check(B.receipt, source([bRead()]))
    expect(v.kind === 'checked' && [v.receipt.state, v.item.state]).toEqual(['active', 'this-loan'])
    expect(v.kind === 'checked' && v.receipt.title).toBe('This loan is still open')
  })

  it('is overdue after its due time', async () => {
    const v = await check(B.receipt, source([bRead()]), AFTER_DUE)
    expect(v.kind === 'checked' && v.receipt.state).toBe('overdue')
  })

  it('flags a vault that does not hold the locked amount, and a missing refund destination', async () => {
    const v = await check(B.receipt, source([bRead({ vault: 1n, destinationExists: false })]))
    expect(v.kind === 'checked' && v.receipt.issues).toHaveLength(2)
  })

  it('updates when B is returned later, and only attaches a transaction proven for B (same borrower as A)', async () => {
    expect(loanA.borrower).toBe(loanB.borrower)
    const later = read({ loan: B_RETURNED, current: null, vault: 0n })
    // Only A's refund touches this history: it must never be attached to B.
    const wrong = await check(B.receipt, source([later], txA, [A.pinned.returnSignature!]), AFTER_DUE)
    expect(wrong.kind === 'checked' && wrong.receipt.state).toBe('returned-unconfirmed')
    expect(wrong.kind === 'checked' && wrong.receipt.refundSignature).toBeNull()

    const right = await check(
      B.receipt,
      source([later], { ...txA, [B_RETURN_SIG]: returnTx(B_RETURNED) }, [A.pinned.returnSignature!, B_RETURN_SIG]),
      AFTER_DUE,
    )
    expect(right.kind === 'checked' && [right.receipt.state, right.receipt.title, right.item.state]).toEqual([
      'refunded',
      'Loan refunded',
      'free',
    ])
    expect(right.kind === 'checked' && right.receipt.refundSignature).toBe(B_RETURN_SIG)
  })

  it('distinguishes offered and replaced offers', async () => {
    const offered = { ...loanB, status: 'OFFERED' as const, fundedAt: null, dueAt: null }
    const unpinned = { [loanA.loanId]: PINNED_LOANS[loanA.loanId] }
    const o = await verifyReceipt(B.receipt, source([read({ loan: offered, current: offered })]), {
      pinnedLoans: unpinned,
    })
    expect(o.kind === 'checked' && o.receipt.state).toBe('offered')
    const other = { ...offered, loanId: 'ab'.repeat(32) }
    const r = await verifyReceipt(B.receipt, source([read({ loan: offered, current: other })]), {
      pinnedLoans: unpinned,
    })
    expect(r.kind === 'checked' && [r.receipt.state, r.item.state]).toEqual(['replaced', 'other-offered'])
  })
})

describe('trust and failure paths', () => {
  it('refuses chain data that differs from the pinned record (wrong digest, worker or borrower)', async () => {
    for (const change of [{ termsDigest: 'ab'.repeat(32) }, { borrower: loanB.worker }, { principalRaw: '1' }]) {
      const v = await check(
        B.receipt,
        source([read({ loan: { ...loanB, ...change }, current: { ...loanB, ...change } })]),
      )
      expect(v.kind === 'checked' && v.receipt.state).toBe('mismatch')
    }
  })

  it('treats a wrong desk or cluster from the pinned client as a refusal, not an outage', async () => {
    const v = await check(
      A.receipt,
      source([new ClientError('CONFIG_INVALID', 'Chain desk differs from configuration')]),
    )
    expect(v).toMatchObject({ kind: 'refused' })
  })

  it('refuses a slip that pairs a pinned loan ID with another item (copied ID)', async () => {
    const s = source([read()])
    const v = await check({ ...A.receipt, assetId: 'PB-03' }, s)
    expect(v.kind).toBe('refused')
    expect(s.read).not.toHaveBeenCalled()
  })

  it('offline: keeps the recorded example labelled, and confirms nothing for an unknown receipt', async () => {
    const offline = new TypeError('Network request failed')
    const example = await check(A.receipt, source([offline]))
    expect(example).toMatchObject({ kind: 'unavailable', pinned: { loan: { loanId: loanA.loanId } } })
    const unknown = await check({ ...A.receipt, loanId: 'cd'.repeat(32) }, source([offline]))
    expect(unknown).toMatchObject({ kind: 'unavailable', pinned: null })
  })

  it('reports an unknown ID as not found, never borrowing another loan', async () => {
    const v = await check({ ...A.receipt, loanId: 'cd'.repeat(32) }, source([read({ loan: null })]))
    expect(v.kind === 'checked' && [v.receipt.state, v.receipt.loan, v.receipt.refundSignature]).toEqual([
      'not-found',
      null,
      null,
    ])
  })

  it('rechecks a read that straddles slots, and uses the agreeing second read (stale RPC)', async () => {
    const torn = read({ loan: loanB, current: null, vault: 0n, slots: [100, 101] })
    const settled = read({ loan: B_RETURNED, current: null, vault: 0n, slots: [102] })
    const s = source([torn, settled], { [B_RETURN_SIG]: returnTx(B_RETURNED) }, [B_RETURN_SIG])
    const v = await check(B.receipt, s, AFTER_DUE)
    expect(s.read).toHaveBeenCalledTimes(2)
    expect(v.kind === 'checked' && [v.receipt.state, v.slot]).toEqual(['refunded', 102])
  })

  it('reports a possible transition when two reads disagree, without concluding anything', async () => {
    const one = read({ loan: loanB, current: null, vault: 0n, slots: [100, 101] })
    const two = read({ loan: loanB, current: null, currentError: 'Asset points to closed loan', slots: [103, 104] })
    const s = source([one, two])
    expect(await check(B.receipt, s)).toMatchObject({ kind: 'transition' })
    expect(s.read).toHaveBeenCalledTimes(2)
  })

  it('keeps re-reading open loans so a later return updates the screen, and stops once settled', async () => {
    const open = await check(
      B.receipt,
      source([read({ loan: loanB, current: loanB, vault: BigInt(loanB.principalRaw) })]),
    )
    expect(isStillChanging(open)).toBe(true)
    const done = await check(A.receipt, source([read({ current: null })], txA))
    expect(done.kind === 'checked' && done.receipt.title).toBe('Loan refunded')
    expect(isStillChanging(done)).toBe(false)
  })
})
