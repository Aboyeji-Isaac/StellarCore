import type { PublicRateHistoryResponse } from "@/types/api/rateHistory";
import { escapeCsvCell } from "@/lib/directoryCsv/csvEscaping";

/**
 * Converts a rate history response into a CSV string.
 *
 * One row is written per observation. Columns:
 * Corridor, Snapshot Time (UTC), Anchor, Rate, Unit, Source Amount,
 * Destination Amount, Fee, Capture Time (UTC), Snapshot Median,
 * Source Count, Fresh Source Count.
 *
 * Rates and amounts keep their exact stored digits. A missing median is
 * left empty. Text is escaped with the shared directory CSV escaper, which
 * also neutralizes spreadsheet formula injection.
 *
 * When the response is a saved older copy (degraded), a leading note says so.
 */
export function historyToCsv(
  corridorSlug: string,
  response: PublicRateHistoryResponse,
): string {
  const { corridor, points, windowDays, evaluatedAt, degraded } = response;

  const unit = `${corridor.sourceAsset} per 1 ${corridor.destinationAsset}`;

  const header = [
    "Corridor",
    "Snapshot Time (UTC)",
    "Anchor",
    "Rate",
    "Unit",
    "Source Amount",
    "Destination Amount",
    "Fee",
    "Capture Time (UTC)",
    "Snapshot Median",
    "Source Count",
    "Fresh Source Count",
  ];

  const rows: string[][] = [];

  for (const point of points) {
    const snapshotTime = new Date(point.timestamp).toISOString();
    const median = point.medianRate === null ? "" : point.medianRate;

    for (const observation of point.observations) {
      rows.push([
        corridor.slug || corridorSlug,
        snapshotTime,
        observation.anchor.name,
        observation.rate,
        unit,
        observation.sourceAmount,
        observation.destinationAmount,
        observation.fee,
        new Date(observation.capturedAt).toISOString(),
        median,
        String(point.sourceCount),
        String(point.freshSourceCount),
      ]);
    }
  }

  const lines: string[] = [];

  if (degraded) {
    lines.push(
      `# Saved older copy (originally evaluated at ${new Date(
        evaluatedAt,
      ).toISOString()})`,
    );
  }

  lines.push(
    `Corridor Rate History CSV (${windowDays}-day window evaluated at ${new Date(
      evaluatedAt,
    ).toISOString()})`,
  );
  lines.push(header.map((cell) => escapeCsvCell(cell)).join(","));
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(","));
  }

  if (points.length === 0) {
    lines.push("No rate data available for the selected window.");
  }

  return lines.join("\n");
}