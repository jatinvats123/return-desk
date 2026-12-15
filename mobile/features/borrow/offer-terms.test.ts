import { describe, expect, it } from 'vitest'
import { Loan } from '@/features/loan/loan'
import { LOCAL } from '@/test/chain-replay'
import { liveQuote } from '@/test/quotes'
import { compareOfferToQuote } from './offer-terms'

const config = { ...LOCAL.config }
const quote = liveQuote({ expiresAt: '2027-01-15T08:01:00.500Z' })
const offer: Loan = {
  cluster: 'devnet',
  programId: config.programId,
  deskId: 'desk1',
  assetId: 'PB-07',
  loanId: LOCAL.loanId,
  borrower: LOCAL.borrower,
  worker: config.worker,
  mint: config.mints.DEMO_SKR,
  decimals: 6,
  principalRaw: quote.principalRaw,
  termHours: 4,
  quoteExpiresAt: '2027-01-15T08:01:00.000Z',
  fundedAt: null,
  dueAt: null,
  returnedAt: null,
  policyVersion: quote.policyVersion,
  termsDigest: 'aa'.repeat(32),
  status: 'OFFERED',
} as Loan

describe('compareOfferToQuote', () => {
  it('finds no difference when the onchain offer binds the quote on screen', () => {
    expect(compareOfferToQuote(offer, quote, config)).toEqual([])
  })

  it.each([
    ['Deposit (atomic units)', { principalRaw: '5000000001' }],
    ['Duration (hours)', { termHours: 24 }],
    ['Policy', { policyVersion: 'pilot-v2' }],
    ['Offer expiry', { quoteExpiresAt: '2027-01-15T09:01:00Z' }],
    ['Test token', { mint: config.mints.DEMO_USDC }],
    ['Program', { programId: config.deskAuthority }],
    ['Desk worker', { worker: LOCAL.borrower }],
    ['Item', { assetId: 'PB-01' }],
  ])('blocks a changed %s', (field, patch) => {
    expect(compareOfferToQuote({ ...offer, ...patch } as Loan, quote, config).map((m) => m.field)).toEqual([field])
  })
})
