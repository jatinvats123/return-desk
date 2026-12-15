import type { TextStyle } from 'react-native'

/**
 * Return Desk visual language: a lending counter. A warm paper canvas, ink text, one restrained forest-green action
 * colour, pale sage for selected and verified states, and amber and red kept for warnings and errors that matter.
 * This file is the single source of truth for colour, spacing, radii and type. The app is light-only by design
 * (app.json sets userInterfaceStyle to light), so every pairing below was checked on these exact surfaces:
 * text ≥ 13.6:1, muted ≥ 5.5:1, accent ≥ 8.1:1, amber ≥ 5.2:1, red ≥ 5.5:1, white on accent 9.9:1, control outline
 * ≥ 3.3:1 against both canvas and surface.
 */
export type ThemeColors = {
  /** App canvas behind every screen. */
  background: string
  /** Primary surfaces: documents, sheets, the tab bar. */
  surface: string
  /** Quiet fill for neutral chips and pressed rows. */
  elevated: string
  /** Dividers and card outlines. Decorative only, never the sole boundary of a control. */
  hairline: string
  /** Outline for inputs, checkboxes and other controls (≥ 3:1). */
  control: string
  text: string
  muted: string
  /** Placeholder text only. */
  faint: string
  accent: string
  onAccent: string
  /** Pale sage: selected and verified states. */
  selected: string
  positive: string
  negative: string
  negativeSurface: string
  /** Amber: practice labelling and meaningful warnings. */
  practice: string
  practiceSurface: string
  /** Native ripple colour on light surfaces. */
  ripple: string
  /** Native ripple colour on the accent fill. */
  rippleOnAccent: string
  scrim: string
}

export const colors: ThemeColors = {
  background: '#F6F5F0',
  surface: '#FFFDF8',
  elevated: '#EEEDE6',
  hairline: '#D8DED7',
  control: '#7D8981',
  text: '#18211C',
  muted: '#526057',
  faint: '#6A766E',
  accent: '#174C38',
  onAccent: '#FFFFFF',
  selected: '#E6EFE8',
  positive: '#174C38',
  negative: '#A63232',
  negativeSurface: '#F8E6E3',
  practice: '#875500',
  practiceSurface: '#F8EEDC',
  ripple: 'rgba(23,76,56,0.12)',
  rippleOnAccent: 'rgba(255,255,255,0.22)',
  scrim: 'rgba(24,33,28,0.4)',
}

/** Kept for callers that still index by scheme. There is one palette. */
export const palette: { light: ThemeColors } = { light: colors }

/** 20 dp is the screen gutter (`xl`). */
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32 } as const
/** Surfaces use 12–16 dp; small controls 8 dp. */
export const radius = { s: 8, m: 12, l: 14, xl: 16, pill: 999 } as const
/** Minimum touch target. */
export const touch = 48

// Inter is embedded at build time by the expo-font plugin. On Android the family is the file name, so each weight is
// its own family: never combine these with fontWeight.
export const type = {
  display: { fontFamily: 'Inter_700Bold', fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  h1: { fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30, letterSpacing: -0.3 },
  h2: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 24, letterSpacing: -0.1 },
  /** Item codes such as PB-07. */
  code: { fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28, letterSpacing: 0.2 },
  /** Long machine text: signatures, signed messages, receipt codes. */
  mono: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  /** Sentence-case section and field labels. */
  label: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18 },
  /** Large tabular amounts on receipts and sign summaries. */
  amount: { fontFamily: 'Inter_600SemiBold', fontSize: 20, lineHeight: 26 },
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

const THEME = { colors, space, radius, type, touch, scheme: 'light' as const }

export function useTheme() {
  return THEME
}
