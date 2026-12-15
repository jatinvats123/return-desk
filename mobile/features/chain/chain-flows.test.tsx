// REPLAY: program accounts captured from a local SBF run (test/chain-replay.ts), served through the real ChainGateway.
// MOCKS: useSeekerWallet (the "wallet" only flips the replayed state when asked to send), expo-camera, expo-router,
// the quote feed and AsyncStorage. No devnet, RPC, wallet app or signature: these tests prove the screens gate,
// compare and reconcile against real program state; the live devnet run is left to F1/F2.
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeskScreen from '@/app/(tabs)/return'
import { BorrowReview } from '@/features/borrow/borrow-review'
import { OfferPanel } from '@/features/borrow/offer-panel'
import { OfferBuilder } from '@/features/offer/offer-builder'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { QuoteError } from '@/features/quote/quote'
import { QuoteAdapter } from '@/features/quote/quote-adapter'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import { ReturnProgramProvider } from '@/features/return/use-return-program'
import { camera } from '@/test/camera-mock'
import { LOCAL, localSetup, replayReader } from '@/test/chain-replay'
import { liveQuote, mockQuoteAdapter, REPLAY_4H } from '@/test/quotes'
import { createSeekerWalletMock, renderWithProviders, seekerError } from '@/test/test-utils'
import { ChainGateway } from './chain-gateway'
import { ChainProvider, useChainSender } from './use-chain'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false } }))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const ITEM = { code: 'rd:v1:desk1:PB-07', deskId: 'desk1', assetId: LOCAL.assetId }
/** The live quote the onchain offer was bound to (principal, term, policy, expiry). */
const BOUND = {
  principalRaw: '5000000000',
  termHours: 4 as const,
  policyVersion: 'pilot-v1',
  expiresAt: '2027-01-15T08:01:00Z',
}

function connect(address: string) {
  wallet.current = createSeekerWalletMock({ account: { address: address as never, label: 'Wallet' } })
  return wallet.current
}

function setup(snapshot: 'OFFERED' | 'ACTIVE', quotes: QuoteAdapter) {
  const replay = replayReader(snapshot)
  const gateway = new ChainGateway(localSetup(), replay.reader)
  return { replay, gateway, quotes }
}

function Providers({ env, children }: { env: ReturnType<typeof setup>; children: React.ReactNode }) {
  return (
    <ChainProvider gateway={env.gateway}>
      <QuoteAdapterProvider adapter={env.quotes}>
        <LoanReaderProvider reader={env.gateway.reader()}>{children}</LoanReaderProvider>
      </QuoteAdapterProvider>
    </ChainProvider>
  )
}

function Borrow() {
  return (
    <BorrowReview
      item={ITEM}
      onRescan={() => undefined}
      renderAction={(quote, gate, refreshing) => (
        <OfferPanel item={ITEM} quote={quote} gate={gate} refreshing={refreshing} />
      )}
    />
  )
}

describe('borrower funding against the onchain offer', () => {
  beforeEach(() => connect(LOCAL.borrower))

  it('shows the exact onchain terms and locks the deposit only after reading ACTIVE', async () => {
    const env = setup(
      'OFFERED',
      mockQuoteAdapter(async () => liveQuote(BOUND), 'live'),
    )
    wallet.current!.sendTransactions.mockImplementation(async (): Promise<never> => {
      env.replay.at('ACTIVE')
      return 'sig-fund' as never
    })
    const screen = await renderWithProviders(
      <Providers env={env}>
        <Borrow />
      </Providers>,
    )
    expect(await screen.findByTestId('offer-principal')).toHaveTextContent(/5,?000(\.0+)? DEMO_SKR/)
    expect(screen.getByText(/Refund destination/)).toBeTruthy()
    const fund = await screen.findByTestId('fund-offer')
    await waitFor(() => expect(fund).toBeEnabled())
    await fireEvent.press(fund)
    expect(await screen.findByTestId('fund-active')).toHaveTextContent(/Exactly 5000000000 atomic units/)
    expect(wallet.current!.sendTransactions).toHaveBeenCalledTimes(1)
  })

  it('distinguishes a changed estimate and still funds the exact worker-approved offer', async () => {
    const env = setup(
      'OFFERED',
      mockQuoteAdapter(async () => liveQuote({ ...BOUND, principalRaw: '6000000000', expiresAt: '2027-01-15T08:00:59Z' }), 'live'),
    )
    wallet.current!.sendTransactions.mockImplementation(async (): Promise<never> => {
      env.replay.at('ACTIVE')
      return 'sig-fund' as never
    })
    const screen = await renderWithProviders(
      <Providers env={env}>
        <Borrow />
      </Providers>,
    )
    expect(await screen.findByTestId('offer-mismatch')).toHaveTextContent(
      /Deposit \(atomic units\): quote 6000000000, onchain 5000000000/,
    )
    expect(screen.getByTestId('offer-mismatch')).toHaveTextContent(/Offer expiry/)
    expect(screen.getByTestId('fund-offer')).toBeEnabled()
    await fireEvent.press(screen.getByTestId('fund-offer'))
    expect(await screen.findByTestId('fund-active')).toHaveTextContent(/Exactly 5000000000 atomic units/)
  })

  it('keeps replay quotes unsignable even with a matching offer', async () => {
    const env = setup(
      'OFFERED',
      mockQuoteAdapter(async () => ({ ...REPLAY_4H, ...BOUND })),
    )
    const screen = await renderWithProviders(
      <Providers env={env}>
        <Borrow />
      </Providers>,
    )
    expect(await screen.findByTestId('fund-offer')).toBeDisabled()
    expect(screen.getByTestId('fund-reason')).toHaveTextContent(/replay/i)
  })

  it('hides the action after a fresh login with another wallet', async () => {
    const env = setup(
      'OFFERED',
      mockQuoteAdapter(async () => liveQuote(BOUND), 'live'),
    )
    const screen = await renderWithProviders(
      <Providers env={env}>
        <Borrow />
      </Providers>,
    )
    await screen.findByTestId('fund-offer')
    connect(LOCAL.config.worker)
    await screen.rerender(
      <QueryClientProvider client={screen.queryClient}>
        <Providers env={env}>
          <Borrow />
        </Providers>
      </QueryClientProvider>,
    )
    expect(await screen.findByTestId('offer-other')).toBeTruthy()
    expect(screen.queryByTestId('fund-offer')).toBeNull()
  })

  it('leaves the offer unfunded after a decline and says so', async () => {
    const env = setup(
      'OFFERED',
      mockQuoteAdapter(async () => liveQuote(BOUND), 'live'),
    )
    wallet.current!.sendTransactions.mockRejectedValue(seekerError('request-declined'))
    const screen = await renderWithProviders(
      <Providers env={env}>
        <Borrow />
      </Providers>,
    )
    const fund = await screen.findByTestId('fund-offer')
    await waitFor(() => expect(fund).toBeEnabled())
    await fireEvent.press(fund)
    expect(await screen.findByTestId('fund-notice')).toHaveTextContent(/declined/)
  })
})

describe('worker return while the price feed is down', () => {
  beforeEach(() => camera.reset())

  function ChainReturn({ env, children }: { env: ReturnType<typeof setup>; children: React.ReactNode }) {
    const sender = useChainSender()
    return <ReturnProgramProvider program={env.gateway.returnProgram(sender)}>{children}</ReturnProgramProvider>
  }

  it('still inspects, returns and verifies the exact refund', async () => {
    const down = mockQuoteAdapter(
      async () => Promise.reject(new QuoteError('unavailable', 'Feed down (STALE_DATA)')),
      'live',
    )
    const env = setup('ACTIVE', down)
    connect(LOCAL.config.worker).sendTransactions.mockImplementation(async (): Promise<never> => {
      env.replay.at('RETURNED')
      return 'sig-return' as never
    })
    const screen = await renderWithProviders(
      <Providers env={env}>
        <ChainReturn env={env}>
          <DeskScreen />
        </ChainReturn>
      </Providers>,
    )
    await act(() => camera.scan('rd:v1:desk1:PB-07'))
    await fireEvent.press(await screen.findByTestId('inspect-serial'))
    await fireEvent.press(screen.getByTestId('inspect-original'))
    await fireEvent.press(screen.getByTestId('inspect-done'))
    const confirm = await screen.findByTestId('confirm-return')
    await waitFor(() => expect(confirm).toBeEnabled())
    await fireEvent.press(confirm)
    expect(await screen.findByTestId('return-refunded')).toHaveTextContent(/Exactly 5000000000 atomic units/)
    expect(down.calls).toEqual([])
  })
})

describe('worker offer', () => {
  const VERIFIED = { kind: 'verified' as const, worker: LOCAL.config.worker }

  async function renderBuilder(
    quotes: QuoteAdapter,
    staff: React.ComponentProps<typeof OfferBuilder>['staff'] = VERIFIED,
  ) {
    const env = setup('ACTIVE', quotes)
    connect(LOCAL.config.worker)
    return renderWithProviders(
      <Providers env={env}>
        <OfferBuilder item={ITEM} staff={staff} />
      </Providers>,
    )
  }

  it('needs a valid borrower, the verified worker and a live quote before it can be reviewed', async () => {
    const screen = await renderBuilder(mockQuoteAdapter(async () => liveQuote(BOUND), 'live'))
    const review = await screen.findByTestId('offer-review')
    expect(review).toBeDisabled()
    expect(screen.getByTestId('offer-reason')).toHaveTextContent(/borrower wallet/)
    await fireEvent.changeText(screen.getByTestId('offer-borrower'), LOCAL.config.worker)
    expect(review).toBeDisabled()
    await fireEvent.changeText(screen.getByTestId('offer-borrower'), LOCAL.borrower)
    await waitFor(() => expect(review).toBeEnabled())
    expect(screen.queryByTestId('offer-create')).toBeNull()
  })

  it('names the borrower as refund destination and re-reads an unanswered send instead of resending', async () => {
    const screen = await renderBuilder(mockQuoteAdapter(async () => liveQuote(BOUND), 'live'))
    await fireEvent.changeText(await screen.findByTestId('offer-borrower'), LOCAL.borrower)
    expect(screen.getByTestId('term-destination')).toHaveTextContent(/the borrower who locks the deposit/)
    expect(screen.getByTestId('term-destination')).not.toHaveTextContent(/the wallet that signs/)
    const review = screen.getByTestId('offer-review')
    await waitFor(() => expect(review).toBeEnabled())
    await fireEvent.press(review)
    const create = await screen.findByTestId('offer-create')
    await waitFor(() => expect(create).toBeEnabled())
    await fireEvent.press(create)
    expect(await screen.findByTestId('offer-pending')).toHaveTextContent(/No confirmed result/)
    expect(screen.queryByTestId('offer-create')).toBeNull()
    await fireEvent.press(screen.getByTestId('offer-check'))
    expect(await screen.findByTestId('offer-pending')).toHaveTextContent(/Still not readable/)
    expect(wallet.current!.sendTransactions).toHaveBeenCalledTimes(1)
  })

  it('stays disabled for an unverified wallet', async () => {
    const unverified = await renderBuilder(
      mockQuoteAdapter(async () => liveQuote(BOUND), 'live'),
      { kind: 'unverified' },
    )
    await fireEvent.changeText(await unverified.findByTestId('offer-borrower'), LOCAL.borrower)
    expect(unverified.getByTestId('offer-review')).toBeDisabled()
    expect(unverified.getByTestId('offer-reason')).toHaveTextContent(/desk worker/)
  })

  it('stays disabled for a replay quote', async () => {
    const replay = await renderBuilder(mockQuoteAdapter(async () => ({ ...REPLAY_4H, ...BOUND })))
    await fireEvent.changeText(await replay.findByTestId('offer-borrower'), LOCAL.borrower)
    await waitFor(() => expect(replay.getByTestId('offer-reason')).toHaveTextContent(/replay/i))
    expect(replay.getByTestId('offer-review')).toBeDisabled()
  })

  it('explains a failed price feed without touching returns', async () => {
    const screen = await renderBuilder(
      mockQuoteAdapter(async () => Promise.reject(new QuoteError('unavailable', 'Feed down (STALE_DATA)')), 'live'),
    )
    expect(await screen.findByTestId('offer-quote-error')).toHaveTextContent(/STALE_DATA.*Returns are not affected/)
    expect(screen.getByTestId('offer-review')).toBeDisabled()
  })
})
