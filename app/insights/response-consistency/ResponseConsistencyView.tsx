
import { SectionEmpty } from "@/components/dashboard/SectionStates";
import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import type { PublicCorridor } from "@/types/api/corridors";
import type { ResponseConsistencyReport } from "./logic";
import {
  responseConsistencyCorridorLabel,
  responseConsistencyOptionLabel,
} from "./selection";

type Props = Readonly<{
  corridors: readonly PublicCorridor[];
  selectedCorridorSlug: string;
  report: ResponseConsistencyReport | null;
}>;

function statusLabel(status: string): string {
  switch (status) {
    case "CONSISTENT":
      return "Consistent";
    case "MISMATCH":
      return "Response mismatch";
    default:
      return "Unknown";
  }
}

function statusClass(status: string): string {
  switch (status) {
    case "CONSISTENT":
      return "border-[rgba(104,190,150,0.4)] text-[#68be96]";
    case "MISMATCH":
      return "border-[rgba(238,143,129,0.4)] text-[#ee8f81]";
    default:
      return "border-[var(--ghost)] text-[var(--muted)]";
  }
}

function CheckList({
  title,
  checks,
}: {
  title: string;
  checks: ResponseConsistencyReport["latestChecks"];
}) {
  if (checks.length === 0) {
    return <SectionEmpty message={`No ${title.toLowerCase()} checks are available.`} />;
  }

  return (
    <section aria-labelledby={`${title.toLowerCase().replace(/\s+/g, "-")}-heading`}>
      <h3
        id={`${title.toLowerCase().replace(/\s+/g, "-")}-heading`}
        className="text-sm font-semibold text-[var(--white)]"
      >
        {title}
      </h3>

      <div className="mt-3 space-y-3">
        {checks.map((check) => (
          <article
            key={check.id}
            className="rounded-lg border border-[var(--ghost)] bg-[var(--black)] p-4"
            data-consistency-status={check.status.toLowerCase()}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h4 className="text-sm font-medium text-[var(--white)]">
                {check.label}
              </h4>

              <span
                className={`rounded-full border px-3 py-1 text-[11px] uppercase tracking-wide ${statusClass(check.status)}`}
              >
                {statusLabel(check.status)}
              </span>
            </div>

            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              {check.detail}
            </p>

            <details className="mt-3">
              <summary className="cursor-pointer text-xs text-[var(--muted)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
                Inspect raw response fields
              </summary>

              <pre className="mt-2 overflow-x-auto rounded bg-[var(--surface)] p-3 text-xs text-[var(--white)]">
                {JSON.stringify(check.rawFields, null, 2)}
              </pre>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ResponseConsistencyView({
  corridors,
  selectedCorridorSlug,
  report,
}: Props) {
  const selected = corridors.find(
    (corridor) => corridor.slug === selectedCorridorSlug,
  );

  if (corridors.length === 0) {
    return (
      <SectionEmpty message="No reviewed corridors are currently available." />
    );
  }

  return (
    <div className="space-y-6">
      <form
        action="/insights/response-consistency"
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 sm:p-5"
      >
        <div className="w-full sm:w-auto">
          <label
            htmlFor="response-consistency-corridor"
            className="block text-xs uppercase tracking-wide text-[var(--muted)]"
          >
            Reviewed corridor
          </label>

          <select
            id="response-consistency-corridor"
            name="corridor"
            defaultValue={selectedCorridorSlug}
            className="mt-2 w-full rounded border border-[var(--ghost)] bg-[var(--black)] px-3 py-2 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:min-w-[22rem]"
          >
            {corridors.map((corridor) => (
              <option key={corridor.slug} value={corridor.slug}>
                {responseConsistencyOptionLabel(corridor)}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="rounded border border-[var(--ghost)] px-4 py-2 text-sm hover:bg-[var(--black)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          Inspect consistency
        </button>
      </form>

      {selected ? (
        <section
          aria-labelledby="consistency-heading"
          className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 sm:p-5"
        >
          <header className="border-b border-[var(--ghost)] pb-4">
            <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
              Selected corridor
            </p>

            <h2
              id="consistency-heading"
              className="mt-1 text-xl text-[var(--white)]"
              style={{ fontFamily: "var(--display)" }}
            >
              {responseConsistencyCorridorLabel(selected)}
            </h2>

            {report ? (
              <p className="mt-2 text-xs text-[var(--muted)]">
                Evaluation time:{" "}
                <EvidenceTimestamp value={report.evaluatedAt} />
              </p>
            ) : null}
          </header>

          {!report ? (
            <div className="mt-4">
              <SectionEmpty message="Consistency evidence is unavailable. No checks have been marked as passing." />
            </div>
          ) : (
            <div className="mt-5 space-y-8">
              <CheckList
                title="Latest response checks"
                checks={report.latestChecks}
              />

              <CheckList
                title="Historical response checks"
                checks={report.historyChecks}
              />

              <div className="rounded-lg border border-[var(--ghost)] p-4">
                <h3 className="text-sm font-semibold text-[var(--white)]">
                  Evaluation details
                </h3>

                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[var(--muted)]">
                      History points inspected
                    </dt>
                    <dd className="mt-1 text-[var(--white)]">
                      {report.historyPointCount ?? "Unknown"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-[var(--muted)]">
                      Corridor identifier
                    </dt>
                    <dd className="mt-1 break-all font-mono text-xs text-[var(--white)]">
                      {report.corridorSlug}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}
        </section>
      ) : null}

      <p className="text-xs leading-relaxed text-[var(--muted)]">
        This page inspects consistency between API response fields. A mismatch
        is not proof that an anchor is faulty or that a reported rate is
        incorrect. Missing or failed responses remain unknown and are never
        treated as passing checks. The page does not calculate or replace the
        published median.
      </p>
    </div>
  );
}
