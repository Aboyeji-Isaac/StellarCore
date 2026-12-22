"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/dashboard/Badge";
import { SectionEmpty, SectionError } from "@/components/dashboard/SectionStates";
import type { AnchorsApiResult } from "@/types/api/anchors";
import {
  groupAnchorsBySyncStatus,
  rawStatusLabel,
  visibleStatusBuckets,
  type SyncStatusBucketKey,
  type SyncStatusFilter,
} from "./logic";

const BUCKETS: Record<
  SyncStatusBucketKey,
  { tone: "positive" | "warning" | "negative" | "neutral"; description: string }
> = {
  LIVE: { tone: "positive", description: "Last sync succeeded." },
  DEGRADED: { tone: "warning", description: "Last sync completed with problems." },
  DOWN: { tone: "negative", description: "Last sync failed." },
  UNKNOWN: { tone: "neutral", description: "No sync result recorded." },
  UNEXPECTED: {
    tone: "neutral",
    description: "Status value outside LIVE, DEGRADED, DOWN and UNKNOWN, shown as received.",
  },
};

const FILTERS: readonly SyncStatusFilter[] = [
  "ALL",
  "LIVE",
  "DEGRADED",
  "DOWN",
  "UNKNOWN",
  "UNEXPECTED",
];

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]";

type Props = Readonly<{
  result: AnchorsApiResult;
  initialFilter?: SyncStatusFilter;
}>;

export function AnchorSyncStatusGroupsClient({ result, initialFilter = "ALL" }: Props) {
  const [activeFilter, setActiveFilter] = useState<SyncStatusFilter>(initialFilter);
  const anchors = result.status === 200 ? result.body.anchors : null;
  const grouped = useMemo(() => groupAnchorsBySyncStatus(anchors ?? []), [anchors]);

  return (
    <div className="mt-8 space-y-6">
      <p
        role="note"
        className="max-w-3xl rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--muted)]"
      >
        Each status is the <strong className="text-[var(--white)]">last synchronized state</strong>{" "}
        stored for the anchor, as returned by the public anchors API. It is not live uptime or
        current endpoint health.
      </p>

      {result.status !== 200 ? (
        <SectionError message={result.body.error.message} />
      ) : grouped.totalUniqueAnchors === 0 ? (
        <SectionEmpty message="No anchors are recorded in the public anchor directory." />
      ) : (
        <>
          <div
            role="group"
            aria-label="Filter anchors by last synchronized status"
            className="flex flex-wrap gap-2"
          >
            {FILTERS.map((filter) => {
              if (filter === "UNEXPECTED" && grouped.groups.UNEXPECTED.length === 0) return null;
              const count =
                filter === "ALL" ? grouped.totalUniqueAnchors : grouped.groups[filter].length;
              const pressed = activeFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => setActiveFilter(filter)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium uppercase tracking-wide ${FOCUS_RING} ${
                    pressed
                      ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--accent)]"
                      : "border-[var(--ghost)] text-[var(--muted)] hover:text-[var(--white)]"
                  }`}
                >
                  {filter === "ALL" ? "All" : filter} ({count})
                </button>
              );
            })}
          </div>

          {grouped.duplicateSlugs.length > 0 && (
            <p className="text-xs text-[var(--muted)]">
              Repeated anchor entries counted once: {grouped.duplicateSlugs.join(", ")}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {visibleStatusBuckets(grouped, activeFilter).map((bucket) => {
              const members = grouped.groups[bucket];
              return (
                <section
                  key={bucket}
                  aria-labelledby={`status-${bucket}`}
                  data-status-group={bucket}
                  className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h2 id={`status-${bucket}`} className="text-lg">
                      <Badge tone={BUCKETS[bucket].tone} label={bucket} />
                    </h2>
                    <span className="text-sm text-[var(--muted)]">
                      {members.length} {members.length === 1 ? "anchor" : "anchors"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[var(--muted)]">{BUCKETS[bucket].description}</p>
                  {members.length === 0 ? (
                    <p className="mt-4 text-sm text-[var(--muted)]">No anchors with this status.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-[var(--ghost)] text-sm">
                      {members.map((anchor) => (
                        <li key={anchor.slug} className="flex items-center justify-between gap-3 py-2">
                          <Link
                            href={`/anchors/${encodeURIComponent(anchor.slug)}`}
                            className={`underline underline-offset-4 ${FOCUS_RING}`}
                          >
                            {anchor.name}
                          </Link>
                          <span className="font-mono text-xs text-[var(--muted)]">
                            {bucket === "UNEXPECTED"
                              ? `status: ${rawStatusLabel(anchor.status)}`
                              : anchor.homeDomain}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
