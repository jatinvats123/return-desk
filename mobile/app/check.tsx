import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { DeskHeader } from '@/components/desk-header'
import { Screen } from '@/components/ui'
import { CheckFlow } from '@/features/check/check-flow'
import { ReturnChallenge } from '@/features/check/return-challenge'
import { pilotEvidenceSource } from '@/features/receipt/evidence-source'

/** Public, read-only: check a receipt against the item's loans on devnet. No wallet needed. */
export default function CheckScreen() {
  const { start } = useLocalSearchParams<{ start?: string }>()
  const [source] = useState(() => pilotEvidenceSource())
  const challenge = start === 'challenge'
  const title = challenge ? 'Return challenge' : 'Check a return'
  return (
    <Screen testID="check-screen" header={<DeskHeader title={title} />}>
      {challenge ? (
        <ReturnChallenge source={source} />
      ) : (
        <CheckFlow source={source} start={start === 'sample' ? 'sample' : 'scan'} />
      )}
    </Screen>
  )
}
