import { describe, expect, it } from 'vitest'
import manifest from '@/config/chain-manifest.json'
import { CHAIN_SETUP, parseChainSetup } from './chain-setup'

const DEVNET = {
  cluster: 'devnet',
  rpcUrl: 'https://api.devnet.solana.com',
  genesisHash: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
  practice: true,
  signingEnabled: false,
  programId: '4TToyzih9PENewy8M33sNBBszJYgr4HPG4BpeBkEEMib',
  deskAuthority: 'AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9',
  deskAddress: 'FpFFCNoqkKWV3vuGvpEF9hQpto668skWyZUcxHrJUY6W',
  deskId: 'desk1',
  worker: '9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu',
  mints: {
    DEMO_SKR: '8SFqwqnq4whPhs8icwHA2hQg3hUoN1qrCLK1SBx3WKwe',
    DEMO_USDC: 'AKkzLhjhyFtM9j7WAhbaqYpFe49cXeJBg2kzLRC2PnNa',
  },
}
const LOAN = { deskId: 'desk1', assetId: 'PB-07', loanId: '01'.padEnd(64, '0') }

describe('chain setup', () => {
  it('ships unconfigured: the template has no program, so nothing can be signed', () => {
    expect(manifest.config.signingEnabled).toBe(false)
    expect(CHAIN_SETUP.status).toBe('unconfigured')
  })

  it('accepts a complete devnet practice manifest and its prepared trial loan', () => {
    expect(parseChainSetup({ config: DEVNET, loan: LOAN })).toMatchObject({
      status: 'ready',
      signingEnabled: false,
      rpcUrl: DEVNET.rpcUrl,
      preparedLoan: { assetId: 'PB-07', loanId: LOAN.loanId },
    })
  })

  it.each([
    ['mainnet cluster', { cluster: 'mainnet-beta' }],
    ['non-practice', { practice: false }],
    ['implicit signing flag', { signingEnabled: undefined }],
    ['missing program', { programId: null }],
    ['equal or missing mints', { mints: { DEMO_SKR: null, DEMO_USDC: null } }],
    ['another desk', { deskId: 'desk9' }],
    ['plain HTTP RPC', { rpcUrl: 'http://api.devnet.solana.com' }],
    ['mainnet RPC', { rpcUrl: 'https://api.mainnet-beta.solana.com' }],
  ])('refuses a manifest with %s', (_name, patch) => {
    expect(parseChainSetup({ config: { ...DEVNET, ...patch }, loan: null }).status).toBe('unconfigured')
  })

  it('ignores a prepared loan for another desk, unknown unit or malformed ID', () => {
    for (const loan of [
      { ...LOAN, deskId: 'desk2' },
      { ...LOAN, assetId: 'PB-99' },
      { ...LOAN, loanId: '0'.repeat(64) },
      { ...LOAN, loanId: 'ZZ' },
    ]) {
      expect(parseChainSetup({ config: DEVNET, loan })).toMatchObject({ status: 'ready', preparedLoan: null })
    }
  })
})
