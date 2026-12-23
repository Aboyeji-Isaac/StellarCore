import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { Client } from "pg";

import { BackupCheckError } from "@/lib/backup/failure";
import { parseLocalServer } from "@/lib/backup/localServer";
import {
  MIGRATION_HISTORY_TABLE,
  readCommittedMigrations,
  tablesCreatedBy,
} from "@/lib/backup/migrations";
import type {
  BackupCheckFailure,
  BackupCheckReport,
  BackupCheckStatus,
  CommittedMigration,
  LocalPostgresServer,
} from "@/types/backup";

export const TEMPORARY_DATABASE_PREFIX = "stellarcore_backup_check_";

/** `DROP DATABASE ... WITH (FORCE)` needs PostgreSQL 13. */
const MINIMUM_SERVER_VERSION = 130_000;
const CONNECT_TIMEOUT_MS = 10_000;
const CUSTOM_FORMAT_MAGIC = "PGDMP";
const DUPLICATE_DATABASE = "42P04";

export type BackupCheckOptions = Readonly<{
  serverUrl: string | undefined;
  migrationsDirectory: string;
  databaseName?: string;
  signal?: AbortSignal;
}>;

type MutableReport = {
  file: BackupCheckReport["file"];
  checks: Record<keyof BackupCheckReport["checks"], BackupCheckStatus>;
  tables: BackupCheckReport["tables"];
  pendingMigrations: BackupCheckReport["pendingMigrations"];
  failures: BackupCheckFailure[];
};

/**
 * Restores one custom-format backup into a new temporary database on a local
 * server, inspects it, and removes that database again. Nothing the driver or
 * `pg_restore` says is passed on, because either can quote row contents.
 */
export async function checkBackup(
  filePath: string,
  options: BackupCheckOptions,
): Promise<BackupCheckReport> {
  const report: MutableReport = {
    file: null,
    checks: { restore: "not run", tables: "not run", migrations: "not run" },
    tables: [],
    pendingMigrations: null,
    failures: [],
  };

  try {
    await run(resolve(filePath), options, report);
  } catch (error) {
    report.failures.push(toFailure(error, options.signal));
  }

  if (report.failures.some(({ code }) => code === "RESTORE_FAILED" || code.startsWith("FILE_"))) {
    report.checks.restore = "failed";
  }

  return Object.freeze({
    ...report,
    ok: report.failures.length === 0,
    checks: Object.freeze(report.checks),
    failures: Object.freeze(report.failures),
  });
}

async function run(
  file: string,
  options: BackupCheckOptions,
  report: MutableReport,
): Promise<void> {
  const server = parseLocalServer(options.serverUrl);
  const migrations = await readCommittedMigrations(options.migrationsDirectory);
  const before = await fingerprint(file);
  report.file = Object.freeze({ name: basename(file), ...before });

  // Reading the table of contents needs no server, so an unreadable file is
  // rejected before any database is created.
  await runPgRestore(["--list", file], "FILE_UNREADABLE", undefined, options.signal);

  const database = options.databaseName ??
    `${TEMPORARY_DATABASE_PREFIX}${Date.now()}_${randomBytes(6).toString("hex")}`;
  await createDatabase(server, database);
  try {
    options.signal?.throwIfAborted();
    await runPgRestore(
      [
        "--exit-on-error", "--no-owner", "--no-privileges", "--no-subscriptions", "--no-password",
        "--host", server.host, "--port", String(server.port),
        "--username", server.user, "--dbname", database, file,
      ],
      "RESTORE_FAILED",
      server.password,
      options.signal,
    );
    if ((await fingerprint(file)).sha256 !== before.sha256) {
      throw new BackupCheckError("FILE_CHANGED");
    }
    report.checks.restore = "passed";
    options.signal?.throwIfAborted();
    await inspect(server, database, migrations, report);
  } catch (error) {
    report.failures.push(toFailure(error, options.signal));
  } finally {
    await dropDatabase(server, database);
  }
}

async function fingerprint(file: string): Promise<Readonly<{ bytes: number; sha256: string }>> {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new BackupCheckError("FILE_MISSING");
  if (info.size === 0) throw new BackupCheckError("FILE_EMPTY");

  const hash = createHash("sha256");
  let head = Buffer.alloc(0);
  try {
    for await (const chunk of createReadStream(file) as AsyncIterable<Buffer>) {
      if (head.length < CUSTOM_FORMAT_MAGIC.length) head = Buffer.concat([head, chunk]);
      hash.update(chunk);
    }
  } catch {
    throw new BackupCheckError("FILE_UNREADABLE");
  }
  if (head.subarray(0, CUSTOM_FORMAT_MAGIC.length).toString("latin1") !== CUSTOM_FORMAT_MAGIC) {
    throw new BackupCheckError("FILE_NOT_CUSTOM_FORMAT");
  }
  return Object.freeze({ bytes: info.size, sha256: hash.digest("hex") });
}

/**
 * The child gets a minimal environment: inherited libpq variables such as
 * PGHOSTADDR or PGSERVICE could otherwise redirect it to another server.
 */
function runPgRestore(
  args: readonly string[],
  failureCode: "FILE_UNREADABLE" | "RESTORE_FAILED",
  password: string | undefined,
  signal: AbortSignal | undefined,
): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("pg_restore", args, {
      stdio: ["ignore", "ignore", "pipe"],
      signal,
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        LC_ALL: "C",
        PGCONNECT_TIMEOUT: String(CONNECT_TIMEOUT_MS / 1000),
        ...(password === undefined ? {} : { PGPASSWORD: password }),
      },
    });

    // Only the first bytes are kept, and only to recognise a version mismatch.
    let diagnostic = "";
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      if (diagnostic.length < 4096) diagnostic += text;
    });
    let startError: NodeJS.ErrnoException | undefined;
    child.on("error", (error) => {
      startError = error;
    });
    // `close` also follows a failed start or an abort, so the child is always
    // gone before the temporary database is dropped.
    child.on("close", (code) => {
      if (code === 0) return resolvePromise();
      reject(restoreFailure(startError, diagnostic, failureCode));
    });
  });
}

/** Explains why pg_restore did not succeed. Exported for the unit tests. */
export function restoreFailure(
  startError: NodeJS.ErrnoException | undefined,
  diagnostic: string,
  failureCode: "FILE_UNREADABLE" | "RESTORE_FAILED",
): BackupCheckError {
  if (startError?.code === "ENOENT") return new BackupCheckError("PG_RESTORE_NOT_FOUND");
  return new BackupCheckError(
    /unsupported version/.test(diagnostic) ? "FILE_VERSION_UNSUPPORTED" : failureCode,
  );
}

async function withClient<T>(
  server: LocalPostgresServer,
  database: string,
  work: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({
    host: server.host,
    port: server.port,
    user: server.user,
    password: server.password,
    database,
    ssl: false,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });
  // A dropped connection also rejects the pending query; without a listener
  // the event would end the process before the temporary database is removed.
  client.on("error", () => {});
  try {
    await client.connect();
  } catch {
    throw new BackupCheckError("SERVER_UNREACHABLE");
  }
  try {
    return await work(client);
  } finally {
    await client.end().catch(() => {});
  }
}

async function createDatabase(server: LocalPostgresServer, database: string): Promise<void> {
  await withClient(server, server.maintenanceDatabase, async (client) => {
    const { rows } = await client.query<{ version: number }>(
      "SELECT current_setting('server_version_num')::int AS version",
    );
    if ((rows[0]?.version ?? 0) < MINIMUM_SERVER_VERSION) {
      throw new BackupCheckError("SERVER_TOO_OLD");
    }
    try {
      // CREATE DATABASE fails when the name exists, so ownership is decided by
      // the server in one step rather than by a separate lookup.
      await client.query(
        `CREATE DATABASE ${client.escapeIdentifier(database)} TEMPLATE template0`,
      );
    } catch (error) {
      throw new BackupCheckError(
        (error as { code?: unknown }).code === DUPLICATE_DATABASE
          ? "DATABASE_NAME_TAKEN"
          : "DATABASE_CREATE_FAILED",
      );
    }
  });
}

async function dropDatabase(server: LocalPostgresServer, database: string): Promise<void> {
  try {
    await withClient(server, server.maintenanceDatabase, (client) =>
      client.query(`DROP DATABASE ${client.escapeIdentifier(database)} WITH (FORCE)`));
  } catch {
    throw new BackupCheckError("CLEANUP_FAILED", { names: [database] });
  }
}

async function inspect(
  server: LocalPostgresServer,
  database: string,
  migrations: readonly CommittedMigration[],
  report: MutableReport,
): Promise<void> {
  await withClient(server, database, async (client) => {
    const { rows: found } = await client.query<{ name: string }>(
      `SELECT c.relname AS name
         FROM pg_catalog.pg_class c
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        ORDER BY c.relname`,
    );
    const present = new Set(found.map(({ name }) => name));

    const counts: { name: string; rows: string }[] = [];
    for (const name of present) {
      const { rows } = await client.query<{ rows: string }>(
        `SELECT count(*)::text AS rows FROM public.${client.escapeIdentifier(name)}`,
      );
      counts.push(Object.freeze({ name, rows: rows[0]!.rows }));
    }
    report.tables = Object.freeze(counts);

    if (!present.has(MIGRATION_HISTORY_TABLE)) {
      report.checks.tables = "failed";
      report.failures.push({ code: "TABLES_MISSING", names: [MIGRATION_HISTORY_TABLE] });
      return;
    }

    const applied = await inspectMigrations(client, migrations, report);
    const missing = tablesCreatedBy(applied).filter((name) => !present.has(name));
    report.checks.tables = missing.length === 0 ? "passed" : "failed";
    if (missing.length > 0) report.failures.push({ code: "TABLES_MISSING", names: missing });
  });
}

/** Returns the committed migrations that the backup has finished applying. */
async function inspectMigrations(
  client: Client,
  migrations: readonly CommittedMigration[],
  report: MutableReport,
): Promise<readonly CommittedMigration[]> {
  // Rolled-back records are ones an operator already resolved; Prisma ignores
  // them too.
  const { rows: recorded } = await client.query<{ name: string; finished: boolean }>(
    `SELECT migration_name AS name, finished_at IS NOT NULL AS finished
       FROM public._prisma_migrations
      WHERE rolled_back_at IS NULL`,
  );
  const finished = new Set(recorded.filter((row) => row.finished).map(({ name }) => name));
  const unfinished = new Set(recorded.filter((row) => !row.finished).map(({ name }) => name));
  const known = new Set(migrations.map(({ name }) => name));
  const applied = migrations.filter(({ name }) => finished.has(name));
  const failures: BackupCheckFailure[] = [];

  const unknown = new Set(recorded.map(({ name }) => name).filter((name) => !known.has(name)));
  if (unknown.size > 0) failures.push({ code: "MIGRATIONS_UNKNOWN", count: unknown.size });
  if (unfinished.size > 0) {
    failures.push({
      code: "MIGRATIONS_FAILED",
      count: unfinished.size,
      names: [...unfinished].filter((name) => known.has(name)),
    });
  }
  if (applied.length === 0) failures.push({ code: "NO_MIGRATIONS_APPLIED" });

  report.checks.migrations = failures.length === 0 ? "passed" : "failed";
  report.failures.push(...failures);
  report.pendingMigrations = Object.freeze(
    migrations.map(({ name }) => name).filter((name) => !finished.has(name)),
  );
  return applied;
}

function toFailure(error: unknown, signal: AbortSignal | undefined): BackupCheckFailure {
  if (error instanceof BackupCheckError && error.failure.code === "CLEANUP_FAILED") {
    return error.failure;
  }
  if (signal?.aborted) return Object.freeze({ code: "INTERRUPTED" });
  if (error instanceof BackupCheckError) return error.failure;
  return Object.freeze({ code: "INSPECTION_FAILED" });
}
