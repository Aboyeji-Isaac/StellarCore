import type { Metadata } from "next";
import Link from "next/link";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { SnapshotSourceOverlapPanel } from "@/components/insights/SnapshotSourceOverlapPanel";
import { getRatesApiResult } from "@/lib/api/rates";
import type { PublicRatesResponse } from "@/types/api/rates";

export const metadata: Metadata = {
  title: "Snapshot source overlap — StellarCore",
};

export const dynamic = "force-dynamic";

type Props = Readonly<{
  searchParams: Promise<Readonly<{ corridor?: string | string[]; days?: string | string[] }>>;
}>;

export default async function SnapshotSourceOverlapPage({ searchParams }: Props) {
  const params = await searchParams;
  const corridor = first(params.corridor);
  const daysText = first(params.days);
  const parsedDays = daysText && /^\d+$/.test(daysText) ? Number(daysText) : 30;
  const days = Number.isInteger(parsedDays) && parsedDays > 0 ? parsedDays : 30;
  const knownCorridor = corridor
    ? CORRIDOR_REGISTRY.find((item) => item.slug === corridor)
    : undefined;
  let initialRatesResult: PublicRatesResponse | null = null;
  let initialReadFailed = false;
  if (knownCorridor) {
    try {
      const result = await getRatesApiResult(knownCorridor.slug);
      if (result.status === 200) initialRatesResult = result.body;
      else initialReadFailed = true;
    } catch {
      initialReadFailed = true;
    }
  }

  return (
    <>
      <ProductHeader current="dashboard" />
      <main id="main-content" className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12">
        <div className="mx-auto max-w-6xl">
          <nav aria-label="Breadcrumb" className="text-xs text-[var(--muted)]">
            <Link href="/dashboard" className="underline underline-offset-4">Dashboard</Link>
            <span aria-hidden="true" className="px-2">/</span>
            <span>Snapshot source overlap</span>
          </nav>
          <SnapshotSourceOverlapPanel
            corridors={CORRIDOR_REGISTRY}
            initialCorridor={corridor}
            initialDays={days}
            initialRatesResult={initialRatesResult}
            initialReadFailed={initialReadFailed}
          />
        </div>
      </main>
    </>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
