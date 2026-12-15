import { render } from '@testing-library/react-native'
import { createSolanaDevnet, createSolanaMainnet, SolanaCluster } from '@wallet-ui/react-native-kit'
import { describe, expect, it } from 'vitest'
import { assertPracticeCluster, NetworkProvider, NetworkProviderContextValue } from '@/features/network/network-provider'
import { AppConfig } from '@/constants/app-config'

const devnet = createSolanaDevnet({ url: 'https://api.devnet.solana.com' })

async function renderNetworkProvider(network: SolanaCluster) {
  const seen: NetworkProviderContextValue[] = []
  await render(
    <NetworkProvider
      network={network}
      render={(value) => {
        seen.push(value)
        return null
      }}
    />,
  )
  return seen[seen.length - 1]
}

describe('NetworkProvider', () => {
  it('exposes devnet and its explorer links', async () => {
    const value = await renderNetworkProvider(devnet)

    expect(value.chain).toBe('solana:devnet')
    expect(value.endpoint).toBe('https://api.devnet.solana.com')
    expect(value.getExplorerUrl('tx/abc')).toBe('https://explorer.solana.com/tx/abc?cluster=devnet')
  })

  it('refuses mainnet', () => {
    expect(() => assertPracticeCluster(createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' }))).toThrow(
      /only runs on devnet/,
    )
  })

  it('ships with devnet as the only network', () => {
    expect(AppConfig.networks.map((network) => network.id)).toEqual(['solana:devnet'])
  })
})
