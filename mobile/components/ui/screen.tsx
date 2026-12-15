import type { PropsWithChildren, ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@/constants/theme'

/** Full-height screen with a scrolling body and an optional pinned footer for the primary action. */
export function Screen({
  children,
  header,
  footer,
  scroll = true,
  testID,
}: PropsWithChildren<{ header?: ReactNode; footer?: ReactNode; scroll?: boolean; testID?: string }>) {
  const { colors, space } = useTheme()
  const body = { padding: space.l, gap: space.l }
  return (
    <SafeAreaView testID={testID} edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      {header}
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[body, { paddingBottom: space.xxxl }]}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, body]}>{children}</View>
      )}
      {footer ? <Footer>{footer}</Footer> : null}
    </SafeAreaView>
  )
}

function Footer({ children }: PropsWithChildren) {
  const { colors, space } = useTheme()
  return (
    <SafeAreaView
      edges={['bottom']}
      style={{
        backgroundColor: colors.background,
        borderTopWidth: 1,
        borderTopColor: colors.hairline,
        paddingHorizontal: space.l,
        paddingTop: space.m,
        paddingBottom: space.m,
        gap: space.s,
      }}
    >
      {children}
    </SafeAreaView>
  )
}
