const { withAndroidManifest, withMainApplication, withDangerousMod } = require('expo/config-plugins')
const { copyFileSync, mkdirSync, readdirSync } = require('node:fs')
const { join } = require('node:path')

function addWalletSessionPackage(contents) {
  if (contents.includes('add(WalletSessionPackage())')) return contents
  const anchor = 'PackageList(this).packages.apply {'
  if (!contents.includes(anchor)) throw new Error('Wallet session: MainApplication package list not found')
  return contents.replace(anchor, `${anchor}\n          add(WalletSessionPackage())`)
}

module.exports = function withWalletSession(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest
    const permissions = manifest['uses-permission'] ??= []
    if (!permissions.some((p) => p.$['android:name'] === 'android.permission.FOREGROUND_SERVICE')) {
      permissions.push({ $: { 'android:name': 'android.permission.FOREGROUND_SERVICE' } })
    }
    const services = manifest.application[0].service ??= []
    if (!services.some((s) => s.$['android:name'] === '.WalletSessionService')) {
      services.push({ $: { 'android:name': '.WalletSessionService', 'android:exported': 'false', 'android:foregroundServiceType': 'shortService' } })
    }
    return mod
  })
  config = withMainApplication(config, (mod) => {
    mod.modResults.contents = addWalletSessionPackage(mod.modResults.contents)
    return mod
  })
  return withDangerousMod(config, ['android', (mod) => {
    const source = join(mod.modRequest.projectRoot, 'plugins', 'wallet-session')
    const destination = join(mod.modRequest.platformProjectRoot, 'app/src/main/java/com/jatinvats/returndesk')
    mkdirSync(destination, { recursive: true })
    for (const name of readdirSync(source)) {
      if (name.endsWith('.kt')) copyFileSync(join(source, name), join(destination, name))
    }
    return mod
  }])
}

module.exports.addWalletSessionPackage = addWalletSessionPackage
