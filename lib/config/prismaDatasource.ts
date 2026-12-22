/**
 * Decides the Prisma datasource for `prisma.config.ts` (#815).
 *
 * Client generation (`prisma generate`) does not need a database, so a fresh
 * copy can run `npm install` without DATABASE_URL. Commands that connect to a
 * database stop with a clear message instead. A made-up address is never used.
 *
 * This file must use relative imports only, because Prisma loads the config
 * before the project's path aliases are available.
 */

/** Prisma commands that need a real database connection. */
export const DATABASE_COMMANDS: ReadonlySet<string> = new Set([
  "migrate",
  "db",
  "introspect",
  "studio",
  "dev",
]);

export type PrismaDatasourceConfig = { datasource?: { url: string } };

export function resolvePrismaDatasource(
  databaseUrl: string | undefined,
  prismaCommand: string | undefined,
): PrismaDatasourceConfig {
  const url = databaseUrl?.trim();
  if (url) return { datasource: { url } };

  if (prismaCommand && DATABASE_COMMANDS.has(prismaCommand)) {
    throw new Error(
      `DATABASE_URL is required for \`prisma ${prismaCommand}\`. ` +
        "Set DATABASE_URL in .env or the environment before running database commands. " +
        "Client generation (`prisma generate`) does not need it.",
    );
  }

  // No datasource: commands that need one fail clearly instead of using a made-up address.
  return {};
}
