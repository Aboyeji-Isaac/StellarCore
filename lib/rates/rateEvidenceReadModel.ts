import { PRISMA_RATE_EVIDENCE_REPOSITORY } from "@/lib/rates/rateEvidenceRepository";
import type {
  RateEvidenceConfigurationChange,
  RateEvidencePreviousRateCutoff,
  RateEvidenceRepository,
  RateEvidenceRepositoryRate,
  RateEvidenceResult,
  RateEvidenceRow,
  RateEvidenceSourceDetails,
  RateEvidenceWindowDays,
} from "@/types/rateEvidence";

/**
 * Server-side read model for the read-only rate evidence page (#819).
 *
 * Query count is fixed however many rates are shown: one bounded query for
 * the rates in the window, plus one bounded query for the previous rate of
 * each anchor whose oldest displayed rate needs a comparison partner that
 * may sit outside the window (or beyond the row limit). Comparisons between
 * displayed rows are computed in memory. The corridor directory read that
 * feeds the page's corridor picker is the existing shared read.
 *
 * Rows are DTOs built field by field from an explicit allowlist, so internal
 * record fields cannot leak to the browser even if the repository record
 * grows new fields. Older rates without recorded source details report
 * `sourceDetails: null`; nothing is filled in from the current configuration.
 */

export const RATE_EVIDENCE_WINDOWS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
] as const satisfies readonly Readonly<{
  days: RateEvidenceWindowDays;
  label: string;
}>[];

export const DEFAULT_RATE_EVIDENCE_WINDOW_DAYS: RateEvidenceWindowDays = 30;

/** Maximum number of rates shown at once; older in-window rates are cut off. */
export const RATE_EVIDENCE_ROW_LIMIT = 100;

/** Length of the short configuration fingerprint shown in the list. */
export const RATE_EVIDENCE_SHORT_FINGERPRINT_LENGTH = 12;

const MILLISECONDS_PER_DAY = 86_400_000;

/** A window is accepted only when the page actually offers it. */
export function resolveRateEvidenceWindowDays(
  value: string | readonly string[] | undefined,
): RateEvidenceWindowDays {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) {
    return DEFAULT_RATE_EVIDENCE_WINDOW_DAYS;
  }
  const parsed = Number.parseInt(raw, 10);
  const offered = RATE_EVIDENCE_WINDOWS.find((window) => window.days === parsed);
  return offered ? offered.days : DEFAULT_RATE_EVIDENCE_WINDOW_DAYS;
}

/**
 * Resolve a requested corridor against the reviewed directory only. An
 * unknown slug never reaches the evidence read.
 */
export function selectRateEvidenceCorridorSlug(
  requested: string | readonly string[] | undefined,
  corridors: readonly Readonly<{ slug: string }>[],
): string | null {
  const slug = Array.isArray(requested) ? requested[0] : requested;
  if (typeof slug === "string" && corridors.some((corridor) => corridor.slug === slug)) {
    return slug;
  }
  return corridors[0]?.slug ?? null;
}

export async function readRateEvidence(
  corridorSlug: string,
  windowDays: RateEvidenceWindowDays,
  options: Readonly<{
    repository?: RateEvidenceRepository;
    evaluatedAt?: Date;
  }> = {},
): Promise<RateEvidenceResult> {
  const evaluatedAt = options.evaluatedAt ?? new Date();
  if (
    !Number.isFinite(evaluatedAt.getTime()) ||
    !RATE_EVIDENCE_WINDOWS.some((window) => window.days === windowDays)
  ) {
    return failure(corridorSlug, windowDays);
  }

  try {
    const repository = options.repository ?? PRISMA_RATE_EVIDENCE_REPOSITORY;
    const from = new Date(evaluatedAt.getTime() - windowDays * MILLISECONDS_PER_DAY);

    // One extra row beyond the limit tells us whether the list is truncated
    // without a separate count query.
    const fetched = await repository.findRatesInWindow(
      corridorSlug,
      from,
      evaluatedAt,
      RATE_EVIDENCE_ROW_LIMIT + 1,
    );
    const sorted = [...fetched].sort(compareNewestFirst);
    const truncated = sorted.length > RATE_EVIDENCE_ROW_LIMIT;
    const displayed = sorted.slice(0, RATE_EVIDENCE_ROW_LIMIT);

    // The oldest displayed rate per anchor may have its previous rate
    // outside the window or beyond the row limit, so those comparisons need
    // one extra lookup. Every other row compares against the next displayed
    // rate for the same anchor, in memory.
    const cutoffs = oldestDisplayedCutoffs(displayed);
    const previousRates =
      cutoffs.length === 0
        ? []
        : await repository.findPreviousRates(corridorSlug, cutoffs);

    const previousByAnchor = new Map<string, PreviousState>();
    for (const previous of previousRates) {
      previousByAnchor.set(
        previous.anchorSlug,
        previous.configurationDigest
          ? { kind: "digest", digest: previous.configurationDigest }
          : { kind: "not_recorded" },
      );
    }

    // Walk oldest to newest so each row sees the state left by the previous
    // rate for its anchor, then leaves its own state for the next row.
    const rowsNewestFirst: RateEvidenceRow[] = new Array(displayed.length);
    for (let index = displayed.length - 1; index >= 0; index -= 1) {
      const rate = displayed[index];
      const recorded = toRecordedDetails(rate);
      const sourceDetails = recorded?.sourceDetails ?? null;
      const previous = previousByAnchor.get(rate.anchorSlug) ?? { kind: "none" as const };
      rowsNewestFirst[index] = toRow(rate, recorded, previous);
      previousByAnchor.set(
        rate.anchorSlug,
        sourceDetails
          ? { kind: "digest", digest: sourceDetails.configurationFingerprint }
          : { kind: "not_recorded" },
      );
    }

    return Object.freeze({
      ok: true as const,
      corridorSlug,
      windowDays,
      evaluatedAt: evaluatedAt.toISOString(),
      rowLimit: RATE_EVIDENCE_ROW_LIMIT,
      truncated,
      rows: Object.freeze(rowsNewestFirst),
    });
  } catch {
    // Deliberately detail-free: the page reports a failed read without
    // exposing database errors or implying that no rates exist.
    return failure(corridorSlug, windowDays);
  }
}

type PreviousState =
  | Readonly<{ kind: "none" }>
  | Readonly<{ kind: "not_recorded" }>
  | Readonly<{ kind: "digest"; digest: string }>;

function compareNewestFirst(
  left: RateEvidenceRepositoryRate,
  right: RateEvidenceRepositoryRate,
): number {
  const byCapturedAt = right.capturedAt.getTime() - left.capturedAt.getTime();
  if (byCapturedAt !== 0) return byCapturedAt;
  return right.id < left.id ? -1 : right.id > left.id ? 1 : 0;
}

function oldestDisplayedCutoffs(
  displayedNewestFirst: readonly RateEvidenceRepositoryRate[],
): readonly RateEvidencePreviousRateCutoff[] {
  const oldestByAnchor = new Map<string, RateEvidenceRepositoryRate>();
  for (const rate of displayedNewestFirst) {
    // Newest first, so the last write per anchor is its oldest displayed rate.
    oldestByAnchor.set(rate.anchorSlug, rate);
  }
  return Object.freeze(
    [...oldestByAnchor.values()].map((rate) =>
      Object.freeze({
        anchorSlug: rate.anchorSlug,
        capturedAt: new Date(rate.capturedAt.getTime()),
        id: rate.id,
      }),
    ),
  );
}

/**
 * Recorded source details for one rate, or `null` when they were not
 * recorded (or are incomplete). Nothing is reconstructed from the current
 * configuration.
 */
type RecordedDetails = Readonly<{
  sourceDetails: RateEvidenceSourceDetails;
  storedAt: string;
}>;

function toRecordedDetails(
  rate: RateEvidenceRepositoryRate,
): RecordedDetails | null {
  const provenance = rate.provenance;
  if (!provenance) return null;
  const { sourceType, requestShapeVersion, configurationDigest, recordedAt } =
    provenance;
  if (
    !sourceType.trim() ||
    !requestShapeVersion.trim() ||
    !configurationDigest.trim() ||
    !Number.isFinite(recordedAt.getTime())
  ) {
    return null;
  }
  return Object.freeze({
    sourceDetails: Object.freeze({
      sourceType,
      requestShapeVersion,
      configurationFingerprint: configurationDigest,
      configurationFingerprintShort: configurationDigest.slice(
        0,
        RATE_EVIDENCE_SHORT_FINGERPRINT_LENGTH,
      ),
    }),
    storedAt: recordedAt.toISOString(),
  });
}

function toRow(
  rate: RateEvidenceRepositoryRate,
  recorded: RecordedDetails | null,
  previous: PreviousState,
): RateEvidenceRow {
  const sourceDetails = recorded?.sourceDetails ?? null;
  return Object.freeze({
    anchorSlug: rate.anchorSlug,
    anchorName: rate.anchorName,
    rate: rate.rate,
    sourceAmount: rate.sourceAmount,
    destinationAmount: rate.destinationAmount,
    fee: rate.fee,
    capturedAt: rate.capturedAt.toISOString(),
    storedAt: recorded?.storedAt ?? null,
    sourceDetails,
    configurationChange: configurationChange(sourceDetails, previous),
  });
}

function configurationChange(
  sourceDetails: RateEvidenceSourceDetails | null,
  previous: PreviousState,
): RateEvidenceConfigurationChange {
  if (!sourceDetails) return "unknown_not_recorded";
  if (previous.kind === "none") return "unknown_no_previous_rate";
  if (previous.kind === "not_recorded") return "unknown_previous_not_recorded";
  return previous.digest === sourceDetails.configurationFingerprint
    ? "unchanged"
    : "changed";
}

function failure(
  corridorSlug: string,
  windowDays: RateEvidenceWindowDays,
): RateEvidenceResult {
  return Object.freeze({
    ok: false as const,
    corridorSlug,
    windowDays,
    code: "READ_FAILURE" as const,
  });
}
