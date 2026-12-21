"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PublicCorridor } from "@/types/api/corridors";
import { CorridorComparison } from "@/components/compare/CorridorComparison";
import { loadPublicCorridors } from "@/lib/watchlist/publicDirectories";

function readQuery(): { a: string; b: string } {
  if (typeof window === "undefined") return { a: "", b: "" };
  const params = new URLSearchParams(window.location.search);
  return { a: params.get("a") ?? "", b: params.get("b") ?? "" };
}

function buildUrl(a: string, b: string): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams();
  if (a) params.set("a", a);
  if (b) params.set("b", b);
  const query = params.toString();
  const base = window.location.pathname;
  return query ? `${base}?${query}` : base;
}

export default function CompareCorridorsPage() {
  const [corridors, setCorridors] = useState<readonly PublicCorridor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const initial = readQuery();
  const [selectedA, setSelectedA] = useState(initial.a);
  const [selectedB, setSelectedB] = useState(initial.b);
  const [comparison, setComparison] = useState<{ a: string; b: string } | null>(
    initial.a && initial.b ? { a: initial.a, b: initial.b } : null,
  );
  const [copyStatus, setCopyStatus] = useState<"idle" | "success" | "error">("idle");

  useEffect(() => {
    const controller = new AbortController();
    void loadPublicCorridors(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setCorridors(result.items);
      else setError(result.message);
      setLoading(false);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const query = readQuery();
    setSelectedA(query.a);
    setSelectedB(query.b);
    if (query.a && query.b) setComparison({ a: query.a, b: query.b });
    else setComparison(null);

    const onPopState = () => {
      const next = readQuery();
      setSelectedA(next.a);
      setSelectedB(next.b);
      if (next.a && next.b) setComparison({ a: next.a, b: next.b });
      else setComparison(null);
      setCopyStatus("idle");
    };
    if (typeof window !== "undefined") {
      window.addEventListener("popstate", onPopState);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("popstate", onPopState);
      }
    };
  }, []);

  const first = corridors.find((corridor) => corridor.slug === comparison?.a);
  const second = corridors.find((corridor) => corridor.slug === comparison?.b);
  const canCompare = selectedA !== "" && selectedB !== "" && selectedA !== selectedB;

  const sameItem = comparison !== null && comparison.a === comparison.b;
  const unknownSlugs =
    comparison !== null && !sameItem
      ? [comparison.a, comparison.b].filter(
          (slug) => !corridors.some((corridor) => corridor.slug === slug),
        )
      : [];
  const hasUnknown = !loading && !error && unknownSlugs.length > 0;
  const showComparison = !loading && !error && comparison !== null && !sameItem && unknownSlugs.length === 0;

  const currentUrl = typeof window !== "undefined" ? window.location.href : "";

  async function handleCopy() {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(currentUrl);
      setCopyStatus("success");
    } catch {
      setCopyStatus("error");
    }
  }

  function handleCompare(event: React.FormEvent) {
    event.preventDefault();
    if (!canCompare) return;
    setComparison({ a: selectedA, b: selectedB });
    if (typeof window !== "undefined") {
      const url = buildUrl(selectedA, selectedB);
      window.history.pushState({ a: selectedA, b: selectedB }, "", url);
    }
  }

  const copyMessage =
    copyStatus === "success"
      ? "Link copied."
      : copyStatus === "error"
        ? "Copying failed. Select the link manually."
        : "";

  return (
    <main id="main-content" className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 lg:px-12">
      <div className="mx-auto max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm">
          <Link href="/dashboard" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">Dashboard</Link>
          <span aria-hidden="true" className="px-2">/</span><span aria-current="page">Compare corridors</span>
        </nav>
        <header>
          <p className="eyebrow">Corridor comparison</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Compare two corridors</h1>
          <p className="mt-3 max-w-3xl text-sm text-[var(--muted)]">
            Compare reviewed corridor identities, source and destination assets, countries and associated anchors.
            No price, rate, liquidity, or live operational claims are made.
          </p>
        </header>
        <section className="mt-8 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6" aria-labelledby="corridor-select-heading">
          <h2 id="corridor-select-heading" className="mb-4 text-lg">Select corridors</h2>
          {loading ? <p role="status" className="text-sm text-[var(--muted)]">Loading reviewed corridors…</p> : null}
          {error ? <p role="alert" className="text-sm text-[var(--muted)]">{error} This is a read failure, not proof of no corridors.</p> : null}
          {!loading && !error && corridors.length === 0 ? <p className="text-sm text-[var(--muted)]">No reviewed corridors are currently persisted.</p> : null}
          <form className="mt-5 space-y-4" onSubmit={handleCompare}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="corridor-compare-a" className="mb-2 block text-sm">Corridor A</label>
                <select id="corridor-compare-a" aria-label="Corridor A" value={selectedA} disabled={loading || !!error || corridors.length < 2}
                  onChange={(event) => { setSelectedA(event.target.value); setComparison(null); }}
                  className="w-full rounded border border-[var(--ghost)] bg-[var(--surface)] p-2 text-[var(--white)] focus-visible:outline-2">
                  <option value="">Select a corridor...</option>
                  {corridors.map((corridor) => <option key={corridor.slug} value={corridor.slug}>
                    {corridor.sourceAsset} → {corridor.destinationAsset} ({corridor.slug})
                  </option>)}
                </select>
              </div>
              <div>
                <label htmlFor="corridor-compare-b" className="mb-2 block text-sm">Corridor B</label>
                <select id="corridor-compare-b" aria-label="Corridor B" value={selectedB} disabled={loading || !!error || corridors.length < 2}
                  onChange={(event) => { setSelectedB(event.target.value); setComparison(null); }}
                  className="w-full rounded border border-[var(--ghost)] bg-[var(--surface)] p-2 text-[var(--white)] focus-visible:outline-2">
                  <option value="">Select a corridor...</option>
                  {corridors.map((corridor) => <option key={corridor.slug} value={corridor.slug}>
                    {corridor.sourceAsset} → {corridor.destinationAsset} ({corridor.slug})
                  </option>)}
                </select>
              </div>
            </div>
            <button type="submit" disabled={!canCompare || loading || !!error}
              className="rounded border border-[var(--accent)] px-4 py-2 text-sm text-[var(--white)] focus-visible:outline-2 disabled:opacity-50">
              Compare
            </button>
          </form>
          {comparison !== null && sameItem ? (
            <p role="alert" className="mt-4 text-sm text-[var(--muted)]">
              The same corridor cannot be compared with itself.
            </p>
          ) : null}
          {hasUnknown ? (
            <p role="alert" className="mt-4 text-sm text-[var(--muted)]">
              Unknown corridor: {unknownSlugs.join(", ")}. This is not a reviewed corridor and is not displayed.
            </p>
          ) : null}
        </section>
        {showComparison && first && second ? (
          <>
            <CorridorComparison first={first} second={second} />
            <div className="mt-4 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="rounded border border-[var(--accent)] px-3 py-2 text-sm text-[var(--white)] focus-visible:outline-2 disabled:opacity-50"
                >
                  Copy link
                </button>
                <input
                  type="text"
                  readOnly
                  value={currentUrl}
                  aria-label="Comparison link"
                  onFocus={(event) => event.target.select()}
                  className="min-w-0 flex-1 rounded border border-[var(--ghost)] bg-[var(--black)] p-2 text-sm text-[var(--white)] focus-visible:outline-2"
                />
              </div>
              <p role="status" aria-live="polite" className="mt-2 text-sm text-[var(--muted)]">
                {copyMessage}
              </p>
            </div>
          </>
        ) : null}
      </div>
    </main>
  );
}