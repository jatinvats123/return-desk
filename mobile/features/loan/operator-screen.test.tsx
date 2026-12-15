// MOCKS: expo-router and the fixture loan reader. Proves the operator list's grouping and order only.
import { describe, expect, it, vi } from 'vitest'
import OperatorScreen from '@/app/operator'
import { renderWithProviders } from '@/test/test-utils'
import { createFixtureLoanReader, fixtureLoan } from './fixture-loan-reader'
import { sortForOperator } from './loan'
import { LoanReaderProvider } from './use-loan'

vi.mock('expo-router', () => ({ router: { push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => false } }))

const now = Date.now()
const hours = (h: number) => new Date(now + h * 3_600_000).toISOString()
const LOANS = [
  fixtureLoan(now, { loanId: 'L-returned', assetId: 'PB-01', status: 'RETURNED', returnedAt: hours(-1) }),
  fixtureLoan(now, { loanId: 'L-later', assetId: 'PB-02', dueAt: hours(3) }),
  fixtureLoan(now, { loanId: 'L-overdue', assetId: 'PB-03', dueAt: hours(-2) }),
  fixtureLoan(now, { loanId: 'L-soon', assetId: 'PB-04', dueAt: hours(1) }),
]

describe('operator list', () => {
  it('orders overdue, then soonest due, then settled loans', () => {
    const order = sortForOperator(
      LOANS.map((loan) => ({ loan, source: 'fixture' as const, testAsset: 'DEMO_SKR' })),
      now,
    ).map((r) => r.loan.loanId)
    expect(order).toEqual(['L-overdue', 'L-soon', 'L-later', 'L-returned'])
  })

  it('shows issued and unresolved counts with practice labels', async () => {
    const screen = await renderWithProviders(
      <LoanReaderProvider reader={createFixtureLoanReader({ delayMs: 0, loans: LOANS })}>
        <OperatorScreen />
      </LoanReaderProvider>,
    )
    expect(await screen.findByTestId('operator-unresolved-count')).toHaveTextContent('Unresolved · 3')
    expect(screen.getByTestId('operator-issued-count')).toHaveTextContent('Issued · 4')
    expect(screen.getAllByTestId('loan-fixture-label')).toHaveLength(4)
    expect(screen.getByText('Overdue · in review')).toBeTruthy()
    expect(screen.getByText('Returned')).toBeTruthy()
    expect(screen.getAllByText('Hall A • Help desk')).toHaveLength(4)
  })
})
