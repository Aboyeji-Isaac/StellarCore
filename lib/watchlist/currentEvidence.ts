import type { PublicAnchorSummary } from "@/types/api/anchors";
import type { PublicCorridor } from "@/types/api/corridors";
import type { CurrentEvidence } from "./changeDetection";
import type { DirectoryFetch, DirectoryResult } from "./publicDirectories";
import type { WatchlistItem } from "./types";

/** Newest recorded observation and median availability for one corridor. */
export type CorridorRateEvidence = Readonly<{
  latestRate: string | null;
  latestCapturedAt: string | null;
  medianAvailable: boolean;
}>;

export type CorridorRateResult =
  | Readonly<{ ok: true; evidence: CorridorRateEvidence }>
  | Readonly<{ ok: false }>;

/** At most this many saved corridors are checked per visit (one request each). */
export const MAX_CORRIDOR_RATE_CHECKS = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads GET /api/rates for one corridor in the browser. Never throws. */
export async function loadCorridorRateEvidence(
  slug: string,
  signal?: AbortSignal,
  fetchImpl: DirectoryFetch = fetch,
): Promise<CorridorRateResult> {
  try {
    const response = await fetchImpl(`/api/rates?corridor=${encodeURIComponent(slug)}`, {
      cache: "no-store",
      signal,
    });
    if (!response.ok) return { ok: false };
    const data: unknown = await response.json();
    if (!isRecord(data) || !Array.isArray(data.observations)) return { ok: false };
    if (data.medianRate !== null && typeof data.medianRate !== "string") return { ok: false };

    let latest: { rate: string; capturedAt: string } | null = null;
    for (const observation of data.observations) {
      if (!isRecord(observation)) return { ok: false };
      const { rate, capturedAt } = observation;
      if (typeof rate !== "string" || typeof capturedAt !== "string") return { ok: false };
      if (!Number.isFinite(Date.parse(capturedAt))) return { ok: false };
      if (!latest || Date.parse(capturedAt) > Date.parse(latest.capturedAt)) {
        latest = { rate, capturedAt };
      }
    }
    return {
      ok: true,
      evidence: Object.freeze({
        latestRate: latest?.rate ?? null,
        latestCapturedAt: latest?.capturedAt ?? null,
        medianAvailable: data.medianRate !== null,
      }),
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Builds what is known right now for each saved item. A failed directory or
 * rate request is "error" (could not check); an item the directory no longer
 * lists is "missing".
 */
export function buildCurrentEvidence(
  items: readonly WatchlistItem[],
  anchors: DirectoryResult<PublicAnchorSummary>,
  corridors: DirectoryResult<PublicCorridor>,
  rates: ReadonlyMap<string, CorridorRateResult>,
): Map<string, CurrentEvidence> {
  const result = new Map<string, CurrentEvidence>();
  for (const item of items) {
    if (item.type === "anchor") {
      if (!anchors.ok) {
        result.set(item.id, { kind: "error" });
        continue;
      }
      const anchor = anchors.items.find(({ slug }) => slug === item.slug);
      result.set(item.id, anchor
        ? { kind: "anchor", evidence: { status: anchor.status, seps: [...anchor.seps] } }
        : { kind: "missing" });
      continue;
    }
    if (!corridors.ok) {
      result.set(item.id, { kind: "error" });
      continue;
    }
    const corridor = corridors.items.find(({ slug }) => slug === item.slug);
    if (!corridor) {
      result.set(item.id, { kind: "missing" });
      continue;
    }
    const rate = rates.get(item.slug);
    result.set(item.id, rate?.ok
      ? {
          kind: "corridor",
          evidence: {
            ...rate.evidence,
            unit: `${corridor.sourceAsset} per 1 ${corridor.destinationAsset}`,
          },
        }
      : { kind: "error" });
  }
  return result;
}
