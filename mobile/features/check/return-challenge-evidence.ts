import { verifyReceipt, type EvidenceSource } from '@/features/receipt/loan-evidence'
import { RECEIPT_EXAMPLES } from '@/features/receipt/pinned'

export const priorSlip = RECEIPT_EXAMPLES.find((example) => example.key === 'prior')
export const laterSlip = RECEIPT_EXAMPLES.find((example) => example.key === 'second')

// Public HTTPS probe, integration/judge-api/2026-12-15-https-wifi-F2.jsonl, quote-SKR-4h.
// A dated example for explicit replay, never passed into the normal quote or signing flow.
export const recordedEstimate = {
  principalRaw: '4993969444',
  marketAt: '2026-12-15T07:16:21.000Z',
  policyVersion: 'pilot-risk-v1',
  termHours: 4,
  testAsset: 'DEMO_SKR',
  decimals: 6,
} as const

export async function readChallenge(source: EvidenceSource) {
  if (!priorSlip || !laterSlip) return { kind: 'unavailable' } as const

  const prior = await verifyReceipt(priorSlip.receipt, source)
  if (prior.kind !== 'checked' || prior.receipt.state !== 'refunded' || !prior.receipt.refundSignature)
    return { kind: 'unavailable' } as const

  if (prior.item.state === 'unknown') return { kind: 'unavailable' } as const
  if (prior.item.loan?.loanId !== laterSlip.receipt.loanId) return { kind: 'changed' } as const

  // Verify the outstanding loan itself, including its vault. The older receipt's item pointer alone
  // is insufficient for saying the later deposit remains locked.
  const later = await verifyReceipt(laterSlip.receipt, source)
  if (later.kind !== 'checked') return { kind: 'unavailable' } as const
  if (later.receipt.state === 'refunded') return { kind: 'changed' } as const
  if (
    (later.receipt.state !== 'active' && later.receipt.state !== 'overdue') ||
    later.item.state !== 'this-loan' ||
    later.receipt.issues.length ||
    !later.receipt.loan ||
    later.slot <= 0 ||
    later.slot < prior.slot
  )
    return { kind: 'unavailable' } as const

  return {
    kind: 'verified',
    loan: later.receipt.loan,
    refundSignature: prior.receipt.refundSignature,
    checkedAt: later.checkedAt,
    slot: later.slot,
  } as const
}
