/**
 * Makes `subarray()` on a Buffer class return that Buffer class again.
 *
 * `@solana/web3.js` builds account data with the `buffer` npm package, which leaves `subarray` to
 * `Uint8Array.prototype.subarray` and relies on `Symbol.species` to get a Buffer back. Hermes ignores species for typed
 * arrays, so on the phone `data.subarray(0, 8)` is a plain Uint8Array: `.toString('ascii')` gives "82,68,…" and
 * `.equals` is missing, and every program account fails the generated client's checks. The global Buffer installed by
 * react-native-quick-crypto already carries this override; this gives the `buffer` package the same one.
 */
type BufferClass = { prototype: Uint8Array }

const PATCHED = Symbol.for('return-desk.buffer-subarray')

export function keepSubarrayType(BufferCtor: BufferClass) {
  const proto = BufferCtor.prototype as Uint8Array & { [PATCHED]?: true }
  if (proto[PATCHED]) return
  const subarray = Uint8Array.prototype.subarray
  Object.defineProperty(proto, 'subarray', {
    configurable: true,
    writable: true,
    value: function (this: Uint8Array, start?: number, end?: number) {
      return Object.setPrototypeOf(subarray.call(this, start, end), proto)
    },
  })
  Object.defineProperty(proto, PATCHED, { value: true, configurable: true })
}
