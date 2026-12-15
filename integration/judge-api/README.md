# Judge API verification

Run from `service/` with Node 22.19 or newer.

```powershell
npm.cmd test
npm.cmd run check:chain
npm.cmd run check:worker
npm.cmd run check:judge
node scripts/smoke-worker.mjs
node scripts/smoke-judge.mjs --evidence
node scripts/probe-egress.mjs
node scripts/check-receipts.mjs ../integration/prepared-loan.json ../integration/verified-return.json
```

Start the existing pilot with `node --env-file=.dev.vars scripts/local-devnet.mjs` on port 8789 using the approved local bindings. Use a second terminal in `service/` for the probe.

```powershell
node ../integration/judge-api/probe.mjs http://127.0.0.1:8789 --loopback
```

The reports dated 15 December 2026 include [live loopback HTTP](2026-12-15-loopback-final.jsonl), [controlled Worker HTTP](2026-12-15-workerd-final.jsonl), [credential-free egress](2026-12-15-egress.json), and [finalized public receipts](2026-12-15-devnet.jsonl). The controlled declining bars produced a 4h pass and a 24h refusal. The live checks for both terms passed at $40.656304 and $39.246136 against the $36 floor. Rapid loopback checks hit [public Solana RPC HTTP 429](2026-12-15-loopback-diagnostic.jsonl). The probe spaces independent checks by 11 seconds while keeping the warm comparison immediate. Each comparison has a 20-second client budget and an 18-second server budget. Normal quotes have a 35-second probe budget, receipt reads 10 seconds, and health 5 seconds.

## Isolated HTTPS rollout after approval

1. Use `return-desk-judge` in the approved Cloudflare account with `service/wrangler.judge.toml`. Confirm both limiter namespace IDs are available in that account and the plan and dedicated provider quotas fit the approved cost cap. Keep preview URLs disabled. Install the six public chain values from `../prepared-loan.json` using the names in `service/exports/dev.vars.example`. From `service/`, run `node scripts/wrangler.mjs deploy --config wrangler.judge.toml` with `LIVE_QUOTES=false` first and record the deployed candidate version ID.
2. Use approved dedicated CoinGecko and Jupiter credentials. From `service/`, enter each key at the private Wrangler prompt. Select the matching `COINGECKO_TIER`, then set `LIVE_QUOTES=true` in the isolated profile. Deploy only that profile. Keep the shared local provider credentials and `.dev.vars` private.

   Public devnet RPC answers Cloudflare Workers with HTTP 403 "Your IP or provider is blocked", so the hosted service needs dedicated HTTPS endpoints: devnet in `SOLANA_DEVNET_RPC_URL` and a mainnet read endpoint in `SOLANA_MAINNET_RPC_URL` (route freshness slot check only). CoinGecko keys from a paid plan need `COINGECKO_TIER = "pro"`. It must be a plain `https://` URL. The service never echoes it and checks each endpoint's genesis hash before using it.

   ```powershell
   node scripts/wrangler.mjs secret put COINGECKO_API_KEY --config wrangler.judge.toml
   node scripts/wrangler.mjs secret put JUPITER_API_KEY --config wrangler.judge.toml
   node scripts/wrangler.mjs secret put SOLANA_DEVNET_RPC_URL --config wrangler.judge.toml
   node scripts/wrangler.mjs secret put SOLANA_MAINNET_RPC_URL --config wrangler.judge.toml
   ```

3. Set `$JudgeHttpsOrigin` to the approved origin and run `node ../integration/judge-api/probe.mjs $JudgeHttpsOrigin` from `service/`. Repeat over a phone hotspot using cellular data with Wi-Fi disconnected from the development network. A nonzero result blocks the phone URL. The probe verifies the normal 4h and 24h SKR quotes, 4h USDC, the paired quote and both full receipts with exact pinned fields and fresh timestamps. Rerun the independent public receipt command and record B’s current status and pointer. After both networks pass, use the verified origin for the installed phone check. If comparison fails, use single-term review and direct devnet reconciliation for existing receipts.
4. To roll back an approved rollout, set `$CandidateVersionId` to the recorded isolated version and run `node scripts/wrangler.mjs rollback $CandidateVersionId --config wrangler.judge.toml`. Repeat the probe. If the rollback version has pricing disabled, confirm health and receipts and expect safe pricing unavailability. Keep the old service and app on their existing configuration throughout.

## Hosted judge result, 15 December 2026

`https://return-desk-judge.spotted-worker.workers.dev` (isolated `return-desk-judge`, live pricing on, dedicated keys as Wrangler secrets). [Wi-Fi HTTPS probe](2026-12-15-https-wifi-F2.jsonl): exit 0, 8/8 HTTP 200. Health 102 ms; comparison 6.5 s cold and 4.7 s repeat; SKR 4h/24h and USDC 4h quotes 6.3 to 6.6 s; receipts A RETURNED and B ACTIVE about 2.4 s. 4h worst end $40.656304 against the $36 floor (WITHIN_POLICY). The mobile live test passed 2/2 against this origin. Cellular probe: pending (needs a phone hotspot).
