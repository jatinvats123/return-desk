// LIVE ADAPTER: GET {serviceUrl}/v1/quote from the S price service (service/exports/run.md, pilot contract v1).
// Responses are validated strictly; a replay quote from the live service is refused so the modes never mix.
import { parseQuote, QuoteError, QuoteRequest } from './quote'
import { QuoteAdapter } from './quote-adapter'

// Includes finalized RPC, market lookups and the optional recent-trade fallback.
const TIMEOUT_MS = 35_000
const MAX_BYTES = 16_384

/** One configurable base URL (EXPO_PUBLIC_SERVICE_URL). HTTPS, or plain HTTP only for a local development host. */
export function parseServiceUrl(raw: string | undefined): string | null {
  const value = raw?.trim()
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  const local = /^(localhost|127\.0\.0\.1|10\.0\.2\.2|\[::1\])$/.test(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null
  if (url.username || url.password || url.search || url.hash) return null
  return url.toString().replace(/\/+$/, '')
}

export function createLiveQuoteAdapter(baseUrl: string, fetcher: typeof fetch = fetch): QuoteAdapter {
  return {
    kind: 'live',
    async getQuote(request: QuoteRequest, signal?: AbortSignal) {
      const params = new URLSearchParams({
        deskId: request.deskId,
        assetId: request.assetId,
        termHours: String(request.termHours),
        reference: request.reference,
      })
      // Plain AbortController: Hermes does not guarantee AbortSignal.timeout/any.
      const controller = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, TIMEOUT_MS)
      const forward = () => controller.abort()
      signal?.addEventListener('abort', forward)
      if (signal?.aborted) forward()
      let response: Response
      let text: string
      try {
        response = await fetcher(`${baseUrl}/v1/quote?${params}`, {
          method: 'GET',
          headers: { accept: 'application/json' },
          signal: controller.signal,
        })
        text = await response.text()
      } catch (error) {
        if (signal?.aborted) throw error
        throw new QuoteError(
          'unavailable',
          timedOut
            ? `The price service at ${new URL(baseUrl).host} did not answer in time.`
            : `The price service at ${new URL(baseUrl).host} is unreachable.`,
        )
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', forward)
      }
      if (text.length > MAX_BYTES) throw new QuoteError('invalid', 'The price service response is too large.')
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        throw httpRefusal(response.status, 'The price service') ??
          new QuoteError('invalid', 'The price service sent an unreadable response.')
      }
      if (response.status === 200) {
        const quote = parseQuote(body, request)
        if (quote.mode !== 'live_reference_devnet')
          throw new QuoteError('invalid', 'The live service sent a replay quote.')
        return quote
      }
      const error = (body as { error?: { code?: unknown; message?: unknown } })?.error
      const code = typeof error?.code === 'string' ? error.code : 'SERVICE_UNAVAILABLE'
      const message =
        typeof error?.message === 'string' ? error.message.slice(0, 200) : 'The price service is unavailable.'
      if (response.status === 400) throw new QuoteError('bad-request', `${message} (${code})`)
      throw new QuoteError('unavailable', `${message} (${code})`)
    },
  }
}

/** A refusal from the network edge (rate limit, block) often has no JSON body. Say what happened, plainly. */
export function httpRefusal(status: number, what: string): QuoteError | null {
  if (status === 429) return new QuoteError('unavailable', `${what} is busy (HTTP 429). Wait a moment, then try again.`)
  if (status === 403) return new QuoteError('unavailable', `${what} refused the request (HTTP 403).`)
  if (status >= 500) return new QuoteError('unavailable', `${what} is unavailable (HTTP ${status}).`)
  return null
}
