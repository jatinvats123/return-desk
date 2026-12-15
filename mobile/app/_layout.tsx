import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { useTheme } from '@/constants/theme'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

/** Tabs at the root; documents (receipts, passes) and read-only tools push above them with their own Back. */
export default function RootLayout() {
  const { colors } = useTheme()
  // Fonts are embedded natively by the expo-font plugin; this also covers dev builds that load them at runtime.
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  const ready = loaded || !!error
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined)
  }, [ready])
  if (!ready) return null

  return (
    <AppProviders>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" />
      </Stack>
      <StatusBar style="dark" />
    </AppProviders>
  )
}
