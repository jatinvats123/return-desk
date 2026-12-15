import { Lock, RefreshCw } from 'lucide-react-native'
import { ReactNode, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import {
  Badge,
  Body,
  BodyStrong,
  Button,
  Caption,
  Divider,
  Field,
  Label,
  Notice,
  PressableScale,
  Section,
} from '@/components/ui'
import { UnitHeader } from '@/components/unit-header'
import { DEFAULT_REFERENCE, TERM_HOURS, TermHours } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { DeskCode } from '@/features/intake/desk-code'
import { isExpired, Quote, REASON_TEXT, SignGate, signGate } from '@/features/quote/quote'
import { createFixtureQuoteAdapter } from '@/features/quote/fixture-quote-adapter'
import { useQuote, useQuoteAdapter } from '@/features/quote/use-quote'
import { formatUtc, formatDuration, useNow } from '@/utils/use-now'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'

const COINGECKO_URL = 'https://www.coingecko.com/'

/**
 * Terms for one scanned item. Shows the exact units locked and due back, the term, fee, return point and refund
 * destination. Changing the term discards the previous quote. `onConfirm` is only wired once live signing exists;
 * without it, or for any replay quote, the action stays disabled.
 */
export function BorrowReview({
  item,
  onRescan,
  onConfirm,
  renderAction,
  term,
  onTermChange,
}: {
  item: DeskCode
  /** Optional controlled term (Borrow switches it when the user asks for a fresh quote from the comparison). */
  term?: TermHours
  onTermChange?: (term: TermHours) => void
  onRescan: () => void
  onConfirm?: (quote: Quote) => void
  /** Replaces the default action with the onchain funding panel, given the current quote and its sign gate. */
  renderAction?: (quote: Quote | undefined, gate: SignGate, refreshing: boolean, refresh: () => void) => ReactNode
}) {
  const { colors, space } = useTheme()
  const [ownTerm, setOwnTerm] = useState<TermHours>(term ?? TERM_HOURS[0])
  const termHours = term ?? ownTerm
  const setTermHours = onTermChange ?? setOwnTerm
  const request = { deskId: item.deskId, assetId: item.assetId, termHours, reference: DEFAULT_REFERENCE }
  const live = useQuoteAdapter()
  const [replayAdapter] = useState(() => createFixtureQuoteAdapter())
  // Visitor's choice after a live outage: the labelled replay explains the terms but can never be signed.
  const [showReplay, setShowReplay] = useState(false)
  const query = useQuote(request, showReplay ? replayAdapter : undefined)
  const now = useNow()
  const quote = query.data ?? undefined
  const gate = signGate(quote, now)
  const confirmable = gate.ok && !!onConfirm && !query.isFetching

  return (
    <View style={{ gap: space.l }}>
      <UnitHeader
        assetId={item.assetId}
        deskId={item.deskId}
        detail={`Desk ${item.deskId} · tag ${item.code}`}
        onRescan={onRescan}
      />

      <TermPicker value={termHours} onChange={setTermHours} disabled={query.isFetching} />

      {query.isPending || (query.isFetching && !quote) ? (
        <View testID="quote-loading" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator color={colors.accent} />
          <Body muted>Getting terms for {termHours} hours…</Body>
        </View>
      ) : query.isError ? (
        <View testID="quote-error" style={{ gap: space.s }}>
          <Notice tone="error" title="No terms available">
            {`${formatError(query.error)} Nothing can be signed.`}
          </Notice>
          <Button
            title="Try again"
            variant="secondary"
            size="md"
            icon={RefreshCw}
            onPress={() => void query.refetch()}
          />
          {live.kind === 'live' && !showReplay ? (
            <Button
              testID="quote-show-replay"
              title="View practice replay instead"
              variant="ghost"
              onPress={() => setShowReplay(true)}
            />
          ) : null}
        </View>
      ) : !quote ? (
        <View testID="quote-missing">
          <Notice tone="warn" title="No quote for this item">
            {`There is no quote for ${item.assetId} over ${termHours} hours. Nothing can be signed. Ask desk staff.`}
          </Notice>
        </View>
      ) : (
        <QuoteTerms quote={quote} now={now} onRefresh={() => void query.refetch()} refreshing={query.isFetching} />
      )}

      {showReplay ? (
        <Button
          testID="quote-show-live"
          title="Back to live prices"
          variant="ghost"
          icon={RefreshCw}
          onPress={() => setShowReplay(false)}
        />
      ) : null}

      {renderAction ? (
        renderAction(quote, gate, query.isFetching, () => void query.refetch())
      ) : (
        <View style={{ gap: space.s }}>
          <Button
            testID="confirm-borrow"
            title="Lock deposit and borrow"
            icon={Lock}
            fill
            disabled={!confirmable}
            onPress={() => {
              // Re-check at press time: the quote may have expired since render.
              if (quote && onConfirm && signGate(quote, Date.now()).ok) onConfirm(quote)
            }}
          />
          <Caption testID="confirm-reason" muted>
            {!gate.ok
              ? gate.reason
              : onConfirm
                ? 'Your wallet will show the exact terms before you sign.'
                : 'Live signing is not connected in this build.'}
          </Caption>
        </View>
      )}
    </View>
  )
}

export function TermPicker({
  value,
  onChange,
  disabled,
}: {
  value: TermHours
  onChange: (v: TermHours) => void
  disabled: boolean
}) {
  const { colors, radius, space } = useTheme()
  return (
    <View style={{ gap: space.s }}>
      <Label muted>Borrow for</Label>
      <View
        accessibilityRole="radiogroup"
        style={{
          flexDirection: 'row',
          padding: 4,
          gap: 4,
          borderRadius: radius.m,
          backgroundColor: colors.elevated,
        }}
      >
        {TERM_HOURS.map((hours) => {
          const selected = hours === value
          return (
            <PressableScale
              key={hours}
              testID={`term-${hours}`}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={`${hours} hours`}
              disabled={disabled}
              onPress={() => onChange(hours)}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.s,
                borderWidth: 1,
                borderColor: selected ? colors.accent : 'transparent',
                backgroundColor: selected ? colors.selected : 'transparent',
                opacity: disabled && !selected ? 0.6 : 1,
              }}
            >
              <BodyStrong style={{ color: selected ? colors.accent : colors.muted }}>{hours} hours</BodyStrong>
            </PressableScale>
          )
        })}
      </View>
    </View>
  )
}

export function QuoteTerms({
  quote,
  now,
  onRefresh,
  refreshing,
  borrower,
}: {
  quote: Quote
  now: number
  onRefresh: () => void
  refreshing: boolean
  /** Desk view: the borrower the offer is for. When set, the connected (worker) wallet is never shown as the refund. */
  borrower?: string | null
}) {
  const wallet = useSeekerWallet()
  const { space } = useTheme()
  const units = `${formatUnits(quote.principalRaw, quote.decimals)} ${quote.testAsset}`
  const fee =
    BigInt(quote.feeRaw) === 0n
      ? `0 ${quote.testAsset} (free, sponsored)`
      : `${formatUnits(quote.feeRaw, quote.decimals)} ${quote.testAsset}`
  const expired = isExpired(quote, now)
  const replay = quote.mode === 'replay'
  const extraHours = quote.graceHours + quote.resolutionHours

  return (
    <View style={{ gap: space.l }}>
      {replay ? (
        <View testID="replay-banner">
          <Notice tone="warn" title="Practice replay · not a live offer">
            Illustrative terms from historical data. This replay can never be signed.
          </Notice>
        </View>
      ) : null}

      {!quote.eligible ? (
        <View testID="quote-refused">
          <Notice tone="error" title="Refused for this term">
            {REASON_TEXT[quote.reason]}
          </Notice>
        </View>
      ) : null}

      <Section
        title="Terms"
        trailing={
          <Badge tone={quote.eligible ? 'positive' : 'negative'}>{quote.eligible ? 'Within policy' : 'Refused'}</Badge>
        }
      >
        <View style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>
          <Field
            label="Deposit"
            testID="term-principal"
            strong
            value={units}
            detail={`${quote.principalRaw} atomic units · ${quote.decimals} decimals · valueless devnet test token`}
          />
          <Divider />
          <Field label="Back on return" testID="term-refund" strong value={`The same ${units}`} />
          <Divider />
          <Field label="Fee" testID="term-fee" value={fee} />
          <Divider />
          <Field
            label="Duration"
            testID="term-duration"
            value={`${quote.termHours} hours after you sign${extraHours ? ` (+${extraHours}h grace and review)` : ''}`}
          />
          <Divider />
          <Field label="Return to" testID="term-return-point" value={quote.returnPoint} />
          <Divider />
          <Field
            label="Refund goes to"
            testID="term-destination"
            value={
              borrower !== undefined ? (
                borrower ? (
                  <Caption muted selectable style={{ textAlign: 'right' }} accessibilityLabel={`Address ${borrower}`}>
                    {shortAddress(borrower, 6)} · the borrower who locks the deposit
                  </Caption>
                ) : (
                  <Body muted style={{ textAlign: 'right' }}>
                    The borrower wallet entered above.
                  </Body>
                )
              ) : wallet.account ? (
                <>
                  <Body style={{ textAlign: 'right' }}>{wallet.account.label}</Body>
                  <Caption
                    muted
                    selectable
                    style={{ textAlign: 'right' }}
                    accessibilityLabel={`Address ${wallet.account.address}`}
                  >
                    {shortAddress(wallet.account.address, 6)} · the wallet that signs
                  </Caption>
                </>
              ) : (
                <Body muted style={{ textAlign: 'right' }}>
                  Connect a wallet in Settings. Refunds go only to the wallet that signs.
                </Body>
              )
            }
          />
          <Divider />
          <Field label="Network" value="Solana devnet" />
        </View>
      </Section>

      <View style={{ gap: space.xs }}>
        <View
          testID="quote-expiry"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: space.s,
            flexWrap: 'wrap',
            minHeight: 40,
          }}
        >
          {expired ? (
            <Badge tone="negative">Quote expired</Badge>
          ) : (
            <Caption style={tabular}>Quote valid for {formatDuration(Date.parse(quote.expiresAt) - now)}</Caption>
          )}
          {expired ? (
            <Button
              testID="quote-refresh"
              title="Refresh"
              variant="secondary"
              size="sm"
              fill={false}
              icon={RefreshCw}
              loading={refreshing}
              onPress={onRefresh}
            />
          ) : null}
        </View>
        <Caption testID="market-time" muted>
          Market data as of {formatUtc(quote.marketAt)}
        </Caption>
        <Caption muted>
          {quote.source}. Reference value ${quote.marketValueUsd} is not promised and never paid out. Policy{' '}
          {quote.policyVersion}.
        </Caption>
        {/* Attribution sits with the market data it credits. Fixed link only; nothing from a response is opened. */}
        <Pressable
          testID="coingecko-attribution"
          accessibilityRole="link"
          accessibilityLabel="Data provided by CoinGecko. Opens coingecko.com"
          onPress={() => void Linking.openURL(COINGECKO_URL).catch(() => undefined)}
          hitSlop={12}
          style={{ minHeight: 32, justifyContent: 'center' }}
        >
          <Caption tone="accent">
            {replay
              ? 'Replayed historical movements. Live prices: data provided by CoinGecko'
              : 'Data provided by CoinGecko'}
          </Caption>
        </Pressable>
      </View>
    </View>
  )
}
