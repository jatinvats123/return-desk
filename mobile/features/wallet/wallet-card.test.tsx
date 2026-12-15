// MOCKS: useSeekerWallet is replaced with createSeekerWalletMock and wallet availability is pinned. These tests prove
// the wallet card's UI states only; no wallet app or device is involved.
import { fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WalletCard } from '@/features/wallet/wallet-card'
import { createSeekerWalletMock, renderWithProviders, seekerError, TEST_ADDRESS } from '@/test/test-utils'

const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
const availability = vi.hoisted(() => ({ current: 'other' as 'certified' | 'other' | 'none' | 'unknown' }))

vi.mock('@/components/seeker-wallet-provider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/seeker-wallet-provider')>()),
  useSeekerWallet: () => wallet.current,
}))
vi.mock('@/features/wallet/use-wallet-availability', () => ({
  walletAvailabilityKey: ['wallet-availability'],
  useWalletAvailability: () => availability.current,
}))

describe('WalletCard', () => {
  beforeEach(() => {
    availability.current = 'other'
    wallet.current = createSeekerWalletMock({ account: null })
  })

  it('shows a checking state until the saved authorization has been read', async () => {
    wallet.current = createSeekerWalletMock({ account: null, configured: false })
    const screen = await renderWithProviders(<WalletCard />)

    expect(screen.getByText(/Checking for a saved wallet/)).toBeTruthy()
    expect(screen.queryByTestId('wallet-connect')).toBeNull()
  })

  it('connects through the wallet', async () => {
    const screen = await renderWithProviders(<WalletCard />)

    await fireEvent.press(screen.getByTestId('wallet-connect'))

    expect(wallet.current!.connect).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('wallet-outcome')).toBeNull()
  })

  it('treats a cancelled connection as neutral and stays disconnected', async () => {
    wallet.current!.connect.mockRejectedValueOnce(seekerError('cancelled'))
    const screen = await renderWithProviders(<WalletCard />)

    await fireEvent.press(screen.getByTestId('wallet-connect'))

    expect(await screen.findByText(/Wallet request cancelled\. Nothing was shared or signed\./)).toBeTruthy()
    expect(screen.getByText('Not connected')).toBeTruthy()
    // The action stays available so the user can try again.
    expect(screen.getByTestId('wallet-connect')).toBeTruthy()
  })

  it('reports a declined authorization without implying anything was signed', async () => {
    wallet.current!.connect.mockRejectedValueOnce(seekerError('authorization-declined'))
    const screen = await renderWithProviders(<WalletCard />)

    await fireEvent.press(screen.getByTestId('wallet-connect'))

    expect(await screen.findByText(/You declined in your wallet/)).toBeTruthy()
  })

  it('switches to the wallet install path when no wallet is found', async () => {
    wallet.current!.connect.mockRejectedValueOnce(seekerError('no-wallet-found'))
    const screen = await renderWithProviders(<WalletCard />)

    await fireEvent.press(screen.getByTestId('wallet-connect'))

    expect(await screen.findByText(/No Solana wallet app was found/)).toBeTruthy()
  })

  it('offers the Seeker button when a certified wallet is present', async () => {
    availability.current = 'certified'
    const screen = await renderWithProviders(<WalletCard />)

    expect(screen.getByTestId('wallet-connect-seeker')).toBeTruthy()
    expect(screen.queryByTestId('wallet-connect')).toBeNull()
  })

  it('ignores presses while another wallet request is open', async () => {
    wallet.current = createSeekerWalletMock({ account: null, busy: true })
    const screen = await renderWithProviders(<WalletCard />)

    await fireEvent.press(screen.getByTestId('wallet-connect'))

    expect(wallet.current.connect).not.toHaveBeenCalled()
  })

  describe('when connected', () => {
    beforeEach(() => {
      wallet.current = createSeekerWalletMock()
    })

    it('shows the label, a shortened address and the cluster', async () => {
      const screen = await renderWithProviders(<WalletCard />)

      expect(screen.getByText('Test Wallet')).toBeTruthy()
      expect(screen.getByText(`${TEST_ADDRESS.slice(0, 6)}…${TEST_ADDRESS.slice(-6)}`)).toBeTruthy()
      expect(screen.getByText(/Connected · devnet/)).toBeTruthy()
    })

    it('disconnects', async () => {
      const screen = await renderWithProviders(<WalletCard />)

      await fireEvent.press(screen.getByTestId('wallet-disconnect'))

      await waitFor(() => expect(wallet.current!.disconnect).toHaveBeenCalledOnce())
      expect(screen.queryByTestId('wallet-outcome')).toBeNull()
    })

    it('reports a failed disconnect', async () => {
      wallet.current!.disconnect.mockRejectedValueOnce(new Error('boom'))
      const screen = await renderWithProviders(<WalletCard />)

      await fireEvent.press(screen.getByTestId('wallet-disconnect'))

      expect(await screen.findByText(/Something went wrong with the wallet/)).toBeTruthy()
    })
  })
})
