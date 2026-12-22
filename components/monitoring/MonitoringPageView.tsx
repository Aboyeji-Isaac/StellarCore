import Link from "next/link";
import { Badge } from "@/components/dashboard/Badge";
import { SectionEmpty, SectionError } from "@/components/dashboard/SectionStates";
import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import { ProductHeader } from "@/components/ui/ProductHeader";
import type { AnchorsApiResult, PublicAnchorStatus } from "@/types/api/anchors";

const STATUS_LABELS: Record<PublicAnchorStatus, string> = {
  LIVE: "Last sync successful",
  DEGRADED: "Last sync degraded",
  DOWN: "Last sync failed",
  UNKNOWN: "Last sync unknown",
};

const STATUS_TONES: Record<PublicAnchorStatus, "positive" | "warning" | "negative" | "neutral"> = {
  LIVE: "positive",
  DEGRADED: "warning",
  DOWN: "negative",
  UNKNOWN: "neutral",
};

export function MonitoringPageView({ result }: { result: AnchorsApiResult }) {
  const isLoaded = result.status === 200;
  const anchors = isLoaded ? result.body.anchors : [];
  const count = isLoaded ? result.body.count : 0;

  const statusCounts = {
    LIVE: 0,
    DEGRADED: 0,
    DOWN: 0,
    UNKNOWN: 0,
  };

  if (isLoaded) {
    anchors.forEach((anchor) => {
      statusCounts[anchor.status]++;
    });
  }

  // Shared header on every state, including load failure and empty (#926).
  return (
    <>
    <ProductHeader current="insights" />
    <main
      id="main-content"
      className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
    >
      <div className="mx-auto max-w-6xl">
        <nav aria-label="Breadcrumb" className="text-xs text-[var(--muted)]">
          <Link href="/dashboard" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
            Dashboard
          </Link>
          <span aria-hidden="true" className="px-2">/</span>
          <span aria-current="page">Monitoring</span>
        </nav>

        <header className="mt-8 max-w-3xl">
          <p className="eyebrow">Persisted sync status</p>
          <h1 className="mt-2 text-3xl leading-tight sm:text-4xl display-font">
            Anchor synchronization overview
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
            These statuses reflect the last persisted SEP-1 synchronization result for each anchor.
            They do not represent real-time endpoint health, financial reliability, or transfer success.
          </p>
        </header>

        {!isLoaded ? (
          <div className="mt-8">
            <SectionError message="Monitoring data could not be loaded." />
          </div>
        ) : count === 0 ? (
          <div className="mt-8">
            <SectionEmpty message="No anchors are currently persisted." />
          </div>
        ) : (
          <>
            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Object.entries(statusCounts).map(([status, statusCount]) => {
                const tone = STATUS_TONES[status as keyof typeof STATUS_TONES];
                return (
                  <div
                    key={status}
                    className={`rounded-lg border p-4 border-[var(--ghost)] sm:p-6 ${tone === "positive" ? "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)]" : tone === "warning" ? "bg-[color-mix(in_srgb,var(--warn)_14%,transparent)]" : tone === "negative" ? "bg-[color-mix(in_srgb,var(--danger)_14%,transparent)]" : "bg-[var(--ghost)]"} ${tone === "positive" ? "text-[var(--accent)]" : tone === "warning" ? "text-[var(--warn)]" : tone === "negative" ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}
                  >
                    <p className="break-words text-xs font-medium uppercase tracking-wide">{STATUS_LABELS[status as keyof typeof STATUS_LABELS]}</p>
                    <p className="text-4xl font-bold">{statusCount}</p>
                    <p className="text-xs mt-1">{statusCount} {statusCount === 1 ? "anchor" : "anchors"}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-12">
              <h2 className="text-xs uppercase tracking-[0.2em] text-[var(--muted)]">
                Anchor detail pages
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                Click an anchor name below to view its detailed persisted synchronization state, SEP disclosures, and associated corridors.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {anchors.map((anchor) => (
                <Link
                  key={anchor.slug}
                  href={`/anchors/${anchor.slug}`}
                  className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--accent)] focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                >
                  <h3 className="break-words text-lg text-[var(--white)] display-font">
                    {anchor.name}
                  </h3>
                  <p className="mt-1 break-words text-xs text-[var(--muted)]">
                    {anchor.homeDomain}
                  </p>
                  <Badge wrap tone="neutral" label={anchor.isTransferCapable ? "Transfer interface advertised" : "No transfer interface advertised"} />
                  <p className="mt-3 text-xs text-[var(--muted)]">
                    Last recorded sync: <span className="text-[var(--white)]"><EvidenceTimestamp value={anchor.lastSyncedAt} /></span>
                  </p>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
    </>
  );
}
