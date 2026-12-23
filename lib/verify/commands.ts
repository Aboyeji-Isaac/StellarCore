import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import {
  EnvironmentIsolationError,
  type DatabaseEnvironmentId,
} from "@/lib/config/environmentGuard";
import {
  createStructuredLogger,
  type LogLevel,
  type StructuredLogger,
} from "@/lib/scheduled/structuredLog";
import { CommandArgumentError, selectReviewedSlugs } from "@/lib/verify/reviewedSelection";
import type { LatestCorridorRateReadResult } from "@/types/latestRates";

/** Database stamps that `verify:reputation` may write reputation records to. */
export const WRITABLE_ENVIRONMENTS: ReadonlySet<DatabaseEnvironmentId> = new Set([
  "development",
  "test",
  "ci",
]);

export type VerifyCommandOptions = Readonly<{
  /** Where each output line goes. Defaults to the structured logger's process streams. */
  write?: (level: LogLevel, line: string) => void;
  /** verify:reputation only: the script's shared structured logger. */
  logger?: StructuredLogger;
}>;

/**
 * Everything `npm run verify:reputation` does apart from reading the process
 * arguments and closing the database. Returns the exit code.
 */
export async function runVerifyReputationCommand(
  args: readonly string[],
  { write, logger = createStructuredLogger("verify-reputation", write ? { write } : {}) }:
    VerifyCommandOptions = {},
): Promise<0 | 1> {
  try {
    // Refuses an unknown name before the database is touched.
    const anchorSlugs = selectReviewedSlugs(args, "anchor", ANCHOR_REGISTRY.map(({ slug }) => slug));

    const { db } = await import("@/lib/dbClient");
    const { assertDatabaseEnvironmentMatchesRuntime } = await import("@/lib/config/environmentGuardDb");
    const { databaseEnvironment } = await assertDatabaseEnvironmentMatchesRuntime(db);
    if (!WRITABLE_ENVIRONMENTS.has(databaseEnvironment)) {
      logger.error("Reputation evaluation refused", {
        code: "DATABASE_ENVIRONMENT_NOT_ALLOWED",
        reason:
          `This command writes reputation records, so it runs only on databases stamped ` +
          `${[...WRITABLE_ENVIRONMENTS].join(", ")}. This database is stamped ${databaseEnvironment}.`,
      });
      return 1;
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
    return 0;
  } catch (error) {
    if (error instanceof CommandArgumentError) {
      logger.error("Reputation evaluation refused", { code: "INVALID_ARGUMENTS", reason: error.message });
    } else if (error instanceof EnvironmentIsolationError) {
      // The message names environment identities only, never a URL.
      logger.error("Reputation evaluation refused", { code: error.code, reason: error.message });
    } else {
      logger.error("Reputation evaluation failed", { code: "VERIFICATION_FAILURE" });
    }
    return 1;
  }
}

/**
 * Everything `npm run verify:latest-rates` does apart from reading the process
 * arguments and closing the database. It only reads. Returns the exit code.
 */
export async function runVerifyLatestRatesCommand(
  args: readonly string[],
  { write }: Readonly<{ write: (level: LogLevel, line: string) => void }>,
): Promise<0 | 1> {
  try {
    const corridorSlugs = selectReviewedSlugs(
      args,
      "corridor",
      CORRIDOR_REGISTRY.map(({ slug }) => slug),
    );

    const { db } = await import("@/lib/dbClient");
    const { readLatestCorridorRate } = await import("@/lib/rates/latestRateReadModel");
    const evaluatedAt = new Date();
    const countBefore = await db.rateSnapshot.count();
    const results: LatestCorridorRateReadResult[] = [];
    for (const corridorSlug of corridorSlugs) {
      results.push(await readLatestCorridorRate(corridorSlug, { evaluatedAt }));
    }
    const countAfter = await db.rateSnapshot.count();

    write("info", JSON.stringify({
      countBefore,
      countAfter,
      unchanged: countBefore === countAfter,
      results,
    }, null, 2));
    return 0;
  } catch (error) {
    write("error", JSON.stringify(
      error instanceof CommandArgumentError
        ? { ok: false, code: "INVALID_ARGUMENTS", message: error.message }
        : { ok: false, code: "READ_FAILURE" },
    ));
    return 1;
  }
}

/** Closes the database client and both pools, which would otherwise keep the process alive. */
export async function closeVerifyDatabase(): Promise<void> {
  const { db, getDatabasePool, getPublicReadDatabasePool } = await import("@/lib/dbClient");
  await db.$disconnect();
  await Promise.all([getDatabasePool().end(), getPublicReadDatabasePool().end()]);
}
