# Return Desk | independent judge check

[Official listing](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data/) reviewed 14 December 2026. The judging criteria cover usefulness, meaningful CoinGecko data, execution, Solana integration, mobile design and demo. No numeric weighting assumed. A broken installed wallet flow or exposed API key can disqualify the app.

## What a new judge can actually do

1. **Critical, endpoint.** The current local Expo setting points at 127.0.0.1:8789. A judge on cellular data cannot reach the builder's laptop that way. mobile/components/app-providers.tsx selects the service. Test a reachable HTTPS endpoint from an unrelated network before baking it into a standalone build. Keep keys server-side. Do not touch the live local service or publish shared secrets.
2. **Critical, signing.** mobile/app/desk.tsx limits the prepared trial to verified staff. Keep that boundary. chain/scripts/practice.cjs funds a particular borrower. A fresh wallet lacks both roles and tokens. For an independent first run, let a visitor scan the physical tag, choose terms, see the reason for the deposit and sign a voluntary human-readable practice check-in. Bind it to the app, devnet, public wallet, asset, terms, short expiry and fresh nonce. Verify the actual signature over exact bytes. No opaque messages or claims of a chain transaction. Show a separate public read-only receipt for the real prior return. This is an additional useful flow. Acceptance by the judges is uncertain. The actual deposit and worker return still need device proof with authorized roles.
3. **Important, market claims.** Both recorded SKR durations qualified. Show real results even if identical. Never force an overnight rejection. Show why a refusal happened only when supported, and keep replay labelled and unable to sign. Attribute CoinGecko next to the data. Existing returns must work through a price outage.
4. **Important, deployment.** The deployed v3 binary used a different build configuration from the default chain build. Preserve the matching lock and record the exact build before any future public release. Never redeploy during this review. See [public evidence](DEVNET-RESULTS.md).

## Acceptance sequence before submission

- Install a self-contained ARM64 build without Metro, USB forwarding, laptop or existing wallet session. Use a fresh wallet. Deny camera, enter PB-07 manually, cancel a signature, change wallets and retry. Verify the fresh signature and distinct trial and receipt states.
- Use an authorized devnet test worker and funded practice borrower separately. Confirm a loan, power off borrower phone, return it once and reconcile credit independently. Rescan after network interruption. No second credit. Never distribute the existing worker private key. Check the current status and due time of the prepared loan before use.
- Verify the packaged build contains no credentials. Save the installed build hash and independent result. Physical loan demand is unverified until the operator pilot.
- Run python integration/check-judge.py for a local sanity check. It cannot prove a release APK works.

## Coordination while the phone is unavailable

Work in the open Return Desk folder only. No one starts F2/F3 or changes board ownership. Backend writes only service/. Mobile writes only mobile/. Reviewer writes only review/findings.md and notes the time of any findings against changing files. Keep raw keys, .practice and private settings out of reports. Preserve existing tests. Do not submit, deploy, start new blockchain writes, or add paid services. Stop these parallel writers before F2.
