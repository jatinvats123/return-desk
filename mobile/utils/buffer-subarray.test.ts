// The `buffer` npm package (what @solana/web3.js uses on the phone), not Node's built-in: note the trailing slash.
import { Buffer as NpmBuffer } from 'buffer/'
import { afterEach, describe, expect, it } from 'vitest'
import { keepSubarrayType } from './buffer-subarray'

// Hermes ignores Symbol.species for typed arrays, so subarray() always yields a plain Uint8Array. Node honours it, so
// the test pins species to Uint8Array to behave like the phone.
function behaveLikeHermes() {
  Object.defineProperty(NpmBuffer, Symbol.species, { value: Uint8Array, configurable: true })
}

afterEach(() => {
  delete (NpmBuffer as unknown as Record<symbol, unknown>)[Symbol.species]
  const proto = NpmBuffer.prototype as unknown as Record<PropertyKey, unknown>
  delete proto.subarray
  delete proto[Symbol.for('return-desk.buffer-subarray')]
})

describe('keepSubarrayType', () => {
  it('reproduces the on-device failure: the account magic no longer reads as text', () => {
    expect(NpmBuffer).not.toBe(globalThis.Buffer)
    behaveLikeHermes()
    const account = NpmBuffer.from('RDDESK01 desk account', 'ascii')

    const magic = account.subarray(0, 8)
    expect(magic).not.toBeInstanceOf(NpmBuffer)
    expect(magic.toString()).toBe('82,68,68,69,83,75,48,49')
  })

  it('keeps subarray() a Buffer, so text, equals and integer reads work', () => {
    behaveLikeHermes()
    keepSubarrayType(NpmBuffer)
    const account = NpmBuffer.concat([NpmBuffer.from('RDDESK01', 'ascii'), NpmBuffer.from([1, 0, 0, 0, 0, 0, 0, 0])])

    // The typings say Uint8Array; at runtime it must be a Buffer again, which the next lines prove.
    const magic = account.subarray(0, 8) as unknown as NpmBuffer
    expect(magic).toBeInstanceOf(NpmBuffer)
    expect(magic.toString('ascii')).toBe('RDDESK01')
    expect(magic.equals(NpmBuffer.from('RDDESK01', 'ascii'))).toBe(true)
    expect((account.subarray(8) as unknown as NpmBuffer).readBigUInt64LE(0)).toBe(1n)
    // Still a view on the same memory, like the original subarray.
    account[0] = 0x58
    expect(magic.toString('ascii')).toBe('XDDESK01')
  })

  it('is safe to apply twice', () => {
    keepSubarrayType(NpmBuffer)
    const once = NpmBuffer.prototype.subarray
    keepSubarrayType(NpmBuffer)
    expect(NpmBuffer.prototype.subarray).toBe(once)
  })
})
