import type { LucideIcon } from 'lucide-react-native'
import type { PropsWithChildren } from 'react'
import { Text, View } from 'react-native'
import { useTheme } from '@/constants/theme'

export type BadgeTone = 'neutral' | 'accent' | 'positive' | 'negative' | 'practice'

/** A status, never decoration. Sentence case. */
export function Badge({
  tone = 'neutral',
  icon: Icon,
  children,
  testID,
}: PropsWithChildren<{ tone?: BadgeTone; icon?: LucideIcon; testID?: string }>) {
  const { colors, radius, space, type } = useTheme()
  const [color, background] =
    tone === 'neutral'
      ? [colors.muted, colors.elevated]
      : tone === 'negative'
        ? [colors.negative, colors.negativeSurface]
        : tone === 'practice'
          ? [colors.practice, colors.practiceSurface]
          : [colors.accent, colors.selected]
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: space.xs,
        paddingHorizontal: space.s,
        minHeight: 24,
        borderRadius: radius.pill,
        backgroundColor: background,
      }}
    >
      {Icon ? <Icon size={13} color={color} strokeWidth={2.2} /> : null}
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[type.label, { fontSize: 12, color }]}>
        {children}
      </Text>
    </View>
  )
}
