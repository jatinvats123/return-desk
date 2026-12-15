import { router } from 'expo-router'
import { ArrowRight, FileSearch, ScanSearch, ShieldCheck, Tag } from 'lucide-react-native'
import { useState } from 'react'
import { View } from 'react-native'
import { PracticeStatus, TabHeader } from '@/components/desk-header'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Badge, Body, Button, Caption, Divider, H2, ListRow, Notice, Screen, Section } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { useFlowSessions } from '@/features/session/flow-sessions'
import { trainingDesk } from '@/features/training/training-desk'
import { formatError } from '@/utils/format-error'

/**
 * Practice: read-only checks against published devnet records, and a personal round trip with the training worker.
 * The published PB-07 refund is one tap from here (two from launch).
 */
export default function PracticeScreen() {
  const { space } = useTheme()
  return (
    <Screen inTabs testID="practice-screen" header={<TabHeader title="Practice" below={<PracticeStatus />} />}>
      <Section title="Check published records · no wallet needed">
        <ListRow
          testID="practice-verify-refund"
          icon={ShieldCheck}
          title="Verify PB-07 refund"
          subtitle="Re-check a published devnet refund against finalized records."
          onPress={() => router.push('/receipt')}
        />
        <Divider inset={54} />
        <ListRow
          testID="return-challenge"
          icon={Tag}
          title="PB-07 return challenge"
          subtitle="Decide how much goes back when PB-07 comes in with an old slip."
          onPress={() => router.push('/check?start=challenge')}
        />
        <Divider inset={54} />
        <ListRow
          testID="check-scan"
          icon={ScanSearch}
          title="Check any return"
          subtitle="Scan an item and its receipt to see what the desk still owes."
          onPress={() => router.push('/check?start=scan')}
        />
        <Divider inset={54} />
        <ListRow
          testID="check-sample"
          icon={FileSearch}
          title="Try PB-07 without a QR"
          subtitle="Run the same check on the published PB-07 slip."
          onPress={() => router.push('/check?start=sample')}
        />
      </Section>

      <RoundTrip />

      <Caption muted style={{ marginTop: space.s }}>
        Practice uses valueless DEMO_SKR and DEMO_USDC test tokens on Solana devnet. They are not real SKR or USDC, and
        no cash value is promised.
      </Caption>
    </Screen>
  )
}

/** The personal devnet round trip: its real availability and the one next action. */
function RoundTrip() {
  const { space } = useTheme()
  const wallet = useSeekerWallet()
  const session = useFlowSessions().find((s) => s.flow === 'round')
  const [error, setError] = useState('')

  let status: { tone: 'neutral' | 'accent' | 'practice'; text: string }
  let next: React.ReactNode
  if (!trainingDesk) {
    status = { tone: 'neutral', text: 'Unavailable in this build' }
    next = (
      <Caption testID="round-unavailable" muted>
        The training worker is not configured, so a round trip cannot start from this phone. The checks above still
        work.
      </Caption>
    )
  } else if (session) {
    status = { tone: 'accent', text: `In progress · ${session.item}` }
    next = (
      <Button
        testID="round-resume"
        title={`Resume: ${session.stage}`}
        icon={ArrowRight}
        onPress={() => router.push('/round')}
      />
    )
  } else if (!wallet.account) {
    status = { tone: 'practice', text: 'Needs a devnet wallet' }
    next = (
      <Button
        testID="round-connect"
        title="Connect devnet wallet"
        loading={wallet.busy}
        disabled={!wallet.configured}
        onPress={() => {
          setError('')
          void wallet
            .connect()
            .then(() => router.push('/round'))
            .catch((cause) => setError(formatError(cause)))
        }}
      />
    )
  } else {
    status = { tone: 'accent', text: 'Ready · needs a training invitation' }
    next = (
      <Button
        testID="round-start"
        title="Enter training invitation"
        icon={ArrowRight}
        onPress={() => router.push('/round')}
      />
    )
  }

  return (
    <View testID="practice-round" style={{ gap: space.m }}>
      <View style={{ gap: space.xs }}>
        <H2>Your own round trip</H2>
        <Body muted>Lock a practice deposit with your wallet, then watch the training worker refund it exactly.</Body>
      </View>
      <Badge tone={status.tone} testID="round-status">
        {status.text}
      </Badge>
      {next}
      {error ? <Notice tone="warn">{error}</Notice> : null}
    </View>
  )
}
