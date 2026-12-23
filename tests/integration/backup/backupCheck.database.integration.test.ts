import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

import { checkBackup, TEMPORARY_DATABASE_PREFIX } from "@/lib/backup/checkBackup";
import { runBackupCheckCommand } from "@/lib/backup/command";
import { readCommittedMigrations } from "@/lib/backup/migrations";
import type { CommittedMigration } from "@/types/backup";

/**
 * Runs the command's code against real pg_dump files made from synthetic data.
 * `.github/workflows/test-backup-check.yml` runs this on every pull request.
 */
const ENABLED = process.env.RUN_BACKUP_CHECK_DATABASE_INTEGRATION === "1";
const SERVER_URL = process.env.BACKUP_CHECK_SERVER_URL ?? "";
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const MIGRATIONS = join(ROOT, "prisma/migrations");
/** Stands in for private data: it must never appear in any output. */
const ROW_MARKER = "synthetic-row-marker-7d1f";

type Outcome = Readonly<{ status: number | null; output: string }>;

describe("backup:check against PostgreSQL", { skip: !ENABLED }, () => {
  const run = randomBytes(4).toString("hex");
  const created: string[] = [];
  let directory = "";
  let admin: Client;
  let migrations: readonly CommittedMigration[] = [];
  let valid = "";

  before(async () => {
    assert.ok(SERVER_URL, "BACKUP_CHECK_SERVER_URL must name the local test server");
    directory = mkdtempSync(join(tmpdir(), "stellarcore-backup-db-"));
    admin = new Client({ connectionString: SERVER_URL });
    await admin.connect();
    migrations = await readCommittedMigrations(MIGRATIONS);
    valid = await backup("valid", migrations);
  });

  after(async () => {
    for (const name of created) {
      await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(name)} WITH (FORCE)`);
    }
    await admin?.end();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  function urlFor(database: string): string {
    const url = new URL(SERVER_URL);
    url.pathname = `/${database}`;
    return url.href;
  }

  /** Builds a database from committed migrations and dumps it with pg_dump. */
  async function backup(
    label: string,
    applied: readonly CommittedMigration[],
    change?: string,
  ): Promise<string> {
    const database = `backup_source_${run}_${label}`;
    await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(database)} TEMPLATE template0`);
    created.push(database);
    const client = new Client({ connectionString: urlFor(database) });
    await client.connect();
    try {
      // The history table as Prisma Migrate creates it.
      await client.query(`CREATE TABLE "_prisma_migrations" (
        "id" VARCHAR(36) PRIMARY KEY NOT NULL,
        "checksum" VARCHAR(64) NOT NULL,
        "finished_at" TIMESTAMPTZ,
        "migration_name" VARCHAR(255) NOT NULL,
        "logs" TEXT,
        "rolled_back_at" TIMESTAMPTZ,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0
      )`);
      for (const { name, sql } of applied) {
        await client.query(sql);
        await client.query(
          `INSERT INTO "_prisma_migrations"
             (id, checksum, migration_name, finished_at, applied_steps_count)
           VALUES (gen_random_uuid()::text, $1, $2, now(), 1)`,
          [createHash("sha256").update(sql).digest("hex"), name],
        );
      }
      await client.query(
        `INSERT INTO anchors (id, slug, name, home_domain, toml_url, updated_at)
         SELECT gen_random_uuid(), 'synthetic-' || n, $1 || md5(n::text), n || '.example.com',
                'https://' || n || '.example.com/.well-known/stellar.toml', now()
           FROM generate_series(1, 2000) AS n`,
        [ROW_MARKER],
      );
      if (change) await client.query(change);
    } finally {
      await client.end();
    }

    const file = join(directory, `${label}.dump`);
    const dump = spawnSync(
      "pg_dump",
      ["--format=custom", `--file=${file}`, urlFor(database)],
      { encoding: "utf8" },
    );
    assert.equal(dump.status, 0, dump.error?.message ?? dump.stderr);
    return file;
  }

  async function temporaryDatabases(): Promise<readonly string[]> {
    const { rows } = await admin.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE starts_with(datname, $1) ORDER BY datname",
      [TEMPORARY_DATABASE_PREFIX],
    );
    return rows.map(({ datname }) => datname);
  }

  /** Runs the command and checks what must hold for every outcome. */
  async function check(
    file: string,
    env: Readonly<Record<string, string>> = {},
    signal?: AbortSignal,
  ): Promise<Outcome> {
    const databases = await temporaryDatabases();
    const contents = readFileSync(file);
    const result = await runBackupCheckCommand([file], {
      env: { BACKUP_CHECK_SERVER_URL: SERVER_URL, ...env },
      migrationsDirectory: MIGRATIONS,
      signal,
    });
    const output = result.stdout + result.stderr;

    assert.deepEqual(await temporaryDatabases(), databases, "no temporary database is left");
    assert.ok(readFileSync(file).equals(contents), "the backup file is unchanged");
    assertNothingPrivate(output);
    return { status: result.exitCode, output };
  }

  function assertNothingPrivate(output: string): void {
    assert.doesNotMatch(output, /postgres(?:ql)?:\/\//);
    assert.ok(!output.includes(ROW_MARKER), "row contents are never printed");
    const password = decodeURIComponent(new URL(SERVER_URL).password);
    if (password) assert.ok(!output.includes(password), "the password is never printed");
  }

  function assertFails({ status, output }: Outcome, reason: RegExp): void {
    assert.equal(status, 1, output);
    assert.match(output, /^Backup check: FAIL/);
    assert.match(output, reason);
  }

  test("a valid backup passes with its digest and row counts", async () => {
    const { status, output } = await check(valid);

    assert.equal(status, 0, output);
    assert.match(output, /^Backup check: PASS/);
    const digest = createHash("sha256").update(readFileSync(valid)).digest("hex");
    assert.ok(output.includes(`SHA-256: ${digest}`));
    assert.match(output, /^ {2}anchors: 2000$/m);
    assert.match(output, /^ {2}rate_snapshots: 0$/m);
    assert.match(output, new RegExp(`^ {2}_prisma_migrations: ${migrations.length}$`, "m"));
    assert.match(output, /does not have yet:\n {2}none/);
  });

  test("inherited libpq variables cannot redirect the restore", async () => {
    // Set on this process, as an operator's shell would set them.
    const inherited = {
      PGHOSTADDR: "192.0.2.1",
      PGHOST: "192.0.2.1",
      PGSERVICE: "not-a-service",
      PGDATABASE: "not-a-database",
    } as const;
    const saved = Object.fromEntries(Object.keys(inherited).map((name) => [name, process.env[name]]));
    Object.assign(process.env, inherited);
    try {
      const { status, output } = await check(valid);
      assert.equal(status, 0, output);
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  test("an older valid backup passes and lists the migrations it lacks", async () => {
    const older = await backup("older", migrations.slice(0, -2));
    const { status, output } = await check(older);

    assert.equal(status, 0, output);
    const missing = migrations.slice(-2).map(({ name }) => `  ${name}`).join("\n");
    assert.ok(output.endsWith(`does not have yet:\n${missing}\n`), output);
  });

  test("an empty file fails", async () => {
    const file = join(directory, "empty.dump");
    writeFileSync(file, "");
    assertFails(await check(file), /file is empty/);
  });

  test("a file cut off at any point fails", async () => {
    const contents = readFileSync(valid);
    for (const [label, bytes, reason] of [
      ["header", 8, /damaged or cut off/],
      ["contents", 400, /damaged or cut off/],
      ["data", contents.length - 2000, /could not be restored in full/],
    ] as const) {
      const file = join(directory, `cut-${label}.dump`);
      writeFileSync(file, contents.subarray(0, bytes));
      assertFails(await check(file), reason);
    }
  });

  test("a file with damaged row data fails", async () => {
    const contents = readFileSync(valid);
    contents.fill(0xff, contents.length - 20_000, contents.length - 19_000);
    const file = join(directory, "damaged.dump");
    writeFileSync(file, contents);
    assertFails(await check(file), /damaged or cut off/);
  });

  test("a missing table fails and is named", async () => {
    const file = await backup("missing_table", migrations, "DROP TABLE transfer_outcomes CASCADE");
    assertFails(await check(file), /Expected tables are missing: transfer_outcomes$/m);
  });

  test("a missing migration history fails", async () => {
    const file = await backup("no_history", migrations, 'DROP TABLE "_prisma_migrations"');
    assertFails(await check(file), /Expected tables are missing: _prisma_migrations$/m);
  });

  test("a failed migration record fails and is named", async () => {
    const name = migrations.at(-1)!.name;
    const file = await backup(
      "failed_migration",
      migrations,
      `UPDATE "_prisma_migrations" SET finished_at = NULL WHERE migration_name = '${name}'`,
    );
    assertFails(await check(file), new RegExp(`did not finish: 1 - ${name}$`, "m"));
  });

  test("a failed attempt that was resolved and reapplied does not fail the check", async () => {
    const file = await backup("resolved", migrations, `
      INSERT INTO "_prisma_migrations" (id, checksum, migration_name, rolled_back_at)
      SELECT 'resolved-attempt', checksum, migration_name, now()
        FROM "_prisma_migrations" LIMIT 1`);
    const { status, output } = await check(file);
    assert.equal(status, 0, output);
  });

  test("an unknown migration fails without repeating text from the backup", async () => {
    const file = await backup("unknown_migration", migrations, `
      INSERT INTO "_prisma_migrations" (id, checksum, migration_name, finished_at)
      VALUES ('unknown', 'unknown', '${ROW_MARKER}', now())`);
    assertFails(await check(file), /repository does not know: 1$/m);
  });

  test("a server that is not local is refused", async () => {
    const url = new URL(SERVER_URL);
    url.hostname = "db.example.com";
    const outcome = await check(valid, { BACKUP_CHECK_SERVER_URL: url.href });
    assertFails(outcome, /not a local server/);
    assert.doesNotMatch(outcome.output, /example\.com/);
  });

  test("a database that already exists is neither used nor removed", async () => {
    const databaseName = `backup_existing_${run}`;
    await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(databaseName)}`);
    created.push(databaseName);

    const report = await checkBackup(valid, {
      serverUrl: SERVER_URL,
      migrationsDirectory: MIGRATIONS,
      databaseName,
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.failures, [{ code: "DATABASE_NAME_TAKEN" }]);
    const existing = new Client({ connectionString: urlFor(databaseName) });
    await existing.connect();
    try {
      const { rows } = await existing.query(
        "SELECT count(*)::int AS tables FROM pg_tables WHERE schemaname = 'public'",
      );
      assert.deepEqual(rows, [{ tables: 0 }]);
    } finally {
      await existing.end();
    }
  });

  test("stopping the command during a restore still removes the temporary database", async () => {
    // The restore blocks in pg_sleep, so the signal always lands mid-restore.
    const slow = await backup("slow", migrations, `
      CREATE FUNCTION slow_value(integer) RETURNS integer LANGUAGE plpgsql IMMUTABLE AS
        $$ BEGIN PERFORM pg_sleep(CASE WHEN current_database() LIKE
          '${TEMPORARY_DATABASE_PREFIX}%' THEN 60 ELSE 0 END); RETURN $1; END $$;
      CREATE TABLE slow_table (value integer);
      INSERT INTO slow_table VALUES (1);
      CREATE INDEX slow_index ON slow_table (slow_value(value));`);
    // Aborting is what the command does on SIGINT, SIGTERM or SIGHUP.
    const controller = new AbortController();
    let finished = false;
    const outcome = check(slow, {}, controller.signal).finally(() => { finished = true; });

    const deadline = Date.now() + 60_000;
    const sleeping = async () => (await admin.query(
      `SELECT 1 FROM pg_stat_activity
        WHERE starts_with(datname, $1) AND wait_event = 'PgSleep'`,
      [TEMPORARY_DATABASE_PREFIX],
    )).rowCount === 1;
    while (!(await sleeping())) {
      assert.ok(Date.now() < deadline && !finished, "the restore must start");
      await new Promise((next) => setTimeout(next, 100));
    }
    controller.abort();

    const { status, output } = await outcome;
    assert.equal(status, 1);
    assert.match(output, /The check was interrupted/);
    assertNothingPrivate(output);
    assert.deepEqual(await temporaryDatabases(), []);
  });
});
