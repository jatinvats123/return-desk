import { router } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { Text, View } from 'react-native'
import { Badge, BodyStrong, Caption, PressableScale } from '@/components/ui'
import { tabular, useTheme } from '@/constants/theme'
import type { ActivityItem } from './activity'

/** One ledger line: item and status on the left, the amount aligned on the right. Opens the loan's receipt. */
export function ActivityRow({ item }: { item: ActivityItem }) {
  const { colors, space, type } = useTheme()
  const open = item.code ? () => router.push({ pathname: '/pass', params: { code: item.code! } }) : undefined
  const content = (
    <>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' }}>
          <BodyStrong tabular>{item.assetId}</BodyStrong>
          {item.mine ? <Caption tone="accent">Yours</Caption> : null}
        </View>
        <Badge tone={item.tone}>{item.status}</Badge>
        <Caption muted tabular>
          {item.detail}
        </Caption>
      </View>
      <View style={{ alignItems: 'flex-end', maxWidth: '50%', gap: 2 }}>
        {item.amount ? (
          <>
            <Text
              maxFontSizeMultiplier={1.3}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={[type.bodyStrong, tabular, { color: colors.text, textAlign: 'right' }]}
            >
              {item.amount}
            </Text>
            <Caption muted>{item.token}</Caption>
          </>
        ) : (
          <Caption muted>Amount on receipt</Caption>
        )}
      </View>
      {open ? <ChevronRight size={20} color={colors.muted} strokeWidth={2} /> : null}
    </>
  )
  const style = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: space.m,
    minHeight: 72,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
  }
  const label = `${item.assetId}, ${item.status}, ${item.amount ? `${item.amount} ${item.token}` : 'amount on receipt'}. ${item.detail}`
  return open ? (
    <PressableScale
      testID={`activity-${item.key}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens the receipt"
      onPress={open}
      style={style}
    >
      {content}
    </PressableScale>
  ) : (
    <View testID={`activity-${item.key}`} accessible accessibilityLabel={label} style={style}>
      {content}
    </View>
  )
}
