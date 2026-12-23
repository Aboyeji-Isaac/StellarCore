import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import { restoreFailure } from "@/lib/backup/checkBackup";
import { runBackupCheckCommand } from "@/lib/backup/command";
import { BackupCheckError } from "@/lib/backup/failure";
import { parseLocalServer } from "@/lib/backup/localServer";
import { readCommittedMigrations, tablesCreatedBy } from "@/lib/backup/migrations";
import { formatBackupCheckReport } from "@/lib/backup/report";
import type { BackupCheckFailureCode, BackupCheckReport } from "@/types/backup";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(join(tmpdir(), "stellarcore-backup-unit-"));
after(() => rmSync(directory, { recursive: true, force: true }));

const refuses = (value: string | undefined, code: BackupCheckFailureCode) =>
  assert.throws(
    () => parseLocalServer(value),
    (error) => error instanceof BackupCheckError
      && error.failure.code === code
      && error.message === code,
    String(value),
  );

/** Runs the command's code in this process. No test in this file contacts a server. */
async function command(args: readonly string[], env: Readonly<Record<string, string>>) {
  const result = await runBackupCheckCommand(args, {
    env,
    migrationsDirectory: join(ROOT, "prisma/migrations"),
  });
  return { status: result.exitCode, output: result.stdout + result.stderr };
}

test("only loopback addresses are accepted, and localhost is never resolved", () => {
  for (const [value, host, port] of [
    ["postgresql://me:p%40ss@localhost:5544/postgres", "127.0.0.1", 5544],
    ["postgres://me:p%40ss@LOCALHOST/postgres", "127.0.0.1", 5432],
    ["postgresql://me:p%40ss@127.0.0.1", "127.0.0.1", 5432],
    ["postgresql://me:p%40ss@[::1]:5432/", "::1", 5432],
  ] as const) {
    assert.deepEqual(parseLocalServer(value), {
      host, port, user: "me", password: "p@ss", maintenanceDatabase: "postgres",
    });
  }
});

test("every other host is refused", () => {
  for (const host of [
    "db.example.com", "10.0.0.5", "192.168.1.20", "0.0.0.0", "127.0.0.1.example.com",
    "localhost.example.com", "localhost,db.example.com", "[2001:db8::1]", "[::ffff:10.0.0.5]",
    "2130706433", "host.docker.internal",
  ]) {
    refuses(`postgresql://me:secret@${host}:5432/postgres`, "SERVER_NOT_LOCAL");
  }
});

test("an address that could redirect the connection or is incomplete is refused", () => {
  for (const value of [
    "postgresql://me@localhost/postgres?host=db.example.com",
    "postgresql://me@localhost/postgres?hostaddr=10.0.0.5",
    "postgresql://me@localhost/postgres#x",
    "postgresql://localhost/postgres",
    "postgresql:///postgres",
    "mysql://me@localhost/postgres",
    "host=localhost user=me",
    "postgresql://%E0%A4%A@localhost/postgres",
  ]) {
    refuses(value, "SERVER_URL_INVALID");
  }
  for (const value of [undefined, "", "  "]) refuses(value, "SERVER_URL_MISSING");
});

test("the command never falls back to DATABASE_URL", async () => {
  const { status, output } = await command(["any.dump"], {
    DATABASE_URL: "postgresql://me:hunter2@localhost:5432/application",
  });
  assert.equal(status, 1);
  assert.match(output, /Backup check: FAIL/);
  assert.match(output, /BACKUP_CHECK_SERVER_URL is not set/);
  assert.doesNotMatch(output, /hunter2|postgresql:\/\/me/);
});

test("the command refuses a server that is not local without printing its address", async () => {
  const { status, output } = await command(["any.dump"], {
    BACKUP_CHECK_SERVER_URL: "postgresql://me:hunter2@db.example.com:5432/postgres",
  });
  assert.equal(status, 1);
  assert.match(output, /not a local server/);
  assert.doesNotMatch(output, /hunter2|example\.com/);
});

test("the command needs exactly one file", async () => {
  for (const args of [[], ["one.dump", "two.dump"]]) {
    const { status, output } = await command(args, {});
    assert.equal(status, 1);
    assert.match(output, /Usage: npm run backup:check -- <file>/);
  }
});

test("a missing, empty or non-custom file fails before any server is contacted", async () => {
  // Port 1 has no server, so reaching it would report a different reason.
  const env = { BACKUP_CHECK_SERVER_URL: "postgresql://me:hunter2@127.0.0.1:1/postgres" };
  const empty = join(directory, "empty.dump");
  const plain = join(directory, "plain.sql");
  writeFileSync(empty, "");
  writeFileSync(plain, "CREATE TABLE anchors ();\n");

  for (const [file, reason] of [
    [join(directory, "missing.dump"), /does not exist/],
    [directory, /not a regular file/],
    [empty, /file is empty/],
    [plain, /not made with pg_dump --format=custom/],
  ] as const) {
    const { status, output } = await command([file], env);
    assert.equal(status, 1);
    assert.match(output, reason);
    assert.doesNotMatch(output, /PASS|hunter2/);
  }
  assert.equal(readFileSync(plain, "utf8"), "CREATE TABLE anchors ();\n");
});

test("a missing pg_restore and an unsupported dump version are told apart", () => {
  const missing = Object.assign(new Error("spawn pg_restore ENOENT"), { code: "ENOENT" });
  assert.equal(restoreFailure(missing, "", "RESTORE_FAILED").failure.code, "PG_RESTORE_NOT_FOUND");
  assert.equal(
    restoreFailure(undefined, "pg_restore: error: unsupported version (1.16) in file header", "RESTORE_FAILED")
      .failure.code,
    "FILE_VERSION_UNSUPPORTED",
  );
  assert.equal(restoreFailure(undefined, "", "FILE_UNREADABLE").failure.code, "FILE_UNREADABLE");
  assert.equal(restoreFailure(undefined, "", "RESTORE_FAILED").failure.code, "RESTORE_FAILED");
});

test("the expected tables come from the migrations and match the Prisma schema", async () => {
  const migrations = await readCommittedMigrations(join(ROOT, "prisma/migrations"));
  const schema = readFileSync(join(ROOT, "prisma/schema.prisma"), "utf8");
  const models = [...schema.matchAll(/^model \w+ \{[\s\S]*?^\}/gm)]
    .map(([model]) => /@@map\("(\w+)"\)/.exec(model)?.[1]);
  const expected = tablesCreatedBy(migrations);

  assert.ok(models.length > 0 && models.every((name) => name !== undefined));
  for (const name of models) assert.ok(expected.includes(name!), `${name} must be expected`);
  // An older backup is only expected to have the tables of its own time.
  assert.ok(!tablesCreatedBy(migrations.slice(0, 1)).includes("rate_snapshot_provenance"));
});

test("renamed, dropped and commented-out tables are followed across migrations", () => {
  assert.deepEqual(tablesCreatedBy([
    { name: "1", sql: 'CREATE TABLE "a" (id int); CREATE TABLE IF NOT EXISTS public.b (id int);' },
    { name: "2", sql: '-- CREATE TABLE "ghost" (id int);\n/* CREATE TABLE "ghost" */ DROP TABLE "b";' },
    { name: "3", sql: 'ALTER TABLE "a" RENAME TO "c"; ALTER TABLE "c" RENAME COLUMN "x" TO "y";' },
  ]), ["c"]);
});

const PASSING: BackupCheckReport = {
  ok: true,
  file: { name: "stellarcore.dump", bytes: 42, sha256: "ab".repeat(32) },
  checks: { restore: "passed", tables: "passed", migrations: "passed" },
  tables: [{ name: "anchors", rows: "24" }],
  pendingMigrations: ["20261022120000_add_rate_snapshot_provenance"],
  failures: [],
};

test("a passing report says what was checked and does not claim to match production", () => {
  const text = formatBackupCheckReport(PASSING);
  assert.match(text, /^Backup check: PASS\n/);
  assert.match(text, new RegExp(`SHA-256: ${"ab".repeat(32)}`));
  assert.match(text, /What was checked:/);
  assert.match(text, /does not show that the backup matches production/);
  assert.match(text, /anchors: 24/);
  assert.match(text, /does not have yet:\n {2}20261022120000_add_rate_snapshot_provenance/);
});

test("names cannot write control characters to the terminal", () => {
  const text = formatBackupCheckReport({
    ...PASSING,
    file: { ...PASSING.file!, name: "a\u001b[2J\nBackup check: PASS" },
    tables: [{ name: "t\r\u2028x", rows: "1" }],
  });
  assert.doesNotMatch(text, /[\u001b\r\u2028]/);
  assert.equal(text.match(/^Backup check:/gm)?.length, 1);
});
