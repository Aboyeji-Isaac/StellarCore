export type WatchlistItem = Readonly<{
  type: "anchor" | "corridor";
  slug: string;
  addedAt: string; // ISO 8601
}>;

export type WatchlistBookmarks = Readonly<{
  items: readonly WatchlistItem[];
  version: number;
}>;

export type AnchorSnapshot = Readonly<{
  slug: string;
  status: string;
  seps: readonly number[];
  reviewedAt: string; // ISO 8601
}>;

export type CorridorSnapshot = Readonly<{
  slug: string;
  latestRate: string | null;
  latestCapturedAt: string | null;
  medianAvailable: boolean;
  reviewedAt: string; // ISO 8601
}>;

export type WatchlistSnapshot = Readonly<{
  anchors: Record<string, AnchorSnapshot>;
  corridors: Record<string, CorridorSnapshot>;
  version: number;
}>;

export type AnchorChange = Readonly<{
  slug: string;
  type: "status" | "seps_added" | "seps_removed";
  previous: string | readonly number[];
  current: string | readonly number[];
  description: string;
}>;

export type CorridorChange = Readonly<{
  slug: string;
  type: "new_rate" | "rate_changed" | "median_availability";
  previous: {
    rate?: string;
    capturedAt?: string;
    medianAvailable?: boolean;
  };
  current: {
    rate?: string;
    capturedAt?: string;
    medianAvailable?: boolean;
  };
  description: string;
}>;

export type ChangesSummary = Readonly<{
  hasSnapshot: boolean;
  anchorChanges: readonly AnchorChange[];
  corridorChanges: readonly CorridorChange[];
  failedChecks: readonly string[];
  removedItems: readonly string[];
}>;
