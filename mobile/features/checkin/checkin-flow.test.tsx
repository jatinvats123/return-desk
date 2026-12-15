// MOCKS: useSeekerWallet (signs with a throwaway test key, test/test-wallet.ts), expo-camera, expo-router and the
// quote feed. No wallet app, chain or network: proves the visitor flow, binding and verification on the screen.
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BorrowScreen from '@/app/(tabs)/borrow'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { QuoteError } from '@/features/quote/quote'
import { QuoteAdapter } from '@/features/quote/quote-adapter'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import { camera } from '@/test/camera-mock'
import { liveQuote, mockQuoteAdapter } from '@/test/quotes'
import { createSeekerWalletMock, renderWithProviders, seekerError } from '@/test/test-utils'
import { testWallet } from '@/test/test-wallet'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false },
  useLocalSearchParams: () => ({}),
}))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

/** A fresh wallet: no tokens, no role, no offer. Signs with its own throwaway key. */
function freshWallet() {
  const key = testWallet()
  const mock = createSeekerWalletMock({ account: { address: key.address as never, label: 'Fresh wallet' } })
  mock.signMessages.mockImplementation(async (message: Uint8Array) => key.sign(message) as never)
  wallet.current = mock
  return { key, mock }
}

async function openPB07(adapter: QuoteAdapter = mockQuoteAdapter(async () => liveQuote(), 'live')) {
  const screen = await renderWithProviders(
    <LoanReaderProvider>
      <QuoteAdapterProvider adapter={adapter}>
        <BorrowScreen />
      </QuoteAdapterProvider>
    </LoanReaderProvider>,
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

describe('practice check-in on the borrow screen', () => {
  beforeEach(() => camera.reset())

  it('lets a fresh wallet read the exact text, sign it and see it verified', async () => {
    const { key, mock } = freshWallet()
    const screen = await openPB07()
    expect(screen.getByTestId('offer-unavailable')).toHaveTextContent(/practice check-in below/)
    expect(screen.getByTestId('coingecko-attribution')).toBeTruthy()

    const text = await review(screen)
    expect(text).toHaveTextContent(new RegExp(`Wallet: ${key.address}`))
    expect(text).toHaveTextContent(/Item: PB-07/)
    await fireEvent.press(screen.getByTestId('checkin-sign'))

    expect(await screen.findByTestId('checkin-verified')).toHaveTextContent(/signature matches the exact text/)
    expect(screen.getByTestId('checkin-verified')).toHaveTextContent(/Not a transaction/)
    const signed = mock.signMessages.mock.calls[0][0]
    expect(new TextDecoder().decode(signed)).toContain(`Wallet: ${key.address}`)
    expect(mock.sendTransactions).not.toHaveBeenCalled()
  })

  it('reports a cancelled signature and retries with a fresh nonce', async () => {
    const { key, mock } = freshWallet()
    mock.signMessages.mockRejectedValueOnce(seekerError('request-declined'))
    const screen = await openPB07()

    const first = String((await review(screen)).props.children)
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    expect(await screen.findByTestId('checkin-notice')).toHaveTextContent(/Nothing was signed/)

    mock.signMessages.mockImplementation(async (message: Uint8Array) => key.sign(message) as never)
    expect(screen.getByTestId('checkin-start')).toHaveTextContent(/Try again/)
    const second = String((await review(screen)).props.children)
    expect(second.match(/Nonce: (\w+)/)![1]).not.toBe(first.match(/Nonce: (\w+)/)![1])
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    expect(await screen.findByTestId('checkin-verified')).toBeTruthy()
  })

  it('cancels before the wallet opens', async () => {
    const { mock } = freshWallet()
    const screen = await openPB07()
    await review(screen)
    await fireEvent.press(screen.getByTestId('checkin-cancel'))
    expect(screen.getByTestId('checkin-notice')).toHaveTextContent(/cancelled. Nothing was signed/)
    expect(mock.signMessages).not.toHaveBeenCalled()
  })

  it('ignores a signature that returns after the selected term changes', async () => {
    const { key, mock } = freshWallet()
    let finish: (() => void) | undefined
    mock.signMessages.mockImplementationOnce((message) => new Promise((resolve) => {
      finish = () => resolve(key.sign(message) as never)
    }))
    const screen = await openPB07(mockQuoteAdapter(async (request) => liveQuote({
      termHours: request.termHours, windowHours: request.termHours,
    }), 'live'))
    await review(screen)
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    expect(mock.signMessages).toHaveBeenCalledOnce()
    await fireEvent.press(screen.getByTestId('term-24'))
    expect(await screen.findByTestId('checkin-notice')).toHaveTextContent(/quote changed/)
    await act(async () => finish?.())
    expect(screen.queryByTestId('checkin-verified')).toBeNull()
    expect(await review(screen)).toHaveTextContent(/24 hours/)
  })

  it('voids the check-in when the wallet changes, and never verifies a signature from the other wallet', async () => {
    freshWallet()
    const screen = await openPB07()
    await review(screen)
    const other = freshWallet()
    await screen.rerender(
      <QueryClientProvider client={screen.queryClient}>
        <LoanReaderProvider>
          <QuoteAdapterProvider adapter={mockQuoteAdapter(async () => liveQuote(), 'live')}>
            <BorrowScreen />
          </QuoteAdapterProvider>
        </LoanReaderProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByTestId('checkin-notice')).toHaveTextContent(/wallet changed/)
    expect(screen.queryByTestId('checkin-text')).toBeNull()
    expect(other.mock.signMessages).not.toHaveBeenCalled()
  })

  it('rejects a wallet that signs with a different key', async () => {
    const { mock } = freshWallet()
    const impostor = testWallet()
    mock.signMessages.mockImplementation(async (message: Uint8Array) => impostor.sign(message) as never)
    const screen = await openPB07()
    await review(screen)
    await fireEvent.press(screen.getByTestId('checkin-sign'))
    expect(await screen.findByTestId('checkin-notice')).toHaveTextContent(/Not verified/)
    expect(screen.queryByTestId('checkin-verified')).toBeNull()
  })

  it('offers to connect when no wallet is connected', async () => {
    wallet.current = createSeekerWalletMock({ account: null })
    const screen = await openPB07()
    await fireEvent.press(screen.getByTestId('checkin-connect'))
    expect(wallet.current.connect).toHaveBeenCalledTimes(1)
  })

  it('cannot be signed with an expired quote', async () => {
    freshWallet()
    const screen = await openPB07(
      mockQuoteAdapter(async () => liveQuote({ expiresAt: new Date(Date.now() - 1000).toISOString() }), 'live'),
    )
    await waitFor(() => expect(screen.getByTestId('checkin-reason')).toHaveTextContent(/expired/))
    expect(screen.getByTestId('checkin-start')).toBeDisabled()
  })

  it('stays unsignable offline, and the labelled replay it offers can never be signed', async () => {
    const { mock } = freshWallet()
    const screen = await openPB07(
      mockQuoteAdapter(
        async () => Promise.reject(new QuoteError('unavailable', 'The price service is unreachable.')),
        'live',
      ),
    )
    expect(await screen.findByTestId('quote-error')).toHaveTextContent(/unreachable/)
    expect(screen.getByTestId('checkin-start')).toBeDisabled()

    await fireEvent.press(screen.getByTestId('quote-show-replay'))
    expect(await screen.findByTestId('replay-banner')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('checkin-reason')).toHaveTextContent(/replay/i))
    expect(screen.getByTestId('checkin-start')).toBeDisabled()

    await act(() => fireEvent.press(screen.getByTestId('quote-show-live')))
    expect(await screen.findByTestId('quote-error')).toBeTruthy()
    expect(mock.signMessages).not.toHaveBeenCalled()
  })
})
