# Pricing API and receipt verification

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

Start the local API with `node --env-file=.dev.vars scripts/local-devnet.mjs` on port 8789. Run the probe in another terminal from `service/`.

```powershell
node ../integration/judge-api/probe.mjs http://127.0.0.1:8789 --loopback
```

The reports dated 15 December 2026 include [live loopback HTTP](2026-12-15-loopback-final.jsonl), [controlled Worker HTTP](2026-12-15-workerd-final.jsonl), [credential-free egress](2026-12-15-egress.json), and [finalized public receipts](2026-12-15-devnet.jsonl). The controlled declining bars produced a 4h pass and a 24h refusal. The live checks for both terms passed at $40.656304 and $39.246136 against the $36 floor. Rapid loopback checks hit [public Solana RPC HTTP 429](2026-12-15-loopback-diagnostic.jsonl). The probe spaces independent checks by 11 seconds while keeping the warm comparison immediate. Each comparison has a 20-second client budget and an 18-second server budget. Normal quotes have a 35-second probe budget, receipt reads 10 seconds, and health 5 seconds.

## HTTPS deployment and rollback

1. For a new deployment, use a separate Worker and unique rate limiter namespaces. Check provider quotas and keep preview URLs disabled. Set the six public chain values from [the prepared loan](../prepared-loan.json) using [the example configuration](../../service/exports/dev.vars.example). The published profile enables pricing. For initial setup set `LIVE_QUOTES=false` in the new profile, run `node scripts/wrangler.mjs deploy --config wrangler.judge.toml` from `service/` and record the version ID for rollback.
2. Enter dedicated provider credentials at the Wrangler prompts below. Keep `.dev.vars` private. Select the matching `COINGECKO_TIER`, then enable `LIVE_QUOTES` and redeploy the configured Worker.

   The public devnet RPC returned HTTP 403 from Workers during testing. Use dedicated HTTPS endpoints for devnet reads and mainnet route freshness checks. The service verifies each genesis hash. Paid CoinGecko plans use `COINGECKO_TIER="pro"`.

   ```powershell
   node scripts/wrangler.mjs secret put COINGECKO_API_KEY --config wrangler.judge.toml
   node scripts/wrangler.mjs secret put JUPITER_API_KEY --config wrangler.judge.toml
   node scripts/wrangler.mjs secret put SOLANA_DEVNET_RPC_URL --config wrangler.judge.toml
   node scripts/wrangler.mjs secret put SOLANA_MAINNET_RPC_URL --config wrangler.judge.toml
   ```

3. Set `$JudgeHttpsOrigin` to the deployed origin. Run `node ../integration/judge-api/probe.mjs $JudgeHttpsOrigin` over Wi-Fi and again on cellular. Check the exit code, SKR and USDC quotes, paired comparison and both finalized receipts. Repeat the public receipt command above to confirm the current loan.
4. For rollback, set `$CandidateVersionId` to the saved version and run `node scripts/wrangler.mjs rollback $CandidateVersionId --config wrangler.judge.toml`. Repeat the probe. If pricing is disabled, health and receipts should remain available while new quotes fail safely.

## Hosted results, 15 December 2026

The [Wi-Fi probe](2026-12-15-https-wifi-F2.jsonl) against `https://return-desk-judge.spotted-worker.workers.dev` returned HTTP 200 on all eight checks. Health took 102 ms. The comparison took 6.5 seconds cold and 4.7 seconds on repeat. Individual quotes took 6.3 to 6.6 seconds. Receipt reads took about 2.4 seconds and showed A returned and B active. Both mobile live tests passed in this run. Cellular access was not verified.
