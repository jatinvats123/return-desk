import { router } from 'expo-router'
import { QrCode } from 'lucide-react-native'
import { Button } from '@/components/ui'
import { receiptCodeFor } from './pass-qr'

/**
 * Opens the return pass for one loan. Only the receipt code is passed on; the pass re-reads the loan live and decides
 * by itself whether it belongs to the connected wallet. Renders nothing for an ID that is not a valid receipt.
 */
export function ShowPassButton({
  loan,
  variant = 'secondary',
}: {
  loan: { deskId: string; assetId: string; loanId: string }
  variant?: 'secondary' | 'ghost'
}) {
  const code = receiptCodeFor(loan)
  if (!code) return null
  return (
    <Button
      testID="show-pass"
      title="Show return pass"
      variant={variant}
      size="md"
      icon={QrCode}
      onPress={() => router.push({ pathname: '/pass', params: { code } })}
    />
  )
}
