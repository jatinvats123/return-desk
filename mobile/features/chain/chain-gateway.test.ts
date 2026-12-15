// REPLAY: accounts captured from a local SBF run of the P4 program (test/chain-replay.ts). MOCK: the wallet sender.
// No RPC, wallet or signature. These tests prove decoding, comparison, guards and outcome mapping, not devnet.
import { AccountRole } from '@solana/kit'
import { PublicKey, TransactionInstruction } from '@solana/web3.js'
import { describe, expect, it, vi } from 'vitest'
import { ReturnError } from '@/features/return/return-program'
import { LOCAL, localSetup, replayReader, tokenAmountOf, withTokenAmount } from '@/test/chain-replay'
import { seekerError } from '@/test/test-utils'
import { canRetryReturn, ChainGateway, ChainSender, expirySeconds, newLoanId, toKitInstruction } from './chain-gateway'

const WORKER = LOCAL.config.worker
const BORROWER = LOCAL.borrower
const KEY = { asset: LOCAL.assetId, loan: LOCAL.loanId }

describe('return retry evidence', () => {
  it('needs a finalized failure or a finalized height beyond the persisted lifetime', async () => {
    const { reader } = replayReader('ACTIVE')
    const getBlockHeight = vi.fn(async () => 20)
    const rpc = { ...reader, getBlockHeight, getSignatureStatuses: vi.fn(async () => ({ value: [null] }) as never) }
    await expect(canRetryReturn(rpc, { signature: null })).resolves.toBe(false)
    await expect(canRetryReturn(rpc, { signature: null, lastValidBlockHeight: '20' })).resolves.toBe(false)
    await expect(canRetryReturn(rpc, { signature: 'sent', lastValidBlockHeight: '19' })).resolves.toBe(true)
    expect(getBlockHeight).toHaveBeenCalledWith('finalized')
    rpc.getSignatureStatuses.mockResolvedValueOnce({ value: [{ confirmationStatus: 'confirmed', err: null }] } as never)
    await expect(canRetryReturn(rpc, { signature: 'sent', lastValidBlockHeight: '19' })).resolves.toBe(false)
    rpc.getSignatureStatuses.mockResolvedValueOnce({ value: [{ confirmationStatus: 'finalized', err: { Custom: 6003 } }] } as never)
    await expect(canRetryReturn(rpc, { signature: 'failed' })).resolves.toBe(true)
  })
})

function gatewayAt(snapshot: 'OFFERED' | 'ACTIVE' | 'RETURNED') {
  const replay = replayReader(snapshot)
  return { replay, gateway: new ChainGateway(localSetup(), replay.reader) }
}

function sender(addresses: (string | undefined)[], send: ChainSender['send'] = vi.fn(async () => 'sig-1')) {
  let i = 0
  const address = vi.fn(() => addresses[Math.min(i++, addresses.length - 1)])
  return { address, send: vi.fn(send) }
}

describe('toKitInstruction', () => {
  it('keeps program, account order, signer and writable roles and data exactly', () => {
    const k = (n: number) => new PublicKey(new Uint8Array(32).fill(n))
    const ix = new TransactionInstruction({
      programId: k(9),
      keys: [
        { pubkey: k(1), isSigner: true, isWritable: true },
        { pubkey: k(2), isSigner: true, isWritable: false },
        { pubkey: k(3), isSigner: false, isWritable: true },
        { pubkey: k(4), isSigner: false, isWritable: false },
      ],
      data: Buffer.from([1, 2, 3]),
    })
    const out = toKitInstruction(ix)
    expect(out.programAddress).toBe(k(9).toBase58())
    expect(out.accounts?.map((a) => [a.address, a.role])).toEqual([
      [k(1).toBase58(), AccountRole.WRITABLE_SIGNER],
      [k(2).toBase58(), AccountRole.READONLY_SIGNER],
      [k(3).toBase58(), AccountRole.WRITABLE],
      [k(4).toBase58(), AccountRole.READONLY],
    ])
    expect(Array.from(out.data!)).toEqual([1, 2, 3])
  })
})

describe('ids and expiry', () => {
  it('never returns the all-zero loan ID', () => {
    const random = vi.fn((b: Uint8Array<ArrayBuffer>) => b.fill(random.mock.calls.length > 1 ? 0xab : 0))
    expect(newLoanId(random)).toBe('ab'.repeat(32))
    expect(random).toHaveBeenCalledTimes(2)
  })
  it('rounds expiry down to whole seconds and never extends it', () => {
    expect(expirySeconds('2027-01-15T08:01:00.999Z')).toBe('2027-01-15T08:01:00Z')
  })
})

describe('chain loan reader', () => {
  it('maps the onchain ACTIVE loan to the app loan with its practice asset', async () => {
    const { gateway } = gatewayAt('ACTIVE')
    const record = await gateway.reader().getActiveLoan({ deskId: 'desk1', assetId: KEY.asset })
    expect(record).toMatchObject({
      source: 'chain',
      testAsset: 'DEMO_SKR',
      loan: { loanId: KEY.loan, status: 'ACTIVE', borrower: BORROWER, principalRaw: '5000000000', decimals: 6 },
    })
    expect(await gateway.reader().getBorrowerLoan(BORROWER)).toMatchObject({ loan: { loanId: KEY.loan } })
    expect(await gateway.reader().listDeskLoans('desk9')).toEqual([])
  })
})

describe('chain return program', () => {
  it('accepts only the configured worker on the pinned network', async () => {
    const { gateway } = gatewayAt('ACTIVE')
    const program = gateway.returnProgram(sender([WORKER]))
    expect(await program.isDeskWorker('desk1', WORKER)).toBe(true)
    expect(await program.isDeskWorker('desk1', BORROWER)).toBe(false)
    expect(await program.isDeskWorker('desk2', WORKER)).toBe(false)
  })

  it('refuses before the wallet opens when the connected wallet is not the worker', async () => {
    const { gateway } = gatewayAt('ACTIVE')
    const s = sender([BORROWER])
    const request = { assetId: KEY.asset, loanId: KEY.loan, deskId: 'desk1', worker: WORKER }
    await expect(gateway.returnProgram(s).submitReturn(request)).rejects.toMatchObject({ code: 'rejected' })
    expect(s.send).not.toHaveBeenCalled()
  })

  it('records balances before sending, then sends exactly one returnLoan instruction', async () => {
    const { gateway } = gatewayAt('ACTIVE')
    const s = sender([WORKER])
    const onPrepared = vi.fn(async () => expect(s.send).not.toHaveBeenCalled())
    const { signature } = await gateway
      .returnProgram(s)
      .submitReturn({ assetId: KEY.asset, loanId: KEY.loan, deskId: 'desk1', worker: WORKER, onPrepared })
    expect(signature).toBe('sig-1')
    expect(onPrepared).toHaveBeenCalledWith({
      destination: LOCAL.accounts.borrowerAta,
      destinationBefore: expect.any(String),
      vault: LOCAL.accounts.vault,
      vaultBefore: '5000000000',
    })
    const [instructions] = s.send.mock.calls[0]
    expect(instructions).toHaveLength(1)
    expect(instructions[0].programAddress).toBe(LOCAL.config.programId)
  })

  it('stops when the wallet changes between review and signing (fresh login)', async () => {
    const { gateway } = gatewayAt('ACTIVE')
    const s = sender([WORKER, BORROWER])
    await expect(
      gateway.returnProgram(s).submitReturn({ assetId: KEY.asset, loanId: KEY.loan, deskId: 'desk1', worker: WORKER }),
    ).rejects.toMatchObject({ code: 'rejected', message: expect.stringMatching(/wallet changed/i) })
    expect(s.send).not.toHaveBeenCalled()
  })

  it('keeps a wallet decline as declined and any other failure as an unknown outcome', async () => {
    const { gateway } = gatewayAt('ACTIVE')
    const request = { assetId: KEY.asset, loanId: KEY.loan, deskId: 'desk1', worker: WORKER }
    const declined = sender([WORKER], async () => Promise.reject(seekerError('request-declined')))
    await expect(gateway.returnProgram(declined).submitReturn(request)).rejects.toMatchObject({
      code: 'request-declined',
    })
    const dropped = sender([WORKER], async () => Promise.reject(new Error('socket closed')))
    const error = await gateway
      .returnProgram(dropped)
      .submitReturn(request)
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ReturnError)
    expect(error).toMatchObject({ code: 'network' })
  })

  it('refuses to return a loan that is not ACTIVE without opening the wallet', async () => {
    const { gateway } = gatewayAt('RETURNED')
    const s = sender([WORKER])
    await expect(
      gateway.returnProgram(s).submitReturn({ assetId: KEY.asset, loanId: KEY.loan, deskId: 'desk1', worker: WORKER }),
    ).rejects.toMatchObject({ code: 'rejected' })
    expect(s.send).not.toHaveBeenCalled()
  })

  it('verifies settlement: RETURNED, pointer cleared, vault empty and exactly the principal credited', async () => {
    const { gateway, replay } = gatewayAt('RETURNED')
    const before = tokenAmountOf(replay.raw('ACTIVE', LOCAL.accounts.borrowerAta))
    const evidence = {
      destination: LOCAL.accounts.borrowerAta,
      destinationBefore: before.toString(),
      vault: LOCAL.accounts.vault,
      vaultBefore: '5000000000',
    }
    const ok = await gateway.verifyReturn({ assetId: KEY.asset, loanId: KEY.loan }, evidence)
    expect(ok).toEqual({ ok: true, detail: expect.stringMatching(/Exactly 5000000000 atomic units/) })

    // An unrelated change to the same account is surfaced, never counted as success.
    replay.patch(
      LOCAL.accounts.borrowerAta,
      withTokenAmount(replay.raw('RETURNED', LOCAL.accounts.borrowerAta), before + 5_000_000_001n),
    )
    const off = await gateway.verifyReturn({ assetId: KEY.asset, loanId: KEY.loan }, evidence)
    expect(off).toMatchObject({ ok: false, detail: expect.stringMatching(/changed by 5000000001/) })
  })

  it('does not call an ACTIVE loan settled', async () => {
    const { gateway } = gatewayAt('ACTIVE')
    expect(await gateway.verifyReturn({ assetId: KEY.asset, loanId: KEY.loan }, null)).toMatchObject({ ok: false })
  })
})

describe('borrower funding', () => {
  async function offered() {
    const { gateway, replay } = gatewayAt('OFFERED')
    const record = await gateway.returnProgram(sender([WORKER])).getLoan({ assetId: KEY.asset, loanId: KEY.loan })
    expect(record?.loan.status).toBe('OFFERED')
    return { gateway, replay, shown: record!.loan }
  }

  it('refuses when the onchain terms no longer match what the borrower reviewed (changed quote)', async () => {
    const { gateway, shown } = await offered()
    const s = sender([BORROWER])
    await expect(gateway.fundOffer({ ...shown, termsDigest: 'ff'.repeat(32) }, s)).rejects.toMatchObject({
      code: 'rejected',
    })
    expect(s.send).not.toHaveBeenCalled()
  })

  it('refuses another wallet, and a wallet that changes before signing', async () => {
    const { gateway, shown } = await offered()
    const other = sender([WORKER])
    await expect(gateway.fundOffer(shown, other)).rejects.toMatchObject({ code: 'rejected' })
    const switched = sender([BORROWER, WORKER])
    await expect(gateway.fundOffer(shown, switched)).rejects.toMatchObject({
      message: expect.stringMatching(/changed/),
    })
    expect(other.send).not.toHaveBeenCalled()
    expect(switched.send).not.toHaveBeenCalled()
  })

  it('reports ACTIVE only after reading it, with the exact debit and vault credit', async () => {
    const { gateway, replay, shown } = await offered()
    const s = sender([BORROWER], async () => {
      replay.at('ACTIVE')
      return 'sig-fund'
    })
    const outcome = await gateway.fundOffer(shown, s)
    expect(outcome).toMatchObject({ kind: 'active', verified: true, loan: { status: 'ACTIVE', loanId: KEY.loan } })
  })

  it('explains a missing practice token account before opening the wallet', async () => {
    const { gateway, replay, shown } = await offered()
    replay.patch(LOCAL.accounts.borrowerAta, null)
    const s = sender([BORROWER])
    await expect(gateway.fundOffer(shown, s)).rejects.toMatchObject({
      code: 'rejected',
      message: expect.stringContaining('needs enough DEMO_SKR'),
    })
    expect(s.send).not.toHaveBeenCalled()
  })

  it('treats an interrupted send as unknown and re-reads instead of retrying', async () => {
    const { gateway, shown } = await offered()
    const s = sender([BORROWER], async () => Promise.reject(new Error('socket closed')))
    const outcome = await gateway.fundOffer(shown, s)
    expect(outcome).toMatchObject({ kind: 'pending', loan: { status: 'OFFERED' } })
    expect(outcome.detail).toMatch(/not confirmed/i)
    expect(s.send).toHaveBeenCalledTimes(1)
  })

  it('finds the deposit locked after an interrupted send that did land', async () => {
    const { gateway, replay, shown } = await offered()
    const s = sender([BORROWER], async () => {
      replay.at('ACTIVE')
      throw new Error('socket closed')
    })
    expect(await gateway.fundOffer(shown, s)).toMatchObject({ kind: 'active' })
  })

  it('passes a wallet decline through unchanged', async () => {
    const { gateway, shown } = await offered()
    const s = sender([BORROWER], async () => Promise.reject(seekerError('cancelled')))
    await expect(gateway.fundOffer(shown, s)).rejects.toMatchObject({ code: 'cancelled' })
  })
})

describe('worker offers', () => {
  it('only the configured worker can create offers', async () => {
    const { gateway } = gatewayAt('OFFERED')
    const s = sender([BORROWER])
    const offer = {
      assetId: 'PB-03',
      loanId: newLoanId(),
      borrower: BORROWER,
      mint: LOCAL.config.mints.DEMO_SKR,
      principalRaw: '5000000000',
      termHours: 4 as const,
      quoteExpiresAt: '2027-01-15T08:01:00Z',
      policyVersion: 'pilot-v1',
    }
    await expect(gateway.createOffer(offer, s)).rejects.toMatchObject({ code: 'rejected' })
    expect(s.send).not.toHaveBeenCalled()
  })

  it('shows an offer only when the read-back matches every bound term', async () => {
    const { gateway } = gatewayAt('OFFERED')
    const loan = (await gateway.client.getLoan(KEY.asset, KEY.loan))!
    const offer = {
      assetId: KEY.asset,
      loanId: KEY.loan,
      borrower: BORROWER,
      mint: loan.mint,
      principalRaw: loan.principalRaw,
      termHours: loan.termHours as 4 | 24,
      quoteExpiresAt: loan.quoteExpiresAt!,
      policyVersion: loan.policyVersion,
    }
    expect(await gateway.readOffer(offer, 'x')).toMatchObject({ kind: 'offered' })
    expect(await gateway.readOffer({ ...offer, principalRaw: '1' }, 'x')).toEqual({
      kind: 'pending',
      loanId: KEY.loan,
      detail: 'x',
    })
  })
})
