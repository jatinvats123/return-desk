// Run from service/: node ../integration/verify-program.mjs <programId> ../chain/target/deploy/devnet_v3.so
// Read-only: compare deployed ProgramData bytes on devnet with a local binary. No keys, no writes.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(process.cwd() + '/package.json')
const { Connection, PublicKey } = require('@solana/web3.js')
const [programId, file] = process.argv.slice(2)
const c = new Connection('https://api.devnet.solana.com', 'finalized')
const genesis = await c.getGenesisHash()
const program = await c.getAccountInfo(new PublicKey(programId))
if (!program?.executable) throw new Error('not executable')
const programData = new PublicKey(program.data.subarray(4, 36))
const pd = await c.getAccountInfoAndContext(programData)
const data = pd.value.data
const slot = data.readBigUInt64LE(4)
const hasAuth = data[12] === 1
const authority = hasAuth ? new PublicKey(data.subarray(13, 45)).toBase58() : null
const local = readFileSync(file)
const deployed = data.subarray(45, 45 + local.length)
const tailZero = data.subarray(45 + local.length).every((b) => b === 0)
const h = (b) => createHash('sha256').update(b).digest('hex')
console.log(JSON.stringify({ genesis, programId, owner: program.owner.toBase58(), programData: programData.toBase58(), deploySlot: String(slot), upgradeAuthority: authority, readSlot: pd.context.slot, localSha256: h(local), deployedSha256: h(deployed), match: h(local) === h(deployed) && tailZero, checkedAt: new Date().toISOString() }))
