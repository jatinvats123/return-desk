// MOCK: fetch. No price service or network is involved; this proves request shape, validation and error mapping.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { liveQuote, REPLAY_4H } from '@/test/quotes'
import { createLiveQuoteAdapter, parseServiceUrl } from './live-quote-adapter'
import { QuoteRequest } from './quote'

const REQ: QuoteRequest = { deskId: 'desk1', assetId: 'PB-07', termHours: 4, reference: 'SKR' }
const reply = (status: number, body: unknown) =>
  vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }))

afterEach(() => vi.useRealTimers())

describe('parseServiceUrl', () => {
  it.each([
    ['https://quotes.example.org/', 'https://quotes.example.org'],
    ['http://10.0.2.2:8788', 'http://10.0.2.2:8788'],
    ['http://127.0.0.1:8788', 'http://127.0.0.1:8788'],
  ])('accepts %s', (raw, want) => expect(parseServiceUrl(raw)).toBe(want))
  it.each([
    undefined,
    '',
    'http://quotes.example.org',
    'https://user:pw@quotes.example.org',
    'https://q.example/?k=1',
    'ftp://x',
  ])('refuses %s', (raw) => expect(parseServiceUrl(raw)).toBeNull())
})

describe('live quote adapter', () => {
  it('requests exactly the contract parameters and returns a validated live quote', async () => {
    const quote = liveQuote()
    const fetcher = reply(200, quote)
    const got = await createLiveQuoteAdapter('https://q.example', fetcher as never).getQuote(REQ)
    expect(got).toEqual(quote)
    expect(fetcher.mock.calls[0][0]).toBe(
      'https://q.example/v1/quote?deskId=desk1&assetId=PB-07&termHours=4&reference=SKR',
    )
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'GET' })
  })

  it('refuses a replay quote from the live service', async () => {
    const adapter = createLiveQuoteAdapter('https://q.example', reply(200, REPLAY_4H) as never)
    await expect(adapter.getQuote(REQ)).rejects.toMatchObject({ code: 'invalid' })
  })

  it('refuses a quote for another item or with extra fields', async () => {
    const other = createLiveQuoteAdapter('https://q.example', reply(200, liveQuote({ assetId: 'PB-01' })) as never)
    await expect(other.getQuote(REQ)).rejects.toMatchObject({ code: 'invalid' })
    const extra = createLiveQuoteAdapter('https://q.example', reply(200, { ...liveQuote(), signed: true }) as never)
    await expect(extra.getQuote(REQ)).rejects.toMatchObject({ code: 'invalid' })
  })

  it.each([
    [503, 'STALE_DATA', 'unavailable'],
    [503, 'SERVICE_UNAVAILABLE', 'unavailable'],
    [429, 'RATE_LIMITED', 'unavailable'],
    [400, 'INVALID_INPUT', 'bad-request'],
  ])('maps HTTP %i %s to %s with the service message', async (status, code, want) => {
    const adapter = createLiveQuoteAdapter(
      'https://q.example',
      reply(status, { error: { code, message: 'Nope.' } }) as never,
    )
    await expect(adapter.getQuote(REQ)).rejects.toMatchObject({ code: want, message: `Nope. (${code})` })
  })

  it('reports an unreachable service and unreadable bodies as failures, never as quotes', async () => {
    const down = createLiveQuoteAdapter('https://q.example', (async () =>
      Promise.reject(new TypeError('Network request failed'))) as never)
    await expect(down.getQuote(REQ)).rejects.toMatchObject({
      code: 'unavailable',
      message: 'The price service at q.example is unreachable.',
    })
    const html = createLiveQuoteAdapter(
      'https://q.example',
      (async () => new Response('<html>', { status: 200 })) as never,
    )
    await expect(html.getQuote(REQ)).rejects.toMatchObject({ code: 'invalid' })
  })

  it('times out a service that never answers', async () => {
    vi.useFakeTimers()
    const hang = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
      )
    const pending = createLiveQuoteAdapter('https://q.example', hang as never).getQuote(REQ)
    const check = expect(pending).rejects.toMatchObject({
      code: 'unavailable',
      message: expect.stringMatching(/in time/),
    })
    await vi.advanceTimersByTimeAsync(35_000)
    await check
  })

  it('passes a caller abort through unchanged', async () => {
    const controller = new AbortController()
    const hang = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
      )
    const pending = createLiveQuoteAdapter('https://q.example', hang as never).getQuote(REQ, controller.signal)
    controller.abort()
    await expect(pending).rejects.toThrow('aborted')
  })
})
