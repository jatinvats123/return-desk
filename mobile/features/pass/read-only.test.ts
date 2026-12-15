// No mocks. Static guard: the new public surfaces (return pass, saved passes, scenarios, comparison decision and the
// receipt verdict) contain no path to a wallet signature, a quote change, a loan instruction or a staff action.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..')
const files = [
  ...readdirSync(join(ROOT, 'pass'))
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
    .map((f) => join(ROOT, 'pass', f)),
  join(ROOT, 'compare', 'scenario.ts'),
  join(ROOT, 'compare', 'compare-panel.tsx'),
  join(ROOT, 'check', 'verdict-view.tsx'),
  join(ROOT, '..', 'app', 'pass.tsx'),
]

const FORBIDDEN = [
  /signMessages|signTransactions|sendTransactions|signIn\b/,
  /\.connect\(/,
  /createOffer|fundLoan|returnLoan|buildReturn|buildFund/,
  /useReturnFlow|useReturnProgram|useStaffState|ReturnProgram/,
  /useQuote\b|setQueryData\(\s*\[\s*'quote'/,
  /features\/(checkin|offer|return|borrow)\//,
]

describe('new surfaces are read-only', () => {
  it.each(files.map((f) => [f.replace(/^.*mobile[\\/]/, ''), f]))('%s', (_, file) => {
    const text = readFileSync(file, 'utf8')
    for (const pattern of FORBIDDEN) expect(text, String(pattern)).not.toMatch(pattern)
  })
})
