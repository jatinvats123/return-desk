import { useQueryClient } from '@tanstack/react-query'
import { Lock, RefreshCw } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Reveal } from '@/components/reveal'
import { SignSummary } from '@/components/sign-summary'
import { Body, Button, Caption, Divider, Field, Notice, Section } from '@/components/ui'
import { DESKS } from '@/constants/desk-config'
import { useTheme } from '@/constants/theme'
import { FundOutcome } from '@/features/chain/chain-gateway'
import { useChain, useChainActionsEnabled, useChainSender } from '@/features/chain/use-chain'
import { DeskCode } from '@/features/intake/desk-code'
import { Loan } from '@/features/loan/loan'
import { useActiveLoan } from '@/features/loan/use-loan'
import { Quote, SignGate } from '@/features/quote/quote'
import { returnErrorCode } from '@/features/return/return-program'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'
import { formatUtc, useNow } from '@/utils/use-now'
import { compareOfferToQuote } from './offer-terms'
import { ShowPassButton } from '@/features/pass/show-pass-button'
import type { VerifiedBorrowRequest } from '@/features/request/borrow-request'

type Status =
  | { kind: 'idle'; notice?: string }
  | { kind: 'sending' }
  | { kind: 'done'; reviewed: Loan; outcome: FundOutcome }
  | { kind: 'checking' }

/**
 * Borrower funding: shows the exact onchain offer (what the wallet signs) beside the live quote, with chain,
 * program, worker, mint and destination. A worker's unexpired onchain offer binds the terms. A later
 * advisory quote cannot change them. The gateway re-reads and checks the reviewed digest before signing.
 */
export function OfferPanel({
  item,
  quote,
  request,
}: {
  item: DeskCode
  quote?: Quote
  gate: SignGate
  refreshing: boolean
  /** The borrower's own verified request this offer answers, so any change the desk made is spelled out. */
  request?: VerifiedBorrowRequest | null
}) {
  const { colors, space } = useTheme()
  const gateway = useChain()
  const actions = useChainActionsEnabled()
  const sender = useChainSender()
  const { account } = useSeekerWallet()
  const now = useNow()
  const loan = useActiveLoan(gateway ? item : null)
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const busy = useRef(false)

  if (!gateway) {
    return (
      <View testID="offer-unavailable">
        <Notice tone="info" title="Devnet program not connected">
          Locking a real devnet deposit is off in this build. You can still review the terms and sign the practice
          check-in below.
        </Notice>
      </View>
    )
  }
  if (loan.isPending) {
    return (
      <View testID="offer-loading" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <ActivityIndicator color={colors.accent} />
        <Body muted>Reading the onchain offer…</Body>
      </View>
    )
  }
  if (loan.isError) {
    return (
      <View testID="offer-error">
        <Notice tone="error" title="Could not read the offer">
          {`${formatError(loan.error)} Nothing can be signed until it is read.`}
        </Notice>
      </View>
    )
  }

  const offer = loan.data?.loan ?? null
  const mine = !!offer && !!account && offer.borrower === account.address

  if (status.kind === 'done' && status.outcome.kind === 'active' && status.reviewed.borrower === account?.address) {
    return (
      <Reveal testID="fund-active" style={{ gap: space.s }}>
        <Notice
          tone={status.outcome.verified ? 'success' : 'warn'}
          title={status.outcome.verified ? 'Deposit locked' : 'Active onchain · balance review'}
        >
          {`Due back ${formatUtc(status.outcome.loan.dueAt!)} at ${DESKS[item.deskId]?.returnPoint}. ${status.outcome.detail}`}
        </Notice>
        <ShowPassButton loan={status.outcome.loan} />
      </Reveal>
    )
  }

  if (!offer) {
    return (
      <View testID="offer-none" style={{ gap: space.s }}>
        <Notice tone="info" title="No offer yet">
          {account
            ? `Desk staff prepare each deposit offer for one wallet. Show them your borrowing request below, or ask them to type ${shortAddress(account.address, 6)} for ${item.assetId}.`
            : 'Connect your wallet, then ask desk staff to prepare an offer.'}
        </Notice>
        {account ? (
          <Button
            testID="check-offer"
            title="Check for offer"
            variant="ghost"
            icon={RefreshCw}
            loading={loan.isFetching}
            onPress={() => void loan.refetch()}
          />
        ) : null}
      </View>
    )
  }
  if (offer.status === 'ACTIVE') {
    return (
      <View testID="offer-taken">
        <Notice tone="info" title={mine ? 'You have this unit' : 'Already lent out'}>
          {mine
            ? `Return it at ${DESKS[item.deskId]?.returnPoint} by ${formatUtc(offer.dueAt!)}.`
            : 'This unit is out on another loan, so it cannot be funded now. You can still sign the practice check-in below, or see a real return in Practice.'}
        </Notice>
      </View>
    )
  }
  if (!mine) {
    return (
      <View testID="offer-other">
        <Notice tone="warn" title="This offer is for another wallet">
          {account
            ? `The offer names ${shortAddress(offer.borrower ?? '', 6)}, not your connected wallet. Nothing can be signed.`
            : 'Connect the wallet the desk prepared this offer for.'}
        </Notice>
      </View>
    )
  }

  const mismatches = quote ? compareOfferToQuote(offer, quote, gateway.config) : []
  const blockers: string[] = []
  if (!actions) blockers.push('Signing is disabled for this devnet configuration.')
  if (quote?.mode === 'replay') blockers.push('Exit the practice replay to sign the staff-approved offer.')
  if (!offer.quoteExpiresAt || Date.parse(offer.quoteExpiresAt) <= now)
    blockers.push('The staff-approved offer expired. Ask staff to prepare a new offer.')
  const ready = blockers.length === 0 && status.kind === 'idle'

  async function fund(shown: Loan) {
    if (busy.current || !ready || !shown.quoteExpiresAt || Date.parse(shown.quoteExpiresAt) <= Date.now()) return
    busy.current = true
    setStatus({ kind: 'sending' })
    try {
      const outcome = await gateway!.fundOffer(shown, sender)
      setStatus({ kind: 'done', reviewed: shown, outcome })
    } catch (error) {
      const code = returnErrorCode(error)
      setStatus({
        kind: 'idle',
        notice:
          code === 'declined'
            ? 'You declined in the wallet. Nothing was signed and the offer stays unfunded.'
            : code === 'rejected'
              ? `Not sent: ${formatError(error)}`
              : `Could not verify the request. Check this loan before trying again: ${formatError(error)}`,
      })
    } finally {
      busy.current = false
      await queryClient.invalidateQueries({ queryKey: ['loan'] })
    }
  }

  async function recheck(shown: Loan) {
    if (busy.current) return
    busy.current = true
    setStatus({ kind: 'checking' })
    try {
      const read = await gateway!.client.getLoan(shown.assetId, shown.loanId)
      if (read?.status === 'ACTIVE' && read.termsDigest === shown.termsDigest) {
        setStatus({
          kind: 'done',
          reviewed: shown,
          outcome: {
            kind: 'active',
            loan: { ...read, cluster: 'devnet' },
            verified: false,
            detail: 'Confirmed ACTIVE onchain. This check did not compare the exact token deltas.',
          },
        })
      } else {
        setStatus({
          kind: 'done',
          reviewed: shown,
          outcome: {
            kind: 'pending',
            loan: read ? { ...read, cluster: 'devnet' } : null,
            detail: `Last finalized status: ${read?.status ?? 'unreadable'}. The submission outcome is still unknown.`,
          },
        })
      }
    } catch (error) {
      setStatus({
        kind: 'done',
        reviewed: shown,
        outcome: { kind: 'pending', loan: null, detail: `Could not read: ${formatError(error)}` },
      })
    } finally {
      busy.current = false
    }
  }

  const symbol = gateway.testAssetForMint(offer.mint!)
  const amount = formatUnits(offer.principalRaw, offer.decimals)
  const units = `${amount} ${symbol}`
  const vault = gateway.client.vaultAddress(gateway.client.loanAddress(offer.assetId, offer.loanId)).toBase58()

  return (
    <View testID="offer-panel" style={{ gap: space.l }}>
      <Section title="Onchain offer · what your wallet signs">
        <View style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>
          <Field
            label="Deposit to lock"
            value={units}
            strong
            testID="offer-principal"
            detail={`${offer.principalRaw} atomic units`}
          />
          <Divider />
          <Field label="Back on return" value={`The same ${units}`} />
          <Divider />
          <Field
            label="Term"
            value={`${offer.termHours} hours from locking`}
            detail={`Offer expires ${formatUtc(offer.quoteExpiresAt!)} (chain time)`}
          />
          <Divider />
          <Field label="Refund destination" value={`Your wallet ${shortAddress(offer.borrower!, 6)}`} />
          <Divider />
          <Field label="Network" value="Solana devnet (genesis pinned)" />
          <Divider />
          <Field label="Program" value={shortAddress(offer.programId!, 6)} />
          <Divider />
          <Field label="Desk worker (authority)" value={shortAddress(offer.worker!, 6)} />
          <Divider />
          <Field label="Test token mint" value={`${symbol} · ${shortAddress(offer.mint!, 6)}`} />
          <Divider />
          <Field label="Locked in loan vault" value={shortAddress(vault, 6)} />
          <Caption muted style={{ paddingVertical: space.s }}>
            Policy {offer.policyVersion} · terms {shortAddress(offer.termsDigest!, 6)}
          </Caption>
        </View>
      </Section>

      {request ? <RequestComparison offer={offer} request={request} units={units} /> : null}

      {mismatches.length ? (
        <View testID="offer-mismatch">
          <Notice tone="info" title="The latest estimate differs from the staff offer">
            {'The wallet uses the staff-approved terms above.\n' +
              mismatches.map((m) => `${m.field}: quote ${m.shown}, onchain ${m.onchain}`).join('\n')}
          </Notice>
        </View>
      ) : null}

      {status.kind === 'idle' && status.notice ? (
        <View testID="fund-notice">
          <Notice tone="info">{status.notice}</Notice>
        </View>
      ) : null}

      {status.kind === 'done' && status.outcome.kind === 'pending' ? (
        <View testID="fund-pending" style={{ gap: space.s }}>
          <Notice tone="warn" title="Pending · not confirmed">
            {status.outcome.detail}
          </Notice>
          <Button
            testID="fund-check"
            title="Check status"
            variant="secondary"
            icon={RefreshCw}
            fill
            onPress={() => void recheck(status.reviewed)}
          />
        </View>
      ) : (
        <View style={{ gap: space.m }}>
          <SignSummary
            action="Lock deposit in the loan vault"
            amount={amount}
            token={`${symbol} · valueless test token`}
            detail={`Comes back to ${shortAddress(offer.borrower!, 6)} when desk staff confirm the return.`}
          />
          <Button
            testID="fund-offer"
            title="Lock deposit and borrow"
            icon={Lock}
            fill
            loading={status.kind === 'sending' || status.kind === 'checking'}
            disabled={!ready}
            onPress={() => void fund(offer)}
          />
          <Caption testID="fund-reason" muted>
            {blockers[0] ?? 'Your wallet shows the transaction. Sign only if it matches these terms.'}
          </Caption>
        </View>
      )}
    </View>
  )
}

/** States plainly what the desk committed against what the borrower asked for. The request never carried an amount. */
function RequestComparison({ offer, request, units }: { offer: Loan; request: VerifiedBorrowRequest; units: string }) {
  const changed = offer.termHours !== request.termHours
  return (
    <View testID="offer-vs-request">
      <Notice
        tone={changed ? 'warn' : 'success'}
        title={changed ? 'Changed from your request' : 'Offer received for your request'}
      >
        {(changed
          ? `Term: the desk offered ${offer.termHours} hours; you asked for ${request.termHours} hours. Sign only if you accept ${offer.termHours} hours.`
          : `Term: ${offer.termHours} hours, as you asked.`) +
          `\nDeposit: ${units}, set by the desk from fresh CoinGecko-based terms. Your request named no amount.`}
      </Notice>
    </View>
  )
}
