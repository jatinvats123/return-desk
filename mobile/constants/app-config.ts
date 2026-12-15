import { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import { createSolanaDevnet, SolanaCluster } from '@wallet-ui/react-native-kit'

/**
 * Return Desk runs on Solana devnet only. There is deliberately no network picker and no mainnet entry: the pilot
 * contract forbids mainnet writes, so the cluster is fixed at build time.
 */
export const DEVNET_RPC_URL = process.env.EXPO_PUBLIC_RPC_URL?.trim() || 'https://api.devnet.solana.com'

export const DEVNET: SolanaCluster = createSolanaDevnet({ url: DEVNET_RPC_URL })

export class AppConfig {
  /** `.example` is a reserved TLD, so the wallet consent screen can never point at someone else's site. */
  static identity: DappIdentity = { name: 'Return Desk (devnet practice)', uri: 'https://return-desk.example' }
  static networks: SolanaCluster[] = [DEVNET]
}
