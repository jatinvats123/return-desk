# Return Desk Android release

## Verify independent access

The APK uses `https://return-desk-judge.spotted-worker.workers.dev`. Provider keys stay in Worker secrets. A healthy `/health` response only confirms the Worker is running. Use the [service checks](../../service/exports/run.md#hosted-pricing-service) from another network to verify live quotes and finalized receipts. The app displays SKR. USDC is tested through the API.

Recheck the public trial on the day of the phone test from `service/`.

```powershell
node scripts/check-receipts.mjs ../integration/prepared-loan.json ../integration/verified-return.json
```

## Build the ARM64 APK

Use the Android build toolchain, Node.js 24, Python 3.11 or later, and at least 3 GiB of free build storage. From `mobile/` run the following, replacing the sample origin with the verified public HTTPS origin.

```powershell
npm ci
npm run check:chain
npm run typecheck
npm run lint:check
npm test
npm run android:judge -- --service-url https://judge.example.org
```

The build checks live SKR pricing and the finalized prior receipt, then embeds the React Native bundle. It checks the origin, ARM64 libraries and common credential markers, writes `artifacts/return-desk-judge.apk` and prints its SHA-256. Gradle defaults to a test certificate. Configure release signing before publishing. Verify the final APK with `apksigner verify --verbose --print-certs` and hash the signed file. Inspect packaged assets and source history separately because the bundle scan only detects common markers.

For local JS bundling, run `npm run android:judge -- --bundle-preview`. The output is an offline bundle with signing disabled. Use the APK for installed acceptance.

## Verify the installed app

1. Install the hashed APK on a clean ARM64 phone without Metro, USB forwarding or a prior app wallet session. On cellular, deny camera permission, enter the power-bank ID manually and load both SKR durations. Verify the timestamps, deposit calculation and adjacent CoinGecko attribution. Record the actual quote outcomes.
2. Use a fresh devnet wallet for practice check-in. Read the plaintext wallet request, cancel it, switch wallets during a separate review and verify only a current challenge can complete. Sign a new challenge and verify the local confirmation. This action creates a message signature. The historical return receipt is available from the app without any wallet.
3. Run the real deposit and return as a separate guided trial. Use the configured worker and a separately controlled practice borrower on a free registered unit. Before starting, confirm the worker and borrower wallets, canonical borrower token account, practice mint and token balance, and devnet SOL for fees and any account rent. Never share the worker key. Staff creates an offer. On the borrower phone load a new estimate and verify the funding review keeps the approved terms even if the new estimate differs. Fund once and verify the finalized vault credit.
4. Power off the borrower phone. Inspect the returned physical unit and have staff request the return. Interrupt connectivity around confirmation, reopen the app and reconcile the exact pending receipt. An ACTIVE read alone leaves the attempt pending. Compare the finalized transaction's worker instruction, borrower credit, and vault debit independently. Confirm the receipt is RETURNED and a rescan leaves the borrower balance unchanged.
5. Capture the APK hash, device model, test date, and public transaction links. The prior public receipt is historical evidence. The installed test must report the actions it actually completed.

## Published build

[APK and checksum](https://github.com/jatinvats123/return-desk/releases/latest) | [Wallet demo](https://youtu.be/1WYcLK3nuu8?t=67) | [Devnet evidence](../../integration/DEVNET-RESULTS.md)
