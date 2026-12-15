// Public return receipt: a real devnet return recorded by F1 (config/verified-return.json, copied from
// integration/verified-return.json), re-checked read-only against public chain data. Nothing is signed or sent.
import { Buffer } from 'buffer'
import { Connection, PublicKey } from '@solana/web3.js'
import recorded from '@/config/verified-return.json'
import pilot from '@/config/devnet-pilot.json'
import { ChainGateway, ReadyChainSetup } from '@/features/chain/chain-gateway'
import { parseChainSetup } from '@/features/chain/chain-setup'
import { canonicalAta, fixedText, loanIdBytes, TOKEN_PROGRAM, type Config, type Loan } from '@/generated/chain-client'

const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/

export interface RecordedReturn {
  loan: Loan
  fundSignature: string
  signature: string
  borrowerAta: string
  vault: string
}

export function parseRecordedReturn(input: unknown): RecordedReturn | null {
  const r = input as Partial<RecordedReturn> | null
  const l = r?.loan
  if (!r || !l || l.cluster !== 'devnet' || l.status !== 'RETURNED' || !l.returnedAt) return null
  if (!SIGNATURE.test(String(r.signature)) || !SIGNATURE.test(String(r.fundSignature))) return null
  if (!/^\d+$/.test(String(l.principalRaw)) || typeof r.borrowerAta !== 'string' || typeof r.vault !== 'string')
    return null
  return r as RecordedReturn
}

export const RECORDED_RETURN = parseRecordedReturn(recorded)

export const explorerTx = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`
export const explorerAddress = (address: string) => `https://explorer.solana.com/address/${address}?cluster=devnet`

export type ReceiptCheck = { id: 'loan' | 'settled' | 'transaction'; label: string; ok: boolean; detail: string }

export type TokenBalance = { accountIndex: number; mint: string; uiTokenAmount: { amount: string } }
export interface ReceiptTransaction {
  err: unknown
  accountKeys: string[]
  signers: string[]
  instructions: { program: string; accounts: string[]; data: Uint8Array }[]
  pre: TokenBalance[]
  post: TokenBalance[]
}

/** Native returnLoan (opcode 5), in exported ABI account order. */
export function receiptReturnAccounts(loan: Loan, trustedDesk?: Config): string[] | null {
  try {
    const config = trustedDesk ?? pilot.config
    if (
      loan.programId !== config.programId ||
      loan.deskId !== config.deskId ||
      loan.worker !== config.worker ||
      !Object.values(config.mints).includes(loan.mint)
    )
      return null
    const program = new PublicKey(loan.programId)
    const desk = new PublicKey(config.deskAddress)
    const asset = PublicKey.findProgramAddressSync(
      [Buffer.from('asset'), desk.toBuffer(), fixedText(loan.assetId, 16)],
      program,
    )[0]
    const receipt = PublicKey.findProgramAddressSync(
      [Buffer.from('loan'), asset.toBuffer(), loanIdBytes(loan.loanId)],
      program,
    )[0]
    const vault = PublicKey.findProgramAddressSync([Buffer.from('vault'), receipt.toBuffer()], program)[0]
    const mint = new PublicKey(loan.mint)
    return [
      loan.worker,
      desk.toBase58(),
      asset.toBase58(),
      receipt.toBase58(),
      loan.mint,
      canonicalAta(new PublicKey(loan.borrower), mint).toBase58(),
      vault.toBase58(),
      TOKEN_PROGRAM.toBase58(),
    ]
  } catch {
    return null
  }
}

/** What the receipt needs from chain. The app wires it to a read-only gateway and RPC; tests pass fakes. */
export interface ReceiptSource {
  getLoan(assetId: string, loanId: string): Promise<Loan | null>
  verifySettled(assetId: string, loanId: string): Promise<{ ok: boolean; detail: string }>
  getTransaction(signature: string): Promise<ReceiptTransaction | null>
}

/**
 * Strict historic evidence that `tx` is the worker's return of exactly this loan: finalized without error, the native
 * returnLoan instruction with the exact derived accounts, signed by the configured worker and not the borrower, the
 * original borrower account credited exactly the principal and the loan vault debited exactly the principal. Anything
 * less is not a refund proof. Never applied to a transaction found for a different loan.
 */
export function returnTransactionProof(loan: Loan, tx: ReceiptTransaction, trustedDesk?: Config): { ok: boolean; credit: bigint | null } {
  const bound = receiptReturnAccounts(loan, trustedDesk)
  if (!bound) return { ok: false, credit: null }
  const [, , , , , borrowerAta, vault] = bound
  const amount = (list: TokenBalance[], key: string) => {
    const i = tx.accountKeys.indexOf(key)
    const entry = list.find((b) => b.accountIndex === i && b.mint === loan.mint)
    return i >= 0 && entry && /^\d{1,20}$/.test(entry.uiTokenAmount.amount) ? BigInt(entry.uiTokenAmount.amount) : null
  }
  const before = amount(tx.pre, borrowerAta)
  const after = amount(tx.post, borrowerAta)
  const credit = before !== null && after !== null ? after - before : null
  const vaultBefore = amount(tx.pre, vault)
  const vaultAfter = amount(tx.post, vault)
  const principal = BigInt(loan.principalRaw)
  const ok =
    tx.err === null &&
    tx.accountKeys.includes(loan.programId) &&
    bound.every((key) => tx.accountKeys.includes(key)) &&
    tx.signers.includes(loan.worker) &&
    !tx.signers.includes(loan.borrower) &&
    tx.instructions.some(
      (ix) =>
        ix.program === loan.programId &&
        ix.data.length === 1 &&
        ix.data[0] === 5 &&
        ix.accounts.length === bound.length &&
        bound.every((key, index) => ix.accounts[index] === key),
    ) &&
    credit === principal &&
    vaultBefore !== null &&
    vaultAfter !== null &&
    vaultBefore - vaultAfter === principal
  return { ok, credit }
}

/** Verify history separately from today's unit pointer and vault balance. */
export async function checkReceipt(r: RecordedReturn, source: ReceiptSource): Promise<ReceiptCheck[]> {
  const { assetId, loanId } = r.loan
  const [loan, settled, tx] = await Promise.all([
    source.getLoan(assetId, loanId),
    source
      .verifySettled(assetId, loanId)
      .catch(() => ({ ok: false, detail: 'Could not read the current unit and vault.' })),
    source.getTransaction(r.signature),
  ])

  const fields: (keyof Loan)[] = [
    'status',
    'returnedAt',
    'borrower',
    'principalRaw',
    'mint',
    'termsDigest',
    'programId',
  ]
  const differs = loan ? fields.filter((f) => String(loan[f]) !== String(r.loan[f])) : fields
  const checks: ReceiptCheck[] = [
    {
      id: 'loan',
      label: 'Loan account reads RETURNED',
      ok: !!loan && differs.length === 0,
      detail: !loan
        ? 'The loan account was not found.'
        : differs.length
          ? `Differs: ${differs.join(', ')}.`
          : 'Status, time, borrower, amount, token and terms match.',
    },
    { id: 'settled', label: 'Current unit and vault', ok: settled.ok, detail: settled.detail },
  ]

  if (!tx) {
    checks.push({ id: 'transaction', label: 'Return transaction', ok: false, detail: 'Not found as finalized.' })
    return checks
  }
  const bound = loan && !differs.length ? receiptReturnAccounts(loan) : null
  const proof = bound && bound[5] === r.borrowerAta && bound[6] === r.vault ? returnTransactionProof(r.loan, tx) : null
  const ok = !!proof?.ok
  checks.push({
    id: 'transaction',
    label: 'Return transaction credited the original borrower',
    ok,
    detail:
      tx.err !== null
        ? 'The transaction failed.'
        : ok
          ? `Finalized worker return. Original account +${proof!.credit} atomic units (expected ${r.loan.principalRaw}), vault debit ${r.loan.principalRaw}.`
          : 'Finalized metadata did not establish the expected worker instruction and exact token movement.',
  })
  return checks
}

/** A read-only gateway for the public pilot desk, whatever the app's own signing configuration is. */
export function receiptSource(): ReceiptSource | null {
  const setup = parseChainSetup(pilot)
  if (setup.status !== 'ready') return null
  const readOnly: ReadyChainSetup = {
    ...setup,
    signingEnabled: false,
    config: { ...setup.config, signingEnabled: false },
  }
  let gateway: ChainGateway
  let connection: Connection
  try {
    connection = new Connection(readOnly.rpcUrl, 'finalized')
    gateway = new ChainGateway(readOnly, connection)
  } catch {
    return null
  }
  return {
    getLoan: (assetId, loanId) => gateway.client.getLoan(assetId, loanId),
    verifySettled: (assetId, loanId) => gateway.verifyReturn({ assetId, loanId }, null),
    getTransaction: (signature) => readReceiptTransaction(connection, signature),
  }
}

/** A finalized transaction reduced to the facts the strict proof needs. Null when not found as finalized. */
export async function readReceiptTransaction(
  connection: Connection,
  signature: string,
): Promise<ReceiptTransaction | null> {
  const tx = await connection.getTransaction(signature, { commitment: 'finalized', maxSupportedTransactionVersion: 0 })
  if (!tx?.meta) return null
  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses })
  const accountKeys = Array.from({ length: keys.length }, (_, i) => keys.get(i)!.toBase58())
  return {
    err: tx.meta.err ?? null,
    accountKeys,
    signers: accountKeys.filter((_, index) => tx.transaction.message.isAccountSigner(index)),
    instructions: tx.transaction.message.compiledInstructions.map((ix) => ({
      program: accountKeys[ix.programIdIndex],
      accounts: ix.accountKeyIndexes.map((index) => accountKeys[index]),
      data: ix.data,
    })),
    pre: (tx.meta.preTokenBalances ?? []) as TokenBalance[],
    post: (tx.meta.postTokenBalances ?? []) as TokenBalance[],
  }
}
