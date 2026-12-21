"use client";

import { useEffect, useState } from "react";
import type { CorridorRegistryEntry } from "@/types/corridor";
import type { PublicRatesResponse } from "@/types/api/rates";
import { formatSourceCount } from "@/lib/rates/medianExtrema";

type Props = Readonly<{
  corridors: readonly CorridorRegistryEntry[];
  initialCorridor?: string;
  initialDays: number;
  initialRatesResult?: PublicRatesResponse | null;
  initialReadFailed?: boolean;
}>;

export function SnapshotSourceOverlapPanel({
  corridors,
  initialCorridor,
  initialDays,
  initialRatesResult = null,
  initialReadFailed = false,
}: Props) {
  const [corridor, setCorridor] = useState(initialCorridor ?? "");
  const [days, setDays] = useState(initialDays);
  const [rates, setRates] = useState<PublicRatesResponse | null>(initialRatesResult);
  const [readFailed, setReadFailed] = useState(initialReadFailed);
  const [loading, setLoading] = useState(false);
  const knownCorridor = corridor
    ? corridors.find((item) => item.slug === corridor)
    : undefined;

  useEffect(() => {
    if (!knownCorridor) {
      setRates(null);
      setReadFailed(false);
      setLoading(false);
      return;
    }

    if (corridor === initialCorridor && initialRatesResult !== undefined) {
      setRates(initialRatesResult);
      setReadFailed(initialReadFailed);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setReadFailed(false);
    void fetch(`/api/rates?corridor=${encodeURIComponent(corridor)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("rates-read-failed");
        const body = await response.json() as PublicRatesResponse;
        setRates(body);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRates(null);
        setReadFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [corridor, initialCorridor, initialRatesResult, initialReadFailed, knownCorridor]);

  function updateAddress(nextCorridor: string, nextDays: number) {
    const url = new URL(window.location.href);
    if (nextCorridor) url.searchParams.set("corridor", nextCorridor);
    else url.searchParams.delete("corridor");
    url.searchParams.set("days", String(nextDays));
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }

  return (
    <>
      <header className="mt-8 max-w-3xl">
        <p className="eyebrow">Insight</p>
        <h1 className="mt-2 text-3xl leading-tight sm:text-4xl" style={{ fontFamily: "var(--display)" }}>
          Snapshot source overlap
        </h1>
      </header>

      <form className="mt-6 flex flex-col gap-4 sm:flex-row" onSubmit={(event) => event.preventDefault()}>
        <div className="w-full sm:w-auto">
          <label htmlFor="overlap-corridor" className="block text-xs uppercase tracking-wide text-[var(--muted)]">
            Corridor
          </label>
          <select
            id="overlap-corridor"
            value={corridor}
            onChange={(event) => {
              setCorridor(event.target.value);
              updateAddress(event.target.value, days);
            }}
            className="mt-2 min-h-11 w-full rounded-md border border-[var(--ghost)] bg-[var(--surface)] px-3 py-2 text-[var(--white)] sm:w-auto"
          >
            <option value="">Choose a corridor</option>
            {corridors.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.assetCodeFrom} → {item.assetCodeTo} ({item.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="w-full sm:w-auto">
          <label htmlFor="overlap-days" className="block text-xs uppercase tracking-wide text-[var(--muted)]">
            Window
          </label>
          <select
            id="overlap-days"
            value={[7, 30, 90].includes(days) ? days : "custom"}
            onChange={(event) => {
              const nextDays = event.target.value === "custom"
                ? days
                : Number(event.target.value);
              setDays(nextDays);
              updateAddress(corridor, nextDays);
            }}
            className="mt-2 min-h-11 w-full rounded-md border border-[var(--ghost)] bg-[var(--surface)] px-3 py-2 text-[var(--white)] sm:w-auto"
          >
            {[7, 30, 90].includes(days) ? null : <option value="custom">{days} days</option>}
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
          </select>
        </div>
      </form>

      <section aria-live="polite" className="mt-8 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5">
        {!corridor ? (
          <p className="text-sm text-[var(--muted)]">Choose a corridor to view snapshot source overlap.</p>
        ) : !knownCorridor ? (
          <p className="text-sm text-[#ee8f81]" role="alert">The selected corridor is unknown.</p>
        ) : loading ? (
          <p className="text-sm text-[var(--muted)]" role="status">Reading snapshot source overlap…</p>
        ) : readFailed ? (
          <p className="text-sm text-[#ee8f81]" role="alert">
            Snapshot source overlap could not be read. Please try again.
          </p>
        ) : !rates || rates.observations.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No snapshot source overlap evidence is available for {knownCorridor.assetCodeFrom} → {knownCorridor.assetCodeTo} in the last {days} days.
          </p>
        ) : (
          <div className="text-sm">
            {rates.observations.every((observation) => observation.freshness.state === "stale") ? (
              <p className="text-[#ee8f81]" role="status">
                Saved older copy · stale snapshot evidence in the last {days} days.
              </p>
            ) : (
              <p className="text-[var(--muted)]">
                Showing snapshot source overlap for the last {days} days.
              </p>
            )}
            <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Independent sources</dt>
                <dd className="mt-1">{formatSourceCount(rates.sourceCount) ?? "Unavailable"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Fresh sources</dt>
                <dd className="mt-1">{formatSourceCount(rates.freshSourceCount) ?? "Unavailable"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-[var(--muted)]">Recorded median</dt>
                <dd className="mt-1">{rates.medianRate ?? "Unavailable"}</dd>
              </div>
            </dl>
          </div>
        )}
      </section>
    </>
  );
}
