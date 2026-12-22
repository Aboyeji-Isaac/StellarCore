import Link from "next/link";
import { StaleEvidenceNotice } from "@/components/dashboard/StaleEvidenceNotice";
import { EvidenceTimestamp, formatEvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import { ProductHeader } from "@/components/ui/ProductHeader";
import {
  formatStatusAge,
  type DataStatusEntry,
  type DataStatusReport,
  type DataStatusSection,
} from "@/lib/status/dataStatus";

export function StatusView({ report }: Readonly<{ report: DataStatusReport }>) {
  return (
    <>
      <ProductHeader current="dashboard" />
      <main
        id="main-content"
        className="min-h-screen min-w-0 bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
      >
        <div className="mx-auto max-w-6xl">
          <nav aria-label="Breadcrumb" className="text-xs text-[var(--muted)]">
            <Link
              href="/dashboard"
              className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              Dashboard
            </Link>
            <span aria-hidden="true" className="px-2">
              /
            </span>
            <span aria-current="page">Data status</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">StellarCore data</p>
            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl display-font"
            >
              Data status
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              This page describes StellarCore&apos;s own recorded data, not whether an
              anchor is working. It reads only stored data and makes no request to any
              anchor.
            </p>
            <p className="mt-2 text-xs text-[var(--muted)]">
              Status assembled at{" "}
              <EvidenceTimestamp value={report.generatedAt} />.
            </p>
          </header>

          <div className="mt-8 space-y-6">
            {report.sections.map((section) => (
              <StatusSection key={section.key} section={section} />
            ))}
          </div>
        </div>
      </main>
    </>
  );
}

function StatusSection({ section }: Readonly<{ section: DataStatusSection }>) {
  return (
    <section
      aria-labelledby={`status-${section.key}-heading`}
      data-testid={`status-section-${section.key}`}
      className="min-w-0 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id={`status-${section.key}-heading`}
          className="text-xl text-[var(--white)] display-font"
        >
          {section.title}
        </h2>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
        {section.schedule}
      </p>

      {section.loadFailed ? (
        <div
          role="alert"
          data-testid={`status-${section.key}-load-failed`}
          className="mt-4 rounded border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] p-4 text-sm text-[var(--danger)]"
        >
          Unable to load {section.title.toLowerCase()} status right now. The other
          data types remain shown; this is a read failure, not missing data.
        </div>
      ) : section.entries.length === 0 ? (
        <p
          role="status"
          data-testid={`status-${section.key}-empty`}
          className="mt-4 rounded border border-[var(--ghost)] p-4 text-sm text-[var(--muted)]"
        >
          No reviewed entries are recorded for this data type.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {section.entries.map((item) => (
            <StatusEntry
              key={item.key}
              item={item}
              expectedIntervalMs={section.expectedIntervalMs}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function StatusEntry({
  item,
  expectedIntervalMs,
}: Readonly<{ item: DataStatusEntry; expectedIntervalMs: number | null }>) {
  return (
    <li
      data-testid={`status-entry-${item.key}`}
      className="min-w-0 rounded border border-[var(--ghost)] p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 break-words text-sm font-medium text-[var(--white)]">
          {item.label}
        </p>
        {item.loadFailed ? (
          <span className="rounded-full border border-[color-mix(in_srgb,var(--danger)_40%,transparent)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--danger)]">
            Read failed
          </span>
        ) : item.recordedAt === null ? (
          <span className="rounded-full border border-[var(--ghost)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Never recorded
          </span>
        ) : item.overdue ? (
          <span className="rounded-full border border-[color-mix(in_srgb,var(--warn)_50%,transparent)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--warn)]">
            Overdue
          </span>
        ) : (
          <span className="rounded-full border border-[var(--ghost)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            {expectedIntervalMs === null ? "No schedule" : "Within schedule"}
          </span>
        )}
      </div>

      {item.loadFailed ? (
        <p className="mt-2 text-xs text-[var(--muted)]">
          This entry could not be loaded right now. Its last recorded time is
          unknown; it is not shown as up to date.
        </p>
      ) : item.recordedAt === null ? (
        <p className="mt-2 text-xs text-[var(--muted)]">
          No recorded time is stored for this data type yet. This is not shown as
          zero or as up to date.
        </p>
      ) : (
        <dl className="mt-2 grid gap-1 text-xs text-[var(--muted)] sm:grid-cols-[max-content_1fr] sm:gap-x-3">
          <dt>Last recorded (UTC)</dt>
          <dd className="break-words text-[var(--white)]">
            <time dateTime={item.recordedAt}>
              {formatEvidenceTimestamp(item.recordedAt)}
            </time>
          </dd>
          <dt>Age</dt>
          <dd className="text-[var(--white)]">{formatStatusAge(item.ageMs)}</dd>
          {item.overdue ? (
            <>
              <dt>Schedule status</dt>
              <dd className="text-[var(--warn)]">
                Overdue: older than the expected update interval.
              </dd>
            </>
          ) : null}
        </dl>
      )}

      {item.stale ? (
        <div className="mt-3 min-w-0">
          <StaleEvidenceNotice
            metadata={item.stale}
            subject={`${item.label.toLowerCase()} status`}
          />
        </div>
      ) : null}
    </li>
  );
}
