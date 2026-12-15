import * as Haptics from 'expo-haptics'
import type { LucideIcon } from 'lucide-react-native'
import { ActivityIndicator, Text, View } from 'react-native'
import { useTheme } from '@/constants/theme'
import { PressableScale } from './pressable-scale'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'lg' | 'md' | 'sm'

// Every size keeps a 48 dp touch target; `sm` only looks smaller and pads its hit area.
const heights: Record<ButtonSize, number> = { lg: 52, md: 48, sm: 40 }

// Adapted from spotted/app/components/ui/button.tsx (Tillvest, d8f6c45): retuned to the Return Desk palette and
// given a testID so flows can be driven in component tests. Filled buttons are reserved for the one most important
// action on a screen; everything else is secondary (outlined) or ghost (text).
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon: Icon,
  loading = false,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
  fill = true,
}: {
  title: string
  onPress: () => void
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: LucideIcon
  loading?: boolean
  disabled?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
  testID?: string
  /** Stretch to the container width (default) or size to the content. */
  fill?: boolean
}) {
  const { colors, radius, space, type } = useTheme()
  const inactive = disabled || loading
  const background =
    variant === 'primary'
      ? colors.accent
      : variant === 'secondary'
        ? colors.surface
        : variant === 'danger'
          ? colors.negative
          : 'transparent'
  const foreground =
    variant === 'primary' || variant === 'danger'
      ? colors.onAccent
      : variant === 'secondary'
        ? colors.text
        : colors.accent
  const label = size === 'sm' ? type.label : type.bodyStrong

  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      hitSlop={size === 'sm' ? 4 : 0}
      rippleColor={variant === 'primary' || variant === 'danger' ? colors.rippleOnAccent : colors.ripple}
      onPress={() => {
        if (variant === 'primary') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
        onPress()
      }}
      style={{
        minHeight: heights[size],
        alignSelf: fill ? 'stretch' : 'flex-start',
        justifyContent: 'center',
        alignItems: variant === 'ghost' && !fill ? 'flex-start' : 'center',
        paddingHorizontal: variant === 'ghost' && !fill ? space.s : size === 'sm' ? space.m : space.xl,
        paddingVertical: space.xs,
        borderRadius: radius.m,
        backgroundColor: background,
        borderWidth: variant === 'secondary' ? 1 : 0,
        borderColor: colors.hairline,
        opacity: disabled && !loading ? 0.45 : 1,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', maxWidth: '100%', gap: space.s }}>
        {loading ? (
          <ActivityIndicator color={foreground} />
        ) : Icon ? (
          <Icon size={size === 'sm' ? 16 : 20} color={foreground} strokeWidth={2} />
        ) : null}
        <Text
          maxFontSizeMultiplier={1.3}
          style={[label, { color: foreground, opacity: loading ? 0.8 : 1, flexShrink: 1, textAlign: 'center' }]}
        >
          {title}
        </Text>
      </View>
    </PressableScale>
  )
}
