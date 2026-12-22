import type { AnchorEvidence, CorridorEvidence, ReviewedSnapshot } from "./changeDetection";

/**
 * Browser-only storage for the watchlist's "reviewed" copy (#776). Bookmarks
 * themselves stay in the existing watchlist store; this only keeps the values
 * the visitor last marked as reviewed. Reads never throw; a corrupt or foreign
 * value is treated as "no saved copy".
 */
export const REVIEWED_SNAPSHOT_KEY = "stellarcore-watchlist-reviewed";
const MAX_ENTRIES = 200;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max = 200): value is string {
  return typeof value === "string" && value.length <= max;
}

function isAnchorEvidence(value: unknown): value is AnchorEvidence {
  return isRecord(value)
    && isText(value.status, 40)
    && Array.isArray(value.seps)
    && value.seps.length <= 64
    && value.seps.every((sep) => Number.isSafeInteger(sep) && Number(sep) > 0);
}

function isCorridorEvidence(value: unknown): value is CorridorEvidence {
  return isRecord(value)
    && (value.latestRate === null || isText(value.latestRate, 80))
    && (value.latestCapturedAt === null || isText(value.latestCapturedAt, 40))
    && typeof value.medianAvailable === "boolean"
    && isText(value.unit, 80);
}

function readEntries<T>(value: unknown, check: (entry: unknown) => entry is T): Record<string, T> | null {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_ENTRIES) return null;
  const result: Record<string, T> = {};
  for (const [slug, entry] of entries) {
    if (slug.length > 100 || !SLUG_PATTERN.test(slug) || !check(entry)) return null;
    result[slug] = entry;
  }
  return result;
}

export function parseReviewedSnapshot(raw: string | null): ReviewedSnapshot | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1 || !isText(parsed.reviewedAt, 40)) return null;
    if (!Number.isFinite(Date.parse(parsed.reviewedAt))) return null;
    const anchors = readEntries(parsed.anchors, isAnchorEvidence);
    const corridors = readEntries(parsed.corridors, isCorridorEvidence);
    if (!anchors || !corridors) return null;
    return Object.freeze({ version: 1, reviewedAt: parsed.reviewedAt, anchors, corridors });
  } catch {
    return null;
  }
}

export function loadReviewedSnapshot(): ReviewedSnapshot | null {
  try {
    if (typeof window === "undefined") return null;
    return parseReviewedSnapshot(window.localStorage.getItem(REVIEWED_SNAPSHOT_KEY));
  } catch {
    return null;
  }
}

/** Returns false when the browser refuses to store it (private mode, full). */
export function saveReviewedSnapshot(snapshot: ReviewedSnapshot): boolean {
  try {
    if (typeof window === "undefined") return false;
    window.localStorage.setItem(REVIEWED_SNAPSHOT_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}
