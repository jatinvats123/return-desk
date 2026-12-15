import { ChevronRight, type LucideIcon } from 'lucide-react-native'
import { View } from 'react-native'
import { Body, H2, Label, PressableScale } from '@/components/ui'
import { useTheme, withAlpha } from '@/constants/theme'

/** A large, full-width entry point. Stacked vertically so each stays an easy target on a 360 dp phone. */
export function ActionTile({
  title,
  description,
  eyebrow,
  icon: Icon,
  onPress,
  emphasis = 'primary',
  testID,
}: {
  title: string
  description: string
  eyebrow: string
  icon: LucideIcon
  onPress: () => void
  emphasis?: 'primary' | 'secondary'
  testID?: string
}) {
  const { colors, radius, space } = useTheme()
  const primary = emphasis === 'primary'
  const foreground = primary ? colors.onAccent : colors.text
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={onPress}
      style={{
        minHeight: 128,
        borderRadius: radius.xl,
        padding: space.xl,
        gap: space.m,
        backgroundColor: primary ? colors.accent : colors.surface,
        borderWidth: primary ? 0 : 1.5,
        borderColor: colors.hairline,
        justifyContent: 'space-between',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: primary ? withAlpha('#FFFFFF', 0.18) : withAlpha(colors.accent, 0.12),
          }}
        >
          <Icon size={26} color={primary ? colors.onAccent : colors.accent} strokeWidth={2.2} />
        </View>
        <ChevronRight size={24} color={foreground} />
      </View>
      <View style={{ gap: 2 }}>
        <Label style={{ color: foreground, opacity: 0.8 }}>{eyebrow}</Label>
        <H2 style={{ color: foreground, fontFamily: 'SpaceGrotesk_700Bold' }}>{title}</H2>
        <Body style={{ color: foreground, opacity: primary ? 0.9 : 0.75 }}>{description}</Body>
      </View>
    </PressableScale>
  )
}
