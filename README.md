# Return Desk

**Draft for the public repository. Links marked PENDING must be filled in by the author before submission.**

Return Desk is a native Android app (Expo / React Native) for the person behind an event charger desk. A worker lends a
numbered power bank against a refundable test-token deposit on Solana devnet and settles the return to the borrower's
original account, even if the borrower's phone is dead. Anyone, with no wallet and no funds, can check whether a receipt
belongs to the item's **current** loan, and see what a new deposit would be using live CoinGecko market data.

Practice only: valueless `DEMO_SKR` / `DEMO_USDC` mints on devnet. Not real SKR or USDC. No cash value is promised.

- **APK:** PENDING (signed ARM64 release, GitHub release link)
- **Demo video (≤ 3 min):** PENDING
- **Screenshots:** PENDING — Home "Check a return"; verdict with "Same item, two loans"; "What if SKR drops?" at −10%; Return pass with QR and timeline.

## Judge route (one Android phone, no funds)

1. Home → **Check a return** → **Try PB-07 without a QR** (or scan the tag on `demo/SHOW-ON-LAPTOP.html`).
2. Tap **Example slip 1**: "Earlier loan refunded · 5,000 DEMO_SKR" next to the different loan that holds PB-07 now, with
   the **Same item, two loans** table. Tap **Try the other slip** to see that loan.
3. **What would a new deposit cost?** → 4 h vs 24 h from one CoinGecko snapshot, bars against the desk minimum, a
   plain-language decision, and **What if SKR drops?** (0 / −10 / −20 / −30%).
4. **Show return pass** → locally generated QR of the receipt code and an evidence timeline (loan state vs verified
   borrower credit). Optional **Save on this phone**.
5. **Get a fresh 4-hour quote in Borrow** → connect a wallet → sign the practice check-in (a message, not a payment;
   no token movement, no staff permission).

Staff returns need the configured worker wallet and are not part of the judge route.

## How CoinGecko API is used

The backend (`service/`, Hono) reads CoinGecko SKR and USDC prices and completed hourly history, then prices each new
deposit: principal = $42 target ÷ spot; for each term it computes the worst historical end value over loan time + 2 h
grace + 2 h staff review (`service/src/policy.ts`) and refuses a term whose worst value is below the $36 desk minimum.
A separate Jupiter indicative route checks liquidity for the exact size. `/v1/compare` returns 4 h and 24 h priced from
one observation set. The app shows source, time and "Data provided by CoinGecko" wherever market data appears, and
the price-drop scenarios scale that same snapshot locally with exact decimal arithmetic. Market data never changes what
an existing loan returns, and an outage never blocks a refund. API keys stay on the backend; none ship in the APK.

## How Solana Mobile is used

Built from the official Solana Mobile Expo template (`mobile/docs/template-original-sha256.txt`). Wallet connect and
signing go through Seeker Connect / Mobile Wallet Adapter (`mobile/components/seeker-wallet-provider.tsx`). The devnet
program (`chain/`, native Rust) holds each deposit in a per-loan vault; only the desk worker can settle, and the credit
goes to the original borrower account. Program `3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk` (devnet); deployed bytes
match `chain/target/deploy/devnet_v3.so` (SHA-256 `cea86358…0808`, checked 15 Dec 2026). Receipt checks read devnet
directly with a pinned read-only client and accept a refund only with a finalized transaction proving the exact credit.

## Built during the hackathon (from 1 Dec 2026)

All of it: program, backend, app, the receipt checker, the 4 h / 24 h comparison, the Return Pass, the price-drop
scenarios and the practice check-in (see `integration/DEVNET-RESULTS.md`).

## Setup

- `mobile/`: Node 22+, `npm ci`, `npx tsc --noEmit`, `npm run lint:check`, `npx vitest run`. Copy `.env.example` to
  `.env.local` for local development only. Release: `npm run android:judge -- --service-url <verified HTTPS origin>`
  with a private upload key (see `mobile/plugins/with-release-signing.js`); ARM64 only.
- `service/`: `npm ci`, `npm test`. Copy `dev-vars.example` to `.dev.vars` and add your own keys for a local run.
- `chain/`: see `chain/README.md` and `integration/DEVNET-RESULTS.md`.

## Limitations

Devnet practice assets only. A receipt is a lookup hint, not identity or authority. A tag cannot prove physical
inspection. Overdue loans go to staff review; a worker who refuses to confirm is a remaining risk. Historical prices do
not predict future prices; the desk minimum is a desk choice, not insurance. No real-user pilot has been run.
