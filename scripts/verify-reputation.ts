import "dotenv/config";

import { ANCHOR_REGISTRY } from "@/constants/anchors";
import {
  EnvironmentIsolationError,
  type DatabaseEnvironmentId,
} from "@/lib/config/environmentGuard";
import { createStructuredLogger } from "@/lib/scheduled/structuredLog";
import { CommandArgumentError, selectReviewedSlugs } from "./reviewed-selection";

/** Database stamps this command may write reputation records to. */
const WRITABLE_ENVIRONMENTS: ReadonlySet<DatabaseEnvironmentId> = new Set([
  "development",
  "test",
  "ci",
]);

const logger = createStructuredLogger("verify-reputation");

async function main(): Promise<void> {
  const anchorSlugs = selectReviewedSlugs(
    process.argv.slice(2),
    "anchor",
    ANCHOR_REGISTRY.map(({ slug }) => slug),
  );

  const { db, getDatabasePool } = await import("@/lib/dbClient");
  try {
    const { assertDatabaseEnvironmentMatchesRuntime } = await import(
      "@/lib/config/environmentGuardDb"
    );
    const { databaseEnvironment } = await assertDatabaseEnvironmentMatchesRuntime(db);
    if (!WRITABLE_ENVIRONMENTS.has(databaseEnvironment)) {
      logger.error("Reputation evaluation refused", {
        code: "DATABASE_ENVIRONMENT_NOT_ALLOWED",
        reason:
          `This command writes reputation records, so it runs only on databases stamped ` +
          `${[...WRITABLE_ENVIRONMENTS].join(", ")}. This database is stamped ${databaseEnvironment}.`,
      });
      process.exitCode = 1;
      return;
    }

    const { evaluatePersistedAnchorReputations } = await import("@/lib/reputation/run");
    const evaluatedAt = new Date();
    const before = await db.reputationScore.count();
    const result = await evaluatePersistedAnchorReputations({ anchorSlugs, evaluatedAt });
    const after = await db.reputationScore.count();

    logger.info("Reputation evaluation completed", {
      anchorSlugs,
      summary: {
        evaluatedAt: evaluatedAt.toISOString(),
        reputationScoreCount: { before, after },
        result,
      },
    });
  } finally {
    await db.$disconnect();
    // Prisma leaves the pool open, which would keep the process alive until idle connections time out.
    await getDatabasePool().end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof CommandArgumentError) {
    logger.error("Reputation evaluation refused", {
      code: "INVALID_ARGUMENTS",
      reason: error.message,
    });
  } else if (error instanceof EnvironmentIsolationError) {
    // The message names environment identities only, never a URL.
    logger.error("Reputation evaluation refused", {
      code: error.code,
      reason: error.message,
    });
  } else {
    logger.error("Reputation evaluation failed", { code: "VERIFICATION_FAILURE" });
  }
  process.exitCode = 1;
});
