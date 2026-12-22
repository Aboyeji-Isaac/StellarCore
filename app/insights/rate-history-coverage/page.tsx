import type { Metadata } from "next";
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
    <main className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12">
      <div className="mx-auto max-w-6xl">
        <h1 className="mt-2 text-3xl leading-tight sm:text-4xl" style={{ fontFamily: "var(--display)" }}>
          Rate History Coverage
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          Daily rate capture coverage and gap reporting for corridor rate history.
        </p>

          <RateHistoryCoverageClient
            initialCorridorParam={params.corridor}
            initialDaysParam={params.days}
          />
        </div>
      </main>
  );
}
