import { createContext, PropsWithChildren, useContext, useMemo, useRef } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { ReturnProgramProvider } from '@/features/return/use-return-program'
import { ChainGateway, ChainSender } from './chain-gateway'

const ChainContext = createContext<ChainGateway | null>(null)

/** The validated chain gateway, or null when no verified manifest is installed (reads fall back to fixtures). */
export function ChainProvider({ gateway, children }: PropsWithChildren<{ gateway: ChainGateway | null }>) {
  return <ChainContext.Provider value={gateway}>{children}</ChainContext.Provider>
}

export function useChain() {
  return useContext(ChainContext)
}

/** True only when a verified manifest enables signing. Every chain action button checks this. */
export function useChainActionsEnabled() {
  const gateway = useChain()
  return !!gateway && gateway.setup.signingEnabled
}

/**
 * The connected wallet as a chain sender. `address()` reads the latest account at call time, so a wallet that
 * changed between review and signing is caught right before the request opens.
 */
export function useChainSender(): ChainSender {
  const wallet = useSeekerWallet()
  const latest = useRef(wallet)
  latest.current = wallet
  return useMemo(
    () => ({
      address: () => latest.current.account?.address,
      send: (instructions, onLifetime) => onLifetime
        ? latest.current.sendTransactions(instructions, onLifetime)
        : latest.current.sendTransactions(instructions),
    }),
    [],
  )
}

/** Supplies the chain return program when signing is enabled; otherwise none, so returns cannot be settled. */
export function ChainReturnProgramProvider({ children }: PropsWithChildren) {
  const gateway = useChain()
  const sender = useChainSender()
  const program = useMemo(
    () => (gateway && gateway.setup.signingEnabled ? gateway.returnProgram(sender) : null),
    [gateway, sender],
  )
  return <ReturnProgramProvider program={program}>{children}</ReturnProgramProvider>
}
