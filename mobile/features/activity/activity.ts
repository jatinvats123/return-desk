import { useQuery } from '@tanstack/react-query'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { DEFAULT_DESK_ID } from '@/constants/desk-config'
import { isOverdue, LoanRecord, sortForOperator } from '@/features/loan/loan'
import { useLoanReader } from '@/features/loan/use-loan'
import { receiptCodeFor } from '@/features/pass/pass-qr'
import { useSavedPasses } from '@/features/pass/use-saved-passes'
import { PINNED_LOANS, testAssetFor } from '@/features/receipt/pinned'
import { parseReceiptCode } from '@/features/receipt/receipt-code'
import { PendingReturn } from '@/features/return/pending-returns'
import { usePendingReturns } from '@/features/return/pending-returns-list'
import { formatUnits } from '@/utils/token-units'

/**
 * The Activity ledger, built only from real records: loans the devnet program holds at this desk, returns this phone
 * sent and has not confirmed, and receipts the user chose to save. Practice fixtures never appear here, and nothing
 * is filled in: an amount or status the records do not give is left unknown.
 */
export type ActivityFilter = 'awaiting' | 'offered' | 'unconfirmed' | 'saved'

export const FILTER_LABEL: Record<ActivityFilter, string> = {
  awaiting: 'Awaiting return',
  offered: 'Offered',
  unconfirmed: 'Unconfirmed',
  saved: 'Saved receipts',
}

export type StatusTone = 'neutral' | 'negative' | 'practice' | 'accent'

export interface ActivityItem {
  key: string
  filter: ActivityFilter
  assetId: string
  loanId: string
  /** Formatted units, e.g. `5,018.691306`, or null when no record gives the amount. */
  amount: string | null
  token: string | null
  status: string
  tone: StatusTone
  /** One supporting line: due time, when it was sent or saved. */
  detail: string
  /** Receipt code that opens this loan's receipt. */
  code: string | null
  /** The connected wallet is this loan's borrower. */
  mine: boolean
  /** For ordering: most urgent first. */
  rank: number
  at: number
}

const ORDER: ActivityFilter[] = ['unconfirmed', 'awaiting', 'offered', 'saved']

export const deskLoansKey = ['loan', 'desk', DEFAULT_DESK_ID] as const

/** Every loan the program holds at this desk. Shared with the operator list. */
export function useDeskLoans() {
  const reader = useLoanReader()
  return useQuery({
    queryKey: deskLoansKey,
    queryFn: () => reader.listDeskLoans(DEFAULT_DESK_ID),
    retry: false,
  })
}

function amountOf(record: Pick<LoanRecord, 'testAsset'> & { loan: { principalRaw: string; decimals: number } }) {
  try {
    return formatUnits(record.loan.principalRaw, record.loan.decimals)
  } catch {
    return null
  }
}

function shortTime(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
}

export function loanItem(record: LoanRecord, now: number, wallet: string | undefined): ActivityItem {
  const { loan } = record
  const overdue = isOverdue(loan, now)
  const offered = loan.status === 'OFFERED'
  return {
    key: `loan:${loan.loanId}`,
    filter: offered ? 'offered' : 'awaiting',
    assetId: loan.assetId,
    loanId: loan.loanId,
    amount: amountOf(record),
    token: record.testAsset,
    status: overdue ? 'Overdue · in review' : offered ? 'Offered · not funded' : 'Awaiting return',
    tone: overdue ? 'negative' : offered ? 'neutral' : 'accent',
    detail: offered
      ? loan.quoteExpiresAt
        ? `Offer expires ${shortTime(loan.quoteExpiresAt)}`
        : 'Waiting for the borrower'
      : loan.dueAt
        ? `${overdue ? 'Was due' : 'Due'} ${shortTime(loan.dueAt)}`
        : 'Deposit locked',
    code: receiptCodeFor(loan),
    mine: !!wallet && loan.borrower === wallet,
    rank: overdue ? 1 : offered ? 3 : 2,
    at: loan.dueAt ? Date.parse(loan.dueAt) : 0,
  }
}

export function pendingItem(
  entry: PendingReturn,
  known: LoanRecord | undefined,
  wallet: string | undefined,
): ActivityItem {
  return {
    key: `pending:${entry.loanId}`,
    filter: 'unconfirmed',
    assetId: entry.assetId,
    loanId: entry.loanId,
    amount: known ? amountOf(known) : null,
    token: known?.testAsset ?? null,
    status: 'Refund unconfirmed',
    tone: 'practice',
    detail: `Return sent ${shortTime(entry.submittedAt)} · ${entry.signature ? 'submitted' : 'outcome unknown'}`,
    code: receiptCodeFor(entry),
    mine: !!wallet && known?.loan.borrower === wallet,
    rank: 0,
    at: Date.parse(entry.submittedAt) || 0,
  }
}

export function savedItem(code: string, savedAt: string): ActivityItem | null {
  const parsed = parseReceiptCode(code)
  if (!parsed.ok) return null
  // A published example carries its amount in the bundled record; any other saved code holds no amount.
  const pinned = PINNED_LOANS[parsed.value.loanId]
  return {
    key: `saved:${parsed.value.loanId}`,
    filter: 'saved',
    assetId: parsed.value.assetId,
    loanId: parsed.value.loanId,
    amount: pinned ? formatUnits(pinned.loan.principalRaw, pinned.loan.decimals) : null,
    token: pinned ? testAssetFor(pinned.loan.mint) : null,
    status: 'Saved receipt',
    tone: 'neutral',
    detail: `Saved ${shortTime(savedAt)} · status checked when opened`,
    code: parsed.value.code,
    mine: false,
    rank: 4,
    at: Date.parse(savedAt) || 0,
  }
}

/** Merge the three sources: one row per loan, the most urgent state wins. */
export function buildActivity(
  {
    loans,
    pending,
    saved,
  }: {
    loans: LoanRecord[]
    pending: PendingReturn[]
    saved: { code: string; savedAt: string }[]
  },
  now: number,
  wallet: string | undefined,
): ActivityItem[] {
  const chain = sortForOperator(
    loans.filter((r) => r.source === 'chain'),
    now,
  )
  const byLoan = new Map(chain.map((r) => [r.loan.loanId, r]))
  const rows = new Map<string, ActivityItem>()
  for (const entry of pending) rows.set(entry.loanId, pendingItem(entry, byLoan.get(entry.loanId), wallet))
  for (const record of chain)
    if (!rows.has(record.loan.loanId)) rows.set(record.loan.loanId, loanItem(record, now, wallet))
  for (const pass of saved) {
    const item = savedItem(pass.code, pass.savedAt)
    if (item && !rows.has(item.loanId)) rows.set(item.loanId, item)
  }
  return [...rows.values()].sort((a, b) => a.rank - b.rank || b.at - a.at)
}

/** Filters that have at least one row, in a fixed order. */
export function availableFilters(items: ActivityItem[]) {
  return ORDER.flatMap((filter) => {
    const count = items.filter((i) => i.filter === filter).length
    return count ? [{ filter, count, label: FILTER_LABEL[filter] }] : []
  })
}

/** The ledger for this phone and desk, plus how complete it is. */
export function useActivity(now: number) {
  const reader = useLoanReader()
  const wallet = useSeekerWallet()
  const loans = useDeskLoans()
  const pending = usePendingReturns()
  const saved = useSavedPasses()
  const items = buildActivity(
    {
      loans: reader.kind === 'chain' ? (loans.data ?? []) : [],
      pending: pending.data ?? [],
      saved: saved.data?.passes ?? [],
    },
    now,
    wallet.account?.address,
  )
  return {
    items,
    /** The program is not connected in this build: desk loans cannot be listed at all. */
    loansUnavailable: reader.kind !== 'chain',
    loansError: reader.kind === 'chain' && loans.isError ? loans.error : null,
    loading: (reader.kind === 'chain' && loans.isPending) || pending.isPending || saved.isPending,
    refreshing: loans.isRefetching,
    refresh: async () => {
      await Promise.all([loans.refetch(), pending.refetch(), saved.refetch()])
    },
  }
}
