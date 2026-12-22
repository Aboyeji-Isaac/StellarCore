import type { Metadata } from "next";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { getAnchorsApiResult } from "@/lib/api/anchors";
import { AnchorSyncStatusGroupsClient } from "./client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Anchor sync status groups — StellarCore",
  description:
    "Anchors from the public anchor directory grouped by their last synchronized status.",
};

export default async function AnchorSyncStatusGroupsPage() {
  const result = await getAnchorsApiResult();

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
            <span aria-current="page">Anchor sync status groups</span>
          </nav>

          <header className="mt-8 max-w-3xl">
            <p className="eyebrow">Anchor intelligence</p>
            <h1 className="display-font mt-2 text-3xl leading-tight sm:text-4xl">
              Anchor sync status groups
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Read-only grouping of the public anchor directory by the exact{" "}
              <code>status</code> each anchor was stored with at its last
              synchronization.
            </p>
          </header>

          <AnchorSyncStatusGroupsClient result={result} />
        </div>
      </main>
    </>
  );
}
