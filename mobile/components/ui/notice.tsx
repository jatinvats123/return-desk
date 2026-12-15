import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react-native'
import type { PropsWithChildren } from 'react'
import { View } from 'react-native'
import { useTheme } from '@/constants/theme'
import { Body, BodyStrong } from './text'

export type NoticeTone = 'info' | 'warn' | 'error' | 'success'

export function Notice({ tone, title, children }: PropsWithChildren<{ tone: NoticeTone; title?: string }>) {
  const { colors, radius, space } = useTheme()
  const [color, background] =
    tone === 'error'
      ? [colors.negative, colors.negativeSurface]
      : tone === 'warn'
        ? [colors.practice, colors.practiceSurface]
        : tone === 'success'
          ? [colors.accent, colors.selected]
          : [colors.muted, colors.surface]
  const Icon =
    tone === 'error' ? CircleAlert : tone === 'warn' ? TriangleAlert : tone === 'success' ? CircleCheck : Info
  return (
    <View
      accessibilityRole={tone === 'error' || tone === 'warn' ? 'alert' : undefined}
      style={{
        flexDirection: 'row',
        gap: space.m,
        padding: space.m,
        borderRadius: radius.m,
        backgroundColor: background,
        borderWidth: tone === 'info' ? 1 : 0,
        borderColor: colors.hairline,
      }}
    >
      <Icon size={20} color={color} strokeWidth={2} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <BodyStrong>{title}</BodyStrong> : null}
        {typeof children === 'string' ? <Body>{children}</Body> : children}
      </View>
    </View>
  )
}
