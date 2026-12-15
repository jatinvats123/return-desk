import encodeQR from 'qr'
import { useMemo } from 'react'
import { QrImage } from '@/features/pass/qr-view'
import { QrMatrix, QUIET_ZONE } from '@/features/pass/pass-qr'
import { parseBorrowRequest } from './borrow-request'

/**
 * Module matrix for a borrowing request. Only text that passes the strict request grammar is ever encoded, so this
 * QR can never carry an item tag, a return pass, a link or anything else.
 */
export function requestQrMatrix(code: string): QrMatrix {
  if (!parseBorrowRequest(code).ok) throw new Error('Only a valid borrowing request can be shown as a request QR.')
  return encodeQR(code, 'raw', { ecc: 'medium', border: QUIET_ZONE })
}

export function RequestQr({ code, size = 260 }: { code: string; size?: number }) {
  const matrix = useMemo(() => requestQrMatrix(code), [code])
  return <QrImage matrix={matrix} size={size} testID="request-qr" label="QR code of your signed borrowing request" />
}
