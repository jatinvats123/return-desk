import { useQuery } from '@tanstack/react-query'
import { createContext, PropsWithChildren, useContext, useState } from 'react'
import { QuoteRequest } from './quote'
import { QuoteAdapter } from './quote-adapter'
import { createFixtureQuoteAdapter } from './fixture-quote-adapter'

const QuoteAdapterContext = createContext<QuoteAdapter | null>(null)

/** Supplies the quote source. Defaults to the labelled replay fixture until the live service is connected. */
export function QuoteAdapterProvider({ adapter, children }: PropsWithChildren<{ adapter?: QuoteAdapter }>) {
  const [fallback] = useState(() => createFixtureQuoteAdapter())
  return <QuoteAdapterContext.Provider value={adapter ?? fallback}>{children}</QuoteAdapterContext.Provider>
}

export function useQuoteAdapter(): QuoteAdapter {
  const adapter = useContext(QuoteAdapterContext)
  if (!adapter) throw new Error('useQuoteAdapter needs a QuoteAdapterProvider')
  return adapter
}

export const quoteKey = (request: QuoteRequest) =>
  ['quote', request.deskId, request.assetId, request.termHours, request.reference] as const

/**
 * One quote per exact request. Changing the term changes the key, so the previous term's quote is never shown or
 * reused (no placeholder data). No automatic retries: a refusal or outage is shown as is.
 */
export function useQuote(request: QuoteRequest | null, override?: QuoteAdapter) {
  const provided = useQuoteAdapter()
  const adapter = override ?? provided
  return useQuery({
    // The source is part of the key, so a replay answer is never shown as a live one or the reverse.
    queryKey: request ? [...quoteKey(request), adapter.kind] : ['quote', 'none'],
    enabled: !!request,
    queryFn: ({ signal }) => adapter.getQuote(request!, signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })
}
