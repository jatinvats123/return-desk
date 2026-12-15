import { fireEvent } from '@testing-library/react-native'
import { PublicKey } from '@solana/web3.js'
import { describe, expect, it, vi } from 'vitest'
import type { SeekerWalletContextValue } from '@/components/seeker-wallet-provider'
import openLoan from '@/config/open-loan.json'
import pilot from '@/config/devnet-pilot.json'
import { receiptReturnAccounts, returnTransactionProof, type ReceiptTransaction } from '@/features/receipt/receipt'
import { deriveDesk, type Config, type Loan } from '@/generated/chain-client'
import { createSeekerWalletMock, renderWithProviders, TEST_ADDRESS } from '@/test/test-utils'
import { parseTrainingConfig, type TrainingDesk } from './training-desk'
import { TrainingRound } from './training-round'

type TrainingWalletMock = Omit<ReturnType<typeof createSeekerWalletMock>, 'sendTransactions'> &
  Pick<SeekerWalletContextValue, 'sendTransactions'>
const mock = vi.hoisted(() => ({ wallet: null as TrainingWalletMock | null }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => mock.wallet }))

function trainingFixture() {
  const sample = openLoan.loan
  const offered: Loan = {
    ...sample,
    cluster: 'devnet',
    status: 'OFFERED',
    assetId: 'TR-01',
    deskId: 'training',
    borrower: TEST_ADDRESS,
    decimals: 6,
    termHours: 4,
    principalRaw: '5000000000',
    policyVersion: 'training-fixed-v1',
    quoteExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    fundedAt: null,
    dueAt: null,
    returnedAt: null,
  }
  let state = offered
  let canProveRefund = false
  const session = { assetId: offered.assetId, loanId: offered.loanId }
  const desk: TrainingDesk = {
    prepare: vi.fn(async () => session),
    read: vi.fn(async () => state),
    blockHeight: vi.fn(async () => 42),
    fund: vi.fn<TrainingDesk['fund']>(async (_, sender) => {
      expect(sender.address()).toBe(TEST_ADDRESS)
      await sender.send([])
      state = { ...offered, status: 'ACTIVE', fundedAt: new Date().toISOString() }
      return { kind: 'active', loan: { ...state, cluster: 'devnet' }, verified: true, detail: 'Matched' }
    }),
    refund: vi.fn(async () => {
      state = { ...state, status: 'RETURNED', returnedAt: new Date().toISOString() }
      return session
    }),
    verifyRefund: vi.fn(async () => canProveRefund ? 'proof-signature' : null),
  }
  return { desk, session, proofAvailable: () => { canProveRefund = true } }
}

describe('personal training return', () => {
  it('rejects the public pilot manifest for training', () => {
    expect(parseTrainingConfig(JSON.stringify(pilot))).toBeNull()
    expect(parseTrainingConfig(JSON.stringify({
      ...pilot,
      config: { ...pilot.config, deskId: 'training', signingEnabled: true },
    }))).toBeNull()
  })

  it('checks the exact training vault and borrower credit against the designated desk', () => {
    const key = (byte: number) => new PublicKey(new Uint8Array(32).fill(byte))
    const config = {
      ...pilot.config,
      cluster: 'devnet',
      deskId: 'training',
      practice: true,
      deskAuthority: key(11).toBase58(),
      deskAddress: deriveDesk(new PublicKey(pilot.config.programId), key(11), 'training').toBase58(),
      worker: key(12).toBase58(),
      mints: { DEMO_SKR: key(13).toBase58(), DEMO_USDC: key(14).toBase58() },
    } satisfies Config
    const loan = {
      ...openLoan.loan,
      cluster: 'devnet',
      deskId: 'training',
      assetId: 'TR-01',
      status: 'RETURNED',
      decimals: 6,
      termHours: 4,
      worker: config.worker,
      mint: config.mints.DEMO_SKR,
    } satisfies Loan
    const accounts = receiptReturnAccounts(loan, config)!
    const balance = (accountIndex: number, amount: string) => ({ accountIndex, mint: loan.mint, uiTokenAmount: { amount } })
    const transaction: ReceiptTransaction = {
      err: null, accountKeys: [...accounts, loan.programId], signers: [loan.worker],
      instructions: [{ program: loan.programId, accounts, data: Uint8Array.of(5) }],
      pre: [balance(5, '0'), balance(6, loan.principalRaw)],
      post: [balance(5, loan.principalRaw), balance(6, '0')],
    }
    expect(returnTransactionProof(loan, transaction, config).ok).toBe(true)
    expect(returnTransactionProof(loan, transaction).ok).toBe(false)
    expect(returnTransactionProof(loan, { ...transaction, post: [balance(5, '1'), balance(6, '0')] }, config).ok).toBe(false)
  })

  it('requires an explicit wallet action for funding and independent proof for the refund', async () => {
    const wallet = { ...createSeekerWalletMock(), sendTransactions: vi.fn(async () => 'wallet-funding-signature') }
    mock.wallet = wallet
    const { desk, session, proofAvailable } = trainingFixture()
    const screen = await renderWithProviders(<TrainingRound desk={desk} />)
    const code = '9'.repeat(32)

    await fireEvent.changeText(screen.getByTestId('training-invitation'), code)
    await fireEvent.press(screen.getByTestId('training-prepare'))
    await screen.findByTestId('training-fund')
    expect(desk.prepare).toHaveBeenCalledWith(code, TEST_ADDRESS)
    expect(wallet.sendTransactions).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByTestId('training-fund'))
    await screen.findByText('Deposit locked on Solana')
    expect(wallet.sendTransactions).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByTestId('training-return'))
    await screen.findByText('Return recorded · refund proof pending')
    expect(desk.refund).toHaveBeenCalledWith(code, TEST_ADDRESS, session)
    expect(wallet.sendTransactions).toHaveBeenCalledTimes(1)

    proofAvailable()
    await fireEvent.press(screen.getByTestId('training-check'))
    await screen.findByText('Exact refund verified')
    expect(desk.refund).toHaveBeenCalledTimes(1)
  })
})
