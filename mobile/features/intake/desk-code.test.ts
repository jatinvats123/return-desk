import { describe, expect, it } from 'vitest'
import { parseDeskCode, parseManualCode } from './desk-code'

describe('parseDeskCode', () => {
  it('accepts exactly the versioned tag for a configured desk and asset', () => {
    expect(parseDeskCode('rd:v1:desk1:PB-07')).toEqual({
      ok: true,
      value: { code: 'rd:v1:desk1:PB-07', deskId: 'desk1', assetId: 'PB-07' },
    })
    expect(parseDeskCode('  rd:v1:desk1:PB-10\n').ok).toBe(true)
  })

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['https://evil.example/rd:v1:desk1:PB-07', 'link'],
    ['www.example.com', 'link'],
    ['solana:GsbwXfJraMomNxBcjK9jJ3YuPBQTd7pTvbwEfJvvZoP1?amount=5', 'link'],
    ['intent://scan/#Intent;end', 'link'],
    ['rd:v2:desk1:PB-07', 'version'],
    ['rd:desk1:PB-07', 'version'],
    ['RD:V1:DESK1:PB-07', 'format'],
    ['rd:v1:desk1:pb-07', 'format'],
    ['rd:v1:desk1:PB-07:extra', 'format'],
    ['rd:v1:desk1:PB-07?worker=abc', 'format'],
    ['rd:v1:desk1:PB-7', 'format'],
    ['PB-07', 'format'],
    ['rd:v1:desk9:PB-07', 'unknown-desk'],
    ['rd:v1:constructor:PB-07', 'unknown-desk'],
    ['rd:v1:desk1:PB-11', 'unknown-asset'],
    ['rd:v1:desk1:PB-00', 'unknown-asset'],
    [`rd:v1:desk1:PB-07${' '.repeat(10)}x`.padEnd(80, 'x'), 'format'],
  ])('rejects %j as %s', (raw, error) => {
    const result = parseDeskCode(raw)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBe(error)
      expect(result.message.length).toBeGreaterThan(0)
    }
  })
})

describe('parseManualCode', () => {
  it.each(['PB-07', 'pb-07', 'PB07', 'pb 7', 'PB-7', 'rd:v1:desk1:PB-07'])('accepts %j as PB-07', (raw) => {
    const result = parseManualCode(raw)
    expect(result.ok && result.value).toEqual({ code: 'rd:v1:desk1:PB-07', deskId: 'desk1', assetId: 'PB-07' })
  })

  it('still applies the inventory allowlist', () => {
    expect(parseManualCode('PB-42')).toMatchObject({ ok: false, error: 'unknown-asset' })
    expect(parseManualCode('hello')).toMatchObject({ ok: false, error: 'format' })
  })
})
