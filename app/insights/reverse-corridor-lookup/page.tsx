import type { Metadata } from "next";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { getCorridorsApiResult } from "@/lib/api/corridors";
import { ReverseCorridorLookupClient } from "./client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reverse corridor lookup — StellarCore",
  description:
    "Check whether the reviewed corridor directory separately lists a corridor with the exact opposite assets and countries.",
};

export default async function ReverseCorridorLookupPage() {
  const result = await getCorridorsApiResult();

  return (
    <>
      <ProductHeader current="dashboard" />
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
            <span aria-current="page">Reverse corridor lookup</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">Corridor intelligence</p>
            <h1 className="display-font mt-2 text-3xl leading-tight sm:text-4xl">
              Reverse corridor lookup
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Select a reviewed corridor to check whether the public corridor directory also
              lists a separate corridor with the exact opposite assets and countries.
            </p>
          </header>

          <ReverseCorridorLookupClient result={result} />
        </div>
      </main>
    </>
  );
}
