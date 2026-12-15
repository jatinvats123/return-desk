# Market observations

CoinGecko lookups bind Solana mainnet market reference mints to the `seeker`
and `usd-coin` IDs. These addresses supply read-only reference data. An
independently configured pair of classic six-decimal practice mints is checked
against devnet genesis and finalized mint state. The practice addresses must
be distinct from each other and both market reference addresses. See [Solana
Mobile’s SKR reference](https://solanamobile.com/skr) and [Circle’s USDC
reference](https://www.circle.com/multi-chain-usdc/solana).

The adapter checks USD price, last trade time, total USD reserve and 24-hour
USD volume using [CoinGecko token data](https://docs.coingecko.com/reference/token-data-contract-address).
The [token OHLCV endpoint](https://docs.coingecko.com/reference/token-ohlcv-token-address)
supplies 168 completed hourly candles by default. Duplicate, reversed,
missing, empty and invalid bars fail closed. The hour in progress is excluded.
The token’s aggregate reserve and volume are liquidity indicators. A separate
size-specific route is needed for the SKR decision.

Observations are at most 120 seconds old. Successful snapshots retain provider
and fetch times in a 15-second in-memory cache, with in-flight deduplication by
reference. Failed refreshes are never replaced with stale observations. The
adapter has no preview, replay, HTTP cache or shared KV binding. Its request
budget covers headers and the body, with a two-million-byte response cap.

**F1 live proof pending.** On 2026-12-14, the unauthenticated SKR token data
endpoint returned HTTP 401. No designated CoinGecko key was present in the
session environment. The test suite uses synthetic provider responses and
does not establish a dated live observation. F1 needs an authorized key with
access to token data and hourly OHLCV, plus the validated devnet practice pair.

USDC hourly history uses the USDC side of SOL/USDC pool Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE, with the returned base mint and ID checked. Both tokens require 168 complete hourly bars. If token metadata omits trade time, the latest trade for the reference mint must be at most 120 seconds old and its price within 5 percent of the aggregate mark. This is a pilot consistency check. A failed check prevents new quotes.
