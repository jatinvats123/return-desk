// Vendors the public P4 chain client into mobile with a source hash, so Metro only bundles files inside mobile/.
// `node scripts/sync-chain.mjs` writes it; `--check` fails if it differs from ../chain/exports/client.ts.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, '../chain/exports/client.ts')
const target = join(root, 'generated/chain-client.ts')

export function render(input) {
  const hash = createHash('sha256').update(input).digest('hex')
  return `// Generated from chain/exports/client.ts (SHA256 ${hash}). Do not edit: run npm run sync:chain.\n${input}`
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const output = render(readFileSync(source, 'utf8'))
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== output) {
      console.error('generated/chain-client.ts differs from chain/exports/client.ts. Run npm run sync:chain.')
      process.exit(1)
    }
    console.log('chain client in sync')
  } else {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, output)
    console.log(`wrote ${target}`)
  }
}
