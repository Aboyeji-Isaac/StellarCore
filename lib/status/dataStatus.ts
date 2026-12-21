import { getCorridorsApiResult } from "@/lib/api/corridors";
import { getRatesApiResult } from "@/lib/api/rates";
import { getReputationApiResult } from "@/lib/api/reputation";
import type { CorridorsApiResult } from "@/types/api/corridors";
import type { RatesApiResult } from "@/types/api/rates";
import type { ReputationApiListResult } from "@/types/api/reputation";
import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";

/**
 * Read-only status model for `/status`: describes when StellarCore last
 * recorded each type of its own data. It never contacts an anchor, never
 * invents a timestamp, and treats a failed read differently from "never
 * recorded".
 */

export const STATUS_DAY_MS = 24 * 60 * 60 * 1_000;

export const DATA_STATUS_SCHEDULES = Object.freeze({
  rates: Object.freeze({
    schedule:
      "Expected to update daily at 00:00 UTC (configured schedule 0 0 * * *).",
    expectedIntervalMs: STATUS_DAY_MS as number | null,
  }),
  reputation: Object.freeze({
    schedule:
      "Expected to update daily at 00:00 UTC (configured schedule 0 0 * * *).",
    expectedIntervalMs: STATUS_DAY_MS as number | null,
  }),
  anchors: Object.freeze({
    schedule:
      "Anchor syncs are started by hand. No update schedule is configured, so no expected time is shown.",
    expectedIntervalMs: null as number | null,
  }),
});

export type StatusSectionKey = "rates" | "reputation" | "anchors";

export type DataStatusEntry = Readonly<{
  key: string;
  label: string;
  /** Canonical UTC timestamp of the newest recorded row, or null if none. */
  recordedAt: string | null;
  /** Age in milliseconds relative to the status evaluation time. */
  ageMs: number | null;
  overdue: boolean;
  /** True when this entry's read failed (not the same as never recorded). */
  loadFailed: boolean;
  /** Present when the API served a saved, verified older copy. */
  stale: StaleEvidenceMetadata | null;
}>;

export type DataStatusSection = Readonly<{
  key: StatusSectionKey;
  title: string;
  schedule: string;
  expectedIntervalMs: number | null;
  entries: readonly DataStatusEntry[];
  /** True when the whole type could not be loaded. */
  loadFailed: boolean;
}>;

export type DataStatusReport = Readonly<{
  generatedAt: string;
  sections: readonly DataStatusSection[];
}>;

export type AnchorSyncStatusResult =
  | Readonly<{ status: 200; body: Readonly<{ updatedAt: string | null }> }>
  | Readonly<{ status: 500; body: Readonly<{ error: Readonly<{ message: string }> }> }>;

export type DataStatusDependencies = Readonly<{
  getCorridors?: () => Promise<CorridorsApiResult>;
  getRates?: (slug: string) => Promise<RatesApiResult>;
  getReputation?: () => Promise<ReputationApiListResult>;
  getAnchorSync?: () => Promise<AnchorSyncStatusResult>;
  now?: () => Date;
}>;

export async function loadDataStatus(
  dependencies: DataStatusDependencies = {},
): Promise<DataStatusReport> {
  const now = dependencies.now?.() ?? new Date();
  const [rates, reputation, anchors] = await Promise.all([
    loadRatesSection(dependencies, now),
    loadReputationSection(dependencies, now),
    loadAnchorsSection(dependencies, now),
  ]);
  return Object.freeze({
    generatedAt: now.toISOString(),
    sections: Object.freeze([rates, reputation, anchors]),
  });
}

async function loadRatesSection(
  dependencies: DataStatusDependencies,
  now: Date,
): Promise<DataStatusSection> {
  const schedule = DATA_STATUS_SCHEDULES.rates;
  const base = {
    key: "rates" as const,
    title: "Rates",
    schedule: schedule.schedule,
    expectedIntervalMs: schedule.expectedIntervalMs,
  };
  try {
    const corridorsResult = await (
      dependencies.getCorridors ?? (() => getCorridorsApiResult())
    )();
    if (corridorsResult.status !== 200) {
      return Object.freeze({
        ...base,
        entries: Object.freeze([]),
        loadFailed: true,
      });
    }
    const getRates =
      dependencies.getRates ??
      ((slug: string) => getRatesApiResult(slug, { now: () => now }));
    const entries = await Promise.all(
      corridorsResult.body.corridors.map(async (corridor) => {
        const label =
          `${corridor.sourceAsset} (${corridor.sourceCountry}) → ` +
          `${corridor.destinationAsset} (${corridor.destinationCountry})`;
        try {
          const ratesResult = await getRates(corridor.slug);
          if (ratesResult.status !== 200) {
            return entry({
              key: corridor.slug,
              label,
              recordedAt: null,
              now,
              expectedIntervalMs: schedule.expectedIntervalMs,
              loadFailed: true,
              stale: null,
            });
          }
          const recordedAt = latestObservationCapturedAt(ratesResult.body.observations);
          return entry({
            key: corridor.slug,
            label,
            recordedAt,
            now,
            expectedIntervalMs: schedule.expectedIntervalMs,
            loadFailed: false,
            stale: extractDegraded(ratesResult),
          });
        } catch {
          return entry({
            key: corridor.slug,
            label,
            recordedAt: null,
            now,
            expectedIntervalMs: schedule.expectedIntervalMs,
            loadFailed: true,
            stale: null,
          });
        }
      }),
    );
    return Object.freeze({
      ...base,
      entries: Object.freeze(entries),
      loadFailed: false,
    });
  } catch {
    return Object.freeze({
      ...base,
      entries: Object.freeze([]),
      loadFailed: true,
    });
  }
}

async function loadReputationSection(
  dependencies: DataStatusDependencies,
  now: Date,
): Promise<DataStatusSection> {
  const schedule = DATA_STATUS_SCHEDULES.reputation;
  const base = {
    key: "reputation" as const,
    title: "Reputation",
    schedule: schedule.schedule,
    expectedIntervalMs: schedule.expectedIntervalMs,
  };
  try {
    const result = await (
      dependencies.getReputation ?? (() => getReputationApiResult())
    )();
    if (result.status !== 200) {
      return Object.freeze({
        ...base,
        entries: Object.freeze([]),
        loadFailed: true,
      });
    }
    const recordedAt = latestReputationComputedAt(result.body.reputation);
    return Object.freeze({
      ...base,
      entries: Object.freeze([
        entry({
          key: "reputation",
          label: "Newest evaluation time",
          recordedAt,
          now,
          expectedIntervalMs: schedule.expectedIntervalMs,
          loadFailed: false,
          stale: extractDegraded(result),
        }),
      ]),
      loadFailed: false,
    });
  } catch {
    return Object.freeze({
      ...base,
      entries: Object.freeze([]),
      loadFailed: true,
    });
  }
}

async function loadAnchorsSection(
  dependencies: DataStatusDependencies,
  now: Date,
): Promise<DataStatusSection> {
  const schedule = DATA_STATUS_SCHEDULES.anchors;
  const base = {
    key: "anchors" as const,
    title: "Anchors",
    schedule: schedule.schedule,
    expectedIntervalMs: schedule.expectedIntervalMs,
  };
  try {
    const result = await (
      dependencies.getAnchorSync ?? readAnchorSyncStatus
    )();
    if (result.status !== 200) {
      return Object.freeze({
        ...base,
        entries: Object.freeze([]),
        loadFailed: true,
      });
    }
    const updatedAt = result.body.updatedAt;
    return Object.freeze({
      ...base,
      entries: Object.freeze([
        entry({
          key: "anchors",
          label: "Newest recorded sync time (updated_at)",
          recordedAt: validTimestamp(updatedAt) ? updatedAt : null,
          now,
          expectedIntervalMs: schedule.expectedIntervalMs,
          loadFailed: false,
          stale: null,
        }),
      ]),
      loadFailed: false,
    });
  } catch {
    return Object.freeze({
      ...base,
      entries: Object.freeze([]),
      loadFailed: true,
    });
  }
}

export async function readAnchorSyncStatus(): Promise<AnchorSyncStatusResult> {
  try {
    const { db } = await import("@/lib/dbClient");
    const newest = await db.anchor.findFirst({
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    });
    return Object.freeze({
      status: 200 as const,
      body: Object.freeze({
        updatedAt: newest ? newest.updatedAt.toISOString() : null,
      }),
    });
  } catch {
    return Object.freeze({
      status: 500 as const,
      body: Object.freeze({
        error: Object.freeze({ message: "Unable to load anchor sync times." }),
      }),
    });
  }
}

function entry(input: Readonly<{
  key: string;
  label: string;
  recordedAt: string | null;
  now: Date;
  expectedIntervalMs: number | null;
  loadFailed: boolean;
  stale: StaleEvidenceMetadata | null;
}>): DataStatusEntry {
  if (input.loadFailed) {
    return Object.freeze({
      key: input.key,
      label: input.label,
      recordedAt: null,
      ageMs: null,
      overdue: false,
      loadFailed: true,
      stale: null,
    });
  }
  const recordedMs = input.recordedAt ? Date.parse(input.recordedAt) : Number.NaN;
  if (!input.recordedAt || !Number.isFinite(recordedMs)) {
    return Object.freeze({
      key: input.key,
      label: input.label,
      recordedAt: null,
      ageMs: null,
      overdue: false,
      loadFailed: false,
      stale: input.stale,
    });
  }
  const rawAgeMs = input.now.getTime() - recordedMs;
  const ageMs = Math.max(0, rawAgeMs);
  const overdue =
    input.expectedIntervalMs !== null && rawAgeMs > input.expectedIntervalMs;
  return Object.freeze({
    key: input.key,
    label: input.label,
    recordedAt: new Date(recordedMs).toISOString(),
    ageMs,
    overdue,
    loadFailed: false,
    stale: input.stale,
  });
}

export function formatStatusAge(ageMs: number | null): string {
  if (ageMs === null || !Number.isFinite(ageMs) || ageMs < 0) return "Unknown age";
  if (ageMs < 60_000) return "less than a minute old";
  const totalMinutes = Math.floor(ageMs / 60_000);
  if (totalMinutes < 60) {
    return `${totalMinutes} minute${totalMinutes === 1 ? "" : "s"} old`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    return `${totalHours} hour${totalHours === 1 ? "" : "s"} old`;
  }
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours === 0
    ? `${days} day${days === 1 ? "" : "s"} old`
    : `${days} day${days === 1 ? "" : "s"} ${hours} hour${hours === 1 ? "" : "s"} old`;
}

function latestObservationCapturedAt(
  observations: readonly Readonly<{ capturedAt: string }>[],
): string | null {
  let latest: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;
  for (const observation of observations) {
    const value = observation.capturedAt;
    if (!validTimestamp(value)) continue;
    const ms = Date.parse(value);
    if (ms > latestMs) {
      latestMs = ms;
      latest = value;
    }
  }
  return latest;
}

function latestReputationComputedAt(
  reputation: readonly Readonly<{ computedAt: string | null }>[],
): string | null {
  let latest: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;
  for (const record of reputation) {
    const value = record.computedAt;
    if (!value || !validTimestamp(value)) continue;
    const ms = Date.parse(value);
    if (ms > latestMs) {
      latestMs = ms;
      latest = value;
    }
  }
  return latest;
}

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function extractDegraded(result: Readonly<{ degraded?: unknown; body?: unknown }>): StaleEvidenceMetadata | null {
  const candidate = isStaleMetadata(result.degraded)
    ? result.degraded
    : typeof result.body === "object" && result.body !== null
      ? (result.body as { degraded?: unknown }).degraded
      : null;
  return isStaleMetadata(candidate) ? candidate : null;
}

function isStaleMetadata(value: unknown): value is StaleEvidenceMetadata {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<StaleEvidenceMetadata>;
  return (
    candidate.state === "stale" &&
    typeof candidate.generatedAt === "string" &&
    typeof candidate.expiresAt === "string" &&
    Array.isArray(candidate.sourceTimes) &&
    typeof candidate.snapshotAgeMs === "number"
  );
}
