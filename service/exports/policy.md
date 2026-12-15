# Pilot eligibility policy

`pilot-risk-v1` proposes practice units. A desk worker must independently
approve exact terms and commit the expiring offer through the chain export.

For SKR, a nominal $42 target divided by the observed SKR reference price
determines the test deposit. The service rounds up to the smallest atomic unit.
For example, a synthetic $0.00841 price requires `4994054697` atomic units.
Calculations use integers, with provider observations represented at up to 18
USD decimal places and displayed estimates rounded down to six. The nominal
replacement benchmark is $40 and the illustrative downside floor is $36.
They are policy assumptions for the pilot inventory, with no price promise.

The horizon includes the request plus two hours of grace and two hours of
resolution. For every completed close pair at that distance, apply the end to
start price ratio to the current mark. Use the lowest result, capped by the
current mark. At least 48 overlapping windows from 168 hourly bars are needed.
Historical closes omit within-hour extremes and cannot predict future recovery.

SKR also requires at least $10,000 reported reserve and $1,000 24-hour volume.
An indicative exact-size SKR-to-USDC quote must provide a minimum output at
50 bps slippage. Convert that output to a USD estimate using a fresh CoinGecko
USDC mark. The result must cover both $36 and 95% of the current SKR mark. Over
105% indicates disagreement and fails closed. A 30-second route age and a
recent mainnet context slot bound the read. The adapter only asks Jupiter for
quote data. It creates no transaction or trade. We chose the documented Metis
V1 quote endpoint because it provides a minimum output without obtaining a
transaction payload. Jupiter lists it as superseded, so reverify availability
before deployment. [Jupiter quote documentation](https://developers.jup.ag/docs/swap/v1/get-quote)

USDC is a separately requested choice of 42 DEMO_USDC units. Current CoinGecko
USDC spot determines its USD comparison to the same floor. It does not inherit
an SKR approval, initiate conversion or assume $1 per unit. An offered quote
expires within 60 seconds and earlier if an input expires first.

Examples below use synthetic data and no real assets. The short-versus-overnight
showcase is the versioned replay fixture, served only inside tests.

| Test input | Expected output |
| --- | --- |
| Replay, 4 hours | `5000000000`, `36.28`, `WITHIN_POLICY` |
| Replay, 24 hours | `5000000000`, `33.79`, `DURATION_RISK` |
| Synthetic live-policy input, SKR with low route minimum | HTTP 200, `eligible=false`, `INSUFFICIENT_LIQUIDITY` |
| Synthetic live-policy input, USDC mark $0.97 | `42000000`, `40.740000`, `WITHIN_POLICY` |
| Missing history, stale required input or unavailable route | HTTP 503 with a reasoned error, no advisory terms |

Refunds use the bound original chain principal and have no dependency on this
policy, market observations or routing.
