import Link from "next/link";
import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import { RateValue } from "@/components/ui/RateValue";
import { formatDecimal, parseDatabaseDecimal } from "@/lib/rates/decimal";
import type { PublicRatesResponse } from "@/types/api/rates";

type Props = Readonly<{ rates: PublicRatesResponse }>;

function stateLabel(state: PublicRatesResponse["state"]): string {
  return state === "healthy" ? "Healthy" : "Insufficient fresh sources";
}

/**
 * Canonical key for comparing recorded source amounts exactly, without
 * floating-point rounding: "100" and "100.00" are the same amount, while
 * amounts that differ only beyond float precision stay distinct. Values the
 * exact-decimal parser cannot read fall back to their recorded string, so
 * they are treated as different unless identical. Display always uses the
 * recorded string itself, never this key.
 */
function sourceAmountKey(sourceAmount: string): string {
  try {
    return formatDecimal(parseDatabaseDecimal(sourceAmount));
  } catch {
    return sourceAmount;
  }
}

export function CorridorRateEvidence({ rates }: Props) {
  const hasDifferentSourceAmounts =
    new Set(rates.observations.map((observation) => sourceAmountKey(observation.sourceAmount))).size > 1;
  return (
    <section aria-labelledby="rate-evidence-heading" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Persisted observations</p>
          <h2 id="rate-evidence-heading" className="mt-2 text-2xl display-font">
            Latest rate evidence
          </h2>
        </div>
        <span
          className="rounded-full border border-[var(--ghost)] px-3 py-1 text-xs uppercase tracking-wide text-[var(--muted)]"
          data-state={rates.state}
        >
          {stateLabel(rates.state)}
        </span>
      </div>

      <div className="mt-5 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5">
        <dl className="grid gap-5 sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Median rate</dt>
            <dd className="mt-1 text-2xl text-[var(--white)] display-font break-words">
              {rates.medianRate === null ? (
                "Median unavailable"
              ) : (
                <RateValue rate={rates.medianRate} corridor={rates.corridor} />
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Fresh evidence</dt>
            <dd className="mt-1 text-[var(--white)]">
              {rates.freshSourceCount} of {rates.medianRequirement.minimumFreshIndependentSources} required
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Evaluated</dt>
            <dd className="mt-1 text-[var(--muted)]">
              <EvidenceTimestamp value={rates.evaluatedAt} />
            </dd>
          </div>
        </dl>

        {rates.state === "insufficient_fresh_sources" ? (
          <p className="mt-5 border-t border-[var(--ghost)] pt-4 text-sm leading-relaxed text-[var(--muted)]">
            The API reports insufficient fresh sources, so no median is published. This page does not infer or
            substitute a price.
          </p>
        ) : null}

        {rates.observations.length === 0 ? (
          <p className="mt-5 border-t border-[var(--ghost)] pt-4 text-sm text-[var(--muted)]">
            {(rates.suppressedSourceCount ?? 0) > 0
              ? "Stored rates exist for this corridor, but they are not shown because their source was stopped after repeated errors."
              : "No rate observations are currently persisted for this corridor."}
          </p>
        ) : (
          <>
            {(rates.suppressedSourceCount ?? 0) > 0 ? (
              <p className="mt-5 border-t border-[var(--ghost)] pt-4 text-sm text-[var(--muted)]">
                {rates.suppressedSourceCount}{" "}
                {rates.suppressedSourceCount === 1
                  ? "stored rate source is not shown because it was stopped after repeated errors."
                  : "stored rate sources are not shown because they were stopped after repeated errors."}
              </p>
            ) : null}
            {hasDifferentSourceAmounts ? (
              <p className="mt-5 border-t border-[var(--ghost)] pt-4 text-sm leading-relaxed text-[var(--muted)]">
                Rates were recorded for different source amounts, so they are not directly comparable.
              </p>
            ) : null}
            <p id="rate-observations-scroll-hint" className="sr-only">
              The observations table scrolls horizontally. Focus it and use the left and right arrow keys to reveal every column.
            </p>
            <div
              className={`max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] ${
                hasDifferentSourceAmounts ? "mt-4" : "mt-5 border-t border-[var(--ghost)] pt-4"
              }`}
              role="region"
              aria-label="Persisted rate observations"
              aria-describedby="rate-observations-scroll-hint"
              tabIndex={0}
            >
            <table className="w-full min-w-[960px] border-collapse text-left text-sm">
              <caption className="sr-only">Persisted rate observations</caption>
              <thead>
                <tr className="text-xs uppercase tracking-wide text-[var(--muted)]">
                  <th scope="col" className="px-3 py-2 font-medium">Anchor</th>
                  <th scope="col" className="px-3 py-2 font-medium">Rate</th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {`Source amount (${rates.corridor.sourceAsset})`}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {`Destination amount (${rates.corridor.destinationAsset})`}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {`Fee (${rates.corridor.destinationAsset}, destination currency)`}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">Captured</th>
                  <th scope="col" className="px-3 py-2 font-medium">Freshness</th>
                  <th scope="col" className="px-3 py-2 font-medium">Eligibility</th>
                </tr>
              </thead>
              <tbody>
                {rates.observations.map((observation) => {
                  const slug = observation.anchor.slug?.trim() ?? "";
                  const label = observation.anchor.name?.trim() || slug || "Unavailable";
                  return (
                    <tr key={observation.anchor.slug} className="border-t border-[var(--ghost)] align-top">
                      <th scope="row" className="px-3 py-3 text-[var(--white)] font-normal">
                        {slug ? (
                          <Link
                            href={`/anchors/${encodeURIComponent(slug)}`}
                            className="underline underline-offset-4 hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                          >
                            {label}
                            <span className="sr-only"> — view anchor evidence details</span>
                          </Link>
                        ) : label}
                      </th>
                      <td className="px-3 py-3 text-[var(--white)] break-all">
                        <RateValue rate={observation.rate} corridor={rates.corridor} />
                      </td>
                      <td className="px-3 py-3 text-[var(--white)] break-all">
                        {`${observation.sourceAmount} ${rates.corridor.sourceAsset}`}
                      </td>
                      <td className="px-3 py-3 text-[var(--white)] break-all">
                        {`${observation.destinationAmount} ${rates.corridor.destinationAsset}`}
                      </td>
                      <td className="px-3 py-3 text-[var(--muted)] break-all">
                        {`${observation.fee} ${rates.corridor.destinationAsset}`}
                      </td>
                      <td className="px-3 py-3 text-[var(--muted)]">
                        <EvidenceTimestamp value={observation.capturedAt} />
                      </td>
                      <td className="px-3 py-3 text-[var(--muted)]">{observation.freshness.state}</td>
                      <td className="px-3 py-3 text-[var(--muted)]">
                        {observation.eligibleForMedian
                          ? "Included"
                          : `Excluded${observation.exclusionReason ? ` — ${observation.exclusionReason.replace(/_/g, " ")}` : ""}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
