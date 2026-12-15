import { router } from 'expo-router'
import { ArrowRight, RefreshCw, RotateCcw, Scale, TrendingDown } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Linking, Pressable, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Badge, Body, BodyStrong, Button, Caption, Card, Label, Notice } from '@/components/ui'
import { DEFAULT_REFERENCE } from '@/constants/desk-config'
import { tabular, useTheme } from '@/constants/theme'
import { isExpired, REASON_TEXT } from '@/features/quote/quote'
import { formatError } from '@/utils/format-error'
import { formatUnits } from '@/utils/token-units'
import { formatUtc, useNow } from '@/utils/use-now'
import { DepositComparison, termRisk, TermRisk, usd } from './compare'
import { barPercent, decide, describeGap, Drop, DROPS, scenarioFor } from './scenario'
import { useComparison, useCompareAdapter } from './use-compare'

const COINGECKO_URL = 'https://www.coingecko.com/'

/**
 * "What would a new deposit cost?" One compact, read-only comparison of 4 and 24 hours from one market snapshot. It
 * is an estimate for a NEW loan: it never changes what an existing loan owes, and it can never be signed.
 */
export function ComparePanel({
  item,
  selectedTerm,
  onChooseTerm,
}: {
  item: { deskId: string; assetId: string }
  selectedTerm?: 4 | 24
  /** Borrow passes this to switch its own fresh quote; elsewhere the user is taken to Borrow for a fresh quote. */
  onChooseTerm?: (term: 4 | 24) => void
}) {
  const { space } = useTheme()
  const adapter = useCompareAdapter()
  const wallet = useSeekerWallet()
  const query = useComparison(
    { deskId: item.deskId, assetId: item.assetId, reference: DEFAULT_REFERENCE },
    wallet.account?.address,
  )

  return (
    <View testID="compare-panel">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' }}>
          <Scale size={18} />
          <Label>New deposit estimate</Label>
          <Badge tone="neutral">Read-only · not this loan</Badge>
        </View>
        {!adapter ? (
          <View testID="compare-unavailable">
            <Body muted>
              The comparison needs the price service, which is not set up in this build. Borrow still shows the normal
              single quote.
            </Body>
          </View>
        ) : query.isPending ? (
          <View testID="compare-loading" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
            <ActivityIndicator />
            <Body muted>Comparing 4 and 24 hours…</Body>
          </View>
        ) : query.isError ? (
          <View testID="compare-error" style={{ gap: space.s }}>
            <Notice tone="warn" title="Comparison unavailable">
              {`${formatError(query.error)} Returns and receipts are not affected. Borrow still shows the normal quote.`}
            </Notice>
            <Button
              testID="compare-retry"
              title="Try again"
              variant="secondary"
              size="md"
              icon={RefreshCw}
              onPress={() => void query.refetch()}
            />
          </View>
        ) : (
          <ComparisonBody
            comparison={query.data}
            selectedTerm={selectedTerm}
            refreshing={query.isFetching}
            onRefresh={() => void query.refetch()}
            onChooseTerm={
              onChooseTerm ??
              ((term) =>
                router.push({ pathname: '/borrow', params: { asset: item.assetId, term: String(term) } }))
            }
          />
        )}
      </Card>
    </View>
  )
}

export function ComparisonBody({
  comparison,
  selectedTerm,
  refreshing,
  onRefresh,
  onChooseTerm,
}: {
  comparison: DepositComparison
  selectedTerm?: 4 | 24
  refreshing: boolean
  onRefresh: () => void
  onChooseTerm?: (term: 4 | 24) => void
}) {
  const { space } = useTheme()
  const now = useNow()
  const snapshot = `${comparison.short.marketAt}|${comparison.short.expiresAt}|${comparison.short.principalRaw}`
  const resumed = useResumedSince(snapshot)
  const { short, overnight, mode } = comparison
  const rows = [termRisk(short), termRisk(overnight)]
  const both = short.eligible && overnight.eligible
  const replay = mode === 'replay'
  const expired = isExpired(short, now)
  const units = `${formatUnits(short.principalRaw, short.decimals)} ${short.testAsset}`
  // A live decision is only shown for an unexpired snapshot that was on screen the whole time.
  const stale = !replay && (expired || resumed)
  const decision = decide(comparison)

  return (
    <View style={{ gap: space.m }}>
      {replay ? (
        <View testID="compare-replay">
          <Notice tone="warn" title="Illustrative replay · not today's market">
            Assembled from saved public checks to show how the comparison works.
          </Notice>
        </View>
      ) : null}
      <View>
        <Caption muted>Deposit for a new loan, both terms</Caption>
        <BodyStrong testID="compare-deposit" style={tabular}>
          {units}
        </BodyStrong>
        <Caption
          muted
        >{`Market value about $${short.marketValueUsd} today · fee ${BigInt(short.feeRaw) === 0n ? 'none' : formatUnits(short.feeRaw, short.decimals)}`}</Caption>
      </View>

      <View style={{ gap: space.s }}>
        {rows.map((row) => (
          <TermRow
            key={row.quote.termHours}
            row={row}
            selected={selectedTerm === row.quote.termHours}
            scaleMax={scaleMax(comparison)}
          />
        ))}
      </View>

      <View testID="compare-verdict">
        <BodyStrong>
          {both
            ? 'Both terms qualify.'
            : short.eligible
              ? 'Only 4 hours qualifies.'
              : overnight.eligible
                ? 'Only 24 hours qualifies.'
                : 'Neither term qualifies right now.'}
        </BodyStrong>
      </View>

      {stale ? (
        <View testID="compare-stale" style={{ gap: space.s }}>
          <Notice tone="warn" title={expired ? 'These terms have expired' : 'Prices may have moved while you were away'}>
            The decision and price scenarios are hidden until the comparison is refreshed. The figures above describe the
            older snapshot only.
          </Notice>
          <Button
            testID="compare-fresh"
            title="Get a fresh comparison"
            variant="secondary"
            size="md"
            icon={RefreshCw}
            loading={refreshing}
            onPress={onRefresh}
          />
        </View>
      ) : (
        <>
          <View testID="compare-decision" style={{ gap: space.xs }}>
            <Notice tone={decision.tone} title={replay ? `In this replay: ${decision.title}` : decision.title}>
              {decision.body}
            </Notice>
            {onChooseTerm
              ? decision.eligibleTerms.map((t) => (
                  <Button
                    key={t}
                    testID={`compare-choose-${t}`}
                    title={`Get a fresh ${t}-hour quote in Borrow`}
                    variant="ghost"
                    size="md"
                    icon={ArrowRight}
                    accessibilityHint="Opens a new quote you review before anything is signed. This estimate is not used."
                    onPress={() => onChooseTerm(t)}
                  />
                ))
              : null}
          </View>
          <ScenarioPanel key={snapshot} comparison={comparison} />
        </>
      )}

      <View testID="compare-explain" style={{ gap: space.xs }}>
        <Caption muted>
          {`Risk window: ${short.windowHours} h for 4 hours and ${overnight.windowHours} h for 24 hours (loan time + ${short.graceHours} h grace + ${short.resolutionHours} h staff review). "Worst past end value" is the lowest the deposit would have been worth at the end of any such window in recent history.`}
        </Caption>
        <Caption muted>
          {`Past prices cannot predict future prices. The $${trim(short.minAcceptedEndUsd)} minimum is a desk choice, not insurance. The item's $${trim(short.replacementUsd)} replacement value is separate.`}
        </Caption>
        <Caption muted>
          If you borrow, returning the item pays back exactly the units you locked, even if today's quote changes.
        </Caption>
        <Caption muted>
          {"Liquidity is checked separately: Jupiter's indicative route for this exact deposit size must clear the desk minimum. A thin route refuses both terms whatever the price history says."}
        </Caption>
        <Caption muted>{`${short.testAsset} is a valueless devnet test token, not SKR. No cash is promised.`}</Caption>
      </View>

      <View style={{ gap: space.xs }}>
        <Pressable
          testID="compare-coingecko"
          accessibilityRole="link"
          accessibilityLabel="Data provided by CoinGecko. Opens coingecko.com"
          onPress={() => void Linking.openURL(COINGECKO_URL).catch(() => undefined)}
          hitSlop={8}
        >
          <Caption tone="accent">Data provided by CoinGecko</Caption>
        </Pressable>
        <Caption testID="compare-freshness" muted style={tabular}>
          {`Market data as of ${formatUtc(short.marketAt)}${expired ? ' · expired' : ''} · ${short.source}`}
        </Caption>
        {expired && !replay ? (
          <Button
            testID="compare-refresh"
            title="Refresh comparison"
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            loading={refreshing}
            onPress={onRefresh}
          />
        ) : null}
        <Caption muted>This estimate cannot be signed. Borrowing always starts from a fresh quote.</Caption>
      </View>
    </View>
  )
}

/** Shared bar scale: today's mark (or the floor if higher), so 4 h, 24 h and every scenario line up. */
function scaleMax(c: DepositComparison) {
  const { marketValueUsd: m, minAcceptedEndUsd: f } = c.short
  return barPercent(f, m) >= 100 ? f : m
}

/** True once the app has been backgrounded and resumed since this snapshot arrived. Resets on a new snapshot. */
function useResumedSince(snapshot: string) {
  const [resumed, setResumed] = useState(false)
  const away = useRef(false)
  useEffect(() => {
    setResumed(false)
    away.current = false
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') away.current = true
      else if (state === 'active' && away.current) setResumed(true)
    })
    return () => sub.remove()
  }, [snapshot])
  return resumed
}

function Bar({
  percent,
  floorPercent,
  tone,
  label,
  testID,
  dashed = false,
}: {
  percent: number
  floorPercent: number
  tone: 'positive' | 'negative'
  label: string
  testID: string
  dashed?: boolean
}) {
  const { colors, radius } = useTheme()
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      style={{ height: 12, borderRadius: radius.s, backgroundColor: colors.elevated, justifyContent: 'center' }}
    >
      <View
        style={{
          width: `${percent}%`,
          height: 12,
          borderRadius: radius.s,
          backgroundColor: dashed ? 'transparent' : colors[tone],
          borderWidth: dashed ? 2 : 0,
          borderStyle: dashed ? 'dashed' : 'solid',
          borderColor: colors[tone],
        }}
      />
      {/* Desk minimum marker */}
      <View
        style={{
          position: 'absolute',
          left: `${floorPercent}%`,
          top: -3,
          bottom: -3,
          width: 2,
          backgroundColor: colors.text,
        }}
      />
    </View>
  )
}

/**
 * Hypothetical price moves on the SAME snapshot: no refetch, no approval, no route, no payout. Kept visually apart
 * from the factual figures above (dashed frame and bars, "Hypothetical" label).
 */
function ScenarioPanel({ comparison }: { comparison: DepositComparison }) {
  const { colors, radius, space } = useTheme()
  const [drop, setDrop] = useState<Drop>(0)
  const sc = scenarioFor(comparison, drop)
  const max = scaleMax(comparison)
  const floorPct = barPercent(sc.floor, max)
  return (
    <View
      testID="scenario-panel"
      style={{
        gap: space.m,
        padding: space.m,
        borderRadius: radius.m,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: colors.practice,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' }}>
        <TrendingDown size={18} color={colors.text} />
        <BodyStrong>What if SKR drops?</BodyStrong>
        <Badge tone="practice">Hypothetical · not a quote</Badge>
      </View>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        {DROPS.map((d) => (
          <Pressable
            key={d}
            testID={`scenario-drop-${d}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: drop === d }}
            accessibilityLabel={d === 0 ? 'No price change' : `SKR down ${d} percent`}
            onPress={() => setDrop(d)}
            style={{
              minHeight: 44,
              minWidth: 56,
              paddingHorizontal: space.m,
              borderRadius: radius.pill,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1.5,
              borderColor: drop === d ? colors.accent : colors.hairline,
              backgroundColor: drop === d ? colors.accent : 'transparent',
            }}
          >
            <Caption style={{ color: drop === d ? colors.surface : colors.text }}>{d === 0 ? '0%' : `−${d}%`}</Caption>
          </Pressable>
        ))}
        <Pressable
          testID="scenario-reset"
          accessibilityRole="button"
          accessibilityLabel="Reset scenario"
          disabled={drop === 0}
          onPress={() => setDrop(0)}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.s, opacity: drop === 0 ? 0.4 : 1 }}
        >
          <RotateCcw size={14} color={colors.text} />
          <Caption>Reset</Caption>
        </Pressable>
      </View>

      <View testID="scenario-mark" style={{ gap: 4 }}>
        <Caption muted>{drop === 0 ? 'Deposit marked at today\'s price' : `Deposit marked after a ${drop}% drop (illustrative)`}</Caption>
        <Bar
          testID="scenario-bar-mark"
          percent={barPercent(sc.mark, max)}
          floorPercent={floorPct}
          tone={sc.markGap.kind === 'below' ? 'negative' : 'positive'}
          label={`Illustrative mark ${usd(sc.mark)}, ${sc.markGap.text} of ${usd(sc.floor)}`}
          dashed
        />
        <Caption testID="scenario-mark-text" style={tabular}>{`${usd(sc.mark)} · ${sc.markGap.text}`}</Caption>
      </View>

      {sc.terms.map((t) => (
        <View key={t.termHours} testID={`scenario-term-${t.termHours}`} style={{ gap: 4 }}>
          <Caption muted>{`${t.termHours} hours · worst past ${t.windowHours} h move from that mark`}</Caption>
          {t.stressedWorst && t.gap ? (
            <>
              <Bar
                testID={`scenario-bar-${t.termHours}`}
                percent={barPercent(t.stressedWorst, max)}
                floorPercent={floorPct}
                tone={t.clears ? 'positive' : 'negative'}
                label={`${t.termHours} hours: ${usd(t.stressedWorst)}, ${t.gap.text}`}
                dashed
              />
              <Caption testID={`scenario-gap-${t.termHours}`} tone={t.clears ? 'positive' : 'negative'} style={tabular}>
                {`${usd(t.stressedWorst)} · ${t.clears ? 'cushion' : 'shortfall'}: ${t.gap.text}`}
              </Caption>
            </>
          ) : (
            <Caption testID={`scenario-blocked-${t.termHours}`} tone="negative">
              {`Refused by the service: ${t.blockedBy} A price scenario cannot change this.`}
            </Caption>
          )}
        </View>
      ))}

      <View testID="scenario-units" style={{ gap: 2 }}>
        <Caption muted>Due back on a valid return under these proposed terms</Caption>
        <BodyStrong style={tabular}>{`Exactly ${sc.unitsBack}, at any price`}</BodyStrong>
        <Caption muted>
          A price move changes the estimated dollar coverage, not the token quantity: the program returns the original
          units on a valid settlement. No fiat value or recovery is promised.
        </Caption>
      </View>
      <Caption muted>
        Illustrative only: today&apos;s snapshot scaled by the chosen drop, not a forecast, quote, approval or advice.
        Values are exact; display rounds half up to the cent, and gaps under $0.01 are labelled as such. Only the price
        service decides eligibility, on fresh data.
      </Caption>
    </View>
  )
}

const trim = (v: string) => v.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1')

function TermRow({ row, selected, scaleMax: max }: { row: TermRisk; selected: boolean; scaleMax: string }) {
  const { colors, radius, space } = useTheme()
  const { quote, margin, above } = row
  const gap = describeGap(quote.worstEndUsd, quote.minAcceptedEndUsd)
  const marginText =
    gap.kind === 'equal'
      ? 'exactly at the minimum'
      : gap.text.startsWith('less than')
        ? `less than $0.01 ${above ? 'above' : 'below'} the minimum`
        : `${usd(margin.replace('-', ''))} ${above ? 'above' : 'below'} the minimum`
  return (
    <View
      testID={`compare-term-${quote.termHours}`}
      style={{
        gap: 2,
        padding: space.m,
        borderRadius: radius.m,
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? colors.accent : colors.hairline,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.s }}>
        <BodyStrong>{`${quote.termHours} hours`}</BodyStrong>
        <Badge tone={quote.eligible ? 'positive' : 'negative'}>{quote.eligible ? 'Qualifies' : 'Refused'}</Badge>
      </View>
      <Caption
        style={tabular}
      >{`Worst past end value ${usd(quote.worstEndUsd)} · desk minimum ${usd(quote.minAcceptedEndUsd)}`}</Caption>
      <Caption testID={`compare-margin-${quote.termHours}`} tone={above ? 'positive' : 'negative'} style={tabular}>
        {marginText}
      </Caption>
      <Bar
        testID={`compare-bar-${quote.termHours}`}
        percent={barPercent(quote.worstEndUsd, max)}
        floorPercent={barPercent(quote.minAcceptedEndUsd, max)}
        tone={above ? 'positive' : 'negative'}
        label={`${quote.termHours} hours: worst past end value ${usd(quote.worstEndUsd)}, ${marginText}, desk minimum ${usd(quote.minAcceptedEndUsd)}`}
      />
      {!quote.eligible ? (
        <Caption testID={`compare-reason-${quote.termHours}`}>{REASON_TEXT[quote.reason]}</Caption>
      ) : null}
    </View>
  )
}
