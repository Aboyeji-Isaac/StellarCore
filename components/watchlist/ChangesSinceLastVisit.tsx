"use client";

import { useEffect, useMemo, useState } from "react";
import type { PublicAnchorSummary } from "@/types/api/anchors";
import type { PublicCorridor } from "@/types/api/corridors";
import {
  compareWithReviewed,
  formatUtc,
  nextReviewedSnapshot,
  type ItemReport,
  type ReviewedSnapshot,
} from "@/lib/watchlist/changeDetection";
import {
  buildCurrentEvidence,
  loadCorridorRateEvidence,
  MAX_CORRIDOR_RATE_CHECKS,
  type CorridorRateResult,
} from "@/lib/watchlist/currentEvidence";
import type { DirectoryResult } from "@/lib/watchlist/publicDirectories";
import { loadReviewedSnapshot, saveReviewedSnapshot } from "@/lib/watchlist/storage";
import type { WatchlistItem } from "@/lib/watchlist/types";

type Props = Readonly<{
  items: readonly WatchlistItem[];
  /** null while still loading. */
  anchors: DirectoryResult<PublicAnchorSummary> | null;
  corridors: DirectoryResult<PublicCorridor> | null;
}>;

const STATUS_TEXT: Readonly<Record<ItemReport["status"], string>> = {
  nothing_to_compare: "Nothing to compare yet.",
  unchanged: "No change in recorded evidence since your last review.",
  changed: "Changed since your last review:",
  could_not_check: "Could not check. Your saved copy is unchanged.",
  no_longer_listed: "No longer returned by the public API.",
};

/**
 * In-browser summary of what changed in saved items' recorded evidence since
 * the visitor last pressed "Mark as reviewed" (#776). No accounts, alerts or
 * background checks: it runs only while this page is open.
 */
export function ChangesSinceLastVisit({ items, anchors, corridors }: Props) {
  const [reviewed, setReviewed] = useState<ReviewedSnapshot | null>(null);
  const [rates, setRates] = useState<ReadonlyMap<string, CorridorRateResult> | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "unavailable" | null>(null);

  useEffect(() => {
    setReviewed(loadReviewedSnapshot());
  }, []);

  const corridorSlugs = useMemo(
    () => items.filter(({ type }) => type === "corridor").slice(0, MAX_CORRIDOR_RATE_CHECKS).map(({ slug }) => slug),
    [items],
  );
  const corridorKey = corridorSlugs.join(",");

  useEffect(() => {
    const controller = new AbortController();
    setRates(null);
    void Promise.all(
      corridorSlugs.map(async (slug) => [slug, await loadCorridorRateEvidence(slug, controller.signal)] as const),
    ).then((entries) => {
      if (!controller.signal.aborted) setRates(new Map(entries));
    });
    return () => controller.abort();
    // corridorKey stands for corridorSlugs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corridorKey]);

  if (items.length === 0) return null;

  const loading = anchors === null || corridors === null || rates === null;
  const current = loading ? null : buildCurrentEvidence(items, anchors, corridors, rates);
  const reports = current ? compareWithReviewed(items, reviewed, current) : [];

  const markReviewed = () => {
    if (!current) return;
    const next = nextReviewedSnapshot(items, reviewed, current, new Date());
    const stored = saveReviewedSnapshot(next);
    setSaveState(stored ? "saved" : "unavailable");
    if (stored) setReviewed(next);
  };

  return (
    <section
      className="mt-8 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6"
      aria-labelledby="changes-since-review-heading"
      data-watchlist-changes={loading ? "loading" : reviewed ? "compared" : "first-visit"}
    >
      <h2 id="changes-since-review-heading" className="text-lg">Changes since your last review</h2>
      <p className="mt-2 text-sm text-[var(--muted)]">
        {reviewed
          ? `Compared with the recorded evidence you marked as reviewed on ${formatUtc(reviewed.reviewedAt)}.`
          : "This is your first check, so there is nothing to compare yet. Mark the current values as reviewed to compare against them next time."}{" "}
        Your saved copy stays in this browser.
      </p>

      {loading ? (
        <p className="mt-4 text-sm text-[var(--muted)]" role="status">Checking saved items…</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {reports.map((report) => (
            <li key={report.id} className="rounded-md border border-[var(--ghost)] p-3" data-change-status={report.status}>
              <p className="text-sm text-[var(--white)]">
                {report.name}{" "}
                <span className="text-xs text-[var(--muted)]">({report.type})</span>
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">{STATUS_TEXT[report.status]}</p>
              {report.changes.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[var(--white)]">
                  {report.changes.map((change) => <li key={change}>{change}</li>)}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={markReviewed}
          disabled={loading}
          className="rounded-full border border-[var(--ghost)] px-4 py-2 text-xs uppercase tracking-wide text-[var(--white)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          Mark as reviewed
        </button>
        {saveState === "saved" ? (
          <p className="text-xs text-[var(--muted)]" role="status">Saved. Items that could not be checked keep their earlier values.</p>
        ) : null}
        {saveState === "unavailable" ? (
          <p className="text-xs text-[var(--warn)]" role="status">This browser did not allow saving, so nothing was changed.</p>
        ) : null}
      </div>
    </section>
  );
}
