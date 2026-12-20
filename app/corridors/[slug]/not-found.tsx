import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";

export default function CorridorNotFound() {
  return (
    <>
      <ProductHeader current="detail" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-10 text-[var(--white)] sm:px-8"
      >
        <div className="mx-auto max-w-2xl">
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
            <span aria-current="page">Corridor</span>
          </nav>
          <p className="eyebrow mt-8">Corridor not listed</p>
          <h1
            className="mt-2 text-3xl leading-tight sm:text-4xl"
            style={{ fontFamily: "var(--display)" }}
          >
            Corridor not in StellarCore&apos;s reviewed list
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
            This corridor is not in StellarCore&apos;s reviewed list. StellarCore
            only shows corridor details for reviewed corridors. Check the address or
            continue from the dashboard.
          </p>
          <nav aria-label="Continue" className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/"
              className="rounded border border-[var(--ghost)] px-4 py-2 text-sm text-[var(--white)] transition-colors hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              Home
            </Link>
            <Link
              href="/dashboard"
              className="rounded border border-[var(--ghost)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--white)] transition-colors hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              Dashboard
            </Link>
          </nav>
        </div>
      </main>
    </>
  );
}
