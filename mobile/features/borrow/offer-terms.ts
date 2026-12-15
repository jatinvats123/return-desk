import { expirySeconds } from '@/features/chain/chain-gateway'
import { Loan } from '@/features/loan/loan'
import { Quote } from '@/features/quote/quote'
import type { Config } from '@/generated/chain-client'

export interface TermsMismatch {
  field: string
  shown: string
  onchain: string
}

/**
 * Compares the onchain offer, which is what the wallet will actually sign, with the live quote on screen and the
 * pinned configuration. Any difference blocks funding: the borrower must see the same terms they are asked to lock.
 */
export function compareOfferToQuote(offer: Loan, quote: Quote, config: Readonly<Config>): TermsMismatch[] {
  const out: TermsMismatch[] = []
  const diff = (field: string, shown: string | number, onchain: string | number | null) => {
    if (String(shown) !== String(onchain)) out.push({ field, shown: String(shown), onchain: String(onchain) })
  }
  diff('Program', config.programId, offer.programId)
  diff('Network', 'devnet', offer.cluster)
  diff('Desk', quote.deskId, offer.deskId)
  diff('Item', quote.assetId, offer.assetId)
  diff('Desk worker', config.worker, offer.worker)
  diff('Test token', config.mints[quote.testAsset as keyof Config['mints']] ?? 'unknown', offer.mint)
  diff('Deposit (atomic units)', quote.principalRaw, offer.principalRaw)
  diff('Duration (hours)', quote.termHours, offer.termHours)
  // Compared as instants: the chain renders milliseconds, the quote may not.
  const instant = (iso: string | null) =>
    iso && Number.isFinite(Date.parse(iso)) ? new Date(Date.parse(iso)).toISOString() : String(iso)
  diff('Offer expiry', instant(expirySeconds(quote.expiresAt)), instant(offer.quoteExpiresAt))
  diff('Policy', quote.policyVersion, offer.policyVersion)
  return out
}
