import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.XDG_CONFIG_HOME = resolve('.cache/wrangler/smoke-config');
const { Miniflare } = await import('miniflare');
const worker = new Miniflare({ workers: [{ config: { name: 'return-desk-smoke', compatibilityDate: '2026-12-14', compatibilityFlags: ['nodejs_compat'],
  manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm',
    contents: readFileSync('.cache/worker-build/index.js', 'utf8') } } } } }], host: '127.0.0.1', port: 0 });
try {
  const health = await worker.dispatchFetch('http://localhost/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).signingEnabled, false);
  const quote = await worker.dispatchFetch('http://localhost/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR');
  assert.equal(quote.status, 503);
  assert.equal((await quote.json()).error.code, 'SERVICE_UNAVAILABLE');
  const compare = await worker.dispatchFetch('http://localhost/v1/compare?deskId=desk1&assetId=PB-07&reference=SKR');
  assert.equal(compare.status, 503);
  assert.equal((await compare.json()).error.code, 'SERVICE_UNAVAILABLE');
  const loan = `http://localhost/v1/loan?deskId=desk1&assetId=PB-07&loanId=${'01'.padEnd(64, '0')}`;
  const unconfigured = await worker.dispatchFetch(loan);
  assert.equal(unconfigured.status, 503);
  assert.equal(unconfigured.headers.get('cache-control'), 'no-store');
  assert.equal((await worker.dispatchFetch(loan + '&status=RETURNED')).status, 400);
  assert.equal((await worker.dispatchFetch(loan, { method: 'POST' })).status, 404);
  console.log('Bundled Worker smoke passed (health, unavailable quote, comparison and loan, rejected status mutation)');
} finally {
  await worker.dispose();
}
