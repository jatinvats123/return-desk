import type { PropsWithChildren } from 'react'
import { View, type ViewStyle } from 'react-native'
import { useTheme } from '@/constants/theme'
import { PressableScale } from './pressable-scale'

/** A primary surface. Use sparingly: a divider and aligned text are often enough. */
export function Card({
  children,
  padded = true,
  onPress,
  accessibilityLabel,
  style,
}: PropsWithChildren<{ padded?: boolean; onPress?: () => void; accessibilityLabel?: string; style?: ViewStyle }>) {
  const { colors, radius, space } = useTheme()
  const base: ViewStyle = {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.l,
    padding: padded ? space.l : 0,
    gap: space.m,
    overflow: 'hidden',
  }
  if (onPress) {
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={[base, style]}
      >
        {children}
      </PressableScale>
    )
  }
  return <View style={[base, style]}>{children}</View>
}
