import { Quote, QuoteRequest } from './quote'

/**
 * Source of quotes. `fixture` replays demo/fixtures.json and is always labelled as practice replay. `live` (M4)
 * calls the price service. Returns null when the source has no quote for the request.
 */
export interface QuoteAdapter {
  readonly kind: 'fixture' | 'live'
  getQuote(request: QuoteRequest, signal?: AbortSignal): Promise<Quote | null>
}
