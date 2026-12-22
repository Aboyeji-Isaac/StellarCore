import type { PublicAnchorStatus } from "@/types/api/anchors";
import type { PublicCorridorAnchor } from "@/types/api/corridors";
import type { PublicRateObservation, RatesApiResult } from "@/types/api/rates";
import type { RateFreshnessState } from "@/types/rates";

/**
 * Rate evidence for one reviewed anchor in the comparison.
 *
 * - `observed`: the latest persisted observation for this anchor.
 * - `no_evidence`: rates loaded, but none was recorded for this anchor.
 * - `unavailable`: rates could not be loaded, so absence is unknown.
 */
export type AnchorComparisonRate =
  | Readonly<{
      kind: "observed";
      rate: string;
      capturedAt: string;
      freshness: RateFreshnessState;
    }>
  | Readonly<{ kind: "no_evidence" }>
  | Readonly<{ kind: "unavailable" }>;

export type AnchorComparisonRow = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  lastSyncStatus: PublicAnchorStatus;
  seps: readonly number[];
  rate: AnchorComparisonRate;
}>;

const UNAVAILABLE: AnchorComparisonRate = Object.freeze({ kind: "unavailable" });
const NO_EVIDENCE: AnchorComparisonRate = Object.freeze({ kind: "no_evidence" });

/**
 * One row per reviewed anchor on the corridor, listed alphabetically by name
 * (then slug), with no ranking. Rate evidence is joined by anchor slug; an
 * anchor that only appears in the rates response is not added, because the
 * comparison covers the corridor's reviewed anchors.
 */
export function buildAnchorComparisonRows(
  anchors: readonly PublicCorridorAnchor[],
  ratesResult: RatesApiResult,
): readonly AnchorComparisonRow[] {
  const latestBySlug =
    ratesResult.status === 200 ? latestObservationBySlug(ratesResult.body.observations) : null;

  const rows = anchors.map((anchor) => {
    let rate: AnchorComparisonRate = UNAVAILABLE;
    if (latestBySlug) {
      const observation = latestBySlug.get(anchor.slug);
      rate = observation
        ? Object.freeze({
            kind: "observed",
            rate: observation.rate,
            capturedAt: observation.capturedAt,
            freshness: observation.freshness.state,
          })
        : NO_EVIDENCE;
    }
    return Object.freeze({
      slug: anchor.slug,
      name: anchor.name,
      homeDomain: anchor.homeDomain,
      lastSyncStatus: anchor.status,
      seps: Object.freeze([...anchor.seps].sort((a, b) => a - b)),
      rate,
    });
  });

  return Object.freeze(rows.sort(compareAlphabetically));
}

function latestObservationBySlug(
  observations: readonly PublicRateObservation[],
): ReadonlyMap<string, PublicRateObservation> {
  const latest = new Map<string, PublicRateObservation>();
  for (const observation of observations) {
    const slug = observation.anchor.slug;
    const current = latest.get(slug);
    if (!current || captureTime(observation) > captureTime(current)) {
      latest.set(slug, observation);
    }
  }
  return latest;
}

function captureTime(observation: PublicRateObservation): number {
  const time = Date.parse(observation.capturedAt);
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
}

function compareAlphabetically(a: AnchorComparisonRow, b: AnchorComparisonRow): number {
  return (
    a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
    a.slug.localeCompare(b.slug, "en")
  );
}

export function freshnessLabel(state: RateFreshnessState): string {
  switch (state) {
    case "fresh":
      return "Fresh";
    case "stale":
      return "Stale";
    case "future":
      return "Capture time is in the future";
    default:
      return "Capture time unreadable";
  }
}

/**
 * The status recorded by the last synchronization. It summarizes recent sync
 * results; it is not a live uptime or availability check.
 */
export function lastSyncLabel(status: PublicAnchorStatus): string {
  switch (status) {
    case "LIVE":
      return "Live";
    case "DEGRADED":
      return "Degraded";
    case "DOWN":
      return "Down";
    default:
      return "Unknown";
  }
}
