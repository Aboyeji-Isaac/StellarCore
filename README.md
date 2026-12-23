# StellarCore

**The intelligence layer for Stellar anchors.**

Read-only anchor, corridor, rate, and reputation visibility for Stellar.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Built on Stellar](https://img.shields.io/badge/Built%20on-Stellar-7C3AED)](https://stellar.org)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)](https://typescriptlang.org)
[![Drips Wave](https://img.shields.io/badge/Drips%20Wave-7-00d4b4)](https://drips.network/wave)

---

## Read-only boundary

StellarCore **observes, verifies, analyzes, compares and reports. It never executes financial transactions.** It does not send or receive payments, hold wallets or keys, sign transactions, request firm quotes or give financial advice. See [docs/product-scope.md](docs/product-scope.md) and [docs/privacy-custody-boundaries.md](docs/privacy-custody-boundaries.md).

---

## The Problem

The Stellar network has anchors — companies like MoneyGram, Cowrie, and Zeam that handle USDC and local currency off-ramps across different regions. But there is no single source of truth for:

- Which anchors support a given corridor
- What reviewed rate observations are currently available
- Whether enough independently verifiable evidence exists to publish a reputation score
- Which anchors are live, degraded, or down

Developers and users are left checking anchor websites one at a time. StellarCore provides a reviewed, read-only view of the data it has actually persisted.

---

## What StellarCore Does

StellarCore synchronizes a reviewed anchor and corridor registry, discovers anchor metadata through SEP-1, stores reviewed SEP-38 indicative-rate observations, calculates reputation from persisted evidence, and exposes read-only APIs plus a public dashboard.

The implementation separates architectural behavior from current production state:

- **Architectural invariants:** rate medians require `MIN_FRESH_SOURCES=2`; reputation uses the documented fixed weights and requires at least 30 outcomes in 90 days before publishing a score.
- **Current production state:** the reviewed USDC → BRL rate source is Zeam only, so it is insufficient for a median. The `TransferOutcome` model and scoring logic exist, but there is no trusted production outcome-ingestion source; reputation therefore remains sparse with null scores.
- **Planned/Future:** outcome ingestion is contingent on a legitimate, authorized source with durable provenance. StellarCore does not execute transfers, use customer authentication contexts, or create firm production quotes.

> Think of it as **Google Flights for Stellar anchors** — pick a corridor, see every option, trust the data.

---

## Main features

- **Anchor discovery:** synchronizes a reviewed anchor and corridor registry and reads each anchor's published SEP-1 `stellar.toml`.
- **Rate evidence:** stores reviewed SEP-38 indicative-rate observations and publishes a median only when at least two fresh independent sources agree in time.
- **Reputation:** scores anchors from persisted evidence with fixed, documented weights, and publishes no score without enough outcomes.
- **Public API:** read-only JSON routes for anchors, corridors, rates, rate history and reputation. See [docs/api-reference.md](docs/api-reference.md).
- **Dashboard and insights:** a public dashboard, detail pages and insight views over the same persisted evidence.

How each part works, the data flows, the database schema, the project structure and the tech stack are in [docs/architecture.md](docs/architecture.md#system-overview).

---

## Getting Started

### Prerequisites

- Node.js 22.x
- PostgreSQL accessible through a direct connection URL

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/Aboyeji-Isaac/StellarCore.git
cd StellarCore

# 2. Install dependencies (this also generates the Prisma client)
npm install

# 3. Set up environment variables
cp .env.example .env
# Fill in DATABASE_URL. CRON_SECRET is needed only when exercising the refresh route.
# Use .env, not .env.local: the Prisma CLI and maintenance scripts read .env.

# 4. Apply the committed database migrations
npx prisma migrate deploy

# 5. Stamp this database as development (required before any script writes to it)
STELLARCORE_STAMP_ENVIRONMENT=development STELLARCORE_ENVIRONMENT=development npm run stamp:environment

# 6. Bootstrap the reviewed anchor and corridor registry
STELLARCORE_ENVIRONMENT=development npm run bootstrap:registry

# 7. Optionally fill deterministic made-up local evidence
STELLARCORE_ENVIRONMENT=development npm run sample:data

# 8. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Hit a snag during setup? See [docs/troubleshooting.md](docs/troubleshooting.md) for verified workarounds.

More guides:

- [Environment variables](docs/environment-variables.md)
- [Sync jobs and test commands](docs/testing-guide.md#commands), including `verify:latest-rates` (read-only) and `verify:reputation` (writes reputation records, and refuses databases not stamped `development`, `test` or `ci`)
- [Production deployment](docs/DEPLOYMENT.md)
- [Public API reference](docs/api-reference.md)

---

## Documentation Index

For in-depth guides, operational runbooks, and architectural specifications, consult the [docs/](docs/) hub and its [index](docs/README.md):

| Category | Reference Document | Description |
|---|---|---|
| **Overview & Navigation** | [docs/README.md](docs/README.md) | Central documentation directory and reading order |
| **User & UI Guides** | [docs/dashboard-guide.md](docs/dashboard-guide.md) | Guide to navigating the 4 public evidence sections |
| | [docs/dashboard-recovery-guide.md](docs/dashboard-recovery-guide.md) | Diagnosing failed dashboard requests and degraded states |
| **API & Contracts** | [docs/api-reference.md](docs/api-reference.md) | Authoritative public HTTP routes, parameters, and error contracts |
| | [docs/api-compatibility.md](docs/api-compatibility.md) | API versioning, compatibility gates, and fixture manifests |
| **Architecture & Evidence** | [docs/architecture.md](docs/architecture.md) | System overview, component boundaries, and pipeline sequence |
| | [docs/rate-provenance.md](docs/rate-provenance.md) | Capture-time rate snapshot provenance and config fingerprinting |
| | [docs/reputation-methodology.md](docs/reputation-methodology.md) | Scoring components, 90-day window, fixed weights, and thresholds |
| | [docs/evidence-data-invariants.md](docs/evidence-data-invariants.md) | PostgreSQL check constraints and pre-deployment invariants |
| | [docs/evidence-provenance-walkthrough.md](docs/evidence-provenance-walkthrough.md) | End-to-end evidence lifecycle from discovery to query |
| **Testing & Development** | [docs/testing-guide.md](docs/testing-guide.md) | Test suite runner conventions, coverage matrix, and offline rules |
| | [docs/troubleshooting.md](docs/troubleshooting.md) | Common setup hurdles, dependencies, and verified workarounds |
| | [docs/environment-variables.md](docs/environment-variables.md) | Runtime identity, database, cron secret, and rate-engine settings |
| | [docs/benchmarks/latest-observations.md](docs/benchmarks/latest-observations.md) | Query benchmark harness and performance methodology |
| **Operations & Security** | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Staged Vercel and PostgreSQL deployment runbook |
| | [docs/privacy-custody-boundaries.md](docs/privacy-custody-boundaries.md) | Read-only principles, secrets isolation, and wallet boundaries |
| | [docs/database-tls-policy.md](docs/database-tls-policy.md) | Transport security requirements for PostgreSQL connections |

---

## Contributing

StellarCore is community-maintained. Every anchor, corridor, and feature addition is a welcome contribution.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the branch protection and pull request workflow.

### Adding an Anchor

1. Fork the repository and create a branch.
2. Propose a reviewed registry change in `constants/anchors.ts` and, when needed, `constants/corridors.ts`.
3. Include tests appropriate to the change and open a PR with the source used for the review.

### Adding a Corridor

1. Add the corridor definition to `constants/corridors.ts`.
2. Associate it only with reviewed anchor support.
3. Open a PR with evidence for the association.

### Code Contributions

- Fork the repo
- Create a branch off `contributions` (see [CONTRIBUTING.md](CONTRIBUTING.md#branch-workflow)
  for the `contributions` → `development` → `main` workflow)
- Write tests for all new logic
- Ensure `npx tsc --noEmit` and `npm test` pass
- Open a PR with a clear description of the change

---

## Drips Wave

StellarCore participates in the Stellar Development Foundation's [Drips Wave](https://drips.network/wave) program. Community contributors can pick up open issues and earn points that convert to USDC rewards.

Browse open issues at [github.com/Aboyeji-Isaac/StellarCore/issues](https://github.com/Aboyeji-Isaac/StellarCore/issues) and filter by the `drips-wave` label.

### Issue Complexity Levels

| Label | Points | Example Issues |
|---|---|---|
| `complexity: trivial` | 100 | Add anchor, add corridor, fix typo, update anchor logo |
| `complexity: medium` | 150 | Add SEP-38 polling for anchor, write unit tests, add responsive layout |
| `complexity: high` | 200 | Reputation engine, rate aggregation, API rate limiting, corridor world map |

---

## Roadmap

### Implemented

- [x] Prisma schema and committed migrations
- [x] Reviewed anchor and corridor registry with SEP-1 discovery/bootstrap
- [x] Reviewed SEP-38 indicative-rate snapshot support and latest-rate read model
- [x] Staleness-aware median pricing with `MIN_FRESH_SOURCES=2`
- [x] SEP-10 authentication boundary/harness
- [x] Deterministic reputation scoring and public read-only reputation APIs
- [x] Public anchors, corridors, rates, and reputation APIs plus `/dashboard`
- [x] Read-only evidence-graph integrity audit with bounded reports and per-class remediation guidance
- [x] Manual production migration/registry-bootstrap workflows and authenticated daily refresh

### Planned/Future

- [ ] Additional independently reviewed rate sources; a second source is required before a median can be produced
- [ ] A trusted, authorized, provenance-preserving TransferOutcome source, if one becomes available
- [ ] Alerts and other product capabilities supported by verified operational requirements

---

## License

MIT — see [LICENSE](LICENSE) for details.

---

## Acknowledgements

Built on knowledge earned contributing to [stellar-intel](https://github.com/ezedike-evan/stellar-intel), [Miracle656/Lens](https://github.com/Miracle656/Lens), and [stellar-hooks](https://github.com/dark-princezz/stellar-hooks).

Anchor data sourced from the Stellar network and the [lumenloop/stellar-ecosystem-db](https://github.com/lumenloop/stellar-ecosystem-db) registry.
