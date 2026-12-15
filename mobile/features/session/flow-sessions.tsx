import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react'

/**
 * In-progress flows on this phone. Each focused flow (staff checkout, borrower checkout, return, personal round trip)
 * stays mounted in its own hidden tab, so its real state survives a tab switch, a trip to the wallet app and Android
 * Back. This store only carries a one-line summary of each, so Desk can offer to resume it. It never holds anything a
 * flow acts on: no quote, offer, request or signature.
 */
export type FlowId = 'checkout' | 'borrow' | 'return' | 'round'

export interface FlowSummary {
  /** The unit in the flow, e.g. PB-07. */
  item: string
  /** Where the flow stands, phrased as what happens next. */
  stage: string
}

export const FLOW_ROUTES: Record<FlowId, '/checkout' | '/borrow' | '/return' | '/round'> = {
  checkout: '/checkout',
  borrow: '/borrow',
  return: '/return',
  round: '/round',
}

export const FLOW_TITLES: Record<FlowId, string> = {
  checkout: 'Checkout',
  borrow: 'Your checkout',
  return: 'Return',
  round: 'Practice round trip',
}

type Store = {
  sessions: Partial<Record<FlowId, FlowSummary>>
  set: (flow: FlowId, summary: FlowSummary | null) => void
}

const FlowSessionContext = createContext<Store>({ sessions: {}, set: () => undefined })

export function FlowSessionProvider({ children }: PropsWithChildren) {
  const [sessions, setSessions] = useState<Store['sessions']>({})
  const set = useCallback((flow: FlowId, summary: FlowSummary | null) => {
    setSessions((all) => {
      const current = all[flow]
      if (summary === null) {
        if (!current) return all
        const { [flow]: _removed, ...rest } = all
        return rest
      }
      if (current && current.item === summary.item && current.stage === summary.stage) return all
      return { ...all, [flow]: summary }
    })
  }, [])
  const value = useMemo(() => ({ sessions, set }), [sessions, set])
  return <FlowSessionContext.Provider value={value}>{children}</FlowSessionContext.Provider>
}

/** Every in-progress flow, in a fixed order. */
export function useFlowSessions() {
  const { sessions } = useContext(FlowSessionContext)
  return (Object.keys(FLOW_ROUTES) as FlowId[]).flatMap((flow) => {
    const summary = sessions[flow]
    return summary ? [{ flow, ...summary }] : []
  })
}

const ScopeContext = createContext<((stage: string) => void) | null>(null)

/**
 * Wraps one flow's content. `item` is the unit in the flow (null when nothing is in progress). Components deeper in
 * the flow report their stage with `useReportStage`.
 */
export function FlowScope({ flow, item, children }: PropsWithChildren<{ flow: FlowId; item: string | null }>) {
  const { set } = useContext(FlowSessionContext)
  // A stage belongs to the unit it was reported for: a different unit starts with no stage line.
  const [reported, setReported] = useState<{ item: string | null; text: string } | null>(null)
  const stage = reported && reported.item === item ? reported.text : null
  const report = useCallback((text: string) => setReported({ item, text }), [item])
  useEffect(() => {
    set(flow, item ? { item, stage: stage ?? 'In progress' } : null)
  }, [flow, item, stage, set])
  useEffect(() => () => set(flow, null), [flow, set])
  return <ScopeContext.Provider value={report}>{children}</ScopeContext.Provider>
}

/** Reports this flow's current stage to Desk. Safe outside a flow: it does nothing there. */
export function useReportStage(stage: string | null) {
  const report = useContext(ScopeContext)
  useEffect(() => {
    if (report && stage) report(stage)
  }, [report, stage])
}

/** Reports one flow's summary directly, for a flow whose unit is only known deep inside it. Cleared on unmount. */
export function useFlowReport(flow: FlowId, summary: FlowSummary | null) {
  const { set } = useContext(FlowSessionContext)
  const item = summary?.item ?? null
  const stage = summary?.stage ?? null
  useEffect(() => {
    set(flow, item && stage ? { item, stage } : null)
  }, [flow, item, stage, set])
  useEffect(() => () => set(flow, null), [flow, set])
}
