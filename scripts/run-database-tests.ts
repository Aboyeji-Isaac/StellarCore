import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Runs every PostgreSQL-backed integration test in the repository except the
 * live TLS pair, against a local database whose name clearly says it is a test
 * database. The command fails closed when a database URL is not local/test,
 * when a test fails, or when any expected database test is skipped.
 */

export type DatabaseUrlValidation =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; code: string; message: string }>;

export type TapSummary = Readonly<{
  tests: number;
  pass: number;
  fail: number;
  cancelled: number;
  skipped: number;
  todo: number;
}>;

export type DatabaseTestOutputVerdict =
  | Readonly<{ ok: true; summary: TapSummary }>
  | Readonly<{ ok: false; reason: string; summary: TapSummary | null }>;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const TLS_LIVE_TEST_SUFFIX = "tests/integration/database/tlsLive.database.integration.test.ts";

export const DATABASE_TEST_FLAGS = Object.freeze([
  "RUN_DATABASE_INTEGRATION",
  "RUN_REPUTATION_DATABASE_INTEGRATION",
  "RUN_REPUTATION_API_DATABASE_INTEGRATION",
  "RUN_RATES_DATABASE_INTEGRATION",
  "RUN_LATEST_OBSERVATION_DATABASE_INTEGRATION",
  "RUN_EVIDENCE_CONSTRAINT_DATABASE_INTEGRATION",
  "RUN_INTEGRITY_DATABASE_INTEGRATION",
] as const);

export function validateTestDatabaseUrl(
  value: string | undefined,
  variableName = "DATABASE_URL",
): DatabaseUrlValidation {
  if (!value || value.trim() === "") {
    return Object.freeze({
      ok: false,
      code: "MISSING_DATABASE_URL",
      message: `${variableName} is required to run database tests.`,
    });
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return Object.freeze({
      ok: false,
      code: "INVALID_DATABASE_URL",
      message: `${variableName} must be a valid PostgreSQL connection URL.`,
    });
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    return Object.freeze({
      ok: false,
      code: "INVALID_DATABASE_PROTOCOL",
      message: `${variableName} must use the postgres:// or postgresql:// protocol.`,
    });
  }

  if (!LOCAL_HOSTS.has(url.hostname.toLowerCase())) {
    return Object.freeze({
      ok: false,
      code: "NON_LOCAL_DATABASE",
      message:
        `Refusing to run database tests: ${variableName} must point at a local PostgreSQL ` +
        "server (localhost, 127.0.0.1 or ::1).",
    });
  }

  const databaseName = decodeDatabaseName(url.pathname);
  if (!/test/i.test(databaseName) || /prod(?:uction)?/i.test(databaseName)) {
    return Object.freeze({
      ok: false,
      code: "NON_TEST_DATABASE",
      message:
        `Refusing to run database tests: the database name in ${variableName} must clearly ` +
        "be a test database (include 'test' and not 'prod').",
    });
  }

  return Object.freeze({ ok: true });
}

function decodeDatabaseName(pathname: string): string {
  try {
    return decodeURIComponent(pathname.replace(/^\/+/, ""));
  } catch {
    return pathname.replace(/^\/+/, "");
  }
}

export function collectDatabaseTestFiles(root = "tests"): string[] {
  const results: string[] = [];
  const visit = (target: string): void => {
    if (!existsSync(target)) return;
    const stat = statSync(target);
    if (!stat.isDirectory()) {
      const normalized = target.replaceAll("\\", "/");
      if (
        normalized.endsWith(".database.integration.test.ts") &&
        !normalized.endsWith(TLS_LIVE_TEST_SUFFIX)
      ) {
        results.push(target);
      }
      return;
    }
    for (const entry of readdirSync(target, { withFileTypes: true })) {
      visit(join(target, entry.name));
    }
  };
  visit(root);
  return results.sort();
}

export function parseTapSummary(output: string): TapSummary | null {
  const read = (label: string): number | null => {
    const match = new RegExp(`^# ${label} (\\d+)\\s*$`, "m").exec(output);
    return match ? Number.parseInt(match[1]!, 10) : null;
  };
  const tests = read("tests");
  const pass = read("pass");
  const fail = read("fail");
  const cancelled = read("cancelled");
  const skipped = read("skipped");
  const todo = read("todo");
  if (
    tests === null ||
    pass === null ||
    fail === null ||
    cancelled === null ||
    skipped === null ||
    todo === null
  ) {
    return null;
  }
  return Object.freeze({ tests, pass, fail, cancelled, skipped, todo });
}

export function evaluateDatabaseTestOutput(output: string): DatabaseTestOutputVerdict {
  const summary = parseTapSummary(output);
  if (!summary) {
    return Object.freeze({
      ok: false,
      reason: "could not read the test summary from the runner output",
      summary: null,
    });
  }
  if (summary.tests === 0) {
    return Object.freeze({ ok: false, reason: "no database tests ran", summary });
  }
  if (summary.fail > 0) {
    return Object.freeze({
      ok: false,
      reason: `${summary.fail} database test${summary.fail === 1 ? "" : "s"} failed`,
      summary,
    });
  }
  if (summary.cancelled > 0) {
    return Object.freeze({
      ok: false,
      reason: `${summary.cancelled} database test${summary.cancelled === 1 ? "" : "s"} were cancelled`,
      summary,
    });
  }
  if (summary.skipped > 0) {
    return Object.freeze({
      ok: false,
      reason: `${summary.skipped} expected database test${summary.skipped === 1 ? " was" : "s were"} skipped`,
      summary,
    });
  }
  if (summary.pass !== summary.tests) {
    return Object.freeze({
      ok: false,
      reason: "not every database test passed",
      summary,
    });
  }
  return Object.freeze({ ok: true, summary });
}

function main(): void {
  const databaseUrl = process.env.DATABASE_URL;
  const databaseValidation = validateTestDatabaseUrl(databaseUrl, "DATABASE_URL");
  if (!databaseValidation.ok) {
    console.error(databaseValidation.message);
    process.exitCode = 1;
    return;
  }

  const ratesUrl = process.env.RATES_TEST_DATABASE_URL;
  if (ratesUrl !== undefined) {
    const ratesValidation = validateTestDatabaseUrl(ratesUrl, "RATES_TEST_DATABASE_URL");
    if (!ratesValidation.ok) {
      console.error(ratesValidation.message);
      process.exitCode = 1;
      return;
    }
  }

  const testFiles = collectDatabaseTestFiles();
  if (testFiles.length === 0) {
    console.error("No database integration test files were found.");
    process.exitCode = 1;
    return;
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "test",
    STELLARCORE_ENVIRONMENT: "test",
    RATES_TEST_DATABASE_URL: ratesUrl ?? databaseUrl,
  };
  for (const flag of DATABASE_TEST_FLAGS) env[flag] = "1";
  delete env.RUN_DATABASE_TLS_INTEGRATION;

  const result = spawnSync(
    process.execPath,
    [
      "--experimental-test-module-mocks",
      "--import",
      "tsx",
      "--test",
      "--test-reporter=tap",
      ...testFiles,
    ],
    {
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env,
    },
  );

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  if (result.error) {
    console.error(`Unable to start the database test runner: ${result.error.message}`);
    process.exitCode = 1;
    return;
  }

  const verdict = evaluateDatabaseTestOutput(result.stdout ?? "");
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    return;
  }

  if (!verdict.ok) {
    console.error(`Database integration test run failed: ${verdict.reason}.`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `Database integration tests passed: ${verdict.summary.pass} passed, 0 skipped ` +
      `(TLS live tests are excluded).`,
  );
}

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  main();
}
