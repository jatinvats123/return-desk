import type { PropsWithChildren } from 'react'
import { Text, type TextProps, type TextStyle } from 'react-native'
import { tabular as tabularStyle, type TypeVariant, useTheme } from '@/constants/theme'

export type Tone = 'positive' | 'negative' | 'practice' | 'accent'

export type TextPrimitiveProps = PropsWithChildren<{
  muted?: boolean
  tone?: Tone
  tabular?: boolean
  numberOfLines?: number
  center?: boolean
  style?: TextStyle | (TextStyle | null | undefined | false)[]
}> &
  Pick<TextProps, 'accessibilityRole' | 'accessibilityLabel' | 'allowFontScaling' | 'selectable' | 'testID'>

function make(variant: TypeVariant, header = false, tabularByDefault = false) {
  function Primitive({ children, muted, tone, tabular, numberOfLines, center, style, ...rest }: TextPrimitiveProps) {
    const { colors, type } = useTheme()
    const color = tone ? colors[tone] : muted ? colors.muted : colors.text
    return (
      <Text
        accessibilityRole={header ? 'header' : undefined}
        maxFontSizeMultiplier={1.3}
        numberOfLines={numberOfLines}
        style={[
          type[variant],
          { color },
          (tabular ?? tabularByDefault) ? tabularStyle : null,
          center ? { textAlign: 'center' } : null,
          style,
        ]}
        {...rest}
      >
        {children}
      </Text>
    )
  }
  Primitive.displayName = variant
  return Primitive
}

export const Display = make('display', true)
export const H1 = make('h1', true)
export const H2 = make('h2', true)
export const Title = make('title')
export const Body = make('body')
export const BodyStrong = make('bodyStrong')
export const Caption = make('caption')
export const Label = make('label')
export const Code = make('code', false, true)
export const Mono = make('mono')
export const Amount = make('amount', false, true)
