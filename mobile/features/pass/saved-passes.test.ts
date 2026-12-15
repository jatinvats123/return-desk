// MOCK: AsyncStorage (vitest-native in-memory preset). Proves the saved pass store keeps only bounded, versioned,
// validated public receipt codes for this network/program/desk and fails closed on anything else.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it } from 'vitest'
import examples from '@/config/receipt-examples.json'
import pilot from '@/config/devnet-pilot.json'
import {
  loadSavedPasses,
  MAX_SAVED_PASSES,
  parseSavedPasses,
  removePass,
  SAVED_PASSES_KEY,
  savePass,
} from './saved-passes'

const code = (i: number) => `rd:receipt:v1:desk1:PB-0${i % 10}:${i.toString(16).padStart(64, 'a')}`
const store = (o: unknown) => JSON.stringify(o)
const base = { v: 1, cluster: 'devnet', programId: pilot.config.programId, deskId: 'desk1' }

describe('saved passes', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
  })

  it('starts empty, saves only on request and survives a cold start (fresh read)', async () => {
    expect(await loadSavedPasses()).toEqual({ passes: [], problem: null })
    await savePass(examples.prior, new Date('2026-12-15T05:00:00.000Z'))
    const again = await loadSavedPasses()
    expect(again.passes).toEqual([{ code: examples.prior, savedAt: '2026-12-15T05:00:00.000Z' }])
  })

  it('stores nothing but the public code, save time and the network binding', async () => {
    await savePass(examples.second)
    const raw = JSON.parse((await AsyncStorage.getItem(SAVED_PASSES_KEY))!)
    expect(Object.keys(raw).sort()).toEqual(['cluster', 'deskId', 'passes', 'programId', 'v'])
    expect(Object.keys(raw.passes[0]).sort()).toEqual(['code', 'savedAt'])
    expect(JSON.stringify(raw)).not.toMatch(/borrower|wallet|balance|status|signature|RETURNED|ACTIVE/i)
  })

  it('dedupes, keeps newest first and is bounded', async () => {
    for (let i = 1; i <= MAX_SAVED_PASSES + 2; i++) await savePass(code(i))
    await savePass(code(3))
    const { passes } = await loadSavedPasses()
    expect(passes).toHaveLength(MAX_SAVED_PASSES)
    expect(passes[0].code).toBe(code(3))
    expect(new Set(passes.map((p) => p.code)).size).toBe(MAX_SAVED_PASSES)
  })

  it('removes one pass and deletes the key when the last one goes', async () => {
    await savePass(examples.prior)
    await savePass(examples.second)
    expect((await removePass(examples.prior)).map((p) => p.code)).toEqual([examples.second])
    await removePass(examples.second)
    expect(await AsyncStorage.getItem(SAVED_PASSES_KEY)).toBeNull()
  })

  it('handles storage deleted by the system', async () => {
    await savePass(examples.prior)
    await AsyncStorage.clear()
    expect(await loadSavedPasses()).toEqual({ passes: [], problem: null })
  })

  it.each([
    ['not JSON', '{oops'],
    ['wrong version', store({ ...base, v: 2, passes: [] })],
    ['extra field', store({ ...base, wallet: 'x', passes: [] })],
    [
      'extra pass field',
      store({ ...base, passes: [{ code: examples.prior, savedAt: '2026-12-15T05:00:00Z', status: 'RETURNED' }] }),
    ],
    ['invalid code', store({ ...base, passes: [{ code: 'rd:v1:desk1:PB-07', savedAt: '2026-12-15T05:00:00Z' }] })],
    ['bad time', store({ ...base, passes: [{ code: examples.prior, savedAt: 'yesterday' }] })],
    [
      'duplicate',
      store({ ...base, passes: [1, 2].map(() => ({ code: examples.prior, savedAt: '2026-12-15T05:00:00Z' })) }),
    ],
    [
      'too many',
      store({ ...base, passes: [1, 2, 3, 4, 5, 6].map((i) => ({ code: code(i), savedAt: '2026-12-15T05:00:00Z' })) }),
    ],
    ['oversize', 'x'.repeat(5000)],
    ['array', '[]'],
  ])('discards a corrupt store (%s) and removes it', async (_, raw) => {
    await AsyncStorage.setItem(SAVED_PASSES_KEY, raw)
    expect(await loadSavedPasses()).toEqual({ passes: [], problem: 'corrupt' })
    expect(await AsyncStorage.getItem(SAVED_PASSES_KEY)).toBeNull()
  })

  it.each([
    ['mainnet', { cluster: 'mainnet-beta' }],
    ['another program', { programId: '11111111111111111111111111111111' }],
    ['another desk', { deskId: 'desk2' }],
  ])('drops passes saved for %s', async (_, change) => {
    await AsyncStorage.setItem(
      SAVED_PASSES_KEY,
      store({ ...base, ...change, passes: [{ code: examples.prior, savedAt: '2026-12-15T05:00:00Z' }] }),
    )
    expect(await loadSavedPasses()).toEqual({ passes: [], problem: 'other-network' })
  })

  it('refuses to save anything that is not a valid receipt for this desk', async () => {
    await expect(savePass('rd:v1:desk1:PB-07')).rejects.toThrow()
    await expect(savePass(examples.prior + ' ')).rejects.toThrow()
    expect(await AsyncStorage.getItem(SAVED_PASSES_KEY)).toBeNull()
  })

  it('parser accepts a well-formed store', () => {
    const ok = parseSavedPasses(
      store({ ...base, passes: [{ code: examples.prior, savedAt: '2026-12-15T05:00:00.000Z' }] }),
    )
    expect(ok.problem).toBeNull()
    expect(ok.passes).toHaveLength(1)
  })
})
