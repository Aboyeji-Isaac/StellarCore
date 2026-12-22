import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * The install-reproducibility check installs from a clean folder containing
 * only its staged files. Every local file that prisma.config.ts imports (for
 * the postinstall `prisma generate`) must be staged, or every install fails.
 */
const root = process.cwd();
const script = readFileSync(join(root, "scripts", "verify-install-reproducibility.ts"), "utf8");
const archiveBlock = /const ARCHIVE_PATHS = \[([\s\S]*?)\];/.exec(script);
const archivePaths = archiveBlock
  ? [...archiveBlock[1]!.matchAll(/"([^"]+)"/g)].map((match) => match[1]!)
  : [];

function localImports(file: string): string[] {
  const source = readFileSync(join(root, file), "utf8");
  return [...source.matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']/g)].map((match) => {
    const base = join(file, "..", match[1]!);
    const candidate = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base].find((path) => existsSync(join(root, path)));
    return candidate ?? base;
  });
}

test("the staged files include prisma.config.ts and every local file it imports, recursively", () => {
  assert.ok(archivePaths.includes("prisma.config.ts"));
  const pending = ["prisma.config.ts"];
  const seen = new Set<string>();
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const imported of localImports(file)) {
      assert.ok(
        archivePaths.some((path) => imported === path || imported.startsWith(`${path}/`)),
        `${imported} (imported by ${file}) is not staged for the isolated install`,
      );
      pending.push(imported);
    }
  }
});

test("worktree mode copies every staged path instead of a fixed list", () => {
  assert.match(script, /for \(const path of ARCHIVE_PATHS\) \{\s*cpSync\(path, join\(stageDir, path\), \{ recursive: true \}\);/);
});
