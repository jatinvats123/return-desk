// MOCKS: expo-router (route params), useSeekerWallet, expo-camera, the quote and compare feeds. Proves the hand-off
// from the read-only comparison: Borrow opens the named item with the chosen term and requests its OWN fresh quote;
// unknown items or terms are ignored; choosing a term inside Borrow re-quotes independently; nothing is signed.
import { fireEvent, waitFor } from '@testing-library/react-native'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BorrowScreen from '@/app/(tabs)/borrow'
import { ChainProvider } from '@/features/chain/use-chain'
import { parseComparison } from '@/features/compare/compare'
import { CompareAdapterProvider } from '@/features/compare/use-compare'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import { liveQuote, mockQuoteAdapter } from '@/test/quotes'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
const params = vi.hoisted(() => ({ value: {} as Record<string, string> }))
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false },
  useLocalSearchParams: () => params.value,
}))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const RAW = readFileSync(join(__dirname, '..', '..', '..', 'demo', 'compare-example.json'), 'utf8')
const REPLAY = parseComparison(JSON.parse(RAW), { deskId: 'desk1', assetId: 'PB-07', reference: 'SKR' })

async function open() {
  const quotes = mockQuoteAdapter(
    async (r) => liveQuote({ termHours: r.termHours, windowHours: r.termHours + 4 }),
    'live',
  )
  const compare = { kind: 'live' as const, getComparison: vi.fn(async () => REPLAY) }
  const screen = await renderWithProviders(
    <ChainProvider gateway={null}>
      <LoanReaderProvider>
        <QuoteAdapterProvider adapter={quotes}>
          <CompareAdapterProvider adapter={compare}>
            <BorrowScreen />
          </CompareAdapterProvider>
        </QuoteAdapterProvider>
      </LoanReaderProvider>
    </ChainProvider>,
  )
  return { screen, quotes, compare }
}

describe('Borrow hand-off from the comparison', () => {
  beforeEach(() => {
    wallet.current = createSeekerWalletMock({ account: null })
  })

  it('opens PB-07 with the chosen 24 h term and requests a fresh quote for it', async () => {
    params.value = { asset: 'PB-07', term: '24' }
    const { screen, quotes } = await open()
    await waitFor(() => expect(screen.getByTestId('item-asset')).toHaveTextContent('PB-07'))
    await waitFor(() => expect(quotes.calls.at(-1)).toMatchObject({ assetId: 'PB-07', termHours: 24 }))
    expect(quotes.calls.every((c) => c.termHours === 24)).toBe(true)
  })

  it('ignores an unknown item or unsupported term', async () => {
    params.value = { asset: 'PB-99', term: '12' }
    const { screen, quotes } = await open()
    expect(screen.queryByTestId('item-asset')).toBeNull()
    expect(quotes.calls).toHaveLength(0)
  })

  it('choosing a term inside Borrow re-quotes independently and never signs', async () => {
    params.value = { asset: 'PB-07' }
    const { screen, quotes, compare } = await open()
    await waitFor(() => expect(quotes.calls.at(-1)?.termHours).toBe(4))
    await fireEvent.press(screen.getByTestId('open-compare'))
    await fireEvent.press(await screen.findByTestId('compare-choose-24'))
    await waitFor(() => expect(quotes.calls.at(-1)?.termHours).toBe(24))
    expect(screen.queryByTestId('compare-panel')).toBeNull()
    expect(compare.getComparison).toHaveBeenCalledTimes(1)
    expect(wallet.current!.signMessages).not.toHaveBeenCalled()
    expect(wallet.current!.sendTransactions).not.toHaveBeenCalled()
  })
})
