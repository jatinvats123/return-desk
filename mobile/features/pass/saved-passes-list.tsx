import { router } from 'expo-router'
import { QrCode } from 'lucide-react-native'
import { View } from 'react-native'
import { Button, Caption, Card, Label } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { idPrefix, parseReceiptCode } from '@/features/receipt/receipt-code'
import { useSavedPasses } from './use-saved-passes'

/** Home shortcut to passes the user chose to save. Hidden when there are none. Opening one always re-checks live. */
export function SavedPassesList() {
  const { space } = useTheme()
  const saved = useSavedPasses()
  const passes = saved.data?.passes ?? []
  if (!passes.length) return null
  return (
    <View testID="saved-passes">
      <Card>
        <Label muted>Saved on this phone</Label>
        <View style={{ gap: space.s }}>
          {passes.map((p) => {
            const parsed = parseReceiptCode(p.code)
            if (!parsed.ok) return null
            return (
              <Button
                key={p.code}
                testID={`saved-pass-${parsed.value.loanId.slice(0, 8)}`}
                title={`Return pass · ${parsed.value.assetId} · loan ${idPrefix(parsed.value.loanId, 4)}`}
                variant="secondary"
                size="md"
                icon={QrCode}
                onPress={() => router.push({ pathname: '/pass', params: { code: p.code } })}
              />
            )
          })}
        </View>
        <Caption muted>Public receipt codes only. Status is checked live each time you open one.</Caption>
      </Card>
    </View>
  )
}
