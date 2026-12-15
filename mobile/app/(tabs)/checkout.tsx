import { DeskHeader } from '@/components/desk-header'
import { Screen } from '@/components/ui'
import { DeskCounter } from '@/features/desk/desk-counter'

/** Staff checkout: scan the unit, scan the borrower's signed request, approve fresh terms. */
export default function CheckoutScreen() {
  return (
    <Screen testID="checkout-screen" header={<DeskHeader title="Start checkout" />}>
      <DeskCounter intent="checkout" />
    </Screen>
  )
}
