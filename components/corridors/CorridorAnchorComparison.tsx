import Link from "next/link";
import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import { RateNumber } from "@/components/ui/RateNumber";
import {
  buildAnchorComparisonRows,
  freshnessLabel,
  lastSyncLabel,
  type AnchorComparisonRate,
} from "@/lib/corridors/anchorComparison";
import type { PublicCorridorDetail } from "@/types/api/corridors";
import type { RatesApiResult } from "@/types/api/rates";

type Props = Readonly<{
  corridor: PublicCorridorDetail;
  ratesResult: RatesApiResult;
}>;

/**
 * Side-by-side comparison of every reviewed anchor on the corridor, built
 * from the corridor detail and latest-rate results the page already loaded.
 * Anchors are listed alphabetically; nothing is ranked.
 */
export function CorridorAnchorComparison({ corridor, ratesResult }: Props) {
  const rows = buildAnchorComparisonRows(corridor.anchors, ratesResult);
  const unit = `${corridor.destinationAsset} per ${corridor.sourceAsset}`;
  const ratesFailed = ratesResult.status !== 200;
  const ratesFromSavedCopy = ratesResult.status === 200 && Boolean(ratesResult.body.degraded);

  return (
    <section
      aria-labelledby="anchor-comparison-heading"
      className="mt-10"
      data-testid="corridor-anchor-comparison"
    >
      <p className="eyebrow">Side by side</p>
      <h2 id="anchor-comparison-heading" className="mt-2 text-2xl display-font">
        Compare reviewed anchors
      </h2>
      <p id="anchor-comparison-description" className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
        Every reviewed anchor on this corridor, listed alphabetically. Nothing is ranked. Rates are indicative
        observations, not offers. Sync status is the last recorded result, not live uptime.
      </p>

      {ratesFailed ? (
        <p
          data-testid="anchor-comparison-rates-unavailable"
          className="mt-3 text-sm text-[var(--danger)]"
        >
          Rate evidence could not be loaded, so rates show as Unavailable. This does not mean an anchor has no
          evidence.
        </p>
      ) : null}
      {ratesFromSavedCopy ? (
        <p data-testid="anchor-comparison-rates-saved-copy" className="mt-3 text-sm text-[var(--caution)]">
          Rates come from a previously saved copy while the database was unavailable.
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="mt-5 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
          No reviewed anchors are associated with this corridor, so there is nothing to compare.
        </p>
      ) : (
        <>
          <p id="anchor-comparison-scroll-hint" className="sr-only">
            On narrow screens the comparison table scrolls horizontally. Focus it and use the left and right arrow
            keys to reveal every column.
          </p>
          <div
            className="mt-5 overflow-x-auto rounded-lg border border-[var(--ghost)] bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            role="region"
            aria-labelledby="anchor-comparison-heading"
            aria-describedby="anchor-comparison-description anchor-comparison-scroll-hint"
            tabIndex={0}
          >
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Reviewed anchors for {corridor.slug}, listed alphabetically by name
              </caption>
              <thead>
                <tr className="text-xs uppercase tracking-wide text-[var(--muted)]">
                  <th scope="col" className="px-4 py-3 font-medium">Anchor</th>
                  <th scope="col" className="px-4 py-3 font-medium">Indicative rate</th>
                  <th scope="col" className="px-4 py-3 font-medium">Freshness and capture time</th>
                  <th scope="col" className="px-4 py-3 font-medium">Last recorded sync status</th>
                  <th scope="col" className="px-4 py-3 font-medium">Advertised SEPs</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.slug}
                    data-anchor-slug={row.slug}
                    data-rate-kind={row.rate.kind}
                    className="border-t border-[var(--ghost)] align-top"
                  >
                    <th scope="row" className="px-4 py-3 font-normal text-[var(--white)]">
                      <Link
                        href={`/anchors/${encodeURIComponent(row.slug)}`}
                        className="underline underline-offset-4 hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                      >
                        {row.name}
                        <span className="sr-only"> — view anchor details</span>
                      </Link>
                      <span className="mt-1 block break-all text-xs text-[var(--muted)]">{row.homeDomain}</span>
                    </th>
                    <RateCells rate={row.rate} unit={unit} />
                    <td className="px-4 py-3 text-[var(--muted)]" data-sync-status={row.lastSyncStatus}>
                      {lastSyncLabel(row.lastSyncStatus)}
                    </td>
                    <td className="px-4 py-3 text-[var(--muted)]">
                      {row.seps.length > 0 ? row.seps.map((sep) => `SEP-${sep}`).join(", ") : "None advertised"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function RateCells({ rate, unit }: Readonly<{ rate: AnchorComparisonRate; unit: string }>) {
  if (rate.kind === "unavailable") {
    return (
      <>
        <td className="px-4 py-3 text-[var(--danger)]">Unavailable</td>
        <td className="px-4 py-3 text-[var(--danger)]">Unavailable</td>
      </>
    );
  }
  if (rate.kind === "no_evidence") {
    return (
      <>
        <td className="px-4 py-3 text-[var(--muted)]">No evidence</td>
        <td className="px-4 py-3 text-[var(--muted)]">No observation recorded</td>
      </>
    );
  }
  return (
    <>
      <td className="px-4 py-3 text-[var(--white)]">
        <span className="break-all"><RateNumber rate={rate.rate} /></span>{" "}
        <span className="text-xs text-[var(--muted)]">{unit}</span>
      </td>
      <td className="px-4 py-3 text-[var(--muted)]" data-freshness={rate.freshness}>
        <span className={rate.freshness === "fresh" ? "text-[var(--white)]" : "text-[var(--caution)]"}>
          {freshnessLabel(rate.freshness)}
        </span>
        <span className="block text-xs">
          Captured <EvidenceTimestamp value={rate.capturedAt} />
        </span>
      </td>
    </>
  );
}
