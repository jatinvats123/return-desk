// REPLAY: real account bytes captured from a local SBF run of the program (test/chain-replay.ts), served through a
// fake RPC that reports context slots. Localnet, not devnet. Proves the live source reads loan, pointer and vault
// from one snapshot through the pinned client, and exposes mixed-slot reads.
import { PublicKey } from '@solana/web3.js'
import { describe, expect, it, vi } from 'vitest'
import { LOCAL, localSetup, replayReader, Snapshot } from '@/test/chain-replay'
import { createEvidenceSource, SlotRpc } from './evidence-source'
import { verifyReceipt } from './loan-evidence'

function slotRpc(start: Snapshot) {
  const replay = replayReader(start)
  let slot = 500
  const rpc = {
    getGenesisHash: vi.fn(() => replay.reader.getGenesisHash()),
    getMultipleAccountsInfoAndContext: vi.fn(async (keys: PublicKey[]) => ({
      context: { slot },
      value: await Promise.all(keys.map((k) => replay.reader.getAccountInfo(k))),
    })),
    getAccountInfoAndContext: vi.fn(async (key: PublicKey) => ({
      context: { slot: slot + 1 },
      value: await replay.reader.getAccountInfo(key),
    })),
    getSignaturesForAddress: vi.fn(async () => []),
    getTransaction: vi.fn(async () => null),
  }
  return {
    rpc: rpc as unknown as SlotRpc & { getTransaction: never },
    calls: rpc,
    replay,
    advance: () => (slot += 10),
  }
}

describe('live evidence source on replayed program accounts', () => {
  it('reads the exact ACTIVE loan, the item pointer, the vault amount and the refund destination', async () => {
    const { rpc, calls } = slotRpc('ACTIVE')
    const source = createEvidenceSource(localSetup(), rpc)
    const first = await source.read(LOCAL.assetId, LOCAL.loanId)
    expect(first.loan).toMatchObject({ loanId: LOCAL.loanId, status: 'ACTIVE', borrower: LOCAL.borrower })
    expect(first.current?.loanId).toBe(LOCAL.loanId)
    expect(first.vault).toBe(BigInt(first.loan!.principalRaw))
    expect(first.destinationExists).toBe(true)
    // The destination was not in the first snapshot, so its slot differs: the caller rechecks...
    expect(first.slots.length).toBe(2)
    // ...and the recheck prefetches it with everything else, at one slot.
    const second = await source.read(LOCAL.assetId, LOCAL.loanId)
    expect(second.slots).toHaveLength(1)
    expect(calls.getMultipleAccountsInfoAndContext).toHaveBeenCalledTimes(2)
  })

  it('verifies end to end: ACTIVE is open, RETURNED without a proven transaction is not refunded', async () => {
    const active = slotRpc('ACTIVE')
    const receipt = { code: 'test', deskId: 'desk1', assetId: LOCAL.assetId, loanId: LOCAL.loanId }
    const open = await verifyReceipt(receipt, createEvidenceSource(localSetup(), active.rpc), { pinnedLoans: {} })
    expect(open.kind === 'checked' && [open.receipt.state, open.item.state]).toEqual(['active', 'this-loan'])

    const returned = slotRpc('RETURNED')
    const closed = await verifyReceipt(receipt, createEvidenceSource(localSetup(), returned.rpc), { pinnedLoans: {} })
    expect(closed.kind === 'checked' && [closed.receipt.state, closed.item.state]).toEqual([
      'returned-unconfirmed',
      'free',
    ])
    expect(returned.calls.getSignaturesForAddress).toHaveBeenCalled()
  })

  it('reports an unknown loan ID as absent and refuses a desk that differs from the pinned configuration', async () => {
    const { rpc } = slotRpc('ACTIVE')
    const source = createEvidenceSource(localSetup(), rpc)
    expect((await source.read(LOCAL.assetId, 'cd'.repeat(32))).loan).toBeNull()
    // A unit with no asset account on chain has no loans, rather than a configuration refusal.
    expect(await source.read('PB-09', 'cd'.repeat(32))).toMatchObject({ loan: null, current: null })

    const wrongDesk = localSetup()
    const other = createEvidenceSource({ ...wrongDesk, config: { ...wrongDesk.config, worker: LOCAL.borrower } }, rpc)
    await expect(other.read(LOCAL.assetId, LOCAL.loanId)).rejects.toMatchObject({ code: 'CONFIG_INVALID' })
  })
})
