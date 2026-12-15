// MOCKS: useSeekerWallet (signs with a throwaway test key), expo-camera, expo-router, the quote and compare feeds, a
// stand-in chain gateway and the labelled fixture loan reader (PB-07 already lent). No wallet app, chain or network.
// Proves the check-in stays finishable and exact: fresh review after a slow wallet, signed terms never replaced, a fresh
// wallet can try it while the sample is lent, and a failing comparison leaves the normal quote path alone.
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, waitFor } from '@testing-library/react-native'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BorrowScreen from '@/app/(tabs)/borrow'
import { CompareAdapter } from '@/features/compare/live-compare-adapter'
import { CompareAdapterProvider } from '@/features/compare/use-compare'
import { parseComparison } from '@/features/compare/compare'
import { ChainProvider } from '@/features/chain/use-chain'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { QuoteError } from '@/features/quote/quote'
import { QuoteAdapter } from '@/features/quote/quote-adapter'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import { camera } from '@/test/camera-mock'
import { liveQuote, mockQuoteAdapter } from '@/test/quotes'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { testWallet } from '@/test/test-wallet'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false },
  useLocalSearchParams: () => ({}),
}))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const RAW = readFileSync(join(__dirname, '..', '..', '..', 'demo', 'compare-example.json'), 'utf8')
const EXAMPLE = JSON.parse(RAW)

function freshWallet() {
  const key = testWallet()
  const mock = createSeekerWalletMock({ account: { address: key.address as never, label: 'Fresh wallet' } })
  mock.signMessages.mockImplementation(async (message: Uint8Array) => key.sign(message) as never)
  wallet.current = mock
  return { key, mock }
}

function compareAdapter(
  answer: CompareAdapter['getComparison'],
): CompareAdapter & { getComparison: ReturnType<typeof vi.fn> } {
  return { kind: 'live', getComparison: vi.fn(answer) }
}

async function openPB07({
  quotes = mockQuoteAdapter(async () => liveQuote(), 'live'),
  compare = null as CompareAdapter | null,
  lent = false,
}: { quotes?: QuoteAdapter; compare?: CompareAdapter | null; lent?: boolean } = {}) {
  // A stand-in gateway only makes the offer panel read the (fixture) loan, where PB-07 is out on another loan.
  const gateway = lent ? ({ setup: { signingEnabled: false } } as never) : null
  const screen = await renderWithProviders(
    <ChainProvider gateway={gateway}>
      <LoanReaderProvider>
        <QuoteAdapterProvider adapter={quotes}>
          <CompareAdapterProvider adapter={compare}>
            <BorrowScreen />
          </CompareAdapterProvider>
        </QuoteAdapterProvider>
      </LoanReaderProvider>
    </ChainProvider>,
  )
  await fireEvent.press(screen.getByTestId('demo-code'))
  await screen.findByTestId('checkin')
  return screen
}

async function review(screen: Awaited<ReturnType<typeof openPB07>>) {
  const start = await screen.findByTestId('checkin-start')
  await waitFor(() => expect(start).toBeEnabled())
  await fireEvent.press(start)
  return screen.getByTestId('checkin-text')
}

describe('practice check-in: finishable and exact', () => {
  beforeEach(() => camera.reset())

  it('a fresh wallet can try it while the sample is already lent, clearly labelled practice', async () => {
    const { key } = freshWallet()
    const screen = await openPB07({ lent: true })
    expect(await screen.findByTestId('offer-taken')).toHaveTextContent(/Already lent out/)
    expect(screen.getByTestId('checkin')).toHaveTextContent(/Practice · works even if this item is already lent/)
    await review(screen)
    const summary = screen.getByTestId('checkin-summary')
    expect(summary).toHaveTextContent(new RegExp(`Wallet ${key.address}`))
    expect(summary).toHaveTextContent(/No transaction · no token movement · no staff permission/)
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    expect(await screen.findByTestId('checkin-verified')).toBeTruthy()
  })

  it('never prompts on entry', async () => {
    const { mock } = freshWallet()
    await openPB07()
    expect(mock.signMessages).not.toHaveBeenCalled()
    expect(mock.connect).not.toHaveBeenCalled()
  })

  it('refuses a signature that comes back after the quote expired and asks for an explicit fresh review', async () => {
    const { key, mock } = freshWallet()
    const quotes = mockQuoteAdapter(
      async () => liveQuote({ expiresAt: new Date(Date.now() + 1200).toISOString() }),
      'live',
    )
    const screen = await openPB07({ quotes })
    await review(screen)
    let finish: (() => void) | undefined
    mock.signMessages.mockImplementationOnce(
      (message) =>
        new Promise((resolve) => {
          finish = () => resolve(key.sign(message) as never)
        }),
    )
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    await act(async () => new Promise((r) => setTimeout(r, 1300)))
    await act(async () => finish?.())
    expect(await screen.findByTestId('checkin-notice')).toHaveTextContent(/expired while your wallet was open/)
    expect(screen.queryByTestId('checkin-verified')).toBeNull()
    const calls = quotes.calls.length
    await fireEvent.press(screen.getByTestId('checkin-fresh'))
    await waitFor(() => expect(quotes.calls.length).toBe(calls + 1))
  })

  it('keeps the signed terms when the market moves afterwards, labelled as earlier terms', async () => {
    freshWallet()
    const quotes = mockQuoteAdapter(
      async (request) => liveQuote({ termHours: request.termHours, windowHours: request.termHours }),
      'live',
    )
    const screen = await openPB07({ quotes })
    await review(screen)
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    const signature = (await screen.findByTestId('checkin-signature')).props.children
    await fireEvent.press(screen.getByTestId('term-24'))
    expect(await screen.findByTestId('checkin-superseded')).toHaveTextContent(/were not replaced/)
    expect(screen.getByTestId('checkin-signature')).toHaveTextContent(signature)
  })
})

describe('deposit comparison on Borrow', () => {
  beforeEach(() => camera.reset())

  it('shows one compact 4h/24h comparison with credit, freshness and limits, and nothing to sign', async () => {
    freshWallet()
    const compare = compareAdapter(async (request) => parseComparison(EXAMPLE, request))
    const screen = await openPB07({ compare })
    await fireEvent.press(screen.getByTestId('open-compare'))
    const panel = await screen.findByTestId('compare-verdict')
    expect(panel).toHaveTextContent('Both terms qualify.')
    expect(screen.getByTestId('compare-replay')).toHaveTextContent(/Illustrative replay/)
    expect(screen.getByTestId('compare-margin-4')).toHaveTextContent('$4.66 above the minimum')
    expect(screen.getByTestId('compare-margin-24')).toHaveTextContent('$3.25 above the minimum')
    expect(screen.getByTestId('compare-term-4')).toHaveTextContent(
      /Worst past end value \$40.66 · desk minimum \$36.00/,
    )
    expect(screen.getByTestId('compare-coingecko')).toHaveTextContent('Data provided by CoinGecko')
    expect(screen.getByTestId('compare-freshness')).toHaveTextContent(/14 Dec 2026, 16:57 UTC/)
    const explain = screen.getByTestId('compare-explain')
    expect(explain).toHaveTextContent(/8 h for 4 hours and 28 h for 24 hours/)
    expect(explain).toHaveTextContent(/cannot predict future prices/)
    expect(explain).toHaveTextContent(/pays back exactly the units you locked/)
    expect(explain).toHaveTextContent(/not SKR\. No cash is promised/)
    expect(screen.getByTestId('compare-deposit')).toHaveTextContent('5,018.891619 DEMO_SKR')
    // The live quote shown for signing is unchanged by the estimate.
    expect(screen.getByTestId('term-principal')).toHaveTextContent(/5,000 DEMO_SKR/)
    expect(compare.getComparison).toHaveBeenCalledTimes(1)
  })

  it('a failing comparison leaves the single quote and the check-in working', async () => {
    freshWallet()
    const compare = compareAdapter(async () =>
      Promise.reject(new QuoteError('unavailable', 'Service down (SERVICE_UNAVAILABLE)')),
    )
    const screen = await openPB07({ compare })
    await fireEvent.press(screen.getByTestId('open-compare'))
    expect(await screen.findByTestId('compare-error')).toHaveTextContent(/Returns and receipts are not affected/)
    expect(screen.getByTestId('term-principal')).toBeTruthy()
    await review(screen)
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    expect(await screen.findByTestId('checkin-verified')).toBeTruthy()
  })

  it('a different wallet drops the old comparison and asks again', async () => {
    freshWallet()
    const compare = compareAdapter(async (request) => parseComparison(EXAMPLE, request))
    const screen = await openPB07({ compare })
    await fireEvent.press(screen.getByTestId('open-compare'))
    await screen.findByTestId('compare-verdict')
    freshWallet()
    await screen.rerender(
      <QueryClientProvider client={screen.queryClient}>
        <ChainProvider gateway={null}>
          <LoanReaderProvider>
            <QuoteAdapterProvider adapter={mockQuoteAdapter(async () => liveQuote(), 'live')}>
              <CompareAdapterProvider adapter={compare}>
                <BorrowScreen />
              </CompareAdapterProvider>
            </QuoteAdapterProvider>
          </LoanReaderProvider>
        </ChainProvider>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(compare.getComparison).toHaveBeenCalledTimes(2))
  })
})
