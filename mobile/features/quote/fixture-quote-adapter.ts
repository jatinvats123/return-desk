// FIXTURE ADAPTER: replays fixtures/quotes.json, a verbatim copy of demo/fixtures.json (checked by a test). Every quote
// it returns has mode "replay", which can never authorize a signature. No network, no live market data.
import fixtures from '@/fixtures/quotes.json'
import { parseQuote, QuoteRequest } from './quote'
import { QuoteAdapter } from './quote-adapter'

export function createFixtureQuoteAdapter({
  delayMs = 400,
  data = fixtures as unknown[],
}: { delayMs?: number; data?: unknown[] } = {}): QuoteAdapter {
  return {
    kind: 'fixture',
    async getQuote(request: QuoteRequest, signal?: AbortSignal) {
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs))
      signal?.throwIfAborted()
      const match = data.find((entry) => {
        const e = entry as Partial<QuoteRequest>
        return (
          e.deskId === request.deskId &&
          e.assetId === request.assetId &&
          e.termHours === request.termHours &&
          e.reference === request.reference
        )
      })
      if (!match) return null
      const quote = parseQuote(match, request)
      // Defence in depth: the fixture path must never yield anything but replay.
      if (quote.mode !== 'replay') throw new Error('Fixture quotes must be replay mode.')
      return quote
    },
  }
}
