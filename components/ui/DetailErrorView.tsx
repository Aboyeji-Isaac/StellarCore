import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import type { DetailResourceKind } from "@/lib/api/detailPageHelpers";

type DetailErrorViewProps = Readonly<{
  resource: DetailResourceKind;
  onRetry?: () => void;
  isRetrying?: boolean;
}>;

const ERROR_COPY: Record<DetailResourceKind, Readonly<{
  heading: string;
  explanation: string;
}>> = {
  anchor: {
    heading: "Unable to load this anchor right now.",
    explanation:
      "StellarCore could not read the persisted anchor record from storage. This is a data read failure, not a missing anchor. It is temporary and does not mean the anchor is down.",
  },
  corridor: {
    heading: "Unable to load this corridor right now.",
    explanation:
      "StellarCore could not read the persisted corridor record from storage. This is a data read failure, not a missing corridor. It is temporary and does not mean the corridor or its anchors are down.",
  },
};

export function DetailErrorView({
  resource,
  onRetry,
  isRetrying = false,
}: DetailErrorViewProps) {
  const copy = ERROR_COPY[resource];

  return (
    <>
      <ProductHeader current="detail" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
      >
        <div className="mx-auto max-w-3xl">
          <nav aria-label="Breadcrumb" className="text-xs text-[var(--muted)]">
            <Link
              href="/dashboard"
              className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              Dashboard
            </Link>
            <span aria-hidden="true" className="px-2">/</span>
            <span aria-current="page">Unavailable</span>
          </nav>

          <section
            role="alert"
            aria-labelledby="detail-error-heading"
            data-evidence-state="unavailable"
            className="mt-8 rounded-lg border border-[rgba(238,143,129,0.35)] bg-[rgba(238,143,129,0.08)] p-6"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#ee8f81]">
              Unavailable<span className="sr-only">: </span>
            </p>
            <h1
              id="detail-error-heading"
              className="mt-2 text-2xl leading-tight text-[var(--white)] sm:text-3xl display-font"
            >
              {copy.heading}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              {copy.explanation}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {onRetry ? (
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={isRetrying}
                  aria-busy={isRetrying || undefined}
                  className="inline-flex items-center rounded-md border border-[var(--accent)] bg-[var(--accent)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#07100d] transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                >
                  {isRetrying ? "Trying again…" : "Try again"}
                </button>
              ) : null}
              <Link
                href="/dashboard"
                className="inline-flex items-center rounded-md border border-[var(--ghost)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--white)] transition-colors hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
              >
                Back to dashboard
              </Link>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
