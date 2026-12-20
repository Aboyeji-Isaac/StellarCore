import type { Metadata } from "next";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { getCorridorsApiResult } from "@/lib/api/corridors";
import { getRateHistoryApiResult } from "@/lib/api/rateHistory";
import { RATE_CHANGE_WINDOWS } from "@/lib/rates/rateChanges";
import { RateChangesView } from "./RateChangesView";

type Props = Readonly<{
  searchParams?: Promise<Readonly<{ corridor?: string; days?: string }>>;
}>;

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Recorded Rate Changes — StellarCore",
  description:
    "Read-only change between the first and last recorded rates for each anchor in a reviewed corridor and window.",
};

const DEFAULT_DAYS = 30;

function resolveDays(value: string | undefined): number {
  const parsed = Number(value);
  return RATE_CHANGE_WINDOWS.some((window) => window.days === parsed)
    ? parsed
    : DEFAULT_DAYS;
}

export default async function RateChangesPage({ searchParams }: Props) {
  const resolvedParams = searchParams ? await searchParams : {};
  const corridorsResult = await getCorridorsApiResult();
  const corridors = corridorsResult.status === 200 ? corridorsResult.body.corridors : [];
  const corridorsError =
    corridorsResult.status === 200 ? null : corridorsResult.body.error.message;

  const selectedCorridorSlug =
    resolvedParams.corridor && corridors.some((c) => c.slug === resolvedParams.corridor)
      ? resolvedParams.corridor
      : (corridors[0]?.slug ?? null);
  const days = resolveDays(resolvedParams.days);

  const historyResult = selectedCorridorSlug
    ? await getRateHistoryApiResult(selectedCorridorSlug, String(days))
    : null;

  const initialHistory = historyResult?.status === 200 ? historyResult.body : null;
  const initialError =
    historyResult && historyResult.status !== 200 ? historyResult.body.error.message : null;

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
            <span aria-hidden="true" className="px-2">
              /
            </span>
            <span aria-current="page">Recorded Rate Changes</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">Historical Analytics</p>
            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl"
              style={{ fontFamily: "var(--display)" }}
            >
              Recorded rate changes by anchor
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Compare the first and last recorded rate for each anchor within one
              reviewed corridor and window. Each anchor is compared only with its
              own earlier recorded rates. These are recorded observations only;
              this page does not predict, rate or recommend anything.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
              The stored rate is the amount of the source asset for one unit of the
              destination asset. For USDC to BRL, a higher number means one BRL
              costs more USDC.
            </p>
          </header>

          <section aria-labelledby="rate-changes-heading" className="mt-8">
            <h2 id="rate-changes-heading" className="sr-only">
              Recorded rate changes by anchor
            </h2>
            {selectedCorridorSlug === null ? (
              <div
                role={corridorsError ? "alert" : "status"}
                data-testid="rate-changes-no-corridors"
                className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]"
              >
                {corridorsError
                  ? "Unable to load reviewed corridors right now. This is a read failure, not an empty list."
                  : "No reviewed corridors are currently recorded."}
              </div>
            ) : (
              <RateChangesView
                corridors={corridors}
                selectedCorridorSlug={selectedCorridorSlug}
                initialDays={days}
                initialHistory={initialHistory}
                initialError={initialError}
              />
            )}
          </section>
        </div>
      </main>
    </>
  );
}
