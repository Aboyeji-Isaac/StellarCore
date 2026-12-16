import type { Metadata } from "next";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { getReputationApiResult } from "@/lib/api/reputation";
import { MetricAvailabilityView } from "./MetricAvailabilityView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reputation Metric Availability — StellarCore",
  description:
    "Read-only view of which published reputation metrics hold a value for each reviewed anchor.",
};

export default async function ReputationMetricAvailabilityPage() {
  const result = await getReputationApiResult();

  return (
    <>
      <ProductHeader current="insights" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
      >
        <div className="mx-auto max-w-6xl">
          <nav aria-label="Breadcrumb" className="text-xs text-[var(--muted)]">
            <Link
              href="/dashboard"
              className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              Dashboard
            </Link>
            <span aria-hidden="true" className="px-2">/</span>
            <span aria-current="page">Reputation Metric Availability</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">Reputation evidence</p>
            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl"
              style={{ fontFamily: "var(--display)" }}
            >
              Reputation metric availability
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Shows which metrics in the public reputation list hold a value. A value
              being present says nothing about whether it is good, correct or a reason
              to trust an anchor. Zero counts as a value.
            </p>
          </header>

          <div className="mt-8">
            <MetricAvailabilityView
              response={result.status === 200 ? result.body : null}
              error={result.status === 200 ? null : result.body.error.message}
            />
          </div>
        </div>
      </main>
    </>
  );
}
