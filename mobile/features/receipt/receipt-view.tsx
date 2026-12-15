import { useQuery } from '@tanstack/react-query'
import { CircleCheck, CircleX, ExternalLink, RefreshCw } from 'lucide-react-native'
import { ActivityIndicator, Linking, Pressable, View } from 'react-native'
import { Body, BodyStrong, Button, Caption, Card, Label, Notice } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'
import { formatUtc } from '@/utils/use-now'
import { checkReceipt, explorerAddress, explorerTx, RecordedReturn, ReceiptSource } from './receipt'

/**
 * Read-only proof of a real devnet return. Anyone can open it: no wallet, role or tokens needed. The recorded facts
 * are shown as recorded. Verification requires the historical loan and transaction to agree.
 */
export function ReceiptView({ record, source }: { record: RecordedReturn | null; source: ReceiptSource | null }) {
  const { space, colors } = useTheme()
  const checks = useQuery({
    queryKey: ['receipt', record?.signature],
    queryFn: () => checkReceipt(record!, source!),
    enabled: !!record && !!source,
    retry: false,
    gcTime: 0,
  })

  if (!record) {
    return (
      <View testID="receipt-missing">
        <Notice tone="warn" title="No recorded return">
          This build has no recorded devnet return to show.
        </Notice>
      </View>
    )
  }

  const { loan } = record
  const verified = !checks.isError && checks.data?.some((c) => c.id === 'loan' && c.ok) &&
    checks.data.some((c) => c.id === 'transaction' && c.ok)
  const current = checks.data?.find((c) => c.id === 'settled')
  const units = `${formatUnits(loan.principalRaw, loan.decimals)} DEMO_SKR`

  return (
    <View style={{ gap: space.l }}>
      {checks.isFetching && source ? (
        <View testID="receipt-checking" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator />
          <Body muted>Re-checking on Solana devnet…</Body>
        </View>
      ) : verified ? (
        <View testID="receipt-verified">
          <Notice tone="success" title="Finalized refund verified">
            {`${units} went back to the original borrower when ${loan.assetId} was returned.`}
          </Notice>
          {current && !current.ok ? <Notice tone="warn" title="Current unit or vault needs review">{current.detail}</Notice> : null}
        </View>
      ) : (
        <View testID="receipt-unverified" style={{ gap: space.s }}>
          <Notice
            tone={checks.data ? 'error' : 'warn'}
            title={checks.data ? 'Does not match chain' : 'Not verified right now'}
          >
            {checks.isError
              ? `Could not reach devnet: ${formatError(checks.error)} Showing the recorded receipt only.`
              : checks.data
                ? 'The finalized loan and transaction checks did not establish the recorded refund.'
                : 'Devnet is not configured in this build. Showing the recorded receipt only.'}
          </Notice>
          {source ? (
            <Button
              testID="receipt-retry"
              title="Check again"
              variant="secondary"
              icon={RefreshCw}
              onPress={() => void checks.refetch()}
            />
          ) : null}
        </View>
      )}

      <Card>
        <Label muted>Recorded return</Label>
        <Fact label="Item" value={`${loan.assetId} · ${DESKS[loan.deskId]?.returnPoint ?? loan.deskId}`} />
        <Fact label="Deposit refunded" value={`${units} (practice tokens)`} />
        <Fact label="Original borrower" value={shortAddress(loan.borrower ?? '', 6)} />
        <Fact label="Returned by desk worker" value={shortAddress(loan.worker ?? '', 6)} />
        <Fact label="Borrowed" value={formatUtc(loan.fundedAt!)} />
        <Fact label="Returned" value={formatUtc(loan.returnedAt!)} />
      </Card>

      {checks.data ? (
        <Card>
          <Label muted>Live checks</Label>
          {checks.data.map((c) => (
            <View
              key={c.id}
              testID={`receipt-check-${c.id}`}
              style={{ flexDirection: 'row', gap: space.s, paddingVertical: 4 }}
            >
              {c.ok ? <CircleCheck size={20} color={colors.positive} /> : <CircleX size={20} color={colors.negative} />}
              <View style={{ flex: 1, gap: 2 }}>
                <BodyStrong>{c.label}</BodyStrong>
                <Caption muted>{c.detail}</Caption>
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      <Card>
        <Label muted>Open in Solana Explorer (devnet)</Label>
        <ExplorerLink testID="receipt-link-return" title="Return transaction" url={explorerTx(record.signature)} />
        <ExplorerLink testID="receipt-link-fund" title="Deposit transaction" url={explorerTx(record.fundSignature)} />
        <ExplorerLink
          testID="receipt-link-program"
          title="Return Desk program"
          url={explorerAddress(String(loan.programId))}
        />
      </Card>
    </View>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2, paddingVertical: 2 }}>
      <Caption muted>{label}</Caption>
      <BodyStrong style={tabular}>{value}</BodyStrong>
    </View>
  )
}

function ExplorerLink({ title, url, testID }: { title: string; url: string; testID: string }) {
  const { space } = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${title}. Opens Solana Explorer`}
      onPress={() => void Linking.openURL(url).catch(() => undefined)}
      hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 }}
    >
      <ExternalLink size={16} />
      <Caption tone="accent">{title}</Caption>
    </Pressable>
  )
}
