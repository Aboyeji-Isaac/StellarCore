import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAnchorApiResult } from "@/lib/api/anchors";
import { getRatesApiResult } from "@/lib/api/rates";
import { formatHistoricalAmount, formatHistoricalFee } from "@/lib/rates/historicalFeeRecords";
import { formatCaptureTimeUTC } from "@/lib/rates/captureOffsets";
import { ProductHeader } from "@/components/ui/ProductHeader";

type Props = Readonly<{ params: Promise<Readonly<{ slug: string }>> }>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await getAnchorApiResult(slug);
  if (result.status !== 200) return { title: "Anchor not found — StellarCore" };
  return {
    title: `${result.body.anchor.name} — StellarCore`,
    description: `Read-only recorded rate evidence for ${result.body.anchor.name}.`,
  };
}

export default async function AnchorPage({ params }: Props) {
  const { slug } = await params;
  const anchorResult = await getAnchorApiResult(slug);
  if (anchorResult.status === 404 || anchorResult.status === 400) notFound();
  if (anchorResult.status !== 200) {
    return <PageError message={anchorResult.body.error.message} />;
  }

  const { anchor } = anchorResult.body;

  return (
    <>
      <ProductHeader current="dashboard" />
      <main id="main-content" className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12">
        <div className="mx-auto max-w-6xl">
          <nav aria-label="Breadcrumb" className="text-xs text-[var(--muted)]">
            <Link href="/dashboard" className="underline underline-offset-4">Dashboard</Link>
            <span aria-hidden="true" className="px-2">/</span>
            <span>{anchor.name}</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">Anchor detail</p>
            <h1 className="mt-2 text-3xl leading-tight sm:text-4xl" style={{ fontFamily: "var(--display)" }}>
              {anchor.name}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              {anchor.homeDomain} · Persisted synchronization status: {anchor.status}
            </p>
          </header>

          <section aria-labelledby="latest-rates-heading" className="mt-10">
            <p className="eyebrow">Recorded evidence · indicative</p>
            <h2 id="latest-rates-heading" className="mt-2 text-2xl" style={{ fontFamily: "var(--display)" }}>
              Latest recorded rates
            </h2>
            <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
              These are persisted indicative observations, not live offers or recommendations.
              The stored rate is the amount of source currency for one unit of destination currency.
            </p>

            {anchor.corridors.length === 0 ? (
              <p className="mt-5 text-sm text-[var(--muted)]">No corridors are associated with this anchor.</p>
            ) : (
              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                {await Promise.all(anchor.corridors.map(async (corridor) => {
                  let result;
                  try {
                    result = await getRatesApiResult(corridor.slug);
                  } catch {
                    result = null;
                  }
                  const observation = result?.status === 200
                    ? result.body.observations.find((item) => item.anchor.slug === anchor.slug)
                    : undefined;

                  return (
                    <article key={corridor.slug} className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-lg" style={{ fontFamily: "var(--display)" }}>
                          {corridor.sourceAsset} ({corridor.sourceCountry}) → {corridor.destinationAsset} ({corridor.destinationCountry})
                        </h3>
                        <Link href={`/corridors/${corridor.slug}`} className="text-xs underline underline-offset-4 text-[var(--muted)]">
                          Corridor
                        </Link>
                      </div>

                      {result === null || result.status !== 200 ? (
                        <p className="mt-4 text-sm text-[var(--muted)]" role="status">
                          This corridor&apos;s recorded rates could not be read.
                        </p>
                      ) : !observation ? (
                        <p className="mt-4 text-sm text-[var(--muted)]">
                          No recorded rate is currently saved for {anchor.name} in this corridor.
                        </p>
                      ) : (
                        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                          <div>
                            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Recorded rate</dt>
                            <dd className="mt-1 text-lg" style={{ fontFamily: "var(--display)" }}>
                              {formatHistoricalAmount(observation.destinationAmount) === "Unavailable"
                                ? "Unavailable"
                                : `${observation.rate} ${corridor.sourceAsset}`}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Source amount</dt>
                            <dd className="mt-1">
                              {formatHistoricalAmount(observation.sourceAmount) === "Unavailable"
                                ? "Unavailable"
                                : `${formatHistoricalAmount(observation.sourceAmount)} ${corridor.sourceAsset}`}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Destination amount</dt>
                            <dd className="mt-1">{formatHistoricalAmount(observation.destinationAmount)} {corridor.destinationAsset}</dd>
                          </div>
                          <div>
                            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Fee</dt>
                            <dd className="mt-1">{formatHistoricalFee(observation.fee)} {corridor.destinationAsset}</dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Captured in UTC</dt>
                            <dd className="mt-1 text-[var(--muted)]">
                              {formatCaptureTimeUTC(observation.capturedAt)}
                              {" · "}
                              {observation.freshness.state === "stale"
                                ? "Saved older copy · stale"
                                : `${observation.freshness.state} · persisted copy`}
                            </dd>
                          </div>
                        </dl>
                      )}
                    </article>
                  );
                }))}
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function PageError({ message }: Readonly<{ message: string }>) {
  return (
    <main id="main-content" className="min-h-screen bg-[var(--black)] px-4 py-10 text-[var(--white)]">
      <div className="mx-auto max-w-3xl rounded-lg border border-[rgba(238,143,129,0.35)] p-6 text-[#ee8f81]" role="alert">
        {message}
      </div>
    </main>
  );
}
