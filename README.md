# Return Desk

A native Android app for lending power banks at events. The desk uses live SKR data from the **[CoinGecko API](https://www.coingecko.com/en/api/?utm_source=return-desk&utm_medium=referral)** to price the deposit and decide whether to lend for 4 or 24 hours. A program on **Solana devnet** refunds the exact tokens to the original wallet, even if the borrower’s phone is dead.

[![Phone at 0%? Scan the PB-07 power bank in Return Desk or open its full-size QR tag.](docs/return-desk.svg)](demo/TAG.svg)

<p align="center">
  <a href="https://github.com/jatinvats123/return-desk/releases/latest/download/return-desk.apk"><img src="docs/download.svg" alt="Download Android APK"></a>
  <a href="https://youtu.be/1WYcLK3nuu8"><img src="docs/watch.svg" alt="Watch the 2:31 demo"></a>
  <a href="https://explorer.solana.com/tx/66eBNwe5pH1rWMotAFv8hEXduv38JLbpw1TYoph87SZJZuixKfWfMjm4bqEt9oaQh6h8dvMCevEnjQAmL261cVM?cluster=devnet"><img src="docs/refund.svg" alt="Verify the worker-signed refund on Solana devnet"></a>
</p>

**The slip is genuine. It’s for the wrong loan.** A borrower hands back PB-07 with an old receipt for **5,000 DEMO_SKR**. This time they deposited **5,018.691306**. Going by the slip would leave them [**18.691306 tokens short**](#proof-it-works).

The volunteer scans the QR on the power bank, checks its serial number and signs the return through **[Seeker Connect](#how-solana-mobile-is-used)**. The active loan determines who gets paid and how much.

[**Long Tail**](https://superteam.fun/earn/hackathon/long-tail) · CoinGecko API × Superteam · [Seeker Mobile Apps](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data/) · [Solana devnet](https://explorer.solana.com/address/3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk?cluster=devnet)

## Try it in 60 seconds (no funds needed)

[**Download the signed Android APK**](https://github.com/jatinvats123/return-desk/releases/latest/download/return-desk.apk) · [Release and checksum](https://github.com/jatinvats123/return-desk/releases/latest) · [Watch the 2:31 demo](https://youtu.be/1WYcLK3nuu8) · [Jump to wallet signing at 1:07](https://youtu.be/1WYcLK3nuu8?t=67)

Install on an ARM64 Android phone. **An empty Solflare wallet works for steps 1 and 2.** You can also use another compatible Mobile Wallet Adapter (MWA) wallet. SKR is the market reference. All PB-07 deposits use **DEMO_SKR**, a devnet practice token with no cash value.

1. **[Scan the power bank](https://youtu.be/1WYcLK3nuu8?t=25).** Open **Desk → Borrowing? Scan checkout**. Scan the QR above from another screen or tap **No camera? Use demo tag PB-07**. Look for **Deposit** and **Back on return**.
2. **[Connect and sign](https://youtu.be/1WYcLK3nuu8?t=67).** Scroll to **Practice check-in · optional → Connect wallet → Review check-in → Sign in wallet**. Read and sign the message to see **Check-in verified on this phone**. No tokens move and no staff access is granted.
3. **[Compare the terms](https://youtu.be/1WYcLK3nuu8?t=43).** Tap **What would a new deposit cost?** Then try **What if SKR drops? → −10%**. Watch the two terms move against the same $36 minimum.
4. **[Catch the old slip](https://youtu.be/1WYcLK3nuu8?t=108).** Open **Practice → Try PB-07 without a QR → Example slip 1**. Look for **Same item, two loans** and **Who signed the refund**. Tap **Show return pass** to see the credit.

> **Try the outage.** In **Practice → PB-07 return challenge**, select **Open loan deposit** and turn on **Simulate a price service outage**. The estimate for a new loan disappears. The existing refund stays the same. [Watch at 1:26](https://youtu.be/1WYcLK3nuu8?t=86)

<details>
<summary>Wallet setup, expired quotes and live checks</summary>

- The [release](https://github.com/jatinvats123/return-desk/releases/latest) is ARM64. On a compatible emulator, use the official [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases). The demo uses Solflare on Android.
- If PB-07 is already on loan, scroll past the borrowing request to **Practice check-in**. It works while the unit is out. You can also check receipts and compare terms without a wallet.
- Live quotes expire within 60 seconds. Tap **Refresh** on expired terms or **Get fresh terms** if the wallet took too long. Read the new amount before signing. A replay or a refused term cannot be signed.
- The staff refund needs the registered worker and a network connection to Solana. Anyone can check its [finalized transaction](https://explorer.solana.com/tx/66eBNwe5pH1rWMotAFv8hEXduv38JLbpw1TYoph87SZJZuixKfWfMjm4bqEt9oaQh6h8dvMCevEnjQAmL261cVM?cluster=devnet) without a wallet. If devnet is unavailable, a recorded example is labeled separately.

[Full-size item tag](demo/TAG.svg) · [First slip](demo/SLIP-A.svg) · [Second slip](demo/SLIP-B.svg) · [API health](https://return-desk-judge.spotted-worker.workers.dev/health)

</details>

## How CoinGecko API is used

**Can the same deposit cover four hours but fall short overnight?** Return Desk compares both terms using one [CoinGecko market snapshot](service/src/market.ts#L118-L177). Only the time at risk changes.

- **[Price the deposit](service/src/policy.ts#L59-L68).** Divide the desk’s $42 target by the live USD price of SKR, the Seeker token. Round up to the smallest DEMO_SKR unit.
- **[Check liquidity](service/src/policy.ts#L87-L104).** Screen SKR reserves and 24-hour volume, then use CoinGecko’s USDC price to value a Jupiter quote for that exact size. No swap takes place.
- **[Choose a term](service/src/policy.ts#L69-L82).** Replay 168 hourly closing prices from CoinGecko’s SKR OHLCV data. Allow two hours of grace and two for staff review. A term qualifies only if the deposit would have been worth at least $36 at the end of every historical window.

**Without fresh CoinGecko data, the desk cannot issue a new live SKR quote.** The [Cloudflare Worker](service/src/runtime.ts) keeps the API key outside the APK. An existing refund can still settle on Solana because the vault already holds the exact token amount.

| PB-07 · $36 desk minimum | 4 hours | 24 hours |
| --- | ---: | ---: |
| Loan + grace + review | 8 h | 28 h |
| Lowest historical end value | $40.66 | $39.25 |
| After a **hypothetical** further 10% drop | $36.59 | $35.32 |
| Margin in that scenario | **$0.59 above** | **$0.68 below** |

[Recorded comparison, 15 Dec 2026](integration/judge-api/2026-12-15-https-wifi-F2.jsonl#L2) · Powered by [CoinGecko API](https://www.coingecko.com/en/api/?utm_source=return-desk&utm_medium=referral) · [Fetch a live comparison](https://return-desk-judge.spotted-worker.workers.dev/v1/compare?deskId=desk1&assetId=PB-07&reference=SKR)

**Both terms qualified in the recording.** In the [10% simulation](https://youtu.be/1WYcLK3nuu8?t=55), only the four-hour loan clears the minimum. The simulation cannot create an offer or change a refund. Live results vary.

<details>
<summary>Trace the CoinGecko endpoints, data checks and decision in code</summary>

The Worker calls CoinGecko under `/api/v3/onchain/networks/solana`. The app shows the source and UTC market time alongside the quote.

| Endpoint | What the desk uses |
| --- | --- |
| `tokens/{mint}` | SKR and USDC prices, mint and coin ID, last trade time, SKR reserves and 24-hour volume |
| `tokens/{mint}/trades` | If the timestamp is missing, a recent trade must confirm the mark within 5% |
| `tokens/{SKR mint}/ohlcv/hour` | 168 completed hourly closes give 160 windows of 8 hours and 140 windows of 28 hours |
| `pools/{SOL-USDC pool}/ohlcv/hour` | USDC history from a fixed pool with the USDC mint explicitly selected |

The desk requires at least $10,000 in reserves and $1,000 in daily volume. The indicative route must cover both $36 and 95% of the marked deposit. Missing hourly prices or a market observation older than 120 seconds block new quotes. The $36 floor is a desk policy. Future losses can exceed the historical sample.

A [controlled service test](service/test/compare.test.ts#L41-L58) shows how the [eligibility rule](service/src/policy.ts#L111-L123) accepts four hours (`WITHIN_POLICY`) and refuses 24 hours (`DURATION_RISK`) using the same deposit. The [what-if calculation](mobile/features/compare/scenario.ts) runs separately on the phone.

</details>

## Screenshots

<table align="center">
  <tr>
    <th width="50%">Checkout · CoinGecko API</th>
    <th width="50%">Return · Solana devnet</th>
  </tr>
  <tr>
    <td align="center">
      <a href="docs/screenshots/01-scan-checkout.png"><img src="docs/screenshots/01-scan-checkout.png" width="172" alt="PB-07 checkout shows the same amount due back"></a>
      <a href="docs/screenshots/02-compare.png"><img src="docs/screenshots/02-compare.png" width="172" alt="Both terms clear the desk minimum in this snapshot"></a>
    </td>
    <td align="center">
      <a href="docs/screenshots/03-two-loans.png"><img src="docs/screenshots/03-two-loans.png" width="172" alt="The first loan is refunded and the next one is open"></a>
      <a href="docs/screenshots/04-return-pass.png"><img src="docs/screenshots/04-return-pass.png" width="172" alt="The original borrower received 5,000 DEMO_SKR"></a>
    </td>
  </tr>
</table>

[Scan PB-07](docs/screenshots/01-scan-checkout.png) · [Compare 4 h and 24 h](docs/screenshots/02-compare.png) · [Identify the old slip](docs/screenshots/03-two-loans.png) · [Verify the return](docs/screenshots/04-return-pass.png)

Market data provided by [CoinGecko](https://www.coingecko.com/?utm_source=return-desk&utm_medium=referral). The [demo](https://youtu.be/1WYcLK3nuu8) shows Solflare signing a practice check-in on a Motorola phone, followed by a [read-only refund check](https://youtu.be/1WYcLK3nuu8?t=131). Loading sequences are sped up, the wallet home screen is omitted and the narration after the intro is AI-generated.

## How Solana Mobile is used

The Android app builds on the [official Expo Seeker Connect template](mobile/README.md#official-template-notes). It uses React Native and [Seeker Connect over Mobile Wallet Adapter (MWA)](mobile/components/seeker-wallet-provider.tsx#L112-L173) to connect a wallet, sign messages and submit transactions.

**What you can sign with an empty wallet.** The [practice check-in](https://youtu.be/1WYcLK3nuu8?t=67) asks Solflare to sign a message containing the item, wallet, terms, nonce and expiry. The app [verifies the Ed25519 signature](mobile/features/checkin/checkin.ts#L100-L134) on the phone. No deposit is created.

**What happens on Solana devnet.** Checkout uses two phones. Only the desk phone needs to work at return.

1. **Offer.** The borrower scans the unit and signs a [borrowing request](mobile/features/request/borrow-request.ts). The volunteer uses the [desk camera](mobile/features/intake/qr-scanner.tsx) to scan the request QR and approves a fresh [offer](mobile/features/offer/offer-builder.tsx).
2. **Fund.** The borrower reviews the terms and signs a transaction. The [Rust program](chain/src/program.rs#L125-L159) moves the exact deposit into a separate token vault for that loan.
3. **Return.** The registered worker inspects the unit and signs [settlement](chain/src/program.rs#L161-L192). The program checks the active loan and returns the original amount to the borrower’s token account. The worker cannot redirect the refund. A slip can only look up a loan.

**Why the native service matters.** On a Motorola test phone, Android sometimes closed the app when Solflare opened. A [Kotlin foreground service](mobile/plugins/wallet-session/WalletSessionService.kt) now keeps the app at foreground priority until the [wallet handoff](mobile/docs/wallet-session.md) finishes or times out.

## Proof it works

**Same power bank, same borrower, two different deposits.** You can verify both devnet loans without signing anything.

| PB-07 | Deposit in DEMO_SKR | Public evidence |
| --- | ---: | --- |
| First loan · fixed practice offer | 5,000 | [Funded](https://explorer.solana.com/tx/2zLZxQFagJVYgqTH2GxvwD9VSktXxY7yj8UYX4TTHDLA6xvSgd2aq6cpomBXkZUApdkqXMKWmL7LprDLQphhxyfz?cluster=devnet) → [worker refunded 5,000](https://explorer.solana.com/tx/66eBNwe5pH1rWMotAFv8hEXduv38JLbpw1TYoph87SZJZuixKfWfMjm4bqEt9oaQh6h8dvMCevEnjQAmL261cVM?cluster=devnet) |
| Second loan · [live CoinGecko quote](integration/planned-second.json) | 5,018.691306 | [Funded](https://explorer.solana.com/tx/5QyagGTgYoUEQZFvn1mixqg1PW1LC5EedSmrnvMia19W2Vtk9KPDYyGZfJmKDZf74kTtk3DJV5z2A82VVHvKBZWX?cluster=devnet) → [open at the recorded check](integration/prepared-loan.json) |

**Follow the CoinGecko quote into the vault.** The [second offer](integration/planned-second.json) and [funded loan](mobile/config/open-loan.json) share the same loan ID and `principalRaw` of `5018691306`. With six decimals, that's exactly **5,018.691306 DEMO_SKR**.

**Check who got paid.** On the [first receipt](integration/verified-return.json), the vault balance fell from **5,000 to 0** and the borrower's balance rose from **5,000 to 10,000**. A second refund attempt failed in simulation. The [receipt verifier](mobile/features/receipt/loan-evidence.ts) checks the finalized transaction, worker signature and both balance changes before reporting a refund.

[Program on Solana Explorer](https://explorer.solana.com/address/3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk?cluster=devnet) · [Deployment](https://explorer.solana.com/tx/4Cfq76PjgLGD1iuemRLDXD71vTDFKBfsR9UrUdopobYDvZAautd8mNH2R1f7shmx8HavTRPv1WVdZM6Lfrp6Y547?cluster=devnet) · [Deployed program checksum](integration/judge-api/2026-12-15-program-F2.json) · [Finalized receipts](integration/judge-api/2026-12-15-receipts-F2.jsonl) · [Devnet results](integration/DEVNET-RESULTS.md)

<details>
<summary>Run the live checks · 567 app tests, 40 service tests, 24 program scenarios</summary>

Run the three [read-only live checks](mobile/features/receipt/live-devnet.test.ts) from the repository root with Node.js 24 and Bash. No wallet, Android SDK or API key is needed.

```bash
cd mobile
npm ci
RETURN_DESK_LIVE_TEST=1 \
RETURN_DESK_COMPARE_URL=https://return-desk-judge.spotted-worker.workers.dev \
npm test -- features/receipt/live-devnet.test.ts --reporter=verbose
```

Look for `prior checked`, `second checked` and a timestamped `compare` line. A receipt marked `unavailable` or `transition` is inconclusive even if the test passes. The [saved receipts](integration/judge-api/2026-12-15-receipts-F2.jsonl) show the last recorded result.

- The mobile suite passed 567 tests, with four opt-in network checks skipped. A separate live run verified both PB-07 receipts, the return challenge and the paired quote.
- All 40 service tests passed, including [duration policy](service/test/policy.test.ts) and [comparison consistency](service/test/compare.test.ts).
- The [recorded LiteSVM run](integration/DEVNET-RESULTS.md#build-and-testing) passed 24 scenarios against the devnet v3 binary. They cover wrong workers, old receipts and repeat refunds.

</details>

## Setup

Use Node.js 24, the Android SDK, a JDK and an Android device. Run these commands in Bash from the repository root.

```bash
cd mobile
npm ci
cp .env.example .env.local
```

In `mobile/.env.local`, set the two values below and leave the training fields in [`.env.example`](mobile/.env.example) blank. This uses the same public devnet setup as the APK. No API keys go on the phone.

```dotenv
EXPO_PUBLIC_SERVICE_URL=https://return-desk-judge.spotted-worker.workers.dev
EXPO_PUBLIC_DESK_DEVNET=1
```

```bash
npm run typecheck
npm test -- --maxWorkers=2 --testTimeout=15000
npx expo run:android
```

<details>
<summary>Run the pricing service locally or reproduce the program build</summary>

From the repository root, copy the [server settings](service/dev-vars.example). Add your own `COINGECKO_API_KEY` and `JUPITER_API_KEY` to `service/.dev.vars`. Set `COINGECKO_TIER` to `pro` for an Analyst key or `demo` for a Demo key. Keep credentials out of `EXPO_PUBLIC_*`.

```bash
cd service
npm ci
cp dev-vars.example .dev.vars
# Fill in the server keys before starting the local API.
npm test
node --env-file=.dev.vars scripts/local-devnet.mjs
```

The server listens on `http://127.0.0.1:8789`. For a USB-connected Android device, run `adb reverse tcp:8789 tcp:8789`, set `EXPO_PUBLIC_SERVICE_URL=http://127.0.0.1:8789` and restart Metro.

For the deployed program, run `./chain/scripts/devnet-v3.ps1 -Rebuild` from the root in PowerShell with Docker running. It checks the rebuilt binary against the recorded SHA-256. See the [build and verification notes](integration/DEVNET-RESULTS.md#build-and-testing) for the 24 LiteSVM scenarios.

[Android build guide](mobile/docs/judge-release.md) · [Service runbook](service/exports/run.md) · [Rust program](chain/README.md)

</details>

## Built during the hackathon

During the **1–15 December 2026** build window, I built the CoinGecko pricing policy, Android checkout and return flows, native wallet handoff service, Solana vault program, receipt verifier and return challenge. The app started from the [official Expo Seeker Connect template](mobile/docs/template-original-sha256.txt) ([license](mobile/LICENSE)) and adapted existing wallet, network and UI helpers [credited in source](mobile/components/seeker-wallet-provider.tsx#L1-L2).

**Next step** · Test a shift change at a real event before submitting to the Solana dApp Store. Can a new volunteer spot the old slip and refund the right loan without help? A worker still has to inspect each unit and approve its return. The first event pilot is pending.

Built by Jatin Vats · [@Jatiiiiin0](https://x.com/Jatiiiiin0) · [GitHub](https://github.com/jatinvats123/return-desk) · [Release and APK checksum](https://github.com/jatinvats123/return-desk/releases/latest)
