import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statfsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const args = process.argv.slice(2)
const preview = args.length === 1 && args[0] === '--bundle-preview'
if (!preview && (args.length !== 2 || args[0] !== '--service-url')) {
  throw new Error('Use --service-url VERIFIED_HTTPS_ORIGIN, or --bundle-preview for an offline JS bundle.')
}

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('EXPO_PUBLIC_')))
env.EXPO_NO_DOTENV = '1'
env.CI = '1'

if (!preview) {
  const url = new URL(args[1])
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    !url.hostname.includes('.') || /(^localhost$|\.local$|\.localhost$|^[\d.]+$)/i.test(url.hostname)) {
    throw new Error('Use the approved public HTTPS origin. Local, credential-bearing and path-based URLs are rejected.')
  }
  const disk = statfsSync(root, { bigint: true })
  if (disk.bavail * disk.bsize < 3n * 1024n ** 3n) {
    throw new Error('Free 3 GiB for the Android release build or run this command in a larger build workspace.')
  }
  const { loan } = JSON.parse(readFileSync(join(root, 'config', 'verified-return.json'), 'utf8'))
  const unit = { deskId: loan.deskId, assetId: loan.assetId }
  async function read(path, params, budget) {
    const endpoint = new URL(path, url)
    if (params) endpoint.search = new URLSearchParams(params).toString()
    const response = await fetch(endpoint, { redirect: 'error', signal: AbortSignal.timeout(budget) })
    if (!response.ok) throw new Error(`${path} failed with HTTP ${response.status}.`)
    return response.json()
  }
  const [state, quote, receipt, compare] = await Promise.all([
    read('/health', null, 10_000),
    read('/v1/quote', { ...unit, termHours: '4', reference: 'SKR' }, 35_000),
    read('/v1/loan', { ...unit, loanId: loan.loanId }, 10_000),
    read('/v1/compare', { ...unit, reference: 'SKR' }, 20_000),
  ])
  // The paired comparison must be one live snapshot (the app refuses anything else; fail before building).
  if (compare.mode !== 'live_reference_devnet' || compare.short?.mode !== compare.mode ||
    compare.overnight?.mode !== compare.mode || compare.short.marketAt !== compare.overnight.marketAt ||
    compare.short.principalRaw !== compare.overnight.principalRaw || compare.short.expiresAt !== compare.overnight.expiresAt) {
    throw new Error('The public service must return one live 4h/24h comparison snapshot.')
  }
  if (state.service !== 'return-desk-service' || state.signingEnabled !== false ||
    quote.mode !== 'live_reference_devnet' || !/CoinGecko/.test(quote.source) || !(Date.parse(quote.expiresAt) > Date.now()) ||
    receipt.commitment !== 'finalized' || receipt.loan?.loanId !== loan.loanId || receipt.loan?.status !== 'RETURNED') {
    throw new Error('The public service must return a live quote and the finalized historical receipt.')
  }
  env.EXPO_PUBLIC_SERVICE_URL = url.origin
  env.EXPO_PUBLIC_DESK_DEVNET = '1'
}

function run(command, argv, directory = root) {
  const result = spawnSync(command, argv, { cwd: directory, env, stdio: 'inherit', windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

if (preview) {
  run(process.execPath, ['node_modules/expo/bin/cli', 'export', '--platform', 'android', '--output-dir', 'artifacts/offline-preview'])
  console.log('Offline JS preview only. It is not an APK and does not enable devnet settlement.')
} else {
  const android = join(root, 'android')
  const output = join(root, 'artifacts', 'return-desk-judge.apk')
  if (existsSync(output)) throw new Error('Archive the earlier APK before creating another candidate.')
  const windows = process.platform === 'win32'
  const wrapper = join(android, windows ? 'gradlew.bat' : 'gradlew')
  if (!existsSync(wrapper)) run(process.execPath, ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'android', '--no-install'])
  if (windows) run('cmd.exe', ['/d', '/c', 'gradlew.bat', ':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a'], android)
  else run('sh', ['gradlew', ':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a'], android)
  mkdirSync(dirname(output), { recursive: true })
  run('python', ['scripts/verify-judge-apk.py', join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), env.EXPO_PUBLIC_SERVICE_URL, output])
}
