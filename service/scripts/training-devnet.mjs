import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { Connection, Keypair, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { canonicalAta, deriveDesk, DEVNET_GENESIS, ReturnDeskClient, TOKEN_PROGRAM, tokenAmount } from '../dist/src/generated/chain-client.js';
import {
  createTrainingApp, createTrainingAta, createTrainingDesk, inviteDigest, sendTrainingTransaction,
  TRAINING_DESK, TRAINING_PRINCIPAL, validateTrainingDesk,
} from '../dist/src/training.js';

const root = fileURLToPath(new URL('../.practice/training/', import.meta.url));
const file = name => resolve(root, name);
const pilot = JSON.parse(readFileSync(new URL('../../integration/prepared-loan.json', import.meta.url), 'utf8')).config;
const read = name => JSON.parse(readFileSync(file(name), 'utf8'));
const write = (name, data) => writeFileSync(file(name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const keypair = name => Keypair.fromSecretKey(Uint8Array.from(read(`${name}-keypair.json`)));
const address = key => key.publicKey.toBase58();
const rpcUrl = new URL(process.env.TRAINING_DEVNET_RPC_URL ?? 'https://api.devnet.solana.com');
if (rpcUrl.protocol !== 'https:' || rpcUrl.username || rpcUrl.password) throw new Error('Use a dedicated HTTPS devnet RPC endpoint.');
const rpc = new Connection(rpcUrl.toString(), 'finalized');
const invitationList = () => {
  const entries = read('invitations.private.json');
  const seats = Number(process.env.TRAINING_SEATS ?? entries.length);
  if (!Number.isInteger(seats) || seats < 1 || seats > entries.length) throw new Error('Invalid number of training seats.');
  return entries.slice(0, seats);
};

function generate() {
  const count = Number(process.argv[3] ?? 3);
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new Error('Choose 1 to 10 training invitations.');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (existsSync(file('public.json'))) throw new Error('Training keys already exist.');
  const makeKey = name => {
    if (existsSync(file(`${name}-keypair.json`))) return keypair(name);
    const key = Keypair.generate();
    write(`${name}-keypair.json`, [...key.secretKey]);
    return key;
  };
  const [admin, worker, skr, usdc] = ['admin', 'worker', 'skr', 'usdc'].map(makeKey);
  if (!existsSync(file('invitations.private.json'))) {
    write('invitations.private.json', Array.from({ length: count }, (_, i) => ({
      assetId: `TR-${String(i + 1).padStart(2, '0')}`, code: randomBytes(16).toString('hex'),
    })));
  }
  const config = {
    cluster: 'devnet', genesisHash: DEVNET_GENESIS, programId: pilot.programId, deskId: TRAINING_DESK,
    deskAuthority: address(admin), deskAddress: deriveDesk(new PublicKey(pilot.programId), admin.publicKey, TRAINING_DESK).toBase58(),
    worker: address(worker), mints: { DEMO_SKR: address(skr), DEMO_USDC: address(usdc) }, practice: true, signingEnabled: true,
  };
  validateTrainingDesk(config, pilot);
  write('public.json', { config });
  console.log(`Training administrator (devnet only) ${config.deskAuthority}`);
  console.log('Created .practice/training/public.json and private training keys and invitations.');
}

export async function provisionTrainingDesk({ rpc, pilot, config, invites, admin, worker, skr, usdc }) {
  validateTrainingDesk(config, pilot);
  if (address(admin) !== config.deskAuthority || address(worker) !== config.worker ||
      address(skr) !== config.mints.DEMO_SKR || address(usdc) !== config.mints.DEMO_USDC)
    throw new Error('Private training keys differ from the public manifest.');
  const client = new ReturnDeskClient(rpc, config);
  await client.verifyNetwork();
  if (!(await rpc.getAccountInfo(client.desk, 'finalized'))) {
    const mintRent = await rpc.getMinimumBalanceForRentExemption(82);
    const instructions = [skr, usdc].flatMap(mint => [
      SystemProgram.createAccount({ fromPubkey: admin.publicKey, newAccountPubkey: mint.publicKey,
        lamports: mintRent, space: 82, programId: TOKEN_PROGRAM }),
      new TransactionInstruction({ programId: TOKEN_PROGRAM,
        data: Buffer.concat([Buffer.from([20, 6]), admin.publicKey.toBuffer(), Buffer.from([0])]),
        keys: [{ pubkey: mint.publicKey, isSigner: false, isWritable: true }] }),
    ]);
    const supply = Buffer.alloc(9);
    supply[0] = 7; // MintTo.
    supply.writeBigUInt64LE(BigInt(TRAINING_PRINCIPAL) * BigInt(invites.length), 1);
    const adminSigner = { pubkey: admin.publicKey, isSigner: true, isWritable: false };
    instructions.push(client.initializeDesk(), createTrainingAta(admin.publicKey, worker.publicKey, skr.publicKey),
      new TransactionInstruction({ programId: TOKEN_PROGRAM, data: supply, keys: [
        { pubkey: skr.publicKey, isSigner: false, isWritable: true },
        { pubkey: canonicalAta(worker.publicKey, skr.publicKey), isSigner: false, isWritable: true },
        adminSigner,
      ] }));
    for (const mint of [skr, usdc]) instructions.push(new TransactionInstruction({
      programId: TOKEN_PROGRAM, data: Buffer.from([6, 0, 0]),
      keys: [{ pubkey: mint.publicKey, isSigner: false, isWritable: true }, adminSigner],
    }));
    const [loanRent, tokenRent] = await Promise.all([
      rpc.getMinimumBalanceForRentExemption(308), rpc.getMinimumBalanceForRentExemption(165),
    ]);
    // One initial offer, one replacement, the borrower's ATA and vault funding, plus network fees.
    const workerBudget = invites.length * (2 * loanRent + 2 * tokenRent + 350_000);
    instructions.push(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: worker.publicKey, lamports: workerBudget }));
    await sendTrainingTransaction(rpc, admin, instructions, [skr, usdc]);
  }
  for (const { assetId } of invites) {
    if (!(await rpc.getAccountInfo(client.assetAddress(assetId), 'finalized')))
      await sendTrainingTransaction(rpc, admin, [await client.registerAsset(assetId)]);
    await client.getActiveLoan(assetId);
  }
  const treasury = await rpc.getAccountInfo(canonicalAta(worker.publicKey, skr.publicKey), 'finalized');
  if (!treasury) throw new Error('Training treasury is missing.');
  console.log(`Training desk verified. Treasury has ${tokenAmount(treasury, skr.publicKey, worker.publicKey)} atomic units.`);
}

async function provision() {
  const { config } = read('public.json');
  const [admin, worker, skr, usdc] = ['admin', 'worker', 'skr', 'usdc'].map(keypair);
  await provisionTrainingDesk({ rpc, pilot, config, invites: invitationList(), admin, worker, skr, usdc });
}

async function serve() {
  const { config } = read('public.json');
  const invitations = invitationList().map(({ assetId, code }) => ({ assetId, digest: inviteDigest(code) }));
  const desk = createTrainingDesk({ rpc, config, pilot, worker: keypair('worker'), invites: invitations });
  const app = createTrainingApp(desk);
  const port = Number(process.env.TRAINING_PORT ?? 8791);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid training port.');
  const client = new ReturnDeskClient(rpc, config);
  for (const invite of invitations) await client.getActiveLoan(invite.assetId);
  const server = createServer(async (req, res) => {
    try {
      const path = req.url ?? '';
      if (!path.startsWith('/') || path.startsWith('//') || path.length > 180) {
        res.writeHead(400).end();
        return;
      }
      const response = await app.fetch(new Request(`http://127.0.0.1:${port}${path}`, {
        method: req.method, headers: req.headers,
        ...(req.method === 'POST' ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(503).end();
    }
  });
  server.listen(port, '127.0.0.1', () => console.log(`Practice worker listening on 127.0.0.1:${port}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const command = process.argv[2];
    if (command === 'generate') generate();
    else if (command === 'provision') await provision();
    else if (command === 'serve') await serve();
    else throw new Error('Use generate [invites], provision, or serve.');
  } catch (error) {
    // Some RPC errors carry endpoint credentials. Emit only diagnostics from local validation.
    if (process.argv[2] === 'generate') console.error(error.message);
    else console.error('Training command failed. Check the private configuration, devnet RPC, and administrator test SOL.');
    process.exitCode = 1;
  }
}
