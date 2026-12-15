// MOCKS: expo-camera, expo-router, useSeekerWallet and the fixture loan reader. Proves the desk intake and active loan
// views render fixture state with practice labels; nothing here reads chain state.
import { act } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeskScreen from '@/app/(tabs)/return'
import LoanScreen from '@/app/loan'
import { camera } from '@/test/camera-mock'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { createFixtureLoanReader, FIXTURE_BORROWER, fixtureLoan } from './fixture-loan-reader'
import { LoanReaderProvider } from './use-loan'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false } }))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

describe('desk intake', () => {
  beforeEach(() => {
    camera.reset()
    wallet.current = createSeekerWalletMock()
  })

  it('shows the active fixture loan for a scanned unit, labelled as practice', async () => {
    const reader = createFixtureLoanReader({ delayMs: 0 })
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={reader}>
        <DeskScreen />
      </LoanReaderProvider>,
    )
    await act(() => camera.scan('rd:v1:desk1:PB-07'))

    expect(await screen.findByTestId('loan-fixture-label')).toHaveTextContent(/PRACTICE FIXTURE/)
    expect(screen.getAllByText('5,000 DEMO_SKR').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Hall A • Help desk').length).toBeGreaterThan(0)
    expect(screen.getByTestId('loan-countdown')).toHaveTextContent(/Due back in\s*[23]h \d{2}m/)
  })

  it('reports no active loan for another unit', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={createFixtureLoanReader({ delayMs: 0 })}>
        <DeskScreen />
      </LoanReaderProvider>,
    )
    await act(() => camera.scan('rd:v1:desk1:PB-01'))
    expect(await screen.findByTestId('loan-none')).toHaveTextContent(/PB-01 has no active loan/)
  })

  it('flags an overdue loan as in review without forfeiting it', async () => {
    const now = Date.now()
    const overdue = fixtureLoan(now, { dueAt: new Date(now - 60_000).toISOString() })
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={createFixtureLoanReader({ delayMs: 0, loans: [overdue] })}>
        <DeskScreen />
      </LoanReaderProvider>,
    )
    await act(() => camera.scan('rd:v1:desk1:PB-07'))
    expect(await screen.findByText('Overdue · in review')).toBeTruthy()
    expect(screen.getByText(/never passes to an operator/)).toBeTruthy()
  })
})

describe('borrower loan view', () => {
  it('shows the countdown and return point for the connected borrower', async () => {
    wallet.current = createSeekerWalletMock({ account: { address: FIXTURE_BORROWER as never, label: 'Practice' } })
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={createFixtureLoanReader({ delayMs: 0 })}>
        <LoanScreen />
      </LoanReaderProvider>,
    )
    expect(await screen.findByTestId('loan-countdown')).toHaveTextContent(/Due back in/)
    expect(screen.getByText('Hall A • Help desk')).toBeTruthy()
  })

  it('shows nothing for a wallet without a loan', async () => {
    wallet.current = createSeekerWalletMock()
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={createFixtureLoanReader({ delayMs: 0 })}>
        <LoanScreen />
      </LoanReaderProvider>,
    )
    expect(await screen.findByTestId('loan-none')).toBeTruthy()
  })
})
