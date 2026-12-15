import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Wallet } from 'lucide-react-native'
import { ActivityIndicator, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Caption, PressableScale } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { shortAddress } from '@/utils/short-address'
import { useWalletAvailability, walletAvailabilityKey } from './use-wallet-availability'
import { WALLET_MISSING, walletErrorCode, walletOutcome, WalletOutcome } from './wallet-errors'

/**
 * Compact wallet control for a tab header. Connected: the short address, which opens Settings. Not connected: one
 * tap opens the wallet; with no wallet app installed it goes to Settings, where the full explanation lives.
 */
export function WalletChip({ onOutcome }: { onOutcome?: (outcome: WalletOutcome | null) => void }) {
  const wallet = useSeekerWallet()
  const availability = useWalletAvailability()
  const queryClient = useQueryClient()
  const { colors, radius, space } = useTheme()

  async function connect() {
    if (wallet.busy) return
    onOutcome?.(null)
    try {
      await wallet.connect()
    } catch (error) {
      if (walletErrorCode(error) === WALLET_MISSING) {
        await queryClient.cancelQueries({ queryKey: walletAvailabilityKey })
        queryClient.setQueryData(walletAvailabilityKey, 'none')
      }
      onOutcome?.(walletOutcome(error))
    }
  }

  const connected = !!wallet.account
  const label = !wallet.configured
    ? 'Wallet'
    : connected
      ? shortAddress(wallet.account!.address, 4)
      : availability === 'none'
        ? 'Get a wallet'
        : 'Connect'
  return (
    <PressableScale
      testID="wallet-chip"
      accessibilityRole="button"
      accessibilityLabel={
        connected ? `Wallet ${wallet.account!.label}, connected on devnet. Opens Settings.` : `${label} wallet`
      }
      accessibilityState={{ busy: wallet.busy || !wallet.configured }}
      disabled={!wallet.configured || wallet.busy}
      onPress={() => (connected || availability === 'none' ? router.navigate('/settings') : void connect())}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s,
        minHeight: 40,
        paddingHorizontal: space.m,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: connected ? colors.hairline : colors.accent,
        backgroundColor: colors.surface,
      }}
      hitSlop={4}
    >
      {wallet.busy || !wallet.configured ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : connected ? (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
      ) : (
        <Wallet size={16} color={colors.accent} strokeWidth={2} />
      )}
      <Caption style={{ fontFamily: 'Inter_600SemiBold', color: connected ? colors.text : colors.accent }} tabular>
        {label}
      </Caption>
    </PressableScale>
  )
}
