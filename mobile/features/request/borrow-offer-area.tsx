import { PenLine, QrCode, RefreshCw, RotateCcw, Wallet, X } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { NextUp, SignSummary } from '@/components/sign-summary'
import { Body, Button, Caption, Divider, Field, H2, Mono, Notice } from '@/components/ui'
import { DESKS, TermHours } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { OfferPanel } from '@/features/borrow/offer-panel'
import { useChain } from '@/features/chain/use-chain'
import { DeskCode } from '@/features/intake/desk-code'
import { useActiveLoan } from '@/features/loan/use-loan'
import { useReportStage } from '@/features/session/flow-sessions'
import { Quote, SignGate } from '@/features/quote/quote'
import { returnErrorCode } from '@/features/return/return-program'
import { useAppActive } from '@/utils/use-app-active'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatDuration, formatUtc, useNow } from '@/utils/use-now'
import {
  BorrowRequestChallenge,
  createBorrowRequest,
  finishBorrowRequest,
  VerifiedBorrowRequest,
} from './borrow-request'
import { RequestQr } from './request-qr'

/** Foreground polling cadence while the borrower waits for the desk. */
export const OFFER_POLL_MS = 5_000
/** After the request expires, the worker may still be confirming an offer made from it. Polling stops after this. */
export const OFFER_GRACE_MS = 2 * 60_000

type State =
  | { kind: 'idle'; notice?: { tone: 'info' | 'warn' | 'error'; text: string } }
  | { kind: 'review'; challenge: BorrowRequestChallenge; epoch: number }
  | { kind: 'signing'; challenge: BorrowRequestChallenge; epoch: number }
  | { kind: 'showing'; request: VerifiedBorrowRequest; epoch: number }

/**
 * The borrower's offer area on Borrow. With no offer for this wallet yet, the borrower can show a signed borrowing
 * request QR for the desk to scan, then waits here: the matching onchain offer is detected on this same screen
 * (bounded foreground polling plus "Check for offer"), with no rescan. Funding always goes through the existing
 * offer review and its own separate transaction signature.
 */
export function BorrowOfferArea({
  item,
  term,
  quote,
  gate,
  refreshing,
  pollMs = OFFER_POLL_MS,
}: {
  item: DeskCode
  term: TermHours
  quote?: Quote
  gate: SignGate
  refreshing: boolean
  /** Foreground polling cadence; the screen uses the default. */
  pollMs?: number
}) {
  const gateway = useChain()
  const wallet = useSeekerWallet()
  const address = wallet.account?.address
  const now = useNow()
  const active = useAppActive()
  const [state, setState] = useState<State>({ kind: 'idle' })
  const busy = useRef(false)

  // The request is bound to this wallet, desk, item and term. Any change voids it (and stops polling).
  const binding = JSON.stringify([address, item.deskId, item.assetId, term])
  const latest = useRef({ binding, epoch: 0, wallet })
  const epoch = latest.current.epoch + Number(latest.current.binding !== binding)
  latest.current = { binding, epoch, wallet }
  useEffect(() => {
    setState((s) =>
      s.kind !== 'idle' && s.epoch !== epoch
        ? {
            kind: 'idle',
            notice: {
              tone: 'warn',
              text: 'The wallet or the requested term changed, so the request was cancelled. Show a new one.',
            },
          }
        : s,
    )
  }, [epoch])

  const showing = state.kind === 'showing' ? state.request : null
  const pollUntil = showing ? showing.expiresAt * 1000 + OFFER_GRACE_MS : 0
  const probe = useActiveLoan(gateway ? item : null)
  const offer = probe.data?.loan ?? null
  const matched =
    !!offer &&
    !!address &&
    offer.status === 'OFFERED' &&
    offer.borrower === address &&
    offer.deskId === item.deskId &&
    offer.assetId === item.assetId
  const taken = offer?.status === 'ACTIVE'
  const waiting = !!showing && !matched && !taken
  const polling = waiting && active && now < pollUntil
  // A second observer of the same query only adds the interval; React Query stops it when this unmounts.
  useActiveLoan(gateway && polling ? item : null, { refetchInterval: polling ? pollMs : false })
  useReportStage(
    matched
      ? 'Offer received · review and lock your deposit'
      : waiting
        ? 'Waiting for desk staff to scan your request'
        : state.kind === 'review' || state.kind === 'signing'
          ? 'Sign your borrowing request'
          : taken && offer?.borrower === address
            ? 'Deposit locked · return by the due time'
            : 'Show the desk your request',
  )

  function start() {
    if (!address || busy.current) return
    setState({
      kind: 'review',
      epoch,
      challenge: createBorrowRequest({
        wallet: address,
        deskId: item.deskId,
        assetId: item.assetId,
        termHours: term,
        now: Date.now(),
      }),
    })
  }

  async function sign(challenge: BorrowRequestChallenge, challengeEpoch: number) {
    if (
      busy.current ||
      latest.current.epoch !== challengeEpoch ||
      latest.current.wallet.account?.address !== challenge.wallet
    )
      return
    busy.current = true
    setState({ kind: 'signing', challenge, epoch: challengeEpoch })
    try {
      const signed = await latest.current.wallet.signMessages(challenge.bytes)
      if (latest.current.epoch !== challengeEpoch) return
      const result = finishBorrowRequest(challenge, signed, {
        now: Date.now(),
        wallet: latest.current.wallet.account?.address,
      })
      setState(
        result.ok
          ? { kind: 'showing', request: result.request, epoch: challengeEpoch }
          : { kind: 'idle', notice: { tone: 'error', text: `Request not created: ${result.message}` } },
      )
    } catch (error) {
      if (latest.current.epoch !== challengeEpoch) return
      setState({
        kind: 'idle',
        notice:
          returnErrorCode(error) === 'declined'
            ? { tone: 'info', text: 'You cancelled in the wallet. Nothing was signed and no request is shown.' }
            : { tone: 'error', text: `The wallet did not sign: ${formatError(error)}` },
      })
    } finally {
      busy.current = false
    }
  }

  if (!gateway) return <OfferPanel item={item} quote={quote} gate={gate} refreshing={refreshing} />

  if (waiting && showing) {
    return (
      <RequestWaiting
        request={showing}
        now={now}
        polling={polling}
        pollMs={pollMs}
        checking={probe.isFetching}
        error={probe.isError ? formatError(probe.error) : null}
        onCheck={() => void probe.refetch()}
        onNew={start}
        onCancel={() =>
          setState({
            kind: 'idle',
            notice: { tone: 'info', text: 'Request closed. The desk can still use the manual wallet entry.' },
          })
        }
      />
    )
  }

  const canRequest = !probe.isPending && !probe.isError && !matched && !taken
  return (
    <>
      <OfferPanel item={item} quote={quote} gate={gate} refreshing={refreshing} request={matched ? showing : null} />
      {canRequest ? (
        <RequestEntry
          state={state}
          address={address}
          connecting={wallet.busy}
          item={item}
          term={term}
          onConnect={() => void wallet.connect().catch(() => undefined)}
          onStart={start}
          onSign={(c, e) => void sign(c, e)}
          onCancel={() =>
            setState({ kind: 'idle', notice: { tone: 'info', text: 'Request cancelled. Nothing was signed.' } })
          }
        />
      ) : null}
    </>
  )
}

function RequestEntry({
  state,
  address,
  connecting,
  item,
  term,
  onConnect,
  onStart,
  onSign,
  onCancel,
}: {
  state: State
  address: string | undefined
  connecting: boolean
  item: DeskCode
  term: TermHours
  onConnect: () => void
  onStart: () => void
  onSign: (challenge: BorrowRequestChallenge, epoch: number) => void
  onCancel: () => void
}) {
  const { colors, radius, space } = useTheme()
  return (
    <View testID="request-entry" style={{ gap: space.m }}>
      <View style={{ gap: space.xs }}>
        <H2>Show the desk your request</H2>
        <Body muted>
          {`A signed QR with your wallet, ${item.assetId} and ${term} hours, so desk staff do not have to type your address. ` +
            'It reserves nothing, approves no deposit and moves no tokens. The deposit is set by the desk and you sign it separately.'}
        </Body>
      </View>

      {state.kind === 'idle' && state.notice ? (
        <View testID="request-notice">
          <Notice tone={state.notice.tone}>{state.notice.text}</Notice>
        </View>
      ) : null}

      {state.kind === 'review' || state.kind === 'signing' ? (
        <View testID="request-review" style={{ gap: space.m }}>
          <SignSummary
            action="Sign borrowing request"
            amount={null}
            token={null}
            detail="A message signature, not a transaction."
          />
          <Caption muted>Your wallet will ask you to sign exactly this text:</Caption>
          <View
            style={{
              padding: space.m,
              borderRadius: radius.m,
              backgroundColor: colors.elevated,
            }}
          >
            <Mono testID="request-text" selectable>
              {state.challenge.text}
            </Mono>
          </View>
          <Button
            testID="request-sign"
            title="Sign request in wallet"
            icon={PenLine}
            fill
            loading={state.kind === 'signing'}
            disabled={state.kind === 'signing'}
            onPress={() => onSign(state.challenge, state.epoch)}
          />
          <Button
            testID="request-cancel"
            title="Cancel"
            variant="ghost"
            icon={X}
            disabled={state.kind === 'signing'}
            onPress={onCancel}
          />
        </View>
      ) : !address ? (
        <Button
          testID="request-connect"
          title="Connect wallet"
          icon={Wallet}
          fill
          loading={connecting}
          onPress={onConnect}
        />
      ) : (
        <Button testID="request-start" title="Show borrowing request" icon={QrCode} fill onPress={onStart} />
      )}
    </View>
  )
}

/** Largest comfortable scanning size for the request QR on this screen width, within 20 dp gutters. */
function useQrSize() {
  const { width } = useWindowDimensions()
  return Math.max(200, Math.min(320, width - 2 * 20 - 2 * 16))
}

function RequestWaiting({
  request,
  now,
  polling,
  pollMs,
  checking,
  error,
  onCheck,
  onNew,
  onCancel,
}: {
  request: VerifiedBorrowRequest
  now: number
  polling: boolean
  pollMs: number
  checking: boolean
  error: string | null
  onCheck: () => void
  onNew: () => void
  onCancel: () => void
}) {
  const { colors, radius, space } = useTheme()
  const qrSize = useQrSize()
  const expiresAt = request.expiresAt * 1000
  const expired = now >= expiresAt
  return (
    <View testID="request-showing" style={{ gap: space.l }}>
      {expired ? (
        <View testID="request-expired">
          <Notice tone="warn" title="Request expired">
            {polling
              ? 'This QR can no longer be scanned. If the desk already scanned it, their offer can still appear here.'
              : 'No offer arrived for this request. Show a new request, or tap Check for offer if staff just created one.'}
          </Notice>
        </View>
      ) : (
        <View
          style={{
            alignItems: 'center',
            gap: space.s,
            paddingVertical: space.l,
            borderRadius: radius.xl,
            backgroundColor: '#FFFFFF',
            borderWidth: 1,
            borderColor: colors.hairline,
          }}
        >
          <RequestQr code={request.code} size={qrSize} />
          <Caption testID="request-expiry" muted style={tabular}>
            {`Scannable for ${formatDuration(expiresAt - now)} · Solana devnet`}
          </Caption>
        </View>
      )}

      <View testID="request-waiting" style={{ gap: space.s }}>
        <NextUp who="Desk staff" action="Scan this code with the desk phone" waiting={polling} testID="request-next" />
        <Body muted>
          Waiting for the desk. Their offer appears here with the exact deposit. Nothing is signed until you review it.
        </Body>
        <Caption testID="request-poll" muted>
          {polling
            ? `Checking for an offer every ${Math.max(1, Math.round(pollMs / 1000))} s while this request is open.`
            : 'Automatic checks stopped.'}
        </Caption>
        {error ? (
          <Caption testID="request-check-error" muted>{`Last check failed: ${error}. Still waiting.`}</Caption>
        ) : null}
      </View>

      <View>
        <Field label="Wallet" value={shortAddress(request.wallet, 6)} />
        <Divider />
        <Field label="Item" value={`${request.assetId} · ${DESKS[request.deskId]?.returnPoint ?? request.deskId}`} />
        <Divider />
        <Field label="Requested term" value={`${request.termHours} hours`} testID="request-term" />
        {expired ? (
          <>
            <Divider />
            <Field label="Expired" value={formatUtc(new Date(expiresAt).toISOString())} testID="request-expiry" />
          </>
        ) : null}
      </View>
      <Caption muted>
        This request shows only your wallet and the term you want. It does not reserve the unit, approve a deposit or
        move tokens.
      </Caption>

      <View style={{ gap: space.s }}>
        <Button
          testID="check-offer"
          title="Check for offer"
          variant="secondary"
          icon={RefreshCw}
          fill
          loading={checking}
          onPress={onCheck}
        />
        {expired ? (
          <Button testID="request-new" title="Show a new request" variant="ghost" icon={RotateCcw} onPress={onNew} />
        ) : null}
        <Button testID="request-close" title="Close request" variant="ghost" icon={X} onPress={onCancel} />
      </View>
    </View>
  )
}
