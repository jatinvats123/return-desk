import type { LucideIcon } from 'lucide-react-native'
import type { PropsWithChildren } from 'react'
import { Text, View } from 'react-native'
import { useTheme, withAlpha } from '@/constants/theme'

export type BadgeTone = 'neutral' | 'accent' | 'positive' | 'negative' | 'practice'

export function Badge({ tone = 'neutral', icon: Icon, children }: PropsWithChildren<{ tone?: BadgeTone; icon?: LucideIcon }>) {
  const { colors, radius, space, type } = useTheme()
  const color = tone === 'neutral' ? colors.muted : colors[tone]
  const background = tone === 'neutral' ? colors.elevated : withAlpha(colors[tone], 0.14)
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs,
      paddingHorizontal: space.s, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: background,
    }}>
      {Icon ? <Icon size={12} color={color} strokeWidth={2.4} /> : null}
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[type.caption, { color }]}>{children}</Text>
    </View>
  )
}
