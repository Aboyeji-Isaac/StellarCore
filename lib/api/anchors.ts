import {
  PRISMA_ANCHOR_DIRECTORY_REPOSITORY,
  type AnchorDetailRecord,
  type AnchorDirectoryRecord,
  type AnchorDirectoryRepository,
} from "@/lib/api/anchorRepository";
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
import { serializePublishedDetails } from "@/lib/stellar/anchorPublishedDetails";
import { serializeTransferSettings } from "@/lib/stellar/anchorTransferSettingsPublic";
import {
  consolePublicApiErrorReporter,
  publicApiErrorResult,
  type PublicApiErrorReporter,
} from "@/lib/api/errors";
import type {
  AnchorApiResult,
  AnchorsApiResult,
  PublicAnchorCorridor,
  PublicAnchorDetail,
  PublicAnchorResponse,
  PublicAnchorSummary,
  PublicAnchorsResponse,
} from "@/types/api/anchors";

const ANCHOR_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ANCHOR_SLUG_LENGTH = 100;

export type AnchorsApiDependencies = Readonly<{
  repository?: AnchorDirectoryRepository;
  staleEvidenceStore?: StaleEvidenceStore;
  now?: () => Date;
  reportError?: PublicApiErrorReporter;
}>;

export function isValidAnchorSlug(slug: string): boolean {
  return slug.length > 0
    && slug.length <= MAX_ANCHOR_SLUG_LENGTH
    && ANCHOR_SLUG_PATTERN.test(slug);
}

export async function getAnchorsApiResult(
  dependencies: AnchorsApiDependencies = {},
  pagination: PaginationQuery = NO_PAGINATION_QUERY,
): Promise<AnchorsApiResult> {
  const parsed = parsePagination(pagination);
  if (!parsed.ok) {
    return publicApiErrorResult("invalid_pagination", parsed.message);
  }

  const evaluatedAt = dependencies.now?.() ?? new Date();
  const store = dependencies.staleEvidenceStore ?? FILE_STALE_EVIDENCE_STORE;
  const snapshotKey = `anchors:v2:${JSON.stringify(parsed.pagination)}`;
  try {
    const repository = dependencies.repository
      ?? PRISMA_ANCHOR_DIRECTORY_REPOSITORY;
    const body = serializeAnchors(await repository.findAll());
    const anchors = paginate(body.anchors, parsed.pagination);
    const response = Object.freeze({
      anchors,
      count: anchors.length,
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
          body: stale.body as unknown as PublicAnchorsResponse,
          degraded: stale.metadata,
        });
      }
      reportError(dependencies, error, "anchors.list", "service_unavailable");
      return publicApiErrorResult(
        "service_unavailable",
        "The service is temporarily unavailable. Please try again shortly.",
      );
    }
    reportError(dependencies, error, "anchors.list");
    return publicApiErrorResult("internal_error", "Unable to load anchors.");
  }
}

export async function getAnchorApiResult(
  slug: string,
  dependencies: AnchorsApiDependencies = {},
): Promise<AnchorApiResult> {
  if (!isValidAnchorSlug(slug)) {
    return publicApiErrorResult(
      "invalid_anchor_slug",
      "A valid anchor slug is required.",
    );
  }

  const evaluatedAt = dependencies.now?.() ?? new Date();
  const store = dependencies.staleEvidenceStore ?? FILE_STALE_EVIDENCE_STORE;
  const snapshotKey = `anchor-detail:v1:${slug}`;
  try {
    const repository = dependencies.repository
      ?? PRISMA_ANCHOR_DIRECTORY_REPOSITORY;
    const anchor = await repository.findBySlug(slug);
    if (!anchor) {
      return publicApiErrorResult("anchor_not_found", "Anchor not found.");
    }

    const body = Object.freeze({ anchor: serializeAnchorDetail(anchor) });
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
          body: stale.body as unknown as PublicAnchorResponse,
          degraded: stale.metadata,
        });
      }
      reportError(dependencies, error, "anchors.detail", "service_unavailable");
      return publicApiErrorResult(
        "service_unavailable",
        "The service is temporarily unavailable. Please try again shortly.",
      );
    }
    reportError(dependencies, error, "anchors.detail");
    return publicApiErrorResult("internal_error", "Unable to load anchors.");
  }
}

export function serializeAnchors(
  records: readonly AnchorDirectoryRecord[],
): PublicAnchorsResponse {
  const anchors = Object.freeze([...records]
    .sort((left, right) => left.slug.localeCompare(right.slug))
    .map((record) => {
      const seps = sortedSeps(record.seps);
      return Object.freeze({
        slug: record.slug,
        name: record.name,
        homeDomain: record.homeDomain,
        status: record.status,
        seps,
        isTransferCapable: transferCapable(seps),
        corridorCount: record.corridorCount,
        ...lastSyncedAtField(record.lastSyncedAt),
      }) satisfies PublicAnchorSummary;
    }));

  return Object.freeze({
    anchors,
    count: anchors.length,
    total: anchors.length,
  });
}

export function serializeAnchorDetail(
  record: AnchorDetailRecord,
): PublicAnchorDetail {
  const seps = sortedSeps(record.seps);
  const corridors = Object.freeze([...record.corridors]
    .sort((left, right) => left.slug.localeCompare(right.slug))
    .map((corridor) => Object.freeze({
      slug: corridor.slug,
      sourceAsset: corridor.assetCodeFrom,
      sourceCountry: corridor.countryFrom,
      destinationAsset: corridor.assetCodeTo,
      destinationCountry: corridor.countryTo,
    }) satisfies PublicAnchorCorridor));

  const publishedDetails = record.publishedDetails
    ? serializePublishedDetails(record.publishedDetails)
    : null;

  const publishedTransferSettings = record.publishedTransferSettings
    ? serializeTransferSettings(record.publishedTransferSettings)
    : null;

  return Object.freeze({
    slug: record.slug,
    name: record.name,
    homeDomain: record.homeDomain,
    status: record.status,
    seps,
    isTransferCapable: transferCapable(seps),
    ...lastSyncedAtField(record.lastSyncedAt),
    corridors,
    ...(publishedDetails ? { publishedDetails } : {}),
    ...(publishedTransferSettings ? { publishedTransferSettings } : {}),
  });
}

function sortedSeps(seps: readonly number[]): readonly number[] {
  return Object.freeze([...seps].sort((left, right) => left - right));
}

function formatLastSyncedAt(isoString: string): string {
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "UTC",
      timeZoneName: "short",
    }).format(date);
  } catch {
    return isoString;
  }
}

function reportError(
  dependencies: AnchorsApiDependencies,
  error: unknown,
  operation: string,
  code: "internal_error" | "service_unavailable" = "internal_error",
): void {
  (dependencies.reportError ?? consolePublicApiErrorReporter)(error, {
    operation,
    code,
  });
}

/** Adds `lastSyncedAt` (UTC) only when a valid time is known (#775). */
function lastSyncedAtField(value: Date | undefined): { lastSyncedAt?: string } {
  return value instanceof Date && Number.isFinite(value.getTime())
    ? { lastSyncedAt: value.toISOString() }
    : {};
}
