import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";

export default function NotFound() {
  return (
    <>
      <ProductHeader current="detail" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-10 text-[var(--white)] sm:px-8"
      >
        <div className="mx-auto max-w-2xl">
          <p className="eyebrow">Page not found</p>
          <h1
            className="mt-2 text-3xl leading-tight sm:text-4xl"
            style={{ fontFamily: "var(--display)" }}
          >
            Page not found
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
            This address does not match a page on StellarCore. Check the address or
            continue from the home page or dashboard.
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
