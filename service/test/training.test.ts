import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { Keypair } from '@solana/web3.js';
import { createTrainingApp, TrainingError } from '../src/training.js';

test('training endpoints pass only their bounded request fields and keep invitations out of responses', async () => {
  const code = randomBytes(16).toString('hex');
  const borrower = Keypair.generate().publicKey.toBase58();
  const session = { assetId: 'TR-01', loanId: 'a'.repeat(64) };
  let prepared = 0;
  const app = createTrainingApp({
    prepare: async (invite, wallet) => {
      assert.equal(invite, code);
      assert.equal(wallet, borrower);
      prepared++;
      return session;
    },
    refund: async () => { throw new TrainingError('PENDING', 'Fund the deposit first.', 409); },
  });
  const post = (action: string, body: object) => app.request(`http://localhost/v1/training/${action}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal((await post('prepare', { code, borrower, amount: '3' })).status, 400);
  assert.equal((await post('prepare', { code, borrower, mint: 'x'.repeat(1024) })).status, 413);
  assert.equal(prepared, 0);
  const preparedResponse = await post('prepare', { code, borrower });
  assert.equal(preparedResponse.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await preparedResponse.json(), session);
  assert.equal(prepared, 1);
  const refund = await post('refund', { code, borrower, loanId: session.loanId });
  assert.equal(refund.status, 409);
  assert.deepEqual(await refund.json(), { error: { code: 'PENDING', message: 'Fund the deposit first.' } });
});
