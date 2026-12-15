import { Tabs } from 'expo-router/js-tabs'
import { TabBar } from '@/components/tab-bar'
import { useTheme } from '@/constants/theme'

/**
 * Desk, Activity, Practice and Settings, plus the focused flows as hidden tabs. A hidden tab stays mounted after it
 * loses focus, so a checkout or return in progress keeps its exact state when the user switches tabs, comes back from
 * the wallet app or presses Back; Desk offers to resume it. Back walks the tab history, then leaves the app from Desk.
 *
 * The flows are hidden only by `TabBar`, which draws the four destinations. Do not add `href: null`: this expo-router
 * turns it into `hidden: true`, which redirects any navigation to that route, so the flows could never open.
 */
export default function TabsLayout() {
  const { colors } = useTheme()
  return (
    <Tabs
      backBehavior="history"
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
    >
      <Tabs.Screen name="index" options={{ title: 'Desk' }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      <Tabs.Screen name="practice" options={{ title: 'Practice' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      <Tabs.Screen name="checkout" options={{ title: 'Checkout' }} />
      <Tabs.Screen name="borrow" options={{ title: 'Scan checkout' }} />
      <Tabs.Screen name="return" options={{ title: 'Return' }} />
      <Tabs.Screen name="round" options={{ title: 'Practice round trip' }} />
    </Tabs>
  )
}
