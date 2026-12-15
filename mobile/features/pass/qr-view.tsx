import { useMemo } from 'react'
import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { qrPath, receiptQrMatrix } from './pass-qr'

/**
 * High-contrast QR (black on white in both themes, quiet zone included) drawn locally from the exact receipt code.
 * Screen readers get the code itself rather than a picture description.
 */
export function ReceiptQr({ code, size = 240 }: { code: string; size?: number }) {
  const matrix = useMemo(() => receiptQrMatrix(code), [code])
  const n = matrix.length
  // Whole dp per module keeps module edges on pixel boundaries (no anti-aliased seams between rows).
  const side = Math.max(1, Math.floor(size / n)) * n
  return (
    <View
      testID="pass-qr"
      accessible
      accessibilityRole="image"
      accessibilityLabel={`QR code of receipt ${code}`}
      style={{ width: side, height: side, alignSelf: 'center', backgroundColor: '#FFFFFF' }}
    >
      <Svg width={side} height={side} viewBox={`0 0 ${n} ${n}`}>
        <Rect x={0} y={0} width={n} height={n} fill="#FFFFFF" />
        <Path testID="pass-qr-path" d={qrPath(matrix)} fill="#000000" />
      </Svg>
    </View>
  )
}
