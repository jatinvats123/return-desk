import { type TextStyle, useColorScheme } from 'react-native'

/**
 * Return Desk visual language: a staffed counter ticket. Warm paper surfaces, ink text, one cobalt action colour,
 * and an amber "practice" colour that is reserved for test-only labelling so it never reads as a normal state.
 */
export type ThemeColors = {
  background: string
  surface: string
  elevated: string
  hairline: string
  text: string
  muted: string
  faint: string
  accent: string
  onAccent: string
  positive: string
  negative: string
  practice: string
  scrim: string
}

export const palette: { dark: ThemeColors; light: ThemeColors } = {
  light: {
    background: '#F3F1EC',
    surface: '#FFFFFF',
    elevated: '#ECE9E2',
    hairline: '#D9D4C9',
    text: '#16181D',
    muted: '#585E6A',
    faint: '#80858F',
    accent: '#1F4FD8',
    onAccent: '#FFFFFF',
    positive: '#0E7656',
    negative: '#BE3129',
    practice: '#9A5600',
    scrim: 'rgba(0,0,0,0.4)',
  },
  dark: {
    background: '#0F1115',
    surface: '#171A20',
    elevated: '#1F232B',
    hairline: '#2D323C',
    text: '#F2F3F5',
    muted: '#A0A7B3',
    faint: '#6F7684',
    accent: '#86A8FF',
    onAccent: '#0B1020',
    positive: '#43CF9C',
    negative: '#FF7A70',
    practice: '#F2B24C',
    scrim: 'rgba(0,0,0,0.6)',
  },
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32 } as const
export const radius = { s: 6, m: 10, l: 14, xl: 20, pill: 999 } as const

// Fonts are embedded at build time by the expo-font plugin. On Android the family is the file name, so each weight
// is its own family: never combine these with fontWeight.
export const type = {
  display: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 34, lineHeight: 40 },
  h1: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 26, lineHeight: 32 },
  h2: { fontFamily: 'SpaceGrotesk_500Medium', fontSize: 20, lineHeight: 26 },
  code: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22, lineHeight: 28, letterSpacing: 0.5 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 22 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 0.6, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>

export type TypeVariant = keyof typeof type

export const tabular: TextStyle = { fontVariant: ['tabular-nums'] }

/** Adds an alpha channel (0–1) to a #RRGGBB colour. */
export function withAlpha(hex: string, alpha: number) {
  const value = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')
  return hex.length === 7 ? hex + value : hex
}

export function useTheme() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light'
  return { colors: palette[scheme], space, radius, type, scheme } as const
}
