# SEP-38 corridor candidates checked on 2026-12-21

This is a read-only research snapshot for issue #778. It does not change the
reviewed anchor or corridor registries. Prices below are indicative responses
captured from public endpoints; they are not firm quotes, guaranteed rates, or
transaction recommendations. SEP-38 requires an anchor to publish
`ANCHOR_QUOTE_SERVER` in its SEP-1 `stellar.toml`, and its `/prices` response
is the pair discovery evidence used here. See the [SEP-1 specification](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md)
and [SEP-38 specification](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0038.md).

## Checks

All direct HTTP checks below were made on 2026-12-21 UTC without credentials,
using small `GET /prices` and `GET /price` requests. `USDC` means the exact
Stellar asset `stellar:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`.
It is advertised as live by SeeVcash's public TOML. The same issuer is
returned in both anchors' SEP-38 `/info` response where noted.

| Candidate corridor | Home domain and TOML | Date checked (UTC) | Advertised SEP fields | Exact Stellar asset issuer | Public endpoint result | Result |
| --- | --- | --- | --- | --- | --- | --- |
| USDC → NGN | `anchor.seevcash.com`; [`stellar.toml`](https://anchor.seevcash.com/.well-known/stellar.toml) | 2026-12-21 | `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER`, `TRANSFER_SERVER_SEP0024`, `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER` | Circle USDC: `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` | `/info` lists `stellar:USDC`, `iso4217:GHS` (GH), and `iso4217:USD` (US). `/prices?sell_asset=stellar:USDC:…&sell_amount=100&country_code=NG` returns GHS and USD, not NGN. `/price` for `iso4217:NGN` nevertheless returned HTTP 200 with `buy_amount=135061.0000000`. | **Not verified.** Discovery omits the pair while `/price` returns one; do not claim support until the anchor explains or fixes that inconsistency. |
| USDC → BRL | `zeam.money`; [`stellar.toml`](https://zeam.money/.well-known/stellar.toml) | 2026-12-21 | `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER_SEP0024`, `DIRECT_PAYMENT_SERVER`, `KYC_SERVER`, `ANCHOR_QUOTE_SERVER` | `/info` names Circle USDC `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`; the TOML's `CURRENCIES` list does not include that USDC entry, so the difference is recorded. | `/info` lists `stellar:USDC:GA5…KZVN` and `iso4217:BRL`. `/prices` returns `iso4217:BRL` at `0.18`. `/price` returned `total_price=0.18`, `buy_amount=17` for 100 USDC, with a 1 BRL fee. | **Verified pair; one anchor.** This corridor is already in `constants/corridors.ts`, so this is corroboration, not a new registry candidate. |
| USDC → GHS | `anchor.seevcash.com`; [`stellar.toml`](https://anchor.seevcash.com/.well-known/stellar.toml) | 2026-12-21 | `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER`, `TRANSFER_SERVER_SEP0024`, `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER` | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` | `/info` lists `iso4217:GHS` with country `GH` and bank-transfer delivery. `/prices` returns `iso4217:GHS` at `0.08368200836820085`. `/price` for 100 USDC and GHS returned HTTP 200, `buy_amount=1195.0000000`, and zero listed fee. | **Verified new candidate; one anchor.** Strongest new corridor found, but there is no second independent SEP-38 source in this check. |
| USDC → USD | `anchor.seevcash.com`; [`stellar.toml`](https://anchor.seevcash.com/.well-known/stellar.toml) | 2026-12-21 | `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER`, `TRANSFER_SERVER_SEP0024`, `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER` | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` | `/info` lists `iso4217:USD` (US). `/prices` returns USD at `1`. `/price` for 100 USDC returned `buy_amount=100.0000000`. | **Verified pair; one anchor.** The equivalent USD corridor is already in the registry. |
| USDC → COP | `anchor.seevcash.com`; [`stellar.toml`](https://anchor.seevcash.com/.well-known/stellar.toml) | 2026-12-21 | `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER`, `TRANSFER_SERVER_SEP0024`, `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER` | Circle USDC: `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`; VANK COP issuer not verified (TOML returned HTTP 403). | `/prices` for the USDC asset did not include COP. VANK's public site describes a COP/USDC SEP-38 flow, but the claimed [`anchor.thisisvank.com` TOML](https://anchor.thisisvank.com/.well-known/stellar.toml) returned HTTP 403 in this probe, so its current issuer and exact public pair could not be checked. | **Needs follow-up.** Do not count the marketing description as pair evidence. |
| USDC → MXN | `anchor.seevcash.com`; [`stellar.toml`](https://anchor.seevcash.com/.well-known/stellar.toml) | 2026-12-21 | `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER`, `TRANSFER_SERVER_SEP0024`, `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER` | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` | `/prices` responses for country `MX` did not include `iso4217:MXN`; `/info` did not advertise MXN. | **Rejected for now.** No exact pair in the advertised assets or price-discovery result. |
| USDC → ARS | `anchor.seevcash.com`; [`stellar.toml`](https://anchor.seevcash.com/.well-known/stellar.toml) | 2026-12-21 | `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER`, `TRANSFER_SERVER_SEP0024`, `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER` | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` | `/prices` responses for country `AR` did not include `iso4217:ARS`; `/info` did not advertise ARS. | **Rejected for now.** No exact pair in the advertised assets or price-discovery result. |

### Additional NGN and independence checks

Cowrie's [`stellar.toml`](https://cowrie.exchange/.well-known/stellar.toml)
advertises SEP-6 and SEP-31 fields but no `ANCHOR_QUOTE_SERVER`. It lists live
NGNT, issuer `GAWODAROMJ33V5YDFY3NPYTHVYQG7MJXVJ2ND3AOGIHYRWINES6ACCPD`,
anchored to NGN. That is an NGNT/NGN equivalent-asset rail, not the requested
USDC/NGN pair, and Cowrie cannot supply a machine-readable SEP-38 rate from the
published TOML.

MoneyGram's [`stellar.toml`](https://mgxanchor.moneygram.com/.well-known/stellar.toml)
lists a live Circle USDC issuer and SEP-24, SEP-10, and SEP-45 fields, but no
`ANCHOR_QUOTE_SERVER`. It therefore does not provide independent SEP-38 price
evidence for USD or NGN. SeeVcash and Zeam are separate named operators, but
only Zeam returned the BRL pair and only SeeVcash returned the GHS pair here;
there are not two independent price sources for either new corridor.

## Ranking and recommendation

1. **GHS:** strongest new evidence. SeeVcash's TOML advertises its quote
   server, `/info` describes GHS and GH delivery, `/prices` returns the exact
   USDC/GHS pair, and `/price` returns a matching indicative response. One
   provider is not independent confirmation; ask a maintainer to review the
   source before any registry change.
2. **BRL:** exact Zeam pair and price are present, but this is already the
   configured StellarCore BRL corridor and only one source was verified.
3. **NGN:** product priority is high, but the only 200 `/price` response
   conflicts with SeeVcash `/info` and `/prices`; Cowrie advertises no SEP-38
   server and only lists NGNT. Keep it unverified pending provider evidence.
4. **COP:** possible lead from VANK, with no readable TOML or exact response in
   this run. Verify the production TOML and pair before ranking it as
   supported.
5. **MXN and ARS:** current SeeVcash discovery omits both; no matching public
   pair was established in this check.

No anchor or corridor is added by this report. Exact support means the pair is
returned by public SEP-38 discovery and can be queried with its issuer-bearing
asset identity. An isolated `/price` success for an undiscovered pair is
recorded as an inconsistency, not accepted as evidence.

## Reproduction

These commands use only public, unauthenticated indicative endpoints:

```sh
curl -fsS 'https://anchor.seevcash.com/sep38/info'
curl -fsSG 'https://anchor.seevcash.com/sep38/prices' \
  --data-urlencode 'sell_asset=stellar:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' \
  --data-urlencode 'sell_amount=100' \
  --data-urlencode 'country_code=GH' \
  --data-urlencode 'buy_delivery_method=bank_transfer'
curl -fsSG 'https://anchor.seevcash.com/sep38/price' \
  --data-urlencode 'sell_asset=stellar:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' \
  --data-urlencode 'buy_asset=iso4217:GHS' \
  --data-urlencode 'sell_amount=100' \
  --data-urlencode 'country_code=GH' \
  --data-urlencode 'context=sep6' \
  --data-urlencode 'buy_delivery_method=bank_transfer'
```
