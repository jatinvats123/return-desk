# Return Desk Android judge release

## Verify independent access

Use the isolated `return-desk-judge` Worker and its designated provider credentials after deployment approval. Keep provider secrets in Worker bindings. Confirm the candidate from cellular or a separate network using the service runbook. A healthy `/health` response confirms the Worker is running. The three live quote checks and an exact finalized receipt read confirm dependencies. The app displays SKR. The USDC check covers the service API. [Service runbook](../../service/exports/run.md#isolated-judge-candidate)

Recheck the public trial on the day of the phone test from `service/`.

```powershell
node scripts/check-receipts.mjs ../integration/prepared-loan.json ../integration/verified-return.json
```

## Build the ARM64 candidate

Use the Android build toolchain, Node.js 24, Python 3.11 or later, and at least 3 GiB of free build storage. From `mobile/` run the following, replacing the sample origin with the verified public HTTPS origin.

```powershell
npm ci
npm run check:chain
npm run typecheck
npm run lint:check
npm test
npm run android:judge -- --service-url https://judge.example.org
```

The build checks the live SKR endpoint and finalized prior receipt, then embeds the React Native bundle. It verifies the chosen origin, ARM64 native libraries and common credential markers before copying the APK to `artifacts/return-desk-judge.apk` and printing its SHA-256. The default Gradle configuration uses the template test certificate. Apply the approved release signing configuration before publishing. Verify the candidate with Android `apksigner verify --verbose --print-certs` and hash the exact signed APK you install and share. Check packed assets and source history for private files and actual credential values using the authorized release environment. The bundle scan detects common markers only.

For local JS bundling, run `npm run android:judge -- --bundle-preview`. The output is an offline bundle with signing disabled. Use the APK for installed acceptance.

## Accept the installed build

1. Install the hashed APK on a clean ARM64 phone without Metro, USB forwarding or a prior app wallet session. On cellular, deny camera permission, enter the power-bank ID manually and load both SKR durations. Verify the timestamps, deposit calculation and adjacent CoinGecko attribution. Record the actual quote outcomes.
2. Use a fresh devnet wallet for practice check-in. Read the plaintext wallet request, cancel it, switch wallets during a separate review and verify only a current challenge can complete. Sign a new challenge and verify the local confirmation. This action creates a message signature. The historical return receipt is available from the app without any wallet.
3. Run the real deposit and return as a separate guided trial. Use the configured worker and a separately controlled practice borrower on a free registered unit. Before starting, confirm the worker and borrower wallets, canonical borrower token account, practice mint and token balance, and devnet SOL for fees and any account rent. Never share the worker key. Staff creates an offer. On the borrower phone load a new estimate and verify the funding review keeps the approved terms even if the new estimate differs. Fund once and verify the finalized vault credit.
4. Power off the borrower phone. Inspect the returned physical unit and have staff request the return. Interrupt connectivity around confirmation, reopen the app and reconcile the exact pending receipt. An ACTIVE read alone leaves the attempt pending. Compare the finalized transaction's worker instruction, borrower credit, and vault debit independently. Confirm the receipt is RETURNED and a rescan leaves the borrower balance unchanged.
5. Capture the APK hash, device model, test date, and public transaction links. The prior public receipt is historical evidence. The installed test must report the actions it actually completed.

## Assemble the public handoff

When release is authorized, the public project README should link the verified APK and a demo of at most three minutes. Include the setup and example configuration, two to four screenshots or GIFs from the candidate, official template provenance, deployed program ID, CoinGecko integration and trial evidence. Verify every link from outside the release account. Show both the wallet prompt and the physical return. [Submission requirements](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data/#what-to-submit)
