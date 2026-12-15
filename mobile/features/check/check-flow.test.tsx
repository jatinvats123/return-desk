// MOCKS: expo-camera (test/camera-mock), expo-router, and the evidence source (built from the pinned public records,
// no RPC). Proves the public "Check a return" path on the screen: entrances, receipt step, both facts on one screen,
// no signing control, camera denial, offline labelling and that nothing reaches the staff return flow.
import { fireEvent, waitFor } from '@testing-library/react-native'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import examples from '@/config/receipt-examples.json'
import { CompareAdapterProvider } from '@/features/compare/use-compare'
import { parseQuote, type Quote } from '@/features/quote/quote'
import type { QuoteAdapter } from '@/features/quote/quote-adapter'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import type { EvidenceRead, EvidenceSource } from '@/features/receipt/loan-evidence'
import { RECEIPT_EXAMPLES } from '@/features/receipt/pinned'
import { receiptReturnAccounts, ReceiptTransaction } from '@/features/receipt/receipt'
import { camera } from '@/test/camera-mock'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { CheckFlow } from './check-flow'
import { ReturnChallenge } from './return-challenge'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false }))
vi.mock('expo-router', () => ({ router }))
const wallet = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const A = RECEIPT_EXAMPLES[0].pinned
const B = RECEIPT_EXAMPLES[1].pinned

function returnTxA(): ReceiptTransaction {
  const accounts = receiptReturnAccounts(A.loan)!
  const bal = (i: number, amount: string) => ({ accountIndex: i, mint: A.loan.mint, uiTokenAmount: { amount } })
  return {
    err: null,
    accountKeys: [...accounts, A.loan.programId],
    signers: [A.loan.worker],
    instructions: [{ program: A.loan.programId, accounts, data: Uint8Array.of(5) }],
    pre: [bal(5, '5000000000'), bal(6, '5000000000')],
    post: [bal(5, '10000000000'), bal(6, '0')],
  }
}

function liveSource(): EvidenceSource {
  return {
    read: vi.fn(async (_asset: string, loanId: string): Promise<EvidenceRead> => ({
      loan: loanId === A.loan.loanId ? A.loan : loanId === B.loan.loanId ? B.loan : null,
      current: B.loan,
      currentError: null,
      vault: loanId === B.loan.loanId ? BigInt(B.loan.principalRaw) : null,
      destinationExists: true,
      slots: [7],
    })),
    getTransaction: vi.fn(async (sig: string) => (sig === A.returnSignature ? returnTxA() : null)),
    findReturnSignatures: vi.fn(async () => []),
  }
}

const offlineSource = (): EvidenceSource => ({
  read: vi.fn(async () => Promise.reject(new TypeError('Network request failed'))),
  getTransaction: vi.fn(),
  findReturnSignatures: vi.fn(),
})

async function open(source: EvidenceSource | null, start: 'scan' | 'sample' = 'sample') {
  return renderWithProviders(
    <CompareAdapterProvider adapter={null}>
      <CheckFlow source={source} start={start} />
    </CompareAdapterProvider>,
  )
}

const quoteRequest = { deskId: B.loan.deskId, assetId: B.loan.assetId, termHours: B.loan.termHours, reference: 'SKR' } as const
const hostedProbe = readFileSync(join(__dirname, '../../../integration/judge-api/2026-12-15-https-wifi-F2.jsonl'), 'utf8')
const recordedQuote = parseQuote(
  hostedProbe.trim().split(/\r?\n/).map((line) => JSON.parse(line)).find((line) => line.check === 'quote-SKR-4h').response,
  quoteRequest,
)

async function openChallenge(source: EvidenceSource | null, getQuote: QuoteAdapter['getQuote'] = async () => null) {
  return renderWithProviders(
    <QuoteAdapterProvider adapter={{ kind: 'live', getQuote }}>
      <ReturnChallenge source={source} />
    </QuoteAdapterProvider>,
  )
}

function liveQuote(fields: Partial<Quote> = {}): Quote {
  return { ...recordedQuote, marketAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 20_000).toISOString(), ...fields }
}

describe('PB-07 return challenge', () => {
  it('checks both live loans, gives exact feedback for three choices and preserves the refund during an outage', async () => {
    const source = liveSource()
    const getQuote = vi.fn(async () => liveQuote())
    const screen = await openChallenge(source, getQuote)

    await fireEvent.press(await screen.findByTestId('challenge-receipt-option'))
    expect(screen.getByTestId('challenge-answer')).toHaveTextContent(/The earlier loan was already refunded/)
    await fireEvent.press(await screen.findByTestId('challenge-estimate-option'))
    expect(screen.getByTestId('challenge-answer')).toHaveTextContent(/24\.721862 DEMO_SKR short/)
    expect(getQuote).toHaveBeenCalledWith(quoteRequest, expect.anything())
    expect(source.read).toHaveBeenCalledWith('PB-07', B.loan.loanId)

    await fireEvent(screen.getByTestId('challenge-outage'), 'valueChange', true)
    expect(screen.queryByTestId('challenge-estimate-option')).toBeNull()
    expect(screen.queryByTestId('challenge-answer')).toBeNull()
    await fireEvent.press(screen.getByTestId('challenge-loan-option'))
    expect(screen.getByTestId('challenge-answer')).toHaveTextContent(/Exactly 5,018\.691306 DEMO_SKR goes back/)
    expect(screen.getByTestId('challenge-live-proof')).toHaveTextContent(/Finalized devnet slot 7/)
  })

  it('allows answering before a price request finishes and handles an expired estimate', async () => {
    let finishQuote!: (quote: Quote) => void
    const getQuote = () => new Promise<Quote>((resolve) => { finishQuote = resolve })
    const screen = await openChallenge(liveSource(), getQuote)
    await fireEvent.press(await screen.findByTestId('challenge-loan-option'))
    expect(screen.getByTestId('challenge-no-estimate')).toHaveTextContent(/Checking the price/)
    finishQuote(recordedQuote)
    await waitFor(() => expect(screen.getByTestId('challenge-no-estimate')).toHaveTextContent(/estimate expired/))
    expect(screen.getByTestId('challenge-answer')).toHaveTextContent(/Exactly 5,018\.691306 DEMO_SKR goes back/)
  })

  it('requires an exact current vault and only shows historical data after an explicit replay selection', async () => {
    const source = liveSource()
    const read = source.read
    source.read = async (asset, id) => {
      const value = await read(asset, id)
      return id === B.loan.loanId ? { ...value, vault: 1n } : value
    }
    const getQuote = vi.fn(async () => liveQuote())
    const screen = await openChallenge(source, getQuote)
    await screen.findByText('Live evidence unavailable')
    expect(screen.queryByTestId('challenge-loan-option')).toBeNull()

    await fireEvent.press(screen.getByText('Try the recorded replay'))
    expect(screen.getByText('Recorded replay · 15 Dec 2026')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('challenge-estimate-option'))
    expect(screen.getByTestId('challenge-answer')).toHaveTextContent(/24\.721862 DEMO_SKR short/)
    expect(screen.queryByTestId('challenge-live-proof')).toBeNull()
    expect(getQuote).not.toHaveBeenCalled()
  })

  it('reports a cleared item pointer and omits the live exercise when PB-07 moves on', async () => {
    const source = liveSource()
    const read = source.read
    source.read = async (asset, id) => ({ ...(await read(asset, id)), current: null })
    const screen = await openChallenge(source)

    await screen.findByText('The desk has moved on')
    expect(screen.queryByTestId('challenge-loan-option')).toBeNull()
    expect(screen.getByText('Check a receipt for PB-07')).toBeTruthy()
  })
})

describe('check a return', () => {
  beforeEach(() => {
    camera.reset()
    router.push.mockClear()
    wallet.current = createSeekerWalletMock({ account: null })
  })

  it('cold start with PB-07 and no QR: asks which loan, offers both real slips one tap away, no wallet needed', async () => {
    const screen = await open(liveSource())
    expect(screen.getByTestId('check-item')).toHaveTextContent(/PB-07/)
    expect(screen.getByText('Which loan does this receipt belong to?')).toBeTruthy()
    expect(screen.getByTestId('example-prior')).toHaveTextContent(/Example slip 1 · loan 2ff3…1e20/)
    expect(screen.getByTestId('example-second')).toHaveTextContent(/Example slip 2 · loan 1d5f…6aef/)
    // No camera prompt until the visitor asks to scan.
    expect(screen.queryByTestId('scanner-camera')).toBeNull()
  })

  it('old slip: both facts on one screen, who signed, a next step, and no signing control', async () => {
    const screen = await open(liveSource())
    await fireEvent.press(screen.getByTestId('example-prior'))
    await waitFor(() =>
      expect(screen.getByTestId('fact-receipt-headline')).toHaveTextContent('Earlier loan refunded · 5,000 DEMO_SKR'),
    )
    // B was due 14 Dec 21:00 UTC, so depending on the clock it may also read "overdue".
    expect(screen.getByTestId('fact-item-headline')).toHaveTextContent(
      /^Different loan still open(, overdue)? · 5,018.691306 DEMO_SKR$/,
    )
    expect(screen.getByTestId('verdict-summary')).toHaveTextContent(/cannot close the loan that is open now/)
    expect(screen.getByTestId('who-signed')).toHaveTextContent(/borrower did not sign/)
    expect(screen.getByTestId('who-signed')).toHaveTextContent(/cannot prove the item was physically inspected/)
    expect(screen.getByTestId('next-step')).toHaveTextContent(/No receipt or phone needed/)
    expect(screen.getByTestId('link-refund')).toBeTruthy()
    expect(screen.queryByText(/Sign in wallet/)).toBeNull()
    expect(screen.queryByTestId('checkin-sign')).toBeNull()

    await fireEvent.press(screen.getByTestId('toggle-full-ids'))
    expect(screen.getByTestId('full-ids')).toHaveTextContent(new RegExp(A.loan.loanId))
    expect(screen.getByTestId('full-ids')).toHaveTextContent(new RegExp(B.loan.loanId))
  })

  it('the staff link opens the staff screen with nothing from the receipt', async () => {
    const screen = await open(liveSource())
    await fireEvent.press(screen.getByTestId('example-prior'))
    await screen.findByTestId('fact-receipt')
    await fireEvent.press(screen.getByTestId('next-staff'))
    expect(router.push).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledWith('/return')
  })

  it('the open slip matches the current loan', async () => {
    const screen = await open(liveSource())
    await fireEvent.press(screen.getByTestId('example-second'))
    await waitFor(() =>
      expect(screen.getByTestId('fact-item-headline')).toHaveTextContent(/This is PB-07's current loan/),
    )
    expect(screen.queryByTestId('who-signed')).toBeNull()
  })

  it('scan path: refuses a receipt as an item and the item tag as a receipt, then checks the scanned slip', async () => {
    const screen = await open(liveSource(), 'scan')
    camera.scan(examples.prior)
    expect(await screen.findByTestId('intake-error')).toHaveTextContent(/loan receipt, not an item tag/)
    camera.scan(examples.item)
    await screen.findByTestId('receipt-step')
    await fireEvent.press(screen.getByTestId('receipt-scan'))
    camera.scan(examples.item)
    expect(await screen.findByTestId('receipt-error')).toHaveTextContent(/item tag, not a receipt/)
    camera.scan(examples.prior)
    await screen.findByTestId('fact-receipt')
  })

  it('camera denied: explains it and manual entry of the full ID still works', async () => {
    camera.permission = { granted: false, canAskAgain: false, status: 'denied' }
    const screen = await open(liveSource())
    await fireEvent.press(screen.getByTestId('receipt-scan'))
    expect(screen.getByTestId('scanner-denied')).toBeTruthy()
    await fireEvent.changeText(screen.getByTestId('receipt-manual'), B.loan.loanId)
    await fireEvent.press(screen.getByTestId('receipt-manual-submit'))
    await waitFor(() => expect(screen.getByTestId('fact-receipt-headline')).toHaveTextContent(/still open/))
  })

  it('offline: labels the recorded example and never shows it as verified', async () => {
    const screen = await open(offlineSource())
    await fireEvent.press(screen.getByTestId('example-prior'))
    const box = await screen.findByTestId('verdict-unavailable')
    expect(box).toHaveTextContent(/Recorded example · live verification unavailable/)
    expect(box).toHaveTextContent(/not proof until checked live/)
    expect(screen.queryByTestId('verdict-summary')).toBeNull()
    expect(screen.getByTestId('verdict-recheck')).toBeTruthy()
  })

  it('a comparison that is unavailable leaves the verdict and the way back intact', async () => {
    const screen = await open(liveSource())
    await fireEvent.press(screen.getByTestId('example-prior'))
    await screen.findByTestId('fact-receipt')
    await fireEvent.press(screen.getByTestId('open-compare'))
    expect(screen.getByTestId('compare-unavailable')).toBeTruthy()
    expect(screen.getByTestId('fact-receipt')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('check-another'))
    expect(screen.getByTestId('receipt-step')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('example-second'))
    await screen.findByTestId('verdict')
    await fireEvent.press(screen.getByTestId('start-over'))
    expect(screen.getByTestId('manual-code')).toBeTruthy()
  })

  it('other items keep the ordinary route: no PB-07 examples, a slip for PB-07 is refused', async () => {
    const screen = await open(liveSource(), 'scan')
    camera.scan('rd:v1:desk1:PB-03')
    await screen.findByTestId('receipt-step')
    expect(screen.queryByTestId('example-prior')).toBeNull()
    await fireEvent.changeText(screen.getByTestId('receipt-manual'), examples.prior)
    await fireEvent.press(screen.getByTestId('receipt-manual-submit'))
    expect(screen.getByTestId('receipt-error')).toHaveTextContent(/for PB-07 .* not PB-03/)
  })
})

describe('try another slip, compare and the return pass', () => {
  beforeEach(() => {
    camera.reset()
    router.push.mockClear()
    wallet.current = createSeekerWalletMock({ account: null })
  })

  it('compares the old slip with the current loan from the same read, then tries the other slip keeping PB-07', async () => {
    const source = liveSource()
    const screen = await open(source)
    await fireEvent.press(screen.getByTestId('example-prior'))
    await screen.findByTestId('old-vs-current')
    const table = screen.getByTestId('old-vs-current')
    expect(screen.getByTestId('ovc-loan')).toHaveTextContent(/2ff3…1e20.*1d5f…6aef/)
    expect(screen.getByTestId('ovc-state')).toHaveTextContent(/RETURNED.*ACTIVE/)
    expect(screen.getByTestId('ovc-deposit')).toHaveTextContent(/5,000 DEMO_SKR.*5,018\.691306 DEMO_SKR/)
    expect(screen.getByTestId('ovc-refund')).toHaveTextContent(/Verified/)
    expect(screen.getByTestId('ovc-holds')).toHaveTextContent(/No.*Yes/)
    expect(table).toHaveTextContent(/older refund can never close a newer loan/)

    await fireEvent.press(screen.getByTestId('try-other-slip'))
    await waitFor(() => expect(screen.getByTestId('fact-item-headline')).toHaveTextContent(/^This is PB-07's current loan/))
    expect(screen.queryByTestId('old-vs-current')).toBeNull()
    expect(screen.getByTestId('try-other-slip')).toHaveTextContent(/Example slip 1/)
    expect(source.read).toHaveBeenLastCalledWith('PB-07', B.loan.loanId)
    expect((wallet.current as ReturnType<typeof createSeekerWalletMock>).signMessages).not.toHaveBeenCalled()
    expect((wallet.current as ReturnType<typeof createSeekerWalletMock>).sendTransactions).not.toHaveBeenCalled()
  })

  it('Show return pass passes only the exact receipt code', async () => {
    const screen = await open(liveSource())
    await fireEvent.press(screen.getByTestId('example-second'))
    await screen.findByTestId('fact-receipt')
    await fireEvent.press(screen.getByTestId('show-pass'))
    expect(router.push).toHaveBeenCalledWith({ pathname: '/pass', params: { code: examples.second } })
  })

  it('a pasted non-example receipt gets no "other slip" shortcut', async () => {
    const screen = await open(liveSource())
    await fireEvent.changeText(screen.getByTestId('receipt-manual'), 'f'.repeat(64))
    await fireEvent.press(screen.getByTestId('receipt-manual-submit'))
    await screen.findByTestId('verdict')
    expect(screen.queryByTestId('try-other-slip')).toBeNull()
  })
})
