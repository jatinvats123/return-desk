import { useState } from 'react'
import { View } from 'react-native'
import { useTheme } from '@/constants/theme'
import { DeskCode, parseManualCode } from '@/features/intake/desk-code'
import { ItemIntake } from '@/features/intake/item-intake'
import type { EvidenceSource } from '@/features/receipt/loan-evidence'
import type { ReceiptCode } from '@/features/receipt/receipt-code'
import { ReceiptStep } from './receipt-step'
import { VerdictView } from './verdict-view'

type Step =
  { kind: 'item' } | { kind: 'receipt'; item: DeskCode } | { kind: 'verdict'; item: DeskCode; receipt: ReceiptCode }

export const SAMPLE_ITEM = 'PB-07'

function sampleStep(): Step {
  const parsed = parseManualCode(SAMPLE_ITEM)
  return parsed.ok ? { kind: 'receipt', item: parsed.value } : { kind: 'item' }
}

/**
 * Check a return: identify the item (scan, type, or the PB-07 sample), choose the receipt, see both loans. Public and
 * read-only: no wallet, no role, nothing signed. Nothing from a receipt is ever handed to the staff return flow.
 */
export function CheckFlow({ source, start = 'scan' }: { source: EvidenceSource | null; start?: 'scan' | 'sample' }) {
  const { space } = useTheme()
  const [step, setStep] = useState<Step>(() => (start === 'sample' ? sampleStep() : { kind: 'item' }))

  return (
    <View testID="check-flow" style={{ gap: space.l }}>
      {step.kind === 'item' ? (
        <ItemIntake
          prompt="Point the camera at the QR tag on the item."
          demoCode={SAMPLE_ITEM}
          onItem={(item) => setStep({ kind: 'receipt', item })}
        />
      ) : step.kind === 'receipt' ? (
        <ReceiptStep
          item={step.item}
          onReceipt={(receipt) => setStep({ kind: 'verdict', item: step.item, receipt })}
          onChangeItem={() => setStep({ kind: 'item' })}
        />
      ) : (
        <VerdictView
          key={step.receipt.loanId}
          receipt={step.receipt}
          source={source}
          onAnother={() => setStep({ kind: 'receipt', item: step.item })}
          onStartOver={() => setStep({ kind: 'item' })}
          onTryReceipt={(receipt) => setStep({ kind: 'verdict', item: step.item, receipt })}
        />
      )}
    </View>
  )
}
