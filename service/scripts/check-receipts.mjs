import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
import { loanReader } from '../dist/src/loans.js';
import { canonicalAta, ReturnDeskClient, TOKEN_PROGRAM } from '../dist/src/generated/chain-client.js';
import { devnetRead } from '../dist/src/market.js';

const [manifestPath, returnPath] = process.argv.slice(2);
if (!manifestPath || !returnPath) throw new Error('Usage: node scripts/check-receipts.mjs PUBLIC_MANIFEST PUBLIC_RETURN_RECEIPT');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const receipt = JSON.parse(readFileSync(returnPath, 'utf8'));
const read = loanReader(manifest.config);
const amount = z.string().regex(/^(0|[1-9]\d{0,19})$/);
const balance = z.object({ accountIndex: z.number().int().nonnegative(), mint: z.string(), owner: z.string(),
  programId: z.string(), uiTokenAmount: z.object({ amount, decimals: z.literal(6) }) });
const slot = z.number().int().positive().safe();
const transaction = z.object({ slot, blockTime: slot,
  transaction: z.object({ signatures: z.array(z.string()), message: z.object({
    accountKeys: z.array(z.object({ pubkey: z.string(), signer: z.boolean(), writable: z.boolean() })),
    instructions: z.array(z.object({ programId: z.string(), accounts: z.array(z.string()).optional(), data: z.string().optional() })),
  }) }), meta: z.object({ err: z.null(), preTokenBalances: z.array(balance), postTokenBalances: z.array(balance) }),
}).nullable();
let phase = 'pinned examples';
try {
  const older = receipt.loan, later = manifest.loan;
  assert.notEqual(older.loanId, later.loanId);
  assert.equal(older.assetId, later.assetId);
  assert.equal(older.borrower, later.borrower);
  assert.ok(Date.parse(older.returnedAt) < Date.parse(later.fundedAt));
  const client = new ReturnDeskClient({}, { ...manifest.config, signingEnabled: false });
  const oldLoan = client.loanAddress(older.assetId, older.loanId);
  const newLoan = client.loanAddress(later.assetId, later.loanId);
  assert.ok(!oldLoan.equals(newLoan));
  const mint = new PublicKey(older.mint);
  const destination = canonicalAta(new PublicKey(older.borrower), mint).toBase58();
  const vault = client.vaultAddress(oldLoan).toBase58();
  assert.equal(destination, receipt.borrowerAta);
  assert.equal(vault, receipt.vault);

  phase = 'finalized receipt A';
  const a = await read(older.assetId, older.loanId);
  assert.equal(a.loan?.status, 'RETURNED');
  assert.deepEqual(a.loan, older);

  phase = 'finalized return transaction';
  const tx = await devnetRead('getTransaction', [receipt.signature, {
    commitment: 'finalized', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0,
  }], transaction, fetch, 4000);
  assert.ok(tx && tx.slot <= a.slot);
  assert.equal(tx.transaction.signatures[0], receipt.signature);
  assert.equal(tx.blockTime * 1000, Date.parse(a.loan.returnedAt));
  const { accountKeys, instructions } = tx.transaction.message;
  assert.deepEqual(accountKeys.filter(key => key.signer).map(key => key.pubkey), [older.worker]);
  const returns = instructions.filter(ix => ix.programId === older.programId && ix.data === '6'); // base58 of ABI tag byte 5
  assert.equal(returns.length, 1);
  assert.deepEqual(returns[0].accounts, [older.worker, manifest.config.deskAddress, client.assetAddress(older.assetId).toBase58(),
    oldLoan.toBase58(), older.mint, destination, vault, TOKEN_PROGRAM.toBase58()]);
  function balances(address, owner, before, after) {
    const index = accountKeys.findIndex(key => key.pubkey === address && key.writable);
    assert.ok(index >= 0);
    function exact(entries, expected) {
      const matches = entries.filter(entry => entry.accountIndex === index);
      assert.equal(matches.length, 1);
      const [entry] = matches;
      assert.equal(entry.mint, older.mint);
      assert.equal(entry.owner, owner);
      assert.equal(entry.programId, TOKEN_PROGRAM.toBase58());
      assert.equal(entry.uiTokenAmount.amount, expected);
      return BigInt(entry.uiTokenAmount.amount);
    }
    return exact(tx.meta.postTokenBalances, after) - exact(tx.meta.preTokenBalances, before);
  }
  const borrowerCredit = balances(destination, older.borrower, receipt.before, receipt.after);
  const vaultDebit = -balances(vault, oldLoan.toBase58(), receipt.vaultBefore, receipt.vaultAfter);
  assert.equal(receipt.vaultAfter, '0');
  assert.equal(borrowerCredit, BigInt(a.loan.principalRaw));
  assert.equal(vaultDebit, borrowerCredit);
  console.log(JSON.stringify({ label: 'prior-return', commitment: a.commitment, status: a.loan.status, slot: a.slot,
    observedAt: a.observedAt, transactionSlot: tx.slot, borrowerCreditRaw: String(borrowerCredit), vaultDebitRaw: String(vaultDebit) }));

  phase = 'finalized receipt B and asset pointer';
  const b = await read(later.assetId, later.loanId);
  assert.ok(b.loan && ['ACTIVE', 'RETURNED'].includes(b.loan.status));
  assert.deepEqual({ ...b.loan, status: later.status, returnedAt: later.returnedAt }, later);
  const current = await read(later.assetId);
  assert.ok(current.slot >= b.slot);
  assert.notEqual(current.loan?.loanId, older.loanId);
  assert.equal(current.loan?.loanId === later.loanId, b.loan.status === 'ACTIVE');
  if (b.loan.status === 'ACTIVE') assert.deepEqual(current.loan, b.loan);
  console.log(JSON.stringify({ label: 'prepared', commitment: b.commitment, status: b.loan.status, slot: b.slot,
    observedAt: b.observedAt, dueAt: b.loan.dueAt, pointerSlot: current.slot,
    pointer: current.loan ? current.loan.loanId === later.loanId ? 'B' : 'another receipt' : 'clear' }));
} catch (error) {
  console.error(`Public receipt check failed at ${phase} (${error.code ?? error.name})`);
  process.exitCode = 1;
}
