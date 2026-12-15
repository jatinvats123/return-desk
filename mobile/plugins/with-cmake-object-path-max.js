// Expo config plugin: cap CMake object-file paths for every native Android module (libraries and the app).
//
// Why: on Windows the Android SDK's bundled ninja (1.10.x, CMake 3.22.1) is not long-path aware. Reanimated's object
// files are nested under the full source path, which passes 260 characters in a normal user folder, so the debug
// build fails with "ninja: error: mkdir(...): No such file or directory". The Android CMake platform sets no
// CMAKE_OBJECT_PATH_MAX, so CMake never shortens them. Setting it makes CMake hash over-long object directories.
// 255: the app's codegen object dirs reach ~182 chars, so a hashed path (dir + 32-char hash + file) needs ~252 to
// fit; ninja's limit is 260 and unhashed directories stay under Windows' 248-char mkdir limit.
// Harmless on macOS/Linux. It only changes intermediate object file names, not sources or outputs.
const { withProjectBuildGradle } = require('expo/config-plugins')

const BEGIN = '// return-desk: CMAKE_OBJECT_PATH_MAX begin'
const END = '// return-desk: CMAKE_OBJECT_PATH_MAX end'
const BLOCK = `${BEGIN}
subprojects { sub ->
  ['com.android.library', 'com.android.application'].each { id ->
    sub.plugins.withId(id) {
      sub.android.defaultConfig.externalNativeBuild.cmake.arguments('-DCMAKE_OBJECT_PATH_MAX=255')
    }
  }
}
${END}`

/** Inserts the block before the root plugins, or replaces a previously injected block so updates apply. */
function addObjectPathMax(contents) {
  const start = contents.indexOf(BEGIN)
  if (start !== -1) {
    const end = contents.indexOf(END, start)
    if (end === -1) throw new Error('with-cmake-object-path-max: unterminated block in android/build.gradle')
    return contents.slice(0, start) + BLOCK + contents.slice(end + END.length)
  }
  // An older single-marker version is replaced too.
  const legacy = /\/\/ return-desk: CMAKE_OBJECT_PATH_MAX\nsubprojects \{[\s\S]*?\n\}\n/
  if (legacy.test(contents)) return contents.replace(legacy, BLOCK + '\n')
  const anchor = 'apply plugin: "expo-root-project"'
  if (!contents.includes(anchor)) throw new Error('with-cmake-object-path-max: android/build.gradle anchor not found')
  return contents.replace(anchor, `${BLOCK}\n\n${anchor}`)
}

module.exports = function withCmakeObjectPathMax(config) {
  return withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy')
      throw new Error('with-cmake-object-path-max: expected a Groovy build.gradle')
    mod.modResults.contents = addObjectPathMax(mod.modResults.contents)
    return mod
  })
}

module.exports.addObjectPathMax = addObjectPathMax
