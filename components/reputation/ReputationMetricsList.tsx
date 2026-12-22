import type { PublicReputationMetrics } from "@/types/api/reputation";

const PERCENT_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});

const DURATION_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

export function formatReputationPercent(value: number | null): string {
  return value === null ? "—" : PERCENT_FORMATTER.format(value);
}

export function formatReputationMs(value: number | null): string {
  if (value === null) return "—";

  const durationUnit = value >= 3_600_000
    ? { divisor: 3_600_000, label: "hour" }
    : value >= 60_000
      ? { divisor: 60_000, label: "minute" }
      : value >= 1_000
        ? { divisor: 1_000, label: "second" }
        : { divisor: 1, label: "millisecond" };
  const amount = value / durationUnit.divisor;
  const formatted = DURATION_FORMATTER.format(amount);
  return `${formatted} ${durationUnit.label}${amount === 1 ? "" : "s"}`;
}

type MetricRow = Readonly<{
  key: keyof PublicReputationMetrics;
  label: string;
  format: (value: number | null) => string;
}>;

/** Display order; slippage p95 sits directly beside slippage p50. */
export const REPUTATION_METRIC_ROWS: readonly MetricRow[] = [
  { key: "fillRate7d", label: "Fill rate 7d", format: formatReputationPercent },
  { key: "fillRate30d", label: "Fill rate 30d", format: formatReputationPercent },
  { key: "fillRate90d", label: "Fill rate 90d", format: formatReputationPercent },
  { key: "settleP50Ms", label: "Settlement p50", format: formatReputationMs },
  { key: "settleP95Ms", label: "Settlement p95", format: formatReputationMs },
  { key: "slippageP50", label: "Slippage p50", format: formatReputationPercent },
  { key: "slippageP95", label: "Slippage p95", format: formatReputationPercent },
];

/**
 * Read-only definition list of persisted reputation metrics, shared by the
 * dashboard reputation cards and the anchor detail reputation evidence.
 * Titles retain the exact persisted values when the display is rounded or rescaled.
 */
export function ReputationMetricsList({
  metrics,
}: Readonly<{ metrics: PublicReputationMetrics }>) {
  return (
    <dl
      data-testid="reputation-metrics"
      className="mt-4 grid grid-cols-1 gap-x-3 gap-y-2 border-t border-[var(--ghost)] pt-3 text-xs text-[var(--muted)] min-[360px]:grid-cols-2"
    >
      {REPUTATION_METRIC_ROWS.map(({ key, label, format }) => {
        const value = metrics[key];
        return (
          <div key={key} data-metric={key}>
            <dt>{label}</dt>
            <dd
              className="text-[var(--white)]"
              title={value === null ? undefined : String(value)}
            >
              {value === null ? (
                <span aria-label={`${label} not available`}>{format(value)}</span>
              ) : (
                format(value)
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
