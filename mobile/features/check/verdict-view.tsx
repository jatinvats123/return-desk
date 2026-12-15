import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import {
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  PackageCheck,
  QrCode,
  RefreshCw,
  Repeat,
  RotateCcw,
  Scale,
  ScanLine,
} from 'lucide-react-native'
import { ReactNode, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, View } from 'react-native'
import { Badge, Body, BodyStrong, Button, Caption, Card, Code, H2, Label, Notice } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { ComparePanel } from '@/features/compare/compare-panel'
import type { Loan } from '@/generated/chain-client'
import {
  EvidenceSource,
  isStillChanging,
  ItemFact,
  ReceiptFact,
  units,
  Verdict,
  verifyReceipt,
} from '@/features/receipt/loan-evidence'
import { RECEIPT_EXAMPLES, type PinnedLoan } from '@/features/receipt/pinned'
import { explorerAddress, explorerTx, receiptReturnAccounts } from '@/features/receipt/receipt'
import { idPrefix, ReceiptCode } from '@/features/receipt/receipt-code'
import { shortAddress } from '@/utils/short-address'
import { formatShortUtc, formatUtc } from '@/utils/use-now'

const REFRESH_MS = 30_000

export function useVerdict(receipt: ReceiptCode, source: EvidenceSource | null) {
  return useQuery({
    queryKey: ['verdict', receipt.deskId, receipt.assetId, receipt.loanId],
    queryFn: () => verifyReceipt(receipt, source!),
    enabled: !!source,
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (isStillChanging(q.state.data) ? REFRESH_MS : false),
  })
}

export type Tone = 'success' | 'warn' | 'error' | 'info'

export function verdictSummary(v: Extract<Verdict, { kind: 'checked' }>, assetId: string): { tone: Tone; title: string } {
  const r = v.receipt.state
  const otherOpen = v.item.state === 'other-active' || v.item.state === 'other-overdue'
  if (r === 'refunded' && otherOpen)
    return { tone: 'success', title: 'This old receipt was refunded. It cannot close the loan that is open now.' }
  if (r === 'refunded') return { tone: 'success', title: 'This receipt was refunded. Nothing is owed on it.' }
  if (r === 'active') return { tone: 'info', title: `This receipt matches the loan open on ${assetId} now.` }
  if (r === 'overdue') return { tone: 'warn', title: `This receipt matches ${assetId}'s open loan, and it is overdue.` }
  if (r === 'offered') return { tone: 'info', title: 'Offered, but no deposit is locked yet.' }
  if (r === 'replaced') return { tone: 'warn', title: 'This offer was replaced before it was funded.' }
  if (r === 'returned-unconfirmed') return { tone: 'warn', title: 'Closed, but the refund is not confirmed.' }
  if (r === 'not-found') return { tone: 'error', title: 'No loan has this ID.' }
  return { tone: 'error', title: 'This receipt does not check out.' }
}

/** One screen: the receipt's own loan and the item's current loan, side by side, with a next step for each verdict. */
export function VerdictView({
  receipt,
  source,
  onAnother,
  onStartOver,
  onTryReceipt,
}: {
  receipt: ReceiptCode
  source: EvidenceSource | null
  onAnother: () => void
  onStartOver: () => void
  /** Switch to another receipt for the same item (the other built-in example). */
  onTryReceipt?: (receipt: ReceiptCode) => void
}) {
  const { space } = useTheme()
  const query = useVerdict(receipt, source)
  const [compare, setCompare] = useState(false)
  const v = query.data
  const returnPoint = DESKS[receipt.deskId]?.returnPoint ?? receipt.deskId
  const otherExample = RECEIPT_EXAMPLES.find(
    (e) => e.receipt.loanId !== receipt.loanId && e.receipt.assetId === receipt.assetId && e.receipt.deskId === receipt.deskId,
  )
  const isExample = RECEIPT_EXAMPLES.some((e) => e.receipt.loanId === receipt.loanId)

  let body: ReactNode
  if (!source) {
    body = <Unavailable detail="Devnet is not configured in this build." pinned={null} receipt={receipt} />
  } else if (query.isPending) {
    body = (
      <View testID="verdict-checking" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <ActivityIndicator />
        <Body muted>Reading both loans on Solana devnet…</Body>
      </View>
    )
  } else if (query.isError || !v) {
    body = <Unavailable detail={String(query.error ?? 'Unknown error')} pinned={null} receipt={receipt} />
  } else if (v.kind === 'unavailable') {
    body = <Unavailable detail={v.detail} pinned={v.pinned} receipt={receipt} />
  } else if (v.kind === 'transition' || v.kind === 'refused') {
    body = (
      <View testID={`verdict-${v.kind}`}>
        <Notice
          tone={v.kind === 'refused' ? 'error' : 'warn'}
          title={v.kind === 'refused' ? 'Not verified' : 'Records changed while reading'}
        >
          {v.detail}
        </Notice>
      </View>
    )
  } else {
    const s = verdictSummary(v, receipt.assetId)
    body = (
      <View style={{ gap: space.l }}>
        <View testID="verdict-summary">
          <Notice tone={s.tone} title={s.title}>
            {`Checked live on Solana devnet, ${formatUtc(v.checkedAt)}.`}
          </Notice>
        </View>
        <Card>
          <FactRow testID="fact-receipt" eyebrow="This receipt" fact={v.receipt} />
          <FactRow testID="fact-item" eyebrow={`${receipt.assetId} now`} fact={v.item} />
        </Card>
        <OldVsCurrent v={v} assetId={receipt.assetId} />
        <NextStep v={v} returnPoint={returnPoint} assetId={receipt.assetId} />
        {v.receipt.state === 'refunded' && v.receipt.loan ? <WhoSigned loan={v.receipt.loan} /> : null}
        <Details v={v} />
      </View>
    )
  }

  return (
    <View testID="verdict" style={{ gap: space.l }}>
      <View style={{ gap: 2 }}>
        <Label muted>{`Receipt for ${receipt.assetId}`}</Label>
        <H2 accessibilityRole="header">{`Loan ${idPrefix(receipt.loanId, 6)}`}</H2>
      </View>
      {body}
      {source && !query.isPending ? (
        <Button
          testID="verdict-recheck"
          title="Check again"
          variant="ghost"
          icon={RefreshCw}
          loading={query.isFetching}
          onPress={() => void query.refetch()}
        />
      ) : null}

      {/* The pass re-checks the same loan live; it carries only the receipt code. */}
      <Button
        testID="show-pass"
        title="Show return pass"
        variant="secondary"
        icon={QrCode}
        onPress={() => router.push({ pathname: '/pass', params: { code: receipt.code } })}
      />
      {isExample && otherExample && onTryReceipt ? (
        <Button
          testID="try-other-slip"
          title={`Try the other slip (${otherExample.title})`}
          variant="secondary"
          icon={Repeat}
          accessibilityHint={`Keeps ${receipt.assetId} selected and checks the other real receipt live`}
          onPress={() => onTryReceipt(otherExample.receipt)}
        />
      ) : null}

      <Button
        testID="open-compare"
        title={compare ? 'Hide new deposit estimate' : 'What would a new deposit cost?'}
        variant="secondary"
        icon={compare ? ChevronUp : Scale}
        onPress={() => setCompare((c) => !c)}
      />
      {compare ? <ComparePanel item={receipt} /> : null}

      <View style={{ gap: space.s }}>
        <Button
          testID="check-another"
          title="Check another receipt"
          variant="secondary"
          icon={ScanLine}
          onPress={onAnother}
        />
        <Button testID="start-over" title="Start over" variant="ghost" icon={RotateCcw} onPress={onStartOver} />
      </View>
    </View>
  )
}

function FactRow({ eyebrow, fact, testID }: { eyebrow: string; fact: ReceiptFact | ItemFact; testID: string }) {
  const { space } = useTheme()
  const loanId = fact.loan?.loanId
  return (
    <View testID={testID} style={{ gap: 2, paddingVertical: space.xs }}>
      <Caption muted>{eyebrow}</Caption>
      <BodyStrong testID={`${testID}-headline`}>
        {fact.amount ? `${fact.title} · ${fact.amount}` : fact.title}
      </BodyStrong>
      <Caption muted>{fact.detail}</Caption>
      {loanId ? <Caption muted style={tabular}>{`Loan ${idPrefix(loanId, 6)}`}</Caption> : null}
    </View>
  )
}

/** Old slip and the item's current loan in one table, from the same live read. Only when they differ. */
function OldVsCurrent({ v, assetId }: { v: Extract<Verdict, { kind: 'checked' }>; assetId: string }) {
  const { colors, space } = useTheme()
  const a = v.receipt.loan
  const b = v.item.loan
  if (!a || !b || a.loanId === b.loanId) return null
  const t = (iso: string | null) => (iso ? formatShortUtc(iso) : '—')
  const credit = v.receipt.state === 'refunded' ? 'Verified' : a.status === 'RETURNED' ? 'Not proven' : 'None yet'
  const rows: [string, string, string][] = [
    ['Loan', idPrefix(a.loanId, 4), idPrefix(b.loanId, 4)],
    ['State', a.status, b.status === 'ACTIVE' && v.item.state === 'other-overdue' ? 'ACTIVE · overdue' : b.status],
    ['Deposit', units(a), units(b)],
    ['Funded', t(a.fundedAt), t(b.fundedAt)],
    ['Returned', a.returnedAt ? t(a.returnedAt) : 'Not yet', b.returnedAt ? t(b.returnedAt) : 'Not yet'],
    ['Refund to borrower', credit, b.status === 'RETURNED' ? 'Check its own slip' : 'None yet'],
    [`Holds ${assetId} now`, 'No', 'Yes'],
  ]
  return (
    <View testID="old-vs-current">
      <Card>
        <Label muted>{`Same item, two loans · times UTC · slot ${v.slot}`}</Label>
        <View accessibilityRole="summary">
          <View style={{ flexDirection: 'row', gap: space.s, paddingBottom: space.xs, borderBottomWidth: 1, borderColor: colors.hairline }}>
            <Caption muted style={{ flex: 1.1 }}> </Caption>
            <Caption muted style={{ flex: 1 }}>This receipt</Caption>
            <Caption muted style={{ flex: 1 }}>{`${assetId} now`}</Caption>
          </View>
          {rows.map(([label, left, right]) => (
            <View
              key={label}
              testID={`ovc-${label.split(' ')[0].toLowerCase()}`}
              accessible
              accessibilityLabel={`${label}: this receipt ${left}; current loan ${right}`}
              style={{ flexDirection: 'row', gap: space.s, paddingVertical: space.xs }}
            >
              <Caption muted style={{ flex: 1.1 }}>{label}</Caption>
              <Caption style={{ ...tabular, flex: 1 }}>{left}</Caption>
              <Caption style={{ ...tabular, flex: 1 }}>{right}</Caption>
            </View>
          ))}
        </View>
        <Caption muted>
          A refund pays one exact loan. The program settles only the loan the item points at now, so an older refund can
          never close a newer loan.
        </Caption>
      </Card>
    </View>
  )
}

function NextStep({
  v,
  returnPoint,
  assetId,
}: {
  v: Extract<Verdict, { kind: 'checked' }>
  returnPoint: string
  assetId: string
}) {
  const { space } = useTheme()
  const r = v.receipt.state
  const itemOpen = v.item.state === 'other-active' || v.item.state === 'other-overdue' || v.item.state === 'this-loan'
  const bring = `bring ${assetId} to ${returnPoint}. Staff check the serial and the current loan, then record the return. No receipt or phone needed.`
  const text =
    r === 'refunded' && itemOpen
      ? `This slip is closed and paid. It cannot be used to close the open loan. If you have the item, ${bring}`
      : r === 'refunded'
        ? `Nothing is owed on this slip. ${assetId} has no open loan, so it can be borrowed again.`
        : r === 'active' || r === 'overdue'
          ? `To end this loan, ${bring} The deposit goes back to the original borrower's wallet.${r === 'overdue' ? ' It is past due, so staff will review it.' : ''}`
          : r === 'offered'
            ? 'No deposit is locked yet. Only the borrower named on the offer can fund it, from Borrow.'
            : r === 'returned-unconfirmed'
              ? 'Check again in a moment. If it stays unconfirmed, ask desk staff to look up the refund.'
              : r === 'not-found'
                ? 'Check the code, or scan the receipt again.'
                : 'Do not rely on this slip. Ask desk staff.'
  return (
    <Card>
      <Label muted>What next</Label>
      <Body testID="next-step">{text}</Body>
      <View style={{ gap: space.s }}>
        {r === 'refunded' && !itemOpen ? (
          <Button
            testID="next-borrow"
            title="Borrow this item"
            variant="secondary"
            icon={BatteryCharging}
            onPress={() => router.push('/borrow')}
          />
        ) : null}
        {/* The staff screen re-reads the current loan and serial itself. Nothing from this receipt is passed on. */}
        <Button
          testID="next-staff"
          title="Desk staff: Return at desk"
          variant="ghost"
          icon={PackageCheck}
          onPress={() => router.push('/return')}
        />
      </View>
    </Card>
  )
}

function WhoSigned({ loan }: { loan: Loan }) {
  return (
    <View testID="who-signed">
      <Notice tone="info" title="Who signed the refund">
        {`The desk worker ${shortAddress(loan.worker, 4)} signed the return. The borrower did not sign it, and the deposit went only to the borrower's original account. A tag or slip cannot prove the item was physically inspected; staff confirm that in person.`}
      </Notice>
    </View>
  )
}

function Details({ v }: { v: Extract<Verdict, { kind: 'checked' }> }) {
  const { space } = useTheme()
  const [open, setOpen] = useState(false)
  const loan = v.receipt.loan
  const current = v.item.loan && v.item.loan.loanId !== loan?.loanId ? v.item.loan : null
  const accounts = loan ? receiptReturnAccounts(loan) : null
  return (
    <Card>
      <Label muted>Evidence on Solana Explorer (devnet)</Label>
      {v.receipt.refundSignature ? (
        <ExplorerLink testID="link-refund" title="Refund transaction" url={explorerTx(v.receipt.refundSignature)} />
      ) : null}
      {accounts ? (
        <ExplorerLink testID="link-loan" title="This receipt's loan account" url={explorerAddress(accounts[3])} />
      ) : null}
      {v.pinned ? (
        <ExplorerLink testID="link-fund" title="Deposit transaction (recorded)" url={explorerTx(v.pinned.fundSignature)} />
      ) : null}
      <Pressable
        testID="toggle-full-ids"
        accessibilityRole="button"
        onPress={() => setOpen((o) => !o)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 }}
      >
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        <Caption tone="accent">{open ? 'Hide full values' : 'Show full values'}</Caption>
      </Pressable>
      {open ? (
        <View testID="full-ids" style={{ gap: space.xs }}>
          {loan ? (
            <>
              <Full label="Receipt loan ID" value={loan.loanId} />
              <Full label="Terms digest" value={loan.termsDigest} />
              <Full label="Borrower" value={loan.borrower} />
              <Full label="Desk worker" value={loan.worker} />
              <Full label="Test token mint" value={loan.mint} />
            </>
          ) : null}
          {v.receipt.refundSignature ? <Full label="Refund signature" value={v.receipt.refundSignature} /> : null}
          {current ? <Full label={`Current loan ID (${units(current)})`} value={current.loanId} /> : null}
          <Caption muted>{`Read at slot ${v.slot}.`}</Caption>
        </View>
      ) : null}
    </Card>
  )
}

function Full({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Caption muted>{label}</Caption>
      <Code selectable>{value}</Code>
    </View>
  )
}

export function ExplorerLink({ title, url, testID }: { title: string; url: string; testID: string }) {
  const { space } = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${title}. Opens Solana Explorer on devnet`}
      onPress={() => void Linking.openURL(url).catch(() => undefined)}
      hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 }}
    >
      <ExternalLink size={16} />
      <Caption tone="accent">{title}</Caption>
    </Pressable>
  )
}

/** Offline or unconfigured. A pinned example is shown as a recorded copy, never as proof. */
function Unavailable({ detail, pinned, receipt }: { detail: string; pinned: PinnedLoan | null; receipt: ReceiptCode }) {
  const { space } = useTheme()
  return (
    <View testID="verdict-unavailable" style={{ gap: space.m }}>
      <Notice
        tone="warn"
        title={pinned ? 'Recorded example · live verification unavailable' : 'Could not check right now'}
      >
        {pinned
          ? `Devnet could not be reached (${detail}). Below is the copy recorded in this app. It is not proof until checked live.`
          : `Devnet could not be reached (${detail}). Nothing about this receipt is confirmed. Check again when online.`}
      </Notice>
      {pinned ? (
        <View testID="recorded-copy">
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Label muted>Recorded copy</Label>
              <Badge tone="practice">Not verified now</Badge>
            </View>
            <BodyStrong>{`Recorded as ${pinned.loan.status} · ${units(pinned.loan)}`}</BodyStrong>
            <Caption
              muted
            >{`${receipt.assetId} · funded ${formatUtc(pinned.loan.fundedAt!)}${pinned.loan.returnedAt ? ` · returned ${formatUtc(pinned.loan.returnedAt)}` : ''}`}</Caption>
            <ExplorerLink testID="link-fund" title="Deposit transaction (recorded)" url={explorerTx(pinned.fundSignature)} />
            {pinned.returnSignature ? (
              <ExplorerLink
                testID="link-refund"
                title="Return transaction (recorded)"
                url={explorerTx(pinned.returnSignature)}
              />
            ) : null}
          </Card>
        </View>
      ) : null}
    </View>
  )
}
