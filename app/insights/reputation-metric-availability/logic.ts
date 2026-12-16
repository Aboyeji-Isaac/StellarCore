import type {
  PublicReputation,
  PublicReputationMetrics,
  PublicReputationState,
} from "@/types/api/reputation";

export const REPUTATION_METRIC_KEYS = [
  "fillRate7d",
  "fillRate30d",
  "fillRate90d",
  "settleP50Ms",
  "settleP95Ms",
  "slippageP50",
  "slippageP95",
] as const satisfies readonly (keyof PublicReputationMetrics)[];

export type ReputationMetricKey = (typeof REPUTATION_METRIC_KEYS)[number];
export type FieldPresence = "PRESENT" | "NULL" | "METRICS_OBJECT_UNAVAILABLE";

export type MetricField = Readonly<{
  presence: FieldPresence;
  rawValue: number | null;
}>;

export type AnchorMetricAvailabilityRow = Readonly<{
  anchorSlug: string;
  anchorName: string;
  state: PublicReputationState;
  computedAt: string | null;
  fields: Readonly<Record<ReputationMetricKey, MetricField>>;
}>;

export type ReputationAvailabilityAudit = Readonly<{
  rows: readonly AnchorMetricAvailabilityRow[];
  aggregateCounts: Readonly<Record<ReputationMetricKey, number>>;
  totalAnchors: number;
}>;

/** Zero is present. A missing or null value is never treated as zero. */
export function isNumericMetricPresent(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function readField(
  metrics: PublicReputationMetrics | null,
  key: ReputationMetricKey,
): MetricField {
  if (!metrics) {
    return { presence: "METRICS_OBJECT_UNAVAILABLE", rawValue: null };
  }
  const value: unknown = metrics[key];
  return isNumericMetricPresent(value)
    ? { presence: "PRESENT", rawValue: value }
    : { presence: "NULL", rawValue: null };
}

/** Reports which published metric fields hold a value. It never scores anchors. */
export function auditReputationMetricAvailability(
  entries: readonly PublicReputation[],
): ReputationAvailabilityAudit {
  const rows = entries.map((entry): AnchorMetricAvailabilityRow => ({
    anchorSlug: entry.anchor.slug,
    anchorName: entry.anchor.name,
    state: entry.state,
    computedAt: entry.computedAt,
    fields: Object.fromEntries(
      REPUTATION_METRIC_KEYS.map((key) => [key, readField(entry.metrics, key)]),
    ) as Record<ReputationMetricKey, MetricField>,
  }));

  const aggregateCounts = Object.fromEntries(
    REPUTATION_METRIC_KEYS.map((key) => [
      key,
      rows.filter(({ fields }) => fields[key].presence === "PRESENT").length,
    ]),
  ) as Record<ReputationMetricKey, number>;

  return { rows, aggregateCounts, totalAnchors: rows.length };
}
