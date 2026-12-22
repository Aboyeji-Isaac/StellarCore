import Link from "next/link";
import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import type {
  PublicReputationListResponse,
  PublicReputationState,
} from "@/types/api/reputation";
import {
  auditReputationMetricAvailability,
  REPUTATION_METRIC_KEYS,
  type MetricField,
  type ReputationMetricKey,
} from "./logic";

const METRIC_LABELS: Readonly<Record<ReputationMetricKey, string>> = {
  fillRate7d: "Fill rate, 7 days",
  fillRate30d: "Fill rate, 30 days",
  fillRate90d: "Fill rate, 90 days",
  settleP50Ms: "Settlement p50 (ms)",
  settleP95Ms: "Settlement p95 (ms)",
  slippageP50: "Slippage p50",
  slippageP95: "Slippage p95",
};

const STATE_LABELS: Readonly<Record<PublicReputationState, string>> = {
  established: "Established",
  insufficient_evidence: "Insufficient evidence",
  not_evaluated: "Not evaluated",
};

function describeField({ presence, rawValue }: MetricField): string {
  if (presence === "PRESENT") return `Present (${rawValue})`;
  return presence === "NULL" ? "No value" : "Metrics unavailable";
}

type Props = Readonly<{
  response: PublicReputationListResponse | null;
  error?: string | null;
}>;

export function MetricAvailabilityView({ response, error = null }: Props) {
  if (response === null) {
    return (
      <div
        role="alert"
        data-testid="metric-availability-error"
        className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] p-5 text-sm text-[var(--danger)]"
      >
        {error ?? "Unable to load reputation."} This is a read failure. It does not
        mean that metrics are missing.
      </div>
    );
  }

  const { rows, aggregateCounts, totalAnchors } =
    auditReputationMetricAvailability(response.reputation);

  return (
    <div className="space-y-8">
      {response.degraded ? (
        <div
          role="status"
          data-testid="metric-availability-stale"
          className="rounded-lg border border-[color-mix(in_srgb,var(--caution)_35%,transparent)] bg-[color-mix(in_srgb,var(--caution)_8%,transparent)] p-4 text-sm text-[var(--caution)]"
        >
          Stale copy: these results were saved at{" "}
          <EvidenceTimestamp value={response.degraded.generatedAt} /> and are not a
          fresh read.
        </div>
      ) : null}

      {totalAnchors === 0 ? (
        <p
          role="status"
          data-testid="metric-availability-empty"
          className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]"
        >
          The reputation list is empty, so there are no metrics to check.
        </p>
      ) : (
        <>
          <section aria-labelledby="metric-totals-heading">
            <h2 id="metric-totals-heading" className="text-xl">
              Anchors with a value for each metric
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {REPUTATION_METRIC_KEYS.map((key) => (
                <div
                  key={key}
                  className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4"
                >
                  <dt className="text-xs text-[var(--muted)]">{METRIC_LABELS[key]}</dt>
                  <dd className="mt-1 text-lg text-[var(--white)]">
                    {aggregateCounts[key]} of {totalAnchors}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="metric-anchors-heading">
            <h2 id="metric-anchors-heading" className="text-xl">
              Metrics by anchor
            </h2>
            <div
              role="region"
              aria-label="Metric availability table"
              tabIndex={0}
              className="mt-4 overflow-x-auto rounded-lg border border-[var(--ghost)] bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              <table className="w-full min-w-[960px] border-collapse text-left text-sm">
                <caption className="sr-only">
                  Availability of each published reputation metric
                </caption>
                <thead>
                  <tr className="border-b border-[var(--ghost)] text-xs text-[var(--muted)]">
                    <th scope="col" className="px-3 py-3 font-medium">Anchor</th>
                    <th scope="col" className="px-3 py-3 font-medium">Evidence state</th>
                    <th scope="col" className="px-3 py-3 font-medium">Computed</th>
                    {REPUTATION_METRIC_KEYS.map((key) => (
                      <th key={key} scope="col" className="px-3 py-3 font-medium">
                        {METRIC_LABELS[key]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.anchorSlug}
                      className="border-b border-[var(--ghost)] align-top last:border-0"
                    >
                      <th scope="row" className="px-3 py-3 font-medium text-[var(--white)]">
                        <Link
                          href={`/anchors/${encodeURIComponent(row.anchorSlug)}`}
                          className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                        >
                          {row.anchorName}
                        </Link>
                      </th>
                      <td className="px-3 py-3 text-[var(--muted)]">{STATE_LABELS[row.state]}</td>
                      <td className="px-3 py-3 text-[var(--muted)]">
                        <EvidenceTimestamp value={row.computedAt} />
                      </td>
                      {REPUTATION_METRIC_KEYS.map((key) => (
                        <td key={key} className="px-3 py-3 text-[var(--muted)]">
                          {describeField(row.fields[key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
