import "dotenv/config";

import { pathToFileURL } from "node:url";
import { db } from "@/lib/dbClient";

export async function stampDatabaseEnvironment(
  environment: "development" | "preview" | "production",
  dependencies: Readonly<{ db?: typeof db }> = {},
): Promise<void> {
  const database = dependencies.db ?? db;
  await database.$executeRawUnsafe(
    `INSERT INTO database_environment_stamps (id, environment, updated_at)
     VALUES (1, $1, now())
     ON CONFLICT (id) DO UPDATE SET environment = EXCLUDED.environment, updated_at = now()`,
    environment,
  );
}

async function main(): Promise<void> {
  const environment = process.argv[2];
  if (environment !== "development" && environment !== "preview" && environment !== "production") {
    throw new Error("Usage: stamp-database-environment.ts <development|preview|production>");
  }
  await stampDatabaseEnvironment(environment);
  console.log(`Database stamped as ${environment}.`);
}

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main()
    .finally(async () => db.$disconnect())
    .catch((error) => {
      console.error(error instanceof Error ? error.message : "Unable to stamp database.");
      process.exitCode = 1;
    });
}
