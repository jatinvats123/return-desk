import { describe, expect, it, vi } from 'vitest'
import { withWalletSession } from './wallet-session'

describe('wallet session lifecycle', () => {
  it('keeps the session alive until the wallet returns and then stops it', async () => {
    const order: string[] = []
    const session = {
      start: async () => { order.push('start') },
      stop: async () => { order.push('stop') },
    }
    const result = await withWalletSession(session, async () => { order.push('wallet'); return 'signed' })
    expect(result).toBe('signed')
    expect(order).toEqual(['start', 'wallet', 'stop'])
  })

  it('stops the service after a wallet failure', async () => {
    const session = { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn().mockResolvedValue(undefined) }
    await expect(withWalletSession(session, async () => { throw new Error('declined') })).rejects.toThrow('declined')
    expect(session.stop).toHaveBeenCalledOnce()
  })

  it('does not open the wallet when the foreground session cannot start', async () => {
    const action = vi.fn()
    const session = { start: vi.fn().mockRejectedValue(new Error('not visible')), stop: vi.fn() }
    await expect(withWalletSession(session, action)).rejects.toThrow('not visible')
    expect(action).not.toHaveBeenCalled()
  })

  it('preserves the returned signature even if native cleanup fails', async () => {
    const session = { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn().mockRejectedValue(new Error('cleanup')) }
    await expect(withWalletSession(session, async () => 'signature')).resolves.toBe('signature')
  })
})
