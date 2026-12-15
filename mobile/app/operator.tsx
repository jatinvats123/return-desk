import { useQuery } from '@tanstack/react-query'
import { ActivityIndicator, View } from 'react-native'
import { DeskHeader } from '@/components/desk-header'
import { Body, Caption, Label, Notice, Screen } from '@/components/ui'
import { DEFAULT_DESK_ID } from '@/constants/desk-config'
import { useTheme } from '@/constants/theme'
import { sortForOperator } from '@/features/loan/loan'
import { LoanCard } from '@/features/loan/loan-card'
import { useLoanReader } from '@/features/loan/use-loan'
import { PendingReturnsList } from '@/features/return/pending-returns-list'
import { formatError } from '@/utils/format-error'
import { useNow } from '@/utils/use-now'

/** Operator list: every loan issued at this desk, with unresolved ones on top. */
export default function OperatorScreen() {
  const { space } = useTheme()
  const reader = useLoanReader()
  const now = useNow()
  const loans = useQuery({
    queryKey: ['loan', 'desk', DEFAULT_DESK_ID],
    queryFn: () => reader.listDeskLoans(DEFAULT_DESK_ID),
    retry: false,
  })
  const records = loans.data ? sortForOperator(loans.data, now) : []
  const unresolved = records.filter((r) => r.loan.status === 'ACTIVE')
  const settled = records.filter((r) => r.loan.status !== 'ACTIVE')

  return (
    <Screen testID="operator-screen" header={<DeskHeader title="Issued loans" />}>
      <PendingReturnsList />
      {loans.isPending ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator />
          <Body muted>Loading loans…</Body>
        </View>
      ) : loans.isError ? (
        <Notice tone="error" title="Could not load loans">
          {formatError(loans.error)}
        </Notice>
      ) : (
        <>
          <View style={{ gap: space.s }}>
            <Label muted testID="operator-unresolved-count">{`Unresolved · ${unresolved.length}`}</Label>
            {unresolved.length ? (
              unresolved.map((r) => <LoanCard key={r.loan.loanId} record={r} now={now} audience="desk" />)
            ) : (
              <Caption muted>No unresolved loans.</Caption>
            )}
          </View>
          <View style={{ gap: space.s }}>
            <Label muted testID="operator-issued-count">{`Issued · ${records.length}`}</Label>
            {settled.map((r) => (
              <LoanCard key={r.loan.loanId} record={r} now={now} audience="desk" />
            ))}
          </View>
          <Caption muted>
            Overdue loans are in staff review. Deposits stay refundable through a desk worker and never pass to an
            operator automatically. A worker who refuses to confirm a return remains a risk in this test version.
          </Caption>
        </>
      )}
    </Screen>
  )
}
