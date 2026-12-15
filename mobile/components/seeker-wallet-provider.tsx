// Source: solana-foundation/templates mobile/expo-kit-minimal, with the busy/in-flight guard and signTransactions
// adapted from spotted/app/components/seeker-wallet-provider.tsx (Tillvest, d8f6c45).
import {
  DappIdentity,
  SeekerConnect,
  SeekerConnectError,
  SeekerSignInPayload,
  SeekerSignInResult,
  StoredAuthorization,
} from '@solana-mobile/seeker-connect-react-native'
import {
  Address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getTransactionEncoder,
  Instruction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Client, createDefaultClient, SolanaCluster } from '@wallet-ui/react-native-kit'
import { createContext, PropsWithChildren, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { NativeModules, Platform } from 'react-native'
import { WalletSession, withWalletSession } from '@/utils/wallet-session'

export interface SeekerWalletAccount {
  address: Address
  label: string
}

export interface SeekerWalletContextValue {
  account?: SeekerWalletAccount
  /** True while a wallet request is open; a second request is refused rather than queued. */
  busy: boolean
  /** True once the stored authorization has been read, so "disconnected" is a real state and not "still loading". */
  configured: boolean
  chain: string
  client: Client
  connect: () => Promise<SeekerWalletAccount>
  disconnect: () => Promise<void>
  identity: DappIdentity
  sendTransactions: (instructions: Instruction[], onLifetime?: (lastValidBlockHeight: string) => Promise<void>) => Promise<string>
  signIn: (payload?: SeekerSignInPayload) => Promise<SeekerSignInResult>
  signMessages: (message: Uint8Array) => Promise<Uint8Array>
  signTransactions: (transactions: Uint8Array[]) => Promise<Uint8Array[]>
}

const SeekerWalletContext = createContext<SeekerWalletContextValue>({} as SeekerWalletContextValue)

export function useSeekerWallet() {
  return useContext(SeekerWalletContext)
}

export const authorizationKey = (chain: string) => ['seeker-authorization', chain] as const

export function SeekerWalletProvider({
  children,
  cluster,
  identity,
}: PropsWithChildren<{ cluster: SolanaCluster; identity: DappIdentity }>) {
  const chain = cluster.id
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const request = useCallback(async <T,>(action: () => Promise<T>) => {
    if (inFlight.current) throw new SeekerConnectError('cancelled', 'Another wallet request is active.')
    inFlight.current = true
    setBusy(true)
    try {
      const session = Platform.OS === 'android'
        ? NativeModules.ReturnDeskWalletSession as WalletSession | undefined
        : undefined
      return await withWalletSession(session, action)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }, [])
  const queryKey = useMemo(() => authorizationKey(chain), [chain])
  const { data: authorization, isSuccess: configured } = useQuery({
    queryKey,
    queryFn: async () => {
      await SeekerConnect.configure({ chain, identity })
      const restored = await SeekerConnect.restore()
      // An authorization for another cluster is never reused: this app is devnet-only.
      return restored?.chain === chain ? restored : null
    },
  })
  const client = useMemo(() => createDefaultClient(cluster), [cluster])

  const value = useMemo<SeekerWalletContextValue>(() => {
    const account = toAccount(authorization)

    async function seeker() {
      await SeekerConnect.configure({ chain, identity })
      return SeekerConnect
    }

    async function setAuthorization(next: StoredAuthorization | null) {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, next)
    }

    function connected() {
      if (!account) throw new Error('Connect a wallet first')
      return account
    }

    const signTransactions = (transactions: Uint8Array[]) =>
      request(async () => {
        connected()
        if (transactions.length === 0) throw new Error('There is nothing to sign.')
        const signed = await (await seeker()).signTransactions(transactions)
        if (signed.length !== transactions.length || signed.some((transaction) => !transaction?.length)) {
          throw new Error('The wallet did not sign every transaction.')
        }
        return signed
      })

    return {
      account,
      busy,
      configured,
      chain,
      client,
      connect: () =>
        request(async () => {
          const next = await (await seeker()).connect()
          if (next.chain !== chain) throw new Error(`The wallet authorized ${next.chain}, not ${chain}.`)
          const nextAccount = toAccount(next)
          if (!nextAccount) throw new Error('The wallet returned no account.')
          await setAuthorization(next)
          return nextAccount
        }),
      disconnect: () =>
        request(async () => {
          await (await seeker()).disconnect()
          await setAuthorization(null)
        }),
      identity,
      sendTransactions: (instructions, onLifetime) =>
        request(async () => {
          const { address } = connected()
          const { value: latestBlockhash } = await client.rpc.getLatestBlockhash().send()
          const transaction = pipe(
            createTransactionMessage({ version: 0 }),
            (message) => setTransactionMessageFeePayer(address, message),
            (message) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, message),
            (message) => appendTransactionMessageInstructions(instructions, message),
            compileTransaction,
          )
          const payload = new Uint8Array(getTransactionEncoder().encode(transaction))
          await onLifetime?.(latestBlockhash.lastValidBlockHeight.toString())
          const [signature] = await (await seeker()).signAndSendTransactions([payload])
          return getBase58Decoder().decode(signature)
        }),
      signIn: (payload) =>
        request(async () => {
          const client = await seeker()
          const result = await client.signIn(payload)
          await setAuthorization(await client.restore())
          return result
        }),
      signMessages: (message) =>
        request(async () => {
          const { address } = connected()
          const [signed] = await (await seeker()).signMessages([address], [message])
          return signed
        }),
      signTransactions,
    }
  }, [authorization, busy, chain, client, configured, identity, queryClient, queryKey, request])

  return <SeekerWalletContext.Provider value={value}>{children}</SeekerWalletContext.Provider>
}

function toAccount(authorization: StoredAuthorization | null | undefined): SeekerWalletAccount | undefined {
  const account = authorization?.accounts[0]
  return account ? { address: account.address as Address, label: account.label ?? account.address } : undefined
}
