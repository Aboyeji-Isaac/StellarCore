
# Anchor Health Policy

## Purpose

Anchor health describes the latest persisted evidence from Stellar TOML
discovery and synchronization.

It is not a guarantee that an anchor is currently operational, that its
services are reachable from every network, or that a transfer will succeed.

The health state machine uses consecutive observations and recovery
hysteresis to avoid changing an anchor's published status after a single
temporary failure.

## Health states

| State | Meaning |
|---|---|
| `UNKNOWN` | There is not enough successful or failed discovery evidence to establish a health state. |
| `LIVE` | The anchor has successfully completed discovery and has no unresolved failure threshold. |
| `DEGRADED` | There is evidence of a problem, but the configured threshold for `DOWN` has not been reached. |
| `DOWN` | The configured failure threshold has been reached. |

`UNKNOWN` is not equivalent to `DOWN`. It means that the system does not yet
have sufficient evidence to publish a stronger conclusion.

## Failure classification

Discovery failures are classified into three groups.

### Transient

Transient failures can recover without an anchor changing its configuration.

Examples include:

- Network failures.
- Timeouts.
- Server-side HTTP failures.
- Responses that exceed the configured response-size limit.

Transient failures follow the transient thresholds.

### Deterministic

Deterministic failures indicate a configuration or protocol problem that
is unlikely to recover simply by retrying.

Examples include:

- Invalid home domain.
- Invalid TOML.
- Invalid response data.
- Missing required discovery data.
- Client-side HTTP failures.

Deterministic failures use a shorter path to `DOWN`.

### Unknown

An unclassified error is recorded as `UNKNOWN`.

Unknown failures must not escalate faster than classified transient failures.
An unexpected application error must not automatically be interpreted as
proof that the anchor itself is unavailable.

## Transition thresholds

The following values are the policy defaults defined in
`constants/anchorHealth.ts`.

| Evidence | Threshold |
|---|---:|
| Consecutive transient failures before a previously `LIVE` anchor becomes `DEGRADED` | 2 |
| Consecutive transient failures before a previously `LIVE` anchor becomes `DOWN` | 3 |
| Consecutive deterministic failures before a previously `LIVE` anchor becomes `DOWN` | 2 |
| Consecutive successful discoveries required to recover from `DOWN` or `DEGRADED` to `LIVE` | 2 |
| Sustained transient evidence window | 48 hours |

These values are policy constants. Do not duplicate or independently
redefine them in synchronization code.

## Failure transitions

### Previously LIVE

A single transient or unknown failure does not change `LIVE`.

- The first transient failure leaves the anchor `LIVE`.
- The second consecutive transient failure changes it to `DEGRADED`.
- The third consecutive transient failure changes it to `DOWN`.
- A deterministic failure changes it to `DEGRADED`.
- A second consecutive deterministic failure changes it to `DOWN`.

A later transient failure may also cause degradation when the recorded
failure evidence spans the configured 48-hour sustained window.

### Previously UNKNOWN

An anchor with no established health history must not become `DEGRADED`
based on failures alone.

- Fewer than three consecutive transient or unknown failures leave it
  `UNKNOWN`.
- Three consecutive failures change it to `DOWN`.
- A first successful discovery changes it directly to `LIVE`.

### Previously DEGRADED

Further transient failures change the anchor to `DOWN` after the configured
transient failure threshold.

A deterministic failure confirms the degraded state and changes it to
`DOWN`.

### Previously DOWN

Further failures do not deepen the `DOWN` state.

Only successful discovery evidence can begin recovery.

## Recovery transitions

Recovery requires repeated successful discovery.

- The first successful discovery after `DOWN` or `DEGRADED` changes the
  published state to `DEGRADED`.
- The second consecutive successful discovery changes the state to `LIVE`.
- A failure during recovery resets the consecutive-success counter.

This prevents a single successful request from immediately declaring an
anchor healthy after an established outage.

## Persistence requirements

The synchronization implementation must persist the state-machine counters
and timestamps needed to make transitions deterministic across application
restarts.

The persisted evidence should include:

- Current published status.
- Consecutive failure count.
- Consecutive success count.
- Last failure class.
- Last failure code.
- Last observed timestamp.
- Last successful discovery timestamp.
- Last failure timestamp.
- Last status transition timestamp.

A synchronization run must not replace valid anchor metadata with incomplete
or failed discovery data.

A stale synchronization result must not overwrite a newer committed result.

## Operational safeguards

### Scheduled refresh overlap

Only one scheduled refresh cycle should run at a time.

A second invocation that cannot acquire the refresh advisory lock should
exit without starting another refresh cycle.

The lock must be released in a `finally` block so an error in the refresh
does not leave the lock held by the application.

### Rate-source circuit breaker

A circuit breaker must prevent a repeatedly failing rate source from being
queried on every refresh cycle.

Its state must be persisted so it survives process restarts.

The breaker must be evaluated before a source is selected for a rate
observation. A skipped source must never be recorded as a successful rate
observation or included in a published median.

The cooldown must be meaningful relative to the scheduled refresh cadence.
A short in-memory cooldown that expires before the next daily refresh does
not provide an effective safeguard.

## Important distinctions

- Anchor health is not the same as rate-source availability.
- A failed application operation is not automatically an anchor failure.
- A skipped circuit-breaker source is not a failed rate observation.
- A missing observation is not a zero rate.
- A published `DOWN` status must be based on the configured evidence
  thresholds, not on a single transient timeout.

## Testing expectations

Tests should cover:

- One transient failure against a previously `LIVE` anchor.
- The transition from `LIVE` to `DEGRADED`.
- The transition from `DEGRADED` to `DOWN`.
- Deterministic failure escalation.
- Unknown failures.
- Recovery after one success.
- Recovery after repeated successes.
- Failure during recovery.
- Sustained transient evidence.
- Persistence of counters and timestamps.
- Rejection of stale synchronization writes.
- Advisory lock contention and release after errors.
- Circuit-breaker persistence and source exclusion.

Changes to thresholds must update the constants, tests, and this document
together.
