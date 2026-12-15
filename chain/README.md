# Return Desk chain

Native Solana Rust program for valueless practice deposits on devnet. See the
[public v3 trial evidence](../integration/DEVNET-RESULTS.md) and the build distinction below.

From this folder in PowerShell, with Docker Desktop's Linux engine running:

```powershell
./scripts/build.ps1
./scripts/test.ps1 -Install  # first run only
./scripts/test.ps1
```

Builds use the Solana Foundation verifiable-build 2.2.20 image pinned by digest,
Agave CLI/SBF 2.2.20, platform-tools 1.48 and Rust 1.84.1. Anchor is absent;
the program uses native `solana-program` 2.2.1 and a checked-in Cargo lockfile.
Do not regenerate the lockfile without testing its Rust compatibility. Build
outputs and local keypairs stay ignored in `target/`; never publish keypairs.
Compilation and crate extraction use the isolated Docker volume
`return-desk-sbf-cache-2-2-20` on Linux storage. Only the
ELF artifact is copied back into this folder. No host toolchain is installed.

Runtime tests load `target/deploy/return_desk.so` into Linux LiteSVM from solders
0.26.0, submit signed local transactions and inspect results and program logs.
The Windows wheel lacks the required LiteSVM bindings, so tests run in the
pinned Python Linux image. Tests have networking disabled. No validator ports,
RPC requests, external signatures or funded wallets are used.

The program implements configuration, asset registration, worker-authorized
offers, exact funding and atomic worker-authorized returns. The native
interface is documented in `exports/interface.md`. Local artifacts and sample
values never authorize public signatures or a deployment.

The portable TypeScript client is `exports/client.ts`. From this folder:

```powershell
npm ci --ignore-scripts
npm run test:client
npm run smoke:client
./scripts/check.ps1  # SBF build, all original runtime tests, client checks and smoke
```

The independent Node smoke creates fresh ephemeral practice roles and drives
the actual compiled SBF/SPL runtime through a network-disabled Linux stdin
bridge. It reads and funds a loan with the exported client, returns it using
only the worker, reconciles exact credit/state and rejects a second refund.
Its Docker container exits automatically; no ports or signing keys are exposed.
Client validator tests use clearly labeled signing-disabled captured replays;
they do not replace that execution proof or the original runtime suite.

`./scripts/exports.ps1` regenerates the ABI, native error codes, public samples
and read-only account fixtures from actual SBF execution. See
`exports/INTEGRATION.md` for the mobile handoff and `exports/DEVNET.md` for
prepared manual deployment/practice seed steps. `npm run seed:test-assets --
--help` shows the guarded command. Deployment and seeding have not been run.
These local suites are separate from the public v3 trial. The trial verified a
worker-only devnet refund. Phone-wallet validation remains a separate gate.

## Archived devnet v3 artifact

The default legacy build above produces `return_desk.so` and is for local tests.
The public trial used `devnet_v3.so`, the v3 trial lock and Anza platform-tools
v1.57. From `chain/`, `./scripts/devnet-v3.ps1` verifies the archived ELF against
the recorded public hash. `./scripts/devnet-v3.ps1 -Rebuild` uses isolated Linux
Docker storage and writes only `target/reproduced-v3/devnet_v3.so`, after a
byte-for-byte hash match. This downloads a roughly 531 MB compiler archive and
needs space for the toolchain and Cargo outputs. A mismatch fails and exports
nothing. The new rebuild entry point requires a separate clean-run confirmation.
Neither command deploys or modifies the archived ELF or program.
