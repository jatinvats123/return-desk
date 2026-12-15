import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PropsWithChildren, useState } from 'react'
import { NetworkProvider } from '@/features/network/network-provider'
import { SeekerWalletProvider } from '@/components/seeker-wallet-provider'
import { AppConfig, DEVNET } from '@/constants/app-config'
import { ChainGateway } from '@/features/chain/chain-gateway'
import { CHAIN_SETUP } from '@/features/chain/chain-setup'
import { ChainProvider, ChainReturnProgramProvider } from '@/features/chain/use-chain'
import { LoanReaderProvider } from '@/features/loan/use-loan'
import { createLiveCompareAdapter } from '@/features/compare/live-compare-adapter'
import { CompareAdapterProvider } from '@/features/compare/use-compare'
import { createLiveQuoteAdapter, parseServiceUrl } from '@/features/quote/live-quote-adapter'
import { QuoteAdapterProvider } from '@/features/quote/use-quote'
import { FlowSessionProvider } from '@/features/session/flow-sessions'

/** One configurable price service URL. Unset: the labelled replay fixture is used and nothing can be signed. */
const SERVICE_URL = parseServiceUrl(process.env.EXPO_PUBLIC_SERVICE_URL)

export function AppProviders({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => new QueryClient())
  // Validated public manifest only (config/chain-manifest.json). Null until one is installed: reads fall back to the
  // labelled practice fixture and every chain action stays disabled.
  const [gateway] = useState(() => ChainGateway.create(CHAIN_SETUP))
  const [quoteAdapter] = useState(() => (SERVICE_URL ? createLiveQuoteAdapter(SERVICE_URL) : undefined))
  // Read-only comparison from the same service. Unset or failing, it is simply unavailable; nothing else depends on it.
  const [compareAdapter] = useState(() => (SERVICE_URL ? createLiveCompareAdapter(SERVICE_URL) : null))
  const [loanReader] = useState(() => gateway?.reader())
  return (
    <QueryClientProvider client={queryClient}>
      <NetworkProvider
        network={DEVNET}
        render={({ network }) => (
          <SeekerWalletProvider cluster={network} identity={AppConfig.identity}>
            <ChainProvider gateway={gateway}>
              <QuoteAdapterProvider adapter={quoteAdapter}>
                <CompareAdapterProvider adapter={compareAdapter}>
                  <LoanReaderProvider reader={loanReader}>
                    {/* The return program exists only when the verified manifest enables signing. */}
                    <ChainReturnProgramProvider>
                      <FlowSessionProvider>{children}</FlowSessionProvider>
                    </ChainReturnProgramProvider>
                  </LoanReaderProvider>
                </CompareAdapterProvider>
              </QuoteAdapterProvider>
            </ChainProvider>
          </SeekerWalletProvider>
        )}
      />
    </QueryClientProvider>
  )
}
