import type { WatchlistBookmarks, WatchlistSnapshot } from "./types";

const BOOKMARKS_KEY = "stellarcore:watchlist:bookmarks:v1";
const SNAPSHOT_KEY = "stellarcore:watchlist:snapshot:v1";

/**
 * Browser localStorage utilities for watchlist bookmarks and change snapshots.
 * Handles malformed data gracefully and never throws on read operations.
 */

export function loadBookmarks(): WatchlistBookmarks | null {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }

  try {
    const stored = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!stored) return null;

    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== "object") return null;
    if (!Array.isArray(parsed.items)) return null;
    if (typeof parsed.version !== "number") return null;

    return Object.freeze({
      items: Object.freeze(parsed.items.map((item: unknown) => Object.freeze(item as Record<string, unknown>))),
      version: parsed.version,
    });
  } catch {
    return null;
  }
}

export function saveBookmarks(bookmarks: WatchlistBookmarks): boolean {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    return true;
  } catch {
    return false;
  }
}

export function addBookmark(slug: string, type: "anchor" | "corridor"): boolean {
  const current = loadBookmarks() ?? { items: [], version: 1 };
  
  // Check if already bookmarked
  if (current.items.some((item) => item.slug === slug && item.type === type)) {
    return true;
  }

  const updated: WatchlistBookmarks = Object.freeze({
    items: Object.freeze([
      ...current.items,
      Object.freeze({
        type,
        slug,
        addedAt: new Date().toISOString(),
      }),
    ]),
    version: current.version,
  });

  return saveBookmarks(updated);
}

export function removeBookmark(slug: string, type: "anchor" | "corridor"): boolean {
  const current = loadBookmarks();
  if (!current) return false;

  const updated: WatchlistBookmarks = Object.freeze({
    items: Object.freeze(current.items.filter((item) => !(item.slug === slug && item.type === type))),
    version: current.version,
  });

  return saveBookmarks(updated);
}

export function loadSnapshot(): WatchlistSnapshot | null {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }

  try {
    const stored = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!stored) return null;

    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.anchors || typeof parsed.anchors !== "object") return null;
    if (!parsed.corridors || typeof parsed.corridors !== "object") return null;
    if (typeof parsed.version !== "number") return null;

    return Object.freeze({
      anchors: Object.freeze(parsed.anchors),
      corridors: Object.freeze(parsed.corridors),
      version: parsed.version,
    });
  } catch {
    return null;
  }
}

export function saveSnapshot(snapshot: WatchlistSnapshot): boolean {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}
