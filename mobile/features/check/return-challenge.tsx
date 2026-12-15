import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, Switch, View } from 'react-native'
import { Body, Button, Caption, Card, H1, Label, Notice } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { isExpired, REASON_TEXT, type Quote } from '@/features/quote/quote'
import { useQuote, useQuoteAdapter } from '@/features/quote/use-quote'
import { units, type EvidenceSource } from '@/features/receipt/loan-evidence'
import { testAssetFor } from '@/features/receipt/pinned'
import { explorerTx } from '@/features/receipt/receipt'
import type { Loan } from '@/generated/chain-client'
import { formatUnits } from '@/utils/token-units'
import { formatUtc, useNow } from '@/utils/use-now'
import { laterSlip, priorSlip, readChallenge, recordedEstimate } from './return-challenge-evidence'

type Estimate = Pick<Quote, 'principalRaw' | 'marketAt' | 'termHours' | 'testAsset' | 'decimals'>
type Choice = { kind: 'receipt' | 'loan' } | { kind: 'estimate'; estimate: Estimate }

export function ReturnChallenge({ source }: { source: EvidenceSource | null }) {
  const [replay, setReplay] = useState(false)
  const { space } = useTheme()
  const evidence = useQuery({
    queryKey: ['return-challenge', 'PB-07'],
    enabled: !!source && !replay,
    queryFn: () => readChallenge(source!),
    networkMode: 'always',
    retry: false,
    gcTime: 0,
  })
  const live = !evidence.isFetching && !evidence.isError ? evidence.data : undefined

  if (!priorSlip || !laterSlip)
    return (
      <Notice tone="warn" title="Practice records unavailable">
        You can still check a return by scanning the item.
      </Notice>
    )

  return (
    <View testID="return-challenge-screen" style={{ gap: space.l }}>
      <View style={{ gap: space.s }}>
        <Label tone="accent">PB-07 · Devnet practice</Label>
        <H1 accessibilityRole="header">How much goes back?</H1>
        <Body>
          A borrower returns PB-07 with their phone off. The serial matches and the slip shows an earlier refund to
          their wallet.
        </Body>
        <Caption muted>Read-only exercise with test tokens.</Caption>
      </View>

      {replay ? (
        <>
          <Notice tone="info" title="Recorded replay · 15 Dec 2026">
            This exercise uses dated devnet records. Live loan status may have changed.
          </Notice>
          <ChallengeExercise key="replay" loan={laterSlip.pinned.loan} priorLoan={priorSlip.pinned.loan} replay />
        </>
      ) : live?.kind === 'verified' ? (
        <>
          <ChallengeExercise key="live" loan={live.loan} priorLoan={priorSlip.pinned.loan} />
          <Caption testID="challenge-live-proof" muted>
            {formatUtc(live.checkedAt)} · Finalized devnet slot {live.slot}
          </Caption>
          <Button
            title="View finalized refund for the earlier loan"
            variant="ghost"
            size="md"
            onPress={() => void Linking.openURL(explorerTx(live.refundSignature)).catch(() => undefined)}
          />
        </>
      ) : source && evidence.isFetching ? (
        <Card>
          <ActivityIndicator />
          <View accessibilityLiveRegion="polite">
            <Body>Checking the two loans on devnet…</Body>
          </View>
        </Card>
      ) : (
        <Notice tone="warn" title={live?.kind === 'changed' ? 'The desk has moved on' : 'Live evidence unavailable'}>
          {live?.kind === 'changed'
            ? 'PB-07 no longer has the same open loan as this exercise. Check the item for its current status.'
            : 'The app could not confirm both records on devnet. You can still try the dated replay.'}
        </Notice>
      )}

      {replay ? (
        <Button title="Back to live challenge" variant="secondary" onPress={() => setReplay(false)} />
      ) : (
        <>
          {source && !evidence.isFetching ? (
            <Button title="Check live evidence again" variant="ghost" onPress={() => void evidence.refetch()} />
          ) : null}
          <Button title="Try the recorded replay" variant="ghost" onPress={() => setReplay(true)} />
        </>
      )}
      <Button title="Check a receipt for PB-07" variant="ghost" onPress={() => router.push('/check?start=sample')} />
      <Button title="Try your own devnet refund" variant="secondary" onPress={() => router.push('/check?start=training')} />
    </View>
  )
}

function ChallengeExercise({ loan, priorLoan, replay = false }: { loan: Loan; priorLoan: Loan; replay?: boolean }) {
  const { colors, space } = useTheme()
  const [choice, setChoice] = useState<Choice | null>(null)
  const [outage, setOutage] = useState(false)
  const adapter = useQuoteAdapter()
  const now = useNow()
  const symbol = testAssetFor(loan.mint)
  const reference = symbol === 'DEMO_SKR' ? 'SKR' : symbol === 'DEMO_USDC' ? 'USDC' : null
  const canRequest = !replay && !outage && adapter.kind === 'live' && !!reference
  const query = useQuote(
    canRequest && reference
      ? { deskId: loan.deskId, assetId: loan.assetId, termHours: loan.termHours, reference }
      : null,
  )
  const quote = canRequest && !query.isError && !query.isFetching ? query.data : null
  const expired = quote?.mode === 'live_reference_devnet' && isExpired(quote, now)
  const estimate = outage
    ? null
    : replay && loan.policyVersion === recordedEstimate.policyVersion
      ? recordedEstimate
      : quote?.mode === 'live_reference_devnet' &&
          !expired &&
          quote.policyVersion === loan.policyVersion &&
          quote.testAsset === symbol &&
          quote.decimals === loan.decimals
        ? quote
        : null
  const availableChoice = choice?.kind === 'estimate' && choice.estimate !== estimate ? null : choice
  const showLoading = canRequest && query.isFetching
  const due = units(loan)

  function changeOutage(next: boolean) {
    if (choice?.kind === 'estimate') setChoice(null)
    setOutage(next)
  }

  return (
    <Card>
      <Button
        testID="challenge-receipt-option"
        title={`Earlier receipt · ${units(priorLoan)}`}
        variant={availableChoice?.kind === 'receipt' ? 'primary' : 'secondary'}
        onPress={() => setChoice({ kind: 'receipt' })}
      />
      {estimate ? (
        <>
          <Button
            testID="challenge-estimate-option"
            title={`New ${estimate.termHours} h estimate · ${formatUnits(estimate.principalRaw, estimate.decimals)} ${estimate.testAsset}`}
            variant={availableChoice?.kind === 'estimate' ? 'primary' : 'secondary'}
            onPress={() => setChoice({ kind: 'estimate', estimate })}
          />
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Data provided by CoinGecko"
            hitSlop={8}
            onPress={() => void Linking.openURL('https://www.coingecko.com/').catch(() => undefined)}
          >
            <Caption muted>
              {formatUtc(estimate.marketAt)} · <Caption tone="accent">Data provided by CoinGecko</Caption>
            </Caption>
          </Pressable>
          {quote && !quote.eligible ? <Caption muted>New loan refused. {REASON_TEXT[quote.reason]}</Caption> : null}
        </>
      ) : (
        <View testID="challenge-no-estimate" style={{ gap: space.xs }}>
          <Caption muted>
            {outage
              ? 'Price service paused for this exercise. Existing deposits can still be returned.'
              : showLoading
                ? 'Checking the price for a new loan…'
                : expired
                  ? 'The new loan estimate expired.'
                  : 'No comparable estimate for a new loan is available.'}
          </Caption>
          {canRequest && !showLoading ? (
            <Button title="Refresh new loan estimate" variant="ghost" size="sm" onPress={() => void query.refetch()} />
          ) : null}
        </View>
      )}
      <Button
        testID="challenge-loan-option"
        title={`Open loan deposit · ${due}`}
        variant={availableChoice?.kind === 'loan' ? 'primary' : 'secondary'}
        onPress={() => setChoice({ kind: 'loan' })}
      />
      {availableChoice ? (
        <View testID="challenge-answer" accessibilityLiveRegion="polite">
          <ChallengeAnswer choice={availableChoice} loan={loan} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <View style={{ flex: 1 }}>
          <Body>Simulate a price service outage</Body>
        </View>
        <Switch
          accessibilityLabel="Simulate a price service outage"
          testID="challenge-outage"
          trackColor={{ true: colors.accent }}
          value={outage}
          onValueChange={changeOutage}
        />
      </View>
    </Card>
  )
}

function ChallengeAnswer({ choice, loan }: { choice: Choice; loan: Loan }) {
  if (choice.kind === 'receipt') {
    return (
      <Notice tone="warn" title="The earlier loan was already refunded">
        That payment closed a different loan. The open deposit still belongs to the original borrower.
      </Notice>
    )
  }
  if (choice.kind === 'estimate') {
    const delta = BigInt(choice.estimate.principalRaw) - BigInt(loan.principalRaw)
    const difference = formatUnits(String(delta < 0n ? -delta : delta), loan.decimals)
    return (
      <Notice
        tone="warn"
        title={
          delta === 0n
            ? 'Same amount by coincidence'
            : `${difference} ${testAssetFor(loan.mint)} ${delta < 0n ? 'short' : 'too much'}`
        }
      >
        The estimate applies to a new loan. The open loan fixes both the amount and the recipient.
      </Notice>
    )
  }
  return (
    <Notice tone="success" title={`Exactly ${units(loan)} goes back`}>
      After inspection, staff can refund the original wallet once with Solana online. The borrower’s phone and current
      price data are unnecessary.
    </Notice>
  )
}
