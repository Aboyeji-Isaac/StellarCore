import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const repoRoot = process.cwd();
const prismaCli = join(repoRoot, "node_modules", "prisma", "build", "index.js");
const UNREACHABLE_DATABASE_URL = "postgresql://user:pass@127.0.0.1:1/stellarcore";

function createStage(): string {
  const stage = mkdtempSync(join(repoRoot, ".tmp-prisma-config-"));
  mkdirSync(join(stage, "prisma", "migrations"), { recursive: true });
  cpSync(
    join(repoRoot, "prisma", "schema.prisma"),
    join(stage, "prisma", "schema.prisma"),
  );
  cpSync(join(repoRoot, "prisma.config.ts"), join(stage, "prisma.config.ts"));
  return stage;
}

function runPrisma(stage: string, args: string[], databaseUrl?: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NO_COLOR: "1",
    PRISMA_HIDE_UPDATE_MESSAGE: "1",
  };
  // Do not inherit a developer's DATABASE_URL; pass it only when the test sets it.
  delete env.DATABASE_URL;
  if (databaseUrl !== undefined) {
    env.DATABASE_URL = databaseUrl;
  }
  return spawnSync(
    process.execPath,
    [prismaCli, ...args, "--config", join(stage, "prisma.config.ts")],
    {
      cwd: stage,
      env,
      encoding: "utf8",
      timeout: 60_000,
    },
  );
}

test("prisma.config.ts database URL handling", async (t) => {
  await t.test("prisma generate succeeds without DATABASE_URL", () => {
    const stage = createStage();
    try {
      const result = runPrisma(stage, ["generate"]);
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 0, output);
      assert.match(output, /Generated Prisma Client/);
      assert.ok(existsSync(join(stage, "app", "generated", "prisma", "client.ts")));
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });

  await t.test("prisma generate succeeds with DATABASE_URL", () => {
    const stage = createStage();
    try {
      const result = runPrisma(stage, ["generate"], UNREACHABLE_DATABASE_URL);
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 0, output);
      assert.match(output, /Generated Prisma Client/);
      assert.ok(existsSync(join(stage, "app", "generated", "prisma", "client.ts")));
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });

  await t.test("prisma migrate fails clearly without DATABASE_URL", () => {
    const stage = createStage();
    try {
      const result = runPrisma(stage, ["migrate", "status"]);
      const output = `${result.stdout}\n${result.stderr}`;
      assert.notEqual(result.status, 0, output);
      assert.match(output, /DATABASE_URL is required for `prisma migrate`/);
      assert.doesNotMatch(output, /Can't reach database server/);
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });

  await t.test("prisma migrate uses DATABASE_URL when it is set", () => {
    const stage = createStage();
    try {
      const result = runPrisma(
        stage,
        ["migrate", "status"],
        UNREACHABLE_DATABASE_URL,
      );
      const output = `${result.stdout}\n${result.stderr}`;
      assert.notEqual(result.status, 0, output);
      assert.doesNotMatch(output, /DATABASE_URL is required/);
      assert.match(output, /Can't reach database server|P1001/);
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });
});
