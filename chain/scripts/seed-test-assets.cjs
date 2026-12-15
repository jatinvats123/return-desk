// Run only with explicitly authorized, designated devnet practice keypair files.
const fs = require('node:fs');
const path = require('node:path');
const { Connection, Keypair, PublicKey } = require('@solana/web3.js');
const { DEVNET_GENESIS, deriveDesk } = require('../dist/exports/client.js');
const { seedPractice } = require('./practice.cjs');
const USAGE = 'npm run seed:test-assets -- --config .practice/approved-devnet.json --admin-keypair .practice/admin-keypair.json --worker-keypair .practice/worker-keypair.json --borrower-keypair .practice/borrower-keypair.json --out .practice/seeded.json --authorize-devnet-practice';
function args(argv) {
  const values = {};
  const valued = ['--config', '--admin-keypair', '--worker-keypair', '--borrower-keypair', '--out'];
  for (let i = 0; i < argv.length; i++) {
    const option = argv[i];
    if (option === '--authorize-devnet-practice' || option === '--help') { values[option] = true; continue; }
    if (!valued.includes(option) || values[option] || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('Invalid arguments');
    values[option] = argv[++i];
  }
  return values;
}
function practicePath(value) {
  if (typeof value !== 'string') throw new Error('All practice file paths are required');
  const root = path.resolve(__dirname, '..', '.practice'); const target = path.resolve(value);
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Keep designated practice files under chain/.practice/');
  // No symlink/junction traversal into a user's external wallet directory.
  for (let current = path.dirname(target); current.length >= root.length; current = path.dirname(current)) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error('Practice paths cannot use links');
    if (current === root) break;
  }
  if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) throw new Error('Practice files cannot use links');
  return target;
}
function wallet(file) {
  const bytes = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(bytes) || bytes.length !== 64 || bytes.some(v => !Number.isInteger(v) || v < 0 || v > 255)) throw new Error('Invalid designated practice keypair');
  return Keypair.fromSecretKey(Uint8Array.from(bytes));
}
async function main(argv = process.argv.slice(2)) {
  const flags = args(argv);
  if (flags['--help']) { console.log(USAGE); return; }
  if (!flags['--authorize-devnet-practice']) throw new Error(`Explicit devnet practice authorization flag required. ${USAGE}`);
  const configPath = practicePath(flags['--config']); const output = practicePath(flags['--out']);
  const keyFiles = ['--admin-keypair', '--worker-keypair', '--borrower-keypair'].map(flag => practicePath(flags[flag]));
  if (fs.existsSync(output) || keyFiles.includes(output) || output === configPath) throw new Error('Output must be a new practice manifest');
  const input = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (input.cluster !== 'devnet' || input.genesisHash !== DEVNET_GENESIS || input.practice !== true
    || typeof input.rpcUrl !== 'string' || new URL(input.rpcUrl).protocol !== 'https:') throw new Error('Validated HTTPS devnet practice configuration required');
  const connection = new Connection(input.rpcUrl, 'finalized');
  if (await connection.getGenesisHash() !== DEVNET_GENESIS) throw new Error('RPC is not Solana devnet');
  const program = new PublicKey(input.programId);
  if (!(await connection.getAccountInfo(program, 'finalized'))?.executable) throw new Error('Verify deployment before seeding');
  // No default wallet, home-directory search, environment secret, or user key access.
  const [admin, worker, borrower] = keyFiles.map(wallet);
  if (input.deskAuthority !== admin.publicKey.toBase58() || input.worker !== worker.publicKey.toBase58()
    || input.deskAddress !== deriveDesk(program, admin.publicKey, input.deskId).toBase58()) throw new Error('Practice roles differ from approved configuration');
  const journal = practicePath(`${output}.progress.jsonl`);
  fs.writeFileSync(journal, JSON.stringify({ stage: 'start', cluster: 'devnet', programId: program.toBase58(),
    deskAddress: input.deskAddress, worker: input.worker, borrower: borrower.publicKey.toBase58() }) + '\n', { flag: 'wx' });
  const onProgress = event => fs.appendFileSync(journal, JSON.stringify(event) + '\n');
  const seeded = await seedPractice(connection, { ...input, admin, worker, borrower, onProgress });
  const manifest = { config: { ...seeded.config, signingEnabled: false }, loan: seeded.loan,
    fundSignature: seeded.fundSignature, principalRaw: seeded.principal.toString(),
    borrowerAta: seeded.source.toBase58(), vault: seeded.vault.toBase58(),
    purpose: 'Isolated practice desk: one-phone worker return for a different pre-funded test borrower',
    limitation: 'No promised fiat value. Worker confirmation is required. Overdue deposits stay refundable.' };
  fs.writeFileSync(output, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  onProgress({ stage: 'complete', loanId: seeded.loan.loanId, fundSignature: seeded.fundSignature });
  console.log(`Wrote public practice manifest: ${output}. Signing stays disabled until independently verified.`);
}
module.exports = { main, args, practicePath };
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
