// MOCKS: the quote adapter (test/quotes.ts) and useSeekerWallet. No price service, chain or wallet is involved. These
// tests prove what the review shows and that nothing reaches a wallet from a fixture.
import { fireEvent, waitFor } from '@testing-library/react-native'
import { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuoteAdapter } from '@/features/quote/quote-adapter'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import { createFixtureQuoteAdapter } from '@/features/quote/fixture-quote-adapter'
import { liveQuote, mockQuoteAdapter, REPLAY_24H, REPLAY_4H } from '@/test/quotes'
import { createSeekerWalletMock, renderWithProviders, TEST_ADDRESS } from '@/test/test-utils'
import { BorrowReview } from './borrow-review'

const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const ITEM = { code: 'rd:v1:desk1:PB-07', deskId: 'desk1', assetId: 'PB-07' }

function render(ui: ReactElement, adapter: QuoteAdapter) {
  return renderWithProviders(<QuoteAdapterProvider adapter={adapter}>{ui}</QuoteAdapterProvider>)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('BorrowReview', () => {
  beforeEach(() => {
    wallet.current = createSeekerWalletMock()
  })

  it('shows a loading state, then the exact replay terms with practice labels', async () => {
    const pending = deferred<typeof REPLAY_4H>()
    const screen = await render(
      <BorrowReview item={ITEM} onRescan={vi.fn()} />,
      mockQuoteAdapter(() => pending.promise),
    )

    expect(screen.getByTestId('quote-loading')).toBeTruthy()
    expect(screen.getByTestId('confirm-borrow')).toBeDisabled()

    pending.resolve(REPLAY_4H)
    expect(await screen.findByTestId('replay-banner')).toBeTruthy()
    expect(screen.getByText('Practice replay · not a live offer')).toBeTruthy()
    expect(screen.getByText('5,000 DEMO_SKR')).toBeTruthy()
    expect(screen.getByText(/5000000000 atomic units · 6 decimals/)).toBeTruthy()
    expect(screen.getByText('The same 5,000 DEMO_SKR')).toBeTruthy()
    expect(screen.getByText('0 DEMO_SKR (free, sponsored)')).toBeTruthy()
    expect(screen.getByText('4 hours after you sign')).toBeTruthy()
    expect(screen.getByText('Hall A • Help desk')).toBeTruthy()
    expect(
      screen.getByText(`${TEST_ADDRESS.slice(0, 6)}…${TEST_ADDRESS.slice(-6)} · the wallet that signs`),
    ).toBeTruthy()
    expect(screen.getByText(/14 Dec 2026, 08:00 UTC/)).toBeTruthy()
    expect(screen.getByTestId('coingecko-attribution')).toHaveTextContent(/CoinGecko/)
  })

  it('never launches signing from a fixture, even an eligible one', async () => {
    const onConfirm = vi.fn()
    const screen = await render(
      <BorrowReview item={ITEM} onRescan={vi.fn()} onConfirm={onConfirm} />,
      createFixtureQuoteAdapter({ delayMs: 0 }),
    )
    await screen.findByTestId('replay-banner')

    expect(screen.getByTestId('confirm-borrow')).toBeDisabled()
    expect(screen.getByTestId('confirm-reason')).toHaveTextContent(/replay: signing is disabled/i)
    await fireEvent.press(screen.getByTestId('confirm-borrow'))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(wallet.current!.sendTransactions).not.toHaveBeenCalled()
    expect(wallet.current!.signTransactions).not.toHaveBeenCalled()
  })

  it('discards the old quote when the duration changes', async () => {
    const later = deferred<typeof REPLAY_24H>()
    const adapter = mockQuoteAdapter((request) =>
      request.termHours === 4 ? Promise.resolve(REPLAY_4H) : later.promise,
    )
    const screen = await render(<BorrowReview item={ITEM} onRescan={vi.fn()} />, adapter)
    await screen.findByText('4 hours after you sign')

    await fireEvent.press(screen.getByTestId('term-24'))
    // The 4h terms are gone while the 24h quote loads.
    expect(screen.getByTestId('quote-loading')).toBeTruthy()
    expect(screen.queryByText('4 hours after you sign')).toBeNull()

    later.resolve(REPLAY_24H)
    expect(await screen.findByTestId('quote-refused')).toBeTruthy()
    expect(screen.getByText(/Too long for current market risk/)).toBeTruthy()
    expect(screen.getByText('24 hours after you sign')).toBeTruthy()
    expect(adapter.calls.map((c) => c.termHours)).toEqual([4, 24])
  })

  it('says so when there is no quote', async () => {
    const screen = await render(
      <BorrowReview item={ITEM} onRescan={vi.fn()} />,
      mockQuoteAdapter(async () => null),
    )
    expect(await screen.findByTestId('quote-missing')).toBeTruthy()
    expect(screen.getByTestId('confirm-borrow')).toBeDisabled()
  })

  it('shows a failed quote with a retry and nothing to sign', async () => {
    let fail = true
    const adapter = mockQuoteAdapter(async () => {
      if (fail) throw new Error('Price service unavailable.')
      return REPLAY_4H
    })
    const screen = await render(<BorrowReview item={ITEM} onRescan={vi.fn()} />, adapter)
    expect(await screen.findByTestId('quote-error')).toHaveTextContent(
      /Price service unavailable\. Nothing can be signed\./,
    )
    expect(screen.getByTestId('confirm-borrow')).toBeDisabled()

    fail = false
    await fireEvent.press(screen.getByText('Try again'))
    expect(await screen.findByTestId('replay-banner')).toBeTruthy()
  })

  it('disables a live quote when it expires and lets the user refresh it', async () => {
    let quote = liveQuote({ expiresAt: new Date(Date.now() + 1200).toISOString() })
    const adapter = mockQuoteAdapter(async () => quote, 'live')
    const onConfirm = vi.fn()
    const screen = await render(<BorrowReview item={ITEM} onRescan={vi.fn()} onConfirm={onConfirm} />, adapter)

    await waitFor(() => expect(screen.getByTestId('confirm-borrow')).toBeEnabled())
    expect(screen.queryByTestId('replay-banner')).toBeNull()
    await waitFor(() => expect(screen.getByText('Quote expired')).toBeTruthy(), { timeout: 3000 })
    expect(screen.getByTestId('confirm-borrow')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('confirm-borrow'))
    expect(onConfirm).not.toHaveBeenCalled()

    quote = liveQuote()
    await fireEvent.press(screen.getByTestId('quote-refresh'))
    await waitFor(() => expect(screen.getByTestId('confirm-borrow')).toBeEnabled())
    expect(adapter.calls).toHaveLength(2)
  })

  it('asks for a wallet before naming a refund destination', async () => {
    wallet.current = createSeekerWalletMock({ account: null })
    const screen = await render(
      <BorrowReview item={ITEM} onRescan={vi.fn()} />,
      mockQuoteAdapter(async () => REPLAY_4H),
    )
    expect(await screen.findByText(/Refunds go only to the wallet that signs/)).toBeTruthy()
  })
})
