// MOCKS: expo-router navigation, useSeekerWallet and AsyncStorage (in-memory preset). Proves the home screen's content
// and routing targets only.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import HomeScreen from '@/app/index'
import examples from '@/config/receipt-examples.json'
import { savePass } from '@/features/pass/saved-passes'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'

const push = vi.hoisted(() => vi.fn())
vi.mock('expo-router', () => ({ router: { push, back: vi.fn(), replace: vi.fn(), canGoBack: () => false } }))
const connected = vi.hoisted(() => ({ value: false }))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => createSeekerWalletMock(connected.value ? {} : { account: null }),
}))
vi.mock('@/features/wallet/use-wallet-availability', () => ({
  walletAvailabilityKey: ['wallet-availability'],
  useWalletAvailability: () => 'other',
}))

describe('HomeScreen', () => {
  beforeEach(async () => {
    push.mockClear()
    connected.value = false
    await AsyncStorage.clear()
  })

  it('shows saved passes only after the user saved one, and opens it by code', async () => {
    const empty = await renderWithProviders(<HomeScreen />)
    expect(empty.queryByTestId('saved-passes')).toBeNull()
    await savePass(examples.prior)
    const screen = await renderWithProviders(<HomeScreen />)
    await fireEvent.press(await screen.findByTestId(`saved-pass-${examples.prior.split(':').pop()!.slice(0, 8)}`))
    expect(push).toHaveBeenCalledWith({ pathname: '/pass', params: { code: examples.prior } })
  })

  it('guides a first-time visitor in three steps, without implying staff rights', async () => {
    const screen = await renderWithProviders(<HomeScreen />)

    expect(screen.getByTestId('first-run')).toHaveTextContent(/no tokens and no staff role/)
    expect(screen.getByTestId('first-run')).toHaveTextContent(/Type PB-07/)
    expect(screen.getByTestId('first-run')).toHaveTextContent(/not a payment/)
    expect(screen.getByTestId('action-return')).toHaveTextContent(/Desk staff only/)
  })

  it('hides the first-run guide once a wallet is connected', async () => {
    connected.value = true
    const screen = await renderWithProviders(<HomeScreen />)

    expect(screen.queryByTestId('first-run')).toBeNull()
  })

  it('leads with the challenge and keeps both receipt entrances, Borrow, and staff Return visible', async () => {
    const screen = await renderWithProviders(<HomeScreen />)
    const hero = screen.getByTestId('check-hero')
    expect(hero).toHaveTextContent(/Check a return/)
    expect(hero).toHaveTextContent(/no wallet needed/)
    await fireEvent.press(screen.getByTestId('return-challenge'))
    expect(push).toHaveBeenLastCalledWith('/check?start=challenge')
    await fireEvent.press(screen.getByTestId('check-scan'))
    expect(push).toHaveBeenLastCalledWith('/check?start=scan')
    await fireEvent.press(screen.getByTestId('check-sample'))
    expect(push).toHaveBeenLastCalledWith('/check?start=sample')
    expect(screen.getByTestId('check-sample')).toHaveTextContent('Try PB-07 without a QR')
    expect(screen.getByTestId('action-borrow')).toBeTruthy()
    expect(screen.getByTestId('action-return')).toBeTruthy()
  })

  it('opens the read-only return receipt for anyone', async () => {
    const screen = await renderWithProviders(<HomeScreen />)

    await fireEvent.press(screen.getByTestId('action-receipt'))
    expect(push).toHaveBeenCalledWith('/receipt')
  })

  it('always shows the network and practice status', async () => {
    const screen = await renderWithProviders(<HomeScreen />)

    expect(screen.getByText('Devnet')).toBeTruthy()
    expect(screen.getByText(/Practice · test tokens/)).toBeTruthy()
    expect(screen.getByText(/not real SKR or USDC/)).toBeTruthy()
  })

  it('offers borrowing and the staff desk as large actions', async () => {
    const screen = await renderWithProviders(<HomeScreen />)

    await fireEvent.press(screen.getByTestId('action-borrow'))
    await fireEvent.press(screen.getByTestId('action-return'))

    expect(push.mock.calls).toEqual([['/borrow'], ['/desk']])
  })

  it('shows the wallet state', async () => {
    const screen = await renderWithProviders(<HomeScreen />)

    expect(screen.getByText('Not connected')).toBeTruthy()
    expect(screen.getByTestId('wallet-connect')).toBeTruthy()
  })
})
