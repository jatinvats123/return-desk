// Expo config plugin: release builds are signed only with a private upload key, never the debug key.
//
// The generated android/app/build.gradle signs release with signingConfigs.debug. Expo prebuild regenerates that file,
// so a hand edit would be lost; this plugin re-applies the change on every prebuild (idempotent, marker-delimited).
// The key and its passwords come from Gradle properties or environment variables supplied by the person building
// (for example ~/.gradle/gradle.properties or the current shell), never from this repository:
//   RETURN_DESK_UPLOAD_STORE_FILE      absolute path to a keystore OUTSIDE the project
//   RETURN_DESK_UPLOAD_STORE_PASSWORD
//   RETURN_DESK_UPLOAD_KEY_ALIAS
//   RETURN_DESK_UPLOAD_KEY_PASSWORD
// If any is missing, or the keystore is inside the project, a release task fails instead of falling back to debug.
// Debug builds are unchanged.
const { withAppBuildGradle } = require('expo/config-plugins')

const BEGIN = '// return-desk: release signing begin'
const END = '// return-desk: release signing end'
const CONFIG = `${BEGIN}
        release {
            def prop = { String name -> (findProperty(name) ?: System.getenv(name))?.toString() }
            def storePath = prop('RETURN_DESK_UPLOAD_STORE_FILE')
            if (storePath) {
                def store = new File(storePath).canonicalFile
                def repo = rootProject.projectDir.parentFile.canonicalFile
                if (store.path.startsWith(repo.path + File.separator)) {
                    throw new GradleException('Keep the release keystore outside the project folder.')
                }
                storeFile store
                storePassword prop('RETURN_DESK_UPLOAD_STORE_PASSWORD')
                keyAlias prop('RETURN_DESK_UPLOAD_KEY_ALIAS')
                keyPassword prop('RETURN_DESK_UPLOAD_KEY_PASSWORD')
            }
        }
        ${END}`
const GUARD_BEGIN = '// return-desk: release signing guard begin'
const GUARD_END = '// return-desk: release signing guard end'
const GUARD = `${GUARD_BEGIN}
gradle.taskGraph.whenReady { graph ->
    if (graph.allTasks.any { it.project == project && it.name.toLowerCase().contains('release') }) {
        def cfg = android.signingConfigs.release
        if (!cfg.storeFile || !cfg.storeFile.exists() || !cfg.storePassword || !cfg.keyAlias || !cfg.keyPassword) {
            throw new GradleException('Release signing needs RETURN_DESK_UPLOAD_STORE_FILE, _STORE_PASSWORD, _KEY_ALIAS and _KEY_PASSWORD (see plugins/with-release-signing.js). The debug key is never used for release.')
        }
    }
}
${GUARD_END}`

function replaceBlock(contents, begin, end, block) {
  const start = contents.indexOf(begin)
  if (start === -1) return null
  const stop = contents.indexOf(end, start)
  if (stop === -1) throw new Error(`with-release-signing: unterminated block ${begin}`)
  return contents.slice(0, start) + block + contents.slice(stop + end.length)
}

/** Adds the release signing config, points the release build type at it and appends the guard. Idempotent. */
function addReleaseSigning(contents) {
  let out = replaceBlock(contents, BEGIN, END, CONFIG)
  if (out === null) {
    const anchor = /signingConfigs \{\n(\s*)debug \{[\s\S]*?\n\1\}\n/
    if (!anchor.test(contents)) throw new Error('with-release-signing: signingConfigs.debug block not found')
    out = contents.replace(anchor, (m, indent) => `${m}${indent}${CONFIG}\n`)
  }
  const release = /(buildTypes \{[\s\S]*?\n(\s*)release \{[\s\S]*?)signingConfig signingConfigs\.debug/
  out = out.replace(release, '$1signingConfig signingConfigs.release')
  if (!/release \{[^}]*?signingConfig signingConfigs\.release/.test(out.slice(out.indexOf('buildTypes {'))))
    throw new Error('with-release-signing: release build type not found')
  const guarded = replaceBlock(out, GUARD_BEGIN, GUARD_END, GUARD)
  return guarded ?? `${out.trimEnd()}\n\n${GUARD}\n`
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') throw new Error('with-release-signing: expected a Groovy build.gradle')
    mod.modResults.contents = addReleaseSigning(mod.modResults.contents)
    return mod
  })
}

module.exports.addReleaseSigning = addReleaseSigning
