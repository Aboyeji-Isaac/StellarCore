"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef } from "react";
import { formatEvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import {
  createRateHistoryLoader,
  type RateHistoryLoader,
} from "@/lib/rates/rateHistoryRequests";
import {
  initialRateHistoryPanelState,
  rateHistoryPanelReducer,
} from "@/lib/rates/rateHistoryPanelState";
import { describeStaleFallback } from "@/lib/rates/rateHistoryEvidence";
import {
  RATE_CHANGE_WINDOWS,
  summarizeRateChanges,
  type AnchorRateChange,
} from "@/lib/rates/rateChanges";
import type { PublicCorridor } from "@/types/api/corridors";
import type { PublicRateHistoryResponse } from "@/types/api/rateHistory";

type Props = Readonly<{
  corridors: readonly PublicCorridor[];
  selectedCorridorSlug: string;
  initialDays: number;
  initialHistory: PublicRateHistoryResponse | null;
  initialError?: string | null;
}>;

const NO_HISTORY_EVALUATED_AT = new Date(0).toISOString();

function formatTimestamp(value: string): string {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? formatEvidenceTimestamp(value) : "Unknown time";
}

export function RateChangesView({
  corridors,
  selectedCorridorSlug,
  initialDays,
  initialHistory,
  initialError = null,
}: Props) {
  const [panel, dispatch] = useReducer(
    rateHistoryPanelReducer,
    initialHistory ?? {
      corridor: {
        slug: selectedCorridorSlug,
        sourceAsset: "",
        sourceCountry: "",
        destinationAsset: "",
        destinationCountry: "",
      },
      evaluatedAt: NO_HISTORY_EVALUATED_AT,
      windowDays: initialDays,
      points: [],
    },
    initialRateHistoryPanelState,
  );
  const { displayed: history, selectedDays, loading, failure } = panel;
  const hasHistory = initialHistory !== null || history.evaluatedAt !== NO_HISTORY_EVALUATED_AT;
  const loaderRef = useRef<RateHistoryLoader | null>(null);

  useEffect(() => {
    const loader = createRateHistoryLoader({
      corridorSlug: selectedCorridorSlug,
      callbacks: {
        onSuccess: (data) => dispatch({ type: "refresh_succeeded", history: data }),
        onError: (message, days) =>
          dispatch({
            type: "refresh_failed",
            message,
            days,
            failedAt: new Date().toISOString(),
          }),
      },
    });
    loaderRef.current = loader;
    return () => {
      loader.dispose();
      if (loaderRef.current === loader) loaderRef.current = null;
    };
  }, [selectedCorridorSlug]);

  function handleWindowChange(days: number, force = false) {
    if (!force && days === selectedDays && hasHistory) return;
    dispatch({ type: "refresh_started", days });
    void loaderRef.current?.load(days);
  }

  const selectedCorridor = corridors.find((c) => c.slug === selectedCorridorSlug);
  const corridorLabel = selectedCorridor
    ? `${selectedCorridor.sourceAsset} (${selectedCorridor.sourceCountry}) → ${selectedCorridor.destinationAsset} (${selectedCorridor.destinationCountry})`
    : selectedCorridorSlug;

  const summary = summarizeRateChanges(history.points);
  const stale = describeStaleFallback(history);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4">
        <div className="min-w-0 max-w-full">
          <label
            htmlFor="rate-changes-corridor"
            className="block text-xs uppercase tracking-wide text-[var(--muted)]"
          >
            Reviewed corridor
          </label>
          <select
            id="rate-changes-corridor"
            className="mt-1 max-w-full rounded border border-[var(--ghost)] bg-[var(--black)] px-3 py-1.5 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            value={selectedCorridorSlug}
            onChange={(event) => {
              const nextSlug = event.target.value;
              if (nextSlug && nextSlug !== selectedCorridorSlug) {
                window.location.href = `/insights/rate-changes?corridor=${encodeURIComponent(nextSlug)}&days=${selectedDays}`;
              }
            }}
          >
            {corridors.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.sourceAsset} ({c.sourceCountry}) → {c.destinationAsset} ({c.destinationCountry}) [{c.slug}]
              </option>
            ))}
          </select>
        </div>

        <div>
          <span
            id="rate-changes-window-label"
            className="block text-xs uppercase tracking-wide text-[var(--muted)]"
          >
            Window
          </span>
          <div
            role="group"
            aria-labelledby="rate-changes-window-label"
            className="mt-1 inline-flex rounded-lg border border-[var(--ghost)] bg-[var(--black)] p-0.5"
          >
            {RATE_CHANGE_WINDOWS.map(({ label, days }) => {
              const active = selectedDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  aria-pressed={active}
                  aria-label={`View ${label} of recorded rate changes`}
                  onClick={() => handleWindowChange(days)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    active
                      ? "bg-[var(--surface)] text-[var(--white)]"
                      : "text-[var(--muted)] hover:text-[var(--white)]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {loading ? (
        <p
          role="status"
          aria-live="polite"
          data-testid="rate-changes-loading"
          className="text-sm text-[var(--muted)]"
        >
          Loading the {selectedDays}-day recorded rate history…
        </p>
      ) : null}

      {failure ? (
        <div
          role="alert"
          data-testid="rate-changes-refresh-error"
          className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] p-4 text-sm text-[var(--danger)]"
        >
          <p className="font-semibold">
            Request failed: could not load the {failure.requestedDays}-day recorded
            history. This is a read failure, not an absence of recorded rates.
          </p>
          <p className="mt-1 text-xs">
            {hasHistory
              ? `The results below still describe the last successful ${history.windowDays}-day response.`
              : "No history response has been loaded yet."}
          </p>
          <button
            type="button"
            onClick={() => handleWindowChange(failure.requestedDays, true)}
            className="mt-2 rounded border border-[color-mix(in_srgb,var(--danger)_40%,transparent)] px-2.5 py-1 text-xs text-[var(--white)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!hasHistory ? (
        <div
          role="alert"
          data-testid="rate-changes-initial-error"
          className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] p-4 text-sm text-[var(--danger)]"
        >
          <p>
            Unable to load recorded rate history{initialError ? ": a read failure occurred." : "."}
            {" "}No changes are shown because no history response was loaded.
          </p>
          {!failure ? (
            <button
              type="button"
              onClick={() => handleWindowChange(initialDays, true)}
              className="mt-2 rounded border border-[color-mix(in_srgb,var(--danger)_40%,transparent)] px-2.5 py-1 text-xs text-[var(--white)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              Retry request
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {stale.kind !== "fresh" ? (
            <div
              role="status"
              data-testid="rate-changes-stale"
              className="rounded-lg border border-dashed border-[color-mix(in_srgb,var(--warn)_55%,transparent)] bg-[color-mix(in_srgb,var(--warn)_8%,transparent)] p-4 text-xs text-[var(--warn)]"
            >
              <p className="font-medium">
                Stale fallback: these changes come from a saved older copy of the{" "}
                {history.windowDays}-day recorded history, not a fresh read.
              </p>
              <p className="mt-1">
                {stale.kind === "stale" ? (
                  <>
                    Copy generated{" "}
                    <time dateTime={stale.generatedAt}>
                      {formatTimestamp(stale.generatedAt)}
                    </time>{" "}
                    from a history evaluated{" "}
                    <time dateTime={history.evaluatedAt}>
                      {formatTimestamp(history.evaluatedAt)}
                    </time>
                    .
                  </>
                ) : (
                  "The fallback metadata is missing or malformed, so its generation time cannot be confirmed."
                )}
              </p>
            </div>
          ) : null}

          <section
            aria-labelledby="rate-changes-result-heading"
            data-testid="rate-changes-result"
            className="min-w-0 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ghost)] pb-4">
              <h3
                id="rate-changes-result-heading"
                className="min-w-0 break-words text-xl text-[var(--white)] display-font"
              >
                {corridorLabel}
              </h3>
              <p className="text-xs text-[var(--muted)]">
                <span className="font-medium text-[var(--white)]">{history.windowDays}-day</span>{" "}
                window · evaluated{" "}
                <time dateTime={history.evaluatedAt}>
                  {formatTimestamp(history.evaluatedAt)}
                </time>
              </p>
            </div>

            {summary.anchors.length === 0 ? (
              <p
                role="status"
                data-testid="rate-changes-empty"
                className="py-8 text-center text-sm text-[var(--muted)]"
              >
                No recorded rate observations were returned for this corridor in the{" "}
                {history.windowDays}-day window. Nothing is inferred as zero.
              </p>
            ) : (
              <>
                <p
                  data-testid="rate-changes-counts"
                  className="mt-4 text-xs leading-relaxed text-[var(--muted)]"
                >
                  Anchors with a usable comparison:{" "}
                  <span className="text-[var(--white)]">{summary.comparedCount}</span>.
                  Anchors with not enough evidence:{" "}
                  <span className="text-[var(--white)]">{summary.insufficientCount}</span>.
                  Duplicate observations seen in more than one snapshot and counted once:{" "}
                  <span className="text-[var(--white)]">{summary.duplicateObservationsIgnored}</span>.
                  Observations with a different source amount not compared:{" "}
                  <span className="text-[var(--white)]">{summary.excludedDifferentSourceAmount}</span>.
                </p>

                <ul className="mt-4 space-y-4" aria-label="Recorded rate changes by anchor">
                  {summary.anchors.map((item) => (
                    <AnchorRateChangeCard key={item.anchor.slug} item={item} />
                  ))}
                </ul>
              </>
            )}

            <p className="mt-5 border-t border-[var(--ghost)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
              Comparisons use only recorded observations from this corridor and window.
              Each anchor is compared only with its own earlier rates, and only
              observations with the same source amount are compared. Values are exact
              decimal differences between the first and last usable observations;
              they are not a forecast, rating or recommendation.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function AnchorRateChangeCard({ item }: Readonly<{ item: AnchorRateChange }>) {
  const headingId = `rate-change-${item.anchor.slug}`;
  return (
    <li
      data-testid={`rate-change-${item.anchor.slug}`}
      className="min-w-0 rounded border border-[var(--ghost)] p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4
          id={headingId}
          className="min-w-0 break-words text-base text-[var(--white)] display-font"
        >
          <Link
            href={`/anchors/${item.anchor.slug}`}
            className="underline underline-offset-4 hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
          >
            {item.anchor.name}
          </Link>
        </h4>
        <p className="text-xs text-[var(--muted)]">
          {item.state === "compared" ? "Compared" : "Not enough evidence"}
        </p>
      </div>

      {item.state === "insufficient" ? (
        <div data-testid={`rate-change-${item.anchor.slug}-insufficient`} className="mt-3 text-sm">
          <p className="text-[var(--white)]">There is not enough evidence to compare recorded rates.</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
            Fewer than two usable observations with the same source amount were
            recorded for this anchor in the window. No difference or percentage is
            shown.
          </p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Usable observations: {item.usedCount}
            {item.sourceAmount ? ` with source amount ${item.sourceAmount}` : ""}.
            {item.excludedDifferentSourceAmount > 0
              ? ` ${item.excludedDifferentSourceAmount} observation${item.excludedDifferentSourceAmount === 1 ? "" : "s"} with a different source amount ${item.excludedDifferentSourceAmount === 1 ? "was" : "were"} not compared.`
              : ""}
            {item.duplicatesIgnored > 0
              ? ` ${item.duplicatesIgnored} duplicate observation${item.duplicatesIgnored === 1 ? "" : "s"} seen in more than one snapshot ${item.duplicatesIgnored === 1 ? "was" : "were"} counted once.`
              : ""}
          </p>
        </div>
      ) : (
        <div className="mt-3 min-w-0">
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-[var(--muted)]">First recorded rate</dt>
              <dd className="mt-1 break-all font-mono text-sm text-[var(--white)]">
                {item.first.rate}
              </dd>
              <dd className="mt-0.5 text-[var(--muted)]">
                <time dateTime={item.first.capturedAt}>
                  {formatTimestamp(item.first.capturedAt)}
                </time>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[var(--muted)]">Last recorded rate</dt>
              <dd className="mt-1 break-all font-mono text-sm text-[var(--white)]">
                {item.last.rate}
              </dd>
              <dd className="mt-0.5 text-[var(--muted)]">
                <time dateTime={item.last.capturedAt}>
                  {formatTimestamp(item.last.capturedAt)}
                </time>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[var(--muted)]">Recorded change</dt>
              <dd className="mt-1 break-words text-sm text-[var(--white)]">
                {item.difference.direction === "higher"
                  ? "Higher"
                  : item.difference.direction === "lower"
                    ? "Lower"
                    : "No change"}
              </dd>
              <dd className="mt-0.5 break-all font-mono text-xs text-[var(--white)]">
                {item.difference.amount} ({item.difference.percentage})
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
            Source amount used for comparison: {item.sourceAmount}. Observations
            used: {item.usedCount}.
            {item.excludedDifferentSourceAmount > 0
              ? ` ${item.excludedDifferentSourceAmount} observation${item.excludedDifferentSourceAmount === 1 ? "" : "s"} with a different source amount ${item.excludedDifferentSourceAmount === 1 ? "was" : "were"} not compared.`
              : ""}
            {item.duplicatesIgnored > 0
              ? ` ${item.duplicatesIgnored} duplicate observation${item.duplicatesIgnored === 1 ? "" : "s"} seen in more than one snapshot ${item.duplicatesIgnored === 1 ? "was" : "were"} counted once.`
              : ""}
          </p>
        </div>
      )}
    </li>
  );
}
