// Live, read-only evidence for a receipt. The pinned P4 client does every account check; this only feeds it from one
// slot-consistent snapshot so the loan, the item pointer and the vault are read at the same moment.
import { AccountInfo, Connection, PublicKey } from '@solana/web3.js'
import pilot from '@/config/devnet-pilot.json'
import { ReadyChainSetup } from '@/features/chain/chain-gateway'
import { parseChainSetup } from '@/features/chain/chain-setup'
import { AccountReader, canonicalAta, ClientError, ReturnDeskClient, tokenAmount } from '@/generated/chain-client'
import type { EvidenceRead, EvidenceSource } from './loan-evidence'
import { PINNED_LOANS } from './pinned'
import { readReceiptTransaction } from './receipt'

export type SlotRpc = Pick<
  Connection,
  'getMultipleAccountsInfoAndContext' | 'getAccountInfoAndContext' | 'getGenesisHash' | 'getSignaturesForAddress'
>

const MAX_PREFETCH = 64
const SIGNATURE_LIMIT = 20

/**
 * Serves prefetched accounts from one slot. Anything else is read live and its slot recorded, so a mixed read is
 * visible to the caller. Addresses read live are remembered and prefetched with the snapshot next time.
 */
export function snapshotReader(
  rpc: SlotRpc,
  cache: Map<string, AccountInfo<Buffer> | null>,
  slots: number[],
  learned: Set<string>,
): AccountReader {
  return {
    getGenesisHash: () => rpc.getGenesisHash(),
    getAccountInfo: async (key: PublicKey) => {
      const k = key.toBase58()
      if (cache.has(k)) return cache.get(k) ?? null
      const { context, value } = await rpc.getAccountInfoAndContext(key, 'finalized')
      slots.push(context.slot)
      cache.set(k, value)
      if (learned.size < MAX_PREFETCH) learned.add(k)
      return value
    },
  } as unknown as AccountReader
}

/** The public pilot desk, read-only whatever the app's signing configuration is. */
export function readOnlyPilotSetup(): ReadyChainSetup | null {
  const setup = parseChainSetup(pilot)
  if (setup.status !== 'ready') return null
  return { ...setup, signingEnabled: false, config: { ...setup.config, signingEnabled: false } }
}

export function createEvidenceSource(
  setup: ReadyChainSetup,
  rpc: SlotRpc & Pick<Connection, 'getTransaction'>,
): EvidenceSource {
  const config = { ...setup.config, signingEnabled: false }
  // Address derivation only: the constructor validates configuration and reads nothing.
  const derive = new ReturnDeskClient(rpc as unknown as AccountReader, config)
  const learned = new Set<string>()
  const pinnedAddresses = Object.values(PINNED_LOANS).flatMap((p) => {
    const loanPda = derive.loanAddress(p.loan.assetId, p.loan.loanId)
    return [loanPda.toBase58(), derive.vaultAddress(loanPda).toBase58(), p.borrowerAta]
  })

  return {
    async read(assetId, loanId): Promise<EvidenceRead> {
      const loanPda = derive.loanAddress(assetId, loanId)
      const vaultPda = derive.vaultAddress(loanPda)
      const keys = [
        ...new Set([
          derive.program.toBase58(),
          derive.desk.toBase58(),
          derive.assetAddress(assetId).toBase58(),
          loanPda.toBase58(),
          vaultPda.toBase58(),
          ...pinnedAddresses,
          ...learned,
        ]),
      ].slice(0, MAX_PREFETCH)
      const snapshot = await rpc.getMultipleAccountsInfoAndContext(
        keys.map((k) => new PublicKey(k)),
        'finalized',
      )
      const cache = new Map(keys.map((k, i) => [k, snapshot.value[i] ?? null]))
      const slots = [snapshot.context.slot]
      const client = new ReturnDeskClient(snapshotReader(rpc, cache, slots, learned), config)
      let loan
      try {
        loan = await client.getLoan(assetId, loanId)
      } catch (error) {
        // A unit the desk never registered has no loans at all: say so plainly. The client verified the desk and
        // cluster before reaching the asset, so a wrong desk is still refused, never hidden.
        const unregistered = !cache.get(derive.assetAddress(assetId).toBase58())
        if (unregistered && error instanceof ClientError && error.code === 'ACCOUNT_INVALID')
          return { loan: null, current: null, currentError: null, vault: null, destinationExists: null, slots }
        throw error
      }
      let current = null
      let currentError: string | null = null
      try {
        current = await client.getActiveLoan(assetId)
      } catch (error) {
        if (!(error instanceof ClientError && error.code === 'ACCOUNT_INVALID')) throw error
        currentError = error.message
      }
      let vault: bigint | null = null
      let destinationExists: boolean | null = null
      if (loan) {
        const mint = new PublicKey(loan.mint)
        const info = cache.get(vaultPda.toBase58())
        vault = info ? tokenAmount(info, mint, loanPda) : null
        const reader = snapshotReader(rpc, cache, slots, learned)
        destinationExists = !!(await reader.getAccountInfo(
          canonicalAta(new PublicKey(loan.borrower), mint),
          'finalized',
        ))
      }
      return { loan, current, currentError, vault, destinationExists, slots: [...new Set(slots)] }
    },
    getTransaction: (signature) => readReceiptTransaction(rpc as Connection, signature),
    async findReturnSignatures(assetId, loanId) {
      const list = await rpc.getSignaturesForAddress(
        derive.loanAddress(assetId, loanId),
        { limit: SIGNATURE_LIMIT },
        'finalized',
      )
      return list.filter((s) => s.err === null).map((s) => s.signature)
    },
  }
}

/** The app's evidence source for the public pilot desk, or null when it is not configured. */
export function pilotEvidenceSource(): EvidenceSource | null {
  const setup = readOnlyPilotSetup()
  if (!setup) return null
  try {
    return createEvidenceSource(setup, new Connection(setup.rpcUrl, 'finalized'))
  } catch {
    return null
  }
}
