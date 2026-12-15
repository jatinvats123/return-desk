# Test a personal devnet refund

The personal round uses a separate four-hour training offer for 5,000 DEMO_SKR. A training invitation funds the borrower's practice token account and sends enough devnet SOL to cover fees and opening the vault. The borrower signs funding through the Android wallet. An automated worker handles the simulated handoff. The app independently reads finalized Solana data and checks the exact vault debit and borrower credit before showing a verified refund.

## Set up the isolated desk

From the repository root, use PowerShell.

```powershell
Set-Location service
npm.cmd run build
node scripts/training-devnet.mjs generate 3
```

The generator prints the new administrator's public address. Send at least **0.05 devnet SOL** to that address for three invitations. This budget covers creating the desk, accounts and starter funds. For a single invitation, set `TRAINING_SEATS=1` before both `provision` and `serve` and fund the training administrator with **0.02 devnet SOL**. Use an official [devnet faucet](https://solana.com/developers/cookbook/development/airdrops-and-faucets) or a designated funded devnet wallet.

```powershell
node scripts/training-devnet.mjs provision
node scripts/training-devnet.mjs serve
```

The worker listens on localhost port 8791. An optional `TRAINING_DEVNET_RPC_URL` selects a dedicated HTTPS RPC. The training worker signs only for this desk and uses its own test SOL and capped practice-token treasury. Keep `service/.practice/training/` private. Share one entry's code from `invitations.private.json` with each tester. Each code is bound to the first borrower wallet that uses it. Enter the same code and wallet to resume. An expired unfunded offer can be renewed once with the same provisioned tokens.

## Connect an Android build

Set these variables in the shell where you build or start the app from `mobile/`. Only the public manifest goes into the app.

```powershell
$env:EXPO_PUBLIC_TRAINING_MANIFEST = Get-Content ../service/.practice/training/public.json -Raw | ConvertFrom-Json | ConvertTo-Json -Compress -Depth 8
$env:EXPO_PUBLIC_TRAINING_URL = 'http://127.0.0.1:8791'
adb reverse tcp:8791 tcp:8791
```

For a judge using cellular, expose the isolated worker through an HTTPS reverse proxy, then use that origin and rebuild. The existing quote service has a separate configuration. Check the training worker's `/health` from the judge's network before distributing the build.

1. Open **Try the PB-07 return challenge → Try your own devnet refund**.
2. Connect an empty devnet wallet, enter the invitation and tap **Prepare my deposit**.
3. Tap **Lock deposit in wallet** and approve. If confirmation is delayed, use **Check on Solana**.
4. Tap **Simulate return and refund**. The worker signs the return. Verify the exact refund, open the finalized transaction, and tap **Check refund again**.

## Local verification

The [runtime smoke test](../../service/scripts/smoke-training.mjs) exercises the HTTP handlers, training sponsorship, borrower funding and worker refund against the existing LiteSVM bridge. It checks that a second wallet cannot claim the same code, and that retries after a restart or a duplicate refund leave balances unchanged.

```powershell
Set-Location service
npm.cmd run build
# Uses the Linux image and chain/.cache/python-linux from the existing test harness.
node scripts/smoke-training.mjs --docker
```

On Linux with a compatible solders 0.26.0 installation, run the smoke test without `--docker`.
