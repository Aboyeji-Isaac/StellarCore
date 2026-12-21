import Image from "next/image";
import Link from "next/link";

export const STELLARCORE_GITHUB_URL = "https://github.com/Aboyeji-Isaac/StellarCore";
export const STELLARCORE_API_REFERENCE_URL =
  "https://github.com/Aboyeji-Isaac/StellarCore/blob/main/docs/api-reference.md";

export const FOOTER_READ_ONLY_STATEMENT =
  "Read-only evidence for an open financial network. StellarCore does not move money, give advice, or guarantee rates.";

export type FooterLink = Readonly<{
  label: string;
  href: string;
  external: boolean;
}>;

export const FOOTER_LINKS: readonly FooterLink[] = Object.freeze([
  Object.freeze({ label: "Home", href: "/", external: false }),
  Object.freeze({ label: "Dashboard", href: "/dashboard", external: false }),
  Object.freeze({ label: "About", href: "/about", external: false }),
  Object.freeze({ label: "API reference", href: STELLARCORE_API_REFERENCE_URL, external: true }),
  Object.freeze({ label: "GitHub repository", href: STELLARCORE_GITHUB_URL, external: true }),
]);

/**
 * Returns the UTC calendar year so server rendering and client expectations
 * agree across timezones and roll over automatically at New Year.
 */
export function getFooterYear(date: Date = new Date()): number {
  return date.getUTCFullYear();
}

type ProductFooterProps = Readonly<{
  year?: number;
}>;

export function ProductFooter({ year }: ProductFooterProps) {
  const currentYear = year ?? getFooterYear();

  return (
    <footer className="product-footer mt-auto border-t border-[var(--ghost)] bg-[var(--black)] px-4 py-8 text-[var(--muted)] sm:px-8 lg:px-12">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 max-w-md space-y-2">
            <Link
              className="brand text-[var(--white)] transition-colors hover:text-[var(--accent)]"
              href="/"
            >
              <Image
                className="brand-logo"
                src="/StellarCore-logo.png"
                alt=""
                width={135}
                height={128}
                aria-hidden="true"
              />
              StellarCore
            </Link>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              {FOOTER_READ_ONLY_STATEMENT}
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs uppercase tracking-[0.1em] text-[var(--white)]"
          >
            {FOOTER_LINKS.map((link) =>
              link.external ? (
                <a
                  key={link.href}
                  className="inline-flex items-center gap-1 py-1 transition-colors hover:text-[var(--accent)]"
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>{link.label}</span>
                  <span className="sr-only"> (external site, opens in a new tab)</span>
                  <span aria-hidden="true">↗</span>
                </a>
              ) : (
                <Link
                  key={link.href}
                  className="inline-flex items-center py-1 transition-colors hover:text-[var(--accent)]"
                  href={link.href}
                >
                  {link.label}
                </Link>
              ),
            )}
          </nav>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--ghost)] pt-4 text-xs text-[var(--muted)]">
          <span>© {currentYear} StellarCore</span>
          <span>Read-only Stellar intelligence</span>
        </div>
      </div>
    </footer>
  );
}
