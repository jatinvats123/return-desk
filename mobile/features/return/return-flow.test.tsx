// MOCKS: expo-camera, expo-router, useSeekerWallet, AsyncStorage (vitest-native in-memory preset), the loan reader and
// the return program (test/fixture-return-program.ts). No wallet, chain or network. These tests prove the worker
// flow's states and guards, not settlement.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeskScreen from '@/app/(tabs)/return'
import {
  createFixtureLoanReader,
  FIXTURE_BORROWER,
  FIXTURE_WORKER,
  fixtureLoan,
} from '@/features/loan/fixture-loan-reader'
import { Loan, LoanReader } from '@/features/loan/loan'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { camera } from '@/test/camera-mock'
import { createFixtureReturnProgram } from '@/test/fixture-return-program'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { loadPendingReturns, PENDING_RETURNS_KEY } from './pending-returns'
import { ReturnError, ReturnProgram } from './return-program'
import { ReturnProgramProvider } from './use-return-program'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())
vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false } }))
const wallet = vi.hoisted(() => ({ current: null as ReturnType<typeof createSeekerWalletMock> | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => wallet.current }))

const WORKER = { address: FIXTURE_WORKER as never, label: 'Desk worker' }

/** A reader backed by the fixture program's state, so reads reflect what the program did. */
function readerFor(state: Map<string, Loan>): LoanReader {
  const rec = (loan: Loan | undefined) =>
    loan ? { loan: { ...loan }, source: 'fixture' as const, testAsset: 'DEMO_SKR' } : null
  return {
    kind: 'fixture',
    getActiveLoan: async ({ deskId, assetId }) =>
      rec([...state.values()].find((l) => l.status === 'ACTIVE' && l.deskId === deskId && l.assetId === assetId)),
    getBorrowerLoan: async (borrower) =>
      rec([...state.values()].find((l) => l.status === 'ACTIVE' && l.borrower === borrower)),
    listDeskLoans: async (deskId) => [...state.values()].filter((l) => l.deskId === deskId).map((l) => rec(l)!),
  }
}

async function renderDesk(program: ReturnProgram | null, reader: LoanReader) {
  return renderWithProviders(
    <LoanReaderProvider reader={reader}>
      <ReturnProgramProvider program={program}>
        <DeskScreen />
      </ReturnProgramProvider>
    </LoanReaderProvider>,
  )
}

async function toConfirm(screen: Awaited<ReturnType<typeof renderDesk>>) {
  await act(() => camera.scan('rd:v1:desk1:PB-07'))
  await fireEvent.press(await screen.findByTestId('inspect-serial'))
  await fireEvent.press(screen.getByTestId('inspect-original'))
  await fireEvent.press(screen.getByTestId('inspect-done'))
  return screen.findByTestId('confirm-return')
}

describe('worker return flow', () => {
  let fixture: ReturnType<typeof createFixtureReturnProgram>
  beforeEach(async () => {
    camera.reset()
    await AsyncStorage.clear()
    wallet.current = createSeekerWalletMock({ account: WORKER })
    fixture = createFixtureReturnProgram({ loans: [fixtureLoan(Date.now())], workers: [FIXTURE_WORKER] })
  })

  it('shows refund units and the original borrower before signing, then Refunded once state reads RETURNED', async () => {
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await act(() => camera.scan('rd:v1:desk1:PB-07'))
    expect(await screen.findByTestId('refund-units')).toHaveTextContent('5,000 DEMO_SKR')
    expect(screen.getByTestId('refund-destination')).toHaveTextContent(
      `${FIXTURE_BORROWER.slice(0, 6)}…${FIXTURE_BORROWER.slice(-6)}`,
      { exact: false },
    )
    expect(screen.queryByTestId('confirm-return')).toBeNull()

    await fireEvent.press(screen.getByTestId('inspect-serial'))
    expect(screen.getByTestId('inspect-done')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('inspect-original'))
    await fireEvent.press(screen.getByTestId('inspect-done'))
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    expect(fixture.submitReturn).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByTestId('confirm-return'))
    expect(await screen.findByTestId('return-refunded')).toHaveTextContent(
      /5,000 DEMO_SKR went back to the original borrower/,
    )
    expect(fixture.submitReturn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ loanId: 'practice-0001', deskId: 'desk1', assetId: 'PB-07', worker: FIXTURE_WORKER }),
    )
    expect(await loadPendingReturns()).toEqual([])
  })

  it('never shows Refunded from a submission signature alone', async () => {
    fixture.submitReturn.mockResolvedValueOnce({ signature: 'SigThatNeverLanded' })
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('confirm-return'))

    expect(await screen.findByText(/Sent, but not confirmed onchain yet/)).toBeTruthy()
    expect(screen.queryByTestId('return-refunded')).toBeNull()
    expect(screen.queryByTestId('retry-return')).toBeNull()
    expect(await loadPendingReturns()).toMatchObject([{ loanId: 'practice-0001', signature: 'SigThatNeverLanded' }])
  })

  it('returns to Confirm when the worker declines in the wallet', async () => {
    fixture.submitReturn.mockRejectedValueOnce(Object.assign(new Error('declined'), { code: 'request-declined' }))
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('confirm-return'))

    expect(await screen.findByTestId('return-notice')).toHaveTextContent(/declined in the wallet\. Nothing was signed/)
    expect(fixture.state.get('practice-0001')!.status).toBe('ACTIVE')
    expect(await loadPendingReturns()).toEqual([])
  })

  it('reports Already returned when another worker settled it first', async () => {
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    // Between our re-check and the send, someone else returns it: the program rejects ours.
    fixture.submitReturn.mockImplementationOnce(async () => {
      fixture.returnedElsewhere('practice-0001')
      throw new ReturnError('rejected', 'Loan is not active.')
    })
    await fireEvent.press(screen.getByTestId('confirm-return'))
    expect(await screen.findByTestId('return-already')).toHaveTextContent(/Nothing further happened/)
    expect(screen.queryByTestId('return-refunded')).toBeNull()
  })

  it('keeps a timed-out return pending, persisted and unsent until a fresh read', async () => {
    fixture.submitReturn.mockRejectedValueOnce(new ReturnError('timeout', 'Wallet timed out.'))
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('confirm-return'))

    expect(await screen.findByText(/may or may not have gone through/)).toBeTruthy()
    expect(await loadPendingReturns()).toMatchObject([{ loanId: 'practice-0001', signature: null }])
    // No automatic resend, and no retry before the state has been read.
    expect(screen.queryByTestId('retry-return')).toBeNull()
    expect(fixture.submitReturn).toHaveBeenCalledOnce()

    // ACTIVE alone cannot resolve a delayed transaction.
    await fireEvent.press(screen.getByTestId('check-status'))
    expect(await screen.findByText(/outcome is still unconfirmed/)).toBeTruthy()
    expect(screen.queryByTestId('retry-return')).toBeNull()
    // The transaction subsequently expires and a new finalized read shows the loan is active.
    fixture.canRetryAttempt.mockResolvedValueOnce(true)
    await fireEvent.press(screen.getByTestId('check-status'))
    await fireEvent.press(await screen.findByTestId('retry-return'))
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    expect(await loadPendingReturns()).toMatchObject([{ loanId: 'practice-0001', signature: null }])
    await fireEvent.press(screen.getByTestId('confirm-return'))
    expect(await screen.findByTestId('return-refunded')).toBeTruthy()
    expect(fixture.submitReturn).toHaveBeenCalledTimes(2)
  })

  it('settles a timed-out return that landed, without resending', async () => {
    fixture.submitReturn.mockImplementationOnce(async ({ loanId }) => {
      fixture.settleSilently(loanId)
      throw new ReturnError('network', 'Connection lost.')
    })
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('confirm-return'))
    await fireEvent.press(await screen.findByTestId('check-status'))

    expect(await screen.findByTestId('return-refunded')).toBeTruthy()
    expect(fixture.submitReturn).toHaveBeenCalledOnce()
    expect(await loadPendingReturns()).toEqual([])
  })

  it('accepts a double tap on Confirm only once', async () => {
    let release!: () => void
    fixture.submitReturn.mockImplementationOnce(
      ({ loanId }) =>
        new Promise((resolve) => {
          release = () => resolve({ signature: `sig-${loanId}` })
        }),
    )
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    const button = screen.getByTestId('confirm-return')
    await act(async () => {
      fireEvent.press(button)
      fireEvent.press(button)
      fireEvent.press(button)
    })
    await waitFor(() => expect(fixture.submitReturn).toHaveBeenCalledOnce())
    fixture.settleSilently('practice-0001')
    await act(async () => release())
    expect(await screen.findByTestId('return-refunded')).toBeTruthy()
    expect(fixture.submitReturn).toHaveBeenCalledOnce()
  })

  it('stops when the current loan is no longer the one shown', async () => {
    const shown = fixtureLoan(Date.now())
    let reads = 0
    const reader: LoanReader = {
      ...readerFor(fixture.state),
      getActiveLoan: async () => {
        reads += 1
        // First read is what the worker inspects; at confirm time a different loan is bound to the unit.
        const loan =
          reads === 1
            ? shown
            : { ...shown, loanId: 'practice-0002', borrower: 'SomeoneElse1111111111111111111111111111111' }
        return { loan, source: 'fixture', testAsset: 'DEMO_SKR' }
      },
    }
    const screen = await renderDesk(fixture.program, reader)
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('confirm-return'))

    expect(await screen.findByTestId('return-error')).toHaveTextContent(/not the one shown\. Nothing was signed/)
    expect(fixture.submitReturn).not.toHaveBeenCalled()
  })

  it('refuses an unverified wallet', async () => {
    wallet.current = createSeekerWalletMock()
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    expect(await screen.findByText(/not an authorised worker for this desk/)).toBeTruthy()
    expect(screen.getByTestId('confirm-return')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('confirm-return'))
    expect(fixture.submitReturn).not.toHaveBeenCalled()
  })

  it('cannot settle anything without a connected program', async () => {
    const screen = await renderDesk(null, createFixtureLoanReader({ delayMs: 0 }))
    await toConfirm(screen)
    expect(screen.getByTestId('staff-blocked')).toHaveTextContent(/not connected in this build/)
    expect(screen.getByTestId('confirm-return')).toBeDisabled()
  })

  it('restores pending returns after a restart and settles them from a fresh read', async () => {
    await AsyncStorage.setItem(
      PENDING_RETURNS_KEY,
      JSON.stringify([
        {
          loanId: 'practice-0001',
          deskId: 'desk1',
          assetId: 'PB-07',
          signature: null,
          submittedAt: '2026-12-14T09:00:00Z',
        },
      ]),
    )
    fixture.settleSilently('practice-0001')
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))

    expect(await screen.findByTestId('pending-practice-0001')).toHaveTextContent(/outcome unknown/)
    await fireEvent.press(screen.getByTestId('pending-check-practice-0001'))
    expect(await screen.findByText(/Refunded\. Confirmed returned/)).toBeTruthy()
    expect(fixture.submitReturn).not.toHaveBeenCalled()
    expect(await loadPendingReturns()).toEqual([])
  })

  it('will not send a second return while one from this phone is unresolved', async () => {
    await AsyncStorage.setItem(
      PENDING_RETURNS_KEY,
      JSON.stringify([
        {
          loanId: 'practice-0001',
          deskId: 'desk1',
          assetId: 'PB-07',
          signature: null,
          submittedAt: '2026-12-14T09:00:00Z',
        },
      ]),
    )
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await toConfirm(screen)
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('confirm-return'))

    expect(await screen.findByText(/already sent from this phone/)).toBeTruthy()
    expect(fixture.submitReturn).not.toHaveBeenCalled()
    // A finalized failure or expiry must be established before retrying by hand.
    fixture.canRetryAttempt.mockResolvedValueOnce(true)
    await fireEvent.press(screen.getByTestId('check-status'))
    await fireEvent.press(await screen.findByTestId('retry-return'))
    await waitFor(() => expect(screen.getByTestId('confirm-return')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('confirm-return'))
    expect(await screen.findByTestId('return-refunded')).toBeTruthy()
    expect(fixture.submitReturn).toHaveBeenCalledOnce()
  })

  it('keeps a restored entry when the loan is still active', async () => {
    await AsyncStorage.setItem(
      PENDING_RETURNS_KEY,
      JSON.stringify([
        {
          loanId: 'practice-0001',
          deskId: 'desk1',
          assetId: 'PB-07',
          signature: null,
          submittedAt: '2026-12-14T09:00:00Z',
        },
      ]),
    )
    const screen = await renderDesk(fixture.program, readerFor(fixture.state))
    await fireEvent.press(await screen.findByTestId('pending-check-practice-0001'))
    expect(await screen.findByText(/Still active onchain/)).toBeTruthy()
    expect(await loadPendingReturns()).toHaveLength(1)
  })
})
