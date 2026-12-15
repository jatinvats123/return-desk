import { Hourglass, PenLine } from 'lucide-react-native'
import { ActivityIndicator, View } from 'react-native'
import { BodyStrong, Caption, Field, Label } from '@/components/ui'
import { PracticeStatus } from '@/components/practice-status'
import { tabular, useTheme } from '@/constants/theme'

/**
 * What the wallet is about to sign, in one place, right above the button that opens the wallet: the action, the exact
 * amount, the token and the network. A message signature that moves nothing says so in the amount line.
 */
export function SignSummary({
  action,
  amount,
  token,
  detail,
  testID = 'sign-summary',
}: {
  action: string
  /** Exact amount as shown in the wallet, or null when no tokens move. */
  amount: string | null
  token: string | null
  detail?: string
  testID?: string
}) {
  const { colors, radius, space } = useTheme()
  return (
    <View
      testID={testID}
      style={{
        borderRadius: radius.m,
        borderWidth: 1,
        borderColor: colors.hairline,
        backgroundColor: colors.surface,
        paddingHorizontal: space.l,
        paddingVertical: space.m,
        gap: space.xs,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, marginBottom: space.xs }}>
        <PenLine size={16} color={colors.accent} strokeWidth={2} />
        <Label tone="accent" style={{ flex: 1 }}>
          Your wallet will ask you to sign
        </Label>
      </View>
      <Field label="Action" value={action} strong testID={`${testID}-action`} />
      <Field label="Amount" value={amount ?? 'None · no tokens move'} strong={!!amount} testID={`${testID}-amount`} />
      {token ? <Field label="Token" value={token} testID={`${testID}-token`} /> : null}
      <Field label="Network" value={<PracticeStatus />} testID={`${testID}-network`} />
      {detail ? (
        <Caption muted style={[tabular, { marginTop: space.xs }]}>
          {detail}
        </Caption>
      ) : null}
    </View>
  )
}

/** While waiting for the other phone: who acts next, and what they do. */
export function NextUp({
  who,
  action,
  waiting = true,
  testID = 'next-up',
}: {
  who: string
  action: string
  waiting?: boolean
  testID?: string
}) {
  const { colors, radius, space } = useTheme()
  return (
    <View
      testID={testID}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={`Next: ${who}. ${action}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
        padding: space.m,
        borderRadius: radius.m,
        backgroundColor: colors.selected,
      }}
    >
      {waiting ? <ActivityIndicator color={colors.accent} /> : <Hourglass size={20} color={colors.accent} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Caption tone="accent">Next · {who}</Caption>
        <BodyStrong>{action}</BodyStrong>
      </View>
    </View>
  )
}
