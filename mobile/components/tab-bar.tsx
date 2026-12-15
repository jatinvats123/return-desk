import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { ConciergeBell, GraduationCap, ReceiptText, Settings, type LucideIcon } from 'lucide-react-native'
import { Text, View } from 'react-native'
import { PressableScale } from '@/components/ui'
import { useTheme } from '@/constants/theme'

export const TABS: readonly { name: string; label: string; icon: LucideIcon }[] = [
  { name: 'index', label: 'Desk', icon: ConciergeBell },
  { name: 'activity', label: 'Activity', icon: ReceiptText },
  { name: 'practice', label: 'Practice', icon: GraduationCap },
  { name: 'settings', label: 'Settings', icon: Settings },
]

/**
 * Four labelled destinations. Focused flows (checkout, return, the practice round trip) live in hidden tabs so their
 * state survives leaving them; the bar steps aside while one of them is on screen.
 */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors, space, type } = useTheme()
  const focused = state.routes[state.index]?.name
  if (!TABS.some((t) => t.name === focused)) return null
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        backgroundColor: colors.surface,
        borderTopWidth: 1,
        borderTopColor: colors.hairline,
        paddingBottom: insets.bottom,
        paddingHorizontal: space.xs,
      }}
    >
      {TABS.map((tab) => {
        const route = state.routes.find((r) => r.name === tab.name)
        if (!route) return null
        const selected = route.name === focused
        const Icon = tab.icon
        return (
          <PressableScale
            key={tab.name}
            testID={`tab-${tab.label.toLowerCase()}`}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
              if (!selected && !event.defaultPrevented) navigateToTab(route.key)
            }}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              minHeight: 64,
              paddingVertical: space.s,
            }}
          >
            <View
              collapsable={false}
              style={{
                width: 56,
                height: 30,
                // A real native view from the start: when a flattened (transparent) view gains its background on
                // selection, Android draws it without the rounded corners.
                borderRadius: 15,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? colors.selected : 'transparent',
              }}
            >
              <Icon size={22} color={selected ? colors.accent : colors.muted} strokeWidth={selected ? 2.2 : 1.8} />
            </View>
            <Text
              maxFontSizeMultiplier={1.2}
              numberOfLines={1}
              style={[
                type.label,
                { fontSize: 12, lineHeight: 16 },
                selected ? { fontFamily: 'Inter_600SemiBold', color: colors.accent } : { color: colors.muted },
              ]}
            >
              {tab.label}
            </Text>
          </PressableScale>
        )
      })}
    </View>
  )
}
