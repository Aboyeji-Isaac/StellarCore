import { getRateFreshness } from "@/lib/rates/freshness";
import { computeFreshMedian } from "@/lib/rates/median";
import { PRISMA_LATEST_RATE_REPOSITORY } from "@/lib/rates/latestRateRepository";
import { isTransientDatabaseFailure } from "@/lib/databaseErrors";
import { PRISMA_SUPPRESSION_REPOSITORY } from "@/lib/scheduled/suppressionRepository";
import type { ScheduledSourceIdentity } from "@/types/suppression";
import type {
  LatestCorridorRateReadResult,
  LatestRateRepository,
  LatestRateRepositoryObservation,
  LatestRateSourceObservation,
} from "@/types/latestRates";
import type { LatestRateRepositoryDependencies } from "@/lib/rates/latestRateRepository";
import { parseStrictCaptureTimestamp } from "@/lib/rates/captureOffsets";

export type LatestRateReadModelDependencies = Readonly<{
  repository?: LatestRateRepository;
  repositoryDependencies?: LatestRateRepositoryDependencies;
}>;

export async function readLatestCorridorRate(
  corridorSlug: string,
  options: Readonly<{
    repository?: LatestRateRepository;
    evaluatedAt?: Date;
    listSuppressed?: () => Promise<readonly ScheduledSourceIdentity[]>;
  }> = {},
): Promise<LatestCorridorRateReadResult> {
  const evaluatedAt = options.evaluatedAt ?? new Date();
  if (!Number.isFinite(evaluatedAt.getTime())) {
    return failure(corridorSlug, "INVALID_EVALUATION_TIME");
  }

  try {
    const repository = options.repository ?? PRISMA_LATEST_RATE_REPOSITORY;
    const corridor = await repository.findCorridorBySlug(corridorSlug);
    if (!corridor) return failure(corridorSlug, "CORRIDOR_NOT_FOUND");

    const suppressed = await (
      options.listSuppressed ??
      (options.repository
        ? async () => Object.freeze([] as ScheduledSourceIdentity[])
        : PRISMA_SUPPRESSION_REPOSITORY.listSuppressed)
    )();
    const suppressedKeys = new Set(
      suppressed.map(({ anchorSlug, corridorSlug }) =>
        `${anchorSlug}\0${corridorSlug}`),
    );

    const latest = selectLatestPerAnchor(
      await repository.findLatestObservations(corridor.id),
    ).filter(
      ({ anchorSlug }) =>
        !suppressedKeys.has(`${anchorSlug}\0${corridor.slug}`),
    );
    const median = computeFreshMedian(latest.map((observation) => ({
      anchorSlug: observation.anchorSlug,
      corridorSlug: corridor.slug,
      rate: observation.rate,
      capturedAt: observation.capturedAt,
    })), evaluatedAt);

    const observations = Object.freeze(latest.map((observation, index) => {
      const medianSource = median.sources[index]!;
      const freshness = getRateFreshness(observation.capturedAt, evaluatedAt);
      return Object.freeze({
        snapshotId: observation.id,
        anchorSlug: observation.anchorSlug,
        anchorName: observation.anchorName,
        rate: observation.rate,
        sourceAmount: observation.sourceAmount,
        destinationAmount: observation.destinationAmount,
        fee: observation.fee,
        capturedAt: formatTimestamp(observation.capturedAt),
        freshnessState: freshness.state,
        ageMs: freshness.ageMs,
        included: medianSource.included,
        ...(medianSource.exclusionReason
          ? { exclusionReason: medianSource.exclusionReason }
          : {}),
      }) satisfies LatestRateSourceObservation;
    }));

    return Object.freeze({
      ok: true,
      corridor: Object.freeze({
        slug: corridor.slug,
        assetCodeFrom: corridor.assetCodeFrom,
        countryFrom: corridor.countryFrom,
        assetCodeTo: corridor.assetCodeTo,
        countryTo: corridor.countryTo,
      }),
      evaluatedAt: evaluatedAt.toISOString(),
      state: median.state,
      median: median.median,
      totalIndependentSources: observations.length,
      freshSourceCount: median.freshSourceCount,
      observations,
      exclusions: Object.freeze(observations.filter(({ included }) => !included)),
    });
  } catch (error) {
    return failure(corridorSlug, isTransientDatabaseFailure(error) ? "DATABASE_UNAVAILABLE" : "READ_FAILURE");
  }
}

/**
 * Chooses one observation per anchor before freshness is evaluated. Newer
 * capturedAt wins; identical (or mutually invalid) timestamps use the
 * lexicographically greater persisted snapshot id as a stable tie-breaker.
 */
export function selectLatestPerAnchor(
  history: readonly LatestRateRepositoryObservation[],
): readonly LatestRateRepositoryObservation[] {
  const latest = new Map<string, LatestRateRepositoryObservation>();
  for (const observation of history) {
    const current = latest.get(observation.anchorSlug);
    if (!current || compareObservationOrder(observation, current) > 0) {
      latest.set(observation.anchorSlug, observation);
    }
  }
  return Object.freeze([...latest.values()].sort((left, right) =>
    left.anchorSlug.localeCompare(right.anchorSlug)));
}

function compareObservationOrder(
  left: LatestRateRepositoryObservation,
  right: LatestRateRepositoryObservation,
): number {
  const leftTime = timestampValue(left.capturedAt);
  const rightTime = timestampValue(right.capturedAt);
  if (leftTime !== rightTime) return leftTime > rightTime ? 1 : -1;
  return left.id === right.id ? 0 : left.id > right.id ? 1 : -1;
}

function timestampValue(value: Date | string): number {
  const milliseconds = value instanceof Date
    ? value.getTime()
    : parseStrictCaptureTimestamp(value)?.getTime() ?? Number.NaN;
  return Number.isFinite(milliseconds) ? milliseconds : Number.NEGATIVE_INFINITY;
}

function formatTimestamp(value: Date | string): string {
  const milliseconds = value instanceof Date
    ? value.getTime()
    : parseStrictCaptureTimestamp(value)?.getTime() ?? Number.NaN;
  return Number.isFinite(milliseconds)
    ? new Date(milliseconds).toISOString()
    : "invalid";
}

function failure(
  corridorSlug: string,
  code: "CORRIDOR_NOT_FOUND" | "INVALID_EVALUATION_TIME" | "READ_FAILURE" | "DATABASE_UNAVAILABLE",
): LatestCorridorRateReadResult {
  return Object.freeze({ ok: false, corridorSlug, code });
}
