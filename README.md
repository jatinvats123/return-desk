# [![Return Desk — CoinGecko prices the deposit. Solana keeps the refund exact. Scan the PB-07 power bank in Return Desk.](docs/return-desk.svg)](demo/TAG.svg)

<p align="center">
  <a href="https://github.com/jatinvats123/return-desk/releases/latest/download/return-desk.apk"><img src="docs/download.svg" alt="Download Android APK"></a>
  <a href="https://youtu.be/1WYcLK3nuu8"><img src="docs/watch.svg" alt="Watch the 2:30 demo"></a>
  <a href="https://explorer.solana.com/tx/66eBNwe5pH1rWMotAFv8hEXduv38JLbpw1TYoph87SZJZuixKfWfMjm4bqEt9oaQh6h8dvMCevEnjQAmL261cVM?cluster=devnet"><img src="docs/refund.svg" alt="Verify the worker-signed refund on Solana devnet"></a>
</p>

**A borrower returns a power bank. Their phone is dead, and the receipt is for the wrong loan.**

At the event charging desk, the old slip says **5,000 tokens**. Paying that amount would leave the borrower [**18.691306 tokens short**](#proof-it-works). With Return Desk, a volunteer scans power bank **PB-07** on Android, checks its serial number and signs the correct refund.

At checkout, the desk uses **[CoinGecko API](https://www.coingecko.com/en/api/?utm_source=return-desk&utm_medium=referral)** to size the deposit from the live SKR price and decide whether to lend for 4 or 24 hours. At return, **Solana** sends the exact token amount back to the original wallet, even if the price feed is down.

[**Long Tail**](https://superteam.fun/earn/hackathon/long-tail) · CoinGecko API × Superteam · [Seeker Mobile Apps](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data/) · [Solana devnet](https://explorer.solana.com/address/3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk?cluster=devnet)

## Try it in 60 seconds (no funds needed)

[**Install the signed APK**](https://github.com/jatinvats123/return-desk/releases/latest) on an ARM64 Android phone. For a quick wallet test, do steps 1 and 2 with Solflare or another Mobile Wallet Adapter wallet. An empty wallet works. **DEMO_SKR is a practice token with no cash value.**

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

**Can the same deposit cover four hours but fall short overnight?** The desk uses one CoinGecko snapshot for both terms, so only the time at risk changes.

- **Price the deposit.** Divide $42 by the live USD price of SKR, the Seeker token. Round up to the smallest DEMO_SKR unit.
- **Check liquidity.** Screen SKR reserves and 24-hour volume, then use CoinGecko's USDC price to value a Jupiter quote for that exact size. No swap takes place.
- **Choose a term.** Replay a week of hourly SKR prices. Add two hours of grace and two for staff review. The deposit must be worth at least $36 at the end of every simulated loan window.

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

The [Cloudflare Worker](service/src/runtime.ts) calls CoinGecko under `/api/v3/onchain/networks/solana`. The API key stays on the server. The app shows the source and UTC market time alongside the quote.

| Endpoint | What the desk uses |
| --- | --- |
| `tokens/{mint}` | SKR and USDC prices, mint and coin ID, last trade time, SKR reserves and 24-hour volume |
| `tokens/{mint}/trades` | If the timestamp is missing, a recent trade must confirm the mark within 5% |
| `tokens/{SKR mint}/ohlcv/hour` | 168 completed hourly closes give 160 windows of 8 hours and 140 windows of 28 hours |
| `pools/{SOL-USDC pool}/ohlcv/hour` | USDC history from a fixed pool with the USDC mint explicitly selected |

The desk requires at least $10,000 in reserves and $1,000 in daily volume. The indicative route must cover both $36 and 95% of the marked deposit. Missing hourly prices or a market observation older than 120 seconds block new quotes. The $36 floor is a desk policy. Future losses can exceed the historical sample.

[CoinGecko adapter](service/src/market.ts) · [Policy and rounding](service/src/policy.ts) · [Jupiter route](service/src/route.ts) · [What-if calculation](mobile/features/compare/scenario.ts)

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

<p align="center">
  <a href="https://youtu.be/1WYcLK3nuu8?t=25">Scan</a> ·
  <a href="https://youtu.be/1WYcLK3nuu8?t=43">Compare</a> ·
  <a href="https://youtu.be/1WYcLK3nuu8?t=108">Check the slip</a> ·
  <a href="https://youtu.be/1WYcLK3nuu8?t=131">Save the pass</a><br>
  Market data provided by <a href="https://www.coingecko.com/?utm_source=return-desk&amp;utm_medium=referral">CoinGecko</a>
</p>

The [2:30 demo](https://youtu.be/1WYcLK3nuu8) shows the Android app and Solflare on a Motorola phone. Loading sequences are sped up, the wallet home screen is omitted and the narration after the intro is AI-generated.

## How Solana Mobile is used

**At checkout, two phones face each other. At return, only the desk phone needs to work.**

1. The borrower scans the unit and signs a [borrowing request](mobile/features/request/borrow-request.ts). The volunteer scans that QR with the desk phone and approves a fresh [offer](mobile/features/offer/offer-builder.tsx).
2. The borrower reviews the offer in the app and signs in their wallet. The [Solana program](chain/src/program.rs#L125) moves the exact deposit into a separate vault for this loan.
3. The volunteer inspects the returned unit and signs [settlement](chain/src/program.rs#L161). The program checks the active loan and sends the original principal to the borrower's token account. The worker cannot choose another recipient. A slip can only look up a loan.

The native Expo / React Native app uses [Seeker Connect over Mobile Wallet Adapter](mobile/components/seeker-wallet-provider.tsx). The [practice check-in](mobile/features/checkin/checkin.ts) verifies an Ed25519 signature locally over the item, wallet, terms, nonce and expiry. Funding and settlement are separate on-chain transactions.

**Why the native service matters.** On a Motorola test phone, Android sometimes closed the app when Solflare opened. A [Kotlin foreground service](mobile/docs/wallet-session.md) now keeps the wallet handoff at foreground priority until the request finishes or times out.

## Proof it works

**Same power bank, same borrower, two different deposits.** You can verify both devnet loans without signing anything.

| PB-07 | Deposit in DEMO_SKR | Public evidence |
| --- | ---: | --- |
| First loan · fixed practice offer | 5,000 | [Funded](https://explorer.solana.com/tx/2zLZxQFagJVYgqTH2GxvwD9VSktXxY7yj8UYX4TTHDLA6xvSgd2aq6cpomBXkZUApdkqXMKWmL7LprDLQphhxyfz?cluster=devnet) → [worker refunded 5,000](https://explorer.solana.com/tx/66eBNwe5pH1rWMotAFv8hEXduv38JLbpw1TYoph87SZJZuixKfWfMjm4bqEt9oaQh6h8dvMCevEnjQAmL261cVM?cluster=devnet) |
| Second loan · [live CoinGecko quote](integration/planned-second.json) | 5,018.691306 | [Funded](https://explorer.solana.com/tx/5QyagGTgYoUEQZFvn1mixqg1PW1LC5EedSmrnvMia19W2Vtk9KPDYyGZfJmKDZf74kTtk3DJV5z2A82VVHvKBZWX?cluster=devnet) → [open at the recorded check](integration/prepared-loan.json) |

**Follow the CoinGecko quote into the vault.** The [second offer](integration/planned-second.json) and [funded loan](mobile/config/open-loan.json) share the same loan ID and `principalRaw` of `5018691306`. With six decimals, that's exactly **5,018.691306 DEMO_SKR**.

**Check who got paid.** On the [first receipt](integration/verified-return.json), the vault balance fell from **5,000 to 0** and the borrower's balance rose from **5,000 to 10,000**. A second refund attempt failed in simulation. The [receipt verifier](mobile/features/receipt/loan-evidence.ts) checks the finalized transaction, worker signature and both balance changes before reporting a refund.

[Program on Solana Explorer](https://explorer.solana.com/address/3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk?cluster=devnet) · [Deployment](https://explorer.solana.com/tx/4Cfq76PjgLGD1iuemRLDXD71vTDFKBfsR9UrUdopobYDvZAautd8mNH2R1f7shmx8HavTRPv1WVdZM6Lfrp6Y547?cluster=devnet) · [Devnet results](integration/DEVNET-RESULTS.md) · [Live receipt tests](mobile/features/receipt/live-devnet.test.ts)

<details>
<summary>Verification results · 567 app tests, 40 service tests, 24 program scenarios</summary>

- The mobile suite passed 567 tests, with four opt-in network checks skipped. A separate run of the [live checks](mobile/features/receipt/live-devnet.test.ts) checked both PB-07 receipts, the return challenge and the paired quote.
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
