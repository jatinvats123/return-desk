import { router } from 'expo-router'
import { BatteryCharging, Clock, PackageCheck, ReceiptText, ScanLine, Tag } from 'lucide-react-native'
import { View } from 'react-native'
import { ActionTile } from '@/components/action-tile'
import { PracticeStatus } from '@/components/desk-header'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Body, BodyStrong, Button, Caption, Card, Display, H2, Label, Notice, Screen } from '@/components/ui'
import { useTheme, withAlpha } from '@/constants/theme'
import { SavedPassesList } from '@/features/pass/saved-passes-list'
import { WalletCard } from '@/features/wallet/wallet-card'

export default function HomeScreen() {
  const { space } = useTheme()
  const { account } = useSeekerWallet()
  return (
    <Screen testID="home-screen">
      <View style={{ gap: space.m, paddingTop: space.s }}>
        <PracticeStatus />
        <Display accessibilityRole="header">Return Desk</Display>
        <Body muted>
          Borrow a power bank against a refundable test-token deposit. Return it at the desk to get the same units back.
        </Body>
      </View>

      <CheckReturnHero />
      <SavedPassesList />

      {account ? null : <FirstRun />}

      <WalletCard />

      <View style={{ gap: space.m }}>
        <ActionTile
          testID="action-borrow"
          eyebrow="Anyone"
          title="Borrow"
          description="Scan or type a power bank tag, see the live deposit with CoinGecko prices, and sign a practice check-in."
          icon={BatteryCharging}
          onPress={() => router.push('/borrow')}
        />
        <ActionTile
          testID="action-return"
          emphasis="secondary"
          eyebrow="Desk staff only"
          title="Return at desk"
          description="Needs the configured desk worker wallet. Other wallets can look but cannot return or refund anything."
          icon={PackageCheck}
          onPress={() => router.push('/desk')}
        />
        <ActionTile
          testID="action-receipt"
          emphasis="secondary"
          eyebrow="Anyone · read-only"
          title="See a real return"
          description="Check a completed devnet return live on chain: the deposit went back to the original wallet."
          icon={ReceiptText}
          onPress={() => router.push('/receipt')}
        />
        {account ? (
          <Button
            testID="open-loan"
            title="My active loan"
            variant="ghost"
            icon={Clock}
            onPress={() => router.push('/loan')}
          />
        ) : null}
      </View>

      <Notice tone="warn" title="Practice only">
        <Body>
          Uses valueless DEMO_SKR and DEMO_USDC test tokens on Solana devnet. They are not real SKR or USDC, and no cash
          value is promised.
        </Body>
        <Caption muted>
          Overdue items go to staff review. Deposits stay refundable through a desk worker and never pass to an operator
          automatically. A worker who refuses to confirm a return is a remaining risk in this test version.
        </Caption>
      </Notice>
    </Screen>
  )
}

/** The first thing a visitor can do, with no wallet: check an item and a receipt against live devnet. */
function CheckReturnHero() {
  const { colors, space, radius } = useTheme()
  return (
    <View
      testID="check-hero"
      style={{
        gap: space.m,
        padding: space.l,
        borderRadius: radius.l,
        borderWidth: 1.5,
        borderColor: colors.accent,
        backgroundColor: withAlpha(colors.accent, 0.08),
      }}
    >
      <Label tone="accent">Anyone · no wallet needed</Label>
      <H2 accessibilityRole="header">Check a return</H2>
      <Body muted>
        A borrower hands you a paid receipt for the right power bank. See what the desk still owes.
      </Body>
      <View style={{ gap: space.s }}>
        <Button
          testID="return-challenge"
          title="Try the PB-07 return challenge"
          icon={Tag}
          onPress={() => router.push('/check?start=challenge')}
        />
        <Button
          testID="check-scan"
          title="Scan item"
          variant="secondary"
          icon={ScanLine}
          onPress={() => router.push('/check?start=scan')}
        />
        <Button
          testID="check-sample"
          title="Try PB-07 without a QR"
          variant="ghost"
          onPress={() => router.push('/check?start=sample')}
        />
      </View>
    </View>
  )
}

const STEPS = [
  ['Connect a devnet test wallet', 'Any wallet works. You need no tokens and no staff role.'],
  ['Scan the PB-07 tag', 'No camera? Type PB-07 or tap the demo tag button.'],
  [
    'Review the live deposit',
    'Prices from CoinGecko. Then sign a practice check-in: a readable message, not a payment.',
  ],
] as const

function FirstRun() {
  const { colors, space, radius } = useTheme()
  return (
    <View testID="first-run">
      <Card>
        <Label muted>First time here? Three steps, about a minute</Label>
        {STEPS.map(([title, detail], i) => (
          <View
            key={title}
            style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-start', paddingVertical: 4 }}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: radius.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: withAlpha(colors.accent, 0.12),
              }}
            >
              <BodyStrong tone="accent">{i + 1}</BodyStrong>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <BodyStrong>{title}</BodyStrong>
              <Caption muted>{detail}</Caption>
            </View>
          </View>
        ))}
      </Card>
    </View>
  )
}
