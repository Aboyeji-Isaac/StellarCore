"use client";

import { ProductHeader } from "@/components/ui/ProductHeader";

import { useEffect, useState } from "react";
import {
  buildCompareUrl,
  classifyComparison,
  comparisonFromQuery,
  copyCompareLink,
  EMPTY_COMPARE_QUERY,
  parseCompareQuery,
  type CompareQuery,
} from "@/lib/compare/compareQuery";
import Link from "next/link";
import type { PublicAnchorSummary } from "@/types/api/anchors";
import { AnchorComparison } from "@/components/compare/AnchorComparison";
import { loadPublicAnchors } from "@/lib/watchlist/publicDirectories";

export default function CompareAnchorsPage() {
  const [anchors, setAnchors] = useState<readonly PublicAnchorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Start empty so the server and first browser render match; the address is read after load.
  const [selectedA, setSelectedA] = useState(EMPTY_COMPARE_QUERY.a);
  const [selectedB, setSelectedB] = useState(EMPTY_COMPARE_QUERY.b);
  const [comparison, setComparison] = useState<CompareQuery | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "success" | "error">("idle");

  useEffect(() => {
    const controller = new AbortController();
    void loadPublicAnchors(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setAnchors(result.items);
      else setError(result.message);
      setLoading(false);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const applyAddress = () => {
      const query = parseCompareQuery(window.location.search);
      setSelectedA(query.a);
      setSelectedB(query.b);
      setComparison(comparisonFromQuery(query));
      setShareUrl(window.location.href);
    };
    applyAddress();

    const onPopState = () => {
      applyAddress();
      setCopyStatus("idle");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const first = anchors.find((anchor) => anchor.slug === comparison?.a);
  const second = anchors.find((anchor) => anchor.slug === comparison?.b);
  const canCompare = selectedA !== "" && selectedB !== "" && selectedA !== selectedB;

  const state = classifyComparison(comparison, {
    loading,
    failed: error !== null,
    slugs: anchors.map((anchor) => anchor.slug),
  });
  const sameItem = state.kind === "same_item";
  const unknownSlugs = state.kind === "unknown" ? state.slugs : [];
  const hasUnknown = state.kind === "unknown";
  const showComparison = state.kind === "ready";

  async function handleCopy() {
    setCopyStatus(
      await copyCompareLink(
        shareUrl,
        typeof navigator === "undefined" ? undefined : navigator.clipboard,
      ),
    );
  }

  function handleCompare(event: React.FormEvent) {
    event.preventDefault();
    if (!canCompare) return;
    setComparison({ a: selectedA, b: selectedB });
    window.history.pushState(
      { a: selectedA, b: selectedB },
      "",
      buildCompareUrl(window.location.pathname, selectedA, selectedB),
    );
    setShareUrl(window.location.href);
    setCopyStatus("idle");
  }

  const copyMessage =
    copyStatus === "success"
      ? "Link copied."
      : copyStatus === "error"
        ? "Copying failed. Select the link manually."
        : "";

  return (
    <>
      <ProductHeader current="insights" />
      <main id="main-content" className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 lg:px-12">
      <div className="mx-auto max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm">
          <Link href="/dashboard" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Dashboard</Link>
          <span aria-hidden="true" className="px-2">/</span><span aria-current="page">Compare anchors</span>
        </nav>
        <header>
          <p className="eyebrow">Anchor comparison</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Compare two anchors</h1>
          <p className="mt-3 max-w-3xl text-sm text-[var(--muted)]">
            Compare reviewed identities, persisted synchronization state, advertised SEPs, and corridor associations.
            No price, rate, liquidity, or live operational claims are made.
          </p>
        </header>
        <section className="mt-8 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6" aria-labelledby="anchor-select-heading">
          <h2 id="anchor-select-heading" className="mb-4 text-lg">Select anchors</h2>
          {loading ? <p role="status" className="text-sm text-[var(--muted)]">Loading reviewed anchors…</p> : null}
          {error ? <p role="alert" className="text-sm text-[var(--muted)]">{error} This is a read failure, not evidence that no anchors exist.</p> : null}
          {!loading && !error && anchors.length === 0 ? <p className="text-sm text-[var(--muted)]">No reviewed anchors are currently persisted.</p> : null}
          <form className="mt-5 space-y-4" onSubmit={handleCompare}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="anchor-compare-a" className="mb-2 block text-sm">Anchor A</label>
                <select id="anchor-compare-a" aria-label="Anchor A" value={selectedA} disabled={loading || !!error || anchors.length < 2}
                  onChange={(event) => { setSelectedA(event.target.value); setComparison(null); }}
                  className="w-full rounded border border-[var(--ghost)] bg-[var(--surface)] p-2 text-[var(--white)] focus-visible:outline-2">
                  <option value="">Select an anchor...</option>
                  {anchors.map((anchor) => <option key={anchor.slug} value={anchor.slug}>{anchor.name} ({anchor.slug})</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="anchor-compare-b" className="mb-2 block text-sm">Anchor B</label>
                <select id="anchor-compare-b" aria-label="Anchor B" value={selectedB} disabled={loading || !!error || anchors.length < 2}
                  onChange={(event) => { setSelectedB(event.target.value); setComparison(null); }}
                  className="w-full rounded border border-[var(--ghost)] bg-[var(--surface)] p-2 text-[var(--white)] focus-visible:outline-2">
                  <option value="">Select an anchor...</option>
                  {anchors.map((anchor) => <option key={anchor.slug} value={anchor.slug}>{anchor.name} ({anchor.slug})</option>)}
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
              The same anchor cannot be compared with itself.
            </p>
          ) : null}
          {hasUnknown ? (
            <p role="alert" className="mt-4 text-sm text-[var(--muted)]">
              Unknown anchor: {unknownSlugs.join(", ")}. This is not a reviewed anchor and is not displayed.
            </p>
          ) : null}
        </section>
        {showComparison && first && second ? (
          <>
            <AnchorComparison first={first} second={second} />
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
                  value={shareUrl}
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
    </>
  );
}