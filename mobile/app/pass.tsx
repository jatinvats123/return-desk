import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { DeskHeader } from '@/components/desk-header'
import { Notice, Screen } from '@/components/ui'
import { PassView } from '@/features/pass/pass-view'
import { pilotEvidenceSource } from '@/features/receipt/evidence-source'
import { parseReceiptCode } from '@/features/receipt/receipt-code'

/** Return pass for one receipt code. The code is only a lookup hint: it is parsed strictly and checked live. */
export default function PassScreen() {
  const { code } = useLocalSearchParams<{ code?: string }>()
  const [source] = useState(() => pilotEvidenceSource())
  const parsed = parseReceiptCode(typeof code === 'string' ? code : '')
  return (
    <Screen testID="pass-screen" header={<DeskHeader title="Return pass" />}>
      {parsed.ok ? (
        <PassView receipt={parsed.value} source={source} />
      ) : (
        <Notice tone="error" title="Not a valid receipt">
          {parsed.message}
        </Notice>
      )}
    </Screen>
  )
}
