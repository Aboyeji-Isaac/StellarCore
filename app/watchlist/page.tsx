"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import {
  loadBookmarks,
  loadSnapshot,
  saveSnapshot,
  addBookmark,
  removeBookmark,
} from "@/lib/watchlist/storage";
import {
  createEmptySummary,
  detectAnchorChanges,
  detectCorridorChanges,
} from "@/lib/watchlist/changeDetection";
import type {
  AnchorChange,
  AnchorSnapshot,
  ChangesSummary,
  CorridorChange,
  CorridorSnapshot,
  WatchlistBookmarks,
  WatchlistSnapshot,
} from "@/lib/watchlist/types";
import type { PublicAnchorDetail } from "@/types/api/anchors";

type LoadingState = "idle" | "loading" | "loaded" | "error";

export default function WatchlistPage() {
  const [bookmarks, setBookmarks] = useState<WatchlistBookmarks | null>(null);
  const [changesSummary, setChangesSummary] = useState<ChangesSummary>(createEmptySummary());
  const [loadingState, setLoadingState] = useState<LoadingState>("idle");

  useEffect(() => {
    // Load bookmarks on mount
    const stored = loadBookmarks();
    setBookmarks(stored);

    if (stored && stored.items.length > 0) {
      void checkForChanges(stored);
    }
  }, []);

  async function checkForChanges(currentBookmarks: WatchlistBookmarks): Promise<void> {
    setLoadingState("loading");

    const previousSnapshot = loadSnapshot();
    
    if (!previousSnapshot) {
      setChangesSummary({
        hasSnapshot: false,
        anchorChanges: Object.freeze([]),
        corridorChanges: Object.freeze([]),
        failedChecks: Object.freeze([]),
        removedItems: Object.freeze([]),
      });
      setLoadingState("loaded");
      return;
    }

    const anchorChanges: AnchorChange[] = [];
    const corridorChanges: CorridorChange[] = [];
    const failedChecks: string[] = [];
    const removedItems: string[] = [];

    // Check anchors
    const anchorBookmarks = currentBookmarks.items.filter((item) => item.type === "anchor");
    for (const bookmark of anchorBookmarks) {
      const previous = previousSnapshot.anchors[bookmark.slug];
      if (!previous) continue;

      try {
        const response = await fetch(`/api/anchors/${bookmark.slug}`);
        if (response.status === 404) {
          removedItems.push(`Anchor ${bookmark.slug} is no longer in the public directory`);
          continue;
        }
        if (!response.ok) {
          failedChecks.push(`Could not check anchor ${bookmark.slug}`);
          continue;
        }

        const data = await response.json();
        const current = data.anchor as PublicAnchorDetail;
        const changes = detectAnchorChanges(previous, current);
        anchorChanges.push(...changes);
      } catch {
        failedChecks.push(`Could not check anchor ${bookmark.slug}`);
      }
    }

    // Check corridors
    const corridorBookmarks = currentBookmarks.items.filter((item) => item.type === "corridor");
    for (const bookmark of corridorBookmarks) {
      const previous = previousSnapshot.corridors[bookmark.slug];
      if (!previous) continue;

      try {
        const response = await fetch(`/api/rates?corridor=${encodeURIComponent(bookmark.slug)}`);
        if (response.status === 404) {
          removedItems.push(`Corridor ${bookmark.slug} is no longer in the public directory`);
          continue;
        }
        if (!response.ok) {
          failedChecks.push(`Could not check corridor ${bookmark.slug}`);
          continue;
        }

        const data = await response.json();
        
        // Extract latest rate from observations
        let latestRate: string | null = null;
        let latestCapturedAt: string | null = null;
        
        if (data.observations && data.observations.length > 0) {
          // Find the most recent observation
          const sortedObs = [...data.observations].sort((a, b) => 
            new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
          );
          latestRate = sortedObs[0].rate;
          latestCapturedAt = sortedObs[0].capturedAt;
        }

        const medianAvailable = data.state === "healthy" && data.medianRate !== null;

        const changes = detectCorridorChanges(
          previous,
          latestRate,
          latestCapturedAt,
          medianAvailable,
        );
        corridorChanges.push(...changes);
      } catch {
        failedChecks.push(`Could not check corridor ${bookmark.slug}`);
      }
    }

    setChangesSummary({
      hasSnapshot: true,
      anchorChanges: Object.freeze(anchorChanges),
      corridorChanges: Object.freeze(corridorChanges),
      failedChecks: Object.freeze(failedChecks),
      removedItems: Object.freeze(removedItems),
    });
    setLoadingState("loaded");
  }

  async function markAsReviewed(): Promise<void> {
    if (!bookmarks) return;

    setLoadingState("loading");
    const reviewedAt = new Date().toISOString();
    
    const newAnchors: Record<string, AnchorSnapshot> = {};
    const newCorridors: Record<string, CorridorSnapshot> = {};

    // Snapshot anchors
    const anchorBookmarks = bookmarks.items.filter((item) => item.type === "anchor");
    for (const bookmark of anchorBookmarks) {
      try {
        const response = await fetch(`/api/anchors/${bookmark.slug}`);
        if (!response.ok) continue;

        const data = await response.json();
        const anchor = data.anchor as PublicAnchorDetail;
        
        newAnchors[bookmark.slug] = Object.freeze({
          slug: anchor.slug,
          status: anchor.status,
          seps: Object.freeze([...anchor.seps]),
          reviewedAt,
        });
      } catch {
        // Keep existing snapshot if fetch fails
        const previous = loadSnapshot();
        if (previous?.anchors[bookmark.slug]) {
          newAnchors[bookmark.slug] = previous.anchors[bookmark.slug];
        }
      }
    }

    // Snapshot corridors
    const corridorBookmarks = bookmarks.items.filter((item) => item.type === "corridor");
    for (const bookmark of corridorBookmarks) {
      try {
        const response = await fetch(`/api/rates?corridor=${encodeURIComponent(bookmark.slug)}`);
        if (!response.ok) continue;

        const data = await response.json();
        
        let latestRate: string | null = null;
        let latestCapturedAt: string | null = null;
        
        if (data.observations && data.observations.length > 0) {
          const sortedObs = [...data.observations].sort((a, b) => 
            new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
          );
          latestRate = sortedObs[0].rate;
          latestCapturedAt = sortedObs[0].capturedAt;
        }

        const medianAvailable = data.state === "healthy" && data.medianRate !== null;

        newCorridors[bookmark.slug] = Object.freeze({
          slug: bookmark.slug,
          latestRate,
          latestCapturedAt,
          medianAvailable,
          reviewedAt,
        });
      } catch {
        // Keep existing snapshot if fetch fails
        const previous = loadSnapshot();
        if (previous?.corridors[bookmark.slug]) {
          newCorridors[bookmark.slug] = previous.corridors[bookmark.slug];
        }
      }
    }

    const newSnapshot: WatchlistSnapshot = Object.freeze({
      anchors: Object.freeze(newAnchors),
      corridors: Object.freeze(newCorridors),
      version: 1,
    });

    saveSnapshot(newSnapshot);
    
    // Reload changes to show new baseline
    await checkForChanges(bookmarks);
  }

  function handleAddBookmark(slug: string, type: "anchor" | "corridor"): void {
    addBookmark(slug, type);
    setBookmarks(loadBookmarks());
  }

  function handleRemoveBookmark(slug: string, type: "anchor" | "corridor"): void {
    removeBookmark(slug, type);
    setBookmarks(loadBookmarks());
  }

  const hasBookmarks = bookmarks && bookmarks.items.length > 0;
  const hasChanges = 
    changesSummary.anchorChanges.length > 0 ||
    changesSummary.corridorChanges.length > 0 ||
    changesSummary.failedChecks.length > 0 ||
    changesSummary.removedItems.length > 0;

  return (
    <>
      <ProductHeader current="watchlist" />
      <main
        id="main-content"
        className="min-h-screen bg-[var(--black)] px-4 py-8 text-[var(--white)] sm:px-8 sm:py-10 lg:px-12"
      >
        <div className="mx-auto max-w-6xl">
          <header className="max-w-3xl">
            <p className="eyebrow">Your watchlist</p>
            <h1 className="mt-2 text-3xl leading-tight sm:text-4xl" style={{ fontFamily: "var(--display)" }}>
              Track changes in recorded data.
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
              Compare bookmarked anchors and corridors against your last review. Changes reflect persisted
              evidence updates, not real-time operational status.
            </p>
          </header>

          {!hasBookmarks ? (
            <div className="mt-8 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6">
              <p className="text-sm text-[var(--muted)]">
                You haven't bookmarked any anchors or corridors yet. Visit the{" "}
                <Link href="/dashboard" className="text-[var(--accent)] underline">
                  dashboard
                </Link>{" "}
                to add items to your watchlist.
              </p>
            </div>
          ) : (
            <>
              <section className="mt-8">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs uppercase tracking-[0.2em] text-[var(--muted)]">
                    Changes since last review
                  </h2>
                  <button
                    onClick={() => void markAsReviewed()}
                    disabled={loadingState === "loading"}
                    className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--black)] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {loadingState === "loading" ? "Checking..." : "Mark as reviewed"}
                  </button>
                </div>

                {!changesSummary.hasSnapshot ? (
                  <div className="mt-4 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6">
                    <p className="text-sm text-[var(--muted)]">
                      There is nothing to compare yet. Review the current recorded data to establish your starting point.
                    </p>
                  </div>
                ) : loadingState === "loading" ? (
                  <div className="mt-4 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6">
                    <p className="text-sm text-[var(--muted)]">Checking for changes...</p>
                  </div>
                ) : !hasChanges ? (
                  <div className="mt-4 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6">
                    <p className="text-sm text-[var(--white)]">No changes detected since your last review.</p>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {changesSummary.anchorChanges.map((change, idx) => (
                      <div
                        key={`anchor-${idx}`}
                        className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
                      >
                        <h3 className="text-sm font-medium text-[var(--white)]">
                          Anchor: {change.slug}
                        </h3>
                        <p className="mt-2 text-sm text-[var(--muted)]">{change.description}</p>
                      </div>
                    ))}

                    {changesSummary.corridorChanges.map((change, idx) => (
                      <div
                        key={`corridor-${idx}`}
                        className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
                      >
                        <h3 className="text-sm font-medium text-[var(--white)]">
                          Corridor: {change.slug}
                        </h3>
                        <p className="mt-2 text-sm text-[var(--muted)]">{change.description}</p>
                      </div>
                    ))}

                    {changesSummary.failedChecks.map((message, idx) => (
                      <div
                        key={`failed-${idx}`}
                        className="rounded-lg border border-[rgba(238,143,129,0.35)] bg-[var(--surface)] p-5"
                      >
                        <p className="text-sm text-[#ee8f81]">{message}</p>
                      </div>
                    ))}

                    {changesSummary.removedItems.map((message, idx) => (
                      <div
                        key={`removed-${idx}`}
                        className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
                      >
                        <p className="text-sm text-[var(--muted)]">{message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="mt-10">
                <h2 className="text-xs uppercase tracking-[0.2em] text-[var(--muted)]">
                  Your bookmarks ({bookmarks.items.length})
                </h2>
                <div className="mt-4 space-y-3">
                  {bookmarks.items.map((item) => (
                    <div
                      key={`${item.type}-${item.slug}`}
                      className="flex items-center justify-between rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4"
                    >
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
                          {item.type}
                        </p>
                        <p className="mt-1 text-sm font-medium text-[var(--white)]">{item.slug}</p>
                      </div>
                      <button
                        onClick={() => handleRemoveBookmark(item.slug, item.type)}
                        className="text-xs text-[var(--muted)] hover:text-[var(--white)]"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </main>
    </>
  );
}
