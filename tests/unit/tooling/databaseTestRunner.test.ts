import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DATABASE_TEST_FLAGS,
  collectDatabaseTestFiles,
  evaluateDatabaseTestOutput,
  parseTapSummary,
  validateTestDatabaseUrl,
} from "../../../scripts/run-database-tests";

test("database test command accepts only local, clearly named test databases", () => {
  for (const url of [
    "postgresql://user:pass@localhost:5432/stellarcore_test",
    "postgres://user:pass@127.0.0.1:5432/test_db",
    "postgresql://user:pass@[::1]:5432/my_test_database",
  ]) {
    assert.equal(validateTestDatabaseUrl(url).ok, true, url);
  }
  for (const url of [
    "postgresql://user:pass@db.example.com:5432/stellarcore_test",
    "postgresql://user:pass@10.0.0.5:5432/test",
    "postgresql://user:pass@localhost:5432/stellarcore",
    "postgresql://user:pass@localhost:5432/prod_test",
    "mysql://user:pass@localhost:5432/test",
    "not-a-url",
    "",
  ]) {
    assert.equal(validateTestDatabaseUrl(url).ok, false, url);
  }
});

test("non-local and non-test database URLs are refused with bounded messages", () => {
  const remote = validateTestDatabaseUrl(
    "postgresql://user:pass@db.example.com:5432/stellarcore_test",
  );
  assert.equal(remote.ok, false);
  if (!remote.ok) {
    assert.equal(remote.code, "NON_LOCAL_DATABASE");
    assert.match(remote.message, /Refusing to run database tests/);
    assert.doesNotMatch(remote.message, /pass@|db\.example\.com/);
  }

  const nonTest = validateTestDatabaseUrl(
    "postgresql://user:pass@localhost:5432/stellarcore",
  );
  assert.equal(nonTest.ok, false);
  if (!nonTest.ok) {
    assert.equal(nonTest.code, "NON_TEST_DATABASE");
    assert.match(nonTest.message, /Refusing to run database tests/);
    assert.doesNotMatch(nonTest.message, /pass@|user:/);
  }
});

test("the runner collects every database integration file except the live TLS pair", () => {
  const files = collectDatabaseTestFiles("tests").map((file) => file.replaceAll("\\", "/"));
  assert.ok(files.length >= 12);
  assert.ok(files.some((file) => file.endsWith("tests/integration/integrity/audit.database.integration.test.ts")));
  assert.ok(files.some((file) => file.endsWith("tests/integration/config/environmentPairing.database.integration.test.ts")));
  assert.ok(files.some((file) => file.endsWith("tests/integration/database/evidenceDataInvariants.database.integration.test.ts")));
  assert.equal(
    files.some((file) => file.endsWith("tests/integration/database/tlsLive.database.integration.test.ts")),
    false,
  );
  assert.ok(DATABASE_TEST_FLAGS.includes("RUN_INTEGRITY_DATABASE_INTEGRATION"));
  assert.ok(DATABASE_TEST_FLAGS.includes("RUN_RATES_DATABASE_INTEGRATION"));
});

test("a failed, cancelled, skipped or empty database test run fails the command", () => {
  const tap = (lines: readonly string[]) =>
    [
      "TAP version 13",
      ...lines,
      "# tests 2",
      "# suites 0",
      "# pass 2",
      "# fail 0",
      "# cancelled 0",
      "# skipped 0",
      "# todo 0",
      "# duration_ms 1",
    ].join("\n");

  const healthy = evaluateDatabaseTestOutput(tap([]));
  assert.equal(healthy.ok, true);
  if (healthy.ok) assert.equal(healthy.summary.pass, 2);

  const skipped = evaluateDatabaseTestOutput(
    tap([]).replace("# skipped 0", "# skipped 1"),
  );
  assert.equal(skipped.ok, false);
  if (!skipped.ok) assert.match(skipped.reason, /skipped/);

  const broken = evaluateDatabaseTestOutput(
    tap([]).replace("# fail 0", "# fail 1").replace("# pass 2", "# pass 1"),
  );
  assert.equal(broken.ok, false);
  if (!broken.ok) assert.match(broken.reason, /failed/);

  const none = evaluateDatabaseTestOutput(
    tap([])
      .replace("# tests 2", "# tests 0")
      .replace("# pass 2", "# pass 0"),
  );
  assert.equal(none.ok, false);
  if (!none.ok) assert.match(none.reason, /no database tests ran/);

  assert.equal(evaluateDatabaseTestOutput("not tap output").ok, false);
  assert.equal(parseTapSummary("not tap output"), null);
});

test("database workflow uses a temporary local PostgreSQL service and no secrets", () => {
  const workflow = readFileSync(
    new URL("../../../.github/workflows/database-integration-tests.yml", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /image: postgres:16/);
  assert.match(workflow, /localhost:5432\/stellarcore_test/);
  assert.match(workflow, /npx prisma migrate deploy/);
  assert.match(workflow, /npm run stamp:environment/);
  assert.match(workflow, /npm run test:database/);
  assert.match(workflow, /permissions:\s*\n\s*contents: read/);
  assert.doesNotMatch(workflow, /secrets\.|secrets:/);
  assert.doesNotMatch(workflow, /prod(uction)?\.example|DATABASE_URL:.*@(?!localhost)/);

  const pkg = JSON.parse(
    readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
  ) as { scripts?: Record<string, string> };
  assert.equal(pkg.scripts?.["test:database"], "tsx scripts/run-database-tests.ts");

  const ci = readFileSync(new URL("../../../.github/workflows/ci.yml", import.meta.url), "utf8");
  assert.match(ci, /name: Lint, typecheck, test, build/);
});
