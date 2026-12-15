import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { DeskHeader } from '@/components/desk-header'
import { Screen } from '@/components/ui'
import { CheckFlow } from '@/features/check/check-flow'
import { pilotEvidenceSource } from '@/features/receipt/evidence-source'

/** Public, read-only: check a receipt against the item's loans on devnet. No wallet needed. */
export default function CheckScreen() {
  const { start } = useLocalSearchParams<{ start?: string }>()
  const [source] = useState(() => pilotEvidenceSource())
  return (
    <Screen testID="check-screen" header={<DeskHeader title="Check a return" />}>
      <CheckFlow source={source} start={start === 'sample' ? 'sample' : 'scan'} />
    </Screen>
  )
}
