import { ScanLine } from 'lucide-react-native'
import { View } from 'react-native'
import { Button, Caption, Code, Label } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { useTheme } from '@/constants/theme'

/** The unit a flow is about, with a way to scan a different one. Sits at the top of every flow step. */
export function UnitHeader({
  assetId,
  deskId,
  label = 'Unit',
  detail,
  onRescan,
}: {
  assetId: string
  deskId: string
  label?: string
  detail?: string
  onRescan: () => void
}) {
  const { colors, space } = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: space.s,
        paddingBottom: space.m,
        borderBottomWidth: 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <View style={{ gap: 2, flexShrink: 1 }}>
        <Label muted>{label}</Label>
        <Code testID="item-asset">{assetId}</Code>
        <Caption muted>{detail ?? DESKS[deskId]?.returnPoint ?? `Desk ${deskId}`}</Caption>
      </View>
      <Button
        testID="rescan"
        title="Scan another"
        variant="secondary"
        size="sm"
        fill={false}
        icon={ScanLine}
        onPress={onRescan}
      />
    </View>
  )
}
