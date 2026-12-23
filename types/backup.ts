export type BackupCheckFailureCode =
  | "SERVER_URL_MISSING"
  | "SERVER_URL_INVALID"
  | "SERVER_NOT_LOCAL"
  | "SERVER_UNREACHABLE"
  | "SERVER_TOO_OLD"
  | "FILE_MISSING"
  | "FILE_EMPTY"
  | "FILE_NOT_CUSTOM_FORMAT"
  | "FILE_UNREADABLE"
  | "FILE_VERSION_UNSUPPORTED"
  | "FILE_CHANGED"
  | "PG_RESTORE_NOT_FOUND"
  | "DATABASE_NAME_TAKEN"
  | "DATABASE_CREATE_FAILED"
  | "RESTORE_FAILED"
  | "INSPECTION_FAILED"
  | "TABLES_MISSING"
  | "NO_MIGRATIONS_APPLIED"
  | "MIGRATIONS_UNKNOWN"
  | "MIGRATIONS_FAILED"
  | "INTERRUPTED"
  | "CLEANUP_FAILED";

export type BackupCheckFailure = Readonly<{
  code: BackupCheckFailureCode;
  /** Names from this repository or this command, never text from the backup. */
  names?: readonly string[];
  count?: number;
}>;

export type BackupCheckStatus = "passed" | "failed" | "not run";

export type BackupCheckReport = Readonly<{
  ok: boolean;
  file: Readonly<{ name: string; bytes: number; sha256: string }> | null;
  checks: Readonly<{
    restore: BackupCheckStatus;
    tables: BackupCheckStatus;
    migrations: BackupCheckStatus;
  }>;
  /** Row counts stay strings so a bigint count is never rounded. */
  tables: readonly Readonly<{ name: string; rows: string }>[];
  /** Committed migrations the backup does not have yet; null when unknown. */
  pendingMigrations: readonly string[] | null;
  failures: readonly BackupCheckFailure[];
}>;

export type LocalPostgresServer = Readonly<{
  host: "127.0.0.1" | "::1";
  port: number;
  user: string;
  password: string | undefined;
  maintenanceDatabase: string;
}>;

export type CommittedMigration = Readonly<{ name: string; sql: string }>;
