const assert = require('node:assert/strict');
const { Keypair, PublicKey } = require('@solana/web3.js');
const { RuntimeBridge } = require('./runtime-bridge.cjs');
const { seedPractice, sendChecked, tokenBalance } = require('../scripts/practice.cjs');
const sample = require('../exports/sample-local.json');

async function main() {
  const rpc = new RuntimeBridge();
  try {
    const [admin, worker, borrower] = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
    const progress = [];
    for (const wallet of [admin, worker, borrower]) await rpc.requestAirdrop(wallet.publicKey, 10_000_000_000);
    const seeded = await seedPractice(rpc, { programId: sample.programId, genesisHash: await rpc.getGenesisHash(),
      cluster: 'localnet', admin, worker, borrower, onProgress: event => progress.push(event) });
    const { client, config, loan, source, vault, principal } = seeded;
    assert.equal(progress.filter(event => event.stage === 'mint_planned').length, 2);
    assert.equal(progress.find(event => event.stage === 'desk_planned').config.signingEnabled, false);
    assert.equal(progress.find(event => event.stage === 'loan_planned').offer.loanId, loan.loanId);
    assert.equal(progress.filter(event => event.stage === 'submitted').length, progress.filter(event => event.stage === 'confirmed').length);
    assert.equal(progress.some(event => event.stage === 'confirmed' && event.signature === seeded.fundSignature), true);
    assert.notEqual(worker.publicKey.toBase58(), borrower.publicKey.toBase58());
    assert.equal((await client.getActiveLoan('PB-07')).loanId, loan.loanId);
    const refund = await client.returnLoan('PB-07', loan.loanId);
    assert.deepEqual(refund.keys.filter(k => k.isSigner).map(k => k.pubkey.toBase58()), [worker.publicKey.toBase58()]);
    const returnedSignature = await sendChecked(rpc, worker, [refund]);
    const returned = await client.getLoan('PB-07', loan.loanId);
    assert.equal(returned.status, 'RETURNED'); assert.ok(returned.returnedAt);
    assert.equal(await client.getActiveLoan('PB-07'), null);
    const borrowerFinal = await tokenBalance(rpc, source, new PublicKey(config.mints.DEMO_SKR), borrower.publicKey);
    const vaultFinal = await tokenBalance(rpc, vault, new PublicKey(config.mints.DEMO_SKR), client.loanAddress('PB-07', loan.loanId));
    assert.equal(borrowerFinal - seeded.borrowerAfter, principal);
    assert.equal(seeded.vaultAfter - vaultFinal, principal); assert.equal(vaultFinal, 0n);
    await assert.rejects(sendChecked(rpc, worker, [refund]), /Custom\(6003\)/);
    await assert.rejects(client.returnLoan('PB-07', loan.loanId), error => error.code === 'STATE_INVALID');
    assert.equal(await tokenBalance(rpc, source, new PublicKey(config.mints.DEMO_SKR), borrower.publicKey), borrowerFinal);
    console.log(JSON.stringify({ proof: 'LOCAL ONLY: independent Node client -> actual Linux SBF/SPL LiteSVM',
      cluster: config.cluster, borrowerSignedReturn: false, initialBorrowerRaw: (principal * 2n).toString(),
      fundedBorrowerRaw: seeded.borrowerAfter.toString(), fundedVaultRaw: seeded.vaultAfter.toString(),
      finalBorrowerRaw: borrowerFinal.toString(), finalVaultRaw: vaultFinal.toString(),
      finalStatus: returned.status, activeLoan: null, retry: 'rejected without second credit',
      localFundSignature: seeded.fundSignature, localReturnSignature: returnedSignature }, null, 2));
  } finally { await rpc.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
