import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, Wallet } from 'lucide-react-native'
import { useState } from 'react'
import { ActivityIndicator, Linking, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Badge, Body, BodyStrong, Button, Caption, Notice } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { shortAddress } from '@/utils/short-address'
import { useWalletAvailability, walletAvailabilityKey } from './use-wallet-availability'
import { WALLET_MISSING, walletErrorCode, WalletOutcome, walletOutcome } from './wallet-errors'

/** Wallet state for Settings: checking, disconnected, connected, plus the last request's outcome. Sits in a Section. */
export function WalletCard() {
  const wallet = useSeekerWallet()
  const availability = useWalletAvailability()
  const queryClient = useQueryClient()
  const { colors, scheme, space } = useTheme()
  const [outcome, setOutcome] = useState<WalletOutcome | null>(null)

  async function run(action: () => Promise<unknown>) {
    if (wallet.busy) return
    setOutcome(null)
    try {
      await action()
    } catch (error) {
      if (walletErrorCode(error) === WALLET_MISSING) {
        await queryClient.cancelQueries({ queryKey: walletAvailabilityKey })
        queryClient.setQueryData(walletAvailabilityKey, 'none')
      }
      setOutcome(walletOutcome(error))
    }
  }

  const status = outcome ? (
    <View testID="wallet-outcome">
      <Notice tone={outcome.tone}>{outcome.message}</Notice>
    </View>
  ) : null

  if (!wallet.configured) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l }}>
        <ActivityIndicator color={colors.accent} />
        <Body muted>Checking for a saved wallet…</Body>
      </View>
    )
  }

  if (wallet.account) {
    return (
      <View style={{ padding: space.l, gap: space.m }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s }}>
          <View style={{ gap: 2, flexShrink: 1 }}>
            <BodyStrong numberOfLines={1}>{wallet.account.label}</BodyStrong>
            <Caption muted accessibilityLabel={`Address ${wallet.account.address}`} selectable tabular>
              {shortAddress(wallet.account.address, 6)}
            </Caption>
          </View>
          <Badge tone="positive">Connected · devnet</Badge>
        </View>
        {status}
        <Button
          testID="wallet-disconnect"
          title="Disconnect"
          variant="secondary"
          size="md"
          icon={LogOut}
          loading={wallet.busy}
          onPress={() => void run(() => wallet.disconnect())}
        />
      </View>
    )
  }

  return (
    <View style={{ padding: space.l, gap: space.m }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s }}>
        <Body muted style={{ flex: 1 }}>
          Connect a devnet wallet to borrow, or to sign returns as desk staff.
        </Body>
        <Badge>Not connected</Badge>
      </View>
      {status}
      {availability === 'none' ? (
        <View style={{ gap: space.s }}>
          <Button
            title="Get a Solana wallet"
            variant="secondary"
            icon={Wallet}
            onPress={() => {
              void Linking.openURL('https://solanamobile.com/wallets').catch(() =>
                setOutcome({ tone: 'error', message: 'Could not open the wallet list.' }),
              )
            }}
          />
          <Caption muted>Testing on an emulator? Install the Solana Mobile fake wallet.</Caption>
        </View>
      ) : availability === 'certified' ? (
        <SeekerConnectButton
          testID="wallet-connect-seeker"
          variant="connect"
          theme={scheme}
          enabled={!wallet.busy}
          style={{ height: 52, alignSelf: 'stretch' }}
          onPress={() => void run(() => wallet.connect())}
        />
      ) : (
        <Button
          testID="wallet-connect"
          title="Connect wallet"
          icon={Wallet}
          loading={wallet.busy}
          onPress={() => void run(() => wallet.connect())}
        />
      )}
    </View>
  )
}
