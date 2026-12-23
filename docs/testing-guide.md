# Testing guide

StellarCore uses Node's built-in test runner through `tsx`. Use Node.js 22.x,
install dependencies with `npm ci`, and run the full suite with:

```bash
npm test
```

The `test` script expands `tests/**/*.test.ts`, so test files must end in
`.test.ts`. Unit tests live under `tests/unit/` and should exercise one module
or subsystem without requiring a database or live network. Integration tests
live under `tests/integration/` and cover boundaries such as the database,
HTTP handlers, or other configured services. Keep the test file near the
subsystem it covers and use descriptive test names that state the behavior and
failure condition.

## Focused tests

Run one file directly with:

```bash
npx tsx --test tests/unit/stellar/sep38.test.ts
```

Filter by test name when a file contains many cases:

```bash
npx tsx --test --test-name-pattern="timeout" tests/unit/stellar/sep38.test.ts
```

`npm run lint` checks the repository, and `npx tsc --noEmit` performs the
TypeScript check without emitting files.

## Property/fuzz tests for untrusted SEP parsing (#141)

`tests/property/` holds deterministic property suites for the SEP-1 TOML and
SEP-38 JSON parsers. Inputs are generated from a seeded xorshift PRNG
(`tests/property/seededGenerator.ts`) and are bounded, so runs are fast,
offline, and fully reproducible.

Run the suites with the default seed:

```bash
npx tsx --test tests/property/sep1Property.test.ts tests/property/sep38Property.test.ts
```

Reproduce (or widen) a run with an explicit seed and iteration count:

```bash
SEED=12345 PROPERTY_ITERATIONS=5000 npx tsx --test tests/property/sep1Property.test.ts
```

A failure prints the seed that produced it; rerun with that exact `SEED` to
replay the same corpus locally. When a generated input exposes a real parser
defect, minimize the input and persist it under
`tests/property/regressions/sep1/` or `tests/property/regressions/sep38/`, then
pin its typed outcome in `tests/property/regressionCorpus.test.ts`. The corpus
suite asserts every pinned fixture forever, so a fixed parser bug cannot
silently regress. Every fixture must have a pinned expectation; the suite
fails on orphan files.

CI runs these suites on every pull request that touches `lib/stellar/**` or
`tests/property/**` (`.github/workflows/property-tests.yml`) with a fixed seed,
plus a daily scheduled sweep with a rotating seed and deeper iteration count.
All property tests are offline: they never call anchors or public networks.

## Database-backed integration tests

Tests that require PostgreSQL are gated behind explicit environment flags and
use isolated synthetic fixtures (randomized slugs, cleaned up in `finally`).
Every `*.database.integration.test.ts` suite is covered by one command:

```bash
DATABASE_URL="postgresql://stellarcore_test:password@localhost:5432/stellarcore_test" \
STELLARCORE_ENVIRONMENT=test \
npm run test:database
```

The command refuses any database that is not on a local host (`localhost`,
`127.0.0.1` or `::1`) or whose database name does not clearly include `test`.
It sets every required flag, runs all database suites except the live TLS pair
(`tests/integration/database/tlsLive.database.integration.test.ts`), and fails
when a test fails or when an expected database test is skipped. Set
`RATES_TEST_DATABASE_URL` too when using a separate disposable database URL;
otherwise the command reuses `DATABASE_URL`.

Run one database test file directly with `npx tsx --test` and the flags below:

- `RUN_DATABASE_INTEGRATION=1` enables the API/registry, environment-pairing,
  anchor-sync and advisory-lock database tests.
- `RUN_REPUTATION_DATABASE_INTEGRATION=1` enables the reputation engine and
  snapshot-coherence tests.
- `RUN_REPUTATION_API_DATABASE_INTEGRATION=1` enables the reputation API
  database test.
- `RUN_RATES_DATABASE_INTEGRATION=1` enables the rates evidence and concurrent
  rate-capture database tests.
- `RUN_LATEST_OBSERVATION_DATABASE_INTEGRATION=1` enables the latest-observation
  differential database test.
- `RUN_EVIDENCE_CONSTRAINT_DATABASE_INTEGRATION=1` enables the PostgreSQL
  evidence-constraint test.
- `RUN_INTEGRITY_DATABASE_INTEGRATION=1` enables the integrity-audit database
  tests.
- `RUN_DATABASE_TLS_INTEGRATION=1` (with `DATABASE_TLS_URL`) enables only the
  live TLS pair; it is intentionally not run by `npm run test:database`.

The separate `Database integration tests` workflow
(`.github/workflows/database-integration-tests.yml`) applies all committed
migrations to a temporary local PostgreSQL service, stamps it as `test`, and
runs `npm run test:database`. It uses no secrets and cannot reach production.
- `RUN_BACKUP_CHECK_DATABASE_INTEGRATION=1` enables the `backup:check` tests. They
  also need `pg_dump` and `pg_restore`, and `BACKUP_CHECK_SERVER_URL` naming a
  local throwaway server. CI runs them on every pull request
  (`.github/workflows/test-backup-check.yml`).

Database-backed tests additionally exercise the environment isolation guard
(#143): the runtime identity (e.g. `NODE_ENV=test` resolving to `test`) must
match the database's durable `database_environment` stamp before any evidence
access, and forbidden pairings fail closed. The environment-pairing test
restores the original stamp when it finishes so suites can share a database
and run in any order or twice in a row.

## Mocking network calls

Unit tests must inject a fetch implementation rather than call an anchor. The
SEP-38 tests are the reference pattern: pass a `fetcher` option, inspect the
requested URL, and return a deterministic `Response`.

```ts
const fetcher = (async (input: Parameters<typeof fetch>[0]) => {
  const url = new URL(String(input));
  assert.equal(url.pathname, "/sep38/info");
  return new Response(JSON.stringify({ assets: [] }), {
    headers: { "content-type": "application/json" },
  });
}) as typeof fetch;

const result = await getSep38Info("https://anchor.example/sep38", { fetcher });
```

Use explicit status codes, headers, and bodies to model timeout, malformed
JSON, and upstream errors. Do not weaken production validation just to make a
test pass. Live integrations belong in an explicitly configured integration
environment and must not run as part of the default unit suite.

## Commands

> Moved from the project README (#898) so the README stays short.
#### Running Sync Jobs Locally

```bash
# Bootstrap the reviewed anchor and corridor registry
npm run bootstrap:registry

# Manually verify reviewed live SEP-38 sources and append snapshots
npm run snapshot:rates

# Read the latest persisted rate per independent anchor without writing,
# for every reviewed corridor or just one
npm run verify:latest-rates
npm run verify:latest-rates -- --corridor usdc-us-brl-br

# Recompute current reputation rows in a development, test or ci database,
# for every reviewed anchor or just one
npm run verify:reputation
npm run verify:reputation -- --anchor zeam

# Fill a local development database with deterministic made-up evidence
npm run sample:data

# Print a human-readable summary of the checked-in registries
npm run registry:print
```

`sample:data` is for local development only. It refuses non-development
runtimes, non-development database stamps, remote database hosts, and databases
containing evidence not created by the command. The filled rates and reputation
records are made up and must never be used as evidence or for operational
decisions. Stamp the database before the first run:

```bash
STELLARCORE_STAMP_ENVIRONMENT=development STELLARCORE_ENVIRONMENT=development npm run stamp:environment
npm run sample:data
```

#### Running Tests

See [docs/testing-guide.md](testing-guide.md) for test suite organization, environment isolation, and runner conventions.

```bash
# Unit and integration tests
npm test

# Pure offline audit of reviewed registry relationships
npm run audit:config

# Public API compatibility contract gate
npm run audit:compatibility

# Read-only persisted evidence integrity audit
npm run audit:integrity

# Check that a pg_dump backup can be restored (local PostgreSQL server only;
# see docs/backup-and-restore.md)
BACKUP_CHECK_SERVER_URL=postgresql://... npm run backup:check -- <file>

# Inventory reviewed Prisma raw-SQL boundaries
npm run audit:sql

# Check Markdown links for missing files and headings
npm run audit:docs

# Update canonical API contract fixtures (intentional reviewed changes only)
npm run contract:update

# Human-readable inspection of the checked-in anchor/corridor registry
npm run registry:print

# Type check only
npx tsc --noEmit

# Opt-in live SEP-10 verification against the official Stellar test anchor
npm run verify:sep10

# Opt-in: latest-observation queries against a throwaway PostgreSQL database
RUN_LATEST_OBSERVATION_DATABASE_INTEGRATION=1 DATABASE_URL=postgresql://... \
  npm test -- tests/integration/rates/latestObservationsDifferential.database.integration.test.ts

# Opt-in: reproducible latest-observation benchmark (throwaway database only)
BENCHMARK_DATABASE_URL=postgresql://... npm run benchmark:latest-observations
```

`snapshot:rates` is an opt-in network-backed check; it discovers only reviewed
registry sources, verifies their advertised SEP-38 pair, and appends individual
rate snapshots. It is not run by tests, builds, postinstall, or dev startup.

`audit:config` performs a pure, deterministic check of the checked-in anchor,
corridor, membership, and reviewed rate-source relationships. It requires no
database, network, or environment secrets. Registry bootstrap and reviewed rate
snapshot preparation run the same preflight before operational work begins.
Passing this audit means only that repository-controlled configuration is
internally coherent; it does not establish current anchor reachability, SEP
advertisement, quote availability, fresh observations, or transfer support.
Live discovery, rate-engine validation, and persisted-association checks remain
independent defense-in-depth boundaries.

`audit:compatibility` verifies that StellarCore's public API serializers and error
envelopes conform to versioned compatibility contracts (`contracts/api/v1/`). It
detects accidental breaking changes such as field removals, renames, type or
nullability regressions, status-code changes, and ordering changes. Compatible
additive fields are reported separately. Intentional contract changes must use
`npm run contract:update` and the reviewed manifest workflow documented in
[`docs/api-compatibility.md`](api-compatibility.md).

`audit:docs` checks every repository Markdown file for relative links to missing
files and missing headings. It ignores code blocks, does not contact external
sites, and reports the file, line, and link for each problem. It requires no
database, network, or environment secrets.

`registry:print` is a read-only companion to `audit:config`. It prints the
checked-in anchors with their home domains, the corridors mapped to each anchor,
and which corridors have a reviewed live rate source. It requires no database,
network, or environment secrets and writes nothing. The registry does not store
SEP support — that is discovered from each anchor's `stellar.toml` during
`bootstrap:registry` — so the script says so rather than guessing.

`verify:latest-rates` is an opt-in local database read. It covers every corridor
in `constants/corridors.ts`, or one with `--corridor <slug>`. It selects the latest
snapshot per independent anchor, evaluates freshness at read time, computes the
exact median when enough sources exist, and verifies the snapshot count is
unchanged. It performs no SEP-38 request or database write.

Both commands refuse a name that is not in the reviewed list, before connecting
to the database.

`verify:reputation` covers every anchor in `constants/anchors.ts`, or one with
`--anchor <slug>`. It writes reputation records, so it runs only when the
database is stamped `development`, `test` or `ci` and the stamp matches
`STELLARCORE_ENVIRONMENT`; otherwise it writes nothing and says why. It uses one evaluation timestamp, performs no live network
request, upserts each anchor's single current `ReputationScore`, and prints only
safe structured evidence and results.

The latest-observation reads behind `GET /api/rates` and reputation evidence
take the newest snapshot per anchor (or per corridor) with a bounded lateral
lookup instead of walking each group's history. The database-backed test
compares them against the previous `DISTINCT ON` queries, kept verbatim in
`tests/support/legacyLatestObservationQueries.ts`, on empty groups, uneven
histories, tied timestamps, stale-only anchors and historically associated
anchors, then compares the complete public rate and reputation outputs at a
fixed evaluation time. It also asserts that rows visited do not grow with
history depth (a row count, never a wall-clock time). It is skipped unless
`RUN_LATEST_OBSERVATION_DATABASE_INTEGRATION=1`, and it creates and removes its
own uniquely named rows, so run it only against a database you can afford to
write to.

`benchmark:latest-observations` seeds deterministic synthetic snapshots and
records `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for both forms of each query
across a history-depth sweep and a group-count sweep. It reads
`BENCHMARK_DATABASE_URL`, never `DATABASE_URL`, refuses a database that holds
any anchor or corridor it did not create, and deletes only its own rows. Set
`BENCHMARK_COLD_RESTART_COMMAND` (for example `podman restart my-postgres`) to
add a cold-`shared_buffers` measurement. Flags: `--scenario <name>`,
`--runs <n>`, `--out <file>`, `--plans-dir <dir>`. Results, method and caveats
are in [docs/benchmarks/latest-observations.md](benchmarks/latest-observations.md).
It is not run by `npm test`, builds, or `postinstall`, and must never be pointed
at production.

`verify:sep10` generates an unfunded ephemeral authentication key in memory,
prints safe verification metadata only, and never prints or persists the secret
seed, challenge XDR, JWT, or Authorization header. It is not run by `npm test`,
the production build, or `postinstall`.

SEP-10 contract notes: the signer callback must return the challenge it was
given with signatures added; StellarCore compares the SDK transaction hash of
the returned body with the original challenge before any token POST. When a
client domain was requested, the returned token's `client_domain` claim must be
present, well formed, and equal to it; otherwise no such claim is required.
Token claims are decoded, not cryptographically verified: decoding is not JWT
signature verification, and the SEP-10 signing key is not assumed to be the JWT
verification key.
