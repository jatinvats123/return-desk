import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { DeskHeader } from '@/components/desk-header'
import { Screen } from '@/components/ui'
import { CheckFlow } from '@/features/check/check-flow'
import { ReturnChallenge } from '@/features/check/return-challenge'
import { pilotEvidenceSource } from '@/features/receipt/evidence-source'
import { TrainingRound } from '@/features/training/training-round'

/** Public, read-only: check a receipt against the item's loans on devnet. No wallet needed. */
export default function CheckScreen() {
  const { start } = useLocalSearchParams<{ start?: string }>()
  const [source] = useState(() => pilotEvidenceSource())
  const challenge = start === 'challenge'
  const training = start === 'training'
  const title = training ? 'Training desk' : challenge ? 'Return challenge' : 'Check a return'
  return (
    <Screen testID="check-screen" header={<DeskHeader title={title} />}>
      {training ? (
        <TrainingRound />
      ) : challenge ? (
        <ReturnChallenge source={source} />
      ) : (
        <CheckFlow source={source} start={start === 'sample' ? 'sample' : 'scan'} />
      )}
    </Screen>
  )
}
