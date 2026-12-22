import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("../../../", import.meta.url);
const globalStyles = readFileSync(new URL("app/globals.css", root), "utf8");

function collectTsxFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectTsxFiles(path);
    return entry.isFile() && path.endsWith(".tsx") ? [path] : [];
  });
}

function undefinedCustomProperties(source: string, styles: string): string[] {
  const defined = new Set(
    [...styles.matchAll(/--([\w-]+)\s*:/g)].map(([, name]) => name),
  );
  return [...source.matchAll(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\s*\)/g)]
    .filter(([, property, fallback]) => !defined.has(property!.slice(2)) && fallback === undefined)
    .map(([, property]) => property!);
}

test("custom property validation accepts defined variables and fallbacks", () => {
  assert.deepEqual(undefinedCustomProperties("color: var(--defined)", "--defined: red;"), []);
  assert.deepEqual(undefinedCustomProperties("color: var(--missing)", ""), ["--missing"]);
  assert.deepEqual(undefinedCustomProperties("color: var(--missing, red)", ""), []);
});

test("application TSX uses only global custom properties or explicit fallbacks", () => {
  const sourceFiles = [
    ...collectTsxFiles(new URL("app", root).pathname),
    ...collectTsxFiles(new URL("components", root).pathname),
  ];

  for (const path of sourceFiles) {
    const source = readFileSync(path, "utf8");
    assert.deepEqual(
      undefinedCustomProperties(source, globalStyles),
      [],
      `${path} references an undefined CSS custom property`,
    );
  }
});
