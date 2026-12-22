import { snapshotReviewedLiveRates } from "@/lib/rates/snapshotRun";
import {
  evaluatePersistedAnchorReputations,
  type ReputationEvaluationRunSummary,
} from "@/lib/reputation/run";
import { classifyPermanentScheduledFailure } from "@/lib/scheduled/suppression";
import { TIME_BUDGET_EXHAUSTED } from "@/lib/scheduled/timeBudget";
import {
  PRISMA_SUPPRESSION_REPOSITORY,
  type SuppressionRepository,
} from "@/lib/scheduled/suppressionRepository";
import type { SafeLiveRateRunSummary } from "@/types/liveRateSource";
import type { ScheduledRateFailure, ScheduledRefreshResult } from "@/types/scheduled";
import { randomUUID } from "node:crypto";

export type ScheduledRefreshDependencies = Readonly<{
  snapshotRates: () => Promise<SafeLiveRateRunSummary>;
  evaluateReputation: (options: Readonly<{ evaluatedAt: Date }>) => Promise<ReputationEvaluationRunSummary>;
  suppressions?: SuppressionRepository;
  now: () => Date;
  runId?: string;
  attempt?: number;
}>;

/**
 * Executes one scheduler cycle. Rate ingestion intentionally precedes reputation
 * evaluation so the evaluation can use observations written in the same run.
 * A source that cannot be prepared is reported on its own, and a failure of the
 * whole rate run is isolated from reputation evaluation. A fatal reputation-run
 * failure reaches the HTTP boundary as a safe 500 response.
 */
export async function runScheduledRefresh(
  dependencies: ScheduledRefreshDependencies = DEFAULT_DEPENDENCIES,
): Promise<ScheduledRefreshResult> {
  const startedAt = dependencies.now();
  const runId = dependencies.runId ?? randomUUID();
  const attempt = dependencies.attempt ?? 1;
  let rates: ScheduledRefreshResult["rates"];
  let failureTrackingFailed = false;

  try {
    const summary = await dependencies.snapshotRates();
    const suppressions = dependencies.suppressions ?? PRISMA_SUPPRESSION_REPOSITORY;
    rates = toScheduledRates(summary);

    try {
      await recordPermanentFailures(summary, suppressions, startedAt);
    } catch {
      failureTrackingFailed = true;
      rates = withFailureTrackingFailure(rates);
    }

    await clearFailureCountsAfterSuccess(summary, suppressions);
  } catch {
    rates = preparationFailure();
  }

  // Obtain evaluation timestamp after rate capture completes so newly captured
  // observations (timestamped during capture) are not rejected as future.
  const evaluatedAt = dependencies.now();
  const reputation = await dependencies.evaluateReputation({ evaluatedAt });
  const completedAt = dependencies.now();

  return Object.freeze({
    ok: !failureTrackingFailed && rates.failed === 0 && reputation.failed === 0,
    runId,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    attempt,
    rates,
    reputation: Object.freeze({
      attempted: reputation.attempted,
      succeeded: reputation.succeeded,
      failed: reputation.failed,
      failures: Object.freeze(reputation.failures.map((failure) => Object.freeze({
        anchorSlug: failure.anchorSlug,
        code: failure.code,
      }))),
    }),
  });
}

const DEFAULT_DEPENDENCIES = Object.freeze({
  snapshotRates: snapshotReviewedLiveRates,
  evaluateReputation: evaluatePersistedAnchorReputations,
  now: () => new Date(),
}) satisfies ScheduledRefreshDependencies;

function toScheduledRates(summary: SafeLiveRateRunSummary): ScheduledRefreshResult["rates"] {
  const skippedForTime = summary.skippedSources
    .filter((source) => source.reason === TIME_BUDGET_EXHAUSTED)
    .map((source) => Object.freeze({
      anchorSlug: source.anchorSlug,
      corridorSlug: source.corridorSlug,
      code: TIME_BUDGET_EXHAUSTED,
    }));
  return Object.freeze({
    attempted: summary.totalAttempted,
    succeeded: summary.succeeded,
    failed: summary.failed,
    skipped: summary.skipped,
    ...(summary.suppressed && summary.suppressed > 0
      ? { suppressed: summary.suppressed }
      : {}),
    failures: Object.freeze(summary.failures.map((failure) => Object.freeze({ ...failure }))),
    ...(skippedForTime.length > 0 ? { skippedForTime: Object.freeze(skippedForTime) } : {}),
  });
}

async function recordPermanentFailures(
  summary: SafeLiveRateRunSummary,
  repository: SuppressionRepository,
  observedAt: Date,
): Promise<void> {
  for (const failure of summary.failures) {
    const reason = classifyPermanentScheduledFailure(failure);
    if (!reason) continue;

    await repository.recordDeterministicFailure({
      anchorSlug: failure.anchorSlug,
      corridorSlug: failure.corridorSlug,
      reason,
      failureCode: failure.code,
      failurePhase: failure.phase,
      observedAt,
    });
  }
}

/**
 * A source that captured a rate is no longer failing, so its consecutive-failure
 * count starts again from zero. Only persisted captures count: a timeout or
 * network error produces no capture and therefore neither adds to nor clears the
 * count. Saving the reset is best effort; if it fails the captured rates are
 * still reported and the next success tries again.
 */
async function clearFailureCountsAfterSuccess(
  summary: SafeLiveRateRunSummary,
  repository: SuppressionRepository,
): Promise<void> {
  const seen = new Set<string>();

  for (const snapshot of summary.snapshots) {
    const key = `${snapshot.anchorSlug}\0${snapshot.corridorSlug}`;
    if (seen.has(key)) continue;
    seen.add(key);

    try {
      await repository.recordSuccess({
        anchorSlug: snapshot.anchorSlug,
        corridorSlug: snapshot.corridorSlug,
      });
    } catch {
      // Intentionally silent: the error may carry database details, and the
      // reset is retried on the source's next successful capture.
    }
  }
}

function withFailureTrackingFailure(
  rates: ScheduledRefreshResult["rates"],
): ScheduledRefreshResult["rates"] {
  const failure: ScheduledRateFailure = Object.freeze({
    phase: "FAILURE_TRACKING",
    code: "FAILURE_TRACKING_FAILURE",
  });
  return Object.freeze({
    ...rates,
    failures: Object.freeze([...rates.failures, failure]),
  });
}

function preparationFailure(): ScheduledRefreshResult["rates"] {
  const failure: ScheduledRateFailure = Object.freeze({
    phase: "PREPARATION",
    code: "LIVE_RATE_PREPARATION_FAILURE",
  });
  return Object.freeze({
    attempted: 0,
    succeeded: 0,
    failed: 1,
    skipped: 0,
    failures: Object.freeze([failure]),
  });
}
