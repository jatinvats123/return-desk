import { ActivityIndicator, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { DeskHeader } from '@/components/desk-header'
import { Body, Notice, Screen } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { LoanCard } from '@/features/loan/loan-card'
import { ShowPassButton } from '@/features/pass/show-pass-button'
import { useBorrowerLoan } from '@/features/loan/use-loan'
import { formatError } from '@/utils/format-error'
import { useNow } from '@/utils/use-now'

/** The borrower's active loan: countdown, return point and deposit. */
export default function LoanScreen() {
  const { space } = useTheme()
  const wallet = useSeekerWallet()
  const loan = useBorrowerLoan(wallet.account?.address)
  const now = useNow()
  return (
    <Screen testID="loan-screen" header={<DeskHeader title="My loan" />}>
      {!wallet.account ? (
        <Notice tone="info" title="No wallet connected">
          Connect the wallet you borrowed with to see your loan.
        </Notice>
      ) : loan.isPending ? (
        <View testID="loan-loading" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator />
          <Body muted>Looking up your loan…</Body>
        </View>
      ) : loan.isError ? (
        <Notice tone="error" title="Could not read your loan">
          {formatError(loan.error)}
        </Notice>
      ) : loan.data ? (
        <View style={{ gap: space.m }}>
          <LoanCard record={loan.data} now={now} audience="borrower" />
          {loan.data.source === 'chain' ? <ShowPassButton loan={loan.data.loan} /> : null}
        </View>
      ) : (
        <View testID="loan-none">
          <Notice tone="info" title="No active loan">
            This wallet has no active loan.
          </Notice>
        </View>
      )}
    </Screen>
  )
}
