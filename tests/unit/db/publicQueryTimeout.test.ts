import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_PUBLIC_QUERY_TIMEOUT_MS,
  postgresStatementTimeoutOption,
  resolvePublicQueryTimeoutMs,
} from "@/lib/db/publicQueryTimeout";
import { createHardenedPool } from "@/lib/db/poolManager";
import { isTransientDatabaseFailure } from "@/lib/databaseErrors";

test("public query timeout has a safe default and accepts supported positive integers", () => {
  assert.equal(resolvePublicQueryTimeoutMs(undefined), DEFAULT_PUBLIC_QUERY_TIMEOUT_MS);
  assert.equal(resolvePublicQueryTimeoutMs("2500"), 2500);
  assert.equal(postgresStatementTimeoutOption(2500), "-c statement_timeout=2500");
});

test("public query timeout rejects empty, malformed, zero, and out-of-range values", () => {
  for (const value of ["", "0", "-1", "+1", "1.5", " 100 ", "2147483648", "1e3"]) {
    assert.throws(() => resolvePublicQueryTimeoutMs(value), {
      message: /DB_PUBLIC_QUERY_TIMEOUT_MS/,
    }, `value=${JSON.stringify(value)}`);
  }

  assert.throws(() => postgresStatementTimeoutOption(0), RangeError);
});

test("the public-read pool configures PostgreSQL statement_timeout", async () => {
  const pool = createHardenedPool(
    "postgresql://localhost:5432/testdb",
    { max: 1 },
    undefined,
    postgresStatementTimeoutOption(750),
  );

  try {
    assert.equal(pool.options.options, "-c statement_timeout=750");
  } finally {
    await pool.end();
  }
});

test("PostgreSQL statement timeout errors are classified as temporary", () => {
  assert.equal(isTransientDatabaseFailure(Object.assign(new Error(), { code: "57014" })), true);
  assert.equal(
    isTransientDatabaseFailure(Object.assign(new Error(), {
      code: "P2010",
      meta: { code: "57014" },
    })),
    true,
  );
  assert.equal(isTransientDatabaseFailure(Object.assign(new Error(), { code: "42601" })), false);
});
