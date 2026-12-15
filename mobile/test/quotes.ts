// FIXTURE HELPERS for tests. `liveQuote` builds a live-mode quote that no service produced: it exists only to drive
// expiry and sign-gate branches. It is never shipped in the app bundle.
import fixtures from '@/fixtures/quotes.json'
import { Quote } from '@/features/quote/quote'
import { QuoteAdapter } from '@/features/quote/quote-adapter'

export const REPLAY_4H = fixtures[0] as Quote
export const REPLAY_24H = fixtures[1] as Quote

export function liveQuote(overrides: Partial<Quote> = {}, now = Date.now()): Quote {
  return {
    ...REPLAY_4H,
    mode: 'live_reference_devnet',
    source: 'TEST ONLY: synthetic live-mode quote',
    marketAt: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 120_000).toISOString(),
    ...overrides,
  }
}

/** MOCK adapter: answers from a function, so tests control loading, missing and failure. */
export function mockQuoteAdapter(answer: QuoteAdapter['getQuote'], kind: QuoteAdapter['kind'] = 'fixture') {
  const calls: Parameters<QuoteAdapter['getQuote']>[0][] = []
  const adapter: QuoteAdapter = {
    kind,
    getQuote: (request, signal) => {
      calls.push(request)
      return answer(request, signal)
    },
  }
  return Object.assign(adapter, { calls })
}
