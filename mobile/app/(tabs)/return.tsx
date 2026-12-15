import { DeskHeader } from '@/components/desk-header'
import { Screen } from '@/components/ui'
import { DeskCounter } from '@/features/desk/desk-counter'

/** Desk worker flow: Scan unit → Inspect serial → Confirm return → Pending → Refunded / Already returned. */
export default function ReturnScreen() {
  return (
    <Screen testID="desk-screen" header={<DeskHeader title="Return an item" />}>
      <DeskCounter intent="return" />
    </Screen>
  )
}
