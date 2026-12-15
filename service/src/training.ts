import { createHash, timingSafeEqual } from 'node:crypto';
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  ASSOCIATED_TOKEN_PROGRAM, canonicalAta, DEVNET_GENESIS, ReturnDeskClient, TOKEN_PROGRAM, tokenAmount,
  type Config, type Loan,
} from './generated/chain-client.js';

export const TRAINING_DESK = 'training';
export const TRAINING_POLICY = 'training-fixed-v1';
export const TRAINING_PRINCIPAL = '5000000000';
export const TRAINING_ASSET = /^TR-(0[1-9]|10)$/;
const OFFER_MS = 20 * 60_000;
const MAX_STARTER_LAMPORTS = 5_000_000;
const keySchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
const inviteSchema = z.string().regex(/^[0-9a-f]{32}$/);
const requestSchema = z.object({ code: inviteSchema, borrower: keySchema }).strict();
const returnSchema = requestSchema.extend({ loanId: z.string().regex(/^[0-9a-f]{64}$/) });
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const inviteDigest = (code: string) => sha256(`rd:training:invite:v1:${inviteSchema.parse(code)}`);

type Invite = { assetId: string; digest: string };
type Session = { assetId: string; loanId: string };
type TrainingErrorCode = 'INVALID' | 'UNAVAILABLE' | 'USED' | 'EXPIRED' | 'PENDING';
export class TrainingError extends Error {
  constructor(readonly code: TrainingErrorCode, message: string, readonly status: 400 | 403 | 409 | 429 | 503) {
    super(message);
  }
}

export function validateTrainingDesk(config: Config, pilot: Config) {
  if (config.cluster !== 'devnet' || config.genesisHash !== DEVNET_GENESIS ||
      config.deskId !== TRAINING_DESK || config.signingEnabled !== true || config.practice !== true ||
      config.programId !== pilot.programId) throw new Error('Expected the existing program and an isolated devnet training desk.');
  const roles = [config.deskAuthority, config.deskAddress, config.worker, ...Object.values(config.mints)];
  const pilotKeys = [pilot.deskAuthority, pilot.deskAddress, pilot.worker, ...Object.values(pilot.mints)];
  if (new Set(roles).size !== 5 || roles.some(role => pilotKeys.includes(role)))
    throw new Error('The training worker, desk, administrator and both mints must be distinct from the pilot.');
}

export function createTrainingAta(payer: PublicKey, owner: PublicKey, mint: PublicKey) {
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM,
    data: Buffer.from([1]), // Idempotent ATA creation.
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: canonicalAta(owner, mint), isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
    ],
  });
}

function starterTokens(worker: PublicKey, borrower: PublicKey, mint: PublicKey) {
  const data = Buffer.alloc(10);
  data[0] = 12; // TransferChecked.
  data.writeBigUInt64LE(BigInt(TRAINING_PRINCIPAL), 1);
  data[9] = 6;
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    data,
    keys: [
      { pubkey: canonicalAta(worker, mint), isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: canonicalAta(borrower, mint), isSigner: false, isWritable: true },
      { pubkey: worker, isSigner: true, isWritable: false },
    ],
  });
}

type TrainingRpc = Pick<Connection, 'getGenesisHash' | 'getAccountInfo' | 'getMinimumBalanceForRentExemption' |
  'getLatestBlockhash' | 'sendRawTransaction' | 'confirmTransaction'>;

export async function sendTrainingTransaction(
  rpc: Pick<TrainingRpc, 'getLatestBlockhash' | 'sendRawTransaction' | 'confirmTransaction'>,
  payer: Keypair, instructions: TransactionInstruction[], extra: Keypair[] = [],
) {
  const lifetime = await rpc.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: payer.publicKey, ...lifetime }).add(...instructions);
  tx.sign(payer, ...extra);
  const signature = await rpc.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 2 });
  const confirmation = await rpc.confirmTransaction({
    signature, ...lifetime, abortSignal: AbortSignal.timeout(35_000),
  }, 'finalized');
  if (confirmation.value.err) throw new Error('Training transaction failed.');
  return signature;
}

export function createTrainingDesk(
  { rpc, config, pilot, worker, invites, clock = Date.now }:
  { rpc: TrainingRpc; config: Config; pilot: Config; worker: Keypair; invites: Invite[]; clock?: () => number },
) {
  validateTrainingDesk(config, pilot);
  if (worker.publicKey.toBase58() !== config.worker) throw new Error('Training worker key differs from the manifest.');
  if (invites.length < 1 || invites.length > 10 ||
      invites.some(i => !TRAINING_ASSET.test(i.assetId) || !/^[0-9a-f]{64}$/.test(i.digest)) ||
      new Set(invites.map(i => i.assetId)).size !== invites.length ||
      new Set(invites.map(i => i.digest)).size !== invites.length) throw new Error('Use one distinct invitation per training asset.');

  const client = new ReturnDeskClient(rpc, config);
  const mint = new PublicKey(config.mints.DEMO_SKR);
  const busy = new Set<string>();
  const identify = (code: string, address: string) => {
    const supplied = Buffer.from(inviteDigest(code), 'hex');
    const invite = invites.find(i => timingSafeEqual(Buffer.from(i.digest, 'hex'), supplied));
    if (!invite) throw new TrainingError('INVALID', 'This training invitation is unknown.', 403);
    let borrower: PublicKey;
    try { borrower = new PublicKey(address); }
    catch { throw new TrainingError('INVALID', 'Invalid devnet borrower address.', 400); }
    if (!PublicKey.isOnCurve(borrower.toBytes()) || [config.worker, config.deskAuthority, pilot.worker, pilot.deskAuthority].includes(address))
      throw new TrainingError('INVALID', 'Use a separate devnet borrower wallet.', 400);
    const firstId = sha256(`rd:training:first:v1:${config.deskAddress}:${invite.digest}`);
    const renewalId = sha256(`rd:training:renew:v1:${firstId}`);
    return { borrower, assetId: invite.assetId, firstId, renewalId };
  };

  const exclusive = async <T>(assetId: string, run: () => Promise<T>) => {
    if (busy.has(assetId) || busy.size >= 3) throw new TrainingError('PENDING', 'Training desk is checking a transaction. Try again shortly.', 429);
    busy.add(assetId);
    try { return await run(); } finally { busy.delete(assetId); }
  };

  function bound(loan: Loan, borrower: PublicKey) {
    if (loan.borrower !== borrower.toBase58())
      throw new TrainingError('USED', 'This invitation has already been claimed by another wallet.', 409);
    if (loan.mint !== mint.toBase58() || loan.principalRaw !== TRAINING_PRINCIPAL ||
        loan.termHours !== 4 || loan.policyVersion !== TRAINING_POLICY)
      throw new TrainingError('UNAVAILABLE', 'Training terms could not be verified.', 503);
  }

  return {
    prepare: async (code: string, address: string): Promise<Session> => {
      const { borrower, assetId, firstId, renewalId } = identify(code, address);
      return exclusive(assetId, async () => {
        const first = await client.getLoan(assetId, firstId);
        if (first) {
          bound(first, borrower);
          if (first.status !== 'OFFERED' || Date.parse(first.quoteExpiresAt) > clock())
            return { assetId, loanId: firstId };
          const renewal = await client.getLoan(assetId, renewalId);
          if (renewal) {
            bound(renewal, borrower);
            if (renewal.status === 'OFFERED' && Date.parse(renewal.quoteExpiresAt) <= clock())
              throw new TrainingError('EXPIRED', 'The replacement offer expired. Ask for another training invitation.', 409);
            return { assetId, loanId: renewalId };
          }
        }
        const loanId = first ? renewalId : firstId;
        const offer = await client.createOffer({
          assetId, loanId, borrower: address, mint: mint.toBase58(), principalRaw: TRAINING_PRINCIPAL,
          termHours: 4, quoteExpiresAt: new Date(Math.floor((clock() + OFFER_MS) / 1000) * 1000).toISOString(),
          policyVersion: TRAINING_POLICY,
        });
        const instructions = [offer];
        if (!first) {
          // A deterministic loan account can only be created once. Provisioning is in the same atomic
          // transaction, so retrying after a timeout or from another instance cannot sponsor twice.
          const state = await rpc.getAccountInfo(mint, 'finalized');
          if (!state?.owner.equals(TOKEN_PROGRAM) || state.data.length !== 82 || state.data.readUInt32LE(0) !== 0 ||
              state.data.readUInt32LE(46) !== 0 || state.data[44] !== 6 || state.data[45] !== 1)
            throw new TrainingError('UNAVAILABLE', 'Training mint must have a fixed supply and no freeze authority.', 503);
          const lamports = await rpc.getMinimumBalanceForRentExemption(165) + 100_000;
          if (!Number.isSafeInteger(lamports) || lamports <= 0 || lamports > MAX_STARTER_LAMPORTS)
            throw new TrainingError('UNAVAILABLE', 'Devnet account funding exceeds the training limit.', 503);
          instructions.push(createTrainingAta(worker.publicKey, borrower, mint), starterTokens(worker.publicKey, borrower, mint),
            SystemProgram.transfer({ fromPubkey: worker.publicKey, toPubkey: borrower, lamports }));
        }
        try {
          await sendTrainingTransaction(rpc, worker, instructions);
        } catch {
          // A signed submission is never reported as success from transport alone.
        }
        const prepared = await client.getLoan(assetId, loanId);
        if (!prepared) throw new TrainingError('PENDING', 'The offer is not finalized. Retry with the same invitation.', 409);
        bound(prepared, borrower);
        return { assetId, loanId };
      });
    },
    refund: async (code: string, address: string, loanId: string): Promise<Session> => {
      const { borrower, assetId, firstId, renewalId } = identify(code, address);
      if (loanId !== firstId && loanId !== renewalId) throw new TrainingError('INVALID', 'This loan is outside the invitation.', 403);
      return exclusive(assetId, async () => {
        const loan = await client.getLoan(assetId, loanId);
        if (!loan || loan.status === 'OFFERED') throw new TrainingError('PENDING', 'Fund the deposit and wait for finalization first.', 409);
        bound(loan, borrower);
        if (loan.status === 'RETURNED') return { assetId, loanId };
        const loanAddress = client.loanAddress(assetId, loanId);
        const vault = await rpc.getAccountInfo(client.vaultAddress(loanAddress), 'finalized');
        if (!vault || tokenAmount(vault, mint, loanAddress) !== BigInt(loan.principalRaw))
          throw new TrainingError('UNAVAILABLE', 'The training vault does not hold the exact deposit.', 503);
        if (!(await rpc.getAccountInfo(canonicalAta(borrower, mint), 'finalized')))
          throw new TrainingError('UNAVAILABLE', 'Restore the original training token account before returning.', 503);
        const instruction = await client.returnLoan(assetId, loanId);
        try {
          await sendTrainingTransaction(rpc, worker, [instruction]);
        } catch {
          // Reconcile the original loan before reporting any outcome.
        }
        const settled = await client.getLoan(assetId, loanId);
        if (settled?.status !== 'RETURNED' || settled.termsDigest !== loan.termsDigest)
          throw new TrainingError('PENDING', 'Return is not finalized. Check the same loan again.', 409);
        return { assetId, loanId };
      });
    },
  };
}

export function createTrainingApp(desk: Pick<ReturnType<typeof createTrainingDesk>, 'prepare' | 'refund'>) {
  const app = new Hono();
  let windowStart = 0;
  let calls = 0;
  app.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
  });
  app.get('/health', c => c.json({ mode: 'training-devnet' }));
  app.use('/v1/training/*', bodyLimit({
    maxSize: 1024,
    onError: c => c.json({ error: { code: 'INVALID', message: 'Request is too large.' } }, 413),
  }));
  app.post('/v1/training/:action', async c => {
    const now = Date.now();
    if (now - windowStart >= 60_000) { windowStart = now; calls = 0; }
    if (++calls > 60) return c.json({ error: { code: 'PENDING', message: 'Desk is busy. Try again shortly.' } }, 429);
    const action = c.req.param('action');
    if (action !== 'prepare' && action !== 'refund') return c.notFound();
    const input: unknown = await c.req.json().catch(() => null);
    if (action === 'prepare') {
      const valid = requestSchema.safeParse(input);
      if (valid.success) return c.json(await desk.prepare(valid.data.code, valid.data.borrower));
    } else {
      const valid = returnSchema.safeParse(input);
      if (valid.success) return c.json(await desk.refund(valid.data.code, valid.data.borrower, valid.data.loanId));
    }
    return c.json({ error: { code: 'INVALID', message: 'Invalid training request.' } }, 400);
  });
  app.onError((error, c) => {
    if (error instanceof TrainingError) return c.json({ error: { code: error.code, message: error.message } }, error.status);
    return c.json({ error: { code: 'UNAVAILABLE', message: 'Training desk unavailable. Check the same invitation again.' } }, 503);
  });
  return app;
}
