
"use client";

import { formatEvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import { useEffect, useId, useReducer, useRef, useState } from "react";
import { RateValue } from "@/components/ui/RateValue";
import { formatRateTick } from "@/lib/rates/formatting";
import { rateUnit, shortRateWithUnit, type RateUnitCorridor } from "@/lib/rates/rateUnit";
import {
  createRateHistoryLoader,
  type RateHistoryLoader,
} from "@/lib/rates/rateHistoryRequests";
import {
  describeDataAge,
  initialRateHistoryPanelState,
  rateHistoryPanelReducer,
} from "@/lib/rates/rateHistoryPanelState";
import {
  downloadCsvFile,
  historyCsvFilename,
  historyToCsv,
} from "@/lib/rates/historyCsv";
import {
  classifyHistoryPoints,
  describeDuration,
  describeStaleFallback,
  type StaleFallbackDisclosure,
} from "@/lib/rates/rateHistoryEvidence";
import type {
  PublicRateHistoryPoint,
  PublicRateHistoryResponse,
} from "@/types/api/rateHistory";
import { GAP_THRESHOLD_MS } from "@/constants/rates";

type Props = Readonly<{
  corridorSlug: string;
  initialHistory: PublicRateHistoryResponse;
}>;

const TIMEFRAME_OPTIONS = [
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
] as const;

const SVG_WIDTH = 800;
const SVG_HEIGHT = 280;
const PADDING = { top: 25, right: 30, bottom: 45, left: 65 };
const CHART_WIDTH = SVG_WIDTH - PADDING.left - PADDING.right;
const CHART_HEIGHT = SVG_HEIGHT - PADDING.top - PADDING.bottom;

export function CorridorRateHistoryChart({
  corridorSlug,
  initialHistory,
}: Props) {
  const chartId = useId();
  const [panel, dispatch] = useReducer(
    rateHistoryPanelReducer,
    initialHistory,
    initialRateHistoryPanelState,
  );

  // `history` is always the latest successful response; a failed refresh retains it.
  const { displayed: history, selectedDays, loading, failure } = panel;
  const displayedDays = history.windowDays;
  const unit = rateUnit(history.corridor);
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const loaderRef = useRef<RateHistoryLoader | null>(null);

  useEffect(() => {
    const loader = createRateHistoryLoader({
      corridorSlug,
      callbacks: {
        onSuccess: (data) => {
          dispatch({ type: "refresh_succeeded", history: data });
        },
        onError: (message, days) => {
          dispatch({
            type: "refresh_failed",
            message,
            days,
            failedAt: new Date().toISOString(),
          });
        },
      },
    });

    loaderRef.current = loader;

    return () => {
      loader.dispose();

      if (loaderRef.current === loader) {
        loaderRef.current = null;
      }
    };
  }, [corridorSlug]);

  function handleTimeframeChange(days: number) {
    if (days === selectedDays) return;

    dispatch({ type: "refresh_started", days });
    setHoveredPointIndex(null);

    // The loader aborts in-flight requests so only the latest selection can update the chart.
    void loaderRef.current?.load(days);
  }

  function handleExportCsv() {
    if (loading || !history.points.length) return;
    try {
      const csv = historyToCsv(corridorSlug, history);
      const filename = historyCsvFilename(
        corridorSlug,
        displayedDays,
        Boolean(history.degraded),
      );
      downloadCsvFile(filename, csv);
      setExportStatus(`Downloaded ${filename}`);
    } catch {
      setExportStatus("The CSV export failed. Please try again.");
    }
  }

  const classification = classifyHistoryPoints(history.points);
  const validPoints = [...classification.plottable].sort((a, b) => {
    if (a.time !== b.time) return a.time - b.time;
    return a.originalIndex - b.originalIndex;
  });
  const unplottedPoints = classification.unplottedIndices.map(
    (index) => history.points[index]!,
  );
  const staleFallback = describeStaleFallback(history);
  const storedSnapshotCount = history.snapshotCount ?? history.points.length;
  const showsSelection =
    history.thinned === true && storedSnapshotCount > history.points.length;
  const selectionNoteId = `${chartId}-selection-note`;

  const evaluatedAtTime = new Date(history.evaluatedAt).getTime();
  const minWindowTime =
    evaluatedAtTime - displayedDays * 24 * 60 * 60 * 1000;

  const minTime =
    validPoints.length > 0
      ? Math.min(minWindowTime, validPoints[0]!.time)
      : minWindowTime;

  const maxTime = Math.max(
    evaluatedAtTime,
    validPoints.length > 0
      ? validPoints[validPoints.length - 1]!.time
      : minWindowTime + 1,
  );

  const timeSpan = Math.max(maxTime - minTime, 1);

  const rates = validPoints.map((point) => point.rate);
  const minRate = rates.length > 0 ? Math.min(...rates) : 0;
  const maxRate = rates.length > 0 ? Math.max(...rates) : 1;
  const ratePadding =
    (maxRate - minRate) * 0.1 ||
    (minRate > 0 ? minRate * 0.05 : 0.01);

  const yMin = Math.max(0, minRate - ratePadding);
  const yMax = maxRate + ratePadding;
  const rateSpan = Math.max(yMax - yMin, 0.000001);

  function getX(time: number): number {
    return PADDING.left + ((time - minTime) / timeSpan) * CHART_WIDTH;
  }

  function getY(rate: number): number {
    return (
      PADDING.top +
      (1 - (rate - yMin) / rateSpan) * CHART_HEIGHT
    );
  }

  // Segment creation respects gaps between observations.
  const segments: Array<
    Array<{ x: number; y: number; originalIndex: number }>
  > = [];

  let currentSegment: Array<{
    x: number;
    y: number;
    originalIndex: number;
  }> = [];

  for (let i = 0; i < validPoints.length; i++) {
    const point = validPoints[i]!;
    const previous = validPoints[i - 1];

    if (
      previous &&
      point.time - previous.time > GAP_THRESHOLD_MS
    ) {
      if (currentSegment.length > 0) {
        segments.push(currentSegment);
        currentSegment = [];
      }
    }

    currentSegment.push({
      x: getX(point.time),
      y: getY(point.rate),
      originalIndex: point.originalIndex,
    });
  }

  if (currentSegment.length > 0) {
    segments.push(currentSegment);
  }

  const activePoint =
    hoveredPointIndex !== null && history.points[hoveredPointIndex]
      ? history.points[hoveredPointIndex]
      : null;

  const yTicks = [
    { value: yMax, label: formatRateTick(yMax) },
    {
      value: (yMin + yMax) / 2,
      label: formatRateTick((yMin + yMax) / 2),
    },
    { value: yMin, label: formatRateTick(yMin) },
  ];

  const xTicks = [
    {
      time: minTime,
      label: new Date(minTime).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    },
    {
      time: minTime + timeSpan / 2,
      label: new Date(minTime + timeSpan / 2).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    },
    {
      time: maxTime,
      label: new Date(maxTime).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    },
  ];

  return (
    <section
      aria-labelledby="rate-history-heading"
      className="mt-10"
      data-testid="corridor-rate-history-section"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Rate timeline</p>
          <h2
            id="rate-history-heading"
            className="mt-2 text-2xl display-font"
          >
            Historical rate chart
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="sr-only">Select history window:</span>
          <div
            role="group"
            aria-label="Timeframe selection"
            className="inline-flex rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-1 text-xs"
          >
            {TIMEFRAME_OPTIONS.map((option) => (
              <button
                key={option.days}
                type="button"
                onClick={() => handleTimeframeChange(option.days)}
                aria-pressed={selectedDays === option.days}
                className={`rounded px-3 py-1 font-medium transition-colors ${
                  selectedDays === option.days
                    ? "bg-[var(--ghost)] text-[var(--white)]"
                    : "text-[var(--muted)] hover:text-[var(--white)]"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            disabled={loading || !history.points.length}
            className="rounded bg-[var(--accent)] px-4 py-2 font-medium text-sm text-[var(--black)] hover:bg-[color:mix(in_srgb,var(--accent)_10%,var(--black))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            title="Export rate history CSV"
          >
            Export CSV
          </button>
        </div>
        <div aria-live="polite" role="status" className="sr-only">
          {exportStatus}
        </div>

      <div
        aria-busy={loading}
        className="mt-5 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ghost)] pb-4 text-xs text-[var(--muted)]">
          <div className="flex items-center gap-4">
            <span>
              <strong className="font-medium text-[var(--white)]">
                {history.points.length}
              </strong>{" "}
              {showsSelection ? (
                <>
                  of{" "}
                  <strong className="font-medium text-[var(--white)]">
                    {storedSnapshotCount}
                  </strong>{" "}
                  snapshots shown
                </>
              ) : history.points.length === 1 ? (
                "snapshot"
              ) : (
                "snapshots"
              )}
            </span>

            <span>
              <strong className="font-medium text-[var(--white)]">
                {validPoints.length}
              </strong>{" "}
              median {validPoints.length === 1 ? "point" : "points"}
            </span>

            <span className="rounded bg-[var(--ghost)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
              Gaps preserved honestly
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span data-testid="rate-history-displayed-window">
              Showing {displayedDays}-day window · evaluated{" "}
              <time dateTime={history.evaluatedAt}>
                {formatEvidenceTimestamp(history.evaluatedAt)}
              </time>
            </span>

            {loading ? (
              <span className="text-[var(--muted)]">
                Loading {selectedDays}-day window...
              </span>
            ) : null}
          </div>
        </div>

        {showsSelection ? (
          <p
            id={selectionNoteId}
            data-testid="rate-history-selection-note"
            className="mt-4 rounded border border-[var(--ghost)] p-3 text-xs text-[var(--muted)]"
          >
            <span className="font-medium text-[var(--white)]">
              Showing a selection: {history.points.length} of{" "}
              {storedSnapshotCount} stored snapshots in this window.
            </span>{" "}
            Snapshots are chosen at even time intervals and always include the
            first and last. Each point is a real stored snapshot with its
            recorded values; nothing is averaged.
          </p>
        ) : null}

        <StaleFallbackNotice
          disclosure={staleFallback}
          evaluatedAt={history.evaluatedAt}
          windowDays={displayedDays}
        />

        {failure ? (
          <div
            role="alert"
            data-testid="rate-history-refresh-failure"
            className="mt-4 rounded border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] p-4 text-sm text-[var(--danger)]"
          >
            <p>
              Could not refresh the {failure.requestedDays}-day history:{" "}
              {failure.message}
            </p>

            <p className="mt-1 text-xs">
              Still showing the last successful {displayedDays}-day
              history, evaluated{" "}
              {formatEvidenceTimestamp(history.evaluatedAt)} (
              {describeDataAge(
                history.evaluatedAt,
                new Date(failure.failedAt),
              )}{" "}
              when the refresh failed). Select a window to try again.
            </p>
          </div>
        ) : null}

        {classification.presentation === "no_snapshots" ? (
          <div
            role="status"
            data-testid="rate-history-no-snapshots"
            className="py-12 text-center text-sm text-[var(--muted)]"
          >
            <p>
              No historical rate snapshots were returned for the{" "}
              {displayedDays}-day window.
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Rates are plotted only when independent anchors quote on this
              corridor.
            </p>
          </div>
        ) : classification.presentation === "no_published_median" ? (
          <div data-testid="rate-history-no-published-median" className="mt-4">
            <div
              role="status"
              className="rounded border border-[var(--ghost)] p-4 text-sm text-[var(--muted)]"
            >
              <p className="text-[var(--white)]">
                {classification.snapshotCount} stored{" "}
                {classification.snapshotCount === 1 ? "snapshot" : "snapshots"}{" "}
                in the {displayedDays}-day window, but none has a published
                median rate to plot.
              </p>
              <p className="mt-1 text-xs">
                A median is published only when enough fresh, independent
                anchor sources quote on this corridor at the same snapshot.
                These snapshots are recorded; they did not meet that
                requirement
                {classification.invalidCount > 0
                  ? `, and ${classification.invalidCount} carried median data that could not be read as a rate`
                  : ""}
                .
              </p>
            </div>
            <UnplottedSnapshotList
              points={unplottedPoints}
              corridor={history.corridor}
              heading="Stored snapshots without a published median"
              defaultOpen
            />
          </div>
        ) : (
          <div className="mt-4">
            <figure className="relative">
              <p
                data-testid="rate-history-axis-unit"
                className="mb-2 text-xs text-[var(--muted)]"
              >
                Vertical axis: median rate in {unit}
              </p>
              <svg
                aria-label={`Historical rate chart for ${corridorSlug} over the past ${displayedDays} days, in ${unit}`}
                role="img"
                aria-describedby={showsSelection ? selectionNoteId : undefined}
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                className="h-auto w-full overflow-visible select-none"
              >
                <defs>
                  <linearGradient
                    id={`${chartId}-area-grad`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor="var(--accent)"
                      stopOpacity="0.18"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--accent)"
                      stopOpacity="0.0"
                    />
                  </linearGradient>
                </defs>

                {/* Horizontal grid lines and Y ticks */}
                {yTicks.map((tick, index) => {
                  const y = getY(tick.value);

                  return (
                    <g key={index}>
                      <line
                        x1={PADDING.left}
                        y1={y}
                        x2={SVG_WIDTH - PADDING.right}
                        y2={y}
                        stroke="var(--ghost)"
                        strokeDasharray="4,4"
                      />

                      <text
                        x={PADDING.left - 10}
                        y={y + 4}
                        textAnchor="end"
                        fill="var(--muted)"
                        fontSize="11"
                        fontFamily="var(--sans)"
                      >
                        {tick.label}
                      </text>
                    </g>
                  );
                })}

                {/* X ticks and vertical guides */}
                {xTicks.map((tick, index) => {
                  const x = getX(tick.time);

                  return (
                    <g key={index}>
                      <line
                        x1={x}
                        y1={PADDING.top}
                        x2={x}
                        y2={SVG_HEIGHT - PADDING.bottom}
                        stroke="var(--ghost)"
                        strokeDasharray="2,4"
                      />

                      <text
                        x={x}
                        y={SVG_HEIGHT - PADDING.bottom + 20}
                        textAnchor="middle"
                        fill="var(--muted)"
                        fontSize="11"
                        fontFamily="var(--sans)"
                      >
                        {tick.label}
                      </text>
                    </g>
                  );
                })}

                {/* Line segments and area under each line */}
                {segments.map((segment, segmentIndex) => {
                  if (segment.length === 0) return null;

                  const lineD = segment.reduce(
                    (accumulator, point, index) =>
                      `${accumulator} ${
                        index === 0 ? "M" : "L"
                      } ${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
                    "",
                  );

                  const firstPoint = segment[0]!;
                  const lastPoint = segment[segment.length - 1]!;
                  const bottomY = PADDING.top + CHART_HEIGHT;

                  const areaD = `${lineD} L ${lastPoint.x.toFixed(
                    2,
                  )} ${bottomY} L ${firstPoint.x.toFixed(2)} ${bottomY} Z`;

                  return (
                    <g key={segmentIndex}>
                      <path
                        d={areaD}
                        fill={`url(#${chartId}-area-grad)`}
                        pointerEvents="none"
                      />

                      <path
                        d={lineD}
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  );
                })}

                {/* Point markers and hover target zones */}
                {validPoints.map((point, index) => {
                  const cx = getX(point.time);
                  const cy = getY(point.rate);
                  const isHovered =
                    hoveredPointIndex === point.originalIndex;

                  return (
                    <g key={index}>
                      {/* Invisible larger target for easier interaction */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r="12"
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() =>
                          setHoveredPointIndex(point.originalIndex)
                        }
                        onMouseLeave={() => setHoveredPointIndex(null)}
                        onFocus={() =>
                          setHoveredPointIndex(point.originalIndex)
                        }
                        onBlur={() => setHoveredPointIndex(null)}
                        tabIndex={0}
                        aria-label={`Snapshot on ${formatEvidenceTimestamp(point.point.timestamp)}: median rate ${
                          point.point.medianRate === null
                            ? "unavailable"
                            : shortRateWithUnit(point.point.medianRate, history.corridor)
                        }`}
                      />

                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHovered ? 6 : 3.5}
                        fill={
                          isHovered ? "var(--white)" : "var(--accent)"
                        }
                        stroke="var(--black)"
                        strokeWidth="2"
                        className="pointer-events-none transition-all duration-150"
                      />
                    </g>
                  );
                })}
              </svg>

              <figcaption className="sr-only">
                Chart showing {validPoints.length} median rate snapshots for{" "}
                {corridorSlug} over {displayedDays} days, in {unit}
                {showsSelection
                  ? `, selected at even time intervals from ${storedSnapshotCount} stored snapshots`
                  : ""}
                .
              </figcaption>
            </figure>

            {/* Active inspection tooltip / card */}
            <div
              className={`mt-4 rounded-md border p-4 transition-colors ${
                activePoint
                  ? "border-[var(--accent)] bg-[var(--surface)]"
                  : "border-[var(--ghost)] bg-[color-mix(in_srgb,var(--line-base)_2%,transparent)]"
              }`}
            >
              {activePoint ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ghost)] pb-2 text-xs">
                    <span className="font-medium text-[var(--white)]">
                      {formatEvidenceTimestamp(activePoint.timestamp)}
                    </span>

                    <span
                      className="rounded px-2 py-0.5 text-[11px] uppercase tracking-wide"
                      style={{
                        backgroundColor:
                          activePoint.state === "healthy"
                            ? "rgba(21, 221, 128, 0.15)"
                            : "var(--ghost)",
                        color:
                          activePoint.state === "healthy"
                            ? "var(--accent)"
                            : "var(--muted)",
                      }}
                    >
                      {activePoint.state === "healthy"
                        ? "Healthy Median"
                        : "Insufficient Fresh Sources"}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
                        Median Rate
                      </p>
                      <p
                        className="text-lg font-medium text-[var(--white)] display-font"
                      >
                        {activePoint.medianRate === null ? (
                          "Unavailable"
                        ) : (
                          <RateValue
                            rate={activePoint.medianRate}
                            corridor={history.corridor}
                          />
                        )}
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
                        Sources
                      </p>
                      <p className="text-sm text-[var(--white)]">
                        {activePoint.freshSourceCount} fresh (
                        {activePoint.sourceCount} total)
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
                        Observations
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        {activePoint.observations
                          .map((observation) =>
                            `${observation.anchor.name} (${shortRateWithUnit(observation.rate, history.corridor)})`,
                          )
                          .join(", ")}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="py-1 text-center text-xs text-[var(--muted)]">
                  Hover or focus on any rate point in the timeline to inspect
                  detailed snapshot observations.
                </p>
              )}
            </div>

            {unplottedPoints.length > 0 ? (
              <UnplottedSnapshotList
                points={unplottedPoints}
                corridor={history.corridor}
                heading={`${unplottedPoints.length} stored ${
                  unplottedPoints.length === 1 ? "snapshot" : "snapshots"
                } not plotted (no published median)`}
              />
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

function formatTimestamp(value: string): string {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? formatEvidenceTimestamp(value) : "Unknown time";
}

/**
 * Discloses that the displayed history is a last-known-good fallback served
 * while the database was unavailable. Derived only from `history.degraded`, so
 * it stays visible when a later refresh fails and this response is retained.
 */
function StaleFallbackNotice({
  disclosure,
  evaluatedAt,
  windowDays,
}: Readonly<{
  disclosure: StaleFallbackDisclosure;
  evaluatedAt: string;
  windowDays: number;
}>) {
  if (disclosure.kind === "fresh") return null;

  return (
    <div
      role="status"
      aria-labelledby="rate-history-stale-heading"
      data-testid="rate-history-stale-fallback"
      data-stale-kind={disclosure.kind}
      className="mt-4 rounded border border-[color-mix(in_srgb,var(--caution)_35%,transparent)] bg-[color-mix(in_srgb,var(--caution)_8%,transparent)] p-4 text-sm text-[var(--caution)]"
    >
      <p id="rate-history-stale-heading" className="font-medium">
        Stale fallback: showing a previously saved {windowDays}-day history
      </p>
      <p className="mt-1 text-xs">
        The history database was temporarily unavailable, so this is the last
        successfully generated copy of this window, not a fresh read.
      </p>
      {disclosure.kind === "stale" ? (
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          <div>
            <dt className="inline">Originally evaluated: </dt>
            <dd className="inline text-[var(--white)]">
              <time dateTime={evaluatedAt}>{formatTimestamp(evaluatedAt)}</time>
            </dd>
          </div>
          <div>
            <dt className="inline">Fallback copy generated: </dt>
            <dd className="inline text-[var(--white)]">
              <time dateTime={disclosure.generatedAt}>
                {formatTimestamp(disclosure.generatedAt)}
              </time>
            </dd>
          </div>
          <div>
            <dt className="inline">Latest source capture: </dt>
            <dd className="inline text-[var(--white)]">
              {disclosure.latestSourceCapturedAt ? (
                <time dateTime={disclosure.latestSourceCapturedAt}>
                  {formatTimestamp(disclosure.latestSourceCapturedAt)}
                </time>
              ) : (
                "None recorded"
              )}
            </dd>
          </div>
          <div>
            <dt className="inline">Age when served: </dt>
            <dd className="inline text-[var(--white)]">
              {disclosure.snapshotAgeMs === null
                ? "Unknown"
                : describeDuration(disclosure.snapshotAgeMs)}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-2 text-xs">
          The fallback metadata is missing or malformed, so the generation and
          capture times of this copy cannot be confirmed. Originally evaluated{" "}
          <time dateTime={evaluatedAt}>{formatTimestamp(evaluatedAt)}</time>.
        </p>
      )}
      <p className="mt-2 text-[11px] text-[var(--muted)]">
        Times above describe when the data was generated or captured, not your
        current viewing time.
      </p>
    </div>
  );
}

/** Keyboard-accessible disclosure of recorded snapshots that are not plotted. */
function UnplottedSnapshotList({
  points,
  corridor,
  heading,
  defaultOpen = false,
}: Readonly<{
  points: readonly PublicRateHistoryPoint[];
  corridor: RateUnitCorridor;
  heading: string;
  defaultOpen?: boolean;
}>) {
  return (
    <details
      open={defaultOpen}
      data-testid="rate-history-unplotted-snapshots"
      className="mt-4 rounded border border-[var(--ghost)] p-3 text-xs text-[var(--muted)]"
    >
      <summary className="cursor-pointer font-medium text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
        {heading}
      </summary>
      <ul className="mt-3 space-y-3">
        {points.map((point, index) => (
          <li
            key={`${point.timestamp}-${index}`}
            className="border-t border-[var(--ghost)] pt-2 first:border-0 first:pt-0"
          >
            <p className="text-[var(--white)]">
              <time dateTime={point.timestamp}>
                {formatTimestamp(point.timestamp)}
              </time>
            </p>
            <p className="mt-0.5">
              Median:{" "}
              {point.medianRate === null
                ? "Not published"
                : "Unreadable median value"}{" "}
              · State:{" "}
              {point.state === "healthy"
                ? "Healthy"
                : point.state === "insufficient_fresh_sources"
                  ? "Insufficient fresh sources"
                  : "Unrecognised"}{" "}
              · {point.freshSourceCount} fresh of {point.sourceCount} sources
            </p>
            <p className="mt-0.5 break-words">
              Observations:{" "}
              {point.observations.length === 0
                ? "None recorded"
                : point.observations
                    .map(
                      (observation) =>
                        `${observation.anchor.name} (${shortRateWithUnit(observation.rate, corridor)})`,
                    )
                    .join(", ")}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}
