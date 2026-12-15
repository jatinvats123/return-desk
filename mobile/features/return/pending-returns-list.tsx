import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { View } from 'react-native'
import { Button, Caption, Card, Code, Label, Notice } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { formatError } from '@/utils/format-error'
import { formatUtc } from '@/utils/use-now'
import { loadPendingReturns, PendingReturn, removePendingReturn } from './pending-returns'
import { useReturnProgram } from './use-return-program'

export const pendingReturnsKey = ['pending-returns'] as const

export function usePendingReturns() {
  return useQuery({ queryKey: pendingReturnsKey, queryFn: loadPendingReturns, staleTime: 0 })
}

/**
 * Returns sent from this phone that have not been confirmed, restored from storage after a restart. Each can be
 * checked against chain state by hand; nothing is resent from here.
 */
export function PendingReturnsList() {
  const { space } = useTheme()
  const pending = usePendingReturns()
  const queryClient = useQueryClient()
  // Settled entries leave storage at once but stay on screen until dismissed, so the outcome is seen.
  const [settled, setSettled] = useState<Record<string, { entry: PendingReturn; text: string }>>({})
  const stored = pending.data ?? []
  const shown = [
    ...stored.filter((e) => !settled[e.loanId]).map((entry) => ({ entry, done: null as string | null })),
    ...Object.values(settled).map(({ entry, text }) => ({ entry, done: text })),
  ]
  if (!shown.length) return null
  return (
    <View testID="pending-returns" style={{ gap: space.s }}>
      <Label muted>Unconfirmed returns on this phone</Label>
      {shown.map(({ entry, done }) =>
        done ? (
          <Card key={entry.loanId}>
            <Code>{entry.assetId}</Code>
            <Notice tone="success">{done}</Notice>
            <Button
              testID={`pending-dismiss-${entry.loanId}`}
              title="Dismiss"
              variant="ghost"
              size="sm"
              onPress={() => {
                setSettled(({ [entry.loanId]: _, ...rest }) => rest)
                void queryClient.invalidateQueries({ queryKey: pendingReturnsKey })
              }}
            />
          </Card>
        ) : (
          <PendingRow
            key={entry.loanId}
            entry={entry}
            onSettled={(text) => setSettled((all) => ({ ...all, [entry.loanId]: { entry, text } }))}
          />
        ),
      )}
    </View>
  )
}

function PendingRow({ entry, onSettled }: { entry: PendingReturn; onSettled: (text: string) => void }) {
  const { space } = useTheme()
  const program = useReturnProgram()
  const queryClient = useQueryClient()
  const [result, setResult] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  const [checking, setChecking] = useState(false)
  const busy = useRef(false)

  async function check() {
    if (!program || busy.current) return
    busy.current = true
    setChecking(true)
    try {
      const read = await program.getLoan({ assetId: entry.assetId, loanId: entry.loanId })
      if (!read || read.loan.assetId !== entry.assetId || read.loan.deskId !== entry.deskId) {
        setResult({ tone: 'error', text: 'Loan not found or does not match. Keep the unit and ask an operator.' })
      } else if (read.loan.status === 'RETURNED' && read.loan.returnedAt) {
        const check = program.verifyReturn
          ? await program.verifyReturn({ assetId: entry.assetId, loanId: entry.loanId }, entry.evidence ?? null)
          : null
        if (check && !check.ok) {
          setResult({ tone: 'error', text: `Recorded RETURNED, but ${check.detail} Record it and ask an operator.` })
          return
        }
        await removePendingReturn(entry.loanId)
        onSettled(`Refunded. Confirmed returned ${formatUtc(read.loan.returnedAt)}.${check ? ` ${check.detail}` : ''}`)
        await queryClient.invalidateQueries({ queryKey: ['loan'] })
      } else {
        const resolved = await program.canRetryAttempt?.(entry)
        setResult({ tone: 'info', text: resolved
          ? 'The earlier attempt expired or failed. Scan the unit to re-check the loan before retrying.'
          : 'Still active onchain. The earlier attempt is unresolved. Check again before retrying.' })
      }
    } catch (error) {
      setResult({ tone: 'error', text: `Could not read the loan: ${formatError(error)}` })
    } finally {
      busy.current = false
      setChecking(false)
    }
  }

  return (
    <Card>
      <View testID={`pending-${entry.loanId}`} style={{ gap: space.xs }}>
        <Code>{entry.assetId}</Code>
        <Caption muted>
          Loan {entry.loanId} · sent {formatUtc(entry.submittedAt)} ·{' '}
          {entry.signature ? 'submitted' : 'outcome unknown'}
        </Caption>
      </View>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
      <Button
        testID={`pending-check-${entry.loanId}`}
        title="Check status"
        variant="secondary"
        size="md"
        icon={RefreshCw}
        loading={checking}
        disabled={!program}
        onPress={() => void check()}
      />
      {!program ? <Caption muted>Return signing is not connected in this build.</Caption> : null}
    </Card>
  )
}
