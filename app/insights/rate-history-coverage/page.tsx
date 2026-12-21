import { GAP_THRESHOLD_MS } from "@/constants/rates";

const CAPTURE_INTERVAL_HOURS = 24;
const LATENCY_ALLOWANCE_HOURS = 1;

export const dynamic = "force-dynamic";

export default function RateHistoryCoveragePage() {
  const gapLimitHours = GAP_THRESHOLD_MS / (60 * 60 * 1000);

  return (
    <main className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12">
      <div className="mx-auto max-w-6xl">
        <h1 className="mt-2 text-3xl leading-tight sm:text-4xl" style={{ fontFamily: "var(--display)" }}>
          Rate History Coverage
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          Daily rate capture coverage and gap reporting for corridor rate history.
        </p>

        <section aria-labelledby="gap-limit-heading" className="mt-10 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6">
          <h2 id="gap-limit-heading" className="mt-0 text-xl" style={{ fontFamily: "var(--display)" }}>
            Active gap limit
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Rate snapshots are expected to be captured every{" "}
            <strong>{CAPTURE_INTERVAL_HOURS}</strong> hours (daily, per the refresh cron).
            Captures up to <strong>{LATENCY_ALLOWANCE_HOURS}</strong> hour late are
            treated as on time and are not reported as gaps.
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Effective gap limit: <strong>{gapLimitHours} hours</strong>. Missed days
            beyond this limit are still reported as gaps, and chart line breaks
            remain intact. This reflects synchronization cadence, not anchor uptime.
          </p>
        </section>
      </div>
    </main>
  );
}
