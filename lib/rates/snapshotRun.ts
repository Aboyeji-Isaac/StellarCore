import { REVIEWED_LIVE_RATE_SOURCES } from "@/constants/liveRateSources";
import { assertCurrentStellarCoreConfiguration } from "@/lib/config/currentStellarCoreConfiguration";
import {
  buildReviewedLiveRateCandidates,
  fetchReviewedIndicativeRate,
  formatLiveRateRunSummary,
} from "@/lib/rates/liveRateSource";
import { runRateEngine } from "@/lib/rates/rateEngine";
import { createTimeBudget, type TimeBudget } from "@/lib/scheduled/timeBudget";
import { discoverAnchor } from "@/lib/stellar/sep1";
import { getSep38Prices } from "@/lib/stellar/sep38";
import { PRISMA_RATE_SNAPSHOT_REPOSITORY } from "@/lib/rates/snapshot";
import { PRISMA_SUPPRESSION_REPOSITORY } from "@/lib/scheduled/suppressionRepository";
import type {
  PreparedLiveRateCandidate,
  PreparedLiveRateSources,
  RatePreparationFailure,
  ReviewedLiveRateSource,
  SafeLiveRateRunSummary,
} from "@/types/liveRateSource";
import type { RateEngineSkippedSource } from "@/types/rates";
import type { ScheduledSourceIdentity } from "@/types/suppression";

export type SnapshotReviewedLiveRatesDependencies = Readonly<{
  assertConfiguration: () => void;
  buildCandidates: (
    sources?: readonly ReviewedLiveRateSource[],
    budget?: TimeBudget,
  ) => Promise<PreparedLiveRateSources>;
  listSuppressed?: () => Promise<readonly ScheduledSourceIdentity[]>;
  executeCandidates: (
    candidates: readonly PreparedLiveRateCandidate[],
    budget?: TimeBudget,
  ) => Promise<SafeLiveRateRunSummary>;
  /** One budget shared by preparation and quoting (#904). */
  createBudget?: () => TimeBudget;
}>;

/**
 * Runs the reviewed production rate-source boundary once. This is intentionally
 * shared by the CLI and the authenticated scheduler so they cannot drift.
 */
export async function snapshotReviewedLiveRates(
  dependencies: SnapshotReviewedLiveRatesDependencies = DEFAULT_DEPENDENCIES,
): Promise<SafeLiveRateRunSummary> {
  dependencies.assertConfiguration();

  const suppressed = await (
    dependencies.listSuppressed ??
    (async () => Object.freeze([] as ScheduledSourceIdentity[]))
  )();
  const suppressedKeys = new Set(
    suppressed.map(({ anchorSlug, corridorSlug }) =>
      `${anchorSlug}\0${corridorSlug}`),
  );
  const eligibleSources = REVIEWED_LIVE_RATE_SOURCES.filter(
    ({ anchorSlug, corridorSlug }) =>
      !suppressedKeys.has(`${anchorSlug}\0${corridorSlug}`),
  );

  const budget = (dependencies.createBudget ?? createTimeBudget)();
  const prepared = await dependencies.buildCandidates(eligibleSources, budget);
  const summary = withPreparationSkips(
    withPreparationFailures(
      await dependencies.executeCandidates(prepared.candidates, budget),
      prepared.failures,
    ),
    prepared.skippedSources ?? [],
  );
  if (suppressed.length === 0) return summary;

  return Object.freeze({
    ...summary,
    totalCandidates: summary.totalCandidates + suppressed.length,
    suppressed: suppressed.length,
  });
}

/** Counts each source that could not be prepared as attempted and failed. */
function withPreparationFailures(
  summary: SafeLiveRateRunSummary,
  failures: readonly RatePreparationFailure[],
): SafeLiveRateRunSummary {
  if (failures.length === 0) return summary;

  return Object.freeze({
    ...summary,
    totalCandidates: summary.totalCandidates + failures.length,
    totalAttempted: summary.totalAttempted + failures.length,
    failed: summary.failed + failures.length,
    failures: Object.freeze([...failures, ...summary.failures]),
  });
}

/** Counts each source skipped for time before preparation as skipped, not failed. */
function withPreparationSkips(
  summary: SafeLiveRateRunSummary,
  skipped: readonly RateEngineSkippedSource[],
): SafeLiveRateRunSummary {
  if (skipped.length === 0) return summary;

  return Object.freeze({
    ...summary,
    totalCandidates: summary.totalCandidates + skipped.length,
    skipped: summary.skipped + skipped.length,
    skippedSources: Object.freeze([...skipped, ...summary.skippedSources]),
  });
}

const DEFAULT_DEPENDENCIES = Object.freeze({
  assertConfiguration: assertCurrentStellarCoreConfiguration,
  buildCandidates: (sources, budget) => buildReviewedLiveRateCandidates(sources, {
    discover: discoverAnchor,
    prices: getSep38Prices,
    canStartSource: budget?.canStartSource,
  }),
  listSuppressed: PRISMA_SUPPRESSION_REPOSITORY.listSuppressed,
  executeCandidates: async (candidates, budget) => formatLiveRateRunSummary(
    await runRateEngine(candidates, {
      quote: fetchReviewedIndicativeRate,
      repository: PRISMA_RATE_SNAPSHOT_REPOSITORY,
      canStartSource: budget?.canStartSource,
    }),
  ),
}) satisfies SnapshotReviewedLiveRatesDependencies;
