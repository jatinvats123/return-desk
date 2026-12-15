import { ChevronRight, type LucideIcon } from 'lucide-react-native'
import type { PropsWithChildren, ReactNode } from 'react'
import { View, type ViewStyle } from 'react-native'
import { tabular, useTheme } from '@/constants/theme'
import { PressableScale } from './pressable-scale'
import { Body, BodyStrong, Caption, Label } from './text'

/** A quiet horizontal rule. */
export function Divider({ inset = 0, style }: { inset?: number; style?: ViewStyle }) {
  const { colors } = useTheme()
  return <View style={[{ height: 1, backgroundColor: colors.hairline, marginLeft: inset }, style]} />
}

/**
 * A titled group on the canvas. The title is a sentence-case label; an optional trailing control sits on the same
 * line. Content is laid on one surface with dividers between rows rather than a stack of separate cards.
 */
export function Section({
  title,
  trailing,
  children,
  plain = false,
  testID,
}: PropsWithChildren<{ title?: string; trailing?: ReactNode; plain?: boolean; testID?: string }>) {
  const { colors, radius, space } = useTheme()
  return (
    <View testID={testID} style={{ gap: space.s }}>
      {title || trailing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 }}>
          {title ? (
            <Label muted accessibilityRole="header">
              {title}
            </Label>
          ) : (
            <View />
          )}
          {trailing}
        </View>
      ) : null}
      {plain ? (
        children
      ) : (
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.l,
            borderWidth: 1,
            borderColor: colors.hairline,
            overflow: 'hidden',
          }}
        >
          {children}
        </View>
      )}
    </View>
  )
}

/** Label on the left, value on the right, aligned on a shared baseline. Values are tabular. */
export function Field({
  label,
  value,
  detail,
  strong = false,
  testID,
  selectable,
  accessibilityLabel,
}: {
  label: string
  value: ReactNode
  detail?: string
  strong?: boolean
  testID?: string
  selectable?: boolean
  accessibilityLabel?: string
}) {
  const { space } = useTheme()
  return (
    <View
      testID={testID}
      accessible={!!accessibilityLabel || undefined}
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.l, paddingVertical: space.xs }}
    >
      <Caption muted style={{ flexShrink: 0, maxWidth: '45%', paddingTop: 2 }}>
        {label}
      </Caption>
      <View style={{ flex: 1, alignItems: 'flex-end', gap: 2 }}>
        {typeof value === 'string' ? (
          strong ? (
            <BodyStrong selectable={selectable} style={[tabular, { textAlign: 'right' }]}>
              {value}
            </BodyStrong>
          ) : (
            <Body selectable={selectable} style={[tabular, { textAlign: 'right' }]}>
              {value}
            </Body>
          )
        ) : (
          value
        )}
        {detail ? (
          <Caption muted style={[tabular, { textAlign: 'right' }]}>
            {detail}
          </Caption>
        ) : null}
      </View>
    </View>
  )
}

/**
 * A tappable row with the native ripple: optional leading icon, a title and one supporting line, and a trailing
 * value or chevron. At least 56 dp tall.
 */
export function ListRow({
  title,
  subtitle,
  icon: Icon,
  trailing,
  onPress,
  testID,
  accessibilityLabel,
  accessibilityHint,
  chevron = !!onPress,
}: {
  title: string
  subtitle?: string
  icon?: LucideIcon
  trailing?: ReactNode
  onPress?: () => void
  testID?: string
  accessibilityLabel?: string
  accessibilityHint?: string
  chevron?: boolean
}) {
  const { colors, space } = useTheme()
  const content = (
    <>
      {Icon ? <Icon size={22} color={colors.accent} strokeWidth={2} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <BodyStrong>{title}</BodyStrong>
        {subtitle ? <Caption muted>{subtitle}</Caption> : null}
      </View>
      {trailing}
      {chevron ? <ChevronRight size={20} color={colors.muted} strokeWidth={2} /> : null}
    </>
  )
  const style: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 56,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
  }
  if (!onPress)
    return (
      <View testID={testID} style={style}>
        {content}
      </View>
    )
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}. ${subtitle}` : title)}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={style}
    >
      {content}
    </PressableScale>
  )
}
