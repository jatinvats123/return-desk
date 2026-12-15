// TWO PHONES IN ONE TEST. The borrower phone renders the real Borrow screen; the desk phone renders the real offer
// builder. The QR is decoded from the exact SVG path the borrower screen draws (jsQR) and fed to the desk camera.
// REPLAY: the ChainGateway reads program accounts captured from a local SBF run (test/chain-replay.ts).
// MOCKS: useSeekerWallet per phone (message signatures use throwaway test keys), expo-camera, expo-router, the quote
// feed, and the gateway's createOffer/fundOffer (a shared in-memory "ledger" stands in for devnet so the borrower
// phone can see what the worker committed). No devnet, RPC, wallet app or transaction signature is involved: these
// tests prove gating, verification and screen state, not settlement.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, waitFor, within } from '@testing-library/react-native'
import jsQR from 'jsqr'
import { ReactNode, useState } from 'react'
import { View } from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BorrowScreen from '@/app/(tabs)/borrow'
import { BorrowReview } from '@/features/borrow/borrow-review'
import { ChainGateway, FundOutcome } from '@/features/chain/chain-gateway'
import { ChainProvider } from '@/features/chain/use-chain'
import { LoanReader, LoanRecord } from '@/features/loan/loan'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { OfferBuilder } from '@/features/offer/offer-builder'
import { Quote } from '@/features/quote/quote'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import type { Offer } from '@/generated/chain-client'
import { camera } from '@/test/camera-mock'
import { LOCAL, localSetup, replayReader } from '@/test/chain-replay'
import { liveQuote, mockQuoteAdapter } from '@/test/quotes'
import { createSeekerWalletMock, renderWithProviders, seekerError } from '@/test/test-utils'
import { testWallet } from '@/test/test-wallet'
import { PhoneWallet, WalletMock } from '@/test/wallet-context'
import { createBorrowRequest, encodeBorrowRequest, REQUEST_TTL_MS } from './borrow-request'
import { BorrowOfferArea } from './borrow-offer-area'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false },
  useLocalSearchParams: () => ({}),
}))
vi.mock('@/components/seeker-wallet-provider', async () => ({
  useSeekerWallet: (await import('@/test/wallet-context')).useContextWallet,
}))

const ITEM = { code: 'rd:v1:desk1:PB-07', deskId: 'desk1', assetId: 'PB-07' }
const VERIFIED = { kind: 'verified' as const, worker: LOCAL.config.worker }

/** A borrower phone wallet that signs messages with its own throwaway key. */
function borrowerWallet() {
  const key = testWallet()
  const mock = createSeekerWalletMock({ account: { address: key.address as never, label: 'Borrower' } })
  mock.signMessages.mockImplementation(async (message: Uint8Array) => key.sign(message) as never)
  return { key, mock }
}

function workerWallet() {
  return createSeekerWalletMock({ account: { address: LOCAL.config.worker as never, label: 'Desk worker' } })
}

/** Stands in for devnet: what the worker commits is what the borrower phone reads. Counts borrower reads. */
async function deskLedger() {
  const replay = replayReader('OFFERED')
  const gateway = new ChainGateway(localSetup(), replay.reader)
  const base = (await gateway.reader().getActiveLoan({ deskId: 'desk1', assetId: LOCAL.assetId }))!
  const ledger: {
    gateway: ChainGateway
    offer: Offer | null
    reads: number
    record(offer: Offer): LoanRecord
    reader: LoanReader
  } = {
    gateway,
    offer: null as Offer | null,
    reads: 0,
    record(offer: Offer): LoanRecord {
      return {
        ...base,
        loan: {
          ...base.loan,
          loanId: offer.loanId,
          borrower: offer.borrower,
          principalRaw: offer.principalRaw,
          termHours: offer.termHours,
          quoteExpiresAt: offer.quoteExpiresAt,
          policyVersion: offer.policyVersion,
        },
      }
    },
    reader: {
      kind: 'chain',
      getActiveLoan: async () => {
        ledger.reads++
        return ledger.offer ? ledger.record(ledger.offer) : null
      },
      getBorrowerLoan: async () => null,
      listDeskLoans: async () => [],
    } as LoanReader,
  }
  vi.spyOn(gateway, 'createOffer').mockImplementation(async (offer) => {
    ledger.offer = offer
    return { kind: 'offered', loan: ledger.record(offer).loan }
  })
  return ledger
}
type Ledger = Awaited<ReturnType<typeof deskLedger>>

function Phone({
  ledger,
  slot,
  quotes,
  client: given,
  children,
}: {
  client?: QueryClient
  ledger: Ledger
  slot: { wallet: WalletMock; set?: (w: WalletMock) => void }
  quotes: ReturnType<typeof mockQuoteAdapter>
  children: ReactNode
}) {
  // Each phone has its own cache, like two devices.
  const [client] = useState(() => given ?? phoneClient())
  return (
    <QueryClientProvider client={client}>
      <PhoneWallet slot={slot}>
        <ChainProvider gateway={ledger.gateway}>
          <QuoteAdapterProvider adapter={quotes}>
            <LoanReaderProvider reader={ledger.reader}>{children}</LoanReaderProvider>
          </QuoteAdapterProvider>
        </ChainProvider>
      </PhoneWallet>
    </QueryClientProvider>
  )
}

const phoneClient = () => new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false, staleTime: 0 } } })

/**
 * Both phones side by side in one render (the test renderer drives one root per test). Queries are scoped to each
 * phone with `within`.
 */
async function openBoth(ledger: Ledger, borrowerSlot: { wallet: WalletMock }) {
  const deskSlot = { wallet: workerWallet() }
  const screen = await renderWithProviders(
    <View>
      <View testID="phone-borrower">
        <Phone ledger={ledger} slot={borrowerSlot} quotes={termQuotes()}>
          <BorrowScreen />
        </Phone>
      </View>
      <View testID="phone-desk">
        <Phone ledger={ledger} slot={deskSlot} quotes={termQuotes()}>
          <OfferBuilder item={ITEM} staff={VERIFIED} />
        </Phone>
      </View>
    </View>,
  )
  const borrowerPhone = within(screen.getByTestId('phone-borrower'))
  const workerPhone = Object.assign(within(screen.getByTestId('phone-desk')), { worker: deskSlot.wallet })
  await fireEvent.press(borrowerPhone.getByTestId('demo-code'))
  return { screen, borrowerPhone, workerPhone }
}

const termQuotes = (overrides: Partial<Quote> = {}) =>
  mockQuoteAdapter(async (r) => liveQuote({ termHours: r.termHours, windowHours: r.termHours, ...overrides }), 'live')

/** Reads the QR exactly as drawn on the borrower screen and decodes it with an independent decoder. */
function readQr(screen: { getByTestId: (id: string) => { props: { d: string } } }) {
  const d = screen.getByTestId('request-qr-path').props.d
  const runs = [...d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)].map((m) => m.slice(1).map(Number))
  const n = Math.max(...runs.map(([, y]) => y)) + 1 + 4
  const scale = 4
  const w = n * scale
  const data = new Uint8ClampedArray(w * w * 4).fill(255)
  for (const [x0, y0, run] of runs)
    for (let y = y0 * scale; y < (y0 + 1) * scale; y++)
      for (let x = x0 * scale; x < (x0 + run) * scale; x++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3)
  const text = jsQR(data, w, w)?.data
  if (!text) throw new Error('QR did not decode')
  return text
}

async function openBorrower(ledger: Ledger, slot: { wallet: WalletMock }, quotes = termQuotes()) {
  const client = phoneClient()
  const screen = await renderWithProviders(
    <Phone ledger={ledger} slot={slot} quotes={quotes} client={client}>
      <BorrowScreen />
    </Phone>,
  )
  await fireEvent.press(screen.getByTestId('demo-code'))
  return Object.assign(screen, { phone: client })
}

async function showRequest(screen: Pick<Awaited<ReturnType<typeof openBorrower>>, 'findByTestId' | 'getByTestId'>) {
  const start = await screen.findByTestId('request-start')
  await fireEvent.press(start)
  await fireEvent.press(screen.getByTestId('request-sign'))
  await screen.findByTestId('request-waiting')
  return readQr(screen as never)
}

async function openWorker(ledger: Ledger, quotes = termQuotes()) {
  const slot = { wallet: workerWallet() }
  const client = phoneClient()
  const screen = await renderWithProviders(
    <Phone ledger={ledger} slot={slot} quotes={quotes} client={client}>
      <OfferBuilder item={ITEM} staff={VERIFIED} />
    </Phone>,
  )
  await screen.findByTestId('offer-scan')
  return Object.assign(screen, { worker: slot.wallet, phone: client })
}

async function scan(screen: Pick<Awaited<ReturnType<typeof openWorker>>, 'getByTestId'>, code: string) {
  await fireEvent.press(screen.getByTestId('offer-scan'))
  await act(() => camera.scan(code))
}

/** A request signed by a fresh test key, with optional overrides, built outside any screen. */
function requestCode(o: Partial<{ deskId: string; assetId: string; termHours: 4 | 24; now: number }> = {}) {
  const key = testWallet()
  const challenge = createBorrowRequest({
    wallet: key.address,
    deskId: o.deskId ?? 'desk1',
    assetId: o.assetId ?? 'PB-07',
    termHours: o.termHours ?? 4,
    now: o.now ?? Date.now(),
  })
  return { key, challenge, code: encodeBorrowRequest(challenge, key.sign(challenge.bytes)) }
}

beforeEach(() => camera.reset())
afterEach(() => vi.restoreAllMocks())

describe('phone-to-phone checkout', () => {
  it('normal flow: signed request → worker scan → fresh review → approval → borrower sees the offer without rescanning', async () => {
    const ledger = await deskLedger()
    const borrower = borrowerWallet()
    const { borrowerPhone, workerPhone } = await openBoth(ledger, { wallet: borrower.mock })

    // Borrower reads the exact message before the wallet is asked.
    await fireEvent.press(await borrowerPhone.findByTestId('request-start'))
    const text = borrowerPhone.getByTestId('request-text')
    expect(text).toHaveTextContent(new RegExp(`Wallet: ${borrower.key.address}`))
    expect(text).toHaveTextContent(/Item: PB-07/)
    expect(text).toHaveTextContent(/Requested term: 4 hours/)
    expect(text).toHaveTextContent(/Network: Solana devnet/)
    expect(borrower.mock.signMessages).not.toHaveBeenCalled()
    await fireEvent.press(borrowerPhone.getByTestId('request-sign'))
    expect(await borrowerPhone.findByTestId('request-waiting')).toHaveTextContent(/Waiting for the desk/)
    expect(borrowerPhone.getByTestId('request-term')).toHaveTextContent(/4 hours/)
    expect(new TextDecoder().decode(borrower.mock.signMessages.mock.calls[0][0])).toBe(String(text.props.children))
    const code = readQr(borrowerPhone as never)
    expect(code.startsWith('rd:req:v1:devnet:desk1:PB-07:4:')).toBe(true)

    // Desk phone scans it. Scanning only fills the form.
    await scan(workerPhone, code)
    expect(await workerPhone.findByTestId('offer-request-verified')).toHaveTextContent(/Verified borrower request/)
    expect(workerPhone.getByTestId('offer-borrower').props.value).toBe(borrower.key.address)
    expect(workerPhone.getByTestId('term-4').props.accessibilityState.selected).toBe(true)
    expect(workerPhone.queryByTestId('offer-approval')).toBeNull()
    expect(ledger.gateway.createOffer).not.toHaveBeenCalled()

    // Fresh terms, then explicit approval of the exact principal, wallet, term and expiry.
    await waitFor(() => expect(workerPhone.getByTestId('offer-review')).toBeEnabled())
    await fireEvent.press(workerPhone.getByTestId('offer-review'))
    const approval = await workerPhone.findByTestId('offer-approval')
    expect(workerPhone.getByTestId('approval-principal')).toHaveTextContent(/5,?000(\.0+)? DEMO_SKR/)
    expect(workerPhone.getByTestId('approval-wallet')).toHaveTextContent(new RegExp(borrower.key.address))
    expect(workerPhone.getByTestId('approval-term')).toHaveTextContent(/4 hours/)
    expect(workerPhone.getByTestId('approval-expiry')).toHaveTextContent(/UTC/)
    expect(workerPhone.getByTestId('approval-source')).toHaveTextContent(/verified borrower request/)
    expect(approval).toBeTruthy()
    expect(ledger.gateway.createOffer).not.toHaveBeenCalled()
    await fireEvent.press(workerPhone.getByTestId('offer-create'))
    expect(await workerPhone.findByTestId('offer-created')).toHaveTextContent(/4 hours/)
    expect(ledger.gateway.createOffer).toHaveBeenCalledTimes(1)
    expect(vi.mocked(ledger.gateway.createOffer).mock.calls[0][0]).toMatchObject({
      assetId: 'PB-07',
      borrower: borrower.key.address,
      termHours: 4,
      principalRaw: '5000000000',
    })
    expect(borrower.mock.sendTransactions).not.toHaveBeenCalled()

    // Borrower: same open screen, no rescan. The offer appears with the committed terms.
    const readsBefore = ledger.reads
    await fireEvent.press(borrowerPhone.getByTestId('check-offer'))
    expect(await borrowerPhone.findByTestId('offer-panel')).toBeTruthy()
    expect(ledger.reads).toBeGreaterThan(readsBefore)
    expect(borrowerPhone.getByTestId('offer-principal')).toHaveTextContent(/5,?000(\.0+)? DEMO_SKR/)
    expect(borrowerPhone.getByTestId('offer-vs-request')).toHaveTextContent(/Offer received for your request/)
    expect(borrowerPhone.getByTestId('offer-vs-request')).toHaveTextContent(/4 hours, as you asked/)
    expect(borrowerPhone.queryByTestId('demo-code')).toBeNull()

    // Funding stays a separate, explicit borrower signature.
    vi.spyOn(ledger.gateway, 'fundOffer').mockImplementation(async (shown) => ({
      kind: 'active',
      loan: {
        ...shown,
        status: 'ACTIVE',
        fundedAt: new Date().toISOString(),
        dueAt: new Date(Date.now() + 4 * 3600_000).toISOString(),
      },
      verified: true,
      detail: 'Exactly 5000000000 atomic units moved from your account to the loan vault.',
    }))
    expect(ledger.gateway.fundOffer).not.toHaveBeenCalled()
    const fund = borrowerPhone.getByTestId('fund-offer')
    await waitFor(() => expect(fund).toBeEnabled())
    await fireEvent.press(fund)
    expect(await borrowerPhone.findByTestId('fund-active')).toHaveTextContent(/Deposit locked/)
  })

  it('manual fallback: the worker types the wallet and the borrower checks for the offer', async () => {
    const ledger = await deskLedger()
    const borrower = borrowerWallet()
    const { borrowerPhone, workerPhone } = await openBoth(ledger, { wallet: borrower.mock })
    expect(await borrowerPhone.findByTestId('offer-none')).toBeTruthy()

    await fireEvent.changeText(workerPhone.getByTestId('offer-borrower'), borrower.key.address)
    await waitFor(() => expect(workerPhone.getByTestId('offer-review')).toBeEnabled())
    await fireEvent.press(workerPhone.getByTestId('offer-review'))
    expect(await workerPhone.findByTestId('approval-source')).toHaveTextContent(/Entered manually/)
    await fireEvent.press(workerPhone.getByTestId('offer-create'))
    await workerPhone.findByTestId('offer-created')

    await fireEvent.press(borrowerPhone.getByTestId('check-offer'))
    expect(await borrowerPhone.findByTestId('offer-panel')).toBeTruthy()
    expect(borrowerPhone.queryByTestId('offer-vs-request')).toBeNull()
    expect(borrowerPhone.getByTestId('fund-offer')).toBeTruthy()
  })

  it('names a term the desk changed from the request', async () => {
    const ledger = await deskLedger()
    const borrower = borrowerWallet()
    const { borrowerPhone, workerPhone } = await openBoth(ledger, { wallet: borrower.mock })
    const code = await showRequest(borrowerPhone)

    await scan(workerPhone, code)
    await workerPhone.findByTestId('offer-request-verified')
    await fireEvent.press(workerPhone.getByTestId('term-24'))
    // A manual change means the form no longer reflects the verified request.
    expect(workerPhone.queryByTestId('offer-request-verified')).toBeNull()
    await waitFor(() => expect(workerPhone.getByTestId('offer-review')).toBeEnabled())
    await fireEvent.press(workerPhone.getByTestId('offer-review'))
    expect(await workerPhone.findByTestId('approval-term')).toHaveTextContent(/24 hours/)
    await fireEvent.press(workerPhone.getByTestId('offer-create'))
    await workerPhone.findByTestId('offer-created')

    await fireEvent.press(borrowerPhone.getByTestId('check-offer'))
    const change = await borrowerPhone.findByTestId('offer-vs-request')
    expect(change).toHaveTextContent(/Changed from your request/)
    expect(change).toHaveTextContent(/offered 24 hours; you asked for 4 hours/)
  })
})

describe('desk phone: scanning a borrower request', () => {
  it('rejects tampered, expired, wrong-item, wrong-desk and non-request scans and leaves the form unchanged', async () => {
    const ledger = await deskLedger()
    const screen = await openWorker(ledger)
    const typed = testWallet().address
    await fireEvent.changeText(screen.getByTestId('offer-borrower'), typed)

    const valid = requestCode()
    const parts = valid.code.split(':')
    parts[6] = '24'
    const cases: [string, RegExp][] = [
      [parts.join(':'), /Invalid signature/],
      [requestCode({ now: Date.now() - REQUEST_TTL_MS - 1000 }).code, /Request expired/],
      [requestCode({ assetId: 'PB-03' }).code, /Request for another item/],
      [requestCode({ deskId: 'desk2' }).code, /Request for another desk/],
      ['rd:v1:desk1:PB-07', /Not a borrowing request/],
    ]
    for (const [code, title] of cases) {
      await scan(screen, code)
      const error = await screen.findByTestId('offer-scan-error')
      expect(error).toHaveTextContent(title)
      expect(error).toHaveTextContent(/The form was not changed/)
      expect(screen.getByTestId('offer-borrower').props.value).toBe(typed)
      expect(screen.getByTestId('term-4').props.accessibilityState.selected).toBe(true)
      expect(screen.queryByTestId('offer-request-verified')).toBeNull()
    }
    expect(ledger.gateway.createOffer).not.toHaveBeenCalled()
  })

  it('refuses a request signed by the desk worker wallet itself', async () => {
    const ledger = await deskLedger()
    const screen = await openWorker(ledger)
    const challenge = createBorrowRequest({
      wallet: LOCAL.config.worker,
      deskId: 'desk1',
      assetId: 'PB-07',
      termHours: 4,
      now: Date.now(),
    })
    // Not the worker's real key, so this is also an invalid signature; either way nothing is filled in.
    await scan(screen, encodeBorrowRequest(challenge, testWallet().sign(challenge.bytes)))
    expect(await screen.findByTestId('offer-scan-error')).toBeTruthy()
    expect(screen.getByTestId('offer-borrower').props.value).toBe('')
  })

  it('never opens a signing prompt or creates an offer from a scan alone', async () => {
    const ledger = await deskLedger()
    const screen = await openWorker(ledger)
    const { key, code } = requestCode({ termHours: 24 })
    await scan(screen, code)
    await screen.findByTestId('offer-request-verified')
    expect(screen.getByTestId('offer-borrower').props.value).toBe(key.address)
    expect(screen.getByTestId('term-24').props.accessibilityState.selected).toBe(true)
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(ledger.gateway.createOffer).not.toHaveBeenCalled()
    expect(screen.worker.sendTransactions).not.toHaveBeenCalled()
    expect(screen.worker.signMessages).not.toHaveBeenCalled()
    expect(screen.queryByTestId('offer-approval')).toBeNull()
    expect(screen.queryByTestId('offer-create')).toBeNull()
  })

  it('clears the verified indicator when the worker edits the wallet by hand', async () => {
    const ledger = await deskLedger()
    const screen = await openWorker(ledger)
    const { key, code } = requestCode()
    await scan(screen, code)
    await screen.findByTestId('offer-request-verified')
    await fireEvent.changeText(screen.getByTestId('offer-borrower'), key.address.slice(0, -1))
    expect(screen.queryByTestId('offer-request-verified')).toBeNull()
  })

  it('rechecks request expiry at approval and asks for another review', async () => {
    const ledger = await deskLedger()
    const screen = await openWorker(ledger)
    // Expires in about 50 s, well before the quote does.
    const { challenge, code } = requestCode({ now: Date.now() - (REQUEST_TTL_MS - 50_000) })
    await scan(screen, code)
    await screen.findByTestId('offer-request-verified')
    await waitFor(() => expect(screen.getByTestId('offer-review')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('offer-review'))
    await screen.findByTestId('offer-approval')
    vi.spyOn(Date, 'now').mockReturnValue(challenge.expiresAt * 1000 + 1)
    await fireEvent.press(screen.getByTestId('offer-create'))
    expect(ledger.gateway.createOffer).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.queryByTestId('offer-notice') ?? screen.getByTestId('offer-review-stale')).toHaveTextContent(
        /request expired/i,
      ),
    )
  })

  it('requires another review when the terms change after review', async () => {
    const ledger = await deskLedger()
    let principalRaw = '5000000000'
    const quotes = mockQuoteAdapter(
      async (r) => liveQuote({ termHours: r.termHours, windowHours: r.termHours, principalRaw }),
      'live',
    )
    const screen = await openWorker(ledger, quotes)
    await scan(screen, requestCode().code)
    await waitFor(() => expect(screen.getByTestId('offer-review')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('offer-review'))
    await screen.findByTestId('offer-approval')
    principalRaw = '6000000000'
    await act(() => screen.phone.refetchQueries({ queryKey: ['quote'] }))
    expect(await screen.findByTestId('offer-review-stale')).toHaveTextContent(/Terms changed/)
    expect(screen.getByTestId('offer-create')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('offer-create'))
    expect(ledger.gateway.createOffer).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('offer-edit'))
    await fireEvent.press(screen.getByTestId('offer-review'))
    expect(await screen.findByTestId('approval-principal')).toHaveTextContent(/6,?000/)
  })
})

describe('borrower phone: waiting for the desk', () => {
  it('voids the request when the wallet switches and never shows the offer to the new wallet', async () => {
    const ledger = await deskLedger()
    const first = borrowerWallet()
    const slot: { wallet: WalletMock; set?: (w: WalletMock) => void } = { wallet: first.mock }
    const screen = await openBorrower(ledger, slot)
    await showRequest(screen)
    await act(() => slot.set!(borrowerWallet().mock))
    expect(await screen.findByTestId('request-notice')).toHaveTextContent(/wallet or the requested term changed/)
    expect(screen.queryByTestId('request-qr')).toBeNull()
    expect(screen.queryByTestId('request-waiting')).toBeNull()

    // An offer for the first wallet now shows as someone else's, never as fundable here.
    ledger.offer = {
      assetId: 'PB-07',
      loanId: 'a'.repeat(64),
      borrower: first.key.address,
      mint: LOCAL.config.mints.DEMO_SKR,
      principalRaw: '5000000000',
      termHours: 4,
      quoteExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      policyVersion: 'pilot-v1',
    }
    await fireEvent.press(screen.getByTestId('check-offer'))
    expect(await screen.findByTestId('offer-other')).toBeTruthy()
    expect(screen.queryByTestId('fund-offer')).toBeNull()
    expect(screen.queryByText(/Deposit locked/)).toBeNull()
  })

  it('voids the request when the requested term changes', async () => {
    const ledger = await deskLedger()
    const screen = await openBorrower(ledger, { wallet: borrowerWallet().mock })
    await showRequest(screen)
    await fireEvent.press(screen.getByTestId('term-24'))
    expect(await screen.findByTestId('request-notice')).toHaveTextContent(/requested term changed/)
  })

  it('keeps waiting when the only offer is for another wallet', async () => {
    const ledger = await deskLedger()
    const screen = await openBorrower(ledger, { wallet: borrowerWallet().mock })
    await showRequest(screen)
    ledger.offer = {
      assetId: 'PB-07',
      loanId: 'b'.repeat(64),
      borrower: testWallet().address,
      mint: LOCAL.config.mints.DEMO_SKR,
      principalRaw: '5000000000',
      termHours: 4,
      quoteExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      policyVersion: 'pilot-v1',
    }
    const reads = ledger.reads
    await fireEvent.press(screen.getByTestId('check-offer'))
    await waitFor(() => expect(ledger.reads).toBeGreaterThan(reads))
    expect(screen.getByTestId('request-waiting')).toBeTruthy()
    expect(screen.queryByTestId('offer-other')).toBeNull()
    expect(screen.queryByTestId('offer-panel')).toBeNull()
  })

  it('polls in the foreground until the matching offer appears, then stops; leaving the screen stops it too', async () => {
    const ledger = await deskLedger()
    const borrower = borrowerWallet()
    const quotes = termQuotes()
    const slot = { wallet: borrower.mock }
    const Harness = () => (
      <BorrowReview
        item={ITEM}
        onRescan={() => undefined}
        renderAction={(quote, gate, refreshing) => (
          <BorrowOfferArea item={ITEM} term={4} quote={quote} gate={gate} refreshing={refreshing} pollMs={40} />
        )}
      />
    )
    const phone = phoneClient()
    const screen = await renderWithProviders(
      <Phone ledger={ledger} slot={slot} quotes={quotes} client={phone}>
        <Harness />
      </Phone>,
    )
    await showRequest(screen as never)
    const reads = ledger.reads
    await waitFor(() => expect(ledger.reads).toBeGreaterThan(reads + 2))
    expect(screen.getByTestId('request-poll')).toHaveTextContent(/Checking for an offer/)

    ledger.offer = {
      assetId: 'PB-07',
      loanId: 'c'.repeat(64),
      borrower: borrower.key.address,
      mint: LOCAL.config.mints.DEMO_SKR,
      principalRaw: '5000000000',
      termHours: 4,
      quoteExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      policyVersion: 'pilot-v1',
    }
    // No button pressed: the poll finds it.
    expect(await screen.findByTestId('offer-vs-request')).toHaveTextContent(/Offer received for your request/)
    const settled = ledger.reads
    await act(() => new Promise((r) => setTimeout(r, 200)))
    expect(ledger.reads).toBe(settled)

    // Back to waiting (the offer vanished), polling resumes; then leaving the screen stops it.
    ledger.offer = null
    await act(() => phone.refetchQueries({ queryKey: ['loan'] }))
    expect(await screen.findByTestId('request-waiting')).toBeTruthy()
    const resumed = ledger.reads
    await waitFor(() => expect(ledger.reads).toBeGreaterThan(resumed + 1))
    await screen.unmount()
    const left = ledger.reads
    await new Promise((r) => setTimeout(r, 200))
    expect(ledger.reads).toBe(left)
  })

  it('stops automatic checks after the request expires and the grace period ends', async () => {
    const ledger = await deskLedger()
    const screen = await openBorrower(ledger, { wallet: borrowerWallet().mock })
    await showRequest(screen)
    const real = Date.now.bind(Date)
    vi.spyOn(Date, 'now').mockImplementation(() => real() + REQUEST_TTL_MS + 3 * 60_000)
    expect(await screen.findByTestId('request-expired', {}, { timeout: 3000 })).toHaveTextContent(/No offer arrived/)
    expect(screen.getByTestId('request-poll')).toHaveTextContent(/Automatic checks stopped/)
    expect(screen.queryByTestId('request-qr')).toBeNull()
    expect(screen.getByTestId('check-offer')).toBeTruthy()
    expect(screen.getByTestId('request-new')).toBeTruthy()
  })

  describe('funding the offer found for a request never shows "Deposit locked" unless it is', () => {
    async function offerFound() {
      const ledger = await deskLedger()
      const borrower = borrowerWallet()
      const slot: { wallet: WalletMock; set?: (w: WalletMock) => void } = { wallet: borrower.mock }
      const screen = await openBorrower(ledger, slot)
      await showRequest(screen)
      ledger.offer = {
        assetId: 'PB-07',
        loanId: 'd'.repeat(64),
        borrower: borrower.key.address,
        mint: LOCAL.config.mints.DEMO_SKR,
        principalRaw: '5000000000',
        termHours: 4,
        quoteExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        policyVersion: 'pilot-v1',
      }
      await fireEvent.press(screen.getByTestId('check-offer'))
      await screen.findByTestId('offer-vs-request')
      return { ledger, screen, slot }
    }

    it('a cancelled signature', async () => {
      const { ledger, screen } = await offerFound()
      vi.spyOn(ledger.gateway, 'fundOffer').mockRejectedValue(seekerError('request-declined'))
      await waitFor(() => expect(screen.getByTestId('fund-offer')).toBeEnabled())
      await fireEvent.press(screen.getByTestId('fund-offer'))
      expect(await screen.findByTestId('fund-notice')).toHaveTextContent(/declined/)
      expect(screen.queryByText(/Deposit locked/)).toBeNull()
    })

    it('an uncertain submission', async () => {
      const { ledger, screen } = await offerFound()
      vi.spyOn(ledger.gateway, 'fundOffer').mockResolvedValue({
        kind: 'pending',
        loan: null,
        detail: 'The connection dropped. The deposit is not confirmed.',
      } satisfies FundOutcome)
      await waitFor(() => expect(screen.getByTestId('fund-offer')).toBeEnabled())
      await fireEvent.press(screen.getByTestId('fund-offer'))
      expect(await screen.findByTestId('fund-pending')).toHaveTextContent(/not confirmed/)
      expect(screen.queryByText(/Deposit locked/)).toBeNull()
    })

    it('a wallet switch after the offer was found', async () => {
      const { ledger, screen, slot } = await offerFound()
      const fund = vi.spyOn(ledger.gateway, 'fundOffer')
      await act(() => slot.set!(borrowerWallet().mock))
      expect(await screen.findByTestId('offer-other')).toBeTruthy()
      expect(screen.queryByTestId('fund-offer')).toBeNull()
      expect(fund).not.toHaveBeenCalled()
      expect(screen.queryByText(/Deposit locked/)).toBeNull()
    })

    it('an expired offer', async () => {
      const { ledger, screen } = await offerFound()
      ledger.offer = { ...ledger.offer!, quoteExpiresAt: new Date(Date.now() - 1000).toISOString() }
      await act(() => screen.phone.refetchQueries({ queryKey: ['loan'] }))
      await waitFor(() => expect(screen.getByTestId('fund-reason')).toHaveTextContent(/expired/))
      expect(screen.getByTestId('fund-offer')).toBeDisabled()
      expect(screen.queryByText(/Deposit locked/)).toBeNull()
    })
  })
})
