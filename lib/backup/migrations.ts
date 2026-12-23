import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { CommittedMigration } from "@/types/backup";

export const MIGRATION_HISTORY_TABLE = "_prisma_migrations";

/** Reads the committed migrations in the order Prisma applies them. */
export async function readCommittedMigrations(
  directory: string,
): Promise<readonly CommittedMigration[]> {
  const names = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
  return Object.freeze(await Promise.all(names.map(async (name) => Object.freeze({
    name,
    sql: await readFile(join(directory, name, "migration.sql"), "utf8"),
  }))));
}

const IDENTIFIER = String.raw`(?:"?public"?\.)?"?(\w+)"?`;
const TABLE_STATEMENT = new RegExp(
  [
    String.raw`\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${IDENTIFIER}`,
    String.raw`\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?${IDENTIFIER}`,
    String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?${IDENTIFIER}\s+RENAME\s+TO\s+${IDENTIFIER}`,
  ].join("|"),
  "gi",
);

/**
 * The tables a database must have once the given migrations are applied. They
 * come from the migrations themselves, so an older backup is only expected to
 * have the tables that existed when it was made.
 */
export function tablesCreatedBy(
  migrations: readonly CommittedMigration[],
): readonly string[] {
  const tables = new Set<string>();
  for (const { sql } of migrations) {
    const statements = sql.replace(/\/\*[\s\S]*?\*\/|--[^\n]*/g, " ");
    for (const [, created, dropped, from, to] of statements.matchAll(TABLE_STATEMENT)) {
      if (created) tables.add(created);
      if (dropped) tables.delete(dropped);
      if (from && to && tables.delete(from)) tables.add(to);
    }
  }
  return Object.freeze([...tables].sort());
}
