const RAW = /^(0|[1-9]\d*)$/

export function isRawAmount(value: unknown): value is string {
  return typeof value === 'string' && RAW.test(value)
}

/**
 * Exact decimal rendering of an atomic token amount. BigInt only: no binary floating point touches the value.
 * `formatUnits('5000000000', 6)` → `5,000`; `formatUnits('1234500', 6)` → `1.2345`.
 */
export function formatUnits(raw: string, decimals: number): string {
  if (!isRawAmount(raw)) throw new Error(`Not an atomic amount: ${raw}`)
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error(`Bad decimals: ${decimals}`)
  const value = BigInt(raw)
  const base = 10n ** BigInt(decimals)
  const whole = (value / base).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const fraction = decimals ? (value % base).toString().padStart(decimals, '0').replace(/0+$/, '') : ''
  return fraction ? `${whole}.${fraction}` : whole
}
