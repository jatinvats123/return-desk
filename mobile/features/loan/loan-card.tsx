import { View } from 'react-native'
import { Badge, Body, BodyStrong, Caption, Card, Code, Label, Notice } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { formatDuration, formatUtc } from '@/utils/use-now'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'
import { isOverdue, LoanRecord } from './loan'

/** One loan, with the countdown, return point and a practice label when it is fixture data. */
export function LoanCard({
  record,
  now,
  audience,
}: {
  record: LoanRecord
  now: number
  audience: 'borrower' | 'desk'
}) {
  const { space } = useTheme()
  const { loan, source, testAsset } = record
  const overdue = isOverdue(loan, now)
  const returnPoint = DESKS[loan.deskId]?.returnPoint ?? 'Ask desk staff'
  const units = `${formatUnits(loan.principalRaw, loan.decimals)} ${testAsset}`
  return (
    <Card>
      {source === 'fixture' ? (
        <View testID="loan-fixture-label">
          <Notice tone="warn" title="PRACTICE FIXTURE · not read from chain">
            Example loan for layout and training only. It proves nothing about real loan state.
          </Notice>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.s }}>
        <Code>{loan.assetId}</Code>
        <Badge tone={overdue ? 'negative' : loan.status === 'ACTIVE' ? 'accent' : 'neutral'}>
          {overdue
            ? 'Overdue · in review'
            : loan.status === 'ACTIVE'
              ? 'Active'
              : loan.status === 'RETURNED'
                ? 'Returned'
                : 'Offered'}
        </Badge>
      </View>
      <View testID="loan-countdown" style={{ gap: 2 }}>
        <Label muted>{overdue ? 'Was due' : 'Due back in'}</Label>
        {loan.dueAt ? (
          <>
            <BodyStrong style={tabular}>
              {overdue ? formatUtc(loan.dueAt) : formatDuration(Date.parse(loan.dueAt) - now)}
            </BodyStrong>
            {!overdue ? <Caption muted>{formatUtc(loan.dueAt)}</Caption> : null}
          </>
        ) : (
          <Body muted>Starts when the deposit is locked.</Body>
        )}
      </View>
      <View style={{ gap: 2 }}>
        <Label muted>Return to</Label>
        <BodyStrong>{returnPoint}</BodyStrong>
      </View>
      <View style={{ gap: 2 }}>
        <Label muted>Deposit</Label>
        <BodyStrong style={tabular}>{units}</BodyStrong>
      </View>
      {audience === 'desk' && loan.borrower ? (
        <Caption muted>
          Borrower {shortAddress(loan.borrower, 6)} · loan {loan.loanId}
        </Caption>
      ) : null}
      {overdue ? (
        <Caption muted>
          Overdue items go to staff review. The deposit stays refundable through a desk worker and never passes to an
          operator automatically.
        </Caption>
      ) : null}
    </Card>
  )
}
