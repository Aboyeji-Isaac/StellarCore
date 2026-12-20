import { ProductHeader } from "@/components/ui/ProductHeader";

/**
 * Top-level failure to read the corridor itself (not a 404). Rendered as the
 * page's only main landmark inside the route's error branch.
 */
export function CorridorPageError({ message }: Readonly<{ message: string }>) {
  return (
    <>
      <ProductHeader current="detail" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-10 text-[var(--white)] sm:px-8"
      >
        <div className="mx-auto max-w-3xl">
          <p className="eyebrow">Corridor unavailable</p>
          <h1
            className="mt-2 text-3xl leading-tight sm:text-4xl"
            style={{ fontFamily: "var(--display)" }}
          >
            Unable to load this corridor
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
            StellarCore could not read this corridor right now. This is a data read
            failure, not a missing corridor.
          </p>
          <div
            className="mt-5 rounded-lg border border-[rgba(238,143,129,0.35)] p-6 text-[#ee8f81]"
            role="alert"
          >
            {message}
          </div>
        </div>
      </main>
    </>
  );
}
