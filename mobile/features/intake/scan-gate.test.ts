import { describe, expect, it } from 'vitest'
import { createScanGate } from './scan-gate'

describe('createScanGate', () => {
  it('drops repeats of the same code while it stays in view', () => {
    let t = 0
    const gate = createScanGate({ cooldownMs: 1000, now: () => t })
    expect(gate.accept('A')).toBe(true)
    for (t = 100; t < 5000; t += 200) expect(gate.accept('A')).toBe(false)
    t += 1500
    expect(gate.accept('A')).toBe(true)
  })

  it('accepts a different code immediately', () => {
    const gate = createScanGate({ now: () => 0 })
    expect(gate.accept('A')).toBe(true)
    expect(gate.accept('B')).toBe(true)
  })

  it('drops everything while locked', () => {
    const gate = createScanGate({ now: () => 0 })
    gate.lock()
    expect(gate.accept('A')).toBe(false)
    gate.unlock()
    expect(gate.accept('A')).toBe(true)
    gate.reset()
    expect(gate.accept('A')).toBe(true)
  })
})
