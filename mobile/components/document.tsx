import { ExternalLink } from 'lucide-react-native'
import type { PropsWithChildren, ReactNode } from 'react'
import { Linking, View } from 'react-native'
import { Badge, BodyStrong, Caption, Code, Divider, PressableScale } from '@/components/ui'
import { tabular, useTheme } from '@/constants/theme'
import type { BadgeTone } from '@/components/ui/badge'

/**
 * A receipt laid out as a document: the item at the top, amounts aligned, a short event timeline, then whatever
 * follows. One paper surface with quiet dividers, never a stack of cards.
 */
export function ReceiptDocument({
  kicker,
  assetId,
  subtitle,
  status,
  children,
  testID,
}: PropsWithChildren<{
  kicker: string
  assetId: string
  subtitle: string
  status?: ReactNode
  testID?: string
}>) {
  const { colors, radius, space } = useTheme()
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        borderWidth: 1,
        borderColor: colors.hairline,
        paddingHorizontal: space.xl,
        paddingVertical: space.xl,
        gap: space.l,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.m }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Caption muted>{kicker}</Caption>
          <Code accessibilityRole="header">{assetId}</Code>
          <Caption muted tabular>
            {subtitle}
          </Caption>
        </View>
        {status}
      </View>
      {children}
    </View>
  )
}

/** Deposit and refund on one aligned ledger. A refund line is only "verified" when the caller proved it. */
export function AmountLedger({
  rows,
}: {
  rows: { label: string; value: string; detail?: string; tone?: 'positive' | 'muted'; testID?: string }[]
}) {
  const { space } = useTheme()
  return (
    <View>
      <Divider />
      {rows.map((row, i) => (
        <View key={row.label}>
          {i ? <Divider /> : null}
          {/* Label and amount share a line; the note sits under them, so a long note never squeezes the label. */}
          <View testID={row.testID} style={{ gap: 2, paddingVertical: space.m }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.l }}>
              <Caption muted style={{ flex: 1 }}>
                {row.label}
              </Caption>
              <BodyStrong
                style={[tabular, { maxWidth: '72%', textAlign: 'right', fontSize: 17, lineHeight: 24 }]}
                tone={row.tone === 'positive' ? 'positive' : undefined}
                muted={row.tone === 'muted'}
              >
                {row.value}
              </BodyStrong>
            </View>
            {row.detail ? (
              <Caption muted style={[tabular, { textAlign: 'right' }]}>
                {row.detail}
              </Caption>
            ) : null}
          </View>
        </View>
      ))}
      <Divider />
    </View>
  )
}

export type TimelineLevel = 'verified' | 'recorded' | 'pending' | 'missing'

/** A short vertical event timeline. The dot says how strong the evidence is; the text says what happened. */
export function EventTimeline({
  events,
  testID,
}: {
  events: {
    id: string
    title: string
    at: string | null
    level: TimelineLevel
    levelText?: string
    detail?: string
    testID?: string
  }[]
  testID?: string
}) {
  const { colors, space } = useTheme()
  const dot = (level: TimelineLevel) =>
    level === 'verified'
      ? colors.accent
      : level === 'missing'
        ? colors.negative
        : level === 'pending'
          ? colors.hairline
          : colors.muted
  const tone = (level: TimelineLevel): BadgeTone =>
    level === 'verified' ? 'positive' : level === 'missing' ? 'negative' : 'neutral'
  return (
    <View testID={testID}>
      {events.map((e, i) => (
        <View key={e.id} testID={e.testID} style={{ flexDirection: 'row', gap: space.m }}>
          <View style={{ alignItems: 'center', width: 12 }}>
            <View
              style={{
                width: 12,
                height: 12,
                borderRadius: 6,
                marginTop: 5,
                backgroundColor: e.level === 'pending' ? colors.surface : dot(e.level),
                borderWidth: 2,
                borderColor: dot(e.level),
              }}
            />
            {i < events.length - 1 ? (
              <View style={{ flex: 1, width: 2, backgroundColor: colors.hairline, marginVertical: 2 }} />
            ) : null}
          </View>
          <View style={{ flex: 1, gap: 2, paddingBottom: i < events.length - 1 ? space.l : 0 }}>
            <BodyStrong style={tabular}>{e.title}</BodyStrong>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
              {e.levelText ? <Badge tone={tone(e.level)}>{e.levelText}</Badge> : null}
              {e.at ? (
                <Caption muted tabular>
                  {e.at}
                </Caption>
              ) : null}
            </View>
            {e.detail ? <Caption muted>{e.detail}</Caption> : null}
          </View>
        </View>
      ))}
    </View>
  )
}

/** Opens a fixed Solana Explorer URL built by the app (never one taken from a scan or a response). */
export function ExplorerRow({ title, url, testID }: { title: string; url: string; testID: string }) {
  const { colors, space } = useTheme()
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${title}. Opens Solana Explorer`}
      onPress={() => void Linking.openURL(url).catch(() => undefined)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 52, paddingHorizontal: space.l }}
    >
      <BodyStrong style={{ flex: 1 }} tone="accent">
        {title}
      </BodyStrong>
      <ExternalLink size={18} color={colors.accent} strokeWidth={2} />
    </PressableScale>
  )
}
