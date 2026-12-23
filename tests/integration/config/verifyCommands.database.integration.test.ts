import assert from "node:assert/strict";
import test from "node:test";

import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import { resetEnvironmentGuardCacheForTests } from "@/lib/config/environmentGuardDb";
import { resetDatabaseEnvironmentForTests } from "@/lib/dbClient";
import type { LogLevel } from "@/lib/scheduled/structuredLog";
import {
  closeVerifyDatabase,
  runVerifyLatestRatesCommand,
  runVerifyReputationCommand,
} from "@/lib/verify/commands";

const DATABASE_INTEGRATION_ENABLED = process.env.RUN_DATABASE_INTEGRATION === "1";

/**
 * Runs a command's code in this process, as a fresh process would: the
 * environment check is not remembered from an earlier run, and the runtime
 * identity is the one given.
 */
async function run(
  command: (
    args: readonly string[],
    options: Readonly<{ write: (level: LogLevel, line: string) => void }>,
  ) => Promise<0 | 1>,
  args: readonly string[] = [],
  environment = "test",
) {
  resetEnvironmentGuardCacheForTests();
  resetDatabaseEnvironmentForTests();
  const saved = process.env.STELLARCORE_ENVIRONMENT;
  process.env.STELLARCORE_ENVIRONMENT = environment;
  const stdout: string[] = [];
  const stderr: string[] = [];
  try {
    const status = await command(args, {
      write: (level, line) => (level === "error" ? stderr : stdout).push(line),
    });
    return { status, stdout: stdout.join("\n"), stderr: stderr.join("\n") };
  } finally {
    if (saved === undefined) delete process.env.STELLARCORE_ENVIRONMENT;
    else process.env.STELLARCORE_ENVIRONMENT = saved;
  }
}

test("the verify commands cover the reviewed lists and respect the database stamp", {
  skip: !DATABASE_INTEGRATION_ENABLED,
}, async () => {
  const { db } = await import("@/lib/dbClient");
  const zeam = ANCHOR_REGISTRY.find(({ slug }) => slug === "zeam")!;
  const existing = await db.anchor.findUnique({ where: { slug: zeam.slug } });
  const anchor = existing ?? await db.anchor.create({
    data: {
      slug: zeam.slug,
      name: zeam.name,
      homeDomain: zeam.homeDomain,
      tomlUrl: `https://${zeam.homeDomain}/.well-known/stellar.toml`,
      seps: [1],
      status: "LIVE",
    },
  });
  const scores = () => db.reputationScore.findMany({
    where: { anchorId: anchor.id },
    orderBy: { id: "asc" },
  });
  const stamp = async (environment: string) => {
    await db.$executeRaw`
      UPDATE "database_environment" SET "environment" = ${environment}::text WHERE "id" = 1
    `;
  };
  const [original] = await db.$queryRaw<{ environment: string }[]>`
    SELECT "environment" FROM "database_environment" WHERE "id" = 1
  `;
  assert.ok(original, "the test database must be stamped");

  try {
    const before = await scores();
    for (const stamped of ["production", "preview"]) {
      await stamp(stamped);
      const refused = await run(runVerifyReputationCommand);
      assert.equal(refused.status, 1);
      assert.match(JSON.parse(refused.stderr).reason, new RegExp(`database=${stamped}`));
    }
    // A matching preview runtime passes the pairing check but still may not write.
    const preview = await run(runVerifyReputationCommand, [], "preview");
    assert.equal(preview.status, 1);
    assert.deepEqual(await scores(), before);

    await stamp("test");
    const unknown = await run(runVerifyReputationCommand, ["--anchor", "nope"]);
    assert.equal(unknown.status, 1);
    assert.deepEqual(await scores(), before);

    const one = await run(runVerifyReputationCommand, ["--anchor", "zeam"]);
    assert.equal(one.status, 0, one.stderr);
    assert.deepEqual(JSON.parse(one.stdout).anchorSlugs, ["zeam"]);
    assert.equal(JSON.parse(one.stdout).summary.result.succeeded, 1);
    assert.equal((await scores()).length, 1);

    const all = await run(runVerifyReputationCommand);
    assert.equal(all.status, 0, all.stderr);
    assert.equal(JSON.parse(all.stdout).summary.result.attempted, ANCHOR_REGISTRY.length);

    const rates = await run(runVerifyLatestRatesCommand);
    assert.equal(rates.status, 0, rates.stderr);
    const report = JSON.parse(rates.stdout);
    assert.equal(report.unchanged, true);
    assert.equal(report.results.length, CORRIDOR_REGISTRY.length);

    const oneRate = await run(runVerifyLatestRatesCommand, ["--corridor", "usdc-us-brl-br"]);
    assert.equal(oneRate.status, 0, oneRate.stderr);
    assert.equal(JSON.parse(oneRate.stdout).results.length, 1);
  } finally {
    await stamp(original.environment);
    if (!existing) {
      await db.reputationScore.deleteMany({ where: { anchorId: anchor.id } });
      await db.anchor.delete({ where: { id: anchor.id } });
    }
    await closeVerifyDatabase();
  }
});
