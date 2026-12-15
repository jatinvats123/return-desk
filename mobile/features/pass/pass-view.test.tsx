// MOCKS: expo-router, useSeekerWallet, AsyncStorage (in-memory preset) and the evidence source (pinned public records,
// no RPC). Proves the pass labels origin from data, never claims a sample for the viewer, shows only a saved copy
// offline, saves only on request, explains an earlier refund, follows B's later return and never signs anything.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import examples from '@/config/receipt-examples.json'
import type { Loan } from '@/generated/chain-client'
import type { EvidenceRead, EvidenceSource, Verdict } from '@/features/receipt/loan-evidence'
import { RECEIPT_EXAMPLES } from '@/features/receipt/pinned'
import { receiptReturnAccounts, ReceiptTransaction } from '@/features/receipt/receipt'
import { parseReceiptCode, ReceiptCode } from '@/features/receipt/receipt-code'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { PassView, passOrigin } from './pass-view'
import { SAVED_PASSES_KEY } from './saved-passes'
import { earlierLoanNotice, passTimeline } from './timeline'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false }))
vi.mock('expo-router', () => ({ router }))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const A = RECEIPT_EXAMPLES[0].pinned
const B = RECEIPT_EXAMPLES[1].pinned
const receipt = (code: string) => (parseReceiptCode(code) as { ok: true; value: ReceiptCode }).value

function returnTx(loan: Loan): ReceiptTransaction {
  const accounts = receiptReturnAccounts(loan)!
  const bal = (i: number, amount: string) => ({ accountIndex: i, mint: loan.mint, uiTokenAmount: { amount } })
  const p = BigInt(loan.principalRaw)
  return {
    err: null,
    accountKeys: [...accounts, loan.programId],
    signers: [loan.worker],
    instructions: [{ program: loan.programId, accounts, data: Uint8Array.of(5) }],
    pre: [bal(5, String(p)), bal(6, String(p))],
    post: [bal(5, String(2n * p)), bal(6, '0')],
  }
}

/** Live devnet as last observed: A refunded, B active and holding PB-07. `bReturned` models B returned later. */
function source({ bReturned = false, findB = true } = {}): EvidenceSource & { read: ReturnType<typeof vi.fn> } {
  const bLoan: Loan = bReturned ? { ...B.loan, status: 'RETURNED', returnedAt: '2026-12-15T06:00:00.000Z' } : B.loan
  return {
    read: vi.fn(async (_a: string, id: string): Promise<EvidenceRead> => ({
      loan: id === A.loan.loanId ? A.loan : id === B.loan.loanId ? bLoan : null,
      current: bReturned ? null : B.loan,
      currentError: null,
      vault: id === B.loan.loanId && !bReturned ? BigInt(B.loan.principalRaw) : 0n,
      destinationExists: true,
      slots: [9],
    })),
    getTransaction: vi.fn(async (sig: string) =>
      sig === A.returnSignature
        ? returnTx(A.loan)
        : sig === 'BsigLater1111111111111111111111111111111111111111111111111111111'
          ? returnTx(bLoan)
          : null,
    ),
    findReturnSignatures: vi.fn(async () =>
      findB ? ['BsigLater1111111111111111111111111111111111111111111111111111111'] : [],
    ),
  }
}

const offline = (): EvidenceSource => ({
  read: vi.fn(async () => Promise.reject(new TypeError('Network request failed'))),
  getTransaction: vi.fn(),
  findReturnSignatures: vi.fn(),
})

async function open(code: string, src: EvidenceSource | null) {
  return renderWithProviders(<PassView receipt={receipt(code)} source={src} />)
}

function noSigning() {
  const w = wallet.current!
  expect(w.signMessages).not.toHaveBeenCalled()
  expect(w.signTransactions).not.toHaveBeenCalled()
  expect(w.sendTransactions).not.toHaveBeenCalled()
  expect(w.connect).not.toHaveBeenCalled()
}

describe('return pass', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
    router.push.mockClear()
    wallet.current = createSeekerWalletMock({ account: null })
  })

  it('shows slip 1 as a public example with QR, exact code, timeline and the earlier-loan explanation', async () => {
    const screen = await open(examples.prior, source())
    await screen.findByTestId('pass-status')
    expect(screen.getByTestId('pass-origin')).toHaveTextContent(/not yours/)
    expect(screen.getByTestId('pass-code')).toHaveTextContent(examples.prior)
    expect(screen.getByTestId('pass-qr')).toBeTruthy()
    const earlier = screen.getByTestId('pass-earlier-loan')
    expect(earlier).toHaveTextContent(/This refund belongs to an earlier loan/)
    expect(earlier).toHaveTextContent(new RegExp(`${A.loan.loanId.slice(0, 4)}…${A.loan.loanId.slice(-4)}`))
    expect(earlier).toHaveTextContent(new RegExp(`${B.loan.loanId.slice(0, 4)}…${B.loan.loanId.slice(-4)}`))
    expect(screen.getByTestId('pass-step-credit')).toHaveTextContent(/Borrower credited · 5,000 DEMO_SKR/)
    expect(screen.getByTestId('pass-step-credit')).toHaveTextContent(/Verified transaction/)
    expect(screen.getByTestId('pass-step-returned')).toHaveTextContent(/Loan account record/)
    expect(screen.getByTestId('pass-checked-at')).toHaveTextContent(/Solana devnet/)
    expect(screen.queryByTestId('pass-link-credit')).toBeNull()
    await fireEvent.press(screen.getByTestId('pass-toggle-links'))
    expect(screen.getByTestId('pass-link-credit')).toBeTruthy()
    noSigning()
  })

  it('never calls an example "your loan", even when the connected wallet is its borrower', async () => {
    wallet.current = createSeekerWalletMock({ account: { address: A.loan.borrower as never, label: 'x' } })
    const screen = await open(examples.prior, source())
    await screen.findByTestId('pass-status')
    expect(screen.getByTestId('pass-origin')).toHaveTextContent(/not yours/)
    expect(screen.queryByText('Your loan')).toBeNull()
    noSigning()
  })

  it('labels a non-example loan "your loan" only for its live borrower, and re-labels on wallet change', async () => {
    const own: Loan = { ...B.loan, loanId: 'c'.repeat(64) }
    const code = `rd:receipt:v1:desk1:PB-07:${own.loanId}`
    const src: EvidenceSource = {
      read: vi.fn(async () => ({
        loan: own,
        current: own,
        currentError: null,
        vault: BigInt(own.principalRaw),
        destinationExists: true,
        slots: [3],
      })),
      getTransaction: vi.fn(async () => null),
      findReturnSignatures: vi.fn(async () => []),
    }
    wallet.current = createSeekerWalletMock({ account: { address: own.borrower as never, label: 'Borrower' } })
    const screen = await open(code, src)
    await screen.findByTestId('pass-status')
    expect(screen.getByText('Your loan')).toBeTruthy()
    expect(screen.getByTestId('pass-step-returned')).toHaveTextContent(/Not returned yet/)
    wallet.current = createSeekerWalletMock({ account: null })
    await screen.rerender(
      <QueryClientProvider client={screen.queryClient}>
        <PassView receipt={receipt(code)} source={src} />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('pass-origin')).toHaveTextContent(/not tied to the connected wallet/))
    expect(screen.queryByText('Your loan')).toBeNull()
  })

  it('saves only on request and offline shows just the saved copy with unknown status', async () => {
    const screen = await open(examples.second, source())
    await screen.findByTestId('pass-status')
    expect(await AsyncStorage.getItem(SAVED_PASSES_KEY)).toBeNull()
    expect(screen.getByTestId('pass-privacy')).toHaveTextContent(/No wallet, balance/)
    await fireEvent.press(screen.getByTestId('pass-save'))
    await screen.findByTestId('pass-remove')
    expect(await AsyncStorage.getItem(SAVED_PASSES_KEY)).toContain(examples.second)

    const cold = await open(examples.second, offline())
    await cold.findByTestId('pass-saved-unknown')
    expect(cold.getByText('Saved copy · status unknown')).toBeTruthy()
    expect(cold.getByTestId('pass-code')).toHaveTextContent(examples.second)
    expect(cold.queryByTestId('pass-timeline')).toBeNull()
    expect(cold.queryByTestId('pass-status')).toBeNull()
    await fireEvent.press(cold.getByTestId('pass-remove'))
    await cold.findByTestId('pass-save')
    expect(await AsyncStorage.getItem(SAVED_PASSES_KEY)).toBeNull()
  })

  it('offline and unsaved confirms nothing', async () => {
    const screen = await open(examples.prior, offline())
    await screen.findByTestId('pass-unavailable')
    expect(screen.queryByTestId('pass-timeline')).toBeNull()
    expect(screen.queryByTestId('pass-earlier-loan')).toBeNull()
  })

  it('reports corrupt storage instead of trusting it', async () => {
    await AsyncStorage.setItem(SAVED_PASSES_KEY, '{"v":1,"passes":"broken"')
    const screen = await open(examples.second, offline())
    await screen.findByTestId('pass-store-problem')
    expect(screen.getByTestId('pass-unavailable')).toBeTruthy()
  })

  it('follows B if it is returned later: credit shown only with a passing proof', async () => {
    const proven = await open(examples.second, source({ bReturned: true }))
    await proven.findByTestId('pass-status')
    expect(proven.getByTestId('pass-step-credit')).toHaveTextContent(/Borrower credited/)
    expect(proven.queryByTestId('pass-earlier-loan')).toBeNull()
    const unproven = await open(examples.second, source({ bReturned: true, findB: false }))
    await unproven.findByTestId('pass-status')
    expect(unproven.getByTestId('pass-step-credit')).toHaveTextContent(/not proven/)
    expect(unproven.getByTestId('pass-step-credit')).toHaveTextContent(/Proof unavailable/)
  })

  it('timeline is empty for a missing or mismatched loan and origin is derived from data', () => {
    const v = {
      kind: 'checked',
      receipt: { state: 'not-found', loan: null },
      item: {},
      pinned: null,
      checkedAt: '2026-12-15T00:00:00.000Z',
      slot: 1,
    } as unknown as Extract<Verdict, { kind: 'checked' }>
    expect(passTimeline(v, new Date())).toEqual([])
    expect(earlierLoanNotice(v)).toBeNull()
    expect(passOrigin(receipt(examples.second), undefined, B.loan.borrower)).toBe('example')
    expect(passOrigin(receipt(`rd:receipt:v1:desk1:PB-07:${'d'.repeat(64)}`), undefined, 'x')).toBe('other')
  })
})
