import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { runExportEvidenceCommand, runVerifyExportCommand } from "@/lib/export/commands";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * `npm run` starts these files with tsx as CommonJS, where a top-level await
 * stops the script before it does anything (#890). Awaits inside functions
 * are fine.
 */
function topLevelAwaits(relativePath: string): number[] {
  const text = readFileSync(join(ROOT, relativePath), "utf8");
  const source = ts.createSourceFile(relativePath, text, ts.ScriptTarget.Latest, true);
  const lines: number[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isAwaitExpression(node) || (ts.isForOfStatement(node) && node.awaitModifier)) {
      lines.push(source.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return lines;
}

test("neither command uses a top-level await, which crashes it when started (#890)", () => {
  for (const script of ["scripts/export-evidence.ts", "scripts/verify-export.ts"]) {
    assert.deepEqual(topLevelAwaits(script), [], script);
  }
});

test("the top-level await check finds the form that crashed the commands", () => {
  const source = ts.createSourceFile(
    "fixture.ts",
    "const result = await run();\nasync function ok() { await run(); }\n",
    ts.ScriptTarget.Latest,
    true,
  );
  const found: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isAwaitExpression(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  assert.equal(found.length, 1);
});

test("export:evidence prints its usage when arguments are missing", async () => {
  for (const args of [[], ["--start", "2026-09-01T00:00:00Z"]]) {
    const { exitCode, stdout, stderr, exported } = await runExportEvidenceCommand(args);
    assert.equal(exitCode, 1);
    assert.match(stderr, /^Usage: npm run export:evidence -- /);
    assert.equal(stdout, "");
    assert.equal(exported, false);
  }
});

test("export:evidence exits non-zero when the export fails", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stellarcore-export-command-"));
  try {
    const { exitCode, stdout, exported } = await runExportEvidenceCommand([
      "--start", "2026-10-01T00:00:00Z",
      "--end", "2026-09-01T00:00:00Z",
      "--output", dir,
    ]);
    assert.equal(exitCode, 1);
    assert.equal(JSON.parse(stdout).code, "INVALID_SELECTION");
    assert.equal(exported, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("verify:export prints its usage when the package is missing", async () => {
  const { exitCode, stdout, stderr } = await runVerifyExportCommand([]);
  assert.equal(exitCode, 1);
  assert.match(stderr, /^Usage: npm run verify:export -- /);
  assert.equal(stdout, "");
});

test("verify:export exits non-zero for a package that cannot be verified", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stellarcore-export-command-"));
  try {
    const { exitCode, stdout } = await runVerifyExportCommand(["--package", dir, "--json"]);
    assert.equal(exitCode, 1);
    assert.equal(JSON.parse(stdout).ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("both commands reject an unknown option with a one-line message", async () => {
  for (const result of [
    await runExportEvidenceCommand(["--bogus"]),
    await runVerifyExportCommand(["--bogus"]),
  ]) {
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /--bogus/);
    assert.equal(result.stderr.trim().split("\n").length, 1);
  }
});
