// Static check: shipped code never imports test helpers, fixtures meant for tests, or the test runner. Fixture data the
// app may show (replay quotes, practice loans) is allowed only through modules that label it.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SHIPPED = ['app', 'components', 'constants', 'features', 'utils']

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory()
      ? files(path)
      : /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)
        ? [path]
        : []
  })
}

describe('mock isolation', () => {
  const shipped = SHIPPED.flatMap((dir) => files(join(ROOT, dir)))

  it('finds the shipped sources', () => {
    expect(shipped.length).toBeGreaterThan(20)
  })

  it.each(shipped.map((f) => [relative(ROOT, f).replaceAll('\\', '/'), f]))('%s imports no test code', (_, file) => {
    const source = readFileSync(file, 'utf8')
    expect(source).not.toMatch(/from ['"](@\/test\/|\.\.?\/.*test\/|vitest|@testing-library)/)
    expect(source).not.toMatch(/fixture-return-program/)
  })

  it('ships no default return program, so fixtures can never settle a return in the app', () => {
    const providers = readFileSync(join(ROOT, 'components/app-providers.tsx'), 'utf8')
    expect(providers).toMatch(/<ChainReturnProgramProvider>/)
    expect(providers).not.toMatch(/<ReturnProgramProvider/)
    const chain = readFileSync(join(ROOT, 'features/chain/use-chain.tsx'), 'utf8')
    expect(chain).toMatch(/gateway && gateway\.setup\.signingEnabled \? gateway\.returnProgram\(sender\) : null/)
  })
})
