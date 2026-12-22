import type { Metadata } from "next";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { CAPTURE_LATENCY_ALLOWANCE_MS, GAP_THRESHOLD_MS } from "@/constants/rates";
import { RateHistoryCoverageClient } from "./RateHistoryCoverageClient";

type Props = Readonly<{
  searchParams?: Promise<Readonly<{ corridor?: string | string[]; days?: string | string[] }>>;
}>;

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rate-history coverage — StellarCore",
  description:
    "Honest overview of persisted observation points and chronological evidence gaps across supported historical rate windows without inventing uptime.",
};

export default async function RateHistoryCoveragePage({ searchParams }: Props) {
  const params = searchParams ? await searchParams : {};
  return (
    <>
      <ProductHeader current="dashboard" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
      >
        <div className="mx-auto max-w-6xl">
          <header className="max-w-3xl">
            <p className="eyebrow">Rate intelligence</p>
            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl display-font"
            >
              Rate-history coverage
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Historical rate analysis requires distinguishing periods with recorded evidence
              from periods where no observations were stored. This view summarizes distinct
              observed UTC calendar dates and chronological intervals between returned points.
              Missing observations are reported transparently as absence of stored records rather
              than assumed endpoint failures or artificial uptime percentages.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Effective gap limit: {GAP_THRESHOLD_MS / 3_600_000} hours. Rates are captured once a day, and a
              capture up to {CAPTURE_LATENCY_ALLOWANCE_MS / 3_600_000} hour late is not counted as a gap. The limit
              reflects the synchronization cadence, not anchor uptime.
            </p>
          </header>

          <RateHistoryCoverageClient
            initialCorridorParam={params.corridor}
            initialDaysParam={params.days}
          />
        </div>
      </main>
    </>
  );
}
