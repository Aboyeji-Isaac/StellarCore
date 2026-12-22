# Research: can StellarCore use Zeam's current USDC → BRL responses?

- **Issue:** #773
- **Source under review:** Zeam, `zeam.money`, corridor `usdc-us-brl-br`
  (the only entry in [`REVIEWED_LIVE_RATE_SOURCES`](../../constants/liveRateSources.ts))
- **Dates checked:** 2026-12-21 (three runs), 2026-12-22 (three runs, 20 minutes apart)
- **Recommendation:** contact Zeam with the evidence below

## Summary

No. Zeam's public SEP-38 service returns the same `/price` body on every
request, and that body fails StellarCore's arithmetic check every time. The
body is byte-for-byte the one recorded on 2026-09-26 in
[`verification-second-sep38-usdc-brl.md`](../verification-second-sep38-usdc-brl.md).
It does not change with the amount or delivery method asked for, and it always
says `"sell_amount": "100"`, even when 1, 10 or 1000 USDC is requested. That is
placeholder data, not a price.

Until #825, production did not get that far. Zeam's `stellar.toml` sets
`TRANSFER_SERVER = ""`, which the SEP-1 parser at `b170213` rejected, so each
run failed while preparing the source (`DISCOVERY_INVALID_DATA`) and never
requested a price. Since #825 (`6fe1cdf`, now on `contributions`) the parser
drops the empty field, discovery succeeds, and the production run fails at
normalization with `ARITHMETIC_INCONSISTENCY` instead. That failure counts
toward suppression, so the source is suppressed after three scheduled runs.
Either way, StellarCore collects no Zeam rates.

## How the checks were run

Each run called StellarCore's own code on Node 22: `contributions` at
`b170213` for the six runs in the table, and once more at `660d6a7`, after
#825 landed, to see what production does today:

1. `buildReviewedLiveRateCandidates(REVIEWED_LIVE_RATE_SOURCES)`, the
   production preparation step: SEP-1 discovery of `zeam.money`, then
   `/prices`.
2. Where step 1 failed (every run at `b170213`), the SEP-38 endpoints were
   called directly at the `ANCHOR_QUOTE_SERVER` the TOML advertises, with the
   request production builds from the reviewed source: `getSep38Prices`,
   `getSep38Info` and `getSep38IndicativePrice`. At `660d6a7` preparation
   succeeded, so the candidate it built was used as is.
3. Each `/price` result was passed to `normalizeIndicativeRate` with the
   reviewed corridor and request, exactly as `lib/rates/rateEngine.ts` does.
   The result was printed, never stored: no database was connected.

Requests went through the production egress transport (`createEgressFetch`),
wrapped only to record the time, URL, status and raw body. Only unauthenticated
`GET` requests were made, to `stellar.toml`, `/info`, `/prices` and `/price`.
The wrapper refused anything else, and no firm quote (`/quote`) was requested.

To tell a real price from a fixed one, `/price` was also requested with other
amounts and delivery methods (table below). These are the same public,
indicative requests with different parameters.

## Requests

Quote server: `https://anchor.zeam.money/sep38`. The USDC asset is
`stellar:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`,
URL-encoded in the requests as sent.

| Request | URL |
| --- | --- |
| SEP-1 | `https://zeam.money/.well-known/stellar.toml` |
| `/info` | `https://anchor.zeam.money/sep38/info` |
| `/prices` | `https://anchor.zeam.money/sep38/prices?sell_asset=stellar%3AUSDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&sell_amount=100` |
| `/price` (production) | `https://anchor.zeam.money/sep38/price?sell_asset=stellar%3AUSDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&buy_asset=iso4217%3ABRL&sell_amount=100&buy_delivery_method=PIX&country_code=BR&context=sep31` |

The `/price` variations changed one parameter of the production request:
`sell_amount` to `1`, `10` or `1000`; `buy_delivery_method` to `cash` or `ACH`;
or `buy_amount=100` in place of `sell_amount`.

## Responses

Every response below was byte-for-byte identical in every run on both days.
SHA-256 prefixes are given so later runs can be compared.

**`stellar.toml`:** HTTP 200, `text/plain`, 14,135 bytes, SHA-256 `03c5c1227b7e5781…`.
The lines that matter:

```toml
HORIZON_URL = ""
ANCHOR_QUOTE_SERVER = "https://anchor.zeam.money/sep38"
AUTH_SERVER = ""
TRANSFER_SERVER = ""
URI_REQUEST_SIGNING_KEY = ""
NETWORK_PASSPHRASE = "Public Global Stellar Network ; September 2015"
```

**`/info`:** HTTP 200, SHA-256 `2a51311cf351a29b…`

```json
{"assets":[{"asset":"stellar:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"},{"asset":"stellar:BRL:GDVKY2GU2DRXWTBEYJJWSFXIGBZV6AZNBVVSUHEPZI54LIS6BA7DVVSP"},{"asset":"iso4217:BRL","sell_delivery_methods":[{"name":"cash","description":"Deposit cash BRL at one of our agent locations."},{"name":"ACH","description":"Send BRL directly to the Anchor's bank account."},{"name":"PIX","description":"Send BRL directly to the Anchor's bank account."}],"buy_delivery_methods":[{"name":"cash","description":"Pick up cash BRL at one of our payout locations."},{"name":"ACH","description":"Have BRL sent directly to your bank account."},{"name":"PIX","description":"Have BRL sent directly to the account of your choice."}],"country_codes":["BR"]}]}
```

**`/prices`:** HTTP 200, SHA-256 `56821258f7ed8972…`

```json
{"buy_assets":[{"asset":"iso4217:BRL","price":"0.18","decimals":2}]}
```

**`/price`, every `sell_amount` request:** HTTP 200, SHA-256 `30c7d18ea66c33ae…`

```json
{"total_price":"0.18","price":"0.17","sell_amount":"100","buy_amount":"17","fee":{"total":"1.00","asset":"iso4217:BRL","details":[{"name":"Service fee","amount":"1.00"}]}}
```

**`/price` with `buy_amount=100`:** HTTP 400, SHA-256 `e08d5096390ad14e…`

```json
{"error":"Unsupported asset pair or parameters"}
```

## Runs and validation results

Times are UTC, from the moment each request was sent.

| Time (UTC) | Request | HTTP | Result |
| --- | --- | --- | --- |
| 2026-12-21 13:34:23 | production preparation | 200 (TOML) | `PREPARATION` / `DISCOVERY_INVALID_DATA` |
| 2026-12-21 13:35:16 | production preparation | 200 (TOML) | `PREPARATION` / `DISCOVERY_INVALID_DATA` |
| 2026-12-21 13:35:17 | `/prices` | 200 | USDC → BRL pair advertised |
| 2026-12-21 13:35:18 | `/info` | 200 | parsed |
| 2026-12-21 13:35:19 | `/price` production | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:35:45 | `/price` sell 100, PIX | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:35:46 | `/price` sell 10, PIX | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:35:47 | `/price` sell 1000, PIX | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:35:47 | `/price` sell 1, PIX | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:35:48 | `/price` buy 100 BRL, PIX | 400 | client `HTTP_FAILURE` |
| 2026-12-21 13:35:48 | `/price` sell 100, cash | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:35:49 | `/price` sell 100, ACH | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:42:37 | production preparation | 200 (TOML) | `PREPARATION` / `DISCOVERY_INVALID_DATA` |
| 2026-12-21 13:42:39 | `/prices` | 200 | USDC → BRL pair advertised |
| 2026-12-21 13:42:40 | `/info` | 200 | parsed |
| 2026-12-21 13:42:40 | `/price` production | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-21 13:42:42–44 | the six `/price` variations again | same as above | same as above |
| 2026-12-22 02:53:38 | production preparation | 200 (TOML) | `PREPARATION` / `DISCOVERY_INVALID_DATA` |
| 2026-12-22 02:53:39 | `/prices` | 200 | USDC → BRL pair advertised |
| 2026-12-22 02:53:40 | `/info` | 200 | parsed |
| 2026-12-22 02:53:40 | `/price` production | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-22 02:53:42–44 | the six `/price` variations again | same as above | same as above |
| 2026-12-22 03:13:19 | production preparation | 200 (TOML) | `PREPARATION` / `DISCOVERY_INVALID_DATA` |
| 2026-12-22 03:13:21 | `/prices` | 200 | USDC → BRL pair advertised |
| 2026-12-22 03:13:22 | `/info` | 200 | parsed |
| 2026-12-22 03:13:22 | `/price` production | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-22 03:13:23–26 | the six `/price` variations again | same as above | same as above |
| 2026-12-22 03:33:07 | production preparation | 200 (TOML) | `PREPARATION` / `DISCOVERY_INVALID_DATA` |
| 2026-12-22 03:33:09 | `/prices` | 200 | USDC → BRL pair advertised |
| 2026-12-22 03:33:10 | `/info` | 200 | parsed |
| 2026-12-22 03:33:10 | `/price` production | 200 | `ARITHMETIC_INCONSISTENCY` |
| 2026-12-22 03:33:11–14 | the six `/price` variations again | same as above | same as above |
| 2026-12-22 03:34:51 | production preparation at `660d6a7` | 200 (TOML) | succeeded, quote server `https://anchor.zeam.money/sep38` |
| 2026-12-22 03:34:54 | `/price` production at `660d6a7` | 200 | `ARITHMETIC_INCONSISTENCY` |

## Why the `/price` body fails

In SEP-38, `price` and `total_price` are units of the sell asset per one unit
of the buy asset, here USDC per BRL. With the fee in BRL, the normalizer checks
the two relations SEP-38 defines:

- `sell_amount ≈ total_price × buy_amount` gives 0.18 × 17 = **3.06**, not 100.
- `sell_amount ≈ price × (buy_amount + fee)` gives 0.17 × (17 + 1) = **3.06**, not 100.

Both miss by far more than rounding, so `normalizeIndicativeRate` throws
`ARITHMETIC_INCONSISTENCY`. That is the right result: this body cannot describe
a real conversion. The numbers fit one wrong reading. `buy_amount` 17 is
`sell_amount × price` (100 × 0.17), which applies the price the other way round,
as BRL per USDC. Read the SEP-38 way, 0.18 USDC per BRL means 100 USDC buys
about 555 BRL, not 17.

## Real prices or placeholder data?

Placeholder data, on this evidence:

- The `/price` body ignores the request. Asking for 1, 10, 100 or 1000 USDC
  returns `"sell_amount": "100"`, `"buy_amount": "17"` each time. A real
  indicative price echoes the amount asked for.
- The delivery method makes no difference: PIX, cash and ACH get the same body,
  fee included.
- It has not changed since 2026-09-26. The body on both days has the same
  SHA-256 as the one recorded then, although the BRL exchange rate moves daily.
- Requesting by `buy_amount`, which SEP-38 allows, fails with HTTP 400.

## What this means for StellarCore today

- **Before #825, preparation failed first.** At `b170213`, `TRANSFER_SERVER = ""`
  made `parseSep1Toml` throw `SEP-1 field TRANSFER_SERVER must be a non-empty
  string`. Preparation failures are not classified as permanent, so this never
  led to suppression: the source was retried each run and failed each time.
- **Since #825, normalization fails.** The parser now drops the empty
  `TRANSFER_SERVER`, discovery succeeds, and every `/price` response fails
  with `ARITHMETIC_INCONSISTENCY`. That code is in
  `PERMANENT_NORMALIZATION_CODES` in `lib/scheduled/suppression.ts`, so after
  three consecutive runs (`PERMANENT_FAILURE_SUPPRESSION_THRESHOLD`) the
  scheduler suppresses the source.
- Either way, no Zeam observation can be stored, and because Zeam is the only
  reviewed source, the `usdc-us-brl-br` corridor gets no new rates.
- Whether the source is suspended in production is for a maintainer to check,
  as the issue says. This research did not touch the database.

## Recommendation: contact Zeam with the evidence

- **Not keep:** keeping the source as it is collects nothing. Every run fails
  at normalization, and the scheduler will suppress it on its own.
- **Not pause, yet:** pausing it is a registry change and should wait for
  Zeam's answer. Suppression already stops the failing requests in the
  meantime. If Zeam does not fix the service, pausing is the next step.
- **Contact Zeam:** send them the production `/price` request URL above and its
  response, the 1, 10 and 1000 USDC variations that return the same body, and
  the 3.06 vs 100 arithmetic. Ask whether `/price` is meant to be live for
  USDC → BRL, and whether `buy_amount` 17 for 100 USDC is intended. It is
  worth also mentioning `TRANSFER_SERVER = ""`: an empty string is not a URL,
  and leaving the key out is the usual way to say there is no transfer server.

This report does **not** recommend loosening the arithmetic check. The check
is doing its job: it is the reason this body was never stored as a rate.

## Notes outside this issue's scope

These are observations only. Changing validation is out of scope for #773.

- `parseSep38IndicativePrice` does not compare the response's `sell_amount`
  with the requested one. Here the arithmetic check caught the bad body anyway.
