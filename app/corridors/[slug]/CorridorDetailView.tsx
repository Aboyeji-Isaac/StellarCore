import Link from "next/link";
import { CorridorAnchorComparison } from "@/components/corridors/CorridorAnchorComparison";
import { CorridorRateEvidence } from "@/components/corridors/CorridorRateEvidence";
import { CorridorRateHistoryChart } from "@/components/corridors/CorridorRateHistoryChart";
import { ProductHeader } from "@/components/ui/ProductHeader";
import {
  StaleEvidenceNotice,
} from "@/components/ui/StaleEvidenceNotice";
import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";
import { anchorStatusPresentation } from "@/lib/stellar/anchors";
import type { PublicCorridorDetail } from "@/types/api/corridors";
import { formatCountryName } from "@/lib/formatCountryName";
import type { RatesApiResult } from "@/types/api/rates";
import type { RateHistoryApiResult } from "@/types/api/rateHistory";

/** Last recorded sync status wording (#847), coloured with theme variables. */
const STATUS_TEXT = {
  positive: "text-[var(--accent)]",
  warning: "text-[var(--warn)]",
  negative: "text-[var(--danger)]",
  neutral: "text-[var(--muted)]",
} as const;

type Props = Readonly<{
  corridor: PublicCorridorDetail;
  degraded?: StaleEvidenceMetadata;
  ratesResult: RatesApiResult;
  historyResult: RateHistoryApiResult;
}>;

/**
 * Pure render of the corridor detail page from its three read results.
 *
 * The page owns exactly one `<main id="main-content">`. A latest-rate read
 * failure renders a bounded alert region inside that main, so the corridor
 * heading, associated anchors and (if it succeeded) history stay visible, and
 * a rate failure is never presented as a missing corridor.
 */
export function CorridorDetailView({ corridor, degraded, ratesResult, historyResult }: Props) {
  return (
    <>
      <ProductHeader current="detail" />
      <main id="main-content" className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12">
        <div className="mx-auto max-w-6xl">
          {degraded ? (
            <div className="mb-6">
              <StaleEvidenceNotice metadata={degraded} subject="this corridor's directory details" />
            </div>
          ) : null}
          <nav aria-label="Breadcrumb" className="text-xs text-[var(--muted)]">
            <Link href="/dashboard" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">Dashboard</Link>
            <span aria-hidden="true" className="px-2">/</span>
            <span aria-current="page">{corridor.slug}</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">Corridor detail</p>
            <h1 className="mt-2 text-3xl leading-tight sm:text-4xl display-font">
              {corridor.sourceAsset} ({formatCountryName(corridor.sourceCountry)}) → {corridor.destinationAsset} ({formatCountryName(corridor.destinationCountry)})
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Read-only corridor evidence from StellarCore&apos;s persisted APIs. Configuration and advertised
              interfaces are shown separately from current rate observations.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              <a
                href={`/corridors/${corridor.slug}/feed.xml`}
                className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
              >
                Follow new rate observations (Atom feed)
              </a>
              {" "}
              in a feed reader. No account or contact details are needed. Entries are recorded indicative rates, not
              offers or firm quotes.
            </p>
          </header>

          <section aria-labelledby="anchors-heading" className="mt-10">
            <p className="eyebrow">Associated anchors</p>
            <h2 id="anchors-heading" className="mt-2 text-2xl display-font">
              {corridor.anchorCount} {corridor.anchorCount === 1 ? "anchor" : "anchors"}
            </h2>
            {corridor.anchors.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--muted)]">No anchors are currently associated with this corridor.</p>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {corridor.anchors.map((anchor) => (
                  <Link
                    key={anchor.slug}
                    href={`/anchors/${anchor.slug}`}
                    className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)] focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg text-[var(--white)] display-font">{anchor.name}</h3>
                        <p className="mt-1 text-xs text-[var(--muted)]">{anchor.homeDomain}</p>
                      </div>
                      <span className={`text-xs uppercase tracking-wide ${STATUS_TEXT[anchorStatusPresentation(anchor.status).tone]}`}>
                        {anchorStatusPresentation(anchor.status).label}
                      </span>
                    </div>
                    <p className="mt-4 text-xs text-[var(--muted)]">
                      {anchor.seps.length > 0 ? `Advertised SEPs: ${anchor.seps.join(", ")}` : "No approved SEP capabilities advertised"}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <CorridorAnchorComparison corridor={corridor} ratesResult={ratesResult} />

          {ratesResult.status === 200 ? (
            <CorridorRateEvidence rates={ratesResult.body} />
          ) : (
            <CorridorRateUnavailable message={ratesResult.body.error.message} />
          )}

          {historyResult.status === 200 ? (
            <CorridorRateHistoryChart
              corridorSlug={corridor.slug}
              initialHistory={historyResult.body}
            />
          ) : (
            <RateHistoryFailureState />
          )}
        </div>
      </main>
    </>
  );
}

function RateHistoryFailureState() {
  return (
    <section
      aria-labelledby="rate-history-heading"
      className="mt-10"
      data-testid="corridor-rate-history-section"
    >
      <p className="eyebrow">Rate timeline</p>
      <h2 id="rate-history-heading" className="mt-2 text-2xl display-font">
        Historical rate chart
      </h2>
      <div role="alert" data-testid="rate-history-failure-state"
        className="mt-5 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] p-5 text-sm text-[var(--danger)]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em]">Unavailable</p>
        <p className="mt-2">Historical rate observations could not be loaded for this corridor.</p>
      </div>
    </section>
  );
}

/**
 * Latest-rate read failure for a corridor that exists. A labelled region inside
 * the page's main landmark (never another `<main>`), with alert semantics and
 * safe copy. No median, stale value or rate is fabricated.
 */
export function CorridorRateUnavailable({ message }: Readonly<{ message: string }>) {
  return (
    <section
      aria-labelledby="rate-evidence-heading"
      className="mt-10"
      data-evidence-state="unavailable"
    >
      <p className="eyebrow">Persisted observations</p>
      <h2 id="rate-evidence-heading" className="mt-2 text-2xl display-font">
        Latest rate evidence
      </h2>
      <div
        role="alert"
        className="mt-5 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] p-5 text-sm text-[var(--danger)]"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em]">
          Unavailable<span className="sr-only">: </span>
        </p>
        <p className="mt-2">{message}</p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Latest rate evidence could not be loaded for this corridor. The corridor itself exists; this does not mean
          evidence is absent, and no median is shown.
        </p>
      </div>
    </section>
  );
}

export { CorridorPageError } from "./CorridorErrorState";
