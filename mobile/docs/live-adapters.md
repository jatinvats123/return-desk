# Live adapters (M4)

Return Desk uses Solana devnet and valueless practice tokens only. Nothing here touches mainnet or real deposits.

## Sources

| What               | Where in mobile              | Source                                                                                                                                                                       |
| ------------------ | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chain client       | `generated/chain-client.ts`  | Byte-for-byte copy of `chain/exports/client.ts`, with its SHA-256 in the header. Run `npm run sync:chain` to refresh it. `npm run check:chain` and a test fail on any drift. |
| Chain trust values | `config/chain-manifest.json` | Public P4 manifest (`config`, plus an optional `loan` for the prepared trial). Ships as the devnet template, with nulls and `signingEnabled: false`.                         |
| Price service      | `EXPO_PUBLIC_SERVICE_URL`    | `GET /v1/quote` from the S service. Must be HTTPS, or HTTP to a local host such as `10.0.2.2` on an emulator.                                                                |

Until F1 installs an independently verified manifest, `features/chain/chain-setup.ts` reports the chain as unconfigured. In that state:

- Reads fall back to the labelled practice fixtures.
- No return program is supplied.
- Every chain action is disabled.

Without a service URL, the app uses the labelled replay quotes, which can never be signed.

## Flows

All three flows build transactions with the vendored client and send them through the device wallet. Every outcome is confirmed by reading chain state again.

| Flow                                     | Who                    | Signs only when                                                                                 | Reconciled by                                                                                   |
| ---------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Offer (`features/offer`)                 | Configured desk worker | A live, eligible, unexpired quote exists, a borrower address is entered, and signing is enabled | Reading the loan back as OFFERED with every bound term                                          |
| Fund (`features/borrow/offer-panel.tsx`) | The offer's borrower   | The onchain offer matches the quote on screen exactly, and the wallet is still that borrower    | Reading ACTIVE, plus the exact source debit and vault credit                                    |
| Return (`features/return`)               | Configured desk worker | The unit is inspected, the loan was re-read, and the worker is verified on the pinned network   | Reading RETURNED, a cleared pointer, an empty vault and an exact credit to the original account |

How the flows handle failure:

- A wallet decline is reported as "nothing was signed".
- A wallet that changed before signing stops the send.
- Any other failure after the wallet opens is an unknown outcome. The flow re-reads state and never resends automatically.

The price feed matters only for offers and funding. Returns never read it.

On the desk screen, **Open prepared trial loan** loads the manifest's seeded loan into the return flow. Only the verified worker sees it.

## What is verified here

The adapter and screen tests replay accounts captured from a local SBF run of the program (`test/chain-local-accounts.json`, copied from `chain/exports/fixtures`). That is localnet, not devnet.

The live devnet run is left to F1/F2. It needs the verified manifest, the service URL, and test wallets on a Seeker or emulator.

## First run for any wallet

A visitor needs no tokens and no role.

- **Home:** three first-run steps, and every action is labelled with who can use it.
- **Borrow:** scan the tag, type PB-07, or tap **Use demo tag PB-07**. The live terms show with CoinGecko attribution. If the price service is unreachable, the error names its host, and a labelled practice replay can be shown instead. The replay can never be signed.
- **Practice check-in** (`features/checkin`): the visitor reviews a plain-ASCII message, then signs it with `signMessages`. It is not a transaction, payment or refund, and grants no staff rights.
  - The message binds the app, devnet, the wallet, the desk and item, the exact terms and policy, a fresh 16-byte nonce, and a short expiry. The expiry is five minutes or the quote's expiry, whichever comes first.
  - The phone checks the signature with ed25519 (`@noble/curves`) over the exact bytes, using the bound wallet's public key.
  - Signing needs a live, unexpired quote.
  - A cancelled signature, a changed wallet or an expired message leaves nothing verified. A retry always uses a new nonce.
- **Return receipt** (`app/receipt.tsx`): a read-only view of the real F1 return. The recorded data is `config/verified-return.json`, copied unchanged from `integration/`; a test enforces that.
  - The receipt shows "Verified" only when three live checks pass: the loan account reads RETURNED with matching terms, the unit is released with an empty vault, and the finalized return transaction credited exactly the principal to the original account.
  - Offline, it shows the recorded receipt labelled as not verified.
- **Desk:** visitors see a "Desk staff only" notice. Staff checks are unchanged.
