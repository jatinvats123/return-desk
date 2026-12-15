import { router } from 'expo-router'
import { FlaskConical, ListChecks } from 'lucide-react-native'
import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Body, Button, Caption, Notice } from '@/components/ui'
import { UnitHeader } from '@/components/unit-header'
import { DEFAULT_DESK_ID } from '@/constants/desk-config'
import { useTheme } from '@/constants/theme'
import { useChain } from '@/features/chain/use-chain'
import { DeskCode } from '@/features/intake/desk-code'
import { ItemIntake } from '@/features/intake/item-intake'
import { LoanCard } from '@/features/loan/loan-card'
import { LoanRecord } from '@/features/loan/loan'
import { useActiveLoan } from '@/features/loan/use-loan'
import { OfferBuilder } from '@/features/offer/offer-builder'
import { PendingReturnsList, pendingReturnsKey } from '@/features/return/pending-returns-list'
import { ReturnFlowView } from '@/features/return/return-flow-view'
import { ReturnStep, useReturnFlow } from '@/features/return/use-return-flow'
import { useReturnProgram, useStaffState } from '@/features/return/use-return-program'
import { FlowScope, type FlowId, useReportStage } from '@/features/session/flow-sessions'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUtc, useNow } from '@/utils/use-now'

export type CounterIntent = 'checkout' | 'return'

const PROMPT: Record<CounterIntent, string> = {
  checkout: 'Scan the tag on the power bank you are lending.',
  return: 'Scan the tag on the returned power bank, or a unit to lend.',
}

/**
 * The staff side of the counter for one scanned unit. Whatever the intent, the unit's real loan decides what happens:
 * no loan → prepare an offer for a borrower; an active loan → inspect, confirm and refund; an open offer → wait for the
 * borrower. Checkout opens straight on the tag scanner; Return also lists unconfirmed returns and the prepared loan.
 */
export function DeskCounter({ intent }: { intent: CounterIntent }) {
  const { space } = useTheme()
  const [item, setItem] = useState<(DeskCode & { loanId?: string }) | null>(null)
  const flow: FlowId = intent
  return (
    <FlowScope flow={flow} item={item?.assetId ?? null}>
      {item ? (
        <DeskIntake
          key={item.code + (item.loanId ?? '')}
          item={item}
          loanId={item.loanId}
          onDone={() => setItem(null)}
        />
      ) : (
        <View style={{ gap: space.xl }}>
          <StaffOnlyNotice />
          {intent === 'return' ? <PendingReturnsList /> : null}
          <ItemIntake prompt={PROMPT[intent]} onItem={setItem} />
          {intent === 'return' ? (
            <>
              <PreparedLoanAction onLoad={setItem} />
              <Button
                testID="open-operator"
                title="Issued and unresolved loans"
                variant="ghost"
                icon={ListChecks}
                onPress={() => router.push('/operator')}
              />
            </>
          ) : null}
        </View>
      )}
    </FlowScope>
  )
}

/**
 * Operator-only: opens the isolated devnet trial loan seeded by P4 (from the validated manifest) in the return flow,
 * so a one-phone trial can exercise a worker return. Visible only to the verified desk worker.
 */
function PreparedLoanAction({ onLoad }: { onLoad: (item: DeskCode & { loanId: string }) => void }) {
  const gateway = useChain()
  const prepared = gateway?.setup.preparedLoan ?? null
  const staff = useStaffState(gateway?.config.deskId ?? '')
  if (!gateway || !prepared || staff.kind !== 'verified') return null
  const deskId = gateway.config.deskId
  return (
    <View testID="prepared-loan" style={{ gap: 4 }}>
      <Button
        testID="open-prepared-loan"
        title="Open prepared trial loan"
        variant="secondary"
        icon={FlaskConical}
        onPress={() =>
          onLoad({
            code: `rd:v1:${deskId}:${prepared.assetId}`,
            deskId,
            assetId: prepared.assetId,
            loanId: prepared.loanId,
          })
        }
      />
      <Caption
        muted
      >{`Devnet trial loan ${shortAddress(prepared.loanId, 6)} on ${prepared.assetId}. Practice tokens only.`}</Caption>
    </View>
  )
}

function DeskIntake({ item, loanId, onDone }: { item: DeskCode; loanId?: string; onDone: () => void }) {
  const { colors, space } = useTheme()
  const chain = useChain()
  const program = useReturnProgram()
  const staff = useStaffState(item.deskId)
  const active = useActiveLoan(loanId ? null : item)
  const byId = useQuery({
    queryKey: ['loan', 'id', item.deskId, item.assetId, loanId],
    queryFn: () => program!.getLoan({ assetId: item.assetId, loanId: loanId! }),
    enabled: !!loanId && !!program,
    retry: false,
  })
  const loan = loanId ? byId : active
  // The loan read at scan time is pinned for this return: later refetches (after settlement the item has no active
  // loan) must not unmount the flow and hide its outcome.
  const [pinned, setPinned] = useState<LoanRecord | null>(null)
  if (!pinned && loan.data) setPinned(loan.data)
  useReportStage(
    pinned?.loan.status === 'OFFERED'
      ? 'Offer sent · the borrower locks the deposit next'
      : loan.isPending && !pinned
        ? 'Reading the unit’s loan'
        : null,
  )
  return (
    <View style={{ gap: space.xl }}>
      <UnitHeader assetId={item.assetId} deskId={item.deskId} onRescan={onDone} />
      {pinned && pinned.loan.status === 'OFFERED' ? (
        <View testID="loan-offered">
          <Notice tone="info" title="Offered, not yet funded">
            {`Waiting for ${shortAddress(pinned.loan.borrower ?? '', 6)} to lock the deposit. Nothing to return yet.`}
          </Notice>
        </View>
      ) : pinned && pinned.loan.status === 'RETURNED' && loanId ? (
        <View testID="loan-returned">
          <Notice tone="success" title="Already returned">
            {`This loan was returned ${formatUtc(pinned.loan.returnedAt ?? '')}. Nothing more is needed.`}
          </Notice>
        </View>
      ) : pinned ? (
        <WorkerReturn record={pinned} onDone={onDone} />
      ) : loan.isPending ? (
        <View testID="loan-loading" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator color={colors.accent} />
          <Body muted>Looking up the active loan…</Body>
        </View>
      ) : loan.isError ? (
        <View testID="loan-error">
          <Notice tone="error" title="Could not read the loan">
            {`${formatError(loan.error)} Do not hand back a deposit until the loan can be read.`}
          </Notice>
        </View>
      ) : (
        <View style={{ gap: space.xl }}>
          <View testID="loan-none">
            <Notice tone="info" title={loanId ? 'Trial loan not found' : 'No active loan'}>
              {loanId
                ? 'The prepared trial loan could not be read on devnet.'
                : `${item.assetId} has no active loan, so there is nothing to refund. If it was just returned, nothing more is needed.`}
            </Notice>
          </View>
          {loanId || !chain ? null : <OfferBuilder item={item} staff={staff} />}
        </View>
      )}
      <Caption muted>
        The QR tag only identifies the unit. The loan comes from the program, the serial from the unit itself.
      </Caption>
    </View>
  )
}

const RETURN_STAGE: Record<ReturnStep['kind'], string> = {
  inspect: 'Inspect the unit',
  confirm: 'Confirm the refund in your wallet',
  submitting: 'Waiting for your wallet',
  pending: 'Refund sent · check its status',
  checking: 'Checking the refund on Solana',
  refunded: 'Refunded',
  'already-returned': 'Already returned',
  error: 'Stopped · ask an operator',
}

function WorkerReturn({ record, onDone }: { record: LoanRecord; onDone: () => void }) {
  const program = useReturnProgram()
  const staff = useStaffState(record.loan.deskId)
  const queryClient = useQueryClient()
  const flow = useReturnFlow(record, program, staff.kind === 'verified' ? staff.worker : null)
  const now = useNow()
  useReportStage(RETURN_STAGE[flow.step.kind])
  return (
    <>
      <LoanCard record={flow.step.record} now={now} audience="desk" />
      <ReturnFlowView
        step={flow.step}
        staff={staff}
        onInspected={flow.inspected}
        onConfirm={() =>
          void flow.confirm().finally(() => queryClient.invalidateQueries({ queryKey: pendingReturnsKey }))
        }
        onCheck={() => void flow.check().finally(() => queryClient.invalidateQueries({ queryKey: pendingReturnsKey }))}
        onRetry={() => void flow.retry().finally(() => queryClient.invalidateQueries({ queryKey: pendingReturnsKey }))}
        onDone={onDone}
      />
    </>
  )
}

/** Tells visitors up front that this screen acts only for the configured desk worker. */
export function StaffOnlyNotice() {
  const staff = useStaffState(DEFAULT_DESK_ID)
  if (staff.kind === 'verified') return null
  return (
    <View testID="staff-only">
      <Notice tone="info" title="Desk staff only">
        {staff.kind === 'checking'
          ? 'Checking whether this wallet is the desk worker…'
          : 'Only the configured desk worker wallet can return items, refund deposits or prepare offers. You can look around; nothing here acts for other wallets.'}
      </Notice>
    </View>
  )
}
