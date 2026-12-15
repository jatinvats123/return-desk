import { useQueryClient } from '@tanstack/react-query'
import { isAddress } from '@solana/kit'
import { FilePlus2, RefreshCw } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { ActivityIndicator, TextInput, View } from 'react-native'
import { Body, Button, Caption, Label, Notice } from '@/components/ui'
import { DEFAULT_REFERENCE, TermHours } from '@/constants/desk-config'
import { type as typeScale, useTheme } from '@/constants/theme'
import { QuoteTerms, TermPicker } from '@/features/borrow/borrow-review'
import { expirySeconds, newLoanId, OfferOutcome } from '@/features/chain/chain-gateway'
import { useChain, useChainActionsEnabled, useChainSender } from '@/features/chain/use-chain'
import { DeskCode } from '@/features/intake/desk-code'
import { signGate } from '@/features/quote/quote'
import { useQuote } from '@/features/quote/use-quote'
import { returnErrorCode } from '@/features/return/return-program'
import { StaffState } from '@/features/return/use-return-program'
import type { Offer } from '@/generated/chain-client'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUtc, useNow } from '@/utils/use-now'

type Status =
  { kind: 'idle'; notice?: string } | { kind: 'sending' } | { kind: 'done'; offer: Offer; outcome: OfferOutcome }

/**
 * Worker offer: binds a live, eligible, unexpired quote to one borrower for one unit. Only the verified desk worker
 * can create it, and only with signing enabled. The result is read back from chain before it is shown as offered.
 */
export function OfferBuilder({ item, staff }: { item: DeskCode; staff: StaffState }) {
  const { colors, radius, space } = useTheme()
  const gateway = useChain()
  const actions = useChainActionsEnabled()
  const sender = useChainSender()
  const queryClient = useQueryClient()
  const now = useNow()
  const [termHours, setTermHours] = useState<TermHours>(4)
  const [borrower, setBorrower] = useState('')
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const busy = useRef(false)
  const request = { deskId: item.deskId, assetId: item.assetId, termHours, reference: DEFAULT_REFERENCE }
  const query = useQuote(gateway ? request : null)

  if (!gateway) return null
  const quote = query.data ?? undefined
  const trimmed = borrower.trim()
  const validBorrower = isAddress(trimmed) && trimmed !== gateway.config.worker
  const gate = signGate(quote, now)
  const blockers: string[] = []
  if (!actions) blockers.push('Signing is disabled for this devnet configuration.')
  if (staff.kind !== 'verified') blockers.push('Connect the configured desk worker wallet.')
  if (!validBorrower) blockers.push('Enter the borrower wallet address.')
  if (!gate.ok) blockers.push(gate.reason)
  if (query.isFetching) blockers.push('Refreshing the quote…')
  const ready = blockers.length === 0 && status.kind === 'idle' && !!quote

  async function create() {
    if (busy.current || !quote || !gateway) return
    const mint = gateway.config.mints[quote.testAsset as keyof typeof gateway.config.mints]
    if (!mint) return
    // Re-check at press time: the quote may have expired since render.
    if (!signGate(quote, Date.now()).ok) return
    busy.current = true
    const offer: Offer = {
      assetId: item.assetId,
      loanId: newLoanId(),
      borrower: trimmed,
      mint,
      principalRaw: quote.principalRaw,
      termHours: quote.termHours as 4 | 24,
      quoteExpiresAt: expirySeconds(quote.expiresAt),
      policyVersion: quote.policyVersion,
    }
    setStatus({ kind: 'sending' })
    try {
      setStatus({ kind: 'done', offer, outcome: await gateway.createOffer(offer, sender) })
    } catch (error) {
      setStatus({
        kind: 'idle',
        notice:
          returnErrorCode(error) === 'declined'
            ? 'Declined in the wallet. Nothing was signed.'
            : `Not sent: ${formatError(error)}`,
      })
    } finally {
      busy.current = false
      await queryClient.invalidateQueries({ queryKey: ['loan'] })
    }
  }

  async function recheck(offer: Offer) {
    if (busy.current || !gateway) return
    busy.current = true
    try {
      setStatus({ kind: 'done', offer, outcome: await gateway.readOffer(offer, 'Still not readable onchain.') })
    } finally {
      busy.current = false
      await queryClient.invalidateQueries({ queryKey: ['loan'] })
    }
  }

  if (status.kind === 'done' && status.outcome.kind === 'offered') {
    const loan = status.outcome.loan
    return (
      <View testID="offer-created">
        <Notice tone="success" title="Offer ready onchain">
          {`${item.assetId} is offered to ${shortAddress(loan.borrower!, 6)} until ${formatUtc(loan.quoteExpiresAt!)}. ` +
            'Ask the borrower to scan the tag and lock the deposit before then.'}
        </Notice>
      </View>
    )
  }

  return (
    <View testID="offer-builder" style={{ gap: space.l }}>
      <Label muted>Prepare an offer</Label>
      <TextInput
        testID="offer-borrower"
        value={borrower}
        onChangeText={setBorrower}
        placeholder="Borrower wallet address"
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        maxLength={44}
        accessibilityLabel="Borrower wallet address"
        editable={status.kind === 'idle'}
        style={{
          ...typeScale.body,
          minHeight: 52,
          paddingHorizontal: space.m,
          borderRadius: radius.m,
          borderWidth: 1.5,
          borderColor: colors.hairline,
          color: colors.text,
          backgroundColor: colors.background,
        }}
      />
      <TermPicker value={termHours} onChange={setTermHours} disabled={status.kind !== 'idle'} />
      {query.isPending ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator />
          <Body muted>Getting a quote…</Body>
        </View>
      ) : query.isError ? (
        <View testID="offer-quote-error">
          <Notice tone="error" title="No live quote">
            {`${formatError(query.error)} Offers need a live quote. Returns are not affected.`}
          </Notice>
        </View>
      ) : quote ? (
        <QuoteTerms
          quote={quote}
          now={now}
          onRefresh={() => void query.refetch()}
          refreshing={query.isFetching}
          borrower={validBorrower ? trimmed : null}
        />
      ) : (
        <Notice tone="warn">No quote for this item and term.</Notice>
      )}

      {status.kind === 'idle' && status.notice ? (
        <View testID="offer-notice">
          <Notice tone="info">{status.notice}</Notice>
        </View>
      ) : null}

      {status.kind === 'done' && status.outcome.kind === 'pending' ? (
        <View testID="offer-pending" style={{ gap: space.s }}>
          <Notice tone="warn" title="Pending · not confirmed">
            {`${status.outcome.detail} Check before creating another offer for this unit.`}
          </Notice>
          <Button
            testID="offer-check"
            title="Check status"
            variant="secondary"
            icon={RefreshCw}
            fill
            onPress={() => void recheck((status as { offer: Offer }).offer)}
          />
        </View>
      ) : (
        <View style={{ gap: space.s }}>
          <Button
            testID="offer-create"
            title="Create offer"
            icon={FilePlus2}
            fill
            loading={status.kind === 'sending'}
            disabled={!ready}
            onPress={() => void create()}
          />
          <Caption testID="offer-reason" muted>
            {blockers[0] ?? 'Your wallet shows the transaction. The borrower then locks the deposit themselves.'}
          </Caption>
        </View>
      )}
    </View>
  )
}
