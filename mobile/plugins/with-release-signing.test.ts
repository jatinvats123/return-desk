// No mocks. Proves release signing never falls back to the debug key, survives repeated prebuilds and leaves debug
// signing alone. Uses the Expo template's build.gradle shape (android/ is generated and not committed).
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { addReleaseSigning } = require('./with-release-signing.js') as { addReleaseSigning: (s: string) => string }

const GRADLE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}
`
const count = (s: string, needle: string) => s.split(needle).length - 1

describe('with-release-signing', () => {
  it('signs release with the private upload key and keeps debug on the debug key', () => {
    const out = addReleaseSigning(GRADLE)
    const types = out.slice(out.indexOf('buildTypes {'))
    expect(types).toMatch(/debug \{\s*signingConfig signingConfigs\.debug/)
    expect(types).toMatch(/release \{[\s\S]*?signingConfig signingConfigs\.release/)
    expect(count(types, 'signingConfig signingConfigs.debug')).toBe(1)
    expect(out).toContain("prop('RETURN_DESK_UPLOAD_STORE_FILE')")
    expect(out).toContain('Keep the release keystore outside the project folder.')
  })

  it('fails a release task without the key instead of falling back', () => {
    const out = addReleaseSigning(GRADLE)
    expect(out).toContain('gradle.taskGraph.whenReady')
    expect(out).toMatch(/The debug key is never used for release/)
    expect(out).not.toMatch(/storePassword '(?!android)/)
  })

  it('stores no key material or password in the build file', () => {
    const out = addReleaseSigning(GRADLE)
    const original = new Set(GRADLE.split('\n'))
    const added = out
      .split('\n')
      .filter((line) => !original.has(line))
      .join('\n')
    expect(added).toContain('RETURN_DESK_UPLOAD_KEY_PASSWORD')
    expect(added).not.toMatch(/storePassword ['"]|keyPassword ['"]|\.jks['"]|\.keystore['"]\)/)
  })

  it('is idempotent across repeated prebuilds', () => {
    const once = addReleaseSigning(GRADLE)
    expect(addReleaseSigning(once)).toBe(once)
    expect(count(once, 'return-desk: release signing begin')).toBe(1)
    expect(count(once, 'return-desk: release signing guard begin')).toBe(1)
  })

  it('refuses an unexpected build file rather than guessing', () => {
    expect(() => addReleaseSigning('android {}')).toThrow(/not found/)
  })
})
