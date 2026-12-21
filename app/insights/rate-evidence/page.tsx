import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { getCorridorsApiResult } from "@/lib/api/corridors";
import {
  readRateEvidence,
  resolveRateEvidenceWindowDays,
  selectRateEvidenceCorridorSlug,
} from "@/lib/rates/rateEvidenceReadModel";
import { RateEvidenceExplanation, RateEvidenceView } from "./RateEvidenceView";

type Props = Readonly<{
  searchParams?: Promise<
    Readonly<Record<string, string | readonly string[] | undefined>>
  >;
}>;

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rate evidence — StellarCore",
  description:
    "Read-only list of recorded rates for one reviewed corridor, with the source type, request version and configuration fingerprint recorded at capture time.",
};

function PageShell({ children }: Readonly<{ children: ReactNode }>) {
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
            <span aria-current="page">Rate evidence</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">Persisted rate evidence</p>
            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl"
              style={{ fontFamily: "var(--display)" }}
            >
              Rate evidence
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Every recorded rate for one reviewed corridor over the last 7, 30
              or 90 days, newest first, with the source details recorded when
              it was captured. This page is read-only: it never fetches a live
              rate and never fills missing details in from current settings.
            </p>
          </header>

          <RateEvidenceExplanation />

          {children}
        </div>
      </main>
    </>
  );
}

export default async function RateEvidencePage({ searchParams }: Props) {
  const params = searchParams ? await searchParams : {};
  const windowDays = resolveRateEvidenceWindowDays(params.days);
  const corridorsResult = await getCorridorsApiResult();

  if (corridorsResult.status !== 200) {
    return (
      <PageShell>
        <section aria-label="Rate evidence" className="mt-8">
          <div
            role="alert"
            data-testid="rate-evidence-corridors-error"
            className="rounded-lg border border-[rgba(238,143,129,0.35)] bg-[rgba(238,143,129,0.08)] p-5 text-sm text-[#ee8f81]"
          >
            <p className="font-semibold">Unable to load reviewed corridors.</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              No corridor was selected and no rate evidence was read. This does
              not mean no rates were recorded; please try again later.
            </p>
          </div>
        </section>
      </PageShell>
    );
  }

  const corridors = corridorsResult.body.corridors;
  const selectedCorridorSlug = selectRateEvidenceCorridorSlug(
    params.corridor,
    corridors,
  );

  if (selectedCorridorSlug === null) {
    return (
      <PageShell>
        <section aria-label="Rate evidence" className="mt-8">
          <div
            role="status"
            data-testid="rate-evidence-no-corridors"
            className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]"
          >
            No reviewed corridors are currently persisted, so there is no
            corridor whose rate evidence could be read.
          </div>
        </section>
      </PageShell>
    );
  }

  const result = await readRateEvidence(selectedCorridorSlug, windowDays);

  return (
    <PageShell>
      <section aria-label="Rate evidence" className="mt-8">
        <RateEvidenceView
          corridors={corridors}
          selectedCorridorSlug={selectedCorridorSlug}
          windowDays={windowDays}
          result={result}
        />
      </section>
    </PageShell>
  );
}
