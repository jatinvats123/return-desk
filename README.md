<div align="center">

# Return Desk

**Lend a power bank against a crypto deposit. Get the exact deposit back to the right wallet, even if the borrower's phone is dead.**

**CoinGecko prices the next loan. Solana keeps the refund exact.**

[**⬇ Download the APK**](https://github.com/jatinvats123/return-desk/releases/latest) &nbsp;·&nbsp;
[**▶ Watch the demo (2:30)**](https://youtu.be/1WYcLK3nuu8) &nbsp;·&nbsp;
[**Try it in 60 seconds**](#try-it-in-60-seconds-no-funds-needed) &nbsp;·&nbsp;
[**How CoinGecko API is used**](#how-coingecko-api-is-used) &nbsp;·&nbsp;
[**How Solana Mobile is used**](#how-solana-mobile-is-used)

![Native Android](https://img.shields.io/badge/Native-Android%20%C2%B7%20Expo%20%2F%20React%20Native-3DDC84)
![Seeker Connect](https://img.shields.io/badge/Wallet-Seeker%20Connect%20%2F%20MWA-9945FF)
![CoinGecko API](https://img.shields.io/badge/Market%20data-CoinGecko%20API-8DC63F)
![Solana devnet](https://img.shields.io/badge/Program-Solana%20devnet%20(native%20Rust)-14F195)
![Tests](https://img.shields.io/badge/tests-567%20app%20%C2%B7%2040%20backend%20%C2%B7%2024%20program-brightgreen)

Built for **Long Tail (CoinGecko API × Superteam)**, **Seeker Mobile Apps** track. Everything here was written in the hackathon window, 1–15 Dec 2026.

Market data provided by [CoinGecko](https://www.coingecko.com/?utm_source=return-desk&utm_medium=referral) · Powered by [CoinGecko API](https://www.coingecko.com/en/api/?utm_source=return-desk&utm_medium=referral)

</div>

---

## The problem, in one scene

A festival charger desk lends out numbered power banks. Each borrower leaves a deposit. Hours later **PB-07** comes back, but:

- the borrower's phone is **dead**, so they can't sign anything;
- they're holding an **old paper slip** from an earlier loan of the same power bank;
- the person who lent it went home, and a **new volunteer** is on shift;
- the token price has **moved** since the deposit was taken.

How much goes back, and to whom? Today the answer is a spreadsheet, a cash box and trust. **Return Desk** turns it into one scan:

1. **CoinGecko** decides what a *new* deposit should be, and which loan durations are safe to offer at today's prices.
2. **Solana** locks each deposit in its own on-chain vault. Only the desk worker can release it, and only to the **original borrower's wallet**. The borrower doesn't need to sign, so a dead phone is fine.
3. **The phone camera** links the two records to one physical serial number: the item tag and the receipt.

> Who it's for: the person behind any desk that lends gear against a deposit (event charger desks, coworking front desks, hackathon hardware tables, equipment libraries). It runs on the phone they already have in their hand.

---

## Demo video

[![Return Desk demo video: phone dead? Refund still exact.](docs/demo-thumbnail.png)](https://youtu.be/1WYcLK3nuu8)

**[▶ Watch on YouTube (2:30)](https://youtu.be/1WYcLK3nuu8)**: a real screen recording on an Android phone with Solflare. Loading screens are sped up and the wallet home screen is cut out. The narration after the intro is an AI voiceover.

| Time | What you see |
|---|---|
| [0:25](https://youtu.be/1WYcLK3nuu8?t=25) | **Price the loan:** scan PB-07, deposit from the live CoinGecko SKR price |
| [0:43](https://youtu.be/1WYcLK3nuu8?t=43) | **Choose the duration:** CoinGecko hourly history, 4 h vs 24 h, "What if SKR drops 10%?" |
| [1:07](https://youtu.be/1WYcLK3nuu8?t=67) | **Connect and sign:** Mobile Wallet Adapter hand-off to Solflare, practice check-in verified on the phone |
| [1:26](https://youtu.be/1WYcLK3nuu8?t=86) | **The return problem:** old receipt vs today's estimate, with a simulated CoinGecko outage |
| [1:48](https://youtu.be/1WYcLK3nuu8?t=108) | **Prove the refund:** the old receipt checked live on Solana devnet, and who signed the refund |
| [2:11](https://youtu.be/1WYcLK3nuu8?t=131) | **Save the pass and try PB-07 yourself** |

---

## Screenshots

| Scan checkout: deposit from live CoinGecko price | 4 h vs 24 h: CoinGecko history decides the term | Same item, two loans: receipt checked live on Solana | Return pass: verified refund timeline |
|:---:|:---:|:---:|:---:|
| ![Scan checkout](docs/screenshots/01-scan-checkout.png) | ![4 h vs 24 h comparison](docs/screenshots/02-compare.png) | ![Same item, two loans](docs/screenshots/03-two-loans.png) | ![Return pass](docs/screenshots/04-return-pass.png) |

---

## Try it in 60 seconds (no funds needed)

You need **one Android phone or emulator**. No tokens, no SOL, no account. A wallet is needed for step 4 only: any Mobile Wallet Adapter wallet works (Solflare, Phantom, or [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases) on an emulator).

1. **Install** the APK from the [latest release](https://github.com/jatinvats123/return-desk/releases/latest) (signed ARM64 release build) and open **Return Desk**. It starts on the **Desk** tab.
2. **Scan an item.** Tap **Borrowing? Scan checkout**, then scan the PB-07 tag ([`demo/TAG.svg`](demo/TAG.svg), or open [`demo/SHOW-ON-LAPTOP.html`](demo/SHOW-ON-LAPTOP.html) and press **1**). No second screen? Tap **No camera? Use demo tag PB-07**.
   → You see the **deposit**, computed from the **live CoinGecko SKR price**, with **Data provided by CoinGecko** and the UTC market time beside it.
3. **Let CoinGecko pick the duration.** Tap **What would a new deposit cost?**
   → Bars for **4 h vs 24 h** from one CoinGecko snapshot, against the **$36 desk minimum**. Open **What if SKR drops?** (marked **Hypothetical**) and tap **−10%** to watch one term clear while the other falls short.
4. **Connect and sign.** Scroll to **Practice check-in · optional** → **Connect wallet** → **Review check-in** → **Sign in wallet**.
   → **Check-in verified on this phone.** The app verifies your signature locally. It's a message: **no transaction, no token movement, no staff permission**.
5. **Catch the honest mistake.** Open the **Practice** tab → **Try PB-07 without a QR** → **Example slip 1**.
   → **Checked live on Solana devnet**: *"Earlier loan refunded · 5,000 DEMO_SKR"* sits next to a **different loan for the same PB-07 that is still open** (5,018.691306 DEMO_SKR). Scroll to **Same item, two loans** and **Who signed the refund**, then tap **Show return pass** → **Save on this phone**.
6. **Break the price feed.** Practice → **PB-07 return challenge** → choose what goes back, then turn on **Simulate a price service outage**.
   → The new-loan estimate disappears. **The refund owed does not change.**

Staff returns (the step that actually moves tokens back) need the registered worker wallet, so they're not in the judge path. That's deliberate: a stranger's wallet must never get staff rights. You can still inspect a finished worker-signed refund on devnet in step 5 (**Example slip 1**), and the demo video walks through it.

---

## How Return Desk meets the judging criteria

| Criterion (from the track page) | What Return Desk does | Check it here |
|---|---|---|
| **Usefulness:** a real problem for a specific user | A deposit desk has to answer "how much goes back, to which wallet?" across shift changes, dead phones and old slips. Return Desk answers it with one scan and an on-chain record, so the borrower never has to sign at return. | [The problem](#the-problem-in-one-scene) · [Feature tour](#feature-tour) |
| **CoinGecko data at work:** the data drives the product | CoinGecko sets the **deposit size** (live price), decides **which durations the desk may offer** (168 hourly candles → worst-case drawdown over each loan window), gates on **liquidity** (reserve and 24 h volume) and checks **freshness** (last trade ≤ 120 s). Without CoinGecko, no new loan can be priced. | [How CoinGecko API is used](#how-coingecko-api-is-used) · [`service/src/market.ts`](service/src/market.ts) · [`service/src/policy.ts`](service/src/policy.ts) |
| **Execution:** works end to end, and judges run connect and sign | Signed ARM64 APK. Live HTTPS backend. A deployed devnet program with **verified on-chain bytes**. A real **worker-only refund on devnet**. 567 app tests, 40 backend tests, 24 program scenarios. | [Proof](#proof-it-works) · [Run it yourself](#setup) |
| **Solana integration:** meaningful MWA or Seeker Connect use | A native Rust program with per-loan vaults, worker-authorized offers, exact funding and atomic refunds. **Seeker Connect / Mobile Wallet Adapter** for connecting, signing messages (check-in, borrowing request) and signing transactions (offer, fund, return). Receipts are verified against **finalized** devnet transactions. | [How Solana Mobile is used](#how-solana-mobile-is-used) · [`chain/src/program.rs`](chain/src/program.rs) |
| **Design and demo:** clear mobile UX and a 3-minute story | Four tabs (Desk, Activity, Practice, Settings) in plain English. One-thumb flows with a camera fallback on every scan. Flows survive the wallet hand-off and resume where you left them. | [Screenshots](#screenshots) · [Demo video](https://youtu.be/1WYcLK3nuu8) |
| **Bonus:** Seeker-specific | Deposits are priced against **SKR**, the Seeker token, using CoinGecko's on-chain SKR data. Built on the official **Seeker Connect** Expo template, with a release-signed APK. | [SKR pricing](#how-coingecko-api-is-used) · [Template provenance](mobile/docs/template-original-sha256.txt) |

### Submission requirements checklist

| Requirement | Status |
|---|---|
| Started from an official Solana Mobile template | ✅ Expo **Seeker Connect** template (`expo-kit-minimal`); provenance hashes in [`mobile/docs/template-original-sha256.txt`](mobile/docs/template-original-sha256.txt). Rebuilt into a new product, not a reskin. |
| Native Android (no PWA or wrapped web app) | ✅ Expo / React Native 0.88, plus a custom native Kotlin module ([`mobile/plugins/wallet-session/`](mobile/plugins/wallet-session)) |
| Working wallet flow (MWA / Seeker Connect) | ✅ Connect plus message signing, testable with an empty wallet. Transaction signing for staff and borrower roles. |
| CoinGecko API at the core, attributed where shown | ✅ **Data provided by CoinGecko** sits next to every market number in the app |
| API key never in the APK | ✅ Keys live only in the backend (Cloudflare Worker secrets). The app calls our HTTPS proxy. Nothing is committed (see [`.gitignore`](.gitignore)). |
| Deployed (devnet or mainnet) | ✅ Program [`3YsC2nAK…a2sPk`](https://explorer.solana.com/address/3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk?cluster=devnet) on devnet; backend live over HTTPS |
| Public repo, APK in README, demo ≤ 3 min | ✅ This repo · [APK](https://github.com/jatinvats123/return-desk/releases/latest) · [Video](https://youtu.be/1WYcLK3nuu8) |
| Setup steps, `.env.example` with no real keys | ✅ [Setup](#setup) · [`mobile/.env.example`](mobile/.env.example) · [`service/dev-vars.example`](service/dev-vars.example) |
| 2–4 screenshots | ✅ [Screenshots](#screenshots) |
| Built from 1 Dec | ✅ All of it: [Built during the hackathon](#built-during-the-hackathon) |

---

## How CoinGecko API is used

CoinGecko is the engine of every **new** loan. It answers the two questions a deposit desk can't answer alone: *how many tokens make a fair deposit right now*, and *is it safe to lend for 4 hours, or for a whole day?*

### The endpoints and what each one decides

All calls go from our backend ([`service/`](service), Hono on Cloudflare Workers) to the CoinGecko on-chain API for **Solana**, with the key in a server-side header. The app never talks to CoinGecko directly and never holds a key.

| CoinGecko endpoint | Fields we read | What it decides in the product |
|---|---|---|
| `GET /onchain/networks/solana/tokens/{SKR mint}` | `price_usd` | **Deposit size.** $42 target ÷ SKR price, rounded **up** to the smallest token unit. |
| ″ | `total_reserve_in_usd`, `volume_usd.h24` | **Liquidity gate.** No loan if reserve < $10,000 or 24 h volume < $1,000. |
| ″ | `address`, `coingecko_coin_id`, `last_trade_timestamp` | **Safety.** The mint and CoinGecko ID must match our allowlist (no lookalike tokens), and the last trade must be ≤ 120 s old. |
| `GET /onchain/networks/solana/tokens/{SKR mint}/ohlcv/hour` | 168 completed hourly candles | **Which durations the desk offers.** For each term we replay every historical window of *loan time + 2 h grace + 2 h staff review* (8 h for a 4 h loan, 28 h for a 24 h loan) and take the **worst** end value. A term is refused if that worst case falls below the **$36 desk minimum**. |
| `GET /onchain/networks/solana/tokens/{mint}/trades` | latest trade price and time | **Freshness fallback.** When token metadata omits the trade time, a recent trade must corroborate the price within 5%. |
| `GET /onchain/networks/solana/pools/{SOL/USDC pool}/ohlcv/hour` | hourly USDC history and mark | **USDC deposits and route valuation.** It values a DEMO_USDC deposit, and converts the Jupiter liquidity route's output to USD. |

A separate **Jupiter** indicative quote (read-only, never a trade) checks that the exact deposit size could actually be sold. CoinGecko's USDC mark values that route.

### A real answer from the live backend (15 Dec 2026, 18:29 UTC)

`GET /v1/compare?deskId=desk1&assetId=PB-07&reference=SKR` prices both terms from **one** CoinGecko observation:

| | 4-hour loan | 24-hour loan |
|---|---|---|
| Deposit (same snapshot) | 4,988.927955 DEMO_SKR (= $42.00) | 4,988.927955 DEMO_SKR (= $42.00) |
| Risk window (loan + grace + review) | 8 h | 28 h |
| Worst historical end value (CoinGecko hourly) | **$40.656304** | **$39.246136** |
| Desk minimum | $36.00 | $36.00 |
| Margin | +$4.66 | +$3.25 |
| Decision | ✅ `WITHIN_POLICY` | ✅ `WITHIN_POLICY` |

**What if SKR drops 10%?** The app scales that same snapshot with exact decimal maths: 4 h → **$36.59 (still clears)**, 24 h → **$35.32 (falls short)**. The desk can see it would offer only the shorter loan. Every value carries a **Hypothetical** label, and history doesn't predict future prices.

### Where CoinGecko data appears in the app

- **Scan checkout:** the deposit and "back on return" amount, from the live price.
- **New deposit estimate:** 4 h vs 24 h bars, desk-minimum marker, margin, and the reason for any refusal.
- **What if SKR drops?:** 0 / −10 / −20 / −30% scenarios on the same snapshot.
- **PB-07 return challenge:** today's estimate shown *beside* the locked obligation, to teach that they are different numbers.
- **Settings:** *Price quotes: Live · CoinGecko-based.*

Every one of these shows **Data provided by CoinGecko** and the UTC market time next to the numbers, per the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide).

### The rule that makes it trustworthy

**CoinGecko prices new loans. It never touches an existing refund.** A refund is the exact token amount the borrower locked on-chain. If CoinGecko is unreachable, stale, or returns a gap in the candles, new quotes **fail closed** (HTTP 503 with a reason). Returns and receipt checks keep working. You can try this yourself with **Simulate a price service outage**.

<details>
<summary><b>Data-quality guards</b> (why a bad candle can't produce a bad loan)</summary>

- Responses are schema-validated with zod, size-capped at 2 MB and time-boxed. Redirects are refused, so a key can't leak through a redirect.
- Candles that are duplicated, reversed, missing, empty or out of bounds fail closed. The hour in progress is excluded. At least 48 overlapping windows are required.
- Observations are at most 120 s old. Successful snapshots are cached for 15 s, with in-flight de-duplication to protect the shared rate limit. A failed refresh is **never** replaced by a stale snapshot.
- Money is integer maths end to end. Provider prices are held at up to 18 decimal places, deposits are rounded up to the atomic unit, and displays are rounded down to 6 decimals.
- The public backend is HTTPS-only and rate-limited per IP and for pricing overall. It sends `Cache-Control: no-store`.
- Policy write-up: [`service/exports/policy.md`](service/exports/policy.md) · market adapter notes: [`service/exports/market.md`](service/exports/market.md)

</details>

---

## How Solana Mobile is used

### Wallet: Seeker Connect / Mobile Wallet Adapter

The app began as the official **Expo Seeker Connect template** ([provenance](mobile/docs/template-original-sha256.txt)). All wallet traffic goes through `@solana-mobile/seeker-connect-react-native` in [`mobile/components/seeker-wallet-provider.tsx`](mobile/components/seeker-wallet-provider.tsx), with Solana Kit building the transactions.

| Wallet action | Who | What gets signed |
|---|---|---|
| **Practice check-in** | Anyone, even an empty wallet | A human-readable message bound to app, devnet, wallet, item, exact terms, a fresh nonce and an expiry no later than the quote's. Verified on the phone. Moves no tokens. |
| **Borrowing request** | Borrower | A signed request shown as a **QR**. The worker's phone scans it (phone-to-phone checkout). |
| **Create offer** | Desk worker | A transaction writing an expiring on-chain offer for that borrower, item, amount and term. |
| **Lock deposit** | Borrower | A transaction moving the exact deposit into that loan's vault. |
| **Return and refund** | Desk worker only | A transaction releasing the vault to the borrower's original token account. **No borrower signature.** |

**Wallet hand-offs that don't lose your place.** Android can kill an app in the background while the wallet is open. A small native **Kotlin** foreground service ([`mobile/plugins/wallet-session/`](mobile/plugins/wallet-session)) protects the user-started hand-off (it never sees keys or transactions). Flows stay mounted, so a checkout or return resumes at the same step. A signature that comes back after the quote expired is refused with **Get fresh terms**. Signed terms are never silently swapped.

### On-chain: a native Rust program on devnet

Program [`3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk`](https://explorer.solana.com/address/3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk?cluster=devnet) ([source](chain/src)). Native `solana-program`, no Anchor, about 325 lines of Rust that are easy to audit.

| # | Instruction | Signer | What the program enforces |
|---|---|---|---|
| 1 | `initialize` | desk authority | Desk config: worker, allowed practice mints |
| 2 | `register` | desk authority | A numbered asset, such as PB-07 |
| 3 | `offer` | **worker** | Borrower, mint, principal, term and expiry. The asset must be free (previous loan returned or offer expired). |
| 4 | `fund` | **borrower** | Exact principal from the borrower's canonical token account into a per-loan **vault PDA**. Starts the due clock. |
| 5 | `settle` | **worker only** | The loan must be ACTIVE and current for that asset. The vault pays the **exact principal** to the **original borrower's** canonical token account, atomically. A second settle fails, so there's no double refund. |

### Receipts anyone can verify, with no wallet

A receipt QR (`rd:receipt:v1:desk1:PB-07:<64-hex loan id>`) is a **lookup hint, never an authority**. The app reads devnet directly with a pinned read-only client and only shows **"Refunded"** when a **finalized** transaction proves it: instruction 5, the expected accounts in order, the worker as signer, and the exact vault debit and borrower credit. It never infers a refund from a status flag or a balance. If live data is unavailable it says **"Recorded example · live verification unavailable"**. It never shows a fake green check.

---

## Proof it works

**On-chain (Solana devnet, all public):**

- Program deployed ([deployment tx](https://explorer.solana.com/tx/4Cfq76PjgLGD1iuemRLDXD71vTDFKBfsR9UrUdopobYDvZAautd8mNH2R1f7shmx8HavTRPv1WVdZM6Lfrp6Y547?cluster=devnet)). Its on-chain bytes were checked against our reproducible build: SHA-256 `cea863582db3b4415d27fcd78a5e4dcd82107b685914ffaff91bc2087f600808` (build lock and steps in [`integration/DEVNET-RESULTS.md`](integration/DEVNET-RESULTS.md); re-check with [`chain/scripts/devnet-v3.ps1`](chain/scripts/devnet-v3.ps1)).
- **Loan A:** [deposit locked](https://explorer.solana.com/tx/2zLZxQFagJVYgqTH2GxvwD9VSktXxY7yj8UYX4TTHDLA6xvSgd2aq6cpomBXkZUApdkqXMKWmL7LprDLQphhxyfz?cluster=devnet) → [worker-only refund](https://explorer.solana.com/tx/66eBNwe5pH1rWMotAFv8hEXduv38JLbpw1TYoph87SZJZuixKfWfMjm4bqEt9oaQh6h8dvMCevEnjQAmL261cVM?cluster=devnet). The borrower got back exactly 5,000 DEMO_SKR (balance 5,000 → 10,000, vault 5,000 → 0). A repeat attempt was rejected and balances stayed the same.
- **Loan B:** the same PB-07, the same borrower, [funded from a fresh live 4-hour quote](https://explorer.solana.com/tx/5QyagGTgYoUEQZFvn1mixqg1PW1LC5EedSmrnvMia19W2Vtk9KPDYyGZfJmKDZf74kTtk3DJV5z2A82VVHvKBZWX?cluster=devnet) with 5,018.691306 DEMO_SKR locked. This pair is what **Example slip 1 / 2** check live.
- Full log: [`integration/DEVNET-RESULTS.md`](integration/DEVNET-RESULTS.md) · machine-readable: [`integration/verified-return.json`](integration/verified-return.json)

**Live backend (HTTPS, read-only, rate-limited):**

```bash
curl "https://return-desk-judge.spotted-worker.workers.dev/health"
curl "https://return-desk-judge.spotted-worker.workers.dev/v1/compare?deskId=desk1&assetId=PB-07&reference=SKR"
```

**Automated tests:**

| Layer | Result | What it covers |
|---|---|---|
| Android app ([`mobile/`](mobile)) | **567 passed**, 4 skipped (opt-in live-network tests) | Wrong desk, copied tag, wrong old slip, malformed IDs, same item and borrower on different loans, a loan returned later, stale RPC, wrong credit, offline receipts, cancelled signatures, wallet switch, cold start, camera denied, compare API failure |
| Backend ([`service/`](service)) | **40 passed** | Policy maths, mint confusion, missing or stale candles, liquidity refusal, one-snapshot compare, route checks, key hygiene |
| Program ([`chain/`](chain)) | **24 / 24 scenarios** against the deployed v3 binary, in LiteSVM | `old_receipt_cannot_refund_a_new_rental` · `overdue_refund_without_any_price_service` · `worker_refunds_exact_original_borrower_without_borrower_signer` · `identical_and_raced_returns_have_no_second_credit` · `unauthorized_worker_and_missing_worker_signature` · `fund_rejects_wrong_mint_and_rolls_back` · `expired_offer_at_exact_boundary` ([all tests](chain/tests)) |

---

## Feature tour

<details open>
<summary><b>Desk tab</b>: the counter</summary>

- **Borrowing? Scan checkout:** the camera reads the item tag (strict format `rd:v1:desk1:PB-07`, never a URL). Live CoinGecko terms for 4 h or 24 h, with attribution. A quote expires within 60 seconds, so a stale price can never be signed.
- **What would a new deposit cost?** One CoinGecko snapshot, two terms, the desk minimum, a plain-language decision, and **What if SKR drops?**
- **Phone-to-phone checkout:** the borrower signs a borrowing request, which appears as a QR. The worker taps **Start checkout**, scans the tag, then **Scan borrower request**. They get fresh terms and create the **on-chain offer**. The borrower reviews **what your wallet signs** and **locks the deposit**.
- **Return an item** (staff only): scan the tag, confirm *the serial on the unit reads PB-07*, check the amount and the original borrower, then **Confirm return and refund**. A pending transaction shows **Check status**, never a second refund button.
- **My active loan** and **Issued and unresolved loans** are read straight from devnet. An interrupted flow can be resumed.

</details>

<details>
<summary><b>Practice tab</b>: try everything with no wallet and no funds</summary>

- **Verify PB-07 refund:** re-checks the published devnet refund against finalized records.
- **PB-07 return challenge:** "How much goes back?" Today's estimate, the old receipt, or the open loan's deposit? Includes **Simulate a price service outage**.
- **Check any return / Try PB-07 without a QR:** scan or pick an item and a receipt and see **Same item, two loans**, **Who signed the refund**, and an Explorer link for each fact.
- **Your own round trip** (optional, needs a training invitation): lock a practice deposit with your own wallet and watch an isolated training worker refund it exactly.

</details>

<details>
<summary><b>Return pass, Activity and Settings</b></summary>

- **Return pass:** a QR of the receipt code, generated on the phone, with an evidence timeline (**Deposit locked → Refunded to borrower → Borrower credited**). **Save on this phone** works offline.
- **Activity:** your checks, loans and **saved receipts**, filterable.
- **Settings:** wallet, desk-worker status (*This wallet · verified* only for the registered worker), network, RPC, program ID, *Price quotes: Live · CoinGecko-based*, *Signing: Enabled · devnet only*.

</details>

---

## Architecture

```mermaid
flowchart LR
  subgraph PHONE["Android phone"]
    CAM["Camera<br/>item tag + receipt QR"]
    APP["Return Desk app<br/>Expo / React Native"]
    WAL["Wallet app<br/>Seeker Connect / MWA"]
  end
  subgraph WORKER["Backend, Cloudflare Worker (keys live here)"]
    API["/v1/quote · /v1/compare"]
    POL["pilot-risk-v1 policy"]
  end
  CG[("CoinGecko API<br/>Solana on-chain token data<br/>+ hourly OHLCV")]
  JUP[("Jupiter<br/>indicative route")]
  SOL[("Solana devnet<br/>Return Desk program")]

  CAM --> APP
  APP -- "HTTPS, no keys" --> API
  API --> POL
  POL --> CG
  POL --> JUP
  APP -- "sign message / transaction" --> WAL
  WAL -- "signed transaction" --> SOL
  APP -- "read-only, finalized" --> SOL
```

**The life of one loan:** scan the tag → **CoinGecko** prices 4 h / 24 h → the worker signs an **offer** → the borrower signs **fund** (tokens go into the vault PDA) → the item comes back → the worker signs **settle** (vault → original borrower) → **anyone** can verify the receipt read-only.

| Folder | What it is |
|---|---|
| [`mobile/`](mobile) | Android app: Expo SDK 58, React Native 0.88, Seeker Connect, Solana Kit, expo-camera, native Kotlin wallet-session module |
| [`service/`](service) | Backend: Hono on Cloudflare Workers. CoinGecko and Jupiter adapters, risk policy, quote / compare / loan endpoints |
| [`chain/`](chain) | Native Rust Solana program, TypeScript client, LiteSVM runtime tests, reproducible build |
| [`integration/`](integration) | Devnet evidence, verification scripts, recorded public results |
| [`demo/`](demo) | Printable PB-07 tag and example receipt slips for testing the camera flows |

---

## Setup

**Requirements:** Node 22.13+, an Android phone or emulator, Docker (only to rebuild or test the program).

**Android app**

```bash
cd mobile
npm ci
cp .env.example .env.local        # set EXPO_PUBLIC_SERVICE_URL to your backend; no keys go here
npx tsc --noEmit && npm run lint:check && npx vitest run
npx expo run:android              # local debug build
npm run android:judge -- --service-url https://<your-backend>   # signed ARM64 release (needs your own upload key)
```

**Backend**

```bash
cd service
npm ci
npm test
cp dev-vars.example .dev.vars     # add your own COINGECKO_API_KEY here; .dev.vars is gitignored
npm run build && node --env-file=.dev.vars scripts/local-devnet.mjs   # local server on 127.0.0.1:8789
```

For production, keys are stored as Wrangler secrets (`wrangler secret put COINGECKO_API_KEY`) and never in a file.

**Program**: see [`chain/README.md`](chain/README.md). `./scripts/test.ps1` runs the runtime suite in a pinned Linux image. `./scripts/devnet-v3.ps1` checks the archived binary against the public on-chain hash.

---

## Built during the hackathon

Everything in this repository was built from scratch during the Long Tail build window (1–15 Dec 2026): the Solana program, the backend and CoinGecko policy engine, the Android app and its native module, the receipt verifier, the 4 h vs 24 h comparison, **What if SKR drops?**, the return pass, phone-to-phone checkout, the practice check-in and the training desk. Only the official Seeker Connect template predates it.

---

## Honest limits

- **Devnet practice only.** `DEMO_SKR` / `DEMO_USDC` are valueless test mints that track the *real* SKR and USDC prices from CoinGecko. They aren't real SKR or USDC, and no cash value is promised.
- **Market history isn't a forecast.** The $36 desk minimum is a desk choice, not insurance.
- **A tag can't prove a physical inspection.** The worker still checks the unit. A worker who refuses to confirm a return is a remaining risk, and overdue loans go to staff review.
- **A receipt is a lookup hint, not identity.** It can never trigger or redirect a refund.
- **No real-user pilot yet.** The desk workflow is a hypothesis we want to test with an actual event desk next.

## What's next

A pilot at a real event charger desk. Mainnet with a real stablecoin deposit option. A home-screen widget showing open loans and due times. A Solana dApp Store listing.

---

<div align="center">

**Return Desk** · Data provided by [CoinGecko](https://www.coingecko.com/?utm_source=return-desk&utm_medium=referral) · Powered by [CoinGecko API](https://www.coingecko.com/en/api/?utm_source=return-desk&utm_medium=referral) · Solana devnet

Wallet code adapted from the Solana Mobile Expo template (Apache-2.0, see [`mobile/LICENSE`](mobile/LICENSE)). Not affiliated with or endorsed by CoinGecko, Superteam or Solana Mobile.

</div>
