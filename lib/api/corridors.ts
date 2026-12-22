import {
  PRISMA_CORRIDOR_DIRECTORY_REPOSITORY,
  type CorridorDetailRecord,
  type CorridorDetailRepository,
  type CorridorDirectoryRecord,
  type CorridorDirectoryRepository,
} from "@/lib/api/corridorRepository";
import {
  NO_PAGINATION_QUERY,
  paginate,
  parsePagination,
  type PaginationQuery,
} from "@/lib/api/pagination";
import { isTransientDatabaseFailure } from "@/lib/databaseErrors";
import {
  FILE_STALE_EVIDENCE_STORE,
  restoreStaleEvidence,
  saveLastKnownGoodEvidence,
  type StaleEvidenceStore,
} from "@/lib/api/staleEvidence";
import { transferCapable } from "@/lib/stellar/anchors";
import {
  consolePublicApiErrorReporter,
  publicApiErrorResult,
  type PublicApiErrorReporter,
} from "@/lib/api/errors";
import type {
  CorridorApiResult,
  CorridorsApiResult,
  PublicCorridor,
  PublicCorridorAnchor,
  PublicCorridorDetail,
  PublicCorridorResponse,
  PublicCorridorsResponse,
} from "@/types/api/corridors";

const CORRIDOR_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_CORRIDOR_SLUG_LENGTH = 100;

export type CorridorsApiDependencies = Readonly<{
  repository?: CorridorDirectoryRepository;
  staleEvidenceStore?: StaleEvidenceStore;
  now?: () => Date;
  reportError?: PublicApiErrorReporter;
}>;

export type CorridorApiDependencies = Readonly<{
  repository?: CorridorDetailRepository;
  staleEvidenceStore?: StaleEvidenceStore;
  now?: () => Date;
  reportError?: PublicApiErrorReporter;
}>;

export function isValidCorridorSlug(slug: string): boolean {
  return slug.length > 0
    && slug.length <= MAX_CORRIDOR_SLUG_LENGTH
    && CORRIDOR_SLUG_PATTERN.test(slug);
}

export async function getCorridorsApiResult(
  dependencies: CorridorsApiDependencies = {},
  pagination: PaginationQuery = NO_PAGINATION_QUERY,
): Promise<CorridorsApiResult> {
  const parsed = parsePagination(pagination);
  if (!parsed.ok) {
    return publicApiErrorResult("invalid_pagination", parsed.message);
  }

  const evaluatedAt = dependencies.now?.() ?? new Date();
  const store = dependencies.staleEvidenceStore ?? FILE_STALE_EVIDENCE_STORE;
  const snapshotKey = `corridors:v2:${JSON.stringify(parsed.pagination)}`;
  try {
    const repository = dependencies.repository
      ?? PRISMA_CORRIDOR_DIRECTORY_REPOSITORY;
    const body = serializeCorridors(await repository.findAll());
    const corridors = paginate(body.corridors, parsed.pagination);
    const response = Object.freeze({
      corridors,
      count: corridors.length,
      total: body.total,
    });
    await saveLastKnownGoodEvidence(store, snapshotKey, response, [], evaluatedAt);
    return Object.freeze({
      status: 200,
      body: response,
    });
  } catch (error) {
    if (isTransientDatabaseFailure(error)) {
      const stale = await restoreStaleEvidence(store, snapshotKey, evaluatedAt);
      if (stale) {
        return Object.freeze({
          status: 200,
          body: stale.body as unknown as PublicCorridorsResponse,
          degraded: stale.metadata,
        });
      }
      reportError(dependencies, error, "corridors.list", "service_unavailable");
      return publicApiErrorResult(
        "service_unavailable",
        "The service is temporarily unavailable. Please try again shortly.",
      );
    }
    reportError(dependencies, error, "corridors.list");
    return publicApiErrorResult("internal_error", "Unable to load corridors.");
  }
}

export async function getCorridorApiResult(
  slug: string,
  dependencies: CorridorApiDependencies = {},
): Promise<CorridorApiResult> {
  if (!isValidCorridorSlug(slug)) {
    return publicApiErrorResult(
      "invalid_corridor_slug",
      "A valid corridor slug is required.",
    );
  }

  const evaluatedAt = dependencies.now?.() ?? new Date();
  const store = dependencies.staleEvidenceStore ?? FILE_STALE_EVIDENCE_STORE;
  const snapshotKey = `corridor-detail:v1:${slug}`;
  try {
    const repository = dependencies.repository
      ?? PRISMA_CORRIDOR_DIRECTORY_REPOSITORY;
    const corridor = await repository.findBySlug(slug);

    if (!corridor) {
      return publicApiErrorResult("corridor_not_found", "Corridor not found.");
    }

    const body = Object.freeze({ corridor: serializeCorridorDetail(corridor) });
    await saveLastKnownGoodEvidence(store, snapshotKey, body, [], evaluatedAt);
    return Object.freeze({
      status: 200,
      body,
    });
  } catch (error) {
    if (isTransientDatabaseFailure(error)) {
      const stale = await restoreStaleEvidence(store, snapshotKey, evaluatedAt);
      if (stale) {
        return Object.freeze({
          status: 200,
          body: stale.body as unknown as PublicCorridorResponse,
          degraded: stale.metadata,
        });
      }
      reportError(dependencies, error, "corridors.detail", "service_unavailable");
      return publicApiErrorResult(
        "service_unavailable",
        "The service is temporarily unavailable. Please try again shortly.",
      );
    }
    reportError(dependencies, error, "corridors.detail");
    return publicApiErrorResult("internal_error", "Unable to load corridor.");
  }
}

export function serializeCorridors(
  records: readonly CorridorDirectoryRecord[],
): PublicCorridorsResponse {
  const corridors = Object.freeze([...records]
    .sort((left, right) => left.slug.localeCompare(right.slug))
    .map((record) => Object.freeze({
      slug: record.slug,
      sourceAsset: record.assetCodeFrom,
      sourceCountry: record.countryFrom,
      destinationAsset: record.assetCodeTo,
      destinationCountry: record.countryTo,
      anchorCount: record.anchorCount,
    }) satisfies PublicCorridor));

  return Object.freeze({
    corridors,
    count: corridors.length,
    total: corridors.length,
  });
}

export function serializeCorridorDetail(
  record: CorridorDetailRecord,
): PublicCorridorDetail {
  const anchors = Object.freeze([...record.anchors]
    .sort((left, right) => left.slug.localeCompare(right.slug))
    .map((anchor) => {
      const seps = Object.freeze([...anchor.seps].sort((left, right) => left - right));
      return Object.freeze({
        slug: anchor.slug,
        name: anchor.name,
        homeDomain: anchor.homeDomain,
        status: anchor.status,
        seps,
        isTransferCapable: transferCapable(seps),
      }) satisfies PublicCorridorAnchor;
    }));

  return Object.freeze({
    slug: record.slug,
    sourceAsset: record.assetCodeFrom,
    sourceCountry: record.countryFrom,
    destinationAsset: record.assetCodeTo,
    destinationCountry: record.countryTo,
    anchorCount: anchors.length,
    anchors,
  });
}

function reportError(
  dependencies: CorridorsApiDependencies | CorridorApiDependencies,
  error: unknown,
  operation: string,
  code: "internal_error" | "service_unavailable" = "internal_error",
): void {
  (dependencies.reportError ?? consolePublicApiErrorReporter)(error, {
    operation,
    code,
  });
}
