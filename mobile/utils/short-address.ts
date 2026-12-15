/** First and last four characters of a base58 address, e.g. `GsbW…ZoP1`. Never used as the only identifier. */
export function shortAddress(address: string, size = 4) {
  return address.length > size * 2 + 1 ? `${address.slice(0, size)}…${address.slice(-size)}` : address
}
