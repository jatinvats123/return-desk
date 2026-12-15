const test = require('node:test');
const assert = require('node:assert/strict');
const { PublicKey, SystemProgram } = require('@solana/web3.js');
const { ReturnDeskClient, DEVNET_GENESIS, PROGRAM_ERRORS, principalBytes, loanIdBytes, fixedText, termsDigest, isOverdue } = require('../dist/exports/client.js');
const fixture = require('../exports/fixtures/local-accounts.json');
const abi = require('../exports/abi.json');
const errors = require('../exports/errors.json');
const { main: seedMain, practicePath } = require('../scripts/seed-test-assets.cjs');
const { seedPractice } = require('../scripts/practice.cjs');

// Deliberately read-only account replays for validator unit tests. Actual execution
// and signatures are proved independently by smoke.cjs and the original SBF suite.
function setup(status = 'ACTIVE', { enabled = false, mutate, genesis } = {}) {
  const accounts = structuredClone(fixture.snapshots[status]);
  if (mutate) mutate(accounts);
  const rpc = { getGenesisHash: async () => genesis || fixture.config.genesisHash,
    getAccountInfo: async address => {
      const a = accounts[address.toBase58()];
      return a ? { ...a, owner: new PublicKey(a.owner), data: Buffer.from(a.data, 'base64') } : null;
    } };
  const config = { ...fixture.config, signingEnabled: enabled, mints: { ...fixture.config.mints } };
  return { client: new ReturnDeskClient(rpc, config), config, rpc, accounts };
}
const code = expected => error => error?.code === expected;
function alter(accounts, address, change) {
  const a = accounts[address]; const data = Buffer.from(a.data, 'base64'); change(data, a); a.data = data.toString('base64');
}

test('wire lifecycle and null conversions match captured SBF accounts', async () => {
  for (const status of ['OFFERED', 'ACTIVE', 'RETURNED']) {
    const { client } = setup(status);
    const loan = await client.getLoan(fixture.assetId, fixture.loanId);
    assert.equal(loan.status, status); assert.equal(loan.borrower, fixture.borrower);
    assert.equal(loan.principalRaw, '5000000000'); assert.equal(loan.decimals, 6);
    assert.equal(loan.loanId, fixture.loanId); assert.equal(loan.worker, fixture.config.worker);
    assert.equal(loan.termsDigest, termsDigest(fixture.config, client.assetAddress(fixture.assetId), loan));
    assert.equal(loan.fundedAt === null, status === 'OFFERED'); assert.equal(loan.dueAt === null, status === 'OFFERED');
    assert.equal(loan.returnedAt === null, status !== 'RETURNED');
    assert.equal((await client.getActiveLoan(fixture.assetId))?.status ?? null, status === 'RETURNED' ? null : status);
  }
});
test('program errors and instruction account flags match generated native ABI', async () => {
  assert.deepEqual(PROGRAM_ERRORS, errors); assert.deepEqual(abi.errors, errors);
  const { client } = setup('OFFERED', { enabled: true });
  const loan = await client.getLoan(fixture.assetId, fixture.loanId);
  const offer = { ...loan, loanId: '02'.padEnd(64, '0') };
  const instructions = { initializeDesk: client.initializeDesk(), registerAsset: await client.registerAsset('PB-08'),
    createOffer: await client.createOffer(offer), fundLoan: await client.fundLoan(fixture.assetId, fixture.loanId, loan.borrower, loan.termsDigest),
    returnLoan: await setup('ACTIVE', { enabled: true }).client.returnLoan(fixture.assetId, fixture.loanId) };
  for (const [name, ix] of Object.entries(instructions)) {
    const expected = abi.instructions.find(i => i.name === name);
    assert.equal(ix.data[0], expected.opcode); assert.equal(ix.keys.length, expected.accounts.length);
    ix.keys.forEach((k, i) => {
      assert.equal(k.isSigner, expected.accounts[i].includes(':signer'));
      assert.equal(k.isWritable, expected.accounts[i].includes(':writable'));
    });
  }
  assert.equal(instructions.createOffer.data.length, 115);
  assert.equal(instructions.createOffer.data.readBigUInt64LE(65), 5_000_000_000n);
  assert.equal(instructions.createOffer.data.readUInt16LE(73), 4);
  assert.equal(instructions.returnLoan.keys[5].pubkey.toBase58(), fixture.accounts.borrowerAta);
  assert.deepEqual(instructions.returnLoan.keys.filter(a => a.isSigner).map(a => a.pubkey.toBase58()), [fixture.config.worker]);
});
test('exact u64 encoding rejects floats, exponents, signs, zero and overflow', () => {
  assert.equal(principalBytes('9007199254740993').readBigUInt64LE(), 9007199254740993n);
  assert.equal(principalBytes('18446744073709551615').readBigUInt64LE(), 0xffffffffffffffffn);
  for (const value of ['', '0', '01', '-1', '+1', '1.1', '1e6', '18446744073709551616', 9007199254740992, null])
    assert.throws(() => principalBytes(value), code('TERMS_INVALID'));
  for (const value of ['0'.repeat(64), 'A'.repeat(64), '1', 'gg'.repeat(32)]) assert.throws(() => loanIdBytes(value), code('TERMS_INVALID'));
  for (const value of ['rd:v1:desk1:PB-07', 'a\0b', 'é', 'x'.repeat(17)]) assert.throws(() => fixedText(value, 16), code('TERMS_INVALID'));
});
test('replay and unverified configurations cannot build signing actions', async () => {
  const { client } = setup('OFFERED');
  assert.throws(() => client.initializeDesk(), code('READ_ONLY_CONFIG'));
  await assert.rejects(client.createOffer({}), code('READ_ONLY_CONFIG'));
  await assert.rejects(client.fundLoan('PB-07', fixture.loanId, fixture.borrower, ''), code('READ_ONLY_CONFIG'));
  await assert.rejects(client.returnLoan('PB-07', fixture.loanId), code('READ_ONLY_CONFIG'));
  assert.throws(() => new ReturnDeskClient({}, require('../exports/devnet.template.json')), code('CONFIG_INVALID'));
});
test('network, desk authority and configuration cannot be silently substituted', async () => {
  const { rpc, config } = setup();
  for (const changed of [{ cluster: 'mainnet-beta' }, { practice: false }, { genesisHash: DEVNET_GENESIS },
    { cluster: 'devnet' }, { deskAuthority: fixture.borrower }, { worker: SystemProgram.programId.toBase58() },
    { mints: { DEMO_SKR: config.mints.DEMO_SKR, DEMO_USDC: config.mints.DEMO_SKR } }])
    assert.throws(() => new ReturnDeskClient(rpc, { ...config, ...changed }), code('CONFIG_INVALID'));
  await assert.rejects(setup('ACTIVE', { genesis: DEVNET_GENESIS }).client.getLoan('PB-07', fixture.loanId), code('CLUSTER_MISMATCH'));
  const wrongWorker = new ReturnDeskClient(rpc, { ...config, worker: fixture.borrower });
  await assert.rejects(wrongWorker.getLoan('PB-07', fixture.loanId), code('CONFIG_INVALID'));
});
test('program owner, executable state, loan binding, digest and time tampering fail closed', async t => {
  const cases = [
    ['program executable', a => { a[fixture.config.programId].executable = false; }],
    ['loan owner', a => { a[fixture.accounts.loan].owner = SystemProgram.programId.toBase58(); }],
    ['loan status', a => alter(a, fixture.accounts.loan, d => { d[8] = 4; })],
    ['loan bump', a => alter(a, fixture.accounts.loan, d => { d[9] ^= 1; })],
    ['loan asset', a => alter(a, fixture.accounts.loan, d => { d[42] ^= 1; })],
    ['loan id', a => alter(a, fixture.accounts.loan, d => { d[74] ^= 1; })],
    ['loan mint', a => alter(a, fixture.accounts.loan, d => { d[170] ^= 1; })],
    ['terms digest', a => alter(a, fixture.accounts.loan, d => { d[276] ^= 1; })],
    ['due timestamp', a => alter(a, fixture.accounts.loan, d => { d[228] ^= 1; })],
    ['premature return timestamp', a => alter(a, fixture.accounts.loan, d => { d[236] = 1; })],
  ];
  for (const [name, mutate] of cases) await t.test(name, async () => {
    await assert.rejects(setup('ACTIVE', { mutate }).client.getLoan('PB-07', fixture.loanId), code('ACCOUNT_INVALID'));
  });
});
test('missing or corrupt active index cannot masquerade as an available asset', async () => {
  const missing = setup('ACTIVE', { mutate: a => { delete a[fixture.accounts.loan]; } }).client;
  assert.equal(await missing.getLoan('PB-07', fixture.loanId), null);
  await assert.rejects(missing.getActiveLoan('PB-07'), code('ACCOUNT_INVALID'));
  const corrupt = setup('ACTIVE', { mutate: a => alter(a, new ReturnDeskClient({}, fixture.config).assetAddress('PB-07').toBase58(), d => { d[56] ^= 1; }) }).client;
  await assert.rejects(corrupt.getActiveLoan('PB-07'), code('ACCOUNT_INVALID'));
});
test('funding requires exact borrower-approved terms and offered state', async () => {
  const { client } = setup('OFFERED', { enabled: true });
  const loan = await client.getLoan('PB-07', fixture.loanId);
  await assert.rejects(client.fundLoan('PB-07', fixture.loanId, fixture.borrower, '0'.repeat(64)), code('TERMS_CHANGED'));
  await assert.rejects(client.fundLoan('PB-07', fixture.loanId, fixture.config.worker, loan.termsDigest), code('TERMS_CHANGED'));
  await assert.rejects(setup('ACTIVE', { enabled: true }).client.fundLoan('PB-07', fixture.loanId, fixture.borrower, loan.termsDigest), code('STATE_INVALID'));
  await assert.rejects(setup('RETURNED', { enabled: true }).client.returnLoan('PB-07', fixture.loanId), code('STATE_INVALID'));
});
test('original destination, mint initialization and token owner are verified', async () => {
  const options = { enabled: true, mutate: a => { delete a[fixture.accounts.borrowerAta]; } };
  await assert.rejects(setup('ACTIVE', options).client.returnLoan('PB-07', fixture.loanId), code('PENDING_REVIEW'));
  for (const mutate of [a => alter(a, fixture.accounts.borrowerAta, d => { d[32] ^= 1; }),
    a => alter(a, fixture.accounts.borrowerAta, d => { d[108] = 2; }),
    a => alter(a, fixture.config.mints.DEMO_SKR, d => { d[44] = 9; })])
    await assert.rejects(setup('ACTIVE', { enabled: true, mutate }).client.returnLoan('PB-07', fixture.loanId), code('ACCOUNT_INVALID'));
});
test('invalid term, expiry precision/calendar, mint, policy and borrower are rejected', async () => {
  const { client } = setup('OFFERED', { enabled: true });
  const loan = await client.getLoan('PB-07', fixture.loanId);
  for (const change of [{ termHours: 12 }, { quoteExpiresAt: '2027-02-30T08:00:00Z' },
    { quoteExpiresAt: '2027-01-15T08:00:00.001Z' }, { mint: fixture.borrower },
    { policyVersion: 'é' }, { borrower: SystemProgram.programId.toBase58() }])
    await assert.rejects(client.createOffer({ ...loan, ...change }), code('TERMS_INVALID'));
});
test('overdue is derived and does not replace the refundable ACTIVE state', async () => {
  const loan = await setup().client.getLoan('PB-07', fixture.loanId);
  assert.equal(isOverdue(loan, new Date(loan.dueAt)), false);
  assert.equal(isOverdue(loan, new Date(Date.parse(loan.dueAt) + 1000)), true);
  assert.equal(loan.status, 'ACTIVE');
  assert.equal(isOverdue(await setup('RETURNED').client.getLoan('PB-07', fixture.loanId), new Date('2099-01-01')), false);
});
test('seed command refuses authorization, external wallet paths and wrong cluster before mutation', async () => {
  await assert.rejects(seedMain([]), /authorization flag required/);
  assert.throws(() => practicePath('../outside-wallet.json'), /practice/);
  let calls = 0;
  const fake = { getGenesisHash: async () => { calls++; throw new Error('must not query'); } };
  const { Keypair } = require('@solana/web3.js');
  const [admin, worker, borrower] = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  await assert.rejects(seedPractice(fake, { programId: fixture.config.programId, genesisHash: DEVNET_GENESIS,
    cluster: 'localnet', admin, worker, borrower }), /cluster\/genesis mismatch/);
  assert.equal(calls, 0);
});
