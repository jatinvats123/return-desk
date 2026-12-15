# F2 device and failure evidence

Owner F-fd233ad9, 15 Dec 2026 IST. **Status: blocked. No phone or emulator test has been run.** No Android device was
attached (`adb devices` empty), no approved public HTTPS origin exists, and no private release keystore is available.
Nothing below is a phone observation unless marked so. No funds moved, nothing was signed or deployed.

## Verified on this laptop (not on a phone)

| Check | Result | Evidence |
|---|---|---|
| Deployed program = local v3 binary | match, SHA-256 `cea863582db3b4415d27fcd78a5e4dcd82107b685914ffaff91bc2087f600808`, genesis = pinned devnet, read slot 533244027 | `judge-api/2026-12-15-program-F2.json`, `verify-program.mjs` |
| Build lock copies | `integration/devnet_v3.lock` = `chain/target/deploy/devnet_v3.lock` | `cmp` |
| Chain client copies | mobile and service `check:chain` in sync | exit 0 |
| Loopback service (127.0.0.1:8789, stopped after) | 8/8 HTTP 200; compare cold 5578 ms, warm 1708 ms | `judge-api/2026-12-15-loopback-F2.jsonl` |
| Mobile live test | slip 1 refunded + B open overdue; slip 2 current loan; compare one live snapshot, both terms WITHIN_POLICY (4 h $40.656304, 24 h $39.246136 vs $36); −10%: 4 h clears, 24 h short | `RETURN_DESK_LIVE_TEST=1 RETURN_DESK_COMPARE_URL=http://127.0.0.1:8789 npx vitest run features/receipt/live-devnet.test.ts` 2/2 |
| Receipts refresh | A finalized RETURNED, credit = vault debit = 5000000000 (tx slot 533049172); B ACTIVE, holds pointer at slot 533242177 | `judge-api/2026-12-15-receipts-F2.jsonl` |
| Release signing | plugin re-applied by `expo prebuild`; `assembleRelease --dry-run` fails without the private key ("debug key is never used"); `assembleDebug --dry-run` succeeds | `mobile/plugins/with-release-signing.js` + test |
| Suites | mobile 41 files / 488 passed (3 opt-in live skipped), tsc 0, lint 0; service 35/35 | see board note |
| Not rerun | `integration/check-v3.ps1` (Docker daemon not running); APK build (blocked, see below) | — |

## Unrun cases (need a person, device or approval)

Each is listed with what is needed. Expected results are the ones described in the README.

1. Hosted HTTPS backend `return-desk-judge` per `judge-api/README.md`: needs explicit approval of account, dedicated
   provider credentials and a zero-spend cap. Then `node ../integration/judge-api/probe.mjs <origin>` from `service/`
   on Wi-Fi **and** on cellular.
2. Signed ARM64 release: needs the verified origin and a private upload keystore outside the project (user-held backup).
   `npm run android:judge -- --service-url <origin>` then `scripts/verify-judge-apk.py` (signature, non-debug cert,
   permission allowlist, origin embedded, no loopback or keys). ≥3 GiB free disk required (6.9 GiB at last check).
3. Clean install on the phone, cellular, fresh wallet: Check a return → PB-07 → slip 1 → slip 2 → compare → −10% →
   fresh quote → connect → sign practice check-in → switch apps and back. Separately: camera scan of the laptop QR
   (`demo/SHOW-ON-LAPTOP.html`), camera denied → manual, Return Pass QR scanned by another reader, save →
   airplane mode → "Saved copy · status unknown", 360 dp + largest font, TalkBack, first-verdict time (target ≤30 s).
4. Worker offer, exact borrower funding, worker-only return with price provider down, borrower offline, signature
   refusal, duplicate, interrupted confirmation, restart: needs an authorized worker wallet on a separate test client and
   a distinct borrower. Do not repurpose B. Fresh-wallet check-in alone cannot close F2.

Record for each: build SHA-256, device, network, commands, public signatures, expected vs observed.
