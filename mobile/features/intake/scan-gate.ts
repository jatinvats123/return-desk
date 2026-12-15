/**
 * Suppresses repeated scans. The camera reports the same QR many times a second; only the first read of a value is
 * handled until it has been out of view for `cooldownMs`. While locked (a result is being handled), every read is
 * dropped.
 */
export function createScanGate({
  cooldownMs = 2500,
  now = Date.now,
}: { cooldownMs?: number; now?: () => number } = {}) {
  let last: { value: string; at: number } | null = null
  let locked = false
  return {
    accept(value: string): boolean {
      const at = now()
      if (locked) return false
      if (last && last.value === value && at - last.at < cooldownMs) {
        // Keep extending while the same code stays in view.
        last.at = at
        return false
      }
      last = { value, at }
      return true
    },
    lock() {
      locked = true
    },
    unlock() {
      locked = false
    },
    reset() {
      last = null
      locked = false
    },
  }
}

export type ScanGate = ReturnType<typeof createScanGate>
