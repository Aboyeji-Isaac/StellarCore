import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const ROOT = process.cwd();
const SCAN_DIRECTORIES = ["app", "components"];
// Next.js metadata image routes use ImageResponse, which requires inline
// styles for Satori rasterization and never renders styled DOM.
const INLINE_STYLE_EXEMPT_FILES = new Set(["app/apple-icon.tsx"]);

function collectTsxFiles(directory: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(directory)) {
    const fullPath = join(directory, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...collectTsxFiles(fullPath));
    } else if (entry.endsWith(".tsx")) {
      results.push(fullPath);
    }
  }
  return results;
}

function findMatchingBrace(source: string, openIndex: number): number {
  let depth = 0;
  let quote: string | null = null;

  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];

    if (quote) {
      if (char === "\\") {
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }

  return -1;
}

function splitTopLevel(source: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  let quote: string | null = null;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];

    if (quote) {
      if (char === "\\") {
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{" || char === "[" || char === "(") {
      depth += 1;
    } else if (char === "}" || char === "]" || char === ")") {
      depth -= 1;
    } else if (char === "," && depth === 0) {
      parts.push(source.slice(start, index));
      start = index + 1;
    }
  }

  parts.push(source.slice(start));
  return parts;
}

function staticInlineStyles(source: string): string[] {
  const found: string[] = [];
  const marker = "style={{";
  let searchFrom = 0;

  for (;;) {
    const markerIndex = source.indexOf(marker, searchFrom);
    if (markerIndex === -1) break;

    const openIndex = markerIndex + "style=".length;
    const closeIndex = findMatchingBrace(source, openIndex);
    if (closeIndex === -1) {
      found.push(source.slice(markerIndex, markerIndex + 80));
      break;
    }

    const styleObject = source.slice(openIndex + 1, closeIndex).trim();
    const body = styleObject.startsWith("{") && styleObject.endsWith("}")
      ? styleObject.slice(1, -1).trim()
      : styleObject;

    for (const property of splitTopLevel(body)) {
      const trimmed = property.trim();
      if (!trimmed) continue;
      const colonIndex = trimmed.indexOf(":");
      if (colonIndex === -1) continue;
      const value = trimmed.slice(colonIndex + 1).trim();
      const isLiteral =
        /^(?:"[^"]*"|'[^']*'|-?\d+(?:\.\d+)?(?:[a-z%]+)?)$/.test(value);
      if (isLiteral) {
        found.push(trimmed);
      }
    }

    searchFrom = closeIndex + 1;
  }

  return found;
}

test("detects fixed inline style declarations", () => {
  const source = [
    'const a = <div style={{ color: "red" }} />;',
    'const b = <div style={{ width: `${progress}%` }} />;',
  ].join("\n");

  assert.deepEqual(staticInlineStyles(source), ['color: "red"']);
});

test("pages and components do not use fixed inline styles", () => {
  const violations: string[] = [];

  for (const directory of SCAN_DIRECTORIES) {
    for (const file of collectTsxFiles(join(ROOT, directory))) {
      const relativePath = file.slice(ROOT.length + 1).split("\\").join("/");
      if (INLINE_STYLE_EXEMPT_FILES.has(relativePath)) continue;
      const source = readFileSync(file, "utf8");
      for (const style of staticInlineStyles(source)) {
        violations.push(`${file}: ${style}`);
      }
    }
  }

  assert.deepEqual(violations, []);
});
