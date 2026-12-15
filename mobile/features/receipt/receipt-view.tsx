import { useQuery } from '@tanstack/react-query'
import { CircleCheck, CircleX, RefreshCw } from 'lucide-react-native'
import { ActivityIndicator, View } from 'react-native'
import { AmountLedger, EventTimeline, ExplorerRow, ReceiptDocument } from '@/components/document'
import { Reveal } from '@/components/reveal'
import { Badge, Body, BodyStrong, Button, Caption, Divider, Field, Notice, Section } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { useTheme } from '@/constants/theme'
import { idPrefix } from '@/features/receipt/receipt-code'
import { formatError, sentence } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'
import { formatUtc } from '@/utils/use-now'
import { checkReceipt, explorerAddress, explorerTx, RecordedReturn, ReceiptSource } from './receipt'

/**
 * Read-only proof of a real devnet return. Anyone can open it: no wallet, role or tokens needed. The recorded facts
 * are shown as recorded. "Verified" appears only when the finalized loan and transaction checks both pass.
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
  const verified =
    !checks.isError &&
    checks.data?.some((c) => c.id === 'loan' && c.ok) &&
    checks.data.some((c) => c.id === 'transaction' && c.ok)
  const current = checks.data?.find((c) => c.id === 'settled')
  const units = `${formatUnits(loan.principalRaw, loan.decimals)} DEMO_SKR`
  const checking = checks.isFetching && !!source

  return (
    <View style={{ gap: space.xl }}>
      <ReceiptDocument
        testID="receipt-document"
        kicker="Return receipt · Solana devnet"
        assetId={loan.assetId}
        subtitle={`${DESKS[loan.deskId]?.returnPoint ?? loan.deskId} · loan ${idPrefix(loan.loanId, 4)}`}
        status={
          checking ? (
            <Badge>Checking…</Badge>
          ) : verified ? (
            <Badge tone="positive" icon={CircleCheck}>
              Verified
            </Badge>
          ) : (
            <Badge tone={checks.data ? 'negative' : 'practice'}>Not verified</Badge>
          )
        }
      >
        <AmountLedger
          rows={[
            {
              label: 'Deposit locked',
              value: units,
              detail: 'Practice tokens · no cash value',
              testID: 'receipt-deposit',
            },
            {
              label: verified ? 'Refunded to borrower' : 'Recorded refund',
              value: units,
              detail: verified ? 'Exact amount, proven on chain' : 'As recorded; not proven right now',
              tone: verified ? 'positive' : 'muted',
              testID: 'receipt-refund',
            },
          ]}
        />
        <EventTimeline
          testID="receipt-timeline"
          events={[
            { id: 'funded', title: 'Deposit locked', at: formatUtc(loan.fundedAt!), level: 'recorded' },
            { id: 'returned', title: 'Returned at the desk', at: formatUtc(loan.returnedAt!), level: 'recorded' },
            {
              id: 'credit',
              title: verified ? 'Original borrower credited' : 'Borrower credit',
              at: null,
              level: verified ? 'verified' : checks.data ? 'missing' : 'pending',
              levelText: verified
                ? 'Verified transaction'
                : checks.data
                  ? 'Not proven'
                  : checking
                    ? 'Checking'
                    : 'Not checked',
            },
          ]}
        />
        <View>
          <Field label="Original borrower" value={shortAddress(loan.borrower ?? '', 6)} />
          <Field label="Returned by desk worker" value={shortAddress(loan.worker ?? '', 6)} />
        </View>
      </ReceiptDocument>

      {checking ? (
        <View testID="receipt-checking" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator color={colors.accent} />
          <Body muted>Re-checking on Solana devnet…</Body>
        </View>
      ) : verified ? (
        <Reveal testID="receipt-verified" style={{ gap: space.s }}>
          <Notice tone="success" title="Finalized refund verified">
            {`${units} went back to the original borrower when ${loan.assetId} was returned.`}
          </Notice>
          {current && !current.ok ? (
            <Notice tone="warn" title="Current unit or vault needs review">
              {current.detail}
            </Notice>
          ) : null}
        </Reveal>
      ) : (
        <View testID="receipt-unverified" style={{ gap: space.s }}>
          <Notice
            tone={checks.data ? 'error' : 'warn'}
            title={checks.data ? 'Does not match chain' : 'Not verified right now'}
          >
            {checks.isError
              ? `Could not reach devnet: ${sentence(formatError(checks.error))} Showing the recorded receipt only.`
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

      {checks.data ? (
        <Section title="Live checks">
          {checks.data.map((c, i) => (
            <View key={c.id}>
              {i ? <Divider inset={48} /> : null}
              <View testID={`receipt-check-${c.id}`} style={{ flexDirection: 'row', gap: space.m, padding: space.l }}>
                {c.ok ? (
                  <CircleCheck size={20} color={colors.accent} strokeWidth={2} />
                ) : (
                  <CircleX size={20} color={colors.negative} strokeWidth={2} />
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <BodyStrong>{c.label}</BodyStrong>
                  <Caption muted>{c.detail}</Caption>
                </View>
              </View>
            </View>
          ))}
        </Section>
      ) : null}

      <Section title="Open in Solana Explorer (devnet)">
        <ExplorerRow testID="receipt-link-return" title="Return transaction" url={explorerTx(record.signature)} />
        <Divider inset={16} />
        <ExplorerRow testID="receipt-link-fund" title="Deposit transaction" url={explorerTx(record.fundSignature)} />
        <Divider inset={16} />
        <ExplorerRow
          testID="receipt-link-program"
          title="Return Desk program"
          url={explorerAddress(String(loan.programId))}
        />
      </Section>
    </View>
  )
}
