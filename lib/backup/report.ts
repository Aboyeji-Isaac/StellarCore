import type {
  BackupCheckFailure,
  BackupCheckFailureCode,
  BackupCheckReport,
} from "@/types/backup";

const REASONS: Readonly<Record<BackupCheckFailureCode, string>> = Object.freeze({
  SERVER_URL_MISSING:
    "BACKUP_CHECK_SERVER_URL is not set. Set it to a local PostgreSQL server; DATABASE_URL is never used.",
  SERVER_URL_INVALID:
    "BACKUP_CHECK_SERVER_URL must look like postgresql://USER:PASSWORD@localhost:5432/postgres, with no query parameters.",
  SERVER_NOT_LOCAL:
    "BACKUP_CHECK_SERVER_URL is not a local server. Only localhost, 127.0.0.1 and [::1] are accepted.",
  SERVER_UNREACHABLE: "The local PostgreSQL server could not be reached or refused the login.",
  SERVER_TOO_OLD: "The local PostgreSQL server must be version 13 or newer.",
  FILE_MISSING: "The backup file does not exist or is not a regular file.",
  FILE_EMPTY: "The backup file is empty.",
  FILE_NOT_CUSTOM_FORMAT: "The file was not made with pg_dump --format=custom, or its start is damaged.",
  FILE_UNREADABLE: "The backup file is damaged or cut off: its table of contents cannot be read.",
  FILE_VERSION_UNSUPPORTED:
    "The backup was made by a newer pg_dump. Use a pg_restore of at least that version.",
  FILE_CHANGED: "The backup file changed while it was being checked.",
  PG_RESTORE_NOT_FOUND: "pg_restore was not found. Install the PostgreSQL client tools.",
  DATABASE_NAME_TAKEN: "The temporary database name already exists. That database was not touched.",
  DATABASE_CREATE_FAILED:
    "The temporary database could not be created. The local user needs the CREATEDB privilege.",
  RESTORE_FAILED:
    "The backup could not be restored in full. It may be damaged or cut off, or need something the local server lacks, such as an extension.",
  INSPECTION_FAILED: "The restored database could not be inspected.",
  TABLES_MISSING: "Expected tables are missing",
  NO_MIGRATIONS_APPLIED: "The backup records no finished migration that this repository knows.",
  MIGRATIONS_UNKNOWN: "Recorded migrations that this repository does not know",
  MIGRATIONS_FAILED: "Recorded migrations that did not finish",
  INTERRUPTED: "The check was interrupted.",
  CLEANUP_FAILED: "The temporary database could not be removed. Drop it by hand",
});

export function formatBackupCheckReport(report: BackupCheckReport): string {
  const lines = [`Backup check: ${report.ok ? "PASS" : "FAIL"}`];
  for (const failure of report.failures) lines.push(`  - ${describe(failure)}`);

  if (report.file) {
    lines.push("", `File: ${printable(report.file.name)} (${report.file.bytes} bytes)`);
    lines.push(`SHA-256: ${report.file.sha256}`);
  }

  lines.push(
    "",
    "What was checked:",
    `  The whole file restores into an empty local database: ${report.checks.restore}`,
    `  The tables its migrations create exist: ${report.checks.tables}`,
    `  Its recorded migrations are known here and none failed: ${report.checks.migrations}`,
    "This does not show that the backup matches production or is up to date.",
  );

  if (report.tables.length > 0) {
    lines.push("", "Rows per table:");
    for (const { name, rows } of report.tables) lines.push(`  ${printable(name)}: ${rows}`);
  }
  if (report.pendingMigrations) {
    lines.push("", "Committed migrations the backup does not have yet:");
    if (report.pendingMigrations.length === 0) lines.push("  none");
    for (const name of report.pendingMigrations) lines.push(`  ${name}`);
  }
  return lines.join("\n");
}

function describe({ code, names = [], count }: BackupCheckFailure): string {
  const details = [
    ...(count === undefined ? [] : [String(count)]),
    ...(names.length === 0 ? [] : [names.join(", ")]),
  ];
  return details.length === 0 ? REASONS[code] : `${REASONS[code]}: ${details.join(" - ")}`;
}

/** Keeps a file or table name from writing control characters to the terminal. */
function printable(value: string): string {
  return value.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "?");
}
