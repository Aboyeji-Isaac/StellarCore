# Changelog

All notable changes to StellarCore are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Entries start under `Unreleased` and move into a dated release when that release
ships. See [CONTRIBUTING.md](CONTRIBUTING.md#changelog) for how to add an entry
with your pull request.

## [Unreleased]

### Added

- Pages that read the database allowed 120 requests a minute from one address, then showed a plain "Too many requests" page with status 429 and `Retry-After` (#891).
- Rate history responses return at most 1,000 real stored snapshots, chosen at even time intervals and always including the first and last, so frequent capture keeps them under the 512 KB fallback limit. New additive `snapshotCount`, `thinned` and `maxPoints` fields report the full count, and the corridor chart says when it shows a selection (#889).
- Corridor pages compare every reviewed anchor side by side, listed alphabetically with no ranking: indicative rate with its unit, freshness and capture time, last recorded sync status and advertised SEPs. Anchors without a rate show "No evidence", and rates show "Unavailable" when they fail to load (#774).
- URL `corridor` and `days` query-state persistence, browser history (`pushState`/`popstate`), parameter validation, and sequenced request cancellation on `/insights/rate-history-coverage` and `/insights/rate-source-coverage` (#868).
- Shared `ProductFooter` across all public pages with dynamic server-rendered UTC year, read-only disclaimer, dashboard and API reference links, and accessible external GitHub link (#865).
- Reviewed corridor selector on the dashboard rate panel synced with `?corridor=` URL state, browser history (`pushState`/`popstate`), corridor detail links, and safe unknown/empty corridor handling without reloading sibling panels (#867).
- Store anchor and corridor comparison choices in the page address, with validation, history support, and a copy-link control (#802).
- Read-only Atom feed of a corridor's recorded rate observations at `/corridors/<slug>/feed.xml`, linked from the corridor page, rate limited, and marked when served from a saved older copy (#792).
- Anchor pages show the service addresses, listed assets with issuers, and network each anchor publishes in its `stellar.toml`, saved from the last successful sync with an additive migration and one optional `publishedDetails` field on the anchor detail response (#791).
- Read-only rate evidence page at `/insights/rate-evidence` listing recorded rates for a chosen corridor and 7/30/90-day window with their capture-time source type, request version, stored time and configuration fingerprint; older rates without recorded details are labelled as such and never filled in from current settings (#819).
- Sitemap, robots file, and sharing metadata for search engines and shared links, with preview deployments asking not to be indexed (#797).
- PostgreSQL-side timeouts for public reads, five-minute verified fallback snapshots for anchor/corridor directories, empty rate/history snapshots, and consistent temporary-unavailability responses across all public GET routes (#831, #832, #833, #834).
- Production migration and registry workflows now pass the runtime configuration their scripts require, with a regression test and a recovery guide for Prisma Postgres.
- `npm run backup:check` restores a database backup into a temporary local PostgreSQL database and reports whether it works, its SHA-256, row counts, and missing migrations (#794).
- Pull-request malware detection for payloads hidden in configuration files, long whitespace runs, and newer PolinRider markers.
- End-to-end evidence provenance walkthrough documenting the journey from reviewed registry configuration to dashboard-rendered rate observation (#597).
- Public API rate limiting, current API reference, reputation methodology documentation, and reputation property tests (#22, #24, #25, #26).
- Anchor detail UI, median property tests, transfer-outcome webhook schema RFC, and SEP-38 USDC→BRL source research (#5, #7, #18, #21).
- Public API reference and reputation methodology docs, verified public-route rate limiting, and reputation property coverage recovered from PR #83 (#22, #24, #25, #26).
- Anchor detail UI, median-engine property coverage, transfer-outcome webhook schema RFC, and SEP-38 source research from PR #84 (#5, #7, #18, #21).
- Isolated dependency-install reproducibility verification with bounded drift reports and toolchain capture (#237).
- Bounded zero-downtime cron secret rotation with deterministic previous-secret revocation (#184).
- Read-only registry-to-database reconciliation with deterministic drift reports and non-destructive repair plans (#185).
- Verified TLS enforcement for production PostgreSQL connections, including provider CA support and fail-closed startup policy (#181).
- Shared bounded public API error envelopes, status mapping, serialization, and internal reporter seams across current public routes (#177).
- Request-scoped nonce Content Security Policy and hardened browser response headers for App Router pages (#172).
- Integrity-verifiable, bounded evidence export packages with streamed NDJSON members and offline verification (#202).
- Root EditorConfig defaults for consistent cross-editor whitespace, line endings, and indentation (#257).
- Durable three-strike suppression for deterministic scheduled source failures, reviewed reactivation tooling, and aggregate exclusion of suppressed sources (#234).
- Deterministic scheduled evidence-pipeline fault-injection coverage with documented recovery/failure matrix (#171).
- Deployment-bound, secret-safe runtime configuration fingerprints with startup drift enforcement and release provenance binding (#214).
- Repository-wide raw SQL boundary auditing with reviewed allowlists, CI enforcement, and adversarial parameterization tests (#217).
- Canonical IDNA hostname identity for anchor registry, SEP-1, and outbound DNS trust decisions (#233).
- Read-only bounded integrity auditing for persisted evidence relationships and semantic invariants (#190).
- Versioned public API compatibility fixtures and CI breaking-change gates for anchors, corridors, rates, and reputation (#208).
- Typed startup runtime configuration validation with environment-specific requirements and secret-safe diagnostics (#175).
- GitHub issue template for proposing a new corridor to the StellarCore registry (#4).
- Exact asset identity enforcement and exact decimal arithmetic validation for normalized SEP-38 rate observations (#164).
- Hardened PostgreSQL pool management with bounded connection acquisition, TCP keepalive, connection lifetime recycling, and failover-aware stale-connection handling (#209).
- Database deadline and transaction-safety helpers for failover windows, including explicit ambiguous-commit reporting (#209).
- Isolated PostgreSQL wire-level failover tests covering outage, recovery, interrupted transactions, deadlines, and pool storm bounds (#209).
- Operational failover behavior and tuning guidance in `docs/database-failover.md` (#209).
- Two-day evidence on whether Zeam's USDC→BRL SEP-38 responses are usable: `/price` returns one fixed placeholder body that fails the arithmetic check, so with #825 letting discovery pass, the source is suppressed after three runs (#773).

### Changed

- `verify:latest-rates` and `verify:reputation` covered every reviewed corridor and anchor, or one with `--corridor` or `--anchor`. `verify:latest-rates` printed a `results` list, and `verify:reputation` refused databases not stamped `development`, `test` or `ci` (#896).
- Dashboard, corridor page and chart details showed rates and medians with 6 significant digits, marked `≈` when shortened, with the exact stored value in a tooltip and for screen readers. Stored values, API responses and exports kept every digit (#894).
- Public API routes now refuse unknown query parameters with `400 invalid_query` on every route instead of silently ignoring them; repeated documented parameters keep their existing specific errors (#835).

### Fixed

- `npm run export:evidence` and `npm run verify:export` started again instead of crashing on top-level `await`, and `export:evidence` read `DATABASE_URL` from `.env` like the other scripts (#890).
- Returned HTTP 5xx server error status via route error boundaries when primary anchor or corridor detail records fail to load, while keeping 404 responses for unknown slugs, 200 responses for secondary panel failures, and accessible retry/dashboard navigation (#866).
- Anchor sync marks an anchor as failed when its domain cannot be found, instead of reporting a policy block and keeping the old status (#824).
- A `stellar.toml` with an empty or invalid optional field, an `http://` organization website, or a currency given by `code_template` or a linked file is no longer rejected; the valid parts are kept and a bounded list of what was ignored is returned (#825).
- A rate source is suppressed only after three failures in a row: a successful capture now resets its failure count (#822).
- Added the missing `/insights/reverse-corridor-lookup` page, which links a selected reviewed corridor to a separate reviewed corridor only when its assets and countries are exactly opposite (#766).
- Added the missing `/insights/anchor-sync-status-groups` page, which groups anchors by the `status` field the public anchors API returns instead of a non-existent `syncStatus`, and shows any other value as unexpected (#765).
- Showed the unit with every rate and median on the dashboard, corridor page and history chart, for example "0.18 USDC per 1 BRL", documented the direction, and corrected the sample rates in the API contract fixtures (#772).
- Showed the recorded source amount, destination amount, and destination-currency fee alongside each rate on corridor pages, with a note when rates were recorded for different source amounts (#848).
- Kept anchor, corridor, rate, history, and reputation views useful during brief database outages without presenting retained data as a fresh read; documented the timeout and `503` retry contract (#831, #832, #833, #834).
- `npm run dev` serves pages again; startup validation no longer pulls Node.js-only modules into the Edge bundle.
- Anchor detail pages now say when their reputation evidence is a saved older copy, with its times, instead of showing it like a new read (#793).
- Made the reputation metric availability page load the public reputation list and report stale, empty and failed reads separately (#768).
- Showed anchors in the settlement percentile inspector, which previously always reported no data.
- Reported a failed corridor read on the membership-count page as unavailable instead of an empty directory.
- A rate source that cannot be prepared no longer stops the other sources from being captured; the run result names it with a safe failure code (#823).
- Displayed evidence times in UTC across all pages, which also removed a browser rendering error outside the UTC time zone.
- Prevented stale pooled PostgreSQL connections from being reused indefinitely after transient primary termination or endpoint rotation (#209).

## [Prior work] — 2026-09-25

Summary of development before this changelog was introduced. Only highlights
are listed; see the full commit history for details.

### Added

- SEP-10 authentication boundary and opt-in integration harness.
- SEP-38 quote client and rate engine with live rate sources, a latest-rate
  read model, and a public rates API.
- Public anchors and corridors APIs with reviewed, offline-auditable
  anchor/corridor registries.
- Reputation engine and public reputation API.
- Scheduled refresh for keeping rates and evidence current.
- Public dashboard and landing page, including rate-source, anchor-capability,
  and evidence-legend transparency.
- Production deployment on Vercel with a manual production-migration workflow
  and a manual production registry bootstrap workflow.

### Changed

- Aligned rate identity with persisted evidence.
- Aligned documentation with production and added the contribution workflow.

[Unreleased]: https://github.com/Aboyeji-Isaac/StellarCore/commits/main/
[Prior work]: https://github.com/Aboyeji-Isaac/StellarCore/tree/main
