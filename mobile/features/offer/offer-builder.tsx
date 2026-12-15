import { useQueryClient } from '@tanstack/react-query'
import { isAddress } from '@solana/kit'
import { BadgeCheck, ClipboardCheck, FilePlus2, Pencil, QrCode, RefreshCw, X } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { ActivityIndicator, TextInput, View } from 'react-native'
import { NextUp, SignSummary } from '@/components/sign-summary'
import { Badge, Body, BodyStrong, Button, Caption, Divider, H2, Notice, Section } from '@/components/ui'
import { DEFAULT_REFERENCE, TermHours } from '@/constants/desk-config'
import { tabular, type as typeScale, useTheme } from '@/constants/theme'
import { QuoteTerms, TermPicker } from '@/features/borrow/borrow-review'
import { expirySeconds, newLoanId, OfferOutcome } from '@/features/chain/chain-gateway'
import { useChain, useChainActionsEnabled, useChainSender } from '@/features/chain/use-chain'
import { DeskCode } from '@/features/intake/desk-code'
import { QrScanner } from '@/features/intake/qr-scanner'
import { Quote, signGate } from '@/features/quote/quote'
import { useQuote } from '@/features/quote/use-quote'
import { VerifiedBorrowRequest, verifyBorrowRequest } from '@/features/request/borrow-request'
import { returnErrorCode } from '@/features/return/return-program'
import { StaffState } from '@/features/return/use-return-program'
import { useReportStage } from '@/features/session/flow-sessions'
import type { Offer } from '@/generated/chain-client'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'
import { formatDuration, formatUtc, useNow } from '@/utils/use-now'

type Status =
  { kind: 'idle'; notice?: string } | { kind: 'sending' } | { kind: 'done'; offer: Offer; outcome: OfferOutcome }

/** What the worker explicitly approves: fresh terms, the exact wallet and term, and where the wallet came from. */
interface Review {
  borrower: string
  termHours: TermHours
  quote: Quote
  request: VerifiedBorrowRequest | null
}

type ScanFailure = { title: string; message: string }

/** Request nonces this phone already turned into an offer (or a pending send). A request is used at most once. */
const usedRequests = new Set<string>()

/** The fields that make up the terms a worker approves. Any difference means the review is out of date. */
function sameTerms(a: Quote | undefined, b: Quote | undefined) {
  return (
    !!a &&
    !!b &&
    a.mode === b.mode &&
    a.deskId === b.deskId &&
    a.assetId === b.assetId &&
    a.termHours === b.termHours &&
    a.principalRaw === b.principalRaw &&
    a.testAsset === b.testAsset &&
    a.decimals === b.decimals &&
    a.policyVersion === b.policyVersion &&
    a.expiresAt === b.expiresAt &&
    a.eligible === b.eligible
  )
}

/**
 * Worker offer: binds a live, eligible, unexpired quote to one borrower for one unit. The borrower wallet comes from
 * a scanned, verified borrowing request or from manual entry. Scanning only fills the form: the worker then fetches
 * fresh terms, reviews the exact principal, wallet, term and expiry, and approves. Only the verified desk worker can
 * create it, and only with signing enabled. The result is read back from chain before it is shown as offered.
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
  const [verified, setVerified] = useState<VerifiedBorrowRequest | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState<ScanFailure | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const busy = useRef(false)
  const request = { deskId: item.deskId, assetId: item.assetId, termHours, reference: DEFAULT_REFERENCE }
  const query = useQuote(gateway ? request : null)

  useReportStage(
    status.kind === 'done' && status.outcome.kind === 'offered'
      ? 'Offer ready · the borrower locks the deposit next'
      : status.kind === 'sending'
        ? 'Waiting for your wallet'
        : review
          ? 'Approve the offer in your wallet'
          : verified
            ? 'Request scanned · review fresh terms'
            : 'Scan the borrower’s request',
  )
  if (!gateway) return null
  const quote = query.data ?? undefined
  const trimmed = borrower.trim()
  const validBorrower = isAddress(trimmed) && trimmed !== gateway.config.worker
  const requestExpired = !!verified && now >= verified.expiresAt * 1000
  const blockers: string[] = []
  if (!actions) blockers.push('Signing is disabled for this devnet configuration.')
  if (staff.kind !== 'verified') blockers.push('Connect the configured desk worker wallet.')
  if (!validBorrower) blockers.push('Scan the borrower request or enter the borrower wallet address.')
  if (requestExpired)
    blockers.push("The borrower's request expired. Scan a new one, or edit the wallet to enter it manually.")
  // An expired quote is fine here (the review fetches fresh terms); replay, refused or missing terms are not.
  const quoteGate = signGate(quote, now)
  if (quote && !quoteGate.ok && (quote.mode !== 'live_reference_devnet' || !quote.eligible))
    blockers.push(quoteGate.reason)
  if (!quote && !query.isFetching) blockers.push('No live quote for this item and term.')
  if (query.isFetching) blockers.push('Refreshing the quote…')
  const canReview = blockers.length === 0 && status.kind === 'idle' && !review && !reviewing && !scanning
  const locked = status.kind !== 'idle' || !!review || reviewing

  function onScan(text: string) {
    // Untrusted until every check passes. A failed scan leaves the form exactly as it was.
    const result = verifyBorrowRequest(text, {
      now: Date.now(),
      deskId: item.deskId,
      assetId: item.assetId,
      worker: gateway!.config.worker,
    })
    setScanning(false)
    if (!result.ok) {
      setScanError({ title: result.title, message: result.message })
      return
    }
    if (usedRequests.has(result.request.nonce)) {
      setScanError({
        title: 'Request already used',
        message:
          'An offer was already prepared from this request on this phone. Ask the borrower for a new one if needed.',
      })
      return
    }
    setScanError(null)
    setBorrower(result.request.wallet)
    setTermHours(result.request.termHours)
    setVerified(result.request)
  }

  async function prepare() {
    if (!canReview || busy.current) return
    busy.current = true
    setReviewing(true)
    setStatus({ kind: 'idle' })
    try {
      // Always fresh terms for the approval, never the quote that happened to be on screen.
      const fresh = (await query.refetch()).data ?? undefined
      const gate = signGate(fresh, Date.now())
      if (!fresh || !gate.ok) {
        setStatus({ kind: 'idle', notice: `No offer can be prepared: ${gate.ok ? 'no fresh quote.' : gate.reason}` })
        return
      }
      setReview({ borrower: trimmed, termHours, quote: fresh, request: verified })
    } finally {
      busy.current = false
      setReviewing(false)
    }
  }

  async function create(shown: Review) {
    if (busy.current || !gateway) return
    const at = Date.now()
    // Re-check at approval: the terms on screen, the quote expiry and the request expiry.
    if (
      !sameTerms(shown.quote, query.data ?? undefined) ||
      shown.borrower !== trimmed ||
      shown.termHours !== termHours
    ) {
      setReview(null)
      setStatus({ kind: 'idle', notice: 'The terms changed since your review. Review them again.' })
      return
    }
    if (!signGate(shown.quote, at).ok) {
      setReview(null)
      setStatus({ kind: 'idle', notice: 'The quote expired before approval. Review fresh terms again.' })
      return
    }
    if (shown.request && at >= shown.request.expiresAt * 1000) {
      setReview(null)
      setStatus({ kind: 'idle', notice: "The borrower's request expired before approval. Scan a new request." })
      return
    }
    const mint = gateway.config.mints[shown.quote.testAsset as keyof typeof gateway.config.mints]
    if (!mint) return
    busy.current = true
    const offer: Offer = {
      assetId: item.assetId,
      loanId: newLoanId(),
      borrower: shown.borrower,
      mint,
      principalRaw: shown.quote.principalRaw,
      termHours: shown.quote.termHours as 4 | 24,
      quoteExpiresAt: expirySeconds(shown.quote.expiresAt),
      policyVersion: shown.quote.policyVersion,
    }
    setStatus({ kind: 'sending' })
    try {
      const outcome = await gateway.createOffer(offer, sender)
      if (shown.request) usedRequests.add(shown.request.nonce)
      setStatus({ kind: 'done', offer, outcome })
    } catch (error) {
      setReview(null)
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
      <View testID="offer-created" style={{ gap: space.m }}>
        <Notice tone="success" title="Offer ready onchain">
          {`${item.assetId} is offered to ${shortAddress(loan.borrower!, 6)} for ${loan.termHours} hours until ${formatUtc(loan.quoteExpiresAt!)}. ` +
            "The borrower's open request screen picks it up (or they tap Check for offer). They review and lock the deposit with their own signature."}
        </Notice>
        <NextUp who="Borrower" action="Lock the deposit on their phone" />
      </View>
    )
  }

  const reviewStale = !!review && !sameTerms(review.quote, quote)
  const reviewExpired = !!review && now >= Date.parse(review.quote.expiresAt)
  const requestLapsed = !!review?.request && now >= review.request.expiresAt * 1000

  return (
    <View testID="offer-builder" style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <H2>Prepare an offer</H2>
        <Body muted>Scan the QR on the borrower’s phone, then approve fresh terms.</Body>
      </View>

      {scanning ? (
        <View testID="offer-scanner" style={{ gap: space.s }}>
          <Body muted>Point the camera at the QR on the borrower&apos;s screen.</Body>
          <QrScanner
            onScan={onScan}
            purpose="The camera reads the borrower's request QR on this phone only. Nothing is recorded."
          />
          <Button
            testID="offer-scan-cancel"
            title="Cancel scan"
            variant="ghost"
            icon={X}
            onPress={() => setScanning(false)}
          />
        </View>
      ) : (
        <Button
          testID="offer-scan"
          title="Scan borrower request"
          variant={trimmed ? 'secondary' : 'primary'}
          icon={QrCode}
          fill
          disabled={locked}
          onPress={() => {
            setScanError(null)
            setScanning(true)
          }}
        />
      )}

      {scanError ? (
        <View testID="offer-scan-error">
          <Notice tone="error" title={scanError.title}>
            {`${scanError.message} The form was not changed.`}
          </Notice>
        </View>
      ) : null}

      {verified ? (
        <View testID="offer-request-verified" style={{ gap: 2 }}>
          <Badge tone={requestExpired ? 'negative' : 'positive'} icon={BadgeCheck}>
            {requestExpired ? 'Borrower request expired' : 'Verified borrower request'}
          </Badge>
          <Caption muted style={tabular}>
            {`Signed by ${shortAddress(verified.wallet, 6)} for ${verified.assetId}, ${verified.termHours} hours · ` +
              (requestExpired ? 'expired' : `valid ${formatDuration(verified.expiresAt * 1000 - now)}`)}
          </Caption>
        </View>
      ) : null}

      <TextInput
        testID="offer-borrower"
        value={borrower}
        onChangeText={(text) => {
          // A manual edit means the wallet no longer comes from the verified request.
          setBorrower(text)
          setVerified(null)
        }}
        placeholder="Borrower wallet address (or scan the request)"
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        maxLength={44}
        accessibilityLabel="Borrower wallet address"
        editable={!locked}
        style={{
          ...typeScale.body,
          minHeight: 52,
          paddingHorizontal: space.m,
          borderRadius: radius.m,
          borderWidth: 1,
          borderColor: colors.control,
          color: colors.text,
          backgroundColor: colors.surface,
        }}
      />
      <TermPicker
        value={termHours}
        onChange={(hours) => {
          if (hours === termHours) return
          setTermHours(hours)
          setVerified(null)
        }}
        disabled={locked}
      />
      {query.isPending ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator color={colors.accent} />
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
      ) : review ? (
        <View testID="offer-approval" style={{ gap: space.l }}>
          <Section title="Approve this offer · fresh terms">
            <View style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>
              <ApprovalRow
                label="Deposit the borrower locks"
                value={`${formatUnits(review.quote.principalRaw, review.quote.decimals)} ${review.quote.testAsset}`}
                detail={`${review.quote.principalRaw} atomic units · valueless devnet practice token · policy ${review.quote.policyVersion}`}
                testID="approval-principal"
              />
              <Divider />
              <ApprovalRow
                label="Borrower wallet (refund goes here)"
                value={review.borrower}
                testID="approval-wallet"
              />
              <Caption testID="approval-source" muted style={{ paddingBottom: space.s }}>
                {review.request
                  ? `From the verified borrower request (asked for ${review.request.termHours} hours).`
                  : 'Entered manually. Confirm the address with the borrower.'}
              </Caption>
              <Divider />
              <ApprovalRow label="Term" value={`${review.termHours} hours from locking`} testID="approval-term" />
              <Divider />
              <ApprovalRow
                label="Offer expires"
                value={`${formatUtc(review.quote.expiresAt)} (${reviewExpired ? 'expired' : `in ${formatDuration(Date.parse(review.quote.expiresAt) - now)}`})`}
                testID="approval-expiry"
              />
              <Caption muted style={{ paddingVertical: space.s }}>
                {`Item ${item.assetId} · desk ${item.deskId} · Solana devnet`}
              </Caption>
            </View>
          </Section>
          {reviewStale || reviewExpired || requestLapsed ? (
            <View testID="offer-review-stale" style={{ gap: space.s }}>
              <Notice
                tone="warn"
                title={reviewStale ? 'Terms changed' : requestLapsed ? 'Request expired' : 'Quote expired'}
              >
                {requestLapsed
                  ? "The borrower's request expired. Scan a new request before approving."
                  : 'These terms are no longer current. Review fresh terms before approving.'}
              </Notice>
            </View>
          ) : null}
          <View style={{ gap: space.m }}>
            <SignSummary
              action="Create offer for this borrower"
              amount={formatUnits(review.quote.principalRaw, review.quote.decimals)}
              token={`${review.quote.testAsset} · the deposit they lock`}
              detail="Your signature moves no tokens. The borrower locks the deposit with their own signature."
            />
            <Button
              testID="offer-create"
              title="Approve and create offer"
              icon={FilePlus2}
              fill
              loading={status.kind === 'sending'}
              disabled={status.kind !== 'idle' || reviewStale || reviewExpired || requestLapsed}
              onPress={() => void create(review)}
            />
            <Button
              testID="offer-edit"
              title="Back to edit"
              variant="ghost"
              icon={Pencil}
              disabled={status.kind !== 'idle'}
              onPress={() => setReview(null)}
            />
            <Caption testID="offer-reason" muted>
              Your wallet shows the transaction. The borrower then reviews and locks the deposit themselves.
            </Caption>
          </View>
        </View>
      ) : (
        <View style={{ gap: space.s }}>
          <Button
            testID="offer-review"
            title="Get fresh terms and review"
            icon={ClipboardCheck}
            fill
            loading={reviewing}
            disabled={!canReview}
            onPress={() => void prepare()}
          />
          <Caption testID="offer-reason" muted>
            {blockers[0] ?? 'Fetches fresh CoinGecko-based terms. Nothing is signed until you approve them.'}
          </Caption>
        </View>
      )}
    </View>
  )
}

function ApprovalRow({
  label,
  value,
  detail,
  testID,
}: {
  label: string
  value: string
  detail?: string
  testID?: string
}) {
  const { space } = useTheme()
  return (
    <View testID={testID} style={{ gap: 2, paddingVertical: space.s }}>
      <Caption muted>{label}</Caption>
      <BodyStrong style={tabular} selectable>
        {value}
      </BodyStrong>
      {detail ? (
        <Caption muted style={tabular}>
          {detail}
        </Caption>
      ) : null}
    </View>
  )
}
