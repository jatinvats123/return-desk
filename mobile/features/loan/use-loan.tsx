import { useQuery } from '@tanstack/react-query'
import { createContext, PropsWithChildren, useContext, useState } from 'react'
import { createFixtureLoanReader } from './fixture-loan-reader'
import { LoanReader } from './loan'

const LoanReaderContext = createContext<LoanReader | null>(null)

/** Supplies loan state. Defaults to the labelled practice fixture until the program client is connected. */
export function LoanReaderProvider({ reader, children }: PropsWithChildren<{ reader?: LoanReader }>) {
  const [fallback] = useState(() => createFixtureLoanReader())
  return <LoanReaderContext.Provider value={reader ?? fallback}>{children}</LoanReaderContext.Provider>
}

export function useLoanReader(): LoanReader {
  const reader = useContext(LoanReaderContext)
  if (!reader) throw new Error('useLoanReader needs a LoanReaderProvider')
  return reader
}

/**
 * The item's active loan. `refetchInterval` turns on bounded foreground polling for a caller that is waiting for an
 * offer; it is never on by default, and React Query stops it when the last observer unmounts.
 */
export function useActiveLoan(
  item: { deskId: string; assetId: string } | null,
  { refetchInterval = false }: { refetchInterval?: number | false } = {},
) {
  const reader = useLoanReader()
  return useQuery({
    queryKey: ['loan', 'item', item?.deskId, item?.assetId],
    enabled: !!item,
    queryFn: () => reader.getActiveLoan(item!),
    retry: false,
    refetchInterval: item ? refetchInterval : false,
    refetchIntervalInBackground: false,
  })
}

export function useBorrowerLoan(borrower: string | undefined) {
  const reader = useLoanReader()
  return useQuery({
    queryKey: ['loan', 'borrower', borrower],
    enabled: !!borrower,
    queryFn: () => reader.getBorrowerLoan(borrower!),
    retry: false,
  })
}
