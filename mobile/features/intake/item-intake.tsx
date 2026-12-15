import { Keyboard, Tag } from 'lucide-react-native'
import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { Body, Button, Card, Label, Notice } from '@/components/ui'
import { type as typeScale, useTheme } from '@/constants/theme'
import { DeskCode, DeskCodeResult, parseDeskCode, parseManualCode } from './desk-code'
import { QrScanner } from './qr-scanner'

/**
 * Identify a desk item by QR scan or manual code. Only a valid, allowlisted `rd:v1` tag reaches `onItem`; anything
 * else is explained and dropped. The tag is an identifier only: the loan and serial are verified afterwards.
 */
export function ItemIntake({
  onItem,
  prompt,
  demoCode,
}: {
  onItem: (item: DeskCode) => void
  prompt: string
  /** A one-tap shortcut for a known demo tag (still parsed and allowlisted like any typed code). */
  demoCode?: string
}) {
  const { colors, radius, space } = useTheme()
  const [manual, setManual] = useState('')
  const [error, setError] = useState<string | null>(null)

  function handle(result: DeskCodeResult) {
    if (result.ok) {
      setError(null)
      onItem(result.value)
    } else {
      setError(result.message)
    }
  }

  return (
    <View style={{ gap: space.l }}>
      <Card>
        <Label muted>Scan the QR tag</Label>
        <Body muted>{prompt}</Body>
        <QrScanner onScan={(text) => handle(parseDeskCode(text))} />
      </Card>

      {error ? (
        <View testID="intake-error">
          <Notice tone="error" title="Tag not accepted">
            {error}
          </Notice>
        </View>
      ) : null}

      <Card>
        <Label muted>Or type the code</Label>
        <TextInput
          testID="manual-code"
          value={manual}
          onChangeText={setManual}
          placeholder="PB-07 or rd:v1:desk1:PB-07"
          placeholderTextColor={colors.faint}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          maxLength={64}
          returnKeyType="go"
          accessibilityLabel="Tag code"
          onSubmitEditing={() => handle(parseManualCode(manual))}
          style={{
            ...typeScale.body,
            minHeight: 52,
            paddingHorizontal: space.m,
            borderRadius: radius.m,
            borderWidth: 1.5,
            borderColor: colors.hairline,
            color: colors.text,
            backgroundColor: colors.background,
          }}
        />
        <Button
          testID="manual-submit"
          title="Use this code"
          variant="secondary"
          icon={Keyboard}
          fill
          disabled={!manual.trim()}
          onPress={() => handle(parseManualCode(manual))}
        />
        {demoCode ? (
          <Button
            testID="demo-code"
            title={`No camera? Use demo tag ${demoCode}`}
            variant="ghost"
            icon={Tag}
            onPress={() => handle(parseManualCode(demoCode))}
          />
        ) : null}
      </Card>
    </View>
  )
}
