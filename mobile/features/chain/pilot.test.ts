import { expect, it } from 'vitest'
import { parseChainSetup } from './chain-setup'
import { createLiveQuoteAdapter } from '../quote/live-quote-adapter'
import pilot from '@/config/devnet-pilot.json'

it('checks the devnet trial manifest and its isolated worker', () => {
  expect(parseChainSetup(pilot)).toMatchObject({
    status: 'ready',
    preparedLoan: { assetId: 'PB-07', loanId: pilot.loan.loanId },
    config: { cluster: 'devnet', practice: true, worker: pilot.config.worker },
  })
})

it.runIf(process.env.RETURN_DESK_LIVE_TEST === '1')('checks a real quote with the mobile adapter', async () => {
  const api = createLiveQuoteAdapter('http://127.0.0.1:8789')
  const quote = await api.getQuote({ deskId: 'desk1', assetId: 'PB-07', termHours: 4, reference: 'SKR' })
  if (!quote) throw new Error('Expected a live quote')
  expect(quote.mode).toBe('live_reference_devnet')
  expect(Date.parse(quote.expiresAt)).toBeGreaterThan(Date.now())
}, 12000)
