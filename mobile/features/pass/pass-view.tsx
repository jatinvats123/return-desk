import { router } from 'expo-router'
import { BookmarkPlus, ChevronDown, ChevronUp, RefreshCw, Share2, Trash2 } from 'lucide-react-native'
import { ReactNode, useState } from 'react'
import { ActivityIndicator, Pressable, Share, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Badge, Body, BodyStrong, Button, Caption, Card, Code, H2, Label, Notice } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { ExplorerLink, useVerdict, verdictSummary } from '@/features/check/verdict-view'
import type { EvidenceSource, Verdict } from '@/features/receipt/loan-evidence'
import { RECEIPT_EXAMPLES } from '@/features/receipt/pinned'
import { explorerTx } from '@/features/receipt/receipt'
import { idPrefix, ReceiptCode } from '@/features/receipt/receipt-code'
import { formatUtc } from '@/utils/use-now'
import { ReceiptQr } from './qr-view'
import { earlierLoanNotice, LEVEL_TEXT, passTimeline, TimelineStep } from './timeline'
import { useSavedPassActions, useSavedPasses } from './use-saved-passes'

export type PassOrigin = 'example' | 'own' | 'other'

/**
 * Who this pass is for, derived from data, never from a link or parameter. An example is always public, even if the
 * connected wallet happens to match. "Your loan" needs a live verified loan whose borrower is the connected wallet.
 */
export function passOrigin(receipt: ReceiptCode, verdict: Verdict | undefined, wallet: string | undefined): PassOrigin {
  if (RECEIPT_EXAMPLES.some((e) => e.receipt.loanId === receipt.loanId)) return 'example'
  if (verdict?.kind === 'checked' && wallet && verdict.receipt.loan?.borrower === wallet) return 'own'
  return 'other'
}

const ORIGIN_TEXT: Record<PassOrigin, { badge: string; note: string }> = {
  example: { badge: 'Public example · not your loan', note: 'A real devnet loan anyone can inspect. It is not yours.' },
  own: { badge: 'Your loan', note: 'The live loan names the connected wallet as borrower.' },
  other: { badge: 'Not linked to your wallet', note: 'A receipt you opened. It is not tied to the connected wallet.' },
}

/**
 * Return pass: a locally drawn QR of the exact receipt code plus what the chain proves about that loan. Read-only:
 * no signing, no quote, no staff action. A receipt is optional; it is a lookup hint, never identity or authority.
 */
export function PassView({ receipt, source }: { receipt: ReceiptCode; source: EvidenceSource | null }) {
  const { space } = useTheme()
  const wallet = useSeekerWallet()
  const query = useVerdict(receipt, source)
  const saved = useSavedPasses()
  const { save, remove } = useSavedPassActions()
  const v = query.data
  const isSaved = !!saved.data?.passes.some((p) => p.code === receipt.code)
  const origin = passOrigin(receipt, v, wallet.account?.address)
  const offline = !source || query.isError || v?.kind === 'unavailable'
  const returnPoint = DESKS[receipt.deskId]?.returnPoint ?? receipt.deskId

  let status: ReactNode
  if (query.isPending && source) {
    status = (
      <View testID="pass-checking" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <ActivityIndicator />
        <Body muted>Checking this loan live on Solana devnet…</Body>
      </View>
    )
  } else if (offline) {
    status = (
      <View testID={isSaved ? 'pass-saved-unknown' : 'pass-unavailable'}>
        <Notice tone="warn" title={isSaved ? 'Saved copy · status unknown' : 'Could not check right now'}>
          {isSaved
            ? 'Devnet could not be reached. This is only the saved receipt code; nothing about the loan is confirmed until it is checked live again.'
            : 'Devnet could not be reached. Nothing about this loan is confirmed. Check again when online.'}
        </Notice>
      </View>
    )
  } else if (v && (v.kind === 'refused' || v.kind === 'transition')) {
    status = (
      <View testID={`pass-${v.kind}`}>
        <Notice
          tone={v.kind === 'refused' ? 'error' : 'warn'}
          title={v.kind === 'refused' ? 'Not verified' : 'Records changed while reading'}
        >
          {v.detail}
        </Notice>
      </View>
    )
  } else if (v?.kind === 'checked') {
    const s = verdictSummary(v, receipt.assetId)
    status = (
      <View testID="pass-status">
        <Notice tone={s.tone} title={s.title}>
          {`Checked live on Solana devnet, ${formatUtc(v.checkedAt)}.`}
        </Notice>
      </View>
    )
  }

  const checked = v?.kind === 'checked' && !offline ? v : null
  const earlier = checked ? earlierLoanNotice(checked) : null

  return (
    <View testID="pass-view" style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Label muted>{`Return pass · ${receipt.assetId}`}</Label>
        <H2>{`Loan ${idPrefix(receipt.loanId, 6)}`}</H2>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Badge tone={origin === 'own' ? 'accent' : 'neutral'}>{ORIGIN_TEXT[origin].badge}</Badge>
          <Badge tone="practice">Solana devnet · practice</Badge>
        </View>
        <Caption testID="pass-origin" muted>
          {ORIGIN_TEXT[origin].note}
        </Caption>
      </View>

      {status}

      <Card>
        <ReceiptQr code={receipt.code} />
        <Caption muted center>
          Receipt code
        </Caption>
        <Code testID="pass-code" selectable style={tabular}>
          {receipt.code}
        </Code>
        <Button
          testID="pass-share"
          title="Copy or share code"
          variant="secondary"
          size="md"
          icon={Share2}
          onPress={() => void Share.share({ message: receipt.code }).catch(() => undefined)}
        />
        <Caption muted>
          A receipt is optional. It cannot prove who you are, prove the item was handed back, or authorize any payment.
          Staff can always find the current loan without it.
        </Caption>
      </Card>

      {earlier ? (
        <View testID="pass-earlier-loan">
          <Notice tone="warn" title="This refund belongs to an earlier loan">
            {`Receipt loan ${earlier.receiptLoan} was refunded. ${receipt.assetId} now holds loan ${earlier.currentLoan} (${earlier.currentState.toLowerCase()}). This slip cannot close it. Next: bring ${receipt.assetId} to ${returnPoint}; staff check the serial and the current loan.`}
          </Notice>
        </View>
      ) : null}

      {checked ? <Timeline v={checked} /> : null}

      <SaveCard
        code={receipt.code}
        isSaved={isSaved}
        busy={save.isPending || remove.isPending}
        error={save.error ?? remove.error}
        problem={saved.data?.problem ?? null}
        onSave={() => save.mutate(receipt.code)}
        onRemove={() => remove.mutate(receipt.code)}
      />

      {source && !query.isPending ? (
        <Button
          testID="pass-recheck"
          title="Check again"
          variant="ghost"
          icon={RefreshCw}
          loading={query.isFetching}
          onPress={() => void query.refetch()}
        />
      ) : null}
      <Button testID="pass-check-flow" title="Check a return" variant="ghost" onPress={() => router.push('/check')} />
    </View>
  )
}

function Timeline({ v }: { v: Extract<Verdict, { kind: 'checked' }> }) {
  const { space } = useTheme()
  const [open, setOpen] = useState(false)
  const steps = passTimeline(v, new Date(v.checkedAt))
  if (!steps.length) return null
  return (
    <Card>
      <Label muted>What the chain shows</Label>
      <View testID="pass-timeline" style={{ gap: space.m }}>
        {steps.map((s) => (
          <Step key={s.id} step={s} showLinks={open} />
        ))}
      </View>
      <Caption testID="pass-checked-at" muted style={tabular}>
        {`Network: Solana devnet · last checked ${formatUtc(v.checkedAt)} · slot ${v.slot}`}
      </Caption>
      <Pressable
        testID="pass-toggle-links"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 }}
      >
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        <Caption tone="accent">{open ? 'Hide transactions' : 'Show transactions'}</Caption>
      </Pressable>
    </Card>
  )
}

function Step({ step, showLinks }: { step: TimelineStep; showLinks: boolean }) {
  const { colors, space } = useTheme()
  const tone = step.level === 'verified' ? 'positive' : step.level === 'missing' ? 'negative' : 'neutral'
  const dot =
    step.level === 'verified'
      ? colors.positive
      : step.level === 'missing'
        ? colors.negative
        : step.level === 'pending'
          ? colors.hairline
          : colors.accent
  return (
    <View testID={`pass-step-${step.id}`} style={{ flexDirection: 'row', gap: space.m }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: dot }} />
      <View style={{ flex: 1, gap: 2 }}>
        <BodyStrong style={tabular}>{step.title}</BodyStrong>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, alignItems: 'center' }}>
          <Badge tone={tone}>{LEVEL_TEXT[step.level]}</Badge>
          {step.at ? (
            <Caption muted style={tabular}>
              {formatUtc(step.at)}
            </Caption>
          ) : null}
        </View>
        <Caption muted>{step.detail}</Caption>
        {showLinks && step.signature ? (
          <ExplorerLink
            testID={`pass-link-${step.id}`}
            title="Transaction on Explorer (devnet)"
            url={explorerTx(step.signature)}
          />
        ) : null}
      </View>
    </View>
  )
}

function SaveCard({
  code,
  isSaved,
  busy,
  error,
  problem,
  onSave,
  onRemove,
}: {
  code: string
  isSaved: boolean
  busy: boolean
  error: Error | null
  problem: 'corrupt' | 'other-network' | null
  onSave: () => void
  onRemove: () => void
}) {
  return (
    <Card>
      <Label muted>Save on this phone</Label>
      <Caption testID="pass-privacy" muted>
        Optional. Saves only this public receipt code on this phone, so the QR works offline. No wallet, balance, status
        or permission is stored. Anyone using this phone can see saved passes. Remove it at any time.
      </Caption>
      {problem ? (
        <Caption testID="pass-store-problem" tone="negative">
          {problem === 'corrupt'
            ? 'Previously saved passes could not be read and were cleared.'
            : 'Passes saved for a different network or desk were cleared.'}
        </Caption>
      ) : null}
      {error ? <Caption tone="negative">{`Could not update saved passes: ${error.message}`}</Caption> : null}
      {isSaved ? (
        <Button
          testID="pass-remove"
          title="Remove from this phone"
          variant="ghost"
          size="md"
          icon={Trash2}
          loading={busy}
          accessibilityLabel={`Remove saved pass ${idPrefix(code.split(':').pop() ?? '', 4)} from this phone`}
          onPress={onRemove}
        />
      ) : (
        <Button
          testID="pass-save"
          title="Save on this phone"
          variant="secondary"
          size="md"
          icon={BookmarkPlus}
          loading={busy}
          onPress={onSave}
        />
      )}
    </Card>
  )
}
