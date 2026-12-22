import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const DATABASE_INTEGRATION_ENABLED = process.env.RUN_DATABASE_INTEGRATION === "1";

function runScript(script: string, args: readonly string[]) {
  return spawnSync(
    process.execPath,
    [join("node_modules", "tsx", "dist", "cli.mjs"), join("scripts", script), ...args],
    { encoding: "utf8" },
  );
}

test("export:evidence writes a package that verify:export accepts", {
  skip: !DATABASE_INTEGRATION_ENABLED,
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), "stellarcore-export-command-"));
  try {
    const exported = runScript("export-evidence.ts", [
      "--start", "2026-09-01T00:00:00Z",
      "--end", "2026-10-01T00:00:00Z",
      "--output", dir,
      "--exported-by", "database-test",
    ]);
    assert.equal(exported.status, 0, exported.stderr);
    assert.equal(JSON.parse(exported.stdout).ok, true);

    const verified = runScript("verify-export.ts", ["--package", dir, "--json"]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
