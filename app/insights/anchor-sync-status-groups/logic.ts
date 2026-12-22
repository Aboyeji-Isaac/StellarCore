import type { PublicAnchorStatus, PublicAnchorSummary } from "@/types/api/anchors";

/** The statuses the public anchors API documents, in display order. */
export const KNOWN_SYNC_STATUSES = [
  "LIVE",
  "DEGRADED",
  "DOWN",
  "UNKNOWN",
] as const satisfies readonly PublicAnchorStatus[];

export type SyncStatusBucketKey = PublicAnchorStatus | "UNEXPECTED";
export type SyncStatusFilter = "ALL" | SyncStatusBucketKey;

export interface GroupedAnchorsResult {
  groups: Record<SyncStatusBucketKey, PublicAnchorSummary[]>;
  /** Raw `status` values outside the documented four, exactly as received. */
  unexpectedValues: string[];
  duplicateSlugs: string[];
  totalUniqueAnchors: number;
}

function isKnownStatus(value: unknown): value is PublicAnchorStatus {
  return (KNOWN_SYNC_STATUSES as readonly unknown[]).includes(value);
}

/**
 * Renders a raw status value for display without converting it. The JSON form
 * keeps a string's quotes, so " DOWN" and "live" stay visibly different from
 * DOWN and LIVE, and `null` stays `null`.
 */
export function rawStatusLabel(value: unknown): string {
  return JSON.stringify(value) ?? String(value);
}

/**
 * Groups anchors by the exact `status` the public anchors API returned. A value
 * outside the four documented statuses goes into `UNEXPECTED` unchanged; it is
 * never hidden, trimmed, upper-cased or mapped to `UNKNOWN`. A repeated slug is
 * counted once, and reported.
 */
export function groupAnchorsBySyncStatus(
  anchors: readonly PublicAnchorSummary[],
): GroupedAnchorsResult {
  const groups: Record<SyncStatusBucketKey, PublicAnchorSummary[]> = {
    LIVE: [],
    DEGRADED: [],
    DOWN: [],
    UNKNOWN: [],
    UNEXPECTED: [],
  };

  const seenSlugs = new Set<string>();
  const duplicateSlugs = new Set<string>();
  const unexpectedValues = new Set<string>();

  for (const anchor of anchors) {
    if (seenSlugs.has(anchor.slug)) {
      duplicateSlugs.add(anchor.slug);
      continue;
    }
    seenSlugs.add(anchor.slug);

    // The type says the four statuses, but the value comes from the database
    // through the serializer unchanged, so check it at runtime.
    const status: unknown = anchor.status;
    if (isKnownStatus(status)) {
      groups[status].push(anchor);
    } else {
      unexpectedValues.add(rawStatusLabel(status));
      groups.UNEXPECTED.push(anchor);
    }
  }

  return {
    groups,
    unexpectedValues: Array.from(unexpectedValues),
    duplicateSlugs: Array.from(duplicateSlugs),
    totalUniqueAnchors: seenSlugs.size,
  };
}

/**
 * The status groups to show for a filter. `ALL` shows the four documented
 * groups, empty or not, plus `UNEXPECTED` only when something landed there.
 */
export function visibleStatusBuckets(
  grouped: GroupedAnchorsResult,
  filter: SyncStatusFilter,
): SyncStatusBucketKey[] {
  if (filter !== "ALL") return [filter];
  return grouped.groups.UNEXPECTED.length > 0
    ? [...KNOWN_SYNC_STATUSES, "UNEXPECTED"]
    : [...KNOWN_SYNC_STATUSES];
}
