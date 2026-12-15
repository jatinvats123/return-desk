// MOCK: the Seeker Connect native module is replaced with an in-memory fake. This proves the provider's state handling
// (restore, connect, cancel, disconnect, wrong cluster, one request at a time). It does not prove a real wallet session.
import { act, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createSolanaDevnet } from '@wallet-ui/react-native-kit'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SeekerWalletContextValue, SeekerWalletProvider, useSeekerWallet } from '@/components/seeker-wallet-provider'
import { TEST_ADDRESS } from '@/test/test-utils'

const fake = vi.hoisted(() => {
  class SeekerConnectError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message)
    }
  }
  return {
    SeekerConnectError,
    SeekerConnect: {
      configure: vi.fn(async () => undefined),
      restore: vi.fn(async (): Promise<unknown> => null),
      connect: vi.fn(async (): Promise<unknown> => null),
      disconnect: vi.fn(async () => undefined),
      walletAvailability: vi.fn(async () => 'other'),
      signIn: vi.fn(),
      signMessages: vi.fn(),
      signTransactions: vi.fn(),
      signAndSendTransactions: vi.fn(),
      transact: vi.fn(),
    },
  }
})

vi.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnect: fake.SeekerConnect,
  SeekerConnectError: fake.SeekerConnectError,
  SeekerConnectButton: () => null,
}))

const devnet = createSolanaDevnet({ url: 'https://api.devnet.solana.com' })
const identity = { name: 'Return Desk (devnet practice)', uri: 'https://return-desk.example' }

function authorization(chain = 'solana:devnet') {
  return {
    accounts: [{ address: TEST_ADDRESS, publicKey: new Uint8Array(32), label: 'Fake Wallet' }],
    authToken: 'token',
    chain,
    capabilities: { supportedTransactionVersions: [0], features: [], supportsSignAndSendTransactions: true },
  }
}

async function mount() {
  const seen: { current: SeekerWalletContextValue | null } = { current: null }
  function Probe() {
    seen.current = useSeekerWallet()
    return null
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await render(
    <QueryClientProvider client={queryClient}>
      <SeekerWalletProvider cluster={devnet} identity={identity}>
        <Probe />
      </SeekerWalletProvider>
    </QueryClientProvider>,
  )
  await waitFor(() => expect(seen.current?.configured).toBe(true))
  return seen as { current: SeekerWalletContextValue }
}

describe('SeekerWalletProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fake.SeekerConnect.restore.mockResolvedValue(null)
  })

  it('starts disconnected and configures devnet with the Return Desk identity', async () => {
    const wallet = await mount()

    expect(wallet.current.account).toBeUndefined()
    expect(fake.SeekerConnect.configure).toHaveBeenCalledWith({ chain: 'solana:devnet', identity })
  })

  it('restores a saved devnet authorization', async () => {
    fake.SeekerConnect.restore.mockResolvedValue(authorization())
    const wallet = await mount()

    expect(wallet.current.account?.address).toBe(TEST_ADDRESS)
  })

  it('ignores a saved authorization for another cluster', async () => {
    fake.SeekerConnect.restore.mockResolvedValue(authorization('solana:mainnet'))
    const wallet = await mount()

    expect(wallet.current.account).toBeUndefined()
  })

  it('connects and exposes the account', async () => {
    fake.SeekerConnect.connect.mockResolvedValue(authorization())
    const wallet = await mount()

    await act(async () => {
      await wallet.current.connect()
    })

    expect(wallet.current.account).toEqual({ address: TEST_ADDRESS, label: 'Fake Wallet' })
    expect(wallet.current.busy).toBe(false)
  })

  it('stays disconnected when the user cancels', async () => {
    fake.SeekerConnect.connect.mockRejectedValue(new fake.SeekerConnectError('cancelled', 'cancelled'))
    const wallet = await mount()

    await act(async () => {
      await expect(wallet.current.connect()).rejects.toMatchObject({ code: 'cancelled' })
    })

    expect(wallet.current.account).toBeUndefined()
    expect(wallet.current.busy).toBe(false)
  })

  it('refuses an authorization for another cluster', async () => {
    fake.SeekerConnect.connect.mockResolvedValue(authorization('solana:mainnet'))
    const wallet = await mount()

    await act(async () => {
      await expect(wallet.current.connect()).rejects.toThrow(/not solana:devnet/)
    })

    expect(wallet.current.account).toBeUndefined()
  })

  it('disconnects and forgets the account', async () => {
    fake.SeekerConnect.restore.mockResolvedValue(authorization())
    const wallet = await mount()
    expect(wallet.current.account).toBeDefined()

    await act(async () => {
      await wallet.current.disconnect()
    })

    expect(fake.SeekerConnect.disconnect).toHaveBeenCalledOnce()
    expect(wallet.current.account).toBeUndefined()
  })

  it('refuses a second wallet request while one is open', async () => {
    let finish: (value: unknown) => void = () => undefined
    fake.SeekerConnect.connect.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const wallet = await mount()

    let first: Promise<unknown> = Promise.resolve()
    await act(async () => {
      first = wallet.current.connect()
    })
    expect(wallet.current.busy).toBe(true)
    await act(async () => {
      await expect(wallet.current.connect()).rejects.toMatchObject({ code: 'cancelled' })
    })

    await act(async () => {
      finish(authorization())
      await first
    })
    expect(fake.SeekerConnect.connect).toHaveBeenCalledOnce()
    expect(wallet.current.busy).toBe(false)
  })
})
