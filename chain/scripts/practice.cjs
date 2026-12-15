// Practice assets only. Shared by the seed command and independent runtime smoke.
const { randomBytes } = require('node:crypto');
const { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } = require('@solana/web3.js');
const { ReturnDeskClient, TOKEN_PROGRAM, ASSOCIATED_TOKEN_PROGRAM, DEVNET_GENESIS, PUBLIC_GENESIS, canonicalAta, deriveDesk, tokenAmount, termsDigest } = require('../dist/exports/client.js');
const meta = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
const instruction = (data, keys, programId = TOKEN_PROGRAM) => new TransactionInstruction({ programId, data, keys });
const amountBytes = amount => { const b = Buffer.alloc(8); b.writeBigUInt64LE(amount); return b; };

async function sendChecked(rpc, payer, instructions, extra = [], onProgress = () => {}) {
  const latest = await rpc.getLatestBlockhash('finalized');
  const tx = new Transaction({ feePayer: payer.publicKey, ...latest }).add(...instructions);
  tx.sign(payer, ...extra);
  const signature = await rpc.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  await onProgress({ stage: 'submitted', signature });
  // Poll HTTP status, then callers reconcile the actual accounts and balances.
  for (let attempt = 0; attempt < 30; attempt++) {
    const { value } = await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true });
    if (value[0]?.err) throw new Error(`Practice transaction failed: ${JSON.stringify(value[0].err)}`);
    if (value[0]?.confirmationStatus === 'finalized') {
      await onProgress({ stage: 'confirmed', signature }); return signature;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Practice transaction pending reconciliation: ${signature}`);
}

async function createMint(rpc, admin, onProgress) {
  const mint = Keypair.generate();
  await onProgress({ stage: 'mint_planned', mint: mint.publicKey.toBase58() });
  const create = SystemProgram.createAccount({ fromPubkey: admin.publicKey, newAccountPubkey: mint.publicKey,
    lamports: await rpc.getMinimumBalanceForRentExemption(82), space: 82, programId: TOKEN_PROGRAM });
  // InitializeMint2: six decimals, temporary practice mint authority, no freeze authority.
  const initialize = instruction(Buffer.concat([Buffer.from([20, 6]), admin.publicKey.toBuffer(), Buffer.from([0])]), [meta(mint.publicKey, true)]);
  await sendChecked(rpc, admin, [create, initialize], [mint], onProgress);
  return mint.publicKey;
}
async function tokenBalance(rpc, address, mint, owner) {
  const account = await rpc.getAccountInfo(address, 'finalized');
  if (!account) throw new Error('Practice token account missing');
  return tokenAmount(account, mint, owner);
}

async function seedPractice(rpc, { programId, genesisHash, cluster, admin, worker, borrower, deskId = 'desk1', onProgress = () => {} }) {
  if (new Set([admin.publicKey.toBase58(), worker.publicKey.toBase58(), borrower.publicKey.toBase58()]).size !== 3)
    throw new Error('Use distinct practice administrator, operator and borrower');
  const program = new PublicKey(programId);
  if (program.equals(SystemProgram.programId)) throw new Error('Invalid practice program');
  if (!(cluster === 'devnet' ? genesisHash === DEVNET_GENESIS : cluster === 'localnet' && !PUBLIC_GENESIS.includes(genesisHash))
    || await rpc.getGenesisHash() !== genesisHash) throw new Error('Practice cluster/genesis mismatch');
  if (!(await rpc.getAccountInfo(program, 'finalized'))?.executable) throw new Error('Practice program is not executable');
  const deskAddress = deriveDesk(program, admin.publicKey, deskId);
  if (await rpc.getAccountInfo(deskAddress, 'finalized')) throw new Error('Use a fresh isolated practice desk; do not overwrite an existing desk');
  const send = (payer, instructions, extra = []) => sendChecked(rpc, payer, instructions, extra, onProgress);
  const mints = [await createMint(rpc, admin, onProgress), await createMint(rpc, admin, onProgress)];
  const config = { cluster, programId, genesisHash, deskId, deskAuthority: admin.publicKey.toBase58(),
    deskAddress: deskAddress.toBase58(), worker: worker.publicKey.toBase58(),
    mints: { DEMO_SKR: mints[0].toBase58(), DEMO_USDC: mints[1].toBase58() }, practice: true, signingEnabled: true };
  const client = new ReturnDeskClient(rpc, config);
  await onProgress({ stage: 'desk_planned', config: { ...config, signingEnabled: false } });
  await client.verifyNetwork();
  await send(admin, [client.initializeDesk()]);
  await send(admin, [await client.registerAsset('PB-07')]);
  const source = canonicalAta(borrower.publicKey, mints[0]);
  const createAta = instruction(Buffer.from([1]), [meta(admin.publicKey, true, true), meta(source, true), meta(borrower.publicKey),
    meta(mints[0]), meta(SystemProgram.programId), meta(TOKEN_PROGRAM)], ASSOCIATED_TOKEN_PROGRAM);
  const principal = 5_000_000_000n;
  const mintTo = instruction(Buffer.concat([Buffer.from([7]), amountBytes(principal * 2n)]),
    [meta(mints[0], true), meta(source, true), meta(admin.publicKey, false, true)]);
  await send(admin, [createAta, mintTo]);
  // Revoke both mint authorities; neither minted token can become a genuine asset.
  for (const mint of mints) await send(admin, [instruction(Buffer.from([6, 0, 0]),
    [meta(mint, true), meta(admin.publicKey, false, true)])]);
  const loanId = randomBytes(32).toString('hex');
  const offer = { assetId: 'PB-07', loanId, borrower: borrower.publicKey.toBase58(), mint: mints[0].toBase58(),
    principalRaw: principal.toString(), termHours: 4, quoteExpiresAt: '2027-01-15T08:10:00Z', policyVersion: 'isolated-practice-v1' };
  // A devnet offer uses actual current UTC; the local clock is fixed and labeled.
  if (cluster === 'devnet') offer.quoteExpiresAt = new Date(Math.floor(Date.now() / 1000) * 1000 + 300_000).toISOString();
  await onProgress({ stage: 'loan_planned', offer, loan: client.loanAddress(offer.assetId, loanId).toBase58(),
    vault: client.vaultAddress(client.loanAddress(offer.assetId, loanId)).toBase58(), borrowerAta: source.toBase58() });
  await send(worker, [await client.createOffer(offer)]);
  const offered = await client.getLoan(offer.assetId, loanId);
  if (offered?.termsDigest !== termsDigest(config, client.assetAddress(offer.assetId), offer)) throw new Error('Offered terms mismatch');
  const fund = await client.fundLoan(offer.assetId, loanId, borrower.publicKey.toBase58(), offered.termsDigest);
  const fundSignature = await send(borrower, [fund]);
  const loan = await client.getLoan(offer.assetId, loanId);
  const vault = client.vaultAddress(client.loanAddress(offer.assetId, loanId));
  const borrowerAfter = await tokenBalance(rpc, source, mints[0], borrower.publicKey);
  const vaultAfter = await tokenBalance(rpc, vault, mints[0], client.loanAddress(offer.assetId, loanId));
  if (loan?.status !== 'ACTIVE' || borrowerAfter !== principal || vaultAfter !== principal) throw new Error('Funding reconciliation failed');
  return { client, config, loan, source, vault, principal, fundSignature, borrowerAfter, vaultAfter };
}
module.exports = { seedPractice, sendChecked, tokenBalance };
