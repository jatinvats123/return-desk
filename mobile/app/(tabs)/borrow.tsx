import { ChevronUp, Scale } from 'lucide-react-native'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { DeskHeader } from '@/components/desk-header'
import { Button, Screen } from '@/components/ui'
import { BorrowReview } from '@/features/borrow/borrow-review'
import { CheckInPanel } from '@/features/checkin/checkin-panel'
import { ComparePanel } from '@/features/compare/compare-panel'
import { TermHours } from '@/constants/desk-config'
import { DeskCode, parseManualCode } from '@/features/intake/desk-code'
import { ItemIntake } from '@/features/intake/item-intake'
import { BorrowOfferArea } from '@/features/request/borrow-offer-area'
import { FlowScope } from '@/features/session/flow-sessions'

/** Optional entry from the comparison: `?asset=PB-07&term=24`. Only a known item and a supported term are taken. */
function initialFrom(params: { asset?: string; term?: string }) {
  const parsed = typeof params.asset === 'string' ? parseManualCode(params.asset) : null
  const term: TermHours | undefined = params.term === '4' ? 4 : params.term === '24' ? 24 : undefined
  return { item: parsed?.ok ? parsed.value : null, term }
}

/**
 * The borrower's checkout ("Scan checkout"): scan the unit's tag, review live terms, show the desk a signed request
 * QR, then review and lock the desk's offer. Opens straight on the tag scanner.
 */
export default function BorrowScreen() {
  const params = useLocalSearchParams<{ asset?: string; term?: string }>()
  const [initial] = useState(() => initialFrom(params))
  const [item, setItem] = useState<DeskCode | null>(initial.item)
  const [term, setTerm] = useState<TermHours>(initial.term ?? 4)
  const [compare, setCompare] = useState(false)
  return (
    <Screen testID="borrow-screen" header={<DeskHeader title="Scan checkout" />}>
      <FlowScope flow="borrow" item={item?.assetId ?? null}>
        {item ? (
          <BorrowReview
            item={item}
            term={term}
            onTermChange={setTerm}
            onRescan={() => {
              setItem(null)
              setCompare(false)
            }}
            renderAction={(quote, gate, refreshing, refresh) => (
              <>
                {/* Onchain offer and the signed borrowing request QR. The request is bound to the selected term. */}
                <BorrowOfferArea item={item} term={term} quote={quote} gate={gate} refreshing={refreshing} />
                {/* Market estimate for a new deposit, kept apart from the onchain offer and the signed check-in. */}
                <Button
                  testID="open-compare"
                  title={compare ? 'Hide 4 h vs 24 h comparison' : 'What would a new deposit cost?'}
                  variant="ghost"
                  icon={compare ? ChevronUp : Scale}
                  onPress={() => setCompare((c) => !c)}
                />
                {compare ? (
                  <ComparePanel
                    item={item}
                    selectedTerm={quote?.termHours}
                    onChooseTerm={(t) => {
                      // A fresh, independent quote for the chosen term. The comparison itself is never reused.
                      setTerm(t)
                      setCompare(false)
                    }}
                  />
                ) : null}
                <CheckInPanel quote={quote} gate={gate} onRefresh={refresh} />
              </>
            )}
          />
        ) : (
          <ItemIntake
            prompt="Point the camera at the tag on the power bank you want to borrow."
            onItem={setItem}
            demoCode="PB-07"
          />
        )}
      </FlowScope>
    </Screen>
  )
}
