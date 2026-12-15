// Opt-in "Save on this phone" for return passes. Stores only public receipt locators (the exact receipt code) bound
// to this app's network, program and desk. Never a wallet address, balance, status, verdict, signature or anything
// that could act as authority. A saved pass is shown offline only as "Saved copy · status unknown"; every current
// verdict is re-read live.
import AsyncStorage from '@react-native-async-storage/async-storage'
import pilot from '@/config/devnet-pilot.json'
import { parseReceiptCode } from '@/features/receipt/receipt-code'

export const SAVED_PASSES_KEY = 'return-desk:saved-passes'
export const SAVED_PASSES_VERSION = 1
export const MAX_SAVED_PASSES = 5
/** Anything larger than this cannot be a valid store and is treated as corrupt without parsing. */
const MAX_STORED_BYTES = 2048

export interface SavedPass {
  code: string
  savedAt: string
}

interface StoredPasses {
  v: typeof SAVED_PASSES_VERSION
  cluster: string
  programId: string
  deskId: string
  passes: SavedPass[]
}

export type SavedPassProblem = 'corrupt' | 'other-network' | null

export interface SavedPassState {
  passes: SavedPass[]
  /** Why stored data was discarded: unreadable, or saved for another network, program or desk. */
  problem: SavedPassProblem
}

const binding = () => ({
  cluster: pilot.config.cluster,
  programId: pilot.config.programId,
  deskId: pilot.config.deskId,
})
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/

function validPass(p: unknown, deskId: string): p is SavedPass {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false
  const { code, savedAt, ...rest } = p as Record<string, unknown>
  if (Object.keys(rest).length || typeof code !== 'string' || typeof savedAt !== 'string') return false
  if (!ISO.test(savedAt) || Number.isNaN(Date.parse(savedAt))) return false
  const parsed = parseReceiptCode(code)
  return parsed.ok && parsed.value.code === code && parsed.value.deskId === deskId
}

/** Strict reader. Unknown versions, extra fields, oversize data or any invalid entry discard the whole store. */
export function parseSavedPasses(raw: string | null): SavedPassState {
  if (raw === null) return { passes: [], problem: null }
  if (raw.length > MAX_STORED_BYTES) return { passes: [], problem: 'corrupt' }
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return { passes: [], problem: 'corrupt' }
  }
  const s = data as Partial<StoredPasses> & Record<string, unknown>
  if (!s || typeof s !== 'object' || Array.isArray(s) || s.v !== SAVED_PASSES_VERSION)
    return { passes: [], problem: 'corrupt' }
  const keys = Object.keys(s).sort().join(',')
  if (keys !== 'cluster,deskId,passes,programId,v' || !Array.isArray(s.passes) || s.passes.length > MAX_SAVED_PASSES)
    return { passes: [], problem: 'corrupt' }
  const b = binding()
  if (s.cluster !== b.cluster || s.programId !== b.programId || s.deskId !== b.deskId)
    return { passes: [], problem: 'other-network' }
  if (!s.passes.every((p) => validPass(p, b.deskId))) return { passes: [], problem: 'corrupt' }
  const codes = new Set(s.passes.map((p) => p.code))
  if (codes.size !== s.passes.length) return { passes: [], problem: 'corrupt' }
  return { passes: s.passes.map(({ code, savedAt }) => ({ code, savedAt })), problem: null }
}

/** Reads the store. Discarded data is removed so it cannot resurface later. */
export async function loadSavedPasses(): Promise<SavedPassState> {
  const raw = await AsyncStorage.getItem(SAVED_PASSES_KEY)
  const state = parseSavedPasses(raw)
  if (state.problem) await AsyncStorage.removeItem(SAVED_PASSES_KEY)
  return state
}

async function write(passes: SavedPass[]) {
  if (!passes.length) return AsyncStorage.removeItem(SAVED_PASSES_KEY)
  const stored: StoredPasses = { v: SAVED_PASSES_VERSION, ...binding(), passes }
  await AsyncStorage.setItem(SAVED_PASSES_KEY, JSON.stringify(stored))
}

/** Explicit user action only. Newest first; the oldest pass is dropped beyond the limit. */
export async function savePass(code: string, now = new Date()): Promise<SavedPass[]> {
  const parsed = parseReceiptCode(code)
  if (!parsed.ok || parsed.value.code !== code || parsed.value.deskId !== pilot.config.deskId)
    throw new Error('Only a valid receipt for this desk can be saved.')
  const { passes } = await loadSavedPasses()
  const next = [{ code, savedAt: now.toISOString() }, ...passes.filter((p) => p.code !== code)].slice(
    0,
    MAX_SAVED_PASSES,
  )
  await write(next)
  return next
}

export async function removePass(code: string): Promise<SavedPass[]> {
  const { passes } = await loadSavedPasses()
  const next = passes.filter((p) => p.code !== code)
  await write(next)
  return next
}
