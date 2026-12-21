import Link from "next/link";
import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import { RATE_EVIDENCE_WINDOWS } from "@/lib/rates/rateEvidenceReadModel";
import type { PublicCorridor } from "@/types/api/corridors";
import type {
  RateEvidenceConfigurationChange,
  RateEvidenceResult,
  RateEvidenceRow,
  RateEvidenceWindowDays,
} from "@/types/rateEvidence";
import { CopyFingerprintButton } from "./CopyFingerprintButton";

type Props = Readonly<{
  corridors: readonly PublicCorridor[];
  selectedCorridorSlug: string;
  windowDays: RateEvidenceWindowDays;
  result: RateEvidenceResult;
}>;

const CONFIGURATION_CHANGE_LABELS: Readonly<
  Record<RateEvidenceConfigurationChange, string>
> = {
  changed: "Configuration changed since this anchor’s previous rate.",
  unchanged: "Configuration unchanged since this anchor’s previous rate.",
  unknown_not_recorded:
    "Cannot be determined, because source details were not recorded for this rate.",
  unknown_no_previous_rate:
    "No earlier rate is recorded for this anchor in this corridor, so there is nothing to compare.",
  unknown_previous_not_recorded:
    "Cannot be determined, because source details were not recorded for this anchor’s previous rate.",
};

/**
 * What this evidence does and does not prove. Rendered above the list in
 * every state, including empty and failed reads.
 */
export function RateEvidenceExplanation() {
  return (
    <section
      aria-labelledby="rate-evidence-explanation-heading"
      className="mt-8 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
    >
      <h2
        id="rate-evidence-explanation-heading"
        className="text-base text-[var(--white)]"
        style={{ fontFamily: "var(--display)" }}
      >
        What this evidence shows
      </h2>
      <div className="mt-3 grid gap-4 text-sm leading-relaxed text-[var(--muted)] sm:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--white)]">
            It proves
          </h3>
          <p className="mt-1">
            A rate with these amounts was recorded for this anchor and corridor,
            when it was captured and stored, which source type and request
            version were used, and which reviewed settings were in place at
            capture time. The configuration fingerprint identifies those
            settings, so a changed fingerprint shows the settings changed since
            the same anchor’s previous recorded rate.
          </p>
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--white)]">
            It does not prove
          </h3>
          <p className="mt-1">
            The fingerprint shows which settings were used; it does not prove
            the anchor’s answer was correct. Nothing here proves the rate was
            executable, that funds were available, or that the rate is still
            offered now.
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
        Older rates recorded before source details were kept are labelled
        “Source details were not recorded”. Their missing details are never
        filled in from the current settings.
      </p>
    </section>
  );
}

export function RateEvidenceView({
  corridors,
  selectedCorridorSlug,
  windowDays,
  result,
}: Props) {
  const selectedCorridor = corridors.find(
    (corridor) => corridor.slug === selectedCorridorSlug,
  );
  const corridorLabel = selectedCorridor
    ? `${selectedCorridor.sourceAsset} (${selectedCorridor.sourceCountry}) → ${selectedCorridor.destinationAsset} (${selectedCorridor.destinationCountry})`
    : selectedCorridorSlug;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4">
        <form method="get" action="/insights/rate-evidence" className="flex flex-wrap items-end gap-2">
          <div>
            <label
              htmlFor="rate-evidence-corridor"
              className="block text-xs uppercase tracking-wide text-[var(--muted)]"
            >
              Reviewed corridor
            </label>
            <select
              id="rate-evidence-corridor"
              name="corridor"
              defaultValue={selectedCorridorSlug}
              className="mt-1 rounded border border-[var(--ghost)] bg-[var(--black)] px-3 py-1.5 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              {corridors.map((corridor) => (
                <option key={corridor.slug} value={corridor.slug}>
                  {corridor.sourceAsset} ({corridor.sourceCountry}) →{" "}
                  {corridor.destinationAsset} ({corridor.destinationCountry}) [
                  {corridor.slug}]
                </option>
              ))}
            </select>
          </div>
          <input type="hidden" name="days" value={windowDays} />
          <button
            type="submit"
            className="rounded border border-[var(--ghost)] px-3 py-1.5 text-sm text-[var(--white)] hover:bg-[rgba(255,255,255,0.06)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            View corridor
          </button>
        </form>

        <div>
          <span
            id="rate-evidence-window-label"
            className="block text-xs uppercase tracking-wide text-[var(--muted)]"
          >
            Time window
          </span>
          <div
            role="group"
            aria-labelledby="rate-evidence-window-label"
            className="mt-1 inline-flex rounded-lg border border-[var(--ghost)] bg-[var(--black)] p-0.5"
          >
            {RATE_EVIDENCE_WINDOWS.map(({ days, label }) => {
              const isActive = days === windowDays;
              return (
                <Link
                  key={days}
                  href={`/insights/rate-evidence?corridor=${encodeURIComponent(selectedCorridorSlug)}&days=${days}`}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={`View rate evidence for the last ${label}`}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    isActive
                      ? "bg-[var(--surface)] text-[var(--white)]"
                      : "text-[var(--muted)] hover:text-[var(--white)]"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="rate-evidence-error"
          className="rounded-lg border border-[rgba(238,143,129,0.35)] bg-[rgba(238,143,129,0.08)] p-5 text-sm text-[#ee8f81]"
        >
          <p className="font-semibold">
            Unable to load rate evidence for this corridor.
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            The recorded rates could not be read. This does not mean no rates
            were recorded; please try again later.
          </p>
        </div>
      ) : (
        <section
          aria-labelledby="rate-evidence-list-heading"
          className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ghost)] pb-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
                Selected corridor
              </p>
              <h2
                id="rate-evidence-list-heading"
                className="mt-1 text-xl text-[var(--white)]"
                style={{ fontFamily: "var(--display)" }}
              >
                {corridorLabel}
              </h2>
            </div>
            <p className="text-right text-xs text-[var(--muted)]">
              Last {result.windowDays} days · {result.rows.length}{" "}
              {result.rows.length === 1 ? "rate" : "rates"} shown, newest first
            </p>
          </div>

          {result.truncated ? (
            <p
              role="status"
              data-testid="rate-evidence-truncated"
              className="mt-4 rounded border border-[var(--ghost)] bg-[var(--black)] p-3 text-xs text-[var(--muted)]"
            >
              Showing the most recent {result.rowLimit} rates in this window.
              Older rates in the window are not shown; choose a shorter window
              to narrow the list.
            </p>
          ) : null}

          {result.rows.length === 0 ? (
            <div
              role="status"
              data-testid="rate-evidence-empty"
              className="p-12 text-center text-sm text-[var(--muted)]"
            >
              No rates were recorded for this corridor in the last{" "}
              {result.windowDays} days.
            </div>
          ) : (
            <div className="mt-4">
              <p id="rate-evidence-scroll-hint" className="sr-only">
                The rate evidence table scrolls horizontally. Use left and
                right arrow keys to reveal all columns.
              </p>
              <div
                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                role="region"
                aria-label={`Recorded rate evidence for ${corridorLabel}`}
                aria-describedby="rate-evidence-scroll-hint"
                tabIndex={0}
              >
                <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                  <caption className="sr-only">
                    Recorded rates and their capture-time source details for{" "}
                    {corridorLabel} over the last {result.windowDays} days,
                    newest first. Times are in UTC.
                  </caption>
                  <thead>
                    <tr className="border-b border-[var(--ghost)] text-xs uppercase tracking-wide text-[var(--muted)]">
                      <th scope="col" className="px-3 py-2.5 font-medium">Anchor</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Rate and amounts</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Captured / stored (UTC)</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Source details</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Configuration fingerprint</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Since previous rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row, index) => (
                      <RateEvidenceTableRow
                        key={`${row.anchorSlug}-${row.capturedAt}-${index}`}
                        row={row}
                        sourceAsset={selectedCorridor?.sourceAsset}
                        destinationAsset={selectedCorridor?.destinationAsset}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function RateEvidenceTableRow({
  row,
  sourceAsset,
  destinationAsset,
}: Readonly<{
  row: RateEvidenceRow;
  sourceAsset?: string;
  destinationAsset?: string;
}>) {
  const details = row.sourceDetails;
  return (
    <tr className="border-b border-[var(--ghost)] align-top last:border-0 hover:bg-[rgba(255,255,255,0.02)]">
      <td className="px-3 py-3 text-xs">
        <Link
          href={`/anchors/${row.anchorSlug}`}
          className="font-medium text-[var(--white)] underline underline-offset-2 hover:text-[var(--accent)] focus-visible:outline-1 focus-visible:outline-[var(--accent)]"
        >
          {row.anchorName || row.anchorSlug}
        </Link>
        <span className="mt-0.5 block font-mono text-[var(--muted)]">
          {row.anchorSlug}
        </span>
      </td>
      <td className="px-3 py-3 font-mono text-xs text-[var(--muted)]">
        <span className="block text-[var(--white)]">Rate: {row.rate}</span>
        <span className="mt-0.5 block break-all">
          Source amount{sourceAsset ? ` (${sourceAsset})` : ""}: {row.sourceAmount}
        </span>
        <span className="mt-0.5 block break-all">
          Destination amount{destinationAsset ? ` (${destinationAsset})` : ""}:{" "}
          {row.destinationAmount}
        </span>
        <span className="mt-0.5 block break-all">Fee: {row.fee}</span>
      </td>
      <td className="px-3 py-3 font-mono text-xs text-[var(--muted)]">
        <span className="block">
          Captured: <EvidenceTimestamp value={row.capturedAt} />
        </span>
        <span className="mt-0.5 block">
          Stored:{" "}
          {row.storedAt ? (
            <EvidenceTimestamp value={row.storedAt} />
          ) : (
            "not recorded"
          )}
        </span>
      </td>
      <td className="px-3 py-3 text-xs text-[var(--muted)]">
        {details ? (
          <>
            <span className="block">
              Source type:{" "}
              <span className="font-mono text-[var(--white)]">{details.sourceType}</span>
            </span>
            <span className="mt-0.5 block">
              Request version:{" "}
              <span className="font-mono text-[var(--white)]">
                {details.requestShapeVersion}
              </span>
            </span>
          </>
        ) : (
          "Source details were not recorded"
        )}
      </td>
      <td className="px-3 py-3 text-xs text-[var(--muted)]">
        {details ? (
          <div className="space-y-2">
            <code className="font-mono text-[var(--white)]">
              {details.configurationFingerprintShort}…
            </code>
            <details>
              <summary className="cursor-pointer underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
                Full fingerprint
              </summary>
              <code className="mt-1 block break-all font-mono text-[var(--white)]">
                {details.configurationFingerprint}
              </code>
            </details>
            <CopyFingerprintButton fingerprint={details.configurationFingerprint} />
          </div>
        ) : (
          <span aria-hidden="true">—</span>
        )}
      </td>
      <td className="px-3 py-3 text-xs text-[var(--muted)]">
        {CONFIGURATION_CHANGE_LABELS[row.configurationChange]}
      </td>
    </tr>
  );
}
