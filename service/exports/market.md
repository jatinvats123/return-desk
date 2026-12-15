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

## Live market verification

The [15 December 2026 HTTPS probe](../../integration/judge-api/2026-12-15-https-wifi-F2.jsonl#L2) recorded one SKR snapshot for both terms. Historical lows of $40.66 for four hours and $39.25 for 24 hours both cleared the $36 floor.

The [controlled comparison test](../test/compare.test.ts#L41-L58) uses synthetic prices to exercise the overnight refusal separately. Live token and hourly OHLCV requests require a CoinGecko API key.

USDC hourly history uses the USDC side of SOL/USDC pool Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE, with the returned base mint and ID checked. Both tokens require 168 complete hourly bars. If token metadata omits trade time, the latest trade for the reference mint must be at most 120 seconds old and its price within 5 percent of the aggregate mark. This is a pilot consistency check. A failed check prevents new quotes.
