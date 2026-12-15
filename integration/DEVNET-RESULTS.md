# Return Desk devnet handoff · 14 December 2026

Solana devnet only. Practice tokens have no value. All amounts below are token units. No production deployment or personal wallet was used.

## Public evidence

- [Program 3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk](https://explorer.solana.com/address/3YsC2nAKrBpsHpctqgTyVt8yhi24NcpWhWwejjUa2sPk?cluster=devnet) · [deployment](https://explorer.solana.com/tx/4Cfq76PjgLGD1iuemRLDXD71vTDFKBfsR9UrUdopobYDvZAautd8mNH2R1f7shmx8HavTRPv1WVdZM6Lfrp6Y547?cluster=devnet)
- Verified genesis, executable, loader ownership, upgrade authority and deployed bytes. ProgramData fAVTn4qgchhbyNFmnF3MTTvgzcExA1ogvi2TVUgERBG. SHA-256 cea863582db3b4415d27fcd78a5e4dcd82107b685914ffaff91bc2087f600808.
- PB-07 [initial funding](https://explorer.solana.com/tx/2zLZxQFagJVYgqTH2GxvwD9VSktXxY7yj8UYX4TTHDLA6xvSgd2aq6cpomBXkZUApdkqXMKWmL7LprDLQphhxyfz?cluster=devnet) used the fixed practice offer. [Worker-only return](https://explorer.solana.com/tx/66eBNwe5pH1rWMotAFv8hEXduv38JLbpw1TYoph87SZJZuixKfWfMjm4bqEt9oaQh6h8dvMCevEnjQAmL261cVM?cluster=devnet) credited the original borrower 5,000 DEMO_SKR. Finalized borrower balance rose from 5,000 to 10,000 and vault balance fell from 5,000 to zero. The active pointer cleared. The client rejected a duplicate. Devnet simulation of the same instruction returned 6003 and balances stayed unchanged. See [result](verified-return.json).
- [Second funding](https://explorer.solana.com/tx/5QyagGTgYoUEQZFvn1mixqg1PW1LC5EedSmrnvMia19W2Vtk9KPDYyGZfJmKDZf74kTtk3DJV5z2A82VVHvKBZWX?cluster=devnet) used a [fresh four-hour quote](planned-second.json). The [prepared loan](prepared-loan.json) is ACTIVE with 5,018.691306 DEMO_SKR locked at verification. Due 15 December 2026 at 02:30:48 IST. Recheck before testing. An overdue item can still be returned.
- These scripts record one-time trials. Do not rerun seeding or repayment automatically. Keep chain/.practice/ private. Deployment, borrower and worker keys must never enter the mobile app or a repository.

## Runtime configuration

Use the existing server on 127.0.0.1 port 8789. On restart run the following from service/ in a local terminal.

~~~powershell
npm.cmd run build
node --env-file=.dev.vars scripts/local-devnet.mjs
~~~

Run these checks separately from service/.

~~~powershell
node scripts/check-live.mjs http://127.0.0.1:8789 4 SKR
node scripts/check-live.mjs http://127.0.0.1:8789 24 SKR
node scripts/check-live.mjs http://127.0.0.1:8789 4 USDC
~~~

All three returned HTTP 200. The live checks validated the same Hono application using a local Node HTTP listener. Wrangler dev on 8788 returned 503 on outbound reads and was stopped. No public Worker was deployed. Public RPCs may return 429. Wait and reconcile state before retrying. CoinGecko and Jupiter share the approved local quota with the existing project.

The configured pilot in mobile/.env.local selects the public devnet manifest and the loopback service. The template stays disabled by default. For a USB device with authorized ADB, run adb reverse tcp:8789 tcp:8789 and restart Metro from mobile/ with a cleared cache. Rebuild the app before relying on any embedded configuration. The original APK predates this deployment. Only the designated worker can return the prepared loan. A separate phone test wallet will need its own authorized role or a separate desk. No private keys are embedded. Device connection and actual phone signing remain unverified.

## Build and testing

The original chain/scripts/build.sh defaults to a legacy target. Do not use its default binary for public deployments. For this build the isolated Docker workspace used the same chain/src source with solana-program pinned to 2.3.0, the included [build lock](devnet_v3.lock), Anza platform-tools v1.57 Linux x86_64 (archive SHA-256 b0f7af104adf726fff2a6a09ea2eb2f2d2965c92295f4d7388c08d140e0c2b00), cargo build --target sbpfv3-solana-solana --release --locked and llvm-objcopy --strip-all. The byte-for-byte verified binary is chain/target/deploy/devnet_v3.so. Two earlier attempts used separate staging buffers and failed before deployment. Those buffers retain devnet rent. Never close the deployed program.

Run ./integration/check-v3.ps1 from the project root with Docker running. Solders 0.26 cannot load the new format. The [compatibility runner](test_v3.py) runs all 24 scenarios against the verified v3 binary under solders 0.29. It adapts fixture initialization, checks actual SPL TransferChecked inner instructions and success instead of a removed text log, and accepts absent closed accounts after verifying zero balance. Original tests stay unchanged. 24/24 scenarios passed. Backend 27/27 and mobile 267/267 passed including the live adapter. For the mobile live check set RETURN_DESK_LIVE_TEST=1 before npm.cmd test. The live test requires the local service. No physical inspection or user pilot has been performed.

