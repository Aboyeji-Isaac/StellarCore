import type { Metadata } from "next";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import { EXPLORE_GROUPS } from "@/lib/navigation/explorePages";

export const metadata: Metadata = {
  title: "Explore — StellarCore",
  description: "Browse public StellarCore pages by purpose.",
};

export default function ExplorePage() {
  return (
    <>
      <ProductHeader current="explore" />
      <main id="main-content" className="min-h-screen bg-[var(--black)] px-4 py-10 text-[var(--white)] sm:px-8 lg:px-12">
        <div className="mx-auto max-w-6xl">
          <p className="eyebrow">Explore StellarCore</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Find a page by purpose</h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
            Browse reviewed directory records, stored evidence, and read-only developer material. Descriptions explain
            what each page shows; they do not promise live availability, guaranteed rates, or transaction support.
          </p>
          <div className="mt-9 grid gap-8 md:grid-cols-2">
            {EXPLORE_GROUPS.map((group) => (
              <section key={group.title} aria-labelledby={`explore-${group.title.toLowerCase().replaceAll(" ", "-")}`}>
                <h2 id={`explore-${group.title.toLowerCase().replaceAll(" ", "-")}`} className="text-xl">
                  {group.title}
                </h2>
                <ul className="mt-3 space-y-3">
                  {group.pages.map((page) => (
                    <li key={page.href} className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4">
                      <Link href={page.href} className="font-medium text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">
                        {page.title}
                      </Link>
                      <p className="mt-1 text-sm text-[var(--muted)]">{page.description}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
