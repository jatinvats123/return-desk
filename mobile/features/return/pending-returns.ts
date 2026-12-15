import AsyncStorage from '@react-native-async-storage/async-storage'
import type { ReturnAttempt, ReturnEvidence } from './return-program'

/**
 * Returns submitted from this phone whose final state has not been read yet. Persisted so a restart, crash or lost
 * connection never loses track of a deposit in flight. Only identifiers are stored: no customer data.
 */
export interface PendingReturn extends ReturnAttempt {
  loanId: string
  deskId: string
  assetId: string
  submittedAt: string
  /** Public balances read before sending, when available. */
  evidence?: ReturnEvidence
}

export const PENDING_RETURNS_KEY = 'return-desk/pending-returns/v1'

function isPending(value: unknown): value is PendingReturn {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.loanId === 'string' &&
    typeof v.deskId === 'string' &&
    typeof v.assetId === 'string' &&
    (v.signature === null || typeof v.signature === 'string') &&
    typeof v.submittedAt === 'string'
  )
}

export async function loadPendingReturns(): Promise<PendingReturn[]> {
  const raw = await AsyncStorage.getItem(PENDING_RETURNS_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isPending) : []
  } catch {
    return []
  }
}

// Writes are serialised so two quick updates cannot overwrite each other.
let queue: Promise<unknown> = Promise.resolve()
function update(change: (list: PendingReturn[]) => PendingReturn[]) {
  const next = queue.then(async () => {
    const list = change(await loadPendingReturns())
    await AsyncStorage.setItem(PENDING_RETURNS_KEY, JSON.stringify(list))
    return list
  })
  queue = next.catch(() => undefined)
  return next
}

export function savePendingReturn(entry: PendingReturn) {
  return update((list) => [...list.filter((p) => p.loanId !== entry.loanId), entry])
}

export function removePendingReturn(loanId: string) {
  return update((list) => list.filter((p) => p.loanId !== loanId))
}
