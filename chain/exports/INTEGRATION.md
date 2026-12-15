# Mobile integration: Return Desk v1

This handoff is **local only**. No devnet program, mints, public settlement or
phone-wallet flow has been verified. `devnet.template.json` deliberately has
null public values and `signingEnabled: false`. Do not enable actions from the
template, replay fixtures, a quote alone, or an unverified program address.

## Package and configuration

From `chain/`, use `npm ci --ignore-scripts`, then `npm run build`. Import
`ReturnDeskClient` from `chain/exports/client.ts` in TypeScript, or the generated
`chain/dist/exports/client.js` and declarations after building. Runtime dependencies
are pinned in this package's own lockfile. The exported client uses `buffer`,
`@noble/hashes` and `@solana/web3.js` 1.98.4; it imports no Node filesystem,
process, wallet or private-key module. The Node-only scripts are separate.
React Native needs its usual web3.js random-value/Buffer dependencies configured
by the mobile owner. No Metro, Hermes, wallet-adapter or hardware test is claimed.

Validated configuration must pin all `Config` fields: practice cluster/genesis,
program ID, administrator, desk PDA/ID, authorized worker and distinct DEMO_SKR /
DEMO_USDC mint addresses. Six decimals and classic token ownership are checked.
Desk IDs are namespaced by administrator. The client checks the RPC genesis,
executable program and chain desk against those pins. Mainnet and testnet are
disabled. Verify source/deployment and authorized public values independently
before creating a client with `signingEnabled: true`.

```ts
import { Connection } from '@solana/web3.js';
import { ReturnDeskClient } from './chain/exports/client'; // adapt only this import

const connection = new Connection(validatedRpcUrl, 'finalized');
const client = new ReturnDeskClient(connection, validatedConfig);
const outstanding = await client.getActiveLoan('PB-07');
```

Treat QR `rd:v1:desk1:PB-07` as an asset identifier only. Validate its exact
grammar and match `desk1` to the pinned configuration. Allow manual entry.
Never obtain worker, program, mint, loan ID or amount from QR parameters.
The physical unit still needs staff serial inspection.

## Builders and readers

`createOffer(offer)` builds one worker-signed instruction. `Offer` contains
assetId, fresh nonzero 64-character lowercase hex loanId, borrower base58 key,
allowlisted mint, positive decimal-string principalRaw, termHours 4 or 24,
quoteExpiresAt in UTC ISO seconds and policyVersion (ASCII, at most 32 bytes).
The program binds their SHA256 digest. The worker must explicitly verify the
service's expiring advice and exact units before signing. A replay result never
authorizes this step. The client cannot replace the worker signature.

`fundLoan(assetId, loanId, borrowerPublicKey, approvedTermsDigest)` reads the
actual offer, verifies its current asset pointer and borrower-approved digest,
then builds the borrower-signed instruction. Show exact units, practice network,
return location, deadline, policy, service market timestamp and CoinGecko
attribution before requesting that signature. The program enforces expiry using
chain time; a phone clock is not authoritative. Borrower decline or send failure
leaves the offer unfunded. A submitted signature alone is PENDING.

`returnLoan(assetId, loanId)` builds an instruction for the configured worker
after physical inspection. It has exactly one signer: the worker. The borrower
is not asked to sign again. The original canonical destination is derived from
the recorded borrower and mint; callers cannot supply another destination.
Missing original ATA yields `PENDING_REVIEW`. Staff may separately recreate that
same ATA for the same original borrower/mint, then retry. Frozen/corrupt accounts
also stay under review. Do not substitute owners or mark the unit returned.

Builders return `TransactionInstruction`; they never sign, submit or custody a
key. Assemble a transaction with current finalized blockhash, expected fee payer
and instruction, then pass it to the appropriate wallet. Never merge arbitrary
QR-supplied instructions. `initializeDesk` and `registerAsset` are administrator
tools; the phone worker does not need administrator authority.

`getLoan(assetId, loanId)` returns validated v1 wire fields or null for an absent
loan. `getActiveLoan(assetId)` returns the outstanding OFFERED or ACTIVE record,
or null after successful return. It rejects missing/corrupt pointers. Errors or
RPC unavailability do not mean an asset is available.

Public keys are base58, amounts decimal integer strings, timestamps ISO UTC.
Onchain i64 timestamps are Unix seconds; the client checks range and converts
without truncating sub-second expiry input. OFFERED fundedAt/dueAt/returnedAt
are null; returnedAt remains null until RETURNED. `isOverdue` derives a display
flag without changing ACTIVE state. Overdue funds remain refundable through a
valid worker; there is no automatic forfeiture. Operator refusal remains a
pilot limitation; real funds require separate dispute/recovery design.

## Reconcile every submitted action

Check finalized transaction status and its error, then read the expected loan,
asset and token accounts using the trusted RPC. After fund, require ACTIVE,
the expected borrower/worker/mint/principal/digest, current asset pointer and
exact source debit/vault credit. After return, require RETURNED with returnedAt,
cleared active pointer, the exact original destination credit and vault debit.
`tokenAmount(account, expectedMint, expectedOwner)` validates classic token
accounts and returns bigint for this reconciliation. A concurrent unrelated
balance change requires investigation rather than an invented successful delta.

If a send times out, reread the same loan ID and status before retry. Reuse its
bound terms; never fund a different offer as an automatic fallback. A repeated
settlement is rejected and cannot produce another credit. Do not turn RPC
failure, stale receipt, declined approval or insufficient funds into RETURNED.
Current prices are never required to return an existing deposit.

## Errors and practice artifacts

`errors.json` and `PROGRAM_ERRORS` preserve native codes 6000–6009. SPL/System
CPI errors and missing-signature errors also propagate. `ClientError.code`
distinguishes CONFIG_INVALID, CLUSTER_MISMATCH, READ_ONLY_CONFIG, NOT_FOUND,
ACCOUNT_INVALID, TERMS_INVALID, TERMS_CHANGED, STATE_INVALID and PENDING_REVIEW.
An error leaves the client uncertain until actual chain state is reconciled.

`abi.json` / `interface.md` contain exact native encodings and account roles.
`fixtures/local-accounts.json` captures real OFFERED/ACTIVE/RETURNED account
bytes for **read-only replay**, with no keys and signing disabled. Program ELF
bytes are omitted. `sample-local.json` and `sample-returned-local.json` are local
wire examples; none identify a published deployment.

For a one-phone practice return, follow `DEVNET.md` only after explicit approval.
The seed command creates a fresh isolated desk whose operator differs from its
test borrower, and leaves a funded PB-07 loan. Give the phone only the public
verified manifest and the isolated worker's wallet connection. Do not embed or
copy any administrator/borrower secret into the app. The phone can then settle
the recorded borrower without their presence or signature.
