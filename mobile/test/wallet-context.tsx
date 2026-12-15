// MOCK HELPER: lets one test render two phones at once (borrower and desk worker), each with its own mocked
// `useSeekerWallet()`. No wallet app, device or RPC is involved.
import { createContext, PropsWithChildren, useContext, useState } from 'react'
import { createSeekerWalletMock } from './test-utils'

export type WalletMock = ReturnType<typeof createSeekerWalletMock>

const WalletContext = createContext<WalletMock | null>(null)

export function useContextWallet() {
  const wallet = useContext(WalletContext)
  if (!wallet) throw new Error('Wrap the phone in <PhoneWallet>')
  return wallet
}

/** A phone's wallet. `slot.set(next)` switches the account mid-test, like a fresh login with another wallet. */
export function PhoneWallet({
  slot,
  children,
}: PropsWithChildren<{ slot: { wallet: WalletMock; set?: (w: WalletMock) => void } }>) {
  const [wallet, setWallet] = useState(slot.wallet)
  slot.set = (next) => {
    slot.wallet = next
    setWallet(next)
  }
  return <WalletContext.Provider value={wallet}>{children}</WalletContext.Provider>
}
