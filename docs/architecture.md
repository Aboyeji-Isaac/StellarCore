# StellarCore architecture

This document describes the behavior implemented in the current repository.
It is a prose companion to the system diagrams and does not describe planned
features as if they were production behavior.

## System shape

StellarCore is a Next.js App Router application backed by PostgreSQL through
Prisma. The browser dashboard and public API are read-only consumers of
persisted, bounded read models. Maintenance work is performed by explicit
scripts or the authenticated internal refresh route; public requests do not
discover anchors, call customer transfer endpoints, or write reputation
evidence.

The main data path is:

```text
reviewed registries
        │
        ├── manual bootstrap ──> anchor/corridor database records
        │
        └── scheduled refresh ──> SEP-38 rate snapshots
                                      │
                                      └──> reputation evaluation
                                                │
database read models <──────────────────────────┘
        │
        ├── public JSON APIs
        └── server-rendered dashboard
```

## Sync engine

The reviewed anchor registry in `constants/anchors.ts` is the source for the
manual `npm run bootstrap:registry` job. For each configured anchor,
`lib/stellar/anchorSync.ts` fetches and validates its `stellar.toml`, discovers
the supported SEP endpoints and assets, and upserts the result. A discovery
failure is classified and the existing anchor may be marked down; it is not
silently treated as a healthy anchor.

The corridor registry and anchor-to-corridor mappings in
`constants/corridors.ts` are synchronized in the same job. Corridor rows are
upserted and association rows are reconciled transactionally, including stale
association removal. The job reports structured failures and exits non-zero
when discovery or persistence did not complete successfully. It is idempotent
and never invents new anchors or corridors from network responses.

## Rate engine

Reviewed rate-source configuration determines which SEP-38 indicative-price
requests may be made. The scheduled refresh prepares those candidates,
fetches each source with the SEP-38 client, validates the response, and
persists successful observations as individual rate snapshots. A failed
source is isolated and reported; it does not turn an unverified response into
evidence.

Every persisted snapshot is written together with immutable capture-time
provenance: the capture-run identity, reviewed source type, anchor/corridor
identity, reviewed configuration digest, and request-shape version used to
select the candidate. Legacy snapshots predating provenance keep unknown
lineage rather than reconstructed metadata. See `docs/rate-provenance.md` for
the fingerprint canonicalization rules, redaction rules, and the internal
trace path.

The latest-rate read model selects the newest snapshot per anchor/corridor
source, evaluates freshness at read time, and calculates a median only from
the required number of fresh independent sources. Freshness is inclusive at
the configured threshold; future or invalid timestamps are excluded. The
public rates API exposes the bounded result and its freshness state without
performing a live upstream request.

## Reputation engine

`lib/reputation/engine.ts` evaluates each persisted anchor at one shared run
timestamp. It reads synchronized corridors, latest rate evidence, and
transfer-outcome rows from the configured trailing window. The score module
normalizes bounded evidence and calculates the documented weighted components
with deterministic integer basis-point arithmetic.

When evidence thresholds are not met, the result deliberately has no composite
score or score band and reports insufficient data. Otherwise the current
`ReputationScore` row is upserted for that anchor. The schema can represent
transfer outcomes, but the current product has no trusted production writer
for them and does not infer off-chain settlement from a successful Stellar
payment or Horizon observation.

## Database and public API

Prisma models anchors, corridors, their reviewed associations, rate snapshots,
transfer-outcome evidence, and one current reputation score per anchor. The
database is the boundary between maintenance engines and read consumers.

Production database transport is guarded before pool construction by the
verified-TLS policy in `lib/database/tlsPolicy.ts`. The policy strips
connection-string TLS overrides, rejects plaintext or unverifiable production
modes, and passes an explicit certificate-verifying SSL object into the
hardened pool. Optional provider CA material remains server-only.

The database connection is managed through `@prisma/adapter-pg` backed by a
hardened `pg.Pool`. Connection acquisition and timeouts are bounded by
`connectionTimeoutMillis` and explicit request deadlines, with TCP keepalive
and connection lifetime recycling enabled. When transient primary failover or
endpoint rotation occurs, connection/failover errors trigger proactive eviction
of stale pooled connections to avoid sequential query failures against dead
sockets. Interrupted transactions never report success without positive commit
confirmation, and bounded pool capacity prevents connection storms against
newly promoted primaries. See `docs/database-failover.md` for full details.

Routes under `app/api/` expose anchors, corridors, rates, rate history, and
reputation as read-only JSON. Public failures use one shared bounded
`error.code` / `error.message` envelope and a common response serializer.
Unknown exceptions are retained only through the server-side reporter seam;
stack traces, database details, raw upstream responses, and secrets never enter
the public envelope. Successful response shapes and stale-evidence degradation
headers remain unchanged. Dynamic responses use no-store behavior. The
server-rendered `/dashboard` uses the same read models, so the UI and public
API present the same persisted evidence and uncertainty semantics.

## Integrity audit

`npm run audit:integrity` is a read-only, defense-in-depth check of the
persisted evidence graph. It loads a bounded snapshot of anchors, corridors,
reviewed memberships, rate snapshots, transfer outcomes, and reputation rows
using `findMany` selects only, then evaluates cross-table semantic invariants
that database constraints cannot fully express.

The pure evaluator emits bounded, deterministic findings keyed by stable record
identifiers, violation codes, and non-destructive remediation guidance. It does
not include raw evidence payloads in reports and does not write, update, delete,
or open a transaction. Database constraints and write-boundary validation remain
the first line of defense; this audit detects drift after migrations, imports,
or operational mistakes.

## Scheduled refresh and operations

The protected `GET /api/internal/cron/refresh` route requires the exact
`CRON_SECRET` bearer credential. It prepares and snapshots reviewed indicative
rates, then evaluates reputation. Each source is prepared separately, so one
that fails is returned in a safe summary while the others are still captured
and reputation evaluation still runs; a fatal reputation failure produces a
safe server error. The production cron invokes this route
daily, while registry bootstrap remains a separate manual GitHub Actions job.

See the [README](../README.md) for setup, API details, and operational
invariants, and [DEPLOYMENT.md](DEPLOYMENT.md) for production procedures.

## System overview

> Moved from the project README (#898) so the README stays short.
### Architecture

```mermaid
graph TB
    subgraph FE["StellarCore Frontend (Next.js)"]
        UI["Public /dashboard\nAnchors · Corridors · Rates · Reputation"]
    end

    subgraph BROWSER["Browser / API Consumer"]
        USER["User / Developer"]
        CLIENT["REST API Client\nfetch · axios · SDK"]
    end

    subgraph BACKEND["Backend Services"]
        BOOTSTRAP["Manual registry bootstrap\nSEP-1 discovery · registry upsert"]
        REFRESH["Authenticated daily refresh\nreviewed SEP-38 indicative rates"]
        REPENG["Reputation engine\npersisted evidence only"]
        MEDIAN["Median pricing\nfresh independent sources only"]
        ROUTES["Next.js Route Handlers\n/api/anchors · /api/rates · /api/reputation"]
    end

    subgraph DB["PostgreSQL · Supabase"]
        ANCHORS[("anchors")]
        CORRIDORS[("corridors")]
        RATES[("rate_snapshots")]
        OUTCOMES[("transfer_outcomes")]
        SCORES[("reputation_scores")]
        JUNCTION[("anchor_corridors")]
    end

    subgraph PUBAPI["Public REST API"]
        PA1["GET /api/anchors and /api/anchors/:slug"]
        PA2["GET /api/rates and /api/rates/history"]
        PA3["GET /api/corridors and /api/corridors/:slug"]
        PA4["GET /api/reputation and /api/reputation/:slug"]
    end

    subgraph STELLAR["Stellar Network"]
        TOML["SEP-1 TOML Files\nanchor.homeDomain/.well-known"]
        SEP38["SEP-38 Quote Endpoints\npublic indicative prices only"]
    end

    USER -->|renders| UI
    UI --> ROUTES
    CLIENT -->|REST calls| PUBAPI
    ROUTES -->|Prisma queries| DB
    PUBAPI -->|query results| DB
    BOOTSTRAP -->|fetch TOML| TOML
    REFRESH -->|fetch indicative prices| SEP38
    REPENG -->|read outcomes| OUTCOMES
    REPENG -->|write scores| SCORES
    MEDIAN -->|read snapshots| RATES
    BOOTSTRAP -->|upsert| ANCHORS
    BACKEND --> DB
```

### How It Works

#### 1. Anchor Discovery

StellarCore reads the Stellar network's TOML files. Every Stellar anchor publishes a `stellar.toml` file at their home domain that declares what SEPs they support, what assets they handle, and what endpoints they expose.

```
GET https://anchor.example.com/.well-known/stellar.toml
```

The bootstrap synchronization parses the reviewed registry's TOML files and extracts:

- Supported SEPs (`SEP_6`, `SEP_24`, `SEP_31`, `SEP_38`)
- Supported currencies and asset codes
- API endpoints for rate quotes
- Transfer instruction URLs

`isTransferCapable` is derived from `SEP_6`, `SEP_24`, or `SEP_31`. It is stored metadata, not proof that StellarCore can execute or observe transfers. The public dashboard shows persisted anchors and reviewed corridor associations; it does not infer new corridors from a TOML file.

```typescript
// lib/stellar/anchors.ts

const TRANSFER_SEPS = [6, 24, 31]

export function transferCapable(anchor: Anchor): boolean {
  return anchor.seps?.some((sep) => TRANSFER_SEPS.includes(sep)) ?? false
}
```

#### 2. Live Rate Aggregation (SEP-38)

The rate engine stores individual observations from explicitly reviewed SEP-38 indicative-price candidates. It does not call firm-quote endpoints and does not execute transfers. See [docs/rate-provenance.md](rate-provenance.md) for capture-time provenance and source fingerprinting details.

**Current production state:** the reviewed source list contains one Zeam USDC → BRL candidate. This is an observation about the current reviewed configuration, not a requirement of the architecture. For verification context on adding a second source, see [docs/verification-second-sep38-usdc-brl.md](verification-second-sep38-usdc-brl.md).

For each reviewed candidate, StellarCore first validates the pair through the
anchor's SEP-38 `/prices` endpoint, then reads an indicative price from
`/price`. It does not call the firm `/quote` lifecycle.

Rates are stored as timestamped snapshots. A rate is considered **stale** when it is older than `RATE_FRESHNESS_THRESHOLD_MS` (120 seconds, fixed in `constants/rates.ts`).

##### Staleness-Aware Median

The rate engine computes a median across fresh, independent sources when the architectural minimum is met:

```
Illustrative sources for one corridor:

  Anchor A:  ₦1,612  (fresh · 18s old)
  Anchor B:  ₦1,608  (fresh · 41s old)
  Anchor C:  ₦1,590  (stale · 140s old)  ← excluded
  Anchor D:  ₦1,615  (fresh · 12s old)

Fresh sources:  [1608, 1612, 1615]
Sorted median:   1612
```

`MIN_FRESH_SOURCES=2` is an architectural invariant. With fewer than two fresh independent sources, the API returns `insufficient_fresh_sources` and a null median. The current single reviewed Zeam source therefore remains insufficient even when fresh.

#### 3. Reputation Scoring

StellarCore's first reputation engine uses only evidence already persisted by
StellarCore. It is not an external endorsement or a claim about an anchor's
legal, custodial, or financial trustworthiness. Detailed scoring components,
constants, and threshold definitions are documented in [docs/reputation-methodology.md](reputation-methodology.md).

| Component | Weight | Definition |
|---|---:|---|
| Availability | 20% | Last synchronized status: `LIVE` 100, `DEGRADED` 50, `DOWN`/`UNKNOWN` 0. |
| Rate freshness | 15% | Fresh latest observations divided by latest observations for synchronized corridors. |
| Coverage | 15% | Synchronized corridors with a fresh latest observation divided by all synchronized corridors. |
| Transfer reliability | 50% | `COMPLETED` outcomes divided by all outcomes in the trailing 90 days. |

Missing evidence scores zero for its component; weight is never redistributed.
Only `COMPLETED` is success. `PARTIAL`, `REFUNDED`, `EXPIRED`, and `ERROR` are
failures. Rate freshness reuses the shared 120-second rule and selects at most
one latest observation per synchronized corridor at one evaluation timestamp.

A score is published only when there are at least 30 outcomes in the 90-day
window, at least one synchronized corridor, and at least one latest rate
observation. Otherwise `compositeScore` and `scoreBand` remain null and the
persisted state is `INSUFFICIENT_DATA`. Established results use state `OK` and
bands `GREEN` (95–100), `AMBER` (80–94), or `RED` (0–79).

Ratios use integer basis-point arithmetic with explicit half-up rounding; the
0–100 result is deterministic and bounded. Stored 7/30/90-day fill rates report
the completed-outcome ratio. Settlement and slippage p50/p95 metrics use
completed outcomes in the trailing 30 days and deterministic nearest-rank
percentiles; they are explanatory metrics, not hidden score inputs.

The schema has one `ReputationScore` per anchor (`anchorId` is unique), so each
calculation upserts the current row and advances `computedAt`; it does not append
historical scores. The engine is run by the authenticated scheduled-refresh
boundary and remains independent of the public, read-only reputation API.

`TransferOutcome` is implemented data modeling, not a production evidence feed. StellarCore has no trusted production outcome-ingestion source today and does not infer outcomes from Horizon or a successful on-chain payment. SEP-6 and SEP-24 history is customer-scoped where authentication applies; SEP-31 lifecycle access is scoped to authorized participants and partner anchors. Until a legitimate, authorized source with provenance exists, sparse reputation is the intended result and established scores are not supported by sufficient evidence. Proposed ingestion mechanisms are detailed in the [Outcome Ingestion Architecture RFC](rfc-outcome-ingestion-architecture.md) and [Outcome Webhook Schema RFC](rfc-outcome-webhook-schema.md).

**Planned/Future:** a transfer-outcome ingestion boundary may be considered only after a trusted source, authorization model, privacy review, and durable provenance design are available. It will not be a promised public write API.

#### 4. The Public API

StellarCore exposes persisted anchors, corridors, rates, and reputation through public read-only JSON endpoints. These endpoints do not synchronize anchors, request customer authorization, create transfers, or write outcome evidence. See [docs/api-reference.md](api-reference.md) for complete endpoint schemas and parameter contracts.

#### 5. The Dashboard

The server-rendered `/dashboard` consumes the same bounded read models as the public API. It shows persisted observations, freshness, null medians where evidence is insufficient, and null reputation scores where outcome evidence is sparse. See [docs/dashboard-guide.md](dashboard-guide.md) for navigation and interpretation guidance, and [docs/privacy-custody-boundaries.md](privacy-custody-boundaries.md) for public custodial boundaries.

---

### Data Flow

#### Anchor Sync Flow

```
The manual, protected registry-bootstrap workflow runs `npm run bootstrap:registry`:

  1. Read anchor registry (constants/anchors.ts)
  2. For each anchor:
       → Fetch stellar.toml from homeDomain
       → Parse SEPs, assets, and endpoints
       → Run transferCapable() → true / false
       → Upsert into anchors table
  3. For each anchor + corridor pair:
       → Upsert into anchor_corridors table
  4. Exit nonzero if discovery or persistence fails
```

#### Rate Snapshot Flow

```
An external scheduler invokes GET /api/internal/cron/refresh:

  1. Require exactly: Authorization: Bearer <CRON_SECRET>
       → Missing, malformed, or invalid credentials return safe 401 JSON.
  2. Build only reviewed SEP-38 indicative-price candidates.
       → No firm quote endpoint is called.
  3. Fetch each prepared public indicative price and append an individual
     RateSnapshot for each successful observation.
  4. Evaluate every persisted anchor at one shared evaluation time, taken
     after rate capture finishes (#759), so rates captured in this run count
     as fresh. The run's reported start time is unchanged.
       → Each calculation upserts its single current ReputationScore.
  5. Return a bounded, no-store JSON run summary.

A source that cannot be prepared is returned as a safe failure with its anchor,
corridor, and code while the other sources are still captured, and reputation
evaluation still runs. A fatal reputation-run failure returns a safe HTTP 500;
```

#### Reputation Computation Flow

```
For one persisted anchor at one evaluation timestamp:

  1. Read synchronized corridors and last persisted anchor status.
  2. Select one latest RateSnapshot per synchronized corridor.
  3. Read TransferOutcome rows from the trailing 90 days.
  4. Reuse shared freshness semantics and normalize bounded evidence counts.
  5. Calculate the four documented weighted components with basis-point math.
  6. If evidence thresholds are unmet:
       → compositeScore = null
       → scoreBand = null
       → state = INSUFFICIENT_DATA
     Otherwise persist the 0–100 score, band, and state = OK.
  7. Upsert the anchor's single current ReputationScore row.
```

---

### Database Schema

The source of truth is [prisma/schema.prisma](../prisma/schema.prisma). It models
anchors, corridors, reviewed anchor–corridor associations, individual rate
snapshots, transfer-outcome evidence, and one current reputation score per
anchor. Freshness is calculated at read time; it is not stored on a snapshot.
Database constraint protections and validation rules are documented in
[docs/evidence-data-invariants.md](evidence-data-invariants.md).

`TransferOutcome` supports the scoring model but has no production writer. Its
presence in the schema must not be read as a claim that StellarCore collects
customer transfers, independently verifies off-chain settlement, or has
established reputation evidence.

---

### Project Structure

```
stellarcore/
├── app/                    # Landing page, /dashboard, public read APIs, internal cron route
├── components/dashboard/   # Dashboard sections and bounded state views
├── constants/              # Reviewed anchor, corridor, rate-source, and scoring configuration
├── lib/
│   ├── stellar/            # SEP-1 discovery, SEP-10 boundary, SEP-38 client
│   ├── rates/              # Candidate preparation, snapshots, and latest-rate read model
│   ├── reputation/         # Evidence reads, deterministic scoring, and score persistence
│   └── scheduled/          # Internal cron authorization and orchestration
├── prisma/                 # Schema and committed migration history
├── scripts/                # Bootstrap, snapshot, and verification utilities
├── tests/                  # Unit and controlled integration coverage
└── .github/workflows/      # Manual production migration and registry-bootstrap workflows
```

---

### Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Framework | Next.js 15 (App Router) | Full-stack React with API routes and SSR |
| Language | TypeScript (strict) | Type safety across the full stack |
| Styling | Tailwind CSS v4 | Utility-first, consistent design tokens |
| Database | Prisma Postgres via Vercel (production) | Relational data for rates and reputation; local development may use a compatible PostgreSQL database |
| ORM | Prisma | Type-safe database queries |
| Data Fetching | Server-rendered read models | Dashboard and public APIs read persisted data |
| Blockchain | @stellar/stellar-sdk | SEP-1 parsing, SEP-10 authentication boundary, SEP-38 indicative prices |
| Testing | Node test runner via `tsx` | Unit and controlled integration coverage |
| Deployment | Vercel | Zero-config Next.js hosting with cron support |
| Production operations | GitHub Actions + Vercel | Manual migrations/bootstrap and authenticated daily refresh |
