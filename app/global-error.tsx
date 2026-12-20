"use client";

import Link from "next/link";

export default function GlobalError({ reset }: Readonly<{ reset: () => void }>) {
  return (
    <html lang="en">
      <body>
        <header className="product-header product-header--solid" data-nav>
          <Link className="brand" href="/" aria-label="StellarCore home">
            StellarCore
          </Link>
          <nav className="product-nav" aria-label="Primary navigation">
            <Link href="/">Home</Link>
            <Link className="product-header-cta" href="/dashboard">
              Dashboard <span aria-hidden="true">↗</span>
            </Link>
          </nav>
        </header>
        <main
          id="main-content"
          className="min-h-screen bg-[var(--black)] px-4 py-10 text-[var(--white)] sm:px-8"
        >
          <div className="mx-auto max-w-2xl">
            <p className="eyebrow">Unexpected error</p>
            <h1
              className="mt-2 text-3xl leading-tight sm:text-4xl"
              style={{ fontFamily: "var(--display)" }}
            >
              Something went wrong
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
              StellarCore could not load the application layout. No internal details
              were shown. You can try again or continue from the home page or
              dashboard.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => reset()}
                className="rounded border border-[var(--accent)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
              >
                Try again
              </button>
              <Link
                href="/"
                className="rounded border border-[var(--ghost)] px-4 py-2 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
              >
                Home
              </Link>
              <Link
                href="/dashboard"
                className="rounded border border-[var(--ghost)] px-4 py-2 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
              >
                Dashboard
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
