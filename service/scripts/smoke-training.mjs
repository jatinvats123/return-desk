// Runs the HTTP protocol and signed transactions against the existing LiteSVM/SPL bridge, with ephemeral keys.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Keypair, PublicKey } from '@solana/web3.js';
import { canonicalAta, deriveDesk, DEVNET_GENESIS, ReturnDeskClient, tokenAmount } from '../dist/src/generated/chain-client.js';
import { createTrainingApp, createTrainingDesk, inviteDigest, sendTrainingTransaction } from '../dist/src/training.js';
import { provisionTrainingDesk } from './training-devnet.mjs';

const python = process.env.TRAINING_TEST_PYTHON ?? 'python';
const bridge = fileURLToPath(new URL('../../chain/scripts/litesvm_bridge.py', import.meta.url));
const chain = fileURLToPath(new URL('../../chain/', import.meta.url));
const inDocker = process.argv.includes('--docker');
const command = inDocker ? 'docker' : python;
const args = inDocker ? [
  'run', '--rm', '-i', '--network', 'none', '--mount', `type=bind,source=${chain},target=/work,readonly`,
  '--workdir', '/work', '--env', 'PYTHONPATH=/work/.cache/python-linux',
  'python@sha256:5f0cc9bc924d72614831d2b1575de5d7c4114609a0d42ca60dfc2f0abca10dd6', 'python', '-B', '-u', 'scripts/litesvm_bridge.py',
] : ['-B', '-u', bridge];
const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
const pending = new Map();
let callId = 0;
const fail = error => { for (const request of pending.values()) request.reject(error); };
child.once('error', fail);
child.once('exit', code => fail(new Error(`Local runtime exited ${code}`)));
createInterface({ input: child.stdout }).on('line', line => {
  const result = JSON.parse(line);
  const request = pending.get(result.id);
  if (!request) return;
  result.error ? request.reject(new Error(result.error)) : request.resolve(result.result);
});
function call(method, ...params) {
  const id = ++callId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Local request timed out: ${method}`)), 10_000);
    const complete = fn => value => { clearTimeout(timer); pending.delete(id); fn(value); };
    pending.set(id, { resolve: complete(resolve), reject: complete(reject) });
    child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
  });
}

try {
  // The runtime's genesis is synthetic. Map it only in this in-process test so production devnet checks stay enabled.
  assert.notEqual(await call('getGenesisHash'), DEVNET_GENESIS);
  const rpc = {
    getGenesisHash: async () => DEVNET_GENESIS,
    getAccountInfo: async key => {
      const info = await call('getAccountInfo', key.toBase58());
      return info && { ...info, owner: new PublicKey(info.owner), data: Buffer.from(info.data, 'base64') };
    },
    getMinimumBalanceForRentExemption: size => call('getMinimumBalanceForRentExemption', size),
    getLatestBlockhash: () => call('getLatestBlockhash'),
    sendRawTransaction: bytes => call('sendTransaction', Buffer.from(bytes).toString('base64')),
    confirmTransaction: async ({ signature }) => {
      const { value: [status] } = await call('getSignatureStatuses', [signature]);
      assert.equal(status.confirmationStatus, 'finalized');
      return { value: { err: status.err } };
    },
  };
  const [admin, worker, skr, usdc, borrower, other] = Array.from({ length: 6 }, () => Keypair.generate());
  const program = new PublicKey(createHash('sha256').update('Return Desk local program v1').digest());
  const config = {
    cluster: 'devnet', genesisHash: DEVNET_GENESIS, practice: true, signingEnabled: true, programId: program.toBase58(),
    deskId: 'training', deskAuthority: admin.publicKey.toBase58(), deskAddress: deriveDesk(program, admin.publicKey, 'training').toBase58(),
    worker: worker.publicKey.toBase58(), mints: { DEMO_SKR: skr.publicKey.toBase58(), DEMO_USDC: usdc.publicKey.toBase58() },
  };
  const pilot = { ...config, deskId: 'desk1', deskAuthority: other.publicKey.toBase58(), worker: Keypair.generate().publicKey.toBase58(),
    deskAddress: deriveDesk(program, other.publicKey, 'desk1').toBase58(),
    mints: { DEMO_SKR: Keypair.generate().publicKey.toBase58(), DEMO_USDC: Keypair.generate().publicKey.toBase58() } };
  const code = randomBytes(16).toString('hex');
  const assetId = 'TR-01';
  await call('requestAirdrop', admin.publicKey.toBase58(), 100_000_000);
  await provisionTrainingDesk({ rpc, pilot, config, invites: [{ assetId }], admin, worker, skr, usdc });
  const makeApp = () => createTrainingApp(createTrainingDesk({
    rpc, pilot, config, worker, invites: [{ assetId, digest: inviteDigest(code) }], clock: () => 1_800_000_000_000,
  }));
  let app = makeApp();
  const send = (action, body) => app.request(`http://localhost/v1/training/${action}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const request = { code, borrower: borrower.publicKey.toBase58() };
  assert.equal(await rpc.getAccountInfo(borrower.publicKey), null);
  const prepared = await send('prepare', request);
  assert.equal(prepared.status, 200, prepared.ok ? undefined : await prepared.text());
  const session = await prepared.json();
  assert.equal(session.assetId, assetId);
  assert.equal((await send('prepare', { ...request, borrower: Keypair.generate().publicKey.toBase58() })).status, 409);
  assert.equal((await send('refund', { ...request, loanId: session.loanId })).status, 409);
  assert.equal((await send('refund', { ...request, loanId: '1'.repeat(64) })).status, 403);
  const client = new ReturnDeskClient(rpc, config);
  const source = canonicalAta(borrower.publicKey, skr.publicKey);
  const vault = client.vaultAddress(client.loanAddress(assetId, session.loanId));
  const balance = async (account, owner) => tokenAmount(await rpc.getAccountInfo(account), skr.publicKey, owner);
  const principal = 5_000_000_000n;
  assert.equal(await balance(source, borrower.publicKey), principal);
  assert.ok((await rpc.getAccountInfo(borrower.publicKey)).lamports > 0);
  app = makeApp(); // A restarted worker recovers the same offer from chain.
  assert.deepEqual(await (await send('prepare', request)).json(), session);
  assert.equal(await balance(source, borrower.publicKey), principal);

  const offered = await client.getLoan(assetId, session.loanId);
  const fund = await client.fundLoan(assetId, session.loanId, request.borrower, offered.termsDigest);
  await sendTrainingTransaction(rpc, borrower, [fund]);
  assert.equal(await balance(source, borrower.publicKey), 0n);
  assert.equal(await balance(vault, client.loanAddress(assetId, session.loanId)), principal);
  assert.equal((await client.getLoan(assetId, session.loanId)).status, 'ACTIVE');
  const refund = await send('refund', { ...request, loanId: session.loanId });
  assert.equal(refund.status, 200, refund.ok ? undefined : await refund.text());
  assert.equal((await client.getLoan(assetId, session.loanId)).status, 'RETURNED');
  assert.equal(await client.getActiveLoan(assetId), null);
  assert.equal(await balance(vault, client.loanAddress(assetId, session.loanId)), 0n);
  assert.equal(await balance(source, borrower.publicKey), principal);
  assert.equal((await send('refund', { ...request, loanId: session.loanId })).status, 200);
  assert.equal(await balance(source, borrower.publicKey), principal);
  console.log('LiteSVM round trip passed: sponsor once, borrower signs, worker refunds, exact debit and credit, duplicate unchanged.');
} finally {
  child.stdin.end();
}
