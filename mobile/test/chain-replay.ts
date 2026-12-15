// REPLAY HELPER for tests: serves accounts captured from a local SBF run of the P4 program (chain/exports/fixtures/
// local-accounts.json, copied verbatim as test/chain-local-accounts.json). Localnet, not devnet; no RPC, wallet or
// signature is involved. It proves the adapter decodes and compares real program state, not that devnet works.
import { PublicKey } from '@solana/web3.js'
import { Buffer } from 'buffer'
import captured from './chain-local-accounts.json'
import type { ReadyChainSetup } from '@/features/chain/chain-gateway'
import type { AccountReader, Config } from '@/generated/chain-client'

export type Snapshot = 'OFFERED' | 'ACTIVE' | 'RETURNED'
type Raw = { owner: string; lamports: number; executable: boolean; rentEpoch: number; data: string }

export const LOCAL = {
  config: captured.config as Config,
  assetId: captured.assetId,
  loanId: captured.loanId,
  borrower: captured.borrower,
  accounts: captured.accounts,
}

export function localSetup(overrides: Partial<ReadyChainSetup> = {}): ReadyChainSetup {
  return {
    status: 'ready',
    config: { ...LOCAL.config, signingEnabled: true },
    rpcUrl: 'http://127.0.0.1:8899',
    signingEnabled: true,
    preparedLoan: { assetId: LOCAL.assetId, loanId: LOCAL.loanId },
    ...overrides,
  }
}

/** A switchable reader: `at(snapshot)` changes what the next reads see; `patch` overrides single accounts. */
export function replayReader(start: Snapshot) {
  let snapshot: Snapshot = start
  const patches = new Map<string, Raw | null>()
  const reader: AccountReader = {
    getGenesisHash: async () => LOCAL.config.genesisHash,
    getAccountInfo: (async (key: PublicKey) => {
      const id = key.toBase58()
      const raw = patches.has(id) ? patches.get(id)! : (captured.snapshots[snapshot] as Record<string, Raw>)[id]
      if (!raw) return null
      return {
        owner: new PublicKey(raw.owner),
        lamports: raw.lamports,
        executable: raw.executable,
        rentEpoch: raw.rentEpoch,
        data: Buffer.from(raw.data, 'base64'),
      }
    }) as AccountReader['getAccountInfo'],
  }
  return {
    reader,
    at(next: Snapshot) {
      snapshot = next
    },
    raw(at: Snapshot, address: string) {
      return (captured.snapshots[at] as Record<string, Raw>)[address]
    },
    patch(address: string, raw: Raw | null) {
      patches.set(address, raw)
    },
  }
}

/** Rewrites the amount field (bytes 64..72) of a classic token account. */
export function withTokenAmount(raw: Raw, amount: bigint): Raw {
  const data = Buffer.from(raw.data, 'base64')
  data.writeBigUInt64LE(amount, 64)
  return { ...raw, data: data.toString('base64') }
}

export function tokenAmountOf(raw: Raw): bigint {
  return Buffer.from(raw.data, 'base64').readBigUInt64LE(64)
}
