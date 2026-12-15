import type { PropsWithChildren } from 'react'
import type { ViewStyle } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

/**
 * Brings in a state that just changed because of something outside this screen: a signature coming back from the
 * wallet, a refund becoming verified. Nothing else animates. Follows the system reduce-motion setting.
 */
export function Reveal({ children, style, testID }: PropsWithChildren<{ style?: ViewStyle; testID?: string }>) {
  return (
    <Animated.View testID={testID} entering={FadeInDown.duration(260)} style={style}>
      {children}
    </Animated.View>
  )
}
