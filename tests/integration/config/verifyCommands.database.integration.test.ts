import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import test from "node:test";

import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";

const DATABASE_INTEGRATION_ENABLED = process.env.RUN_DATABASE_INTEGRATION === "1";

function runScript(script: string, args: readonly string[] = [], environment = "test") {
  return spawnSync(
    process.execPath,
    [join("node_modules", "tsx", "dist", "cli.mjs"), join("scripts", script), ...args],
    { encoding: "utf8", env: { ...process.env, STELLARCORE_ENVIRONMENT: environment } },
  );
}

test("the verify commands cover the reviewed lists and respect the database stamp", {
  skip: !DATABASE_INTEGRATION_ENABLED,
}, async () => {
  const { db, getDatabasePool } = await import("@/lib/dbClient");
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
      const refused = runScript("verify-reputation.ts");
      assert.equal(refused.status, 1);
      assert.match(JSON.parse(refused.stderr).reason, new RegExp(`database=${stamped}`));
    }
    // A matching preview runtime passes the pairing check but still may not write.
    const preview = runScript("verify-reputation.ts", [], "preview");
    assert.equal(preview.status, 1);
    assert.deepEqual(await scores(), before);

    await stamp("test");
    const unknown = runScript("verify-reputation.ts", ["--anchor", "nope"]);
    assert.equal(unknown.status, 1);
    assert.deepEqual(await scores(), before);

    const one = runScript("verify-reputation.ts", ["--anchor", "zeam"]);
    assert.equal(one.status, 0, one.stderr);
    assert.deepEqual(JSON.parse(one.stdout).anchorSlugs, ["zeam"]);
    assert.equal(JSON.parse(one.stdout).summary.result.succeeded, 1);
    assert.equal((await scores()).length, 1);

    const all = runScript("verify-reputation.ts");
    assert.equal(all.status, 0, all.stderr);
    assert.equal(JSON.parse(all.stdout).summary.result.attempted, ANCHOR_REGISTRY.length);

    const rates = runScript("verify-latest-rates.ts");
    assert.equal(rates.status, 0, rates.stderr);
    const report = JSON.parse(rates.stdout);
    assert.equal(report.unchanged, true);
    assert.equal(report.results.length, CORRIDOR_REGISTRY.length);

    const oneRate = runScript("verify-latest-rates.ts", ["--corridor", "usdc-us-brl-br"]);
    assert.equal(oneRate.status, 0, oneRate.stderr);
    assert.equal(JSON.parse(oneRate.stdout).results.length, 1);
  } finally {
    await stamp(original.environment);
    if (!existing) {
      await db.reputationScore.deleteMany({ where: { anchorId: anchor.id } });
      await db.anchor.delete({ where: { id: anchor.id } });
    }
    await db.$disconnect();
    await getDatabasePool().end();
  }
});
