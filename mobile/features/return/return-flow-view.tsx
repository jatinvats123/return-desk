import { CheckCircle2, PackageCheck, RefreshCw, RotateCcw, ScanSearch } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { Reveal } from '@/components/reveal'
import { SignSummary } from '@/components/sign-summary'
import { Amount, Body, Button, Caption, H2, Notice, Section } from '@/components/ui'
import { tabular, useTheme } from '@/constants/theme'
import { formatUtc } from '@/utils/use-now'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'
import { StaffState } from './use-return-program'
import { ReturnStep } from './use-return-flow'

const STEPS = ['Inspect', 'Confirm', 'Pending', 'Refunded'] as const

function stepIndex(step: ReturnStep) {
  switch (step.kind) {
    case 'inspect':
      return 0
    case 'confirm':
    case 'submitting':
      return 1
    case 'pending':
    case 'checking':
    case 'error':
      return 2
    case 'refunded':
    case 'already-returned':
      return 3
  }
}

function staffMessage(staff: StaffState): string | null {
  switch (staff.kind) {
    case 'verified':
      return null
    case 'no-program':
      return 'Return signing is not connected in this build. Nothing can be settled from this phone yet.'
    case 'no-wallet':
      return 'Connect the desk worker wallet (Desk or Settings) to confirm returns.'
    case 'checking':
      return 'Checking desk staff authorisation…'
    case 'unverified':
      return 'This wallet is not an authorised worker for this desk. Only a verified desk worker can confirm a return.'
    case 'error':
      return staff.message
  }
}

/** The worker's view of one return. Refund units and destination are always visible before anything is signed. */
export function ReturnFlowView({
  step,
  staff,
  onInspected,
  onConfirm,
  onCheck,
  onRetry,
  onDone,
}: {
  step: ReturnStep
  staff: StaffState
  onInspected: () => void
  onConfirm: () => void
  onCheck: () => void
  onRetry: () => void
  onDone: () => void
}) {
  const { space } = useTheme()
  const { loan, testAsset, source } = step.record
  const units = `${formatUnits(loan.principalRaw, loan.decimals)} ${testAsset}`
  const current = stepIndex(step)

  return (
    <View style={{ gap: space.l }}>
      <Steps current={current} />

      {source === 'fixture' ? (
        <View testID="return-fixture-label">
          <Notice tone="warn" title="PRACTICE FIXTURE">
            This loan is example data, not read from chain. Nothing here moves funds.
          </Notice>
        </View>
      ) : null}

      <Section title="Refund">
        <View style={{ paddingHorizontal: space.l, paddingVertical: space.m, gap: space.xs }}>
          <Amount testID="refund-units">{units}</Amount>
          <Caption
            testID="refund-destination"
            muted
            selectable
            accessibilityLabel={`To original borrower ${loan.borrower ?? 'unknown'}`}
          >
            To the original borrower {loan.borrower ? shortAddress(loan.borrower, 6) : '(unknown)'} · loan {loan.loanId}
          </Caption>
          <Caption muted>Credited without a second borrower signature. Never to any other wallet.</Caption>
        </View>
      </Section>

      {step.kind === 'inspect' ? <Inspect assetId={loan.assetId} onInspected={onInspected} /> : null}

      {step.kind === 'confirm' || step.kind === 'submitting' ? (
        <View style={{ gap: space.m }}>
          {step.kind === 'confirm' && step.notice ? (
            <View testID="return-notice">
              <Notice tone="info">{step.notice}</Notice>
            </View>
          ) : null}
          {staffMessage(staff) ? (
            <View testID="staff-blocked">
              <Notice tone={staff.kind === 'unverified' || staff.kind === 'error' ? 'error' : 'info'}>
                {staffMessage(staff)!}
              </Notice>
            </View>
          ) : null}
          <SignSummary
            action="Confirm return and refund"
            amount={formatUnits(loan.principalRaw, loan.decimals)}
            token={`${testAsset} · to ${loan.borrower ? shortAddress(loan.borrower, 6) : 'the original borrower'}`}
          />
          <Button
            testID="confirm-return"
            title="Confirm return and refund"
            icon={PackageCheck}
            fill
            loading={step.kind === 'submitting'}
            disabled={staff.kind !== 'verified' || step.kind === 'submitting'}
            onPress={onConfirm}
          />
          <Caption muted>
            Your wallet shows the transaction before you sign. Only sign if it matches the refund above.
          </Caption>
        </View>
      ) : null}

      {step.kind === 'pending' || step.kind === 'checking' ? (
        <View testID="return-pending" style={{ gap: space.s }}>
          <Notice tone="warn" title="Pending · not confirmed">
            {step.kind === 'pending' && step.notice ? step.notice : 'Reading the loan state…'}
          </Notice>
          {step.signature ? (
            <Caption muted selectable>
              Submitted {shortAddress(step.signature, 8)}. A signature alone is not proof of a refund.
            </Caption>
          ) : null}
          <Button
            testID="check-status"
            title="Check status"
            variant="secondary"
            icon={RefreshCw}
            fill
            loading={step.kind === 'checking'}
            onPress={onCheck}
          />
          {step.kind === 'pending' && step.retryAttempt ? (
            <Button
              testID="retry-return"
              title="Try the return again"
              variant="ghost"
              icon={RotateCcw}
              onPress={onRetry}
            />
          ) : null}
          <Caption muted>Kept on this phone until settled, even after a restart.</Caption>
        </View>
      ) : null}

      {step.kind === 'refunded' ? (
        <Reveal testID="return-refunded" style={{ gap: space.s }}>
          <Notice tone="success" title="Refunded">
            {`Returned ${formatUtc(step.returnedAt)}. ${units} went back to the original borrower.${step.detail ? ` ${step.detail}` : ''}`}
          </Notice>
          <Button title="Next return" icon={ScanSearch} fill onPress={onDone} />
        </Reveal>
      ) : null}

      {step.kind === 'already-returned' ? (
        <View testID="return-already" style={{ gap: space.s }}>
          <Notice tone="info" title="Already returned">
            {`This loan was already settled${step.returnedAt ? ` at ${formatUtc(step.returnedAt)}` : ''}. Nothing further happened.`}
          </Notice>
          <Button title="Next return" variant="secondary" icon={ScanSearch} fill onPress={onDone} />
        </View>
      ) : null}

      {step.kind === 'error' ? (
        <View testID="return-error" style={{ gap: space.s }}>
          <Notice tone="error" title="Stop">
            {step.message}
          </Notice>
          <Button title="Scan again" variant="secondary" icon={ScanSearch} fill onPress={onDone} />
        </View>
      ) : null}
    </View>
  )
}

function Inspect({ assetId, onInspected }: { assetId: string; onInspected: () => void }) {
  const { colors, radius, space } = useTheme()
  const [serial, setSerial] = useState(false)
  const [intact, setIntact] = useState(false)
  const check = (label: string, value: boolean, set: (v: boolean) => void, testID: string) => (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => set(!value)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
        minHeight: 52,
        padding: space.m,
        borderRadius: radius.m,
        borderWidth: 1,
        borderColor: value ? colors.accent : colors.control,
        backgroundColor: value ? colors.selected : colors.surface,
      }}
    >
      <CheckCircle2 size={24} color={value ? colors.accent : colors.muted} strokeWidth={2} />
      <Body style={{ flex: 1 }}>{label}</Body>
    </Pressable>
  )
  return (
    <View style={{ gap: space.m }}>
      <H2>Inspect the unit</H2>
      {check(`The serial on the unit reads ${assetId}`, serial, setSerial, 'inspect-serial')}
      {check('It is the original unit, handed back at this desk', intact, setIntact, 'inspect-original')}
      <Button testID="inspect-done" title="Continue" fill disabled={!serial || !intact} onPress={onInspected} />
    </View>
  )
}

function Steps({ current }: { current: number }) {
  const { colors, space } = useTheme()
  return (
    <View accessible accessibilityLabel={`Step ${current + 1} of 4: ${STEPS[current]}`} style={{ gap: space.s }}>
      <View style={{ flexDirection: 'row', gap: space.xs }}>
        {STEPS.map((label, i) => (
          <View
            key={label}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              backgroundColor: i <= current ? colors.accent : colors.hairline,
            }}
          />
        ))}
      </View>
      <Caption muted style={tabular}>{`Step ${current + 1} of 4 · ${STEPS[current]}`}</Caption>
    </View>
  )
}
