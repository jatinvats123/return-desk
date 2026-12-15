// MOCK: the receipt source (chain reads). No RPC. Proves the receipt only shows "verified" when every independent
// check passes, and degrades to a clearly labelled recorded receipt offline.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent } from '@testing-library/react-native'
import { describe, expect, it, vi } from 'vitest'
import recorded from '@/config/verified-return.json'
import { renderWithProviders } from '@/test/test-utils'
import {
  checkReceipt,
  explorerTx,
  parseRecordedReturn,
  RECORDED_RETURN,
  receiptReturnAccounts,
  ReceiptCheck,
  ReceiptSource,
  ReceiptTransaction,
} from './receipt'
import { ReceiptView } from './receipt-view'

const r = RECORDED_RETURN!
const PROGRAM = String(r.loan.programId)

function tx(overrides: Partial<ReceiptTransaction> = {}): ReceiptTransaction {
  const accounts = receiptReturnAccounts(r.loan)!
  const keys = [r.loan.worker, r.borrowerAta, r.vault, PROGRAM, ...accounts.filter((key) => ![r.loan.worker, r.borrowerAta, r.vault].includes(key))]
  const bal = (i: number, amount: string) => ({ accountIndex: i, mint: r.loan.mint, uiTokenAmount: { amount } })
  return {
    err: null,
    accountKeys: keys,
    signers: [r.loan.worker],
    instructions: [{ program: PROGRAM, accounts: receiptReturnAccounts(r.loan)!, data: Uint8Array.of(5) }],
    pre: [bal(1, '5000000000'), bal(2, '5000000000')],
    post: [bal(1, '10000000000'), bal(2, '0')],
    ...overrides,
  }
}

function source(over: Partial<ReceiptSource> = {}): ReceiptSource {
  return {
    getLoan: vi.fn(async () => ({ ...r.loan })),
    verifySettled: vi.fn(async () => ({ ok: true, detail: 'RETURNED, pointer cleared and vault empty.' })),
    getTransaction: vi.fn(async () => tx()),
    ...over,
  }
}

describe('recorded return', () => {
  it('is the verified F1 return, copied unchanged from integration/', () => {
    const original = JSON.parse(
      readFileSync(join(__dirname, '..', '..', '..', 'integration', 'verified-return.json'), 'utf8'),
    )
    expect(recorded).toEqual(original)
    expect(r.loan).toMatchObject({
      status: 'RETURNED',
      cluster: 'devnet',
      assetId: 'PB-07',
      principalRaw: '5000000000',
    })
    expect(explorerTx(r.signature)).toBe(`https://explorer.solana.com/tx/${r.signature}?cluster=devnet`)
  })

  it('refuses a receipt that is not a finished devnet return', () => {
    expect(parseRecordedReturn({ ...recorded, loan: { ...recorded.loan, status: 'ACTIVE' } })).toBeNull()
    expect(parseRecordedReturn({ ...recorded, loan: { ...recorded.loan, cluster: 'mainnet-beta' } })).toBeNull()
    expect(parseRecordedReturn({ ...recorded, signature: 'not a signature' })).toBeNull()
  })
})

describe('checkReceipt', () => {
  it('passes only when the loan, the settlement and the transaction all agree', async () => {
    const checks = await checkReceipt(r, source())
    expect(checks.map((c) => [c.id, c.ok])).toEqual([
      ['loan', true],
      ['settled', true],
      ['transaction', true],
    ])
    expect(checks[2].detail).toMatch(/\+5000000000 atomic units/)
  })

  const failures: [string, Partial<ReceiptSource>, ReceiptCheck['id']][] = [
    ['a different borrower', { getLoan: async () => ({ ...r.loan, borrower: 'Someone1111' }) }, 'loan'],
    ['a missing loan', { getLoan: async () => null }, 'loan'],
    [
      'a vault that still holds tokens',
      { verifySettled: async () => ({ ok: false, detail: 'Vault holds 1.' }) },
      'settled',
    ],
    ['a failed transaction', { getTransaction: async () => tx({ err: { Custom: 6003 } }) }, 'transaction'],
    ['no return instruction', { getTransaction: async () => tx({ instructions: [] }) }, 'transaction'],
    ['the wrong signer', { getTransaction: async () => tx({ signers: [r.loan.borrower] }) }, 'transaction'],
    ['missing vault metadata', { getTransaction: async () => tx({ post: tx().post.slice(0, 1) }) }, 'transaction'],
    [
      'a short credit',
      {
        getTransaction: async () =>
          tx({ post: [{ accountIndex: 1, mint: r.loan.mint, uiTokenAmount: { amount: '9999999999' } }] }),
      },
      'transaction',
    ],
    [
      'another program',
      { getTransaction: async () => tx({ accountKeys: ['Worker1111', r.borrowerAta, r.vault, 'Other1111'] }) },
      'transaction',
    ],
    ['no finalized transaction', { getTransaction: async () => null }, 'transaction'],
  ]
  it.each(failures)('fails with %s', async (_name, over, id) => {
    const checks = await checkReceipt(r, source(over))
    expect(checks.find((c) => c.id === id)?.ok).toBe(false)
  })
})

describe('ReceiptView', () => {
  it('shows the verified refund with explorer links when all checks pass', async () => {
    const screen = await renderWithProviders(<ReceiptView record={r} source={source()} />)
    expect(await screen.findByTestId('receipt-verified')).toHaveTextContent(/original borrower/)
    expect(screen.getByTestId('receipt-check-transaction')).toBeTruthy()
    expect(screen.getByTestId('receipt-link-return')).toBeTruthy()
  })

  it('shows a confirmed historical refund alongside a warning about the current vault', async () => {
    const verifySettled = async () => ({ ok: false, detail: 'Vault holds 1 atomic unit today.' })
    const screen = await renderWithProviders(<ReceiptView record={r} source={source({ verifySettled })} />)
    expect(await screen.findByTestId('receipt-verified')).toHaveTextContent(/original borrower/)
    expect(screen.getByText('Current unit or vault needs review')).toBeTruthy()
  })

  it('degrades offline to the recorded receipt, labelled unverified, with retry', async () => {
    const getLoan = vi.fn(async () => Promise.reject(new Error('Network request failed')))
    const screen = await renderWithProviders(<ReceiptView record={r} source={source({ getLoan })} />)
    expect(await screen.findByTestId('receipt-unverified')).toHaveTextContent(
      /Could not reach devnet.*recorded receipt only/,
    )
    expect(screen.queryByTestId('receipt-verified')).toBeNull()
    expect(screen.getByTestId('receipt-deposit')).toHaveTextContent(/5,?000(\.0+)?\s*DEMO_SKR/)
    expect(screen.getByTestId('receipt-deposit')).toHaveTextContent(/Practice tokens/)
    expect(screen.getByTestId('receipt-refund')).toHaveTextContent(/Recorded refund/)
    expect(screen.getByTestId('receipt-refund')).not.toHaveTextContent(/Refunded to borrower/)
    getLoan.mockImplementation(async () => ({ ...r.loan }) as never)
    await fireEvent.press(screen.getByTestId('receipt-retry'))
    expect(await screen.findByTestId('receipt-verified')).toBeTruthy()
  })

  it('never claims verification when a check fails', async () => {
    const screen = await renderWithProviders(
      <ReceiptView record={r} source={source({ getTransaction: async () => tx({ err: 'failed' }) })} />,
    )
    expect(await screen.findByTestId('receipt-unverified')).toHaveTextContent(/Does not match chain|unproven/)
  })
})
