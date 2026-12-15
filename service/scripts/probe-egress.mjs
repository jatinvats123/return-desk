import { resolve } from 'node:path';

// Credential-free comparison. Do not load .dev.vars or the service's bindings.
const targets = [
  ['solana-devnet', 'https://api.devnet.solana.com/', 'getGenesisHash'],
  ['solana-mainnet-read', 'https://api.mainnet-beta.solana.com/', 'getSlot'],
  ['coingecko-demo', 'https://api.coingecko.com/api/v3/ping'],
  ['jupiter', 'https://api.jup.ag/swap/v1/quote'],
];
async function probe([name, url, method], diagnostic = false) {
  const start = Date.now();
  try {
    const response = await fetch(new URL(url), { redirect: 'manual', signal: AbortSignal.timeout(5000),
      ...(name === 'jupiter' ? { cache: 'no-store' } : {}),
      ...(method ? { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }) } : {}) });
    await response.body?.cancel();
    return { name, status: response.status, milliseconds: Date.now() - start };
  } catch (error) {
    // Report categories only. Exceptions can include infrastructure addresses.
    const detail = `${error.name} ${error.message} ${error.cause?.code || ''}`;
    const category = /illegal invocation|incorrect this/i.test(detail) ? 'invocation'
      : /not a function|not defined|not implemented/i.test(detail) ? 'platform-api'
      : /timeout|abort/i.test(detail) ? 'timeout' : /ssl|tls|cert/i.test(detail) ? 'tls'
      : /dns|enotfound|eai_again/i.test(detail) ? 'dns' : /socket|connect|network|failed to fetch/i.test(detail) ? 'connectivity' : 'transport';
    const message = diagnostic ? String(error.message).replace(/https?:\/\/\S+/g, '[URL]').replace(/\b[\d.]+:\d+\b/g, '[address]') : undefined;
    return { name, category, ...(message ? { message } : {}), milliseconds: Date.now() - start };
  }
}
process.env.XDG_CONFIG_HOME = resolve('.cache/wrangler/egress-probe');
const { Miniflare } = await import('miniflare');
const script = `const probe = ${probe.toString()}; export default { async fetch() { return Response.json(await Promise.all(${JSON.stringify(targets)}.map(target => probe(target, ${process.argv.includes('--diagnostic')})))); } }`;
const mf = new Miniflare({ host: '127.0.0.1', port: 8788, workers: [{ config: {
  name: 'return-desk-egress-probe', compatibilityDate: '2026-12-14', compatibilityFlags: ['nodejs_compat'],
  manifest: { mainModule: 'probe.js', modules: { 'probe.js': { type: 'esm', contents: script } } },
} }] });
try {
  const [node, workerd] = await Promise.all([Promise.all(targets.map(target => probe(target))),
    mf.dispatchFetch('http://localhost/').then(response => response.json())]);
  console.log(JSON.stringify({ node, workerd }, null, 2));
} finally {
  await mf.dispose();
}
