import Constants from 'expo-constants'
import { router } from 'expo-router'
import { Clock, ListChecks } from 'lucide-react-native'
import { View } from 'react-native'
import { PracticeStatus, TabHeader } from '@/components/desk-header'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Caption, Divider, Field, ListRow, Screen, Section } from '@/components/ui'
import { DEVNET_RPC_URL } from '@/constants/app-config'
import { DEFAULT_DESK_ID, DESKS } from '@/constants/desk-config'
import { useTheme } from '@/constants/theme'
import { CHAIN_SETUP } from '@/features/chain/chain-setup'
import { useChain } from '@/features/chain/use-chain'
import { parseServiceUrl } from '@/features/quote/live-quote-adapter'
import { useQuoteAdapter } from '@/features/quote/use-quote'
import { useStaffState } from '@/features/return/use-return-program'
import { trainingDesk } from '@/features/training/training-desk'
import { WalletCard } from '@/features/wallet/wallet-card'
import { shortAddress } from '@/utils/short-address'

const host = (url: string | null | undefined) => {
  if (!url) return null
  try {
    return new URL(url).host
  } catch {
    return null
  }
}

/** Settings: the wallet, the fixed network, and what this build is connected to. Nothing here is per-loan. */
export default function SettingsScreen() {
  const { space } = useTheme()
  const gateway = useChain()
  const wallet = useSeekerWallet()
  const quotes = useQuoteAdapter()
  const staff = useStaffState(DEFAULT_DESK_ID)
  const service = host(parseServiceUrl(process.env.EXPO_PUBLIC_SERVICE_URL))
  const training = host(parseServiceUrl(process.env.EXPO_PUBLIC_TRAINING_URL))
  const staffText =
    staff.kind === 'verified'
      ? 'This wallet · verified'
      : staff.kind === 'checking'
        ? 'Checking…'
        : staff.kind === 'no-program'
          ? 'Returns not connected in this build'
          : staff.kind === 'no-wallet'
            ? 'Connect the worker wallet'
            : staff.kind === 'unverified'
              ? 'Not this wallet'
              : staff.message

  return (
    <Screen inTabs testID="settings-screen" header={<TabHeader title="Settings" />}>
      <Section title="Wallet" testID="settings-wallet">
        <WalletCard />
      </Section>

      <Section title="Network" testID="settings-network">
        <View style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>
          <Field label="Network" value={<PracticeStatus />} />
          <Divider />
          <Field label="RPC" value={host(DEVNET_RPC_URL) ?? DEVNET_RPC_URL} />
          <Divider />
          <Field
            label="Return Desk program"
            value={gateway ? shortAddress(gateway.config.programId, 6) : 'Not connected'}
            detail={CHAIN_SETUP.status === 'unconfigured' ? CHAIN_SETUP.reason : undefined}
          />
          <Divider />
          <Field
            label="Signing"
            value={gateway?.setup.signingEnabled ? 'Enabled · devnet only' : 'Read-only'}
            testID="settings-signing"
          />
        </View>
      </Section>

      <Section title="Desk">
        <View style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>
          <Field label="Desk" value={`${DEFAULT_DESK_ID} · ${DESKS[DEFAULT_DESK_ID].returnPoint}`} />
          <Divider />
          <Field
            label="Desk worker"
            value={staffText}
            detail={gateway ? shortAddress(gateway.config.worker, 6) : undefined}
            testID="settings-staff"
          />
        </View>
        <Divider />
        <ListRow
          testID="open-operator"
          icon={ListChecks}
          title="Issued and unresolved loans"
          onPress={() => router.push('/operator')}
        />
        {wallet.account ? (
          <>
            <Divider inset={54} />
            <ListRow testID="open-loan" icon={Clock} title="My active loan" onPress={() => router.push('/loan')} />
          </>
        ) : null}
      </Section>

      <Section title="Services">
        <View style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>
          <Field
            label="Price quotes"
            value={quotes.kind === 'live' ? 'Live · CoinGecko-based' : 'Practice replay only'}
            detail={service ?? undefined}
            testID="settings-quotes"
          />
          <Divider />
          <Field
            label="Training worker"
            value={trainingDesk ? 'Configured' : 'Not configured'}
            detail={trainingDesk ? (training ?? undefined) : undefined}
            testID="settings-training"
          />
        </View>
      </Section>

      <Section title="About">
        <View style={{ padding: space.l, gap: space.s }}>
          <Caption muted>
            Return Desk uses valueless DEMO_SKR and DEMO_USDC test tokens on Solana devnet. They are not real SKR or
            USDC, and no cash value is promised.
          </Caption>
          <Caption muted>
            Overdue items go to staff review. Deposits stay refundable through a desk worker and never pass to an
            operator automatically. A worker who refuses to confirm a return is a remaining risk in this test version.
          </Caption>
          <Caption muted tabular>{`Version ${Constants.expoConfig?.version ?? '0.1.0'}`}</Caption>
        </View>
      </Section>
    </Screen>
  )
}
