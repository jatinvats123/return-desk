import { router } from 'expo-router'
import { ChevronLeft, FlaskConical, Globe } from 'lucide-react-native'
import { View } from 'react-native'
import { Badge, PressableScale, Title } from '@/components/ui'
import { useTheme } from '@/constants/theme'

/** The network and practice status chips. The pilot contract requires both on every screen. */
export function PracticeStatus() {
  const { space } = useTheme()
  return (
    <View
      testID="practice-status"
      accessible
      accessibilityLabel="Solana devnet. Practice mode with valueless test tokens."
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}
    >
      <Badge tone="accent" icon={Globe}>
        Devnet
      </Badge>
      <Badge tone="practice" icon={FlaskConical}>
        Practice · test tokens
      </Badge>
    </View>
  )
}

/** Sub-screen header: back, title, and the practice status chips. */
export function DeskHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  const { colors, space } = useTheme()
  return (
    <View
      style={{
        paddingHorizontal: space.l,
        paddingTop: space.s,
        paddingBottom: space.m,
        gap: space.s,
        borderBottomWidth: 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <PressableScale
          testID="header-back"
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginLeft: -space.s }}
        >
          <ChevronLeft size={26} color={colors.text} />
        </PressableScale>
        <Title style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header">
          {title}
        </Title>
      </View>
      <PracticeStatus />
    </View>
  )
}
