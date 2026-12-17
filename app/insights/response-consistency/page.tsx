
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { getCorridorsApiResult } from "@/lib/api/corridors";
import { getRatesApiResult } from "@/lib/api/rates";
import { getRateHistoryApiResult } from "@/lib/api/rateHistory";
import { inspectResponseConsistency } from "./logic";
import {
  selectResponseConsistencyCorridor,
  type ResponseConsistencySearchParams,
} from "./selection";
import { ResponseConsistencyView } from "./ResponseConsistencyView";

type Props = Readonly<{
  searchParams?: Promise<ResponseConsistencySearchParams>;
}>;

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Response consistency — StellarCore",
  description:
    "Inspect consistency between published rate and rate-history API response fields.",
};

function PageShell({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <ProductHeader current="dashboard" />

      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
      >
        <div className="mx-auto max-w-7xl">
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
            <span aria-current="page">Response consistency</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">API response evidence</p>

            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl"
              style={{ fontFamily: "var(--display)" }}
            >
              Response consistency
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Inspect whether the published rate and historical rate responses
              agree with their own reported fields. This is a read-only
              diagnostic view. It does not recalculate medians, determine
              anchor reliability, or turn missing evidence into a passing
              result.
            </p>
          </header>

          {children}
        </div>
      </main>
    </>
  );
}

export default async function ResponseConsistencyPage({
  searchParams,
}: Props) {
  const params = searchParams ? await searchParams : {};
  const corridorsResult = await getCorridorsApiResult();

  if (corridorsResult.status !== 200) {
    return (
      <PageShell>
        <div
          role="alert"
          className="mt-8 rounded-lg border border-[rgba(238,143,129,0.35)] bg-[rgba(238,143,129,0.08)] p-5 text-sm text-[#ee8f81]"
        >
          <p className="font-semibold uppercase tracking-wide">
            Reviewed corridors unavailable
          </p>
          <p className="mt-2">
            Unable to load reviewed corridors:{" "}
            {corridorsResult.body.error.message}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            No corridor was selected and no consistency checks were inferred.
          </p>
        </div>
      </PageShell>
    );
  }

  const corridors = corridorsResult.body.corridors;
  const selectedCorridorSlug = selectResponseConsistencyCorridor(
    params,
    corridors,
  );

  if (!selectedCorridorSlug) {
    return (
      <PageShell>
        <section className="mt-8">
          <ResponseConsistencyView
            corridors={corridors}
            selectedCorridorSlug=""
            report={null}
          />
        </section>
      </PageShell>
    );
  }

  const [ratesResult, historyResult] = await Promise.all([
    getRatesApiResult(selectedCorridorSlug),
    getRateHistoryApiResult(selectedCorridorSlug, "30"),
  ]);

  const report = inspectResponseConsistency({
    corridorSlug: selectedCorridorSlug,
    latest:
      ratesResult.status === 200
        ? { ok: true, data: ratesResult.body }
        : {
            ok: false,
            error: ratesResult.body.error.message,
          },
    history:
      historyResult.status === 200
        ? { ok: true, data: historyResult.body }
        : {
            ok: false,
            error: historyResult.body.error.message,
          },
    evaluatedAt: new Date().toISOString(),
  });

  return (
    <PageShell>
      <section aria-label="Response consistency evidence" className="mt-8">
        <ResponseConsistencyView
          corridors={corridors}
          selectedCorridorSlug={selectedCorridorSlug}
          report={report}
        />
      </section>
    </PageShell>
  );
}
