import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react-native'
import { Address, Instruction } from '@solana/kit'
import { ReactElement } from 'react'
import { vi } from 'vitest'

/** A fixed address so assertions stay deterministic. */
export const TEST_ADDRESS = 'GsbwXfJraMomNxBcjK9jJ3YuPBQTd7pTvbwEfJvvZoP1' as Address

/**
 * Render a component tree with the providers the app relies on. React Query runs without retries and without a
 * shared cache. `render` is async in React Native Testing Library v14, so always await this helper.
 */
export async function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0, retry: false, staleTime: 0 } },
  })
  const screen = await render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
  return Object.assign(screen, { queryClient })
}

export interface SeekerWalletMockOptions {
  /** Pass `null` to simulate a disconnected wallet. */
  account?: { address: Address; label: string } | null
  busy?: boolean
  configured?: boolean
}

/**
 * MOCK: a stand-in for `useSeekerWallet()`. No wallet app, device, signature or RPC call is involved. Tests that use
 * it prove UI behaviour only, never a signing or settlement path.
 */
export function createSeekerWalletMock({ account, busy = false, configured = true }: SeekerWalletMockOptions = {}) {
  return {
    account: account === undefined ? { address: TEST_ADDRESS, label: 'Test Wallet' } : (account ?? undefined),
    busy,
    configured,
    chain: 'solana:devnet',
    client: { rpc: {} },
    connect: vi.fn(() => Promise.resolve({ address: TEST_ADDRESS, label: 'Test Wallet' })),
    disconnect: vi.fn(() => Promise.resolve()),
    identity: { name: 'Return Desk (devnet practice)', uri: 'https://return-desk.example' },
    sendTransactions: vi.fn((_instructions: Instruction[]) => Promise.reject(new Error('MOCK: signing disabled'))),
    signIn: vi.fn(),
    signMessages: vi.fn((_message: Uint8Array) => Promise.reject(new Error('MOCK: signing disabled'))),
    signTransactions: vi.fn((_transactions: Uint8Array[]) => Promise.reject(new Error('MOCK: signing disabled'))),
  }
}

/** A Seeker Connect error shaped like the SDK's, for driving error paths. */
export function seekerError(code: string, message = code) {
  return Object.assign(new Error(message), { code })
}
