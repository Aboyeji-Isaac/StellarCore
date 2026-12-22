import type { PublicRateHistoryResponse } from "@/types/api/rateHistory";
import { escapeCsvCell } from "@/lib/directoryCsv/csvEscaping";
import { rateUnit } from "@/lib/rates/rateUnit";

export const HISTORY_CSV_HEADER: readonly string[] = [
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
  "Window Days",
  "Evaluated At (UTC)",
  "Saved Older Copy",
];

/**
 * Converts a rate history response into a CSV string.
 *
 * The header is always the first row, followed by one row per observation.
 * Rates and amounts keep their exact stored digits. A missing median is left
 * empty. Text is escaped with the shared directory CSV escaper, which also
 * neutralizes spreadsheet formula injection.
 *
 * The window, evaluation time and whether the response is a saved older copy
 * are written as columns on every row, so the file stays a plain table. With
 * no observations, only the header row is written.
 */
export function historyToCsv(
  corridorSlug: string,
  response: PublicRateHistoryResponse,
): string {
  const { corridor, points, windowDays, evaluatedAt, degraded } = response;

  const unit = rateUnit(corridor);
  const evaluatedAtIso = new Date(evaluatedAt).toISOString();
  const savedOlderCopy = degraded ? "yes" : "no";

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
        String(windowDays),
        evaluatedAtIso,
        savedOlderCopy,
      ]);
    }
  }

  return [HISTORY_CSV_HEADER, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\n");
}

/** File name for a corridor history export, marked when it is a saved older copy. */
export function historyCsvFilename(
  corridorSlug: string,
  days: number,
  savedOlderCopy: boolean,
): string {
  return `${corridorSlug}-${days}-day-history${savedOlderCopy ? "-saved-copy" : ""}.csv`;
}

type DownloadDocument = Pick<Document, "createElement"> & {
  body: Pick<HTMLElement, "appendChild" | "removeChild">;
};
type DownloadUrlApi = Pick<typeof URL, "createObjectURL" | "revokeObjectURL">;

/** Starts a browser download of a CSV text file. */
export function downloadCsvFile(
  filename: string,
  csv: string,
  doc: DownloadDocument = document,
  urlApi: DownloadUrlApi = URL,
): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = urlApi.createObjectURL(blob);
  const link = doc.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  doc.body.appendChild(link);
  try {
    link.click();
  } finally {
    doc.body.removeChild(link);
    urlApi.revokeObjectURL(url);
  }
}
