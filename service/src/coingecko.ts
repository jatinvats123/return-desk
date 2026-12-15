// Server-only module: credentials never enter URLs, client responses or logs.
import { z } from 'zod';
import { ServiceError } from './contract.js';

export const priceSchema = z.object({ usd: z.number().finite().positive(), last_updated_at: z.number().int().positive() });
export const historySchema = z.object({ prices: z.array(z.tuple([z.number().int().positive(), z.number().finite().positive()])).min(2).max(30000) });
const maxResponseBytes = 2_000_000;

async function readBody(response: Response, signal: AbortSignal) {
  if (Number(response.headers.get('content-length')) > maxResponseBytes || !response.body)
    throw new ServiceError('SERVICE_UNAVAILABLE', 'Invalid market response size');
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  let bytes = 0;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks: string[] = [];
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) return chunks.join('') + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxResponseBytes) {
        cancel();
        throw new ServiceError('SERVICE_UNAVAILABLE', 'Market response too large');
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    throw new ServiceError('SERVICE_UNAVAILABLE', 'Market request timed out');
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
export class CoinGeckoClient {
  constructor(private readonly apiKey: string | undefined, private readonly allowlist: readonly string[],
    private readonly fetcher: typeof fetch = fetch, private readonly timeoutMs = 4000) {}
  async request<T>(id: string, path: 'price' | 'history', schema: z.ZodType<T>, from?: number, to?: number): Promise<T> {
    if (!this.allowlist.includes(id) || !/^[a-z0-9-]{1,80}$/.test(id)) throw new ServiceError('UNSUPPORTED_ASSET', 'Reference ID is not allowlisted');
    const url = new URL(path === 'price' ? 'https://api.coingecko.com/api/v3/simple/price'
      : `https://api.coingecko.com/api/v3/coins/${id}/market_chart/range`);
    if (path === 'price') { url.searchParams.set('ids', id); url.searchParams.set('vs_currencies', 'usd'); url.searchParams.set('include_last_updated_at', 'true'); }
    else { url.searchParams.set('vs_currency', 'usd'); url.searchParams.set('from', String(from)); url.searchParams.set('to', String(to)); }
    return validatedJson(this.fetcher, url, schema, { headers: { 'user-agent': UPSTREAM_USER_AGENT, ...(this.apiKey ? { 'x-cg-demo-api-key': this.apiKey } : {}) } }, this.timeoutMs);
  }
  async price(id: string) { return (await this.request(id, 'price', z.record(priceSchema)))[id]
    ?? Promise.reject(new ServiceError('SERVICE_UNAVAILABLE', 'Reference price missing')); }
  history(id: string, from: number, to: number) { return this.request(id, 'history', historySchema, from, to); }
}

// CoinGecko refuses requests without a descriptive User-Agent, and Workers send none. Generic, no personal data.
export const UPSTREAM_USER_AGENT = 'return-desk-service/1.0 (devnet practice desk)';
export async function validatedJson<T>(fetcher: typeof fetch, url: URL, schema: z.ZodType<T>, init: RequestInit = {}, timeoutMs = 4000): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new ServiceError('SERVICE_UNAVAILABLE', 'Upstream request timed out')); }, timeoutMs); });
      return await Promise.race([deadline, (async () => {
        // Workerd compatibility varies for redirect:"error". Manual mode plus
        // the HTTP success check keeps all redirects, and credentials, local.
        const response = await fetcher(url, { ...init, signal: controller.signal, redirect: 'manual' });
        if (!response.ok) {
          // Host and status only: paths and queries can carry provider keys.
          // CoinGecko error bodies carry a reason code and never the key; other hosts log host and status only.
          let reason = '';
          if (url.hostname.endsWith('coingecko.com')) {
            reason = await response.text().then(t => t.replace(/[^\x20-\x7e]/g, '').slice(0, 200)).catch(() => '');
          } else void response.body?.cancel().catch(() => {});
          console.warn(`upstream refused host=${url.hostname} status=${response.status} ${reason}`);
          throw new ServiceError('SERVICE_UNAVAILABLE', 'Upstream provider unavailable');
        }
        const body = await readBody(response, controller.signal);
        const result = schema.safeParse(JSON.parse(body));
        if (!result.success) throw new ServiceError('SERVICE_UNAVAILABLE', 'Invalid market response');
        return result.data;
      })()]);
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      throw new ServiceError('SERVICE_UNAVAILABLE', 'Market provider unavailable');
    } finally { clearTimeout(timer); }
}
