/**
 * Trusted desk configuration. Short IDs, the asset allowlist and the return point come from here (and later from
 * chain), never from QR parameters. The QR tag is only an identifier that must match an entry below.
 */
export interface DeskConfig {
  deskId: string
  returnPoint: string
  assets: readonly string[]
}

export const PILOT_ASSETS: readonly string[] = Array.from(
  { length: 10 },
  (_, i) => `PB-${String(i + 1).padStart(2, '0')}`,
)

export const DESKS: Readonly<Record<string, DeskConfig>> = {
  desk1: { deskId: 'desk1', returnPoint: 'Hall A • Help desk', assets: PILOT_ASSETS },
}

export const DEFAULT_DESK_ID = 'desk1'

export const TERM_HOURS = [4, 24] as const
export type TermHours = (typeof TERM_HOURS)[number]

export type Reference = 'SKR' | 'USDC'

/** Valueless devnet test mints. Never presented as genuine SKR or USDC. */
export const TEST_ASSETS = {
  SKR: { symbol: 'DEMO_SKR', decimals: 6 },
  USDC: { symbol: 'DEMO_USDC', decimals: 6 },
} as const satisfies Record<Reference, { symbol: string; decimals: number }>

/** DEMO_SKR end to end first, per the pilot contract. */
export const DEFAULT_REFERENCE: Reference = 'SKR'
