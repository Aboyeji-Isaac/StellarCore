# Environment variables

> Moved from the project README (#898). `.env.example` lists every supported
> setting with comments; this page explains the main ones.


```bash
# .env.example

# Explicit runtime environment identity.
# One of: production, preview, development, test, ci.
STELLARCORE_ENVIRONMENT="development"

# Server-only application/runtime PostgreSQL connection for this environment.
# Required outside tests. Must use postgres:// or postgresql://.
DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE"

# Required in production; never expose to the client.
CRON_SECRET="replace-with-a-random-server-only-secret"

# Optional writable directory for bounded last-known-good public evidence snapshots.
STALE_EVIDENCE_DIRECTORY="/path/to/writable/stale-evidence"
```

`STELLARCORE_ENVIRONMENT` declares the runtime identity explicitly. Valid
values are `production`, `preview`, `development`, `test`, and `ci`.
When it is absent on Vercel, `VERCEL_ENV` is used; test runs may fall back to
`NODE_ENV=test`. Runtime identity is never inferred from hostnames or database
URL contents.

`DATABASE_URL` is server-only. The application runtime uses the connection
appropriate to its deployment environment; local development may use a
compatible PostgreSQL database. Separately, the protected production migration
workflow supplies its direct Prisma Postgres credential through its GitHub
Actions `DATABASE_URL` secret. Neither credential belongs in client code,
repository files, or logs. The URL must use `postgres://` or `postgresql://`.

`CRON_SECRET` is required in production and optional in non-production
environments.

The rate freshness threshold (120 seconds) and the minimum of two fresh
independent sources for a median are fixed in `constants/rates.ts`, not
environment settings. The `RATE_FRESHNESS_THRESHOLD_MS` and
`MIN_FRESH_SOURCES` variables are no longer read (#761).

`STALE_EVIDENCE_DIRECTORY` is optional. By default, the Node.js runtime stores
verified public read snapshots in its temporary directory under
`stellarcore-stale-evidence`. On multi-instance or serverless deployments this
store is local to a warm instance; use a writable shared mount if fallback must
survive instance replacement. If the store is unavailable, corrupt, or older
than five minutes, the APIs fail closed.

## Database pool

Optional in every environment; invalid or non-positive values fall back to
the default. Detail: [database failover guide](database-failover.md).

| Variable | Default | Purpose |
| --- | --- | --- |
| `DB_POOL_MAX` | `10` | Caps concurrent connections in the main pool, preventing connection storms during failover. The public-read pool is capped at five, or this value if lower. |
| `DB_CONNECTION_TIMEOUT_MS` | `5000` | How long a connection checkout waits before failing fast. |
| `DB_IDLE_TIMEOUT_MS` | `30000` | Reclaims idle connections after this many milliseconds. |
| `DB_KEEP_ALIVE_INITIAL_DELAY_MS` | `10000` | Delay before TCP keepalive probes start, so dead peers are detected. Keepalive itself is always on. |
| `DB_MAX_LIFETIME_SECONDS` | `1800` | Recycles a connection after this many seconds, picking up DNS rotations. |
| `DB_PUBLIC_QUERY_TIMEOUT_MS` | `5000` | PostgreSQL `statement_timeout` for public API read queries. Must be an integer from 1 to 2147483647; an invalid value fails closed at startup instead of reverting to the default. Scheduled writes, exports, and migrations use the separate untimed pool. |

## Cron secret rotation

Optional, production only, server-only. Detail:
[deployment guide](DEPLOYMENT.md). Examples are fake; never commit real
secrets.

| Variable | Default | Purpose |
| --- | --- | --- |
| `CRON_SECRET_PREVIOUS` | unset | Outgoing cron secret accepted during a planned rotation, e.g. `CRON_SECRET_PREVIOUS="outgoing-fake-secret"`. Must differ from `CRON_SECRET`; duplicates fail closed. |
| `CRON_SECRET_ROTATION_UNTIL` | unset | UTC ISO-8601 deadline bounding how long the previous secret keeps authenticating, e.g. `CRON_SECRET_ROTATION_UNTIL="2026-10-02T00:00:00.000Z"`. Required and must be a valid future timestamp whenever `CRON_SECRET_PREVIOUS` is set; after it passes, the previous secret is revoked. |

## Tests and benchmarks

Test/benchmark tooling only; never set these in production. Detail:
[testing guide](testing-guide.md) and
[database TLS policy](database-tls-policy.md).

| Variable | Default | Purpose |
| --- | --- | --- |
| `RATES_TEST_DATABASE_URL` | falls back to the test `DATABASE_URL` | Disposable database for the rates concurrency integration tests. Validated as a local/test URL before use; example: `postgresql://stellarcore_test:fake-password@localhost:5432/stellarcore_test`. |
| `RUN_DATABASE_TLS_INTEGRATION` | unset (suite skipped) | Set to exactly `1`, together with `DATABASE_TLS_URL`, to enable the live database TLS integration tests. Any other value keeps them skipped. |
| `BENCHMARK_DATABASE_URL` | unset (benchmark refuses to run) | Throwaway database seeded by `npm run benchmark:latest-observations`. Deliberately separate from `DATABASE_URL` so a real database is never seeded; the benchmark also refuses a database that holds real data. |
| `BENCHMARK_COLD_RESTART_COMMAND` | unset (warm cache) | Optional shell command, e.g. `podman restart my-postgres`, run by the benchmark to restart the database for a cold-cache measurement. Only ever run it against your own throwaway benchmark database. |

## Operator and release tooling

Set by operators or CI/release workflows, not by the application runtime,
unless noted. Detail: [deployment guide](DEPLOYMENT.md).

| Variable | Default | Purpose |
| --- | --- | --- |
| `STELLARCORE_STAMP_ENVIRONMENT` | unset | Stamp target for `npm run stamp:environment` (migration/operator tooling only, never an application runtime): the identity written into the database's `database_environment` table, e.g. `production` in the protected migration workflow, `test` in CI. |
| `STELLARCORE_REACTIVATE_ANCHOR` | unset (required by the script) | Anchor slug reactivated by `scripts/reactivate-scheduled-source.ts`. Must be a stable lowercase slug. |
| `STELLARCORE_REACTIVATE_CORRIDOR` | unset (required by the script) | Corridor slug reactivated by the same script. Must be a stable lowercase slug. |
| `STELLARCORE_REACTIVATE_REASON` | unset (required by the script) | Reviewed reason recorded with the reactivation; 8–500 characters, no control characters, e.g. `"Reviewed correction in PR #123"`. |
| `STELLARCORE_CONFIG_FINGERPRINT` | unset | Expected SHA-256 fingerprint of the runtime configuration, recorded in the reviewed release provenance. Production should set it to the attested 64-hex-character value; drift handling follows the deployment guide. |
| `STELLARCORE_DEPLOYMENT_REVISION` | `VERCEL_GIT_COMMIT_SHA`, then `GITHUB_SHA` | Explicit deployment revision bound to the config fingerprint in release provenance and exports. Set only when the platform-provided commit SHA is unavailable or wrong. |
| `STELLARCORE_COMMIT_SHA` | `git rev-parse HEAD`, then `local-uncommitted` | Commit SHA stamped into release provenance by the release CLI. CI sets it to the workflow commit. |
| `STELLARCORE_WORKFLOW_REF` | `refs/heads/local-manual-run` | Workflow reference stamped into release provenance. CI sets it from the GitHub Actions workflow ref. |
| `STELLARCORE_INVOCATION_ID` | `local` | Invocation identifier stamped into release provenance. CI sets it to the workflow run ID. |
| `STELLARCORE_ENVIRONMENT_ID` | `local` | Environment identifier stamped into release provenance, e.g. `production` in the deploy workflow. |
| `STELLARCORE_NPM_VERSION` | `bundled` | npm version recorded in the release SBOM/provenance manifest. The deploy workflow sets it from `npm --version`. |
| `STELLARCORE_RELEASE_DIR` | `dist-release` | Directory the release CLI writes the SBOM and provenance files to, and reads them from when verifying. |
