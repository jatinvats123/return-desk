import { useQuery } from '@tanstack/react-query'
import { createContext, PropsWithChildren, useContext } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { ReturnProgram } from './return-program'

const ReturnProgramContext = createContext<ReturnProgram | null>(null)

/**
 * Supplies the program used to settle returns. There is deliberately no default: until the chain client is
 * connected (M4) the app cannot settle anything, and fixtures are only injected by tests.
 */
export function ReturnProgramProvider({ program, children }: PropsWithChildren<{ program?: ReturnProgram | null }>) {
  return <ReturnProgramContext.Provider value={program ?? null}>{children}</ReturnProgramContext.Provider>
}

export function useReturnProgram() {
  return useContext(ReturnProgramContext)
}

export type StaffState =
  | { kind: 'no-program' }
  | { kind: 'no-wallet' }
  | { kind: 'checking' }
  | { kind: 'unverified' }
  | { kind: 'verified'; worker: string }
  | { kind: 'error'; message: string }

/** Whether the connected wallet is an authorised worker for this desk. Only `verified` may confirm a return. */
export function useStaffState(deskId: string): StaffState {
  const program = useReturnProgram()
  const { account } = useSeekerWallet()
  const worker = account?.address
  const query = useQuery({
    queryKey: ['desk-worker', program?.kind, deskId, worker],
    enabled: !!program && !!worker,
    queryFn: () => program!.isDeskWorker(deskId, worker!),
    retry: false,
  })
  if (!program) return { kind: 'no-program' }
  if (!worker) return { kind: 'no-wallet' }
  if (query.isPending) return { kind: 'checking' }
  if (query.isError) return { kind: 'error', message: 'Could not verify desk staff.' }
  return query.data === true ? { kind: 'verified', worker } : { kind: 'unverified' }
}
