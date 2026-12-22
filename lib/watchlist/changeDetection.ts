import type { WatchlistItem } from "./types";

/**
 * "What changed since your last visit" for the watchlist (#776).
 *
 * Everything here is pure: the page loads current public data, and these
 * functions compare it with a small copy the visitor saved in the browser when
 * they last pressed "Mark as reviewed". Wording describes changes in recorded
 * evidence only; it never suggests acting on them.
 */

export type AnchorEvidence = Readonly<{
  status: string;
  seps: readonly number[];
}>;

export type CorridorEvidence = Readonly<{
  /** Newest recorded observation's rate, exactly as returned. */
  latestRate: string | null;
  latestCapturedAt: string | null;
  medianAvailable: boolean;
  /** e.g. "USDC per 1 BRL". */
  unit: string;
}>;

export type ReviewedSnapshot = Readonly<{
  version: 1;
  reviewedAt: string;
  anchors: Readonly<Record<string, AnchorEvidence>>;
  corridors: Readonly<Record<string, CorridorEvidence>>;
}>;

/** What the page could find out about one saved item right now. */
export type CurrentEvidence =
  | Readonly<{ kind: "anchor"; evidence: AnchorEvidence }>
  | Readonly<{ kind: "corridor"; evidence: CorridorEvidence }>
  | Readonly<{ kind: "missing" }>
  | Readonly<{ kind: "error" }>;

export type ItemReportStatus =
  | "nothing_to_compare"
  | "unchanged"
  | "changed"
  | "could_not_check"
  | "no_longer_listed";

export type ItemReport = Readonly<{
  id: string;
  type: WatchlistItem["type"];
  slug: string;
  name: string;
  status: ItemReportStatus;
  changes: readonly string[];
}>;

const STATUS_WORDING: Readonly<Record<string, string>> = {
  LIVE: "last sync successful",
  DEGRADED: "last sync degraded",
  DOWN: "last sync failed",
  UNKNOWN: "last sync unknown",
};

function statusWording(status: string): string {
  return STATUS_WORDING[status] ?? status;
}

/** Exact UTC time, never a relative phrase. */
export function formatUtc(value: string | null): string {
  if (!value) return "an unknown time";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "an unknown time";
  return `${date.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

export function describeAnchorChanges(previous: AnchorEvidence, current: AnchorEvidence): string[] {
  const changes: string[] = [];
  if (previous.status !== current.status) {
    changes.push(
      `Recorded sync status changed from "${statusWording(previous.status)}" to "${statusWording(current.status)}".`,
    );
  }
  const before = new Set(previous.seps);
  const after = new Set(current.seps);
  const added = current.seps.filter((sep) => !before.has(sep));
  const removed = previous.seps.filter((sep) => !after.has(sep));
  if (added.length > 0) {
    changes.push(`Now advertises ${added.map((sep) => `SEP-${sep}`).join(", ")}.`);
  }
  if (removed.length > 0) {
    changes.push(`No longer advertises ${removed.map((sep) => `SEP-${sep}`).join(", ")}.`);
  }
  return changes;
}

export function describeCorridorChanges(previous: CorridorEvidence, current: CorridorEvidence): string[] {
  const changes: string[] = [];
  const newObservation = current.latestCapturedAt !== null
    && current.latestRate !== null
    && (current.latestCapturedAt !== previous.latestCapturedAt || current.latestRate !== previous.latestRate);
  if (newObservation) {
    const now = `${current.latestRate} ${current.unit}, captured ${formatUtc(current.latestCapturedAt)}`;
    changes.push(
      previous.latestRate === null
        ? `First recorded rate observation: ${now}.`
        : `New rate observation: ${now}. Previously ${previous.latestRate} ${previous.unit}, captured ${formatUtc(previous.latestCapturedAt)}.`,
    );
  } else if (current.latestRate === null && previous.latestRate !== null) {
    changes.push("No rate observation is currently returned for this corridor.");
  }
  if (previous.medianAvailable !== current.medianAvailable) {
    changes.push(
      current.medianAvailable
        ? "A median rate is now available."
        : "A median rate is no longer available.",
    );
  }
  return changes;
}

/** Compares every saved item with the reviewed copy. Never throws. */
export function compareWithReviewed(
  items: readonly WatchlistItem[],
  reviewed: ReviewedSnapshot | null,
  current: ReadonlyMap<string, CurrentEvidence>,
): ItemReport[] {
  return items.map((item): ItemReport => {
    const base = { id: item.id, type: item.type, slug: item.slug, name: item.name };
    const now = current.get(item.id) ?? { kind: "error" as const };
    if (now.kind === "error") return { ...base, status: "could_not_check", changes: [] };
    if (now.kind === "missing") return { ...base, status: "no_longer_listed", changes: [] };

    if (now.kind === "anchor") {
      const before = reviewed?.anchors[item.slug];
      if (!before) return { ...base, status: "nothing_to_compare", changes: [] };
      const changes = describeAnchorChanges(before, now.evidence);
      return { ...base, status: changes.length > 0 ? "changed" : "unchanged", changes };
    }
    const before = reviewed?.corridors[item.slug];
    if (!before) return { ...base, status: "nothing_to_compare", changes: [] };
    const changes = describeCorridorChanges(before, now.evidence);
    return { ...base, status: changes.length > 0 ? "changed" : "unchanged", changes };
  });
}

/**
 * The copy to save on "Mark as reviewed". Items that could not be checked keep
 * their previous saved values, so a failed request never overwrites them.
 */
export function nextReviewedSnapshot(
  items: readonly WatchlistItem[],
  reviewed: ReviewedSnapshot | null,
  current: ReadonlyMap<string, CurrentEvidence>,
  reviewedAt: Date,
): ReviewedSnapshot {
  const anchors: Record<string, AnchorEvidence> = {};
  const corridors: Record<string, CorridorEvidence> = {};
  for (const item of items) {
    const now = current.get(item.id);
    if (now?.kind === "anchor") {
      anchors[item.slug] = now.evidence;
    } else if (now?.kind === "corridor") {
      corridors[item.slug] = now.evidence;
    } else if (now === undefined || now.kind === "error") {
      if (item.type === "anchor" && reviewed?.anchors[item.slug]) {
        anchors[item.slug] = reviewed.anchors[item.slug]!;
      }
      if (item.type === "corridor" && reviewed?.corridors[item.slug]) {
        corridors[item.slug] = reviewed.corridors[item.slug]!;
      }
    }
    // "missing": no longer returned by the API, so nothing is kept for it.
  }
  return Object.freeze({
    version: 1,
    reviewedAt: reviewedAt.toISOString(),
    anchors: Object.freeze(anchors),
    corridors: Object.freeze(corridors),
  });
}
