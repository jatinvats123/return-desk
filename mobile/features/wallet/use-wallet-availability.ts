// Adapted from spotted/app/features/seeker/use-wallet-availability.ts (Tillvest, d8f6c45).
import { SeekerConnect, type WalletAvailability } from '@solana-mobile/seeker-connect-react-native'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { AppState, Platform } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'

export const walletAvailabilityKey = ['wallet-availability'] as const

export function useWalletAvailability(): WalletAvailability | 'unknown' {
  const { configured } = useSeekerWallet()
  const { data, refetch } = useQuery({
    queryKey: walletAvailabilityKey,
    enabled: configured,
    queryFn: async () =>
      Platform.OS === 'android'
        ? SeekerConnect.walletAvailability().catch(() => 'unknown' as const)
        : ('unknown' as const),
    staleTime: 0,
  })
  useEffect(() => {
    if (!configured) return
    // Re-check after the user returns from installing a wallet.
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch({ cancelRefetch: false })
    })
    return () => listener.remove()
  }, [configured, refetch])
  return data ?? 'unknown'
}
