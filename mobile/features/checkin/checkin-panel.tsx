import { BadgeCheck, PenLine, RefreshCw, RotateCcw, Wallet, X } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Reveal } from '@/components/reveal'
import { SignSummary } from '@/components/sign-summary'
import { Badge, Body, Button, Caption, Mono, Notice, Section } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { Quote, SignGate, signGate } from '@/features/quote/quote'
import { returnErrorCode } from '@/features/return/return-program'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUtc } from '@/utils/use-now'
import { CheckInChallenge, createCheckIn, verifyCheckIn } from './checkin'

type State =
  | { kind: 'idle'; notice?: { tone: 'info' | 'warn' | 'error'; text: string }; stale?: boolean }
  | { kind: 'review'; challenge: CheckInChallenge; epoch: number }
  | { kind: 'signing'; challenge: CheckInChallenge; epoch: number }
  | { kind: 'verified'; challenge: CheckInChallenge; epoch: number; signature: string; superseded?: boolean }

/**
 * Practice check-in for any wallet, including a fresh one with no tokens and no role. The visitor reads the exact
 * text first, then signs it in their wallet. Nothing is sent to chain and nothing is paid or refunded.
 */
export function CheckInPanel({
  quote,
  gate,
  onRefresh,
}: {
  quote?: Quote
  gate: SignGate
  /** Fetch fresh terms. Offered when the quote expired while the wallet was open. */
  onRefresh?: () => void
}) {
  const { colors, radius, space } = useTheme()
  const wallet = useSeekerWallet()
  const address = wallet.account?.address
  const [state, setState] = useState<State>({ kind: 'idle' })
  const busy = useRef(false)
  const quoteKey =
    quote &&
    JSON.stringify([
      quote.mode,
      quote.cluster,
      quote.deskId,
      quote.assetId,
      quote.termHours,
      quote.principalRaw,
      quote.testAsset,
      quote.decimals,
      quote.policyVersion,
      quote.marketAt,
      quote.expiresAt,
      quote.eligible,
    ])
  const binding = JSON.stringify([address, quoteKey])
  const latest = useRef({ binding, epoch: 0, wallet })
  const epoch = latest.current.epoch + Number(latest.current.binding !== binding)
  latest.current = { binding, epoch, wallet }

  useEffect(() => {
    setState((s) =>
      // A verified check-in stays exactly as signed when only the market moved: it is never silently re-bound to
      // new terms. It is labelled as signed for earlier terms instead. A different wallet voids it.
      s.kind === 'verified' && s.epoch !== epoch && s.challenge.wallet === latest.current.wallet.account?.address
        ? { ...s, epoch, superseded: true }
        : s.kind !== 'idle' && s.epoch !== epoch
          ? {
              kind: 'idle',
              notice: {
                tone: 'warn',
                text: 'The wallet changed or the quote changed. Start a new check-in to review the current terms.',
              },
            }
          : s,
    )
  }, [epoch])

  function start() {
    if (!quote || !address || !signGate(quote, Date.now()).ok) return
    setState({ kind: 'review', epoch, challenge: createCheckIn({ wallet: address, quote, now: Date.now() }) })
  }

  async function sign(challenge: CheckInChallenge, challengeEpoch: number) {
    if (
      busy.current ||
      latest.current.epoch !== challengeEpoch ||
      latest.current.wallet.account?.address !== challenge.wallet
    )
      return
    busy.current = true
    setState({ kind: 'signing', epoch: challengeEpoch, challenge })
    try {
      if (Date.now() >= Date.parse(challenge.expiresAt)) {
        setState({
          kind: 'idle',
          stale: true,
          notice: { tone: 'warn', text: 'This check-in expired before signing. Review fresh terms first.' },
        })
        return
      }
      const signed = await latest.current.wallet.signMessages(challenge.bytes)
      if (latest.current.epoch !== challengeEpoch) return
      // The wallet sheet can stay open longer than the quote lives. A late signature is never accepted: the visitor
      // reviews fresh terms explicitly and signs again.
      if (Date.now() >= Date.parse(challenge.expiresAt)) {
        setState({
          kind: 'idle',
          stale: true,
          notice: {
            tone: 'warn',
            text: 'The quote expired while your wallet was open, so this signature was not accepted. Review the fresh terms and sign again.',
          },
        })
        return
      }
      const result = verifyCheckIn(challenge, signed, {
        now: Date.now(),
        wallet: latest.current.wallet.account?.address,
      })
      setState(
        result.ok
          ? { kind: 'verified', epoch: challengeEpoch, challenge, signature: result.signature }
          : { kind: 'idle', notice: { tone: 'error', text: `Not verified: ${result.message}` } },
      )
    } catch (error) {
      if (latest.current.epoch !== challengeEpoch) return
      setState({
        kind: 'idle',
        notice:
          returnErrorCode(error) === 'declined'
            ? { tone: 'info', text: 'You cancelled in the wallet. Nothing was signed. You can try again.' }
            : { tone: 'error', text: `The wallet did not sign: ${formatError(error)}` },
      })
    } finally {
      busy.current = false
    }
  }

  const blocked = !address ? 'Connect a wallet first.' : !gate.ok ? gate.reason : null

  return (
    <View testID="checkin">
      <Section title="Practice check-in · optional">
        <View style={{ padding: space.l, gap: space.m }}>
          <Badge tone="practice">Practice · works even if this item is already lent</Badge>
          <Body muted>
            Next step: sign a short, readable message that you saw these terms. It is not a transaction or payment,
            moves no tokens, reserves nothing and gives no staff rights. Any wallet can do it, even an empty one.
          </Body>

          {state.kind === 'idle' && state.notice ? (
            <View testID="checkin-notice" style={{ gap: space.s }}>
              <Notice tone={state.notice.tone}>{state.notice.text}</Notice>
              {state.stale && onRefresh ? (
                <Button
                  testID="checkin-fresh"
                  title="Get fresh terms"
                  variant="secondary"
                  size="md"
                  icon={RefreshCw}
                  onPress={() => {
                    setState({ kind: 'idle' })
                    onRefresh()
                  }}
                />
              ) : null}
            </View>
          ) : null}

          {state.kind === 'review' || state.kind === 'signing' ? (
            <View testID="checkin-review" style={{ gap: space.s }}>
              <View testID="checkin-summary" style={{ gap: 2 }}>
                <Caption muted>{`Wallet ${state.challenge.wallet}`}</Caption>
                <Caption muted>No transaction · no token movement · no staff permission</Caption>
                <Caption
                  muted
                >{`Valid until ${formatUtc(state.challenge.expiresAt)}, never longer than the quote.`}</Caption>
              </View>
              <SignSummary
                action="Sign practice check-in"
                amount={null}
                token={null}
                detail="A message signature, not a transaction."
              />
              <Caption muted>Your wallet will ask you to sign exactly this text:</Caption>
              <View style={{ padding: space.m, borderRadius: radius.m, backgroundColor: colors.elevated }}>
                <Mono testID="checkin-text" selectable>
                  {state.challenge.text}
                </Mono>
              </View>
              <Button
                testID="checkin-sign"
                title="Sign in wallet"
                icon={PenLine}
                fill
                loading={state.kind === 'signing'}
                disabled={state.kind === 'signing'}
                onPress={() => void sign(state.challenge, state.epoch)}
              />
              <Button
                testID="checkin-cancel"
                title="Cancel"
                variant="ghost"
                icon={X}
                disabled={state.kind === 'signing'}
                onPress={() =>
                  setState({ kind: 'idle', notice: { tone: 'info', text: 'Check-in cancelled. Nothing was signed.' } })
                }
              />
            </View>
          ) : state.kind === 'verified' ? (
            <Reveal testID="checkin-verified" style={{ gap: space.s }}>
              {state.superseded ? (
                <View testID="checkin-superseded">
                  <Notice tone="info" title="Signed for earlier terms">
                    Today's quote has changed since you signed. Your signed terms were not replaced. Start a new
                    check-in to sign the current ones.
                  </Notice>
                </View>
              ) : null}
              <Notice tone="success" title="Check-in verified on this phone">
                {`Signed by ${shortAddress(state.challenge.wallet, 6)} for ${state.challenge.assetId}. The ed25519 signature matches the exact text. Not a transaction and not recorded onchain.`}
              </Notice>
              <Caption muted>Signature</Caption>
              <Mono testID="checkin-signature" selectable>
                {state.signature}
              </Mono>
              <Caption
                muted
              >{`Nonce ${state.challenge.nonce} · signed text expired ${formatUtc(state.challenge.expiresAt)}`}</Caption>
              <Button testID="checkin-again" title="New check-in" variant="ghost" icon={RotateCcw} onPress={start} />
            </Reveal>
          ) : !address ? (
            <Button
              testID="checkin-connect"
              title="Connect wallet"
              variant="secondary"
              icon={Wallet}
              fill
              loading={wallet.busy}
              onPress={() => void wallet.connect().catch(() => undefined)}
            />
          ) : (
            <View style={{ gap: space.s }}>
              <Button
                testID="checkin-start"
                title={state.kind === 'idle' && state.notice ? 'Try again' : 'Review check-in'}
                variant="secondary"
                icon={BadgeCheck}
                fill
                disabled={!!blocked}
                onPress={start}
              />
              {blocked ? (
                <Caption testID="checkin-reason" muted>
                  {blocked}
                </Caption>
              ) : null}
            </View>
          )}
        </View>
      </Section>
    </View>
  )
}
