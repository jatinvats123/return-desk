// MOCKS: expo-router, useSeekerWallet and the compare adapter (returns parsed comparisons built from the kit example;
// no network). Proves the decision and "What if SKR drops?" stay read-only: one fetch for any number of taps, reset
// on a new snapshot, hidden when expired or after background/resume, liquidity refusals untouched, failures isolated,
// and the only action is a hand-off to an independent fresh quote.
import { act, fireEvent, waitFor } from '@testing-library/react-native'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AppState } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuoteError } from '@/features/quote/quote'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { DepositComparison, parseComparison } from './compare'
import { ComparePanel } from './compare-panel'
import { CompareAdapter } from './live-compare-adapter'
import { CompareAdapterProvider } from './use-compare'

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false }))
vi.mock('expo-router', () => ({ router }))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const RAW = readFileSync(join(__dirname, '..', '..', '..', 'demo', 'compare-example.json'), 'utf8')
const REPLAY = parseComparison(JSON.parse(RAW), { deskId: 'desk1', assetId: 'PB-07', reference: 'SKR' })

function live(
  over: { marketAt?: string; expiresInMs?: number; short?: object; overnight?: object } = {},
): DepositComparison {
  const marketAt = over.marketAt ?? new Date(Date.now() - 5_000).toISOString()
  const expiresAt = new Date(Date.now() + (over.expiresInMs ?? 120_000)).toISOString()
  const common = { mode: 'live_reference_devnet' as const, marketAt, expiresAt, source: 'CoinGecko live' }
  return {
    version: 1,
    mode: 'live_reference_devnet',
    short: { ...REPLAY.short, ...common, ...over.short },
    overnight: { ...REPLAY.overnight, ...common, ...over.overnight },
  }
}

function adapter(...answers: (DepositComparison | Error)[]) {
  let i = 0
  const fn = vi.fn(async () => {
    const a = answers[Math.min(i++, answers.length - 1)]
    if (a instanceof Error) throw a
    return a
  })
  return { kind: 'live' as const, getComparison: fn } satisfies CompareAdapter
}

async function open(a: CompareAdapter, onChooseTerm?: (t: 4 | 24) => void) {
  return renderWithProviders(
    <CompareAdapterProvider adapter={a}>
      <ComparePanel item={{ deskId: 'desk1', assetId: 'PB-07' }} onChooseTerm={onChooseTerm} />
    </CompareAdapterProvider>,
  )
}

const selected = (el: { props: { accessibilityState?: { selected?: boolean } } }) =>
  el.props.accessibilityState?.selected

describe('comparison decision and price scenarios', () => {
  beforeEach(() => {
    router.push.mockClear()
    wallet.current = createSeekerWalletMock({ account: null })
  })

  it('shows bars with exact text, the decision, and scenarios computed locally from one fetch', async () => {
    const a = adapter(live())
    const screen = await open(a)
    await screen.findByTestId('compare-decision')
    expect(screen.getByTestId('compare-decision')).toHaveTextContent(/Both terms qualify\. Choose the time you need\./)
    expect(screen.getByTestId('compare-bar-4').props.accessibilityLabel).toBe(
      '4 hours: worst past end value $40.66, $4.66 above the minimum, desk minimum $36.00',
    )
    expect(screen.getByTestId('scenario-gap-24')).toHaveTextContent('$39.25 · cushion: $3.25 above the desk minimum')
    for (const d of [10, 20, 30, 0, 20]) await fireEvent.press(screen.getByTestId(`scenario-drop-${d}`))
    expect(screen.getByTestId('scenario-gap-24')).toHaveTextContent('$31.40 · shortfall: $4.60 below the desk minimum')
    expect(screen.getByTestId('scenario-mark-text')).toHaveTextContent('$33.60 · $2.40 below the desk minimum')
    expect(screen.getByTestId('scenario-units')).toHaveTextContent(/Exactly 5,018\.891619 DEMO_SKR, at any price/)
    // Factual rows are unchanged by the scenario.
    expect(screen.getByTestId('compare-margin-24')).toHaveTextContent('$3.25 above the minimum')
    await fireEvent.press(screen.getByTestId('scenario-reset'))
    expect(selected(screen.getByTestId('scenario-drop-0'))).toBe(true)
    expect(a.getComparison).toHaveBeenCalledTimes(1)
    const w = wallet.current!
    expect(w.signMessages).not.toHaveBeenCalled()
    expect(w.sendTransactions).not.toHaveBeenCalled()
    expect(w.signTransactions).not.toHaveBeenCalled()
  })

  it('hands off to an independent fresh quote: Borrow route elsewhere, callback inside Borrow', async () => {
    const screen = await open(adapter(live()))
    await fireEvent.press(await screen.findByTestId('compare-choose-24'))
    expect(router.push).toHaveBeenCalledWith({ pathname: '/borrow', params: { asset: 'PB-07', term: '24' } })
    const choose = vi.fn()
    const inBorrow = await open(adapter(live()), choose)
    await fireEvent.press(await inBorrow.findByTestId('compare-choose-4'))
    expect(choose).toHaveBeenCalledWith(4)
  })

  it('offers a fresh quote only for terms the service found eligible', async () => {
    const screen = await open(
      adapter(live({ overnight: { eligible: false, reason: 'DURATION_RISK', worstEndUsd: '35.500000' } })),
    )
    await screen.findByTestId('compare-decision')
    expect(screen.getByTestId('compare-decision')).toHaveTextContent(/Only 4 hours qualifies right now\./)
    expect(screen.getByTestId('compare-decision')).toHaveTextContent(/\$0\.50 below the desk minimum/)
    expect(screen.queryByTestId('compare-choose-24')).toBeNull()
    expect(screen.getByTestId('compare-choose-4')).toBeTruthy()
  })

  it('never lets a scenario bypass a liquidity refusal', async () => {
    const veto = { eligible: false, reason: 'INSUFFICIENT_LIQUIDITY' }
    const screen = await open(adapter(live({ short: veto, overnight: veto })))
    await screen.findByTestId('compare-decision')
    expect(screen.getByTestId('compare-decision')).toHaveTextContent(/No SKR option currently qualifies\./)
    for (const d of [0, 30]) {
      await fireEvent.press(screen.getByTestId(`scenario-drop-${d}`))
      expect(screen.getByTestId('scenario-blocked-4')).toHaveTextContent(/cannot change this/)
      expect(screen.queryByTestId('scenario-gap-4')).toBeNull()
    }
    expect(screen.queryByTestId('compare-choose-4')).toBeNull()
  })

  it('resets scenarios when a new snapshot arrives', async () => {
    const a = adapter(live({ expiresInMs: 1 }), live({ marketAt: new Date(Date.now() - 1_000).toISOString() }))
    const screen = await open(a)
    await screen.findByTestId('compare-stale')
    await fireEvent.press(screen.getByTestId('compare-fresh'))
    await screen.findByTestId('scenario-panel')
    await fireEvent.press(screen.getByTestId('scenario-drop-30'))
    expect(selected(screen.getByTestId('scenario-drop-30'))).toBe(true)
    expect(a.getComparison).toHaveBeenCalledTimes(2)
  })

  it('hides the decision and scenarios once terms expire, and offers fresh terms', async () => {
    const screen = await open(adapter(live({ expiresInMs: -1 })))
    await screen.findByTestId('compare-stale')
    expect(screen.getByTestId('compare-stale')).toHaveTextContent(/These terms have expired/)
    expect(screen.queryByTestId('compare-decision')).toBeNull()
    expect(screen.queryByTestId('scenario-panel')).toBeNull()
  })

  it('invalidates the live decision after the app was backgrounded and resumed', async () => {
    const handlers: ((s: string) => void)[] = []
    const spy = vi.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, h: (s: string) => void) => {
      handlers.push(h)
      return { remove: () => undefined }
    }) as never)
    const a = adapter(live(), live({ marketAt: new Date(Date.now() - 2_000).toISOString() }))
    const screen = await open(a)
    await screen.findByTestId('scenario-panel')
    await fireEvent.press(screen.getByTestId('scenario-drop-20'))
    await act(async () => handlers.forEach((h) => h('background')))
    await act(async () => handlers.forEach((h) => h('active')))
    await screen.findByTestId('compare-stale')
    expect(screen.getByTestId('compare-stale')).toHaveTextContent(/Prices may have moved/)
    expect(screen.queryByTestId('scenario-panel')).toBeNull()
    await fireEvent.press(screen.getByTestId('compare-fresh'))
    await screen.findByTestId('scenario-panel')
    expect(selected(screen.getByTestId('scenario-drop-0'))).toBe(true)
    expect(a.getComparison).toHaveBeenCalledTimes(2)
    spy.mockRestore()
  })

  it.each([
    ['failed market fetch', new QuoteError('unavailable', 'The price service is unavailable.')],
    ['malformed comparison', new QuoteError('invalid', 'The comparison is incomplete or inconsistent (mode).')],
  ])('%s leaves a calm error and a retry, with no decision', async (_, error) => {
    const a = adapter(error, live())
    const screen = await open(a)
    await screen.findByTestId('compare-error')
    expect(screen.queryByTestId('compare-decision')).toBeNull()
    await fireEvent.press(screen.getByTestId('compare-retry'))
    await screen.findByTestId('compare-decision')
  })

  it('labels the replay decision as illustrative', async () => {
    const screen = await open(adapter(REPLAY))
    await screen.findByTestId('compare-decision')
    expect(screen.getByTestId('compare-decision')).toHaveTextContent(/^In this replay: Both terms qualify/)
    await waitFor(() => expect(screen.getByTestId('compare-replay')).toBeTruthy())
  })
})
