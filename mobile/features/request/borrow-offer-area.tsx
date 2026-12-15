import { Hourglass, PenLine, QrCode, RefreshCw, RotateCcw, Wallet, X } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Badge, Body, BodyStrong, Button, Caption, Card, Code, Label, Notice } from '@/components/ui'
import { DESKS, TermHours } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { OfferPanel } from '@/features/borrow/offer-panel'
import { useChain } from '@/features/chain/use-chain'
import { DeskCode } from '@/features/intake/desk-code'
import { useActiveLoan } from '@/features/loan/use-loan'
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
  const { space } = useTheme()
  return (
    <View testID="request-entry">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <QrCode size={18} />
          <Label>Borrowing request for the desk</Label>
        </View>
        <Body muted>
          {`Show desk staff a signed QR with your wallet, ${item.assetId} and ${term} hours, so they do not have to type your address. ` +
            'It reserves nothing, approves no deposit and moves no tokens. The deposit is set by the desk and you sign it separately.'}
        </Body>

        {state.kind === 'idle' && state.notice ? (
          <View testID="request-notice">
            <Notice tone={state.notice.tone}>{state.notice.text}</Notice>
          </View>
        ) : null}

        {state.kind === 'review' || state.kind === 'signing' ? (
          <View testID="request-review" style={{ gap: space.s }}>
            <Caption muted>Your wallet will ask you to sign exactly this text:</Caption>
            <Code testID="request-text" selectable>
              {state.challenge.text}
            </Code>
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
            variant="secondary"
            icon={Wallet}
            fill
            loading={connecting}
            onPress={onConnect}
          />
        ) : (
          <Button
            testID="request-start"
            title="Show borrowing request"
            variant="secondary"
            icon={QrCode}
            fill
            onPress={onStart}
          />
        )}
      </Card>
    </View>
  )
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
  const { space } = useTheme()
  const expiresAt = request.expiresAt * 1000
  const expired = now >= expiresAt
  return (
    <View testID="request-showing" style={{ gap: space.l }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s }}>
          <Label muted>Borrowing request</Label>
          <Badge tone="practice">Signed request · not a deposit</Badge>
        </View>
        {expired ? (
          <View testID="request-expired">
            <Notice tone="warn" title="Request expired">
              {polling
                ? 'This QR can no longer be scanned. If the desk already scanned it, their offer can still appear here.'
                : 'No offer arrived for this request. Show a new request, or tap Check for offer if staff just created one.'}
            </Notice>
          </View>
        ) : (
          <RequestQr code={request.code} />
        )}
        <Row label="Wallet" value={shortAddress(request.wallet, 6)} />
        <Row
          label="Item"
          value={`${request.assetId} · desk ${request.deskId} (${DESKS[request.deskId]?.returnPoint ?? request.deskId})`}
        />
        <Row label="Requested term" value={`${request.termHours} hours`} testID="request-term" />
        <Caption testID="request-expiry" muted style={tabular}>
          {expired
            ? `Expired ${formatUtc(new Date(expiresAt).toISOString())}`
            : `Scannable for ${formatDuration(expiresAt - now)} · Solana devnet`}
        </Caption>
        <Caption muted>
          This request shows only your wallet and the term you want. It does not reserve the unit, approve a deposit or
          move tokens.
        </Caption>
      </Card>

      <View testID="request-waiting" style={{ gap: space.s }}>
        <Notice tone="info" title="Waiting for the desk">
          Ask desk staff to scan this code. Their offer appears here with the exact deposit. Nothing is signed until you
          review it.
        </Notice>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          {polling ? <ActivityIndicator /> : <Hourglass size={16} />}
          <Caption testID="request-poll" muted>
            {polling
              ? `Checking for an offer every ${Math.max(1, Math.round(pollMs / 1000))} s while this screen is open.`
              : 'Automatic checks stopped.'}
          </Caption>
        </View>
        {error ? (
          <Caption testID="request-check-error" muted>{`Last check failed: ${error}. Still waiting.`}</Caption>
        ) : null}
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

function Row({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View testID={testID} style={{ gap: 2, paddingVertical: 2 }}>
      <Label muted>{label}</Label>
      <BodyStrong style={tabular}>{value}</BodyStrong>
    </View>
  )
}
