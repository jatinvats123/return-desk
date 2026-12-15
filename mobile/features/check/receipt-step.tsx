import { Keyboard, ReceiptText, ScanLine, X } from 'lucide-react-native'
import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { Body, BodyStrong, Button, Caption, Card, H2, Label, Notice } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { type as typeScale, useTheme } from '@/constants/theme'
import type { DeskCode } from '@/features/intake/desk-code'
import { QrScanner } from '@/features/intake/qr-scanner'
import { RECEIPT_EXAMPLES } from '@/features/receipt/pinned'
import {
  idPrefix,
  parseManualReceipt,
  parseReceiptCode,
  ReceiptCode,
  ReceiptCodeResult,
} from '@/features/receipt/receipt-code'

/**
 * "Which loan does this receipt belong to?" Scan a slip, paste its code or ID, or pick one of the two real example
 * slips. Every path goes through the same strict parser and then the same live verification.
 */
export function ReceiptStep({
  item,
  onReceipt,
  onChangeItem,
}: {
  item: DeskCode
  onReceipt: (receipt: ReceiptCode) => void
  onChangeItem: () => void
}) {
  const { colors, radius, space } = useTheme()
  const [scanning, setScanning] = useState(false)
  const [manual, setManual] = useState('')
  const [error, setError] = useState<string | null>(null)
  const examples = RECEIPT_EXAMPLES.filter(
    (e) => e.receipt.deskId === item.deskId && e.receipt.assetId === item.assetId,
  )

  function handle(result: ReceiptCodeResult) {
    if (result.ok) {
      setError(null)
      setScanning(false)
      onReceipt(result.value)
    } else {
      setError(result.message)
    }
  }

  return (
    <View testID="receipt-step" style={{ gap: space.l }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s }}>
          <View style={{ flex: 1 }}>
            <Label muted>Item</Label>
            <BodyStrong testID="check-item">{`${item.assetId} · ${DESKS[item.deskId]?.returnPoint ?? item.deskId}`}</BodyStrong>
          </View>
          <Button testID="change-item" title="Change" variant="ghost" size="sm" fill={false} onPress={onChangeItem} />
        </View>
      </Card>

      <View style={{ gap: space.s }}>
        <H2 accessibilityRole="header">Which loan does this receipt belong to?</H2>
        <Body muted>
          A receipt slip names one exact loan. Checking it is optional: nobody needs a receipt or a phone to return an
          item.
        </Body>
      </View>

      {examples.length ? (
        <Card>
          <Label muted>Try a real example</Label>
          {examples.map((example) => (
            <Button
              key={example.key}
              testID={`example-${example.key}`}
              title={`${example.title} · loan ${idPrefix(example.receipt.loanId)}`}
              variant="secondary"
              icon={ReceiptText}
              onPress={() => handle(parseReceiptCode(example.receipt.code, item))}
            />
          ))}
          <Caption muted>Real slips from this desk's devnet pilot, checked live exactly like a scanned one.</Caption>
        </Card>
      ) : null}

      <Card>
        <Label muted>Your receipt</Label>
        {error ? (
          <View testID="receipt-error">
            <Notice tone="error" title="Receipt not accepted">
              {error}
            </Notice>
          </View>
        ) : null}
        {scanning ? (
          <View style={{ gap: space.s }}>
            <QrScanner
              purpose="The camera is used only to read the receipt QR. Nothing is recorded."
              onScan={(text) => handle(parseReceiptCode(text, item))}
            />
            <Button
              testID="receipt-scan-stop"
              title="Stop scanning"
              variant="ghost"
              icon={X}
              onPress={() => setScanning(false)}
            />
          </View>
        ) : (
          <Button testID="receipt-scan" title="Scan receipt" icon={ScanLine} onPress={() => setScanning(true)} />
        )}
        <TextInput
          testID="receipt-manual"
          value={manual}
          onChangeText={setManual}
          placeholder="Paste the receipt code or 64-character loan ID"
          placeholderTextColor={colors.faint}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          maxLength={128}
          returnKeyType="go"
          accessibilityLabel="Receipt code or loan ID"
          onSubmitEditing={() => handle(parseManualReceipt(manual, item))}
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
          testID="receipt-manual-submit"
          title="Check this receipt"
          variant="secondary"
          icon={Keyboard}
          disabled={!manual.trim()}
          onPress={() => handle(parseManualReceipt(manual, item))}
        />
      </Card>
    </View>
  )
}
