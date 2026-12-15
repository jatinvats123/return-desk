// MOCKS: useSeekerWallet, expo-camera, expo-router and the fixture return program. Proves the desk explains its staff
// boundary to visitors, and that a visitor still cannot act.
import { act, fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeskScreen from '@/app/(tabs)/return'
import { FIXTURE_WORKER, createFixtureLoanReader, fixtureLoan } from '@/features/loan/fixture-loan-reader'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { camera } from '@/test/camera-mock'
import { createFixtureReturnProgram } from '@/test/fixture-return-program'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { testWallet } from '@/test/test-wallet'
import { ReturnProgramProvider } from './use-return-program'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false } }))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

async function renderDesk() {
  const loan = fixtureLoan(Date.now())
  const fixture = createFixtureReturnProgram({ loans: [loan], workers: [FIXTURE_WORKER] })
  const screen = await renderWithProviders(
    <LoanReaderProvider reader={createFixtureLoanReader({ loans: [loan] })}>
      <ReturnProgramProvider program={fixture.program}>
        <DeskScreen />
      </ReturnProgramProvider>
    </LoanReaderProvider>,
  )
  return { screen, fixture }
}

describe('desk staff boundary', () => {
  beforeEach(() => camera.reset())

  it('tells a visitor up front, and still blocks the return', async () => {
    wallet.current = createSeekerWalletMock({ account: { address: testWallet().address as never, label: 'Visitor' } })
    const { screen, fixture } = await renderDesk()
    expect(await screen.findByText(/Only the configured desk worker wallet/)).toBeTruthy()
    await act(() => camera.scan('rd:v1:desk1:PB-07'))
    await fireEvent.press(await screen.findByTestId('inspect-serial'))
    await fireEvent.press(screen.getByTestId('inspect-original'))
    await fireEvent.press(screen.getByTestId('inspect-done'))
    expect(await screen.findByTestId('staff-blocked')).toBeTruthy()
    expect(fixture.submitReturn).not.toHaveBeenCalled()
  })

  it('stays out of the way for the verified worker', async () => {
    wallet.current = createSeekerWalletMock({ account: { address: FIXTURE_WORKER as never, label: 'Desk worker' } })
    const { screen } = await renderDesk()
    await screen.findByTestId('manual-code')
    await waitFor(() => expect(screen.queryByTestId('staff-only')).toBeNull())
  })
})
