import { Connection } from '@solana/web3.js'
import pilot from '@/config/devnet-pilot.json'
import { DEVNET_RPC_URL } from '@/constants/app-config'
import { ChainGateway, type ChainSender } from '@/features/chain/chain-gateway'
import { parseServiceUrl } from '@/features/quote/live-quote-adapter'
import { readReceiptTransaction, returnTransactionProof } from '@/features/receipt/receipt'
import { DEVNET_GENESIS, ReturnDeskClient, type Config, type Loan } from '@/generated/chain-client'

const ASSET_ID = /^TR-(0[1-9]|10)$/
const LOAN_ID = /^(?!0{64}$)[0-9a-f]{64}$/
export const TRAINING_INVITE = /^[0-9a-f]{32}$/
export const TRAINING_PRINCIPAL = '5000000000'
export type TrainingSession = { assetId: string; loanId: string }

export function parseTrainingConfig(input: string | undefined): Config | null {
  if (!input) return null
  try {
    const { config } = JSON.parse(input) as { config: Config }
    if (
      config.cluster !== 'devnet' ||
      config.genesisHash !== DEVNET_GENESIS ||
      config.deskId !== 'training' ||
      config.programId !== pilot.config.programId ||
      config.practice !== true ||
      config.signingEnabled !== true
    )
      return null
    const distinct = [
      config.deskAuthority,
      config.deskAddress,
      config.worker,
      config.mints.DEMO_SKR,
      config.mints.DEMO_USDC,
    ]
    const pilotKeys = [
      pilot.config.deskAuthority,
      pilot.config.deskAddress,
      pilot.config.worker,
      ...Object.values(pilot.config.mints),
    ]
    if (new Set(distinct).size !== 5 || distinct.some((key) => pilotKeys.includes(key))) return null
    return new ReturnDeskClient(new Connection(DEVNET_RPC_URL, 'finalized'), config).config
  } catch {
    return null
  }
}

function parseSession(body: unknown): TrainingSession {
  if (
    typeof body !== 'object' ||
    !body ||
    !('assetId' in body) ||
    !('loanId' in body) ||
    typeof body.assetId !== 'string' ||
    typeof body.loanId !== 'string' ||
    !ASSET_ID.test(body.assetId) ||
    !LOAN_ID.test(body.loanId)
  )
    throw new Error('Training desk returned an invalid loan reference.')
  return { assetId: body.assetId, loanId: body.loanId }
}

export function createTrainingClient(
  config: Config,
  origin: string,
  rpc = new Connection(DEVNET_RPC_URL, 'finalized'),
) {
  const gateway = new ChainGateway(
    {
      status: 'ready',
      config,
      rpcUrl: DEVNET_RPC_URL,
      signingEnabled: true,
      preparedLoan: null,
    },
    rpc,
  )

  async function request(action: 'prepare' | 'refund', code: string, borrower: string, session?: TrainingSession) {
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), 50_000)
    try {
      const response = await fetch(`${origin}/v1/training/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code, borrower, ...(session ? { loanId: session.loanId } : {}) }),
        signal: abort.signal,
      })
      const result = await response.json()
      if (!response.ok) {
        const message = result?.error?.message
        throw new Error(typeof message === 'string' && message.length <= 180 ? message : 'Training desk unavailable.')
      }
      const returned = parseSession(result)
      if (session && (session.assetId !== returned.assetId || session.loanId !== returned.loanId))
        throw new Error('The training desk returned a different loan reference.')
      return returned
    } finally {
      clearTimeout(timer)
    }
  }

  async function read(session: TrainingSession, borrower: string): Promise<Loan> {
    const loan = await gateway.client.getLoan(session.assetId, session.loanId)
    if (
      !loan ||
      loan.borrower !== borrower ||
      loan.cluster !== 'devnet' ||
      loan.mint !== config.mints.DEMO_SKR ||
      loan.policyVersion !== 'training-fixed-v1' ||
      loan.principalRaw !== TRAINING_PRINCIPAL ||
      loan.termHours !== 4
    )
      throw new Error('The offer on Solana does not match your training wallet and terms.')
    if (loan.status !== 'RETURNED' && (await gateway.client.getActiveLoan(loan.assetId))?.loanId !== loan.loanId)
      throw new Error('The training unit points to another loan. Refresh the offer.')
    return loan
  }

  return {
    prepare: (code: string, borrower: string) => request('prepare', code, borrower),
    refund: (code: string, borrower: string, session: TrainingSession) => request('refund', code, borrower, session),
    read,
    fund: (loan: Loan, sender: ChainSender) => gateway.fundOffer({ ...loan, cluster: 'devnet' }, sender),
    blockHeight: () => rpc.getBlockHeight('finalized'),
    async verifyRefund(loan: Loan) {
      const settled = await gateway.verifyReturn(loan, null)
      if (!settled.ok) return null
      const candidates = await rpc.getSignaturesForAddress(
        gateway.client.loanAddress(loan.assetId, loan.loanId),
        { limit: 10 },
        'finalized',
      )
      for (const candidate of candidates) {
        if (candidate.err) continue
        const transaction = await readReceiptTransaction(rpc, candidate.signature)
        if (transaction && returnTransactionProof(loan, transaction, config).ok) return candidate.signature
      }
      return null
    },
  }
}

const config = parseTrainingConfig(process.env.EXPO_PUBLIC_TRAINING_MANIFEST)
const url = parseServiceUrl(process.env.EXPO_PUBLIC_TRAINING_URL)
const origin = url && new URL(url).origin
export const trainingDesk = config && origin && url === origin ? createTrainingClient(config, origin) : null
export type TrainingDesk = ReturnType<typeof createTrainingClient>
