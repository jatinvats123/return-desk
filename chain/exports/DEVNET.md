# Prepared devnet steps — not executed

No deployment or public test has run. These are manual steps requiring explicit
authorization for devnet deployment and practice transactions. Use valueless test
assets and fresh designated practice wallets only. Do not use a default/user
wallet, real assets, mainnet, or an existing shared desk. Keep signing disabled
until an independent verifier checks the deployment and all public values.

## Prepare and review

From `chain/`, run:

```powershell
./scripts/build.ps1
./scripts/test.ps1
npm ci --ignore-scripts
npm run test:client
npm run smoke:client
```

The last command drives actual SBF/SPL in isolated LiteSVM from a separate Node
process. It is local proof, not devnet confirmation. Review `interface.md`, source,
ABI source hash and `evidence/` before deploying. The build exports only the ELF;
its automatically generated internal program keypair is not a deployment key.

Generate fresh practice deployer, program, administrator, operator and borrower
keypairs yourself under ignored `chain/.practice/`, using a Solana CLI compatible
with the build. For example, after approval, from `chain/`:

```powershell
New-Item -ItemType Directory -Path .practice -Force
solana-keygen new --no-bip39-passphrase --silent --outfile .practice/deployer-keypair.json
solana-keygen new --no-bip39-passphrase --silent --outfile .practice/program-keypair.json
solana-keygen new --no-bip39-passphrase --silent --outfile .practice/admin-keypair.json
solana-keygen new --no-bip39-passphrase --silent --outfile .practice/worker-keypair.json
solana-keygen new --no-bip39-passphrase --silent --outfile .practice/borrower-keypair.json
solana genesis-hash --url https://api.devnet.solana.com
```

Expected devnet genesis is
`EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`, documented in the
[Solana cluster guide](https://edge.docs.solanalabs.com/clusters/available).
Fund only those practice public addresses with valueless devnet SOL using the
devnet faucet. The seed command does not request airdrops or use existing wallets.

Host Solana CLI is not installed in the verified environment. If using the pinned
build image, mount only this `chain/` folder at `/work`, select `/work` as its
working directory, and run the same CLI arguments there. Its `bash -c` shell
preserves tool PATH; a login shell can omit Cargo. Never mount a home directory
or expose user wallets. Nothing here installs a global host toolchain.

## Deploy only after approval

With the explicitly chosen practice payer and program keypair, from `chain/`:

```powershell
solana program deploy --url https://api.devnet.solana.com --keypair .practice/deployer-keypair.json --program-id .practice/program-keypair.json target/deploy/return_desk.so
```

Record the real program ID and public deployment signature. Independently verify
that the executable is the approved artifact, inspect upgrade authority and RPC
genesis, and record source/ELF hashes. Keep deployment keys private and outside
exports. These commands have not been run by this session.

Copy `devnet.template.json` to `.practice/approved-devnet.json`. Fill programId,
deskAuthority and worker using those fresh public keys. Derive deskAddress with
exported `deriveDesk(programId, administratorPublicKey, 'desk1')`. Leave practice
true, cluster devnet and the expected genesis. The seed command creates two new
six-decimal classic SPL mints, so template mints remain null until its output.
The administrator must not already have a desk at this PDA.

## Seed an isolated one-phone return

After authorizing the practice transactions, run exactly from `chain/`:

```powershell
npm run seed:test-assets -- --config .practice/approved-devnet.json --admin-keypair .practice/admin-keypair.json --worker-keypair .practice/worker-keypair.json --borrower-keypair .practice/borrower-keypair.json --out .practice/seeded.json --authorize-devnet-practice
```

The command checks HTTPS/devnet genesis and executable program before reading
only those explicitly supplied practice keypair files. Files must stay under
`.practice/`; links and external wallet paths are rejected. Three signing roles
must differ. It refuses an existing desk and never overwrites the output.

It creates distinct DEMO_SKR/DEMO_USDC mints (six decimals, no freeze authority),
registers PB-07, mints practice DEMO_SKR for the distinct borrower, revokes mint
authorities, has the isolated worker create a 5,000-test-token offer and has the
test borrower fund it. It verifies ACTIVE state and actual 5,000,000,000 atomic
unit debit/credit before producing a **public** manifest. This is a fixed practice
scenario, not a live pricing/risk approval or a fiat promise. DEMO_USDC starts
with zero supply. Neither mint is genuine SKR/USDC.

Transactions are not an atomic batch across setup steps. The command exclusively
creates `<output>.progress.jsonl` before setup. It records public planned mint,
desk, loan/ATA/vault addresses and submitted/confirmed signatures, without keys.
A failed/timeout seed may leave partial mints or an outstanding loan. Inspect
this journal and chain accounts before retry; never assume a timeout means a transaction failed.
Use a new isolated desk after reviewing partial setup. Signing remains disabled
in the output manifest until an independent verifier approves it.

For the phone, use that verified manifest, connect only the isolated worker,
inspect the original PB-07 serial and submit exported `returnLoan`. Verify the
original test borrower's exact credit, RETURNED state, cleared active pointer and
zero principal in its vault. Retry and borrower-decline behavior must also be
recorded on devnet. Do not call local signatures public devnet evidence.

## Known limits

- Devnet deployment/seed/phone-wallet flow is prepared but untested here.
- Local confirmation comes from SBF runtime execution, without validator consensus.
- No audit, real-fund readiness, fiat guarantee or recovery/dispute system.
- Worker connectivity/confirmation is required; overdue funds stay refundable.
- Missing/frozen original accounts require review; never redirect credit.
- Empty vault rent stays allocated; token principal is fully refundable.
- A configured upgrade authority and trusted RPC remain deployment trust choices.
