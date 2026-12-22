import { ProductHeader } from "@/components/ui/ProductHeader";

export function AnchorErrorState({ message }: { message: string }) {
  return (
    <>
      <ProductHeader current="detail" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-10 text-[var(--white)] sm:px-8"
      >
        <div className="mx-auto max-w-3xl">
          <p className="eyebrow">Anchor unavailable</p>
          <h1
            className="mt-2 text-3xl leading-tight sm:text-4xl display-font"
          >
            Unable to load this anchor
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
            StellarCore could not read this anchor right now. This is a data read
            failure, not a missing anchor.
          </p>
          <div
            className="mt-5 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] p-6 text-[var(--danger)]"
            role="alert"
          >
            {message}
          </div>
        </div>
      </main>
    </>
  );
}
