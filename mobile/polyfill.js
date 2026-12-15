import { Buffer } from 'buffer'
import { install } from 'react-native-quick-crypto'
import { keepSubarrayType } from './utils/buffer-subarray'

install()
// @solana/web3.js hands back account data as the `buffer` package's Buffer. On Hermes its subarray() loses the Buffer
// type, which breaks every devnet account check; see utils/buffer-subarray.ts.
keepSubarrayType(Buffer)
