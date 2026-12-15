import { useState } from 'react'
import { DeskHeader } from '@/components/desk-header'
import { Screen } from '@/components/ui'
import { RECORDED_RETURN, receiptSource } from '@/features/receipt/receipt'
import { ReceiptView } from '@/features/receipt/receipt-view'
import { ShowPassButton } from '@/features/pass/show-pass-button'

/** Public, read-only receipt of a real devnet return. No wallet needed. */
export default function ReceiptScreen() {
  const [source] = useState(() => receiptSource())
  return (
    <Screen
      testID="receipt-screen"
      header={<DeskHeader title="Verify PB-07 refund" subtitle="Published record · read-only" />}
    >
      <ReceiptView record={RECORDED_RETURN} source={source} />
      {RECORDED_RETURN ? <ShowPassButton loan={RECORDED_RETURN.loan} /> : null}
    </Screen>
  )
}
