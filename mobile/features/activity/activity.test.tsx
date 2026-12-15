// MOCKS: expo-router navigation, useSeekerWallet and AsyncStorage (in-memory preset). The desk loans come from an
// in-memory reader that claims to be the chain reader, so the ledger can be filled with test records without devnet.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent } from '@testing-library/react-native'
import { useState } from 'react'
import { Pressable, Text } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ActivityScreen from '@/app/(tabs)/activity'
import DeskScreen from '@/app/(tabs)/index'
import examples from '@/config/receipt-examples.json'
import { fixtureLoan } from '@/features/loan/fixture-loan-reader'
import type { Loan, LoanReader, LoanRecord } from '@/features/loan/loan'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { savePass } from '@/features/pass/saved-passes'
import { FlowScope, FlowSessionProvider, useReportStage } from '@/features/session/flow-sessions'
import { createSeekerWalletMock, renderWithProviders } from '@/test/test-utils'
import { ActivityRow } from './activity-row'
import { availableFilters, buildActivity, loanItem } from './activity'

const push = vi.hoisted(() => vi.fn())
vi.mock('expo-router', () => ({
  router: { push, navigate: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false },
}))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => createSeekerWalletMock({ account: null }),
}))
vi.mock('@/features/wallet/use-wallet-availability', () => ({
  walletAvailabilityKey: ['wallet-availability'],
  useWalletAvailability: () => 'other',
}))

const NOW = Date.parse('2026-12-15T10:00:00Z')
const id = (n: number) => n.toString(16).padStart(64, 'a')
const chain = (n: number, overrides: Partial<Loan> = {}, source: LoanRecord['source'] = 'chain'): LoanRecord => ({
  loan: fixtureLoan(NOW, { loanId: id(n), ...overrides }),
  source,
  testAsset: 'DEMO_SKR',
})

const active = chain(1)
const offered = chain(2, { status: 'OFFERED', fundedAt: null, dueAt: null })
const overdue = chain(3, { dueAt: new Date(NOW - 60_000).toISOString() })
const practiceOnly = chain(4, {}, 'fixture')

function chainReader(loans: LoanRecord[]): LoanReader {
  return {
    kind: 'chain',
    getActiveLoan: async () => null,
    getBorrowerLoan: async () => null,
    listDeskLoans: async () => loans,
  }
}

beforeEach(async () => {
  push.mockClear()
  await AsyncStorage.clear()
})

describe('buildActivity', () => {
  it('lists only real records, one row per loan, most urgent first', () => {
    const items = buildActivity(
      {
        loans: [active, offered, overdue, practiceOnly],
        pending: [
          {
            loanId: id(1),
            deskId: 'desk1',
            assetId: 'PB-07',
            signature: null,
            submittedAt: new Date(NOW).toISOString(),
          },
        ],
        saved: [{ code: examples.prior, savedAt: new Date(NOW).toISOString() }],
      },
      NOW,
      undefined,
    )

    // The practice fixture never appears; the pending return replaces its loan's row.
    expect(items.map((i) => [i.loanId.slice(-4), i.filter, i.status])).toEqual([
      [id(1).slice(-4), 'unconfirmed', 'Refund unconfirmed'],
      [id(3).slice(-4), 'awaiting', 'Overdue · in review'],
      [id(2).slice(-4), 'offered', 'Offered · not funded'],
      [examples.prior.slice(-4), 'saved', 'Saved receipt'],
    ])
    expect(items[0].amount).toBe('5,000')
    expect(availableFilters(items).map((f) => f.label)).toEqual([
      'Unconfirmed',
      'Awaiting return',
      'Offered',
      'Saved receipts',
    ])
  })

  it('leaves an amount unknown when no record gives it', () => {
    const [item] = buildActivity(
      {
        loans: [],
        pending: [{ loanId: id(9), deskId: 'desk1', assetId: 'PB-07', signature: 'sig', submittedAt: '' }],
        saved: [],
      },
      NOW,
      undefined,
    )
    expect(item.amount).toBeNull()
    expect(item.token).toBeNull()
  })
})

describe('Activity screen', () => {
  it('shows filters derived from the states present and narrows the list', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={chainReader([active, offered, overdue])}>
        <ActivityScreen />
      </LoanReaderProvider>,
    )

    await screen.findByTestId('activity-list')
    expect(screen.getByTestId('filter-all')).toBeTruthy()
    expect(screen.getByTestId('filter-awaiting-return')).toBeTruthy()
    expect(screen.getByTestId('filter-offered')).toBeTruthy()
    expect(screen.queryByTestId('filter-unconfirmed')).toBeNull()
    expect(screen.queryByTestId('activity-loans-unavailable')).toBeNull()

    await fireEvent.press(screen.getByTestId('filter-offered'))
    expect(screen.getByTestId(`activity-loan:${id(2)}`)).toBeTruthy()
    expect(screen.queryByTestId(`activity-loan:${id(1)}`)).toBeNull()

    await fireEvent.press(screen.getByTestId(`activity-loan:${id(2)}`))
    expect(push).toHaveBeenCalledWith({
      pathname: '/pass',
      params: { code: `rd:receipt:v1:desk1:PB-07:${id(2)}` },
    })
  })

  it('keeps saved receipts readable when the desk’s loans cannot be read', async () => {
    await savePass(examples.prior)
    const failing: LoanReader = { ...chainReader([]), listDeskLoans: async () => Promise.reject(new Error('RPC down')) }
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={failing}>
        <ActivityScreen />
      </LoanReaderProvider>,
    )

    expect(await screen.findByTestId('activity-loans-error')).toHaveTextContent(/RPC down/)
    expect(await screen.findByTestId(`activity-saved:${examples.prior.split(':').pop()}`)).toBeTruthy()
  })
})

describe('ActivityRow', () => {
  it('keeps a long token amount whole and exact', async () => {
    const item = loanItem(chain(5, { principalRaw: '123456789012345678901234' }), NOW, undefined)
    expect(item.amount).toBe('123,456,789,012,345,678.901234')
    const screen = await renderWithProviders(<ActivityRow item={item} />)

    const row = screen.getByTestId(`activity-loan:${id(5)}`)
    expect(row).toHaveTextContent(/123,456,789,012,345,678\.901234/)
    expect(row.props.accessibilityLabel).toMatch(/123,456,789,012,345,678\.901234 DEMO_SKR/)
  })
})

describe('in-progress flows', () => {
  function Borrowing() {
    const [open, setOpen] = useState(true)
    return (
      <>
        <Pressable testID="close-flow" onPress={() => setOpen(false)}>
          <Text>close</Text>
        </Pressable>
        {open ? (
          <FlowScope flow="return" item="PB-07">
            <Stage />
          </FlowScope>
        ) : null}
      </>
    )
  }
  function Stage() {
    useReportStage('Confirm the refund')
    return null
  }

  it('lets Desk resume a flow left in another tab, and forgets it once the flow ends', async () => {
    const screen = await renderWithProviders(
      <FlowSessionProvider>
        <LoanReaderProvider reader={chainReader([])}>
          <Borrowing />
          <DeskScreen />
        </LoanReaderProvider>
      </FlowSessionProvider>,
    )

    const resume = await screen.findByTestId('resume-return')
    expect(resume).toHaveTextContent(/Return · PB-07/)
    expect(resume).toHaveTextContent(/Confirm the refund/)
    await fireEvent.press(resume)
    expect(push).toHaveBeenCalledWith('/return')

    await fireEvent.press(screen.getByTestId('close-flow'))
    expect(screen.queryByTestId('resume-return')).toBeNull()
  })
})
