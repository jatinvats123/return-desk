// LIVE, opt-in only (RETURN_DESK_LIVE_TEST=1): read-only public devnet reads and the approved local price service.
// Nothing is signed or sent. Skipped in the normal suite.
import { expect, it } from 'vitest'
import { laterSlip, readChallenge } from '@/features/check/return-challenge-evidence'
import { createLiveCompareAdapter } from '@/features/compare/live-compare-adapter'
import { pilotEvidenceSource } from './evidence-source'
import { verifyReceipt } from './loan-evidence'
import { RECEIPT_EXAMPLES } from './pinned'
import { decide, DROPS, scenarioFor } from '@/features/compare/scenario'

const LIVE = process.env.RETURN_DESK_LIVE_TEST === '1'

it.runIf(LIVE)('verifies the challenge on devnet or confirms that the pinned case has moved on', async () => {
  const source = pilotEvidenceSource()
  if (!source) throw new Error('Pilot desk is not configured')
  const result = await readChallenge(source)
  expect(result.kind).not.toBe('unavailable')
  if (result.kind === 'verified') {
    expect(result.loan.loanId).toBe(laterSlip?.receipt.loanId)
    expect(result.loan.principalRaw).toBe(laterSlip?.pinned.loan.principalRaw)
  }
}, 60_000)

it.runIf(LIVE)(
  'verifies both example slips against devnet with the pinned read-only client',
  async () => {
    const source = pilotEvidenceSource()
    if (!source) throw new Error('Pilot desk is not configured')
    for (const example of RECEIPT_EXAMPLES) {
      const verdict = await verifyReceipt(example.receipt, source)
      console.info(
        example.key,
        verdict.kind,
        verdict.kind === 'checked'
          ? `${verdict.receipt.title} · ${verdict.receipt.amount} | ${verdict.item.title} · ${verdict.item.amount ?? ''} | slot ${verdict.slot}`
          : verdict.detail,
      )
      expect(['checked', 'transition', 'unavailable']).toContain(verdict.kind)
      if (verdict.kind === 'checked' && example.key === 'prior') expect(verdict.receipt.state).toBe('refunded')
    }
  },
  60_000,
)

it.runIf(LIVE && process.env.RETURN_DESK_COMPARE_URL)(
  'reads a strict 4h/24h comparison from the approved local service',
  async () => {
    const api = createLiveCompareAdapter(process.env.RETURN_DESK_COMPARE_URL!)
    const c = await api.getComparison({ deskId: 'desk1', assetId: 'PB-07', reference: 'SKR' })
    expect([c.short.termHours, c.overnight.termHours]).toEqual([4, 24])
    expect(c.short.marketAt).toBe(c.overnight.marketAt)
    // One snapshot: same live mode, principal, mark, floor, policy and expiry (the parser already refuses otherwise).
    expect([c.mode, c.short.mode, c.overnight.mode]).toEqual(Array(3).fill('live_reference_devnet'))
    for (const f of ['principalRaw', 'marketValueUsd', 'minAcceptedEndUsd', 'policyVersion', 'expiresAt'] as const)
      expect(c.short[f]).toBe(c.overnight[f])
    // The decision and every scenario are derived locally from this one answer, with units due back unchanged.
    const d = decide(c)
    expect(d.eligibleTerms).toEqual([c.short, c.overnight].filter((q) => q.eligible).map((q) => q.termHours))
    for (const drop of DROPS) expect(scenarioFor(c, drop).principalRaw).toBe(c.short.principalRaw)
    console.log(
      'compare',
      c.short.marketAt,
      c.short.principalRaw,
      `4h ${c.short.worstEndUsd} ${c.short.reason}`,
      `24h ${c.overnight.worstEndUsd} ${c.overnight.reason}`,
      '|',
      d.title,
      '| -10%:',
      scenarioFor(c, 10).terms.map((t) => `${t.termHours}h ${t.clears}`).join(' '),
    )
  },
  30_000,
)
