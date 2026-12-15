import type { PropsWithChildren } from 'react'
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/** A Pressable that shrinks slightly while pressed. */
export function PressableScale({
  children, style, disabled, onPressIn, onPressOut, ...rest
}: PropsWithChildren<Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }>) {
  const pressed = useSharedValue(0)
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - pressed.value * 0.03 }],
    opacity: 1 - pressed.value * 0.12,
  }))
  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={(event) => { pressed.value = withTiming(1, { duration: 90 }); onPressIn?.(event) }}
      onPressOut={(event) => { pressed.value = withTiming(0, { duration: 140 }); onPressOut?.(event) }}
      style={[style, animated]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  )
}
