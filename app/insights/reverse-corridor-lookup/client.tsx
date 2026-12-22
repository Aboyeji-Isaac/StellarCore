"use client";

import { useState } from "react";
import Link from "next/link";
import { SectionEmpty, SectionError } from "@/components/dashboard/SectionStates";
import type { CorridorsApiResult, PublicCorridor } from "@/types/api/corridors";
import { corridorLabel, findOppositeCorridors } from "./logic";

type Props = Readonly<{
  result: CorridorsApiResult;
  initialSlug?: string;
}>;

export function ReverseCorridorLookupClient({ result, initialSlug }: Props) {
  return (
    <div className="mt-8 space-y-6">
      <p
        role="note"
        className="max-w-3xl rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--muted)]"
      >
        A match means only that{" "}
        <strong className="text-[var(--white)]">two separate corridors are both listed</strong> in the
        reviewed directory. It does not mean that either corridor is reversible, or that a transfer can
        be made in either direction.
      </p>

      {result.status !== 200 ? (
        <SectionError message={result.body.error.message} />
      ) : result.body.corridors.length === 0 ? (
        <SectionEmpty message="No reviewed corridors are recorded in the public corridor directory." />
      ) : (
        <Lookup corridors={result.body.corridors} initialSlug={initialSlug} />
      )}
    </div>
  );
}

function Lookup({
  corridors,
  initialSlug,
}: Readonly<{ corridors: readonly PublicCorridor[]; initialSlug?: string }>) {
  const [selectedSlug, setSelectedSlug] = useState(initialSlug);
  // Falls back to the first corridor when a refresh no longer returns the selected one.
  const selected = corridors.find((corridor) => corridor.slug === selectedSlug) ?? corridors[0];
  if (!selected) return null;
  const matches = findOppositeCorridors(corridors, selected);

  return (
    <>
      <div className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4">
        <label
          htmlFor="reverse-lookup-corridor"
          className="block text-xs uppercase tracking-wide text-[var(--muted)]"
        >
          Reviewed corridor
        </label>
        <select
          id="reverse-lookup-corridor"
          value={selected.slug}
          onChange={(event) => setSelectedSlug(event.target.value)}
          className="mt-1 max-w-full rounded border border-[var(--ghost)] bg-[var(--black)] px-3 py-1.5 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          {corridors.map((corridor) => (
            <option key={corridor.slug} value={corridor.slug}>
              {corridorLabel(corridor)}
            </option>
          ))}
        </select>
      </div>

      <section
        aria-labelledby="reverse-lookup-result"
        aria-live="polite"
        data-lookup-result={matches.length > 0 ? "match" : "no-match"}
        className={`rounded-lg border bg-[var(--surface)] p-5 ${
          matches.length > 0 ? "border-[var(--accent)]" : "border-[var(--ghost)]"
        }`}
      >
        <h2 id="reverse-lookup-result" className="text-lg">
          {matches.length > 0 ? "Opposite corridor listed" : "No opposite corridor listed"}
        </h2>
        {matches.length > 0 ? (
          <>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Listed separately, with the exact opposite assets and countries of{" "}
              {corridorLabel(selected)}:
            </p>
            <ul className="mt-4 space-y-2 text-sm">
              {matches.map((match) => (
                <li key={match.slug}>
                  <Link
                    href={`/corridors/${encodeURIComponent(match.slug)}`}
                    className="underline! underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                  >
                    {corridorLabel(match)}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-[var(--muted)]">
            The reviewed directory has no separate corridor with the exact opposite assets and
            countries of {corridorLabel(selected)}.
          </p>
        )}
      </section>
    </>
  );
}
