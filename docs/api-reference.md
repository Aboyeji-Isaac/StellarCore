# Public API Reference

**Machine-readable OpenAPI specification:** [`public/openapi.json`](../public/openapi.json), served at `/openapi.json`. The unit tests (and `node --import tsx scripts/audit-openapi.ts`) check it against every contract fixture.

The OpenAPI 3.1 specification can be imported into Swagger UI, Postman, Insomnia,
and other OpenAPI-compatible tools for interactive exploration and client generation.

This document describes the **current public HTTP API** of StellarCore as
implemented under `app/api/`. It was produced by reading the route handlers,
the API service layer in `lib/api/`, and the serializers' unit tests — **not**
by copying README examples.

> **Provenance and limitations.** The response examples below were derived from
> the serializers and their unit tests (which run offline against in-memory
> repositories), not captured from a live database. A local `.env.local` is not
> present in this workspace and the connected Supabase instance was
> unreachable during authoring, so live responses could not be captured.
> Every example is therefore labelled as "derived from the serializer/unit
> tests", and nullable/empty/error states are shown exactly as the
> implementation produces them — nothing is fabricated.

## Conventions

- **Base URL:** the deployed root (e.g. `https://api.example.com` in Vercel
  production). Locally Next.js serves these at `http://localhost:3000`.
- **Methods:** all public routes are `GET` only. There are no `POST`/`PUT`
  `PATCH`/`DELETE` handlers for any route below.
- **Caching:** every public response (and the internal cron route) is sent
  with `Cache-Control: no-store`. Route handlers export
  `export const dynamic = "force-dynamic"` to prevent freshness caching.
- **Content type:** all responses are JSON via `Response.json(...)`.
- **Slug validation:** anchor slugs and corridor slugs must match
  `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` and be at most 100 characters.
- **Error envelope:** every error response has the shape:

```json
{ "error": { "code": "snake_case_code", "message": "Human-readable message." } }
```

- **Rate limiting:** all eight public routes are rate limited per client IP
  (see [Rate limiting](#rate-limiting) at the end). Internal cron routes under
  `/api/internal/*` are **not** rate limited.
- **Database time limit:** public read queries are canceled by PostgreSQL
  after `DB_PUBLIC_QUERY_TIMEOUT_MS` (default 5000 ms). See
  [database failover configuration](database-failover.md#pool-configuration--tuning).
- **CORS (public read-only routes):** all eight public `GET` routes send
  `Access-Control-Allow-Origin: *` and
  `Access-Control-Expose-Headers: X-Evidence-State, X-Evidence-Generated-At, X-Evidence-Expires-At, X-Evidence-Source-Time, Warning`
  on success, error, and `429` rate-limited responses.
  `Access-Control-Allow-Credentials` is never sent. Internal routes under
  `/api/internal/*` send no CORS headers.

### Browser `fetch` example

Because the public endpoints are read-only `GET` routes with
`Access-Control-Allow-Origin: *`, browser code on another website can read them
directly without a proxy server:

```js
const response = await fetch("https://api.example.com/api/rates?corridor=usdc-us-brl-br");
if (!response.ok) {
  const { error } = await response.json();
  throw new Error(`${error.code}: ${error.message}`);
}

const evidenceState = response.headers.get("X-Evidence-State"); // "stale" when fallback is active, otherwise null
const data = await response.json();
console.log({ evidenceState, medianRate: data.medianRate });
```

- **Query parameters:** each public route accepts only the parameters
  listed below. Any other parameter — including a misspelling such as
  `limt=1` — is refused on every route with `400` and error code
  `invalid_query`; the message does not repeat the name or value sent.
  Repeating a documented parameter keeps that parameter's existing
  specific error (`invalid_pagination`, `invalid_corridor`,
  `invalid_days`, or `invalid_query` on `/api/rates`).

| Route | Accepted query parameters |
| ----- | ------------------------- |
| `GET /api/anchors` | `limit`, `offset` (both optional) |
| `GET /api/anchors/{slug}` | none |
| `GET /api/corridors` | `limit`, `offset` (both optional) |
| `GET /api/corridors/{slug}` | none |
| `GET /api/rates` | `corridor` (required) |
| `GET /api/rates/history` | `corridor` (required), `days` (optional) |
| `GET /api/reputation` | none |
| `GET /api/reputation/{slug}` | none |

---

## Routes at a glance

| Method | Path | Handler | Rate limited |
| ------ | ---- | ------- | ------------ |
| GET | `/api/anchors` | `app/api/anchors/route.ts` | yes |
| GET | `/api/anchors/{slug}` | `app/api/anchors/[slug]/route.ts` | yes |
| GET | `/api/corridors` | `app/api/corridors/route.ts` | yes |
| GET | `/api/corridors/{slug}` | `app/api/corridors/[slug]/route.ts` | yes |
| GET | `/api/rates?corridor={slug}` | `app/api/rates/route.ts` | yes |
| GET | `/api/rates/history?corridor={slug}&days={1..365}` | `app/api/rates/history/route.ts` | yes |
| GET | `/api/reputation` | `app/api/reputation/route.ts` | yes |
| GET | `/api/reputation/{slug}` | `app/api/reputation/[slug]/route.ts` | yes |
| GET | `/api/health` | `app/api/health/route.ts` | yes |
| GET | `/api/internal/cron/refresh` | `app/api/internal/cron/refresh/route.ts` | **no** |

---

## GET /api/anchors

List all anchors in the persisted directory, sorted ascending by `slug`
(`localeCompare`).

### 200 OK

Derived from `serializeAnchors` in `lib/api/anchors.ts` and its unit tests.

```json
{
  "anchors": [
    {
      "slug": "cowrie",
      "name": "Cowrie",
      "homeDomain": "cowrie.exchange",
      "status": "LIVE",
      "seps": [1, 6],
      "isTransferCapable": true,
      "corridorCount": 1,
      "lastSyncedAt": "2026-12-22T00:01:07.000Z"
    }
  ],
  "count": 1,
  "total": 1
}
```

Notes on the fields:

- `status` is one of `"LIVE"`, `"DEGRADED"`, `"DOWN"`, `"UNKNOWN"`.
- `seps` is sorted ascending and deduplicated.
- `isTransferCapable` is derived from the persisted SEP numbers
  (`SEP-6`, `SEP-24`, or `SEP-31`), never stored.
- `lastSyncedAt` (additive, #775) is the UTC time the anchor's status was last
  recorded by a sync, successful or failed. It is the last recorded result, not
  a live uptime check. The anchor detail response carries the same field.
- `count` is the number of anchors in this response. `total` (additive) is the
  number of anchors in the whole directory, before `limit` and `offset`, so a
  client can tell how many pages there are. Without pagination they are equal.
- The empty directory is still a `200`:

```json
{ "anchors": [], "count": 0, "total": 0 }
```

### 500 Internal Server Error

When the repository read fails. The error text is intentionally generic and
never contains the underlying exception.

```json
{ "error": { "code": "internal_error", "message": "Unable to load anchors." } }
```

---

## GET /api/anchors/{slug}

Fetch one anchor. The route validates the slug first; an invalid slug is
rejected **before** any repository access.

### 200 OK

Derived from `serializeAnchorDetail` in `lib/api/anchors.ts`.

```json
{
  "anchor": {
    "slug": "zeam",
    "name": "Zeam",
    "homeDomain": "zeam.money",
    "status": "LIVE",
    "seps": [1, 24, 38],
    "isTransferCapable": true,
    "corridors": [
      {
        "slug": "usdc-us-brl-br",
        "sourceAsset": "USDC",
        "sourceCountry": "US",
        "destinationAsset": "BRL",
        "destinationCountry": "BR"
      }
    ],
    "publishedDetails": {
      "sourceUrl": "https://zeam.money/.well-known/stellar.toml",
      "recordedAt": "2026-12-17T09:30:00.000Z",
      "network": "Public Global Stellar Network ; September 2015",
      "services": [
        { "field": "TRANSFER_SERVER_SEP0024", "url": "https://zeam.money/sep24" }
      ],
      "assets": [
        { "code": "USDC", "issuer": "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
        { "code": "BRL", "issuer": null }
      ]
    },
    "publishedTransferSettings": {
      "latestRead": { "status": "recorded", "attemptedAt": "2026-12-22T10:00:00.000Z" },
      "recorded": {
        "sourceUrl": "https://zeam.money/sep24/info",
        "recordedAt": "2026-12-22T10:00:00.000Z",
        "deposit": [
          { "asset": "USDC", "enabled": true, "minAmount": "0.10", "maxAmount": "10000",
            "feeFixed": "1.50", "feePercent": "0.5", "feeMinimum": null }
        ],
        "withdraw": [
          { "asset": "USDC", "enabled": false, "minAmount": null, "maxAmount": null,
            "feeFixed": null, "feePercent": null, "feeMinimum": null }
        ]
      }
    }
  }
}
```

An anchor with no mapped corridors returns `"corridors": []` with a `200`.

`publishedDetails` is optional and additive. It holds what the anchor publishes
in its own `stellar.toml`, as saved by the last successful sync: `recordedAt` is
that sync's time, `services` lists the validated HTTPS service addresses (in a
fixed order), and `assets` lists each listed asset with its full issuer, or
`null` when the anchor lists none. A failed sync does not change it. The field
is omitted for an anchor that has not been synced since it was introduced. These
are values the anchor publishes, not a statement that any service works.

`publishedTransferSettings` is optional and additive (#905). It holds the
deposit and withdrawal settings the anchor publishes in its public SEP-24
`/info` file. `recorded` is the last valid read, with its time and source
address; amounts and fees are strings exactly as published (`"0.10"` stays
`"0.10"`), and `null` means the anchor did not publish that value. `enabled` is
`true`, `false` or `null` (not stated). `latestRead` is the most recent attempt;
its `status` is one of `recorded`, `invalid`, `unreachable`, `timeout`,
`too_large`, `authentication_required` or `blocked`. A failed read leaves
`recorded` unchanged, so saved settings are never turned into "switched off".
`recorded` is `null` when no valid read has been saved yet. The field is omitted
until a sync has tried to read the file. These are the anchor's own published
settings, not quotes and not results of a test transfer.

### 400 Bad Request

Invalid slug (empty, too long, or failing the `[a-z0-9-]` pattern).

```json
{ "error": { "code": "invalid_anchor_slug", "message": "A valid anchor slug is required." } }
```

### 404 Not Found

A syntactically valid but unknown slug.

```json
{ "error": { "code": "anchor_not_found", "message": "Anchor not found." } }
```

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to load anchors." } }
```

---

## GET /api/corridors

List all corridors in the persisted directory, sorted ascending by `slug`.

### 200 OK

Derived from `serializeCorridors` in `lib/api/corridors.ts`.

```json
{
  "corridors": [
    {
      "slug": "usdc-us-brl-br",
      "sourceAsset": "USDC",
      "sourceCountry": "US",
      "destinationAsset": "BRL",
      "destinationCountry": "BR",
      "anchorCount": 1
    }
  ],
  "count": 1,
  "total": 1
}
```

`count` is the number of corridors in this response; `total` (additive) is the
number in the whole directory before `limit` and `offset`.

Empty directory:

```json
{ "corridors": [], "count": 0, "total": 0 }
```

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to load corridors." } }
```

---

## GET /api/corridors/{slug}

Fetch one corridor with its anchors.

### 200 OK

Derived from `serializeCorridorDetail` in `lib/api/corridors.ts`.

```json
{
  "corridor": {
    "slug": "ngnt-ng-ngn-ng",
    "sourceAsset": "NGNT",
    "sourceCountry": "NG",
    "destinationAsset": "NGN",
    "destinationCountry": "NG",
    "anchorCount": 1,
    "anchors": [
      {
        "slug": "cowrie",
        "name": "Cowrie",
        "homeDomain": "cowrie.exchange",
        "status": "LIVE",
        "seps": [1, 6],
        "isTransferCapable": true
      }
    ]
  }
}
```

A corridor with no associated anchors returns `"anchorCount": 0` and
`"anchors": []` with a `200`.

### 400 Bad Request

```json
{ "error": { "code": "invalid_corridor_slug", "message": "A valid corridor slug is required." } }
```

### 404 Not Found

```json
{ "error": { "code": "corridor_not_found", "message": "Corridor not found." } }
```

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to load corridor." } }
```

---

## GET /api/rates?corridor={slug}

Latest corridor rate observations and median. The `corridor` query parameter
is **required**.

### 200 OK — healthy

Derived from `serializeRates` in `lib/api/rates.ts` and `tests/unit/api/ratesApi.test.ts`
(the exact decimal strings are preserved from the persisted decimal columns).

```json
{
  "corridor": {
    "slug": "usdc-us-brl-br",
    "sourceAsset": "USDC",
    "sourceCountry": "US",
    "destinationAsset": "BRL",
    "destinationCountry": "BR"
  },
  "evaluatedAt": "2026-08-28T12:00:00.000Z",
  "state": "healthy",
  "medianRate": "0.1000000000000000015",
  "sourceCount": 4,
  "freshSourceCount": 2,
  "reviewedCandidateConfiguration": {
    "candidateCount": 1,
    "uniqueAnchorCount": 1
  },
  "medianRequirement": {
    "minimumFreshIndependentSources": 2
  },
  "observations": [
    {
      "anchor": { "slug": "zeam", "name": "Zeam" },
      "rate": "0.100000000000000001",
      "sourceAmount": "100",
      "destinationAmount": "1000",
      "fee": "1",
      "capturedAt": "2026-08-28T11:59:59.000Z",
      "freshness": { "state": "fresh", "ageMs": 1000 },
      "eligibleForMedian": true
    }
  ]
}
```

Notes:

- `state` is `"healthy"` when at least `minimumFreshIndependentSources` (2)
  fresh, valid sources are available, otherwise `"insufficient_fresh_sources"`.
- `medianRate` is `null` when there are fewer than 2 fresh independent
  sources (see below).
- `rate` and `medianRate` are the amount of the **source** asset for one unit
  of the **destination** asset: the SEP-38 `price`, stored unchanged. For USDC
  to BRL, `"0.18"` means 0.18 USDC per 1 BRL, not 0.18 BRL per 1 USDC.
- `rate`, `sourceAmount`, `destinationAmount`, and `fee` are **strings**
  preserving decimal precision.
- `observations[].freshness.state` is one of `"fresh"`, `"stale"`,
  `"future"`, `"invalid"`; `ageMs` is `null` for invalid times.
- `exclusionReason` appears only when the observation is **not**
  `eligibleForMedian` (values: `"stale"`, `"future_timestamp"`,
  `"invalid_timestamp"`, `"invalid_rate"`).
- One observation may have both `exclusionReason` and `eligibleForMedian:
  false`. When no exclusion applies, `exclusionReason` is omitted entirely.
- `reviewedCandidateConfiguration` reports how the **reviewed** candidate
  configuration matched this corridor (`candidateCount` and
  `uniqueAnchorCount` are both `0` for corridors without reviewed candidates).
- `medianRequirement.minimumFreshIndependentSources` is the live constant
  `MIN_FRESH_SOURCES` (`2`).

### 200 OK — insufficient fresh sources

Fewer than 2 fresh valid sources (including one source or none). The median is
`null` and `state` is `"insufficient_fresh_sources"` — this is still a `200`.

```json
{
  "corridor": {
    "slug": "usdc-us-brl-br",
    "sourceAsset": "USDC",
    "sourceCountry": "US",
    "destinationAsset": "BRL",
    "destinationCountry": "BR"
  },
  "evaluatedAt": "2026-08-28T12:00:00.000Z",
  "state": "insufficient_fresh_sources",
  "medianRate": null,
  "sourceCount": 1,
  "freshSourceCount": 1,
  "reviewedCandidateConfiguration": {
    "candidateCount": 1,
    "uniqueAnchorCount": 1
  },
  "medianRequirement": {
    "minimumFreshIndependentSources": 2
  },
  "observations": [
    {
      "anchor": { "slug": "zeam", "name": "Persisted Zeam Name" },
      "rate": "0.170000000000000001",
      "sourceAmount": "100",
      "destinationAmount": "588.23",
      "fee": "0",
      "capturedAt": "2026-08-28T11:59:59.000Z",
      "freshness": { "state": "fresh", "ageMs": 1000 },
      "eligibleForMedian": true
    }
  ]
}
```

With **no** observations at all, `sourceCount` and `freshSourceCount` are
`0` and `observations` is `[]` (still `state: "insufficient_fresh_sources"`,
`medianRate: null`).

`suppressedSourceCount` (additive, #842) is how many stored latest-per-anchor
observations are withheld because their source was stopped after repeated
errors. Their values are never returned and never count toward the median; the
number only explains why a corridor with stored rates can show fewer, or none.

### 400 Bad Request

`corridor` missing or empty:

```json
{ "error": { "code": "missing_corridor", "message": "A corridor slug is required." } }
```

`corridor` malformed (longer than 100 characters or failing the slug pattern):

```json
{ "error": { "code": "invalid_corridor", "message": "The corridor slug is invalid." } }
```

### 404 Not Found

A syntactically valid but unknown corridor slug.

```json
{ "error": { "code": "corridor_not_found", "message": "Corridor not found." } }
```

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to read rates." } }
```

---

## GET /api/rates/history?corridor={slug}&days={1..365}

Read-only historical corridor-rate points. `corridor` is required; `days`
defaults to 30 and must be an integer from 1 through 365.

### 200 OK

The response preserves exact decimal strings and may contain points whose
`medianRate` is `null` with `state: "insufficient_fresh_sources"`.

`rate` and `medianRate` have the same direction as in `GET /api/rates`: the
amount of the source asset for one unit of the destination asset. Below,
`"0.17"` means 0.17 USDC per 1 BRL.

```json
{
  "corridor": {
    "slug": "usdc-us-brl-br",
    "sourceAsset": "USDC",
    "sourceCountry": "US",
    "destinationAsset": "BRL",
    "destinationCountry": "BR"
  },
  "evaluatedAt": "2026-09-30T12:00:00.000Z",
  "windowDays": 30,
  "snapshotCount": 1,
  "thinned": false,
  "maxPoints": 1000,
  "points": [
    {
      "timestamp": "2026-09-30T11:00:00.000Z",
      "medianRate": null,
      "state": "insufficient_fresh_sources",
      "sourceCount": 1,
      "freshSourceCount": 1,
      "observations": [
        {
          "anchor": { "slug": "zeam", "name": "Zeam" },
          "rate": "0.17",
          "sourceAmount": "100",
          "destinationAmount": "587.23",
          "fee": "1",
          "capturedAt": "2026-09-30T11:00:00.000Z"
        }
      ]
    }
  ]
}
```

#### How points are chosen

A response contains at most `maxPoints` (1,000) points, so that frequent
capture cannot make it grow without bound.

- `snapshotCount` is the number of stored snapshots in the window.
- `thinned` is `true` when `points` is a selection of those snapshots, and
  `false` when every stored snapshot is returned.
- When `snapshotCount` is at most `maxPoints`, every snapshot is returned
  unchanged and `thinned` is `false`.
- Otherwise snapshots are chosen at even time intervals between the first and
  last snapshot in the window: for each evenly spaced target time, the stored
  snapshot nearest to it is kept. The first and last snapshots are always
  included.
- Each returned point is a real stored snapshot with its recorded values and
  observations. Points are never averaged, interpolated or invented. Where
  capture paused, targets inside the gap fall back to the snapshots around it,
  so a gappy window returns fewer than `maxPoints` points rather than filler.
- So that the window can be kept as a last-known-good fallback copy (512 KB at
  most), the limit is lowered further when the selected points would not fit,
  for example when many anchors quote at every snapshot. `thinned` is `true`
  and `snapshotCount` still reports the full count.

`snapshotCount`, `thinned` and `maxPoints` were added without changing any
existing field; a fallback copy saved before they existed may omit them, so
treat a missing `thinned` as `false` and a missing `snapshotCount` as
`points.length`.

On a verified last-known-good fallback, the response retains the same body shape
and includes stale-evidence response headers.

### 400 Bad Request

Missing/malformed corridor uses `missing_corridor` / `invalid_corridor`.
An invalid `days` value uses:

```json
{
  "error": {
    "code": "invalid_days",
    "message": "The days parameter must be an integer between 1 and 365."
  }
}
```

### 404 Not Found

```json
{ "error": { "code": "corridor_not_found", "message": "Corridor not found." } }
```

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to read rate history." } }
```

---

## GET /api/reputation

List reputation results for every anchor in the persisted directory, sorted
ascending by `slug`.

### 200 OK

Derived from `serializeReputation` / `serializeReputationList` in
`lib/api/reputation.ts` and its unit tests. Every anchor is present; anchors
without a persisted reputation score are `"not_evaluated"`.

```json
{
  "reputation": [
    {
      "anchor": { "slug": "cowrie", "name": "Cowrie" },
      "state": "not_evaluated",
      "score": null,
      "scoreBand": null,
      "evidence": null,
      "metrics": null,
      "computedAt": null
    }
  ],
  "count": 1
}
```

### Response states for a single entry

The `state` field is one of three values:

1. **`not_evaluated`** — no persisted reputation score. All of `score`,
   `scoreBand`, `evidence`, `metrics`, `computedAt` are `null` (shown above).

2. **`insufficient_evidence`** — a score row was persisted but the evaluation
   concluded there was not enough evidence (fewer than 30 in-window outcomes,
   or no corridors, or no latest rates). `score`, `scoreBand` are `null`;
   `evidence.outcomeCount` is the persisted sample size and the metrics are
   still serialized (each nullable metric is `null` when nothing was persisted):

```json
{
  "anchor": { "slug": "cowrie", "name": "Cowrie" },
  "state": "insufficient_evidence",
  "score": null,
  "scoreBand": null,
  "evidence": { "outcomeCount": 0 },
  "metrics": {
    "fillRate7d": null,
    "fillRate30d": null,
    "fillRate90d": null,
    "settleP50Ms": null,
    "settleP95Ms": null,
    "slippageP50": null,
    "slippageP95": null
  },
  "computedAt": "2026-08-31T13:54:34.979Z"
}
```

3. **`established`** — a score was produced by the engine. `score` is an
   integer in `0..100`, `scoreBand` is lowercase `"green"` / `"amber"` /
   `"red"`, and metrics are serialized as persisted (individually `null` when
   not available):

```json
{
  "anchor": { "slug": "zeam", "name": "Zeam" },
  "state": "established",
  "score": 95,
  "scoreBand": "green",
  "evidence": { "outcomeCount": 30 },
  "metrics": {
    "fillRate7d": null,
    "fillRate30d": 0.9,
    "fillRate90d": null,
    "settleP50Ms": 1000,
    "settleP95Ms": null,
    "slippageP50": null,
    "slippageP95": 0.02
  },
  "computedAt": "2026-08-31T13:54:34.979Z"
}
```

Empty directory:

```json
{ "reputation": [], "count": 0 }
```

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to load reputation." } }
```

---

## GET /api/reputation/{slug}

Fetch the reputation entry for one anchor. Slug validation happens **before**
repository access.

### 200 OK

Same entry shape as the list route (all three states above), under a
`reputation` key:

```json
{
  "reputation": {
    "anchor": { "slug": "zeam", "name": "Zeam" },
    "state": "established",
    "score": 95,
    "scoreBand": "green",
    "evidence": { "outcomeCount": 30 },
    "metrics": {
      "fillRate7d": null,
      "fillRate30d": 0.9,
      "fillRate90d": null,
      "settleP50Ms": 1000,
      "settleP95Ms": null,
      "slippageP50": null,
      "slippageP95": 0.02
    },
    "computedAt": "2026-08-31T13:54:34.979Z"
  }
}
```

### 400 Bad Request

```json
{ "error": { "code": "invalid_anchor_slug", "message": "A valid anchor slug is required." } }
```

### 404 Not Found

```json
{ "error": { "code": "anchor_not_found", "message": "Anchor not found." } }
```

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to load reputation." } }
```

---

## GET /api/health

Says whether the app can reach its database, for uptime monitors. It runs one
fixed `SELECT 1` with a 2-second time limit and reads no evidence. It accepts no
query parameters, is rate limited like the other public routes, and is never
cached (`Cache-Control: no-store`). The body never contains a version, host,
database name, error text or timings.

### 200 OK

```json
{ "status": "ok" }
```

### 503 Service Unavailable

Returned when the database cannot be reached or does not answer within the time
limit.

```json
{ "status": "unavailable" }
```

### 429 Too Many Requests

The standard rate limit response, with `Retry-After`.

---

## GET /api/internal/cron/refresh

Internal scheduled refresh (Vercel Cron, `0 0 * * *` per `vercel.json`).
Serves the integration of the rate-ingestion pipeline with reputation
evaluation.

- **Auth:** requires `Authorization: Bearer <CRON_SECRET>`; the secret is
  compared with a SHA-256 digest using `timingSafeEqual`
  (`lib/scheduled/cronAuth.ts`).
- **Not rate limited** — the limiter is deliberately not applied to this route.
- Runs with `export const runtime = "nodejs"`.

### 401 Unauthorized

```json
{ "error": { "code": "unauthorized", "message": "Unauthorized." } }
```

### 200 OK

Body mirrors `ScheduledRefreshResult` (`types/scheduled.ts`), bounded JSON:

```json
{
  "ok": true,
  "startedAt": "2026-08-31T16:00:00.000Z",
  "completedAt": "2026-08-31T16:00:01.000Z",
  "rates": { "attempted": 1, "succeeded": 1, "failed": 0, "skipped": 0, "failures": [] },
  "reputation": { "attempted": 3, "succeeded": 3, "failed": 0, "failures": [] }
}
```

Partial failures keep `ok: false` and report per-phase counts and failure
lists. A failure to persist deterministic-source failure tracking is reported
as an additional rate failure with
`{ "phase": "FAILURE_TRACKING", "code": "FAILURE_TRACKING_FAILURE" }`;
it does not replace the capture counts or source failures. This tracking
failure is a separate report entry and does not increase the captured-rate
`failed` count.

### 500 Internal Server Error

```json
{ "error": { "code": "internal_error", "message": "Unable to run scheduled refresh." } }
```

---

## GET /corridors/{slug}/feed.xml

Read-only [Atom](https://www.rfc-editor.org/rfc/rfc4287) feed of a corridor's
recorded rate observations, served by
`app/corridors/[slug]/feed.xml/route.ts`. It is built from the same read as
`GET /api/rates/history` with its default 30-day window, with one entry per
recorded observation, newest first, up to 50.

- Each entry gives the anchor, the rate with its unit (for USDC to BRL,
  "5.1 USDC per 1 BRL": the amount of the source asset for one unit of the
  destination asset), the capture time, and a link to the corridor page. Every
  entry says it is a recorded indicative rate, not an offer or a firm quote.
- Entry IDs are `urn:stellarcore:corridor:{slug}:observation:{anchor}:{capturedAt}`,
  so an observation keeps its ID on every read and appears once. The feed's
  `updated` time is its newest observation (or the read time when there are none).
- A corridor with no observations returns a valid, empty feed.
- An unknown or malformed corridor returns `404` and a read failure returns
  `500`, both as the JSON error envelope, never as an empty feed.
- When the last saved copy is served after a transient database failure, the
  feed's `subtitle` says so and the `X-Evidence-*` and `Warning` headers are set.
- Responses are `Cache-Control: no-store` and share the public rate limit.

---

## Rate limiting

Introduced in this change set. All **eight** public GET routes
(`/api/anchors`, `/api/anchors/{slug}`, `/api/corridors`,
`/api/corridors/{slug}`, `/api/rates`, `/api/rates/history`, `/api/reputation`,
`/api/reputation/{slug}`) and the corridor Atom feed
(`/corridors/{slug}/feed.xml`) are limited to **100 requests per minute per client
IP** (`lib/api/rateLimiter.ts`).

- **Client identity:** the first entry of the `x-forwarded-for` header, then
  `x-real-ip`, then the constant `"anonymous"`.
- **Algorithm:** in-memory fixed window (60 000 ms) per serverless instance.
  The budget is per-instance, not cluster-wide — on Vercel this is an
  approximation of a global limit, with no external storage required.
- **Enforcement point:** the limiter runs at the top of each route handler,
  before any repository access.

### 429 Too Many Requests

```json
{ "error": { "code": "rate_limited", "message": "Too many requests. Please try again later." } }
```

Every `429` response includes `Cache-Control: no-store` and a `Retry-After`
header containing a whole number of seconds (`1`–`60`) until the current
instance's fixed window ends. Because each server instance counts separately
in memory, `Retry-After` is advisory guidance rather than an exact promise
across instances.

The interaction with path segments: because each route enforces the shared
`getRateLimiter()` singleton, an overloaded client is rejected on **every**
public route once its per-minute budget is exhausted, not just the one route
it spammed.

Internal cron is exempt: `app/api/internal/cron/refresh/route.ts` does not
call the limiter.

---

## Cross-cutting behavior notes

### Temporary database failures and retained responses

When a public database read fails temporarily, StellarCore returns a verified
last-known-good response when one was read within the previous five minutes.
The response body adds a `degraded` metadata object and the response includes
`X-Evidence-State: stale`, generation/expiry headers, and the standard stale
warning. Directory snapshots have no underlying evidence timestamps, so their
`sourceTimes` is an empty array and no capture time is invented. A previously
empty rates or history response is retained in the same way.

If there is no valid retained response, the eight public GET routes return
`503 Service Unavailable` with the safe `service_unavailable` error code and
`Retry-After: 5`. This status is limited to temporary database availability
failures, including PostgreSQL statement timeouts; malformed requests,
missing resources, and unexpected application faults keep their existing
`400`, `404`, and `500` responses.

```http
HTTP/1.1 503 Service Unavailable
Cache-Control: no-store
Retry-After: 5
Content-Type: application/json
```

```json
{
  "error": {
    "code": "service_unavailable",
    "message": "The service is temporarily unavailable. Please try again shortly."
  }
}
```

- **No blue-green or versioned paths.** There is no `/v1` prefix and no legacy
  aliases; the paths above are the only public surface.
- **GET only.** Every route module exports only `GET` and never
  `POST`/`PUT`/`PATCH`/`DELETE`.
- **No cookies; public read-only CORS.** All eight public `GET` routes send
  `Access-Control-Allow-Origin: *` and `Access-Control-Expose-Headers` on
  success, error, and `429` rate-limited responses, and never send
  `Access-Control-Allow-Credentials`. Internal routes under `/api/internal/*`
  send no CORS headers.
- **`Cache-Control: no-store`** is set on all success and error responses,
  including the 429 rate-limit response.

## Endpoint notes

> Moved from the project README (#898). These notes explain what each field
> means and what each route does not do; the sections above show full
> request and response examples.


All public endpoints return JSON and are read-only.

### Public API error contract

All public API failures use one bounded envelope:

The top level contains only `error`; the error object contains only stable
`code` and bounded human-readable `message`. Successful payload shapes are
unchanged. Unknown exceptions are reported through a server-side reporter seam
and never serialized to clients.

| HTTP | Codes |
|---|---|
| 400 | `missing_corridor`, `invalid_corridor`, `invalid_days`, `invalid_corridor_slug`, `invalid_anchor_slug` |
| 404 | `anchor_not_found`, `corridor_not_found` |
| 429 | `rate_limited` (reserved for throttling) |
| 500 | `internal_error` |
| 503 | `upstream_unavailable` (reserved for bounded dependency failures) |

Responses never expose stack traces, ORM/database messages, raw upstream
responses, credentials, JWTs, or private endpoint details. Dynamic evidence
routes retain their stale-evidence response headers when serving a verified
last-known-good payload.

### `GET /api/anchors`

Returns the public directory of anchors currently persisted by StellarCore,
ordered by slug ascending. The static anchor registry is synchronization input
only; a registry entry that has never been synchronized does not appear here.

`status` is the stored result of the last synchronization/discovery condition;
it is not a guarantee of current quote health. GET requests do not refresh it.
`seps` contains only stored discovered SEP numbers, sorted numerically.
`isTransferCapable` is an advertised-interface classification derived from that
persisted SEP list: it is true only when SEP-6, SEP-24, or SEP-31 appears in
the list from StellarCore's last successful SEP-1 synchronization. It does not
verify current operation, authorize StellarCore to use an interface, or provide
transfer-outcome evidence. `corridorCount` counts persisted `AnchorCorridor`
associations, not live quotes or fresh rate sources.

An empty database returns HTTP 200 with `{"anchors":[],"count":0}`.

### `GET /api/anchors/[slug]`

Returns one persisted anchor by its stable slug, with its synchronized corridor
relationships ordered by corridor slug. The bounded query does not load rate
snapshots, transfer outcomes, reputation history, or registry-only mappings.

Anchor slugs must be 1–100 characters of lowercase ASCII letters or digits,
with single hyphens as separators. Malformed slugs return HTTP 400 with
`invalid_anchor_slug`; valid unknown slugs return HTTP 404 with
`anchor_not_found`. Unexpected reads return HTTP 500 with `internal_error` and
no database details. Both anchor routes are dynamic and send
`Cache-Control: no-store`. They are GET-only and perform no synchronization,
live SEP calls, authentication, or writes.

### `GET /api/rates?corridor=<slug>`

Returns the latest persisted rate observation per independent anchor for the
requested stable corridor slug. The endpoint reads existing snapshots only and
never performs live SEP-38 requests.

Corridor labels and observation anchor identity come from the persisted
`Corridor` and `Anchor` rows related to that evidence. Current reviewed
candidate counts remain independently derived from static reviewed rate-source
configuration, while freshness, eligibility, counts, and the median are
evaluated from persisted observations at request time.

When two or more fresh independent observations are persisted, a healthy
aggregation returns HTTP 200. The following is illustrative, not current
production state:

A valid corridor with fewer than two fresh independent sources also returns
HTTP 200, with `state: "insufficient_fresh_sources"` and `medianRate: null`.
`reviewedCandidateConfiguration` describes only reviewed static configuration
for the requested corridor: `candidateCount` is the number of matching reviewed
entries, while `uniqueAnchorCount` counts the distinct anchor slugs represented
by those entries. It is not evidence that a source is operational, has returned
a price, or is eligible for a median. `medianRequirement` reports the
architectural minimum fresh independent observations required for a median.

The response distinguishes reviewed configuration from persisted observations:
`sourceCount` is the number of anchors represented by the latest persisted
observations, `freshSourceCount` is the number of those observations currently
eligible for the median, and `state` / `medianRate` are calculated exclusively
from that persisted freshness evidence. The current reviewed USDC/US → BRL/BR
configuration contains one Zeam candidate, so it cannot produce a median even
when that observation is fresh.

Freshness is evaluated dynamically on every request. Responses include
`Cache-Control: no-store` so changing source age cannot be hidden by caching.

The latest rates, rate history, and reputation GETs may serve a bounded
last-known-good response only for recognized transient PostgreSQL connectivity
or connection-pool errors. Such responses preserve their original
`evaluatedAt`, `computedAt`, and `capturedAt` values and include a `degraded`
object with `state: "stale"`, the snapshot `generatedAt`, source evidence
times, expiry, and snapshot age. They also send `X-Evidence-State: stale` and an HTTP
`Warning: 110` header. All responses remain `no-store`. Fallback snapshots are
never read by rate aggregation or reputation evaluation code.

Errors use stable codes:

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `missing_corridor` | The corridor query parameter is absent or empty. |
| 400 | `invalid_corridor` | The corridor slug is malformed or too long. |
| 400 | `invalid_query` | A query parameter is repeated or unsupported. |
| 404 | `corridor_not_found` | No persisted corridor matches the slug. |
| 500 | `internal_error` | The persisted-rate read failed safely. |

### `GET /api/rates/history?corridor=<slug>&days=<1..365>`

Returns persisted rate observation history for the requested corridor over the
selected time window (default: 30 days, 1–365 supported). The endpoint performs
no live network or quote requests and preserves exact decimal rates, anchor
identities, and median states (null median when insufficient fresh sources).
Detailed response contracts and examples are documented in
[the history route above](#get-apirateshistorycorridorslugdays1365).

### `GET /api/reputation`

Returns every persisted anchor in slug order with its latest persisted
reputation evaluation, if one exists. This is a read model over `Anchor` and
optional `ReputationScore` only: GET requests do not run the engine, inspect
rate or transfer history, synchronize anchors, or make network calls.

### `GET /api/reputation/[slug]`

Returns the same bounded reputation representation for one persisted anchor.
A valid unknown anchor returns HTTP 404 with `anchor_not_found`; a malformed
slug returns HTTP 400 with `invalid_anchor_slug`.

Public states map persisted data explicitly:

| Public state | Meaning |
|---|---|
| `not_evaluated` | The anchor exists but has no persisted `ReputationScore`; all score, evidence, metrics, and `computedAt` fields are null. |
| `insufficient_evidence` | The latest persisted evaluation is sparse (`INSUFFICIENT_DATA`); `score` and `scoreBand` remain null. |
| `established` | The latest persisted evaluation is `OK`; the persisted score, band, outcome count, and metrics are returned. |

`scoreBand` is lower-case `green`, `amber`, or `red`; it is mapped from the
persisted engine result rather than recalculated. `evidence.outcomeCount` is the
persisted score sample size. The metric fields are persisted explanatory values,
not request-time recomputations. Component scores and corridor/freshness counts
are not exposed because the current schema does not persist them.

`computedAt` is the timestamp of the latest completed reputation evaluation, not
a live-health timestamp. Both routes are dynamic, use `Cache-Control: no-store`,
and return safe HTTP 500 `internal_error` responses for repository failures.
They never expose UUIDs, database enums, raw errors, or environment values.

### `GET /api/corridors`

Returns the public directory of corridors currently persisted in StellarCore,
ordered by slug ascending. This is database-backed discovery: the reviewed
registry supplies synchronization input, while only synchronized `Corridor`
rows appear in this response.

`anchorCount` is the number of synchronized `AnchorCorridor` associations. It
does not represent fresh rate sources, a healthy median, or anchors currently
available for live quotes. This endpoint performs no rate reads or live Stellar
requests.

An empty database is a successful state and returns HTTP 200 with
`{"corridors":[],"count":0}`. Unexpected database failures return HTTP 500
with `{"error":{"code":"internal_error","message":"Unable to load corridors."}}`.
The route is dynamic and sends `Cache-Control: no-store`, so directory changes
are visible without relying on accidental Next.js caching.

### `GET /api/corridors/[slug]`

Returns one persisted corridor and the anchors linked to it through
StellarCore's persisted reviewed configuration. The bounded read uses only the
persisted `Corridor`, `AnchorCorridor`, and `Anchor` relationships.

Associated anchors are persisted reviewed relationships, not evidence that an
anchor is currently reachable, quoting, operational for the corridor, or able
to provide a firm quote or transfer. `status` is persisted synchronization and
discovery state. `seps` are persisted synchronized SEP metadata, and
`isTransferCapable` is derived from that SEP list using SEP-6, SEP-24, or
SEP-31; it is not current transfer availability or verified transfer success.

The detail route accepts corridor slugs of 1–100 lowercase alphanumeric
characters and single-hyphen separators. Malformed slugs return HTTP 400 with
`invalid_corridor_slug`; valid unknown persisted corridors return HTTP 404 with
`corridor_not_found`; unexpected reads return HTTP 500 with `internal_error`.
A persisted corridor with no associated anchors remains a successful response
with `anchorCount: 0` and `anchors: []`. The endpoint is GET-only, dynamic,
uses `Cache-Control: no-store`, and performs no rate, reputation, transfer,
authentication, or live Stellar reads.
