import { useQuery } from '@tanstack/react-query'
import { createContext, PropsWithChildren, useContext } from 'react'
import { CompareRequest } from './compare'
import { CompareAdapter } from './live-compare-adapter'

const CompareAdapterContext = createContext<CompareAdapter | null>(null)

/** Null when no price service is configured: the comparison is simply not offered and nothing else changes. */
export function CompareAdapterProvider({ adapter, children }: PropsWithChildren<{ adapter: CompareAdapter | null }>) {
  return <CompareAdapterContext.Provider value={adapter}>{children}</CompareAdapterContext.Provider>
}

export function useCompareAdapter() {
  return useContext(CompareAdapterContext)
}

/**
 * One comparison per item and wallet. A different item or wallet is a different key and the old answer is dropped
 * (gcTime 0), so a stale comparison is never shown for the new context. No automatic retries.
 */
export function useComparison(request: CompareRequest | null, wallet: string | undefined, enabled = true) {
  const adapter = useCompareAdapter()
  return useQuery({
    queryKey: [
      'compare',
      request?.deskId,
      request?.assetId,
      request?.reference,
      wallet ?? 'none',
      adapter?.kind ?? 'none',
    ],
    enabled: enabled && !!request && !!adapter,
    queryFn: ({ signal }) => adapter!.getComparison(request!, signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })
}
