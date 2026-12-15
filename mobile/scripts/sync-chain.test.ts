import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { render } from './sync-chain.mjs'

const ROOT = join(__dirname, '..')

describe('vendored chain client', () => {
  it('matches chain/exports/client.ts byte for byte, with its source hash in the header', () => {
    const source = readFileSync(join(ROOT, '..', 'chain', 'exports', 'client.ts'), 'utf8')
    expect(readFileSync(join(ROOT, 'generated', 'chain-client.ts'), 'utf8')).toBe(render(source))
  })
})
