import "dotenv/config";

import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import type { LatestCorridorRateReadResult } from "@/types/latestRates";
import { CommandArgumentError, selectReviewedSlugs } from "./reviewed-selection";

async function main(): Promise<void> {
  const corridorSlugs = selectReviewedSlugs(
    process.argv.slice(2),
    "corridor",
    CORRIDOR_REGISTRY.map(({ slug }) => slug),
  );

  const { db, getDatabasePool, getPublicReadDatabasePool } = await import("@/lib/dbClient");
  try {
    const { readLatestCorridorRate } = await import("@/lib/rates/latestRateReadModel");
    const evaluatedAt = new Date();
    const countBefore = await db.rateSnapshot.count();
    const results: LatestCorridorRateReadResult[] = [];
    for (const corridorSlug of corridorSlugs) {
      results.push(await readLatestCorridorRate(corridorSlug, { evaluatedAt }));
    }
    const countAfter = await db.rateSnapshot.count();

    console.log(JSON.stringify({
      countBefore,
      countAfter,
      unchanged: countBefore === countAfter,
      results,
    }, null, 2));
  } finally {
    await db.$disconnect();
    // Prisma leaves the pools open, which would keep the process alive until idle connections time out.
    await Promise.all([getDatabasePool().end(), getPublicReadDatabasePool().end()]);
  }
}

main().catch((error: unknown) => {
  console.error(JSON.stringify(
    error instanceof CommandArgumentError
      ? { ok: false, code: "INVALID_ARGUMENTS", message: error.message }
      : { ok: false, code: "READ_FAILURE" },
  ));
  process.exitCode = 1;
});
