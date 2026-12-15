import type { PropsWithChildren } from 'react'
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '@/constants/theme'

/**
 * The app's one pressable surface. Android gets the native ripple, clipped to the surface's own corners; other
 * platforms dim slightly while pressed. Kept under its old name so existing callers need no change.
 */
export function PressableScale({
  children,
  style,
  rippleColor,
  borderless = false,
  ...rest
}: PropsWithChildren<
  Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; rippleColor?: string; borderless?: boolean }
>) {
  const { colors } = useTheme()
  return (
    <Pressable
      android_ripple={{ color: rippleColor ?? colors.ripple, borderless, foreground: true }}
      style={({ pressed }) => [
        // Clip the ripple to the rounded surface.
        borderless ? null : { overflow: 'hidden' },
        style,
        Platform.OS !== 'android' && pressed ? { opacity: 0.72 } : null,
      ]}
      {...rest}
    >
      {children}
    </Pressable>
  )
}

export const Touchable = PressableScale
