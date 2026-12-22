import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

/**
 * Starts the real scripts the way `npm run` does, so a crash while loading
 * them (#890) fails here. No case reaches the database.
 */
function runScript(script: string, args: readonly string[] = []) {
  const result = spawnSync(
    process.execPath,
    [join("node_modules", "tsx", "dist", "cli.mjs"), join("scripts", script), ...args],
    { encoding: "utf8", env: { ...process.env, DATABASE_URL: "" } },
  );
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test("export:evidence prints its usage when arguments are missing", () => {
  for (const args of [[], ["--start", "2026-09-01T00:00:00Z"]]) {
    const { status, stdout, stderr } = runScript("export-evidence.ts", args);
    assert.equal(status, 1);
    assert.match(stderr, /^Usage: npm run export:evidence -- /);
    assert.equal(stdout, "");
  }
});

test("export:evidence exits non-zero when the export fails", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stellarcore-export-command-"));
  try {
    const { status, stdout } = runScript("export-evidence.ts", [
      "--start", "2026-10-01T00:00:00Z",
      "--end", "2026-09-01T00:00:00Z",
      "--output", dir,
    ]);
    assert.equal(status, 1);
    assert.equal(JSON.parse(stdout).code, "INVALID_SELECTION");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("verify:export prints its usage when the package is missing", () => {
  const { status, stdout, stderr } = runScript("verify-export.ts");
  assert.equal(status, 1);
  assert.match(stderr, /^Usage: npm run verify:export -- /);
  assert.equal(stdout, "");
});

test("verify:export exits non-zero for a package that cannot be verified", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stellarcore-export-command-"));
  try {
    const { status, stdout } = runScript("verify-export.ts", ["--package", dir, "--json"]);
    assert.equal(status, 1);
    assert.equal(JSON.parse(stdout).ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("both commands reject an unknown option", () => {
  for (const script of ["export-evidence.ts", "verify-export.ts"]) {
    const { status, stderr } = runScript(script, ["--bogus"]);
    assert.equal(status, 1);
    assert.match(stderr, /--bogus/);
  }
});
