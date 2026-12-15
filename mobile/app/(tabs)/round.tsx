import { DeskHeader } from '@/components/desk-header'
import { Screen } from '@/components/ui'
import { TrainingRound } from '@/features/training/training-round'

/** The personal devnet round trip, kept mounted so a deposit in flight survives leaving and coming back. */
export default function RoundScreen() {
  return (
    <Screen testID="round-screen" header={<DeskHeader title="Practice round trip" />}>
      <TrainingRound />
    </Screen>
  )
}
