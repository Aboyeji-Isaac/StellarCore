import assert from "node:assert/strict";
import test from "node:test";

import {
  createHardenedPool,
} from "@/lib/db/poolManager";
import { postgresStatementTimeoutOption } from "@/lib/db/publicQueryTimeout";

const databaseUrl = process.env.PUBLIC_QUERY_TIMEOUT_TEST_DATABASE_URL;

test("PostgreSQL cancels an over-deadline read and reuses the pooled connection", {
  skip: !databaseUrl,
}, async () => {
  assert.ok(databaseUrl);
  const parsedUrl = new URL(databaseUrl);
  assert.ok(
    ["localhost", "127.0.0.1", "::1"].includes(parsedUrl.hostname),
    "PUBLIC_QUERY_TIMEOUT_TEST_DATABASE_URL must point to a local test database",
  );

  const pool = createHardenedPool(
    databaseUrl,
    { max: 1, connectionTimeoutMillis: 1_000 },
    undefined,
    postgresStatementTimeoutOption(100),
  );

  try {
    await assert.rejects(
      pool.query("SELECT pg_sleep(0.5)"),
      (error: unknown) =>
        typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "57014",
    );

    const result = await pool.query<{ usable: number }>("SELECT 1 AS usable");
    assert.equal(result.rows[0]?.usable, 1);
    assert.equal(pool.idleCount, 1);
  } finally {
    await pool.end();
  }
});
