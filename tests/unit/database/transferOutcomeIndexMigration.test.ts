import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const MIGRATION = new URL(
  "../../../prisma/migrations/20261221120000_add_transfer_outcomes_corridor_index/migration.sql",
  import.meta.url,
);
const SCHEMA = new URL("../../../prisma/schema.prisma", import.meta.url);

test("transfer outcome migration only creates the corridor read index (#897)", async () => {
  const sql = await readFile(MIGRATION, "utf8");

  assert.equal(sql.match(/CREATE INDEX/g)?.length, 1);
  assert.match(
    sql,
    /CREATE INDEX "transfer_outcomes_corridor_id_recorded_at_idx"\s+ON "transfer_outcomes"\("corridor_id", "recorded_at" DESC\);/,
  );
  assert.doesNotMatch(sql, /(?:^|;)\s*(?:DROP|TRUNCATE|DELETE|INSERT|UPDATE|ALTER|CREATE)\b/im);
});

test("Prisma schema declares the same corridor index (#897)", async () => {
  const schema = await readFile(SCHEMA, "utf8");

  assert.match(
    schema,
    /@@index\(\[corridorId, recordedAt\(sort: Desc\)\], map: "transfer_outcomes_corridor_id_recorded_at_idx"\)/,
  );
});
