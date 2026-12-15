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

export function useActiveLoan(item: { deskId: string; assetId: string } | null) {
  const reader = useLoanReader()
  return useQuery({
    queryKey: ['loan', 'item', item?.deskId, item?.assetId],
    enabled: !!item,
    queryFn: () => reader.getActiveLoan(item!),
    retry: false,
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
