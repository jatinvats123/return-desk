import { useMemo } from 'react'
import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { qrPath, QrMatrix, receiptQrMatrix } from './pass-qr'

/**
 * High-contrast QR (black on white in both themes, quiet zone included) drawn locally from a module matrix. Callers
 * build the matrix only from a code they have validated, so this view never chooses what is encoded.
 */
export function QrImage({
  matrix,
  label,
  size = 240,
  testID = 'pass-qr',
}: {
  matrix: QrMatrix
  label: string
  size?: number
  testID?: string
}) {
  const n = matrix.length
  // Whole dp per module keeps module edges on pixel boundaries (no anti-aliased seams between rows).
  const side = Math.max(1, Math.floor(size / n)) * n
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: side, height: side, alignSelf: 'center', backgroundColor: '#FFFFFF' }}
    >
      <Svg width={side} height={side} viewBox={`0 0 ${n} ${n}`}>
        <Rect x={0} y={0} width={n} height={n} fill="#FFFFFF" />
        <Path testID={`${testID}-path`} d={qrPath(matrix)} fill="#000000" />
      </Svg>
    </View>
  )
}

/** The exact receipt code as a QR. Screen readers get the code itself rather than a picture description. */
export function ReceiptQr({ code, size = 240 }: { code: string; size?: number }) {
  const matrix = useMemo(() => receiptQrMatrix(code), [code])
  return <QrImage matrix={matrix} size={size} label={`QR code of receipt ${code}`} />
}
