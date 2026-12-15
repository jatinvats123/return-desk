# Return Desk service runbook

Run from `service/` with Node 22.19 or later. The default base URL for mobile
local development is `http://127.0.0.1:8788`. For a device, point its single
service URL at a reachable HTTPS Worker. Set devnet wallet and RPC separately.

```powershell
npm ci --no-audit --no-fund --cache .cache/npm
npm run check:chain
npm test
npm run check:worker
node scripts/smoke-worker.mjs
npm run dev
```

The dry run bundles locally. The smoke test executes that bundle in workerd and
closes its runtime. `npm run dev` uses local Wrangler, with logs and registry in
`.cache/wrangler/`. Stop with Ctrl+C. If 8788 is in use, choose an unused port.
Port 8789 is reserved for the existing Node pilot.

| Read endpoint | Parameters and response |
| --- | --- |
| `GET /health` | Service liveness and `signingEnabled:false`. Does not test dependencies. |
| `GET /v1/quote` | `deskId=desk1`, `assetId=PB-01` through `PB-10`, `termHours=4` or `24`, `reference=SKR` or `USDC`. HTTP 200 with the v1 quote shape, including complete reasoned market refusals. |
| `GET /v1/compare` | Same desk and asset parameters with `reference=SKR`. HTTP 200 with `{version,mode,short,overnight}`. The 4h and 24h v1 quotes share one observation set, one principal, and one expiry. Preview only. |
| `GET /v1/loan` | `deskId=desk1`, `assetId=PB-01` through `PB-10`, and exact nonzero `loanId` in 64 lowercase hex characters. HTTP 200 with `loan`, `commitment:"finalized"`, `slot`, and `observedAt` from the finalized chain head. `loan:null` means the exact receipt is absent. |

Quotes use ISO UTC timestamps, six-decimal test tokens, atomic-string units and
decimal-string reference amounts. `live_reference_devnet` is advisory. A worker
uses the public chain client to bind the approved amount, term, expiry, policy
version, borrower and mint into an onchain offer. Replay fixtures are test-only.
See `policy.md` for the versioned calculation and examples.

The loan endpoint reads from the pinned devnet program and desk through the P4
client. It checks deployment and account owners, program-derived addresses,
terms digest, statuses and asset state. It requires a finalized head no more
than 90 seconds old and account contexts at or beyond that slot. It has no
settlement cache. `RETURNED` describes the program’s recorded status. Compare
actual token deltas separately when collecting settlement evidence. To determine
state when this service is disconnected, use the chain export’s `getLoan` or
`getActiveLoan` with the trusted devnet RPC and apply the chain reconciliation
instructions. A price failure is independent of returning a funded loan.

```powershell
curl.exe http://127.0.0.1:8788/health
curl.exe 'http://127.0.0.1:8788/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR'
```

With the default configuration, the quote call returns HTTP 503.

```json
{"error":{"code":"SERVICE_UNAVAILABLE","message":"Live pricing is not configured"}}
```

| Condition | Behavior |
| --- | --- |
| Malformed, extra, duplicate or oversized parameters | 400 `INVALID_INPUT`. URIs are limited to 2048 characters. |
| Unsupported route or write method | 404 `NOT_FOUND`. Client status cannot modify a receipt. |
| Request saturation or rate binding refusal | 429 `RATE_LIMITED` with `Retry-After`. Eight concurrent API requests per isolate, plus optional edge per-client limiting. |
| Complete downside or liquidity refusal | 200 with `eligible:false` and `DURATION_RISK` or `INSUFFICIENT_LIQUIDITY`. An alternate reference is a separate new choice. |
| Invalid market identity, stale/incomplete observations or upstream failure | 503 with reason, such as `UNSUPPORTED_ASSET`, `STALE_DATA`, `MISSING_HISTORY` or `SERVICE_UNAVAILABLE`. |
| Unreachable, stale or inconsistent chain | 503 with `SERVICE_UNAVAILABLE`, `STALE_RPC` or `CHAIN_INVALID`. Retain the previous display as unconfirmed and reconcile directly against devnet. |

All responses set `Cache-Control: no-store`. Provider requests have bounded
response sizes and deadlines. The loan read has an eight-second total deadline.
Upstream 429s fail closed without retry storms. Requests, provider details,
credentials and borrower information are excluded from application logging.

## Deployment and environment checklist

1. Run the checks above. The service package is standalone. To update the
   vendored public P4 source from this workspace, use `npm run sync:chain` and
   verify its generated SHA header with `npm run check:chain`. The latter needs
   the sibling chain export, while the service build uses only its own files.
2. Use a new Worker named for this project with standalone config and secrets.
   The checked-in config has no account ID, shared bindings or published routes.
   Keep deployment and signing disabled until the designated environment and
   public identifiers have been independently verified.
3. Use `dev.vars.example` for local names. Set the six public chain values from
   the verified P4 devnet manifest. For quote reads, set `LIVE_QUOTES=true`,
   `COINGECKO_TIER=demo` or `pro`, and the designated `COINGECKO_API_KEY` in
   Worker secrets. SKR additionally needs the designated `JUPITER_API_KEY`.
   Store hosted credentials in Worker secrets. Keep
   keys out of URLs, command output, files under version control and mobile.
4. For an exposed Worker, bind `REQUEST_LIMITER` to a namespace unique to that
   account and project. For example, choose a per-client rate of 30 per 60
   seconds and use Cloudflare’s trusted connecting IP header. The binding’s
   counts are approximate per Cloudflare location. [Cloudflare rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
5. Once configured, run `node scripts/check-live.mjs BASE_URL 4 SKR` and repeat
   for 24 hours and USDC. The script requires a fresh HTTP 200 v1 quote and
   prints a dated, sanitized summary. Compare each result with the M4 mobile
   adapter. Verify one isolated devnet loan by exact receipt with direct-chain
   fallback during an intentional service outage. Record final balances and
   public transaction evidence in the integration run.

The offline contract check matches the shared v1 fields used by M4. The earlier
live check below covered the local pilot. The isolated public candidate requires
its own live checks and a reachable HTTPS URL.

## Live devnet check · 14 December 2026

The M4 adapter accepted a live SKR quote from the Node pilot on port 8789.
Recorded live checks also cover 24-hour SKR and 4-hour USDC. See the [pilot
setup and results](../../integration/DEVNET-RESULTS.md).

The 8788 503 was reproduced without credentials. Under the pinned compatibility
date, workerd rejected `redirect: "error"` before sending requests. The HTTP
client now uses manual redirects and rejects every redirect response without
forwarding headers. `node scripts/probe-egress.mjs` compares Node and workerd
on port 8788 without loading private bindings. With the fix, local workerd
received HTTP 403 from Solana and CoinGecko while Node received HTTP 200 on
the same credential-free probes. Jupiter returned HTTP 400 in both runtimes
because the probe omits quote parameters. The remaining 403 is specific to the
observed local workerd path. Hosted egress has not been verified.

## Hosted pricing service

`wrangler.judge.toml` configures a separate Worker with preview URLs disabled
and live pricing enabled. Public `/v1/*` reads require HTTPS and an available rate
binding. The included limit is 10 requests per IP per minute per edge location,
with the existing eight concurrent requests per isolate. Check the namespace ID
is unused in the target account before release. Use a dedicated quota for the
hosted Worker because per-location rate limiting is approximate.

```powershell
npm test
npm run check:judge
node scripts/smoke-judge.mjs
node scripts/check-receipts.mjs ../integration/prepared-loan.json ../integration/verified-return.json
```

The smoke test runs the judge bundle against controlled upstreams for 4-hour and
24-hour SKR, 4-hour USDC, active and returned receipts, outages, and throttling.
Its cold quote delays chain, mint and market reads to exceed the former
eight-second phone timeout within the current 35-second budget.
It uses an in-process test rate binding because the local native emulator threw
an internal error. The Wrangler dry run independently verifies the hosted
binding declaration. The receipt command reads real devnet without keys or
submissions. It checked `ACTIVE` for the prepared receipt and `RETURNED` for
the prior receipt at finalized slots 533058953 and 533058955 respectively on
2026-12-14 at 17:37:27 UTC. Recheck before a phone trial.

The judge profile also caps pricing at 60 requests per minute per edge location
across quote and compare. The comparison has an 18-second server budget. If it
fails, the app can use the normal single-term review and the independent devnet
receipt path. Only a fresh normal quote can enter the staff offer process.

See the [deployment and verification guide](../../integration/judge-api/README.md)
for paced HTTP checks, cellular verification, private secret entry and rollback.
The [15 December HTTPS probe](../../integration/judge-api/2026-12-15-https-wifi-F2.jsonl)
recorded eight successful responses over Wi-Fi. Cellular access was not tested in that run.
