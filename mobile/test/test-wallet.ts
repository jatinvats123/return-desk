// TEST KEYS ONLY: a throwaway ed25519 key generated per test run, never a real wallet. Lets tests sign check-ins and
// verify them exactly like a wallet app would, without any device.
import { ed25519 } from '@noble/curves/ed25519.js'
import { getBase58Decoder } from '@solana/kit'

export function testWallet() {
  const secret = ed25519.utils.randomSecretKey()
  const address = getBase58Decoder().decode(ed25519.getPublicKey(secret))
  return { address, sign: (bytes: Uint8Array) => ed25519.sign(bytes, secret) }
}
