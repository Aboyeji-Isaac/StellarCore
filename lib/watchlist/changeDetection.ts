import type {
  AnchorChange,
  AnchorSnapshot,
  ChangesSummary,
  CorridorChange,
  CorridorSnapshot,
} from "./types";
import type { PublicAnchorDetail } from "@/types/api/anchors";

export function detectAnchorChanges(
  previous: AnchorSnapshot,
  current: PublicAnchorDetail,
): readonly AnchorChange[] {
  const changes: AnchorChange[] = [];

  // Status change
  if (previous.status !== current.status) {
    changes.push(
      Object.freeze({
        slug: current.slug,
        type: "status",
        previous: previous.status,
        current: current.status,
        description: `Recorded synchronization status changed from ${previous.status} to ${current.status}`,
      }),
    );
  }

  // SEP changes
  const previousSeps = new Set(previous.seps);
  const currentSeps = new Set(current.seps);

  const added = current.seps.filter((sep) => !previousSeps.has(sep));
  const removed = previous.seps.filter((sep) => !currentSeps.has(sep));

  if (added.length > 0) {
    changes.push(
      Object.freeze({
        slug: current.slug,
        type: "seps_added",
        previous: Object.freeze([...previous.seps]),
        current: Object.freeze([...current.seps]),
        description: `Newly advertised SEP${added.length > 1 ? "s" : ""}: ${added.join(", ")}`,
      }),
    );
  }

  if (removed.length > 0) {
    changes.push(
      Object.freeze({
        slug: current.slug,
        type: "seps_removed",
        previous: Object.freeze([...previous.seps]),
        current: Object.freeze([...current.seps]),
        description: `SEP${removed.length > 1 ? "s" : ""} no longer present: ${removed.join(", ")}`,
      }),
    );
  }

  return Object.freeze(changes);
}

export function detectCorridorChanges(
  previous: CorridorSnapshot,
  currentRate: string | null,
  currentCapturedAt: string | null,
  currentMedianAvailable: boolean,
): readonly CorridorChange[] {
  const changes: CorridorChange[] = [];

  // New rate observation
  if (currentRate !== null && currentCapturedAt !== null) {
    if (previous.latestRate === null || previous.latestCapturedAt === null) {
      changes.push(
        Object.freeze({
          slug: previous.slug,
          type: "new_rate",
          previous: {
            rate: previous.latestRate ?? undefined,
            capturedAt: previous.latestCapturedAt ?? undefined,
          },
          current: {
            rate: currentRate,
            capturedAt: currentCapturedAt,
          },
          description: "A new rate observation was recorded",
        }),
      );
    } else if (
      previous.latestRate !== currentRate ||
      previous.latestCapturedAt !== currentCapturedAt
    ) {
      changes.push(
        Object.freeze({
          slug: previous.slug,
          type: "rate_changed",
          previous: {
            rate: previous.latestRate,
            capturedAt: previous.latestCapturedAt,
          },
          current: {
            rate: currentRate,
            capturedAt: currentCapturedAt,
          },
          description: `Rate observation changed from ${previous.latestRate} (${formatTimestamp(previous.latestCapturedAt)}) to ${currentRate} (${formatTimestamp(currentCapturedAt)})`,
        }),
      );
    }
  }

  // Median availability change
  if (previous.medianAvailable !== currentMedianAvailable) {
    changes.push(
      Object.freeze({
        slug: previous.slug,
        type: "median_availability",
        previous: { medianAvailable: previous.medianAvailable },
        current: { medianAvailable: currentMedianAvailable },
        description: currentMedianAvailable
          ? "A median rate became available"
          : "The median is no longer available",
      }),
    );
  }

  return Object.freeze(changes);
}

export function createEmptySummary(): ChangesSummary {
  return Object.freeze({
    hasSnapshot: false,
    anchorChanges: Object.freeze([]),
    corridorChanges: Object.freeze([]),
    failedChecks: Object.freeze([]),
    removedItems: Object.freeze([]),
  });
}

function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return isoString;
  }
}
