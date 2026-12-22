export type WatchlistItem = Readonly<{
  id: string;
  type: "anchor" | "corridor";
  slug: string;
  name: string;
}>;

export type WatchlistStore = Readonly<{
  items: readonly WatchlistItem[];
  lastWrite: "saved" | "unavailable" | "limit" | null;
  add: (item: WatchlistItem) => WatchlistStore;
  /** Removes a single bookmarked identity, not all records sharing a slug. */
  remove: (id: string) => WatchlistStore;
}>;

export const MAX_ITEMS = 200;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isWatchlistItem(value: unknown): value is WatchlistItem {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (item.type === "anchor" || item.type === "corridor")
    && typeof item.slug === "string"
    && item.slug.length > 0
    && item.slug.length <= 100
    && SLUG_PATTERN.test(item.slug)
    && item.id === `${item.type}-${item.slug}`
    && typeof item.name === "string"
    && item.name.trim().length > 0
    && item.name.length <= 200;
}

/** All storage operations are best effort. No server calls or monitoring. */
export function createWatchlistStore(
  storageKey: string = "stellarcore-watchlist",
): WatchlistStore {
  const readSaved = (fallback: readonly WatchlistItem[] = []): WatchlistItem[] => {
    const saved: WatchlistItem[] = [];
    try {
      if (typeof window === "undefined") return [...fallback];
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const unique = new Set<string>();
          for (const candidate of parsed.slice(0, MAX_ITEMS)) {
            if (!isWatchlistItem(candidate) || unique.has(candidate.id)) continue;
            saved.push(candidate);
            unique.add(candidate.id);
          }
        }
      }
    } catch {
      // Corrupt or blocked localStorage must not break read-only navigation.
      return [...fallback];
    }
    return saved;
  };

  const persist = (items: readonly WatchlistItem[]): boolean => {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(storageKey, JSON.stringify(items));
        return true;
      }
    } catch {
      // Private browsing and denied storage must not break read-only navigation.
    }
    return false;
  };

  const snapshot = (
    items: readonly WatchlistItem[],
    lastWrite: WatchlistStore["lastWrite"] = null,
  ): WatchlistStore => {
    const current: WatchlistStore = Object.freeze({
      items: Object.freeze([...items]),
      lastWrite,
      add(item: WatchlistItem): WatchlistStore {
        if (!isWatchlistItem(item)) return current;
        const latest = current.lastWrite === "unavailable" ? current.items : readSaved(current.items);
        if (latest.some((existing) => existing.id === item.id)) {
          return sameItems(latest, current.items) ? current : snapshot(latest);
        }
        if (latest.length >= MAX_ITEMS) return snapshot(latest, "limit");
        const next = [...latest, item];
        return snapshot(next, persist(next) ? "saved" : "unavailable");
      },
      remove(id: string): WatchlistStore {
        const latest = current.lastWrite === "unavailable" ? current.items : readSaved(current.items);
        const next = latest.filter((item) => item.id !== id);
        if (next.length === latest.length) return sameItems(latest, current.items) ? current : snapshot(latest);
        return snapshot(next, persist(next) ? "saved" : "unavailable");
      },
    });
    return current;
  };

  return snapshot(readSaved());
}

function sameItems(a: readonly WatchlistItem[], b: readonly WatchlistItem[]): boolean {
  return a.length === b.length && a.every((item, index) => item.id === b[index]?.id);
}
