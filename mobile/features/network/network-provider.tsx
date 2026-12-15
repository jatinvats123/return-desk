// Adapted from the expo-kit-minimal template and spotted/app/features/network (Tillvest, d8f6c45). The network
// selector was removed: Return Desk is pinned to one cluster, and a non-devnet cluster is refused outright.
import { createContext, ReactNode, useMemo } from 'react'
import { SolanaCluster, SolanaClusterId } from '@wallet-ui/react-native-kit'

export interface NetworkProviderContextValue {
  chain: SolanaClusterId
  endpoint: string
  label: string
  getExplorerUrl(path: string): string
  network: SolanaCluster
}

export const NetworkProviderContext = createContext<NetworkProviderContextValue>({} as NetworkProviderContextValue)

export function assertPracticeCluster(network: SolanaCluster): SolanaCluster {
  if (network.id !== 'solana:devnet') throw new Error(`Return Desk only runs on devnet, not ${network.id}.`)
  return network
}

export function NetworkProvider({
  network,
  render,
}: {
  network: SolanaCluster
  render: (value: NetworkProviderContextValue) => ReactNode
}) {
  const value: NetworkProviderContextValue = useMemo(() => {
    const cluster = assertPracticeCluster(network)
    return {
      chain: cluster.id,
      endpoint: cluster.url,
      label: cluster.label,
      getExplorerUrl: (path: string) => `https://explorer.solana.com/${path}?cluster=devnet`,
      network: cluster,
    }
  }, [network])
  return <NetworkProviderContext.Provider value={value}>{render(value)}</NetworkProviderContext.Provider>
}
