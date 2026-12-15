import { router } from 'expo-router'
import { ArrowLeft } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { Caption, Display, PressableScale, Title } from '@/components/ui'
import { PracticeStatus } from '@/components/practice-status'
import { useTheme } from '@/constants/theme'

export { PracticeStatus } from '@/components/practice-status'

/** Leaves a flow or document: back through history, or to Desk when there is none. */
export function goBack() {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

/** Header for a pushed screen or a focused flow: back, title, network chip. */
export function DeskHeader({ title, onBack, subtitle }: { title: string; onBack?: () => void; subtitle?: string }) {
  const { colors, space } = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        minHeight: 56,
        paddingLeft: space.xs,
        paddingRight: space.xl,
        borderBottomWidth: 1,
        borderBottomColor: colors.hairline,
        backgroundColor: colors.background,
      }}
    >
      <PressableScale
        testID="header-back"
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={onBack ?? goBack}
        borderless
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        <ArrowLeft size={24} color={colors.text} strokeWidth={2} />
      </PressableScale>
      <View style={{ flex: 1 }}>
        <Title numberOfLines={1} accessibilityRole="header">
          {title}
        </Title>
        {subtitle ? (
          <Caption muted numberOfLines={1}>
            {subtitle}
          </Caption>
        ) : null}
      </View>
      <PracticeStatus compact />
    </View>
  )
}

/** Header for a tab's root screen: a large title with one trailing control. */
export function TabHeader({ title, trailing, below }: { title: string; trailing?: ReactNode; below?: ReactNode }) {
  const { space } = useTheme()
  return (
    <View style={{ paddingHorizontal: space.xl, paddingTop: space.l, paddingBottom: space.s, gap: space.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m }}>
        <Display style={{ flexShrink: 1 }} numberOfLines={1}>
          {title}
        </Display>
        {trailing}
      </View>
      {below}
    </View>
  )
}
