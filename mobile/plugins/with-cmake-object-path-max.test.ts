import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { addObjectPathMax } = require('./with-cmake-object-path-max.js') as { addObjectPathMax: (s: string) => string }

const GRADLE = 'allprojects {}\n\napply plugin: "expo-root-project"\napply plugin: "com.facebook.react.rootproject"\n'
const count = (s: string, needle: string) => s.split(needle).length - 1

describe('with-cmake-object-path-max', () => {
  it('caps CMake object paths for libraries and the app, before the root plugins are applied', () => {
    const out = addObjectPathMax(GRADLE)
    expect(out).toContain("cmake.arguments('-DCMAKE_OBJECT_PATH_MAX=255')")
    expect(out).toContain("['com.android.library', 'com.android.application']")
    expect(out.indexOf('CMAKE_OBJECT_PATH_MAX')).toBeLessThan(out.indexOf('apply plugin: "expo-root-project"'))
  })

  it('is idempotent across repeated prebuilds', () => {
    const once = addObjectPathMax(GRADLE)
    expect(addObjectPathMax(once)).toBe(once)
  })

  it('replaces an older injected block instead of keeping it', () => {
    const legacy = GRADLE.replace(
      'apply plugin: "expo-root-project"',
      '// return-desk: CMAKE_OBJECT_PATH_MAX\nsubprojects { sub ->\n  sub.plugins.withId(\'com.android.library\') {\n    x\n  }\n}\n\napply plugin: "expo-root-project"',
    )
    const out = addObjectPathMax(legacy)
    expect(count(out, 'subprojects {')).toBe(1)
    expect(out).toBe(addObjectPathMax(GRADLE))
    expect(out).toContain('com.android.application')
  })

  it('fails loudly if the template changes shape', () => {
    expect(() => addObjectPathMax('allprojects {}')).toThrow(/anchor not found/)
  })
})
