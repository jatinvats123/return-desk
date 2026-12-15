// MOCKS: expo-router navigation, useSeekerWallet and AsyncStorage (in-memory preset). Proves the Desk, Practice and
// Activity tabs' content and routing targets only.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ActivityScreen from '@/app/(tabs)/activity'
import DeskScreen from '@/app/(tabs)/index'
import PracticeScreen from '@/app/(tabs)/practice'
import examples from '@/config/receipt-examples.json'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { savePass } from '@/features/pass/saved-passes'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'

const push = vi.hoisted(() => vi.fn())
const navigate = vi.hoisted(() => vi.fn())
vi.mock('expo-router', () => ({
  router: { push, navigate, back: vi.fn(), replace: vi.fn(), canGoBack: () => false },
}))
const connected = vi.hoisted(() => ({ value: false }))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => createSeekerWalletMock(connected.value ? {} : { account: null }),
}))
vi.mock('@/features/wallet/use-wallet-availability', () => ({
  walletAvailabilityKey: ['wallet-availability'],
  useWalletAvailability: () => 'other',
}))

const shortId = (code: string) => code.split(':').pop()!

beforeEach(async () => {
  push.mockClear()
  navigate.mockClear()
  connected.value = false
  await AsyncStorage.clear()
})

describe('Desk', () => {
  it('leads with Start checkout, keeps Scan checkout and Return reachable, and routes each to its own flow', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <DeskScreen />
      </LoanReaderProvider>,
    )

    expect(screen.getByTestId('action-checkout')).toHaveTextContent(/Start checkout/)
    await fireEvent.press(screen.getByTestId('action-checkout'))
    await fireEvent.press(screen.getByTestId('action-borrow'))
    await fireEvent.press(screen.getByTestId('action-return'))

    expect(push.mock.calls).toEqual([['/checkout'], ['/borrow'], ['/return']])
  })

  it('stays quiet on a fresh install: no invented activity, a Connect chip, and Devnet visible', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <DeskScreen />
      </LoanReaderProvider>,
    )

    expect(await screen.findByTestId('desk-empty')).toBeTruthy()
    expect(screen.queryByTestId('desk-activity')).toBeNull()
    expect(screen.getByTestId('wallet-chip')).toHaveTextContent(/Connect/)
    expect(screen.getByTestId('practice-status')).toHaveTextContent(/Devnet · test tokens/)
  })

  it('shows a saved receipt as the latest activity and opens it on its own receipt screen', async () => {
    await savePass(examples.prior)
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <DeskScreen />
      </LoanReaderProvider>,
    )

    const row = await screen.findByTestId(`activity-saved:${shortId(examples.prior)}`)
    expect(row).toHaveTextContent(/PB-07/)
    expect(row).toHaveTextContent(/Saved receipt/)
    await fireEvent.press(row)
    expect(push).toHaveBeenCalledWith({ pathname: '/pass', params: { code: examples.prior } })
  })
})

describe('Practice', () => {
  it('puts the published PB-07 refund one tap from the Practice tab', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <PracticeScreen />
      </LoanReaderProvider>,
    )

    await fireEvent.press(screen.getByTestId('practice-verify-refund'))
    expect(push).toHaveBeenLastCalledWith('/receipt')
  })

  it('keeps the challenge, scan and sample checks, none needing a wallet', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <PracticeScreen />
      </LoanReaderProvider>,
    )

    await fireEvent.press(screen.getByTestId('return-challenge'))
    expect(push).toHaveBeenLastCalledWith('/check?start=challenge')
    await fireEvent.press(screen.getByTestId('check-scan'))
    expect(push).toHaveBeenLastCalledWith('/check?start=scan')
    await fireEvent.press(screen.getByTestId('check-sample'))
    expect(push).toHaveBeenLastCalledWith('/check?start=sample')
  })

  it('states the round trip’s real availability and one next action', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <PracticeScreen />
      </LoanReaderProvider>,
    )

    const status = screen.getByTestId('round-status')
    const next =
      screen.queryByTestId('round-unavailable') ??
      screen.queryByTestId('round-connect') ??
      screen.queryByTestId('round-start')
    expect(next).toBeTruthy()
    if (screen.queryByTestId('round-unavailable')) expect(status).toHaveTextContent(/Unavailable in this build/)
    else expect(status).toHaveTextContent(/Needs a devnet wallet/)
    expect(screen.getByText(/not real SKR or USDC/)).toBeTruthy()
  })
})

describe('Activity', () => {
  it('shows an honest empty state with a way to the published proof', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <ActivityScreen />
      </LoanReaderProvider>,
    )

    expect(await screen.findByTestId('activity-empty')).toHaveTextContent(/No activity yet/)
    expect(screen.queryByTestId('filter-all')).toBeNull()
    await fireEvent.press(screen.getByTestId('activity-see-proof'))
    expect(push).toHaveBeenCalledWith('/receipt')
  })

  it('lists saved receipts with item, amount and status, and opens each receipt', async () => {
    await savePass(examples.prior)
    await savePass(examples.second)
    const screen = await renderWithProviders(
      <LoanReaderProvider>
        <ActivityScreen />
      </LoanReaderProvider>,
    )

    const list = await screen.findByTestId('activity-list')
    expect(list).toHaveTextContent(/PB-07/)
    // Only one state is present, so there is nothing to filter by.
    expect(screen.queryByTestId('filter-all')).toBeNull()
    await fireEvent.press(screen.getByTestId(`activity-saved:${shortId(examples.second)}`))
    expect(push).toHaveBeenCalledWith({ pathname: '/pass', params: { code: examples.second } })
  })
})
