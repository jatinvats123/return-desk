import type { PropsWithChildren, ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@/constants/theme'

/**
 * Full-height screen: an optional header, a scrolling body on the canvas with 20 dp gutters, and an optional pinned
 * footer for the action that should sit under the thumb. Inside the tab navigator the tab bar owns the bottom inset;
 * elsewhere the body pads past the gesture bar itself. The body lifts above the keyboard (edge-to-edge Android does
 * not resize the window for it).
 */
export function Screen({
  children,
  header,
  footer,
  scroll = true,
  inTabs = false,
  testID,
  refreshing,
  onRefresh,
}: PropsWithChildren<{
  header?: ReactNode
  footer?: ReactNode
  scroll?: boolean
  inTabs?: boolean
  testID?: string
  /** Pull to refresh, for screens that show live records. */
  refreshing?: boolean
  onRefresh?: () => void
}>) {
  const { colors, space } = useTheme()
  const insets = useSafeAreaInsets()
  const bottom = footer || inTabs ? space.xxl : space.xxl + insets.bottom
  const body = { paddingHorizontal: space.xl, paddingTop: space.l, gap: space.xl }
  return (
    <SafeAreaView
      testID={testID}
      edges={['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      {header}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {scroll ? (
          <ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={!!refreshing}
                  onRefresh={onRefresh}
                  colors={[colors.accent]}
                  tintColor={colors.accent}
                  progressBackgroundColor={colors.surface}
                />
              ) : undefined
            }
            contentContainerStyle={[body, { paddingBottom: bottom, flexGrow: 1 }]}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1, paddingBottom: bottom }, body]}>{children}</View>
        )}
        {footer ? <Footer inTabs={inTabs}>{footer}</Footer> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function Footer({ children, inTabs }: PropsWithChildren<{ inTabs: boolean }>) {
  const { colors, space } = useTheme()
  return (
    <SafeAreaView
      edges={inTabs ? [] : ['bottom']}
      style={{
        backgroundColor: colors.background,
        borderTopWidth: 1,
        borderTopColor: colors.hairline,
        paddingHorizontal: space.xl,
        paddingTop: space.m,
        paddingBottom: space.m,
        gap: space.s,
      }}
    >
      {children}
    </SafeAreaView>
  )
}
