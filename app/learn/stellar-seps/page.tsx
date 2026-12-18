import type { Metadata } from "next";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { STELLAR_SEP_GUIDE_ENTRIES } from "@/lib/stellar/sepGuide";

export const metadata: Metadata = {
  title: "Stellar SEPs integration guide — StellarCore",
  description:
    "A plain-language guide to the six Stellar Ecosystem Proposals (SEP-1, SEP-6, SEP-10, SEP-24, SEP-31, and SEP-38) that StellarCore records from public anchor metadata.",
};

const LINK_CLASSES =
  "underline decoration-[var(--ghost)] underline-offset-4 hover:text-[var(--accent)] hover:decoration-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

export default function StellarSepsGuidePage() {
  return (
    <>
      <ProductHeader current="dashboard" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
      >
        <div className="mx-auto max-w-5xl">
          <header className="max-w-3xl">
            <p className="eyebrow">Integration guide</p>
            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl"
              style={{ fontFamily: "var(--display)" }}
            >
              What each Stellar SEP means for an integration
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              StellarCore displays labels such as SEP-1, SEP-24, and SEP-38 across anchor pages.
              Each label refers to a Stellar Ecosystem Proposal (SEP) discovered in an anchor&apos;s
              public <code className="font-mono text-xs text-[var(--white)]">stellar.toml</code> file.
              This guide explains what each of the six recorded SEPs does and where its evidence boundary ends.
            </p>
          </header>

          <nav
            aria-labelledby="guide-nav-heading"
            className="mt-6 flex flex-wrap gap-2 text-sm"
            data-sep-guide="jump-nav"
          >
            <h2 id="guide-nav-heading" className="sr-only">
              On this page
            </h2>
            {STELLAR_SEP_GUIDE_ENTRIES.map((entry) => (
              <a
                key={entry.id}
                href={`#${entry.id}`}
                className="rounded border border-[var(--ghost)] px-3 py-2 text-xs text-[var(--white)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                {entry.code}
              </a>
            ))}
            <a
              href="#references-heading"
              className="rounded border border-[var(--ghost)] px-3 py-2 text-xs text-[var(--white)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              References
            </a>
          </nav>

          <aside
            className="mt-6 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--white)] sm:p-5"
            aria-labelledby="guide-boundary-heading"
            data-sep-guide="guide-boundary"
          >
            <h2
              id="guide-boundary-heading"
              className="text-xs uppercase tracking-[0.2em] text-[var(--accent)]"
            >
              Explanatory guide only
            </h2>
            <p className="mt-2 text-[var(--muted)]">
              This page explains the six SEPs StellarCore records from persisted discovery metadata.
              Advertising a SEP never means an anchor is online, endorsed, recommended, or able to
              complete a payment. StellarCore is read-only and does not execute transfers, sign
              transactions, or authenticate customer accounts from this guide.
            </p>
          </aside>

          <section className="mt-10" aria-labelledby="recorded-seps-heading">
            <h2
              id="recorded-seps-heading"
              className="text-xl text-[var(--white)] sm:text-2xl"
              style={{ fontFamily: "var(--display)" }}
            >
              The six SEPs StellarCore records
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
              During SEP-1 synchronization, StellarCore checks for six specific SEP definitions
              and stores only the advertised numbers found in the anchor&apos;s metadata.
            </p>

            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              {STELLAR_SEP_GUIDE_ENTRIES.map((entry) => (
                <article
                  key={entry.id}
                  id={entry.id}
                  className="flex flex-col rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
                  data-sep-entry={entry.id}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent)]">
                      {entry.code}
                    </span>
                    <code className="break-all font-mono text-[11px] text-[var(--muted)]">
                      {entry.tomlField}
                    </code>
                  </div>

                  <h3 className="mt-2 text-lg leading-snug text-[var(--white)]">
                    {entry.title}
                  </h3>

                  <dl className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--muted)]">
                    <div>
                      <dt className="font-medium text-[var(--white)]">What it is for</dt>
                      <dd className="mt-1">{entry.whatItIsFor}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-[var(--white)]">When you would need it</dt>
                      <dd className="mt-1">{entry.whenYouNeedIt}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-[var(--white)]">
                        What it means when StellarCore shows it
                      </dt>
                      <dd className="mt-1">{entry.whatAdvertisingMeans}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-[var(--white)]">
                        What it does not mean
                      </dt>
                      <dd className="mt-1">{entry.whatAdvertisingDoesNotMean}</dd>
                    </div>
                  </dl>

                  <p className="mt-5 pt-3 border-t border-[var(--ghost)] text-xs">
                    <a
                      href={entry.specUrl}
                      rel="noopener noreferrer"
                      className={LINK_CLASSES}
                      data-sep-spec-link={entry.id}
                    >
                      Read official {entry.code} specification
                    </a>
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section
            className="mt-10 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
            aria-labelledby="references-heading"
          >
            <h2
              id="references-heading"
              className="text-xl text-[var(--white)]"
              style={{ fontFamily: "var(--display)" }}
            >
              Continue with the read-only sources
            </h2>
            <ul className="mt-4 grid gap-3 text-sm leading-relaxed sm:grid-cols-2">
              <li>
                <Link className={LINK_CLASSES} href="/learn/evidence-states">
                  Evidence and freshness states guide
                </Link>
                <span className="block text-xs text-[var(--muted)]">
                  How StellarCore separates reviewed configuration, persisted metadata, and rate observations.
                </span>
              </li>
              <li>
                <Link className={LINK_CLASSES} href="/dashboard">
                  Open the public dashboard
                </Link>
                <span className="block text-xs text-[var(--muted)]">
                  Inspect persisted anchors, advertised SEP metadata, and corridor rate evidence.
                </span>
              </li>
              <li>
                <Link className={LINK_CLASSES} href="/developers/explorer">
                  Inspect the public API explorer
                </Link>
                <span className="block text-xs text-[var(--muted)]">
                  Send allowlisted GET-only requests to inspect persisted anchor records.
                </span>
              </li>
              <li>
                <a
                  className={LINK_CLASSES}
                  href="https://github.com/Aboyeji-Isaac/StellarCore/blob/contributions/docs/stellar-sep-boundaries.md"
                  rel="noopener noreferrer"
                >
                  StellarCore SEP boundaries documentation
                </a>
                <span className="block text-xs text-[var(--muted)]">
                  Technical notes on how StellarCore implements read-only SEP boundaries.
                </span>
              </li>
            </ul>
          </section>

          <p className="mt-8 text-xs leading-relaxed text-[var(--muted)]">
            StellarCore does not initiate transfers, sign transactions, authenticate user accounts,
            or recommend anchors from this guide. It explains persisted SEP labels only.
          </p>
        </div>
      </main>
    </>
  );
}
