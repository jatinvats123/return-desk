// Adapted from spotted/app/features/seeker/wallet-errors.ts (Tillvest, d8f6c45).
export const WALLET_MISSING = 'no-wallet-found'

export type WalletOutcome = { tone: 'info' | 'error'; message: string }

export function walletErrorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}

/** Plain-language outcome for a failed wallet request. Cancellation is neutral: nothing was shared or signed. */
export function walletOutcome(error: unknown): WalletOutcome {
  switch (walletErrorCode(error)) {
    case 'cancelled':
      return { tone: 'info', message: 'Wallet request cancelled. Nothing was shared or signed.' }
    case 'authorization-declined':
    case 'request-declined':
      return { tone: 'info', message: 'You declined in your wallet. Nothing was shared or signed.' }
    case WALLET_MISSING:
      return { tone: 'error', message: 'No Solana wallet app was found on this phone.' }
    case 'session-closed':
    case 'association-failed':
    case 'no-activity':
      return { tone: 'error', message: "Couldn't reach your wallet. Open it and try again." }
    default:
      return { tone: 'error', message: 'Something went wrong with the wallet. Try again.' }
  }
}
