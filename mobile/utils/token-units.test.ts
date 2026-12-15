import { describe, expect, it } from 'vitest'
import { formatUnits, isRawAmount } from './token-units'

describe('formatUnits', () => {
  it.each([
    ['5000000000', 6, '5,000'],
    ['1234500', 6, '1.2345'],
    ['1', 6, '0.000001'],
    ['0', 6, '0'],
    ['123456789012345678901234567890', 6, '123,456,789,012,345,678,901,234.56789'],
    ['42', 0, '42'],
  ])('%s with %d decimals → %s', (raw, decimals, out) => {
    expect(formatUnits(raw, decimals)).toBe(out)
  })

  it.each(['-1', '1.5', '01', '1e6', '', ' 1'])('refuses %j', (raw) => {
    expect(isRawAmount(raw)).toBe(false)
    expect(() => formatUnits(raw, 6)).toThrow()
  })
})
