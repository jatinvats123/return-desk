// The single wrapper around the vendored P4 client (generated/chain-client.ts). Everything chain-specific is adapted
// here: wire records to the app's Loan, web3.js instructions to @solana/kit for the wallet, client errors to the app's
// error codes, and balance evidence for reconciliation. Builders never sign; the device wallet does.
import { AccountRole, address, Instruction } from '@solana/kit'
import { Connection, PublicKey, TransactionInstruction } from '@solana/web3.js'
import { PILOT_ASSETS } from '@/constants/desk-config'
import { Loan, LoanReader, LoanRecord } from '@/features/loan/loan'
import { ReturnAttempt, ReturnError, ReturnEvidence, ReturnProgram, returnErrorCode } from '@/features/return/return-program'
import {
  AccountReader,
  canonicalAta,
  ClientError,
  Config,
  Loan as ChainLoan,
  Offer,
  ReturnDeskClient,
  tokenAmount,
} from '@/generated/chain-client'
import { ChainSetup } from './chain-setup'

export type ReadyChainSetup = Extract<ChainSetup, { status: 'ready' }>
export type TestAsset = 'DEMO_SKR' | 'DEMO_USDC'

/** The device wallet, as the gateway needs it. `address()` is read again right before every send. */
export interface ChainSender {
  address(): string | undefined
  send(instructions: Instruction[], onLifetime?: (lastValidBlockHeight: string) => Promise<void>): Promise<string>
}

export function toKitInstruction(ix: TransactionInstruction): Instruction {
  return {
    programAddress: address(ix.programId.toBase58()),
    accounts: ix.keys.map((k) => ({
      address: address(k.pubkey.toBase58()),
      role: k.isSigner
        ? k.isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : k.isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY,
    })),
    data: new Uint8Array(ix.data),
  }
}

/** Builder/reader refusals happen before anything is sent, so they are definite rejections. */
function rejectBeforeSend(error: unknown): never {
  if (error instanceof ClientError) {
    const message =
      error.code === 'PENDING_REVIEW'
        ? "The borrower's original token account is missing. The deposit stays held for staff review."
        : error.code === 'READ_ONLY_CONFIG'
          ? 'Signing is disabled for this devnet configuration.'
          : error.message
    throw new ReturnError('rejected', message)
  }
  throw error
}

/** Wallet refusals stay "declined"; anything else after the wallet opened has an unknown outcome. */
function afterSend(error: unknown): never {
  if (returnErrorCode(error) === 'declined') throw error
  if (error instanceof ReturnError) throw error
  const message = error instanceof Error ? error.message : String(error)
  throw new ReturnError('network', `No confirmed result: ${message}`)
}

/** 32 random bytes as lowercase hex, never all zero. A loan ID is never reused. */
export function newLoanId(
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => crypto.getRandomValues(b),
): string {
  for (;;) {
    const bytes = random(new Uint8Array(32))
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    if (!/^0+$/.test(hex)) return hex
  }
}

/** The program accepts UTC ISO seconds. Sub-second expiries are rounded down, never extended. */
export function expirySeconds(iso: string) {
  return new Date(Math.floor(Date.parse(iso) / 1000) * 1000).toISOString().replace('.000Z', 'Z')
}

export type FundOutcome =
  | { kind: 'active'; loan: Loan; verified: boolean; detail: string }
  | { kind: 'pending'; loan: Loan | null; detail: string }

export type OfferOutcome = { kind: 'offered'; loan: Loan } | { kind: 'pending'; loanId: string; detail: string }

type ReconciliationRpc = AccountReader & Partial<Pick<Connection, 'getSignatureStatuses' | 'getBlockHeight'>>

export async function canRetryReturn(rpc: ReconciliationRpc, attempt: ReturnAttempt): Promise<boolean> {
  if (attempt.signature) {
    if (!rpc.getSignatureStatuses) return false
    const status = (await rpc.getSignatureStatuses([attempt.signature], { searchTransactionHistory: true })).value[0]
    if (status) return status.confirmationStatus === 'finalized' && status.err !== null
  }
  if (!rpc.getBlockHeight || !attempt.lastValidBlockHeight || !/^\d{1,20}$/.test(attempt.lastValidBlockHeight)) return false
  return BigInt(await rpc.getBlockHeight('finalized')) > BigInt(attempt.lastValidBlockHeight)
}

export class ChainGateway {
  readonly client: ReturnDeskClient

  constructor(
    readonly setup: ReadyChainSetup,
    private readonly rpc: ReconciliationRpc,
  ) {
    this.client = new ReturnDeskClient(rpc, setup.config)
  }

  static create(setup: ChainSetup): ChainGateway | null {
    if (setup.status !== 'ready') return null
    try {
      return new ChainGateway(setup, new Connection(setup.rpcUrl, 'finalized'))
    } catch {
      return null
    }
  }

  get config(): Readonly<Config> {
    return this.client.config
  }

  testAssetForMint(mint: string): TestAsset {
    if (mint === this.config.mints.DEMO_SKR) return 'DEMO_SKR'
    if (mint === this.config.mints.DEMO_USDC) return 'DEMO_USDC'
    throw new ReturnError('rejected', 'The loan uses a mint outside the configured practice allowlist.')
  }

  toRecord(loan: ChainLoan): LoanRecord {
    const app: Loan = { ...loan, cluster: 'devnet' }
    return { loan: app, source: 'chain', testAsset: this.testAssetForMint(loan.mint) }
  }

  /** Classic token balance, or null when the account does not exist. Throws on an unexpected account. */
  async balance(account: PublicKey, mint: PublicKey, owner: PublicKey): Promise<bigint | null> {
    const info = await this.rpc.getAccountInfo(account, 'finalized')
    return info ? tokenAmount(info as never, mint, owner) : null
  }

  // ── Reads ────────────────────────────────────────────────────────────────────────────────────────────────────

  reader(): LoanReader {
    const each = async (fn: (assetId: string) => Promise<ChainLoan | null>) => {
      const out: ChainLoan[] = []
      // Sequential: a public devnet RPC rate-limits bursts, and ten small reads are fast enough for the operator.
      for (const assetId of PILOT_ASSETS) {
        // A unit the desk has not registered yet has no account: skip it. A registered one that fails the client's
        // checks still throws, so a wrong desk or account is never hidden.
        if (!(await this.rpc.getAccountInfo(this.client.assetAddress(assetId), 'finalized'))) continue
        const loan = await fn(assetId)
        if (loan) out.push(loan)
      }
      return out
    }
    return {
      kind: 'chain',
      getActiveLoan: async ({ deskId, assetId }) => {
        if (deskId !== this.config.deskId) return null
        const loan = await this.client.getActiveLoan(assetId)
        return loan ? this.toRecord(loan) : null
      },
      getBorrowerLoan: async (borrower) => {
        const loans = await each((assetId) => this.client.getActiveLoan(assetId))
        const mine = loans.find((l) => l.borrower === borrower)
        return mine ? this.toRecord(mine) : null
      },
      listDeskLoans: async (deskId) => {
        if (deskId !== this.config.deskId) return []
        return (await each((assetId) => this.client.getActiveLoan(assetId))).map((l) => this.toRecord(l))
      },
    }
  }

  // ── Worker return ────────────────────────────────────────────────────────────────────────────────────────────

  returnProgram(sender: ChainSender): ReturnProgram {
    return {
      kind: 'chain',
      isDeskWorker: async (deskId, worker) => {
        if (deskId !== this.config.deskId || worker !== this.config.worker) return false
        await this.client.verifyNetwork()
        return true
      },
      submitReturn: async ({ assetId, loanId, worker, onPrepared, onLifetime }) => {
        if (worker !== this.config.worker || sender.address() !== worker) {
          throw new ReturnError('rejected', 'The connected wallet is not the configured desk worker. Nothing was sent.')
        }
        let ix: TransactionInstruction
        let evidence: ReturnEvidence
        try {
          ix = await this.client.returnLoan(assetId, loanId)
          const loan = (await this.client.getLoan(assetId, loanId))!
          evidence = await this.returnEvidence(assetId, loan)
        } catch (error) {
          rejectBeforeSend(error)
        }
        await onPrepared?.(evidence)
        if (sender.address() !== worker) throw new ReturnError('rejected', 'The wallet changed. Nothing was sent.')
        let dispatchReady = !onLifetime
        try {
          const kitInstruction = toKitInstruction(ix)
          const signature = onLifetime ? await sender.send([kitInstruction], async (height) => {
            await onLifetime(height)
            if (sender.address() !== worker) throw new Error('The worker wallet changed.')
            dispatchReady = true
          }) : await sender.send([kitInstruction])
          return { signature }
        } catch (error) {
          if (!dispatchReady) throw new ReturnError('rejected', 'Could not prepare the return. The wallet did not send it.')
          afterSend(error)
        }
      },
      getLoan: async ({ assetId, loanId }) => {
        const loan = await this.client.getLoan(assetId, loanId)
        return loan ? this.toRecord(loan) : null
      },
      verifyReturn: (request, evidence) => this.verifyReturn(request, evidence),
      canRetryAttempt: (attempt) => canRetryReturn(this.rpc, attempt),
    }
  }

  private async returnEvidence(assetId: string, loan: ChainLoan): Promise<ReturnEvidence> {
    const mint = new PublicKey(loan.mint)
    const borrower = new PublicKey(loan.borrower)
    const loanPda = this.client.loanAddress(assetId, loan.loanId)
    const destination = canonicalAta(borrower, mint)
    const vault = this.client.vaultAddress(loanPda)
    const [destinationBefore, vaultBefore] = await Promise.all([
      this.balance(destination, mint, borrower),
      this.balance(vault, mint, loanPda),
    ])
    return {
      destination: destination.toBase58(),
      destinationBefore: destinationBefore?.toString() ?? null,
      vault: vault.toBase58(),
      vaultBefore: vaultBefore?.toString() ?? null,
    }
  }

  /**
   * After RETURNED: the asset pointer is cleared, the vault holds nothing, and the original destination gained exactly
   * the principal. A concurrent unrelated change is reported for investigation, never treated as success.
   */
  async verifyReturn(
    { assetId, loanId }: { assetId: string; loanId: string },
    evidence: ReturnEvidence | null,
  ): Promise<{ ok: true; detail: string } | { ok: false; detail: string }> {
    const loan = await this.client.getLoan(assetId, loanId)
    if (!loan || loan.status !== 'RETURNED' || !loan.returnedAt)
      return { ok: false, detail: 'The loan is not RETURNED.' }
    const current = await this.client.getActiveLoan(assetId)
    if (current?.loanId === loanId) return { ok: false, detail: 'The unit still points at this loan.' }
    const mint = new PublicKey(loan.mint)
    const borrower = new PublicKey(loan.borrower)
    const loanPda = this.client.loanAddress(assetId, loanId)
    const vault = await this.balance(this.client.vaultAddress(loanPda), mint, loanPda)
    if (vault !== null && vault !== 0n) return { ok: false, detail: `The vault still holds ${vault} atomic units.` }
    const destination = canonicalAta(borrower, mint)
    if (evidence && evidence.destination !== destination.toBase58()) {
      return { ok: false, detail: 'The recorded destination is not the original borrower account.' }
    }
    if (!evidence || evidence.destinationBefore === null) {
      return {
        ok: true,
        detail:
          'RETURNED, pointer cleared and vault empty. The credit amount was not compared (no balance recorded before sending).',
      }
    }
    const after = await this.balance(destination, mint, borrower)
    const delta = (after ?? 0n) - BigInt(evidence.destinationBefore)
    if (delta !== BigInt(loan.principalRaw)) {
      return {
        ok: false,
        detail: `The original account changed by ${delta} atomic units, expected ${loan.principalRaw}. Investigate before relying on it.`,
      }
    }
    return { ok: true, detail: `Exactly ${loan.principalRaw} atomic units credited to the original borrower account.` }
  }

  // ── Worker offer ─────────────────────────────────────────────────────────────────────────────────────────────

  /** The worker binds verified, expiring terms for one borrower. Reconciled by reading the loan back. */
  async createOffer(offer: Offer, sender: ChainSender): Promise<OfferOutcome> {
    if (sender.address() !== this.config.worker) {
      throw new ReturnError('rejected', 'Only the configured desk worker can create offers. Nothing was sent.')
    }
    let ix: TransactionInstruction
    try {
      ix = await this.client.createOffer(offer)
    } catch (error) {
      rejectBeforeSend(error)
    }
    try {
      await sender.send([toKitInstruction(ix)])
    } catch (error) {
      if (returnErrorCode(error) === 'declined') throw error
      return this.readOffer(offer, `No confirmed result: ${error instanceof Error ? error.message : String(error)}`)
    }
    return this.readOffer(offer, 'Sent, but the offer is not readable yet.')
  }

  async readOffer(offer: Offer, pendingDetail: string): Promise<OfferOutcome> {
    const loan = await this.client.getLoan(offer.assetId, offer.loanId).catch(() => null)
    if (
      loan &&
      loan.status === 'OFFERED' &&
      loan.borrower === offer.borrower &&
      loan.principalRaw === offer.principalRaw &&
      loan.mint === offer.mint &&
      loan.termHours === offer.termHours &&
      loan.policyVersion === offer.policyVersion
    ) {
      return { kind: 'offered', loan: { ...loan, cluster: 'devnet' } }
    }
    return { kind: 'pending', loanId: offer.loanId, detail: pendingDetail }
  }

  // ── Borrower funding ─────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Funds exactly the offer the borrower reviewed: the client re-reads it and refuses if its bound terms digest
   * changed. Reconciled by reading ACTIVE state and the exact source debit and vault credit.
   */
  async fundOffer(shown: Loan, sender: ChainSender): Promise<FundOutcome> {
    const borrower = shown.borrower
    if (!borrower || sender.address() !== borrower) {
      throw new ReturnError('rejected', 'The connected wallet is not the borrower on this offer. Nothing was sent.')
    }
    const mint = new PublicKey(shown.mint!)
    const owner = new PublicKey(borrower)
    const source = canonicalAta(owner, mint)
    const loanPda = this.client.loanAddress(shown.assetId, shown.loanId)
    const before = await this.balance(source, mint, owner).catch(rejectBeforeSend)
    if (before === null || before < BigInt(shown.principalRaw)) {
      const asset = this.testAssetForMint(shown.mint!)
      throw new ReturnError('rejected', `This wallet needs enough ${asset} in its devnet token account to fund the offer.`)
    }
    const ix = await this.client.fundLoan(shown.assetId, shown.loanId, borrower, shown.termsDigest!).catch(rejectBeforeSend)
    if (sender.address() !== borrower) throw new ReturnError('rejected', 'The wallet changed. Nothing was sent.')
    let sendError: unknown = null
    try {
      await sender.send([toKitInstruction(ix)])
    } catch (error) {
      if (returnErrorCode(error) === 'declined') throw error
      sendError = error
    }
    const read = await this.client.getLoan(shown.assetId, shown.loanId).catch(() => null)
    if (!read || read.status !== 'ACTIVE' || read.termsDigest !== shown.termsDigest || read.borrower !== borrower) {
      return {
        kind: 'pending',
        loan: read ? { ...read, cluster: 'devnet' } : null,
        detail: sendError
          ? 'The connection dropped. The deposit is not confirmed. Check again before trying anything else.'
          : 'Sent, but not confirmed as locked yet. Check again shortly.',
      }
    }
    const balances = await Promise.all([
      this.balance(source, mint, owner),
      this.balance(this.client.vaultAddress(loanPda), mint, loanPda),
    ]).catch(() => null)
    const principal = BigInt(read.principalRaw)
    const exact = balances !== null && balances[0] !== null && before - balances[0] === principal && balances[1] === principal
    return {
      kind: 'active',
      loan: { ...read, cluster: 'devnet' },
      verified: exact,
      detail: exact
        ? `Exactly ${read.principalRaw} atomic units moved from your account to the loan vault.`
        : 'Locked onchain, but the balance change could not be matched exactly. Staff should check it.',
    }
  }
}
