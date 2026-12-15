// LIVE ADAPTER: GET {serviceUrl}/v1/compare, in the same style as the quote adapter. One bounded request; the reply is
// validated strictly. A failure here never affects quotes, returns or receipts.
import { httpRefusal } from '@/features/quote/live-quote-adapter'
import { QuoteError } from '@/features/quote/quote'
import { CompareRequest, DepositComparison, parseComparison } from './compare'

const TIMEOUT_MS = 20_000
const MAX_BYTES = 32_768

export interface CompareAdapter {
  readonly kind: 'live'
  getComparison(request: CompareRequest, signal?: AbortSignal): Promise<DepositComparison>
}

export function createLiveCompareAdapter(baseUrl: string, fetcher: typeof fetch = fetch): CompareAdapter {
  return {
    kind: 'live',
    async getComparison(request, signal) {
      const params = new URLSearchParams({
        deskId: request.deskId,
        assetId: request.assetId,
        reference: request.reference,
      })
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
        response = await fetcher(`${baseUrl}/v1/compare?${params}`, {
          method: 'GET',
          headers: { accept: 'application/json' },
          signal: controller.signal,
        })
        text = await response.text()
      } catch (error) {
        if (signal?.aborted) throw error
        throw new QuoteError(
          'unavailable',
          timedOut ? 'The comparison did not arrive in time.' : 'The comparison service is unreachable.',
        )
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', forward)
      }
      if (text.length > MAX_BYTES) throw new QuoteError('invalid', 'The comparison response is too large.')
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        throw httpRefusal(response.status, 'The comparison service') ??
          new QuoteError('invalid', 'The comparison service sent an unreadable response.')
      }
      if (response.status === 200) return parseComparison(body, request)
      const error = (body as { error?: { code?: unknown; message?: unknown } })?.error
      const code = typeof error?.code === 'string' ? error.code.slice(0, 40) : 'SERVICE_UNAVAILABLE'
      const message =
        typeof error?.message === 'string' ? error.message.slice(0, 200) : 'The comparison is unavailable.'
      throw new QuoteError(response.status === 400 ? 'bad-request' : 'unavailable', `${message} (${code})`)
    },
  }
}
