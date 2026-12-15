import manifest from '@/config/chain-manifest.json'
import pilot from '@/config/devnet-pilot.json'
import { DEVNET_RPC_URL } from '@/constants/app-config'
import { DEFAULT_DESK_ID, DESKS, PILOT_ASSETS } from '@/constants/desk-config'
import type { Config } from '@/generated/chain-client'

/**
 * Validated chain configuration. Every trust value (program, desk authority, desk, worker, mints) comes from the public
 * P4 manifest bundled in config/chain-manifest.json, never from a QR code or the network. The shipped template has
 * nulls and signing disabled, so the app stays read-only until F1/F2 install an independently verified manifest.
 */
export type ChainSetup =
  | {
      status: 'ready'
      config: Config
      rpcUrl: string
      /** False keeps every action disabled; reads still work. */
      signingEnabled: boolean
      /** The isolated devnet trial loan seeded by P4, for the operator-only prepared-loan action. */
      preparedLoan: { assetId: string; loanId: string } | null
    }
  | { status: 'unconfigured'; reason: string }

const BASE58_KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const LOAN_ID = /^(?!0{64})[0-9a-f]{64}$/

export function parseChainSetup(input: unknown): ChainSetup {
  const off = (reason: string): ChainSetup => ({ status: 'unconfigured', reason })
  if (!input || typeof input !== 'object') return off('No chain manifest.')
  const root = input as { config?: Record<string, unknown>; loan?: Record<string, unknown> | null }
  const c = root.config
  if (!c || typeof c !== 'object') return off('No chain configuration.')
  if (c.cluster !== 'devnet') return off('Only devnet is supported.')
  if (c.practice !== true) return off('The manifest is not marked practice.')
  if (typeof c.signingEnabled !== 'boolean') return off('signingEnabled must be explicit.')
  const keys = ['programId', 'deskAuthority', 'deskAddress', 'worker', 'genesisHash'] as const
  for (const k of keys)
    if (typeof c[k] !== 'string' || !BASE58_KEY.test(c[k] as string)) return off(`Chain value ${k} is not set.`)
  const mints = c.mints as Record<string, unknown> | undefined
  if (!mints || !BASE58_KEY.test(String(mints.DEMO_SKR)) || !BASE58_KEY.test(String(mints.DEMO_USDC))) {
    return off('Test mints are not set.')
  }
  if (c.deskId !== DEFAULT_DESK_ID || !Object.hasOwn(DESKS, c.deskId)) return off('The manifest is for another desk.')
  const rpcUrl = c.rpcUrl === undefined ? DEVNET_RPC_URL : c.rpcUrl
  if (typeof rpcUrl !== 'string' || !/^https:\/\/[^\s/]+/.test(rpcUrl)) return off('The RPC URL must be HTTPS.')
  if (/mainnet|testnet/i.test(rpcUrl)) return off('The RPC URL is not devnet.')

  let preparedLoan: { assetId: string; loanId: string } | null = null
  const loan = root.loan
  if (loan && typeof loan === 'object') {
    const assetId = String(loan.assetId)
    const loanId = String(loan.loanId)
    if (loan.deskId === c.deskId && PILOT_ASSETS.includes(assetId) && LOAN_ID.test(loanId))
      preparedLoan = { assetId, loanId }
  }

  const config: Config = {
    cluster: 'devnet',
    programId: c.programId as string,
    deskAuthority: c.deskAuthority as string,
    deskAddress: c.deskAddress as string,
    deskId: c.deskId,
    worker: c.worker as string,
    mints: { DEMO_SKR: mints.DEMO_SKR as string, DEMO_USDC: mints.DEMO_USDC as string },
    genesisHash: c.genesisHash as string,
    practice: true,
    signingEnabled: c.signingEnabled,
  }
  return { status: 'ready', config, rpcUrl, signingEnabled: c.signingEnabled, preparedLoan }
}

export const CHAIN_SETUP: ChainSetup = parseChainSetup(
  process.env.EXPO_PUBLIC_DESK_DEVNET === '1' ? pilot : manifest,
)
