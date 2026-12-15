// Local QR for a return pass. Only a strictly valid receipt code is ever encoded: the exact text the receipt scanner
// accepts (`rd:receipt:v1:<desk>:<asset>:<64 hex>`), nothing else. No amount, status, signature, URL, key or personal
// data, and no remote QR service.
import encodeQR from 'qr'
import { parseReceiptCode } from '@/features/receipt/receipt-code'

/** Quiet zone in modules on every side (the QR specification's minimum is 4). */
export const QUIET_ZONE = 4

export type QrMatrix = boolean[][]

/**
 * Module matrix (true = dark) including the quiet zone. Throws for anything that is not a valid receipt code, so a
 * pass can never carry an item tag, a link or a malformed ID.
 */
export function receiptQrMatrix(code: string): QrMatrix {
  const parsed = parseReceiptCode(code)
  if (!parsed.ok || parsed.value.code !== code) throw new Error('Only a valid receipt code can be shown as a pass.')
  return encodeQR(code, 'raw', { ecc: 'medium', border: QUIET_ZONE })
}

/** One SVG path for every dark module, merged into horizontal runs so the native view stays small. */
export function qrPath(matrix: QrMatrix): string {
  let d = ''
  matrix.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) {
        x++
        continue
      }
      const start = x
      while (x < row.length && row[x]) x++
      d += `M${start} ${y}h${x - start}v1h${start - x}z`
    }
  })
  return d
}

/** The receipt code for a loan, built with the same grammar the scanner accepts. */
export function receiptCodeFor(loan: { deskId: string; assetId: string; loanId: string }): string | null {
  const parsed = parseReceiptCode(`rd:receipt:v1:${loan.deskId}:${loan.assetId}:${loan.loanId}`)
  return parsed.ok ? parsed.value.code : null
}
